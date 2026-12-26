// Foraging: wild herbs, flowers, berries and mushrooms by place and season, learning to tell them apart, and what to do
// with them. Setting-free: what grows is data, and who knows about plants is up to the places a setting has.
import {
  minuteOfDay,
  MINUTES_PER_DAY,
  SLOTS,
  type RecipeDef,
  type ActionCtx,
  type ActionVariant,
  type Game,
  type Id,
  type ModDefinition,
  type Panel,
} from '@lifesim/engine';
import {
  contractAcuteAilment,
  diceFor,
  groundAt,
  isStormy,
  registerActionCategory,
  say,
  seasonOf,
  worldPositionOf,
  type LivingActDef,
  type TradeGoods,
} from '@lifesim/mod-core-life';
import { mend } from '@lifesim/mod-combat';
import type { CraftingRecipe } from '@lifesim/mod-crafting';
import { seedItem, seedOf, type CropKind } from '@lifesim/mod-farming';
import { WILD_CROPS } from './crops';
import {
  backAfter,
  calledBy,
  knows,
  mixedOf,
  patchesHere,
  picked,
  plantBook,
  plantOf,
  plantsOf,
  unsureItem,
  unsureOf,
  type Mixed,
  type PatchHere,
  type Picked,
} from './patches';
import { FIELD_GUIDE, MADE_ITEMS, pairOf, plantAt, WILD_ITEMS, WILD_PLANTS, type Habitat, type WildPlant } from './plants';

export * from './crops';
export * from './patches';
export * from './plants';

/**
 * Calm daytime ambient gathering: picks an awake resident via `diceFor` and gives them 1 seasonal edible wild plant
 * without depleting `world.flags.foraged` or mutating `game.rng`.
 */
export function npcForageTick(game: Game): { who: Id; item: Id } | null {
  const tod = minuteOfDay(game.world.time);
  if (tod < 480 || tod > 960 || isStormy(game.world)) return null;
  const season = seasonOf(game.world) ?? 'summer';
  const eligibleNpcs = Object.values(game.world.characters)
    .filter((c) => !c.isPlayer && !c.flags.fallen && !c.flags.lost)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!eligibleNpcs.length) return null;
  const edible = plantsOf(game).filter(
    (p) => !p.poison && !!p.gives && game.content.items.has(p.gives.item) && Object.values(p.grows).some((ss) => ss?.includes(season)),
  );
  if (!edible.length) return null;
  const dice = diceFor(game, `npc-forage|${Math.floor(game.world.time / 360)}`);
  const who = eligibleNpcs[Math.floor(dice.next() * eligibleNpcs.length)]!;
  const plant = edible[Math.floor(dice.next() * edible.length)]!;
  game.give(who.id, plant.gives!.item, 1);
  return { who: who.id, item: plant.gives!.item };
}

const SKILL = 'skill.foraging';
const WILD: readonly Habitat[] = ['meadow', 'wood', 'hill', 'marsh', 'moor'];
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? ''));

const COOKED: readonly RecipeDef[] = [
  { id: 'recipe.nettle-soup', label: 'Nettle Soup', category: 'Lunch', description: 'They stop stinging the moment they hit the water.', ingredients: { nettles: 2, 'ing.onions': 1 }, appliance: 'appliance:stovetop', minutes: 25, difficulty: 10, food: 38, fun: 5, energy: 7, portions: 2, dishes: 1 },
  { id: 'recipe.field-mushrooms', label: 'Fried Field Mushrooms', category: 'Breakfast', description: 'In butter, until the edges go crisp.', ingredients: { 'field-mushrooms': 2 }, appliance: 'appliance:stovetop', minutes: 12, difficulty: 8, food: 26, fun: 8, energy: 3, portions: 1, dishes: 1 },
  { id: 'recipe.woodland-supper', label: 'Woodland Supper', category: 'Dinner', description: 'Whatever the wood had, with wild garlic if there is any and patience if there isn’t.', ingredients: { ceps: 1, chanterelles: 1, 'ing.onions': 1 }, appliance: 'appliance:stovetop', minutes: 30, difficulty: 28, food: 50, fun: 16, energy: 6, portions: 2, dishes: 1 },
  { id: 'recipe.wild-garlic-potatoes', label: 'Wild Garlic Potatoes', category: 'Dinner', description: 'Green all through. Nobody will stand close to you tomorrow.', ingredients: { 'wild-garlic': 2, 'ing.potatoes': 1 }, appliance: 'appliance:stovetop', minutes: 30, difficulty: 12, food: 46, fun: 9, energy: 5, portions: 2, dishes: 1 },
]; // prettier-ignore

