import { currentRoomOf, fromPiece, groundPiles, toPiece, type MovedPile } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { PileOn, StandingPiece } from './arranged-room';
import { rotated } from './facing';
import type { LooseThing } from './street-things';
import { both, yawed } from './tilted';

// Things lying on furniture go where it goes, whether it is arranged or pushed.

/** What lies on which piece in a room, and where on it. */
export function pilesOn(
  game: Game,
  now: { place: string; room: string; mid: { x: number; z: number }; standing: readonly StandingPiece[] },
  things: readonly LooseThing[],
): Map<string, PileOn> {
  const out = new Map<string, PileOn>();
  const inRoom = (room: string | null | undefined) => (room ?? currentRoomOf(game, now.place)?.id) === now.room;
  for (const pile of groundPiles(game)) {
    if (pile.x === undefined || pile.z === undefined || !pile.up || pile.place !== now.place || !inRoom(pile.room)) continue;
    const [x, z] = [pile.x - now.mid.x, pile.z - now.mid.z];
    const under = now.standing
      .filter((p) => !p.hidden && !p.wall)
      .filter((p) => {
        const at = toPiece(p, x, z);
        return Math.abs(at.x) <= p.w / 2 + 0.02 && Math.abs(at.z) <= p.d / 2 + 0.02;
      })
      .sort((a, b) => (b.y ?? 0) + b.h - (a.y ?? 0) - a.h)[0];
    const thing = things.find((t) => t.kind === 'item' && t.id === pile.id);
    if (!under || !thing) continue;
    out.set(pile.id, {
      piece: under.key,
      ...toPiece(under, x, z),
      turn: (thing.yawRad * 180) / Math.PI - under.turn,
      y: thing.y,
      ...(thing.lie ? { lie: thing.lie } : {}),
    });
  }
  return out;
}
type Stands = Pick<StandingPiece, 'key' | 'x' | 'z' | 'turn' | 'hidden'>;
/** The middle of what lies there, when `at` is the spot it counts from. */
export function lyingAt(t: Pick<LooseThing, 'lie'>, at: { x: number; z: number }, yaw: number): { x: number; z: number } {
  if (!t.lie) return at;
  const over = rotated(t.lie.x, t.lie.z, yaw);
  return { x: at.x - over.x, z: at.z - over.z };
}
/** Where they lie now that what they lie on has moved. */
export function pilesMoved(
  piles: ReadonlyMap<string, PileOn>,
  was: readonly Stands[],
  now: readonly Stands[],
  mid: { x: number; z: number },
): MovedPile[] {
  return [...piles].flatMap(([id, on]): MovedPile[] => {
    const [old, it] = [was, now].map((l) => l.find((p) => p.key === on.piece && !p.hidden));
    if (!it || (old && old.x === it.x && old.z === it.z && old.turn === it.turn)) return [];
    const at = fromPiece(it, on.x, on.z);
    const spot = { id, x: mid.x + at.x, z: mid.z + at.z };
    if (on.lie) return [{ ...spot, turns: 0, tilt: both(yawed(((it.turn + on.turn) * Math.PI) / 180), on.lie.q) }];
    return [{ ...spot, turns: ((Math.round((it.turn + on.turn) / 90) % 4) + 4) % 4 }];
  });
}
