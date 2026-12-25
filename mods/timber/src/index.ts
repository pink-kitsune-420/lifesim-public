// Woodcutting: fell a tree the way it is really done, turn it into logs, firewood and planks, and let it grow back.
// Setting-free: which trees there are is up to the land, and who may cut them is up to where they stand.
import { isAway, MINUTES_PER_DAY, type ActionCtx, type ActionVariant, type Game, type Id, type ItemDef, type ModDefinition } from '@lifesim/engine';
import {
  containerItemCount,
  diceFor,
  nextPileId,
  pilesHere,
  registerActionCategory,
  say,
  transferStorageItem,
  worldPositionOf,
  type TradeGoods,
} from '@lifesim/mod-core-life';
import type { FightingStyle, Weapon } from '@lifesim/mod-combat';
import {
  cutTrees,
  eighthOf,
  girthOf,
  grownBack,
  KINDS,
  logsIn,
  soilHere,
  sticksIn,
  treeId,
  treesHere,
  under,
  wayOf,
  WORTH,
  type CutTree,
  type TreeKind,
} from './trees';

export * from './trees';

export const FELLING = 'skill.woodcutting';
export const LOG = 'log';
export const FIREWOOD = 'firewood';
const PLANKS = 'planks';

const wares: readonly ItemDef[] = [
  { id: 'axe', label: 'Felling axe', price: 34, size: 'large', weightKg: 2.4, tags: ['tool', 'tool:axe', 'sold:gear', 'sold:smith', 'scavenge:tools'], description: 'A long ash handle and a head that wants keeping sharp.' },
  { id: 'bow-saw', label: 'Bow saw', price: 22, size: 'medium', weightKg: 1.1, tags: ['tool', 'tool:saw', 'sold:gear', 'sold:smith', 'scavenge:tools'], description: 'A thin blade held tight in a frame. Slow, quiet and tidy.' },
  { id: 'chainsaw', label: 'Chainsaw', price: 260, size: 'large', weightKg: 5.6, tags: ['tool', 'tool:saw', 'tool:chainsaw', 'sold:gear'], description: 'Does in a minute what an axe does in ten, and lets the whole valley know.' },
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

const tagged = (game: Game, who: Id, tag: string): boolean =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && game.content.items.get(id)?.tags.includes(tag));

