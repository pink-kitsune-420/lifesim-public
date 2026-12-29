// Scavenging: places people left in a hurry, and what is still in them. Setting-free: a place says what it is good
// for with tags (`scavenge:food`, `scavenge:medicine`...), items say where they turn up with the same ones, and what
// is found once and never again is put there by the `finds` registry. Nothing happens in a world without such places.
import { SLOTS, type ActionCtx, type Game, type Id, type ItemDef, type ModDefinition, type Panel, type Place } from '@lifesim/engine';
import { ofThisAge, registerActionCategory } from '@lifesim/mod-core-life';

export const SCAVENGING = 'skill.scavenging';
const PREFIX = 'scavenge:';
/** How many times a place can be gone through before there is nothing left worth carrying. */
export const PICKINGS = 6;
/** Days until one more search is worth it: others come by, and you think of places you didn't look. */
const REFILL_DAYS = 4;
const REFILL_TO = 2;

/** One particular thing in one particular place. */
export interface FindDef {
  id: Id;
  place: Id;
  item: Id;
  n?: number;
  /** How many searches it takes before it turns up. The first, without this. */
  after?: number;
  says?: string;
}

/** Whether something can turn up at all in this game. Every one of them must agree. */
export interface LeftBehind {
  id: Id;
  allows(game: Game, item: ItemDef): boolean;
}
const canTurnUp = (game: Game, item: ItemDef): boolean =>
  (game.content.customRegistry<LeftBehind>('left-behind')?.all() ?? []).every((l) => l.allows(game, item));

interface Searched {
  times: number;
  left: number;
  at: number;
}
const searchedOf = (game: Game): Record<Id, Searched> => (game.world.flags.searched as unknown as Record<Id, Searched> | undefined) ?? {};

export const kindsAt = (p: Place): string[] => p.tags.filter((t) => t.startsWith(PREFIX));
/** How much is left to find. */
export function leftAt(game: Game, place: Id): number {
  const s = searchedOf(game)[place];
  if (!s) return PICKINGS;
  const back = Math.floor((game.world.time - s.at) / (REFILL_DAYS * 1440));
  return Math.max(s.left, Math.min(REFILL_TO, s.left + back));
}
export const findsLeft = (game: Game, place: Id): FindDef[] =>
  (game.content.customRegistry<FindDef>('finds')?.all() ?? []).filter(
    (f) =>
      f.place === place &&
      game.content.items.has(f.item) &&
      canTurnUp(game, game.content.items.require(f.item)) &&
      !((game.world.flags.found as Id[] | undefined) ?? []).includes(f.id),
  );

const WAYS = {
  careful: { label: 'Search it quietly', minutes: 50, luck: 0, note: 'Slow, and nobody hears you.' },
  quick: { label: 'Turn it over quickly', minutes: 15, luck: -0.18, note: 'Drawers on the floor. Anything near will hear it.' },
} as const;
export type Manner = keyof typeof WAYS;

const free = (ctx: ActionCtx) => !!ctx.actor.isPlayer && kindsAt(ctx.place).length > 0;

/** Go through a place once. Returns what turned up. */
export function search(game: Game, who: Id, placeId: Id, how: Manner): Record<Id, number> {
  const place = game.world.places[placeId]!;
  const was = searchedOf(game)[placeId];
  const left = leftAt(game, placeId);
  const times = (was?.times ?? 0) + 1;
  const out: Record<Id, number> = {};
  const take = (id: Id, n = 1) => (out[id] = (out[id] ?? 0) + n);
  for (const f of findsLeft(game, placeId)) {
    if (times <= (f.after ?? 0)) continue;
    take(f.item, f.n);
    game.setFlag(undefined, 'found', [...((game.world.flags.found as Id[] | undefined) ?? []), f.id]);
    if (f.says) game.narrate(f.says, 'info');
  }
  const kinds = kindsAt(place);
  // Cheap things are what is left lying about; a good one turns up now and then.
  const pool = game.content.items
    .all()
    .filter((i) => i.tags.some((t) => kinds.includes(t)) && canTurnUp(game, i))
    .map((i) => ({ i, weight: 1 / (4 + (i.price ?? 4)) }));
  const total = pool.reduce((n, p) => n + p.weight, 0);
  const luck = 0.72 + game.stat(who, SCAVENGING) * 0.003 + WAYS[how].luck - (PICKINGS - left) * 0.06;
  for (let i = 0; i < 3 && left > 0 && total > 0; i++) {
    if (game.rng.next() > luck) continue;
    let roll = game.rng.next() * total;
    const hit = pool.find((p) => (roll -= p.weight) <= 0) ?? pool[pool.length - 1]!;
    take(hit.i.id);
  }
  game.emit('scavenging.search', { place: placeId, who, how, times, left: Math.max(0, left - 1), at: game.world.time });
  for (const [id, n] of Object.entries(out)) game.give(who, id, n);
  game.addStats(who, { [SCAVENGING]: 0.8, 'need.energy': how === 'quick' ? -4 : -6 });
  return out;
}

