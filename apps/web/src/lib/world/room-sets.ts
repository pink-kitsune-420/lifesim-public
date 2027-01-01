// Furniture the way people arrange it: in sets. A sofa looks at what there is to look at across a table, a bed has its
// nightstands beside it, chairs stand round a table. Every wish of a room is a list of sets from roomy to small, and the
// first that fits is taken; a large room gets more of them instead of the same few in its corners.

import type { FurnitureFitTag } from '@lifesim/bundled';
import type { ActivityStation } from './activity-stations';
import { CELL_D, cellRow, cellsIn } from './cells';
import type { PropKind } from './prop-parts';
import { floodFromDoors, insideBounds, makeAABB, overlaps2D, type RoomAABB2D, type RoomOccupancy, type RoomWallSide } from './room-slot-solver';

export type FurnShape =
  | PropKind
  | 'pallet-rack'
  | 'machine-bench'
  | 'court-bench'
  | 'judge-seat'
  | 'pump-unit'
  | 'detergent-shelf'
  | 'folding-table'
  | 'tool-cabinet'
  | 'tire-rack'
  | 'service-lift'
  | 'stall'
  | 'stage'
  | 'pew'
  | 'writing-table'
  | 'bottle-shelf'
  | 'board'
  | 'ring'
  | 'punch-bag'
  | 'display-table'
  | 'millstone';

export interface FurnStation {
  label: string;
  kind: ActivityStation['kind'];
  furnitureType: ActivityStation['furnitureType'];
  posture: ActivityStation['posture'];
}
/** One thing on its own, and the walls it likes best. */
export interface FurnSpec {
  id: string;
  shape: FurnShape;
  w: number;
  d: number;
  preferWalls?: readonly RoomWallSide[];
  station?: FurnStation;
  fits?: readonly FurnitureFitTag[];
}
/** A thing in its set: the wall is behind the set at -z, and whoever comes to it stands at +z. */
export interface SetPiece {
  id: string;
  shape: FurnShape;
  w: number;
  d: number;
  x: number;
  z: number;
  turns?: 0 | 1 | 2 | 3;
  station?: FurnStation;
  fits?: readonly FurnitureFitTag[];
  /** Locked away, where nobody has to get to it. */
  inside?: true;
}
export interface FurnitureSet {
  id: string;
  w: number;
  d: number;
  pieces: readonly SetPiece[];
  /** Against one of these walls, the best first, or free in the room. */
  at: readonly RoomWallSide[] | 'middle';
  /** In a corner rather than in the middle of the wall. */
  corner?: true;
  /** Floor to be left free before it. */
  front?: number;
  /** As many as there is room for, up to this. */
  upTo?: number;
  /** Between one and the next when there are several, across and deep. */
  gap?: readonly [number, number];
  rug?: { w: number; d: number; z: number };
}
/** A wish: the first of these that fits. */
export type Wish = readonly FurnitureSet[];

export interface RoomNeeds {
  kind: string;
  w: number;
  d: number;
  tags: readonly string[];
  category: string;
  archetype: string;
  placeKind: string;
  storeys: number;
  /** What the other rooms on the same floor are. */
  others: readonly string[];
  /** The only room of a home. */
  alone: boolean;
  /** Showers and lamps by the switch. */
  electric: boolean;
  /** What is looked at is a fire with a chimney, which stands at the back. */
  hearth: boolean;
  /** The building stands the other way round: its front is furthest from you. */
  turned?: boolean;
  /** Multi-species furniture fit tags normally stocked by this venue (omitted for `'standard'`). */
  acceptedFits?: readonly FurnitureFitTag[];
  /** Inclusive venues automatically stock multi-fit seating, standing desks, and resting spots. */
  inclusive?: boolean;
}

const piece = (id: string, shape: FurnShape, w: number, d: number, x = 0, z = 0, turns: SetPiece['turns'] = 0, station?: FurnStation): SetPiece => ({
  id,
  shape,
  w,
  d,
  x,
  z,
  ...(turns ? { turns } : {}),
  ...(station ? { station } : {}),
});
const single = (
  id: string,
  shape: FurnShape,
  w: number,
  d: number,
  at: FurnitureSet['at'],
  more: Partial<FurnitureSet> = {},
  station?: FurnStation,
): FurnitureSet => ({
  id,
  w,
  d,
  at,
  pieces: [piece(id, shape, w, d, 0, 0, 0, station)],
  ...more,
});

const SIDES = ['left', 'right', 'back'] as const;
const BACK = ['back', 'left', 'right'] as const;
const ANY = ['back', 'left', 'right', 'front'] as const;

const SLEEP: FurnStation = { label: 'Sleep / Rest', kind: 'sleep', furnitureType: 'bed', posture: 'lie' };
const DESK: FurnStation = { label: 'Desk', kind: 'course', furnitureType: 'desk', posture: 'sit' };
const COUNTER: FurnStation = { label: 'Counter', kind: 'shop', furnitureType: 'counter', posture: 'stand' };
const STOVE: FurnStation = { label: 'Stove', kind: 'cooking', furnitureType: 'stove', posture: 'stand' };
const DISHES: FurnStation = { label: 'Sink', kind: 'dishwash', furnitureType: 'sink', posture: 'stand' };
const WASH: FurnStation = { label: 'Bathroom Sink', kind: 'grooming', furnitureType: 'sink', posture: 'stand' };
const SHOWER: FurnStation = { label: 'Shower / Wash up', kind: 'wash', furnitureType: 'sink', posture: 'stand' };
const TOILET: FurnStation = { label: 'Use Toilet', kind: 'toilet', furnitureType: 'sink', posture: 'sit' };
const WARDROBE: FurnStation = { label: 'Wardrobe & Closet', kind: 'wardrobe', furnitureType: 'console', posture: 'stand' };
const LAUNDRY: FurnStation = { label: 'Laundry & Folding', kind: 'laundry', furnitureType: 'console', posture: 'stand' };

const CHAIR = 0.46;
/** Chairs along both long sides of a table, `each` to a side, and at its ends if there is more than one pair. */
function seated(id: string, w: number, d: number, each: number, ends = false, shape: FurnShape = 'long-table'): FurnitureSet {
  const reach = CHAIR / 2 + 0.05;
  const pieces = [piece(id, shape, w, d)];
  for (let i = 0; i < each; i++) {
    const x = ((i + 0.5) / each - 0.5) * w;
    pieces.push(
      piece(`${id}-chair-n${i}`, 'chair', CHAIR, CHAIR, x, -d / 2 - reach),
      piece(`${id}-chair-s${i}`, 'chair', CHAIR, CHAIR, x, d / 2 + reach, 2),
    );
  }
  if (ends)
    pieces.push(
      piece(`${id}-chair-w`, 'chair', CHAIR, CHAIR, -w / 2 - reach, 0, 1),
      piece(`${id}-chair-e`, 'chair', CHAIR, CHAIR, w / 2 + reach, 0, 3),
    );
  return { id, w: w + (ends ? 2 * (reach + CHAIR / 2) : 0), d: d + 2 * (reach + CHAIR / 2), pieces, at: 'middle' };
}
const smallTable = (id: string): FurnitureSet => {
  const reach = 0.45 + CHAIR / 2 + 0.05;
  return {
    id,
    w: 2 * (reach + CHAIR / 2),
    d: 0.9,
    at: 'middle',
    pieces: [
      piece(id, 'table', 0.9, 0.9),
      piece(`${id}-chair-w`, 'chair', CHAIR, CHAIR, -reach, 0, 1),
      piece(`${id}-chair-e`, 'chair', CHAIR, CHAIR, reach, 0, 3),
    ],
  };
};

