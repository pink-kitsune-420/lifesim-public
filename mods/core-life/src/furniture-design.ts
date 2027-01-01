// Furniture people put together from parts. A design is plain data: which parts, where, how big and of what material.
// What a part looks like is data as well (a recipe of boxes, cylinders and balls), so a pack adds parts, materials and
// starting points in the same way the built-in ones are made, and every view, save, file and model reads the same thing.
// Setting-free: nothing here knows which world it is for.

import type { Game, World } from '@lifesim/engine';
import { FURNITURE_FIT_TAGS, type FurnitureFitTag } from './occupant-scale';

export const FURNITURE_FORMAT = 'lifesim-furniture' as const;
export const FURNITURE_LIMITS = { parts: 48, slots: 12, uses: 16, minM: 0.01, maxM: 6, solids: 360, recipe: 24, repeat: 16 } as const;

export type Turns = 0 | 1 | 2 | 3;

/** What can be done with a piece of furniture. */
export const FURNITURE_USES = ['sit', 'lie', 'surface', 'store', 'light', 'work', 'wash'] as const;
export type FurnitureUseKind = (typeof FURNITURE_USES)[number];

/** One part. Metres; x and z are its middle, y is its foot; fronts face +z. */
export interface FurniturePart {
  id: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  turns?: Turns;
  /** A second one on the other side, as in a mirror down the middle. */
  mirror?: true;
  /** Which of the design's materials it is made of, and its details (handles, sheets). */
  slot: string;
  trim?: string;
  /** What its kind lets one set. */
  opts?: Record<string, number | boolean | string>;
}

export interface FurnitureSlot {
  label: string;
  material: string;
  color: string;
}

/** Where it is used: a seat, a mattress, a worktop. */
export interface FurnitureUse {
  kind: FurnitureUseKind;
  x: number;
  /** Height of the seat, mattress or top. */
  y: number;
  z: number;
  w: number;
  d: number;
  /** Which way whoever uses it faces; 0 is to the front. */
  turns?: Turns;
}

export interface FurnitureDesign {
  format: typeof FURNITURE_FORMAT;
  version: 1;
  id: string;
  name: string;
  parts: FurniturePart[];
  slots: Record<string, FurnitureSlot>;
  /** Left out: worked out from the parts. */
  uses?: FurnitureUse[];
  /** Take on the materials of the world it stands in. */
  matchWorld?: boolean;
  /** Which bodies it suits; left out: anyone. */
  fits?: FurnitureFitTag[];
  era?: string;
  author?: string;
  /** What it costs where things cost money. Left out: worked out from what it is made of. */
  price?: number;
}

/** A length: metres, or [share of the part's size, metres, option, how many times that option]. */
export type Length = number | [share: number, metres?: number, option?: string, times?: number];

/** One solid of a part's recipe. x and z from the part's middle, y from its foot. */
export interface RecipeSolid {
  s: 'box' | 'cyl' | 'ball';
  x?: Length;
  y?: Length;
  z?: Length;
  w: Length;
  h: Length;
  d: Length;
  /** Lighter (up to 1) or darker (down to -1) than its material. */
  shade?: number;
  /** Made of the part's second material. */
  trim?: true;
  /** cyl: width at the top against the foot, or the option that says so. */
  taper?: number | string;
  /** Only with (or without) this option on. */
  when?: string;
  unless?: string;
  /** In a row: the part's size along this axis is shared out, and lengths along it are of one share. */
  repeat?: { along: 'x' | 'y' | 'z'; n: number | string };
}

export type PartOption =
  | { id: string; label: string; type: 'number'; min: number; max: number; step: number; default: number }
  | { id: string; label: string; type: 'flag'; default: boolean };

export interface FurniturePartDef {
  id: string;
  label: string;
  group: string;
  /** The size it starts out at. */
  size: { w: number; h: number; d: number };
  options?: readonly PartOption[];
  recipe: readonly RecipeSolid[];
  /**
   * What it is for, unless a design says otherwise: where the top of the seat or board is, as a share of its height.
   * `also`: what it is for as well while one of its options is on.
   */
  gives?: { use: FurnitureUseKind; top?: number; also?: Readonly<Record<string, FurnitureUseKind>> };
  /** What kind of material suits it. */
  likes?: string;
}

export interface FurnitureMaterialDef {
  id: string;
  label: string;
  color: string;
  /** Which surface the views draw. Unknown ones are drawn plain. */
  surface: string;
  /** Price of a litre of it, and its weight in kilos. */
  price: number;
  weight: number;
  /** What it is like to stand on the floor with: an entry of `thing-feet`. */
  feet?: string;
  /** What it becomes in worlds without it, by world kit. */
  worlds?: Readonly<Record<string, { material: string; color?: string }>>;
}

export interface FurnitureStarterDef {
  id: string;
  label: string;
  /** What people might call it. */
  words: readonly string[];
  design: FurnitureDesign;
}

export interface FurnitureBook {
  part(id: string): FurniturePartDef | undefined;
  material(id: string): FurnitureMaterialDef | undefined;
  parts(): readonly FurniturePartDef[];
  materials(): readonly FurnitureMaterialDef[];
  starters(): readonly FurnitureStarterDef[];
}

/** A solid worked out to metres, in the design's own space. */
export interface DesignSolid {
  s: 'box' | 'cyl' | 'ball' | 'prop';
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  slot: string;
  shade: number;
  taper?: number;
  /** Which part it belongs to. */
  part: string;
  /** s 'prop': an existing prop, drawn to this size by the views. */
  prop?: string;
  turns?: Turns;
}

// ---------------------------------------------------------------------------------------------------------- parts

const number = (id: string, label: string, min: number, max: number, step: number, def: number): PartOption => ({
  id,
  label,
  type: 'number',
  min,
  max,
  step,
  default: def,
});
const flag = (id: string, label: string, def = false): PartOption => ({ id, label, type: 'flag', default: def });

const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;
const THICK = number('t', 'Thickness', 0.02, 0.16, 0.005, 0.05);

