import { limb } from './plants';
import { hall } from './power-props';
import type { PropKind, PropPart } from './prop-parts';

// What water is cleaned in, kept in and sent round with, and where it goes afterwards. Near their real sizes, brought in
// a little so that a works and the road beside it fit into one picture.

const KINDS = [
  'pump-house',
  'filter-bed',
  'water-tank-round',
  'water-intake',
  'water-tower',
  'brick-water-tower',
  'brass-water-tower',
  'timber-water-tower',
  'arcane-water-tower',
  'settling-tank',
  'digester',
  'outfall',
  'cistern',
  'conduit-house',
  'hydrant',
  'hand-pump',
  'eco-standpipe',
  'arcane-cistern',
  'water-tanker',
  'street-barrier',
  'sewer-channel',
  'sewer-pipes',
  'sewer-ladder',
  'sewer-arch',
  'sewer-lamp',
  'sewer-blockage',
  'sewer-ledge',
  'water-stopcock',
  'soil-stack',
  'water-boiler',
  'pipe-run',
  'sewer-lateral',
  'sewer-lateral-blocked',
  'drain-backup',
  'sewer-flow-arrow',
  'privy-cesspit',
  'septic-tank',
  'aeration-basin',
  'rune-cistern',
] as const;
export type WaterKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isWaterProp = (kind: PropKind): kind is WaterKind => known.has(kind);

/** Ground each takes up. */
export const WATER_SIZES: Record<WaterKind, [number, number]> = {
  'pump-house': [16, 9],
  'filter-bed': [16, 11],
  'water-tank-round': [10, 10],
  'water-intake': [5, 4.4],
  'water-tower': [8.4, 8.4],
  'brick-water-tower': [6.4, 6.4],
  'brass-water-tower': [6.6, 6.6],
  'timber-water-tower': [6.8, 6.8],
  'arcane-water-tower': [6.4, 6.4],
  'settling-tank': [17, 17],
  digester: [10, 10],
  outfall: [4.4, 3.4],
  cistern: [4.6, 4],
  'conduit-house': [4.4, 4],
  hydrant: [0.42, 0.42],
  'hand-pump': [0.9, 0.7],
  'eco-standpipe': [0.48, 0.48],
  'arcane-cistern': [0.56, 0.56],
  'water-tanker': [7.4, 2.4],
  'street-barrier': [1.6, 0.4],
  'sewer-channel': [4, 1.2],
  'sewer-pipes': [2.4, 0.3],
  'sewer-ladder': [0.6, 0.2],
  'sewer-arch': [1.7, 0.24],
  'sewer-lamp': [0.24, 0.16],
  'sewer-blockage': [1.7, 1.1],
  'sewer-ledge': [1.2, 0.6],
  'water-stopcock': [0.42, 0.42],
  'soil-stack': [0.24, 0.24],
  'water-boiler': [0.54, 0.34],
  'pipe-run': [2.2, 0.14],
  'sewer-lateral': [0.46, 0.36],
  'sewer-lateral-blocked': [0.64, 0.48],
  'drain-backup': [1.05, 0.72],
  'sewer-flow-arrow': [0.9, 0.28],
  'privy-cesspit': [4.6, 3.8],
  'septic-tank': [5.2, 4.0],
  'aeration-basin': [5.8, 4.6],
  'rune-cistern': [5.2, 4.4],
};

const CONCRETE = '#b9b6ae';
const STEEL = '#8f989f';
const WATER = '#5b93a6';
const WATER_LIT = '#8fc0cc';
const STONE = '#a59d90';
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow = false): PropPart => ({ s: 'box', x, y, z, w, h, d, c, ...(glow ? { glow: true } : {}) }); // prettier-ignore
const cyl = (x: number, y: number, z: number, w: number, h: number, c: string, taper = 1): PropPart => ({ s: 'cyl', x, y, z, w, h, d: w, c, taper });
/** Four walls round a basin. */
const rim = (w: number, d: number, h: number, t: number, c: string): PropPart[] => [
  box(0, 0, -d / 2 + t / 2, w, h, t, c),
  box(-w / 2 + t / 2, 0, 0, t, h, d - t * 2, c),
  box(w / 2 - t / 2, 0, 0, t, h, d - t * 2, c),
  box(0, 0, d / 2 - t / 2, w, h, t, c),
];
/** Where the posts of a rail stand, -0.5 to 0.5 along it. */
const posts = (long: number) => {
  const n = Math.max(1, Math.round(long / 2.4));
  return Array.from({ length: n + 1 }, (_, i) => i / n - 0.5);
};
/** A handrail along x, `long` metres. */
const rail = (x: number, y: number, z: number, long: number): PropPart[] => [
  box(x, y + 0.92, z, long, 0.06, 0.06, '#c7ccd0'),
  ...posts(long).map((k) => box(x + k * (long - 0.06), y, z, 0.06, 0.92, 0.06, '#c7ccd0')),
]; // prettier-ignore

