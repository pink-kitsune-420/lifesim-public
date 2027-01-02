import { blades, bloom, leaves } from './plants';
import { ball, bit, box, cyl, mix, shade, type PropColors, type PropKind, type PropPart } from './prop-parts';

// What is left of an ordinary town after everybody stopped looking after it, and what people make do with since.

const RUST = '#8a5a3c';
const TIN = '#8f9698';
const DARK = '#33373b';
const PLANK = '#9a7a55';
const DUST = '#a39d90';
const WEED = '#75905a';
const FLAME = '#ffc46a';
const TARP = ['#4f7288', '#5d7a55', '#8a7b52'];

const KINDS = [
  'rubble',
  'barricade',
  'sandbags',
  'container',
  'fire-barrel',
  'planter',
  'water-tank',
  'dead-bus',
  'dead-lamp',
  'dead-car',
  'boarded-window',
  'litter',
  'weeds',
] as const;
export type RuinedKind = (typeof KINDS)[number];
export const isRuined = (kind: string): kind is RuinedKind => (KINDS as readonly string[]).includes(kind);

/** Ivy or weed on something: leaves that belong to a wall or a car, and are hidden by what stands before them. */
const clump = (x: number, y: number, z: number, w: number, c: string, squash = 1): PropPart => {
  const { over: _, ...p } = leaves(x, y, z, w, w * squash, c, Math.round(Math.abs(x * 977 + y * 131 + z * 313) * 100), 'small');
  return p;
};
/** Green coming up through or over something: a few low clumps along x. */
export const creeper = (w: number, y: number, z: number, n: number, rnd: () => number, c = WEED): PropPart[] =>
  Array.from({ length: n }, (_, i) =>
    clump(((i + rnd()) / n - 0.5) * w, y, z + (rnd() - 0.5) * 0.12, 0.28 + rnd() * 0.3, shade(c, rnd() * 0.2 - 0.12), 0.62),
  );

