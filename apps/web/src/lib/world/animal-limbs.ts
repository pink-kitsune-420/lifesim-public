import type { V3 } from './animal-body';

// What every animal's body is put together with.

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const on = (p: V3, r: number) => [p[0], p[1], p[2], r] as const;

/** The joint between two bones of these lengths, bending toward +z when `bend` is 1. */
export function joint(a: V3, b: V3, la: number, lb: number, bend: 1 | -1): V3 {
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const d = Math.max(1e-4, Math.min(la + lb - 1e-4, Math.hypot(dy, dz)));
  const along = (la * la - lb * lb + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, la * la - along * along)) * bend;
  const [uy, uz] = [dy / d, dz / d];
  // Square to the leg, toward the front.
  return [lerp(a[0], b[0], la / (la + lb)), a[1] + uy * along + uz * off, a[2] + uz * along - uy * off];
}

/** Where a foot is in its step: back along the ground, then up and forward. */
export function step(phase: number, down: number): { z: number; y: number } {
  const p = ((phase % 1) + 1) % 1;
  if (p < down) return { z: 0.5 - p / down, y: 0 };
  const t = (p - down) / (1 - down);
  const ease = t * t * (3 - 2 * t);
  return { z: -0.5 + ease, y: Math.sin(t * Math.PI) };
}
