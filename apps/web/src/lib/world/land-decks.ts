import type { Cabin, CabinSide, Deck, Fixture } from './decks';
import type { PropPart } from './prop-parts';
import type { RailEra } from './rail-props';
import { wagonWheel } from './wheels';

// Walkable modular land and rail vehicle decks. Laid out in metres around (0, 0, 0) with the nose facing +Z.
// Every cabin exposes real window openings and outward `(nx, nz)` normals so `sideInTheWay` cleanly cuts away the
// roof and near wall in 3D, 2.5D, 2D Side, Angled 2D, and Top-Down views when the player is aboard.

const FLOOR = '#5c6470';
const DARK = '#272c34';
const TRIM = '#cbd5e1';
const SEAT_BLUE = '#3f5f82';
const SEAT_WOOD = '#6b4730';
const GLASS_FRAME = '#334155';

const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow = false): PropPart => ({
  s: 'box',
  x,
  y,
  z,
  w,
  h,
  d,
  c,
  ...(glow ? { glow: true } : {}),
});
const cyl = (x: number, y: number, z: number, r: number, h: number, c: string, taper = 1): PropPart => ({
  s: 'cyl',
  x,
  y,
  z,
  w: r * 2,
  h,
  d: r * 2,
  c,
  taper,
});
const stand = (y0: number, x: number, z: number, w: number, d: number, h: number, parts: PropPart[], solid = true, y = 0): Fixture => ({
  x,
  z,
  w,
  d,
  h,
  y,
  ...(solid ? { solid: true as const } : {}),
  parts: parts.map((p) => ({ ...p, x: p.x + x, y: p.y + y0 + y, z: p.z + z })),
});

/** Upright vertical wheel aligned to roll along +Z (axle along X). */
function uprightWheelZ(x: number, z: number, diam: number, rimColor: string, spokeColor: string, hubColor: string, width = 0.2): PropPart[] {
  const r = diam / 2;
  return [
    { s: 'ball', x, y: 0, z, w: width, h: diam, d: diam, c: rimColor },
    { s: 'ball', x, y: r * 0.14, z, w: width + 0.02, h: diam * 0.72, d: diam * 0.72, c: spokeColor },
    { s: 'ball', x, y: r * 0.36, z, w: width + 0.04, h: diam * 0.28, d: diam * 0.28, c: hubColor },
  ];
}

/** Passenger seat facing `forward` (+Z) or inward along the aisle. */
const seatFix = (y: number, x: number, z: number, w: number, d: number, color: string, baseColor = DARK, backSide: -1 | 1 = -1): Fixture =>
  stand(y, x, z, w, d, 0.96, [
    box(0, 0, 0, w * 0.6, 0.3, d * 0.65, baseColor),
    box(0, 0.3, 0, w, 0.11, d, color),
    box(0, 0.41, backSide * (d / 2 - 0.05), w, 0.52, 0.09, color),
  ]);

/** Long inward-facing bench running along the cabin side wall. */
const sideBench = (y: number, x: number, z: number, depth: number, length: number, color: string, side: -1 | 1): Fixture =>
  stand(y, x, z, depth, length, 0.88, [
    box(0, 0, 0, depth * 0.82, 0.32, length * 0.92, DARK),
    box(0, 0.32, 0, depth, 0.1, length, color),
    box(side * (depth / 2 - 0.05), 0.42, 0, 0.09, 0.46, length, color),
  ]);

interface CabinSpec {
  y: number;
  half: number;
  front: number;
  back: number;
  ceiling: number;
  posts: readonly number[];
  lower: string;
  upper: string;
  roofColor: string;
  doorGap?: { side: 1 | -1; z0: number; z1: number };
  sill?: number;
  head?: number;
  onRoof?: PropPart[];
  above?: number;
}

