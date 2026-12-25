import { hemOf, layerAt, type Garb } from '@lifesim/bundled';
import type { Clay, Hold, TubePoint, V3 } from './chibi-clay';

/** The colour of a sleeve at a place along the arm, or null where the arm is bare. */
export const sleeveAt = (garb: Garb, arm: number): string | null => {
  const l = layerAt(garb, { arm: Math.max(0.002, arm), down: 0.3, round: 0 });
  return l && (l.trim && arm > l.sleeve - 0.09 ? l.trim : l.color);
};
/** Where along the arm one layer gives way to the next. */
export const sleeveCuts = (garb: Garb): number[] =>
  garb.layers.flatMap((l) => (l.sleeve > 0.06 && l.sleeve < 0.97 ? (l.trim ? [l.sleeve - 0.09, l.sleeve] : [l.sleeve]) : []));

export interface ChibiTrunk {
  waistY: number;
  chestY: number;
  neckY: number;
  /** Heights of the hips, the knees and the ankles. */
  legs: readonly [number, number, number];
  z: number;
  hold: { hips: number; spine: number; chest: number; l: number; r: number };
  mix(a: string, b: string, t: number): string;
}

/** What hangs from the belt, the belt itself, and a cloak. */
export function buildChibiGarb(clay: Clay, garb: Garb, t: ChibiTrunk): void {
  const { hips, spine, chest, l: L, r: R } = t.hold;
  const yAt = (down: number) => {
    const [a, b, k] = down < 2 ? [t.legs[0], t.legs[1], down - 1] : [t.legs[1], t.legs[2], down - 2];
    return a + (b - a) * k;
  };
  const top = t.waistY + 0.012;
  const low = Math.min(...garb.layers.filter((l) => l.hem > 1.12).map((l) => yAt(l.hem)), top);
  /** How far out it stands at a height. */
  const girth = (y: number) => 0.106 + 0.062 * Math.min(1, Math.max(0, (top - y) / 0.24)) ** 0.8;
  if (hemOf(garb) > 1.12) {
    const n = 32;
    const heights = new Set([top, low]);
    for (let i = 1; i < 8; i++) heights.add(top + ((low - top) * i) / 8);
    for (const l of garb.layers)
      if (l.hem > 1.12) for (const y of l.trim ? [yAt(l.hem), yAt(l.hem) + 0.016] : [yAt(l.hem)]) if (y < top) heights.add(y);
    const ys = [...heights].sort((a, b) => b - a);
    const colorAt = (y: number) => {
      const l = garb.layers.filter((x) => x.hem > 1.12 && yAt(x.hem) < y - 1e-4).at(-1) ?? garb.layers[0]!;
      return l.trim && y - yAt(l.hem) < 0.017 ? l.trim : l.color;
    };
    const ring = (y: number, k: number) =>
      Array.from({ length: n }, (_, i): V3 => {
        const q = (i / n) * Math.PI * 2;
        const r = girth(y) * k * (1 + 0.035 * Math.min(1, (top - y) / 0.12) * Math.cos(q * 8));
        return [Math.cos(q) * r, y, t.z + Math.sin(q) * r * 0.88];
      });
    const rings = [...ys.map((y) => ring(y, 1)), ring(low + 0.004, 0.88), ring(top, 0.75)];
    const hold = (r: number): Hold => {
      const k = Math.min(1, Math.max(0, (top - (ys[r] ?? (r === ys.length ? low : top))) / 0.2));
      return [
        [hips, 1 - k * 0.5],
        [L, k * 0.25],
        [R, k * 0.25],
      ];
    };
    clay.skin(rings, (r) => (r < ys.length - 1 ? colorAt((ys[r]! + ys[r + 1]!) / 2) : t.mix(colorAt(low + 0.01), '#1a1420', 0.3)), hold);
  }
  if (garb.apron) {
    const end = Math.max(low + 0.012, yAt(2));
    const panel = (ys: number[], w: number, hold: Hold, out = 0) =>
      clay.tube(
        ys.map((y, i): TubePoint => ({
          at: [0, y, t.z + girth(y) * 0.915 - 0.014 + out],
          w: w * (i === 0 || i === ys.length - 1 ? 0.96 : 1),
          d: 0.026,
          hold,
        })),
        { color: garb.apron!.color, round: 16 },
      );
    panel([top, (top + end) / 2, end], 0.068, [
      [hips, 0.7],
      [L, 0.15],
      [R, 0.15],
    ]);
    if (garb.apron.bib)
      panel(
        [t.waistY - 0.01, (t.waistY + t.chestY) / 2, t.chestY + 0.02],
        0.05,
        [
          [spine, 0.5],
          [chest, 0.5],
        ],
        -0.006,
      );
  }
  if (garb.belt) {
    const y = t.waistY + 0.012;
    clay.tube(
      [-0.013, -0.011, 0.011, 0.013].map((k, i) => ({
        at: [0, y + k, t.z] as V3,
        w: i % 3 ? 0.11 : 0.1,
        d: i % 3 ? 0.096 : 0.086,
        hold: [
          [hips, 0.6],
          [spine, 0.4],
        ] as Hold,
      })),
      { color: garb.belt, round: 32 },
    );
    clay.ball(
      [0, y, t.z + 0.095],
      [0.014, 0.012, 0.008],
      '#c9953f',
      [
        [hips, 0.6],
        [spine, 0.4],
      ],
      undefined,
      10,
    );
  }
  if (garb.cloak) {
    const [from, to] = [t.neckY - 0.012, yAt(garb.cloak.hem)];
    const [cols, rows] = [18, 8];
    // A sheet with two sides: out across the back and home again just inside it.
    const ring = (r: number): V3[] => {
      const k = r / rows;
      const y = from + (to - from) * k;
      const wide = 0.05 + 0.085 * Math.min(1, k * 4) + 0.05 * k;
      const deep = 0.05 + 0.055 * Math.min(1, k * 3) + 0.05 * k;
      const side = (s: number, inset: number): V3 => {
        const a = ((s / cols) * 200 - 100) * (Math.PI / 180);
        const wave = 1 + 0.05 * k * Math.cos(a * 9);
        return [
          Math.sin(a) * (wide - inset) * wave,
          y - 0.012 * Math.abs(Math.sin(a)) * (1 - k),
          t.z - 0.012 - Math.max(-0.2, Math.cos(a)) * (deep - inset) * wave,
        ];
      };
      return [...Array.from({ length: cols + 1 }, (_, s) => side(s, 0)), ...Array.from({ length: cols + 1 }, (_, s) => side(cols - s, 0.007))];
    };
    clay.skin(
      Array.from({ length: rows + 1 }, (_, r) => ring(r)),
      () => garb.cloak!.color,
      (r) => {
        const k = r / rows;
        return k < 0.35
          ? [
              [chest, 1 - k * 1.5],
              [spine, k * 1.5],
            ]
          : [
              [spine, Math.max(0, 0.6 - k * 0.6)],
              [hips, 0.4 + Math.min(0.6, k * 0.6)],
            ];
      },
    );
  }
  if (garb.head?.kind === 'hood')
    clay.ball([0, t.neckY - 0.008, t.z - 0.07], [0.09, 0.046, 0.046], t.mix(garb.head.color, '#1a1420', 0.1), [[chest, 1]]);
  if (garb.pack) {
    const [mid, half] = [(t.chestY + t.waistY) / 2 + 0.012, (t.chestY - t.waistY) / 2 + 0.05];
    const box = (y: number, h: number, w: number, d: number, color: string) =>
      clay.tube(
        [-1, -0.92, 0.92, 1].map((k): TubePoint => ({
          at: [0, y + k * h, t.z - 0.128],
          w: Math.abs(k) === 1 ? w * 0.86 : w,
          d: Math.abs(k) === 1 ? d * 0.8 : d,
          hold: [[chest, 1]],
        })),
        { color, round: 20 },
      );
    box(mid, half, 0.092, 0.05, garb.pack.color);
    box(mid - half * 0.35, half * 0.16, 0.096, 0.054, garb.pack.trim);
  }
}
