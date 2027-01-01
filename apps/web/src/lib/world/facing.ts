import type { PropPart } from './prop-parts';

// Which way a piece of furniture stands. Most stand square: by quarter turns. What somebody has turned by hand, or
// pushed, stands a little further round than that: `spin`, in radians.

export interface Turned {
  x: number;
  z: number;
  /** The footprint after the quarter turns, before the rest. */
  w: number;
  d: number;
  turns: number;
  spin?: number;
}

/** The way its front looks: 0 is +z. */
export const facingOf = (p: Pick<Turned, 'turns' | 'spin'>): number => (p.turns * Math.PI) / 2 + (p.spin ?? 0);
/** Its size as it was made, before any turning. */
export const madeSize = (p: Pick<Turned, 'w' | 'd' | 'turns'>): { w: number; d: number } => (p.turns % 2 ? { w: p.d, d: p.w } : { w: p.w, d: p.d });
/** A direction in degrees as quarter turns and the rest. */
export function splitTurn(deg: number): { turns: 0 | 1 | 2 | 3; spin: number } {
  const quarters = Math.round(deg / 90);
  const rest = deg - quarters * 90;
  return { turns: (((quarters % 4) + 4) % 4) as 0 | 1 | 2 | 3, spin: Math.abs(rest) < 0.05 ? 0 : (rest * Math.PI) / 180 };
}
/** `a` further round, as everything in the world turns. */
export const rotated = (x: number, z: number, a: number): { x: number; z: number } =>
  a ? { x: x * Math.cos(a) + z * Math.sin(a), z: z * Math.cos(a) - x * Math.sin(a) } : { x, z };
/** From an offset that counts the quarter turns only to where that is in the room. */
export const onPiece = (p: Pick<Turned, 'x' | 'z' | 'spin'>, dx: number, dz: number): { x: number; z: number } => {
  const at = rotated(dx, dz, p.spin ?? 0);
  return { x: p.x + at.x, z: p.z + at.z };
};
/** And back: a point in the room as an offset that counts the quarter turns only. */
export const offPiece = (p: Pick<Turned, 'x' | 'z' | 'spin'>, x: number, z: number): { x: number; z: number } =>
  rotated(x - p.x, z - p.z, -(p.spin ?? 0));
/** The upright box round it. */
export function boundsOf(p: Turned): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const [c, s] = [Math.abs(Math.cos(p.spin ?? 0)), Math.abs(Math.sin(p.spin ?? 0))];
  const [w, d] = [(p.w * c + p.d * s) / 2, (p.w * s + p.d * c) / 2];
  return { minX: p.x - w, maxX: p.x + w, minZ: p.z - d, maxZ: p.z + d };
}

/** Parts turned by any angle round their middle. By whole quarters `turnParts` is exact, and joins them better. */
export function spinParts(parts: readonly PropPart[], a: number): PropPart[] {
  if (!a) return [...parts];
  const pair = ([x, z]: readonly [number, number]): [number, number] => {
    const at = rotated(x, z, a);
    return [at.x, at.z];
  };
  return parts.map((p) => {
    const [x, z] = pair([p.x, p.z]);
    // What is round all the way is the same from every side.
    const even = (p.s === 'cyl' || p.s === 'ball') && Math.abs(p.w - p.d) < 0.002;
    const turns = p.s === 'box' || p.s === 'gable' || ((p.s === 'cyl' || p.s === 'ball') && !even);
    return {
      ...p,
      x,
      z,
      ...(turns ? { yaw: (p.yaw ?? 0) + a } : {}),
      ...(p.pts ? { pts: p.pts.map(pair) } : {}),
      // A box leans the way it is turned already.
      ...(p.lean && p.s !== 'box' ? { lean: pair(p.lean) } : {}),
      ...(p.laid ? { laid: [pair([p.laid[0], p.laid[2]])[0], p.laid[1], pair([p.laid[0], p.laid[2]])[1]] as [number, number, number] } : {}),
    };
  });
}
