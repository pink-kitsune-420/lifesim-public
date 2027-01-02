// The cups, books and cushions that are drawn on furniture. Each is there and has a name of its own, "mug.1 of the coffee
// table", but until somebody touches it that is all: nothing is saved and nothing is worked out. Touched, it becomes a
// thing like any other, looks just as it did, and the furniture is drawn without it. Only the view knows how it looks and
// where it stood, so it says so once, in the event that loosens it.

import { owns, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { nextPileId, type GroundItem } from './street';
import { cleanResting, inHandOf, takeInHand, type RestingThing } from './things';

/** One simple solid part of how something looks, in metres from the middle of its foot. */
export interface LookPart {
  s: 'box' | 'cyl' | 'ball' | 'limb';
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  /** Hex colour. */
  c: string;
  taper?: number;
  yaw?: number;
  lean?: readonly [number, number];
  top?: readonly [number, number];
  glow?: true;
  finish?: string;
}
export type SmallLook = readonly LookPart[];
/** Where it belongs: a piece of furniture in a room, and which of the small things on it. */
export interface SmallHome {
  place: Id;
  room: string;
  piece: string;
  bit: string;
}
/** One that is no longer where it was drawn, and where it is now. */
export interface Loosened extends Omit<RestingThing, 'id'> {
  home: SmallHome;
  look: SmallLook;
}
/** What somebody carries of these, for it to look the same when they set it down. */
interface Carried {
  item: Id;
  home: SmallHome;
  look: SmallLook;
}

/** Tag of all of them. They cost nothing, and nobody sells them. */
export const SMALL_THING = 'small-thing';
/** [kind, name, kilograms, shape when nothing better is known, what it is]. Packs add `small.<kind>` as an item of their own. */
const KINDS: readonly (readonly [kind: string, label: string, kg: number, shape: string, about: string])[] = [
  ['mug', 'Mug', 0.35, 'mug', 'With a ring of something at the bottom.'],
  ['glass', 'Glass', 0.25, 'mug', 'It still has somebody’s fingerprints on it.'],
  ['plate', 'Plate', 0.45, 'plate', 'Plain, and a little chipped.'],
  ['bowl', 'Bowl', 0.5, 'plate', 'For soup, or keys, or whatever needs a bowl.'],
  ['bottle', 'Bottle', 0.8, 'bottle', 'Somebody has already had some of it.'],
  ['jar', 'Jar', 0.6, 'jar', 'The lid is on tight.'],
  ['vase', 'Vase', 0.9, 'jar', 'Easily knocked over.'],
  ['pot', 'Pot', 1.6, 'jar', 'Heavier than it looks.'],
  ['book', 'Book', 0.6, 'book', 'Somebody has folded down the corner of a page.'],
  ['papers', 'Papers', 0.2, 'book', 'In an order that only makes sense to whoever left them.'],
  ['cushion', 'Cushion', 0.5, 'box', 'Soft, and a little flat on one side.'],
  ['pillow', 'Pillow', 0.7, 'box', 'It smells of sleep.'],
  ['linen', 'Folded linen', 0.8, 'box', 'Clean, and still a little warm.'],
  ['pastry', 'Pastry', 0.1, 'loaf', 'For show. It is rock hard.'],
  ['screen', 'Screen', 4, 'box', 'It goes dark when it is moved.'],
  ['keyboard', 'Keyboard', 0.7, 'box', 'There are crumbs between the keys.'],
  ['box', 'Box', 1.2, 'crate', 'Something shifts about inside.'],
  ['goods', 'Packet', 0.5, 'packet', 'Out of a row of others just like it.'],
  ['candle', 'Candle', 0.3, 'jar', 'Burnt down halfway.'],
  ['lamp', 'Small lamp', 1.1, 'lamp', 'It gives a warm light.'],
  ['chessman', 'Chess piece', 0.05, 'box', 'Its game isn’t finished.'],
  ['cards', 'Playing cards', 0.05, 'packet', 'Somebody had a good hand.'],
  ['chips', 'Chips', 0.1, 'tin', 'A small stack of them.'],
  ['dumbbell', 'Dumbbell', 6, 'box', 'Heavier every time.'],
  ['tool', 'Tool', 0.8, 'box', 'Worn smooth where the hand goes.'],
  ['basket', 'Basket', 0.7, 'crate', 'Woven, and stronger than it looks.'],
  ['ornament', 'Ornament', 0.6, 'box', 'Only there to be looked at.'],
  ['thing', 'Small thing', 0.4, 'box', 'Hard to say what it is for.'],
];
export const SMALL_KINDS: readonly string[] = KINDS.map(([kind]) => kind);
/** "mug.2" is the second mug of its piece. */
export const smallKindOf = (bit: string): string => bit.split('.')[0]!;
/** The item one of these is, once it is a thing of its own. */
export function smallItemOf(game: Game, bit: string): Id {
  const id = `small.${smallKindOf(bit)}`;
  return game.content.items.has(id) ? id : 'small.thing';
}

// ------------------------------------------------------------------------------------------------------- what is saved

type Gone = Record<Id, Record<string, Record<string, readonly string[]>>>;
const goneOf = (world: World) => (world.flags.smallGone as unknown as Gone | undefined) ?? {};
/** Which small things are no longer on their furniture, by piece. The same object until something changes. */
export const smallGone = (world: World, place: Id, room: string): Readonly<Record<string, readonly string[]>> | undefined =>
  goneOf(world)[place]?.[room];
/** The same for a whole place, or for everywhere, to tell whether anything has changed. */
export const smallGoneMark = (world: World, place?: Id): object | undefined => {
  const all = world.flags.smallGone as unknown as Gone | undefined;
  return place === undefined ? all : all?.[place];
};
const carriedOf = (world: World) => (world.flags.smallCarried as unknown as Record<Id, readonly Carried[]> | undefined) ?? {};

const lastOf = (world: World, who: Id, item: Id) =>
  carriedOf(world)
    [who]?.filter((c) => c.item === item)
    .at(-1);

/** More parts than this, and it isn't a small thing. */
const MOST_PARTS = 24;
const LOOKS = new Set(['box', 'cyl', 'ball', 'limb']);
const num = (v: unknown, most = 3): number | null =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most ? Math.round(v * 1000) / 1000 || 0 : null;
const pair = (v: unknown): [number, number] | null => {
  const [a, b] = Array.isArray(v) && v.length === 2 ? [num(v[0]), num(v[1])] : [null, null];
  return a === null || b === null ? null : [a, b];
};

/** How something looks, from the view, another player or a file: only what can be drawn, and nothing big. Null when nothing is left. */
export function cleanLook(raw: unknown): SmallLook | null {
  if (!Array.isArray(raw)) return null;
  const out: LookPart[] = [];
  for (const p of raw.slice(0, MOST_PARTS) as Partial<Record<keyof LookPart, unknown>>[]) {
    if (!p || typeof p !== 'object' || !LOOKS.has(p.s as string) || typeof p.c !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.c)) continue;
    const at = [p.x, p.y, p.z].map((v) => num(v));
    const size = [p.w, p.h, p.d].map((v) => num(v));
    if (at.includes(null) || size.some((v) => v === null || v < 0)) continue;
    const [x, y, z] = at as number[];
    const [w, h, d] = size as number[];
    const [taper, yaw, lean, top] = [num(p.taper, 10), num(p.yaw, 10), pair(p.lean), pair(p.top)];
    out.push({
      s: p.s as LookPart['s'],
      ...{ x: x!, y: y!, z: z!, w: w!, h: h!, d: d! },
      c: p.c,
      ...(taper === null || taper === 1 ? {} : { taper }),
      ...(yaw ? { yaw } : {}),
      ...(lean ? { lean } : {}),
      ...(top ? { top } : {}),
      ...(p.glow === true ? { glow: true as const } : {}),
      ...(typeof p.finish === 'string' && /^[a-z]{1,12}$/.test(p.finish) ? { finish: p.finish } : {}),
    });
  }
  return out.length ? out : null;
}

