// Where loose things come to rest, at any height and tilt, and what somebody holds in their hands. Only the end of a
// movement is an event, never the movement itself, so a life replays to the same room whatever happened in between.

import type { Game, Id, ModApi, World } from '@lifesim/engine';
import type { GroundItem } from './street';

/** How something lies: a turn in space as x, y, z, w. Left out when it stands upright. */
export type Tilt = readonly [number, number, number, number];
/** Where one thing has come to rest. */
export interface RestingThing {
  id: string;
  x: number;
  z: number;
  /** Metres above the floor of its room, or the ground. With it, it lies exactly here; without, a view finds a good spot near by. */
  y?: number;
  tilt?: Tilt;
  /** On furniture. */
  up?: true;
  /** It went into another room. */
  room?: string | null;
}

/** More than this never comes to rest at once. */
export const MOST_AT_ONCE = 200;
const HIGHEST_M = 200;
const FAR_M = 1e6;

const fine = (n: number) => Math.round(n * 1000) / 1000 || 0;
/** Long things would be off by a hand's breadth at their far end. */
const finer = (n: number) => Math.round(n * 1e5) / 1e5 || 0;
const number = (v: unknown, most: number): number | null => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most ? fine(v) : null);

/** A tilt of length 1, or nothing when it is upright or not one at all. */
export function cleanTilt(raw: unknown): Tilt | undefined {
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  const size = Math.hypot(...(raw as number[]));
  if (!(size > 1e-6)) return undefined;
  // The same turn can be written two ways: always the one with w above 0.
  const sign = (raw[3] as number) < 0 ? -1 : 1;
  const [x, y, z, w] = (raw as number[]).map((n) => finer((sign * n) / size)) as [number, number, number, number];
  return w === 1 ? undefined : [x, y, z, w];
}

/** Resting places from the engine, another player or a file: only what makes sense, and each thing once. */
export function cleanResting(raw: unknown): RestingThing[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, RestingThing>();
  for (const r of raw.slice(0, MOST_AT_ONCE) as Partial<RestingThing>[]) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string') continue;
    const [x, z] = [number(r.x, FAR_M), number(r.z, FAR_M)];
    if (x === null || z === null) continue;
    const y = number(r.y, HIGHEST_M);
    const tilt = cleanTilt(r.tilt);
    out.set(r.id, {
      id: r.id,
      x,
      z,
      ...(y === null ? {} : { y }),
      ...(tilt ? { tilt } : {}),
      ...(r.up === true ? { up: true as const } : {}),
      ...(r.room === null || typeof r.room === 'string' ? { room: r.room } : {}),
    });
  }
  return [...out.values()];
}

type Ground = Record<string, GroundItem>;
const groundOf = (world: World) => (world.flags.groundItems as unknown as Ground | undefined) ?? {};

/** These have come to rest. Saves one event for all of them, and none when nothing is where it wasn't. */
export function restThings(game: Game, things: readonly RestingThing[]): number {
  const now = groundOf(game.world);
  const moved = cleanResting(things).filter((t) => {
    const was = Object.hasOwn(now, t.id) ? now[t.id] : undefined;
    return was && JSON.stringify(settled(was, t)) !== JSON.stringify(was);
  });
  if (moved.length) game.emit('world.ground.rest', { things: moved });
  return moved.length;
}

/** A thing where it lies now. Quarter turns are part of its tilt from here on. */
function settled(was: GroundItem, t: RestingThing): GroundItem {
  const { x: _x, z: _z, y: _y, tilt: _tilt, up: _up, turns: _turns, ...rest } = was;
  return {
    ...rest,
    ...(t.room === undefined ? {} : { room: t.room }),
    x: t.x,
    z: t.z,
    ...(t.up ? { up: true as const } : {}),
    ...(t.y === undefined ? {} : { y: t.y }),
    ...(t.tilt ? { tilt: t.tilt } : {}),
  };
}

type Hands = Record<Id, Id>;
const handsOf = (world: World) => (world.flags.inHands as unknown as Hands | undefined) ?? {};

/** What somebody holds. It is theirs all the while, so it can't get lost; once it isn't, their hands are empty. */
export function inHandOf(game: Game, who: Id = game.player.id): Id | null {
  const hands = handsOf(game.world);
  const item = Object.hasOwn(hands, who) ? hands[who]! : null;
  return item && (game.world.characters[who]?.inventory[item] ?? 0) > 0 ? item : null;
}

/** Take something they carry in their hands, or nothing. Returns why not, or null. */
export function takeInHand(game: Game, item: Id | null, who: Id = game.player.id): string | null {
  if (item === null) {
    if (Object.hasOwn(handsOf(game.world), who)) game.emit('world.hands', { who, item: null });
    return null;
  }
  if (!((game.world.characters[who]?.inventory[item] ?? 0) > 0)) return "You don't have that with you.";
  if (inHandOf(game, who) !== item) game.emit('world.hands', { who, item });
  return null;
}

export function registerThings(api: ModApi): void {
  api.event<{ things: RestingThing[] }>({
    id: 'world.ground.rest',
    noise: true,
    reduce(world, d) {
      const now = groundOf(world);
      const next = { ...now };
      for (const t of cleanResting(d.things)) if (Object.hasOwn(now, t.id)) next[t.id] = settled(now[t.id]!, t);
      world.flags.groundItems = next as never;
    },
  });
  api.event<{ who: Id; item: Id | null }>({
    id: 'world.hands',
    noise: true,
    reduce(world, d) {
      const { [d.who]: _had, ...rest } = handsOf(world);
      world.flags.inHands = (d.item === null ? rest : { ...rest, [d.who]: d.item }) as never;
    },
  });
}
