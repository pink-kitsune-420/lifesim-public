import { pottedPlant } from './plants';
import { wagonWheel } from './wheels';
import { ball, bit, box, cyl, rock, shade, type PropColors, type PropKind, type PropPart } from './prop-parts';

// What a medieval world puts where a modern one has a stove, a fridge or a street lamp. A room still asks for
// "somewhere to cook"; this answers with a hearth, on the same footprint, so every view gets it without knowing.

const IRON = '#3d4046';
const OAK = '#6e4c33';
const OAK_DARK = '#46301f';
const PALE = '#a88058';
const STRAW = '#d8b968';
const LINEN = '#e9dfc9';
const FIELDSTONE = '#96908a';
const EMBER = '#ff9a3c';
const FLAME = '#ffd27a';
const WATER = '#6f9db0';
const CLAY = '#b06a45';

const legsOf = (w: number, d: number, h: number, c: string, t = 0.07): PropPart[] =>
  [-1, 1].flatMap((a) => [-1, 1].map((b) => box(a * (w / 2 - t), 0, b * (d / 2 - t), t, h, t, c)));
/** A barrel standing up, with its hoops. */
export const barrel = (x: number, z: number, dia: number, h: number, y = 0): PropPart[] => [
  cyl(x, y, z, dia * 0.86, h / 2, OAK, 1.16),
  cyl(x, y + h / 2, z, dia, h / 2, OAK, 0.86),
  cyl(x, y + h * 0.2, z, dia * 0.96, 0.05, IRON),
  cyl(x, y + h * 0.74, z, dia * 0.96, 0.05, IRON),
];
/** `n`: which of the candles of this piece it is, where one could take it away. */
const candle = (x: number, y: number, z: number, h = 0.12, n = 0): PropPart[] => {
  const parts = [cyl(x, y, z, 0.045, h, '#f3e7c8'), { ...ball(x, y + h, z, 0.06, FLAME, 1.5), glow: true as const }];
  return n ? bit(`candle.${n}`, ...parts) : parts;
};
const jars = (w: number, y: number, z: number, rnd: () => number, row = 0): PropPart[] => {
  const n = Math.max(2, Math.floor(w / 0.2));
  return Array.from({ length: n }, (_, i) => {
    const x = ((i + 0.5) / n - 0.5) * w;
    const c = [CLAY, '#8d9a72', '#c9b48a', '#7c5a48', '#a7a49a'][Math.floor(rnd() * 5)]!;
    return { ...cyl(x, y, z, 0.11 + rnd() * 0.05, 0.13 + rnd() * 0.15, c, 0.72), bit: `jar.${row * 100 + i + 1}` };
  });
};
/** A fireplace against the wall: stone jambs, a lintel, the chimney breast and a fire. */
function fireplace(w: number, d: number, pot: boolean, rnd: () => number): PropPart[] {
  const t = Math.max(0.14, w * 0.17);
  const parts = [
    box(0, 0, -d / 2 + 0.05, w, 1.24, 0.1, '#2b2522'),
    box(-w / 2 + t / 2, 0, 0, t, 1.06, d, FIELDSTONE),
    box(w / 2 - t / 2, 0, 0, t, 1.06, d, shade(FIELDSTONE, -0.06)),
    box(0, 1.06, 0, w + 0.08, 0.17, d + 0.05, OAK_DARK),
    box(0, 1.23, -d * 0.14, w * 0.8, 1.5, d * 0.62, shade(FIELDSTONE, 0.07)),
    box(0, 0, 0.02, w - t * 2, 0.06, d, shade(FIELDSTONE, -0.22)),
    box(-0.04, 0.06, 0, w * 0.42, 0.08, 0.1, OAK_DARK),
    box(0.03, 0.11, 0.06, w * 0.34, 0.08, 0.09, OAK),
    { ...cyl(0, 0.14, 0, w * 0.34, 0.24, EMBER, 0.35), glow: true },
    { ...cyl(0, 0.2, 0.02, w * 0.18, 0.28, FLAME, 0.2), glow: true },
  ];
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1;
    parts.push(box(s * (w / 2 - t / 2), 0.12 + i * 0.22, d / 2, t * 0.8, 0.12, 0.014, shade(FIELDSTONE, rnd() * 0.24 - 0.16)));
  }
  if (pot) parts.push(cyl(0, 0.62, 0.02, 0.02, 0.44, IRON), cyl(0, 0.4, 0.02, w * 0.4, 0.24, IRON, 1.12));
  else parts.push(...candle(-w * 0.34, 1.23, d * 0.2, 0.12, 1), ...jars(w * 0.3, 1.23, d * 0.2, rnd).map((p) => ({ ...p, x: p.x + w * 0.2 })));
  return parts;
}

const KINDS = [
  'well',
  'market-cross',
  'market-stall',
  'hay-rick',
  'cart',
  'wood-pile',
  'banner-pole',
  'scarecrow',
  'straw-man',
  'fence',
  'barrels',
  'sacks',
  'forge',
  'anvil',
  'tool-wall',
  'altar',
  'pew',
  'stained-glass',
  'banner',
  'high-seat',
  'stall',
  'hay',
  'herbs',
  'tent',
  'campfire',
] as const;
export type MedievalKind = (typeof KINDS)[number];
export const isMedieval = (kind: string): kind is MedievalKind => (KINDS as readonly string[]).includes(kind);

const CLOTH = ['#b4473d', '#4d6f8c', '#c79a3d', '#5f7f55', '#8a5474'];