/** Seats round a screen or a fire, a rug under them. */
function lounge({ hearth }: RoomNeeds): Wish {
  const at = hearth ? BACK : SIDES;
  const set = (w: number, d: number, sofa: number, extra: SetPiece[]): FurnitureSet => ({
    id: 'lounge',
    w,
    d,
    at,
    rug: { w: Math.min(w, sofa + 0.5), d: d - 1.5, z: 0.1 },
    pieces: [
      piece('tv', 'tv', 1.4, 0.46, 0, -d / 2 + 0.23),
      piece('coffee-table', 'coffee-table', 1.1, 0.6, 0, d / 2 - 1.75),
      piece('sofa', 'sofa', sofa, 0.9, 0, d / 2 - 0.45, 2),
      ...extra,
    ],
  });
  return [
    set(3.8, 3.5, 2.2, [
      piece('armchair', 'armchair', 0.9, 0.85, -1.47, 0, 1),
      piece('armchair-b', 'armchair', 0.9, 0.85, 1.47, 0, 3),
      piece('lamp', 'floor-lamp', 0.4, 0.4, 1.5, 1.4),
    ]),
    set(3.2, 3.3, 2.0, [piece('armchair', 'armchair', 0.85, 0.82, -1.17, -0.05, 1), piece('lamp', 'floor-lamp', 0.4, 0.4, 1.35, 1.3)]),
    set(1.8, 3, 1.8, []),
    {
      id: 'lounge',
      w: 1.7,
      d: 1.65,
      at: BACK,
      front: 0.6,
      pieces: [piece('sofa', 'sofa', 1.7, 0.85, 0, -0.4), piece('coffee-table', 'coffee-table', 0.9, 0.5, 0, 0.57)],
    },
    single('sofa', 'sofa', 1.6, 0.8, BACK, { front: 0.6 }),
  ];
}
const nook = (shelf: string): Wish => [
  {
    id: 'nook',
    w: 2.5,
    d: 1.5,
    at: BACK,
    corner: true,
    front: 0.5,
    pieces: [
      piece(shelf, 'bookcase', 1.2, 0.42, -0.65, -0.54),
      piece('reading-chair', 'armchair', 0.82, 0.82, 0.41, -0.1),
      piece('reading-lamp', 'floor-lamp', 0.4, 0.4, 1.05, 0.05),
    ],
  },
  single(shelf, 'bookcase', 1.1, 0.42, BACK, { corner: true, front: 0.5 }),
];
const bed: Wish = [
  {
    id: 'bed',
    w: 2.8,
    d: 2.1,
    at: BACK,
    front: 0.7,
    rug: { w: 2.6, d: 1.5, z: 0.65 },
    pieces: [
      piece('bed', 'bed', 1.65, 2.1, 0, 0, 0, SLEEP),
      piece('nightstand', 'nightstand', 0.48, 0.42, -1.12, -0.84),
      piece('nightstand-b', 'nightstand', 0.48, 0.42, 1.12, -0.84),
    ],
  },
  {
    id: 'bed',
    w: 2.1,
    d: 2.05,
    at: BACK,
    front: 0.55,
    pieces: [piece('bed', 'bed', 1.45, 2.05, 0.3, 0, 0, SLEEP), piece('nightstand', 'nightstand', 0.46, 0.42, -0.72, -0.81)],
  },
  single('bed', 'bed', 1.35, 2, ANY, { corner: true, front: 0.45 }, SLEEP),
  single('bed', 'bed', 0.95, 1.95, ANY, { corner: true, front: 0.4 }, SLEEP),
];
const writing = (id: string, at: FurnitureSet['at'], station?: FurnStation, w = 1.35, shape: FurnShape = 'desk'): FurnitureSet => ({
  id,
  w,
  d: 1.25,
  at,
  pieces: [piece(id, shape, w, 0.65, 0, -0.3, 0, station), piece(`${id}-chair`, 'chair', CHAIR, CHAIR, -0.1, 0.36, 2)],
});

const plant = (id = 'plant'): Wish => [
  single(id, 'plant', 0.52, 0.52, id === 'plant' ? ['back', 'left', 'right', 'front'] : ['right', 'front', 'left', 'back'], { corner: true }),
];

/** Worktop from end to end: cold things at one side, the fire at the other. */
function kitchenRun(): Wish {
  const run = (list: readonly (readonly [string, FurnShape, number, FurnStation?])[]): FurnitureSet => {
    const w = list.reduce((sum, [, , wide]) => sum + wide, 0);
    let x = -w / 2;
    return {
      id: 'kitchen',
      w,
      d: 0.66,
      at: BACK,
      front: 0.8,
      pieces: list.map(([id, shape, wide, station]) => {
        x += wide;
        return piece(id, shape, wide - 0.01, 0.65, x - wide / 2, 0, 0, station);
      }),
    };
  };
  const fridge = ['fridge', 'fridge', 0.78] as const;
  const unit = ['unit', 'kitchen-unit', 1.1] as const;
  const more = ['unit-2', 'kitchen-unit', 0.8] as const;
  const sink = ['sink', 'sink', 0.8, DISHES] as const;
  const stove = ['stove', 'stove', 0.8, STOVE] as const;
  return [
    [fridge, unit, sink, more, stove],
    [stove, unit, sink, more, fridge],
    [fridge, sink, unit, stove],
    [stove, unit, sink, fridge],
    [sink, unit, stove],
    [sink, stove],
    [stove, sink],
  ].map(run);
}
const dining = (area: number): Wish => [
  ...(area > 34 ? [seated('dining-table', 2.4, 1, 3, true)] : []),
  ...(area > 17 ? [seated('dining-table', 1.6, 0.9, 2)] : []),
  seated('dining-table', 0.95, 0.8, 1),
  smallTable('dining-table'),
];

/** Somebody serves behind it, with what is served on the wall. */
function bar(shape: FurnShape, w: number, stools: boolean): FurnitureSet {
  const back = shape === 'shop-counter' ? 'cabinet' : 'bottle-shelf';
  const d = stools ? 2.65 : 2.1;
  const front = -d / 2 + 1.75;
  const n = Math.floor(w / 0.8);
  return {
    id: 'counter',
    w,
    d,
    at: ['back', 'left', 'right'],
    front: 0.7,
    pieces: [
      ...(w > 2.4
        ? [piece('shelf', back, w / 2 - 0.15, 0.4, -w / 4, -d / 2 + 0.2), piece('shelf-2', back, w / 2 - 0.15, 0.4, w / 4, -d / 2 + 0.2)]
        : [piece('shelf', back, Math.min(1.4, w), 0.4, 0, -d / 2 + 0.2)]),
      // Open at one end, to get behind it.
      piece('counter', shape, w - 0.8, 0.7, 0.4, front, 0, COUNTER),
      ...(stools
        ? Array.from({ length: n - 1 }, (_, i) =>
            piece(`stool-${i}`, 'stool', 0.36, 0.36, 0.4 + ((i + 0.5) / (n - 1) - 0.5) * (w - 0.9), front + 0.6),
          )
        : []),
    ],
  };
}
const rows = (id: string, w: number, upTo: number, across = 1.3, deep = 0.55): Wish => [
  { id, w, d: 0.62, at: 'middle', pieces: [piece(id, 'pew', w, 0.6, 0, 0, 2)], upTo, gap: [across, deep] },
];