/** Things only such a world has. */
export function buildRuined(kind: RuinedKind, w: number, d: number, colors: PropColors, rnd: () => number): PropPart[] {
  switch (kind) {
    case 'rubble': {
      const out: PropPart[] = [];
      for (let i = 0; i < 11; i++) {
        const [q, a] = [Math.sqrt(rnd()) * 0.42, rnd() * Math.PI * 2];
        const [x, z] = [Math.cos(a) * q * w, Math.sin(a) * q * d];
        const size = (0.22 + rnd() * 0.42) * Math.min(1, w / 1.6);
        out.push(box(x, 0, z, size * (1 + rnd()), size * (0.4 + rnd() * 0.7) * (1.4 - q), size, [DUST, '#b28c76', '#8d8a84'][i % 3]!));
      }
      // Things only grow on it out of doors.
      return colors.room ? out : [...out, ...creeper(w * 0.8, 0, d * 0.36, 3, rnd)];
    }
    case 'barricade': {
      const t = colors.kit ? PLANK : colors.wood;
      return [
        ...[-0.36, 0, 0.36].map((f) => box(f * w, 0, -d * 0.2, 0.12, 1.25, 0.12, shade(t, -0.25))),
        ...[0.12, 0.42, 0.72, 1.02].map((y, i) =>
          box((i % 2 ? 0.03 : -0.03) * w, y, -d * 0.1, w * (0.94 - (i % 3) * 0.05), 0.2, 0.07, shade(t, (i % 3) * 0.08 - 0.08)),
        ),
        box(-w * 0.2, 0, d * 0.22, w * 0.34, 0.5, d * 0.44, RUST),
        cyl(w * 0.24, 0, d * 0.2, 0.62, 0.22, DARK),
        cyl(w * 0.22, 0.22, d * 0.22, 0.6, 0.22, '#3d4145'),
      ];
    }
    case 'sandbags': {
      const out: PropPart[] = [];
      const n = Math.max(3, Math.round(w / 0.5));
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < n - (row % 2); i++)
          out.push(ball(((i + 0.5 + (row % 2) / 2) / n - 0.5) * w, row * 0.24, 0, 0.6, shade('#b5a27a', rnd() * 0.16 - 0.1), 0.52));
      return out;
    }
    case 'container': {
      const c = ['#9a5540', '#4c7383', '#6e7f58'][Math.floor(rnd() * 3)]!;
      const ribs = Math.round(w / 0.5);
      return [
        box(0, 0.06, 0, w, 2.44, d, c),
        ...[-1, 1].flatMap((s) =>
          Array.from({ length: ribs }, (_, i) => box(((i + 0.5) / ribs - 0.5) * w, 0.2, s * (d / 2 + 0.02), 0.16, 2.14, 0.05, shade(c, -0.14))),
        ),
        box(0, 2.5, 0, w + 0.04, 0.08, d + 0.04, shade(c, -0.2)),
        box(w * 0.2, 0.5, d / 2 + 0.05, w * 0.3, 0.6, 0.03, mix(c, RUST, 0.7)),
      ];
    }
    case 'fire-barrel':
      return [
        cyl(0, 0, 0, w * 0.86, 0.84, RUST),
        cyl(0, 0.28, 0, w * 0.9, 0.05, shade(RUST, -0.2)),
        cyl(0, 0.56, 0, w * 0.9, 0.05, shade(RUST, -0.2)),
        cyl(0, 0.82, 0, w * 0.7, 0.05, '#ff8b3a', 1, true),
        cyl(0, 0.84, 0, w * 0.52, 0.42, '#ff9f45', 0.2, true),
        cyl(0.04, 0.86, 0.04, w * 0.28, 0.6, FLAME, 0.1, true),
      ];
    case 'planter': {
      const leaf = ['#6a9a4e', '#86ad5a', '#5b8a5c'][Math.floor(rnd() * 3)]!;
      const rows = Math.max(3, Math.round(w / 0.42));
      return [
        box(0, 0, 0, w, 0.42, d, PLANK),
        box(0, 0.36, 0, w - 0.14, 0.08, d - 0.14, '#5c4535'),
        ...[-1, 1].map((s) => box(s * (w / 2 - 0.05), 0, 0, 0.1, 0.5, d + 0.04, shade(PLANK, -0.2))),
        ...Array.from({ length: rows }, (_, i) =>
          [-0.2, 0.2].map((f) => ball(((i + 0.5) / rows - 0.5) * (w - 0.2), 0.4, f * d, 0.28 + rnd() * 0.16, shade(leaf, rnd() * 0.2 - 0.1))),
        ).flat(),
      ];
    }
    case 'water-tank':
      return [
        ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(a * w * 0.3, 0, b * d * 0.3, 0.14, 1.9, 0.14, PLANK))),
        box(0, 1.84, 0, w * 0.84, 0.12, d * 0.84, shade(PLANK, -0.1)),
        cyl(0, 1.96, 0, w * 0.86, 1.5, '#5f8294'),
        cyl(0, 2.4, 0, w * 0.88, 0.07, '#4c6a79'),
        cyl(0, 3, 0, w * 0.88, 0.07, '#4c6a79'),
        cyl(0, 3.46, 0, w * 0.9, 0.22, '#4c6a79', 0.3),
        cyl(w * 0.2, 0.7, d * 0.36, 0.08, 1.2, TIN),
      ];
    case 'dead-bus': {
      const c = '#b7a05a';
      const y = 0.42;
      const panes = 6;
      return [
        box(0, 0.1, 0, w - 0.24, 0.4, d - 0.5, DARK),
        box(0, y, 0, w, 1, d, c),
        box(0, y + 1, 0, w - 0.06, 0.86, d - 0.06, '#3a4045'),
        box(0, y + 1.86, 0, w, 0.3, d, shade(c, 0.1)),
        ...Array.from({ length: panes + 1 }, (_, i) =>
          [-1, 1].map((s) => box(s * (w / 2 - 0.02), y + 1, (i / panes - 0.5) * (d - 0.12), 0.05, 0.86, 0.14, c)),
        ).flat(),
        ...[-1, 1].map((s) => box(0, y + 1, s * (d / 2 - 0.02), 0.1, 0.86, 0.05, c)),
        box(-w / 2 - 0.01, y + 0.2, d * 0.1, 0.03, 0.5, d * 0.5, mix(c, RUST, 0.75)),
        box(w / 2 + 0.01, y + 0.1, -d * 0.24, 0.03, 0.6, d * 0.34, mix(c, RUST, 0.6)),
        ...creeper(w * 0.9, y + 2.06, -d * 0.3, 4, rnd),
        ...[-1, 1].flatMap((s) => creeper(0.4, 0, (s * d) / 2.2, 2, rnd).map((p) => ({ ...p, x: p.x + s * w * 0.46 }))),
      ];
    }
    case 'dead-lamp':
      return [
        cyl(0, 0, 0, 0.3, 0.3, shade(TIN, -0.3)),
        cyl(0, 0.3, 0, 0.11, 3.2, shade(TIN, -0.24)),
        box(0.12, 3.46, 0, 0.44, 0.09, 0.12, shade(TIN, -0.3)),
        ...Array.from({ length: 5 }, (_, i) =>
          clump((rnd() - 0.5) * 0.14, i * 0.42, (rnd() - 0.5) * 0.14, 0.36 - i * 0.03, shade(WEED, rnd() * 0.16 - 0.1)),
        ),
      ];
    case 'dead-car': {
      const paint = mix(colors.accent, RUST, 0.45 + rnd() * 0.35);
      const glass = '#2c3135';
      const open = rnd() < 0.4;
      return [
        ...[-1, 1].flatMap((s) => [-0.31, 0.31].map((z) => box(s * (w / 2 - 0.16), 0, z * d, 0.2, 0.3, 0.56, '#24272a'))),
        box(0, 0.12, 0, w - 0.1, 0.26, d - 0.1, shade(paint, -0.2)),
        box(0, 0.38, 0, w - 0.05, 0.42, d - 0.04, paint),
        box(0, 0.8, -d * 0.09, w - 0.24, 0.42, d * 0.5, glass),
        ...[-0.33, 0.15].map((z) => box(0, 0.8, z * d, w - 0.2, 0.44, 0.07, paint)),
        box(0, 1.22, -d * 0.09, w - 0.26, 0.07, d * 0.48, shade(paint, 0.06)),
        ...(open ? [box(0, 0.8, d * 0.29, w - 0.2, 0.6, 0.06, shade(paint, -0.1))] : []),
        box(-w / 2 + 0.01, 0.42, d * 0.1, 0.03, 0.3, d * 0.3, RUST),
        box(w * 0.1, 0.8, d * 0.34, w * 0.4, 0.012, d * 0.16, RUST),
        ...creeper(w * 0.9, 0, d * 0.5, 3, rnd),
        ...(rnd() < 0.5 ? creeper(w * 0.7, 0.72, d * 0.34, 3, rnd) : []),
      ];
    }
    case 'boarded-window':
      return [
        box(0, 0, 0, w, 1.2, 0.05, colors.trim),
        box(0, 0.07, 0.03, w - 0.14, 1.06, 0.01, '#262b2f'),
        ...[0.1, 0.4, 0.7, 0.96].map((y, i) =>
          box((i % 2 ? 0.02 : -0.03) * w, y, 0.06, w * (1.02 + (i % 3) * 0.04), 0.2, 0.04, shade(PLANK, (i % 3) * 0.1 - 0.12)),
        ),
      ];
    case 'weeds': {
      // Up through the joints: a few tufts, one of them in flower.
      const out: PropPart[] = [];
      for (let i = 0; i < 6; i++) {
        const [x, z, tall] = [(rnd() - 0.5) * w, (rnd() - 0.5) * d, 0.16 + rnd() * 0.3];
        const c = shade(WEED, rnd() * 0.24 - 0.14);
        out.push(blades(x, z, 0.3 + rnd() * 0.16, tall, shade(c, -0.1), shade(c, 0.16), 6, Math.floor(rnd() * 999)));
        if (i === 1) for (const k of [0, 1, 2]) out.push(bloom(x + k * 0.07 - 0.05, z, 0.1, tall + 0.05 + k * 0.03, '#f2c62e', '#dba018', 'puff', k));
      }
      return out;
    }
    case 'litter':
      return Array.from({ length: 6 }, (_, i) =>
        box(
          (rnd() - 0.5) * w,
          0.004 * i,
          (rnd() - 0.5) * d,
          0.12 + rnd() * 0.2,
          0.012,
          0.1 + rnd() * 0.16,
          ['#d8d1c0', '#c5b89c', '#a89d89'][i % 3]!,
        ),
      );
  }
}

