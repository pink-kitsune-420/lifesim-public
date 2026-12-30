// Unified, deterministic modular building blueprint model covering every building category
// (homes, infill, venues, civic halls, courthouses, industry, workshops, barns, sanitation)
// across modern + all 13 WorldKitId style packs.
// Single source of truth for exterior shell geometry, interior room layout, door/window openings,
// and lazy furniture generation. Pure TS, zero randomness (FNV-1a hash — never mutates `game.rng`).

import type { ArchitectureMetrics, FurnitureFitTag } from '@lifesim/mod-core-life';
import type { WorldKitId } from './world-kits';

export type BuildingVisualKit = 'modern' | WorldKitId;

export type BuildingCategory = 'home' | 'infill' | 'venue' | 'civic' | 'industry' | 'workshop' | 'barn' | 'sanitation' | 'courthouse';

export type BlueprintRoofKind = 'gable' | 'flat' | 'dome' | 'conical' | 'sawtooth' | 'spire' | 'green' | 'worn';

export type BlueprintSide = 'n' | 's' | 'e' | 'w';

export type MassingVolumeKind = 'rect' | 'drum' | 'canopy' | 'bowl' | 'courtyard';

export type MassingStairKind = 'straight' | 'spiral' | 'grand';

export type MassingWallStyle =
  'solid' | 'timber' | 'stone' | 'mud' | 'brick' | 'curtain' | 'palisade' | 'open' | 'arched' | 'cellbars' | 'hull' | 'grown' | 'worn';

export type MassingRoofKind = BlueprintRoofKind | 'hip' | 'vault' | 'shed' | 'crenellated' | 'open';

export type BuildingArchetypeId =
  | 'legacy-box'
  | 'round-hut'
  | 'council-lodge'
  | 'drying-canopy'
  | 'hearth-plaza'
  | 'cavern-entrance'
  | 'castle-keep'
  | 'vaulted-chapel'
  | 'windmill'
  | 'watchtower'
  | 'lean-to-smithy'
  | 'open-barn'
  | 'guildhall'
  | 'courtyard-mansion'
  | 'casino-theatre'
  | 'stadium-arena'
  | 'courthouse-jail'
  | 'prison'
  | 'rail-depot'
  | 'clear-span-factory'
  | 'outpost-dome'
  | 'crystal-spire'
  | 'grown-pod'
  | 'worn-ruin';

export interface MassingVolume {
  id: string;
  kind: MassingVolumeKind;
  /** Local center X relative to building footprint center (east +X). */
  x: number;
  /** Local center Z relative to building footprint center (south +Z). */
  z: number;
  /** Width along X in metres (diameter X for `drum`/`bowl`). */
  w: number;
  /** Depth along Z in metres (diameter Z for `drum`/`bowl`). */
  d: number;
  /** First storey index (default 0). */
  baseStorey?: number;
  /** Number of storeys spanned by this volume. */
  storeys: number;
  /** Open double-height interior hall (skips intermediate floor slabs except mezzanine). */
  doubleHeight?: boolean;
  /** Optional partial mezzanine balcony slab inside a double-height volume. */
  mezzanine?: 'north' | 'south' | 'east' | 'west' | 'ring';
  /** Polygon side count for `drum` / `bowl` volumes (default 10 for drum, 12 for bowl). */
  sides?: number;
  /** Top diameter ratio relative to base for `drum` (e.g. 0.72 for windmill). */
  taper?: number;
  /** Inner arena pitch ratio relative to outer bowl size (default 0.52). */
  innerRatio?: number;
  /** Number of stepped seating tiers for `bowl` volumes (default 3). */
  tiers?: number;
  roof?: MassingRoofKind;
  wallStyle?: MassingWallStyle;
  wallColor?: string;
  roofColor?: string;
  /** Open sides without solid exterior walls (for `canopy`, lean-tos, gatehouses, arches). */
  openSides?: readonly BlueprintSide[];
  /** True for subtracted open-sky courtyard voids. */
  isVoid?: boolean;
  stairKind?: MassingStairKind;
  /** Semantic role (e.g. 'keep', 'gatehouse', 'tower', 'bailey', 'nave', 'belltower', 'cellblock', 'ticket-office'). */
  role?: string;
  /** The sides with a way through, in the middle of the wall, where the role doesn't say it already. */
  doorSides?: readonly BlueprintSide[];
}

export interface MassingGraph {
  archetype: BuildingArchetypeId;
  volumes: MassingVolume[];
  stairKind: MassingStairKind;
  primaryKind: MassingVolumeKind;
  hasCourtyard: boolean;
}

export interface BlueprintRoomRect {
  /** Local center X relative to building footprint center (east +X). */
  x: number;
  /** Local center Z relative to building footprint center (south +Z, street front). */
  z: number;
  /** Room width in metres along X. */
  w: number;
  /** Room depth in metres along Z. */
  d: number;
}

export interface BlueprintRoom {
  id: string;
  name: string;
  kind: string;
  storey: number;
  rect: BlueprintRoomRect;
  purposeTags: string[];
  doorSide: BlueprintSide;
  volumeId?: string;
  shape?: 'rect' | 'circle' | 'polygon';
  radius?: number;
  sides?: number;
  polygon?: readonly [number, number][];
  isCourtyard?: boolean;
  isMezzanine?: boolean;
  layoutPattern?: 'standard' | 'radial' | 'corridor' | 'cellblock' | 'grand-hall' | 'courtyard';
}

export interface BlueprintOpening {
  kind: 'door' | 'window' | 'shopfront' | 'wide-door';
  storey: number;
  side: BlueprintSide;
  /** Offset along the wall from wall center in metres. */
  offset: number;
  w: number;
  h: number;
  /** How far up from the floor a window starts. */
  sill?: number;
  /** A window down to the floor, with a balcony before it. */
  balcony?: true;
  volumeId?: string;
  /** Polar angle in radians (0 = +X, PI/2 = +Z south) for `drum` / `bowl` openings. */
  angleRad?: number;
}

export type WindowStyle = 'glass' | 'shutters' | 'boards' | 'stained' | 'ribbon';

export interface KitStylePack {
  id: BuildingVisualKit;
  label: string;
  wallPalette: readonly string[];
  roofColor: string;
  trimColor: string;
  plinthColor: string;
  accentColor: string;
  glowColor: string;
  glassColor: string;
  windowStyle: WindowStyle;
  defaultRoof: BlueprintRoofKind;
  storeyH: number;
  wallFinish: 'paint' | 'timbered' | 'mud' | 'brick' | 'brass' | 'timber-green' | 'ashlar' | 'panel' | 'worn' | 'hull' | 'grown';
  hasSmokestack?: boolean;
  hasNeon?: boolean;
  hasSolar?: boolean;
  hasCrystalSpire?: boolean;
  hasJetty?: boolean;
  hasConical?: boolean;
  hasDome?: boolean;
  hasWorn?: boolean;
  hasBrassPipes?: boolean;
}

export interface BuildingBlueprint {
  id: string;
  placeId?: string;
  category: BuildingCategory;
  placeKind: string;
  kit: BuildingVisualKit;
  footprint: { w: number; d: number };
  storeys: number;
  storeyH: number;
  front: 'south' | 'north';
  roof: BlueprintRoofKind;
  stylePack: KitStylePack;
  wallColor: string;
  roofColor: string;
  trimColor: string;
  accentColor: string;
  hasShopfront: boolean;
  hasAwning: boolean;
  hasChimney: boolean;
  hasSmokestack: boolean;
  tended?: boolean;
  doors: BlueprintOpening[];
  windows: BlueprintOpening[];
  rooms: BlueprintRoom[];
  archetype: BuildingArchetypeId;
  massing: MassingGraph;
  seed: number;
  /** Optional founding scale tradition id (omitted for legacy `'standard'`). */
  scaleTraditionId?: string;
  /** Optional derived physical architecture metrics (omitted for legacy `'standard'`). */
  architecture?: ArchitectureMetrics;
  /** Optional multi-species furniture fit tags stocked by buildings in this tradition. */
  acceptedFits?: readonly FurnitureFitTag[];
  /** True when venues in this tradition stock inclusive multi-fit seating and work options. */
  inclusive?: boolean;
}

export interface BlueprintPlaceRoomInput {
  id: string;
  name?: string;
  kind?: string;
  level?: number;
  tags?: readonly string[];
}

export interface BlueprintInput {
  id: string;
  placeId?: string;
  category?: BuildingCategory;
  placeKind?: string;
  kit?: WorldKitId | 'modern' | null;
  w: number;
  d: number;
  storeys?: number;
  front?: 'south' | 'north';
  wallColor?: string;
  roofColor?: string;
  trimColor?: string;
  accentColor?: string;
  pitched?: boolean;
  shopfront?: boolean;
  awning?: string;
  tended?: boolean;
  seed?: number;
  archetype?: BuildingArchetypeId;
  massing?: MassingGraph;
  stairKind?: MassingStairKind;
  doubleHeight?: boolean;
  placeRooms?: readonly BlueprintPlaceRoomInput[];
  /** Optional room overrides supplied by neutral external building extensions. */
  externalRooms?: readonly { id: string; name: string; kind: string; storey?: number; purposeTags?: readonly string[] }[];
  /** Optional founding scale tradition id (`'standard'` keeps the exact legacy path). */
  scaleTraditionId?: string;
  /** Optional derived physical architecture metrics for non-standard traditions. */
  architecture?: ArchitectureMetrics;
  /** Optional multi-species furniture fit tags stocked by buildings in this tradition. */
  acceptedFits?: readonly FurnitureFitTag[];
  /** True when venues in this tradition stock inclusive multi-fit seating and work options. */
  inclusive?: boolean;
}

/** The usual window of each kind of building, in metres, and how far apart they stand. What isn't listed has the plain one. */
const PLAIN_WINDOW = { w: 1.12, h: 1.35, sill: 0.9, apart: 2.6 };
const WINDOWS: Partial<Record<BuildingVisualKit, typeof PLAIN_WINDOW>> = {
  modern: { w: 1.3, h: 1.4, sill: 0.88, apart: 2.7 },
  medieval: { w: 0.92, h: 1, sill: 0.98, apart: 2.3 },
  industrial: { w: 1.02, h: 1.7, sill: 0.72, apart: 2.3 },
  steampunk: { w: 1.1, h: 1.72, sill: 0.7, apart: 2.5 },
  arcane: { w: 0.92, h: 1.85, sill: 0.68, apart: 2.5 },
  solarpunk: { w: 1.7, h: 1.55, sill: 0.8, apart: 3 },
};
/** What a window measures in buildings of this kind, and how far apart they stand. */
export const usualWindow = (kit: BuildingVisualKit): typeof PLAIN_WINDOW => WINDOWS[kit] ?? PLAIN_WINDOW;
/** A door a grown person walks through without ducking, and not a gateway. */
const DOOR = { w: 1, h: 2.06 };

/** Deterministic FNV-1a 32-bit hash (never touches `game.rng`). */
export function blueprintHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function bpPick<T>(arr: readonly T[], hash: number, salt = 0): T {
  const idx = (blueprintHash(`${hash}:${salt}`) >>> 0) % arr.length;
  return arr[idx]!;
}

