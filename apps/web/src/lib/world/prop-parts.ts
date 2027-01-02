import { WILD_PLANTS, type ArchitectureMetrics, type FurnitureFitTag, type GroundLand, type PlantForm, type WorldKitId } from '@lifesim/bundled';
import { buildAirfieldProp, isAirfieldProp, type AirfieldKind } from './airfield-props';
import { buildClimateProp, isClimateProp, type ClimateKind } from './climate-props';
import { buildGasProp, isGasProp, type GasKind } from './gas-props';
import { buildPowerProp, isPowerProp, type PowerKind } from './power-props';
import { bodyFor, carParts } from './car-parts';
import { palletRackParts } from './industry-props';
import { buildWaterProp, isWaterProp, type WaterKind } from './water-props';
import { buildRangeProp, isRangeProp, type RangeKind } from './range-props';
import { buildStoreyProp, isStoreyProp, type StoreyKind } from './storey-props';
import { futureVersion } from './future-props';
import { buildRuined, isRuined, ruinedVersion, type RuinedKind } from './ruined-props';
import {
  birchTree,
  bush,
  cypressTree,
  deadTree,
  domeFloraTree,
  fallenLog,
  fern,
  plantPatch,
  grassTuft,
  oakTree,
  palmTree,
  pineTree,
  pottedPlant,
  reeds,
  streetTree,
  willowTree,
} from './plants';
import type { LeafCut } from './plants';
import { barrenVersion, buildSpaceProp, feyVersion, isSpaceKind, otherworldVersion, type SpaceKind } from './space-props';
import { buildMedieval, isMedieval, medievalVersion, type MedievalKind } from './medieval-props';
import { buildDoorLeafParts, eraPropOverride, propEraForKit, type PropEra } from './era-props';

export { buildDoorLeafParts, propEraForKit, type PropEra };

/**
 * World props described once, in metres, as simple solid parts. The 3D, 2.5D, side and top-down views all draw
 * these same parts, so a sofa has one shape and one size everywhere. Fronts face +Z; Y is up; (0,0,0) is the
 * middle of the footprint on the floor.
 */

/** What a wall, a roof or paving is made of: see `finish-3d.ts`. */
export type WallFinish =
  | 'brick'
  | 'ashlar'
  | 'rubble'
  | 'plaster'
  | 'boards'
  | 'tiles'
  | 'slate'
  | 'thatch'
  | 'setts'
  | 'flags'
  | 'asphalt'
  | 'seamed'
  | 'earth'
  // Furniture: wood along its longest side, woven cloth, hide, bare metal, wrought iron, china or plastic, polished stone.
  | 'grain'
  | 'weave'
  | 'leather'
  | 'metal'
  | 'iron'
  | 'glaze'
  | 'marble';

export interface PropPart {
  /**
   * gable is a pitched roof with its ridge along x; poly is a flat patch of ground; rock is an outline drawn up into a
   * block. What grows is a limb, a clump of leaves, blades out of one root, or one flower on its stem (see plants.ts).
   */
  s: 'box' | 'cyl' | 'ball' | 'poly' | 'gable' | 'rock' | 'limb' | 'leaves' | 'blades' | 'bloom';
  /** Centre x/z and base y. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  /** Hex colour. */
  c: string;
  /** cyl, rock and limb: top size relative to the base. */
  taper?: number;
  /** Lit from inside after dark (lamps, windows, signs). */
  glow?: boolean;
  /** gable: the ridge runs along z instead. */
  across?: boolean;
  /** poly: flat ground outline as [x, z] pairs. rock: its foot, rounded outward all the way, from its own centre. */
  pts?: [number, number][];
  /** rock: colour of the top, for snow or grass. blades: the colour they end in. bloom: its middle. */
  cap?: string;
  /** rock, limb and box: how far the top is set over from the foot. */
  lean?: [number, number];
  /** box: how wide and how deep it is at the top, where that is not as at the foot. */
  top?: [number, number];
  /** box: with plain edges, for what is too small or too hidden for rounded ones to show. A wheel: only its outer face, on another. */
  sharp?: true;
  /** What grows: settles the shape of this one. */
  seed?: number;
  /** leaves: how their edge is cut. */
  cut?: LeafCut;
  /** blades: how many, and whether they are fronds that arch over. */
  n?: number;
  frond?: boolean;
  /** bloom: what kind of flower it is. */
  form?: PlantForm;
  /** Thin, but what makes the thing: drawn as a line however far off it is. */
  line?: true;
  /** Ground that grass grows on. */
  turf?: boolean;
  /** Laid over everything else of the same thing, like a tree's leaves over its boughs. */
  over?: boolean;
  /** Set into or laid on a roof: how far off the ridge is, as [x, up, z]. A flat drawing puts it on last, unless the ridge hides it. */
  laid?: [number, number, number];
  /** Turned about its own middle, in radians: ring walls, stadium wedges, spiral treads, furniture that stands askew. */
  yaw?: number;
  /** What it is made of, where that shows. */
  finish?: WallFinish;
  /** It is part of a small thing that somebody could take away: which one, like `mug.2` for the second mug of this piece. See `small-parts.ts`. */
  bit?: string;
  /** The piece of furniture it is a part of, in a building that is drawn with all that stands in it. One of these for each piece. */
  of?: PieceOf;
  /** Lies flat on an outside wall, a few centimetres thick: only its outer face is worth drawing. For houses further off. */
  flush?: true;
  /** The board or plate a building's name is written on. */
  board?: true;
  /** A board that hangs out over the pavement, with a picture on both sides. */
  hangs?: true;
  /** Translucent window glass so players can see straight inside furnished buildings. */
  glass?: true | number;
  /** Smoke and steam: soft towards its edge, and thinner the older it is. */
  smoke?: true;
  /** Only worth drawing from close by. */
  fine?: true;
  /** A window somebody may have a light on behind: its own number, see `window-light.ts`. */
  pane?: number;
  /** Modular house layer metadata so cutaway views only hide roofs, upper floors and near walls. */
  houseLayer?: {
    level: number;
    role: 'base' | 'floor' | 'stair' | 'wall' | 'roof';
    ext?: boolean;
    facadeOnly?: true;
    axis?: 'x' | 'z';
    lintel?: true;
    /** Volume id inside a composable `MassingGraph` for per-wing cutaway culling. */
    volumeId?: string;
    /** Outward unit normal XZ for radial/polygonal exterior wall segment culling. */
    outNx?: number;
    outNz?: number;
  };
}

/** One piece of furniture in a building: what it is, and where somebody put it. */
export interface PieceOf {
  readonly name: string;
  /** What it is called among the pieces of its room: see `RoomPiece`. */
  key?: string;
  readonly room?: string;
  /** Quarter turns. */
  readonly turns?: number;
  /** Further round than that, in radians. */
  readonly spin?: number;
  /** Somebody's own design, by its id. */
  readonly design?: string;
  /** The middle of it in the building, how wide and deep it is made, how far off its floor, and the wall it hangs on. */
  readonly foot?: { readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly y?: number; readonly wall?: string };
}

export type PropKind =
  | MedievalKind
  | StoreyKind
  | RuinedKind
  | SpaceKind
  | RangeKind
  | AirfieldKind
  | ClimateKind
  | GasKind
  | PowerKind
  | WaterKind
  /** Put together from parts, see `furniture-parts.ts`. */
  | 'design'
  | 'sofa'
  | 'armchair'
  | 'bed'
  | 'plant'
  | 'coffee-table'
  | 'tv'
  | 'bookcase'
  | 'desk'
  | 'chair'
  | 'stool'
  | 'table'
  | 'long-table'
  | 'side-table'
  | 'island'
  | 'game-table'
  | 'card-table'
  | 'kitchen-unit'
  | 'stove'
  | 'sink'
  | 'fridge'
  | 'cafe-counter'
  | 'bar-counter'
  | 'shop-counter'
  | 'goods-shelf'
  | 'pallet-rack'
  | 'clothes-rack'
  | 'toilet'
  | 'bath'
  | 'shower'
  | 'vanity'
  | 'weights'
  | 'treadmill'
  | 'mat'
  | 'rug'
  | 'locker'
  | 'exam-bed'
  | 'cabinet'
  | 'washer'
  | 'dryer'
  | 'crates'
  | 'parcel'
  | 'floor-lamp'
  | 'cave-wall'
  | 'cave-opening'
  | 'cave-exit'
  | 'stalagmite'
  | 'stalactites'
  | 'crystals'
  | 'glowcaps'
  | 'glow-worms'
  | 'cave-pool'
  | 'flat-rock'
  | 'old-camp'
  | 'nightstand'
  | 'wardrobe'
  | 'tree'
  | 'bush'
  | 'pine'
  | 'oak'
  | 'birch'
  | 'palm'
  | 'cypress'
  | 'willow'
  | 'dome-flora'
  | 'rock'
  | 'dead-tree'
  | 'log'
  | 'stump'
  | 'reeds'
  | 'fern'
  | 'flowers'
  | 'grass'
  | 'street-lamp'
  | 'bench'
  | 'backless-bench'
  | 'resting-stall'
  | 'coil-cushion'
  | 'wide-perch'
  | 'standing-desk'
  | 'water-basin'
  | 'bin'
  | 'car'
  | 'bike'
  | 'scooter'
  | 'signpost'
  | 'notice-board'
  | 'law-post'
  | 'trade-stall'
  | 'picture'
  | 'mirror'
  | 'menu-board'
  | 'clock'
  | 'pendant'
  | 'window'
  | 'door';

export interface PropColors {
  wood: string;
  woodDark: string;
  fabric: string;
  accent: string;
  trim: string;
  /** What the world is built from, when that isn't a modern town, and the kind of room this stands in. */
  kit?: WorldKitId;
  room?: string;
  /** What the planet it stands on looks like. */
  land?: GroundLand;
  /** Somebody has been through it: next to nothing left on the shelves. */
  picked?: boolean;
  /** Live shop stockroom fullness ratio (0..1) scaling visible shelf & pallet boxes. */
  stockRatio?: number;
  /** Whose banner it is. */
  flag?: { main: string; trim: string };
}

export const DEFAULT_PROP_COLORS: PropColors = {
  wood: '#a9794f',
  woodDark: '#6b4730',
  fabric: '#5c7c89',
  accent: '#d9925b',
  trim: '#f4f0e8',
};

