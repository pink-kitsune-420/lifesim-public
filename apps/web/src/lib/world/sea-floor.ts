import { CHUNK_METRES } from '@lifesim/bundled';
import { buildBoat } from './boat-parts';
import { offShore } from './in-water';
import type { OutdoorChunk, OutdoorObject } from './open-world';
import { hashText, rock, seededRandom, shade, type PropPart } from './prop-parts';

// What grows and lies on the bottom of lakes, rivers and the sea. Worked out from where it is, so it is the same in
// every view and every time you come back, and only when somebody goes down there.

export type SeaKind = 'kelp' | 'sea-weed' | 'coral' | 'sea-rock' | 'sea-thing' | 'wreck' | 'drowned-stone';
/** Plants that sway. */
export const SWAYS: ReadonlySet<string> = new Set<SeaKind>(['kelp', 'sea-weed']);

export type SunkenSpot = OutdoorChunk['sunken'][number];

const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h, d, c });
const cyl = (x: number, y: number, z: number, w: number, h: number, c: string, taper = 1, glow = false): PropPart => ({
  s: 'cyl',
  x,
  y,
  z,
  w,
  h,
  d: w,
  c,
  taper,
  ...(glow ? { glow } : {}),
});
const ball = (x: number, y: number, z: number, w: number, h: number, c: string, glow = false): PropPart => ({
  s: 'ball',
  x,
  y,
  z,
  w,
  h,
  d: w,
  c,
  ...(glow ? { glow } : {}),
});

const CORALS = ['#e8746a', '#f0a35e', '#d65f9a', '#b07ad0', '#f2d06b', '#ef8fa8'];
const STONE = '#7f8f92';
const TIMBER = '#5b4a3a';
const MARBLE = '#c3cdc4';
const MOSS = '#5f9068';

/** Slow swells of more here and less there, from -1 to 1. */
const drift = (x: number, z: number, size: number, seed: number) =>
  (Math.sin(x / size + seed) + Math.sin(z / size - seed * 1.7) + Math.sin((x + z) / (size * 0.7) + seed * 0.6)) / 3;

/** A blade growing up and out from (x, y, z). */
const blade = (x: number, y: number, z: number, w: number, h: number, lean: [number, number], c: string, rnd: () => number): PropPart =>
  rock(x, y, z, w, h, w * 0.5, c, rnd, { taper: 0.18, sides: 4, lean });