const herb = (tag: string, n: number, label: string) => ({ tag: `material:${tag}`, n, label });
const MAKING: readonly CraftingRecipe[] = [
  { id: 'posy', label: 'A posy', group: 'For somebody', needs: [{ tag: 'flowers', n: 4, label: 'flowers' }, { tag: 'material:cord', label: 'cord' }], makes: { item: 'posy' }, minutes: 15, says: 'You turn it round until its best side is the front, and then lose track of which that was.' },
  { id: 'nettle-cord', label: 'Cord out of nettles', group: 'Materials', needs: [{ item: 'nettles', n: 4 }], makes: { item: 'cord' }, minutes: 45, hard: 12, says: 'Strip, dry, twist, and twist again. People made nets of this once.' },
  { id: 'calming-tea', label: 'Calming tea', group: 'Medicine', needs: [herb('calming', 2, 'chamomile, lavender or mint')], makes: { item: 'calming-tea', n: 2 }, minutes: 20, skill: SKILL },
  { id: 'soothing-tea', label: 'Soothing tea', group: 'Medicine', needs: [herb('soothing', 2, 'meadowsweet or St John’s wort')], makes: { item: 'soothing-tea', n: 2 }, minutes: 20, skill: SKILL, hard: 14 },
  { id: 'herb-salve', label: 'Herb salve', group: 'Medicine', needs: [herb('healing', 3, 'yarrow or comfrey'), { tag: 'material:cloth', label: 'cloth' }], makes: { item: 'herb-salve', n: 2 }, minutes: 50, skill: SKILL, hard: 20, says: 'Simmered down, strained through a cloth and left to set. It smells exactly as good for you as it is.' },
  { id: 'dried-herbs', label: 'Dried herbs', group: 'Materials', needs: [herb('herb', 3, 'herbs')], makes: { item: 'dried-herbs' }, minutes: 15, skill: SKILL, says: 'Tied by the stems and hung up out of the light.' },
  { id: 'bramble-jam', label: 'Bramble jam', group: 'Provisions', needs: [{ item: 'blackberries', n: 4 }], at: ['kitchen'], makes: { item: 'bramble-jam' }, minutes: 50, hard: 14, says: 'Every spoon in the place is purple.' },
]; // prettier-ignore

/** Eaten by mistake. */
function poisoned(game: Game, who: Id, how: 1 | 2 | 3): void {
  contractAcuteAilment(game, who, 'ail.food-poisoning', { severity: how, silent: true });
  game.addCondition(who, 'foraging.poisoned', [0, 10, 30, 72][how]!);
  game.addStats(who, { 'need.energy': -12 * how, 'need.fun': -10 * how });
}