const BRICK = '#75584d';
const BRICK_LIT = '#8b6a5b';
const MURK = '#5a5a45';

/** Lids over the water tap in the pavement, by what a place is built like: frame, lid, letters. */
const LIDS: Record<string, readonly [string, string, string]> = {
  modern: ['#4a4e54', '#2b6da8', '#e2e9ef'],
  industrial: ['#2f3134', '#45484c', '#6a6e73'],
  steampunk: ['#3a2f26', '#8f6233', '#c9a064'],
  arcane: ['#8f8a7d', '#b3ada0', '#67c7dc'],
  solarpunk: ['#5d6b52', '#8f7a55', '#dfe8d2'],
};

export function buildWaterProp(kind: WaterKind, w: number, d: number, kit = 'modern'): PropPart[] {
  switch (kind) {
    case 'pump-house':
      return [
        ...hall(w, d, 5.4, '#a9705a', '#4f5b63'),
        box(-w * 0.28, 5.4, 0, 1.4, 3, 1.4, '#8d5c49'),
        box(-w * 0.28, 8.4, 0, 1.7, 0.3, 1.7, '#d9cfc0'),
      ];
    case 'filter-bed':
      return [
        ...rim(w, d, 0.95, 0.5, CONCRETE),
        box(0, 0, 0, w - 1, 0.62, d - 1, WATER),
        box(-w * 0.18, 0.62, -d * 0.1, w * 0.4, 0.012, 0.22, WATER_LIT),
        box(w * 0.2, 0.62, d * 0.2, w * 0.3, 0.012, 0.18, WATER_LIT),
        box(0, 0.95, 0, 0.9, 0.12, d, STEEL),
        box(0, 0.7, -d / 2 + 0.7, 0.5, 0.9, 0.5, '#3f6f86'),
      ];
    case 'water-tank-round':
      return [
        cyl(0, 0, 0, w, 4.2, '#c3cdd2'),
        ...[1.4, 2.8].map((y) => cyl(0, y, 0, w + 0.1, 0.14, '#a5b0b6')),
        cyl(0, 4.2, 0, w + 0.2, 0.9, '#8fa0a9', 0.2),
        box(w * 0.36, 0, w * 0.36, 0.5, 4.3, 0.12, STEEL),
      ];
    case 'water-intake':
      return [
        box(0, -1.2, 0, w, 1.6, d, CONCRETE),
        box(0, 0.4, -d * 0.18, w * 0.7, 2.5, d * 0.5, '#a9705a'),
        { s: 'gable', x: 0, y: 2.9, z: -d * 0.18, w: w * 0.8, h: 0.9, d: d * 0.62, c: '#4f5b63' },
        ...[-0.3, -0.1, 0.1, 0.3].map((k) => box(k * w, -1, d / 2 + 0.02, 0.12, 1.3, 0.08, '#5b6469')),
        ...rail(0, 0.4, d * 0.42, w * 0.9),
      ];
    case 'water-tower': {
      // A drum on six legs, and the pipe that fills it up the middle.
      const out: PropPart[] = [cyl(0, 0, 0, 1.3, 17.2, '#b8c3c8')];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.26;
        const [x, z] = [Math.cos(a) * w * 0.47, Math.sin(a) * w * 0.47];
        out.push(box(x, 0, z, 0.9, 0.4, 0.9, CONCRETE), { ...limb(x, 0.3, z, -x * 0.14, 17, -z * 0.14, 0.42, '#a4b0b6', 1), line: true });
      }
      for (const y of [5.6, 11.2]) out.push(cyl(0, y, 0, w * (0.94 - y * 0.0076), 0.22, '#93a0a7'));
      out.push(
        cyl(0, 16.4, 0, w * 0.62, 1.5, '#b7c5cb', 1.62),
        cyl(0, 17.9, 0, w, 5.2, '#d3dde1'),
        cyl(0, 19.9, 0, w + 0.06, 1, '#5d93b0'),
        cyl(0, 17.8, 0, w + 0.9, 0.14, STEEL),
        cyl(0, 23.1, 0, w + 0.3, 1.7, '#9fb0b8', 0.12),
        box(0, 24.7, 0, 0.12, 1.2, 0.12, STEEL),
        box(0, 25.9, 0, 0.26, 0.26, 0.26, '#ff5148', true),
      );
      return out;
    }
    case 'brick-water-tower':
      return [
        box(0, 0, 0, w * 0.88, 0.6, d * 0.88, '#44403c'),
        box(0, 0.6, 0, w * 0.78, 10.6, d * 0.78, '#7c4234'),
        box(0, 0.6, d * 0.39 + 0.04, 1.5, 2.4, 0.14, '#27272a'),
        box(0, 11.1, 0, w * 0.9, 0.45, d * 0.9, '#3f3f46'),
        box(0, 11.55, 0, w * 0.84, 3.8, d * 0.84, '#27272a'),
        box(0, 15.35, 0, w * 0.9, 0.28, d * 0.9, '#18181b'),
      ];
    case 'brass-water-tower':
      return [
        box(0, 0, 0, w * 0.86, 0.6, d * 0.86, '#44403c'),
        cyl(0, 0.6, 0, w * 0.38, 10.2, '#6b4735', 0.94),
        cyl(0, 10.8, 0, w * 0.44, 0.38, '#d97706'),
        cyl(0, 11.18, 0, w * 0.42, 3.2, '#b45309'),
        cyl(0, 14.38, 0, w * 0.45, 2.2, '#4d8b7b', 0.22),
        cyl(0, 16.58, 0, 0.22, 1.1, '#f59e0b', 0.4),
      ];
    case 'timber-water-tower':
      return [
        box(-w * 0.32, 0, -d * 0.32, 0.45, 10.5, 0.45, '#92623a'),
        box(w * 0.32, 0, -d * 0.32, 0.45, 10.5, 0.45, '#92623a'),
        box(-w * 0.32, 0, d * 0.32, 0.45, 10.5, 0.45, '#92623a'),
        box(w * 0.32, 0, d * 0.32, 0.45, 10.5, 0.45, '#92623a'),
        box(-w * 0.32, 2.2, 0, 0.32, 5.5, 0.32, '#2d7a42'),
        cyl(0, 10.5, 0, w * 0.42, 3.4, '#b48352'),
        cyl(0, 13.9, 0, w * 0.44, 0.22, '#3f8c4f'),
        box(0, 14.25, 0, w * 0.72, 0.14, d * 0.56, '#1e3a5f'),
      ];
    case 'arcane-water-tower':
      return [
        cyl(0, 0, 0, w * 0.42, 11.2, '#d9d4c7', 0.9),
        cyl(0, 11.2, 0, w * 0.44, 0.42, '#ca8a04'),
        cyl(0, 11.62, 0, w * 0.4, 2.8, '#312e81'),
        cyl(0, 14.42, 0, w * 0.36, 2.1, '#38bdf8', 0.18),
      ];
    case 'settling-tank':
      return [
        cyl(0, 0, 0, w, 1.2, CONCRETE),
        cyl(0, 1.2, 0, w - 0.9, 0.02, '#66715d'),
        cyl(0, 1.21, 0, w * 0.55, 0.02, '#727e66'),
        cyl(0, 1.2, 0, 2, 0.5, CONCRETE),
        box(-w * 0.24, 1.55, 0, w * 0.5, 0.14, 1, STEEL),
        ...rail(-w * 0.24, 1.69, -0.46, w * 0.5),
        ...rail(-w * 0.24, 1.69, 0.46, w * 0.5),
      ];
    case 'digester':
      return [
        cyl(0, 0, 0, w, 6.4, '#7f9a86'),
        cyl(0, 6.4, 0, w, 1.7, '#8fab97', 0.72),
        cyl(0, 8.1, 0, w * 0.72, 0.9, '#9ab4a1', 0.3),
        cyl(0, 9, 0, 0.5, 0.8, STEEL),
        box(w * 0.5, 0, 0, 1.4, 2.4, 1.8, '#8d9094'),
      ];
    case 'outfall':
      return [
        box(0, -1.2, 0, w, 2.1, 0.7, CONCRETE),
        box(-w / 2 + 0.25, -1.2, d * 0.3, 0.5, 1.7, d * 0.6, CONCRETE),
        box(w / 2 - 0.25, -1.2, d * 0.3, 0.5, 1.7, d * 0.6, CONCRETE),
        box(0, -0.9, 0.38, 1.5, 1.2, 0.06, '#24282b'),
        box(0, -0.98, d * 0.34, 1.5, 0.14, d * 0.6, '#a9c2c4'),
        ...rail(0, 0.9, 0, w),
      ];
    case 'cistern':
      return [
        box(0, 0, 0, w, 1.5, d, STONE),
        box(0, 1.5, 0, w + 0.24, 0.2, d + 0.24, '#b9b1a3'),
        box(0, 1.5, 0, w - 0.9, 0.22, d - 0.9, WATER),
        box(0, 0.7, d / 2 + 0.06, 0.24, 0.2, 0.3, '#6d675e'),
        box(0, 0, d / 2 + 0.5, 1.6, 0.5, 0.8, '#958d80'),
        box(0, 0.42, d / 2 + 0.5, 1.3, 0.09, 0.5, WATER_LIT),
      ];
    case 'conduit-house':
      return [
        box(0, 0, 0, w, 2.5, d, STONE),
        { s: 'gable', x: 0, y: 2.5, z: 0, w: w + 0.4, h: 1.5, d: d + 0.4, c: '#7c766c' },
        box(0, 0, d / 2 + 0.02, 1, 1.8, 0.08, '#4d3b2c'),
        cyl(w / 2 + 0.3, 0, d * 0.2, 0.34, 0.5, '#8d867a'),
        box(w * 0.32, 0.4, d / 2 + 0.04, 0.5, 0.5, 0.1, '#26241f'),
      ];
    case 'hydrant':
      return [
        cyl(0, 0, 0, 0.36, 0.07, '#8f2f28'),
        cyl(0, 0.07, 0, 0.24, 0.55, '#c8412f'),
        cyl(0, 0.62, 0, 0.3, 0.06, '#a33527'),
        cyl(0, 0.68, 0, 0.22, 0.14, '#c8412f', 0.45),
        box(0, 0.4, 0, 0.42, 0.13, 0.13, '#d8c36a'),
        box(0, 0.4, 0.13, 0.15, 0.15, 0.1, '#d8c36a'),
      ];
    case 'eco-standpipe':
      return [
        box(0, 0, 0, 0.48, 0.08, 0.48, '#52796f'),
        box(0, 0.08, 0, 0.24, 0.82, 0.24, '#92623a'),
        cyl(0, 0.9, 0, 0.2, 0.14, '#10b981', 0.78),
        box(0, 0.52, 0.16, 0.16, 0.1, 0.12, '#cbd5e1'),
        cyl(0, 1.04, 0, 0.12, 0.08, '#34d399', 0.9),
      ];
    case 'arcane-cistern':
      return [
        cyl(0, 0, 0, 0.36, 0.12, '#8e8a7f'),
        cyl(0, 0.12, 0, 0.24, 0.76, '#d9d4c7', 0.88),
        cyl(0, 0.88, 0, 0.28, 0.1, '#ca8a04', 0.95),
        cyl(0, 0.98, 0, 0.14, 0.28, '#38bdf8', 0.25),
        cyl(0, 0.48, 0.2, 0.12, 0.08, '#ca8a04', 0.9),
      ];
    case 'hand-pump':
      return [
        box(0, 0, 0, w, 0.12, d, STONE),
        cyl(0, 0.12, 0, 0.2, 1, '#3f5c50'),
        cyl(0, 1.12, 0, 0.26, 0.2, '#3f5c50', 0.6),
        box(0.18, 0.86, 0, 0.3, 0.09, 0.1, '#35493f'),
        limb(-0.06, 1.12, 0, -0.52, -0.5, 0, 0.05, '#2c3531', 1),
        cyl(0.32, 0.12, 0, 0.3, 0.27, '#8d969b', 1.1),
        cyl(0.32, 0.35, 0, 0.26, 0.02, WATER_LIT),
      ];
    case 'water-tanker':
      return [
        box(0.2, 0.5, 0, w - 0.4, 0.22, d * 0.8, '#3b4046'),
        ...[-0.36, -0.22, 0.34].flatMap((k) => [-1, 1].map((s) => box(k * w, 0, s * d * 0.4, 0.95, 0.95, 0.28, '#22262a'))),
        box(w * 0.38, 0.62, 0, w * 0.2, 1.75, d * 0.94, '#e9edf0'),
        box(w * 0.4, 1.55, 0, w * 0.175, 0.62, d * 0.96, '#4c6474'),
        box(w * 0.485, 0.75, 0, 0.06, 0.24, d * 0.8, '#f6efc4'),
        box(-w * 0.13, 0.72, 0, w * 0.68, 1.6, d * 0.78, '#4f93b8'),
        box(-w * 0.13, 2.32, 0, w * 0.66, 0.24, d * 0.52, '#66a6c7'),
        box(-w * 0.13, 1.2, d * 0.395, w * 0.56, 0.36, 0.03, '#f4f8fa'),
        box(-w * 0.13, 1.2, -d * 0.395, w * 0.56, 0.36, 0.03, '#f4f8fa'),
        ...[0, 1, 2].map((i) => box(-w * 0.49, 0.6, (i - 1) * 0.5, 0.2, 0.12, 0.12, '#d8c36a')),
      ];
    case 'street-barrier':
      return [
        ...[-0.42, 0.42].map((k) => box(k * w, 0, 0, 0.08, 1, d, '#3b4046')),
        ...[-0.375, -0.125, 0.125, 0.375].map((k, i) => box(k * w, 0.68, 0, w / 4, 0.3, 0.06, i % 2 ? '#f4f1ea' : '#e2622d')),
        box(-0.42 * w, 1, 0, 0.16, 0.18, 0.16, '#ffb43c', true),
      ];
    case 'sewer-channel':
      return [
        box(0, 0, 0, w, 0.012, d, '#4b4a3b'),
        box(0, 0.004, 0, w, 0.014, d * 0.84, MURK),
        ...[-0.3, -0.02, 0.27].map((k, i) => box(k * w, 0.009, ((i % 2) - 0.5) * d * 0.34, w * 0.2, 0.014, 0.06, '#83836a')),
        ...[-1, 1].map((s) => box(0, 0, s * (d / 2 + 0.05), w, 0.05, 0.12, BRICK_LIT)),
      ];
    case 'sewer-pipes':
      return [
        ...[0.55, 1.35].flatMap((y, i) => [
          box(0, y, 0, w, 0.34 - i * 0.1, 0.32 - i * 0.1, i ? '#5e7a86' : '#6d7479'),
          ...[-0.3, 0.3].map((k) => box(k * w, y - 0.04, 0, 0.16, 0.42 - i * 0.1, 0.38 - i * 0.1, i ? '#4d6671' : '#585f64')),
        ]),
      ];
    case 'sewer-ladder':
      return [
        ...[-1, 1].map((s) => box(s * w * 0.42, 0, 0, 0.06, 2.8, 0.08, '#6f665d')),
        ...Array.from({ length: 9 }, (_, i) => box(0, 0.22 + i * 0.3, 0.02, w * 0.84, 0.05, 0.06, '#8b8176')),
        box(0, 2.76, 0.1, w * 1.5, 0.08, 0.5, '#e6f0f2', true),
      ];
    case 'sewer-arch':
      return [
        box(0, 0, -d / 2, w * 0.76, 1.72, d * 0.5, '#15130f'),
        cyl(0, 1.5, -d / 2, w * 0.5, 0.42, '#15130f', 0.5),
        ...[-1, 1].map((s) => box(s * w * 0.44, 0, 0, w * 0.14, 1.8, d, BRICK_LIT)),
        box(0, 1.8, 0, w * 1.02, 0.24, d, BRICK_LIT),
      ];
    case 'sewer-lamp':
      return [box(0, 0, -d / 2, w, 0.3, 0.05, '#4c5054'), box(0, 0.05, 0, w * 0.7, 0.2, d * 0.7, '#ffd88f', true)];
    case 'sewer-ledge':
      return [box(0, 0, 0, w, 0.36, d, BRICK), box(0, 0.36, 0, w + 0.06, 0.08, d + 0.06, '#a8a194')];
    case 'sewer-blockage':
      // Best not looked at for long.
      return [
        ...(
          [
            [-0.34, 0.1, 0.3, 0.26, '#8f866e'],
            [-0.12, -0.16, 0.36, 0.4, '#a39a81'],
            [0.13, 0.12, 0.33, 0.34, '#979077'],
            [0.32, -0.08, 0.3, 0.24, '#857d67'],
            [-0.24, 0.3, 0.2, 0.16, '#b3ab95'],
            [0.02, 0.36, 0.22, 0.18, '#9f967c'],
            [0.4, 0.26, 0.17, 0.14, '#b0a78f'],
          ] as const
        ).map(([x, z, r, h, c]): PropPart => ({ s: 'cyl', x: x * w, y: 0, z: z * d, w: r * w, h, d: r * w, c, taper: 0.62 })),
        // Wipes, a bag, half a parasol, a plank.
        ...(
          [
            [-0.3, 0.24, 0.14, '#dcd9cf'],
            [0.06, 0.38, -0.08, '#e6e3da'],
            [0.27, 0.27, 0.2, '#cfccc2'],
          ] as const
        ).map(([x, y, z, c]) => box(x * w, y, z * d, 0.3, 0.05, 0.2, c)),
        limb(-w * 0.42, 0.12, 0, w * 0.5, 0.52, 0.1, 0.05, '#c1573d', 1),
        limb(w * 0.1, 0.2, 0.1, w * 0.36, 0.42, -0.06, 0.07, '#7d6248', 1),
        box(w * 0.16, 0.3, d * 0.3, 0.26, 0.2, 0.2, '#3f6f86'),
      ];
    case 'water-stopcock': {
      const [frame, lid, letters] = LIDS[kit] ?? LIDS.modern!;
      return [
        box(0, 0, 0, w, 0.04, d, frame),
        box(0, 0.036, 0, w * 0.72, 0.03, d * 0.72, lid),
        box(0, 0.066, 0, 0.16, 0.012, 0.04, letters),
        cyl(0, 0.064, 0.09, 0.06, 0.018, '#c9a64c'),
      ];
    }
    case 'soil-stack':
      return [
        box(0, 0, 0, 0.22, 0.05, 0.22, '#5a5f64'),
        cyl(0, 0.05, 0, 0.13, 3.3, '#3d4349'),
        ...[0.55, 1.5, 2.5].map((y) => cyl(0, y, 0, 0.18, 0.07, '#2d3236')),
        box(0, 0.52, 0.09, 0.11, 0.12, 0.11, '#4c5359'),
        cyl(0, 3.35, 0, 0.19, 0.14, '#50575e', 0.55),
      ];
    case 'water-boiler':
      return [
        // White enamelled combi-boiler body, top flue, gauge dial, pilot light, and cold/hot/gas copper tails.
        box(0, 0.16, 0, w, 0.72, d, '#e7ecee'),
        box(0, 0.84, 0, w + 0.02, 0.05, d + 0.02, '#cdd5da'),
        box(0, 0.2, d / 2 + 0.01, w * 0.62, 0.16, 0.02, '#3a4248'),
        box(-0.08, 0.26, d / 2 + 0.022, 0.11, 0.07, 0.01, '#cfe4ea'),
        box(0.11, 0.27, d / 2 + 0.022, 0.04, 0.04, 0.012, '#ffb347', true),
        cyl(0, 0.88, -0.02, 0.11, 0.62, '#50575d'),
        cyl(-0.14, 0, -0.02, 0.04, 0.18, '#b87a4b'),
        cyl(-0.14, 0.09, -0.02, 0.06, 0.03, '#3b82b8'),
        cyl(0, 0, -0.02, 0.04, 0.18, '#b87a4b'),
        cyl(0, 0.09, -0.02, 0.06, 0.03, '#c94e3b'),
        cyl(0.14, 0, -0.02, 0.04, 0.18, '#e0b83a'),
      ];
    case 'pipe-run':
      return [
        // Cold (blue collar) & hot (red collar) horizontal copper headers plus vertical waste stack drop.
        box(0, 0.18, 0, w, 0.04, 0.04, '#b87a4b'),
        box(-w * 0.3, 0.175, 0, 0.1, 0.055, 0.055, '#3b82b8'),
        box(0, 0.3, 0, w, 0.04, 0.04, '#b87a4b'),
        box(-w * 0.3, 0.295, 0, 0.1, 0.055, 0.055, '#c94e3b'),
        ...[-0.4, 0, 0.4].map((f) => box(w * f, 0.16, -0.02, 0.04, 0.2, 0.06, '#c9a64c')),
        cyl(w * 0.38, -0.45, 0.02, 0.09, 0.85, '#4b5258'),
        cyl(w * 0.38, 0.1, 0.02, 0.12, 0.05, '#393f44'),
      ];
    case 'sewer-lateral':
      return [
        box(0, 0, -0.06, w, 0.48, 0.14, BRICK_LIT),
        cyl(0, 0.08, 0.04, 0.28, 0.26, '#3b4046'),
        box(0, 0.14, 0.12, 0.24, 0.22, 0.16, '#181a1c'),
        box(0, -0.7, 0.14, 0.12, 0.86, 0.08, '#7fa5b3'),
      ];
    case 'sewer-lateral-blocked':
      return [
        box(0, 0, -0.06, w, 0.56, 0.16, BRICK_LIT),
        cyl(0, 0.08, 0.06, 0.32, 0.3, '#3b4046'),
        box(0, 0.14, 0.14, 0.32, 0.28, 0.2, '#7d735d'),
        box(0.06, 0.22, 0.22, 0.2, 0.1, 0.12, '#cfccc2'),
        box(-0.08, 0.1, 0.24, 0.18, 0.09, 0.1, '#9c8f73'),
        box(0, -0.7, 0.2, 0.16, 0.82, 0.1, '#686b51'),
        box(0, -0.72, 0.26, 0.9, 0.02, 0.62, '#4e4f3d'),
      ];
    case 'drain-backup':
      return [
        box(0, 0.006, 0, w, 0.012, d, '#595744'),
        box(0, 0.01, 0, w * 0.72, 0.012, d * 0.7, '#706c56'),
        box(0, 0.014, 0, 0.24, 0.012, 0.24, '#3e4348'),
        ...[-0.06, 0, 0.06].map((o) => box(o, 0.018, 0, 0.025, 0.01, 0.18, '#1a1c1e')),
      ];
    case 'sewer-flow-arrow':
      return [
        box(0, 0, 0, w * 0.68, 0.025, 0.09, '#93b9c5'),
        box(w * 0.24, 0, -0.06, 0.22, 0.028, 0.07, '#cfe4ea'),
        box(w * 0.24, 0, 0.06, 0.22, 0.028, 0.07, '#cfe4ea'),
      ];
    case 'privy-cesspit':
      return [
        // Packed earth & stone pad
        box(0, 0, 0, 4.6, 0.14, 3.8, '#877861'),
        // Timber outhouse cabin with pitched roof & plank door
        box(-1.0, 0.14, -0.45, 1.45, 2.25, 1.45, '#7c5333'),
        { s: 'gable', x: -1.0, y: 2.39, z: -0.45, w: 1.72, h: 0.72, d: 1.75, c: '#5c3c24' },
        box(-1.0, 0.2, 0.28, 0.78, 1.72, 0.08, '#91633d'),
        box(-1.0, 1.56, 0.32, 0.22, 0.24, 0.04, '#1f2937'),
        box(-0.7, 1.0, 0.34, 0.08, 0.14, 0.06, '#334155'),
        // Stone-rimmed sunken cesspit vault with heavy timber/iron cover & lifting ring
        cyl(0.85, 0.14, -0.25, 1.85, 0.36, '#78716c'),
        cyl(0.85, 0.5, -0.25, 1.55, 0.1, '#57534e'),
        box(0.85, 0.6, -0.25, 0.28, 0.08, 0.28, '#334155'),
        // Wooden compost bin with dark humus
        box(0.95, 0.14, 1.15, 1.35, 0.72, 0.9, '#6b4c32'),
        box(0.95, 0.78, 1.15, 1.15, 0.12, 0.72, '#3b2f26'),
        // Quicklime barrel & leaned wooden spade handle
        cyl(-1.05, 0.14, 1.05, 0.64, 0.85, '#b8a98a', 0.94),
        cyl(-1.05, 0.99, 1.05, 0.54, 0.04, '#f1f5f9'),
        limb(-0.18, 0.14, 0.22, 0.08, 1.38, 0.08, 0.05, '#a16207', 1),
      ];
    case 'septic-tank':
      return [
        // Gravel leach bed apron
        box(0, 0, 0, 5.2, 0.12, 4.0, '#9ca3af'),
        // Sunken concrete septic vault slab
        box(-0.35, 0.12, -0.15, 3.3, 0.32, 2.35, '#a8a29e'),
        // Twin cast-iron inspection hatches
        cyl(-1.1, 0.44, -0.15, 0.92, 0.09, '#3f4348'),
        cyl(0.35, 0.44, -0.15, 0.92, 0.09, '#3f4348'),
        // Tall iron vent stack with mushroom cap
        cyl(-1.75, 0.44, -1.05, 0.22, 2.15, '#52525b'),
        cyl(-1.75, 2.59, -1.05, 0.44, 0.16, '#3f3f46', 0.55),
        // Cast-iron hand-pump stand, wheel & coiled suction hose
        box(1.72, 0.12, 0.35, 0.92, 0.62, 0.92, '#475569'),
        cyl(1.72, 0.74, 0.35, 0.32, 0.85, '#334155'),
        cyl(1.72, 1.32, 0.84, 0.52, 0.12, '#ca8a04'),
        box(1.72, 0.12, -0.85, 0.98, 0.38, 0.98, '#1e293b'),
        box(1.72, 0.5, -0.85, 0.72, 0.22, 0.72, '#475569'),
      ];
    case 'aeration-basin':
      return [
        // Concrete treatment plant pad
        box(0, 0, 0, 5.8, 0.16, 4.6, '#b8b5ad'),
        // Dual aeration basin walls & churning aqua-olive water
        ...[-1.05, 0.25].map((z) => box(-1.05, 0.16, z, 2.9, 1.05, 1.15, '#94a3b8')),
        box(-1.05, 1.02, -1.05, 2.55, 0.22, 0.88, '#4e8ea3'),
        box(-1.05, 1.02, 0.25, 2.55, 0.22, 0.88, '#5a998c'),
        // Steel catwalk bridge & rotating clarifier arm
        box(-1.05, 1.24, -0.4, 3.15, 0.12, 0.52, '#cbd5e1'),
        box(-1.05, 1.65, -0.63, 3.15, 0.06, 0.06, '#e2e8f0'),
        box(-1.05, 1.65, -0.17, 3.15, 0.06, 0.06, '#e2e8f0'),
        box(-1.05, 1.24, 0.25, 2.2, 0.1, 0.16, '#334155'),
        // Anaerobic biogas digester dome & tall flare pipe with amber pilot glow
        cyl(1.65, 0.16, -0.75, 1.95, 2.15, '#7f9a86'),
        cyl(1.65, 2.31, -0.75, 1.95, 0.72, '#94ae9a', 0.48),
        cyl(2.25, 0.16, 0.95, 0.2, 3.2, '#eab308'),
        { s: 'ball', x: 2.25, y: 3.42, z: 0.95, w: 0.34, h: 0.44, d: 0.34, c: '#fb923c', glow: true },
        // Stacked green compost fertilizer sacks on pallet
        box(-1.55, 0.16, 1.55, 1.25, 0.12, 0.85, '#926c44'),
        box(-1.82, 0.28, 1.55, 0.52, 0.34, 0.65, '#15803d'),
        box(-1.26, 0.28, 1.55, 0.52, 0.34, 0.65, '#16a34a'),
      ];
    case 'rune-cistern':
      return [
        // Carved stone/titanium ring basin pad
        cyl(0, 0, 0, 4.9, 0.22, '#64748b'),
        cyl(0, 0.22, 0, 4.0, 0.72, '#475569'),
        cyl(0, 0.84, 0, 3.35, 0.14, '#22d3ee', 1),
        // Glowing cyan-emerald purification core ring
        { s: 'cyl', x: 0, y: 0.98, z: 0, w: 1.85, h: 0.12, d: 1.85, c: '#34d399', taper: 1, glow: true },
        // Four corner brass/steel crystal purifier pylons
        ...[-1.65, 1.65].flatMap((px) =>
          [-1.45, 1.45].flatMap((pz): PropPart[] => [
            cyl(px, 0.22, pz, 0.34, 1.85, '#ca8a04', 0.75),
            { s: 'ball', x: px, y: 2.15, z: pz, w: 0.38, h: 0.5, d: 0.38, c: '#67e8f9', glow: true },
          ]),
        ),
        // Reed bio-filter stalks / emerald purifier vanes around rear rim
        ...[-0.9, -0.3, 0.3, 0.9].map((ox) => limb(ox, 0.9, -1.15, ox * 1.05, 1.15, -1.18, 0.08, '#10b981', 0.55)),
        // Clean reclaimed-water draw trough & spigot
        box(0, 0.22, 1.85, 1.75, 0.52, 0.68, '#94a3b8'),
        box(0, 0.66, 1.85, 1.48, 0.1, 0.46, '#7dd3fc'),
      ];
  }
}