function landCabin(spec: CabinSpec): Cabin {
  const { y, half, front, back, ceiling, posts, lower, upper, roofColor, onRoof = [], above = 0.25 } = spec;
  const sill = spec.sill ?? 0.84;
  const head = spec.head ?? 1.66;
  const long = front - back;
  const mid = (front + back) / 2;
  const wide = half * 2 + 0.18;
  const sx = half + 0.05;

  const side = (s: 1 | -1): CabinSide => {
    const gap = spec.doorGap && spec.doorGap.side === s ? spec.doorGap : null;
    const parts: PropPart[] = [];
    if (gap) {
      if (gap.z0 > back + 0.1) {
        const len = gap.z0 - back;
        const cz = (back + gap.z0) / 2;
        parts.push(box(s * sx, y - 0.02, cz, 0.09, sill * 0.56, len, lower));
        parts.push(box(s * sx, y + sill * 0.56 - 0.02, cz, 0.09, sill * 0.44 + 0.02, len, upper));
      }
      if (front > gap.z1 + 0.1) {
        const len = front - gap.z1;
        const cz = (gap.z1 + front) / 2;
        parts.push(box(s * sx, y - 0.02, cz, 0.09, sill * 0.56, len, lower));
        parts.push(box(s * sx, y + sill * 0.56 - 0.02, cz, 0.09, sill * 0.44 + 0.02, len, upper));
      }
    } else {
      parts.push(box(s * sx, y - 0.02, mid, 0.09, sill * 0.56, long, lower));
      parts.push(box(s * sx, y + sill * 0.56 - 0.02, mid, 0.09, sill * 0.44 + 0.02, long, upper));
    }
    for (const pz of posts) parts.push(box(s * sx, y + sill, pz, 0.09, head - sill, 0.14, upper));
    parts.push(box(s * sx, y + head, mid, 0.09, ceiling - head, long, upper));
    return { nx: s, nz: 0, x: s * sx, z: mid, w: 0.1, d: long, h: ceiling, parts };
  };

  return {
    h: ceiling,
    above,
    roof: [box(0, y + ceiling, mid, wide, 0.11, long + 0.12, roofColor), ...onRoof],
    sides: [
      side(1),
      side(-1),
      {
        nx: 0,
        nz: -1,
        x: 0,
        z: back,
        w: wide,
        d: 0.1,
        h: ceiling,
        parts: [
          box(0, y - 0.02, back, wide, sill * 0.56, 0.09, lower),
          box(0, y + sill * 0.56 - 0.02, back, wide, sill * 0.44 + 0.02, 0.09, upper),
          box(-half, y + sill, back, 0.14, head - sill, 0.09, upper),
          box(half, y + sill, back, 0.14, head - sill, 0.09, upper),
          box(0, y + head, back, wide, ceiling - head, 0.09, upper),
        ],
      },
      {
        nx: 0,
        nz: 1,
        x: 0,
        z: front,
        w: wide,
        d: 0.1,
        h: ceiling,
        parts: [
          box(0, y - 0.02, front, wide, sill * 0.9, 0.09, lower),
          box(-half, y + sill * 0.88, front, 0.14, head - sill * 0.88, 0.09, upper),
          box(0, y + sill * 0.88, front, 0.08, head - sill * 0.88, 0.08, GLASS_FRAME),
          box(half, y + sill * 0.88, front, 0.14, head - sill * 0.88, 0.09, upper),
          box(0, y + head, front, wide, ceiling - head, 0.09, upper),
        ],
      },
    ],
  };
}

