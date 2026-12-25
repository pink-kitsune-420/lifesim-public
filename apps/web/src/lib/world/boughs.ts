import type { Bough } from '@lifesim/bundled';
import { limb } from './plants';
import { cyl, shade, type PropPart } from './prop-parts';

// Which parts of a tree are its boughs, so that one can be cut off it, and where somebody climbing it would be.

interface Grown extends Bough {
  /** The parts that go with it when it is cut: itself, what grows from it, and the leaves at its end. */
  parts: ReadonlySet<PropPart>;
  part: PropPart;
}

/** Twigs drawn for a crown without leaves are thinner than this. */
const LEAST = 0.066;
const eighthTo = (x: number, z: number) => ((Math.round(Math.atan2(x, z) / (Math.PI / 4)) % 8) + 8) % 8;
const tipOf = (p: PropPart) => ({ x: p.x + (p.lean?.[0] ?? 0), y: p.y + p.h, z: p.z + (p.lean?.[1] ?? 0) });
const middle = (p: PropPart) => (p.s === 'limb' ? { x: p.x + (p.lean?.[0] ?? 0) / 2, y: p.y + p.h / 2, z: p.z + (p.lean?.[1] ?? 0) / 2 } : { x: p.x, y: p.y + p.h / 2, z: p.z }); // prettier-ignore
const apart = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Whether a limb starts somewhere along another, and not where that one starts. */
function growsFrom(p: PropPart, on: PropPart): boolean {
  if (apart(p, on) < 0.3) return false;
  const [lx, lz] = on.lean ?? [0, 0];
  for (let k = 0.3; k <= 1; k += 0.1) if (apart(p, { x: on.x + lx * k, y: on.y + on.h * k, z: on.z + lz * k }) < 0.12) return true;
  return false;
}

/** Its boughs from the lowest-numbered up, counted the same way whatever the time of year. */
export function boughsOf(parts: readonly PropPart[]): Grown[] {
  // A spruce has whorls of branches all round instead, a tier at a time, and keeps the top of itself.
  const tiers = parts.filter((p) => p.cut === 'needle');
  if (tiers.length)
    return tiers.slice(0, -3).map((p, n) => ({ n, y: p.y + 0.15, eighth: (n * 3) % 8, thick: 9, part: p, parts: new Set([p]) }));
  const all: { part: PropPart; parts: Set<PropPart> }[] = [];
  for (const p of parts) {
    if (p.s !== 'limb' || p.y < 1 || p.w < LEAST) continue;
    const parent = all.find((b) => growsFrom(p, b.part));
    if (parent) parent.parts.add(p);
    else if (Math.hypot(...(p.lean ?? [0, 0])) / p.h >= 0.35) all.push({ part: p, parts: new Set([p]) });
  }
  // Leaves and twigs go with the bough whose end they are nearest to.
  for (const p of parts) {
    if (p.y < 1 || (p.s === 'limb' ? p.w >= LEAST : p.s !== 'leaves')) continue;
    const at = middle(p);
    let best = all[0];
    for (const b of all) if (best && apart(at, tipOf(b.part)) < apart(at, tipOf(best.part))) best = b;
    if (best && apart(at, tipOf(best.part)) < 0.85) best.parts.add(p);
  }
  return all.slice(0, 24).map(({ part, parts: own }, n) => ({
    n, y: part.y, eighth: eighthTo(...(part.lean ?? [0, 1])), thick: Math.round(part.w * 100), part, parts: own,
  })); // prettier-ignore
}

const FRESH = '#e2c08f';
/** The tree without the boughs somebody has cut off it, and with the stubs where they were. */
export function without(parts: readonly PropPart[], lost: number): PropPart[] {
  if (!lost) return [...parts];
  const gone = boughsOf(parts).filter((b) => lost & (1 << b.n));
  const off = new Set(gone.flatMap((b) => [...b.parts]));
  return [
    ...parts.filter((p) => !off.has(p)),
    ...gone.flatMap(({ part: p }): PropPart[] => {
      if (p.s !== 'limb') return [cyl(p.x, p.y + 0.2, p.z, 0.3, 0.05, shade(FRESH, -0.2), 0.9)];
      const [lx, lz] = p.lean ?? [0, 0];
      const k = Math.min(0.3, 0.32 / Math.hypot(lx, lz));
      const end = p.w * 0.92;
      return [
        limb(p.x, p.y, p.z, lx * k, p.h * k, lz * k, p.w, p.c, 0.92),
        limb(p.x + lx * k, p.y + p.h * k, p.z + lz * k, lx * 0.02, Math.max(0.012, p.h * 0.02), lz * 0.02, end * 0.98, FRESH, 1),
      ];
    }),
  ];
}

/** The trunk at a height: where its middle is, from the foot, and how thick. */
export function trunkAt(parts: readonly PropPart[], y: number): { x: number; z: number; r: number } {
  let at = { x: 0, z: 0, r: 0.2 };
  for (const p of parts) {
    if ((p.s !== 'limb' && p.s !== 'cyl') || p.w < 0.12 || p.h < 0.4) continue;
    const [lx, lz] = p.lean ?? [0, 0];
    if (Math.hypot(lx, lz) / p.h >= 0.35 || p.y > y) continue;
    const k = Math.min(1, (y - p.y) / p.h);
    if (p.y > 0.6 || p.h > 1) at = { x: p.x + lx * k, z: p.z + lz * k, r: Math.max(0.06, (p.w / 2) * (1 - (1 - (p.taper ?? 1)) * k)) };
  }
  return at;
}