// ------------------------------------------------------------------------------------------------- coming off, and back

type LooseRow = { id: string; item: Id; home: SmallHome; look: SmallLook } & Omit<GroundItem, 'id' | 'place' | 'home' | 'look'>;

/** These are things of their own from now on, and lie where they are said to. Returns the pile each of them is, or null. */
export function loosen(game: Game, things: readonly Loosened[]): (string | null)[] {
  let next = Number(nextPileId(game));
  const rows: LooseRow[] = [];
  const ids = things.map(({ home, look: raw, ...to }) => {
    const [at] = cleanResting([{ ...to, id: '-' }]);
    const look = cleanLook(raw);
    const same = (h: SmallHome) => h.piece === home.piece && h.bit === home.bit && h.room === home.room && h.place === home.place;
    if (!at || !look || smallGone(game.world, home.place, home.room)?.[home.piece]?.includes(home.bit) || rows.some((r) => same(r.home))) return null;
    const { id: _id, room, ...spot } = at;
    const id = String(next++);
    rows.push({ id, item: smallItemOf(game, home.bit), home: { ...home }, look, room: room === undefined ? home.room : room, ...spot });
    return id;
  });
  if (rows.length) game.emit('world.small.loosen', { things: rows });
  return ids;
}

/** Whether what belongs in a place is theirs to take away: it is where they live, or what they own. */
export const mayKeep = (game: Game, who: Id, place: Id): boolean =>
  owns(game.world.places[place], who) || game.world.characters[who]?.homeId === place;