/** Walkable city bus with wide central aisle (clear width >= 0.8 m), driver cockpit, and 8 passenger seats. */
export function busDeck(accent = '#2563eb', body = '#f1f5f9'): Deck {
  const y = 0.62;
  const half = 1.24;
  const front = 4.65;
  const back = -4.65;
  const ceiling = 2.18;
  const seatRows = [2.2, 0.8, -0.6, -2.0, -3.4];
  const seats = seatRows.flatMap((z) => [
    { x: -0.78, z: z + 0.08, yaw: 0 },
    { x: 0.78, z: z + 0.08, yaw: 0 },
  ]);
  return {
    y,
    sides: [
      [back + 0.05, half],
      [front - 0.05, half],
    ],
    helm: { x: 0.68, z: 3.72 },
    helmSits: true,
    aisle: true,
    seats,
    hull: [
      box(0, y - 0.24, 0, half * 2 + 0.08, 0.24, front - back + 0.1, DARK),
      box(0, y - 0.01, 0, half * 2, 0.02, front - back, FLOOR),
      // Low step on right (curb, -X) door side for right-hand traffic
      box(-(half + 0.04), 0.24, 3.05, 0.28, 0.12, 1.0, TRIM),
      // Headlamps & tail lamps
      box(-0.88, y + 0.18, front + 0.06, 0.34, 0.18, 0.06, '#fef08a', true),
      box(0.88, y + 0.18, front + 0.06, 0.34, 0.18, 0.06, '#fef08a', true),
      box(-0.88, y + 0.24, back - 0.06, 0.32, 0.18, 0.06, '#ef4444', true),
      box(0.88, y + 0.24, back - 0.06, 0.32, 0.18, 0.06, '#ef4444', true),
      // Upright wheels (front & rear axles)
      ...[-half - 0.02, half + 0.02].flatMap((wx) => [
        ...uprightWheelZ(wx, 2.75, 0.86, '#1f232a', '#64748b', '#94a3b8', 0.24),
        ...uprightWheelZ(wx, -2.55, 0.86, '#1f232a', '#64748b', '#94a3b8', 0.24),
      ]),
    ],
    fixtures: [
      // Driver seat & dashboard console on left (+X) side for right-hand traffic
      seatFix(y, 0.68, 3.68, 0.52, 0.44, '#334155'),
      stand(y, 0.4, 4.35, 1.45, 0.32, 0.78, [
        box(0, 0, 0, 1.45, 0.62, 0.32, DARK),
        box(0.3, 0.62, -0.05, 0.42, 0.12, 0.26, '#475569'),
        cyl(0.28, 0.68, -0.1, 0.18, 0.06, '#0f172a'),
      ]),
      // Passenger seat rows leaving wide central aisle (-0.54..+0.54 clear -> 1.08 m)
      ...seatRows.flatMap((z) => [seatFix(y, -0.82, z, 0.56, 0.46, SEAT_BLUE), seatFix(y, 0.82, z, 0.56, 0.46, SEAT_BLUE)]),
      // Vertical grab poles near doorway (-X right/curb side) and rear
      stand(y, -0.48, 2.75, 0.08, 0.08, 2.0, [cyl(0, 0, 0, 0.035, 2.0, '#e2e8f0')], false),
      stand(y, 0.48, -1.35, 0.08, 0.08, 2.0, [cyl(0, 0, 0, 0.035, 2.0, '#e2e8f0')], false),
    ],
    cabin: landCabin({
      y,
      half,
      front,
      back,
      ceiling,
      posts: [-4.55, -3.1, -1.6, -0.1, 1.4, 2.5, 3.6, 4.55],
      lower: accent,
      upper: body,
      roofColor: body,
      doorGap: { side: -1, z0: 2.55, z1: 3.55 },
      onRoof: [box(0, y + ceiling + 0.11, -0.6, 1.45, 0.22, 2.8, '#e2e8f0'), box(0, y + ceiling + 0.11, 3.9, 1.35, 0.24, 0.34, '#1e293b')],
      above: 0.35,
    }),
  };
}