const METAL = '#a7b2bf';
const DARK = '#2c333f';
const STONE = '#e6dfd4';
const LINEN = '#f3ece0';
const STONE_GREY = '#9a9d9c';
const CAVE_STONE = '#7a7378';
const h0 = (w: number) => w * 0.72;

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mix a hex colour toward white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const k = Math.min(1, Math.abs(amount));
  return `#${hexToRgb(hex)
    .map((v) =>
      Math.round(v + (target - v) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Part of the way from one hex colour to another. */
export function mix(from: string, to: string, k: number): string {
  const [a, b] = [hexToRgb(from), hexToRgb(to)];
  return `#${a
    .map((v, i) =>
      Math.round(v + (b[i]! - v) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Small seeded generator: the same place always looks the same. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow?: boolean): PropPart => ({
  s: 'box',
  x,
  y,
  z,
  w,
  h,
  d,
  c,
  ...(glow ? { glow } : {}),
});
/** These parts are one small thing that can be taken away by itself: a name of `SMALL_KINDS`, a dot and a number. */
export const bit = (name: string, ...parts: PropPart[]): PropPart[] => parts.map((p) => ({ ...p, bit: name }));
/** Marks the board a building's name is written on. */
export const asBoard = (p: PropPart): PropPart => ({ ...p, board: true });
/** The board of a building with a name, whatever built it. */
export const boardOf = (parts: readonly PropPart[]): PropPart | undefined => parts.find((p) => p.board);
export const cyl = (x: number, y: number, z: number, dia: number, h: number, c: string, taper = 1, glow?: boolean): PropPart => ({
  s: 'cyl',
  x,
  y,
  z,
  w: dia,
  h,
  d: dia,
  c,
  taper,
  ...(glow ? { glow } : {}),
});
export const ball = (x: number, y: number, z: number, dia: number, c: string, squash = 1, glow?: boolean): PropPart => ({
  s: 'ball',
  x,
  y,
  z,
  w: dia,
  h: dia * squash,
  d: dia,
  c,
  ...(glow ? { glow } : {}),
});

function legs(w: number, d: number, h: number, c: string, t = 0.06): PropPart[] {
  const x = w / 2 - t;
  const z = d / 2 - t;
  return [box(-x, 0, -z, t, h, t, c), box(x, 0, -z, t, h, t, c), box(-x, 0, z, t, h, t, c), box(x, 0, z, t, h, t, c)];
}

const BOOKS = ['#b5524a', '#4f7ea8', '#d6a84d', '#5d8a66', '#7a5c94', '#c9bda8'];

function shelfRow(w: number, y: number, z: number, maxH: number, rnd: () => number, colors = BOOKS, each = 'book', row = 0): PropPart[] {
  const out: PropPart[] = [];
  let x = -w / 2;
  while (x < w / 2 - 0.08) {
    const bw = 0.07 + rnd() * 0.1;
    if (x + bw > w / 2) break;
    if (rnd() > 0.12)
      out.push({
        ...box(x + bw / 2, y, z, bw * 0.92, maxH * (0.62 + rnd() * 0.34), 0.2, colors[Math.floor(rnd() * colors.length)]!),
        bit: `${each}.${row * 100 + out.length + 1}`,
      });
    x += bw;
  }
  return out;
}

/** Furniture a home can own that says itself what it looks like. */
const OWNABLE = ['table', 'long-table', 'side-table', 'island', 'coffee-table', 'desk', 'cabinet', 'bookcase'] as const satisfies readonly PropKind[];
export const isOwnableShape = (shape: string): shape is (typeof OWNABLE)[number] => (OWNABLE as readonly string[]).includes(shape);

/** A rug with its border, lying on the floor. */
export const rugParts = (w: number, d: number, color: string): PropPart[] => [
  { s: 'box', x: 0, y: 0, z: 0, w, h: 0.014, d, c: shade(color, 0.45) },
  { s: 'box', x: 0, y: 0.006, z: 0, w: Math.max(0.1, w - 0.16), h: 0.014, d: Math.max(0.1, d - 0.16), c: color },
  { s: 'box', x: 0, y: 0.012, z: 0, w: Math.max(0.08, w - 0.5), h: 0.012, d: Math.max(0.08, d - 0.5), c: shade(color, 0.18) },
];

/** Build one prop to a footprint of `w` by `d` metres. */
const SEAT_PROPS = new Set([
  'chair',
  'stool',
  'sofa',
  'armchair',
  'bench',
  'backless-bench',
  'resting-stall',
  'coil-cushion',
  'wide-perch',
  'water-basin',
  'pew',
  'bed',
  'exam-bed',
  'toilet',
]);
const TABLE_PROPS = new Set([
  'table',
  'long-table',
  'side-table',
  'coffee-table',
  'desk',
  'writing-table',
  'game-table',
  'card-table',
  'folding-table',
  'display-table',
  'nightstand',
  'vanity',
]);
const COUNTER_PROPS = new Set([
  'cafe-counter',
  'bar-counter',
  'shop-counter',
  'kitchen-unit',
  'island',
  'stove',
  'sink',
  'machine-bench',
  'workbench',
  'standing-desk',
  'anvil',
]);

/** Scale prop geometry along X, Y, Z. Returns the original array unchanged at (1, 1, 1). */
export function scalePropParts(parts: readonly PropPart[], sx: number, sy: number, sz = sx): PropPart[] {
  if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4 && Math.abs(sz - 1) < 1e-4) return parts as PropPart[];
  return parts.map((p) => {
    const out: PropPart = {
      ...p,
      x: p.x * sx,
      y: p.y * sy,
      z: p.z * sz,
      w: p.w * sx,
      h: p.h * sy,
      d: p.d * sz,
    };
    if (p.lean) out.lean = [p.lean[0] * sx, p.lean[1] * sz];
    if (p.top) out.top = [p.top[0] * sx, p.top[1] * sz];
    if (p.pts) out.pts = p.pts.map(([px, pz]) => [px * sx, pz * sz]);
    if (p.laid) out.laid = [p.laid[0] * sx, p.laid[1] * sy, p.laid[2] * sz];
    return out;
  });
}

/** Vertical scale ratio for a furniture/prop kind under a non-standard architecture profile. */
export function propVerticalScale(kind: string, arch: ArchitectureMetrics): number {
  if (SEAT_PROPS.has(kind)) return Math.max(0.55, Math.min(1.6, arch.seatHeightM / 0.45));
  if (TABLE_PROPS.has(kind)) return Math.max(0.58, Math.min(1.6, arch.tableHeightM / 0.75));
  if (COUNTER_PROPS.has(kind)) return Math.max(0.58, Math.min(1.6, arch.counterHeightM / 0.92));
  if (kind === 'door') return Math.max(0.68, Math.min(1.55, arch.doorHeightM / 2.06));
  return Math.max(0.7, Math.min(1.45, arch.storeyHeightM / 2.8));
}

/** Horizontal footprint scale ratio for furniture under a non-standard architecture profile. */
export function propHorizontalScale(arch: ArchitectureMetrics): number {
  return Math.max(0.74, Math.min(1.4, arch.doorWidthM / 0.9));
}

/** Ergonomic body-plan compatibility tags for a furniture shape. */
export function furnitureFitsOf(shape: string, customFits?: readonly FurnitureFitTag[]): readonly FurnitureFitTag[] {
  if (customFits?.length) return customFits;
  switch (shape) {
    case 'resting-stall':
      return ['quadruped', 'tailed', 'universal'];
    case 'coil-cushion':
      return ['serpentine', 'biped', 'tailed', 'universal'];
    case 'wide-perch':
      return ['winged', 'biped', 'tailed', 'universal'];
    case 'backless-bench':
    case 'bench':
    case 'pew':
      return ['biped', 'tailed', 'winged'];
    case 'water-basin':
      return ['aquatic', 'universal'];
    case 'standing-desk':
    case 'cafe-counter':
    case 'bar-counter':
    case 'shop-counter':
    case 'kitchen-unit':
    case 'stove':
    case 'sink':
    case 'table':
    case 'long-table':
      return ['universal'];
    case 'sofa':
    case 'bed':
    case 'exam-bed':
      return ['biped', 'tailed'];
    case 'chair':
    case 'armchair':
    case 'stool':
    case 'desk':
    case 'writing-table':
    case 'toilet':
      return ['biped'];
    default:
      return ['universal'];
  }
}

export interface ApplianceDoorSpec {
  kind: 'fridge' | 'oven';
  propX: number;
  propZ: number;
  hingeX: number;
  hingeY: number;
  hingeZ: number;
  w: number;
  d: number;
  closedYaw: number;
  openYaw: number;
  hingeAxis: 'y' | 'x';
  storey?: number;
}

/** Local-hinge door leaf parts for hollow `fridge` (left-front Y hinge) and `oven` (bottom-front X hinge) appliances. */
export interface ThrowPillowSpec {
  propX: number;
  propY: number;
  propZ: number;
  restX: number;
  restY: number;
  restZ: number;
  w: number;
  h: number;
  d: number;
  color: string;
  turns: number;
  /** Further round than that, in radians. */
  spin?: number;
  seatKind: 'sofa' | 'armchair';
  propW: number;
  propD: number;
  storey?: number;
  /** The piece it lies on. */
  at?: { room: string; key?: string };
}

/** Pure dynamic throw-pillow placement: slides away on sofas or sets aside beside armchairs while occupied. */
export function computeThrowPillowPos(
  spec: ThrowPillowSpec,
  sitters: readonly { x: number; y: number; z: number }[],
): { x: number; y: number; z: number; yaw: number } {
  const yaw = (spec.turns * Math.PI) / 2 + (spec.spin ?? 0);
  const maxR = Math.max(spec.propW, spec.propD) * 0.62;
  const sitter = sitters.find((s) => Math.abs(s.y - spec.propY) < 1.5 && Math.hypot(s.x - spec.propX, s.z - spec.propZ) <= maxR);
  if (!sitter) return { x: spec.restX, y: spec.restY, z: spec.restZ, yaw };
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const localToWorld = (lx: number, lz: number) => ({
    x: spec.propX + lx * cos + lz * sin,
    z: spec.propZ - lx * sin + lz * cos,
  });
  if (spec.seatKind === 'sofa') {
    const dx = sitter.x - spec.propX;
    const dz = sitter.z - spec.propZ;
    const sitterLocalX = dx * cos - dz * sin;
    const sign = sitterLocalX <= 0 ? 1 : -1;
    const at = localToWorld(sign * (spec.propW / 2 - 0.28), -spec.propD / 2 + 0.36);
    return { x: at.x, y: spec.restY, z: at.z, yaw };
  }
  const at = localToWorld(-spec.propW / 2 - 0.18, 0.08);
  return { x: at.x, y: spec.propY, z: at.z, yaw };
}

export function buildApplianceDoorParts(kind: 'fridge' | 'oven', w: number, d: number): PropPart[] {
  void d;
  if (kind === 'fridge') {
    const dw = Math.max(0.28, w - 0.03);
    return [
      box(dw / 2, 0, 0, dw, 1.12, 0.03, '#eff3f6'),
      box(dw - 0.08, 0.14, 0.032, 0.032, 0.34, 0.032, METAL),
      box(dw * 0.36, 0.66, 0.022, 0.13, 0.16, 0.008, '#f2c14e'),
      // Interior door-shelf bins on the inside face of the open refrigerator door
      box(dw / 2, 0.22, -0.038, dw - 0.1, 0.08, 0.05, '#bae6fd'),
      box(dw / 2, 0.62, -0.038, dw - 0.1, 0.08, 0.05, '#bae6fd'),
    ];
  }
  const ow = Math.max(0.32, w - 0.1);
  return [
    box(0, 0, 0, ow, 0.05, 0.03, '#20262f'),
    box(0, 0.39, 0, ow, 0.05, 0.03, '#20262f'),
    box(-ow / 2 + 0.035, 0.05, 0, 0.07, 0.34, 0.03, '#20262f'),
    box(ow / 2 - 0.035, 0.05, 0, 0.07, 0.34, 0.03, '#20262f'),
    { ...box(0, 0.05, 0, Math.max(0.16, ow - 0.14), 0.34, 0.015, '#1e293b'), glass: true as const },
    box(0, 0.43, 0.03, Math.max(0.24, ow - 0.1), 0.028, 0.028, METAL),
  ];
}

