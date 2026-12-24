import { ball, box, cyl, shade, type PropKind, type PropPart } from './prop-parts';

// What stands in cellars, crypts, cells and tower rooms.

const IRON = '#3d4046';
const OAK = '#6e4c33';
const OAK_DARK = '#46301f';
const STONE = '#9b958b';
const FLAME = '#ffd27a';

const KINDS = ['lantern', 'cell-bars', 'chest', 'tomb', 'bell-ropes', 'arrow-slit', 'kegs', 'straw-bed', 'ladder', 'stairs'] as const;
export type StoreyKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isStoreyProp = (kind: PropKind): kind is StoreyKind => known.has(kind);

export function buildStoreyProp(kind: StoreyKind, w: number, d: number): PropPart[] {
  switch (kind) {
    case 'lantern':
      return [
        box(0, 0.3, 0.02, 0.09, 0.2, 0.04, IRON),
        box(0, 0.42, 0.12, 0.04, 0.04, 0.22, IRON),
        box(0, 0.02, 0.2, 0.17, 0.05, 0.17, IRON),
        { ...box(0, 0.07, 0.2, 0.13, 0.22, 0.13, FLAME), glow: true },
        cyl(0, 0.29, 0.2, 0.2, 0.1, IRON, 0.3),
      ];
    case 'cell-bars': {
      const n = Math.max(4, Math.round(w / 0.17));
      // The gate stands open: nobody is kept here who isn't meant to be.
      return [
        box(0, 0, 0, w, 0.07, 0.09, IRON),
        box(0, 1.2, 0, w, 0.06, 0.06, IRON),
        box(0, 2.25, 0, w, 0.08, 0.09, IRON),
        ...Array.from({ length: n + 1 }, (_, i) => cyl((i / n - 0.5) * (w - 0.05), 0.05, 0, 0.045, 2.24, shade(IRON, 0.1))),
      ];
    }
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
        box(-w * 0.34, 0.38, 0, w * 0.2, 0.09, d * 0.7, '#b9a98a'),
      ];
  }
}