/** A stagecoach or horse omnibus to walk about in: benches down both sides, and the driver outside, up on the box. */
export function stagecoachDeck(accent = '#5c3a21', omnibus = false, metal = '#96793f'): Deck {
  const y = 0.72;
  const half = omnibus ? 1.06 : 0.98;
  const front = omnibus ? 2.45 : 1.75;
  const back = omnibus ? -2.45 : -1.85;
  /** Where the coach body ends and the driver's box begins. */
  const wall = front - 0.95;
  const ceiling = 1.88;
  const up = 0.38;
  const helm = { x: 0, z: front - 0.52 };
  const benchZ = (back + wall) / 2;
  const benchLen = (wall - back) * 0.78;
  const [wood, dark] = ['#4a3220', '#27272a'];
  const seats = ([-1, 1] as const).flatMap((s) => [-0.5, 0.5].map((dz) => ({ x: s * (half - 0.38), z: benchZ + dz, yaw: (-s * Math.PI) / 2 })));
  const [fore, rear] = [front - 0.5, back + 0.8];
  return {
    y,
    sides: [
      [back + 0.05, half],
      [wall - 0.05, half],
    ],
    helm,
    helmSits: true,
    helmUp: up,
    aisle: true,
    seats,
    team: {
      body: 'horse',
      pin: { y: 0.66, z: front + 0.02 },
      ...(omnibus ? { by: 'pole', at: [0.47, -0.47].map((x) => ({ x, z: 1.35 })) } : { by: 'shafts', at: [{ x: 0, z: 1.3 }] }),
      hands: { x: 0, y: y + up + 0.8, z: helm.z + 0.4 },
    },
    hull: [
      box(0, y - 0.2, (wall + back) / 2, half * 2, 0.18, wall - back, wood),
      box(0, y - 0.01, (wall + back) / 2, half * 2 - 0.06, 0.02, wall - back - 0.06, '#7a5a3a'),
      // Axles, and a step up behind.
      box(0, 0.36, fore, half * 2, 0.09, 0.1, dark),
      box(0, 0.45, rear, half * 2, 0.09, 0.1, dark),
      box(0, 0.32, back - 0.18, 0.95, 0.07, 0.3, dark),
      box(0, 0.32, back - 0.04, 0.08, 0.3, 0.06, dark),
      ...([-1, 1] as const).flatMap((s) => [
        ...wagonWheel(s, half + 0.03, fore, 0.82, { metal }),
        ...wagonWheel(s, half + 0.03, rear, 1.04, { metal }),
        // Springs, and a lamp by the box.
        box(s * (half - 0.16), 0.5, fore, 0.09, 0.07, 0.62, dark),
        box(s * (half - 0.16), 0.55, rear, 0.09, 0.07, 0.72, dark),
        box(s * (half + 0.12), y + 1.0, wall + 0.02, 0.15, 0.22, 0.15, '#fde68a', true),
        box(s * (half + 0.12), y + 1.22, wall + 0.02, 0.19, 0.05, 0.19, metal),
      ]),
      // The driver's box: a locker under the seat, boards for the feet, and a dash against the mud.
      box(0, y - 0.2, wall + 0.3, half * 1.66, 0.2 + up, 0.6, accent),
      box(0, y + up - 0.05, (wall + front) / 2 + 0.06, half * 1.7, 0.06, front - wall + 0.12, wood),
      { ...box(0, y + up, front + 0.08, half * 1.6, 0.42, 0.05, dark), lean: [0, 0.12] },
      ...[-1, 1].map((s) => box(s * half * 0.62, y + up + 0.42, helm.z - 0.06, 0.05, 0.2, 0.42, metal)),
    ],
    fixtures: [
      sideBench(y, -half + 0.26, benchZ, 0.42, benchLen, SEAT_WOOD, -1),
      sideBench(y, half - 0.26, benchZ, 0.42, benchLen, SEAT_WOOD, 1),
      seatFix(y + up + 0.09, 0, helm.z - 0.04, half * 1.2, 0.42, '#5e2f28'),
    ],
    cabin: landCabin({
      y,
      half,
      front: wall,
      back,
      ceiling,
      posts: [back + 0.1, benchZ - 0.62, benchZ + 0.62, wall - 0.1],
      lower: accent,
      upper: '#3a2618',
      roofColor: dark,
      sill: 0.78,
      head: 1.56,
      onRoof: [
        box(0, y + ceiling + 0.11, benchZ, half * 1.6, 0.05, (wall - back) * 0.86, '#3b3230'),
        ...[-1, 1].map((s) => box(s * half * 0.84, y + ceiling + 0.24, benchZ, 0.04, 0.04, (wall - back) * 0.8, metal)),
        ...(omnibus
          ? []
          : [
              box(0.1, y + ceiling + 0.16, benchZ - 0.35, 0.9, 0.3, 0.6, '#7d5533'),
              box(-0.2, y + ceiling + 0.16, benchZ + 0.35, 0.6, 0.24, 0.44, '#5a4636'),
            ]),
      ],
      above: omnibus ? 0.28 : 0.46,
    }),
  };
}

const RAIL_COLORS: Record<RailEra, { lower: string; upper: string; roof: string; seat: string; floor: string }> = {
  industrial: { lower: '#5c3a21', upper: '#7c4d2d', roof: '#27272a', seat: '#6b4730', floor: '#4a3525' },
  steampunk: { lower: '#7c3f2c', upper: '#b45309', roof: '#3f2e21', seat: '#713f12', floor: '#523b28' },
  vintage: { lower: '#7f1d1d', upper: '#991b1b', roof: '#334155', seat: '#52525b', floor: '#57534e' },
  modern: { lower: '#0284c7', upper: '#e2e8f0', roof: '#475569', seat: '#3b82f6', floor: '#64748b' },
  solarpunk: { lower: '#10b981', upper: '#f0fdf4', roof: '#1e3a5f', seat: '#059669', floor: '#cbd5c0' },
  arcane: { lower: '#312e81', upper: '#d9d4c7', roof: '#4c1d95', seat: '#4338ca', floor: '#a6a0b4' },
};