/** Walked over or pushed aside. */
const soft = new Set<FurnShape>(['chair', 'stool', 'mat', 'ring']);
/** Lies on the floor and is stepped on. */
export const flat = (shape: FurnShape) => shape === 'mat' || shape === 'ring';
/** Nobody has to get right up to these. */
const idle = new Set<FurnShape>(['cell-bars', 'cell-gate', 'cell-wall', 'plant', 'floor-lamp', 'crates']);
const lone = new Set<FurnShape>([
  'plant',
  'floor-lamp',
  'crates',
  'wardrobe',
  'bookcase',
  'fridge',
  'shower',
  'bath',
  'cabinet',
  'pallet-rack',
  'tire-rack',
  'tool-cabinet',
]);
const reach = new Set<FurnShape>(['stove', 'sink', 'fridge', 'bed', 'desk', 'sofa', 'armchair', 'tv', 'toilet', 'shower', 'bath', 'washer', 'dryer', 'kitchen-unit', 'bar-counter', 'cafe-counter', 'shop-counter', 'wardrobe', 'bookcase']); // prettier-ignore

/** Things that belong to no set, each at the wall it likes. */
export const lonely = (specs: readonly FurnSpec[]): Wish[] =>
  specs.map((s) => {
    const at = [...(s.preferWalls ?? ANY)].sort((a, b) => Number(a === 'front') - Number(b === 'front'));
    const more: Partial<FurnitureSet> = { ...(lone.has(s.shape) ? { corner: true as const } : {}), ...(reach.has(s.shape) ? { front: 0.55 } : {}) };
    return [single(s.id, s.shape, s.w, s.d, at, more, s.station)];
  });

/** What a room is for, whatever it is called. */
function useOf({ kind, placeKind, archetype, category }: RoomNeeds): string {
  if (archetype === 'vaulted-chapel' && ['chapel', 'hall', 'loft', 'nave'].includes(kind)) return 'chapel';
  if (kind === 'counter')
    return ['cafe', 'takeaway', 'bakery'].includes(placeKind) ? 'cafe' : ['pub', 'bar', 'tavern'].includes(placeKind) ? 'bar' : 'store';
  if (kind === 'shop' && placeKind.includes('clothes')) return 'showroom';
  if (placeKind === 'mill') return 'mill';
  if (category === 'home' && ['cottage', 'parlour', 'common'].includes(kind)) return 'living';
  return (
    (
      {
        cottage: 'living',
        aisles: 'store',
        shop: 'store',
        market: 'store',
        appliances: 'showroom',
        stacks: 'library',
        cardio: 'gym',
        weights: 'gym',
        studio: 'gym',
        mats: 'dojo',
      } as Record<string, string>
    )[kind] ?? kind
  );
}

/** What a room of this kind and size is furnished with, or null where it is a list of single things. */
export function wishesFor(r: RoomNeeds): Wish[] | null {
  const base = baseWishesFor(r);
  if (!base) return null;
  const fits = r.acceptedFits;
  if (!r.inclusive && (!fits || !fits.some((t) => t === 'quadruped' || t === 'serpentine' || t === 'winged' || t === 'aquatic'))) {
    return base;
  }
  const has = (tag: FurnitureFitTag) => (fits?.length ? fits.includes(tag) : !!r.inclusive);
  const k = useOf(r);
  const extras: Wish[] = [];
  const social = ['living', 'hall', 'lounge', 'cafe', 'bar', 'common', 'parlour', 'cottage'].includes(k);
  const sleeping = ['bedroom', 'suite'].includes(k);
  const working = ['study', 'office', 'library'].includes(k);
  const wet = ['bathroom', 'spa'].includes(k);
  if (social || sleeping) {
    if (has('quadruped')) {
      extras.push([single('resting-stall', 'resting-stall', 2.0, 1.35, BACK, { corner: true, front: 0.7 }, SLEEP)]);
    }
    if (has('serpentine')) {
      extras.push([single('coil-cushion', 'coil-cushion', 1.25, 1.25, ANY, { corner: true, front: 0.5 }, SLEEP)]);
    }
  }
  if (social) {
    if (has('tailed') || has('winged') || has('aquatic')) {
      extras.push([single('backless-bench', 'backless-bench', 1.6, 0.56, BACK, { front: 0.55 })]);
    }
    if (has('winged')) {
      extras.push([single('wide-perch', 'wide-perch', 1.3, 0.68, BACK, { corner: true, front: 0.5 })]);
    }
  }
  if (working && (r.inclusive || has('quadruped'))) {
    extras.push([single('standing-desk', 'standing-desk', 1.15, 0.62, BACK, { front: 0.6 }, DESK)]);
  }
  if ((wet && has('aquatic')) || ((social || sleeping) && !r.inclusive && has('aquatic'))) {
    extras.push([single('water-basin', 'water-basin', 1.8, 1.3, BACK, { corner: true, front: 0.6 }, WASH)]);
  }
  return extras.length ? [...extras, ...base] : base;
}

