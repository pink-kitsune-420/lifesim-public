import { CHUNK_METRES, distanceTo, lineAt, RIVER_HALF_WIDTH } from '@lifesim/bundled';
import type { OutdoorChunk } from './open-world';

// How deep the water is, and who can go where in it. The surface lies level with the ground; the bottom slopes away
// from the shore, so walking in goes from paddling to wading to swimming.

/** How far the feet of someone afloat hang below the surface: their chin is just above it. */
export const AFLOAT = 1.3;
/** As deep as anyone goes who can't swim right now. */
export const WADE = 1;
/** What a boat needs under it. */
const DRAUGHT = 0.3;
/** How far below floating someone counts as under. */
export const UNDER = 0.12;
/** What a diver's body needs between the bottom and the surface. */
const DIVER = 0.55;
/** How far off the coast the open sea begins, where the map is nothing but water. */
const OFFING = 30;
/** How deep lakes and rivers get at the most. */
const DEEPEST = { lake: 7.5, river: 4 } as const;

/**
 * How someone gets about: on dry land, wading only as far as they can stand, swimming, under the water, in a boat, in the air, or where there is no air.
 */
export type GoingBy = 'foot' | 'wade' | 'swim' | 'dive' | 'boat' | 'air' | 'craft' | 'float';

/** Metres from a point to the nearest shore, over water; negative on land. */
export function offShore(water: OutdoorChunk['water'], x: number, z: number): { gap: number; of: 'sea' | 'lake' | 'river' } {
  if (water.all) return { gap: Math.max(OFFING, z - CHUNK_METRES + OFFING), of: 'sea' };
  let best: { gap: number; of: 'sea' | 'lake' | 'river' } = { gap: -Infinity, of: 'lake' };
  const try_ = (gap: number, of: 'sea' | 'lake' | 'river') => void (gap > best.gap && (best = { gap, of }));
  if (water.river) {
    const line = lineAt(water.river, x);
    if (line !== null) try_(RIVER_HALF_WIDTH - Math.abs(z - line), 'river');
  }
  if (water.sea) {
    const line = lineAt(water.sea, x);
    if (line !== null) try_(z - line, 'sea');
  }
  for (const lake of water.lakes) try_(-distanceTo(lake, x, z, true), 'lake');
  return best;
}

export function depthOf(water: OutdoorChunk['water'], x: number, z: number): number {
  const { gap, of } = offShore(water, x, z);
  if (gap <= 0) return 0;
  if (of === 'river') return Math.min(DEEPEST.river, gap * 0.6);
  // The bottom rolls a little, more so where it is deep. The same everywhere on the map, so tiles always meet.
  const roll = (Math.sin(x * 0.071 + z * 0.043) + Math.sin(z * 0.097 - x * 0.034 + 2) + Math.sin((x + z) * 0.19) * 0.4) / 2.4;
  if (of === 'lake') return Math.min(DEEPEST.lake, gap * 0.36) + roll * Math.min(0.5, Math.max(0, gap - 4) * 0.06);
  return seaDepth(gap) + roll * Math.min(1.5, Math.max(0, gap - 6) * 0.03);
}

/** A beach, a shelf where the light still reaches the bottom, a slope with reefs on it, and then the deep. */
function seaDepth(gap: number): number {
  const steps = [[0, 0], [26, 4.7], [50, 5.4], [100, 14], [230, 26]] as const; // prettier-ignore
  for (let i = 1; i < steps.length; i++) {
    const [[g0, d0], [g1, d1]] = [steps[i - 1]!, steps[i]!];
    if (gap <= g1) return d0 + ((gap - g0) / (g1 - g0)) * (d1 - d0);
  }
  return 26;
}

/** Whether water this deep stops someone going `by`. */
export const stopsIn = (by: GoingBy, depth: number): boolean =>
  by === 'air' || by === 'craft' || by === 'swim'
    ? false
    : by === 'dive'
      ? depth < DIVER
      : by === 'boat'
        ? depth < DRAUGHT
        : by === 'wade'
          ? depth > WADE
          : depth > 0;

/** Afloat: on the move, or keeping their head up in one place. */
export const isSwimming = (a: { motion?: string }): boolean => a.motion === 'swimming' || a.motion === 'treading' || isUnder(a);
/** Below the surface, on the move or hanging there. */
export const isUnder = (a: { motion?: string }): boolean => a.motion === 'diving' || a.motion === 'hovering';