export const FURNITURE_PARTS: readonly FurniturePartDef[] = [
  {
    id: 'legs',
    label: 'Four legs',
    group: 'Base',
    size: { w: 1, h: 0.4, d: 0.6 },
    likes: 'wood',
    options: [THICK, flag('round', 'Round'), number('taper', 'Foot to top', 0.5, 2, 0.05, 1)],
    recipe: CORNERS.flatMap(([x, z]): RecipeSolid[] => {
      const at = { x: [x / 2, 0, 't', -x / 2] as Length, z: [z / 2, 0, 't', -z / 2] as Length, w: [0, 0, 't', 1] as Length, h: [1] as Length, d: [0, 0, 't', 1] as Length }; // prettier-ignore
      return [
        { s: 'box', ...at, unless: 'round' },
        { s: 'cyl', ...at, when: 'round', taper: 'taper' },
      ];
    }),
  },
  {
    id: 'pedestal',
    label: 'Pedestal',
    group: 'Base',
    size: { w: 0.5, h: 0.7, d: 0.5 },
    likes: 'metal',
    options: [number('t', 'Post', 0.03, 0.3, 0.005, 0.07)],
    recipe: [
      { s: 'cyl', w: [1], h: 0.035, d: [1], taper: 0.92 },
      { s: 'cyl', y: 0.035, w: [0, 0, 't', 1], h: [1, -0.035], d: [0, 0, 't', 1] },
    ],
  },
  {
    id: 'frame',
    label: 'Frame',
    group: 'Base',
    size: { w: 1, h: 0.08, d: 0.6 },
    likes: 'wood',
    options: [number('t', 'Thickness', 0.01, 0.1, 0.005, 0.025)],
    recipe: [
      { s: 'box', z: [-0.5, 0, 't', 0.5], w: [1], h: [1], d: [0, 0, 't', 1] },
      { s: 'box', z: [0.5, 0, 't', -0.5], w: [1], h: [1], d: [0, 0, 't', 1] },
      { s: 'box', x: [-0.5, 0, 't', 0.5], w: [0, 0, 't', 1], h: [1], d: [1, 0, 't', -2], shade: -0.04 },
      { s: 'box', x: [0.5, 0, 't', -0.5], w: [0, 0, 't', 1], h: [1], d: [1, 0, 't', -2], shade: -0.04 },
    ],
  },
  {
    id: 'wheels',
    label: 'Castors',
    group: 'Base',
    size: { w: 0.8, h: 0.07, d: 0.5 },
    likes: 'metal',
    recipe: CORNERS.map(([x, z]): RecipeSolid => ({ s: 'ball', x: [x / 2, -x * 0.025], z: [z / 2, -z * 0.035], w: 0.035, h: [1], d: 0.07 })),
  },
  {
    id: 'panel',
    label: 'Panel',
    group: 'Structure',
    size: { w: 0.8, h: 0.6, d: 0.025 },
    likes: 'wood',
    recipe: [{ s: 'box', w: [1], h: [1], d: [1] }],
  },
  {
    id: 'rail',
    label: 'Rails',
    group: 'Structure',
    size: { w: 0.8, h: 0.5, d: 0.03 },
    likes: 'wood',
    options: [number('n', 'How many', 1, 12, 1, 3), number('t', 'Thickness', 0.01, 0.12, 0.005, 0.04)],
    recipe: [{ s: 'box', y: [0.5, 0, 't', -0.5], w: [1], h: [0, 0, 't', 1], d: [1], repeat: { along: 'y', n: 'n' } }],
  },
  {
    id: 'slats',
    label: 'Slats',
    group: 'Structure',
    size: { w: 0.8, h: 0.5, d: 0.02 },
    likes: 'wood',
    options: [number('n', 'How many', 2, 16, 1, 6), number('t', 'Width', 0.01, 0.2, 0.005, 0.04)],
    recipe: [{ s: 'box', w: [0, 0, 't', 1], h: [1], d: [1], repeat: { along: 'x', n: 'n' } }],
  },
  {
    id: 'top',
    label: 'Top',
    group: 'Surface',
    size: { w: 1.2, h: 0.035, d: 0.7 },
    likes: 'wood',
    gives: { use: 'surface', top: 1, also: { work: 'work' } },
    options: [flag('round', 'Round'), flag('work', 'To work at')],
    recipe: [
      { s: 'box', w: [1], h: [1], d: [1], unless: 'round' },
      { s: 'cyl', w: [1], h: [1], d: [1], when: 'round' },
    ],
  },
  {
    id: 'seat',
    label: 'Seat',
    group: 'Comfort',
    size: { w: 0.46, h: 0.04, d: 0.44 },
    likes: 'wood',
    gives: { use: 'sit', top: 1 },
    options: [flag('round', 'Round')],
    recipe: [
      { s: 'box', w: [1], h: [1], d: [1], unless: 'round' },
      { s: 'cyl', w: [1], h: [1], d: [1], when: 'round' },
    ],
  },
  {
    id: 'cushion',
    label: 'Seat cushions',
    group: 'Comfort',
    size: { w: 0.6, h: 0.14, d: 0.58 },
    likes: 'fabric',
    gives: { use: 'sit', top: 1 },
    options: [number('n', 'How many', 1, 6, 1, 1)],
    recipe: [
      { s: 'box', w: [1, -0.012], h: [0.72], d: [1], repeat: { along: 'x', n: 'n' } },
      { s: 'box', y: [0.72], w: [1, -0.05], h: [0.28], d: [1, -0.04], shade: 0.07, repeat: { along: 'x', n: 'n' } },
    ],
  },
  {
    id: 'backrest',
    label: 'Backrest',
    group: 'Comfort',
    size: { w: 0.46, h: 0.45, d: 0.05 },
    likes: 'fabric',
    options: [number('n', 'Cushions', 1, 6, 1, 1)],
    recipe: [
      { s: 'box', z: [-0.15], w: [1], h: [1], d: [0.7], shade: -0.05 },
      { s: 'box', y: [0.06], z: [0.3], w: [1, -0.03], h: [0.86], d: [0.4], shade: 0.05, repeat: { along: 'x', n: 'n' } },
    ],
  },
  {
    id: 'armrest',
    label: 'Armrest',
    group: 'Comfort',
    size: { w: 0.07, h: 0.24, d: 0.46 },
    likes: 'wood',
    options: [flag('solid', 'Solid side')],
    recipe: [
      { s: 'box', w: [1], h: [1, -0.035], d: [1], shade: -0.05, when: 'solid' },
      { s: 'box', z: [-0.5, 0.03], w: [0.6], h: [1, -0.035], d: 0.045, shade: -0.05, unless: 'solid' },
      { s: 'box', z: [0.5, -0.03], w: [0.6], h: [1, -0.035], d: 0.045, shade: -0.05, unless: 'solid' },
      { s: 'box', y: [1, -0.035], w: [1], h: 0.035, d: [1], shade: 0.04 },
    ],
  },
  {
    id: 'mattress',
    label: 'Mattress',
    group: 'Comfort',
    size: { w: 1.4, h: 0.24, d: 1.95 },
    likes: 'fabric',
    gives: { use: 'lie', top: 0.9 },
    options: [number('n', 'Pillows', 0, 4, 1, 2)],
    recipe: [
      { s: 'box', w: [1], h: [0.72], d: [1] },
      { s: 'box', y: [0.3], z: [0.17], w: [1, 0.03], h: [0.6], d: [0.68], trim: true },
      { s: 'box', y: [0.72], z: [-0.38], w: [0.86], h: [0.28, 0.03], d: [0.17], shade: 0.16, repeat: { along: 'x', n: 'n' } },
    ],
  },
  {
    id: 'headboard',
    label: 'Headboard',
    group: 'Comfort',
    size: { w: 1.5, h: 1, d: 0.07 },
    likes: 'wood',
    recipe: [
      { s: 'box', w: [1], h: [1, -0.04], d: [0.7] },
      { s: 'box', y: [1, -0.04], w: [1, 0.03], h: 0.04, d: [1], shade: 0.05 },
    ],
  },
  {
    id: 'shelves',
    label: 'Shelves',
    group: 'Storage',
    size: { w: 0.9, h: 1.7, d: 0.32 },
    likes: 'wood',
    gives: { use: 'store' },
    options: [number('n', 'How many', 1, 10, 1, 4), flag('sides', 'Sides', true), flag('back', 'Back', true)],
    recipe: [
      { s: 'box', y: 0, w: [1, -0.04], h: 0.024, d: [1, -0.012], repeat: { along: 'y', n: 'n' } },
      { s: 'box', y: [1, -0.024], w: [1, -0.04], h: 0.024, d: [1, -0.012] },
      { s: 'box', x: [-0.5, 0.011], w: 0.022, h: [1], d: [1], shade: -0.05, when: 'sides' },
      { s: 'box', x: [0.5, -0.011], w: 0.022, h: [1], d: [1], shade: -0.05, when: 'sides' },
      { s: 'box', z: [-0.5, 0.006], w: [1, -0.04], h: [1], d: 0.01, shade: -0.18, when: 'back' },
    ],
  },
  {
    id: 'drawers',
    label: 'Drawers',
    group: 'Storage',
    size: { w: 0.5, h: 0.6, d: 0.45 },
    likes: 'wood',
    gives: { use: 'store' },
    options: [number('n', 'How many', 1, 10, 1, 3)],
    recipe: [
      { s: 'box', z: [0, -0.01], w: [1], h: [1], d: [1, -0.02], shade: -0.08 },
      { s: 'box', y: 0.008, z: [0.5, -0.01], w: [1, -0.02], h: [1, -0.016], d: 0.02, repeat: { along: 'y', n: 'n' } },
      { s: 'box', y: [0.5, -0.008], z: [0.5, 0.01], w: [0.3], h: 0.016, d: 0.02, trim: true, repeat: { along: 'y', n: 'n' } },
    ],
  },
  {
    id: 'doors',
    label: 'Cupboard',
    group: 'Storage',
    size: { w: 0.8, h: 0.8, d: 0.45 },
    likes: 'wood',
    gives: { use: 'store' },
    options: [number('n', 'Doors', 1, 6, 1, 2)],
    recipe: [
      { s: 'box', z: [0, -0.01], w: [1], h: [1], d: [1, -0.02], shade: -0.08 },
      { s: 'box', y: 0.01, z: [0.5, -0.01], w: [1, -0.014], h: [1, -0.02], d: 0.02, repeat: { along: 'x', n: 'n' } },
      { s: 'box', x: [0.5, -0.06], y: [0.46], z: [0.5, 0.01], w: 0.016, h: [0.1, 0.03], d: 0.02, trim: true, repeat: { along: 'x', n: 'n' } },
    ],
  },
  {
    id: 'lamp',
    label: 'Lamp',
    group: 'Fittings',
    size: { w: 0.34, h: 1.5, d: 0.34 },
    likes: 'metal',
    gives: { use: 'light', top: 0.85 },
    recipe: [
      { s: 'cyl', w: [0.8], h: 0.025, d: [0.8] },
      { s: 'cyl', y: 0.025, w: 0.025, h: [0.8], d: 0.025 },
      { s: 'cyl', y: [0.8], w: [1], h: [0.2], d: [1], taper: 0.68, trim: true },
    ],
  },
  {
    id: 'basin',
    label: 'Basin and tap',
    group: 'Fittings',
    size: { w: 0.5, h: 0.14, d: 0.4 },
    likes: 'ceramic',
    gives: { use: 'wash', top: 1 },
    recipe: [
      { s: 'box', w: [1], h: [1], d: [1] },
      { s: 'box', y: [1], z: 0.02, w: [0.78], h: 0.004, d: [0.64], shade: -0.28 },
      { s: 'box', y: [1], z: [-0.5, 0.045], w: 0.03, h: 0.16, d: 0.03, trim: true },
      { s: 'box', y: [1, 0.135], z: [-0.5, 0.1], w: 0.026, h: 0.025, d: 0.13, trim: true },
    ],
  },
  {
    id: 'glass',
    label: 'Glass pane',
    group: 'Fittings',
    size: { w: 0.6, h: 0.6, d: 0.01 },
    likes: 'glass',
    recipe: [{ s: 'box', w: [1], h: [1], d: [1] }],
  },
  { id: 'block', label: 'Block', group: 'Shapes', size: { w: 0.3, h: 0.3, d: 0.3 }, recipe: [{ s: 'box', w: [1], h: [1], d: [1] }] },
  {
    id: 'post',
    label: 'Round post',
    group: 'Shapes',
    size: { w: 0.08, h: 0.6, d: 0.08 },
    options: [number('taper', 'Foot to top', 0, 2, 0.05, 1)],
    recipe: [{ s: 'cyl', w: [1], h: [1], d: [1], taper: 'taper' }],
  },
  { id: 'ball', label: 'Ball', group: 'Shapes', size: { w: 0.2, h: 0.2, d: 0.2 }, recipe: [{ s: 'ball', w: [1], h: [1], d: [1] }] },
];