function baseWishesFor(r: RoomNeeds): Wish[] | null {
  const { w, d, category } = r;
  const k = useOf(r);
  const area = w * d;
  const many = (per: number, most: number) => Math.max(1, Math.min(most, Math.floor(area / per)));
  if (r.tags.includes('depot') || r.tags.includes('transit')) return null;
  /** Served in the next room. */
  const served = r.kind !== 'counter' && (r.others.includes('counter') || r.others.includes('bar'));
  if (k === 'mill')
    return [
      [
        single('millstone', 'millstone', 1.9, 1.9, 'middle'),
        single('millstone', 'millstone', 1.4, 1.4, 'middle'),
        single('millstone', 'millstone', 1.4, 1.4, ANY),
      ],
      [single('crates', 'crates', 1, 0.8, ANY, { corner: true, upTo: 3 }), single('crates', 'crates', 0.7, 0.6, ANY, { corner: true, upTo: 3 })],
      [single('barrels', 'barrels', 1, 0.65, ANY, { corner: true })],
    ];
  if (r.kind === 'appliances')
    return [
      ...(['washer', 'fridge', 'stove'] as const).map((shape): Wish => [
        single(shape, shape, 0.8, 0.7, ['back', 'right', 'left'], { front: 0.8, upTo: many(16, 4) }, shape === 'washer' ? LAUNDRY : undefined),
      ]),
      [single('display', 'display-table', 1.7, 0.85, 'middle', { upTo: many(20, 3), gap: [1.3, 1.2] })],
      plant(),
    ];
  if (r.archetype === 'castle-keep' && k === 'hall')
    return [
      [
        {
          id: 'high-seat',
          w: 4.4,
          d: 1.2,
          at: ['back'],
          front: 1.6,
          pieces: [
            piece('high-seat', 'armchair', 1.3, 1),
            piece('candles', 'floor-lamp', 0.4, 0.4, -1.6),
            piece('candles-2', 'floor-lamp', 0.4, 0.4, 1.6),
          ],
        },
      ],
      [
        { ...seated('table', 5.4, 1.1, 7), upTo: many(60, 8), gap: [2, 1.6] },
        { ...seated('table', 2.6, 0.95, 3), upTo: many(26, 6), gap: [1.3, 1.2] },
      ],
      [single('hearth', 'tv', 2, 0.7, SIDES, { front: 1, upTo: 2 })],
      [single('shelf', 'cabinet', 1.6, 0.45, ['back', 'left', 'right'], { corner: true, front: 0.5, upTo: 4 })],
    ];
  if (category === 'industry' && k !== 'warehouse' && (k === 'workshop' || r.tags.includes('industry')))
    return [
      [single('rack', 'pallet-rack', 2.4, 0.85, ['back', 'left', 'right'], { corner: true, front: 1, upTo: many(28, 8) })],
      [single('bench', 'machine-bench', 2.2, 0.95, 'middle', { upTo: many(34, 9), gap: [1.8, 1.7] })],
      [single('crates', 'crates', 1.1, 0.9, ['right', 'left', 'back', 'front'], { corner: true, upTo: many(50, 4) })],
    ];
  if (category === 'workshop' && k === 'workshop')
    return [
      [
        single('service-lift', 'service-lift', 2.9, 2, 'middle', { upTo: many(42, 3), gap: [1.6, 1.6] }),
        single('service-lift', 'service-lift', 2, 1.35, 'middle'),
        single('service-lift', 'service-lift', 2, 1.35, ['back', 'left']),
      ],
      [single('bench', 'machine-bench', 1.95, 0.85, ['back', 'left', 'right'], { front: 0.7, upTo: many(45, 3) })],
      [single('tool-cab', 'tool-cabinet', 1.15, 0.56, SIDES, { front: 0.6 })],
      [single('tire-rack', 'tire-rack', 1.6, 0.6, ['right', 'left', 'back'], { corner: true })],
      [single('crates', 'crates', 0.9, 0.7, ['left', 'right', 'front'], { corner: true })],
    ];
  if (category === 'barn' && k === 'stable')
    return [
      [
        single('stall', 'stall', 2.8, 2.8, ['back', 'left', 'right'], { corner: true, front: 1.1, upTo: many(16, 10) }),
        single('stall', 'stall', 2, 1.8, ['back', 'left', 'right'], { corner: true, front: 0.8, upTo: 4 }),
        single('stall', 'crates', 1.35, 0.95, ['back', 'left', 'right'], { corner: true }),
      ],
      [single('hay', 'crates', 1.35, 0.95, ['right', 'left', 'front'], { corner: true, upTo: many(60, 3) })],
    ];
  // Where whoever comes in signs a book, hands over their pockets, and sits across a table from somebody.
  if (r.tags.includes('guardroom'))
    return [
      [writing('front-desk', ['back', 'left', 'right'], DESK, 1.8, 'writing-table'), writing('front-desk', ['back', 'left', 'right'], DESK, 1.35)],
      [{ ...smallTable('visiting'), upTo: many(24, 3), gap: [0.9, 1.1] }],
      [single('lockers', 'wardrobe', 1.2, 0.55, ['back', 'right', 'left'], { corner: true, front: 0.7, upTo: 2 })],
      [single('bench', 'bench', 1.6, 0.46, SIDES, { front: 0.6 })],
      [single('records', 'bookcase', 1.2, 0.4, SIDES, { corner: true, front: 0.5 })],
    ];
  if (category === 'courthouse' && k === 'hall')
    return [
      [
        {
          id: 'judge',
          w: 5.2,
          d: 4.7,
          at: ['back'],
          pieces: [
            piece('judge-chair', 'judge-seat', 1.2, 0.9, 0, -1.9),
            piece('judge-bench', 'court-bench', 3.4, 0.9, 0, -0.95),
            // Two to a table, facing the bench.
            piece('defence', 'writing-table', 1.9, 0.75, -1.5, 1.2, 2),
            piece('defence-chair', 'chair', CHAIR, CHAIR, -1.95, 1.9, 2),
            piece('defence-chair-b', 'chair', CHAIR, CHAIR, -1.05, 1.9, 2),
            piece('prosecution', 'writing-table', 1.9, 0.75, 1.5, 1.2, 2),
            piece('prosecution-chair', 'chair', CHAIR, CHAIR, 1.05, 1.9, 2),
            piece('prosecution-chair-b', 'chair', CHAIR, CHAIR, 1.95, 1.9, 2),
          ],
        },
        {
          id: 'judge',
          w: 2.6,
          d: 1.8,
          at: ['back'],
          front: 0.8,
          pieces: [piece('judge-chair', 'judge-seat', 1, 0.5, 0, -0.62), piece('judge-bench', 'court-bench', 2.6, 0.85, 0, 0.4)],
        },
        single('judge-bench', 'court-bench', 2.2, 0.85, ['back', 'left', 'right'], { front: 0.7 }),
      ],
      area > 200 ? rows('pew', 4.6, 14, 1.8) : area > 90 ? rows('pew', 3.2, 10) : rows('pew', 1.9, 6, 1.1),
      [single('records', 'bookcase', 1.4, 0.42, SIDES, { corner: true, front: 0.5, upTo: many(80, 3) })],
    ];
  if (r.kind === 'dungeon' || (category === 'courthouse' && (k === 'cellar' || r.tags.includes('cells')))) {
    // In a row along the wall furthest from you, so that whoever is in there is seen through the bars. Only a room that was
    // not built for it has something else behind them than a bare wall.
    const makeshift = r.kind === 'dungeon';
    const far = r.turned ? 'front' : 'back';
    const near = r.turned ? 'back' : 'front';
    // As far as sets keep off the walls, and a hair.
    const whole = w - 0.25;
    const row = (wide: number, n: number, at: readonly RoomWallSide[]): FurnitureSet => ({
      id: 'cell',
      w: wide,
      d: CELL_D,
      at,
      corner: true,
      front: 0.8,
      pieces: cellRow(wide, n, makeshift),
    });
    return [
      [
        row(whole, cellsIn(whole), [far]),
        ...[2.7, 2.05].flatMap((wide) => [row(wide, 1, [far]), row(wide, 1, BACK)]),
        single('cell-1', 'cell-bars', Math.min(1.7, w - 1.4), 0.3, ['back', 'right'], { corner: true }),
      ],
      // Whoever has the keys sits where they see them all, by the cupboard with everybody's things.
      ...(w > 4.4 && d > 6 && !makeshift
        ? [
            [writing('guard-desk', [near, 'right', 'left'], DESK, 1.5, 'writing-table')],
            [single('kept', 'wardrobe', 1.2, 0.55, ['right', near], { corner: true, front: 0.7 })],
          ]
        : []),
      ...(d > 6 && !makeshift ? [[single('cell-bench', 'bench', 1.5, 0.42, [near, 'left', 'right'], { front: 0.5 })]] : []),
    ];
  }
  if (r.archetype === 'casino-theatre' && k === 'hall' && d > 9 && area > 60) {
    const wide = Math.min(w - 3, 14);
    return [[single('stage', 'stage', wide, Math.min(4.5, d * 0.26), ['back'], { front: 1.4 })], rows('row', w > 22 ? 6.4 : 4.2, 40, 1.5, 0.5)];
  }
  if (k === 'chapel' && area < 30) return [[single('candles', 'floor-lamp', 0.4, 0.4, SIDES, { corner: true, upTo: 2 })]];
  if (k === 'chapel' && r.kind === 'loft') return [rows('pew', Math.min(3.6, (w - 3.2) / 2), 6, 1.5)];
  if (k === 'chapel')
    return [
      [
        {
          id: 'altar',
          w: 3.6,
          d: 0.9,
          at: ['back'],
          front: 1.4,
          pieces: [
            piece('altar', 'long-table', 2.2, 0.85),
            piece('candles', 'floor-lamp', 0.4, 0.4, -1.5),
            piece('candles-2', 'floor-lamp', 0.4, 0.4, 1.5),
          ],
        },
        single('altar', 'long-table', 1.8, 0.8, ['back']),
      ],
      rows('pew', Math.min(4, (w - 3.2) / 2), 14, 1.5),
    ];
  if (k === 'gym') {
    const run: Wish = [single('treadmill-1', 'treadmill', 0.85, 1.6, ['back', 'left', 'right'], { front: 0.9, upTo: many(9, 8) })];
    const lift: Wish = [single('weights', 'weights', 1.5, 0.6, ['back', 'left', 'right'], { front: 1.2, upTo: many(16, 4) })];
    const benches: Wish = [single('bench', 'bench', 1.3, 0.48, 'middle', { upTo: many(14, 6), gap: [1.4, 1.4] })];
    const mats: Wish = [single('mat', 'mat', 0.75, 1.8, 'middle', { upTo: many(6, 12), gap: [0.8, 0.9] })];
    if (r.kind === 'cardio') return [run, plant()];
    if (r.kind === 'weights') return [lift, benches];
    if (r.kind === 'studio') return [mats, plant()];
    return [run, lift, benches];
  }
  if (r.kind === 'ring')
    return [
      [single('ring', 'ring', 5, 5, 'middle'), single('ring', 'ring', 3.6, 3.6, 'middle'), single('ring', 'ring', 2.8, 2.8, 'middle')],
      [single('bench', 'bench', 1.6, 0.48, SIDES, { front: 0.5, upTo: 2 })],
      [single('bag', 'punch-bag', 0.8, 0.8, ANY, { front: 0.5, upTo: many(9, 4) })],
    ];
  if (k === 'dojo')
    return [
      [single('weapon-rack', 'bookcase', 1.2, 0.42, BACK, { front: 0.6 })],
      [single('mat', 'mat', 1.8, 1.8, 'middle', { upTo: many(9, 9), gap: [0.05, 0.05] })],
      [single('bench', 'bench', 1.5, 0.48, SIDES, { front: 0.5, upTo: 2 })],
    ];
  if (k === 'locker')
    return [
      [single('locker', 'locker', 1.5, 0.5, ['back', 'left', 'right'], { front: 0.9, upTo: many(6, 6) })],
      [single('bench', 'bench', 1.5, 0.48, 'middle', { upTo: many(12, 3), gap: [0.9, 1.3] })],
    ];
  if (k === 'classroom')
    return [
      [
        {
          id: 'teacher',
          w: 3,
          d: 1.9,
          at: ['back'],
          front: 0.8,
          pieces: [
            piece('board', 'board', 2.8, 0.16, 0, -0.85),
            piece('teacher-chair', 'chair', CHAIR, CHAIR, 0.6, -0.15),
            piece('desk', 'writing-table', 1.5, 0.65, 0.6, 0.5, 2, DESK),
          ],
        },
        single('board', 'board', 2, 0.16, ['back', 'left']),
      ],
      [
        {
          id: 'pupil',
          w: 1.3,
          d: 1.1,
          at: 'middle',
          upTo: many(5, 20),
          gap: [0.75, 0.6],
          pieces: [piece('pupil', 'writing-table', 1.25, 0.5, 0, -0.3, 2), piece('pupil-chair', 'chair', 0.42, 0.42, 0, 0.3, 2)],
        },
      ],
      [single('shelf', 'bookcase', 1.3, 0.42, SIDES, { corner: true, front: 0.5, upTo: 2 })],
    ];
  if (k === 'clinic-waiting')
    return [
      [bar('shop-counter', 2.6, false), single('counter', 'shop-counter', 1.6, 0.62, BACK, { front: 0.6 }, COUNTER)],
      [
        single('waiting-bench', 'bench', 1.7, 0.5, 'middle', { upTo: many(9, 6), gap: [0.9, 1.1] }),
        single('waiting-bench', 'bench', 1.4, 0.48, ANY, { front: 0.5 }),
      ],
      plant(),
      plant('plant-2'),
    ];
  if (k === 'bank')
    return [
      [{ ...bar('shop-counter', Math.min(6, w - 2), false), id: 'counter' }, bar('shop-counter', 2.4, false)],
      [{ ...writing('desk', 'middle', DESK, 1.4), upTo: many(24, 3), gap: [1.4, 1.2] }],
      [single('waiting-bench', 'bench', 1.6, 0.5, SIDES, { front: 0.5, upTo: 2 })],
      plant(),
      plant('plant-2'),
    ];
  if (k === 'patio') return [[{ ...smallTable('table'), upTo: many(7, 8), gap: [0.9, 1.1] }, smallTable('table')], plant(), plant('plant-2')];
  if (k === 'games')
    return [
      [
        { ...seated('game-table', 1.3, 0.85, 1, false, 'game-table'), upTo: many(16, 3), gap: [1.3, 1.2] },
        single('game-table', 'game-table', 1.3, 0.85, 'middle'),
      ],
      [{ ...smallTable('table'), upTo: 2, gap: [1, 1] }],
      [single('bench', 'bench', 1.6, 0.5, SIDES, { front: 0.5, upTo: 2 })],
    ];
  if (k === 'cellar' || k === 'loft')
    return [
      [single('barrels', 'barrels', 1.4, 0.8, ['back', 'left', 'right'], { corner: true, front: 0.7, upTo: many(8, 5) })],
      [single('crates', 'crates', 1, 0.8, ['right', 'left', 'back', 'front'], { corner: true, upTo: many(12, 4) })],
    ];
  if (k === 'smithy')
    return [
      [
        {
          id: 'forge',
          w: 2.4,
          d: 2.6,
          at: BACK,
          front: 0.7,
          pieces: [piece('forge', 'forge', 1.9, 1.1, 0, -0.75), piece('anvil', 'anvil', 0.8, 0.45, 0, 0.95)],
        },
        single('forge', 'forge', 1.5, 1, BACK, { front: 0.7 }),
      ],
      [single('bench', 'machine-bench', 1.8, 0.8, SIDES, { front: 0.7, upTo: 2 })],
      [single('barrels', 'barrels', 1.2, 0.75, SIDES, { corner: true })],
      [single('crates', 'crates', 0.95, 0.75, ['right', 'left', 'front'], { corner: true })],
    ];
  if (k === 'fitting')
    return [
      [single('clothes-rack', 'clothes-rack', 1.4, 0.5, SIDES, { front: 0.6, upTo: many(8, 3) })],
      [single('fitting-bench', 'bench', 1.2, 0.48, BACK, { front: 0.6 })],
      plant(),
    ];
  if (k === 'showroom') {
    const clothes = r.placeKind.includes('clothes');
    const furniture = r.placeKind.includes('furniture');
    return [
      ...(served ? [] : [[bar('shop-counter', 2.4, false), single('counter', 'shop-counter', 1.6, 0.65, BACK, { front: 0.6 }, COUNTER)]]),
      ...(furniture ? [lounge(r), bed, [seated('table', 1.6, 0.9, 2)]] : []),
      [single('shelf-wall', clothes ? 'clothes-rack' : 'goods-shelf', 1.6, 0.5, SIDES, { front: 0.8, upTo: many(12, 5), corner: true })],
      ...(furniture
        ? []
        : [
            [
              single('display', clothes ? 'clothes-rack' : 'display-table', 1.7, clothes ? 0.5 : 0.85, 'middle', {
                upTo: many(13, 6),
                gap: [1.3, 1.2],
              }),
            ],
          ]),
      plant(),
    ];
  }
  if (k === 'warehouse')
    return [
      [single('rack', 'pallet-rack', 2.4, 0.9, 'middle', { upTo: many(17, 15), gap: [0.1, 2.2] })],
      [single('crates', 'crates', 1.1, 0.9, ['right', 'left', 'back', 'front'], { corner: true, upTo: many(50, 5) })],
    ];
  if (k === 'forecourt' || k === 'courtyard')
    return [[single('bench', 'bench', 1.6, 0.5, SIDES, { front: 0.5, upTo: 2 })], plant(), plant('plant-2')];
  if (k === 'laundry' || r.placeKind === 'laundrette' || k === 'clinic' || k === 'clinic-exam' || k === 'medbay' || r.placeKind === 'pharmacy') return null; // prettier-ignore
  if (category === 'sanitation' && k === 'workshop')
    return [
      [
        single('pump', 'pump-unit', 1.6, 1.15, 'middle', { upTo: many(22, 6), gap: [1.4, 1.3] }),
        single('pump', 'pump-unit', 1.45, 1.05, BACK, { front: 0.6 }),
      ],
      [single('crates', 'crates', 0.9, 0.7, ['right', 'left', 'back'], { corner: true })],
      [single('tool-cab', 'tool-cabinet', 1.15, 0.56, SIDES, { front: 0.5 })],
    ];
  if (k === 'bedroom' || k === 'suite')
    return [
      bed,
      [
        single('wardrobe', 'wardrobe', 1.6, 0.6, ['left', 'right', 'back'], { corner: true, front: 0.7 }, WARDROBE),
        single('wardrobe', 'wardrobe', 1.05, 0.55, ['left', 'right', 'back', 'front'], { corner: true, front: 0.5 }, WARDROBE),
      ],
      [writing('desk', ['right', 'left', 'back'], DESK), single('desk', 'desk', 1.05, 0.56, ANY, { front: 0.5 }, DESK)],
      ...(area > 22 ? [nook('bookcase')] : []),
      plant(),
    ];
  if (k === 'kitchen')
    return [kitchenRun(), dining(area), ...(area > 24 ? [[single('dresser', 'bookcase', 1.4, 0.42, SIDES, { front: 0.6 })]] : []), plant()];
  if (k === 'bathroom' || k === 'spa')
    return [
      [
        single(
          'bath',
          r.electric ? 'shower' : 'bath',
          r.electric ? 1 : 1.6,
          r.electric ? 0.95 : 0.78,
          ['back', 'left', 'right'],
          { corner: true, front: 0.55 },
          SHOWER,
        ),
        single('bath', r.electric ? 'shower' : 'bath', 1.05, 0.78, ANY, { corner: true, front: 0.4 }, SHOWER),
      ],
      [single('toilet', 'toilet', 0.52, 0.68, ['right', 'back', 'left'], { corner: true, front: 0.5 }, TOILET)],
      [single('sink', 'sink', 0.75, 0.52, ['back', 'right', 'left'], { front: 0.55 }, WASH)],
      ...(area > 14 ? [[single('linen', 'cabinet', 0.9, 0.42, SIDES, { corner: true, front: 0.4 })], plant()] : []),
    ];
  if (k === 'cafe' || k === 'bar' || k === 'cabaret' || (k === 'lounge' && category !== 'home')) {
    const shape = k === 'cafe' ? 'cafe-counter' : 'bar-counter';
    const seats: FurnitureSet[] = area > 30 ? [seated('table', 1.5, 0.85, 2), smallTable('table')] : [smallTable('table')];
    return [
      ...(served
        ? []
        : [
            [
              ...(w > 6.5 ? [bar(shape, 4.4, k !== 'cafe')] : []),
              bar(shape, 3.2, k !== 'cafe' && d > 4.6),
              bar(shape, 2.4, false),
              single('counter', shape, 1.9, 0.72, BACK, { front: 0.6 }, COUNTER),
            ],
          ]),
      seats.map((s) => ({ ...s, upTo: many(9, 9), gap: [1, 0.95] as const })),
      [{ ...smallTable('table-b'), upTo: 2, gap: [0.8, 0.8] as const }],
      [{ ...smallTable('table-c') }],
      plant(),
      plant('plant-2'),
    ];
  }
  if (k === 'store')
    return [
      ...(served
        ? []
        : [
            [
              bar('shop-counter', 3, false),
              bar('shop-counter', 2.4, false),
              single('counter', 'shop-counter', 1.6, 0.65, BACK, { front: 0.6 }, COUNTER),
            ],
          ]),
      [single('shelf-wall', 'goods-shelf', 1.6, 0.5, SIDES, { front: 0.8, upTo: many(12, 6), corner: true })],
      ...(area > 40
        ? [
            [
              {
                id: 'aisle',
                w: 1.04,
                d: 2.2,
                at: 'middle' as const,
                upTo: many(16, 6),
                gap: [1.3, 1.2] as const,
                pieces: [piece('aisle', 'goods-shelf', 2.2, 0.5, -0.26, 0, 3), piece('aisle-b', 'goods-shelf', 2.2, 0.5, 0.26, 0, 1)],
              },
            ],
          ]
        : []),
      plant(),
    ];
  // Computers belong in offices and at home: elsewhere people write by hand.
  const plain: FurnShape = category === 'home' ? 'desk' : 'writing-table';
  if (k === 'library' || k === 'study')
    return [
      [
        single(
          'bookcase',
          'bookcase',
          1.5,
          0.44,
          ['back', 'left', 'right'],
          { corner: true, front: 0.6, upTo: many(8, 6) },
          { label: 'Books', kind: 'course', furnitureType: 'desk', posture: 'stand' },
        ),
      ],
      [
        writing('desk', 'middle', DESK, 1.5, plain),
        writing('desk', ['right', 'left', 'back'], DESK, 1.35, plain),
        single('desk', plain, 1.1, 0.6, ANY, { front: 0.5 }, DESK),
      ],
      ...(r.kind === 'stacks' && area > 34
        ? [
            [
              {
                id: 'stack',
                w: 0.88,
                d: 2.4,
                at: 'middle' as const,
                upTo: many(14, 8),
                gap: [1.3, 1.2] as const,
                pieces: [piece('stack', 'bookcase', 2.4, 0.42, -0.22, 0, 3), piece('stack-b', 'bookcase', 2.4, 0.42, 0.22, 0, 1)],
              },
            ],
          ]
        : []),
      ...(area > 20 ? [nook('nook-shelf')] : []),
      ...(area > 45 ? [[{ ...seated('reading-table', 2.2, 0.95, 3), upTo: 3, gap: [1.1, 1] as const }]] : []),
      plant(),
    ];
  if (k === 'office')
    return [
      [
        { ...writing('desk', 'middle', DESK, 1.45), upTo: many(15, 6), gap: [1.1, 1.1] },
        writing('desk', ['right', 'back', 'left'], DESK),
        single('desk', 'desk', 1.15, 0.6, ANY, { front: 0.5 }, DESK),
      ],
      [single('shelf', 'bookcase', 1.2, 0.42, ['back', 'left', 'right'], { corner: true, front: 0.5, upTo: many(18, 4) })],
      plant(),
    ];
  if ((k === 'hall' || k === 'sanctum') && category !== 'home')
    return [
      [
        writing('desk', ['back', 'right', 'left'], DESK, 1.5, 'writing-table'),
        single('desk', 'writing-table', 1.25, 0.65, BACK, { front: 0.5 }, DESK),
      ],
      [
        { ...seated('table', 2.6, 0.95, 3), upTo: many(26, 6), gap: [1.3, 1.2] },
        { ...seated('table', 1.5, 0.85, 2), upTo: many(18, 4), gap: [1, 1] },
        smallTable('table'),
      ],
      [single('shelf', 'bookcase', 1.3, 0.42, ['left', 'right', 'back'], { corner: true, front: 0.5, upTo: many(30, 4) })],
      plant(),
      plant('plant-2'),
    ];
  if (k === 'workshop')
    return [
      [
        single(category === 'barn' ? 'tack' : 'bench', 'machine-bench', 1.9, 0.8, BACK, { front: 0.7, upTo: many(36, 3) }),
        single('bench', 'table', 1.1, 0.7, BACK),
      ],
      ...(area > 14 ? [[single('rack', 'pallet-rack', 1.9, 0.7, ['right', 'left', 'back'], { corner: true, front: 0.8, upTo: many(26, 4) })]] : []),
      [single('crates', 'crates', 1, 0.8, ['left', 'right', 'back', 'front'], { corner: true, upTo: many(24, 4) })],
      ...(area > 20 ? [[single('tool-cab', 'tool-cabinet', 1.1, 0.5, SIDES, { front: 0.5 })]] : []),
    ];
  if (k === 'living' && ['industry', 'venue', 'civic', 'workshop'].includes(category) && area > 30)
    return [
      lounge(r),
      [{ ...seated('table', 1.8, 0.85, 2), upTo: many(26, 6), gap: [1.3, 1.1] }, smallTable('table')],
      [single('dresser', 'cabinet', 1.4, 0.45, SIDES, { front: 0.5, upTo: 2 })],
      plant(),
      plant('plant-2'),
    ];
  if (k === 'hall' && category === 'home' && area > 70)
    return [
      [seated('table', 5.4, 1.15, 7, true), seated('table', 3.6, 1.1, 5, true), seated('table', 2.4, 1, 3, true)],
      [single('hearth', 'tv', 1.6, 0.55, r.hearth ? ['back', 'left', 'right'] : ['left', 'right'], { front: 0.8 })],
      [single('dresser', 'cabinet', 1.6, 0.45, BACK, { front: 0.6, upTo: 3 })],
      nook('bookcase'),
      plant(),
      plant('plant-2'),
    ];
  if (
    ['living', 'lounge', 'hall', 'parlour', 'common', 'sanctum'].includes(k) ||
    (k !== 'stable' && k !== 'cellar' && (category === 'home' || category === 'infill'))
  )
    return [
      // Everything in one room: a place to cook as well.
      ...((category === 'infill' && r.storeys === 1) || r.alone ? [area < 16 ? bed.slice(-2) : r.alone && area < 34 ? bed.slice(1) : bed] : []),
      ...(r.alone ? [[...(area < 24 ? [] : kitchenRun().slice(-3)), single('stove', 'stove', 0.8, 0.65, ANY, { front: 0.5 }, STOVE)]] : []),
      ...(r.alone && area < 16 ? [smallTable('table')].map((t) => [t, single('table', 'table', 0.8, 0.8, ANY, { corner: true })]) : []),
      area > 90 ? lounge(r).map((s) => ({ ...s, upTo: 2 })) : lounge(r),
      ...(area > 40 ? [[seated('table', 1.8, 0.95, 2, true), seated('table', 1.5, 0.85, 2), smallTable('table')]] : []),
      ...(area > 18 ? [nook('bookcase')] : [[single('bookcase', 'bookcase', 1, 0.42, BACK, { corner: true, front: 0.4 })]]),
      ...(area > 60 ? [[single('dresser', 'cabinet', 1.4, 0.45, SIDES, { front: 0.5 })]] : []),
      plant(),
      ...(area > 25 ? [plant('plant-2')] : []),
    ];
  return null;
}

