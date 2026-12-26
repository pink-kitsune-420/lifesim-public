import { limb } from './plants';
import type { PropKind, PropPart } from './prop-parts';

// What electricity is made with and carried on. Sizes are near the real ones, brought in a little so that a station and
// the road beside it fit into one picture.

const KINDS = [
  'pylon',
  'line-end',
  'power-pole',
  'switchyard',
  'wind-turbine',
  'solar-row',
  'boiler-house',
  'chimney',
  'cooling-tower',
  'coal-heap',
  'conveyor',
  'reactor-dome',
  'turbine-hall',
  'turbine-house',
  'weir',
  'power-cabinet',
  'cell-mast',
] as const;
export type PowerKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isPowerProp = (kind: PropKind): kind is PowerKind => known.has(kind);

/** Ground each takes up. */
export const POWER_SIZES: Record<PowerKind, [number, number]> = {
  pylon: [2.8, 2.8],
  'line-end': [2.2, 2.2],
  'power-pole': [0.3, 0.3],
  switchyard: [15, 11],
  'wind-turbine': [2, 2],
  'solar-row': [18, 3.6],
  'boiler-house': [30, 17],
  chimney: [4.6, 4.6],
  'cooling-tower': [24, 24],
  'coal-heap': [15, 10],
  conveyor: [17, 1.8],
  'reactor-dome': [21, 21],
  'turbine-hall': [32, 15],
  'turbine-house': [13, 7],
  weir: [2.4, 8.4],
  'power-cabinet': [1.2, 0.5],
  'cell-mast': [2, 2],
};

const STEEL = '#8f989f';
const STEEL_DARK = '#6c757c';
const GLASS = '#5b4a3a';
const CONCRETE = '#b9b6ae';
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow = false): PropPart => ({ s: 'box', x, y, z, w, h, d, c, ...(glow ? { glow: true } : {}) }); // prettier-ignore
/** The same limb, still a line from far away. */
const bar = (...a: Parameters<typeof limb>): PropPart => ({ ...limb(...a), line: true });
const cyl = (x: number, y: number, z: number, w: number, h: number, c: string, taper = 1): PropPart => ({ s: 'cyl', x, y, z, w, h, d: w, c, taper });

/** Arms of a pylon: how high, and how far out the wires hang. */
export const PYLON_ARMS: readonly (readonly [y: number, out: number])[] = [
  [13.2, 3.3],
  [16.4, 4],
  [19.6, 2.8],
];
const HANG = 0.8;
/** Where the wires of a high line are fixed, `out` across the line and `y` up. */
export const PYLON_WIRES = PYLON_ARMS.flatMap(([y, out]) => [-out, out].map((o) => ({ out: o, y: y - HANG })));
/** The same where a line comes into a station: low down, side by side. */
export const YARD_WIRES = PYLON_WIRES.map((_, i) => ({ out: (i - 2.5) * 1.05, y: 6.2 }));
/** The wires of a pole in the street. */
export const POLE_WIRES = [-0.75, 0, 0.75].map((out) => ({ out, y: 7.55 }));

const WINDOW = '#ffe1a0';
/** A long shed with a shallow roof and a row of high windows. */
export function hall(w: number, d: number, h: number, wall: string, roof: string): PropPart[] {
  const n = Math.max(3, Math.round(w / 4));
  return [
    box(0, 0, 0, w, h, d, wall),
    box(0, 0, 0, w + 0.16, 0.7, d + 0.16, '#7d7a74'),
    { s: 'gable', x: 0, y: h, z: 0, w: w + 0.7, h: d * 0.13, d: d + 0.7, c: roof },
    ...[-1, 1].flatMap((s) =>
      Array.from({ length: n }, (_, i) =>
        box(((i + 0.5) / n - 0.5) * (w - 1.4), h * 0.62, s * (d / 2 + 0.03), (w / n) * 0.62, h * 0.2, 0.08, WINDOW, true),
      ),
    ),
    box(w * 0.3, 0, d / 2 + 0.05, 3.4, 3.6, 0.12, '#56616a'),
    box(w * 0.3 - 3.1, 0, d / 2 + 0.05, 1.1, 2.1, 0.12, '#3f474e'),
  ];
}