/** A part that is an existing prop of the game: `opts.prop` says which. */
export const PROP_PART = 'prop';

// ------------------------------------------------------------------------------------------------------ materials

const old = { medieval: { material: 'iron' }, primitive: { material: 'wood', color: '#8c6b43' } };
const woodInstead = { medieval: { material: 'wood' }, primitive: { material: 'wood', color: '#8c6b43' } };
const linen = { material: 'fabric', color: '#b9a582' };

export const FURNITURE_MATERIALS: readonly FurnitureMaterialDef[] = [
  {
    id: 'wood',
    label: 'Wood',
    color: '#a9794f',
    surface: 'wood',
    price: 1.6,
    weight: 0.65,
    worlds: { station: { material: 'plastic', color: '#d9dee3' }, lunar: { material: 'metal' }, 'sci-fi': { material: 'plastic', color: '#d9dee3' } },
  },
  {
    id: 'painted',
    label: 'Painted wood',
    color: '#e9e4d8',
    surface: 'painted',
    price: 1.9,
    weight: 0.65,
    worlds: { primitive: { material: 'wood' } },
  },
  { id: 'metal', label: 'Steel', color: '#a7b2bf', surface: 'metal', price: 9, weight: 7.8, worlds: old },
  { id: 'iron', label: 'Wrought iron', color: '#3c3f45', surface: 'iron', price: 7, weight: 7.6 },
  { id: 'brass', label: 'Brass', color: '#c49a4a', surface: 'metal', price: 14, weight: 8.5 },
  { id: 'glass', label: 'Glass', color: '#b9d8dc', surface: 'glass', price: 4, weight: 2.5 },
  { id: 'stone', label: 'Stone', color: '#b5b0a6', surface: 'stone', price: 3, weight: 2.6 },
  { id: 'ceramic', label: 'Ceramic', color: '#f1f0ec', surface: 'ceramic', price: 3.4, weight: 2.3, worlds: { primitive: { material: 'stone' } } },
  {
    id: 'plastic',
    label: 'Plastic',
    color: '#e3e6e8',
    surface: 'plastic',
    price: 1.2,
    weight: 1,
    worlds: { ...woodInstead, industrial: { material: 'painted' } },
  },
  { id: 'fabric', label: 'Fabric', color: '#5c7c89', surface: 'fabric', price: 0.9, weight: 0.08, worlds: { primitive: linen } },
  { id: 'leather', label: 'Leather', color: '#7a4a32', surface: 'leather', price: 2.2, weight: 0.1 },
  { id: 'glow', label: 'Glowing', color: '#ffe2ae', surface: 'glow', price: 2, weight: 0.3 },
];

// ------------------------------------------------------------------------------------------------- starting points

type Draft = Omit<FurniturePart, 'id'>;
const slot = (label: string, material: string, color?: string): FurnitureSlot => ({
  label,
  material,
  color: color ?? FURNITURE_MATERIALS.find((m) => m.id === material)!.color,
});
const p = (
  kind: string,
  [x, y, z]: [number, number, number],
  [w, h, d]: [number, number, number],
  slotId: string,
  more: Partial<Draft> = {},
): Draft => ({ kind, x, y, z, w, h, d, slot: slotId, ...more });
const starter = (id: string, label: string, words: string[], slots: Record<string, FurnitureSlot>, parts: Draft[]): FurnitureStarterDef => ({
  id,
  label,
  words,
  design: {
    format: FURNITURE_FORMAT,
    version: 1,
    id,
    name: label,
    slots,
    parts: parts.map((q, i) => ({ id: `p${i + 1}`, ...q })),
  },
});
const WOOD = { wood: slot('Wood', 'wood') };
const SOFT = { ...WOOD, cover: slot('Cover', 'fabric') };
const KNOBS = { ...WOOD, trim: slot('Handles', 'metal') };