/**
 * Lightweight building drainage attached directly to street building geometry (zero extra draw calls when batched):
 * front & rear eaves gutters, corner downpipes with discharge shoes into storm drain hoppers, and an optional exterior
 * cast-iron soil/waste stack with roof vent cowl & cleanout tee.
 */
/** `gutters`: false where the roof has its own along its eaves. */
export function buildingDrainageParts(w: number, d: number, roofH: number, hasSewer: boolean, gutters = true): PropPart[] {
  if (roofH < 2.4 || w < 2.5 || d < 2.5) return [];
  const GUTTER = '#555e66';
  const PIPE = '#3d4349';
  const eavesY = roofH - 0.08;
  const out: PropPart[] = [
    // Front & back eaves gutters.
    ...(gutters ? [1, -1].map((s) => box(0, eavesY, s * (d / 2 + 0.08), w + 0.16, 0.1, 0.11, GUTTER)) : []),
    // Front-right corner downpipe + shoe + storm drain hopper.
    { ...box(w / 2 - 0.14, 0.14, d / 2 + 0.09, 0.09, Math.max(0.5, eavesY - 0.14), 0.09, PIPE), line: true },
    box(w / 2 - 0.14, 0.07, d / 2 + 0.18, 0.1, 0.08, 0.2, PIPE),
    box(w / 2 - 0.14, 0.01, d / 2 + 0.24, 0.26, 0.03, 0.24, '#363b40'),
    // Rear-left corner downpipe + shoe.
    { ...box(-w / 2 + 0.14, 0.14, -d / 2 - 0.09, 0.09, Math.max(0.5, eavesY - 0.14), 0.09, PIPE), line: true },
    box(-w / 2 + 0.14, 0.07, -d / 2 - 0.18, 0.1, 0.08, 0.2, PIPE),
  ];
  if (hasSewer) {
    const sx = w / 2 + 0.08;
    const sz = d * 0.18;
    out.push(
      { ...box(sx, 0.05, sz, 0.12, roofH + 0.3, 0.12, PIPE), line: true },
      box(sx + 0.06, 0.55, sz, 0.1, 0.11, 0.12, '#4f565d'),
      box(sx, 0.01, sz, 0.24, 0.06, 0.24, '#5a5f64'),
      box(sx, roofH + 0.34, sz, 0.18, 0.08, 0.18, '#555d64'),
    );
  }
  return out;
}