export function buildProp(
  kind: PropKind,
  w: number,
  d: number,
  colors: PropColors = DEFAULT_PROP_COLORS,
  seed = 1,
  opts?: { omitDoor?: boolean; omitPillow?: boolean },
): PropPart[] {
  const { wood, woodDark, fabric, accent, trim } = colors;
  const rnd = seededRandom(seed);
  if (isRangeProp(kind)) return buildRangeProp(kind, w, d);
  if (isAirfieldProp(kind)) return buildAirfieldProp(kind, w, d);
  if (isClimateProp(kind)) return buildClimateProp(kind, w, d);
  if (isPowerProp(kind)) return buildPowerProp(kind, w, d);
  if (isGasProp(kind)) return buildGasProp(kind, w, d);
  if (isWaterProp(kind)) return buildWaterProp(kind, w, d);
  if (isStoreyProp(kind)) return buildStoreyProp(kind, w, d, propEraForKit(colors.kit));
  if (isMedieval(kind)) return buildMedieval(kind, w, d, colors, rnd);
  if (isRuined(kind)) return buildRuined(kind, w, d, colors, rnd);
  if (isSpaceKind(kind)) return buildSpaceProp(kind, w, d, colors, rnd);
  if (colors.kit === 'ruined') {
    const left = ruinedVersion(kind, w, d, colors, rnd);
    if (left) return left;
  }
  if (colors.kit === 'medieval') {
    const old = medievalVersion(kind, w, d, colors, rnd);
    if (old) return old;
  }
  if (colors.kit === 'lunar' || colors.kit === 'martian') {
    const bare = barrenVersion(kind, w, d, colors, rnd);
    if (bare) return bare;
  }
  if (colors.kit === 'fey') {
    const fey = feyVersion(kind, w, d, colors, rnd);
    if (fey) return fey;
  }
  if (colors.kit === 'otherworld') {
    const grown = otherworldVersion(kind, w, d, colors, rnd);
    if (grown) return grown;
  }
  if (colors.kit === 'sci-fi' || colors.kit === 'station' || colors.kit === 'otherworld' || colors.kit === 'lunar' || colors.kit === 'martian') {
    const later = futureVersion(kind, w, d, colors, rnd);
    if (later) return later;
  }
  const era = propEraForKit(colors.kit);
  if (era !== 'modern') {
    const themed = eraPropOverride(kind, w, d, colors, era);
    if (themed) return themed;
  }
  switch (kind) {
    case 'design':
      return [];
    case 'sofa':
    case 'armchair': {
      const seats = kind === 'sofa' ? Math.max(2, Math.round(w / 0.85)) : 1;
      const inner = w - 0.36;
      const parts = [
        ...legs(w, d, 0.1, woodDark),
        box(0, 0.1, 0, w, 0.24, d, shade(fabric, -0.14)),
        box(0, 0.34, -d / 2 + 0.12, w - 0.1, 0.5, 0.22, shade(fabric, -0.06)),
        box(-w / 2 + 0.09, 0.1, 0.02, 0.18, 0.52, d - 0.04, shade(fabric, -0.03)),
        box(w / 2 - 0.09, 0.1, 0.02, 0.18, 0.52, d - 0.04, shade(fabric, -0.03)),
      ];
      for (let i = 0; i < seats; i++) {
        const x = -inner / 2 + (i + 0.5) * (inner / seats);
        parts.push(box(x, 0.34, 0.1, inner / seats - 0.02, 0.13, d - 0.3, shade(fabric, 0.1)));
        parts.push(box(x, 0.47, -d / 2 + 0.29, inner / seats - 0.06, 0.34, 0.13, shade(fabric, 0.05)));
      }
      if (!opts?.omitPillow) {
        const px = kind === 'sofa' ? -inner / 2 + 0.18 : -inner / 2 + 0.16;
        const pz = kind === 'sofa' ? -d / 2 + 0.36 : -d / 2 + 0.34;
        parts.push(...bit('cushion.1', box(px, 0.47, pz, 0.32, 0.28, 0.12, accent)));
      }
      return parts;
    }
    case 'bed':
      return [
        box(0, 0, 0, w, 0.26, d, wood),
        box(0, 0, -d / 2 + 0.05, w + 0.06, 1.02, 0.09, woodDark),
        box(0, 0.26, 0.04, w - 0.08, 0.22, d - 0.14, LINEN),
        box(0, 0.47, d * 0.14, w - 0.03, 0.09, d * 0.68, fabric),
        box(0, 0.5, -d * 0.18, w - 0.03, 0.075, 0.22, shade(fabric, 0.35)),
        ...bit('pillow.1', box(-w * 0.23, 0.48, -d / 2 + 0.36, w * 0.4, 0.13, 0.38, '#ffffff')),
        ...bit('pillow.2', box(w * 0.23, 0.48, -d / 2 + 0.36, w * 0.4, 0.13, 0.38, '#ffffff')),
        ...bit('cushion.1', box(0, 0.5, -d / 2 + 0.64, 0.4, 0.16, 0.16, accent)),
      ];
    case 'plant': {
      const m = Math.min(w, d);
      return pottedPlant(rnd, m, [cyl(0, 0, 0, m * 0.52, 0.34, '#c07a55', 1.3), cyl(0, 0.3, 0, m * 0.6, 0.03, '#4a3527')], 0.32);
    }
    case 'coffee-table':
      return [
        ...legs(w, d, 0.36, woodDark),
        box(0, 0.36, 0, w, 0.06, d, wood),
        ...bit('book.1', box(-w * 0.36, 0.42, 0, 0.24, 0.04, 0.19, '#4f7ea8')),
        ...bit('mug.1', cyl(w * 0.4, 0.42, 0.02, 0.09, 0.1, trim)),
      ];
    case 'tv':
      return [
        box(0, 0, 0, w, 0.46, d, wood),
        box(-w * 0.25, 0.08, d / 2, w * 0.44, 0.3, 0.02, shade(wood, 0.12)),
        box(w * 0.25, 0.08, d / 2, w * 0.44, 0.3, 0.02, shade(wood, 0.12)),
        box(0, 0.46, 0, 0.3, 0.05, 0.18, DARK),
        box(0, 0.51, 0, Math.min(w * 0.86, 1.15), 0.64, 0.05, '#171b23'),
        box(0, 0.54, 0.03, Math.min(w * 0.86, 1.15) - 0.06, 0.58, 0.01, '#3d5672', true),
      ];
    case 'bookcase': {
      const parts = [
        box(0, 0, -d / 2 + 0.02, w, 2, 0.04, woodDark),
        box(-w / 2 + 0.03, 0, 0, 0.06, 2, d, wood),
        box(w / 2 - 0.03, 0, 0, 0.06, 2, d, wood),
      ];
      for (let i = 0; i < 5; i++) {
        const y = 0.06 + i * 0.48;
        parts.push(box(0, y - 0.04, 0, w, 0.04, d, wood));
        if (i < 4) parts.push(...shelfRow(w - 0.16, y, 0, 0.4, rnd, BOOKS, 'book', i));
      }
      return parts;
    }
    case 'goods-shelf': {
      const ratio = colors.stockRatio ?? (colors.picked ? 0.14 : 1);
      const parts = [box(0, 0, 0, w, 0.12, d, shade(METAL, -0.2)), box(0, 0.12, 0, w, 1.42, 0.05, '#dfe5ea')];
      for (let i = 0; i < 3; i++) {
        const y = 0.16 + i * 0.47;
        parts.push(box(0, y - 0.03, 0, w, 0.03, d, METAL));
        const goods = shelfRow(w - 0.08, y, d * 0.24, 0.36, rnd, ['#e2725b', '#f2c14e', '#5fa8a0', '#8fb8de', '#f4efe6', '#9a6fb0'], 'goods', i);
        parts.push(...(ratio < 0.99 ? goods.filter(() => rnd() < Math.max(0.05, ratio)) : goods));
      }
      parts.push(box(0, 1.54, 0, w, 0.12, 0.08, accent));
      return parts;
    }
    case 'pallet-rack':
      return palletRackParts(w, d, colors.stockRatio ?? (colors.picked ? 0.14 : 1));
    case 'desk':
      return [
        ...legs(w, d, 0.7, woodDark),
        box(0, 0.7, 0, w, 0.05, d, wood),
        box(w / 2 - 0.24, 0.12, 0, 0.4, 0.58, d - 0.08, shade(wood, -0.08)),
        box(w / 2 - 0.24, 0.42, d / 2 - 0.03, 0.14, 0.03, 0.03, METAL),
        ...bit(
          'screen.1',
          box(-0.12, 0.75, -d * 0.2, 0.18, 0.08, 0.14, DARK),
          box(-0.12, 0.8, -d * 0.22, 0.54, 0.34, 0.035, '#1c222c'),
          box(-0.12, 0.825, -d * 0.2, 0.49, 0.29, 0.01, '#86c5da', true),
        ),
        ...bit('keyboard.1', box(-0.12, 0.75, d * 0.18, 0.42, 0.02, 0.15, '#d5dbe2')),
        ...bit('mug.1', cyl(w / 2 - 0.16, 0.75, -d * 0.2, 0.1, 0.12, accent)),
      ];
    case 'chair':
      return [...legs(w, d, 0.44, woodDark, 0.045), box(0, 0.42, 0, w, 0.06, d, fabric), box(0, 0.48, -d / 2 + 0.03, w, 0.46, 0.05, wood)];
    case 'stool':
      return [cyl(0, 0, 0, w * 0.7, 0.03, DARK), cyl(0, 0.03, 0, 0.06, 0.6, METAL), cyl(0, 0.62, 0, w, 0.08, fabric)];
    case 'table':
      return [
        cyl(0, 0, 0, w * 0.5, 0.04, DARK),
        cyl(0, 0.04, 0, 0.08, 0.68, DARK),
        cyl(0, 0.71, 0, Math.min(w, d), 0.045, wood),
        // At the edges, where people sit: the middle is free for whatever is put there.
        ...bit('mug.1', cyl(-0.27, 0.755, 0.06, 0.08, 0.09, trim)),
        ...bit('plate.1', cyl(0.27, 0.755, -0.05, 0.13, 0.02, trim)),
      ];
    case 'long-table':
      return [...legs(w, d, 0.7, woodDark, 0.07), box(0, 0.62, 0, w - 0.16, 0.08, d - 0.16, woodDark), box(0, 0.7, 0, w, 0.05, d, wood)];
    case 'side-table':
      return [...legs(w, d, 0.52, woodDark, 0.045), box(0, 0.2, 0, w - 0.08, 0.03, d - 0.08, wood), box(0, 0.52, 0, w, 0.04, d, wood)];
    case 'island': {
      const n = Math.max(2, Math.round(w / 0.45));
      const parts = [
        box(0, 0, 0, w - 0.06, 0.08, d - 0.06, DARK),
        box(0, 0.08, 0, w, 0.79, d, accent),
        box(0, 0.87, 0, w + 0.08, 0.05, d + 0.08, STONE),
      ];
      for (const side of [-1, 1])
        for (let i = 0; i < n; i++)
          parts.push(box(-w / 2 + (i + 0.5) * (w / n), 0.14, (side * d) / 2, w / n - 0.05, 0.66, 0.02, shade(accent, 0.12)));
      return parts;
    }
    case 'game-table': {
      const parts = [cyl(0, 0, 0, w * 0.5, 0.05, woodDark), cyl(0, 0.05, 0, 0.1, 0.63, woodDark), box(0, 0.68, 0, w, 0.06, d, wood)];
      const cell = (Math.min(w, d) * 0.78) / 8;
      for (let r = 0; r < 8; r++)
        for (let c = 0; c < 8; c++)
          if ((r + c) % 2) parts.push(box((c - 3.5) * cell, 0.74, (r - 3.5) * cell, cell, 0.008, cell, '#3b2a20'));
          else parts.push(box((c - 3.5) * cell, 0.74, (r - 3.5) * cell, cell, 0.008, cell, '#f1e6d0'));
      let men = 0;
      for (const [c, r, dark] of [
        [1, 0, 1],
        [3, 0, 1],
        [4, 1, 1],
        [6, 1, 1],
        [2, 6, 0],
        [4, 5, 0],
        [5, 7, 0],
        [3, 7, 0],
      ] as const)
        parts.push(...bit(`chessman.${++men}`, cyl((c - 3.5) * cell, 0.748, (r - 3.5) * cell, cell * 0.6, 0.1, dark ? '#4a3528' : '#fbf6ea', 0.55)));
      return parts;
    }
    case 'card-table':
      return [
        ...legs(w, d, 0.68, woodDark),
        box(0, 0.68, 0, w, 0.07, d, woodDark),
        box(0, 0.75, 0, w - 0.12, 0.012, d - 0.12, '#2f7a52'),
        ...bit('cards.1', box(-0.12, 0.762, 0.05, 0.08, 0.008, 0.12, '#ffffff')),
        ...bit('cards.2', box(-0.02, 0.762, 0.05, 0.08, 0.008, 0.12, '#ffffff')),
        ...bit('cards.3', box(0.14, 0.762, -0.06, 0.08, 0.03, 0.12, '#b5413f')),
        ...bit('chips.1', cyl(0.28, 0.762, 0.12, 0.06, 0.05, '#e0b34c')),
        ...bit('chips.2', cyl(-0.28, 0.762, -0.12, 0.06, 0.07, '#4f7ea8')),
      ];
    case 'kitchen-unit': {
      const n = Math.max(1, Math.round(w / 0.55));
      const parts = [box(0, 0, -0.03, w, 0.08, d - 0.08, DARK), box(0, 0.08, 0, w, 0.78, d, accent), box(0, 0.86, 0.01, w, 0.05, d + 0.03, STONE)];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * (w / n);
        parts.push(box(x, 0.13, d / 2, w / n - 0.05, 0.68, 0.02, shade(accent, 0.12)));
        parts.push(box(x, 0.7, d / 2 + 0.02, 0.16, 0.025, 0.02, METAL));
      }
      parts.push(
        ...bit('jar.1', cyl(-w * 0.3, 0.91, -d * 0.1, 0.14, 0.2, '#c9694f')),
        ...bit('jar.2', cyl(-w * 0.3 + 0.2, 0.91, -d * 0.14, 0.12, 0.16, trim)),
      );
      return parts;
    }
    case 'stove': {
      const ov = opts?.omitDoor;
      return [
        // Lower drawer plinth & side/back walls forming a real hollow oven cavity (y = 0.16..0.62)
        box(0, 0, 0, w, 0.16, d, '#d8dee5'),
        box(0, 0.16, -d / 2 + 0.04, w, 0.46, 0.08, '#2b313b'),
        box(-w / 2 + 0.04, 0.16, 0, 0.08, 0.46, d, '#d8dee5'),
        box(w / 2 - 0.04, 0.16, 0, 0.08, 0.46, d, '#d8dee5'),
        // Oven interior rack
        box(0, 0.34, -0.02, Math.max(0.2, w - 0.18), 0.018, Math.max(0.2, d - 0.2), METAL),
        // Upper control apron & stovetop
        box(0, 0.62, 0, w, 0.28, d, '#d8dee5'),
        ...[-0.3, -0.1, 0.1, 0.3].map((k) => cyl(k * w, 0.76, d / 2 + 0.01, 0.05, 0.05, DARK)),
        box(0, 0.9, 0, w, 0.02, d, '#2b313b'),
        ...(
          [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ] as const
        ).map(([a, b]) => cyl(a * w * 0.23, 0.92, b * d * 0.22, 0.17, 0.02, '#515b68')),
        ...bit('pot.1', cyl(-w * 0.23, 0.94, d * 0.2, 0.2, 0.13, '#c9553f')),
        box(0, 1.62, -d * 0.18, w, 0.12, d * 0.6, METAL),
        box(0, 1.74, -d * 0.3, w * 0.4, 0.7, d * 0.32, shade(METAL, 0.15)),
        ...(!ov
          ? [
              box(0, 0.18, d / 2, w - 0.12, 0.42, 0.02, '#20262f'),
              { ...box(0, 0.24, d / 2 + 0.008, Math.max(0.2, w - 0.28), 0.28, 0.012, '#1e293b'), glass: true as const },
              box(0, 0.66, d / 2 + 0.02, w - 0.16, 0.03, 0.03, METAL),
            ]
          : []),
      ];
    }
    case 'sink':
      return [
        box(0, 0, -0.02, w, 0.08, d - 0.06, DARK),
        box(0, 0.08, 0, w, 0.78, d, accent),
        box(0, 0.13, d / 2, w - 0.06, 0.68, 0.02, shade(accent, 0.12)),
        box(0, 0.86, 0.01, w, 0.05, d + 0.03, STONE),
        box(0, 0.9, 0.02, w * 0.68, 0.015, d * 0.6, '#8fa5b5'),
        box(0, 0.905, 0.02, w * 0.56, 0.014, d * 0.48, '#5f7688'),
        cyl(0, 0.91, -d * 0.36, 0.04, 0.26, METAL),
        box(0, 1.14, -d * 0.24, 0.035, 0.035, 0.18, METAL),
        // Cold/hot supply tails & waste riser connecting cleanly to the back wall.
        cyl(-0.08, 0.16, -d / 2 + 0.03, 0.028, 0.5, '#3b82b8'),
        cyl(0.08, 0.16, -d / 2 + 0.03, 0.028, 0.5, '#c94e3b'),
        cyl(0, 0.28, -d / 2 + 0.04, 0.048, 0.46, '#6d747a'),
      ];
    case 'fridge': {
      const ov = opts?.omitDoor;
      const wallT = 0.08;
      const innerW = Math.max(0.28, w - wallT * 2);
      const innerD = Math.max(0.24, d - 0.16);
      return [
        // Closed lower freezer drawer section (y = 0..0.64)
        box(0, 0, 0, w, 0.64, d, '#dfe6ec'),
        box(0, 0.06, d / 2, w - 0.03, 0.54, 0.025, '#eff3f6'),
        box(-w * 0.36, 0.32, d / 2 + 0.03, 0.03, 0.24, 0.03, METAL),
        // Truly hollow upper refrigerator cavity (y = 0.64..1.82)
        box(0, 0.64, -d / 2 + wallT / 2, w, 1.18, wallT, '#dfe6ec'),
        box(0, 0.66, -d / 2 + wallT + 0.008, innerW, 1.1, 0.016, '#dbeafe'),
        box(0, 0.642, -0.01, innerW, 0.016, innerD, '#cbd5e1'),
        box(-w / 2 + wallT / 2, 0.64, 0, wallT, 1.18, d, '#dfe6ec'),
        box(w / 2 - wallT / 2, 0.64, 0, wallT, 1.18, d, '#dfe6ec'),
        box(0, 1.74, 0, w, wallT, d, '#dfe6ec'),
        // Recessed interior shelves sitting INSIDE the cavity
        box(0, 0.96, -0.02, innerW, 0.022, innerD, '#93c5fd'),
        box(0, 1.32, -0.02, innerW, 0.022, innerD, '#93c5fd'),
        // Closed upper door only when not mounted on a rotatable hinge pivot
        ...(!ov
          ? [
              box(0, 0.66, d / 2, w - 0.03, 1.12, 0.025, '#eff3f6'),
              box(-w * 0.36, 0.86, d / 2 + 0.03, 0.03, 0.32, 0.03, METAL),
              box(w * 0.14, 1.42, d / 2 + 0.025, 0.13, 0.16, 0.006, '#f2c14e'),
            ]
          : []),
      ];
    }
    case 'cafe-counter':
    case 'shop-counter':
    case 'bar-counter': {
      const bar = kind === 'bar-counter';
      const base = bar ? woodDark : wood;
      const n = Math.max(2, Math.round(w / 0.5));
      const parts = [box(0, 0, 0, w, 0.1, d - 0.08, DARK), box(0, 0.1, 0, w, 0.86, d - 0.04, base)];
      for (let i = 0; i < n; i++) parts.push(box(-w / 2 + (i + 0.5) * (w / n), 0.18, d / 2 - 0.02, w / n - 0.08, 0.68, 0.025, shade(base, 0.14)));
      parts.push(box(0, 0.96, 0.02, w + 0.06, 0.06, d + 0.06, bar ? shade(wood, -0.1) : STONE));
      if (bar) {
        for (let i = 0; i < 4; i++)
          parts.push(
            ...bit(`bottle.${i + 1}`, cyl(-w * 0.32 + i * 0.13, 1.02, -d * 0.16, 0.075, 0.26, ['#3f7a4c', '#a8642f', '#c9a94d', '#7a3b3b'][i]!, 0.6)),
          );
        parts.push(box(w * 0.18, 1.02, 0, 0.34, 0.06, 0.16, DARK));
        for (const k of [-0.1, 0, 0.1]) parts.push(cyl(w * 0.18 + k, 1.08, 0, 0.035, 0.24, '#d8b45c'));
      } else if (kind === 'cafe-counter') {
        parts.push(box(-w * 0.3, 1.02, -0.04, 0.5, 0.36, 0.34, '#b9c3cd'), box(-w * 0.3, 1.38, -0.04, 0.54, 0.04, 0.38, DARK));
        parts.push(box(-w * 0.3, 1.08, 0.14, 0.4, 0.14, 0.02, DARK), ...bit('mug.1', cyl(-w * 0.3, 1.02, 0.18, 0.08, 0.08, '#ffffff')));
        parts.push(box(w * 0.22, 1.02, 0, 0.66, 0.02, 0.34, wood));
        for (const k of [-0.2, 0, 0.2])
          parts.push(
            ...bit(
              `pastry.${Math.round(k * 5 + 2)}`,
              ball(w * 0.22 + k, 1.04, 0.02, 0.15, ['#c98a4b', '#e2b36f', '#8a4e35'][Math.round(k * 5 + 1)]!, 0.7),
            ),
          );
      } else {
        parts.push(box(w * 0.24, 1.02, 0, 0.34, 0.14, 0.3, DARK), box(w * 0.24, 1.16, -0.05, 0.32, 0.22, 0.04, '#86c5da', true));
      }
      return parts;
    }
    case 'clothes-rack': {
      const parts = [
        box(-w / 2 + 0.03, 0, 0, 0.04, 1.5, 0.04, METAL),
        box(w / 2 - 0.03, 0, 0, 0.04, 1.5, 0.04, METAL),
        box(0, 1.48, 0, w, 0.035, 0.035, METAL),
      ];
      parts.push(box(-w / 2 + 0.03, 0, 0, 0.06, 0.05, d, DARK), box(w / 2 - 0.03, 0, 0, 0.06, 0.05, d, DARK));
      const n = Math.floor((w - 0.2) / 0.13);
      const cloth = ['#c65f5f', '#4f7ea8', '#e8dcc6', '#5d8a66', '#2f3a4d', '#d8a24a'];
      for (let i = 0; i < n; i++) {
        const h = 0.62 + rnd() * 0.32;
        if (colors.picked && rnd() < 0.8) continue;
        parts.push(box(-w / 2 + 0.16 + i * 0.13, 1.44 - h, 0, 0.09, h, d * 0.72, cloth[Math.floor(rnd() * cloth.length)]!));
      }
      return parts;
    }
    case 'toilet':
      return [
        box(0, 0.36, -d / 2 + 0.1, w * 0.92, 0.42, 0.18, '#ffffff'),
        cyl(0, 0, 0.04, w * 0.6, 0.36, '#f4f7f9', 1.4),
        cyl(0, 0.36, 0.05, w * 0.92, 0.05, '#ffffff'),
        cyl(-w * 0.32, 0, -d / 2 + 0.04, 0.03, 0.38, '#3b82b8'),
        cyl(0, 0.08, -d / 2 + 0.02, 0.09, 0.16, '#5f676e'),
      ];
    case 'bath': {
      const wt = 0.08;
      const innerW = Math.max(0.4, w - wt * 2);
      const innerD = Math.max(0.3, d - wt * 2);
      return [
        // Tub floor & 4 hollow perimeter walls (y = 0..0.56)
        box(0, 0, 0, w, 0.08, d, '#f4f7f9'),
        box(0, 0.08, -d / 2 + wt / 2, w, 0.48, wt, '#ffffff'),
        box(0, 0.08, d / 2 - wt / 2, w, 0.48, wt, '#ffffff'),
        box(-w / 2 + wt / 2, 0.08, 0, wt, 0.48, innerD, '#ffffff'),
        box(w / 2 - wt / 2, 0.08, 0, wt, 0.48, innerD, '#ffffff'),
        // Recessed pale water surface inside the hollow cavity (y = 0.40)
        { ...box(0, 0.39, 0, innerW, 0.02, innerD, '#9fd5e6'), glass: true as const },
        // Faucet & spout at the -w/2 end
        cyl(-w / 2 + 0.12, 0.56, 0, 0.04, 0.2, METAL),
        box(-w / 2 + 0.19, 0.74, 0, 0.16, 0.035, 0.035, METAL),
      ];
    }
    case 'shower':
      return [
        box(0, 0, 0, w, 0.1, d, '#ffffff'),
        box(0, 0.1, -d / 2 + 0.02, w, 2, 0.03, '#a8cdd6'),
        box(-w / 2 + 0.015, 0.1, 0, 0.03, 2, d, '#c8e4ea'),
        box(0, 0.9, -d / 2 + 0.06, 0.035, 1.12, 0.035, METAL),
        box(0, 2, -d / 2 + 0.17, 0.18, 0.04, 0.2, METAL),
      ];
    case 'vanity':
      return [
        box(0, 0.08, 0, w, 0.7, d, wood),
        box(-w * 0.24, 0.14, d / 2, w * 0.44, 0.58, 0.02, shade(wood, 0.14)),
        box(w * 0.24, 0.14, d / 2, w * 0.44, 0.58, 0.02, shade(wood, 0.14)),
        box(0, 0.78, 0, w + 0.04, 0.05, d + 0.03, '#ffffff'),
        cyl(0, 0.83, 0.02, Math.min(0.42, d * 0.8), 0.08, '#f4f7f9', 1.2),
        cyl(0, 0.83, -d * 0.36, 0.035, 0.22, METAL),
        ...bit('bottle.1', cyl(w * 0.36, 0.83, 0, 0.07, 0.15, accent)),
        cyl(-0.08, 0.18, -d / 2 + 0.03, 0.028, 0.48, '#3b82b8'),
        cyl(0.08, 0.18, -d / 2 + 0.03, 0.028, 0.48, '#c94e3b'),
        cyl(0, 0.24, -d / 2 + 0.04, 0.048, 0.42, '#6d747a'),
      ];
    case 'weights': {
      const parts = [box(-w / 2 + 0.05, 0, 0, 0.08, 1, d, DARK), box(w / 2 - 0.05, 0, 0, 0.08, 1, d, DARK)];
      for (let r = 0; r < 3; r++) {
        const y = 0.16 + r * 0.34;
        parts.push(box(0, y, 0, w - 0.1, 0.04, d * 0.8, METAL));
        for (let i = 0; i < 4; i++) {
          const x = -w / 2 + (i + 0.75) * (w / 4.5);
          parts.push(
            ...bit(
              `dumbbell.${r * 4 + i + 1}`,
              box(x, y + 0.05, 0.03, 0.05, 0.15 - r * 0.02, 0.18, '#1f242c'),
              box(x + 0.13, y + 0.05, 0.03, 0.05, 0.15 - r * 0.02, 0.18, '#1f242c'),
              box(x + 0.065, y + 0.1, 0.03, 0.09, 0.03, 0.03, METAL),
            ),
          );
        }
      }
      return parts;
    }
    case 'treadmill':
      return [
        box(0, 0, 0, w, 0.16, d, DARK),
        box(0, 0.16, 0.06, w - 0.16, 0.015, d - 0.2, '#4a525e'),
        box(-w / 2 + 0.05, 0.16, -d / 2 + 0.16, 0.06, 1.05, 0.06, METAL),
        box(w / 2 - 0.05, 0.16, -d / 2 + 0.16, 0.06, 1.05, 0.06, METAL),
        box(0, 1.12, -d / 2 + 0.16, w, 0.26, 0.08, DARK),
        box(0, 1.17, -d / 2 + 0.21, w * 0.6, 0.16, 0.01, '#6fd3b0', true),
      ];
    case 'rug':
      return rugParts(w, d, fabric);
    case 'mat':
      return [box(0, 0, 0, w, 0.03, d, accent), box(0, 0.03, 0, w - 0.14, 0.004, d - 0.14, shade(accent, 0.18))];
    case 'locker': {
      const n = Math.max(1, Math.round(w / 0.38));
      const parts = [box(0, 0, 0, w, 1.85, d, '#5b7c93')];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * (w / n);
        parts.push(box(x, 0.08, d / 2, w / n - 0.04, 1.7, 0.02, '#7397ae'), box(x + 0.09, 0.9, d / 2 + 0.02, 0.03, 0.12, 0.02, DARK));
        parts.push(box(x, 1.56, d / 2 + 0.02, w / n - 0.16, 0.02, 0.006, '#4b6a7f'), box(x, 1.5, d / 2 + 0.02, w / n - 0.16, 0.02, 0.006, '#4b6a7f'));
      }
      return parts;
    }
    case 'exam-bed':
      return [
        ...legs(w, d, 0.55, METAL),
        box(0, 0.3, 0, w - 0.12, 0.25, d - 0.2, '#e8eef2'),
        box(0, 0.55, 0, w, 0.14, d, '#6fb0b8'),
        box(0, 0.69, d * 0.05, w * 0.7, 0.012, d * 0.84, '#ffffff'),
        box(0, 0.69, -d / 2 + 0.2, w * 0.7, 0.1, 0.3, '#ffffff'),
      ];
    case 'cabinet':
      return [
        box(0, 0, 0, w, 1.3, d, shade(wood, 0.05)),
        box(-w * 0.245, 0.06, d / 2, w * 0.46, 1.18, 0.02, shade(wood, 0.18)),
        box(w * 0.245, 0.06, d / 2, w * 0.46, 1.18, 0.02, shade(wood, 0.18)),
        box(-0.05, 0.64, d / 2 + 0.02, 0.03, 0.16, 0.02, METAL),
        box(0.05, 0.64, d / 2 + 0.02, 0.03, 0.16, 0.02, METAL),
      ];
    case 'washer': {
      const n = Math.max(1, Math.round(w / 0.66));
      const parts: PropPart[] = [];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * (w / n);
        parts.push(
          box(x, 0, 0, w / n - 0.03, 0.92, d, '#eef2f5'),
          box(x, 0.2, d / 2, 0.42, 0.42, 0.02, METAL),
          box(x, 0.25, d / 2 + 0.02, 0.32, 0.32, 0.015, '#3f5f78'),
        );
        parts.push(box(x, 0.78, d / 2, w / n - 0.1, 0.09, 0.015, '#c5d0da'));
      }
      return parts;
    }
    case 'dryer': {
      const n = Math.max(1, Math.round(w / 0.66));
      const parts: PropPart[] = [];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * (w / n);
        parts.push(
          box(x, 0, 0, w / n - 0.03, 0.92, d, '#e5e7eb'),
          box(x, 0.2, d / 2, 0.42, 0.42, 0.02, METAL),
          box(x, 0.25, d / 2 + 0.02, 0.32, 0.32, 0.015, '#d97706'),
          box(x, 0.78, d / 2, w / n - 0.1, 0.09, 0.015, '#cbd5e1'),
        );
      }
      return parts;
    }
    case 'parcel':
      return [
        box(0, 0, 0, w * 0.8, 0.3, d * 0.8, '#c8a06b'),
        box(0, 0.3, 0, w * 0.86, 0.05, d * 0.86, '#b98a55'),
        box(0, 0.12, d * 0.4 + 0.005, w * 0.2, 0.14, 0.01, '#f2e6cc'),
      ];
    case 'crates':
      return [
        box(-w * 0.22, 0, 0, w * 0.48, 0.5, d * 0.9, '#b98a55'),
        box(w * 0.26, 0, 0.04, w * 0.42, 0.42, d * 0.8, '#a97b48'),
        ...bit('box.1', box(-w * 0.12, 0.5, -0.02, w * 0.42, 0.4, d * 0.72, '#c59a66')),
        box(-w * 0.22, 0.22, d * 0.45, w * 0.48, 0.05, 0.012, '#8f673b'),
        box(w * 0.26, 0.18, d * 0.44, w * 0.42, 0.05, 0.012, '#8f673b'),
      ];
    case 'cave-wall': {
      // Broken stone standing against the wall, so a cave has no straight lines.
      const n = Math.max(1, Math.round(w / 0.95));
      return Array.from({ length: n }, (_, i) =>
        rock(((i + 0.5) / n - 0.5) * w, 0, 0, (w / n) * (1.15 + rnd() * 0.35), 0.8 + rnd() * 1.75, d, shade(CAVE_STONE, rnd() * 0.2 - 0.12), rnd, {
          taper: 0.55 + rnd() * 0.3,
        }),
      );
    }
    case 'cave-opening':
    case 'cave-exit': {
      const out = kind === 'cave-exit';
      return [
        box(0, 0, -d / 2, w * 0.86, 1.95, d * 0.6, out ? '#c4dbe4' : '#17151b', out),
        rock(-w * 0.52, 0, 0.04, w * 0.42, 2.05, d * 2.2, shade(CAVE_STONE, -0.04), rnd, { taper: 0.6, lean: [w * 0.06, 0] }),
        rock(w * 0.52, 0, 0.04, w * 0.42, 1.9, d * 2.2, shade(CAVE_STONE, 0.05), rnd, { taper: 0.6, lean: [-w * 0.06, 0] }),
        rock(0, 1.72, 0.02, w * 1.15, 0.5, d * 2, shade(CAVE_STONE, 0.02), rnd, { taper: 0.75 }),
      ];
    }
    case 'stalagmite':
      return [
        rock(0, 0, 0, w, 0.7 + rnd() * 0.8, d, shade(CAVE_STONE, 0.12), rnd, { taper: 0.16 }),
        rock(w * 0.55, 0, d * 0.25, w * 0.6, 0.35 + rnd() * 0.3, d * 0.6, shade(CAVE_STONE, 0.18), rnd, { taper: 0.2 }),
      ];
    case 'stalactites':
      return Array.from({ length: 3 }, (_, i) => {
        const long = 0.45 + rnd() * 0.65;
        return cyl(((i + 0.5) / 3 - 0.5) * w, 1.1 - long, (rnd() - 0.5) * d, 0.05, long, shade(CAVE_STONE, 0.06 + rnd() * 0.1), 4);
      });
    case 'crystals': {
      const tint = ['#b79be8', '#8fc4ea', '#e3a7cf'][Math.floor(rnd() * 3)]!;
      return [
        rock(0, 0, 0, w, 0.24, d, shade(CAVE_STONE, -0.06), rnd, { taper: 0.8 }),
        ...Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2 + rnd();
          const [x, z] = i ? [Math.cos(a) * w * 0.27, Math.sin(a) * d * 0.27] : [0, 0];
          const tall = i ? 0.35 + rnd() * 0.45 : 1.15;
          return rock(x, 0.12, z, 0.2, tall, 0.2, shade(tint, rnd() * 0.24 - 0.08), rnd, { taper: 0.3, sides: 5, lean: [x * 0.7, z * 0.7] });
        }),
      ];
    }
    case 'glowcaps':
      return Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2;
        const [x, z] = [Math.cos(a) * w * 0.36 * (0.6 + rnd() * 0.5), Math.sin(a) * d * 0.36 * (0.6 + rnd() * 0.5)];
        const tall = 0.1 + rnd() * 0.22;
        return [cyl(x, 0, z, 0.05, tall, '#cfd8c4'), cyl(x, tall, z, 0.2 + rnd() * 0.1, 0.09, '#9be6bf', 0.45, true)];
      }).flat();
    case 'glow-worms':
      return Array.from({ length: Math.round(w * 9) }, () => {
        const long = 0.12 + rnd() * 0.55;
        return cyl((rnd() - 0.5) * w, 0.7 - long, (rnd() - 0.5) * d, 0.035, long, shade('#8fe6ee', rnd() * 0.3 - 0.1), 1, true);
      });
    case 'cave-pool':
      return [
        cyl(-w * 0.14, 0, 0, d * 1.02, 0.012, shade(CAVE_STONE, -0.16)),
        cyl(w * 0.2, 0, d * 0.06, d * 0.8, 0.012, shade(CAVE_STONE, -0.16)),
        cyl(-w * 0.14, 0.004, 0, d * 0.92, 0.014, '#3f7f92'),
        cyl(w * 0.2, 0.004, d * 0.06, d * 0.7, 0.014, '#3f7f92'),
        cyl(-w * 0.17, 0.01, -d * 0.06, d * 0.5, 0.014, '#5da3b0'),
      ];
    case 'flat-rock':
      return [rock(0, 0, 0, w, 0.42, d, shade(CAVE_STONE, 0.14), rnd, { taper: 0.92 })];
    case 'old-camp':
      return [
        cyl(0, 0, 0, w * 0.6, 0.02, '#3b3634'),
        ...Array.from({ length: 7 }, (_, i) => {
          const a = (i / 7) * Math.PI * 2;
          return rock(Math.cos(a) * w * 0.38, 0, Math.sin(a) * d * 0.38, 0.24, 0.16, 0.2, shade(CAVE_STONE, rnd() * 0.2 - 0.05), rnd, { taper: 0.7 });
        }),
        box(0.05, 0.02, 0, w * 0.42, 0.07, 0.08, '#54402f'),
        box(-0.03, 0.05, 0.03, 0.08, 0.07, d * 0.38, '#6b5139'),
      ];
    case 'floor-lamp':
      return [cyl(0, 0, 0, 0.28, 0.035, DARK), cyl(0, 0.035, 0, 0.03, 1.4, DARK), cyl(0, 1.38, 0, 0.36, 0.26, '#fbe3ae', 0.65, true)];
    case 'nightstand':
      return [
        box(0, 0, 0, w, 0.5, d, wood),
        box(0, 0.27, d / 2, w - 0.07, 0.18, 0.02, shade(wood, 0.15)),
        box(0, 0.05, d / 2, w - 0.07, 0.18, 0.02, shade(wood, 0.15)),
        ...bit('lamp.1', cyl(0.11, 0.5, -0.07, 0.1, 0.16, accent), cyl(0.11, 0.64, -0.07, 0.21, 0.17, '#fbe3ae', 0.65, true)),
      ];
    case 'wardrobe':
      return [
        box(0, 0, 0, w, 2, d, wood),
        box(-w * 0.245, 0.1, d / 2, w * 0.46, 1.8, 0.02, shade(wood, 0.13)),
        box(w * 0.245, 0.1, d / 2, w * 0.46, 1.8, 0.02, shade(wood, 0.13)),
        box(-0.05, 0.92, d / 2 + 0.02, 0.03, 0.2, 0.02, METAL),
        box(0.05, 0.92, d / 2 + 0.02, 0.03, 0.2, 0.02, METAL),
        box(0, 2, 0, w + 0.06, 0.06, d + 0.04, woodDark),
      ];
    case 'tree':
      return streetTree(rnd);
    case 'pine':
      return pineTree(rnd);
    case 'oak':
      return oakTree(rnd);
    case 'birch':
      return birchTree(rnd);
    case 'palm':
      return palmTree(rnd);
    case 'cypress':
      return cypressTree(rnd);
    case 'willow':
      return willowTree(rnd);
    case 'dome-flora':
      return domeFloraTree(rnd);
    case 'rock':
      return [
        rock(0, 0, 0, w, h0(w) * (0.5 + rnd() * 0.3), d, shade(STONE_GREY, rnd() * 0.16 - 0.08), rnd, { taper: 0.62 }),
        rock(w * 0.42, 0, d * 0.3, w * 0.5, h0(w) * 0.32, d * 0.55, shade(STONE_GREY, 0.1), rnd, { taper: 0.6 }),
      ];
    case 'dead-tree':
      return deadTree(rnd);
    case 'log':
      return fallenLog(w);
    case 'stump':
      return [cyl(0, 0, 0, 0.62, 0.36, '#6e4f37', 0.86), cyl(0, 0.36, 0, 0.5, 0.02, '#d0ae7f')];
    case 'reeds':
      return reeds(rnd, w);
    case 'fern':
      return fern(rnd);
    case 'grass':
      return grassTuft(rnd, w);
    case 'flowers':
      return plantPatch(WILD_PLANTS[Math.floor(rnd() * 4)]!.look, w, d, Math.floor(rnd() * 1e6));
    case 'bush':
      return bush(rnd, w);
    case 'street-lamp':
      return [
        cyl(0, 0, 0, 0.24, 0.7, DARK, 0.8),
        cyl(0, 0.7, 0, 0.13, 4.1, DARK, 0.6),
        box(0, 4.74, 0.4, 0.07, 0.07, 0.92, DARK),
        box(0, 4.7, 0.78, 0.26, 0.1, 0.5, DARK),
        box(0, 4.64, 0.78, 0.2, 0.07, 0.4, '#ffe7ae', true),
      ];
    case 'bench':
      return [
        box(-w / 2 + 0.14, 0, 0, 0.07, 0.42, d * 0.8, DARK),
        box(w / 2 - 0.14, 0, 0, 0.07, 0.42, d * 0.8, DARK),
        ...[-0.14, 0.02, 0.18].map((z) => box(0, 0.42, z, w, 0.045, 0.13, wood)),
        box(0, 0.62, -d / 2 + 0.05, w, 0.12, 0.04, wood),
        box(0, 0.8, -d / 2 + 0.04, w, 0.12, 0.04, wood),
        box(-w / 2 + 0.14, 0.42, -d / 2 + 0.03, 0.06, 0.52, 0.04, DARK),
        box(w / 2 - 0.14, 0.42, -d / 2 + 0.03, 0.06, 0.52, 0.04, DARK),
      ];
    case 'backless-bench':
      return [
        box(-w / 2 + 0.12, 0, 0, 0.08, 0.4, d * 0.82, woodDark),
        box(w / 2 - 0.12, 0, 0, 0.08, 0.4, d * 0.82, woodDark),
        box(0, 0.16, 0, w - 0.24, 0.06, 0.08, woodDark),
        box(0, 0.4, 0, w, 0.06, d, wood),
        box(0, 0.44, 0, w - 0.08, 0.05, d - 0.06, fabric),
      ];
    case 'resting-stall':
      return [
        // Low cushioned resting mat and bolster framed by open timber rails for quadrupeds/centaurs.
        box(0, 0, 0, w, 0.12, d, woodDark),
        box(0, 0.12, 0.02, w - 0.12, 0.1, d - 0.16, shade(fabric, 0.1)),
        box(0, 0.2, -d / 2 + 0.16, w - 0.2, 0.14, 0.24, accent),
        box(-w / 2 + 0.05, 0.12, 0, 0.08, 0.82, d, wood),
        box(w / 2 - 0.05, 0.12, 0, 0.08, 0.82, d, wood),
        box(0, 0.88, -d / 2 + 0.05, w, 0.09, 0.08, wood),
        box(0, 0.52, -d / 2 + 0.05, w - 0.1, 0.08, 0.06, woodDark),
      ];
    case 'coil-cushion': {
      const dia = Math.min(w, d);
      return [
        cyl(0, 0, 0, dia, 0.12, shade(fabric, -0.15)),
        cyl(0, 0.12, 0, dia * 0.9, 0.1, shade(fabric, 0.08)),
        cyl(0, 0.2, 0, dia * 0.55, 0.07, accent),
      ];
    }
    case 'wide-perch':
      return [
        box(-w / 2 + 0.14, 0, -d * 0.12, 0.1, 0.78, 0.1, woodDark),
        box(w / 2 - 0.14, 0, -d * 0.12, 0.1, 0.78, 0.1, woodDark),
        box(-w / 2 + 0.14, 0, 0, 0.1, 0.08, d * 0.86, woodDark),
        box(w / 2 - 0.14, 0, 0, 0.1, 0.08, d * 0.86, woodDark),
        box(-w / 2 + 0.14, 0.08, d * 0.22, 0.08, 0.26, 0.1, woodDark),
        box(w / 2 - 0.14, 0.08, d * 0.22, 0.08, 0.26, 0.1, woodDark),
        // Elevated horizontal roost beam with clear wing space behind and low front step.
        box(0, 0.71, -d * 0.12, w, 0.08, 0.16, wood),
        box(0, 0.78, -d * 0.12, w, 0.05, 0.22, fabric),
        box(0, 0.34, d * 0.22, w * 0.86, 0.05, 0.22, wood),
      ];
    case 'standing-desk':
      return [
        ...legs(w, d, 1.0, woodDark, 0.06),
        box(0, 0.38, 0, w - 0.12, 0.04, d - 0.14, shade(wood, -0.08)),
        box(0, 1.0, 0, w, 0.06, d, wood),
        { ...box(0, 1.06, -d * 0.08, w - 0.08, 0.05, d * 0.65, shade(wood, 0.1)), lean: [0, 0.06] },
        box(0, 1.08, -d * 0.34, w - 0.08, 0.04, 0.04, woodDark),
      ];
    case 'water-basin': {
      const rx = w;
      const rz = d;
      return [
        box(0, 0, 0, rx, 0.08, rz, STONE_GREY),
        box(0, 0.08, -rz / 2 + 0.08, rx, 0.34, 0.16, STONE),
        box(0, 0.08, rz / 2 - 0.08, rx, 0.34, 0.16, STONE),
        box(-rx / 2 + 0.08, 0.08, 0, 0.16, 0.34, rz - 0.32, STONE),
        box(rx / 2 - 0.08, 0.08, 0, 0.16, 0.34, rz - 0.32, STONE),
        box(0, 0.1, 0, rx - 0.32, 0.24, rz - 0.32, '#4ea3c4', undefined),
      ];
    }
    case 'bin':
      return [cyl(0, 0, 0, 0.42, 0.76, '#3f5a4b', 1.12), cyl(0, 0.76, 0, 0.5, 0.07, '#2b3f35')];
    case 'car':
      return carParts({ body: bodyFor(rnd()), w, d, paint: accent });
    case 'bike':
    case 'scooter': {
      const bike = kind === 'bike';
      const r = bike ? 0.62 : 0.22;
      const deck = bike ? 0.48 : 0.13;
      /** Tyre, rim and hub: thin discs, each a little wider than the one around it. */
      const wheel = (z: number, dia: number): PropPart[] =>
        ([[1, '#22262d', 0.07], ...(bike ? ([[0.8, '#b9c0c9', 0.08]] as const) : []), [bike ? 0.16 : 0.4, METAL, 0.1]] as const).map(([f, c, w]) => ({
          s: 'ball',
          x: 0,
          y: (dia * (1 - f)) / 2,
          z,
          w,
          h: dia * f,
          d: dia * f,
          c,
        }));
      return [
        ...[-d / 2 + r / 2, d / 2 - r / 2].flatMap((z) => wheel(z, r)),
        box(0, deck, 0, bike ? 0.06 : 0.17, 0.06, d * (bike ? 0.56 : 0.7), accent),
        box(0, deck, d / 2 - r / 2 - 0.02, 0.05, bike ? 0.56 : 0.95, 0.05, METAL),
        box(0, deck + (bike ? 0.54 : 0.93), d / 2 - r / 2 - 0.02, 0.54, 0.04, 0.04, DARK),
        ...(bike ? [box(0, deck, -d * 0.16, 0.04, 0.42, 0.04, METAL), box(0, deck + 0.4, -d * 0.16, 0.16, 0.06, 0.26, DARK)] : []),
      ];
    }
    case 'signpost':
      return [cyl(0, 0, 0, 0.12, 2.1, woodDark), { ...box(0, 1.5, 0.06, w, 0.4, 0.05, wood), finish: 'boards' as const }];
    case 'notice-board':
      return [
        cyl(-w * 0.42, 0, 0, 0.09, 2.05, woodDark),
        cyl(w * 0.42, 0, 0, 0.09, 2.05, woodDark),
        box(0, 0.92, 0, w, 1.05, 0.09, woodDark),
        box(0, 0.98, 0.05, w - 0.14, 0.88, 0.02, '#7c6248'),
        box(-w * 0.24, 1.38, 0.068, w * 0.28, 0.34, 0.01, '#f4eedb'),
        box(w * 0.08, 1.44, 0.068, w * 0.24, 0.28, 0.01, '#ede4c8'),
        box(w * 0.28, 1.12, 0.068, w * 0.22, 0.3, 0.01, '#f8f5ea'),
        box(-w * 0.12, 1.04, 0.068, w * 0.26, 0.22, 0.01, colors.flag?.main ?? accent),
        { s: 'gable', x: 0, y: 1.98, z: 0.04, w: w + 0.26, h: 0.28, d: 0.52, c: woodDark },
      ];
    case 'law-post': {
      const beacon = colors.flag?.trim ?? '#f59e0b';
      const band = colors.flag?.main ?? '#b91c1c';
      return [
        cyl(0, 0, 0, 0.22, 0.24, STONE_GREY, 0.8),
        cyl(0, 0.24, 0, 0.09, 2.35, DARK, 0.78),
        cyl(0, 1.45, 0, 0.115, 0.26, band),
        box(0, 2.52, 0, 0.34, 0.12, 0.34, DARK),
        box(0, 2.64, 0, 0.26, 0.34, 0.26, beacon, true),
        { s: 'gable', x: 0, y: 2.98, z: 0, w: 0.42, h: 0.16, d: 0.42, c: DARK },
      ];
    }
    case 'trade-stall': {
      const canopyMain = colors.flag?.main ?? accent;
      const canopyTrim = colors.flag?.trim ?? trim;
      const cw = Math.max(2.2, w);
      const cd = Math.max(1.3, d);
      return [
        // Four corner posts
        cyl(-cw / 2 + 0.08, 0, -cd / 2 + 0.08, 0.065, 2.35, woodDark),
        cyl(cw / 2 - 0.08, 0, -cd / 2 + 0.08, 0.065, 2.35, woodDark),
        cyl(-cw / 2 + 0.08, 0, cd / 2 - 0.08, 0.065, 2.1, woodDark),
        cyl(cw / 2 - 0.08, 0, cd / 2 - 0.08, 0.065, 2.1, woodDark),
        // Counter and apron
        box(0, 0, cd * 0.12, cw - 0.14, 0.86, cd * 0.56, wood),
        box(0, 0.86, cd * 0.12, cw - 0.04, 0.07, cd * 0.64, woodDark),
        // Goods crates
        ...bit('box.1', box(-cw * 0.28, 0.93, cd * 0.12, 0.46, 0.28, 0.38, '#c29b61')),
        ...bit('box.2', box(cw * 0.02, 0.93, cd * 0.1, 0.44, 0.22, 0.36, '#d97706')),
        ...bit('box.3', box(cw * 0.3, 0.93, cd * 0.14, 0.4, 0.3, 0.34, '#65a30d')),
        // Striped faction-tinted awning
        box(0, 2.22, 0, cw + 0.24, 0.12, cd + 0.36, canopyMain),
        box(-cw * 0.28, 2.29, 0, cw * 0.22, 0.04, cd + 0.38, canopyTrim),
        box(cw * 0.28, 2.29, 0, cw * 0.22, 0.04, cd + 0.38, canopyTrim),
        box(0, 2.08, cd / 2 + 0.16, cw + 0.24, 0.18, 0.04, canopyTrim),
      ];
    }
    case 'picture':
      return [
        box(0, 0, 0, w, w * 0.72, 0.04, woodDark),
        box(0, 0.05, 0.022, w - 0.1, w * 0.72 - 0.1, 0.01, '#cfe0e4'),
        box(0, 0.05, 0.028, w - 0.1, w * 0.24, 0.006, fabric),
        box(w * 0.14, w * 0.3, 0.028, w * 0.16, w * 0.16, 0.006, accent),
      ];
    case 'mirror':
      return [
        box(0, 0, 0, w, w * 1.1, 0.04, METAL),
        box(0, 0.04, 0.022, w - 0.08, w * 1.1 - 0.08, 0.008, '#d5ebf0'),
        box(-w * 0.18, w * 0.2, 0.03, 0.05, w * 0.7, 0.004, '#f3fbfc'),
      ];
    case 'menu-board':
      return [
        box(0, 0, 0, w, 0.72, 0.04, woodDark),
        box(0, 0.05, 0.022, w - 0.1, 0.62, 0.01, '#26302f'),
        ...[0.5, 0.38, 0.28, 0.18].map((y, i) => box(-w * 0.1, y, 0.03, w * (i ? 0.52 - i * 0.06 : 0.4), 0.03, 0.005, i ? '#d9d6c8' : '#f2c14e')),
        ...[0.38, 0.28, 0.18].map((y) => box(w * 0.32, y, 0.03, w * 0.1, 0.03, 0.005, '#f2c14e')),
      ];
    case 'clock':
      return [
        box(0, 0, 0, 0.34, 0.34, 0.05, DARK),
        box(0, 0.03, 0.027, 0.28, 0.28, 0.006, '#fbf8ef'),
        box(0, 0.165, 0.034, 0.018, 0.1, 0.004, DARK),
        box(0.04, 0.16, 0.034, 0.08, 0.018, 0.004, DARK),
      ];
    case 'pendant':
      return [cyl(0, 0.24, 0, 0.02, 0.62, DARK), cyl(0, 0.06, 0, 0.36, 0.2, woodDark, 0.35), cyl(0, 0, 0, 0.26, 0.07, '#ffe7ae', 1, true)];
    case 'window':
      // A thick pane with its corners cut off, bolted in. Nobody hangs curtains against the dark.
      if (colors.kit === 'station')
        return [
          box(0, 0, 0, w, 1.2, 0.08, '#8793a1'),
          box(0, 0.07, 0.035, w - 0.14, 1.06, 0.01, '#101938', true),
          ...[-1, 1].flatMap((i) => [0.07, 0.97].map((y) => box(i * (w / 2 - 0.15), y, 0.045, 0.16, 0.16, 0.02, '#8793a1'))),
          ...[-1, 1].flatMap((i) => [0.02, 1.13].map((y) => box(i * (w / 2 - 0.06), y, 0.05, 0.05, 0.05, 0.02, '#d9e1e8'))),
        ];
      return [
        box(0, 0, 0, w, 1.2, 0.06, trim),
        box(0, 0.07, 0.035, w - 0.14, 1.06, 0.01, '#bfe0f2', true),
        box(0, 0.07, 0.045, 0.045, 1.06, 0.02, trim),
        box(0, 0.62, 0.045, w - 0.14, 0.04, 0.02, trim),
        box(0, -0.05, 0.05, w + 0.12, 0.05, 0.16, trim),
        box(-w / 2 - 0.1, -0.12, 0.07, 0.24, 1.42, 0.07, shade(fabric, 0.3)),
        box(w / 2 + 0.1, -0.12, 0.07, 0.24, 1.42, 0.07, shade(fabric, 0.3)),
        box(0, 1.3, 0.09, w + 0.56, 0.035, 0.035, woodDark),
      ];
    case 'door':
      return [
        box(-w / 2 - 0.05, 0, 0, 0.1, 2.12, 0.12, trim),
        box(w / 2 + 0.05, 0, 0, 0.1, 2.12, 0.12, trim),
        box(0, 2.06, 0, w + 0.2, 0.1, 0.12, trim),
        box(0, 0, 0, w, 2.06, 0.05, accent),
        box(0, 1.14, 0.027, w - 0.24, 0.72, 0.01, shade(accent, 0.14)),
        box(0, 0.2, 0.027, w - 0.24, 0.72, 0.01, shade(accent, 0.14)),
        ball(w / 2 - 0.1, 0.98, 0.06, 0.08, '#e3bd5b'),
      ];
  }
}