export interface PlacedPiece extends SetPiece {
  /** Middle, in the building. */
  at: { x: number; z: number };
  quarter: 0 | 1 | 2 | 3;
  box: RoomAABB2D;
}
export interface PlacedSet {
  pieces: PlacedPiece[];
  rug?: { x: number; z: number; w: number; d: number };
}

const QUARTER: Record<RoomWallSide, 0 | 1 | 2 | 3> = { back: 0, left: 1, front: 2, right: 3 };
const turned = (x: number, z: number, q: number): [number, number] => (q === 0 ? [x, z] : q === 1 ? [z, -x] : q === 2 ? [-x, -z] : [-z, x]);

/** Puts sets in a room, one after the other. `tall` says which things may not stand before a window. */
export class RoomSetter {
  constructor(
    private readonly occ: RoomOccupancy,
    private readonly windows: readonly RoomAABB2D[],
    private readonly tall: (shape: FurnShape) => boolean,
    /** Where people come in, each of which has to lead to all the others. */
    private readonly doors: readonly { x: number; z: number }[] = [],
    /** What the people who live here put in themselves: one walks round it, but it needn't be reached for the rest to go in. */
    private readonly own: readonly RoomAABB2D[] = [],
  ) {}
  /** What stands so far, chairs apart: those are pushed aside. */
  private readonly heavy: PlacedPiece[] = [];