export type Job = 'fell' | 'limb' | 'saw' | 'split';
/** The best thing they carry for a job, and how long it takes with it; null without anything. */
export function toolFor(game: Game, who: Id, job: Job): { tool: 'axe' | 'saw' | 'chainsaw'; pace: number } | null {
  const [axe, saw, chain] = ['tool:axe', 'tool:saw', 'tool:chainsaw'].map((t) => tagged(game, who, t));
  if (chain && job !== 'split') return { tool: 'chainsaw', pace: 0.25 };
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
const hardness = (t: { kind: string }) => KINDS[t.kind]?.hard ?? 1;

export const timber: ModDefinition = {
  id: 'timber',
  name: 'Woodcutting',
  version: '0.1.0',
  description: 'Fell a tree where you want it to fall, trim it, saw it up, split it or cut planks, and plant another.',
  requires: { 'core-life': '^0.3.2' },
  optional: { crafting: '^0.1.0', combat: '^0.2.1' },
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
        const gone = Object.values(cutTrees(game.world)).filter((t) => !t.planted && grownBack(game.world, t) === 1);
        if (gone.length) game.emit('timber.tree', { gone: gone.map((t) => t.id) });
      },
    });

    const base = { category: 'Woodcutting' } as const;
    const me = (ctx: ActionCtx) => ctx.actor.id;
    const trees = (ctx: ActionCtx) => (ctx.actor.isPlayer ? treesHere(ctx.game, me(ctx)) : []);
    type Here = ReturnType<typeof treesHere>[number];
    const isUp = (ctx: ActionCtx) => (t: Here) => !t.cut || (grownBack(ctx.game.world, t.cut) ?? 0) >= WORTH;
    const bare = (ctx: ActionCtx) => (t: Here) => t.cut?.stage === 'stump' && grownBack(ctx.game.world, t.cut) === null;
    const at = (stage: CutTree['stage']) => (t: Here) => t.cut?.stage === stage;
    const chosen = (ctx: ActionCtx) => trees(ctx).find((t) => t.id === ctx.variant?.key.split('/')[0]);
    const name = (t: { kind: string }) => (KINDS[t.kind] as TreeKind).label.toLowerCase();
    const tired = (ctx: ActionCtx) => ctx.game.stat(me(ctx), 'need.energy') < 10 && 'You are too tired to swing anything sharp.';
    const ready = (ctx: ActionCtx, job: Job): string | true => (toolFor(ctx.game, me(ctx), job) ? tired(ctx) || true : NEEDS[job]);
    const work = (ctx: ActionCtx, m: number) =>
      ctx.game.addStats(me(ctx), {
        'need.energy': (-20 * m) / 60,
        'need.hygiene': (-14 * m) / 60,
        'need.fun': (2 * m) / 60,
        [FELLING]: (Math.max(0.5, 5 - ctx.game.stat(me(ctx), FELLING) / 25) * m) / 60,
      });
    const set = (game: Game, t: Here, stage: CutTree['stage'], way?: number) => {
      const was = t.cut;
      const full = was?.full ?? t.h;
      game.emit('timber.tree', {
        tree: {
          id: t.id, kind: t.kind, x: t.x, z: t.z, h: stage === 'notched' ? t.h : (was?.h ?? t.h), full, stage, at: game.world.time, by: game.player.id,
          ...(way === undefined ? {} : { way: Math.round(way * 1000) / 1000 }), ...(was?.planted ? { planted: true as const } : {}),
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
      const who = others(game, me(ctx)).find((c) => under(t, way, worldPositionOf(game.world, c.id)!));
      return who ? `${who.name} is standing where it will come down.` : null;
    };

    // The notch settles which way it goes.
    const SIDES = ['Straight away from you', 'Away, to your left', 'To your left', '', '', '', 'To your right', 'Away, to your right'];
    api.action({
      ...base,
      id: 'timber.notch',
      label: 'Cut a notch',
      primary: true,
      visible: (ctx) => trees(ctx).some(isUp(ctx)),
      variants(ctx): ActionVariant[] {
        const pos = worldPositionOf(ctx.game.world, me(ctx));
        return trees(ctx).filter(isUp(ctx)).flatMap((t) => {
          const ahead = pos ? eighthOf(Math.atan2(t.x - pos.x, t.z - pos.z)) : 0;
          return SIDES.flatMap((side, i) => {
            const eighth = (ahead + i) % 8;
            return side && t.clear & (1 << eighth) ? [{ key: `${t.id}/${eighth}`, label: `Notch the ${name(t)}: ${side.toLowerCase()}`, description: 'It falls toward the notch.' }] : [];
          });
        }); // prettier-ignore
      },
      available(ctx) {
        const t = ctx.variant ? chosen(ctx) : trees(ctx).find(isUp(ctx));
        if (t?.standing === 'town' && ctx.game.world.flags.worldKit !== 'ruined')
          return 'That one belongs to the town. Trees outside it are nobody’s in particular.';
        if (t && !t.clear) return 'There is no way to bring it down here without hitting something.';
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
      },
    });
    const each = (ctx: ActionCtx, which: (t: Here) => boolean, label: (t: Here) => string): ActionVariant[] =>
      trees(ctx).filter(which).map((t) => ({ key: t.id, label: label(t) })); // prettier-ignore

    api.action({
      ...base,
      id: 'timber.fell',
      label: 'Fell it',
      primary: true,
      visible: (ctx) => trees(ctx).some(at('notched')),
      variants: (ctx) => each(ctx, at('notched'), (t) => `Fell the ${name(t)}`),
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
        const safe = !!(t.clear & (1 << eighthOf(went))) && !inTheWay(ctx, t, went);
        set(game, t, 'down', safe ? went : meant);
        game.narrate(say(game, safe && Math.abs(went - meant) > 0.22 ? 'timber.askew' : 'timber.down', { tree: name(t) }, { who: me(ctx) }), 'good');
        game.addStats(me(ctx), { 'need.fun': 5 });
      },
    });

    const give = (game: Game, who: Id, item: Id, n: number) => game.give(who, item, n);
    api.action({
      ...base,
      id: 'timber.limb',
      label: 'Trim the branches off',
      primary: true,
      visible: (ctx) => trees(ctx).some(at('down')),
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
      visible: (ctx) => trees(ctx).some(at('limbed')),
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
        tick: work,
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
        !['station', 'otherworld'].includes(String(ctx.game.world.flags.worldKit)) &&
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