/** Remember what it looks like, before it goes among somebody's things. */
export function carryLook(game: Game, who: Id, pile: GroundItem, item: Id): void {
  if (pile.home && pile.look) game.emit('world.small.carry', { who, item, home: pile.home, look: pile.look });
}
/** How the one of these looks that they would put down next. */
export const lookCarried = (world: World, who: Id, item: Id): SmallLook | undefined => lastOf(world, who, item)?.look;
/** What is on the way out of their things: it looks as it did, and still belongs where it did. */
export function bringLook(game: Game, who: Id, item: Id): Pick<GroundItem, 'home' | 'look'> {
  const it = lastOf(game.world, who, item);
  if (!it) return {};
  game.emit('world.small.bring', { who, item });
  return { home: it.home, look: it.look };
}

/** What they carry of somebody else's goes back to where it was. */
function giveBack(game: Game, who: Id, to: Id): void {
  const foreign = (carriedOf(game.world)[who] ?? []).filter((c) => c.home.place !== to && !mayKeep(game, who, c.home.place));
  if (!foreign.length) return;
  const names: string[] = [];
  for (const c of foreign) {
    if (inHandOf(game, who) === c.item) takeInHand(game, null, who);
    if (game.has(who, c.item) > 0) {
      game.emit('item.add', { who, item: c.item, qty: -1 });
      names.push((game.content.items.get(c.item)?.label ?? 'thing').toLowerCase());
    }
  }
  game.emit('world.small.back', { who, things: foreign.map((c) => c.home) });
  if (names.length && who === game.player.id) game.narrate(`You put the ${names.join(' and the ')} back before you go.`, 'info');
}
/** Where nobody lives who would leave it like that, everything is in its place again the next morning, once nobody is there to see it. */
function tidy(game: Game): void {
  const { world } = game;
  const players = [...new Set([world.playerId, ...Object.keys(world.seats ?? {})])].filter((id) => world.characters[id]);
  const places = Object.keys(goneOf(world)).filter((p) => !players.some((id) => world.characters[id]!.location === p || mayKeep(game, id, p)));
  if (places.length) game.emit('world.small.tidy', { places });
}

// ------------------------------------------------------------------------------------------------------------- events