export const FURNITURE_STARTERS: readonly FurnitureStarterDef[] = [
  starter('chair', 'Chair', ['chair', 'seat'], WOOD, [
    p('legs', [0, 0, 0], [0.44, 0.42, 0.44], 'wood', { opts: { t: 0.04 } }),
    p('seat', [0, 0.42, 0], [0.46, 0.035, 0.46], 'wood'),
    p('slats', [0, 0.455, -0.21], [0.42, 0.4, 0.022], 'wood', { opts: { n: 5, t: 0.03 } }),
    p('panel', [0, 0.855, -0.21], [0.46, 0.06, 0.03], 'wood'),
  ]),
  starter('armchair', 'Armchair', ['armchair', 'easy chair', 'recliner'], SOFT, [
    p('legs', [0, 0, 0], [0.74, 0.12, 0.7], 'wood'),
    p('block', [0, 0.12, 0], [0.82, 0.18, 0.78], 'cover'),
    p('cushion', [0, 0.3, 0.07], [0.56, 0.14, 0.62], 'cover'),
    p('backrest', [0, 0.3, -0.31], [0.58, 0.56, 0.16], 'cover'),
    p('armrest', [-0.345, 0.3, 0], [0.13, 0.28, 0.76], 'cover', { mirror: true, opts: { solid: true } }),
  ]),
  starter('sofa', 'Sofa', ['sofa', 'couch', 'settee', 'loveseat'], SOFT, [
    p('legs', [0, 0, 0], [1.9, 0.12, 0.76], 'wood'),
    p('block', [0, 0.12, 0], [2, 0.18, 0.86], 'cover'),
    p('cushion', [0, 0.3, 0.08], [1.72, 0.14, 0.68], 'cover', { opts: { n: 3 } }),
    p('backrest', [0, 0.3, -0.34], [1.74, 0.54, 0.18], 'cover', { opts: { n: 3 } }),
    p('armrest', [-0.93, 0.3, 0], [0.14, 0.28, 0.84], 'cover', { mirror: true, opts: { solid: true } }),
  ]),
  starter('bench', 'Bench', ['bench', 'pew', 'settle'], WOOD, [
    p('legs', [0, 0, 0], [1.3, 0.41, 0.34], 'wood', { opts: { t: 0.06 } }),
    p('frame', [0, 0.34, 0], [1.28, 0.07, 0.32], 'wood'),
    p('seat', [0, 0.41, 0], [1.4, 0.04, 0.4], 'wood'),
  ]),
  starter('stool', 'Stool', ['stool', 'footstool', 'bar stool'], WOOD, [
    p('legs', [0, 0, 0], [0.28, 0.42, 0.28], 'wood', { opts: { t: 0.035, round: true } }),
    p('seat', [0, 0.42, 0], [0.38, 0.04, 0.38], 'wood', { opts: { round: true } }),
  ]),
  starter(
    'bed',
    'Bed',
    ['bed', 'bunk', 'cot', 'bedstead'],
    { ...WOOD, mattress: slot('Mattress', 'fabric', '#f3ece0'), cover: slot('Blanket', 'fabric', '#6c8299') },
    [
      p('legs', [0, 0, 0], [1.44, 0.14, 2], 'wood', { opts: { t: 0.07 } }),
      p('block', [0, 0.14, 0], [1.5, 0.13, 2.04], 'wood'),
      p('mattress', [0, 0.27, 0.01], [1.4, 0.24, 1.94], 'mattress', { trim: 'cover' }),
      p('headboard', [0, 0, -1.05], [1.54, 1, 0.07], 'wood'),
    ],
  ),
  starter('table', 'Table', ['table', 'dining table'], WOOD, [
    p('legs', [0, 0, 0], [1.34, 0.71, 0.74], 'wood', { opts: { t: 0.065 } }),
    p('frame', [0, 0.62, 0], [1.3, 0.09, 0.7], 'wood'),
    p('top', [0, 0.71, 0], [1.5, 0.035, 0.85], 'wood'),
  ]),
  starter('round-table', 'Round table', ['round table', 'cafe table', 'bistro table'], { ...WOOD, metal: slot('Base', 'metal') }, [
    p('pedestal', [0, 0, 0], [0.5, 0.71, 0.5], 'metal'),
    p('top', [0, 0.71, 0], [0.8, 0.035, 0.8], 'wood', { opts: { round: true } }),
  ]),
  starter('coffee-table', 'Coffee table', ['coffee table', 'low table', 'side table'], WOOD, [
    p('legs', [0, 0, 0], [0.98, 0.38, 0.5], 'wood'),
    p('panel', [0, 0.14, 0], [0.9, 0.02, 0.46], 'wood'),
    p('top', [0, 0.38, 0], [1.1, 0.035, 0.6], 'wood'),
  ]),
  starter('desk', 'Desk', ['desk', 'writing desk', 'workstation'], KNOBS, [
    p('legs', [0, 0, 0], [1.26, 0.71, 0.58], 'wood'),
    p('drawers', [0.42, 0.25, 0], [0.36, 0.46, 0.54], 'wood', { trim: 'trim', opts: { n: 3 } }),
    p('top', [0, 0.71, 0], [1.35, 0.035, 0.66], 'wood', { opts: { work: true } }),
  ]),
  starter('bookcase', 'Bookcase', ['bookcase', 'bookshelf', 'shelf', 'shelves', 'rack'], WOOD, [
    p('shelves', [0, 0, 0], [0.95, 1.8, 0.32], 'wood', { opts: { n: 5 } }),
  ]),
  starter('cabinet', 'Cabinet', ['cabinet', 'cupboard', 'sideboard', 'dresser', 'wardrobe', 'closet'], KNOBS, [
    p('legs', [0, 0, 0], [1.1, 0.12, 0.4], 'wood'),
    p('doors', [0, 0.12, 0], [1.2, 0.7, 0.45], 'wood', { trim: 'trim', opts: { n: 3 } }),
    p('top', [0, 0.82, 0], [1.24, 0.03, 0.48], 'wood'),
  ]),
  starter('drawers', 'Chest of drawers', ['drawers', 'chest of drawers', 'nightstand', 'bedside table'], KNOBS, [
    p('legs', [0, 0, 0], [0.74, 0.1, 0.4], 'wood'),
    p('drawers', [0, 0.1, 0], [0.8, 0.8, 0.45], 'wood', { trim: 'trim', opts: { n: 4 } }),
    p('top', [0, 0.9, 0], [0.84, 0.03, 0.48], 'wood'),
  ]),
  starter('counter', 'Counter', ['counter', 'kitchen counter', 'worktop', 'bar', 'island'], { ...KNOBS, stone: slot('Worktop', 'stone') }, [
    p('doors', [0, 0, 0], [1.5, 0.87, 0.58], 'wood', { trim: 'trim', opts: { n: 3 } }),
    p('top', [0, 0.87, 0.01], [1.54, 0.04, 0.64], 'stone'),
  ]),
  starter('washstand', 'Washstand', ['washstand', 'sink', 'basin', 'vanity'], { ...KNOBS, basin: slot('Basin', 'ceramic') }, [
    p('doors', [0, 0, 0], [0.7, 0.76, 0.46], 'wood', { trim: 'trim', opts: { n: 2 } }),
    p('basin', [0, 0.76, 0], [0.6, 0.1, 0.42], 'basin', { trim: 'trim' }),
  ]),
  starter(
    'lamp',
    'Floor lamp',
    ['lamp', 'floor lamp', 'light', 'lantern'],
    { metal: slot('Stand', 'metal', '#3f4650'), shade: slot('Shade', 'glow') },
    [p('lamp', [0, 0, 0], [0.36, 1.55, 0.36], 'metal', { trim: 'shade' })],
  ),
];

// ----------------------------------------------------------------------------------------------------------- book

const index = <T extends { id: string }>(list: readonly T[]) => new Map(list.map((e) => [e.id, e]));

export function furnitureBook(
  parts: readonly FurniturePartDef[] = FURNITURE_PARTS,
  materials: readonly FurnitureMaterialDef[] = FURNITURE_MATERIALS,
  starters: readonly FurnitureStarterDef[] = FURNITURE_STARTERS,
): FurnitureBook {
  const [byPart, byMaterial] = [index(parts), index(materials)];
  return {
    part: (id) => byPart.get(id),
    material: (id) => byMaterial.get(id),
    parts: () => parts,
    materials: () => materials,
    starters: () => starters,
  };
}
export const BUILTIN_FURNITURE = furnitureBook();

const books = new WeakMap<object, FurnitureBook>();
/** The parts, materials and starting points of a game, with what its packs add. */
export function furnitureBookOf(content: Game['content']): FurnitureBook {
  let book = books.get(content);
  if (!book) {
    const all = <T>(id: string) => content.customRegistry<T & { id: string }>(id)?.all() as readonly T[] | undefined;
    book = furnitureBook(
      all<FurniturePartDef>('furniture-parts'),
      all<FurnitureMaterialDef>('furniture-materials'),
      all<FurnitureStarterDef>('furniture-starters'),
    );
    books.set(content, book);
  }
  return book;
}

// ------------------------------------------------------------------------------------------------------- geometry

export const optionOf = (def: FurniturePartDef | undefined, part: Pick<FurniturePart, 'opts'>, id: string): number | boolean | undefined => {
  const o = def?.options?.find((q) => q.id === id);
  const v = part.opts?.[id];
  if (!o) return typeof v === 'string' ? undefined : v;
  if (o.type === 'flag') return typeof v === 'boolean' ? v : o.default;
  return typeof v === 'number' ? Math.max(o.min, Math.min(o.max, v)) : o.default;
};

/** Round a point and a footprint a quarter turn at a time, the way the views turn props. */
export const turned = (x: number, z: number, t: Turns = 0): { x: number; z: number } =>
  t === 0 ? { x, z } : t === 1 ? { x: z, z: -x } : t === 2 ? { x: -x, z: -z } : { x: -z, z: x };