/** A block of stone with flat faces: `w` × `d` at the foot, never quite regular. */
export function rock(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: string,
  rnd: () => number,
  o: { taper?: number; cap?: string; lean?: [number, number]; sides?: number } = {},
): PropPart {
  const n = o.sides ?? 6 + Math.floor(rnd() * 2);
  const turn = rnd() * Math.PI;
  const pts = Array.from({ length: n }, (_, i): [number, number] => {
    const a = turn + ((i + (rnd() - 0.5) * 0.55) / n) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  });
  // Points on a circle always bulge outward, and stay so when stretched to fill the box.
  const [xs, zs] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return {
    s: 'rock',
    x,
    y,
    z,
    w,
    h,
    d,
    c,
    taper: o.taper ?? 0.7,
    pts: pts.map(([a, b]) => [((a - x0) / (x1 - x0) - 0.5) * w, ((b - z0) / (z1 - z0) - 0.5) * d]),
    ...(o.cap ? { cap: o.cap } : {}),
    ...(o.lean ? { lean: o.lean } : {}),
  };
}

export interface RockFace {
  pts: [number, number, number][];
  /** How much lighter or darker than the rock itself. */
  tone: number;
  /** Lies flat enough to carry snow or grass. */
  up: boolean;
  /** Which way it faces, along the ground. */
  nx: number;
  nz: number;
}
const faces = new WeakMap<PropPart, RockFace[]>();
/** The surface of a rock, from its own centre and foot: uneven flat faces that narrow to a rough top. */
export function rockFaces(p: PropPart): RockFace[] {
  const had = faces.get(p);
  if (had) return had;
  const foot = p.pts!;
  const n = foot.length;
  const [lx, lz] = p.lean ?? [0, 0];
  const top = p.taper ?? 1;
  // Its own shape decides how it is broken, so it is the same every time.
  const rnd = seededRandom(Math.round((p.w * 131 + p.h * 977 + foot[0]![0] * 7919 + foot[1]![1] * 104729) * 100) >>> 0);
  const steps = p.h > 5 ? [0, 0.3, 0.62, 0.92] : p.h > 1.1 ? [0, 0.45, 0.9] : [0, 0.86];
  const rings = steps.map((t, r) =>
    foot.map(([a, b]): [number, number, number] => {
      // Bulging a little below, drawing in above.
      const k = (1 + (top - 1) * t ** 1.5) * (r ? 1 + (rnd() - 0.5) * 0.17 : 1);
      return [a * k + lx * t, p.h * (r ? t + (rnd() - 0.5) * 0.13 : 0), b * k + lz * t];
    }),
  );
  const list: RockFace[] = [];
  const add = (pts: [number, number, number][], jitter: number) => {
    const [a, b, c] = pts as [[number, number, number], [number, number, number], [number, number, number]];
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(nx, ny, nz) || 1;
    const out = nx * (a[0] + b[0] + c[0]) + nz * (a[2] + b[2] + c[2]) + ny * p.h * 0.4 < 0 ? -1 : 1;
    [nx, ny, nz] = [(nx / len) * out, (ny / len) * out, (nz / len) * out];
    list.push({ pts, tone: (rnd() - 0.5) * jitter, up: ny > 0.62, nx, nz });
  };
  for (let r = 1; r < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a, b, c, d] = [rings[r - 1]![i]!, rings[r - 1]![j]!, rings[r]![j]!, rings[r]![i]!];
      if (rnd() < 0.5) {
        add([a, b, c], 0.12);
        add([a, c, d], 0.12);
      } else {
        add([a, b, d], 0.12);
        add([b, c, d], 0.12);
      }
    }
  const rim = rings.at(-1)!;
  const tip: [number, number, number] = [lx + (rnd() - 0.5) * p.w * top * 0.3, p.h, lz + (rnd() - 0.5) * p.d * top * 0.3];
  rim.forEach((a, i) => {
    add([a, rim[(i + 1) % n]!, tip], 0.08);
    list.at(-1)!.up = true;
  });
  faces.set(p, list);
  return list;
}