/** A cover in the road, flat. `x` and `z` are where it lies. The one that opens is square and has yellow round it. */
export function manhole(x: number, z: number, way = false): PropPart[] {
  if (way)
    return [
      box(x, 0.026, z, 1.16, 0.01, 1.16, '#d9ab2f'),
      box(x, 0.028, z, 1, 0.01, 1, '#3f4348'),
      ...[-0.24, 0.24].map((k) => box(x + k, 0.03, z, 0.44, 0.01, 0.9, '#5a5f65')),
      ...[-0.24, 0.24].map((k) => box(x + k, 0.032, z + 0.34, 0.12, 0.01, 0.06, '#1c1e21')),
    ];
  const disc = (r: number, y: number, c: string): PropPart => ({
    s: 'poly',
    x: 0,
    y,
    z: 0,
    w: 0,
    h: 0,
    d: 0,
    c,
    pts: Array.from({ length: 14 }, (_, i): [number, number] => [x + Math.cos((i / 14) * Math.PI * 2) * r, z + Math.sin((i / 14) * Math.PI * 2) * r]),
  });
  return [
    disc(0.42, 0.026, '#35383c'),
    disc(0.35, 0.028, '#595d62'),
    ...[-0.14, 0, 0.14].map((k) => box(x, 0.03, z + k, 0.42, 0.01, 0.05, '#3f4347')),
  ];
}
