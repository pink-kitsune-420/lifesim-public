import type { PropEra } from './era-props';
import { bit, ball, box, cyl, shade, type PropKind, type PropPart } from './prop-parts';

// What stands in cellars, crypts, cells and tower rooms.

const IRON = '#3d4046';
const OAK = '#6e4c33';
const OAK_DARK = '#46301f';
const STONE = '#9b958b';
const FLAME = '#ffd27a';

const KINDS = [
  'lantern',
  'cell-bars',
  'cell-gate',
  'cell-back',
  'cell-wall',
  'bunk',
  'cell-basin',
  'chest',
  'tomb',
  'bell-ropes',
  'arrow-slit',
  'kegs',
  'straw-bed',
  'ladder',
  'stairs',
] as const;
export type StoreyKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isStoreyProp = (kind: PropKind): kind is StoreyKind => known.has(kind);

const CELL_WALL: Record<PropEra, string> = {
  primitive: '#a08a6c',
  medieval: STONE,
  industrial: '#d8d4c8',
  modern: '#d5d9dc',
  arcane: '#8c86a3',
  scifi: '#c9d3dc',
};
const BARS: Record<PropEra, { bar: string; frame: string; lock: string; glow?: true }> = {
  primitive: { bar: '#7a5a3c', frame: '#5d4129', lock: '#46301f' },
  medieval: { bar: '#4b4f56', frame: IRON, lock: '#8a7a4d' },
  industrial: { bar: '#3f4650', frame: '#2b3038', lock: '#c9a227' },
  modern: { bar: '#7d8ba0', frame: '#56657c', lock: '#cbd5e1' },
  arcane: { bar: '#6d5f94', frame: '#3b3358', lock: '#c4b5fd', glow: true },
  scifi: { bar: '#7fe3f5', frame: '#a9b7c6', lock: '#f59e0b', glow: true },
};
/** Upright bars between two rails, or rods of light where they have those. */
function bars(w: number, era: PropEra, gate: boolean): PropPart[] {
  const c = BARS[era];
  const light = era === 'scifi';
  const n = Math.max(3, Math.round(w / (light ? 0.24 : 0.155)));
  const [low, high] = [0.05, 2.2];
  return [
    ...[0, 1.12, high].map((y) => box(0, y, 0, w, 0.065, 0.07, c.frame)),
    ...(gate ? [-1, 1].map((s) => box(s * (w / 2 - 0.035), low, 0, 0.07, high - low, 0.08, shade(c.frame, 0.1))) : []),
    ...Array.from({ length: n - 1 }, (_, i): PropPart => {
      const rod = cyl(((i + 1) / n - 0.5) * w, low, 0, light ? 0.028 : 0.036, high - low, c.bar);
      return light ? { ...rod, glow: true } : rod;
    }),
    ...(gate
      ? [
          box(-w / 2 + 0.13, 0.96, 0, 0.17, 0.26, 0.12, shade(c.frame, -0.12)),
          { ...box(-w / 2 + 0.13, 1.05, 0.05, 0.07, 0.09, 0.06, c.lock), ...(c.glow ? { glow: true } : {}) },
          // The hatch a plate goes through
          box(w * 0.12, 0.98, 0.03, w * 0.42, 0.035, 0.16, shade(c.frame, 0.18)),
        ]
      : []),
  ];
}
/** Against its long side: the head at the back. */
function bunk(w: number, d: number, era: PropEra): PropPart[] {
  const plain = era === 'primitive' || era === 'medieval';
  const [frame, sheet, cover] = plain
    ? [OAK, '#cdb47a', '#7b6a55']
    : era === 'scifi'
      ? ['#8b9aab', '#e2e8f0', '#38618c']
      : era === 'arcane'
        ? ['#4a4066', '#ddd6f3', '#6b5b95']
        : era === 'industrial'
          ? ['#2f343c', '#d9d3c3', '#6b5a4a']
          : ['#6b7a8f', '#e5e7eb', '#475c7a'];
  return [
    box(0, 0.3, 0, w, 0.09, d, frame),
    ...[-1, 1].flatMap((z) => [-1, 1].map((x) => box(x * (w / 2 - 0.05), 0, z * (d / 2 - 0.05), 0.07, 0.3, 0.07, shade(frame, -0.15)))),
    box(0, 0.39, 0, w - 0.06, 0.12, d - 0.06, sheet),
    box(0, 0.5, d * 0.16, w - 0.02, 0.05, d * 0.62, cover),
    box(0, 0.54, d * 0.16 - d * 0.29, w - 0.02, 0.03, 0.16, shade(cover, 0.25)),
    ...bit('pillow.1', box(0, 0.5, -d / 2 + 0.24, w * 0.68, 0.1, 0.3, shade(sheet, 0.12))),
  ];
}
function basin(w: number, d: number, era: PropEra): PropPart[] {
  if (era === 'primitive' || era === 'medieval' || era === 'industrial')
    return [
      // A stool with a bowl of water on it
      ...[-1, 1].map((x) => box(x * (w / 2 - 0.06), 0, 0, 0.06, 0.5, d * 0.7, OAK_DARK)),
      box(0, 0.5, 0, w, 0.05, d, OAK),
      ...bit(
        'bowl.1',
        cyl(0, 0.55, 0, d * 0.95, 0.12, era === 'industrial' ? '#dfe3e6' : '#8a6f55', 1.15),
        cyl(0, 0.66, 0, d * 0.88, 0.015, '#7fa8bd'),
      ),
    ];
  const steel = era === 'arcane' ? '#8f86ad' : '#b4bfcc';
  return [
    box(0, 0.3, -d * 0.2, w * 0.42, 0.42, d * 0.5, shade(steel, -0.18)),
    box(0, 0.72, 0, w, 0.13, d, steel),
    box(0, 0.845, 0.02, w * 0.72, 0.012, d * 0.62, '#6f93a8'),
    box(0, 0.85, -d * 0.36, 0.05, 0.16, 0.05, shade(steel, 0.15)),
    box(0, 0.98, -d * 0.22, 0.04, 0.035, d * 0.3, shade(steel, 0.15)),
  ];
}

