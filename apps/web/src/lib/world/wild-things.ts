import type { Hill } from '@lifesim/bundled';
import { rock, shade, type PropPart } from './prop-parts';

// Mountains, caves and old stones: what stands in the wild, built from the same simple parts as everything else.

type Pt = [number, number];
export const GRANITE = '#8d8f92';
const SNOW = '#eef3f7';

/** Bands of ground up a mountain, as how far out from the summit each one starts. */
const BANDS = [
  { q: 0.62, y: -0.0172, c: '#98a576' },
  { q: 0.49, y: -0.0148, c: '#a3a288' },
  { q: 0.37, y: -0.0124, c: '#a5a49b' },
  { q: 0.215, y: -0.01, c: SNOW },
] as const;
export const TREE_LINE = 0.44;

/** How far up the nearest mountain a point is: 0 at the summit, 1 at its foot, more beyond. */
export function upMountain(peaks: readonly Hill[], x: number, z: number): number {
  return peaks.reduce((m, h) => Math.min(m, Math.hypot((x - h.x) / h.rx, (z - h.z) / h.rz)), Infinity);
}

/** What is left of an outline inside a square tile. */
function inTile(pts: Pt[], ox: number, oz: number, size: number): Pt[] {
  let left = pts;
  for (const [k, sign, edge] of [
    [0, 1, ox],
    [0, -1, ox + size],
    [1, 1, oz],
    [1, -1, oz + size],
  ] as const) {
    const out: Pt[] = [];
    left.forEach((p, i) => {
      const q = left[(i + 1) % left.length]!;
      const [a, b] = [(p[k] - edge) * sign, (q[k] - edge) * sign];
      if (a >= 0) out.push(p);
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    left = out;
  }
  return left;
}

/** Thinning grass, scree, bare rock and snow. Both tiles draw their side of the same line. */
export function mountainGround(peaks: readonly Hill[], ox: number, oz: number, size: number): PropPart[] {
  return BANDS.flatMap(({ q, y, c }, level) =>
    peaks.flatMap((h): PropPart[] => {
      const wave = h.x * 0.37 + h.z * 0.21 + level * 1.7;
      const rim = Array.from({ length: 40 }, (_, i): Pt => {
        const a = (i / 40) * Math.PI * 2;
        const r = q * (1 + 0.06 * Math.sin(a * 3 + wave) + 0.035 * Math.sin(a * 7 + wave * 2));
        return [h.x + Math.cos(a) * h.rx * r, h.z + Math.sin(a) * h.rz * r];
      });
      const pts = inTile(rim, ox, oz, size);
      return pts.length < 3 ? [] : [{ s: 'poly', x: 0, y, z: 0, w: 0, h: 0, d: 0, c, pts }];
    }),
  );
}

/** A crag: a tall block with others leaning on it. `sink` is how far its foot goes down, to meet sloping ground. */
export function buildCrag(w: number, d: number, h: number, rnd: () => number, snowy: boolean, sink = 0): PropPart[] {
  const c = shade(GRANITE, rnd() * 0.14 - 0.07);
  const cap = snowy ? { cap: SNOW } : {};
  const side = rnd() < 0.5 ? -1 : 1;
  const block = (x: number, z: number, bw: number, bh: number, bd: number, tone: number, taper: number) =>
    rock(x, -sink, z, bw, bh + sink, bd, shade(c, tone), rnd, { taper, ...cap, lean: [(rnd() - 0.5) * bw * 0.14, -bd * 0.05] });
  const low = h * (0.5 + rnd() * 0.14);
  if (h < 3.2)
    return [
      block(-side * w * 0.12, -d * 0.08, w * 0.76, h, d * 0.84, 0, 0.6),
      block(side * w * 0.28, d * 0.2, w * 0.44, h * 0.55, d * 0.6, 0.08, 0.62),
    ];
  return [
    block(-side * w * 0.1, -d * 0.16, w * 0.72, low, d * 0.68, -0.03, 0.8),
    // The upper half stands on the lower one, set back a little.
    rock(-side * w * 0.1, low, -d * 0.2, w * 0.56, h - low, d * 0.52, c, rnd, { taper: 0.42, ...cap, lean: [side * w * 0.05, -d * 0.04] }),
    block(side * w * 0.27, -d * 0.02, w * 0.46, h * (0.42 + rnd() * 0.16), d * 0.66, 0.05, 0.66),
    block(-side * w * 0.2, d * 0.27, w * 0.52, h * (0.2 + rnd() * 0.12), d * 0.44, 0.1, 0.7),
  ];
}

export const CAVE = { w: 8.4, d: 5.4, h: 5.6 } as const;
/** The way into a cave, facing +Z. */
export function buildCaveMouth(rnd: () => number, sink = 0): PropPart[] {
  const c = shade(GRANITE, -0.04);
  const at = (x: number, z: number, w: number, h: number, d: number, tone: number, taper = 0.72) =>
    rock(x, -sink, z, w, h + sink, d, shade(c, tone), rnd, { taper });
  return [
    at(0, -1.5, 7.6, 5.4, 2.3, -0.06, 0.66),
    { s: 'box', x: 0, y: -sink, z: 0.55, w: 3.1, h: 2.75 + sink, d: 1.8, c: '#14161c' },
    at(-2.75, 0.75, 2.9, 3.5, 3.4, 0),
    at(2.75, 0.75, 2.9, 3.2, 3.4, 0.04),
    rock(0.1, 2.5, 0.6, 4.7, 1.9, 3, shade(c, 0.07), rnd, { taper: 0.74 }),
    at(-3.3, 2.1, 1.5, 0.9, 1.1, 0.1),
    at(3.1, 2.15, 1.2, 0.6, 1, 0.12),
  ];
}

/** One old stone, standing taller than you or fallen flat. */
export function buildStandingStone(w: number, d: number, h: number, rnd: () => number): PropPart[] {
  return [rock(0, -0.2, 0, w, h + 0.2, d, shade('#a3a399', rnd() * 0.14 - 0.07), rnd, { taper: 0.78, sides: 6, lean: [(rnd() - 0.5) * 0.2, 0] })];
}

/** A length of broken wall along x. */
export function buildRuinWall(w: number, rnd: () => number, sink = 0): PropPart[] {
  const n = Math.max(2, Math.round(w / 1.1));
  const c = '#a49c8b';
  return Array.from({ length: n }, (_, i): PropPart => {
    const h = 0.5 + rnd() * (i % 3 === 0 ? 2.4 : 1.5);
    return { s: 'box', x: ((i + 0.5) / n - 0.5) * w, y: -sink, z: 0, w: w / n, h: h + sink, d: 0.6, c: shade(c, rnd() * 0.12 - 0.06) };
  });
}