function solidsOfPart(part: FurniturePart, book: FurnitureBook): DesignSolid[] {
  const base = { slot: part.slot, part: part.id };
  const turns = part.turns ?? 0;
  const swap = turns % 2 === 1;
  // The part's own width and depth, before it is turned.
  const [w, h, d] = swap ? [part.d, part.h, part.w] : [part.w, part.h, part.d];
  if (part.kind === PROP_PART) {
    const prop = typeof part.opts?.prop === 'string' ? part.opts.prop : 'crates';
    return [{ s: 'prop', x: part.x, y: part.y, z: part.z, w: part.w, h, d: part.d, shade: 0, prop, turns, ...base }];
  }
  const def = book.part(part.kind);
  // A part from a pack that isn't here: still something to see and sit on.
  if (!def) return [{ s: 'box', x: part.x, y: part.y, z: part.z, w: part.w, h, d: part.d, shade: 0, ...base }];
  const out: DesignSolid[] = [];
  for (const r of def.recipe) {
    if (r.when && !optionOf(def, part, r.when)) continue;
    if (r.unless && optionOf(def, part, r.unless)) continue;
    const count = typeof r.repeat?.n === 'string' ? Number(optionOf(def, part, r.repeat.n) ?? 1) : (r.repeat?.n ?? 1);
    const n = r.repeat ? Math.max(0, Math.min(FURNITURE_LIMITS.repeat, Math.round(count))) : 1;
    const along = r.repeat?.along;
    const size = { x: along === 'x' ? w / n : w, y: along === 'y' ? h / n : h, z: along === 'z' ? d / n : d };
    const len = (v: Length | undefined, of: number): number => {
      if (v === undefined) return 0;
      if (typeof v === 'number') return v;
      const o = v[2] ? Number(optionOf(def, part, v[2]) ?? 0) : 0;
      return v[0] * of + (v[1] ?? 0) + o * (v[3] ?? 1);
    };
    const sw = len(r.w, size.x);
    const sh = len(r.h, size.y);
    const sd = len(r.d, size.z);
    if (sw <= 0 || sh <= 0 || sd <= 0) continue;
    const taper = typeof r.taper === 'string' ? Number(optionOf(def, part, r.taper) ?? 1) : r.taper;
    for (let i = 0; i < n; i++) {
      const lx = len(r.x, size.x) + (along === 'x' ? (i + 0.5) * size.x - w / 2 : 0);
      const ly = len(r.y, size.y) + (along === 'y' ? i * size.y : 0);
      const lz = len(r.z, size.z) + (along === 'z' ? (i + 0.5) * size.z - d / 2 : 0);
      const at = turned(lx, lz, turns);
      out.push({
        s: r.s,
        x: part.x + at.x,
        y: part.y + ly,
        z: part.z + at.z,
        w: swap ? sd : sw,
        h: sh,
        d: swap ? sw : sd,
        shade: r.shade ?? 0,
        ...(taper !== undefined && taper !== 1 ? { taper } : {}),
        ...base,
        ...(r.trim && part.trim ? { slot: part.trim } : {}),
      });
    }
  }
  return out;
}

const mirrored = (s: DesignSolid): DesignSolid => ({ ...s, x: -s.x, ...(s.turns && s.turns % 2 ? { turns: (4 - s.turns) as Turns } : {}) });

/** Every solid of a design, in metres. */
export function designSolids(design: FurnitureDesign, book: FurnitureBook = BUILTIN_FURNITURE): DesignSolid[] {
  const out: DesignSolid[] = [];
  for (const part of design.parts) {
    const own = solidsOfPart(part, book);
    out.push(...own);
    if (part.mirror) out.push(...own.map(mirrored));
    if (out.length > FURNITURE_LIMITS.solids) return out.slice(0, FURNITURE_LIMITS.solids);
  }
  return out;
}

export interface DesignBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}
export function boxOfSolids(solids: readonly Pick<DesignSolid, 'x' | 'y' | 'z' | 'w' | 'h' | 'd'>[]): DesignBox {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const s of solids) {
    b.minX = Math.min(b.minX, s.x - s.w / 2);
    b.maxX = Math.max(b.maxX, s.x + s.w / 2);
    b.minY = Math.min(b.minY, s.y);
    b.maxY = Math.max(b.maxY, s.y + s.h);
    b.minZ = Math.min(b.minZ, s.z - s.d / 2);
    b.maxZ = Math.max(b.maxZ, s.z + s.d / 2);
  }
  return solids.length ? b : { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
}
/** Width, height and depth over all. */
export function designSize(design: FurnitureDesign, book?: FurnitureBook): { w: number; h: number; d: number } {
  const b = boxOfSolids(designSolids(design, book));
  return { w: b.maxX - b.minX, h: b.maxY, d: b.maxZ - b.minZ };
}

/** What can be done with it: what the design says, or what its parts are for. */
export function designUses(design: FurnitureDesign, book: FurnitureBook = BUILTIN_FURNITURE): FurnitureUse[] {
  if (design.uses) return design.uses;
  const out: FurnitureUse[] = [];
  for (const part of design.parts) {
    const def = book.part(part.kind);
    const gives = def?.gives;
    if (!gives) continue;
    const at: FurnitureUse = {
      kind: gives.use,
      x: part.x,
      y: part.y + part.h * (gives.top ?? 1),
      z: part.z,
      w: part.w,
      d: part.d,
      ...(part.turns ? { turns: part.turns } : {}),
    };
    const more = Object.entries(gives.also ?? {}).filter(([option]) => optionOf(def, part, option) === true);
    for (const kind of [gives.use, ...more.map(([, k]) => k)]) {
      out.push({ ...at, kind });
      if (part.mirror) out.push({ ...at, kind, x: -at.x, ...(at.turns && at.turns % 2 ? { turns: (4 - at.turns) as Turns } : {}) });
    }
  }
  return out.slice(0, FURNITURE_LIMITS.uses);
}

/** How many people fit side by side on a seat or mattress. */
export const placesOn = (use: Pick<FurnitureUse, 'kind' | 'w' | 'd' | 'turns'>): number => {
  const across = (use.turns ?? 0) % 2 ? use.d : use.w;
  return use.kind === 'sit' ? Math.max(1, Math.floor((across + 0.08) / 0.56)) : use.kind === 'lie' ? (across >= 1.2 ? 2 : 1) : 1;
};

/** The materials as they are in a world: a plastic chair is a wooden one where there is no plastic. */
export function slotsInWorld(
  design: FurnitureDesign,
  kit: string | null | undefined,
  book: FurnitureBook = BUILTIN_FURNITURE,
): Record<string, FurnitureSlot> {
  if (!design.matchWorld || !kit) return design.slots;
  return Object.fromEntries(
    Object.entries(design.slots).map(([id, s]) => {
      const swap = book.material(s.material)?.worlds?.[kit];
      const to = swap && book.material(swap.material);
      return [id, to ? { ...s, material: to.id, color: swap.color ?? to.color } : s];
    }),
  );
}

// ------------------------------------------------------------------------------------------------ reading it back

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .trim()
        .slice(0, max)
    : '';
const metres = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * 1000) / 1000 : null;
const quarter = (v: unknown): Turns => (typeof v === 'number' && Number.isFinite(v) ? ((((Math.round(v) % 4) + 4) % 4) as Turns) : 0);
const HEX = /^#[0-9a-f]{6}$/i;
const KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
/** Names that would reach an object's prototype instead of its entries. */
const safeKey = (v: unknown): v is string => typeof v === 'string' && KEY.test(v) && v !== 'constructor' && v !== 'prototype';

/**
 * A design from a file, a pack, a save or a model, made safe: known fields only, sizes within limits, at least one
 * part. `notes` says in words what had to be changed or left out.
 */