  /** Whether one can still walk from every door to every other and up to everything there is. */
  private walkable(): boolean {
    const { occ, doors, heavy } = this;
    if (!doors.length) return true;
    const all = occ.obstacles;
    const wide = floodFromDoors(occ.bounds, [...this.own, ...heavy.map((p) => p.box)], doors.slice(0, 1), 0.68);
    if (!doors.every((d) => wide.at(d.x, d.z)) || !heavy.every((p) => idle.has(p.shape) || p.inside || wide.beside(p.box))) return false;
    // And past the chairs as well, sideways.
    const narrow = floodFromDoors(occ.bounds, all, doors, 0.22);
    const shut = new Set(heavy.filter((p) => p.inside).map((p) => p.box));
    return all.every((o) => shut.has(o) || this.own.includes(o) || narrow.beside(o));
  }

  private lay(set: FurnitureSet, x: number, z: number, q: 0 | 1 | 2 | 3): PlacedPiece[] {
    return set.pieces.map((p) => {
      const [dx, dz] = turned(p.x, p.z, q);
      const quarter = ((q + (p.turns ?? 0)) % 4) as 0 | 1 | 2 | 3;
      const swap = quarter % 2 === 1;
      return { ...p, at: { x: x + dx, z: z + dz }, quarter, box: makeAABB(p.id, x + dx, z + dz, swap ? p.d : p.w, swap ? p.w : p.d) };
    });
  }