/**
 * Segmented polygonal/circular ring wall around `(cx, cz)` with elliptical radii `(rx, rz)`.
 * Cuts clean doorway gaps around `doorAngles` (default south `PI/2`), optional era-authentic
 * windows/shutters/slits (no glass when `windowStyle === 'none'`), and tags every segment
 * with `houseLayer.outNx` / `outNz` so radial cutaway hides only camera-facing arcs.
 */
export function ringWallParts(opts: {
  cx: number;
  cz: number;
  y0: number;
  h: number;
  rx: number;
  rz: number;
  sides: number;
  wallT: number;
  wallColor: string;
  trimColor: string;
  glowColor?: string;
  windowStyle?: 'none' | 'shutters' | 'glass' | 'ribbon' | 'stained' | 'boards';
  doorAngles?: readonly { angleRad: number; width: number; h: number }[];
  taper?: number;
  layer?: NonNullable<PropPart['houseLayer']>;
  volumeId?: string;
  skipWindows?: boolean;
  /** Openings in a thick wall no wider than this, instead of panes from pillar to pillar. */
  slits?: number;
}): PropPart[] {
  const { cx, cz, y0, h, rx, rz, wallT, wallColor, trimColor } = opts;
  const n = Math.max(16, Math.round(opts.sides));
  const taper = opts.taper ?? 1;
  const avgR = (rx + rz) / 2;
  const baseLayer = opts.layer;
  const tagPart = (p: PropPart, nx: number, nz: number): PropPart => {
    if (baseLayer) {
      p.houseLayer = {
        ...baseLayer,
        ...(opts.volumeId ? { volumeId: opts.volumeId } : {}),
        outNx: Math.round(nx * 1000) / 1000,
        outNz: Math.round(nz * 1000) / 1000,
      };
    }
    return p;
  };
  const parts: PropPart[] = [];
  const winStyle = opts.skipWindows ? 'none' : (opts.windowStyle ?? 'none');
  const doors = opts.doorAngles ?? [];
  const chordFor = (a0: number, a1: number, scale = 1) => {
    const x0 = Math.cos(a0) * rx * scale;
    const z0 = Math.sin(a0) * rz * scale;
    const x1 = Math.cos(a1) * rx * scale;
    const z1 = Math.sin(a1) * rz * scale;
    const mx = cx + (x0 + x1) / 2;
    const mz = cz + (z0 + z1) / 2;
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const midA = (a0 + a1) / 2;
    const nx = Math.cos(midA);
    const nz = Math.sin(midA);
    return { mx, mz, segLen, nx, nz, midA };
  };
  const angleDiff = (a: number, b: number) => {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  };
  const midScale = (1 + taper) / 2;
  const withYaw = (p: PropPart, yaw: number): PropPart => ({ ...p, yaw });
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + Math.PI / 2 - Math.PI / n;
    const a1 = a0 + (Math.PI * 2) / n;
    const seg = chordFor(a0, a1, midScale);
    const yaw = Math.atan2(seg.nx, seg.nz);
    const panelW = seg.segLen + wallT * Math.tan(Math.PI / n) * 1.15;
    const panelD = wallT;
    const doorHit = doors.find(
      (dr) => angleDiff(seg.midA, dr.angleRad) < Math.max(0.28, dr.width / (2 * Math.max(1.5, avgR)) + (Math.PI / n) * 0.65),
    );
    if (doorHit) {
      // Wide open walk-through gap with overhead lintel beam & side jamb posts.
      const dh = Math.min(doorHit.h, h - 0.16);
      parts.push(tagPart(withYaw(box(seg.mx, y0 + dh, seg.mz, panelW, Math.max(0.14, h - dh), panelD, wallColor), yaw), seg.nx, seg.nz));
      parts.push(tagPart(withYaw(box(seg.mx, y0 + dh - 0.04, seg.mz, panelW + 0.08, 0.12, panelD + 0.08, trimColor), yaw), seg.nx, seg.nz));
      const jx0 = cx + Math.cos(a0) * rx * midScale;
      const jz0 = cz + Math.sin(a0) * rz * midScale;
      const jx1 = cx + Math.cos(a1) * rx * midScale;
      const jz1 = cz + Math.sin(a1) * rz * midScale;
      parts.push(tagPart(withYaw(box(jx0, y0, jz0, 0.14, dh, 0.16, trimColor), yaw), seg.nx, seg.nz));
      parts.push(tagPart(withYaw(box(jx1, y0, jz1, 0.14, dh, 0.16, trimColor), yaw), seg.nx, seg.nz));
      continue;
    }
    if (opts.slits && winStyle !== 'none' && i % 2 === 0 && h >= 1.8) {
      parts.push(tagPart(withYaw(box(seg.mx, y0, seg.mz, panelW, h, panelD, wallColor), yaw), seg.nx, seg.nz));
      const [ox, oz] = [seg.mx + seg.nx * (wallT / 2), seg.mz + seg.nz * (wallT / 2)];
      parts.push(tagPart(withYaw(box(ox, y0 + 1.05, oz, opts.slits, 1.15, 0.05, '#2a211b'), yaw), seg.nx, seg.nz));
      for (const up of [0.95, 2.2])
        parts.push(tagPart(withYaw(box(ox, y0 + up, oz, opts.slits + 0.3, 0.12, 0.14, shade(wallColor, 0.14)), yaw), seg.nx, seg.nz));
    } else if (winStyle !== 'none' && i % 2 === 0 && h >= 1.8) {
      const sill = Math.min(0.85, h * 0.35);
      const wh = Math.min(1.1, h - sill - 0.3);
      parts.push(tagPart(withYaw(box(seg.mx, y0, seg.mz, panelW, sill, panelD, wallColor), yaw), seg.nx, seg.nz));
      parts.push(
        tagPart(withYaw(box(seg.mx, y0 + sill + wh, seg.mz, panelW, Math.max(0.15, h - sill - wh), panelD, wallColor), yaw), seg.nx, seg.nz),
      );
      const paneC =
        winStyle === 'stained'
          ? (opts.glowColor ?? '#67e8f9')
          : winStyle === 'ribbon'
            ? '#8fd0eb'
            : winStyle === 'boards'
              ? '#4a3d31'
              : winStyle === 'shutters'
                ? '#3d2c1e'
                : '#9bc4da';
      const pane = withYaw(
        box(
          seg.mx + seg.nx * 0.02,
          y0 + sill,
          seg.mz + seg.nz * 0.02,
          Math.max(0.14, panelW * 0.72),
          wh,
          0.055,
          paneC,
          winStyle === 'stained' || winStyle === 'ribbon',
        ),
        yaw,
      );
      if (winStyle === 'glass') pane.glass = true;
      parts.push(tagPart(pane, seg.nx, seg.nz));
    } else {
      parts.push(tagPart(withYaw(box(seg.mx, y0, seg.mz, panelW, h, panelD, wallColor), yaw), seg.nx, seg.nz));
    }
  }
  return parts;
}