export function readFurnitureDesign(raw: unknown, book: FurnitureBook = BUILTIN_FURNITURE): { design: FurnitureDesign | null; notes: string[] } {
  const notes: string[] = [];
  if (!isObj(raw)) return { design: null, notes: ['This is not a furniture design.'] };
  if (raw.format !== undefined && raw.format !== FURNITURE_FORMAT) return { design: null, notes: ['This is not a furniture design.'] };
  if (typeof raw.version === 'number' && raw.version > 1) return { design: null, notes: ['This design was made with a newer version of LifeSim.'] };
  const { minM, maxM } = FURNITURE_LIMITS;

  const slots: Record<string, FurnitureSlot> = {};
  for (const [id, s] of Object.entries(isObj(raw.slots) ? raw.slots : {})) {
    if (!safeKey(id) || !isObj(s) || Object.keys(slots).length >= FURNITURE_LIMITS.slots) continue;
    const known = book.material(typeof s.material === 'string' ? s.material : '');
    if (!known) notes.push(`Material “${text(s.material, 40) || '?'}” isn’t installed, so wood is used.`);
    const material = known ?? book.material('wood') ?? book.materials()[0]!;
    slots[id] = {
      label: text(s.label, 40) || material.label,
      material: material.id,
      color: typeof s.color === 'string' && HEX.test(s.color) ? s.color.toLowerCase() : material.color,
    };
  }
  if (!Object.keys(slots).length) slots.main = { label: 'Main', material: 'wood', color: book.material('wood')?.color ?? '#a9794f' };
  const first = Object.keys(slots)[0]!;

  const parts: FurniturePart[] = [];
  const ids = new Set<string>();
  const list = Array.isArray(raw.parts) ? raw.parts : [];
  if (list.length > FURNITURE_LIMITS.parts) notes.push(`Only the first ${FURNITURE_LIMITS.parts} parts are kept.`);
  for (const q of list.slice(0, FURNITURE_LIMITS.parts)) {
    if (!isObj(q) || !safeKey(q.kind)) {
      notes.push('A part without a kind was left out.');
      continue;
    }
    const def = book.part(q.kind);
    if (!def && q.kind !== PROP_PART) notes.push(`Part “${q.kind}” isn’t installed, so it shows as a plain block.`);
    const size = [metres(q.w ?? def?.size.w, minM, maxM), metres(q.h ?? def?.size.h, minM, maxM), metres(q.d ?? def?.size.d, minM, maxM)];
    const at = [metres(q.x ?? 0, -maxM, maxM), metres(q.y ?? 0, 0, maxM), metres(q.z ?? 0, -maxM, maxM)];
    if ([...size, ...at].some((v) => v === null)) {
      notes.push(`A part (“${def?.label ?? q.kind}”) without a proper size was left out.`);
      continue;
    }
    let id = safeKey(q.id) ? q.id : `p${parts.length + 1}`;
    for (let i = 2; ids.has(id); i++) id = `p${parts.length + i}`;
    ids.add(id);
    const opts: Record<string, number | boolean | string> = {};
    for (const o of def?.options ?? []) {
      const v = isObj(q.opts) ? q.opts[o.id] : undefined;
      if (v === undefined) continue;
      const clean = optionOf(def, { opts: { [o.id]: v as number } }, o.id)!;
      if (typeof clean !== 'number' || Number.isFinite(clean)) opts[o.id] = clean;
    }
    if (q.kind === PROP_PART) opts.prop = isObj(q.opts) && safeKey(q.opts.prop) ? q.opts.prop : 'crates';
    const turns = quarter(q.turns);
    parts.push({
      id,
      kind: q.kind,
      x: at[0]!,
      y: at[1]!,
      z: at[2]!,
      w: size[0]!,
      h: size[1]!,
      d: size[2]!,
      ...(turns ? { turns } : {}),
      ...(q.mirror === true ? { mirror: true as const } : {}),
      slot: typeof q.slot === 'string' && Object.hasOwn(slots, q.slot) ? q.slot : first,
      ...(typeof q.trim === 'string' && Object.hasOwn(slots, q.trim) ? { trim: q.trim } : {}),
      ...(Object.keys(opts).length ? { opts } : {}),
    });
  }
  if (!parts.length) return { design: null, notes: [...notes, 'The design has no parts.'] };

  let uses: FurnitureUse[] | undefined;
  if (Array.isArray(raw.uses)) {
    uses = [];
    for (const u of raw.uses.slice(0, FURNITURE_LIMITS.uses)) {
      if (!isObj(u) || !FURNITURE_USES.includes(u.kind as FurnitureUseKind)) continue;
      const v = [
        metres(u.x ?? 0, -maxM, maxM),
        metres(u.y, 0, maxM),
        metres(u.z ?? 0, -maxM, maxM),
        metres(u.w, 0.05, maxM),
        metres(u.d, 0.05, maxM),
      ];
      if (v.some((n) => n === null)) continue;
      const turns = quarter(u.turns);
      uses.push({ kind: u.kind as FurnitureUseKind, x: v[0]!, y: v[1]!, z: v[2]!, w: v[3]!, d: v[4]!, ...(turns ? { turns } : {}) });
    }
  }
  const fits = Array.isArray(raw.fits) ? FURNITURE_FIT_TAGS.filter((t) => (raw.fits as unknown[]).includes(t)) : [];
  const price = typeof raw.price === 'number' && Number.isFinite(raw.price) ? Math.round(Math.max(0, Math.min(100_000, raw.price))) : undefined;
  return {
    design: {
      format: FURNITURE_FORMAT,
      version: 1,
      id: safeKey(raw.id) ? raw.id : 'design',
      name: text(raw.name, 64) || 'Custom furniture',
      parts,
      slots,
      ...(uses ? { uses } : {}),
      ...(raw.matchWorld === true ? { matchWorld: true } : {}),
      ...(fits.length ? { fits } : {}),
      ...(text(raw.era, 32) ? { era: text(raw.era, 32) } : {}),
      ...(text(raw.author, 48) ? { author: text(raw.author, 48) } : {}),
      ...(price !== undefined ? { price } : {}),
    },
    notes: [...new Set(notes)],
  };
}

const finite = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined;
const { maxM: MAX } = FURNITURE_LIMITS;

/** A kind of part as a pack describes it. */
export function readFurniturePart(raw: unknown): { def: FurniturePartDef | null; problems: string[] } {
  const problems: string[] = [];
  if (!isObj(raw) || !safeKey(raw.id)) return { def: null, problems: ['needs an id'] };
  const label = text(raw.label, 40);
  if (!label) problems.push('needs a label');
  const size = isObj(raw.size) ? raw.size : {};
  const [w, h, d] = [metres(size.w, 0.01, MAX), metres(size.h, 0.01, MAX), metres(size.d, 0.01, MAX)];
  if (w === null || h === null || d === null) problems.push('needs a size with w, h and d in metres');

  const options: PartOption[] = [];
  for (const o of Array.isArray(raw.options) ? raw.options.slice(0, 12) : []) {
    if (!isObj(o) || !safeKey(o.id)) problems.push('has an option without an id');
    else if (typeof o.default === 'boolean') options.push(flag(o.id, text(o.label, 40) || o.id, o.default));
    else {
      const [min, max, def] = [finite(o.min, -100, 100), finite(o.max, -100, 100), finite(o.default, -100, 100)];
      if (min === undefined || max === undefined || def === undefined || min > def || def > max)
        problems.push(`option “${o.id}” needs min, max and a default between them`);
      else options.push(number(o.id, text(o.label, 40) || o.id, min, max, finite(o.step, 0.001, 100) ?? (max - min) / 20, def));
    }
  }
  const has = (v: unknown): v is string => options.some((o) => o.id === v);
  const length = (v: unknown, where: string): Length | undefined => {
    if (v === undefined) return undefined;
    const plain = finite(v, -MAX, MAX);
    if (plain !== undefined) return plain;
    if (Array.isArray(v) && v.length >= 1 && v.length <= 4) {
      const [share, more, option, times] = [finite(v[0], -4, 4), finite(v[1] ?? 0, -MAX, MAX), v[2], finite(v[3] ?? 1, -10, 10)];
      if (share !== undefined && more !== undefined && times !== undefined && (option === undefined || has(option)))
        return option === undefined ? [share, more] : [share, more, option, times];
    }
    problems.push(`${where} must be metres, or [share of the size, metres, option, times]`);
    return undefined;
  };

  const recipe: RecipeSolid[] = [];
  const list = Array.isArray(raw.recipe) ? raw.recipe : [];
  if (!list.length || list.length > FURNITURE_LIMITS.recipe) problems.push(`needs a recipe of 1 to ${FURNITURE_LIMITS.recipe} solids`);
  for (const [i, r] of list.slice(0, FURNITURE_LIMITS.recipe).entries()) {
    const where = `recipe[${i}]`;
    if (!isObj(r) || (r.s !== 'box' && r.s !== 'cyl' && r.s !== 'ball')) {
      problems.push(`${where}.s must be box, cyl or ball`);
      continue;
    }
    for (const k of ['when', 'unless'] as const) if (r[k] !== undefined && !has(r[k])) problems.push(`${where}.${k} must be one of its options`);
    const [sw, sh, sd] = [length(r.w, `${where}.w`), length(r.h, `${where}.h`), length(r.d, `${where}.d`)];
    if (sw === undefined || sh === undefined || sd === undefined) {
      problems.push(`${where} needs w, h and d`);
      continue;
    }
    const again = isObj(r.repeat) ? r.repeat : null;
    const n = again && (has(again.n) ? again.n : finite(again.n, 1, FURNITURE_LIMITS.repeat));
    if (r.repeat !== undefined && (!n || !['x', 'y', 'z'].includes(again?.along as string)))
      problems.push(`${where}.repeat needs along (x, y or z) and n`);
    const [x, y, z] = [length(r.x, `${where}.x`), length(r.y, `${where}.y`), length(r.z, `${where}.z`)];
    const taper = has(r.taper) ? r.taper : finite(r.taper, 0, 4);
    recipe.push({
      s: r.s,
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(z !== undefined ? { z } : {}),
      w: sw,
      h: sh,
      d: sd,
      ...(finite(r.shade, -1, 1) !== undefined ? { shade: r.shade as number } : {}),
      ...(r.trim === true ? { trim: true as const } : {}),
      ...(taper !== undefined ? { taper } : {}),
      ...(has(r.when) ? { when: r.when } : {}),
      ...(has(r.unless) ? { unless: r.unless } : {}),
      ...(n ? { repeat: { along: again!.along as 'x' | 'y' | 'z', n } } : {}),
    });
  }
  const gives = isObj(raw.gives) ? raw.gives : null;
  if (gives && !FURNITURE_USES.includes(gives.use as FurnitureUseKind)) problems.push(`gives.use must be one of ${FURNITURE_USES.join(', ')}`);
  const also = Object.entries(isObj(gives?.also) ? gives.also : {});
  for (const [option, use] of also)
    if (!has(option) || !FURNITURE_USES.includes(use as FurnitureUseKind)) problems.push(`gives.also.${option} must be an option of it, with a use`);
  if (problems.length) return { def: null, problems };
  return {
    def: {
      id: raw.id,
      label,
      group: text(raw.group, 32) || 'More',
      size: { w: w!, h: h!, d: d! },
      ...(options.length ? { options } : {}),
      recipe,
      ...(gives
        ? {
            gives: {
              use: gives.use as FurnitureUseKind,
              top: finite(gives.top, 0, 1) ?? 1,
              ...(also.length ? { also: Object.fromEntries(also) as Record<string, FurnitureUseKind> } : {}),
            },
          }
        : {}),
      ...(text(raw.likes, 40) ? { likes: text(raw.likes, 40) } : {}),
    },
    problems,
  };
}