  private try(
    set: FurnitureSet,
    x: number,
    z: number,
    q: 0 | 1 | 2 | 3,
  ): { pieces: PlacedPiece[]; whole: RoomAABB2D; before: RoomAABB2D | null } | null {
    const { occ } = this;
    const swap = q % 2 === 1;
    const [w, d] = swap ? [set.d, set.w] : [set.w, set.d];
    const free = set.at === 'middle';
    const whole = makeAABB(`set:${set.id}`, x, z, w, d);
    if (!insideBounds(whole, occ.bounds, free ? 0.65 : 0.05)) return null;
    if (occ.obstacles.some((o) => overlaps2D(whole, o, free ? 0.65 : 0.12))) return null;
    if (occ.doorZones.some((o) => overlaps2D(whole, o, free ? 0.25 : 0.02))) return null;
    let before: RoomAABB2D | null = null;
    if (set.front) {
      const [dx, dz] = turned(0, (set.d + set.front) / 2, q);
      before = makeAABB(`front:${set.id}`, x + dx, z + dz, swap ? set.front : w, swap ? d : set.front);
      if (occ.obstacles.some((o) => overlaps2D(before!, o, -0.02))) return null;
      const b = occ.bounds;
      if (before.minX < b.minX || before.maxX > b.maxX || before.minZ < b.minZ || before.maxZ > b.maxZ) return null;
    }
    const pieces = this.lay(set, x, z, q);
    if (pieces.some((p) => this.tall(p.shape) && this.windows.some((o) => overlaps2D(p.box, o, 0.02)))) return null;
    return { pieces, whole, before };
  }

  private take(set: FurnitureSet, x: number, z: number, q: 0 | 1 | 2 | 3, n: number): PlacedSet | null {
    const got = this.try(set, x, z, q);
    if (!got) return null;
    const pieces = n ? got.pieces.map((p) => ({ ...p, id: `${p.id}-${n + 1}`, station: undefined })) : got.pieces;
    this.occ.obstacles.push(...pieces.filter((p) => !flat(p.shape)).map((p) => p.box));
    this.occ.doorZones.push(...pieces.filter((p) => flat(p.shape)).map((p) => p.box));
    // Nothing else comes between those that belong together, or in the way to them.
    if (set.pieces.length > 1) this.occ.doorZones.push(got.whole);
    if (got.before) this.occ.doorZones.push(got.before);
    const { rug } = set;
    if (!rug) return { pieces };
    const [dx, dz] = turned(0, rug.z, q);
    const [w, d] = q % 2 ? [rug.d, rug.w] : [rug.w, rug.d];
    return { pieces, rug: { x: x + dx, z: z + dz, w, d } };
  }

