import { CUT_AT } from '@lifesim/bundled';
import type { PropPart } from './prop-parts';

// Things that stood up and are on their way down, or lying: trees, and lamp posts with a tree on them.

/** Height of the cut: what is left standing. */
export const STUMP = CUT_AT;
/** Whether a tree has only now come down: it was cut, or a gale took it as it stood. */
export const justFell = (t: { stage: string; by?: string }, was: string | undefined): boolean =>
  t.stage === 'down' && (was === 'notched' || (!t.by && was !== 'down'));
/** Seconds from the last cut until it lies still. */
export const FALL_S = 2.6;

/** How far over it is after that long, from 0 to a quarter turn: hardly at all, and then all at once. */
export function fallAngle(t: number): number {
  const down = FALL_S - 0.5;
  if (t <= 0) return 0;
  if (t < down) return (Math.PI / 2) * ((Math.exp((2.6 * t) / down) - 1) / (Math.exp(2.6) - 1));
  // It lands, and the branches push it up again a little.
  const k = Math.min(1, (t - down) / 0.5);
  return Math.PI / 2 - Math.sin(k * Math.PI) * 0.05 * (1 - k);
}

/** A trunk or bough shortened to what is above a height, or null when all of it is below. */
function above(p: PropPart, y: number): PropPart | null {
  if (p.s !== 'limb' && p.s !== 'cyl') return p;
  if (p.y >= y) return p;
  if (p.y + p.h <= y + 0.05) return null;
  const k = (y - p.y) / p.h;
  const [lx, lz] = p.lean ?? [0, 0];
  const taper = p.taper ?? 1;
  const w = p.w * (1 - (1 - taper) * k);
  return {
    ...p, s: 'limb', y, h: p.h * (1 - k), x: p.x + lx * k, z: p.z + lz * k, w, d: w, taper: (p.w * taper) / w, lean: [lx * (1 - k), lz * (1 - k)],
  }; // prettier-ignore
}

/** What is above the cut, tipped over its foot by `angle` toward `way`. Boughs under the trunk are crushed flat. */
export function tipped(parts: readonly PropPart[], way: number, angle: number, thick: number): PropPart[] {
  const [ux, uz] = [Math.sin(way), Math.cos(way)];
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  // It slides off the stump as it goes.
  const from = STUMP - (STUMP - thick * 0.5) * s;
  const turn = (x: number, y: number, z: number): [number, number, number] => {
    const along = x * ux + z * uz;
    const up = y - STUMP;
    const now = along * c + up * s;
    return [x + (now - along) * ux, from + up * c - along * s, z + (now - along) * uz];
  };
  return parts.flatMap((q): PropPart[] => {
    const p = above(q, STUMP);
    if (!p) return [];
    if (p.s === 'limb' || p.s === 'cyl') {
      const [lx, lz] = p.lean ?? [0, 0];
      const a = turn(p.x, p.y, p.z);
      const b = turn(p.x + lx, p.y + p.h, p.z + lz);
      // A limb goes up from its foot.
      const over = b[1] < a[1];
      const [lo, hi] = over ? [b, a] : [a, b];
      const y = Math.max(0.02, lo[1]);
      const taper = p.taper ?? 1;
      return [
        {
          ...p, s: 'limb', x: lo[0], y, z: lo[2], h: Math.max(0.012, hi[1] - y), lean: [hi[0] - lo[0], hi[2] - lo[2]],
          w: over ? p.w * taper : p.w, d: over ? p.w * taper : p.w, taper: over ? 1 / Math.max(0.05, taper) : taper,
        },
      ]; // prettier-ignore
    }
    const mid = turn(p.x, p.y + p.h / 2, p.z);
    const w = p.w + (Math.min(p.w, p.h) - p.w) * s * 0.35;
    const h = p.h + (Math.min(p.w, p.h) * 0.86 - p.h) * s;
    // The underside is pressed into the ground.
    const y = Math.max(-h * 0.22, mid[1] - h / 2);
    return [{ ...p, x: mid[0], y, z: mid[2], w, d: w, h, ...(p.cut === 'needle' && s > 0.5 ? { cut: 'small' as const } : {}) }];
  });
}
