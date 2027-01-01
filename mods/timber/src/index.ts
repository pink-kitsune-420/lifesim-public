// Woodcutting: fell a tree the way it is really done, turn it into logs, firewood and planks, and let it grow back.
// Setting-free: which trees there are is up to the land, and who may cut them is up to where they stand.
import { isAway, MINUTES_PER_DAY, type ActionCtx, type ActionVariant, type Game, type Id, type ItemDef, type ModDefinition } from '@lifesim/engine';
import {
  breakThing,
  containerItemCount,
  diceFor,
  groundAt,
  isStormy,
  nextPileId,
  pilesHere,
  registerActionCategory,
  say,
  transferStorageItem,
  useCharge,
  workingTool,
  type Rechargeable,
  worldPositionOf,
  type TradeGoods,
} from '@lifesim/mod-core-life';
import type { FightingStyle, Weapon } from '@lifesim/mod-combat';
import { breakLine, faultsOf } from '@lifesim/mod-power';
import { breakVehicle, vehicleDefs, vehiclesOf } from '@lifesim/mod-transport';
import { climbable, climbed, climbReason, fellFrom, isRoped, REACH_UP, registerClimbing, topOf } from './climbing';
import {
  CUT_AT,
  cutTrees,
  eighthOf,
  girthOf,
  grownBack,
  healed,
  isStanding,
  isWhole,
  KINDS,
  logsIn,
  soilHere,
  sticksIn,
  treeId,
  treesHere,
  treesInGale,
  under,
  wayOf,
  restOn,
  type Bough,
  type CutTree,
  type Hit,
  type TreeHere,
  type TreeKind,
} from './trees';

export * from './trees';
export * from './climbing';

/**
 * Deterministic forest canopy regrowth density (0.4..1.2) from felled vs regrown/planted trees.
 * Higher density boosts foraging & lumber sustainability.
 */
export function forestCanopyDensity(world: import('@lifesim/engine').World): number {
  const trees = Object.values(cutTrees(world));
  if (!trees.length) return 1.0;
  let cutPenalty = 0;
  let plantedBoost = 0;
  for (const t of trees) {
    if (t.planted) plantedBoost += 0.04;
    else if (!isStanding(world, { cut: t })) cutPenalty += 0.05;
  }
  return Math.max(0.4, Math.min(1.2, Math.round((1.0 - cutPenalty + plantedBoost) * 100) / 100));
}

export const FELLING = 'skill.woodcutting';
export const LOG = 'log';
export const FIREWOOD = 'firewood';
const PLANKS = 'planks';
const DAMAGE = 'timber.damage';

const wares: readonly ItemDef[] = [
  { id: 'axe', label: 'Felling axe', price: 34, size: 'large', weightKg: 2.4, tags: ['tool', 'tool:axe', 'sold:gear', 'sold:smith', 'scavenge:tools'], description: 'A long ash handle and a head that wants keeping sharp.' },
  { id: 'bow-saw', label: 'Bow saw', price: 22, size: 'medium', weightKg: 1.1, tags: ['tool', 'tool:saw', 'sold:gear', 'sold:smith', 'scavenge:tools'], description: 'A thin blade held tight in a frame. Slow, quiet and tidy.' },
  { id: 'chainsaw', label: 'Chainsaw', price: 260, size: 'large', weightKg: 5.6, tags: ['from:digital', 'tool', 'tool:saw', 'tool:chainsaw', 'sold:gear'], description: 'Does in a minute what an axe does in ten, and lets the whole valley know.' },
  { id: 'electric-chainsaw', label: 'Electric chainsaw', price: 190, size: 'large', weightKg: 4.1, tags: ['from:digital', 'tool', 'tool:saw', 'tool:chainsaw', 'sold:gear'], description: 'Quieter than petrol, and good for three quarters of an hour. Then it wants a socket.' },
  { id: LOG, label: 'Log', price: 9, size: 'bulky', weightKg: 26, shape: 'log', tags: ['material', 'material:log', 'sold:none'], description: 'Two metres of trunk, still wet inside. One is plenty to carry.' },
  { id: FIREWOOD, label: 'Firewood', price: 2, size: 'small', weightKg: 1.6, shape: 'firewood', tags: ['material', 'material:firewood', 'fuel', 'sold:gear', 'sold:smith'], description: 'Split down the grain and ready to stack.' },
  { id: 'sticks', label: 'Bundle of sticks', price: 1, size: 'small', weightKg: 0.8, shape: 'firewood', tags: ['material', 'material:stick', 'fuel'], description: 'Small branches, tied up with one of their own.' },
]; // prettier-ignore
/** It was made for trees, and does worse to people. The second is what a training yard lends. */
const AXES: readonly Weapon[] = [
  { id: 'axe', label: 'Felling axe', swing: { cut: 64, pierce: 0, blunt: 34 }, thrust: { cut: 0, pierce: 0, blunt: 18 }, reach: 0.72, heft: 1.45, look: 'steel', head: 'axe' },
  { id: 'wooden-axe', label: 'Wooden axe', swing: { cut: 0, pierce: 0, blunt: 30 }, thrust: { cut: 0, pierce: 0, blunt: 15 }, reach: 0.72, heft: 1.2, practice: true, look: 'wood', head: 'axe' },
]; // prettier-ignore
const AXE_FIGHTING: FightingStyle = {
  id: 'axe',
  label: 'Axe',
  description: 'Both hands and all your weight. Slow, short and hard to stop, and a poor thing to guard with.',
  weapons: ['axe'],
  practice: 'wooden-axe',
  hands: 2,
  guard: 'parry-staff',
  hold: 'two',
  strokes: { high: 'Chop', side: 'Swing', low: 'Hook low', thrust: 'Shove' },
  guards: ['Block high', 'Block low'],
  pace: 1.3,
};
/** What can be planted, and the tree it becomes. */
const SAPLINGS = { 'sapling-oak': 'oak', 'sapling-lime': 'tree', 'sapling-birch': 'birch', 'sapling-pine': 'pine' } as const;