/** Style packs for modern + all 13 built-in WorldKitId kits preserving existing era authenticity. */
export const BUILDING_STYLE_PACKS: Readonly<Record<BuildingVisualKit, KitStylePack>> = {
  modern: {
    id: 'modern',
    label: 'Modern Metro',
    wallPalette: ['#d8a684', '#cbb39a', '#d9b797', '#c9a08a', '#b9c2b0', '#d8cdb8', '#a8b4bd', '#e0cba4'],
    roofColor: '#5a5c60',
    trimColor: '#fbf3e6',
    plinthColor: '#7a756c',
    accentColor: '#c96f4a',
    glowColor: '#ffd98f',
    glassColor: '#8fb6cc',
    windowStyle: 'glass',
    defaultRoof: 'flat',
    storeyH: 3.1,
    wallFinish: 'paint',
  },
  primitive: {
    id: 'primitive',
    label: 'Stone Hearth Neolithic',
    wallPalette: ['#b8926a', '#a47e58', '#9c7852'],
    roofColor: '#8c6b43',
    trimColor: '#5a3d24',
    plinthColor: '#7a6345',
    accentColor: '#ea580c',
    glowColor: '#fbbf24',
    glassColor: '#2d1f14',
    windowStyle: 'shutters',
    defaultRoof: 'conical',
    storeyH: 2.3,
    wallFinish: 'mud',
    hasConical: true,
  },
  medieval: {
    id: 'medieval',
    label: 'Medieval Timber & Stone',
    wallPalette: ['#efe4cd', '#e8d6b4', '#e6cfb0', '#dcd3bf', '#ecd9c4', '#d9c7a2'],
    roofColor: '#a65f45',
    trimColor: '#5a3f2b',
    plinthColor: '#8d877c',
    accentColor: '#8c2f35',
    glowColor: '#ffcf7d',
    glassColor: '#5d6b6c',
    windowStyle: 'shutters',
    defaultRoof: 'gable',
    storeyH: 2.75,
    wallFinish: 'timbered',
    hasJetty: true,
  },
  industrial: {
    id: 'industrial',
    label: 'First Industrial Brickworks',
    wallPalette: ['#7c4234', '#66392f', '#8c4a3c'],
    roofColor: '#3a3b3e',
    trimColor: '#2f2926',
    plinthColor: '#44403c',
    accentColor: '#fdba74',
    glowColor: '#fbbf24',
    glassColor: '#6e7e8c',
    windowStyle: 'glass',
    defaultRoof: 'sawtooth',
    storeyH: 3.1,
    wallFinish: 'brick',
    hasSmokestack: true,
  },
  steampunk: {
    id: 'steampunk',
    label: 'Steampunk Brass & Copper',
    wallPalette: ['#7c533c', '#6b4735', '#784e38'],
    roofColor: '#4d8b7b',
    trimColor: '#8f6233',
    plinthColor: '#3f3b37',
    accentColor: '#b27c35',
    glowColor: '#fde68a',
    glassColor: '#f5c26b',
    windowStyle: 'glass',
    defaultRoof: 'dome',
    storeyH: 3.1,
    wallFinish: 'brass',
    hasDome: true,
    hasBrassPipes: true,
  },
  solarpunk: {
    id: 'solarpunk',
    label: 'Solarpunk Mass-Timber',
    wallPalette: ['#f0ece1', '#e8f1e6', '#eaf0e2'],
    roofColor: '#3f8c4f',
    trimColor: '#805731',
    plinthColor: '#cbd5c0',
    accentColor: '#10b981',
    glowColor: '#a7f3d0',
    glassColor: '#9ad8d0',
    windowStyle: 'glass',
    defaultRoof: 'green',
    storeyH: 3.15,
    wallFinish: 'timber-green',
    hasSolar: true,
  },
  arcane: {
    id: 'arcane',
    label: 'Arcane Ashlar & Crystal',
    wallPalette: ['#d9d4c7', '#cfc9ba', '#e0dcd0'],
    roofColor: '#2e2b52',
    trimColor: '#b0914a',
    plinthColor: '#8e8a7f',
    accentColor: '#38bdf8',
    glowColor: '#67e8f9',
    glassColor: '#312e81',
    windowStyle: 'stained',
    defaultRoof: 'spire',
    storeyH: 3.2,
    wallFinish: 'ashlar',
    hasCrystalSpire: true,
  },
  'sci-fi': {
    id: 'sci-fi',
    label: 'Future Arcology',
    wallPalette: ['#56637a', '#4b586c', '#677388', '#5d6379', '#505f6e'],
    roofColor: '#3a4658',
    trimColor: '#273345',
    plinthColor: '#2b3442',
    accentColor: '#46d3ff',
    glowColor: '#46d3ff',
    glassColor: '#2d4358',
    windowStyle: 'ribbon',
    defaultRoof: 'flat',
    storeyH: 3.1,
    wallFinish: 'panel',
    hasNeon: true,
  },
  ruined: {
    id: 'ruined',
    label: 'Reclaimed Ruin',
    wallPalette: ['#9f998c', '#8e867a', '#9c8f7e', '#868981'],
    roofColor: '#5f5c55',
    trimColor: '#6b655c',
    plinthColor: '#5d5952',
    accentColor: '#8a5a3c',
    glowColor: '#ffcf7d',
    glassColor: '#262c31',
    windowStyle: 'boards',
    defaultRoof: 'worn',
    storeyH: 3.1,
    wallFinish: 'worn',
    hasWorn: true,
  },
  station: {
    id: 'station',
    label: 'Orbital Station Module',
    wallPalette: ['#c9d3dc', '#b8c4ce', '#d5dde4'],
    roofColor: '#5c6b7a',
    trimColor: '#3f4c59',
    plinthColor: '#323c48',
    accentColor: '#46d3ff',
    glowColor: '#46d3ff',
    glassColor: '#8fd0eb',
    windowStyle: 'ribbon',
    defaultRoof: 'flat',
    storeyH: 3.0,
    wallFinish: 'hull',
    hasNeon: true,
  },
  otherworld: {
    id: 'otherworld',
    label: 'Otherworld Grown House',
    wallPalette: ['#9c86a4', '#8e968f', '#b08a78'],
    roofColor: '#3f8f8c',
    trimColor: '#6b4f66',
    plinthColor: '#5c4b5a',
    accentColor: '#8ff0d8',
    glowColor: '#8ff0d8',
    glassColor: '#7ed8cc',
    windowStyle: 'glass',
    defaultRoof: 'dome',
    storeyH: 3.0,
    wallFinish: 'grown',
    hasDome: true,
  },
  lunar: {
    id: 'lunar',
    label: 'Lunar Outpost Dome',
    wallPalette: ['#dbe3ea', '#cfd8e0', '#c7d0d9'],
    roofColor: '#aeb9c4',
    trimColor: '#4c5968',
    plinthColor: '#626973',
    accentColor: '#38bdf8',
    glowColor: '#7dd3fc',
    glassColor: '#8fd0eb',
    windowStyle: 'ribbon',
    defaultRoof: 'dome',
    storeyH: 2.9,
    wallFinish: 'hull',
    hasDome: true,
  },
  martian: {
    id: 'martian',
    label: 'Martian Colony Habitat',
    wallPalette: ['#e2d5cc', '#d4bfb0', '#c9b4a6'],
    roofColor: '#9c5a40',
    trimColor: '#6e4535',
    plinthColor: '#7a4d3c',
    accentColor: '#ffb14a',
    glowColor: '#ffd58a',
    glassColor: '#9cd6eb',
    windowStyle: 'ribbon',
    defaultRoof: 'dome',
    storeyH: 2.95,
    wallFinish: 'hull',
    hasDome: true,
  },
  fey: {
    id: 'fey',
    label: 'Fey Crystal Spire',
    wallPalette: ['#6e8c88', '#5e7e82', '#7a8a9c'],
    roofColor: '#3f525e',
    trimColor: '#47b8a8',
    plinthColor: '#365452',
    accentColor: '#a884f5',
    glowColor: '#c5a8ff',
    glassColor: '#8ff0d8',
    windowStyle: 'stained',
    defaultRoof: 'spire',
    storeyH: 3.2,
    wallFinish: 'grown',
    hasCrystalSpire: true,
  },
};

export function stylePackForKit(kit?: WorldKitId | 'modern' | null): KitStylePack {
  if (!kit || kit === 'modern') return BUILDING_STYLE_PACKS.modern;
  return BUILDING_STYLE_PACKS[kit] ?? BUILDING_STYLE_PACKS.modern;
}

export function inferBuildingCategory(placeKind?: string): BuildingCategory {
  const k = (placeKind ?? '').toLowerCase();
  if (!k || k === 'infill') return 'infill';
  if (k === 'home' || k === 'homes' || k === 'cottage' || k === 'house') return 'home';
  if (k === 'courthouse' || k === 'court' || k === 'magistrate' || k === 'tribunal' || k === 'assize' || k === 'conclave' || k === 'prison')
    return 'courthouse';
  if (
    k === 'civic' ||
    k === 'town-hall' ||
    k === 'hall' ||
    k === 'cold-store' ||
    k === 'castle' ||
    k === 'chapel' ||
    k === 'notice-hall' ||
    k === 'firehouse'
  )
    return 'civic';
  if (
    k === 'industry' ||
    k === 'factory' ||
    k === 'mill' ||
    k === 'mine' ||
    k === 'oil-refinery' ||
    k === 'sawmill' ||
    k === 'warehouse' ||
    k === 'foundry'
  )
    return 'industry';
  if (k === 'workshop' || k === 'garage' || k === 'smithy' || k === 'coachworks' || k === 'hangar' || k === 'forge') return 'workshop';
  if (k === 'barn' || k === 'stable' || k === 'paddock') return 'barn';
  if (k === 'sanitation' || k === 'privy-cesspit' || k === 'septic-tank' || k === 'treatment-works' || k === 'rune-cistern' || k === 'bio-reclaimer')
    return 'sanitation';
  return 'venue';
}

interface RoomTemplate {
  id: string;
  name: string;
  kind: string;
  storey?: number;
  purposeTags: string[];
}