/** A material as a pack describes it. */
export function readFurnitureMaterial(raw: unknown): { def: FurnitureMaterialDef | null; problems: string[] } {
  if (!isObj(raw) || !safeKey(raw.id)) return { def: null, problems: ['needs an id'] };
  const problems: string[] = [];
  const label = text(raw.label, 40);
  if (!label) problems.push('needs a label');
  const color = typeof raw.color === 'string' && HEX.test(raw.color) ? raw.color.toLowerCase() : null;
  if (!color) problems.push('needs a color such as #a9794f');
  const worlds: Record<string, { material: string; color?: string }> = {};
  for (const [kit, to] of Object.entries(isObj(raw.worlds) ? raw.worlds : {})) {
    if (!safeKey(kit) || !isObj(to) || !safeKey(to.material)) problems.push(`worlds.${kit} needs a material`);
    else worlds[kit] = { material: to.material, ...(typeof to.color === 'string' && HEX.test(to.color) ? { color: to.color.toLowerCase() } : {}) };
  }
  if (problems.length) return { def: null, problems };
  return {
    def: {
      id: raw.id,
      label,
      color: color!,
      surface: text(raw.surface, 32) || 'painted',
      price: finite(raw.price, 0, 10_000) ?? 1.5,
      weight: finite(raw.weight, 0, 30) ?? 0.7,
      ...(safeKey(raw.feet) ? { feet: raw.feet } : {}),
      ...(Object.keys(worlds).length ? { worlds } : {}),
    },
    problems,
  };
}

// ------------------------------------------------------------------------------------------------- changing it

/** Below this a part is a board or a bar: it gets longer with the design, not thicker. */
const THIN = 0.08;

/** The same design at another overall size. Boards keep their thickness. */
export function resizeDesign(
  design: FurnitureDesign,
  to: Partial<{ w: number; h: number; d: number }>,
  book: FurnitureBook = BUILTIN_FURNITURE,
): FurnitureDesign {
  const k = { w: 1, h: 1, d: 1 };
  const { minM, maxM } = FURNITURE_LIMITS;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const grow = (v: number, f: number) => Math.max(minM, Math.min(maxM, v < THIN ? v : v * f));
  const made = (): FurnitureDesign => ({
    ...design,
    parts: design.parts.map((q) => ({
      ...q,
      x: r(q.x * k.w),
      y: r(q.y * k.h),
      z: r(q.z * k.d),
      w: r(grow(q.w, k.w)),
      h: r(grow(q.h, k.h)),
      d: r(grow(q.d, k.d)),
    })),
    ...(design.uses
      ? { uses: design.uses.map((u) => ({ ...u, x: r(u.x * k.w), y: r(u.y * k.h), z: r(u.z * k.d), w: r(u.w * k.w), d: r(u.d * k.d) })) }
      : {}),
  });
  let out = made();
  // Parts that keep their thickness throw the total off a little: a few rounds settle it.
  for (let i = 0; i < 6; i++) {
    const now = designSize(out, book);
    for (const a of ['w', 'h', 'd'] as const) {
      const want = to[a];
      if (want !== undefined && now[a] > 0) k[a] = Math.max(0.05, Math.min(20, k[a] * (Math.max(minM, Math.min(maxM, want)) / now[a])));
    }
    out = made();
  }
  return out;
}

/** Litres of each material, roughly. */
function litres(design: FurnitureDesign, book: FurnitureBook): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of designSolids(design, book)) {
    const material = design.slots[s.slot]?.material ?? 'wood';
    // An existing prop is mostly air.
    const full = s.s === 'prop' ? 0.12 : s.s === 'cyl' ? 0.785 : s.s === 'ball' ? 0.52 : 1;
    // Nobody makes a block of solid wood that thick: big ones are boxes of 2 cm boards.
    const volume = s.w * s.h * s.d;
    const shell = volume - Math.max(0, s.w - 0.04) * Math.max(0, s.h - 0.04) * Math.max(0, s.d - 0.04);
    out.set(material, (out.get(material) ?? 0) + Math.min(volume, shell) * full * 1000);
  }
  return out;
}

/** What it costs to have it made, in the game's money. */
export function designPrice(design: FurnitureDesign, book: FurnitureBook = BUILTIN_FURNITURE): number {
  if (design.price !== undefined) return design.price;
  let sum = 8 + design.parts.length * 3;
  for (const [id, n] of litres(design, book)) sum += n * (book.material(id)?.price ?? 1.5);
  return Math.max(5, Math.min(100_000, Math.round(sum / 5) * 5));
}
export const designWeight = (design: FurnitureDesign, book: FurnitureBook = BUILTIN_FURNITURE): number =>
  Math.round([...litres(design, book)].reduce((kg, [id, n]) => kg + n * (book.material(id)?.weight ?? 0.7), 0) * 10) / 10;

// ------------------------------------------------------------------------------------------------- would it work?

export interface DesignIssue {
  id: 'floating' | 'off-ground' | 'tips' | 'seat-height' | 'no-seat' | 'door' | 'body';
  /** In plain words. */
  text: string;
  /** Which part it is about. */
  part?: string;
  /** The design with this put right, and what the button says. */
  fix?: { label: string; design: FurnitureDesign };
}

const cm = (m: number) => `${Math.round(m * 100)} cm`;
const GAP = 0.012;

/**
 * Whether a design would hold up in a room: it stands, hangs together, can be sat on and can be carried in. Advice
 * only, since a world may well have floating chairs.
 */