const tagged = (game: Game, who: Id, tag: string): boolean => !!workingTool(game, who, tag);

export type Job = 'fell' | 'limb' | 'saw' | 'split';
/** The best thing they carry for a job, and how long it takes with it; null without anything. */
export function toolFor(game: Game, who: Id, job: Job): { tool: 'axe' | 'saw' | 'chainsaw'; pace: number } | null {
  const [axe, saw, chain] = ['tool:axe', 'tool:saw', 'tool:chainsaw'].map((t) => tagged(game, who, t));
  if (chain && job !== 'split') return { tool: 'chainsaw', pace: 0.25 };
  // An electric one with nothing in it cuts nothing.
  if (saw && job === 'saw') return { tool: 'saw', pace: 1 };
  if (axe && job !== 'saw') return { tool: 'axe', pace: 1 };
  if (saw && job !== 'split') return { tool: 'saw', pace: 1.35 };
  return axe ? { tool: 'axe', pace: 1.6 } : null;
}
const NEEDS: Record<Job, string> = {
  fell: 'You need an axe or a saw.',
  limb: 'You need an axe or a saw.',
  saw: 'You need a saw, or an axe and more patience.',
  split: 'You need an axe.',
};

const five = (m: number) => Math.max(5, Math.round(m / 5) * 5);
/** Minutes a job takes this person. */
export function minutesOn(game: Game, who: Id, job: Job, work: number): number {
  const t = toolFor(game, who, job);
  return five(work * (t?.pace ?? 1) * (1.25 - Math.min(100, game.stat(who, FELLING)) / 200));
}
/** How a thing in the way is called, and how big a job it is to mend. */
const THINGS: Record<string, [name: string, size: number]> = {
  'street-lamp': ['a street lamp', 2.7],
  signpost: ['a signpost', 0.5],
  bench: ['a bench', 0.75],
  fence: ['a fence', 0.35],
  hydrant: ['a fire hydrant', 1.6],
};
/** Hours until somebody comes and clears a road. */
const ROAD_HOURS = 6;
const hardness = (t: { kind: string }) => KINDS[t.kind]?.hard ?? 1;