/**
 * Open-sided structural frame (columns, eave purlins, cross trusses / knee braces)
 * for rail depots, smithy lean-tos, drying canopies, barns, and market halls.
 */
export function openTrussParts(opts: {
  cx: number;
  cz: number;
  y0: number;
  h: number;
  w: number;
  d: number;
  postColor: string;
  trussColor: string;
  openSides?: readonly ('n' | 's' | 'e' | 'w')[];
  bays?: number;
  layer?: NonNullable<PropPart['houseLayer']>;
  volumeId?: string;
}): PropPart[] {
  const { cx, cz, y0, h, w, d, postColor, trussColor } = opts;
  const open = new Set(opts.openSides ?? ['s', 'e', 'w']);
  // An odd number of bays, so that there is one in the middle to walk in by and never a post.
  const bays = Math.floor(Math.max(2, opts.bays ?? Math.round(w / 3.4)) / 2) * 2 + 1;
  const tagPart = (p: PropPart): PropPart => {
    if (opts.layer) {
      p.houseLayer = { ...opts.layer, ...(opts.volumeId ? { volumeId: opts.volumeId } : {}) };
    }
    return p;
  };
  const out: PropPart[] = [];
  const postS = 0.2;
  const xHalf = w / 2 - postS / 2 - 0.06;
  const zHalf = d / 2 - postS / 2 - 0.06;
  for (let i = 0; i <= bays; i++) {
    const px = cx - xHalf + (i / bays) * (xHalf * 2);
    if (open.has('s') || i === 0 || i === bays) out.push(tagPart(box(px, y0, cz + zHalf, postS, h, postS, postColor)));
    if (open.has('n') || i === 0 || i === bays) out.push(tagPart(box(px, y0, cz - zHalf, postS, h, postS, postColor)));
    // Overhead transverse truss tie beam spanning north-south
    out.push(tagPart(box(px, y0 + h - 0.18, cz, 0.14, 0.18, d - 0.12, trussColor)));
    // Diagonal knee-brace stubs under beam ends
    out.push(tagPart(box(px, y0 + h - 0.5, cz + zHalf - 0.34, 0.1, 0.1, 0.62, trussColor)));
    out.push(tagPart(box(px, y0 + h - 0.5, cz - zHalf + 0.34, 0.1, 0.1, 0.62, trussColor)));
  }
  // Longitudinal eave purlins
  out.push(tagPart(box(cx, y0 + h - 0.16, cz + zHalf, w, 0.16, 0.16, trussColor)));
  out.push(tagPart(box(cx, y0 + h - 0.16, cz - zHalf, w, 0.16, 0.16, trussColor)));
  return out;
}