/** Things only a kit like this has. */
export function buildMedieval(kind: MedievalKind, w: number, d: number, colors: PropColors, rnd: () => number): PropPart[] {
  const cloth = CLOTH[Math.floor(rnd() * CLOTH.length)]!;
  switch (kind) {
    case 'well':
      return [
        cyl(0, 0, 0, w, 0.78, FIELDSTONE),
        cyl(0, 0.78, 0, w * 1.06, 0.1, shade(FIELDSTONE, 0.14)),
        cyl(0, 0.86, 0, w * 0.72, 0.03, '#27343c'),
        box(-w * 0.46, 0, 0, 0.13, 2.2, 0.13, OAK),
        box(w * 0.46, 0, 0, 0.13, 2.2, 0.13, OAK),
        box(0, 1.72, 0, w * 0.92, 0.11, 0.11, OAK_DARK),
        cyl(0.1, 1.05, 0, 0.03, 0.7, '#cbb98f'),
        cyl(0.1, 0.92, 0, 0.26, 0.24, PALE, 1.15),
        { s: 'gable', x: 0, y: 2.2, z: 0, w: w * 1.35, h: 0.66, d: d * 1.1, c: '#a08a52' },
      ];
    case 'market-cross':
      return [
        box(0, 0, 0, w, 0.24, d, FIELDSTONE),
        box(0, 0.24, 0, w * 0.72, 0.24, d * 0.72, shade(FIELDSTONE, 0.1)),
        box(0, 0.48, 0, w * 0.44, 0.24, d * 0.44, shade(FIELDSTONE, 0.18)),
        cyl(0, 0.72, 0, 0.32, 2.7, shade(FIELDSTONE, 0.12), 0.7),
        box(0, 3.36, 0, 0.42, 0.42, 0.3, shade(FIELDSTONE, 0.2)),
        box(0, 3.78, 0, 0.14, 0.6, 0.14, shade(FIELDSTONE, 0.12)),
        box(0, 4.02, 0, 0.5, 0.14, 0.13, shade(FIELDSTONE, 0.12)),
      ];
    case 'market-stall': {
      const n = Math.max(4, Math.round(w / 0.42));
      const parts = [
        ...legsOf(w, d, 2, OAK, 0.09),
        box(0, 0.62, 0.1, w - 0.1, 0.09, d * 0.72, PALE),
        box(0, 0.08, d * 0.3, w - 0.24, 0.54, 0.05, shade(PALE, -0.12)),
      ];
      for (let i = 0; i < n; i++) {
        const [x, c] = [((i + 0.5) / n - 0.5) * (w + 0.4), i % 2 ? LINEN : cloth];
        parts.push(box(x, 2, d * 0.1, (w + 0.4) / n, 0.08, d * 1.2, c), box(x, 1.82, d * 0.7, (w + 0.4) / n, 0.2, 0.03, shade(c, -0.08)));
      }
      const goods = Math.floor(rnd() * 3);
      for (let i = 0; i < 4; i++) {
        const x = ((i + 0.5) / 4 - 0.5) * (w - 0.4);
        parts.push(box(x, 0.71, 0.14, (w - 0.6) / 4, 0.1, d * 0.42, shade(OAK, 0.1)));
        const c = [
          ['#c8503f', '#d9a441', '#7d9a4e', '#a4623a'],
          ['#c99355', '#dcb271', '#b57c42', '#e3c591'],
          ['#9c6b8f', '#5f84a0', '#c9b27a', '#7f9a72'],
        ][goods]![i]!;
        for (const [a, b] of [
          [-0.1, 0.05],
          [0.09, 0.14],
          [0, 0.24],
        ] as const)
          parts.push(ball(x + a, 0.78, b, 0.17, c, 0.85));
      }
      parts.push(...barrel(-w / 2 - 0.42, 0.1, 0.5, 0.7));
      return parts;
    }
    case 'hay-rick':
      return [cyl(0, 0, 0, w * 0.94, 1.5, STRAW, 1.1), cyl(0, 1.5, 0, w * 1.06, 1.5, shade(STRAW, -0.12), 0.12), cyl(0, 2.9, 0, 0.1, 0.4, OAK)];
    case 'cart': {
      const parts = [
        box(0, 0.62, -d * 0.1, w, 0.09, d * 0.62, PALE),
        box(-w / 2, 0.7, -d * 0.1, 0.06, 0.4, d * 0.62, OAK),
        box(w / 2, 0.7, -d * 0.1, 0.06, 0.4, d * 0.62, OAK),
        box(0, 0.7, -d * 0.4, w, 0.4, 0.06, OAK),
        box(-w * 0.36, 0.56, d * 0.34, 0.08, 0.08, d * 0.44, OAK_DARK),
        box(w * 0.36, 0.56, d * 0.34, 0.08, 0.08, d * 0.44, OAK_DARK),
        box(0, 0.74, -d * 0.1, w * 0.84, 0.36, d * 0.5, STRAW),
      ];
      parts.push(...([-1, 1] as const).flatMap((side) => wagonWheel(side, w / 2 + 0.1, -d * 0.12, 0.92)));
      return parts;
    }
    case 'wood-pile': {
      const parts: PropPart[] = [];
      const n = Math.max(3, Math.floor(w / 0.26));
      for (let row = 0; row < 4; row++)
        for (let i = 0; i < n - row; i++)
          parts.push(box(((i + 0.5 + row / 2) / n - 0.5) * w, row * 0.21, 0, 0.23, 0.2, d, shade(OAK, rnd() * 0.3 - 0.05)));
      return parts;
    }
    case 'banner-pole':
      return [
        cyl(0, 0, 0, 0.14, 4.6, OAK),
        ball(0, 4.55, 0, 0.2, '#d9a441'),
        box(0.5, 2.5, 0, 0.9, 1.9, 0.05, '#8c2f35'),
        box(0.5, 3.2, 0.03, 0.36, 0.5, 0.02, '#e0b64e'),
      ];
    case 'scarecrow':
    case 'straw-man': {
      const coat = kind === 'scarecrow' ? '#7d6a52' : STRAW;
      return [
        cyl(0, 0, 0, 0.1, 1.5, OAK),
        box(0, 1.24, 0, 1.3, 0.1, 0.1, OAK),
        cyl(0, 0.76, 0, 0.44, 0.68, coat, 0.9),
        ball(-0.62, 1.2, 0, 0.18, STRAW),
        ball(0.62, 1.2, 0, 0.18, STRAW),
        ball(0, 1.48, 0, 0.34, shade(STRAW, 0.2)),
        ...(kind === 'scarecrow'
          ? [cyl(0, 1.76, 0, 0.56, 0.04, OAK_DARK), cyl(0, 1.78, 0, 0.32, 0.24, OAK_DARK, 0.4)]
          : [cyl(0, 1.0, 0, 0.47, 0.08, '#8c2f35')]),
      ];
    }
    case 'fence': {
      const n = Math.max(1, Math.round(w / 1.5));
      const parts = [box(0, 0.42, 0, w, 0.1, 0.06, PALE), box(0, 0.8, 0, w, 0.1, 0.06, PALE)];
      for (let i = 0; i <= n; i++) parts.push(box((i / n - 0.5) * w, 0, 0, 0.12, 1.05, 0.12, OAK));
      return parts;
    }
    case 'barrels':
      return [...barrel(-w * 0.24, 0, w * 0.46, 0.86), ...barrel(w * 0.26, 0.06, w * 0.4, 0.7), ...barrel(-w * 0.02, -d * 0.12, w * 0.4, 0.6, 0.86)];
    case 'sacks':
      return [
        cyl(-w * 0.24, 0, 0, w * 0.46, 0.62, '#cbb68c', 0.7),
        cyl(w * 0.24, 0, 0.04, w * 0.44, 0.54, '#bfa97e', 0.7),
        cyl(0, 0.36, -d * 0.18, w * 0.42, 0.56, '#d6c39b', 0.7),
        cyl(-w * 0.24, 0.6, 0, w * 0.16, 0.1, '#a48c5f', 1.4),
      ];
    case 'tent':
      return [
        { s: 'gable', x: 0, y: 0, z: 0, w, h: 1.75, d, c: '#b39c74' },
        { s: 'gable', x: w / 2 + 0.02, y: 0, z: 0, w: 0.04, h: 1.35, d: d * 0.5, c: '#2f2620' },
        box(-w * 0.16, 0.5, d * 0.36, 0.6, 0.5, 0.05, '#8c6b4a'),
        cyl(w / 2, 0, 0, 0.06, 1.95, OAK),
        cyl(-w / 2, 0, 0, 0.06, 1.95, OAK),
      ];
    case 'campfire':
      return [
        ...Array.from({ length: 7 }, (_, i) => {
          const a = (i / 7) * Math.PI * 2;
          return ball(Math.cos(a) * w * 0.42, 0, Math.sin(a) * w * 0.42, 0.24, shade(FIELDSTONE, rnd() * 0.2 - 0.1), 0.7);
        }),
        box(0, 0.05, 0, w * 0.6, 0.11, 0.12, OAK_DARK),
        box(0, 0.12, 0, 0.12, 0.11, w * 0.6, OAK_DARK),
        { ...cyl(0, 0.18, 0, w * 0.34, 0.5, FLAME, 0.12), glow: true },
        { ...ball(0, 0.12, 0, w * 0.3, EMBER, 0.6), glow: true },
      ];
    case 'forge':
      return [
        box(0, 0, 0, w, 0.8, d, FIELDSTONE),
        box(0, 0.8, 0.02, w * 0.72, 0.05, d * 0.66, '#2b2522'),
        { ...ball(0, 0.78, 0.02, w * 0.4, EMBER, 0.4), glow: true },
        { ...cyl(0, 0.9, 0.02, w * 0.2, 0.26, FLAME, 0.2), glow: true },
        box(0, 1.66, -d * 0.08, w, 0.18, d * 0.86, IRON),
        box(0, 1.84, -d * 0.16, w * 0.66, 0.9, d * 0.6, shade(FIELDSTONE, 0.06)),
        box(-w / 2 + 0.06, 0.8, -d / 2 + 0.08, 0.1, 0.9, 0.1, IRON),
        box(w / 2 - 0.06, 0.8, -d / 2 + 0.08, 0.1, 0.9, 0.1, IRON),
        box(w / 2 + 0.28, 0.5, 0, 0.5, 0.36, 0.42, '#7a4a33'),
      ];
    case 'anvil':
      return [
        cyl(0, 0, 0, 0.5, 0.46, OAK),
        box(0, 0.46, 0, 0.26, 0.16, 0.2, IRON),
        box(0.04, 0.62, 0, 0.56, 0.15, 0.24, '#5a6068'),
        box(-0.32, 0.65, 0, 0.2, 0.1, 0.12, '#5a6068'),
        box(0.12, 0.77, 0.02, 0.32, 0.05, 0.05, OAK),
        box(0.27, 0.77, 0.02, 0.12, 0.1, 0.1, IRON),
      ];
    case 'tool-wall': {
      const parts = [box(0, 1.1, 0, w, 0.08, 0.05, OAK), box(0, 1.72, 0, w, 0.08, 0.05, OAK)];
      const n = Math.max(3, Math.floor(w / 0.28));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w;
        const long = 0.42 + rnd() * 0.3;
        parts.push(
          box(x, 1.76 - long, 0.05, 0.045, long, 0.04, i % 2 ? PALE : IRON),
          box(x, 1.76 - long - 0.02, 0.05, i % 3 ? 0.16 : 0.09, 0.12, 0.05, '#767d86'),
        );
      }
      return parts;
    }
    case 'altar':
      return [
        box(0, 0, 0.1, w + 0.5, 0.14, d + 0.5, FIELDSTONE),
        box(0, 0.14, 0, w, 0.82, d, shade(FIELDSTONE, 0.2)),
        box(0, 0.96, 0, w + 0.08, 0.06, d + 0.08, LINEN),
        box(0, 0.44, d / 2 + 0.03, w * 0.32, 0.54, 0.02, '#8c2f35'),
        box(0, 1.02, -d * 0.16, 0.07, 0.6, 0.06, '#d9a441'),
        box(0, 1.34, -d * 0.16, 0.34, 0.07, 0.06, '#d9a441'),
        ...candle(-w * 0.36, 1.02, 0, 0.26, 1),
        ...candle(w * 0.36, 1.02, 0, 0.26, 2),
      ];
    case 'pew':
      return [
        box(0, 0.4, 0, w, 0.06, d * 0.8, OAK),
        box(0, 0.46, d / 2 - 0.05, w, 0.44, 0.05, OAK_DARK),
        box(-w / 2 + 0.04, 0, 0, 0.07, 0.94, d, OAK_DARK),
        box(w / 2 - 0.04, 0, 0, 0.07, 0.94, d, OAK_DARK),
      ];
    case 'stained-glass': {
      const parts = [box(0, 0, 0, w, 1.2, 0.06, FIELDSTONE)];
      const panes = ['#c8503f', '#4d7fb0', '#e0b64e', '#5f9a6a', '#8a5aa0'];
      for (let r = 0; r < 5; r++)
        for (let c = 0; c < 3; c++)
          parts.push(box((c - 1) * (w - 0.16) * 0.33, 0.08 + r * 0.21, 0.035, (w - 0.16) * 0.3, 0.19, 0.012, panes[(r * 2 + c) % 5]!, true));
      return parts;
    }
    case 'banner':
      return [
        box(0, 1.62, 0, w + 0.16, 0.05, 0.05, OAK),
        box(0, 0.12, 0, w, 1.5, 0.025, colors.flag?.main ?? cloth),
        box(0, 0, 0, w * 0.44, 0.14, 0.025, colors.flag?.main ?? cloth),
        box(0, 0.72, 0.018, w * 0.44, 0.42, 0.01, colors.flag?.trim ?? '#e0b64e'),
        ...(colors.flag ? [box(0, 0.22, 0.018, w, 0.07, 0.01, colors.flag.trim), box(0, 1.46, 0.018, w, 0.07, 0.01, colors.flag.trim)] : []),
      ];
    case 'high-seat':
      return [
        box(0, 0, 0, w, 0.16, d, FIELDSTONE),
        box(0, 0.16, -0.06, 0.78, 0.42, 0.6, OAK),
        box(0, 0.58, -0.06, 0.66, 0.09, 0.52, '#8c2f35'),
        box(0, 0.58, -0.36, 0.78, 1.12, 0.09, OAK_DARK),
        box(0, 0.8, -0.3, 0.52, 0.72, 0.03, '#8c2f35'),
        box(-0.36, 0.58, -0.06, 0.09, 0.3, 0.56, OAK_DARK),
        box(0.36, 0.58, -0.06, 0.09, 0.3, 0.56, OAK_DARK),
      ];
    case 'stall':
      return [
        box(-w / 2, 0, 0, 0.09, 1.3, d, OAK),
        box(w / 2, 0, 0, 0.09, 1.3, d, OAK),
        box(0, 0.12, d / 2, w, 0.9, 0.07, PALE),
        box(0, 0.98, d / 2, w, 0.09, 0.1, OAK_DARK),
        box(0, 0, 0, w - 0.1, 0.07, d - 0.1, STRAW),
        box(0, 0.5, -d / 2 + 0.2, w * 0.7, 0.24, 0.32, OAK),
        box(0, 0.7, -d / 2 + 0.2, w * 0.62, 0.1, 0.26, STRAW),
        box(-w / 2, 1.3, d / 2 - 0.05, 0.14, 0.5, 0.14, OAK_DARK),
        box(w / 2, 1.3, d / 2 - 0.05, 0.14, 0.5, 0.14, OAK_DARK),
      ];
    case 'hay':
      return [
        rock(0, 0, 0, w, 0.8, d, STRAW, rnd, { taper: 0.55 }),
        rock(w * 0.24, 0, d * 0.16, w * 0.5, 0.36, d * 0.56, shade(STRAW, 0.12), rnd, { taper: 0.6 }),
      ];
    case 'herbs':
      return [
        box(0, 0.42, 0, w, 0.04, 0.05, OAK),
        ...[-0.36, -0.12, 0.12, 0.36].map((k, i) => cyl(k * w, 0.06, 0.01, 0.17, 0.36, ['#7d9a58', '#8f7fa0', '#6c8a50', '#b59a4e'][i]!, 0.3)),
      ];
  }
}

