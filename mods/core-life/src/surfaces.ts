// Putting things on tables, counters and other flat tops. A view says where the tops are; what fits is decided here,
// so it is the same in every view and for every kind of furniture.

import type { Game, Id, ItemDef, ItemSize } from '@lifesim/engine';
import { itemPhysical, transferStorageItem } from './carry';
import { fromPiece, toPiece } from './room-arrangement';
import { currentRoomOf } from './rooms';
import { droppable, groundPiles, nextPileId, type GroundPile } from './street';

/** How much room a thing takes on a table, in metres across. */
export const FOOTPRINT_M: Record<ItemSize, number> = { tiny: 0.14, small: 0.2, medium: 0.36, large: 0.56, bulky: 1 };

export interface TopRect {
  x: number;
  z: number;
  w: number;
  d: number;
}
/** A flat top in a room, in room metres. */
export interface Surface extends TopRect {
  id: string;
  /** "Coffee table". */
  label: string;
  /** Height of the top. */
  y: number;
  round?: boolean;
  /** Turned this far, in degrees, from lying square in the room; `w` and `d` are its own sides. */
  turn?: number;
  /** Parts of it that are always in use: a coffee machine, a sink. */
  fixed: TopRect[];
}

export const footprintOf = (item: ItemDef | undefined): number => (item ? FOOTPRINT_M[itemPhysical(item).size] : FOOTPRINT_M.small);

/** Whether a point is on a top, whichever way it is turned. */
export const onTop = (s: TopRect & { turn?: number }, x: number, z: number): boolean => {
  const at = s.turn ? toPiece({ x: s.x, z: s.z, turn: s.turn }, x, z) : { x: x - s.x, z: z - s.z };
  return Math.abs(at.x) <= s.w / 2 + 0.01 && Math.abs(at.z) <= s.d / 2 + 0.01;
};

/** Things standing on this top. */
export function pilesOn(game: Game, room: string, s: Surface): GroundPile[] {
  return groundPiles(game).filter((p) => p.up && p.place === game.player.location && p.room === room && onTop(s, p.x ?? 1e9, p.z ?? 1e9));
}

/**
 * Where something `size` metres across fits, or null. Big things go to the middle, small ones close to `near`:
 * several small things share a top that one big thing fills.
 */
export function freeSpot(s: Surface, size: number, taken: readonly TopRect[], near: { x: number; z: number }): { x: number; z: number } | null {
  if (s.turn) {
    // As if it lay square, and then back.
    const at = { x: s.x, z: s.z, turn: s.turn };
    const square = <T extends { x: number; z: number }>(p: T): T => {
      const q = toPiece(at, p.x, p.z);
      return { ...p, x: s.x + q.x, z: s.z + q.z };
    };
    const spot = freeSpot({ ...s, turn: undefined, fixed: s.fixed.map(square) }, size, taken.map(square), square(near));
    return spot && fromPiece(at, spot.x - s.x, spot.z - s.z);
  }
  const step = 0.04;
  const [rx, rz] = [(s.w - size) / 2, (s.d - size) / 2];
  if (rx < -0.001 || rz < -0.001) return null;
  const used = [...s.fixed, ...taken];
  const to = size >= FOOTPRINT_M.medium ? s : near;
  let best: { x: number; z: number; far: number } | null = null;
  const [nx, nz] = [Math.floor(rx / step + 1e-6), Math.floor(rz / step + 1e-6)];
  for (let i = -nx; i <= nx; i++)
    for (let k = -nz; k <= nz; k++) {
      const [x, z] = [s.x + i * step, s.z + k * step];
      if (s.round && Math.hypot(x - s.x, z - s.z) + size / 2 > s.w / 2 + 0.001) continue;
      if (used.some((u) => Math.abs(u.x - x) < (u.w + size) / 2 - 0.005 && Math.abs(u.z - z) < (u.d + size) / 2 - 0.005)) continue;
      const far = Math.hypot(x - to.x, z - to.z);
      if (!best || far < best.far - 1e-9) best = { x, z, far };
    }
  return best && { x: Math.round(best.x * 100) / 100, z: Math.round(best.z * 100) / 100 };
}

const spotFor = (game: Game, room: string, s: Surface, item: Id, near: { x: number; z: number }) =>
  freeSpot(
    s,
    footprintOf(game.content.items.get(item)),
    pilesOn(game, room, s).map((p) => {
      const size = Math.max(...p.items.map((i) => footprintOf(game.content.items.get(i.id))), FOOTPRINT_M.tiny);
      return { x: p.x!, z: p.z!, w: size, d: size };
    }),
    near,
  );

export interface PutChoice {
  item: Id;
  label: string;
  qty: number;
  /** Why it won't go there, or null. */
  blocked: string | null;
}

/** What the player carries, and whether each thing fits on this top. */
export function thingsToPutOn(game: Game, s: Surface): PutChoice[] {
  const room = currentRoomOf(game, game.player.location)?.id;
  if (!room) return [];
  const bySize = new Map<number, boolean>();
  return Object.entries(game.player.inventory)
    .filter(([id, n]) => n > 0 && droppable(game, id))
    .map(([id, qty]) => {
      const def = game.content.items.get(id)!;
      const size = footprintOf(def);
      if (!bySize.has(size)) bySize.set(size, !!spotFor(game, room, s, id, s));
      const tooBig = size > Math.min(s.w, s.d) + 0.001;
      return { item: id, label: def.label, qty, blocked: bySize.get(size) ? null : tooBig ? 'Too big for this.' : 'No room left.' };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Put one of something the player carries on this top, on the side they're standing. Returns why not, or null. */
export function putOnSurface(game: Game, s: Surface, item: Id, from: { x: number; z: number }): string | null {
  const def = game.content.items.get(item);
  const room = currentRoomOf(game, game.player.location)?.id;
  if (!def || !room || !droppable(game, item) || !game.has(game.player.id, item)) return "You don't have that with you.";
  const at = spotFor(game, room, s, item, from);
  if (!at) return footprintOf(def) > Math.min(s.w, s.d) + 0.001 ? 'Too big for this.' : 'No room left.';
  const id = nextPileId(game);
  // Square to the furniture, facing whoever put it there.
  const turns = Math.abs(from.x - s.x) / s.w > Math.abs(from.z - s.z) / s.d ? (from.x > s.x ? 1 : 3) : from.z >= s.z ? 0 : 2;
  game.emit('world.ground.add', { id, place: game.player.location, room, ...at, up: true, ...(turns ? { turns } : {}) });
  const moved = transferStorageItem(game, game.player.id, 'person', `ground:${id}`, item);
  if (!moved.ok) {
    game.emit('world.ground.remove', { id });
    return moved.message;
  }
  game.narrate(`You put the ${def.label.toLowerCase()} on the ${s.label.toLowerCase()}.`, 'info');
  return null;
}