export const timber: ModDefinition = {
  id: 'timber',
  name: 'Woodcutting',
  version: '0.1.0',
  description: 'Climb trees, cut boughs off them, fell them where you want them to fall, saw them up, split them or cut planks, and plant another.',
  requires: { 'core-life': '^0.3.2' },
  optional: { crafting: '^0.1.0', combat: '^0.2.1', transport: '^0.1.1', power: '^0.1.0' },
  tags: ['countryside'],
  setup(api) {
    const items: ItemDef[] = [
      ...wares,
      ...Object.entries(SAPLINGS).map(([id, kind]): ItemDef => ({
        id,
        label: `${KINDS[kind]!.label} sapling`,
        price: 6,
        size: 'medium',
        weightKg: 1.5,
        shape: 'plant',
        tags: ['sapling', 'sold:gear', 'sold:smith', 'sold:groceries'],
        description: 'Knee high, with its roots in damp sacking.',
      })),
    ];
    for (const i of items) if (!api.content.items.has(i.id)) api.item(i);
    if (!api.content.items.has(PLANKS))
      api.item({ id: PLANKS, label: 'Planks', price: 3, tags: ['material', 'material:wood'], description: 'Sawn boards, most of them straight.' });
    api.registry<Rechargeable>('rechargeables').add({ id: 'electric-chainsaw', label: 'the electric chainsaw', hours: 1.5, runs: 45 });
    const goods = api.registry<TradeGoods>('trade-goods');
    for (const id of [LOG, FIREWOOD, PLANKS, 'sticks']) goods.add({ id, buyers: ['shop:gear', 'shop:smith', 'market'] });
    if (api.isLoaded('combat')) {
      for (const w of AXES) api.registry<Weapon>('weapons').add(w);
      api.registry<FightingStyle>('fighting-styles').add(AXE_FIGHTING);
    }
    registerActionCategory(api, { id: 'Woodcutting', group: 'living', order: 125, description: 'Felling trees, and what becomes of them' });
    api.worldOption({
      id: 'timber.regrowth',
      label: 'How fast felled trees grow back',
      type: 'select',
      default: 'story',
      anytime: true,
      description: 'Trees you plant yourself grow either way.',
      options: [
        { value: 'story', label: 'In about six weeks' },
        { value: 'slow', label: 'In about nine months' },
        { value: 'real', label: 'As long as it really takes' },
        { value: 'never', label: 'Not unless you plant one' },
      ],
    });
    api.worldOption({
      id: DAMAGE,
      label: 'Trees can come down on things',
      type: 'boolean',
      default: true,
      anytime: true,
      description:
        'A tree can be felled onto a road, a car or a roof, and then it has to be paid for. Otherwise it only goes where nothing is in the way.',
    });
    registerClimbing(api);
    api.stat({
      id: FELLING,
      label: 'Woodcutting',
      kind: 'skill',
      skill: { category: 'Professional' },
      min: 0,
      max: 100,
      initial: 3,
      format: 'level',
    });
    api.event<{ tree: CutTree } | { gone: string[] }>({
      id: 'timber.tree',
      noise: true,
      reduce(world, d) {
        const all = { ...cutTrees(world) };
        if ('tree' in d) all[d.tree.id] = d.tree;
        else for (const id of d.gone) delete all[id];
        world.flags.timber = all as never;
      },
    });
    api.system({
      id: 'timber.grown',
      every: MINUTES_PER_DAY,
      offset: 300,
      run(game) {
        // One that is a tree again needs no note any more, unless there would be none without it.
        const all = Object.values(cutTrees(game.world));
        const gone = all.filter((t) => !t.planted && (healed(game.world, t) || grownBack(game.world, t) === 1));
        for (const { lost: _grown, ...t } of all.filter((q) => q.planted && healed(game.world, q)))
          game.emit('timber.tree', { tree: { ...t, stage: 'young', at: game.world.time - 10_000 * MINUTES_PER_DAY } });
        if (gone.length) game.emit('timber.tree', { gone: gone.map((t) => t.id) });
      },
    });
    api.system({
      id: 'timber.roads',
      every: 60,
      offset: 45,
      run(game) {
        if (game.world.flags.worldKit === 'ruined') return;
        for (const t of Object.values(cutTrees(game.world))) {
          if (!t.blocks || (t.stage !== 'down' && t.stage !== 'limbed') || game.world.time - t.at < ROAD_HOURS * 60) continue;
          const { blocks: _clear, rest: _up, way = 0, ...rest } = t;
          game.emit('timber.tree', { tree: { ...rest, stage: 'stump', at: game.world.time } });
          const by = t.by && game.world.characters[t.by]?.isPlayer ? t.by : undefined;
          if (!by) continue;
          breakThing(game, {
            what: 'thing',
            name: 'clearing your tree away',
            x: t.x + Math.sin(way) * t.h,
            z: t.z + Math.cos(way) * t.h,
            size: 0.5,
            by,
          });
          game.narrate(say(game, 'timber.cleared', { tree: KINDS[t.kind]?.label.toLowerCase() ?? 'tree' }, { who: by }), 'info');
        }
      },
    });

    const base = { category: 'Woodcutting' } as const;
    const me = (ctx: ActionCtx) => ctx.actor.id;
    const trees = (ctx: ActionCtx) => (ctx.actor.isPlayer ? treesHere(ctx.game, me(ctx)) : []);
    type Here = TreeHere;
    const isUp = (ctx: ActionCtx) => (t: Here) => isStanding(ctx.game.world, t);
    /** How high up in a tree they are; 0 with their feet on the ground. */
    const aloft = (ctx: ActionCtx): number => {
      const pos = worldPositionOf(ctx.game.world, me(ctx));
      return (pos?.tree && pos.up) || 0;
    };
    /** From the ground: nobody fells the tree they are sitting in. */
    const below = (ctx: ActionCtx) => (aloft(ctx) ? [] : trees(ctx));
    const harm = (game: Game) => game.option<boolean>(DAMAGE);
    const ruined = (game: Game) => game.world.flags.worldKit === 'ruined';
    const towns = (game: Game, t: Here) => t.standing === 'town' && !ruined(game);
    /** What a tree would come down on, that way. */
    const hitsOf = (game: Game, t: Here, way: number) => (harm(game) ? t.hits.filter((h) => h.eighth === eighthOf(way)) : []);
    const calledOf = (game: Game, who: Id, h: Hit): string => {
      const place = h.place ? game.world.places[h.place] : undefined;
      if (h.what === 'road') return `the ${h.ref ?? 'road'}`;
      if (h.what === 'roof') return !place ? 'a house' : game.char(who).homeId === place.id ? 'your own home' : place.name;
      if (h.what === 'car') return 'somebody’s car';
      if (h.what === 'line') return 'a power line';
      if (h.what === 'thing') return THINGS[h.ref ?? '']?.[0] ?? 'something that isn’t yours';
      const v = vehiclesOf(game, who).find((q) => q.uid === h.ref);
      return `your ${(v && vehicleDefs(game).get(v.kind)?.label.toLowerCase()) || 'vehicle'}`;
    };
    /** "the road and your car", the worst first. */
    const WORST: Hit['what'][] = ['roof', 'mine', 'car', 'line', 'thing', 'road'];
    const onto = (ctx: ActionCtx, hits: readonly Hit[]): string => {
      const all = [...new Set([...hits].sort((a, b) => WORST.indexOf(a.what) - WORST.indexOf(b.what)).map((h) => calledOf(ctx.game, me(ctx), h)))];
      return all.length > 1 ? `${all.slice(0, 2).join(' and ')}` : (all[0] ?? '');
    };
    const bare = (ctx: ActionCtx) => (t: Here) => t.cut?.stage === 'stump' && grownBack(ctx.game.world, t.cut) === null;
    const at = (stage: CutTree['stage']) => (t: Here) => t.cut?.stage === stage;
    const chosen = (ctx: ActionCtx) => trees(ctx).find((t) => t.id === ctx.variant?.key.split('/')[0]);
    const name = (t: { kind: string }) => (KINDS[t.kind] as TreeKind).label.toLowerCase();
    const tired = (ctx: ActionCtx) => ctx.game.stat(me(ctx), 'need.energy') < 10 && 'You are too tired to swing anything sharp.';
    const ready = (ctx: ActionCtx, job: Job): string | true => (toolFor(ctx.game, me(ctx), job) ? tired(ctx) || true : NEEDS[job]);
    const work = (ctx: ActionCtx, m: number, byHand = false) => {
      const chain = workingTool(ctx.game, me(ctx), 'tool:chainsaw');
      if (chain && !byHand) useCharge(ctx.game, me(ctx), chain, m);
      ctx.game.addStats(me(ctx), {
        'need.energy': (-20 * m) / 60,
        'need.hygiene': (-14 * m) / 60,
        'need.fun': (2 * m) / 60,
        [FELLING]: (Math.max(0.5, 5 - ctx.game.stat(me(ctx), FELLING) / 25) * m) / 60,
      });
    };
    const set = (game: Game, t: Here, stage: CutTree['stage'], way?: number, more: Partial<CutTree> = {}) => {
      const was = t.cut;
      const full = was?.full ?? t.h;
      game.emit('timber.tree', {
        tree: {
          id: t.id, kind: t.kind, x: t.x, z: t.z, h: stage === 'notched' ? t.h : (was?.h ?? t.h), full, stage, at: game.world.time, by: game.player.id,
          ...(way === undefined ? {} : { way: Math.round(way * 1000) / 1000 }), ...(was?.planted ? { planted: true as const } : {}),
          ...(was?.lost && stage !== 'stump' ? { lost: was.lost } : {}), ...(stage === 'limbed' && was?.blocks ? { blocks: true as const } : {}), ...(stage === 'limbed' && was?.rest ? { rest: was.rest } : {}), ...more,
        },
      }); // prettier-ignore
    };
    const others = (game: Game, who: Id) =>
      Object.values(game.world.characters).filter(
        (c) => c.id !== who && c.isPlayer && !isAway(game.world, c.id) && worldPositionOf(game.world, c.id)?.room === null,
      );
    /** Who would be hit. */
    const inTheWay = (ctx: ActionCtx, t: Here, way: number): string | null => {
      const { game } = ctx;
      const pos = worldPositionOf(game.world, me(ctx));
      if (pos && under(t, way, pos)) return 'You are standing where it will come down.';
      const up = others(game, me(ctx)).find((c) => worldPositionOf(game.world, c.id)?.tree === t.id);
      if (up) return `${up.name} is up in it.`;
      const who = others(game, me(ctx)).find((c) => under(t, way, worldPositionOf(game.world, c.id)!));
      return who ? `${who.name} is standing where it will come down.` : null;
    };

    // The notch settles which way it goes.
    const SIDES = ['Straight away from you', 'Away, to your left', 'To your left', '', '', '', 'To your right', 'Away, to your right'];
    const aheadOf = (ctx: ActionCtx, t: Here): number => {
      const pos = worldPositionOf(ctx.game.world, me(ctx));
      return pos ? eighthOf(Math.atan2(t.x - pos.x, t.z - pos.z)) : 0;
    };
    api.action({
      ...base,
      id: 'timber.notch',
      label: 'Cut a notch',
      primary: true,
      visible: (ctx) => below(ctx).some(isUp(ctx)),
      variants(ctx): ActionVariant[] {
        return below(ctx).filter(isUp(ctx)).flatMap((t) => {
          const all = SIDES.flatMap((side, i) => {
            const eighth = (aheadOf(ctx, t) + i) % 8;
            const hits = hitsOf(ctx.game, t, wayOf(eighth));
            if (!side || !(t.clear & (1 << eighth) || hits.length)) return [];
            const label = `Notch the ${name(t)}: ${side.toLowerCase()}${hits.length ? `, onto ${onto(ctx, hits)}` : ''}`;
            const costs = hits.some((h) => h.what !== 'road' && h.what !== 'mine') && !ruined(ctx.game) ? ' You will have to pay for that.' : '';
            return [{ key: `${t.id}/${eighth}`, label, description: `It falls toward the notch.${costs}`, risky: hits.length > 0 }];
          });
          // What does no harm comes first.
          return all.sort((a, b) => Number(a.risky) - Number(b.risky)).map(({ risky: _, ...v }) => v);
        }); // prettier-ignore
      },
      available(ctx) {
        const t = ctx.variant ? chosen(ctx) : below(ctx).find(isUp(ctx));
        if (t && towns(ctx.game, t) && !harm(ctx.game)) return 'That one belongs to the town. Trees outside it are nobody’s in particular.';
        if (t && !t.clear && !(harm(ctx.game) && t.hits.length)) return 'There is no way to bring it down here without hitting something.';
        return ready(ctx, 'fell');
      },
      minutes: (ctx) => {
        const t = chosen(ctx);
        return t ? minutesOn(ctx.game, me(ctx), 'fell', girthOf(t) * 0.3 * hardness(t)) : 10;
      },
      tick: work,
      perform(ctx) {
        const t = chosen(ctx);
        if (!t) return;
        set(ctx.game, t, 'notched', wayOf(Number(ctx.variant!.key.split('/')[1])));
        ctx.game.narrate(say(ctx.game, 'timber.notch', { tree: name(t) }, { who: me(ctx) }), 'info');
        if (towns(ctx.game, t)) ctx.game.narrate('It is the town’s tree, not yours. Bringing it down will cost you.', 'warn');
      },
    });
    const each = (ctx: ActionCtx, which: (t: Here) => boolean, label: (t: Here) => string): ActionVariant[] =>
      trees(ctx).filter(which).map((t) => ({ key: t.id, label: label(t) })); // prettier-ignore

    /** What a tree does to whatever it comes down on, and who hears about it. */
    const landOn = (game: Game, who: Id, t: Here, way: number, hits: readonly Hit[], wind = false): void => {
      const by = wind ? {} : { by: who };
      const heavy = 0.6 + girthOf(t) / 70;
      const owed: string[] = [];
      for (const h of hits) {
        const it = calledOf(game, who, h);
        const says = (kind: string) => game.narrate(say(game, `timber.hit.${kind}`, { it, tree: name(t) }, { who }), 'bad');
        if (h.what === 'road') says('road');
        else if (h.what === 'mine') {
          says('car');
          if (h.ref && game.content.isLoaded('transport')) breakVehicle(game, who, h.ref, wind ? 'The wind' : `The ${name(t)} you felled`);
        } else if (h.what === 'line') {
          says('line');
          const at = { x: Math.round(h.x * 10) / 10, z: Math.round(h.z * 10) / 10 };
          if (h.ref && game.content.isLoaded('power') && !faultsOf(game.world).some((f) => f.id === h.ref))
            breakLine(game, h.ref, 'tree', { ...at, ...by });
          if (wind) continue;
          if (breakThing(game, { what: 'thing', name: 'the power line you brought down', ...at, size: 3, by: who }).owed) owed.push(it);
        } else {
          const size = h.what === 'thing' ? (THINGS[h.ref ?? '']?.[1] ?? 0.5) : heavy;
          // A house too tall to fall over is hit as high up as the tree is long.
          const reach = CUT_AT + Math.sqrt(Math.max(0, (t.h * 0.92) ** 2 - h.far ** 2));
          const landed = {
            x: Math.round((t.x + Math.sin(way) * h.far) * 100) / 100,
            z: Math.round((t.z + Math.cos(way) * h.far) * 100) / 100,
            y: Math.round(Math.min(h.up, reach) * 100) / 100,
          };
          const b = breakThing(game, {
            what: h.what,
            name: h.what === 'roof' ? `the damage to ${it}` : it,
            x: h.x,
            z: h.z,
            way,
            hit: landed,
            size,
            ...by,
            ...(h.place ? { place: h.place } : {}),
          });
          says(h.what);
          if (b.owed) owed.push(it);
        }
      }
      if (!wind && towns(game, t)) {
        breakThing(game, { what: 'tree', name: 'one of the town’s trees', x: t.x, z: t.z, size: heavy, by: who });
        owed.push('the tree');
      }
      if (!owed.length) return;
      for (const c of game.presentAt(game.char(who).location, who))
        game.remember(c.id, [who], `Saw ${game.char(who).name} bring a tree down on ${owed[0]}.`, { kind: 'life', salience: 5 });
      game.narrate('It didn’t go unheard. You are asked for your name, and told what it will cost: you have three days to pay.', 'warn');
    };

    // A gale does it too. It needs no permission, but it never takes anybody's head off.
    api.system({
      id: 'timber.gale',
      every: 60,
      offset: 30,
      run(game) {
        if (!isStormy(game.world) || !harm(game)) return;
        const dice = diceFor(game, 'timber.gale');
        const done = new Set<string>();
        for (const c of Object.values(game.world.characters)) {
          if (!c.isPlayer || isAway(game.world, c.id)) continue;
          for (const t of treesInGale(game, c.id)) {
            const [luck, turn, which] = [dice.next(), dice.next(), dice.next()];
            if (done.has(t.id) || !isWhole(game.world, t)) continue;
            done.add(t.id);
            const people = Object.values(game.world.characters).flatMap((q) => {
              const pos = q.isPlayer ? worldPositionOf(game.world, q.id) : undefined;
              return pos?.room === null ? [pos] : [];
            });
            if (people.some((p) => p.tree === t.id)) continue;
            if (luck < (t.kind === 'dead-tree' ? 0.16 : 0.05)) {
              const ways = Array.from({ length: 8 }, (_, i) => (i + Math.floor(turn * 8)) % 8).filter(
                (e) => (t.clear & (1 << e) || t.hits.some((h) => h.eighth === e)) && !people.some((p) => under(t, wayOf(e), p)),
              );
              if (!ways.length) continue;
              const way = wayOf(ways[0]!);
              const hits = hitsOf(game, t, way);
              const rest = Math.round(restOn(t, hits) * 1000) / 1000;
              const blocks = hits.some((h) => h.what !== 'thing' && h.what !== 'mine') || t.standing === 'town';
              set(game, t, 'down', way, { by: undefined, ...(blocks ? { blocks: true } : {}), ...(rest < 1.5 ? { rest } : {}) });
              game.narrate(say(game, 'timber.gale.tree', { tree: name(t) }, { who: c.id }), 'warn');
              landOn(game, c.id, t, way, hits, true);
            } else if (luck < 0.2 && t.boughs.length) {
              const b = t.boughs[Math.floor(which * t.boughs.length)]!;
              set(game, t, 'pruned', undefined, { by: undefined, lost: (t.cut?.lost ?? 0) | (1 << b.n) });
              game.narrate(say(game, 'timber.gale.bough', { tree: name(t) }, { who: c.id }), 'info');
            }
          }
        }
      },
    });

    api.action({
      ...base,
      id: 'timber.fell',
      label: 'Fell it',
      primary: true,
      visible: (ctx) => below(ctx).some(at('notched')),
      variants: (ctx) =>
        each(ctx, at('notched'), (t) => {
          const hits = hitsOf(ctx.game, t, t.cut!.way ?? 0);
          return `Fell the ${name(t)}${hits.length ? ` onto ${onto(ctx, hits)}` : ''}`;
        }),
      available(ctx) {
        const t = ctx.variant ? chosen(ctx) : trees(ctx).find(at('notched'));
        return (t && inTheWay(ctx, t, t.cut!.way ?? 0)) || ready(ctx, 'fell');
      },
      minutes: (ctx) => {
        const t = chosen(ctx);
        return t ? minutesOn(ctx.game, me(ctx), 'fell', girthOf(t) * 0.45 * hardness(t)) : 15;
      },
      tick: work,
      perform(ctx) {
        const { game } = ctx;
        const t = chosen(ctx);
        if (!t?.cut) return;
        // A beginner's cut is not quite level, and the tree goes a little to one side.
        const dice = diceFor(game, `timber|${t.id}`);
        const loose = Math.max(0.03, 0.55 * (1 - game.stat(me(ctx), FELLING) / 60));
        const meant = t.cut.way ?? 0;
        const went = meant + (dice.next() + dice.next() - 1) * loose;
        const safe = (!!(t.clear & (1 << eighthOf(went))) || eighthOf(went) === eighthOf(meant)) && !inTheWay(ctx, t, went);
        const way = safe ? went : meant;
        const hits = hitsOf(game, t, way);
        const rest = Math.round(restOn({ h: t.cut.h }, hits) * 1000) / 1000;
        set(game, t, 'down', way, {
          ...(hits.some((h) => h.what === 'road' || ((h.what === 'roof' || h.what === 'car') && h.place !== game.char(me(ctx)).homeId))
            ? { blocks: true }
            : {}),
          ...(rest < 1.5 ? { rest } : {}),
        });
        game.narrate(say(game, safe && Math.abs(went - meant) > 0.22 ? 'timber.askew' : 'timber.down', { tree: name(t) }, { who: me(ctx) }), 'good');
        game.addStats(me(ctx), { 'need.fun': 5 });
        landOn(game, me(ctx), t, way, hits);
      },
    });

    /** The boughs they can get a saw to from where they are. */
    const inReach = (ctx: ActionCtx, t: Here): Bough[] => {
      const up = aloft(ctx);
      return t.boughs.filter((b) => (up ? b.y > up - 0.2 && b.y < up + 2 : b.y <= REACH_UP));
    };
    const prunable = (ctx: ActionCtx) => trees(ctx).filter((t) => isWhole(ctx.game.world, t) && inReach(ctx, t).length > 0);
    const ROUND = ['on the far side', 'far left', 'on your left', 'near left', 'on your side', 'near right', 'on your right', 'far right'];
    const boughOf = (ctx: ActionCtx, t: Here | undefined) => t?.boughs.find((b) => `${b.n}` === ctx.variant?.key.split('/')[1]);
    /** Where a bough lands: under where it was, a step out. */
    const drops = (t: Here, b: Bough) => ({ x: t.x + Math.sin(wayOf(b.eighth)) * 1.1, z: t.z + Math.cos(wayOf(b.eighth)) * 1.1 });
    api.action({
      ...base,
      id: 'timber.prune',
      label: 'Cut a bough off',
      visible: (ctx) => prunable(ctx).length > 0 && !!toolFor(ctx.game, me(ctx), 'limb'),
      variants: (ctx) =>
        prunable(ctx).flatMap((t) =>
          inReach(ctx, t).map((b) => ({
            key: `${t.id}/${b.n}`,
            label: `Cut off the bough ${ROUND[(b.eighth - aheadOf(ctx, t) + 8) % 8]}, ${b.y.toFixed(1)} m up`,
          })),
        ),
      available(ctx) {
        const { game } = ctx;
        const t = chosen(ctx);
        const b = boughOf(ctx, t);
        if (t && towns(game, t)) return 'It is the town’s tree, and so are its boughs.';
        if (aloft(ctx) && toolFor(game, me(ctx), 'limb')?.tool === 'chainsaw' && !isRoped(game, me(ctx)))
          return 'Not one-handed with a chainsaw. Tie yourself in with a rope, or leave it on the ground.';
        if (t && b) {
          const spot = drops(t, b);
          const beneath = others(game, me(ctx)).find((c) => {
            const pos = worldPositionOf(game.world, c.id)!;
            return !pos.tree && Math.hypot(pos.x - spot.x, pos.z - spot.z) < 1.4;
          });
          if (beneath) return `${beneath.name} is standing right under it.`;
        }
        return ready(ctx, 'limb');
      },
      minutes: (ctx) => {
        const t = chosen(ctx);
        const b = boughOf(ctx, t);
        return t && b ? minutesOn(ctx.game, me(ctx), 'limb', (2 + b.thick * 0.2) * hardness(t) * (aloft(ctx) ? 1.4 : 1)) : 10;
      },
      tick: work,
      perform(ctx) {
        const { game } = ctx;
        const t = chosen(ctx);
        const b = boughOf(ctx, t);
        if (!t || !b) return;
        const lost = (t.cut?.lost ?? 0) | (1 << b.n);
        set(game, t, 'pruned', undefined, { lost });
        const { x, z } = drops(t, b);
        const id = nextPileId(game);
        game.emit('world.ground.add', {
          id,
          place: game.char(me(ctx)).location,
          room: null,
          x: Math.round(x * 100) / 100,
          z: Math.round(z * 100) / 100,
        });
        const [item, qty]: [Id, number] = b.thick >= 14 ? [FIREWOOD, Math.round(b.thick / 7)] : ['sticks', 1];
        give(game, me(ctx), item, qty);
        game.emit('storage.transfer', { who: me(ctx), from: 'person', to: `ground:${id}`, item, qty });
        game.narrate(say(game, aloft(ctx) ? 'timber.prune.up' : 'timber.prune', { tree: name(t) }, { who: me(ctx) }), 'good');
      },
    });

    // Where there is a tree to walk up to, the view climbs it hand over hand instead.
    api.action({
      ...base,
      id: 'timber.climb',
      label: 'Climb it',
      visible: (ctx) => below(ctx).some((t) => climbable(ctx.game, t)),
      variants: (ctx) => below(ctx).filter((t) => climbable(ctx.game, t)).map((t) => ({ key: t.id, label: `Climb the ${name(t)}` })), // prettier-ignore
      available(ctx) {
        const t = chosen(ctx);
        return (t && climbReason(ctx.game, me(ctx), t)) || true;
      },
      minutes: 20,
      perform(ctx) {
        const { game } = ctx;
        const t = chosen(ctx);
        if (!t) return;
        const top = topOf(t);
        for (let m = 1; m <= top * 2; m++)
          if (climbed(game, me(ctx), t)) {
            const up = m <= top ? m : top * 2 - m;
            if (fellFrom(game, me(ctx), up) !== 'held') return;
          }
        game.addStats(me(ctx), { 'need.fun': 6 });
        game.narrate(say(game, 'timber.climb', {}, { who: me(ctx) }), 'good');
      },
    });

    const give = (game: Game, who: Id, item: Id, n: number) => game.give(who, item, n);
    api.action({
      ...base,
      id: 'timber.limb',
      label: 'Trim the branches off',
      primary: true,
      visible: (ctx) => below(ctx).some(at('down')),
      variants: (ctx) => each(ctx, at('down'), (t) => `Trim the ${name(t)}`),
      available: (ctx) => ready(ctx, 'limb'),
      minutes: (ctx) => {
        const t = chosen(ctx);
        return t ? minutesOn(ctx.game, me(ctx), 'limb', t.cut!.h * 2.4) : 15;
      },
      tick: work,
      perform(ctx) {
        const t = chosen(ctx);
        if (!t?.cut) return;
        set(ctx.game, t, 'limbed', t.cut.way);
        const n = sticksIn(t.cut);
        give(ctx.game, me(ctx), 'sticks', n);
        ctx.game.narrate(
          `${say(ctx.game, 'timber.limb', { tree: name(t) }, { who: me(ctx) })} You tie up ${n === 1 ? 'a bundle' : `${n} bundles`} of sticks.`,
          'good',
        );
      },
    });

    api.action({
      ...base,
      id: 'timber.buck',
      label: 'Saw it into logs',
      primary: true,
      visible: (ctx) => below(ctx).some(at('limbed')),
      variants: (ctx) => each(ctx, at('limbed'), (t) => `Saw the ${name(t)} into ${logsIn(t.cut!) === 1 ? 'a log' : `${logsIn(t.cut!)} logs`}`),
      available: (ctx) => ready(ctx, 'saw'),
      minutes: (ctx) => {
        const t = chosen(ctx);
        return t ? minutesOn(ctx.game, me(ctx), 'saw', logsIn(t.cut!) * 9 * hardness(t)) : 20;
      },
      tick: work,
      perform(ctx) {
        const { game } = ctx;
        const t = chosen(ctx);
        if (!t?.cut) return;
        const way = t.cut.way ?? 0;
        const n = logsIn(t.cut);
        set(game, t, 'stump');
        // They lie where the trunk lay.
        const far = Math.min(1.4, t.cut.h * 0.35);
        const [x, z] = [t.x + Math.sin(way) * far, t.z + Math.cos(way) * far].map((v) => Math.round(v * 100) / 100);
        const id = nextPileId(game);
        game.emit('world.ground.add', { id, place: game.char(me(ctx)).location, room: null, x: x!, z: z! });
        give(game, me(ctx), LOG, n);
        // Rolled off the trunk where they were cut, however far along it that was.
        game.emit('storage.transfer', { who: me(ctx), from: 'person', to: `ground:${id}`, item: LOG, qty: n });
        game.narrate(
          `${say(game, 'timber.buck', { tree: name(t) }, { who: me(ctx) })} ${n === 1 ? 'One log lies' : `${n} logs lie`} beside the stump.`,
          'good',
        );
      },
    });

    /** Logs to hand: carried, or in a pile at their feet. */
    const logs = (ctx: ActionCtx) => {
      const piles = pilesHere(ctx.game).filter((p) => p.items.some((i) => i.id === LOG));
      return { held: ctx.game.has(me(ctx), LOG), piles, n: ctx.game.has(me(ctx), LOG) + piles.reduce((n, p) => n + containerItemCount(ctx.game, `ground:${p.id}`, LOG), 0) }; // prettier-ignore
    };
    const useUp = (ctx: ActionCtx, n: number): number => {
      const { game } = ctx;
      const { piles, held } = logs(ctx);
      let left = n;
      for (const p of piles) {
        const take = Math.min(left, containerItemCount(game, `ground:${p.id}`, LOG));
        if (take <= 0) continue;
        transferStorageItem(game, me(ctx), `ground:${p.id}`, 'person', LOG, take);
        if (p.items.length === 1 && p.items[0]!.qty === take) game.emit('world.ground.remove', { id: p.id });
        game.give(me(ctx), LOG, -take);
        left -= take;
      }
      const own = Math.min(left, held);
      if (own) game.give(me(ctx), LOG, -own);
      return n - left + own;
    };
    const many = (ctx: ActionCtx, one: string, all: string): ActionVariant[] => {
      const { n } = logs(ctx);
      return [{ key: '1', label: one }, ...(n > 1 ? [{ key: 'all', label: `${all} (${n})` }] : [])];
    };
    const count = (ctx: ActionCtx) => (ctx.variant?.key === 'all' ? logs(ctx).n : 1);
    const cutUp = (id: string, job: Job, label: string, each: number, one: string, all: string, item: Id, n: number) =>
      api.action({
        ...base,
        id,
        label,
        visible: (ctx) => !!ctx.actor.isPlayer && logs(ctx).n > 0,
        variants: (ctx) => many(ctx, one, all),
        available: (ctx) => ready(ctx, job),
        minutes: (ctx) => minutesOn(ctx.game, me(ctx), job, each * count(ctx)),
        tick: (ctx, m) => work(ctx, m, job === 'split'),
        perform(ctx) {
          const got = useUp(ctx, count(ctx)) * n;
          if (!got) return;
          give(ctx.game, me(ctx), item, got);
          ctx.game.narrate(`${say(ctx.game, id, {}, { who: me(ctx) })} ${ctx.game.content.items.require(item).label} ×${got}.`, 'good');
        },
      });
    cutUp('timber.split', 'split', 'Split logs', 9, 'Split a log', 'Split them all', FIREWOOD, 6);
    cutUp('timber.planks', 'saw', 'Saw planks', 34, 'Saw a log into planks', 'Saw them all into planks', PLANKS, 4);

    api.action({
      ...base,
      id: 'timber.plant',
      label: 'Plant a sapling',
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        Object.keys(SAPLINGS).some((s) => ctx.game.has(me(ctx), s) > 0) &&
        (!!soilHere(ctx.game, me(ctx)) || trees(ctx).some(bare(ctx))),
      variants: (ctx) =>
        Object.entries(SAPLINGS).flatMap(([s, kind]) =>
          ctx.game.has(me(ctx), s) > 0 ? [{ key: s, label: `Plant ${kind === 'oak' ? 'an' : 'a'} ${KINDS[kind]!.label.toLowerCase()}` }] : [],
        ),
      minutes: 15,
      tick: (ctx, m) => ctx.game.addStats(me(ctx), { 'need.energy': (-10 * m) / 60, 'need.hygiene': (-12 * m) / 60, 'need.fun': (8 * m) / 60 }),
      perform(ctx) {
        const { game } = ctx;
        const stump = trees(ctx).find(bare(ctx));
        const spot = stump ?? soilHere(game, me(ctx));
        const sapling = ctx.variant?.key as keyof typeof SAPLINGS | undefined;
        if (!spot || !sapling || !SAPLINGS[sapling]) return;
        const kind = SAPLINGS[sapling];
        game.give(me(ctx), sapling, -1);
        const { tall } = KINDS[kind]!;
        // Another kind in the old one's place is one that would not be there without this.
        const own = !!stump && !stump.cut?.planted && stump.kind === kind;
        game.emit('timber.tree', {
          tree: {
            id: treeId(spot.x, spot.z),
            kind,
            x: spot.x,
            z: spot.z,
            h: tall,
            full: own ? stump.cut!.full : tall,
            stage: 'young',
            at: game.world.time,
            by: me(ctx),
            ...(own ? {} : { planted: true }),
          },
        });
        game.narrate(say(game, 'timber.plant', { tree: name({ kind }) }, { who: me(ctx) }), 'good');
      },
    });

    // For views without a wood to walk into.
    const today = (game: Game) => Math.floor(game.world.time / MINUTES_PER_DAY);
    api.action({
      ...base,
      id: 'timber.windfall',
      label: 'Cut up a fallen tree outside town',
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        (!ctx.place.rooms?.length || worldPositionOf(ctx.game.world, me(ctx))?.room === null) &&
        !['station', 'otherworld', 'lunar', 'martian'].includes(
          String(groundAt(ctx.game.world, ctx.place.id)?.kit ?? ctx.game.world.flags.worldKit),
        ) &&
        !!toolFor(ctx.game, me(ctx), 'saw'),
      available: (ctx) => (ctx.actor.flags.windfall === today(ctx.game) ? 'You have had what the wind brought down today.' : tired(ctx) || true),
      minutes: (ctx) => minutesOn(ctx.game, me(ctx), 'saw', 90),
      perform(ctx) {
        const { game } = ctx;
        work(ctx, minutesOn(game, me(ctx), 'saw', 90));
        game.setFlag(me(ctx), 'windfall', today(game));
        game.give(me(ctx), FIREWOOD, 6);
        game.give(me(ctx), 'sticks', 2);
        game.narrate(say(game, 'timber.windfall', {}, { who: me(ctx) }), 'good');
      },
    });

    api.text('timber.windfall', [
      'The last storm did the felling for you. You come back with an armful and sawdust in your sleeves.',
      'A birch, down across a ditch and dry already. You take what you can carry.',
    ]);
    api.text('timber.notch', [
      'Two cuts, one flat and one slanting, and a wedge of wood drops out at your feet. That is the side it will go.',
      'You take a mouth out of the {tree}, a third of the way through. It hasn’t noticed yet.',
    ]);
    api.text('timber.down', [
      'A creak, then a crack, and the {tree} goes over exactly where you meant it to. The ground jumps.',
      'The top moves first, slowly, then all of it at once. When the leaves stop hissing it is very quiet.',
    ]);
    api.text('timber.askew', [
      'It twists on the stump and comes down well to one side of where you wanted it. You were right to step back.',
      'The {tree} has ideas of its own about where to lie. Next time, a more even cut.',
    ]);
    api.text('timber.cleared', [
      'Your {tree} was in the way, so people have come and sawn it up. It took three of them most of a morning, and the bill has your name on it.',
      'Somebody has cut your {tree} up and dragged it off. They left you the bill.',
    ]);
    api.text('timber.hit.road', [
      'It lies right across the road. Nothing is getting past until somebody saws it up.',
      'The road is shut, by about a tonne of {tree}.',
    ]);
    api.text('timber.hit.roof', [
      'It comes down on {it} with a noise you feel in your teeth. Bits of it go on falling for some time afterwards.',
      'There is a long crack, and then there is a {tree} in {it}.',
    ]);
    api.text('timber.hit.car', [
      'There is a bang, a great deal of glass, and {it} is a good deal lower than it was.',
      'It lands square on {it}. The alarm goes off, and then thinks better of it.',
    ]);
    api.text('timber.hit.line', [
      'It takes the wires with it. There is a blue flash, a bang, and every hum in the street stops.',
      'The wires stretch, and stretch, and then a pole cracks. Something down the road goes dark.',
    ]);
    api.text('timber.gale.tree', [
      'A crack like a shot, over the wind. A {tree} goes down not far from you.',
      'The ground heaves, and a {tree} leans, and keeps leaning. The gale has it.',
    ]);
    api.text('timber.gale.bough', [
      'The wind tears a bough off a {tree}. It lands with a thud you feel.',
      'Something big comes down out of a {tree}, leaves and all.',
    ]);
    api.text('timber.hit.thing', ['It takes {it} down with it.', 'On its way it flattens {it}.']);
    api.text('timber.prune', [
      'A cut from below first, so that it doesn’t tear, and then from above. It drops where you wanted it.',
      'The bough sags, cracks and is on the ground. The {tree} looks a little surprised.',
    ]);
    api.text('timber.prune.up', [
      'You saw at arm’s length and don’t look down. The bough goes, and the whole trunk swings back the other way.',
      'It falls away under you, turning slowly, and takes a surprisingly long time to land.',
    ]);
    api.text('timber.limb', [
      'You work from the butt to the top, always with the trunk between you and the blade.',
      'Branch by branch, the {tree} turns into a pole.',
    ]);
    api.text('timber.buck', ['You saw from the thin end back to the stump.', 'The cuts smell sweet, and the sawdust gets into everything.']);
    api.text('timber.split', ['It opens along the grain with a clean knock.', 'Once you stop hitting the knots it goes quite well.']);
    api.text('timber.planks', ['You saw along the line, and then along the next one.', 'Slow work, but the boards come off flat.']);
    api.text('timber.plant', [
      'You heel the earth in round the {tree} and give it a small, encouraging tug.',
      'A stick with six leaves. Somebody will sit under it one day.',
    ]);
  },
};
