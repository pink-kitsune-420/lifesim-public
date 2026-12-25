import { leaves } from './plants';
import { ball, box, cyl, shade, type PropColors, type PropKind, type PropPart } from './prop-parts';

// What a world of the future puts on its streets and in its rooms. Anything not here keeps its usual shape and takes
// its colours from the room, which in such a world are metal and moulded white.

const SHELL = '#dbe3ea';
const STEEL = '#5a6778';
const INK = '#232b38';
const CYAN = '#46d3ff';

/** The same purpose, built later. Null where the usual shape will do. */
export function futureVersion(kind: PropKind, w: number, d: number, { accent, fabric }: PropColors, rnd: () => number): PropPart[] | null {
  switch (kind) {
    case 'street-lamp':
      return [
        cyl(0, 0, 0, 0.34, 0.16, INK),
        box(0, 0.16, 0, 0.13, 3.7, 0.13, STEEL),
        box(0, 0.7, 0.075, 0.05, 2.4, 0.03, CYAN, true),
        box(0, 3.86, 0.32, 0.16, 0.07, 0.86, INK),
        box(0, 3.8, 0.36, 0.12, 0.06, 0.7, '#dff6ff', true),
      ];
    case 'bench':
      return [box(0, 0, 0, w * 0.62, 0.3, d * 0.5, INK), box(0, 0.3, 0, w - 0.1, 0.04, d - 0.1, CYAN, true), box(0, 0.34, 0, w, 0.12, d, SHELL)];
    case 'bin':
      return [cyl(0, 0, 0, 0.42, 0.62, STEEL), cyl(0, 0.62, 0, 0.44, 0.06, '#5fe8b0', undefined, true), cyl(0, 0.68, 0, 0.42, 0.2, INK, 0.7)];
    case 'tree': {
      // Grown in a tub, with light round its rim.
      const h = 1.9 + rnd() * 0.9;
      const r = 1.3 + rnd() * 0.5;
      const leaf = rnd() < 0.25 ? '#c58fc9' : shade('#4f9684', rnd() * 0.16 - 0.08);
      return [
        cyl(0, 0, 0, 1.1, 0.4, SHELL, 1.1),
        cyl(0, 0.4, 0, 1.24, 0.05, CYAN, undefined, true),
        cyl(0, 0.45, 0, 0.2, h - 0.4, '#5d5350', 0.7),
        leaves(0, h - 0.4, 0, r, r * 0.86, shade(leaf, -0.04), r * 1e5, 'small'),
        leaves(r * 0.32, h - 0.05, -0.05, r * 0.7, r * 0.64, shade(leaf, -0.08), r * 2e5, 'small'),
        leaves(-r * 0.3, h + r * 0.2, 0.1, r * 0.74, r * 0.7, shade(leaf, 0.14), r * 3e5, 'small'),
      ];
    }
    case 'car': {
      // It rides on light instead of wheels.
      const [back, len] = rnd() < 0.3 ? [-0.1, 0.66] : [-0.12, 0.46];
      const paint = shade(accent, -0.1);
      return [
        box(0, 0.14, 0, w * 0.72, 0.06, d * 0.82, CYAN, true),
        box(0, 0.22, 0, w - 0.18, 0.14, d - 0.24, INK),
        // Long and low, wedged toward the nose.
        box(0, 0.36, -d * 0.08, w, 0.36, d * 0.78, paint),
        box(0, 0.36, d * 0.36, w - 0.1, 0.26, d * 0.14, paint),
        box(0, 0.36, d * 0.45, w - 0.3, 0.17, d * 0.08, shade(paint, 0.1)),
        // One bubble of dark glass, roof and all.
        box(0, 0.72, back * d, w - 0.24, 0.2, len * d, '#22364a'),
        box(0, 0.92, (back - 0.02) * d, w - 0.42, 0.16, len * d * 0.78, '#2c455c'),
        ...[-1, 1].map((side) => box((side * w) / 2, 0.52, -d * 0.08, 0.03, 0.05, d * 0.7, CYAN, true)),
        box(0, 0.44, d * 0.49 + 0.01, w * 0.6, 0.05, 0.03, '#eafcff', true),
        box(0, 0.56, -d * 0.47 - 0.01, w * 0.86, 0.07, 0.03, '#ff4a55', true),
      ];
    }
    case 'tv': {
      const span = Math.min(w * 0.96, 1.5);
      return [
        box(0, 0, 0, w, 0.3, d, STEEL),
        box(0, 0.3, 0, w * 0.8, 0.03, 0.08, CYAN, true),
        box(0, 0.56, 0, span, 0.78, 0.03, '#2a4d66'),
        box(0, 0.59, 0.02, span - 0.06, 0.72, 0.01, '#6fc9ea', true),
      ];
    }
    case 'fridge':
      return [
        box(0, 0, 0, w, 1.86, d, STEEL),
        box(0, 0.05, d / 2, w - 0.04, 1.05, 0.03, SHELL),
        box(0, 1.14, d / 2, w - 0.04, 0.66, 0.03, SHELL),
        box(-w * 0.38, 0.1, d / 2 + 0.03, 0.03, 1.66, 0.02, CYAN, true),
        box(w * 0.12, 1.36, d / 2 + 0.02, 0.24, 0.16, 0.01, '#8fe3ff', true),
      ];
    case 'stove':
      return [
        box(0, 0, 0, w, 0.9, d, SHELL),
        box(0, 0.24, d / 2, w - 0.14, 0.44, 0.02, INK),
        box(0, 0.9, 0, w, 0.02, d, '#1d232e'),
        ...[-1, 1].flatMap((a) =>
          [-1, 1].map((b) => cyl(a * w * 0.23, 0.92, b * d * 0.22, 0.2, 0.012, a + b ? '#39424f' : '#ff8a4a', undefined, !(a + b))),
        ),
        box(0, 1.66, -d * 0.18, w, 0.1, d * 0.56, STEEL),
        box(0, 1.64, -d * 0.18, w * 0.7, 0.02, 0.1, '#dff6ff', true),
      ];
    case 'floor-lamp':
      return [cyl(0, 0, 0, 0.3, 0.05, INK), cyl(0, 0.05, 0, 0.12, 1.5, '#dff2ff', undefined, true), cyl(0, 1.55, 0, 0.16, 0.05, INK)];
    case 'sofa':
    case 'armchair':
      return [
        box(0, 0.06, 0, w - 0.2, 0.03, d - 0.2, CYAN, true),
        box(0, 0.09, 0, w, 0.25, d, SHELL),
        box(0, 0.34, 0.08, w - 0.3, 0.13, d - 0.24, fabric),
        box(0, 0.34, -d / 2 + 0.12, w - 0.04, 0.48, 0.22, shade(fabric, -0.1)),
        ...[-1, 1].map((side) => box(side * (w / 2 - 0.08), 0.34, 0.02, 0.16, 0.24, d - 0.06, SHELL)),
      ];
    default:
      return null;
  }
}