/** The same purpose, built the old way. Null where the usual shape will do. */
export function medievalVersion(kind: PropKind, w: number, d: number, colors: PropColors, rnd: () => number): PropPart[] | null {
  const { fabric, room } = colors;
  switch (kind) {
    case 'stove':
      return fireplace(w, d, true, rnd);
    case 'tv':
      return fireplace(w, Math.max(0.5, d), false, rnd);
    case 'fridge':
      return [
        box(0, 0, 0, w, 1.8, d, OAK),
        box(0, 0.08, d / 2, w - 0.08, 0.8, 0.03, PALE),
        box(0, 0.96, d / 2, w - 0.08, 0.76, 0.03, PALE),
        ...[0.2, 0.68, 1.06, 1.52].map((y) => box(-w * 0.28, y, d / 2 + 0.025, w * 0.3, 0.05, 0.02, IRON)),
        box(0, 1.8, 0, w + 0.08, 0.07, d + 0.05, OAK_DARK),
      ];
    case 'kitchen-unit':
      return [
        ...legsOf(w, d, 0.82, OAK, 0.08),
        box(0, 0.22, 0, w - 0.08, 0.05, d - 0.1, OAK),
        box(0, 0.82, 0, w, 0.08, d, PALE),
        ...jars(w * 0.7, 0.27, 0.02, rnd),
        ...bit('plate.1', box(w * 0.18, 0.9, 0.04, Math.min(0.42, w * 0.5), 0.03, 0.26, OAK)),
        ...bit('pastry.1', ball(w * 0.18, 0.92, 0.04, 0.2, '#c99355', 0.7)),
        ...bit('jar.90', cyl(-w * 0.28, 0.9, -d * 0.1, 0.16, 0.22, CLAY, 0.75)),
      ];
    case 'sink':
      return [
        ...legsOf(w, d, 0.5, OAK, 0.08),
        box(0, 0.5, 0, w, 0.06, d, PALE),
        cyl(0, 0.56, 0, Math.min(w, d) * 0.94, 0.3, OAK, 1.08),
        cyl(0, 0.82, 0, Math.min(w, d) * 0.9, 0.03, WATER),
        cyl(0, 0.64, 0, Math.min(w, d) * 1.01, 0.04, IRON),
        ...bit('basket.1', cyl(w * 0.1, 0, d * 0.42, 0.28, 0.3, OAK, 1.15)),
      ];
    case 'vanity':
      return [
        ...legsOf(w, d, 0.76, OAK, 0.07),
        box(0, 0.76, 0, w, 0.06, d, PALE),
        box(0, 0.24, 0, w - 0.08, 0.04, d - 0.08, OAK),
        ...bit('bowl.1', cyl(0, 0.82, 0, 0.42, 0.13, '#d9cfb8', 1.25), cyl(0, 0.92, 0, 0.46, 0.02, WATER)),
        ...bit('jar.1', cyl(w * 0.34, 0.82, 0, 0.18, 0.26, CLAY, 0.7)),
        ...bit('linen.1', box(-w * 0.34, 0.82, 0.02, 0.26, 0.06, 0.2, LINEN)),
      ];
    case 'toilet':
      return [
        box(0, 0, 0, w + 0.1, 0.44, d, OAK),
        box(0, 0.44, 0, w + 0.14, 0.05, d + 0.03, PALE),
        cyl(0, 0.47, 0.06, 0.27, 0.03, '#2b2522'),
        box(0, 0.49, -d / 2 + 0.04, w + 0.1, 0.5, 0.05, OAK),
      ];
    case 'bath': {
      const wt = 0.08;
      const innerW = Math.max(0.4, w - wt * 2);
      const innerD = Math.max(0.3, d - wt * 2);
      return [
        box(0, 0, 0, w, 0.08, d, OAK),
        box(0, 0.08, -d / 2 + wt / 2, w, 0.48, wt, OAK),
        box(0, 0.08, d / 2 - wt / 2, w, 0.48, wt, OAK),
        box(-w / 2 + wt / 2, 0.08, 0, wt, 0.48, innerD, OAK),
        box(w / 2 - wt / 2, 0.08, 0, wt, 0.48, innerD, OAK),
        box(0, 0.48, -d / 2 + wt / 2, w + 0.02, 0.04, wt + 0.02, IRON),
        box(0, 0.48, d / 2 - wt / 2, w + 0.02, 0.04, wt + 0.02, IRON),
        box(-w / 2 + wt / 2, 0.48, 0, wt + 0.02, 0.04, innerD + 0.02, IRON),
        box(w / 2 - wt / 2, 0.48, 0, wt + 0.02, 0.04, innerD + 0.02, IRON),
        { ...box(0, 0.39, 0, innerW, 0.02, innerD, WATER), glass: true as const },
      ];
    }
    case 'shower':
      return [
        box(-w / 2 + 0.04, 0, -d / 2 + 0.05, 0.07, 1.9, 0.07, OAK),
        box(w / 2 - 0.04, 0, -d / 2 + 0.05, 0.07, 1.9, 0.07, OAK),
        box(0, 1.86, -d / 2 + 0.05, w, 0.05, 0.05, OAK),
        box(0, 0.24, -d / 2 + 0.06, w - 0.14, 1.62, 0.03, LINEN),
        cyl(0, 0, 0.1, w * 0.72, 0.26, OAK, 1.06),
        cyl(0, 0.2, 0.1, w * 0.66, 0.03, WATER),
        ...bit('basket.1', cyl(w * 0.4, 0, 0.3, 0.26, 0.32, OAK, 1.15)),
      ];
    case 'mirror':
      return [
        cyl(0, 0.3, 0, 0.02, 0.02, IRON),
        box(0, 0, 0, w * 0.6, w * 0.74, 0.04, OAK_DARK),
        box(0, 0.05, 0.022, w * 0.6 - 0.1, w * 0.74 - 0.1, 0.008, '#b9c4bd'),
      ];
    case 'sofa':
    case 'armchair': {
      const big = kind === 'sofa';
      return [
        ...legsOf(w, d, 0.36, OAK_DARK),
        box(0, 0.34, 0.02, w, 0.08, d - 0.06, OAK),
        box(0, 0.42, -d / 2 + 0.07, w, big ? 0.86 : 0.66, 0.08, OAK),
        box(-w / 2 + 0.05, 0.42, 0, 0.09, 0.28, d - 0.08, OAK_DARK),
        box(w / 2 - 0.05, 0.42, 0, 0.09, 0.28, d - 0.08, OAK_DARK),
        box(0, 0.42, 0.06, w - 0.24, 0.1, d - 0.28, fabric),
        box(big ? w * 0.22 : 0, 0.52, -d / 2 + 0.18, big ? w * 0.42 : w - 0.3, 0.44, 0.09, '#d9cdb4'),
      ];
    }
    case 'plant': {
      const m = Math.min(w, d);
      return pottedPlant(rnd, m, [cyl(0, 0, 0, m * 0.6, 0.36, OAK, 1.1), cyl(0, 0.16, 0, m * 0.65, 0.04, IRON)], 0.34);
    }
    case 'coffee-table':
      return [
        box(0, 0, 0, w, 0.34, d, OAK),
        box(0, 0.34, 0, w + 0.05, 0.12, d + 0.04, shade(OAK, 0.12)),
        box(-w * 0.3, 0, 0, 0.07, 0.47, d + 0.06, IRON),
        box(w * 0.3, 0, 0, 0.07, 0.47, d + 0.06, IRON),
        box(0, 0.26, d / 2 + 0.03, 0.13, 0.15, 0.03, '#c9a24a'),
      ];
    case 'bookcase':
      if (room === 'bar')
        return [
          box(0, 0, 0, w, 0.12, d, OAK_DARK),
          ...[0, 1].flatMap((r) =>
            [-1, 0, 1].flatMap((i) => [
              box(i * w * 0.31, 0.14 + r * 0.72, 0, w * 0.28, 0.56, d, OAK),
              box(i * w * 0.31, 0.22 + r * 0.72, d / 2, w * 0.2, 0.4, 0.02, PALE),
              box(i * w * 0.31, 0.3 + r * 0.72, d / 2 + 0.03, 0.05, 0.05, 0.08, IRON),
            ]),
          ),
          box(0, 0.72, 0, w, 0.1, d, OAK_DARK),
          box(0, 1.5, 0, w, 0.05, d, OAK),
          ...jars(w * 0.9, 1.55, 0, rnd),
        ];
      if (room === 'library' || room === 'study') return null;
      return [
        box(-w / 2 + 0.04, 0, 0, 0.07, 1.8, d, OAK),
        box(w / 2 - 0.04, 0, 0, 0.07, 1.8, d, OAK),
        ...[0.3, 0.8, 1.3, 1.76].flatMap((y, i) => [box(0, y, 0, w, 0.05, d, PALE), ...(i < 3 ? jars(w - 0.2, y + 0.05, 0, rnd, i) : [])]),
      ];
    case 'goods-shelf':
      return [
        box(-w / 2 + 0.04, 0, 0, 0.07, 1.56, d, OAK),
        box(w / 2 - 0.04, 0, 0, 0.07, 1.56, d, OAK),
        ...[0.1, 0.56, 1.02].map((y) => box(0, y, 0, w, 0.05, d, PALE)),
        ...[-0.3, 0, 0.3].flatMap((k, i) => bit(`basket.${i + 1}`, cyl(k * w, 0.15, 0, 0.34, 0.36, '#cbb68c', 0.75))),
        ...[-0.34, -0.12, 0.12, 0.34].flatMap((k, i) =>
          bit(`pastry.${i + 1}`, ball(k * w, 0.6, 0.04, 0.27, ['#c99355', '#dcb271'][Math.floor(rnd() * 2)]!, 0.72)),
        ),
        ...jars(w - 0.2, 1.07, 0, rnd),
      ];
    case 'desk':
      return [
        ...legsOf(w, d, 0.7, OAK, 0.08),
        box(0, 0.7, 0, w, 0.06, d, PALE),
        box(0, 0.76, -0.04, w * 0.46, 0.07, d * 0.62, OAK),
        ...bit('papers.1', box(0, 0.83, -0.02, w * 0.38, 0.015, d * 0.46, '#f0e4c6')),
        ...bit('jar.1', cyl(w * 0.34, 0.76, 0, 0.08, 0.08, IRON), box(w * 0.34, 0.82, 0, 0.015, 0.24, 0.05, '#f7f3e8')),
        ...candle(-w * 0.38, 0.76, -d * 0.1, 0.18, 1),
      ];
    case 'chair':
      return [
        ...legsOf(w, d, 0.43, OAK_DARK, 0.055),
        box(0, 0.42, 0, w, 0.06, d, PALE),
        box(0, 0.48, -d / 2 + 0.03, w, 0.1, 0.05, OAK),
        box(0, 0.74, -d / 2 + 0.03, w, 0.14, 0.05, OAK),
        box(-w / 2 + 0.05, 0.48, -d / 2 + 0.03, 0.05, 0.42, 0.05, OAK_DARK),
        box(w / 2 - 0.05, 0.48, -d / 2 + 0.03, 0.05, 0.42, 0.05, OAK_DARK),
      ];
    case 'stool':
      return [
        ...[0, 1, 2].map((i) => box(Math.cos(i * 2.1) * w * 0.3, 0, Math.sin(i * 2.1) * w * 0.3, 0.05, 0.6, 0.05, OAK_DARK)),
        cyl(0, 0.6, 0, w, 0.07, PALE),
      ];
    case 'table':
      return [
        cyl(0, 0, 0, w * 0.6, 0.06, OAK_DARK),
        cyl(0, 0.06, 0, 0.18, 0.62, OAK),
        cyl(0, 0.68, 0, Math.min(w, d) * 1.04, 0.07, PALE),
        ...bit('mug.1', cyl(-0.27, 0.75, 0.06, 0.1, 0.13, CLAY, 0.9)),
        ...bit('plate.1', cyl(0.27, 0.75, -0.05, 0.16, 0.03, OAK)),
      ];
    case 'card-table':
      return [
        ...legsOf(w, d, 0.68, OAK),
        box(0, 0.68, 0, w, 0.07, d, PALE),
        ...bit('cards.1', box(-0.12, 0.752, 0.05, 0.08, 0.008, 0.12, '#f4ecd6')),
        ...bit('cards.2', box(-0.02, 0.752, 0.05, 0.08, 0.008, 0.12, '#f4ecd6')),
        ...bit('cards.3', box(0.14, 0.752, -0.06, 0.08, 0.03, 0.12, '#9c3f38')),
        ...bit('mug.1', cyl(0.3, 0.75, 0.14, 0.1, 0.13, CLAY, 0.9)),
        ...bit('mug.2', cyl(-0.3, 0.75, -0.14, 0.1, 0.13, CLAY, 0.9)),
      ];
    case 'cafe-counter':
    case 'shop-counter':
      return [
        ...legsOf(w, d, 0.86, OAK, 0.1),
        box(0, 0.1, 0.02, w - 0.1, 0.76, d - 0.16, shade(OAK, 0.06)),
        ...Array.from({ length: Math.round(w / 0.3) }, (_, i) =>
          box(((i + 0.5) / Math.round(w / 0.3) - 0.5) * (w - 0.1), 0.1, d / 2 - 0.05, 0.02, 0.76, 0.02, OAK_DARK),
        ),
        box(0, 0.86, 0, w + 0.06, 0.09, d + 0.05, PALE),
        // Scales
        cyl(w * 0.26, 0.95, 0, 0.15, 0.03, IRON),
        cyl(w * 0.26, 0.98, 0, 0.03, 0.36, IRON),
        box(w * 0.26, 1.32, 0, 0.42, 0.025, 0.025, IRON),
        cyl(w * 0.26 - 0.2, 1.08, 0, 0.16, 0.03, '#c9a24a', 1.2),
        cyl(w * 0.26 + 0.2, 1.12, 0, 0.16, 0.03, '#c9a24a', 1.2),
        box(-w * 0.24, 0.95, 0, 0.62, 0.05, 0.34, OAK),
        ...[-0.2, 0, 0.2].flatMap((k, i) =>
          room === 'smithy'
            ? bit(`tool.${i + 1}`, box(-w * 0.24 + k, 1, 0.02, 0.07, 0.05, 0.28, '#767d86'))
            : bit(`pastry.${i + 1}`, ball(-w * 0.24 + k, 0.98, 0.02, 0.2, '#c99355', 0.7)),
        ),
      ];
    case 'bar-counter':
      return [
        ...[-0.36, 0, 0.36].flatMap((k) => barrel(k * w, 0, Math.min(d, 0.62), 0.9)),
        box(0, 0.9, 0, w + 0.06, 0.1, d + 0.06, PALE),
        ...[-0.34, -0.22, -0.1].flatMap((k, i) => bit(`mug.${i + 1}`, cyl(k * w, 1, 0.04, 0.11, 0.15, CLAY, 0.9))),
        ...bit('jar.1', cyl(w * 0.16, 1, 0, 0.2, 0.32, CLAY, 0.6)),
        ...candle(w * 0.36, 1, 0, 0.16, 1),
      ];
    case 'exam-bed':
      return [
        ...legsOf(w, d, 0.46, OAK, 0.08),
        box(0, 0.46, 0, w, 0.08, d, PALE),
        box(0, 0.54, 0.02, w - 0.06, 0.1, d - 0.08, LINEN),
        box(0, 0.62, d * 0.18, w - 0.04, 0.05, d * 0.56, '#7d8f6a'),
        ...bit('pillow.1', box(0, 0.62, -d / 2 + 0.22, w - 0.2, 0.1, 0.28, '#d9cdb4')),
      ];
    case 'cabinet':
      return [
        box(0, 0, 0, w, 0.86, d, OAK),
        box(-w * 0.25, 0.08, d / 2, w * 0.44, 0.68, 0.025, PALE),
        box(w * 0.25, 0.08, d / 2, w * 0.44, 0.68, 0.025, PALE),
        box(0, 0.42, d / 2 + 0.03, 0.09, 0.13, 0.02, IRON),
        box(0, 0.86, 0, w + 0.05, 0.05, d + 0.04, OAK_DARK),
        ...jars(w * 0.8, 0.91, -0.02, rnd),
      ];
    case 'nightstand':
      return [
        box(0, 0, 0, w, 0.46, d, OAK),
        box(0, 0.46, 0, w + 0.03, 0.05, d + 0.03, PALE),
        box(0, 0.28, d / 2 + 0.01, 0.1, 0.12, 0.02, IRON),
        ...candle(0, 0.51, 0, 0.16, 1),
      ];
    case 'weights':
      return buildMedieval('tool-wall', w, d, colors, rnd);
    case 'floor-lamp':
      return [
        ...[0, 1, 2].map((i) => box(Math.cos(i * 2.1) * 0.13, 0, Math.sin(i * 2.1) * 0.13, 0.05, 0.05, 0.05, IRON)),
        cyl(0, 0.04, 0, 0.04, 1.2, IRON),
        cyl(0, 1.24, 0, 0.36, 0.03, IRON),
        ...[-1, 0, 1].flatMap((k) => candle(k * 0.13, 1.27, k ? 0.03 : -0.05, k ? 0.14 : 0.2)),
      ];
    case 'pendant':
      return [
        cyl(0, 0.2, 0, 0.02, 0.66, IRON),
        box(0, 0.16, 0, 0.78, 0.05, 0.08, OAK),
        box(0, 0.16, 0, 0.08, 0.05, 0.78, OAK),
        ...(
          [
            [-0.34, 0],
            [0.34, 0],
            [0, -0.34],
            [0, 0.34],
          ] as const
        ).flatMap(([x, z]) => candle(x, 0.21, z, 0.1)),
      ];
    case 'picture':
      return [
        box(0, w * 0.86, 0, w + 0.12, 0.04, 0.05, OAK),
        box(0, 0, 0, w, w * 0.88, 0.02, fabric),
        box(0, 0.05, 0.012, w - 0.1, w * 0.78, 0.008, shade(fabric, 0.22)),
        box(0, w * 0.2, 0.02, w * 0.12, w * 0.4, 0.006, '#5f7f55'),
        ball(0, w * 0.46, 0.01, w * 0.34, '#6f8f4f', 0.9),
        box(0, w * 0.1, 0.02, w * 0.6, w * 0.06, 0.006, '#c79a3d'),
      ];
    case 'menu-board':
      return [
        box(0, 0, 0, w * 0.7, 0.62, 0.05, OAK_DARK),
        box(0, 0.05, 0.027, w * 0.7 - 0.1, 0.52, 0.01, '#4f6b52'),
        ball(-0.02, 0.18, 0, 0.3, '#e8c868', 0.75),
        box(0.12, 0.3, 0.03, 0.06, 0.18, 0.05, '#e8c868'),
        ball(0.13, 0.43, 0, 0.12, '#e8c868'),
        box(0.21, 0.47, 0.03, 0.08, 0.03, 0.04, '#d07a35'),
      ];
    case 'clock':
      return buildMedieval('herbs', 0.8, 0.05, colors, rnd);
    case 'window':
      return [
        box(0, 0, 0, w, 1.2, 0.06, OAK_DARK),
        box(0, 0.07, 0.035, w - 0.14, 1.06, 0.01, '#d9dfb8', true),
        ...[-0.25, 0, 0.25].map((k) => box(k * w, 0.07, 0.05, 0.03, 1.06, 0.02, IRON)),
        ...[0.34, 0.6, 0.87].map((y) => box(0, y, 0.05, w - 0.14, 0.03, 0.02, IRON)),
        box(0, -0.06, 0.05, w + 0.12, 0.07, 0.16, OAK),
        box(-w / 2 - 0.13, 0, 0.05, 0.25, 1.2, 0.05, PALE),
        box(w / 2 + 0.13, 0, 0.05, 0.25, 1.2, 0.05, PALE),
      ];
    case 'door':
      return [
        box(-w / 2 - 0.05, 0, 0, 0.12, 2.12, 0.13, OAK_DARK),
        box(w / 2 + 0.05, 0, 0, 0.12, 2.12, 0.13, OAK_DARK),
        box(0, 2.06, 0, w + 0.26, 0.14, 0.14, OAK_DARK),
        box(0, 0, 0, w, 2.06, 0.05, OAK),
        ...[-0.25, 0, 0.25].map((k) => box(k * w, 0, 0.027, 0.02, 2.06, 0.008, OAK_DARK)),
        box(-0.08, 0.42, 0.032, w - 0.2, 0.08, 0.014, IRON),
        box(-0.08, 1.56, 0.032, w - 0.2, 0.08, 0.014, IRON),
        ball(w / 2 - 0.14, 0.96, 0.05, 0.1, IRON),
      ];
    case 'street-lamp':
      return [
        cyl(0, 0, 0, 0.16, 2.3, OAK_DARK, 0.85),
        cyl(0, 2.24, 0, 0.18, 0.3, IRON, 1.5),
        { ...cyl(0, 2.5, 0, 0.24, 0.26, EMBER, 0.5), glow: true },
        { ...cyl(0, 2.6, 0, 0.14, 0.34, FLAME, 0.15), glow: true },
      ];
    case 'bench':
      return [box(-w * 0.34, 0, 0, 0.26, 0.38, d * 0.7, OAK), box(w * 0.34, 0, 0, 0.26, 0.38, d * 0.7, OAK), box(0, 0.38, 0, w, 0.1, d * 0.86, PALE)];
    case 'bin':
      return barrel(0, 0, 0.6, 0.86);
    case 'washer':
    case 'treadmill':
    case 'clothes-rack':
    case 'locker':
      return [
        box(-w / 2 + 0.05, 0, 0, 0.08, 1.7, 0.08, OAK),
        box(w / 2 - 0.05, 0, 0, 0.08, 1.7, 0.08, OAK),
        box(0, 1.6, 0, w, 0.07, 0.07, OAK),
        ...[-0.3, 0, 0.3].map((k, i) => box(k * w, 0.8, 0.02, w * 0.22, 0.8, 0.1, CLOTH[(i + 1) % 5]!)),
      ];
    default:
      return null;
  }
}
