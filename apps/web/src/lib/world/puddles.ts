import { seededRandom } from './prop-parts';

// Where rain collects. Worked out once for a tile from its roads and the lie of the land, so everyone finds the same puddles
// in the same places; how far each has filled follows from how much water there is.

export interface Puddle {
  n: number;
  x: number;
  z: number;
  /** Metres across when it is full, half of it. */
  r: number;
  /** How many times longer it is than wide, and which way: 0 along x, a quarter turn along z. */
  long: number;
  dir: number;
  /** How much water there has to be, 0 to 1, before any of it lies here. */
  from: number;
  /** On bare earth or grass: brown. */
  muddy?: boolean;
  /** Fed from below, whatever the weather. */
  always?: boolean;
  /** Out of a drain rather than into one. */
  foul?: boolean;
}
export interface Drain {
  x: number;
  z: number;
  along: 'x' | 'z';
}
interface Run {
  axis: 'x' | 'z';
  line: number;
  spans: readonly { from: number; to: number }[];
  /** Half as wide as what is driven on. */
  half: number;
  /** It has gutters that lead somewhere. */
  drained: boolean;
}

/** Metres from one drain to the next. */
const DRAINS = 26;

/** How wide a puddle is with so much water about; 0 when there is none in it. */
export const puddleNow = (p: Puddle, water: number): number =>
  p.always ? p.r : water <= p.from ? 0 : p.r * Math.sqrt((water - p.from) / (1 - p.from));

/** A point as the puddle has it: along it and across it, where 1 is its edge when it is `r` wide. */
export function within(p: Puddle, x: number, z: number, r: number): number {
  const [c, s] = [Math.cos(p.dir), Math.sin(p.dir)];
  const [dx, dz] = [x - p.x, z - p.z];
  return Math.hypot((dx * c + dz * s) / p.long, dz * c - dx * s) / r;
}
/** Its edge when it is `r` wide: smooth, and never quite an oval. `k` draws it in towards the middle. */
export function edgeOf(p: Puddle, r: number, k = 1): { x: number; z: number }[] {
  const [c, s] = [Math.cos(p.dir), Math.sin(p.dir)];
  return Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const q = r * k * (1 + 0.1 * Math.sin(a * 2 + p.n) + 0.07 * Math.sin(a * 3 + p.n * 1.7) + 0.035 * Math.sin(a * 5 + p.n * 2.3));
    const [u, v] = [Math.cos(a) * q * p.long, Math.sin(a) * q];
    return { x: p.x + u * c - v * s, z: p.z + u * s + v * c };
  });
}

export function findPuddles(o: {
  seed: number;
  runs: readonly Run[];
  origin: { x: number; z: number; size: number };
  height: (x: number, z: number) => number;
  free: (x: number, z: number, r: number) => boolean;
}): { puddles: Puddle[]; drains: Drain[] } {
  const rnd = seededRandom(o.seed + 5309);
  const puddles: Puddle[] = [];
  const drains: Drain[] = [];
  /** Water runs off a slope. */
  const level = (x: number, z: number, r: number) => {
    const y = o.height(x, z);
    return [-r, r].every((k) => Math.abs(o.height(x + k, z) - y) < 0.1 && Math.abs(o.height(x, z + k) - y) < 0.1);
  };
  const add = (x: number, z: number, r: number, from: number, muddy = false, long = 1.25, dir = rnd() * Math.PI) => {
    if (!o.free(x, z, r * 0.7) || !level(x, z, r)) return;
    if (puddles.some((p) => Math.hypot(p.x - x, p.z - z) < p.r * p.long + r * long)) return;
    puddles.push({ n: Math.abs(o.seed % 9973) + puddles.length * 13, x, z, r, from, long, dir, ...(muddy ? { muddy } : {}) });
  };
  for (const r of o.runs)
    for (const span of r.spans) {
      const point = (along: number, across: number) => (r.axis === 'x' ? { x: along, z: r.line + across } : { x: r.line + across, z: along });
      const long = span.to - span.from;
      const way = r.axis === 'x' ? 0 : Math.PI / 2;
      if (!r.drained) {
        // Ruts and hollows, wherever carts and feet have made them.
        for (let q = span.from + 3 + rnd() * 6; q < span.to - 2; q += 6 + rnd() * 11) {
          const p = point(q, (rnd() * 2 - 1) * r.half * 0.7);
          add(p.x, p.z, 0.45 + rnd() * 0.75, 0.12 + rnd() * 0.5, true);
        }
        continue;
      }
      const n = Math.max(1, Math.round(long / DRAINS));
      for (const side of [-1, 1])
        for (let i = 0; i < n; i++) {
          const at = span.from + ((i + 0.5) * long) / n;
          const d = point(at, side * (r.half - 0.28));
          drains.push({ ...d, along: r.axis });
          // The road falls towards the drains, so what is left lies about halfway between them.
          const r1 = 0.4 + rnd() * 0.45;
          const p = point(at + long / n / 2 + (rnd() - 0.5) * 5, side * (r.half - 0.15 - r1 * 0.85));
          if (i < n - 1 && rnd() < 0.75) add(p.x, p.z, r1, 0.25 + rnd() * 0.3, false, 1.8 + rnd() * 0.9, way);
          // And right by one that is blocked.
          if (rnd() < 0.14) add(d.x, d.z, 0.5 + rnd() * 0.3, 0.35, false, 1.7, way);
        }
      // Dips in the middle of the road take a real downpour.
      for (let q = span.from + 6 + rnd() * 12; q < span.to - 6; q += 14 + rnd() * 20) {
        const p = point(q, (rnd() * 2 - 1) * (r.half - 1.4));
        add(p.x, p.z, 0.5 + rnd() * 0.6, 0.5 + rnd() * 0.3);
      }
    }
  // Grass drinks most of it. Only the lowest spots stand under water, and only after a long day of rain.
  for (let i = 0; i < 26; i++) {
    const [x, z, r] = [o.origin.x + rnd() * o.origin.size, o.origin.z + rnd() * o.origin.size, 0.6 + rnd() * 1.1];
    const from = 0.7 + rnd() * 0.2;
    const near = [0, 1, 2, 3].map((k) => o.height(x + Math.cos((k * Math.PI) / 2) * 5, z + Math.sin((k * Math.PI) / 2) * 5));
    const y = o.height(x, z);
    const beside = o.runs.some((w) => Math.abs((w.axis === 'x' ? z : x) - w.line) < w.half + 4);
    if (!beside && near.every((h) => h >= y - 0.02)) add(x, z, r, from, true);
  }
  return { puddles, drains };
}
