import { bit, box, cyl, shade, type PropKind, type PropPart } from './prop-parts';

// What stands on a firing range: figures printed on board, the bank of earth behind them, and the line they are shot from.

const KINDS = ['target', 'earth-bank', 'firing-bench', 'range-flag'] as const;
export type RangeKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isRangeProp = (kind: PropKind): kind is RangeKind => known.has(kind);

const POST = '#8a6a48';
const PAPER = '#f1ead8';
const FIGURE = '#39404a';
const EARTH = '#9a7d58';
const TURF = '#7f9a5e';

export function buildRangeProp(kind: RangeKind, w: number, d: number): PropPart[] {
  switch (kind) {
    case 'target': {
      const f = 0.055;
      return [
        box(-0.24, 0, 0, 0.06, 1.75, 0.06, POST),
        box(0.24, 0, 0, 0.06, 1.75, 0.06, POST),
        box(0, 0.62, 0.035, 0.62, 1.16, 0.03, PAPER),
        // Head, shoulders and body, with the rings on the chest.
        box(0, 1.46, f, 0.2, 0.24, 0.012, FIGURE),
        box(0, 1.4, f, 0.11, 0.08, 0.012, FIGURE),
        box(0, 0.68, f, 0.46, 0.74, 0.012, FIGURE),
        box(0, 1.03, f + 0.008, 0.26, 0.26, 0.01, PAPER),
        box(0, 1.08, f + 0.014, 0.16, 0.16, 0.01, FIGURE),
        box(0, 1.13, f + 0.02, 0.06, 0.06, 0.01, '#d8573f'),
      ];
    }
    case 'earth-bank':
      return [
        box(0, 0, 0, w, 0.95, d, EARTH),
        box(0, 0.95, -d * 0.08, w * 0.985, 0.8, d * 0.72, shade(EARTH, 0.05)),
        box(0, 1.75, -d * 0.14, w * 0.96, 0.6, d * 0.44, shade(EARTH, 0.1)),
        box(0, 2.35, -d * 0.14, w * 0.96, 0.12, d * 0.46, TURF),
      ];
    case 'firing-bench':
      return [
        ...[-1, 1].map((s) => box(s * (w / 2 - 0.08), 0, 0, 0.07, 0.86, d * 0.8, POST)),
        box(0, 0.86, 0, w, 0.06, d, shade(POST, 0.18)),
        ...bit('box.1', box(-w * 0.26, 0.92, 0, 0.17, 0.07, 0.11, '#b5503c')),
        ...bit('box.2', box(w * 0.2, 0.92, 0.02, 0.26, 0.05, 0.16, '#4d6b53')),
      ];
    case 'range-flag':
      return [cyl(0, 0, 0, 0.07, 3.6, '#c9ccd0'), box(0.42, 2.95, 0, 0.78, 0.5, 0.03, '#d23f34')];
  }
}