/** The same purpose, with what there is. Null where the usual shape will do. */
export function ruinedVersion(kind: PropKind, w: number, d: number, colors: PropColors, rnd: () => number): PropPart[] | null {
  const { wood, woodDark, fabric } = colors;
  switch (kind) {
    case 'street-lamp':
      // A pole out of a scaffold, and a lantern on a hook.
      return [
        cyl(0, 0, 0, 0.36, 0.3, '#6f665a'),
        cyl(0, 0.2, 0, 0.08, 2.7, TIN),
        box(0.2, 2.78, 0, 0.5, 0.05, 0.05, TIN),
        cyl(0.4, 2.36, 0, 0.2, 0.3, FLAME, 0.9, true),
        cyl(0.4, 2.66, 0, 0.24, 0.08, DARK, 0.5),
      ];
    case 'car':
      return buildRuined('dead-car', w, d, colors, rnd);
    case 'tv':
      // The radio, and the battery it runs off.
      return [
        box(0, 0, 0, w, 0.46, d, wood),
        box(-w * 0.12, 0.46, 0, 0.5, 0.3, 0.2, '#5a4a3a'),
        box(-w * 0.18, 0.52, 0.11, 0.2, 0.18, 0.01, '#c7b48c'),
        box(-w * 0.02, 0.62, 0.11, 0.12, 0.05, 0.01, FLAME, true),
        cyl(w * 0.02, 0.76, -0.04, 0.015, 0.6, TIN),
        ...bit('box.1', box(w * 0.28, 0.46, 0, 0.26, 0.2, 0.18, DARK)),
      ];
    case 'fridge': {
      // No power: a cupboard without doors, and what there is in tins along the front.
      const deep = 0.17;
      const at = d / 2 - deep / 2;
      return [
        box(0, 0, -deep / 2, w, 1.8, d - deep, shade(wood, -0.1)),
        box(0, 0.08, d / 2 - deep, w - 0.12, 1.6, 0.02, DARK),
        ...[-1, 1].map((s) => box(s * (w / 2 - 0.025), 0, at, 0.05, 1.8, deep, shade(wood, -0.1))),
        box(0, 1.76, at, w - 0.1, 0.04, deep, shade(wood, -0.1)),
        ...[0.5, 0.95, 1.4].flatMap((y, row) => [
          box(0, y, at, w - 0.1, 0.04, deep, wood),
          ...[-0.24, 0, 0.24].flatMap((f, i) =>
            bit(`jar.${row * 3 + i + 1}`, cyl(f * w, y + 0.04, at + 0.01, 0.13, 0.17, [TIN, '#b5674a', '#c9b48a'][Math.floor(rnd() * 3)]!)),
          ),
        ]),
      ];
    }
    case 'stove':
      return [
        box(0, 0, 0, w, 0.86, d, '#5d5f60'),
        box(0, 0.18, d / 2, w - 0.24, 0.42, 0.02, '#2b2522'),
        box(0, 0.24, d / 2 + 0.01, w - 0.32, 0.26, 0.02, '#ff9a3c', true),
        box(0, 0.86, 0, w + 0.04, 0.05, d + 0.02, DARK),
        ...bit('pot.1', cyl(-w * 0.18, 0.91, 0, 0.3, 0.22, TIN)),
        cyl(w * 0.3, 0.91, -d * 0.3, 0.14, 1.84, '#4a4d4f'),
      ];
    case 'desk':
      // Papers and a candle, where there was a screen.
      return [
        ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(a * (w / 2 - 0.06), 0, b * (d / 2 - 0.06), 0.07, 0.7, 0.07, woodDark))),
        box(0, 0.7, 0, w, 0.05, d, wood),
        ...bit('papers.1', box(-0.16, 0.75, 0.02, 0.3, 0.02, 0.22, '#e3dcc8')),
        ...bit('papers.2', box(-0.12, 0.77, 0.04, 0.3, 0.015, 0.22, '#d3c9b0')),
        ...bit('book.1', box(w * 0.26, 0.75, -d * 0.12, 0.3, 0.12, 0.22, '#7a4f45')),
        ...bit('book.2', box(w * 0.25, 0.87, -d * 0.12, 0.27, 0.07, 0.2, '#4f6a6d')),
        ...bit('candle.1', cyl(-w * 0.38, 0.75, -d * 0.18, 0.13, 0.03, TIN), cyl(-w * 0.38, 0.78, -d * 0.18, 0.06, 0.13, '#ece4d0')),
      ];
    case 'floor-lamp':
      return [
        box(0, 0, 0, 0.36, 0.4, 0.36, PLANK),
        ...bit('lamp.1', cyl(0, 0.4, 0, 0.16, 0.05, DARK), cyl(0, 0.45, 0, 0.15, 0.24, FLAME, 0.9, true), cyl(0, 0.69, 0, 0.17, 0.07, DARK, 0.4)),
      ];
    case 'sofa': {
      return [
        box(0, 0, 0, w, 0.16, d, shade(PLANK, -0.1)),
        ...[-0.25, 0.25].map((f) => box(f * w, 0.16, 0.06, w * 0.48, 0.2, d - 0.16, shade(fabric, f > 0 ? 0.08 : -0.06))),
        box(0, 0.16, -d / 2 + 0.1, w, 0.62, 0.14, shade(PLANK, 0.04)),
        box(-w * 0.1, 0.36, 0.08, w * 0.5, 0.05, d * 0.7, TARP[Math.floor(rnd() * 3)]!),
      ];
    }
    case 'bed':
      return [
        ...[-0.32, 0, 0.32].map((f) => box(0, 0, f * d, w, 0.12, 0.2, PLANK)),
        box(0, 0.12, 0, w, 0.04, d, shade(PLANK, -0.12)),
        box(0, 0.16, 0, w - 0.06, 0.18, d - 0.06, '#d8d0bd'),
        box(0, 0.33, d * 0.13, w - 0.03, 0.07, d * 0.66, fabric),
        box(0, 0.34, d * 0.2, w * 0.5, 0.07, d * 0.3, shade(fabric, 0.22)),
        ...bit('pillow.1', box(0, 0.33, -d / 2 + 0.3, w * 0.6, 0.12, 0.34, '#ece5d6')),
      ];
    case 'bin':
      return [cyl(0, 0, 0, 0.44, 0.7, TIN, 1.1), cyl(0.05, 0.7, 0, 0.5, 0.05, shade(TIN, -0.2)), ball(-0.05, 0.68, 0.02, 0.36, DARK, 0.5)];
    case 'bench':
      return [
        ...[-0.36, 0.36].map((f) => box(f * w, 0, 0, 0.3, 0.4, d * 0.7, shade('#9b938a', f * 0.2))),
        box(0, 0.4, 0, w, 0.07, d * 0.8, wood),
        box(0, 0.47, -d * 0.1, w * 0.98, 0.02, 0.05, woodDark),
      ];
    default:
      return null;
  }
}
