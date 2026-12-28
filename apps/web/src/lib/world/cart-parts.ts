import type { CartBuild, CartLoad } from '@lifesim/bundled';
import type { Deck, Fixture } from './decks';
import { limb } from './plants';
import { box, cyl, shade, type PropPart } from './prop-parts';
import { wagonWheel } from './wheels';

// Carts and wagons, put together from what they are: on two wheels or four, open or under canvas, behind a horse, an ox
// or a pair, and with something on them.

interface Bed {
  y: number;
  half: number;
  back: number;
  front: number;
}
const [IRON, BURLAP, HAY, STRAW] = ['#3a3734', '#b59a6a', '#d8b252', '#c39a3e'];

/** What is on it, from the boards up. */
export function loadParts(load: CartLoad, bed: Bed): PropPart[] {
  const { y, half, back, front } = bed;
  const [mid, long, wide] = [(front + back) / 2, front - back, half * 2];
  const rows = Math.max(2, Math.floor(long / 0.62));
  const row = (i: number) => back + ((i + 0.5) / rows) * long;
  switch (load) {
    case 'hay':
      return [
        { ...box(0, y, mid, wide * 0.94, 0.46, long * 0.96, STRAW), top: [wide * 1.06, long * 1.02] },
        // Heaped as high as it holds, and roped down.
        { s: 'ball', x: 0, y: y - 0.1, z: mid, w: wide * 1.2, h: 1.16, d: long * 1.12, c: HAY },
        { s: 'ball', x: half * 0.16, y: y + 0.42, z: mid - long * 0.14, w: wide * 0.82, h: 0.74, d: long * 0.66, c: shade(HAY, 0.06) },
        ...[-0.2, 0.2].map((f): PropPart => ({ s: 'ball', x: 0, y: y - 0.12, z: mid + f * long, w: wide * 1.17, h: 1.2, d: 0.04, c: '#6b5432' })),
      ];
    case 'barrels':
      return Array.from({ length: rows }, (_, i) =>
        [-1, 1].flatMap((s) => {
          const [x, z] = [s * half * 0.48, row(i)];
          const size = Math.min(0.56, half * 0.88);
          return [
            cyl(x, y, z, size, 0.72, '#8b5e34', 0.94),
            cyl(x, y + 0.14, z, size * 1.04, 0.05, IRON),
            cyl(x, y + 0.52, z, size * 1.03, 0.05, IRON),
          ];
        }),
      ).flat();
    case 'sacks':
      return Array.from({ length: rows }, (_, i) => [
        ...[-1, 1].map((s): PropPart => ({
          s: 'ball',
          x: s * half * 0.46,
          y: y - 0.04,
          z: row(i),
          w: half * 0.98,
          h: 0.46,
          d: 0.62,
          c: shade(BURLAP, ((i + s) % 3) * 0.05),
        })),
        ...(i % 2
          ? []
          : [{ s: 'ball', x: (i % 4 ? 0.1 : -0.12) * half, y: y + 0.32, z: row(i) + 0.1, w: half * 1.05, h: 0.42, d: 0.6, c: BURLAP } as PropPart]),
      ]).flat();
    case 'logs':
      return [
        [-0.56, 0],
        [0, 0],
        [0.56, 0],
        [-0.28, 1],
        [0.28, 1],
      ].flatMap(([x, up], i) =>
        limb(x! * half, y + 0.17 + up! * 0.27, back - 0.12 + i * 0.03, 0, 0.02, long + 0.1, 0.32, i % 2 ? '#7a5638' : '#6b4a30', 0.94),
      );
    case 'crates':
      return Array.from({ length: rows }, (_, i) =>
        [-1, 1].flatMap((s) => {
          const high = 0.34 + ((i * 2 + s + 1) % 3) * 0.13;
          return [
            box(s * half * 0.48, y, row(i), half * 0.86, high, 0.54, '#a07a4a'),
            box(s * half * 0.48, y + high * 0.4, row(i), half * 0.89, 0.06, 0.57, '#7d5c36'),
          ];
        }),
      ).flat();
    case 'churns':
      return Array.from({ length: rows }, (_, i) =>
        [-1, 1].flatMap((s) => [
          cyl(s * half * 0.48, y, row(i), 0.4, 0.5, '#b9bdc0', 0.94),
          cyl(s * half * 0.48, y + 0.5, row(i), 0.36, 0.14, '#a4a9ad', 0.62),
          cyl(s * half * 0.48, y + 0.64, row(i), 0.27, 0.07, '#c9cdd0'),
        ]),
      ).flat();
  }
}

/** Canvas over hoops, open at both ends. */
function cover(c: string, y: number, half: number, back: number, front: number): PropPart[] {
  const [mid, long, dark] = [(front + back) / 2, front - back, shade(c, -0.12)];
  const wall = (s: number, x: number, up: number, h: number, into: number, colour: string): PropPart => ({ ...box(s * x, y + up, mid, 0.05, h, long, colour), lean: [-s * into, 0] }); // prettier-ignore
  return [
    ...[-1, 1].flatMap((s) => [wall(s, half, 0.3, 0.74, 0.1, dark), wall(s, half - 0.1, 1.04, 0.36, 0.32, c)]),
    box(0, y + 1.38, mid, (half - 0.42) * 2 + 0.06, 0.05, long, shade(c, 0.05)),
    // The hoops stand out at the ends.
    ...[back, front].flatMap((z) => [
      ...[-1, 1].map((s): PropPart => ({ ...box(s * (half - 0.01), y + 0.3, z, 0.07, 0.75, 0.06, '#7a5a38'), lean: [-s * 0.1, 0] })),
      box(0, y + 1.37, z, (half - 0.42) * 2 + 0.1, 0.08, 0.06, '#7a5a38'),
    ]),
  ];
}