export function buildPowerProp(kind: PowerKind, w: number, d: number): PropPart[] {
  switch (kind) {
    case 'cell-mast': {
      // A steel pole with three sides of aerials at the top, a dish, a lamp for aircraft and a cabinet at the foot.
      const out: PropPart[] = [
        cyl(0, 0, 0, 1.5, 0.25, CONCRETE),
        { ...cyl(0, 0.25, 0, 0.62, 19.5, STEEL, 0.55), line: true },
        cyl(0, 16.4, 0, 1.5, 0.08, STEEL_DARK),
        cyl(0, 19.2, 0, 1.5, 0.08, STEEL_DARK),
        cyl(0.44, 14.6, 0.2, 0.62, 0.5, '#dfe3e6'),
        cyl(0, 19.75, 0, 0.1, 1.6, STEEL_DARK),
        { ...box(0, 21.35, 0, 0.24, 0.24, 0.24, '#ff5148', true), line: true },
        box(0.95, 0, 0.55, 0.8, 1.5, 0.5, '#9aa39c'),
        box(0.95, 1.5, 0.55, 0.88, 0.07, 0.58, '#7f8882'),
      ];
      for (const a of [0.5, 0.5 + (Math.PI * 2) / 3, 0.5 + (Math.PI * 4) / 3])
        for (const y of [15.9, 18.2]) out.push({ ...box(Math.cos(a) * 0.78, y, Math.sin(a) * 0.78, 0.3, 1.7, 0.3, '#e6e9ea'), line: true });
      return out;
    }
    case 'pylon': {
      // Four legs drawing together, and crossed bars between them. Built for a line running along x.
      const [foot, neck, top] = [1.4, 0.36, 11.6];
      const at = (y: number) => foot + ((neck - foot) * Math.min(y, top)) / top;
      const out: PropPart[] = [];
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        out.push(box(sx * foot, 0, sz * foot, 0.5, 0.3, 0.5, CONCRETE), bar(sx * foot, 0.2, sz * foot, sx * (neck - foot), top, sz * (neck - foot), 0.17, STEEL, 0.8));
      } // prettier-ignore
      const rungs = [0.3, 4, 7, 9.4, 11.6];
      rungs.slice(1).forEach((y1, i) => {
        const y0 = rungs[i]!;
        const [a, b] = [at(y0), at(y1)];
        for (const s of [-1, 1]) {
          out.push(bar(-a, y0, s * a, a + b, y1 - y0, s * (b - a), 0.07, STEEL_DARK, 1), limb(s * a, y0, -a, s * (b - a), y1 - y0, a + b, 0.07, STEEL_DARK, 1));
          if (i < 2) out.push(limb(a, y0, s * a, -(a + b), y1 - y0, s * (b - a), 0.07, STEEL_DARK, 1), limb(s * a, y0, a, s * (b - a), y1 - y0, -(a + b), 0.07, STEEL_DARK, 1));
        }
      }); // prettier-ignore
      out.push(box(0, 11.6, 0, 0.5, 9.4, 0.5, STEEL), limb(0, 21, 0, 0, 1.5, 0, 0.3, STEEL, 0.2));
      for (const [y, reach] of PYLON_ARMS)
        for (const s of [-1, 1])
          out.push(
            bar(0, y, 0, 0, 0.12, s * reach, 0.16, STEEL, 0.6),
            limb(0, y + 1.1, 0, 0, -0.98, s * reach, 0.08, STEEL_DARK, 1),
            cyl(0, y - HANG, s * reach, 0.15, HANG, GLASS),
          );
      return out;
    }
    case 'line-end':
      return [
        box(0, 0, 0, w, 0.25, d, CONCRETE),
        cyl(0, 0.2, 0, 0.42, 9.4, STEEL, 0.6),
        ...[-1, 1].map((s) => bar(0, 9, 0, 0, 0.1, s * 2.7, 0.16, STEEL, 0.7)),
        ...[-2.6, -1.6, 1.6, 2.6].map((z) => cyl(0, 8.2, z, 0.15, 0.8, GLASS)),
        cyl(0.5, 0.2, 0, 0.2, 6.6, '#33373b'),
      ];
    case 'power-pole': {
      const wood = '#7a6048';
      return [
        { ...cyl(0, 0, 0, 0.27, 8, wood, 0.72), line: true },
        { ...box(0, 7.25, 0, 0.12, 0.14, 1.75, '#66503c'), line: true },
        ...POLE_WIRES.map((p) => cyl(0, 7.38, p.out, 0.09, 0.2, '#d9dcd8')),
        box(0, 1.5, 0.14, 0.22, 0.3, 0.02, '#f0c93f'),
      ];
    }
    case 'switchyard': {
      const out: PropPart[] = [box(0, 0, 0, w, 0.06, d, '#a8a59d')];
      const post = (x: number, z: number) => box(x, 0, z, 0.08, 2.1, 0.08, '#7d868c');
      for (const s of [-1, 1]) {
        for (let i = 0; i <= 6; i++) out.push(post((i / 6 - 0.5) * w, (s * d) / 2));
        for (let i = 1; i < 5; i++) out.push(post((s * w) / 2, (i / 5 - 0.5) * d));
        for (const y of [0.5, 1.2, 1.95]) out.push(box(0, y, (s * d) / 2, w, 0.05, 0.03, '#9aa3a9'), box((s * w) / 2, y, 0, 0.03, 0.05, d, '#9aa3a9'));
      }
      // Two transformers with their fins and bushings, and the frame the lines come down to.
      for (const x of [-w * 0.24, w * 0.16]) {
        out.push(box(x, 0.06, d * 0.16, 2.6, 2.1, 1.7, '#7f8f8a'), cyl(x + 0.8, 2.16, d * 0.16, 0.7, 0.8, '#6f7f7a'));
        for (let i = 0; i < 5; i++) out.push(box(x - 1 + i * 0.5, 0.3, d * 0.16 + 1, 0.12, 1.6, 0.4, '#6d7c78'));
        for (const o of [-0.8, -0.2, 0.4]) out.push(cyl(x + o, 2.16, d * 0.16 - 0.4, 0.16, 0.9, GLASS));
      }
      for (const s of [-1, 1]) out.push(limb(s * 3.4, 0, -d * 0.2, -s * 0.2, 6.8, 0, 0.26, STEEL, 0.7), limb(s * 4, 0, -d * 0.2, -s * 0.8, 6.8, 0, 0.12, STEEL_DARK, 1));
      out.push(box(0, 6.7, -d * 0.2, 7, 0.26, 0.26, STEEL), box(w * 0.38, 0.06, d * 0.2, 2.4, 2.3, 2.6, '#c5bfae'), box(w * 0.38, 2.36, d * 0.2, 2.7, 0.16, 2.9, '#7d8287'));
      out.push(box(-w * 0.12, 1, d / 2 + 0.04, 0.6, 0.6, 0.03, '#f0c93f'), box(-w * 0.12, 1.16, d / 2 + 0.06, 0.12, 0.28, 0.02, '#25282b'));
      return out;
    } // prettier-ignore
    case 'wind-turbine':
      // The blades turn, so whoever draws them adds those.
      return [
        cyl(0, 0, 0, 2.9, 0.3, CONCRETE),
        cyl(0, 0.2, 0, 1.7, TURBINE.hub - 0.6, '#eceeee', 0.55),
        box(0, TURBINE.hub - 0.75, -0.7, 1.25, 1.4, 4, '#e2e5e6'),
        box(0.2, 0.3, 0.86, 0.8, 1.9, 0.12, '#9aa3a9'),
        { s: 'ball', x: 0, y: TURBINE.hub + 0.7, z: -1.8, w: 0.3, h: 0.3, d: 0.3, c: '#ff5a4a', glow: true },
      ];
    case 'solar-row': {
      // Leaning back towards the light, in steps shallow enough to look like one sheet.
      const out: PropPart[] = [];
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        out.push(box(0, 0.62 + (1 - k) * 1.12, (k - 0.5) * d * 0.78, w, 0.1, d * 0.2, i % 2 ? '#24395c' : '#2a4169'));
      }
      for (let i = 0; i <= 6; i++) out.push(box((i / 6 - 0.5) * w * 0.98, 0, -d * 0.24, 0.09, 1.5, 0.09, STEEL), box((i / 6 - 0.5) * w * 0.98, 0, d * 0.28, 0.09, 0.8, 0.09, STEEL));
      for (let i = 1; i < 9; i++) out.push(box((i / 9 - 0.5) * w, 0.73, d * 0.31 * 1.25, 0.05, 0.012, d * 0.18, '#c3d0de'));
      return out;
    } // prettier-ignore
    case 'boiler-house':
      return [
        ...hall(w, d, 9, '#a88a72', '#5f666c'),
        box(-w * 0.18, 9, -d * 0.1, w * 0.42, 9.5, d * 0.66, '#9b7f69'),
        box(-w * 0.18, 18.5, -d * 0.1, w * 0.44, 0.5, d * 0.7, '#5f666c'),
        ...[-0.3, -0.18, -0.06].map((x) => box(x * w, 11.5, d * 0.235, 1.5, 5.4, 0.1, WINDOW, true)),
        limb(-w * 0.38, 12, -d * 0.1, -w * 0.16, 1.4, -d * 0.1, 1.7, '#7d868c', 1),
      ];
    case 'chimney':
      return [
        cyl(0, 0, 0, w, 40, '#c9bba9', 0.6),
        ...[29, 34].map((y) => cyl(0, y, 0, w * (1 - 0.4 * (y / 40)) + 0.14, 2.2, '#c0563f', 0.97)),
        cyl(0, 39.6, 0, w * 0.62, 0.8, '#7a7168'),
        { s: 'ball', x: 1.4, y: 37, z: 1, w: 0.4, h: 0.4, d: 0.4, c: '#ff5a4a', glow: true },
      ];
    case 'cooling-tower': {
      // Waisted: broad at the foot, drawn in two thirds of the way up, and opening again.
      const rings: [number, number][] = [[0, 1], [4, 0.9], [9, 0.79], [14, 0.7], [19, 0.645], [23, 0.64], [27, 0.67], [30, 0.71]]; // prettier-ignore
      const out: PropPart[] = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        out.push(limb(Math.cos(a) * w * 0.5, 0, Math.sin(a) * w * 0.5, -Math.cos(a) * w * 0.03, 2, -Math.sin(a) * w * 0.03, 0.34, '#8d8a83', 1));
      }
      rings.slice(1).forEach(([y1, r1], i) => {
        const [y0, r0] = rings[i]!;
        const from = i ? y0 : 1.8;
        out.push(cyl(0, from, 0, w * r0, y1 - from, i % 2 ? '#c4c1b9' : '#cbc8c0', r1 / r0));
      });
      out.push(cyl(0, 30, 0, w * 0.72, 0.5, '#a9a69e'), cyl(0, 30.5, 0, w * 0.66, 0.02, '#5b5d60'));
      return out;
    }
    case 'coal-heap': {
      const heap = (x: number, z: number, r: number, h: number, c: string): PropPart => ({
        s: 'rock', x, y: 0, z, w: r * 2, h, d: r * 1.6, c, cap: '#3a3b40', taper: 0.16, lean: [r * 0.08, 0],
        pts: Array.from({ length: 12 }, (_, i): [number, number] => {
          const a = (i / 12) * Math.PI * 2;
          const q = r * (1 + 0.07 * Math.sin(i * 2.7 + x));
          return [Math.cos(a) * q, Math.sin(a) * q * 0.8];
        }),
      }); // prettier-ignore
      return [heap(-w * 0.16, 0, d * 0.5, 3.4, '#26272a'), heap(w * 0.24, d * 0.06, d * 0.38, 2.5, '#2c2d30')];
    }
    case 'conveyor':
      return [
        limb(-w / 2, 1, 0, w, 11, 0, 1.5, '#74808a', 1),
        ...[0.25, 0.55, 0.8].flatMap((k) => [-1, 1].map((s) => limb((k - 0.5) * w, 0, s * 1.1, 0, 1 + 11 * k, -s * 0.8, 0.18, STEEL_DARK, 1))),
      ];
    case 'reactor-dome':
      return [
        cyl(0, 0, 0, w, 15, '#d5d2ca'),
        ...[4, 8, 12].map((y) => cyl(0, y, 0, w + 0.12, 0.22, '#aeaba3')),
        cyl(0, 15, 0, w, 2.6, '#cfccc4', 0.86),
        cyl(0, 17.6, 0, w * 0.86, 2.2, '#cbc8c0', 0.68),
        cyl(0, 19.8, 0, w * 0.585, 1.2, '#c7c4bc', 0.3),
        box(w * 0.5, 0, w * 0.2, 7, 7, 8, '#bcb9b1'),
        box(w * 0.5, 7, w * 0.2, 7.3, 0.4, 8.3, '#8d9094'),
        box(-w * 0.28, 0, w * 0.44, 3.4, 4.2, 1.6, '#8d9094'),
        { s: 'ball', x: 0, y: 21, z: 0, w: 0.5, h: 0.5, d: 0.5, c: '#ff5a4a', glow: true },
      ];
    case 'turbine-hall':
      return [
        ...hall(w, d, 9.5, '#b8c0c4', '#5b7a8c'),
        box(-w * 0.28, 10.4, 0, 2.4, 1.3, 2.4, '#8d969c'),
        box(w * 0.02, 10.4, 0, 2.4, 1.3, 2.4, '#8d969c'),
      ];
    case 'turbine-house':
      return hall(w, d, 4.6, '#b59a7c', '#7b4b3a');
    case 'weir':
      // Across the river: a low wall, gates in it, and a walk along the top.
      return [
        box(0, -1, 0, 0.9, 1.35, d, CONCRETE),
        ...[-0.42, -0.14, 0.14, 0.42].map((k) => box(0, -1, k * d, 1.5, 2.5, 0.42, '#a5a29a')),
        ...[-0.28, 0, 0.28].map((k) => box(-0.1, 0.1, k * d, 0.14, 1.1, d * 0.22, '#5d7a6e')),
        box(0.35, 1.5, 0, 1.1, 0.14, d + 1.6, '#7b838a'),
        ...[-0.15, 0.85].map((x) => box(x, 2.4, 0, 0.06, 0.06, d + 1.6, '#c7ccd0')),
        ...[-0.5, -0.25, 0, 0.25, 0.5].flatMap((k) => [-0.15, 0.85].map((x) => box(x, 1.6, k * (d + 1.4), 0.06, 0.82, 0.06, '#c7ccd0'))),
        box(1.2, -0.02, 0, 1.6, 0.05, d * 0.86, '#e6f1f4'),
      ];
    case 'power-cabinet':
      return [box(0, 0, 0, w, 1.35, d, '#6f8a74'), box(0, 1.35, 0, w + 0.08, 0.07, d + 0.08, '#5c7461'), box(0, 0.12, d / 2 + 0.01, 0.03, 1.1, 0.02, '#4d6152'), box(0.28, 0.85, d / 2 + 0.01, 0.2, 0.2, 0.02, '#f0c93f')]; // prettier-ignore
  }
}