/**
 * Concentric stepped seating wedges around an open-center stadium/arena pitch,
 * keeping a wide open entrance vomitory on `gateAngleRad` (default south `PI/2`).
 */
export function tieredBowlWedgeParts(opts: {
  cx: number;
  cz: number;
  y0: number;
  rx: number;
  rz: number;
  innerRatio: number;
  tiers: number;
  sides: number;
  tierH: number;
  wallColor: string;
  seatColor: string;
  pitchColor: string;
  accentColor: string;
  gateAngleRad?: number;
  layer?: NonNullable<PropPart['houseLayer']>;
  volumeId?: string;
}): PropPart[] {
  const { cx, cz, y0, rx, rz, innerRatio, tiers, sides, tierH, wallColor, seatColor, pitchColor, accentColor } = opts;
  const gate = opts.gateAngleRad ?? Math.PI / 2;
  const n = Math.max(14, Math.round(sides));
  const out: PropPart[] = [];
  const baseTag = (p: PropPart, role: NonNullable<PropPart['houseLayer']>['role'], nx?: number, nz?: number): PropPart => {
    if (opts.layer) {
      p.houseLayer = {
        ...opts.layer,
        role,
        ...(opts.volumeId ? { volumeId: opts.volumeId } : {}),
        ...(nx !== undefined ? { outNx: Math.round(nx * 1000) / 1000 } : {}),
        ...(nz !== undefined ? { outNz: Math.round(nz * 1000) / 1000 } : {}),
      };
    }
    return p;
  };
  // Flush concrete concourse apron beneath the seating bowl (leaves south entrance gate visually open!).
  out.push(baseTag(cyl(cx, y0, cz, Math.min(rx, rz) * 1.98, 0.16, shade(wallColor, -0.08), 1), 'base'));
  // Open-center turf/arena pitch slab laid cleanly on top of the concourse apron so green turf shows through!
  const pitch = cyl(cx, y0 + 0.16, cz, Math.min(rx, rz) * innerRatio * 1.98, 0.04, pitchColor, 1);
  out.push(baseTag(pitch, 'base'));
  // Inner chalk/marking ring
  out.push(baseTag(cyl(cx, y0 + 0.2, cz, Math.min(rx, rz) * innerRatio * 0.55, 0.02, '#e2e8f0', 1), 'base'));
  const angleDiff = (a: number, b: number) => {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  };
  const stepRatio = (1 - innerRatio) / Math.max(1, tiers);
  for (let t = 0; t < tiers; t++) {
    const rIn = innerRatio + t * stepRatio;
    const rOut = innerRatio + (t + 1) * stepRatio;
    const rMid = (rIn + rOut) / 2;
    const h = (t + 1) * tierH;
    const treadColor = t % 2 === 0 ? seatColor : shade(seatColor, 0.08);
    const isTop = t === tiers - 1;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + Math.PI / 2 - Math.PI / n;
      const a1 = a0 + (Math.PI * 2) / n;
      const midA = (a0 + a1) / 2;
      const nx = Math.cos(midA);
      const nz = Math.sin(midA);
      const yaw = Math.atan2(nx, nz);
      const segW = 2 * Math.max(rx, rz) * rOut * Math.sin(Math.PI / n) * 1.05;
      const segD = Math.max(0.95, Math.min(rx, rz) * stepRatio * 1.08);
      const sx = cx + nx * rx * rMid;
      const sz = cz + nz * rz * rMid;
      const atGate = angleDiff(midA, gate) < (Math.PI / n) * 0.9;
      if (atGate) {
        // Leave lower tiers completely open so players walk straight into the arena floor; bridge the top tier.
        if (isTop) {
          const bridgeY = y0 + Math.max(2.6, (tiers - 1) * tierH);
          const bridgeH = Math.max(1.1, tierH);
          const portal: PropPart = { ...box(sx, bridgeY, sz, segW, bridgeH, segD, wallColor), yaw };
          out.push(baseTag(portal, 'wall', nx, nz));
          const fascia: PropPart = { ...box(sx, bridgeY + bridgeH, sz, segW + 0.08, 0.28, segD + 0.12, accentColor), yaw };
          out.push(baseTag(fascia, 'roof', nx, nz));
        }
        continue;
      }
      const wedge: PropPart = { ...box(sx, y0, sz, segW, h, segD, isTop ? wallColor : treadColor), yaw };
      out.push(baseTag(wedge, 'wall', nx, nz));
      if (isTop) {
        const fascia: PropPart = { ...box(sx, y0 + h, sz, segW + 0.08, 0.28, segD + 0.12, accentColor), yaw };
        out.push(baseTag(fascia, 'roof', nx, nz));
      }
    }
  }
  return out;
}