/** Walkable passenger rail car / street tram themed to `era`. */
export function railCarDeck(era: RailEra = 'modern'): Deck {
  const c = RAIL_COLORS[era];
  const y = 0.72;
  const half = 1.18;
  const front = 5.1;
  const back = -5.1;
  const ceiling = 2.16;
  const seatRows = [2.4, 0.9, -0.6, -2.1, -3.6];
  const seats = seatRows.flatMap((z) => [
    { x: -0.74, z: z + 0.08, yaw: 0 },
    { x: 0.74, z: z + 0.08, yaw: 0 },
  ]);
  const wheelCol = era === 'steampunk' ? '#d97706' : era === 'arcane' ? '#38bdf8' : '#64748b';
  return {
    y,
    sides: [
      [back + 0.05, half],
      [front - 0.05, half],
    ],
    helm: { x: -0.62, z: 4.12 },
    helmSits: true,
    aisle: true,
    seats,
    hull: [
      box(0, y - 0.28, 0, half * 2 + 0.06, 0.28, front - back + 0.1, era === 'arcane' ? '#38bdf8' : '#1e293b', era === 'arcane'),
      box(0, y - 0.01, 0, half * 2, 0.02, front - back, c.floor),
      ...(era === 'arcane'
        ? []
        : [-half + 0.22, half - 0.22].flatMap((wx) => [
            ...uprightWheelZ(wx, 3.2, 0.72, '#1f232a', '#44403c', wheelCol, 0.14),
            ...uprightWheelZ(wx, -3.2, 0.72, '#1f232a', '#44403c', wheelCol, 0.14),
          ])),
      box(0, y + 0.45, front + 0.08, 0.65, 0.22, 0.08, era === 'arcane' ? '#67e8f9' : '#fef08a', true),
    ],
    fixtures: [
      seatFix(y, -0.62, 4.1, 0.5, 0.44, '#334155'),
      stand(y, 0, 4.72, 1.8, 0.34, 0.8, [
        box(0, 0, 0, 1.8, 0.68, 0.34, DARK),
        box(-0.35, 0.68, -0.02, 0.34, 0.1, 0.2, era === 'steampunk' ? '#d97706' : era === 'arcane' ? '#38bdf8' : '#94a3b8'),
      ]),
      ...seatRows.flatMap((z) => [seatFix(y, -0.78, z, 0.54, 0.46, c.seat), seatFix(y, 0.78, z, 0.54, 0.46, c.seat)]),
    ],
    cabin: landCabin({
      y,
      half,
      front,
      back,
      ceiling,
      posts: [-4.95, -3.3, -1.65, 0, 1.65, 3.3, 4.95],
      lower: c.lower,
      upper: c.upper,
      roofColor: c.roof,
      doorGap: { side: 1, z0: 2.9, z1: 3.9 },
      onRoof:
        era === 'solarpunk'
          ? [box(0, y + ceiling + 0.11, 0, 1.8, 0.09, 8.6, '#1e3a5f')]
          : era === 'steampunk'
            ? [cyl(0, y + ceiling + 0.11, 2.2, 0.24, 0.95, '#d97706', 1.2)]
            : era === 'arcane'
              ? [cyl(0, y + ceiling + 0.11, 0, 0.34, 0.85, '#38bdf8', 0.25)]
              : [box(0, y + ceiling + 0.11, 0, 0.85, 0.16, 4.2, '#64748b')],
      above: era === 'steampunk' || era === 'arcane' ? 0.95 : 0.25,
    }),
  };
}