export const TURBINE = { hub: 24, blade: 10.5, ahead: 1.55 };
/** The three blades of a turbine as they stand at `turn` radians, from its foot. They face +z. */
export function turbineBlades(turn: number): PropPart[] {
  const out: PropPart[] = [{ s: 'ball', x: 0, y: TURBINE.hub - 0.55, z: TURBINE.ahead, w: 1.1, h: 1.1, d: 1.1, c: '#dfe3e4' }];
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * Math.PI * 2) / 3;
    const [dx, dy] = [Math.sin(a) * TURBINE.blade, Math.cos(a) * TURBINE.blade];
    // A limb goes up from its foot, so one that hangs down starts at its tip.
    out.push(
      dy >= 0
        ? bar(0, TURBINE.hub, TURBINE.ahead, dx, dy, 0, 0.62, '#f3f5f5', 0.22)
        : bar(dx, TURBINE.hub + dy, TURBINE.ahead, -dx, -dy, 0, 0.62 * 0.22, '#f3f5f5', 1 / 0.22),
    );
  }
  return out;
}

export interface WirePoint {
  x: number;
  y: number;
  z: number;
}
const WIRE = '#33383d';
const PIECES = 6;
/** One wire between two points, hanging `sag` metres in the middle. */
export function wire(a: WirePoint, b: WirePoint, sag: number, thick = 0.05, pieces = PIECES): PropPart[] {
  const at = (k: number): WirePoint => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k - sag * 4 * k * (1 - k), z: a.z + (b.z - a.z) * k });
  return Array.from({ length: pieces }, (_, i) => {
    const [p, q] = [at(i / pieces), at((i + 1) / pieces)];
    const [lo, hi] = p.y <= q.y ? [p, q] : [q, p];
    return bar(lo.x, lo.y, lo.z, hi.x - lo.x, Math.max(0.004, hi.y - lo.y), hi.z - lo.z, thick, WIRE, 1);
  });
}
/** The same come down: still fixed at one end, and lying along the ground from there. */
export function fallenWire(a: WirePoint, b: WirePoint, ground: number, bend: number): PropPart[] {
  const down = { x: a.x + (b.x - a.x) * 0.22, y: ground + 0.04, z: a.z + (b.z - a.z) * 0.22 };
  const out = wire(a, down, 0.6, 0.05, 3);
  const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const [nx, nz] = [-(b.z - a.z) / long, (b.x - a.x) / long];
  let from = down;
  for (let i = 1; i <= 5; i++) {
    const k = 0.22 + i * 0.13;
    const side = Math.sin(i * 1.9 + bend) * 0.9;
    const to = { x: a.x + (b.x - a.x) * k + nx * side, y: ground + 0.04, z: a.z + (b.z - a.z) * k + nz * side };
    out.push(limb(from.x, from.y, from.z, to.x - from.x, 0.006, to.z - from.z, 0.05, WIRE, 1));
    from = to;
  }
  return out;
}