function defaultRoomsFor(category: BuildingCategory, placeKind: string, storeys: number): RoomTemplate[] {
  const k = placeKind.toLowerCase();
  switch (category) {
    case 'home':
      return storeys > 1
        ? [
            { id: 'living', name: 'Living Room', kind: 'living', storey: 0, purposeTags: ['rest', 'social'] },
            { id: 'kitchen', name: 'Kitchen', kind: 'kitchen', storey: 0, purposeTags: ['cooking'] },
            { id: 'bedroom', name: 'Bedroom', kind: 'bedroom', storey: 1, purposeTags: ['sleep'] },
            { id: 'bathroom', name: 'Bathroom', kind: 'bathroom', storey: 1, purposeTags: ['hygiene'] },
          ]
        : [
            { id: 'living', name: 'Living Room', kind: 'living', storey: 0, purposeTags: ['rest', 'social'] },
            { id: 'kitchen', name: 'Kitchen', kind: 'kitchen', storey: 0, purposeTags: ['cooking'] },
            { id: 'bedroom', name: 'Bedroom', kind: 'bedroom', storey: 0, purposeTags: ['sleep'] },
            { id: 'bathroom', name: 'Bathroom', kind: 'bathroom', storey: 0, purposeTags: ['hygiene'] },
          ];
    case 'infill':
      return [
        { id: 'main', name: 'Main Room', kind: 'living', storey: 0, purposeTags: ['rest'] },
        { id: 'kitchen', name: 'Kitchenette', kind: 'kitchen', storey: 0, purposeTags: ['cooking'] },
        ...(storeys > 1
          ? [
              { id: 'bed-up', name: 'Upstairs Bedroom', kind: 'bedroom', storey: 1, purposeTags: ['sleep'] },
              { id: 'bath-up', name: 'Washroom', kind: 'bathroom', storey: 1, purposeTags: ['hygiene'] },
            ]
          : []),
      ];
    case 'industry':
      return [
        { id: 'production', name: 'Production Floor', kind: 'workshop', storey: 0, purposeTags: ['industry', 'work', 'storage'] },
        { id: 'office', name: 'Foreman Office', kind: 'office', storey: 0, purposeTags: ['desk', 'ledger'] },
        { id: 'breakroom', name: 'Break Room', kind: 'living', storey: storeys > 1 ? 1 : 0, purposeTags: ['rest', 'break'] },
      ];
    case 'workshop':
      return [
        { id: 'bay', name: 'Service Bay', kind: 'workshop', storey: 0, purposeTags: ['workshop', 'repair', 'work'] },
        { id: 'parts', name: 'Parts & Office', kind: 'office', storey: 0, purposeTags: ['desk', 'storage'] },
      ];
    case 'barn':
      return [
        { id: 'stalls', name: 'Livestock Stalls', kind: 'stable', storey: 0, purposeTags: ['animals', 'barn', 'work'] },
        { id: 'tack', name: 'Tack Room', kind: 'workshop', storey: 0, purposeTags: ['storage', 'tack'] },
        ...(storeys > 1 ? [{ id: 'hayloft', name: 'Hayloft', kind: 'loft', storey: 1, purposeTags: ['storage', 'hay'] }] : []),
      ];
    case 'courthouse':
      return [
        { id: 'courtroom', name: 'Courtroom', kind: 'hall', storey: 0, purposeTags: ['justice', 'civic', 'hearing'] },
        { id: 'docket', name: 'Docket Office', kind: 'office', storey: 0, purposeTags: ['desk', 'records'] },
        { id: 'cells', name: 'Holding Cells', kind: 'cellar', storey: 0, purposeTags: ['cells', 'holding'] },
      ];
    case 'sanitation':
      return [
        { id: 'works', name: 'Pump & Works Hall', kind: 'workshop', storey: 0, purposeTags: ['sanitation', 'water', 'work'] },
        { id: 'control', name: 'Valve & Gauge Room', kind: 'office', storey: 0, purposeTags: ['controls', 'monitor'] },
      ];
    case 'civic':
      if (k === 'depot' || k === 'station' || k === 'rail-depot') {
        return [
          { id: 'waiting', name: 'Waiting Hall', kind: 'hall', storey: 0, purposeTags: ['depot', 'transit', 'waiting'] },
          { id: 'tickets', name: 'Ticket Office', kind: 'office', storey: 0, purposeTags: ['tickets', 'desk', 'transit'] },
        ];
      }
      return [
        { id: 'hall', name: 'Civic Hall', kind: 'hall', storey: 0, purposeTags: ['civic', 'gathering'] },
        { id: 'office', name: 'Clerk Office', kind: 'office', storey: 0, purposeTags: ['desk', 'records'] },
        ...(storeys > 1 ? [{ id: 'chamber', name: 'Council Chamber', kind: 'study', storey: 1, purposeTags: ['council'] }] : []),
      ];
    case 'venue': {
      if (/cafe|takeaway|bakery/.test(k)) {
        return [
          { id: 'front', name: 'Dining Floor', kind: 'cafe', storey: 0, purposeTags: ['food', 'social'] },
          { id: 'kitchen', name: 'Kitchen', kind: 'kitchen', storey: 0, purposeTags: ['cooking'] },
        ];
      }
      if (/pub|bar|tavern|club|lounge/.test(k)) {
        return [
          { id: 'taproom', name: 'Main Lounge', kind: 'bar', storey: 0, purposeTags: ['drinks', 'social'] },
          { id: 'back', name: 'Back Room', kind: 'living', storey: 0, purposeTags: ['rest', 'storage'] },
        ];
      }
      if (/clinic|hospital|apothecary|medbay/.test(k)) {
        return [
          { id: 'reception', name: 'Reception', kind: 'clinic', storey: 0, purposeTags: ['health', 'intake'] },
          { id: 'exam', name: 'Treatment Room', kind: 'clinic', storey: 0, purposeTags: ['health', 'treatment'] },
        ];
      }
      if (/library|school|college/.test(k)) {
        return [
          { id: 'stacks', name: 'Reading Hall', kind: 'library', storey: 0, purposeTags: ['study', 'books'] },
          { id: 'study', name: 'Study Room', kind: 'study', storey: storeys > 1 ? 1 : 0, purposeTags: ['study'] },
        ];
      }
      if (/gym|dojo/.test(k)) {
        return [
          { id: 'floor', name: 'Training Floor', kind: k === 'dojo' ? 'dojo' : 'gym', storey: 0, purposeTags: ['fitness'] },
          { id: 'locker', name: 'Changing Room', kind: 'bathroom', storey: 0, purposeTags: ['hygiene'] },
        ];
      }
      if (/hotel|hostel|inn/.test(k)) {
        return [
          { id: 'lobby', name: 'Lobby', kind: 'hall', storey: 0, purposeTags: ['social', 'reception'] },
          { id: 'suite', name: 'Guest Suite', kind: 'bedroom', storey: storeys > 1 ? 1 : 0, purposeTags: ['sleep'] },
        ];
      }
      if (/bath|spa|wellness/.test(k)) {
        return [
          { id: 'baths', name: 'Thermal Hall', kind: 'bathroom', storey: 0, purposeTags: ['hygiene', 'spa'] },
          { id: 'lounge', name: 'Relaxation Lounge', kind: 'living', storey: 0, purposeTags: ['rest', 'spa'] },
        ];
      }
      if (/bank|office/.test(k)) {
        return [
          { id: 'lobby', name: 'Main Floor', kind: 'office', storey: 0, purposeTags: ['work', 'desk'] },
          { id: 'vault', name: 'Back Office', kind: 'study', storey: 0, purposeTags: ['records'] },
        ];
      }
      return [
        { id: 'shopfloor', name: 'Sales Floor', kind: 'store', storey: 0, purposeTags: ['shop', 'social'] },
        { id: 'stockroom', name: 'Stockroom', kind: 'workshop', storey: 0, purposeTags: ['storage'] },
      ];
    }
  }
}