/** Walkable camper van / RV with driver cab, kitchenette counter, dinette bench, and rear bunk. */
export function camperDeck(accent = '#d97706', body = '#f5f0e6'): Deck {
  const y = 0.58;
  const half = 1.12;
  const front = 3.25;
  const back = -3.25;
  const ceiling = 2.08;
  return {
    y,
    sides: [
      [back + 0.05, half],
      [front - 0.05, half],
    ],
    helm: { x: -0.58, z: 2.25 },
    helmSits: true,
    aisle: true,
    seats: [
      { x: 0.58, z: 2.25, yaw: 0 },
      { x: -0.66, z: 0.35, yaw: Math.PI / 2 },
      { x: -0.66, z: -0.55, yaw: Math.PI / 2 },
    ],
    hull: [
      box(0, y - 0.22, 0, half * 2 + 0.06, 0.22, front - back + 0.1, DARK),
      box(0, y - 0.01, 0, half * 2, 0.02, front - back, '#8c7051'),
      ...[-half - 0.02, half + 0.02].flatMap((wx) => [
        ...uprightWheelZ(wx, 1.95, 0.78, '#1f232a', '#64748b', '#cbd5e1', 0.22),
        ...uprightWheelZ(wx, -1.85, 0.78, '#1f232a', '#64748b', '#cbd5e1', 0.22),
      ]),
      box(-0.76, y + 0.18, front + 0.06, 0.28, 0.16, 0.06, '#fef08a', true),
      box(0.76, y + 0.18, front + 0.06, 0.28, 0.16, 0.06, '#fef08a', true),
    ],
    fixtures: [
      seatFix(y, -0.58, 2.2, 0.5, 0.44, '#475569'),
      seatFix(y, 0.58, 2.2, 0.5, 0.44, '#475569'),
      stand(y, -0.35, 2.9, 1.4, 0.3, 0.76, [box(0, 0, 0, 1.4, 0.62, 0.3, DARK)]),
      // Kitchenette counter along right wall
      stand(y, 0.82, -0.15, 0.52, 1.85, 0.86, [box(0, 0, 0, 0.52, 0.78, 1.85, '#92623a'), box(0, 0.78, 0, 0.56, 0.06, 1.88, '#e2e8f0')]),
      // Dinette bench on left wall
      sideBench(y, -0.82, -0.1, 0.48, 1.55, '#5f7345', -1),
      // Rear bunk bed
      stand(y, 0, -2.55, half * 1.9, 1.25, 0.62, [
        box(0, 0, 0, half * 1.9, 0.42, 1.25, '#6b4730'),
        box(0, 0.42, 0, half * 1.84, 0.18, 1.18, '#e2e8f0'),
      ]),
    ],
    cabin: landCabin({
      y,
      half,
      front,
      back,
      ceiling,
      posts: [-3.15, -1.6, 0, 1.5, 3.15],
      lower: accent,
      upper: body,
      roofColor: body,
      doorGap: { side: 1, z0: 1.0, z1: 1.85 },
      onRoof: [box(0, y + ceiling + 0.11, -1.2, 0.9, 0.16, 1.0, '#cbd5e1')],
      above: 0.25,
    }),
  };
}

/** Walkable sci-fi / station / orbital hover-shuttle with sealed hull and glowing hover pads. */
export function hoverShuttleDeck(accent = '#0ea5e9', body = '#e2e8f0'): Deck {
  const y = 0.68;
  const half = 1.22;
  const front = 4.1;
  const back = -4.1;
  const ceiling = 2.1;
  const seatRows = [1.8, 0.4, -1.0, -2.4];
  const seats = seatRows.flatMap((z) => [
    { x: -0.76, z: z + 0.08, yaw: 0 },
    { x: 0.76, z: z + 0.08, yaw: 0 },
  ]);
  return {
    y,
    sides: [
      [back + 0.05, half * 0.96],
      [front - 0.05, half * 0.96],
    ],
    helm: { x: -0.62, z: 3.15 },
    helmSits: true,
    aisle: true,
    seats,
    hull: [
      box(0, y - 0.22, 0, half * 2, 0.22, front - back, '#1e293b'),
      box(0, y - 0.01, 0, half * 2 - 0.08, 0.02, front - back - 0.08, '#475569'),
      // Glowing levitation pods
      cyl(-0.85, 0.08, 2.7, 0.36, 0.22, '#38bdf8', 0.9),
      cyl(0.85, 0.08, 2.7, 0.36, 0.22, '#38bdf8', 0.9),
      cyl(-0.85, 0.08, -2.7, 0.36, 0.22, '#38bdf8', 0.9),
      cyl(0.85, 0.08, -2.7, 0.36, 0.22, '#38bdf8', 0.9),
      box(0, y + 0.24, front + 0.06, 1.3, 0.14, 0.06, '#7dd3fc', true),
    ],
    fixtures: [
      seatFix(y, -0.62, 3.1, 0.5, 0.44, '#0f172a'),
      stand(y, 0, 3.75, 1.75, 0.32, 0.8, [box(0, 0, 0, 1.75, 0.64, 0.32, '#0f172a'), box(0, 0.64, -0.02, 1.2, 0.08, 0.18, '#38bdf8', true)]),
      ...seatRows.flatMap((z) => [seatFix(y, -0.8, z, 0.54, 0.46, '#334155'), seatFix(y, 0.8, z, 0.54, 0.46, '#334155')]),
    ],
    cabin: landCabin({
      y,
      half,
      front,
      back,
      ceiling,
      posts: [-3.95, -2.35, -0.75, 0.85, 2.45, 3.95],
      lower: accent,
      upper: body,
      roofColor: '#cbd5e1',
      doorGap: { side: 1, z0: 2.1, z1: 3.1 },
      onRoof: [box(0, y + ceiling + 0.11, -0.4, 0.9, 0.14, 5.2, accent)],
      above: 0.22,
    }),
  };
}