export function buildStoreyProp(kind: StoreyKind, w: number, d: number, era: PropEra = 'medieval'): PropPart[] {
  switch (kind) {
    case 'lantern':
      if (era === 'modern' || era === 'scifi')
        return [
          box(0, 0.5, 0.03, 0.62, 0.09, 0.06, '#5b6675'),
          { ...box(0, 0.515, 0.07, 0.54, 0.055, 0.03, era === 'scifi' ? '#bdf3ff' : '#fff6da'), glow: true },
        ];
      return [
        box(0, 0.3, 0.02, 0.09, 0.2, 0.04, IRON),
        box(0, 0.42, 0.12, 0.04, 0.04, 0.22, IRON),
        box(0, 0.02, 0.2, 0.17, 0.05, 0.17, IRON),
        { ...box(0, 0.07, 0.2, 0.13, 0.22, 0.13, FLAME), glow: true },
        cyl(0, 0.29, 0.2, 0.2, 0.1, IRON, 0.3),
      ];
    case 'cell-bars':
    case 'cell-gate':
      return bars(w, era, kind === 'cell-gate');
    case 'cell-back':
      return [box(0, 0, 0, w, 2.2, d, CELL_WALL[era]), box(0, 0, d / 2, w, 0.75, 0.012, shade(CELL_WALL[era], -0.16))];
    case 'cell-wall':
      // As thick as two neighbours need, with a darker foot.
      return [box(0, 0, 0, w, 2.3, d + 0.24, CELL_WALL[era]), box(0, 0, 0, w + 0.01, 0.75, d + 0.26, shade(CELL_WALL[era], -0.16))];
    case 'bunk':
      return bunk(w, d, era);
    case 'cell-basin':
      return basin(w, d, era);
    case 'chest':
      return [
        box(0, 0, 0, w, 0.34, d, OAK),
        box(0, 0.34, 0, w + 0.02, 0.16, d + 0.02, shade(OAK, 0.08)),
        box(0, 0.5, 0, w - 0.06, 0.05, d - 0.1, shade(OAK, 0.14)),
        ...[-0.32, 0.32].map((x) => box(x * w, 0, 0, 0.06, 0.56, d + 0.05, IRON)),
        box(0, 0.24, d / 2 + 0.02, 0.11, 0.15, 0.03, '#c9a24a'),
      ];
    case 'tomb':
      return [
        box(0, 0, 0, w, 0.16, d, shade(STONE, -0.18)),
        box(0, 0.16, 0, w - 0.16, 0.56, d - 0.14, STONE),
        box(0, 0.72, 0, w, 0.13, d, shade(STONE, 0.14)),
        // Whoever it is, asleep in stone
        box(0.06, 0.85, 0, w * 0.6, 0.13, d * 0.4, shade(STONE, 0.24)),
        ball(-w * 0.34, 0.85, 0, 0.22, shade(STONE, 0.28), 0.8),
        ...[-0.3, 0, 0.3].map((x) => box(x * w, 0.26, d / 2 - 0.06, w * 0.18, 0.36, 0.03, shade(STONE, -0.1))),
      ];
    case 'bell-ropes':
      return [-0.36, 0, 0.36].flatMap((x, i) => [
        cyl(x * w, 0.5 + i * 0.12, 0, 0.035, 2.25 - i * 0.12, '#cdb98f'),
        cyl(x * w, 0.72 + i * 0.12, 0, 0.08, 0.34, ['#a8434b', '#d9cfae', '#3f5f8a'][i]!),
        cyl(x * w, 2.7, 0, 0.2, 0.05, OAK_DARK),
      ]);
    case 'ladder':
      // Up to a hatch in the ceiling
      return [
        ...[-1, 1].map((s) => box(s * (w / 2 - 0.04), 0, 0, 0.06, 2.7, 0.07, OAK)),
        ...Array.from({ length: 8 }, (_, i) => box(0, 0.26 + i * 0.32, 0, w - 0.1, 0.045, 0.05, shade(OAK, 0.12))),
        box(0, 2.7, 0, w + 0.3, 0.05, d + 0.36, OAK_DARK),
      ];
    case 'arrow-slit':
      return [box(0, 0, 0, 0.5, 1.24, 0.05, shade(STONE, -0.2)), { ...box(0, 0.08, 0.03, 0.13, 1.08, 0.02, '#cfe3ee'), glow: true }];
    case 'kegs':
      return [-1, 0, 1].flatMap((i) => [
        cyl(i * w * 0.33, 0, 0, w * 0.29, 0.58, '#a9b1ba'),
        cyl(i * w * 0.33, 0.14, 0, w * 0.31, 0.05, '#7f8892'),
        cyl(i * w * 0.33, 0.44, 0, w * 0.31, 0.05, '#7f8892'),
        cyl(i * w * 0.33, 0.58, 0, w * 0.12, 0.05, '#5f6771'),
      ]);
    case 'stairs':
      // Built to measure, by `stairPieces`.
      return [0, 1, 2].map((i) => box(0, 0, d * (0.33 - i * 0.33), w, 0.2 * (i + 1), d / 3, OAK));
    case 'straw-bed':
      return [
        box(0, 0, 0, w, 0.3, d, shade(STONE, -0.08)),
        box(0, 0.3, 0, w - 0.08, 0.08, d - 0.08, '#cdae62'),
        ...bit('pillow.1', box(-w * 0.34, 0.38, 0, w * 0.2, 0.09, d * 0.7, '#b9a98a')),
      ];
  }
}