/** Partition a building interior footprint `(innerW x innerD)` deterministically into non-overlapping rooms. */
function partitionRooms(innerW: number, innerD: number, specs: readonly RoomTemplate[]): BlueprintRoom[] {
  const byStorey = new Map<number, RoomTemplate[]>();
  for (const s of specs) {
    const lv = Math.max(0, s.storey ?? 0);
    const list = byStorey.get(lv) ?? [];
    list.push(s);
    byStorey.set(lv, list);
  }
  const out: BlueprintRoom[] = [];
  for (const [storey, list] of [...byStorey.entries()].sort((a, b) => a[0] - b[0])) {
    const n = list.length;
    if (n === 1) {
      const s = list[0]!;
      out.push({
        id: s.id,
        name: s.name,
        kind: s.kind,
        storey,
        rect: { x: 0, z: 0, w: round2(innerW), d: round2(innerD) },
        purposeTags: [...s.purposeTags],
        doorSide: 's',
      });
    } else if (n === 2) {
      if (storey === 0 && innerW < 5.6) {
        // Tiny huts: stack front-to-back so both rooms span full width and x = 0 stays unobstructed.
        const frontD = round2(innerD * 0.56);
        const backD = round2(innerD - frontD);
        out.push(
          {
            id: list[0]!.id,
            name: list[0]!.name,
            kind: list[0]!.kind,
            storey,
            rect: { x: 0, z: round2(innerD / 2 - frontD / 2), w: round2(innerW), d: frontD },
            purposeTags: [...list[0]!.purposeTags],
            doorSide: 's',
          },
          {
            id: list[1]!.id,
            name: list[1]!.name,
            kind: list[1]!.kind,
            storey,
            rect: { x: 0, z: round2(-innerD / 2 + backD / 2), w: round2(innerW), d: backD },
            purposeTags: [...list[1]!.purposeTags],
            doorSide: 's',
          },
        );
      } else {
        const leftW = storey === 0 ? round2(Math.min(innerW - 2.1, Math.max(innerW * 0.62, innerW / 2 + 1.25))) : round2(innerW * 0.6);
        const rightW = round2(innerW - leftW);
        out.push(
          {
            id: list[0]!.id,
            name: list[0]!.name,
            kind: list[0]!.kind,
            storey,
            rect: { x: round2(-innerW / 2 + leftW / 2), z: 0, w: leftW, d: round2(innerD) },
            purposeTags: [...list[0]!.purposeTags],
            doorSide: 's',
          },
          {
            id: list[1]!.id,
            name: list[1]!.name,
            kind: list[1]!.kind,
            storey,
            rect: { x: round2(innerW / 2 - rightW / 2), z: 0, w: rightW, d: round2(innerD) },
            purposeTags: [...list[1]!.purposeTags],
            doorSide: 'w',
          },
        );
      }
    } else {
      // Split front-to-back row: keep ground-floor vertical partitions clear of the centered x = 0 door.
      const frontD = round2(innerD * 0.52);
      const backD = round2(innerD - frontD);
      const topRow = Math.ceil(n / 2);
      const botRow = n - topRow;
      for (let i = 0; i < n; i++) {
        const isFront = i < topRow;
        const idx = isFront ? i : i - topRow;
        const count = isFront ? topRow : botRow;
        let rw = round2(innerW / count);
        let rx = round2(-innerW / 2 + rw * (idx + 0.5));
        if (count === 2 && storey === 0 && innerW >= 5.6) {
          const leftW = round2(Math.min(innerW - 2.2, Math.max(innerW * 0.62, innerW / 2 + 1.25)));
          const rightW = round2(innerW - leftW);
          rw = idx === 0 ? leftW : rightW;
          rx = idx === 0 ? round2(-innerW / 2 + leftW / 2) : round2(innerW / 2 - rightW / 2);
        }
        const rd = isFront ? frontD : backD;
        const rz = round2(isFront ? innerD / 2 - frontD / 2 : -innerD / 2 + backD / 2);
        const s = list[i]!;
        out.push({
          id: s.id,
          name: s.name,
          kind: s.kind,
          storey,
          rect: { x: rx, z: rz, w: rw, d: rd },
          purposeTags: [...s.purposeTags],
          doorSide: isFront ? 's' : 's',
        });
      }
    }
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function wallStyleForKit(kit: BuildingVisualKit): MassingWallStyle {
  switch (kit) {
    case 'primitive':
      return 'mud';
    case 'medieval':
      return 'timber';
    case 'industrial':
    case 'steampunk':
      return 'brick';
    case 'arcane':
      return 'stone';
    case 'sci-fi':
      return 'curtain';
    case 'station':
    case 'lunar':
    case 'martian':
      return 'hull';
    case 'fey':
    case 'otherworld':
      return 'grown';
    case 'ruined':
      return 'worn';
    default:
      return 'solid';
  }
}

/**
 * Backward-compatible adapter wrapping legacy `{ w, d, storeys, roof }` dimensions
 * into a single-volume `MassingGraph` (`archetype: 'legacy-box'`).
 */
export function legacyMassingAdapter(
  w: number,
  d: number,
  storeys: number,
  roof: MassingRoofKind,
  opts?: { wallStyle?: MassingWallStyle; stairKind?: MassingStairKind; doubleHeight?: boolean; mezzanine?: MassingVolume['mezzanine'] },
): MassingGraph {
  const safeStoreys = Math.max(1, Math.round(storeys));
  const stairKind = opts?.stairKind ?? 'straight';
  return {
    archetype: 'legacy-box',
    primaryKind: 'rect',
    hasCourtyard: false,
    stairKind,
    volumes: [
      {
        id: 'main',
        kind: 'rect',
        x: 0,
        z: 0,
        w: round2(w),
        d: round2(d),
        baseStorey: 0,
        storeys: safeStoreys,
        ...(opts?.doubleHeight ? { doubleHeight: true } : {}),
        ...(opts?.mezzanine ? { mezzanine: opts.mezzanine } : {}),
        roof,
        wallStyle: opts?.wallStyle ?? 'solid',
        stairKind,
        role: 'main',
      },
    ],
  };
}

/**
 * Deterministically resolve the `BuildingArchetypeId` and composable `MassingGraph`
 * for any kit/category/placeKind (or explicit archetype override).
 * Pure function — never mutates `game.rng`.
 */
export function inferArchetypeAndMassing(
  kit: BuildingVisualKit,
  category: BuildingCategory,
  placeKind: string,
  w: number,
  d: number,
  storeys: number,
  roof: BlueprintRoofKind,
  stylePack: KitStylePack,
  explicitArchetype?: BuildingArchetypeId,
  opts?: { stairKind?: MassingStairKind; doubleHeight?: boolean; front?: 'south' | 'north' },
): { archetype: BuildingArchetypeId; massing: MassingGraph; storeys: number } {
  const k = placeKind.toLowerCase();
  let archetype: BuildingArchetypeId = explicitArchetype ?? 'legacy-box';

  if (!explicitArchetype) {
    if (k === 'depot' || k === 'station' || k === 'rail-depot') archetype = 'rail-depot';
    else if (k === 'stadium' || k === 'arena') archetype = 'stadium-arena';
    else if (k === 'mansion') archetype = 'courtyard-mansion';
    else if (k === 'casino' || k === 'theatre' || k === 'theater') archetype = 'casino-theatre';
    // Where there is no room for wings, it is a lock-up like any other.
    else if (k === 'prison' && w >= 27 && d >= 15) archetype = 'prison';
    else if (k === 'prison' || k === 'courthouse' || k === 'jail' || k === 'jailhouse' || category === 'courthouse') archetype = 'courthouse-jail';
    else if (k === 'cavern' || k === 'cavern-entrance') archetype = 'cavern-entrance';
    else if (k === 'lodge' || k === 'council-lodge') archetype = 'council-lodge';
    else if (k === 'hearth-plaza') archetype = 'hearth-plaza';
    else if (k === 'drying-canopy') archetype = 'drying-canopy';
    else if (k === 'watchtower') archetype = 'watchtower';
    else if (k === 'guildhall') archetype = 'guildhall';
    else if (kit === 'primitive') {
      if (category === 'civic') archetype = 'council-lodge';
      else if (k === 'shop' || k === 'workshop' || category === 'workshop') archetype = 'drying-canopy';
      else archetype = 'round-hut';
    } else if (kit === 'medieval') {
      if (k === 'castle') archetype = 'castle-keep';
      else if (k === 'chapel') archetype = 'vaulted-chapel';
      else if (k === 'mill') archetype = 'windmill';
      else if (k === 'smithy') archetype = 'lean-to-smithy';
      else if (category === 'barn' || k === 'barn' || k === 'stable') archetype = 'open-barn';
      else if (k === 'pub' || k === 'library') archetype = 'guildhall';
      else archetype = 'legacy-box';
    } else if (kit === 'lunar' || kit === 'martian') {
      archetype = 'outpost-dome';
    } else if (kit === 'fey') {
      archetype = 'crystal-spire';
    } else if (kit === 'otherworld') {
      archetype = 'grown-pod';
    } else if (kit === 'ruined') {
      archetype = 'worn-ruin';
    } else if (category === 'industry' || k === 'factory' || k === 'warehouse') {
      archetype = 'clear-span-factory';
    } else {
      archetype = 'legacy-box';
    }
  }

  const wallStyle = wallStyleForKit(kit);
  const s = Math.max(1, Math.round(storeys));

  switch (archetype) {
    case 'round-hut': {
      const rDia = round2(Math.max(4.5, Math.min(w, d) * 0.96));
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'hut',
              kind: 'drum',
              x: 0,
              z: 0,
              w: rDia,
              d: rDia,
              baseStorey: 0,
              storeys: 1,
              sides: 10,
              taper: 0.96,
              roof: 'conical',
              wallStyle: 'mud',
              wallColor: stylePack.wallPalette[0],
              roofColor: stylePack.roofColor,
              role: 'main',
            },
          ],
        },
      };
    }
    case 'council-lodge': {
      const dia = round2(Math.max(6.5, Math.min(w, d) * 0.98));
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'lodge',
              kind: 'drum',
              x: 0,
              z: 0,
              w: dia,
              d: dia,
              baseStorey: 0,
              storeys: 1,
              doubleHeight: true,
              sides: 12,
              taper: 0.94,
              roof: 'conical',
              wallStyle: 'mud',
              role: 'grand-hall',
            },
          ],
        },
      };
    }
    case 'drying-canopy':
    case 'hearth-plaza': {
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'canopy',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'canopy',
              kind: 'canopy',
              x: 0,
              z: 0,
              w: round2(w),
              d: round2(d),
              baseStorey: 0,
              storeys: 1,
              roof: archetype === 'hearth-plaza' ? 'open' : 'shed',
              wallStyle: 'open',
              openSides: archetype === 'hearth-plaza' ? ['n', 's', 'e', 'w'] : ['s', 'e', 'w'],
              role: 'canopy',
            },
          ],
        },
      };
    }
    case 'cavern-entrance': {
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'canopy',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'arch',
              kind: 'canopy',
              x: 0,
              z: 0,
              w: round2(w),
              d: round2(d),
              baseStorey: 0,
              storeys: 1,
              roof: 'hip',
              wallStyle: 'stone',
              openSides: ['s'],
              role: 'canopy',
            },
          ],
        },
      };
    }
    case 'castle-keep': {
      const tw = round2(Math.max(2.6, Math.min(4.2, Math.min(w, d) * 0.22)));
      const wallT = round2(Math.max(1.8, Math.min(2.6, w * 0.1)));
      const keepD = round2(Math.max(4.5, d * 0.34));
      const gateD = round2(Math.max(3.0, d * 0.18));
      const keepW = round2(Math.max(4.5, w - tw * 1.4));
      const courtW = round2(Math.max(3.2, w - wallT * 2 - tw * 0.4));
      const courtD = round2(Math.max(3.2, d - keepD - gateD));
      const courtZ = round2(-d / 2 + keepD + courtD / 2);
      const wingD = courtD;
      const keepStoreys = Math.max(2, Math.min(3, s));
      const wallStoreys = 2;
      const towerStoreys = keepStoreys + 1;
      const stoneWall = '#a7a196';
      const stoneDark = '#8d877c';
      const slateRoof = '#6d7480';
      return {
        archetype,
        storeys: keepStoreys,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: true,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'keep',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + keepD / 2),
              w: keepW,
              d: keepD,
              baseStorey: 0,
              storeys: keepStoreys,
              doubleHeight: true,
              mezzanine: 'north',
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: stoneWall,
              roofColor: slateRoof,
              stairKind: 'spiral',
              role: 'keep',
            },
            {
              id: 'bailey',
              kind: 'courtyard',
              x: 0,
              z: courtZ,
              w: courtW,
              d: courtD,
              baseStorey: 0,
              storeys: 1,
              roof: 'open',
              wallStyle: 'open',
              isVoid: true,
              role: 'bailey',
            },
            {
              id: 'curtain-w',
              kind: 'rect',
              x: round2(-w / 2 + wallT / 2),
              z: courtZ,
              w: wallT,
              d: wingD,
              baseStorey: 0,
              storeys: wallStoreys,
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: stoneDark,
              roofColor: slateRoof,
              role: 'curtain',
            },
            {
              id: 'curtain-e',
              kind: 'rect',
              x: round2(w / 2 - wallT / 2),
              z: courtZ,
              w: wallT,
              d: wingD,
              baseStorey: 0,
              storeys: wallStoreys,
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: stoneDark,
              roofColor: slateRoof,
              role: 'curtain',
            },
            {
              id: 'gatehouse',
              kind: 'rect',
              x: 0,
              z: round2(d / 2 - gateD / 2),
              w: keepW,
              d: gateD,
              baseStorey: 0,
              storeys: wallStoreys,
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: stoneWall,
              roofColor: slateRoof,
              openSides: ['s', 'n'],
              role: 'gatehouse',
            },
            {
              id: 'tower-nw',
              kind: 'drum',
              x: round2(-w / 2 + tw / 2),
              z: round2(-d / 2 + tw / 2),
              w: tw,
              d: tw,
              baseStorey: 0,
              storeys: towerStoreys,
              sides: 8,
              taper: 0.96,
              roof: 'conical',
              wallStyle: 'stone',
              wallColor: stoneWall,
              roofColor: slateRoof,
              stairKind: 'spiral',
              role: 'tower',
            },
            {
              id: 'tower-ne',
              kind: 'drum',
              x: round2(w / 2 - tw / 2),
              z: round2(-d / 2 + tw / 2),
              w: tw,
              d: tw,
              baseStorey: 0,
              storeys: towerStoreys,
              sides: 8,
              taper: 0.96,
              roof: 'conical',
              wallStyle: 'stone',
              wallColor: stoneWall,
              roofColor: slateRoof,
              role: 'tower',
            },
            {
              id: 'tower-sw',
              kind: 'drum',
              x: round2(-w / 2 + tw / 2),
              z: round2(d / 2 - tw / 2),
              w: tw,
              d: tw,
              baseStorey: 0,
              storeys: wallStoreys,
              sides: 8,
              taper: 0.96,
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: stoneWall,
              roofColor: slateRoof,
              role: 'tower',
            },
            {
              id: 'tower-se',
              kind: 'drum',
              x: round2(w / 2 - tw / 2),
              z: round2(d / 2 - tw / 2),
              w: tw,
              d: tw,
              baseStorey: 0,
              storeys: wallStoreys,
              sides: 8,
              taper: 0.96,
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: stoneWall,
              roofColor: slateRoof,
              role: 'tower',
            },
          ],
        },
      };
    }
    case 'vaulted-chapel': {
      const towerD = round2(Math.min(4.4, d * 0.28));
      const naveD = round2(Math.max(4.5, d - towerD));
      const towerW = round2(Math.min(4.6, w * 0.48));
      return {
        archetype,
        storeys: 2,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'nave',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + naveD / 2),
              w: round2(w * 0.88),
              d: naveD,
              baseStorey: 0,
              storeys: 2,
              doubleHeight: true,
              roof: 'vault',
              wallStyle: 'stone',
              role: 'nave',
            },
            {
              id: 'belltower',
              kind: 'rect',
              x: 0,
              z: round2(d / 2 - towerD / 2),
              w: towerW,
              d: towerD,
              baseStorey: 0,
              storeys: 3,
              roof: 'spire',
              wallStyle: 'stone',
              stairKind: 'spiral',
              role: 'belltower',
            },
          ],
        },
      };
    }
    case 'windmill': {
      const dia = round2(Math.max(4.8, Math.min(w, d) - 0.6));
      const porchD = round2(Math.min(2.0, d * 0.2));
      const millStoreys = Math.max(2, s);
      return {
        archetype,
        storeys: millStoreys,
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'mill',
              kind: 'drum',
              x: 0,
              z: round2(-porchD * 0.15),
              w: dia,
              d: dia,
              baseStorey: 0,
              storeys: millStoreys,
              sides: 12,
              taper: 0.72,
              roof: 'conical',
              wallStyle: 'stone',
              stairKind: 'spiral',
              role: 'tower',
            },
          ],
        },
      };
    }
    case 'watchtower': {
      const dia = round2(Math.max(4.6, Math.min(w, d) * 0.92));
      const twStoreys = Math.max(2, Math.min(4, s + 1));
      return {
        archetype,
        storeys: twStoreys,
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'tower',
              kind: 'drum',
              x: 0,
              z: 0,
              w: dia,
              d: dia,
              baseStorey: 0,
              storeys: twStoreys,
              sides: 10,
              taper: 0.94,
              roof: 'crenellated',
              wallStyle: 'stone',
              wallColor: '#a7a196',
              roofColor: '#6d7480',
              stairKind: 'spiral',
              role: 'tower',
            },
          ],
        },
      };
    }
    case 'lean-to-smithy': {
      const forgeD = round2(d * 0.66);
      const canopyD = round2(Math.max(2.0, d - forgeD));
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'forge',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + forgeD / 2),
              w: round2(w),
              d: forgeD,
              baseStorey: 0,
              storeys: 1,
              roof: 'gable',
              wallStyle: 'stone',
              role: 'main',
            },
            {
              id: 'leanto',
              kind: 'canopy',
              x: 0,
              z: round2(d / 2 - canopyD / 2),
              w: round2(w),
              d: canopyD,
              baseStorey: 0,
              storeys: 1,
              roof: 'shed',
              wallStyle: 'open',
              openSides: ['n', 's', 'e', 'w'],
              role: 'canopy',
            },
          ],
        },
      };
    }
    case 'open-barn': {
      const mainD = round2(d * 0.72);
      const bayD = round2(Math.max(1.8, d - mainD));
      return {
        archetype,
        storeys: s,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'barn',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + mainD / 2),
              w: round2(w),
              d: mainD,
              baseStorey: 0,
              storeys: s,
              roof: 'gable',
              wallStyle: kit === 'medieval' ? 'timber' : wallStyle,
              role: 'main',
            },
            {
              id: 'lean-bay',
              kind: 'canopy',
              x: 0,
              z: round2(d / 2 - bayD / 2),
              w: round2(w),
              d: bayD,
              baseStorey: 0,
              storeys: 1,
              roof: 'shed',
              wallStyle: 'open',
              openSides: ['n', 's', 'e', 'w'],
              role: 'canopy',
            },
          ],
        },
      };
    }
    case 'guildhall': {
      const gStoreys = Math.max(2, s);
      return {
        archetype,
        storeys: gStoreys,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'grand',
          volumes: [
            {
              id: 'hall',
              kind: 'rect',
              x: 0,
              z: 0,
              w: round2(w),
              d: round2(d),
              baseStorey: 0,
              storeys: gStoreys,
              doubleHeight: true,
              mezzanine: 'north',
              roof: kit === 'medieval' ? 'gable' : roof,
              wallStyle: kit === 'medieval' ? 'timber' : wallStyle,
              stairKind: 'grand',
              role: 'grand-hall',
            },
          ],
        },
      };
    }
    case 'rail-depot': {
      const officeD = round2(Math.max(2.4, d * 0.48));
      const canopyD = round2(Math.max(2.0, d - officeD));
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'canopy',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'ticket-office',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + officeD / 2),
              w: round2(Math.max(4.4, w * 0.68)),
              d: officeD,
              baseStorey: 0,
              storeys: 1,
              roof: 'gable',
              wallStyle,
              role: 'ticket-office',
            },
            {
              id: 'canopy',
              kind: 'canopy',
              x: 0,
              z: round2(d / 2 - canopyD / 2),
              w: round2(w),
              d: canopyD,
              baseStorey: 0,
              storeys: 1,
              roof: 'shed',
              wallStyle: 'open',
              openSides: ['n', 's', 'e', 'w'],
              role: 'canopy',
            },
          ],
        },
      };
    }
    case 'stadium-arena': {
      // A real one has rows upon rows of seats; a little one no more than three steps.
      const large = Math.min(w, d) >= 40;
      return {
        archetype,
        storeys: 2,
        massing: {
          archetype,
          primaryKind: 'bowl',
          hasCourtyard: true,
          stairKind: 'grand',
          volumes: [
            {
              id: 'arena',
              kind: 'bowl',
              x: 0,
              z: 0,
              w: round2(w),
              d: round2(d),
              baseStorey: 0,
              storeys: large ? Math.max(3, s) : 2,
              sides: large ? 28 : 12,
              innerRatio: large ? 0.6 : 0.52,
              tiers: large ? 9 : 3,
              roof: 'open',
              wallStyle: 'curtain',
              openSides: ['s'],
              role: 'arena',
            },
          ],
        },
      };
    }
    case 'courtyard-mansion': {
      const wingD = round2(Math.max(2.8, d * 0.28));
      const wingW = round2(Math.max(2.6, w * 0.24));
      const courtW = round2(Math.max(2.8, w - wingW * 2));
      const courtD = round2(Math.max(2.8, d - wingD * 2));
      const mStoreys = Math.max(2, s);
      return {
        archetype,
        storeys: mStoreys,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: true,
          stairKind: 'grand',
          volumes: [
            {
              id: 'wing-n',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + wingD / 2),
              w: round2(w),
              d: wingD,
              baseStorey: 0,
              storeys: mStoreys,
              doubleHeight: true,
              roof: 'hip',
              wallStyle,
              stairKind: 'grand',
              role: 'grand-hall',
            },
            {
              id: 'courtyard',
              kind: 'courtyard',
              x: 0,
              z: 0,
              w: courtW,
              d: courtD,
              baseStorey: 0,
              storeys: 1,
              roof: 'open',
              wallStyle: 'open',
              isVoid: true,
              role: 'courtyard',
            },
            {
              id: 'wing-w',
              kind: 'rect',
              x: round2(-w / 2 + wingW / 2),
              z: 0,
              w: wingW,
              d: courtD,
              baseStorey: 0,
              storeys: mStoreys,
              roof: 'hip',
              wallStyle,
              role: 'wing',
            },
            {
              id: 'wing-e',
              kind: 'rect',
              x: round2(w / 2 - wingW / 2),
              z: 0,
              w: wingW,
              d: courtD,
              baseStorey: 0,
              storeys: mStoreys,
              roof: 'hip',
              wallStyle,
              role: 'wing',
            },
            {
              id: 'wing-s',
              kind: 'rect',
              x: 0,
              z: round2(d / 2 - wingD / 2),
              w: round2(w),
              d: wingD,
              baseStorey: 0,
              storeys: Math.max(1, mStoreys - 1),
              roof: 'hip',
              wallStyle,
              role: 'lobby',
            },
          ],
        },
      };
    }
    case 'casino-theatre': {
      const lobbyD = round2(Math.max(2.6, d * 0.28));
      const hallD = round2(Math.max(4.0, d - lobbyD));
      const tStoreys = Math.max(2, s);
      return {
        archetype,
        storeys: tStoreys,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'grand',
          volumes: [
            {
              id: 'auditorium',
              kind: 'rect',
              x: 0,
              z: round2(-d / 2 + hallD / 2),
              w: round2(w),
              d: hallD,
              baseStorey: 0,
              storeys: tStoreys,
              doubleHeight: true,
              mezzanine: 'south',
              roof: 'vault',
              wallStyle,
              stairKind: 'grand',
              role: 'grand-hall',
            },
            {
              id: 'lobby',
              kind: 'rect',
              x: 0,
              z: round2(d / 2 - lobbyD / 2),
              w: round2(w * 0.92),
              d: lobbyD,
              baseStorey: 0,
              storeys: 1,
              roof: 'flat',
              wallStyle: kit === 'medieval' ? 'timber' : 'curtain',
              role: 'lobby',
            },
          ],
        },
      };
    }
    case 'courthouse-jail': {
      const porticoD = round2(Math.min(2.2, d * 0.22));
      const mainD = round2(Math.max(4.2, d - porticoD));
      // Keep courtroom/cellblock partition well clear (>1.1 m) of the centered x=0 front door.
      const courtW = round2(Math.min(w - 2.8, w * (w < 24 && w > 18 ? 0.6 : 0.65)));
      const cellW = round2(Math.max(2.8, w - courtW));
      const cStoreys = Math.max(1, s);
      // The cells need no more than a row of them and a corridor. What is left is a yard, on the side you look from.
      const row = round2(Math.min(mainD, Math.max(8, Math.min(9.6, mainD * 0.62))));
      const yardD = mainD - row >= 2.6 && cellW >= 5 ? round2(mainD - row) : 0;
      const wingD = yardD ? row : mainD;
      const turned = opts?.front === 'north';
      return {
        archetype,
        storeys: cStoreys,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'grand',
          volumes: [
            {
              id: 'courtroom',
              kind: 'rect',
              x: round2(-w / 2 + courtW / 2),
              z: round2(-d / 2 + mainD / 2),
              w: courtW,
              d: mainD,
              baseStorey: 0,
              storeys: cStoreys,
              doubleHeight: cStoreys > 1,
              roof: 'hip',
              wallStyle,
              stairKind: 'grand',
              role: 'courtroom',
            },
            {
              id: 'cellblock',
              kind: 'rect',
              x: round2(w / 2 - cellW / 2),
              z: round2(-d / 2 + (turned ? mainD - wingD / 2 : wingD / 2)),
              w: cellW,
              d: wingD,
              baseStorey: 0,
              storeys: 1,
              roof: 'flat',
              wallStyle: kit === 'primitive' ? 'mud' : kit === 'medieval' ? 'stone' : 'cellbars',
              role: 'cellblock',
            },
            ...(yardD
              ? [
                  {
                    id: 'yard',
                    kind: 'courtyard' as const,
                    x: round2(w / 2 - cellW / 2),
                    z: round2(-d / 2 + (turned ? yardD / 2 : mainD - yardD / 2)),
                    w: cellW,
                    d: yardD,
                    storeys: 1,
                    roof: 'open' as const,
                    wallStyle: 'open' as const,
                    isVoid: true,
                    role: 'yard',
                  },
                ]
              : []),
            {
              id: 'portico',
              kind: 'canopy',
              x: 0,
              z: round2(d / 2 - porticoD / 2),
              w: round2(Math.min(w, courtW + 1.2, 13)),
              d: porticoD,
              baseStorey: 0,
              storeys: 1,
              roof: 'flat',
              wallStyle: 'open',
              openSides: ['n', 's', 'e', 'w'],
              role: 'portico',
            },
          ],
        },
      };
    }
    case 'prison': {
      // Three wings of cells along the back, one behind the gatehouse and one behind each yard.
      const third = round2(w / 3);
      const back = round2(Math.min(9.6, d * 0.52));
      const front = round2(d - back);
      const wing = (id: string, k: number, doorSides: BlueprintSide[]): MassingVolume => ({
        id,
        kind: 'rect',
        x: round2(k * third),
        z: round2(-d / 2 + back / 2),
        w: third,
        d: back,
        baseStorey: 0,
        storeys: 1,
        roof: 'flat',
        wallStyle: kit === 'medieval' || kit === 'arcane' ? 'stone' : 'brick',
        role: 'cellblock',
        doorSides,
      });
      const yard = (id: string, k: number): MassingVolume => ({
        id,
        kind: 'courtyard',
        x: round2(k * third),
        z: round2(d / 2 - front / 2),
        w: third,
        d: front,
        storeys: 1,
        roof: 'open',
        wallStyle: 'open',
        isVoid: true,
        role: 'yard',
      });
      return {
        archetype,
        storeys: 1,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: 'straight',
          volumes: [
            {
              id: 'gate',
              kind: 'rect',
              x: 0,
              z: round2(d / 2 - front / 2),
              w: third,
              d: front,
              baseStorey: 0,
              storeys: 1,
              roof: 'hip',
              wallStyle: kit === 'medieval' || kit === 'arcane' ? 'stone' : 'brick',
              role: 'guardhouse',
              doorSides: ['s', 'n'],
            },
            wing('wing-a', -1, ['e', 's']),
            wing('wing-b', 0, ['s', 'e', 'w']),
            wing('wing-c', 1, ['w', 's']),
            yard('yard-a', -1),
            yard('yard-c', 1),
          ],
        },
      };
    }
    case 'clear-span-factory': {
      return {
        archetype,
        storeys: s,
        massing: {
          archetype,
          primaryKind: 'rect',
          hasCourtyard: false,
          stairKind: opts?.stairKind ?? 'straight',
          volumes: [
            {
              id: 'main',
              kind: 'rect',
              x: 0,
              z: 0,
              w: round2(w),
              d: round2(d),
              baseStorey: 0,
              storeys: s,
              doubleHeight: s > 1,
              ...(s > 1 ? { mezzanine: 'north' as const } : {}),
              roof: kit === 'sci-fi' || kit === 'station' ? 'flat' : 'sawtooth',
              wallStyle,
              stairKind: opts?.stairKind ?? 'straight',
              role: 'factory',
            },
          ],
        },
      };
    }
    case 'outpost-dome': {
      const dia = round2(Math.max(4.8, Math.min(w, d) * 0.96));
      return {
        archetype,
        storeys: Math.min(2, s),
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'dome',
              kind: 'drum',
              x: 0,
              z: 0,
              w: dia,
              d: dia,
              baseStorey: 0,
              storeys: Math.min(2, s),
              sides: 12,
              taper: 0.92,
              roof: 'dome',
              wallStyle: 'hull',
              stairKind: 'spiral',
              role: 'main',
            },
          ],
        },
      };
    }
    case 'crystal-spire': {
      const dia = round2(Math.max(4.6, Math.min(w, d) * 0.92));
      return {
        archetype,
        storeys: Math.min(2, s),
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'spire',
              kind: 'drum',
              x: 0,
              z: 0,
              w: dia,
              d: dia,
              baseStorey: 0,
              storeys: Math.min(2, s),
              sides: 8,
              taper: 0.88,
              roof: 'spire',
              wallStyle: 'grown',
              stairKind: 'spiral',
              role: 'main',
            },
          ],
        },
      };
    }
    case 'grown-pod': {
      const dia = round2(Math.max(4.6, Math.min(w, d) * 0.94));
      return {
        archetype,
        storeys: Math.min(2, s),
        massing: {
          archetype,
          primaryKind: 'drum',
          hasCourtyard: false,
          stairKind: 'spiral',
          volumes: [
            {
              id: 'pod',
              kind: 'drum',
              x: 0,
              z: 0,
              w: dia,
              d: dia,
              baseStorey: 0,
              storeys: Math.min(2, s),
              sides: 10,
              taper: 0.9,
              roof: 'dome',
              wallStyle: 'grown',
              stairKind: 'spiral',
              role: 'main',
            },
          ],
        },
      };
    }
    case 'worn-ruin': {
      return {
        archetype,
        storeys: s,
        massing: legacyMassingAdapter(w, d, s, 'worn', { wallStyle: 'worn', stairKind: opts?.stairKind ?? 'straight' }),
      };
    }
    default: {
      return {
        archetype: 'legacy-box',
        storeys: s,
        massing: legacyMassingAdapter(w, d, s, roof, {
          wallStyle,
          stairKind: opts?.stairKind ?? 'straight',
          ...(opts?.doubleHeight ? { doubleHeight: true } : {}),
        }),
      };
    }
  }
}