export const JUNK: readonly ItemDef[] = [
  { id: 'old-clothes', label: 'Old clothes', price: 3, tags: ['salvage:clothes', 'scavenge:home'], description: 'Somebody’s good coat, once.' },
  {
    id: 'broken-chair',
    label: 'Broken chair',
    price: 2,
    tags: ['salvage:furniture', 'scavenge:home'],
    description: 'Three legs. Good wood, though.',
  },
  {
    id: 'dead-radio',
    label: 'Dead radio',
    price: 4,
    tags: ['salvage:gadget', 'scavenge:home', 'scavenge:parts'],
    description: 'It hasn’t said anything for months.',
  },
  {
    id: 'tinned-food',
    label: 'Tin with no label',
    price: 4,
    tags: ['food', 'snack', 'ration', 'scavenge:food', 'scavenge:home'],
    minutes: 10,
    effects: { stats: { 'need.food': 34, 'need.fun': 2 } },
    description: 'Peaches or dog food. There is one way to find out.',
  },
  {
    id: 'dry-goods',
    label: 'Bag of dry goods',
    price: 6,
    tags: ['groceries', 'ration', 'scavenge:food'],
    description: 'Rice, or beans, or both by now. A proper supper for somebody.',
  },
  {
    id: 'chocolate-bar',
    label: 'Bar of chocolate',
    price: 9,
    tags: ['food', 'snack', 'gift', 'scavenge:food', 'scavenge:home'],
    minutes: 5,
    effects: { stats: { 'need.food': 10, 'need.fun': 14 } },
    description: 'A little white at the edges. Nobody has ever minded less.',
  },
];

const said = (game: Game, found: Record<Id, number>): string =>
  Object.entries(found)
    .map(([id, n]) => `${game.content.items.require(id).label.toLowerCase()}${n > 1 ? ` (${n})` : ''}`)
    .join(', ');
const state = (left: number) =>
  left >= PICKINGS ? 'nobody has been through it' : left > 3 ? 'plenty left' : left > 0 ? 'picked over' : 'nothing left worth taking';

export const scavenging: ModDefinition = {
  id: 'scavenging',
  name: 'Scavenging',
  version: '0.1.0',
  description: 'Search abandoned places for food, medicine and parts, quietly or fast. Only where a world has such places.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['items', 'exploration'],
  setup(api) {
    api.defineRegistry<FindDef>('finds');
    api.defineRegistry<LeftBehind>('left-behind').add({ id: 'age', allows: ofThisAge });
    for (const i of JUNK) if (!api.content.items.has(i.id)) api.item(i);
    api.stat({ id: SCAVENGING, label: 'Scavenging', kind: 'skill', skill: { category: 'Physical' }, min: 0, max: 100, initial: 0, format: 'level' });
    registerActionCategory(api, { id: 'Scavenging', group: 'living', order: 116, description: 'Going through what others left behind' });
    api.event<{ place: Id; who: Id; how: Manner; times: number; left: number; at: number }>({
      id: 'scavenging.search',
      reduce(world, d) {
        world.flags.searched = { ...(world.flags.searched as object | undefined), [d.place]: { times: d.times, left: d.left, at: d.at } } as never;
      },
    });
    api.action({
      id: 'scavenging.search',
      label: 'Search the place',
      category: 'Scavenging',
      primary: true,
      visible: free,
      variants: () => (Object.keys(WAYS) as Manner[]).map((k) => ({ key: k, label: WAYS[k].label, description: WAYS[k].note })),
      available: (ctx) =>
        leftAt(ctx.game, ctx.place.id) > 0 || findsLeft(ctx.game, ctx.place.id).length > 0 || 'There is nothing left here worth carrying.',
      minutes: (ctx) => WAYS[(ctx.variant?.key as Manner) ?? 'careful'].minutes,
      perform(ctx) {
        const { game: g, actor, place } = ctx;
        const found = search(g, actor.id, place.id, ctx.variant!.key as Manner);
        const list = said(g, found);
        g.narrate(list ? `You come away with ${list}.` : g.rng.pick(NOTHING), list ? 'good' : 'info');
      },
    });
    api.panel({
      id: 'scavenging.here',
      slot: SLOTS.actionCategory,
      render(game, { viewer }) {
        const place = game.world.places[game.char(viewer).location];
        if (!place || !kindsAt(place).length) return null;
        const blocks: Panel['blocks'] = [{ type: 'text', text: `${place.name}: ${state(leftAt(game, place.id))}.` }];
        return { title: 'Scavenging', blocks };
      },
    });
  },
};
const NOTHING = [
  'Dust, a set of keys to nothing, and somebody’s shopping list.',
  'Whoever was here before you was thorough.',
  'You find a drawer of birthday candles, and put them back.',
  'Nothing. You stand in the middle of the room and listen to it for a while.',
];