export const foraging: ModDefinition = {
  id: 'foraging',
  name: 'Foraging',
  version: '0.1.0',
  description:
    'Wild herbs, flowers, berries and mushrooms by place and season: learn to tell them apart, leave some, and make something of the rest.',
  requires: { 'core-life': '^0.3.2' },
  optional: { crafting: '^0.1.0', farming: '^0.1.0', combat: '^0.2.0' },
  tags: ['countryside'],
  setup(api) {
    const plants = api.defineRegistry<WildPlant>('wild-plants');
    for (const p of WILD_PLANTS) plants.add(p);
    for (const i of [...WILD_ITEMS, ...MADE_ITEMS, FIELD_GUIDE]) if (!api.content.items.has(i.id)) api.item(i);
    for (const good of WILD_PLANTS.filter((p) => p.twin && p.gives))
      api.item({
        id: unsureItem(good.id),
        label: `What might be ${good.label.toLowerCase()}`,
        price: 0,
        size: 'small',
        weightKg: 0.2,
        tags: ['wild', 'unsure'],
        description: 'It looks right. So does the other one. Have somebody who knows go through it before you use it.',
      });
    const goods = api.registry<TradeGoods>('trade-goods');
    for (const i of [...WILD_ITEMS, ...MADE_ITEMS])
      goods.add({
        id: i.id,
        buyers: i.tags.includes('food') ? ['market', 'shop:groceries'] : ['herbs', 'market', 'shop:pharmacy', 'shop:groceries'],
      });
    for (const r of COOKED) api.registry<RecipeDef>('recipes').add(r);
    if (api.isLoaded('crafting')) for (const r of MAKING) api.registry<CraftingRecipe>('crafting-recipes').add(r);
    if (api.isLoaded('farming'))
      for (const c of WILD_CROPS) {
        api.registry<CropKind>('crops').add(c);
        api.item(seedItem(c));
      }
    registerActionCategory(api, { id: 'Foraging', group: 'living', order: 125, description: 'What grows wild, and what to do with it' });
    api.worldOption({
      id: 'foraging.mistakes',
      label: 'Plants that look alike',
      type: 'boolean',
      default: true,
      anytime: true,
      description: 'Until you know better, a harmless plant and its poisonous double look the same, and eating the wrong one makes you ill.',
    });
    api.stat({ id: SKILL, label: 'Foraging', kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 4, format: 'level' });
    api.condition({
      id: 'foraging.calm',
      label: 'Calm',
      description: 'Something warm with flowers in it, and nothing that has to be done this minute.',
      tone: 'good',
      category: 'mood',
      mood: 5,
    });
    api.condition({
      id: 'foraging.soothed',
      label: 'Soothed',
      description: 'Aches are further away than they were.',
      tone: 'good',
      category: 'physical',
      mood: 3,
      drains: { 'need.energy': 0.88 },
    });
    api.condition({
      id: 'foraging.salved',
      label: 'Dressed with salve',
      description: 'It is doing its work. More of it wouldn’t help.',
      tone: 'neutral',
      category: 'physical',
    });
    api.condition({
      id: 'foraging.poisoned',
      label: 'Poisoned',
      description: 'You ate something you should have looked at twice.',
      tone: 'bad',
      category: 'physical',
      mood: -16,
      drains: { 'need.energy': 1.5, 'need.food': 1.3 },
      minutes: { '*': 1.25 },
      remedyHint: 'Rest, water and a clinic.',
    });
    api.event<{ patch: Picked } | { gone: string[] }>({
      id: 'foraging.patch',
      noise: true,
      reduce(world, d) {
        const all = { ...picked(world) };
        if ('gone' in d) for (const id of d.gone) delete all[id];
        else all[d.patch.id] = d.patch;
        world.flags.foraged = all as never;
      },
    });
    api.system({
      id: 'foraging.morning',
      every: MINUTES_PER_DAY,
      offset: 270,
      run(game) {
        const gone = Object.values(picked(game.world)).filter(
          (p) => (game.world.time - p.at) / MINUTES_PER_DAY >= backAfter(plantOf(game, p.kind), !!p.all),
        );
        if (gone.length) game.emit('foraging.patch', { gone: gone.map((p) => p.id) });
      },
    });
    api.registry<LivingActDef>('living-acts').add({
      id: 'foraging.npc-gather',
      label: 'gathering wild herbs',
      tags: ['garden', 'yard', 'relax', 'social'],
      motion: 'gardening',
      weight: (c) =>
        !c.who.isPlayer &&
        c.minute >= 480 &&
        c.minute <= 960 &&
        !isStormy(c.game.world) &&
        c.place.tags.some((t) => t === 'park' || t === 'farm' || t === 'cottage' || t === 'wood' || t === 'meadow')
          ? 2.5
          : 0,
    });
    api.system({
      id: 'foraging.npc-gather-tick',
      every: 360,
      run(game) {
        npcForageTick(game);
      },
    });

    const base = { category: 'Foraging' } as const;
    const me = (ctx: ActionCtx) => ctx.actor.id;
    const learn = (game: Game, who: Id, ...ids: Id[]) => {
      const book = { ...plantBook(game.world, who) };
      for (const id of ids) book[id] = (book[id] ?? 0) + 1;
      game.setFlag(who, 'plantBook', book as never);
    };
    const mix = (game: Game, who: Id, good: Id, by: { good: number; bad: number } | null) => {
      const { [good]: was, ...rest } = mixedOf(game.world, who);
      const next: Mixed = by ? { ...rest, [good]: { good: (was?.good ?? 0) + by.good, bad: (was?.bad ?? 0) + by.bad } } : rest;
      game.setFlag(who, 'unsurePlants', next as never);
    };
    const practise = (game: Game, who: Id, much: number) =>
      game.addStats(who, { [SKILL]: Math.max(0.15, much - game.stat(who, SKILL) / 60), 'need.fun': 1.5, 'need.energy': -0.8, 'need.hygiene': -0.8 });
    const seedFrom = (game: Game, p: WildPlant): Id | null => (p.crop && game.content.items.has(seedOf(p.crop)) ? seedOf(p.crop) : null);
    /** Put what was picked in someone's bag, as what they take it for. Returns how to say it. */
    const bag = (game: Game, who: Id, p: WildPlant, n: number): string => {
      const pair = unsureOf(game, who, p);
      if (pair) {
        const good = pair.good.id === p.id;
        mix(game, who, pair.good.id, { good: good ? n : 0, bad: good ? 0 : n });
        game.give(who, unsureItem(pair.good.id), n);
        return `what might be ${pair.good.label.toLowerCase()}`;
      }
      const item = p.gives!.item;
      game.give(who, item, n);
      const label = game.content.items.get(item)!.label;
      return `${/^St /.test(label) ? label : label.toLowerCase()}${n > 1 ? ` ×${n}` : ''}`;
    };

    const patches = (ctx: ActionCtx) => (ctx.actor.isPlayer ? patchesHere(ctx.game, me(ctx)) : []);
    const chosen = (ctx: ActionCtx) => {
      const [id, how] = (ctx.variant?.key ?? '').split('/');
      const patch = patches(ctx).find((p) => p.id === id);
      return patch ? { ...patch, how } : null;
    };
    const refuses = (game: Game, who: Id, p: PatchHere): string | true => {
      if (p.habitat === 'town' && p.plant.planted) return 'Somebody planted these, and would like them left.';
      if (p.plant.poison && !unsureOf(game, who, p.plant)) return `${p.plant.label}. Poisonous: leave it be.`;
      if (p.picked) return p.picked.all ? 'There is nothing left of it.' : 'It has been picked over. Give it a few days.';
      return true;
    };
    api.action({
      ...base,
      id: 'foraging.pick',
      label: 'Pick what grows here',
      primary: true,
      visible: (ctx) => patches(ctx).length > 0,
      variants: (ctx) =>
        patches(ctx).flatMap((p): ActionVariant[] => {
          const name = calledBy(ctx.game, me(ctx), p.plant);
          // From a bush you know you take what hangs on it, not the bush.
          const fruit = p.plant.bush && knows(ctx.game, me(ctx), p.plant) && ctx.game.content.items.get(p.plant.gives!.item)?.label.toLowerCase();
          const called = fruit || name;
          if (refuses(ctx.game, me(ctx), p) !== true) return [{ key: `${p.id}/some`, label: `Pick ${called}` }];
          return [
            {
              key: `${p.id}/some`,
              label: `Pick some ${called.replace(/^what might/, 'of what might')}`,
              description: `Most of it stays, and it is back in ${backAfter(p.plant, false)} days.`,
            },
            {
              key: `${p.id}/all`,
              label: `Take all of ${/^(what|something) /.test(called) ? called : `the ${called}`}`,
              description: `It takes about ${backAfter(p.plant, true)} days to come back.`,
            },
            ...(seedFrom(ctx.game, p.plant) && !unsureOf(ctx.game, me(ctx), p.plant)
              ? [{ key: `${p.id}/seed`, label: `Save seed from the ${called}`, description: 'Enough to sow a bed with.' }]
              : []),
          ];
        }),
      available(ctx) {
        const p = chosen(ctx);
        if (!p) return 'It is out of reach.';
        const no = refuses(ctx.game, me(ctx), p);
        return no === true && ctx.game.stat(me(ctx), 'need.energy') < 4 ? 'You are too tired to bend down.' : no;
      },
      minutes: (ctx) => ({ all: 15, seed: 10 })[chosen(ctx)?.how ?? ''] ?? 5,
      perform(ctx) {
        const { game } = ctx;
        const who = me(ctx);
        const p = chosen(ctx);
        if (!p) return;
        const { plant } = p;
        const was = knows(game, who, plant);
        const unsure = unsureOf(game, who, plant);
        const all = p.how === 'all';
        // A poisonous one gives as much as what it is taken for.
        const full = (plant.gives ?? unsure?.good.gives)?.qty ?? 3;
        const dice = diceFor(game, `pick|${who}|${p.id}`);
        game.emit('foraging.patch', { patch: { id: p.id, kind: plant.id, at: game.world.time, ...(all ? { all: true as const } : {}) } });
        if (p.how === 'seed') {
          const seed = seedFrom(game, plant);
          if (!seed) return;
          game.give(who, seed, 1);
          learn(game, who, plant.id);
          practise(game, who, 0.7);
          game.narrate(say(game, 'foraging.seed', { plant: calledBy(game, who, plant) }, { who }), 'good');
          return;
        }
        const n = (all ? full : Math.max(1, Math.round(full * 0.45))) + (dice.next() < game.stat(who, SKILL) / 160 ? 1 : 0);
        const got = bag(game, who, plant, n);
        if (!unsure) learn(game, who, plant.id);
        practise(game, who, all ? 1.1 : 0.8);
        const stung = plant.stings && game.stat(who, SKILL) < 20;
        if (stung) game.addStats(who, { 'need.fun': -4 });
        const told = !was && !unsure ? ` You look closer: ${plant.label.toLowerCase()}. You will know it again.` : '';
        const how = stung ? 'stung' : unsure ? 'unsure' : all ? 'all' : 'some';
        game.narrate(`${say(game, `foraging.${how}`, { plant: got }, { who })} You have ${got}.${told}`, stung ? 'warn' : 'good');
      },
    });

    // Where nobody is standing anywhere in particular.
    const today = (game: Game) => Math.floor(game.world.time / MINUTES_PER_DAY);
    api.action({
      ...base,
      id: 'foraging.walk',
      label: 'Go looking for wild plants',
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        (!ctx.place.rooms?.length || worldPositionOf(ctx.game.world, me(ctx))?.room === null) &&
        !['station', 'otherworld', 'lunar', 'martian'].includes(String(groundAt(ctx.game.world, ctx.place.id)?.kit ?? ctx.game.world.flags.worldKit)),
      available(ctx) {
        if (ctx.game.stat(me(ctx), 'need.energy') < 12) return 'You are too tired to go far.';
        return ctx.actor.flags.foraged === today(ctx.game) ? 'You have been over the near fields today.' : true;
      },
      minutes: 75,
      perform(ctx) {
        const { game } = ctx;
        const who = me(ctx);
        game.setFlag(who, 'foraged', today(game));
        const dice = diceFor(game, `walk|${who}`);
        const where = WILD[Math.floor(dice.next() * WILD.length)]!;
        const got: string[] = [];
        const tries = 3 + Math.floor(game.stat(who, SKILL) / 35);
        for (let i = 0; i < tries; i++) {
          const p = plantAt(plants.all(), where, seasonOf(game.world), dice.next(), i % 3 === 2);
          const unsure = p && unsureOf(game, who, p);
          if (!p || (p.poison && !unsure)) continue;
          const what = bag(game, who, p, 2);
          if (!unsure) learn(game, who, p.id);
          got.push(what);
          practise(game, who, 0.7);
        }
        game.addStats(who, { 'need.energy': -7, 'need.fun': 6 });
        game.narrate(
          got.length
            ? `${say(game, `foraging.walk.${where}`, {}, { who })} You come back with ${list([...new Set(got)])}.`
            : say(game, 'foraging.none', {}, { who }),
          got.length ? 'good' : 'info',
        );
      },
    });

    /** What someone carries that could be either, as the harmless one. */
    const doubts = (ctx: ActionCtx) =>
      ctx.actor.isPlayer ? plantsOf(ctx.game).filter((p) => p.twin && ctx.game.has(me(ctx), unsureItem(p.id)) > 0) : [];
    const doubt = (ctx: ActionCtx) => doubts(ctx).find((p) => p.id === ctx.variant?.key);
    api.action({
      ...base,
      id: 'foraging.sort',
      label: 'Go through what you picked',
      visible: (ctx) => doubts(ctx).length > 0,
      variants: (ctx) => doubts(ctx).map((p) => ({ key: p.id, label: `Go through what might be ${p.label.toLowerCase()}` })),
      available(ctx) {
        const p = doubt(ctx);
        if (!p) return 'You have none left.';
        if (!unsureOf(ctx.game, me(ctx), p)) return true;
        if (!ctx.place.tags.some((t) => t === 'herbs' || t === 'clinic' || t === 'shop:pharmacy'))
          return 'You still can’t tell. A field guide would help, or somebody at a clinic or a herbalist’s.';
        return ctx.game.isOpen(ctx.place) ? true : 'Nobody is in who could tell you.';
      },
      minutes: 10,
      perform(ctx) {
        const { game } = ctx;
        const who = me(ctx);
        const p = doubt(ctx);
        const pair = p && pairOf(plantsOf(game), p);
        if (!pair) return;
        const n = game.has(who, unsureItem(p.id));
        const was = mixedOf(game.world, who)[p.id] ?? { good: n, bad: 0 };
        // Some of it may have been put down or given away since.
        const bad = Math.min(n, Math.round((n * was.bad) / Math.max(1, was.good + was.bad)));
        const self = !unsureOf(game, who, p);
        game.give(who, unsureItem(p.id), -n);
        mix(game, who, p.id, null);
        if (n - bad) game.give(who, p.gives!.item, n - bad);
        learn(game, who, pair.good.id, pair.bad.id);
        practise(game, who, 2);
        const name = p.label.toLowerCase();
        const says =
          bad === 0
            ? `All of it is ${name}.`
            : bad === n
              ? `None of it is ${name}: ${pair.bad.label.toLowerCase()}, every bit. It goes in the fire.`
              : `There is ${pair.bad.label.toLowerCase()} in with it: ${bad} of ${n}, and that goes in the fire.`;
        game.narrate(
          `${say(game, self ? 'foraging.sort' : 'foraging.shown', {}, { who, at: ctx.place.id })} ${says} You will know them apart from now on.`,
          bad ? 'warn' : 'good',
        );
      },
    });
    api.action({
      ...base,
      id: 'foraging.risk',
      label: 'Eat it and hope',
      visible: (ctx) => doubts(ctx).some((p) => ctx.game.content.items.get(p.gives!.item)?.tags.includes('food')),
      variants: (ctx) =>
        doubts(ctx)
          .filter((p) => ctx.game.content.items.get(p.gives!.item)?.tags.includes('food'))
          .map((p) => ({
            key: p.id,
            label: `Eat what might be ${p.label.toLowerCase()}, and hope`,
            description: 'If it is the other one, you will be very ill.',
          })),
      minutes: 10,
      perform(ctx) {
        const { game } = ctx;
        const who = me(ctx);
        const p = doubt(ctx);
        const pair = p && pairOf(plantsOf(game), p);
        if (!pair) return;
        const was = mixedOf(game.world, who)[p.id] ?? { good: 1, bad: 0 };
        const bad = diceFor(game, `risk|${who}|${p.id}`).next() < was.bad / Math.max(1, was.good + was.bad);
        game.give(who, unsureItem(p.id), -1);
        mix(game, who, p.id, { good: bad ? 0 : -1, bad: bad ? -1 : 0 });
        if (bad) {
          poisoned(game, who, pair.bad.poison ?? 1);
          learn(game, who, pair.bad.id);
          game.narrate(say(game, 'foraging.poisoned', { plant: pair.bad.label.toLowerCase() }, { who }), 'bad');
          return;
        }
        game.addStats(who, { 'need.food': 6 });
        game.narrate(say(game, 'foraging.lucky', { plant: p.label.toLowerCase() }, { who }), 'info');
      },
    });

    if (api.isLoaded('combat'))
      api.action({
        ...base,
        id: 'foraging.salve',
        label: 'Rub salve into your wounds',
        visible: (ctx) => !!ctx.actor.isPlayer && ctx.game.has(me(ctx), 'herb-salve') > 0,
        available: (ctx) => (ctx.game.hasCondition(me(ctx), 'foraging.salved') ? 'Let the last of it do its work first.' : true),
        minutes: 5,
        perform(ctx) {
          const { game } = ctx;
          const { healed, eased } = mend(game, me(ctx), 22);
          if (!healed.length && !eased.length) return game.narrate('There is nothing on you that needs it. You put the lid back on.', 'info');
          game.give(me(ctx), 'herb-salve', -1);
          game.addCondition(me(ctx), 'foraging.salved', 8);
          game.narrate(say(game, 'foraging.salve', {}, { who: me(ctx) }), 'good');
        },
      });

    api.panel({
      id: 'foraging.book',
      slot: SLOTS.me,
      order: 44,
      render(game, ctx) {
        const book = plantBook(game.world, ctx.viewer);
        const known = plantsOf(game).filter((p) => book[p.id]);
        if (!known.length) return null;
        const blocks: Panel['blocks'] = [
          {
            type: 'list',
            items: known.map((p) => ({
              text: p.label,
              note: `${p.poison ? 'Poisonous. ' : ''}${list(Object.keys(p.grows).map((h) => ({ town: 'in town', meadow: 'meadows', wood: 'woods', moor: 'moors', marsh: 'wet ground', hill: 'hills' })[h as Habitat]))}, in ${list([...new Set(Object.values(p.grows).flat())])}`,
            })),
          },
        ];
        return { title: 'Plants you know', blocks };
      },
    });

    api.text('foraging.some', [
      'You take a little from each and leave the rest standing.',
      'A few from here, a few from there. Nobody would know you had been.',
      'You pick with two fingers and try not to tread on what you leave.',
    ]);
    api.text('foraging.all', [
      'You take the lot. The place looks smaller without it.',
      'When you stand up again there is a bare patch, and your knees are green.',
    ]);
    api.text('foraging.stung', [
      'They get you on the wrist, above where you were being careful.',
      'You remember, a moment too late, that you take them by the stem and mean it.',
    ]);
    api.text('foraging.unsure', [
      'It looks right. You turn one over, and it still looks right. You are not sure that settles it.',
      'You are fairly certain. You put it in a separate pocket all the same.',
    ]);
    api.text('foraging.seed', [
      'You shake the dry heads into your palm and fold a paper round what falls out.',
      'You rub out a pinch of seed from the {plant} and blow the chaff off it.',
    ]);
    api.text('foraging.none', [
      'You walk a long way and come back with wet feet. Nothing is out.',
      'Bare ground and bare branches. It isn’t the season.',
    ]);
    api.text('foraging.walk.meadow', [
      'You go along the hedges with your eyes down.',
      'You cross two fields slowly and see more than you usually do in a week.',
    ]);
    api.text('foraging.walk.wood', [
      'Under the trees it takes a while for your eyes to start finding things.',
      'You leave the path, and mark where you left it.',
    ]);
    api.text('foraging.walk.hill', ['It is windier up there, and everything grows close to the ground.']);
    api.text('foraging.walk.marsh', ['You go from tussock to tussock, and only get it wrong once.']);
    api.text('foraging.walk.moor', ['Heather to the horizon, and small things growing in between.']);
    api.text('foraging.sort', [
      'You lay everything out in a good light and look at it properly: gills, stems, smell.',
      'You go through it one by one, with your finger on the page.',
    ]);
    api.text('foraging.shown', [
      'It gets tipped out on a table and sorted by hands that have done this for years, while you are told what to look for.',
    ]);
    api.text('foraging.lucky', ['It tastes like {plant}. An hour goes by, and then another. It was {plant}.']);
    api.text('foraging.poisoned', [
      'For six hours nothing happens. Then your stomach turns over, and you understand that it was {plant}. See somebody about this.',
      'It tasted fine. That is the worst part, you think, on the floor. It was {plant}, and you need a clinic.',
    ]);
    api.text('foraging.salve', [
      'You rub it in until it stops being cold. The skin around it lets go a little.',
      'It stings, then it itches, then it doesn’t.',
    ]);
  },
};
export default foraging;