/** Partition rooms according to a composable `MassingGraph` layout while keeping `doors[0]` centered & clear. */
function partitionRoomsForMassing(
  innerW: number,
  innerD: number,
  specs: readonly RoomTemplate[],
  massing: MassingGraph,
  archetype: BuildingArchetypeId,
): BlueprintRoom[] {
  // Legacy boxes & standard multi-room layouts keep the proven partitioner untouched.
  if (
    archetype === 'legacy-box' ||
    archetype === 'worn-ruin' ||
    archetype === 'clear-span-factory' ||
    archetype === 'open-barn' ||
    archetype === 'lean-to-smithy' ||
    archetype === 'rail-depot'
  ) {
    const base = partitionRooms(innerW, innerD, specs);
    const primaryVol = massing.volumes[0];
    return base.map((rm) => ({
      ...rm,
      volumeId: primaryVol?.id ?? 'main',
      ...(archetype === 'rail-depot' || archetype === 'lean-to-smithy' ? { layoutPattern: 'grand-hall' as const } : {}),
    }));
  }

  // Circular / polygonal drums (round huts, council lodges, windmills, watchtowers, outpost domes, crystal spires, grown pods).
  if (massing.primaryKind === 'drum') {
    const vol = massing.volumes[0]!;
    const rad = round2(Math.max(1.8, Math.min(vol.w, vol.d) / 2 - 0.34));
    const sides = vol.sides ?? 10;
    const byStorey = new Map<number, RoomTemplate[]>();
    for (const s of specs) {
      const lv = Math.max(0, s.storey ?? 0);
      const list = byStorey.get(lv) ?? [];
      list.push(s);
      byStorey.set(lv, list);
    }
    const out: BlueprintRoom[] = [];
    for (const [storey, list] of [...byStorey.entries()].sort((a, b) => a[0] - b[0])) {
      const primary = list[0]!;
      const inscribed = round2(rad * 1.41);
      // One open radial room per storey keeps curved interior sightlines unobstructed & matches `RoomSlotSolver` circular bounds.
      out.push({
        id: primary.id,
        name: list.length > 1 ? primary.name : primary.name,
        kind: primary.kind,
        storey,
        rect: { x: 0, z: round2(vol.z), w: inscribed, d: inscribed },
        purposeTags: [...new Set(list.flatMap((l) => l.purposeTags))],
        doorSide: 's',
        volumeId: vol.id,
        shape: 'circle',
        radius: rad,
        sides,
        layoutPattern: 'radial',
      });
    }
    return out;
  }

  // Stadium / arena bowl: open central pitch + perimeter concourse/seating ring.
  if (massing.primaryKind === 'bowl') {
    const vol = massing.volumes[0]!;
    const pitchW = round2(innerW * (vol.innerRatio ?? 0.52));
    const pitchD = round2(innerD * (vol.innerRatio ?? 0.52));
    return [
      {
        id: 'pitch',
        name: 'Arena Floor',
        kind: 'hall',
        storey: 0,
        rect: { x: 0, z: 0, w: pitchW, d: pitchD },
        purposeTags: ['arena', 'sports', 'gathering'],
        doorSide: 's',
        volumeId: vol.id,
        shape: 'circle',
        radius: round2(Math.min(pitchW, pitchD) / 2),
        sides: vol.sides ?? 12,
        isCourtyard: true,
        layoutPattern: 'courtyard',
      },
      {
        id: 'concourse',
        name: 'Upper Concourse',
        kind: 'hall',
        storey: 1,
        rect: { x: 0, z: round2(-innerD * 0.3), w: round2(innerW * 0.6), d: round2(innerD * 0.24) },
        purposeTags: ['seating', 'viewing'],
        doorSide: 's',
        volumeId: vol.id,
        isMezzanine: true,
        layoutPattern: 'radial',
      },
    ];
  }

  // Open canopies (drying canopy, hearth plaza, cavern entrance).
  if (massing.primaryKind === 'canopy') {
    const vol = massing.volumes[0]!;
    return [
      {
        id: specs[0]?.id ?? 'canopy',
        name: specs[0]?.name ?? 'Covered Shelter',
        kind: specs[0]?.kind ?? 'workshop',
        storey: 0,
        rect: { x: 0, z: 0, w: round2(innerW), d: round2(innerD) },
        purposeTags: [...(specs[0]?.purposeTags ?? ['work', 'gathering'])],
        doorSide: 's',
        volumeId: vol.id,
        layoutPattern: 'grand-hall',
      },
    ];
  }

  // Castle keep with central open bailey courtyard + keep hall + tower room.
  if (archetype === 'castle-keep') {
    const keep = massing.volumes.find((v) => v.id === 'keep')!;
    const bailey = massing.volumes.find((v) => v.id === 'bailey')!;
    const gate = massing.volumes.find((v) => v.id === 'gatehouse')!;
    return [
      {
        id: 'bailey',
        name: 'Inner Bailey',
        kind: 'courtyard',
        storey: 0,
        rect: { x: bailey.x, z: bailey.z, w: round2(Math.max(2.4, bailey.w - 0.4)), d: round2(Math.max(2.4, bailey.d - 0.4)) },
        purposeTags: ['courtyard', 'outdoors', 'gathering'],
        doorSide: 's',
        volumeId: bailey.id,
        isCourtyard: true,
        layoutPattern: 'courtyard',
      },
      {
        id: 'hall',
        name: 'Great Hall',
        kind: 'hall',
        storey: 0,
        rect: { x: keep.x, z: keep.z, w: round2(Math.max(2.8, keep.w - 0.56)), d: round2(Math.max(2.4, keep.d - 0.56)) },
        purposeTags: ['social', 'relax', 'civic'],
        doorSide: 's',
        volumeId: keep.id,
        layoutPattern: 'grand-hall',
      },
      {
        id: 'gate',
        name: 'Gatehouse',
        kind: 'hall',
        storey: 1,
        rect: { x: gate.x, z: gate.z, w: round2(Math.max(2.4, gate.w - 0.56)), d: round2(Math.max(2.0, gate.d - 0.56)) },
        purposeTags: ['guard', 'tower'],
        doorSide: 'n',
        volumeId: gate.id,
        layoutPattern: 'corridor',
      },
      {
        id: 'solar',
        name: 'The Solar',
        kind: 'study',
        storey: 1,
        rect: { x: keep.x, z: keep.z, w: round2(Math.max(2.8, keep.w - 0.56)), d: round2(Math.max(2.4, keep.d - 0.56)) },
        purposeTags: ['private', 'study'],
        doorSide: 's',
        volumeId: keep.id,
        isMezzanine: true,
        layoutPattern: 'grand-hall',
      },
    ];
  }

  // Courtyard mansion: perimeter wings around open central courtyard.
  if (archetype === 'courtyard-mansion') {
    const north = massing.volumes.find((v) => v.id === 'wing-n')!;
    const court = massing.volumes.find((v) => v.id === 'courtyard')!;
    const south = massing.volumes.find((v) => v.id === 'wing-s')!;
    const west = massing.volumes.find((v) => v.id === 'wing-w')!;
    const east = massing.volumes.find((v) => v.id === 'wing-e')!;
    return [
      {
        id: 'courtyard',
        name: 'Garden Courtyard',
        kind: 'courtyard',
        storey: 0,
        rect: { x: court.x, z: court.z, w: round2(Math.max(2.0, court.w - 0.3)), d: round2(Math.max(2.0, court.d - 0.3)) },
        purposeTags: ['courtyard', 'rest', 'outdoors'],
        doorSide: 's',
        volumeId: court.id,
        isCourtyard: true,
        layoutPattern: 'courtyard',
      },
      {
        id: 'hall',
        name: 'Grand Drawing Room',
        kind: 'living',
        storey: 0,
        rect: { x: north.x, z: north.z, w: round2(Math.max(2.6, north.w - 0.56)), d: round2(Math.max(2.0, north.d - 0.56)) },
        purposeTags: ['social', 'rest'],
        doorSide: 's',
        volumeId: north.id,
        layoutPattern: 'grand-hall',
      },
      {
        id: 'foyer',
        name: 'Entry Gallery',
        kind: 'hall',
        storey: 0,
        rect: { x: south.x, z: south.z, w: round2(Math.max(2.6, south.w - 0.56)), d: round2(Math.max(2.0, south.d - 0.56)) },
        purposeTags: ['reception', 'corridor'],
        doorSide: 's',
        volumeId: south.id,
        layoutPattern: 'corridor',
      },
      {
        id: 'kitchen',
        name: 'West Kitchen Wing',
        kind: 'kitchen',
        storey: 0,
        rect: { x: west.x, z: west.z, w: round2(Math.max(1.8, west.w - 0.56)), d: round2(Math.max(2.0, west.d - 0.4)) },
        purposeTags: ['cooking'],
        doorSide: 'e',
        volumeId: west.id,
        layoutPattern: 'corridor',
      },
      {
        id: 'library',
        name: 'East Study Wing',
        kind: 'library',
        storey: 0,
        rect: { x: east.x, z: east.z, w: round2(Math.max(1.8, east.w - 0.56)), d: round2(Math.max(2.0, east.d - 0.4)) },
        purposeTags: ['study', 'books'],
        doorSide: 'w',
        volumeId: east.id,
        layoutPattern: 'corridor',
      },
      {
        id: 'master',
        name: 'Master Suite',
        kind: 'bedroom',
        storey: 1,
        rect: { x: north.x, z: north.z, w: round2(Math.max(2.6, north.w - 0.56)), d: round2(Math.max(2.0, north.d - 0.56)) },
        purposeTags: ['sleep'],
        doorSide: 's',
        volumeId: north.id,
        layoutPattern: 'standard',
      },
    ];
  }

  // Courthouse + modular cellblock wing (zero doorway bisection on x=0).
  if (archetype === 'prison') {
    return massing.volumes
      .filter((v) => !v.isVoid)
      .map((v) => ({
        id: v.id,
        name: v.id === 'gate' ? 'Gatehouse' : `Wing ${v.id.at(-1)!.toUpperCase()}`,
        kind: v.id === 'gate' ? 'office' : 'cellar',
        storey: 0,
        rect: { x: v.x, z: v.z, w: round2(v.w - 0.56), d: round2(v.d - 0.56) },
        purposeTags: v.id === 'gate' ? ['desk', 'guardroom', 'visiting'] : ['cells', 'holding'],
        doorSide: v.doorSides![0]!,
        volumeId: v.id,
        layoutPattern: v.id === 'gate' ? ('standard' as const) : ('cellblock' as const),
      }));
  }
  if (archetype === 'courthouse-jail') {
    const court = massing.volumes.find((v) => v.id === 'courtroom')!;
    const cell = massing.volumes.find((v) => v.id === 'cellblock')!;
    const cellD = round2(Math.max(1.6, cell.d - 0.56));
    const cellHalfD = round2(cellD / 2);
    // Side by side along one corridor, the holding cell nearest to the court; one behind the other where it is narrow.
    const cellsW = round2(Math.max(1.8, cell.w - 0.56));
    const row = Math.floor(cellsW / 2.6);
    // Where there is just room for three, the holding cell is the smaller room.
    const holdW = row === 2 && cellsW >= 7.8 ? 2.7 : round2(cellsW / Math.max(1, row));
    const [holding, block] =
      row >= 2
        ? [
            { x: round2(cell.x - cellsW / 2 + holdW / 2), z: cell.z, w: holdW, d: cellD },
            { x: round2(cell.x + holdW / 2), z: cell.z, w: round2(cellsW - holdW), d: cellD },
          ]
        : [
            { x: cell.x, z: round2(cell.z - cellHalfD / 2), w: cellsW, d: cellHalfD },
            { x: cell.x, z: round2(cell.z + cellHalfD / 2), w: cellsW, d: cellHalfD },
          ];
    const out: BlueprintRoom[] = [
      {
        id: 'courtroom',
        name: 'Courtroom',
        kind: 'hall',
        storey: 0,
        rect: { x: court.x, z: court.z, w: round2(Math.max(2.6, court.w - 0.56)), d: round2(Math.max(2.4, court.d - 0.56)) },
        purposeTags: ['justice', 'civic', 'hearing'],
        doorSide: 's',
        volumeId: court.id,
        layoutPattern: 'grand-hall',
      },
      {
        id: 'cell-a',
        name: 'Holding Cell A',
        kind: 'cellar',
        storey: 0,
        rect: holding!,
        purposeTags: ['cells', 'holding'],
        doorSide: 'w',
        volumeId: cell.id,
        layoutPattern: 'cellblock',
      },
      {
        id: 'cell-b',
        name: 'Holding Cell B',
        kind: 'cellar',
        storey: 0,
        rect: block!,
        purposeTags: ['cells', 'holding'],
        doorSide: 'w',
        volumeId: cell.id,
        layoutPattern: 'cellblock',
      },
    ];
    if (court.storeys > 1) {
      out.push({
        id: 'docket',
        name: 'Magistrate Chambers',
        kind: 'office',
        storey: 1,
        rect: { x: court.x, z: court.z, w: round2(Math.max(2.6, court.w - 0.56)), d: round2(Math.max(2.4, court.d - 0.56)) },
        purposeTags: ['desk', 'records'],
        doorSide: 's',
        volumeId: court.id,
        layoutPattern: 'standard',
      });
    }
    return out;
  }

  // Vaulted chapel, guildhall, casino-theatre: grand hall + optional balcony mezzanine / belltower.
  const mainVol = massing.volumes[0]!;
  const rooms: BlueprintRoom[] = [
    {
      id: specs[0]?.id ?? 'hall',
      name: archetype === 'vaulted-chapel' ? 'Nave' : archetype === 'casino-theatre' ? 'Grand Auditorium' : (specs[0]?.name ?? 'Great Hall'),
      kind: specs[0]?.kind ?? 'hall',
      storey: 0,
      rect: { x: mainVol.x, z: mainVol.z, w: round2(Math.max(2.6, mainVol.w - 0.56)), d: round2(Math.max(2.6, mainVol.d - 0.56)) },
      purposeTags: [...(specs[0]?.purposeTags ?? ['civic', 'gathering'])],
      doorSide: 's',
      volumeId: mainVol.id,
      layoutPattern: 'grand-hall',
    },
  ];
  if (mainVol.storeys > 1) {
    rooms.push({
      id: archetype === 'vaulted-chapel' ? 'gallery' : archetype === 'casino-theatre' ? 'mezzanine' : 'upper-hall',
      name: archetype === 'vaulted-chapel' ? 'Choir Gallery' : archetype === 'casino-theatre' ? 'Mezzanine Lounge' : 'Upper Chamber',
      kind: specs[1]?.kind ?? 'study',
      storey: 1,
      rect: {
        x: mainVol.x,
        z: round2(mainVol.z + (mainVol.mezzanine === 'south' ? mainVol.d * 0.22 : mainVol.mezzanine === 'north' ? -mainVol.d * 0.22 : 0)),
        w: round2(Math.max(2.4, mainVol.w - 0.56)),
        d: round2(Math.max(2.0, mainVol.d * (mainVol.mezzanine ? 0.44 : 0.8))),
      },
      purposeTags: [...(specs[1]?.purposeTags ?? ['viewing', 'rest'])],
      doorSide: 's',
      volumeId: mainVol.id,
      isMezzanine: !!mainVol.mezzanine,
      layoutPattern: 'grand-hall',
    });
  }
  const extraVol = massing.volumes[1];
  if (extraVol && extraVol.kind === 'rect') {
    rooms.push({
      id: extraVol.id,
      name: extraVol.role === 'belltower' ? 'Bell Entry' : 'Grand Lobby',
      kind: 'hall',
      storey: 0,
      rect: { x: extraVol.x, z: extraVol.z, w: round2(Math.max(2.2, extraVol.w - 0.56)), d: round2(Math.max(1.8, extraVol.d - 0.56)) },
      purposeTags: ['reception', 'gathering'],
      doorSide: 's',
      volumeId: extraVol.id,
      layoutPattern: 'corridor',
    });
  }
  return rooms;
}

