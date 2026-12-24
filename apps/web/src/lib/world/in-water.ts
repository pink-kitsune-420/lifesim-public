import { distanceTo, lineAt, RIVER_HALF_WIDTH } from '@lifesim/bundled';
import type { OutdoorChunk } from './open-world';

// How deep the water is, and who can go where in it. The surface lies level with the ground; the bottom slopes away
// from the shore, so walking in goes from paddling to wading to swimming.

/** How far the feet of someone afloat hang below the surface: their chin is just above it. */
export const AFLOAT = 1.3;
/** As deep as anyone goes who can't swim right now. */
export const WADE = 1;
/** What a boat needs under it. */
const DRAUGHT = 0.3;
const DEEPEST = 4;

/**
 * How someone gets about: on dry land, wading only as far as they can stand, swimming, in a boat, or in the air.
 */
export type GoingBy = 'foot' | 'wade' | 'swim' | 'boat' | 'air';

/** Metres from a point to the nearest shore, over water; negative on land. */
export function offShore(water: OutdoorChunk['water'], x: number, z: number): { gap: number; slope: number } {
  if (water.all) return { gap: 99, slope: 1 };
  let best = { gap: -Infinity, slope: 0.3 };
  const try_ = (gap: number, slope: number) => void (gap > best.gap && (best = { gap, slope }));
  if (water.river) {
    const line = lineAt(water.river, x);
    if (line !== null) try_(RIVER_HALF_WIDTH - Math.abs(z - line), 0.6);
  }
  if (water.sea) {
    const line = lineAt(water.sea, x);
    if (line !== null) try_(z - line, 0.16);
  }
  for (const lake of water.lakes) try_(-distanceTo(lake, x, z, true), 0.32);
  return best;
}

export function depthOf(water: OutdoorChunk['water'], x: number, z: number): number {
  const { gap, slope } = offShore(water, x, z);
  return gap <= 0 ? 0 : Math.min(DEEPEST, gap * slope);
}

/** Whether water this deep stops someone going `by`. */
export const stopsIn = (by: GoingBy, depth: number): boolean =>
  by === 'air' || by === 'swim' ? false : by === 'boat' ? depth < DRAUGHT : by === 'wade' ? depth > WADE : depth > 0;

/** Afloat: on the move, or keeping their head up in one place. */
export const isSwimming = (a: { motion?: string }): boolean => a.motion === 'swimming' || a.motion === 'treading';