  /** Along a wall, wherever is best: its middle for what is looked at, its ends for what should be out of the way. */
  private alongWalls(set: FurnitureSet, n: number): PlacedSet | null {
    const b = this.occ.bounds;
    let best: { x: number; z: number; q: 0 | 1 | 2 | 3; cost: number } | null = null;
    const walls = set.at as readonly RoomWallSide[];
    walls.forEach((wall, rank) => {
      const q = QUARTER[wall];
      const across = wall === 'back' || wall === 'front';
      const [lo, hi] = across ? [b.minX, b.maxX] : [b.minZ, b.maxZ];
      const room = hi - lo - set.w - 0.24;
      if (room < 0) return;
      const steps = Math.max(1, Math.ceil(room / 0.2));
      for (let i = 0; i <= steps; i++) {
        const along = lo + 0.12 + set.w / 2 + (i / steps) * room;
        const inset = set.d / 2 + 0.12;
        const x = across ? along : wall === 'left' ? b.minX + inset : b.maxX - inset;
        const z = !across ? along : wall === 'back' ? b.minZ + inset : b.maxZ - inset;
        const off = Math.abs(along - (lo + hi) / 2);
        // At a side wall the back corner is the better one: nobody stands behind what is there.
        const cost = rank * 1.6 + (set.corner ? (hi - lo - set.w) / 2 - off : off) + (across ? 0 : (z - b.minZ) * 0.04);
        if (best && cost >= best.cost) continue;
        if (this.try(set, x, z, q)) best = { x, z, q, cost };
      }
    });
    const found = best as { x: number; z: number; q: 0 | 1 | 2 | 3 } | null;
    return found && this.take(set, found.x, found.z, found.q, n);
  }

  /** Free in the room, as near to its middle as it goes, and rather beside it than before it, where it would hide who is there. */
  private inTheMiddle(set: FurnitureSet): PlacedSet | null {
    const b = this.occ.bounds;
    const [cx, cz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
    let best: { x: number; z: number; q: 0 | 1; cost: number } | null = null;
    // From the middle outwards, so that the search ends with the first ring that has room.
    const from = (lo: number, hi: number, mid: number) => {
      const out: number[] = [];
      for (let t = lo + 0.9; t <= hi - 0.9; t += 0.25) out.push(t);
      return out.sort((p, r) => Math.abs(p - mid) - Math.abs(r - mid));
    };
    const [xs, zs] = [from(b.minX, b.maxX, cx), from(b.minZ, b.maxZ, cz)];
    for (const q of [0, 1] as const)
      for (const x of xs) {
        if (best && Math.abs(x - cx) + q * 0.4 >= (best as { cost: number }).cost) break;
        for (const z of zs) {
          const cost = Math.hypot(x - cx, (z - cz) * 1.5) + q * 0.4;
          if (best && cost >= (best as { cost: number }).cost) break;
          if (this.try(set, x, z, q)) best = { x, z, q, cost };
        }
      }
    const found = best as { x: number; z: number; q: 0 | 1 } | null;
    return found && this.take(set, found.x, found.z, found.q, 0);
  }

  /** In rows, all the same way: the back of the room is filled first. */
  private inRows(set: FurnitureSet): PlacedSet[] {
    const b = this.occ.bounds;
    const [gx, gz] = set.gap ?? [1, 1];
    const [W, D] = [b.maxX - b.minX - 1.4, b.maxZ - b.minZ - 1.4];
    const cols = Math.floor((W + gx) / (set.w + gx));
    const deep = Math.floor((D + gz) / (set.d + gz));
    const out: PlacedSet[] = [];
    // A lane down the middle to walk in by: an even number side by side.
    const most = set.upTo!;
    const even = cols > 1 && cols % 2 ? cols - 1 : cols;
    // No wider than there is something to put there.
    const wide = Math.max(1, Math.min(even, Math.ceil(Math.sqrt(most * 1.6))));
    const need = Math.min(deep, Math.ceil(most / wide));
    // One spot in the way costs one place, not the row.
    const last = (b.minZ + b.maxZ) / 2 + ((need - 1) / 2) * (set.d + gz);
    for (let r = 0; r < deep && out.length < most; r++) {
      const z = need < deep ? last - (need - 1 - r) * (set.d + gz) : b.minZ + 0.7 + set.d / 2 + r * (set.d + gz);
      for (let c = 0; c < wide && out.length < most; c++) {
        const x = (b.minX + b.maxX) / 2 + (c - (wide - 1) / 2) * (set.w + gx);
        // Those of one row only keep their own distance.
        const got = this.takeRow(set, x, z, out.length);
        if (got) out.push(got);
      }
    }
    return out;
  }
  /** Like `take`, but one of a grid stands as near to its neighbours as the grid says. */
  private takeRow(set: FurnitureSet, x: number, z: number, n: number): PlacedSet | null {
    const { occ } = this;
    const mine = occ.obstacles.splice(this.rowsFrom);
    const zones = occ.doorZones.splice(this.zonesFrom);
    const got = this.take(set, x, z, 0, n);
    occ.obstacles.splice(this.rowsFrom, 0, ...mine);
    occ.doorZones.splice(this.zonesFrom, 0, ...zones);
    return got;
  }
  private rowsFrom = 0;
  private zonesFrom = 0;

  /** The first of these there is room for, or nothing. */
  grant(wish: Wish): PlacedSet[] {
    const { occ, heavy } = this;
    for (const set of wish) {
      const [had, kept, stood] = [occ.obstacles.length, occ.doorZones.length, heavy.length];
      const out: PlacedSet[] = [];
      const add = (got: PlacedSet) => {
        out.push(got);
        heavy.push(...got.pieces.filter((p) => !soft.has(p.shape)));
      };
      if (set.at === 'middle' && (set.upTo ?? 1) > 1) {
        this.rowsFrom = had;
        this.zonesFrom = kept;
        this.inRows(set).forEach(add);
      }
      if (!out.length)
        for (let n = 0; n < (set.at === 'middle' ? 1 : (set.upTo ?? 1)); n++) {
          const got = set.at === 'middle' ? this.inTheMiddle(set) : this.alongWalls(set, n);
          if (!got) break;
          add(got);
        }
      // Too many of them, or this one, in the way: fewer, and then something smaller.
      while (out.length && !this.walkable()) {
        out.pop();
        const pieces = out.reduce((sum, x) => sum + x.pieces.filter((p) => !flat(p.shape)).length, 0);
        const solid = out.reduce((sum, x) => sum + x.pieces.filter((p) => !soft.has(p.shape)).length, 0);
        occ.obstacles.length = had + pieces;
        heavy.length = stood + solid;
      }
      if (out.length) return out;
      occ.doorZones.length = kept;
    }
    return [];
  }
}

/** Scale a furniture wish horizontally so RoomSetter packs furniture cleanly with matching clearances. */
export function scaleWish(wish: Wish, hScale: number): Wish {
  if (Math.abs(hScale - 1) < 1e-4) return wish;
  return wish.map((set) => ({
    ...set,
    w: set.w * hScale,
    d: set.d * hScale,
    ...(set.front !== undefined ? { front: set.front * hScale } : {}),
    ...(set.gap ? { gap: [set.gap[0] * hScale, set.gap[1] * hScale] as const } : {}),
    ...(set.rug ? { rug: { w: set.rug.w * hScale, d: set.rug.d * hScale, z: set.rug.z * hScale } } : {}),
    pieces: set.pieces.map((p) => ({
      ...p,
      w: p.w * hScale,
      d: p.d * hScale,
      x: p.x * hScale,
      z: p.z * hScale,
    })),
  }));
}