function kelp(rnd: () => number, tall: number): PropPart[] {
  const c = shade('#66853a', rnd() * 0.24 - 0.12);
  return Array.from({ length: 2 + Math.floor(rnd() * 2) }, (_, s): PropPart[] => {
    const h = tall * (s ? 0.55 + rnd() * 0.4 : 1);
    const [x0, z0] = [(rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.7];
    const [bx, bz] = [rnd() - 0.5, rnd() - 0.5];
    const at = (y: number) => [x0 + bx * Math.sin((y / tall) * 2.2) * 0.9, z0 + bz * Math.sin((y / tall) * 2.2) * 0.9] as const;
    const n = Math.max(3, Math.round(h / 0.9));
    return Array.from({ length: n }, (_, i): PropPart[] => {
      const [y, y2] = [(i / n) * h, ((i + 1) / n) * h];
      const [[x, z], [x2, z2]] = [at(y), at(y2)];
      const side = i % 2 ? 1 : -1;
      const long = 0.75 + rnd() * 0.5;
      const out = 0.5 + rnd() * 0.3;
      return [
        rock(x, y, z, 0.075, y2 - y + 0.03, 0.06, shade(c, -0.16), rnd, { taper: 0.95, sides: 4, lean: [x2 - x, z2 - z] }),
        blade(x, y + 0.25, z, 0.2, long, [side * out, (rnd() - 0.5) * 0.5], shade(c, rnd() * 0.2), rnd),
        ...(i % 3 === 1 ? [blade(x, y + 0.5, z, 0.17, long * 0.9, [-side * out * 0.7, 0.35 - rnd() * 0.7], shade(c, 0.1 + rnd() * 0.12), rnd)] : []),
      ];
    }).flat();
  }).flat();
}

function weed(rnd: () => number, tall: number, c: string): PropPart[] {
  return Array.from({ length: 6 + Math.floor(rnd() * 5) }, (): PropPart => {
    const h = tall * (0.5 + rnd() * 0.5);
    const lean: [number, number] = [(rnd() - 0.5) * 0.5 * h, (rnd() - 0.5) * 0.3 * h];
    return blade((rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.5, 0.11, h, lean, shade(c, rnd() * 0.26 - 0.13), rnd);
  });
}

function coral(rnd: () => number): PropPart[] {
  const c = CORALS[Math.floor(rnd() * CORALS.length)]!;
  const foot = rock(0, 0, 0, 1.1, 0.28, 0.9, shade(STONE, 0.05), rnd, { taper: 0.8 });
  const k = rnd();
  if (k < 0.34)
    // Branching, like antlers.
    return [
      foot,
      ...Array.from({ length: 6 }, (): PropPart[] => {
        const [x, z, h] = [(rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.6, 0.4 + rnd() * 0.7];
        return [cyl(x, 0.2, z, 0.12, h, c, 0.7), ball(x, 0.16 + h, z, 0.16, 0.14, shade(c, 0.25))];
      }).flat(),
    ];
  if (k < 0.62) return [foot, ball(0, 0.12, 0, 0.95, 0.7, c), ball(0.42, 0.1, 0.2, 0.5, 0.4, shade(c, 0.12))];
  if (k < 0.82)
    // A fan, one row of twigs wide.
    return [
      foot,
      ...Array.from({ length: 7 }, (_, i) => box((i - 3) * 0.17, 0.2, 0, 0.09, 1.15 - Math.abs(i - 3) * 0.2, 0.06, shade(c, i % 2 ? 0.1 : 0))),
    ];
  return [
    foot,
    ...Array.from({ length: 4 }, (_, i) => cyl((rnd() - 0.5) * 0.7, 0.1, (rnd() - 0.5) * 0.5, 0.2 + rnd() * 0.12, 0.5 + i * 0.16, c, 1.25)),
  ];
}

/** Shells, starfish and other small things on the sand. */
function small(rnd: () => number, deep: boolean): PropPart[] {
  const k = rnd();
  if (deep && k < 0.6) {
    const c = ['#7fe3d8', '#9db7ff', '#e6a4ff'][Math.floor(rnd() * 3)]!;
    return Array.from({ length: 4 }, (_, i): PropPart[] => {
      const [x, z, h] = [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.5, 0.25 + i * 0.12];
      return [cyl(x, 0, z, 0.05, h, '#50707c', 0.7), ball(x, h - 0.03, z, 0.13, 0.12, c, true)];
    }).flat();
  }
  if (k < 0.5) {
    const c = rnd() > 0.5 ? '#e08a5a' : '#c95f6a';
    const turn = rnd() * 6;
    const pts = Array.from({ length: 10 }, (_, i): [number, number] => {
      const [a, r] = [turn + (i / 10) * Math.PI * 2, i % 2 ? 0.1 : 0.28];
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    return [{ s: 'poly', x: 0, y: 0.05, z: 0, w: 0, h: 0, d: 0, c, pts }, ball(0, 0, 0, 0.16, 0.08, shade(c, 0.15))];
  }
  return [ball(0, 0, 0, 0.24, 0.14, '#f1dfc8'), ball(0.13, 0, 0.05, 0.14, 0.1, '#e3b9a4')];
}

type Put = (kind: SeaKind, x: number, z: number, w: number, d: number, parts: PropPart[], solid?: boolean, y?: number) => void;

/** What is left of a sailing ship, lying along x with its near side broken open. */
function wreck(put: Put, x: number, z: number, rnd: () => number): void {
  const half = (u: number) => 2.5 * Math.sqrt(Math.max(0.05, 1 - (u / 9.2) ** 2 * (u > 0 ? 1 : 0.6)));
  put('wreck', x, z, 17, 0.5, [box(0, 0, 0, 17, 0.35, 0.4, TIMBER)], false);
  for (let i = -7; i <= 7; i++) {
    const u = i * 1.15;
    const hw = half(u);
    for (const side of [-1, 1]) {
      // A hole in the middle of the near side, big enough to swim through.
      const gone = side > 0 && i > -1 && i < 4;
      const rows = gone ? 1 : 3 + (i < -3 ? 2 : 0) - Math.floor(rnd() * 1.8);
      const parts: PropPart[] = [];
      for (let r = 0; r < rows; r++) {
        const c = shade(TIMBER, rnd() * 0.22 - 0.06);
        parts.push(box(0, r * 0.62, side * r * 0.14, 1.34, 0.6, 0.16, c));
        if (rnd() < 0.22) parts.push(ball((rnd() - 0.5) * 0.8, r * 0.62 + 0.3, side * (r * 0.14 + 0.08), 0.3, 0.22, MOSS));
      }
      // The ribs stand on where the boards have gone.
      parts.push(box(0.5, 0, side * rows * 0.1, 0.16, rows * 0.62 + 0.5 + rnd() * 0.7, 0.2, shade(TIMBER, -0.2)));
      put('wreck', x + u, z + side * hw, 1.15, 0.4, parts);
    }
  }
  // What is left of the cabin and its deck, at the stern.
  put('wreck', x - 6.4, z - 0.4, 3.6, 3, [
    box(0, 1.9, 0, 3.6, 0.16, 3, shade(TIMBER, 0.08)),
    box(-0.4, 2.06, -1.2, 2.6, 1.3, 0.16, shade(TIMBER, 0.02)),
    box(0.1, 2.4, -1.11, 0.5, 0.5, 0.04, '#1d2a30'),
    box(-1.7, 2.06, 0, 0.16, 0.9, 2.4, shade(TIMBER, -0.05)),
    ball(0.9, 2.0, 0.8, 0.7, 0.3, MOSS),
  ], false); // prettier-ignore
  // The mast, across the sand beside it, and a stump.
  put('wreck', x + 2.4, z, 0.45, 0.45, [cyl(0, 0, 0, 0.4, 2.2, shade(TIMBER, 0.05), 0.9)]);
  put('wreck', x + 5, z + 4.6, 8, 0.4, [box(0, 0.02, 0, 8, 0.34, 0.34, shade(TIMBER, 0.05)), box(1.6, 0.3, 0, 0.16, 0.14, 2.6, TIMBER)], false);
  put('wreck', x - 3.4, z + 0.5, 0.95, 0.6, [
    box(0, 0, 0, 0.95, 0.45, 0.6, '#7a5230'),
    box(0, 0.45, 0, 0.99, 0.14, 0.64, '#8d6238'),
    box(0, 0.3, 0.31, 0.14, 0.2, 0.03, '#d9b45a'),
  ]);
}

/** A round temple, or a ring of old stones, that the water has covered. */
function ruin(put: Put, x: number, z: number, rnd: () => number): void {
  const disc = (r: number, y: number, h: number, c: string): PropPart => ({ s: 'cyl', x: 0, y, z: 0, w: r * 2, h, d: r * 2, c });
  put('drowned-stone', x, z, 15, 15, [disc(7.6, -0.3, 0.42, shade(MARBLE, -0.16)), disc(6.9, 0.12, 0.16, shade(MARBLE, -0.08))], false);
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3;
    const [cx, cz] = [x + Math.sin(a) * 6, z + Math.cos(a) * 6];
    const whole = rnd() > 0.45;
    const h = whole ? 4.2 : 0.8 + rnd() * 2;
    put('drowned-stone', cx, cz, 0.95, 0.95, [
      box(0, 0.28, 0, 1, 0.22, 1, shade(MARBLE, -0.1)),
      cyl(0, 0.5, 0, 0.72, h, shade(MARBLE, rnd() * 0.1 - 0.05), 0.9),
      ...(whole ? [box(0, 0.5 + h, 0, 1, 0.26, 1, MARBLE)] : []),
      ...(rnd() < 0.6 ? [ball(0.2, 0.4 + rnd() * h * 0.7, 0.3, 0.4, 0.5, MOSS)] : []),
    ]); // prettier-ignore
  }
  // Where the others went.
  for (const [dx, dz, w] of [
    [-9, 2.5, 2.6],
    [8.6, 4, 1.9],
    [3.4, 9, 2.2],
  ] as const)
    // prettier-ignore
    put('drowned-stone', x + dx, z + dz, w, 0.7, [box(0, 0, 0, w, 0.62, 0.66, shade(MARBLE, -0.06)), box(-w / 2 + 0.2, 0, 0, 0.3, 0.75, 0.8, MARBLE)]);
  put('drowned-stone', x, z, 1.7, 1.7, [
    box(0, 0.28, 0, 1.7, 0.8, 1.7, shade(MARBLE, -0.05)),
    box(0, 1.08, 0, 1.9, 0.14, 1.9, MARBLE),
    ball(0, 1.2, 0, 0.8, 0.8, '#8fd8cf', true),
  ]);
}

/** Everything on the bottom of one tile. `depthAt` is how deep it is at a point of the world, 0 on land. */
export function furnishWater(c: OutdoorChunk, depthAt: (x: number, z: number) => number): OutdoorObject[] {
  const out: OutdoorObject[] = [];
  const put: Put = (kind, x, z, w, d, parts, solid = true, y = -depthAt(x, z)) =>
    out.push({ id: `${c.key}:sea:${out.length}`, kind, x, y, z, w, d, h: Math.max(...parts.map((p) => p.y + p.h)), parts, solid });
  for (const s of c.sunken) {
    const rnd = seededRandom(hashText(`${c.key}:${s.id}`));
    // All of it stands level, however the bottom rolls.
    const y = -depthAt(s.x, s.z) - 0.1;
    const level: Put = (kind, x, z, w, d, parts, solid) => put(kind, x, z, w, d, parts, solid, y);
    if (s.what === 'wreck') wreck(level, s.x, s.z, rnd);
    else if (s.what === 'ruin') ruin(level, s.x, s.z, rnd);
    else
      level(
        'wreck',
        s.x,
        s.z,
        1.4,
        3.4,
        buildBoat('rowboat', 1.4, 3.4, undefined, false).map((p) => ({ ...p, y: p.y + 0.1, c: shade(p.c, -0.12) })),
      );
  }
  const STEP = 3.2;
  const [ox, oz] = [c.cx * CHUNK_METRES, c.cy * CHUNK_METRES];
  const n = Math.floor(CHUNK_METRES / STEP);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const rnd = seededRandom(hashText(`${c.key}:${i}:${j}`));
      const [x, z] = [ox + (i + 0.15 + rnd() * 0.7) * STEP, oz + (j + 0.15 + rnd() * 0.7) * STEP];
      const deep = depthAt(x, z);
      if (deep < 0.7) continue;
      if (c.sunken.some((s) => Math.hypot(s.x - x, (s.z - z) * (s.what === 'wreck' ? 1.8 : 1)) < (s.what === 'boat' ? 3 : 10.5))) continue;
      const k = rnd();
      const fresh = offShore(c.water, x, z).of !== 'sea';
      const stone = (most: number) => {
        const w = 0.6 + rnd() ** 2 * most;
        put('sea-rock', x, z, w, w * 0.8, [
          rock(0, -0.1, 0, w, w * (0.5 + rnd() * 0.4), w * 0.8, shade(STONE, rnd() * 0.2 - 0.12), rnd, { taper: 0.6 }),
          ...(rnd() < 0.5 ? [ball(w * 0.12, w * 0.32, 0, w * 0.5, w * 0.24, MOSS)] : []),
        ], w > 1.1); // prettier-ignore
      };
      if (fresh) {
        if (k < 0.42) put('sea-weed', x, z, 0.9, 0.7, weed(rnd, Math.min(deep * 0.6, 0.5 + rnd() * 1.6), '#6f9a4a'), false);
        else if (k < 0.52) stone(1.3);
        else if (k < 0.545)
          put('sea-thing', x, z, 2.2, 0.4, [box(0, 0, 0, 2.2, 0.34, 0.34, '#5f4a37'), box(0.5, 0.3, 0, 0.12, 0.4, 0.12, '#5f4a37')], false);
        continue;
      }
      const forest = drift(x, z, 17, 1.3);
      const reef = drift(x, z, 13, 4.1);
      if (deep > 3.2 && deep < 13 && forest > 0.22 && k < 0.72)
        put('kelp', x, z, 0.9, 0.9, kelp(rnd, Math.max(1.2, Math.min(11, deep - 0.9) * (0.6 + rnd() * 0.4))), false);
      else if (deep > 3.6 && deep < 17 && reef > 0.1 && k < 0.66)
        (k < 0.5 ? () => put('coral', x, z, 1.1, 0.9, coral(rnd), false) : () => stone(2.4))();
      else if (deep < 8 && k < 0.2) put('sea-weed', x, z, 0.9, 0.7, weed(rnd, 0.35 + rnd() * 0.5, '#7fae5c'), false);
      else if (deep > 13 && k < 0.1) stone(4.5);
      else if (k > 0.93) put('sea-thing', x, z, 0.5, 0.5, small(rnd, deep > 13), false);
    }
  return out;
}

/** The colour of the bottom at a depth: pale sand near the shore, mud and shade further down. */
export function bedColour(fresh: boolean, deep: number, ripple: number): string {
  const [shallow, low] = fresh ? ['#b7ad82', '#5f6a4c'] : ['#e6d6a8', '#8f9a86'];
  const k = Math.min(1, deep / (fresh ? 5 : 18));
  const mix = (i: number) => parseInt(shallow.slice(i, i + 2), 16) * (1 - k) + parseInt(low.slice(i, i + 2), 16) * k;
  const hex = (n: number) => Math.round(Math.max(0, Math.min(255, n * (1 + ripple * 0.06)))).toString(16).padStart(2, '0'); // prettier-ignore
  return `#${hex(mix(1))}${hex(mix(3))}${hex(mix(5))}`;
}

/** The colour everything takes on with water in between, by day (1) and by night (0). */
export function waterTint(daylight: number, fresh = false): [number, number, number] {
  const day = fresh ? [44, 112, 104] : [22, 104, 150];
  const night = [9, 24, 44];
  return [0, 1, 2].map((i) => Math.round(night[i]! + (day[i]! - night[i]!) * Math.min(1, daylight))) as [number, number, number];
}