const made = new Map<string, Deck>();
export const cartKey = (b: CartBuild): string => [b.wheels, b.team, b.pair ? 2 : 1, b.cover ?? '', b.load ?? '', b.wood].join(':');
export function cartDeck(build: CartBuild): Deck {
  const key = cartKey(build);
  const had = made.get(key);
  if (had) return had;
  const { wheels, team, wood, load } = build;
  const four = wheels === 4;
  const [half, back, front, y] = four ? [0.72, -1.8, 1.4, 0.72] : [0.7, -1.35, 0.8, 0.68];
  const [dark, light] = [shade(wood, -0.28), shade(wood, 0.12)];
  /** Behind the driver. */
  const bed: Bed = { y: y + 0.02, half: half - 0.08, back: back + 0.08, front: front - 0.72 };
  const helm = { x: 0, z: front - 0.36 };
  const up = 0.12;
  const mid = (back + front) / 2;
  const axles: [number, number][] = four ? [[front - 0.42, 0.8], [back + 0.62, 1.06]] : [[-0.32, 1.16]]; // prettier-ignore
  const rail = (s: number, h: number, c: string): PropPart => box(s * (half - 0.03), y + h, mid, 0.06, 0.1, front - back, c);
  const at = team === 'horse' ? 1.32 : 1.3;
  const bench: Fixture = {
    x: 0,
    z: helm.z,
    w: half * 1.8,
    d: 0.36,
    y: 0,
    h: 0.6,
    solid: true,
    parts: [
      box(0, y + up + 0.38, helm.z - 0.02, half * 2 + 0.04, 0.07, 0.38, light),
      ...[-1, 1].map((s) => box(s * (half - 0.1), y, helm.z - 0.02, 0.07, up + 0.38, 0.3, dark)),
    ],
  };
  const deck: Deck = {
    y,
    sides: [
      [back + 0.05, half],
      [front - 0.05, half],
    ],
    helm,
    helmSits: true,
    helmUp: up,
    seats: [{ x: 0, z: back + 0.5, yaw: Math.PI }],
    team: {
      body: team,
      pin: { y: four ? 0.62 : 0.72, z: front + 0.02 },
      ...(build.pair ? { by: 'pole' as const, at: [0.45, -0.45].map((x) => ({ x, z: at })) } : { by: 'shafts' as const, at: [{ x: 0, z: at }] }),
      ...(team === 'horse' ? { hands: { x: 0, y: y + up + 0.8, z: helm.z + 0.4 } } : {}),
    },
    hull: [
      box(0, y - 0.1, mid, half * 2, 0.11, front - back, wood),
      ...[-0.5, 0.5].map((x) => box(x * half, y - 0.22, mid, 0.1, 0.13, front - back + 0.06, dark)),
      ...axles.flatMap(([z, size]) => [
        box(0, size / 2 - 0.05, z, half * 2 + 0.2, 0.1, 0.1, dark),
        // What carries the bed on its axle.
        ...(size / 2 + 0.05 < y - 0.22 ? [box(0, size / 2 + 0.05, z, half * 1.3, y - 0.27 - size / 2, 0.16, dark)] : []),
        ...([-1, 1] as const).flatMap((s) => wagonWheel(s, half + 0.09, z, size, { wood: light })),
      ]),
      // Slatted sides, and boards across the ends.
      ...[-1, 1].flatMap((s) => [
        rail(s, 0.1, light),
        rail(s, 0.28, wood),
        ...Array.from({ length: four ? 5 : 4 }, (_, i, all = four ? 4 : 3) =>
          box(s * (half - 0.03), y, back + 0.06 + (i / all) * (front - back - 0.12), 0.08, 0.42, 0.07, dark),
        ),
      ]),
      box(0, y, back + 0.03, half * 2, 0.36, 0.05, wood),
      box(0, y, front - 0.02, half * 2, 0.26, 0.05, wood),
    ],
    fixtures: [
      bench,
      ...(load
        ? [
            {
              x: 0,
              z: (bed.front + bed.back) / 2,
              w: bed.half * 2,
              d: bed.front - bed.back,
              y: 0,
              h: 0.8,
              solid: true as const,
              parts: loadParts(load, bed),
            },
          ]
        : []),
      ...(build.cover
        ? [
            {
              x: 0,
              z: (bed.front + bed.back) / 2,
              w: half * 2,
              d: bed.front - bed.back,
              y: 0.3,
              h: 1.4,
              parts: cover(build.cover, y, half, bed.back - 0.02, bed.front + 0.1),
            },
          ]
        : []),
    ],
  };
  made.set(key, deck);
  return deck;
}
/** How high it stands, load and all. */
export const cartTop = (b: CartBuild): number => 0.72 + (b.cover ? 1.45 : b.load === 'hay' ? 1.1 : 0.9);
