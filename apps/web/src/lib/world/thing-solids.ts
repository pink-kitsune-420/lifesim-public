import { itemPhysical, type GroundPile, type Surface } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { Shape, SolidSpec } from '../physics/solid';
import type { StandingPiece } from './arranged-room';
import { rotated } from './facing';
import { heftOf, HOLLOW } from './piece-weight';
import type { PropPart } from './prop-parts';
import { yawed } from './tilted';

// What things are like to our own physics, worked out from how they are drawn and what they weigh. So whatever a pack
// adds falls and rolls like everything else, without anybody having to describe it twice.

export interface Solidity {
  shapes: Shape[];
  bounce: number;
}
const known = new WeakMap<readonly PropPart[], Solidity>();

/** A ball for what is one, a prism with many sides for what is round and stands upright, and a box for everything else. */
export function solidityOf(parts: readonly PropPart[]): Solidity {
  const had = known.get(parts);
  if (had) return had;
  let [x0, x1, y0, y1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const p of parts) {
    const [lx, lz] = p.s === 'limb' ? (p.lean ?? [0, 0]) : [0, 0];
    // A limb that lies is as thick as it is round.
    const fat = p.s === 'limb' ? p.w / 2 : 0;
    const [c, s] = [Math.abs(Math.cos(p.yaw ?? 0)), Math.abs(Math.sin(p.yaw ?? 0))];
    const [hw, hd] = [(p.w * c + p.d * s) / 2, (p.d * c + p.w * s) / 2];
    x0 = Math.min(x0, p.x - hw, p.x + lx - hw);
    x1 = Math.max(x1, p.x + hw, p.x + lx + hw);
    z0 = Math.min(z0, p.z - hd, p.z + lz - hd);
    z1 = Math.max(z1, p.z + hd, p.z + lz + hd);
    y0 = Math.min(y0, p.y - (lx || lz ? fat : 0));
    y1 = Math.max(y1, p.y + p.h + (lx || lz ? fat : 0));
  }
  const [w, h, d] = [size(x1 - x0), size(y1 - y0), size(z1 - z0)];
  const at = { x: (x0 + x1) / 2, y: y0, z: (z0 + z1) / 2 };
  const bulk = (p: PropPart) => p.w * p.d * (p.s === 'limb' ? Math.hypot(p.h, ...(p.lean ?? [0, 0])) : p.h);
  const most = Math.max(...parts.map(bulk));
  const main = parts.filter((p) => bulk(p) > most * 0.15);
  const even = Math.abs(w - d) < Math.max(w, d) * 0.25;
  const middle = (p: PropPart) => Math.hypot(p.x - at.x, p.z - at.z) < Math.max(w, d) * 0.12;
  const is: Solidity =
    main.every((p) => p.s === 'ball' && middle(p)) && even && Math.abs(h - w) < w * 0.25
      ? { shapes: [{ kind: 'ball', r: (w + h + d) / 6, ...at }], bounce: 0.6 }
      : main.every((p) => (p.s === 'cyl' || p.s === 'ball') && middle(p)) && even
        ? { shapes: [{ kind: 'prism', r: (w + d) / 4, h, ...at }], bounce: 0.15 }
        : { shapes: [{ kind: 'box', w, h, d, ...at }], bounce: 0.12 };
  known.set(parts, is);
  return is;
}

const size = (v: number) => Math.max(0.012, v);
/** Everything in a pile together, in kilograms. */
export const pileWeight = (game: Game, p: Pick<GroundPile, 'items'>): number =>
  Math.max(
    0.03,
    p.items.reduce((n, i) => {
      const def = game.content.items.get(i.id);
      return n + (def ? itemPhysical(def).weightKg * i.qty : 0);
    }, 0),
  );

/** Furniture as it stands in the way of what falls: a top on legs, a seat with a back, or a block. In metres from the middle of the room. */
export function pieceSolid(game: Game, place: string, p: StandingPiece, top: Surface | undefined, floorY: number): SolidSpec | null {
  if (p.hidden || p.wall || p.h < 0.03) return null;
  const { shape } = heftOf(game, place, p);
  const high = top ? Math.max(0.05, top.y - floorY - (p.y ?? 0)) : p.h;
  const box = (x: number, y: number, z: number, w: number, h: number, d: number): Shape => ({ kind: 'box', x, y, z, w, h, d });
  let shapes: Shape[];
  // Things stand between its boards, and not in a block of wood.
  if (p.boards) shapes = p.boards.map((b) => ({ kind: 'box', x: b.x, y: b.y, z: b.z, w: size(b.w), h: size(b.h), d: size(b.d) }));
  else if (HOLLOW.has(shape) || (shape === 'design' && top)) {
    const leg = 0.05;
    const [lx, lz] = [p.w / 2 - leg, p.d / 2 - leg];
    shapes = [box(0, high - 0.04, 0, p.w, 0.04, p.d), ...[-1, 1].flatMap((i) => [-1, 1].map((k) => box(i * lx, 0, k * lz, leg, high - 0.04, leg)))];
  } else if (/sofa|couch|armchair|bench-seat|chair/.test(shape) && p.h > 0.6) {
    // Its back is at the back: a piece faces +z.
    const seat = Math.min(0.46, p.h * 0.55);
    const thick = Math.min(0.2, p.d * 0.25);
    shapes = [box(0, 0, 0, p.w, seat, p.d), box(0, seat, -p.d / 2 + thick / 2, p.w, p.h - seat, thick)];
  } else shapes = [box(0, 0, 0, p.w, high, p.d)];
  return { id: `piece:${p.key}`, shapes, mass: Infinity, x: p.x, y: p.y ?? 0, z: p.z, q: yawed((p.turn * Math.PI) / 180), grip: 0.5 };
}

/** The four walls of a room, its middle at 0. Thick, so that nothing ends up behind them. */
export function wallSolids(w: number, d: number, inset: number): SolidSpec[] {
  const [hw, hd, t, h] = [w / 2 - inset, d / 2 - inset, 1, 12];
  const wall = (id: string, x: number, z: number, ww: number, dd: number): SolidSpec => ({
    id,
    mass: Infinity,
    grip: 0.4,
    shapes: [{ kind: 'box', w: ww, h, d: dd, y: -1 }],
    x,
    z,
  });
  return [
    wall('wall:w', -hw - t / 2, 0, t, d + 2 * t),
    wall('wall:e', hw + t / 2, 0, t, d + 2 * t),
    wall('wall:n', 0, -hd - t / 2, w + 2 * t, t),
    wall('wall:s', 0, hd + t / 2, w + 2 * t, t),
  ];
}
/** Whether a spot is over a piece, for finding what a thing came to rest on. */
export const over = (p: { x: number; z: number; w: number; d: number; turn?: number }, x: number, z: number): boolean => {
  const l = rotated(x - p.x, z - p.z, (-(p.turn ?? 0) * Math.PI) / 180);
  return Math.abs(l.x) <= p.w / 2 + 0.02 && Math.abs(l.z) <= p.d / 2 + 0.02;
};