export function checkDesign(
  design: FurnitureDesign,
  book: FurnitureBook = BUILTIN_FURNITURE,
  /** `longM`: how long somebody is who can't sit on a seat, such as a centaur. */
  body: { seatHeightM?: number; doorW?: number; doorH?: number; longM?: number } = {},
): DesignIssue[] {
  const out: DesignIssue[] = [];
  const solids = designSolids(design, book);
  if (!solids.length) return out;
  const move = (ids: (id: string) => boolean, by: number): FurnitureDesign => ({
    ...design,
    parts: design.parts.map((q) => (ids(q.id) ? { ...q, y: Math.max(0, Math.round((q.y + by) * 1000) / 1000) } : q)),
    ...(design.uses && ids('*') ? { uses: design.uses.map((u) => ({ ...u, y: Math.max(0, u.y + by) })) } : {}),
  });
  const nameOf = (id: string) => {
    const q = design.parts.find((n) => n.id === id);
    return (q && book.part(q.kind)?.label) || 'Part';
  };

  const low = boxOfSolids(solids).minY;
  if (low > GAP)
    out.push({
      id: 'off-ground',
      text: `It hangs ${cm(low)} above the floor.`,
      fix: { label: 'Set it on the floor', design: move(() => true, -low) },
    });

  const uses = designUses(design, book);
  if (body.longM && uses.some((u) => u.kind === 'sit') && !uses.some((u) => u.kind === 'lie'))
    out.push({ id: 'body', text: `A body ${cm(body.longM)} long can’t sit on this. It needs something to lie down on.` });

  const touch = (a: DesignSolid, b: DesignSolid) =>
    Math.abs(a.x - b.x) <= (a.w + b.w) / 2 + GAP && Math.abs(a.z - b.z) <= (a.d + b.d) / 2 + GAP && a.y <= b.y + b.h + GAP && b.y <= a.y + a.h + GAP;
  const held = new Set<DesignSolid>(solids.filter((s) => s.y <= low + GAP));
  for (const s of held) for (const q of solids) if (!held.has(q) && touch(s, q)) held.add(q);
  const loose = design.parts.filter((q) => solids.some((s) => s.part === q.id) && !solids.some((s) => s.part === q.id && held.has(s)));
  for (const q of loose) {
    const own = solids.filter((s) => s.part === q.id);
    const foot = Math.min(...own.map((s) => s.y));
    const below = solids.filter(
      (s) => held.has(s) && s.y + s.h <= foot && own.some((o) => Math.abs(o.x - s.x) < (o.w + s.w) / 2 && Math.abs(o.z - s.z) < (o.d + s.d) / 2),
    );
    const rest = Math.max(0, ...below.map((s) => s.y + s.h));
    out.push({
      id: 'floating',
      part: q.id,
      text: `${nameOf(q.id)} isn’t attached to anything.`,
      fix: { label: rest > 0 ? 'Rest it on what is below' : 'Set it on the floor', design: move((id) => id === q.id, rest - foot) },
    });
  }

  if (!loose.length) {
    let [mass, mx, mz] = [0, 0, 0];
    for (const s of solids) {
      const kg = s.w * s.h * s.d * (book.material(design.slots[s.slot]?.material ?? 'wood')?.weight ?? 0.7);
      [mass, mx, mz] = [mass + kg, mx + kg * s.x, mz + kg * s.z];
    }
    const feet = boxOfSolids(solids.filter((s) => s.y <= low + GAP));
    const [x, z] = [mx / mass, mz / mass];
    if (x < feet.minX - 0.005 || x > feet.maxX + 0.005 || z < feet.minZ - 0.005 || z > feet.maxZ + 0.005)
      out.push({ id: 'tips', text: 'It would tip over: most of its weight is beside its feet.' });
  }

  const want = body.seatHeightM ?? 0.45;
  for (const u of designUses(design, book)) {
    if (u.kind !== 'sit' && u.kind !== 'lie') continue;
    const under = solids.filter((s) => Math.abs(s.x - u.x) < s.w / 2 + 0.02 && Math.abs(s.z - u.z) < s.d / 2 + 0.02 && s.y + s.h <= u.y + 0.08);
    const top = Math.max(-1, ...under.map((s) => s.y + s.h));
    if (top < u.y - 0.08)
      out.push({ id: 'no-seat', text: u.kind === 'sit' ? 'There is nothing to sit on at the seat.' : 'There is nothing to lie on.' });
    if (u.kind !== 'sit' || out.some((i) => i.id === 'seat-height')) continue;
    if (u.y > want * 1.35 || u.y < want * 0.62)
      out.push({
        id: 'seat-height',
        text: `The seat is ${cm(u.y)} high. ${u.y > want ? 'Feet would dangle' : 'That is hard to get up from'}: about ${cm(want)} suits this body.`,
        fix: {
          label: `Make the seat ${cm(want)} high`,
          design: resizeDesign(design, { h: designSize(design, book).h * (want / u.y) }, book),
        },
      });
  }

  const [doorW, doorH] = [body.doorW ?? 0.86, body.doorH ?? 2.02];
  for (const q of design.parts) {
    // It is carried in as parts, on their sides if need be: the two shorter sides of each have to fit.
    const [a, b] = [q.w, q.h, q.d].sort((m, n) => m - n) as [number, number, number];
    if (a <= doorW && b <= Math.hypot(doorW * 0.4, doorH)) continue;
    out.push({ id: 'door', part: q.id, text: `${nameOf(q.id)} won’t fit through a ${cm(doorW)} door. It would have to be built inside the room.` });
  }
  return out;
}

// -------------------------------------------------------------------------------------------------- in the world

/** A design someone owns, kept with the save so that it lasts whatever happens to the library it came from. */
export interface OwnedDesign {
  design: FurnitureDesign;
  /** What was paid for one of it. */
  paid: number;
  /** How many there are, when there is more than one. */
  made?: number;
}

export const ownedDesigns = (world: World): Readonly<Record<string, OwnedDesign>> =>
  (world.flags.furnitureDesigns as unknown as Record<string, OwnedDesign> | undefined) ?? {};

/** Everything the rest of the game asks about a piece of furniture, worked out from what it is for. */
export interface DesignedFurniture {
  id: string;
  slot: string;
  name: string;
  size: 'medium' | 'bulky';
  decor?: number;
  storage?: { kind: 'closet' | 'general'; capacity: number };
  sellValue?: number;
  design: FurnitureDesign;
}

/** Which kind of furniture it counts as where rooms and shops sort by slot. */
export function slotForDesign(design: FurnitureDesign, book?: FurnitureBook): string {
  const uses = new Set(designUses(design, book).map((u) => u.kind));
  if (uses.has('lie')) return 'bed';
  if (uses.has('sit')) return 'seating';
  if (uses.has('wash')) return 'bath';
  if (uses.has('work')) return 'desk';
  if (uses.has('store')) return 'storage';
  if (uses.has('light')) return 'lighting';
  return uses.has('surface') ? 'table' : 'decor';
}

const defCache = new WeakMap<FurnitureDesign, DesignedFurniture>();
export function furnitureFromDesign(design: FurnitureDesign, book?: FurnitureBook, paid?: number): DesignedFurniture {
  const sellValue = paid !== undefined ? Math.round(paid * 0.5) : undefined;
  const known = defCache.get(design);
  if (known && known.sellValue === sellValue) return known;
  const size = designSize(design, book);
  const stored = designUses(design, book).filter((u) => u.kind === 'store').length;
  const volume = size.w * size.h * size.d;
  const label = design.name.trim();
  const name = /^(an?|the|some|my)\s/i.test(label)
    ? label
    : `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  const def: DesignedFurniture = {
    id: design.id,
    slot: slotForDesign(design, book),
    name,
    size: Math.max(size.w, size.h, size.d) < 0.7 ? 'medium' : 'bulky',
    decor: 1,
    ...(stored ? { storage: { kind: 'general' as const, capacity: Math.max(2, Math.min(40, Math.round(volume * 24))) } } : {}),
    ...(sellValue !== undefined ? { sellValue } : {}),
    design,
  };
  defCache.set(design, def);
  return def;
}

const stamps = new WeakMap<FurnitureDesign, string>();
/** Changes whenever the design does, for whatever keeps a drawing of it. */
export function designStamp(design: FurnitureDesign): string {
  let s = stamps.get(design);
  if (s === undefined) {
    let h = 2166136261;
    const all = JSON.stringify(design);
    for (let i = 0; i < all.length; i++) h = Math.imul(h ^ all.charCodeAt(i), 16777619);
    stamps.set(design, (s = (h >>> 0).toString(36)));
  }
  return s;
}