/**
 * Generate a complete, deterministic `BuildingBlueprint` covering every building category
 * and every style kit (`modern` + all 13 `WorldKitId`). Exterior shell & interior room rects
 * are derived from this single blueprint.
 */
export function blueprintFor(input: BlueprintInput): BuildingBlueprint {
  const kit: BuildingVisualKit = input.kit && input.kit in BUILDING_STYLE_PACKS ? input.kit : 'modern';
  const stylePack = BUILDING_STYLE_PACKS[kit];
  const placeKind = input.placeKind ?? 'infill';
  const category = input.category ?? inferBuildingCategory(placeKind);
  const seed = input.seed ?? blueprintHash(`${input.id}|${input.placeId ?? ''}|${kit}|${placeKind}`);
  const w = Math.max(4.5, round2(input.w));
  const d = Math.max(4.5, round2(input.d));
  const requestedStoreys = Math.max(1, Math.min(8, Math.round(input.storeys ?? (category === 'barn' || category === 'sanitation' ? 1 : 2))));
  const arch = input.architecture && input.scaleTraditionId !== 'standard' ? input.architecture : undefined;
  const vRatio = arch ? Math.max(0.72, Math.min(1.55, arch.storeyHeightM / 2.8)) : 1;
  const hRatio = arch ? Math.max(0.76, Math.min(1.65, arch.doorWidthM / 0.9)) : 1;
  const storeyH = arch ? round2(Math.max(arch.doorHeightM + 0.36, Math.min(5.6, stylePack.storeyH * vRatio))) : stylePack.storeyH;
  const front = input.front ?? 'south';

  const wallColor = input.wallColor ?? bpPick(stylePack.wallPalette, seed, 1);
  const roofColor = input.roofColor ?? stylePack.roofColor;
  const trimColor = input.trimColor ?? stylePack.trimColor;
  const accentColor = input.accentColor ?? stylePack.accentColor;

  let roof: BlueprintRoofKind = stylePack.defaultRoof;
  if (input.pitched === true && kit === 'modern') roof = 'gable';
  else if (category === 'industry' && (kit === 'modern' || kit === 'industrial')) roof = 'sawtooth';
  else if (category === 'barn' && kit !== 'sci-fi' && kit !== 'station') roof = 'gable';
  else if (category === 'courthouse' && kit === 'modern') roof = 'flat';
  else if (category === 'sanitation' && kit === 'primitive') roof = 'conical';
  // Saw-tooth roofs light factories and domes crown public buildings; people live under a plain pitched roof.
  else if ((kit === 'industrial' && category !== 'workshop') || (kit === 'steampunk' && (category === 'home' || category === 'infill')))
    roof = 'gable';

  // Room templates: prefer explicit place rooms, then external extension overrides, then category defaults.
  // Sync exterior `storeys` with real habitable rooms so a 2-storey interior never wears a 3-storey shell.
  let roomTemplates: RoomTemplate[];
  let storeys: number;
  if (input.externalRooms?.length) {
    roomTemplates = input.externalRooms.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      storey: Math.min(requestedStoreys - 1, Math.max(0, r.storey ?? 0)),
      purposeTags: [...(r.purposeTags ?? [r.kind])],
    }));
    storeys = Math.max(1, Math.max(0, ...roomTemplates.map((r) => r.storey ?? 0)) + 1);
  } else if (input.placeRooms?.length) {
    roomTemplates = input.placeRooms.slice(0, 6).map((r, i) => ({
      id: r.id,
      name: r.name ?? r.id,
      kind: r.kind ?? (i === 0 ? 'living' : 'bedroom'),
      storey: Math.min(requestedStoreys - 1, Math.max(0, r.level ?? 0)),
      purposeTags: r.tags ? [...r.tags] : [r.kind ?? 'room'],
    }));
    storeys = Math.max(1, Math.max(0, ...roomTemplates.map((r) => r.storey ?? 0)) + 1);
  } else {
    storeys = requestedStoreys;
    roomTemplates = defaultRoomsFor(category, placeKind, requestedStoreys).map((r) => ({
      ...r,
      storey: Math.min(storeys - 1, Math.max(0, r.storey ?? 0)),
    }));
    for (let fl = 1; fl <= Math.min(storeys - 1, 3); fl++) {
      if (!roomTemplates.some((r) => r.storey === fl)) {
        const isWork = category === 'venue' || category === 'civic' || category === 'courthouse';
        roomTemplates.push({
          id: `upper-${fl}`,
          name: fl === 2 ? 'Upper Suite' : 'Top Floor',
          kind: isWork ? 'office' : 'bedroom',
          storey: fl,
          purposeTags: [isWork ? 'work' : 'sleep'],
        });
      }
    }
  }

  const hasShopfront = input.shopfront ?? (category === 'venue' && /cafe|takeaway|pub|shop|market|gym|store|boutique/.test(placeKind.toLowerCase()));
  const hasAwning = !!input.awning || (kit === 'modern' && hasShopfront && /cafe|takeaway|market|pub/.test(placeKind.toLowerCase()));
  const hasChimney =
    kit !== 'sci-fi' &&
    kit !== 'station' &&
    kit !== 'lunar' &&
    kit !== 'martian' &&
    kit !== 'solarpunk' &&
    (category === 'home' || (category === 'infill' && storeys <= 2) || (kit === 'medieval' && category !== 'sanitation'));
  const hasSmokestack =
    !!stylePack.hasSmokestack &&
    (category === 'industry' ||
      category === 'workshop' ||
      (kit === 'industrial' && (category === 'venue' || (w >= 9 && category !== 'home' && category !== 'infill'))));

  const {
    archetype,
    massing,
    storeys: massedStoreys,
  } = input.massing
    ? {
        archetype: input.archetype ?? input.massing.archetype,
        massing: input.massing,
        storeys: Math.max(1, ...input.massing.volumes.map((v) => (v.baseStorey ?? 0) + v.storeys)),
      }
    : inferArchetypeAndMassing(kit, category, placeKind, w, d, storeys, roof, stylePack, input.archetype, {
        ...(input.stairKind ? { stairKind: input.stairKind } : {}),
        ...(input.doubleHeight ? { doubleHeight: true } : {}),
        ...(input.front ? { front: input.front } : {}),
      });
  const singleStorey =
    archetype === 'round-hut' ||
    archetype === 'council-lodge' ||
    archetype === 'drying-canopy' ||
    archetype === 'hearth-plaza' ||
    archetype === 'cavern-entrance' ||
    archetype === 'prison';
  if (singleStorey) {
    storeys = 1;
    roomTemplates = roomTemplates.map((r) => ({ ...r, storey: 0 }));
  } else {
    storeys = input.externalRooms?.length || input.placeRooms?.length ? storeys : massedStoreys;
  }

  // Interior footprint insets exterior wall thickness (0.24 m per side).
  const innerW = Math.max(3.6, w - 0.56);
  const innerD = Math.max(3.6, d - 0.56);
  const rooms =
    archetype === 'legacy-box'
      ? partitionRooms(innerW, innerD, roomTemplates)
      : partitionRoomsForMassing(innerW, innerD, roomTemplates, massing, archetype);

  // Street-side primary door always centered at local (x = 0, z = +d/2), matching OutdoorDoor placement.
  const isWideDoor =
    category === 'workshop' || category === 'barn' || category === 'industry' || archetype === 'castle-keep' || archetype === 'stadium-arena';
  const primaryVol = massing.volumes[0];
  const isRoundPrimary = primaryVol?.kind === 'drum' || primaryVol?.kind === 'bowl';
  const doorW = arch ? round2(Math.max(0.68, Math.min(2.4, arch.doorWidthM))) : DOOR.w;
  const doorH = arch ? round2(Math.min(arch.doorHeightM, storeyH - 0.28)) : Math.min(DOOR.h, storeyH - 0.35);
  const wideDoorW = arch ? Math.min(3.4, Math.max(1.5, w * 0.28 * Math.min(1.2, hRatio))) : Math.min(2.8, Math.max(1.8, w * 0.28));
  const wideDoorH = arch ? Math.min(arch.doorHeightM * 1.18, storeyH - 0.24) : Math.min(2.45, storeyH - 0.35);
  const doors: BlueprintOpening[] = [
    {
      kind: isWideDoor ? 'wide-door' : 'door',
      storey: 0,
      side: 's',
      offset: 0,
      w: isWideDoor ? wideDoorW : doorW,
      h: isWideDoor ? wideDoorH : doorH,
      ...(primaryVol ? { volumeId: primaryVol.id } : {}),
      ...(isRoundPrimary ? { angleRad: Math.PI / 2 } : {}),
    },
  ];
  if (category === 'industry' || category === 'workshop') {
    doors.push({ kind: 'door', storey: 0, side: 'n', offset: 0, w: doorW, h: doorH });
  }

  const windows: BlueprintOpening[] = [];
  const baseWin = WINDOWS[kit] ?? PLAIN_WINDOW;
  const win = arch
    ? {
        w: round2(baseWin.w * vRatio),
        h: round2(Math.min(baseWin.h * vRatio, Math.max(0.55, storeyH - baseWin.sill * vRatio - 0.22))),
        sill: round2(Math.min(baseWin.sill * vRatio, storeyH - 0.78)),
        apart: round2(Math.max(1.6, baseWin.apart * vRatio)),
      }
    : baseWin;
  let bays = Math.max(2, Math.floor((w - 1.2) / win.apart));
  // Mostly a window over the door and as many on either side of it.
  if (WINDOWS[kit] && bays % 2 === 0 && seed % 4) bays += w / (bays + 1) > win.w + 0.75 ? 1 : bays > 2 ? -1 : 0;
  const sideBays = Math.max(1, Math.floor((d - 1.2) / (arch ? Math.max(2.2, 3.4 * vRatio) : 3.4)));
  const doorRoom = isWideDoor ? (arch ? Math.max(1.3, 1.8 * hRatio) : 1.8) : WINDOWS[kit] ? doorW / 2 + win.w / 2 + 0.3 : 1.35 * hRatio;
  const balconies = kit === 'modern' && storeys > 1 && (category === 'home' || category === 'infill') && (seed >>> 3) % 5 < 2;
  const plain = (scale: number) => ({
    w: round2(win.w * scale),
    h: round2(Math.min(win.h * (scale < 1 ? 0.96 : 1), storeyH - (WINDOWS[kit] ? win.sill : 0) - 0.22)),
    ...(WINDOWS[kit] ? { sill: win.sill } : {}),
  });
  for (let fl = 0; fl < Math.min(storeys, 4); fl++) {
    for (let i = 0; i < bays; i++) {
      const off = -w / 2 + ((i + 0.5) * w) / bays;
      if (fl === 0 && Math.abs(off) < doorRoom) continue;
      if (fl === 0 && hasShopfront) {
        windows.push({
          kind: 'shopfront',
          storey: fl,
          side: 's',
          offset: round2(off),
          w: Math.min(2.1, w / bays - 0.5),
          h: round2(Math.min(1.85 * vRatio, storeyH - 0.28)),
        });
      } else if (balconies && fl > 0 && i % 2 === (bays > 3 ? 1 : 0)) {
        windows.push({
          kind: 'window',
          storey: fl,
          side: 's',
          offset: round2(off),
          w: round2(1.5 * hRatio),
          h: round2(Math.min(2.1 * vRatio, storeyH - 0.24)),
          sill: round2(0.08 * vRatio),
          balcony: true,
        });
      } else {
        windows.push({ kind: 'window', storey: fl, side: 's', offset: round2(off), ...plain(1) });
      }
      if (i % 2 === 0) windows.push({ kind: 'window', storey: fl, side: 'n', offset: round2(off), ...plain(0.93) });
    }
    for (let i = 0; i < sideBays; i++) {
      const off = -d / 2 + ((i + 0.5) * d) / sideBays;
      windows.push({ kind: 'window', storey: fl, side: 'e', offset: round2(off), ...plain(0.93) });
      windows.push({ kind: 'window', storey: fl, side: 'w', offset: round2(off), ...plain(0.93) });
    }
  }
  // A barn has hatches and doors, which are drawn on it; not windows. A cold store has neither.
  if (category === 'barn' || placeKind === 'cold-store') windows.length = 0;

  return {
    id: input.id,
    ...(input.placeId ? { placeId: input.placeId } : {}),
    category,
    placeKind,
    kit,
    footprint: { w, d },
    storeys,
    storeyH,
    front,
    roof,
    stylePack,
    wallColor,
    roofColor,
    trimColor,
    accentColor,
    hasShopfront,
    hasAwning,
    hasChimney,
    hasSmokestack,
    ...(input.tended !== undefined ? { tended: input.tended } : {}),
    doors,
    windows,
    rooms,
    archetype,
    massing,
    seed,
    ...(arch && input.scaleTraditionId ? { scaleTraditionId: input.scaleTraditionId } : {}),
    ...(arch ? { architecture: arch } : {}),
    ...(arch && input.acceptedFits?.length ? { acceptedFits: input.acceptedFits } : {}),
    ...(arch && input.inclusive ? { inclusive: true } : {}),
  };
}