/**
 * Unified roof cap generator supporting every MassingRoofKind across `far`, `mid`, and `near` LODs.
 */
export function roofCapParts(opts: {
  cx: number;
  cz: number;
  y: number;
  w: number;
  d: number;
  roof: string;
  roofColor: string;
  trimColor: string;
  accentColor?: string;
  kind?: 'rect' | 'drum' | 'canopy' | 'bowl' | 'courtyard';
  layer?: NonNullable<PropPart['houseLayer']>;
  volumeId?: string;
}): PropPart[] {
  const { cx, cz, y, w, d, roof, roofColor, trimColor } = opts;
  const accent = opts.accentColor ?? trimColor;
  const out: PropPart[] = [];
  if (roof === 'open' || opts.kind === 'courtyard') return out;
  const dia = Math.min(w, d);
  if (roof === 'conical') {
    out.push(cyl(cx, y, cz, dia * 1.12, Math.max(1.5, Math.min(3.4, dia * 0.44)), roofColor, 0.08));
  } else if (roof === 'dome') {
    out.push(cyl(cx, y, cz, dia * 0.94, 0.24, trimColor, 0.98));
    out.push(cyl(cx, y + 0.24, cz, dia * 0.88, Math.max(1.2, Math.min(2.6, dia * 0.34)), roofColor, 0.34));
  } else if (roof === 'spire') {
    out.push(cyl(cx, y, cz, dia * 1.02, 0.55, roofColor, 0.72));
    out.push(cyl(cx, y + 0.55, cz, Math.max(0.5, dia * 0.42), Math.max(2.2, dia * 0.65), accent, 0.14, true));
  } else if (roof === 'hip') {
    const rise = Math.min(2.6, Math.min(w, d) * 0.3);
    out.push(box(cx, y, cz, w + 0.36, 0.12, d + 0.36, trimColor));
    out.push({ ...box(cx, y + 0.12, cz, w + 0.5, rise, d + 0.5, roofColor), top: [Math.max(0.16, w - d), Math.max(0.16, d - w)], finish: 'slate' });
  } else if (roof === 'vault') {
    out.push(box(cx, y, cz, w + 0.3, 0.26, d + 0.3, trimColor));
    out.push(box(cx, y + 0.26, cz, w * 0.84, 0.68, d + 0.1, roofColor));
    out.push(box(cx, y + 0.94, cz, w * 0.5, 0.52, d + 0.04, shade(roofColor, 0.1)));
  } else if (roof === 'shed') {
    // One slab, sloping down toward the front.
    const deep = d + 0.5;
    const thick = Math.min(deep * 0.3, 0.8);
    out.push({ ...box(cx, y - 0.02, cz + 0.02 + deep / 2 - thick / 2, w + 0.36, 0.56, thick, roofColor), lean: [0, thick - deep], finish: 'seamed' });
  } else if (roof === 'crenellated') {
    out.push(opts.kind === 'drum' ? cyl(cx, y, cz, dia + 0.5, 0.26, trimColor, 1.02) : box(cx, y, cz, w + 0.28, 0.26, d + 0.28, trimColor));
    if (opts.kind === 'drum') {
      const mCount = 8;
      for (let i = 0; i < mCount; i++) {
        const a = (i / mCount) * Math.PI * 2;
        const nx = Math.cos(a);
        const nz = Math.sin(a);
        out.push({
          ...box(
            cx + nx * (w * 0.44),
            y + 0.26,
            cz + nz * (d * 0.44),
            Math.max(0.42, w * 0.18),
            0.62,
            Math.max(0.42, d * 0.18),
            shade(trimColor, 0.05),
          ),
          yaw: Math.atan2(nx, nz),
        });
      }
    } else {
      const nx = Math.max(2, Math.round(w / 1.6));
      for (let i = 0; i < nx; i++) {
        const mx = cx + ((i + 0.5) / nx - 0.5) * w;
        out.push(box(mx, y + 0.26, cz + d / 2 - 0.1, (w / nx) * 0.56, 0.62, 0.36, shade(trimColor, 0.05)));
        out.push(box(mx, y + 0.26, cz - d / 2 + 0.1, (w / nx) * 0.56, 0.62, 0.36, shade(trimColor, 0.05)));
      }
      const nz = Math.max(2, Math.round(d / 1.6));
      for (let i = 0; i < nz; i++) {
        const mz = cz + ((i + 0.5) / nz - 0.5) * d;
        out.push(box(cx + w / 2 - 0.1, y + 0.26, mz, 0.36, 0.62, (d / nz) * 0.56, shade(trimColor, 0.05)));
        out.push(box(cx - w / 2 + 0.1, y + 0.26, mz, 0.36, 0.62, (d / nz) * 0.56, shade(trimColor, 0.05)));
      }
    }
  } else if (roof === 'sawtooth') {
    out.push(box(cx, y, cz, w + 0.24, 0.24, d + 0.24, trimColor));
    const bays = Math.max(2, Math.round(w / 3.4));
    for (let i = 0; i < bays; i++) {
      const rx = cx - w / 2 + ((i + 0.5) * w) / bays;
      out.push({ s: 'gable', x: rx, y: y + 0.24, z: cz, w: w / bays - 0.12, h: 1.35, d: d - 0.2, c: roofColor, across: true });
    }
  } else if (roof === 'gable') {
    out.push({ s: 'gable', x: cx, y, z: cz, w: w + 0.45, h: Math.min(2.8, d * 0.32), d: d + 0.6, c: roofColor });
  } else if (roof === 'green') {
    out.push(box(cx, y, cz, w + 0.2, 0.22, d + 0.2, roofColor));
    out.push(box(cx - w * 0.2, y + 0.24, cz, Math.min(1.9, w * 0.3), 0.08, Math.min(1.2, d * 0.4), '#1e3a5f'));
    out.push(box(cx + w * 0.2, y + 0.24, cz, Math.min(1.9, w * 0.3), 0.08, Math.min(1.2, d * 0.4), '#1e3a5f'));
  } else if (roof === 'worn') {
    out.push(box(cx, y, cz, w + 0.16, 0.24, d + 0.16, trimColor));
    out.push(box(cx, y + 0.24, cz, w * 0.92, 0.06, d * 0.92, roofColor));
  } else {
    out.push(box(cx, y, cz, w + 0.2, 0.24, d + 0.2, trimColor));
    out.push(box(cx, y + 0.24, cz, Math.max(0.4, w - 0.1), 0.06, Math.max(0.4, d - 0.1), roofColor));
  }
  if (opts.layer) {
    const hl: NonNullable<PropPart['houseLayer']> = { ...opts.layer, ...(opts.volumeId ? { volumeId: opts.volumeId } : {}) };
    for (const p of out) p.houseLayer = hl;
  }
  return out;
}

/** Rotate parts by quarter turns: 0 faces +Z, 1 faces +X, 2 faces -Z, 3 faces -X. */
export function turnParts(parts: readonly PropPart[], turns: number): PropPart[] {
  const t = ((turns % 4) + 4) % 4;
  if (t === 0) return [...parts];
  const spin = (x: number, z: number): [number, number] => (t === 1 ? [z, -x] : t === 2 ? [-x, -z] : [-z, x]);
  return parts.map((p) => {
    const [x, z] = spin(p.x, p.z);
    const swap = t % 2 === 1;
    let nextLayer = p.houseLayer;
    if (nextLayer && (swap || t === 2) && (nextLayer.axis || nextLayer.outNx !== undefined || nextLayer.outNz !== undefined)) {
      const [onx, onz] =
        nextLayer.outNx !== undefined || nextLayer.outNz !== undefined ? spin(nextLayer.outNx ?? 0, nextLayer.outNz ?? 0) : [undefined, undefined];
      nextLayer = {
        ...nextLayer,
        ...(swap && nextLayer.axis ? { axis: nextLayer.axis === 'x' ? 'z' : 'x' } : {}),
        ...(onx !== undefined ? { outNx: onx, outNz: onz } : {}),
      };
    }
    return {
      ...p,
      x,
      z,
      w: p.yaw !== undefined ? p.w : swap ? p.d : p.w,
      d: p.yaw !== undefined ? p.d : swap ? p.w : p.d,
      ...(p.yaw !== undefined ? { yaw: p.yaw + t * (Math.PI / 2) } : {}),
      ...(p.pts ? { pts: p.pts.map(([a, b]) => spin(a, b)) } : {}),
      ...(swap && p.s === 'gable' ? { across: !p.across } : {}),
      ...(nextLayer ? { houseLayer: nextLayer } : {}),
      // One that has a direction of its own leans along with it.
      ...(p.lean && !(p.yaw !== undefined && p.s === 'box') ? { lean: spin(...p.lean) } : {}),
      ...(p.top && swap && p.yaw === undefined ? { top: [p.top[1], p.top[0]] } : {}),
    };
  });
}