type Ground = Record<string, GroundItem>;
type Boxes = Record<string, Record<Id, number>>;
const isHome = (h: unknown): h is SmallHome => {
  const it = h as Partial<SmallHome> | null;
  return !!it && [it.place, it.room, it.piece, it.bit].every((v) => typeof v === 'string' && v.length < 200 && v !== '__proto__');
};
/** Without these, and without what is empty then. */
function withBack(gone: Gone, homes: readonly SmallHome[]): Gone {
  const next: Gone = structuredClone(gone) as Gone;
  for (const h of homes) {
    const room = next[h.place]?.[h.room];
    if (!room?.[h.piece]) continue;
    const left = room[h.piece]!.filter((b) => b !== h.bit);
    if (left.length) room[h.piece] = left;
    else delete room[h.piece];
    if (!Object.keys(room).length) delete next[h.place]![h.room];
    if (!Object.keys(next[h.place]!).length) delete next[h.place];
  }
  return next;
}
function setCarried(world: World, who: Id, list: readonly Carried[]): void {
  const { [who]: _had, ...rest } = carriedOf(world);
  world.flags.smallCarried = (list.length ? { ...rest, [who]: list } : rest) as unknown as Json;
}

export function registerSmallThings(api: ModApi): void {
  for (const [kind, label, weightKg, shape, description] of KINDS)
    api.item({ id: `small.${kind}`, label, weightKg, shape, description, size: weightKg > 2 ? 'medium' : 'small', tags: [SMALL_THING] });

  api.event<{ things: LooseRow[] }>({
    id: 'world.small.loosen',
    noise: true,
    reduce(world, d) {
      const ground: Ground = { ...((world.flags.groundItems as unknown as Ground | undefined) ?? {}) };
      const boxes: Boxes = { ...((world.flags.containers as unknown as Boxes | undefined) ?? {}) };
      const gone: Gone = { ...goneOf(world) };
      for (const { item, ...it } of d.things) {
        if (!isHome(it.home)) continue;
        const { place, room, piece, bit } = it.home;
        ground[it.id] = { ...it, place };
        boxes[`ground:${it.id}`] = { [item]: 1 };
        const had = gone[place]?.[room]?.[piece] ?? [];
        gone[place] = { ...gone[place], [room]: { ...gone[place]?.[room], [piece]: [...had, bit] } };
      }
      world.flags.groundItems = ground as never;
      world.flags.containers = boxes as never;
      world.flags.smallGone = gone as never;
    },
  });
  api.event<{ who: Id } & Carried>({
    id: 'world.small.carry',
    noise: true,
    reduce(world, { who, item, home, look }) {
      setCarried(world, who, [...(carriedOf(world)[who] ?? []), { item, home, look }]);
    },
  });
  api.event<{ who: Id; item: Id }>({
    id: 'world.small.bring',
    noise: true,
    reduce(world, d) {
      const last = lastOf(world, d.who, d.item);
      if (last)
        setCarried(
          world,
          d.who,
          carriedOf(world)[d.who]!.filter((c) => c !== last),
        );
    },
  });
  api.event<{ who: Id; things: SmallHome[] }>({
    id: 'world.small.back',
    noise: true,
    reduce(world, d) {
      const back = (h: SmallHome) => d.things.some((t) => t.place === h.place && t.room === h.room && t.piece === h.piece && t.bit === h.bit);
      setCarried(
        world,
        d.who,
        (carriedOf(world)[d.who] ?? []).filter((c) => !back(c.home)),
      );
      world.flags.smallGone = withBack(goneOf(world), d.things) as never;
    },
  });
  api.event<{ places: Id[] }>({
    id: 'world.small.tidy',
    noise: true,
    reduce(world, d) {
      const from = new Set(d.places);
      const ground = (world.flags.groundItems as unknown as Ground | undefined) ?? {};
      const swept = Object.values(ground).filter((g) => g.home && from.has(g.home.place));
      const boxes = { ...((world.flags.containers as unknown as Boxes | undefined) ?? {}) };
      for (const g of swept) delete boxes[`ground:${g.id}`];
      world.flags.containers = boxes as never;
      world.flags.groundItems = Object.fromEntries(Object.entries(ground).filter(([, g]) => !swept.includes(g))) as never;
      world.flags.smallGone = Object.fromEntries(Object.entries(goneOf(world)).filter(([p]) => !from.has(p))) as never;
    },
  });

  api.on('move', (ev, game) => giveBack(game, ev.data.who, ev.data.to));
  api.system({ id: 'core-life.tidy-up', every: 1440, offset: 4 * 60, run: tidy });
}
