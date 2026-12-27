// Unified, deterministic modular building blueprint model covering every building category
// (homes, infill, venues, civic halls, courthouses, industry, workshops, barns, sanitation)
// across modern + all 13 WorldKitId style packs.
// Single source of truth for exterior shell geometry, interior room layout, door/window openings,
// and lazy furniture generation. Pure TS, zero randomness (FNV-1a hash — never mutates `game.rng`).

import type { WorldKitId } from './world-kits';

export type BuildingVisualKit = 'modern' | WorldKitId;

export type BuildingCategory = 'home' | 'infill' | 'venue' | 'civic' | 'industry' | 'workshop' | 'barn' | 'sanitation' | 'courthouse';

export type BlueprintRoofKind = 'gable' | 'flat' | 'dome' | 'conical' | 'sawtooth' | 'spire' | 'green' | 'worn';

export type BlueprintSide = 'n' | 's' | 'e' | 'w';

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
}

export interface BlueprintOpening {
  kind: 'door' | 'window' | 'shopfront' | 'wide-door';
  storey: number;
  side: BlueprintSide;
  /** Offset along the wall from wall center in metres. */
  offset: number;
  w: number;
  h: number;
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
  seed: number;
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
  placeRooms?: readonly BlueprintPlaceRoomInput[];
  /** Optional room overrides supplied by neutral external building extensions. */
  externalRooms?: readonly { id: string; name: string; kind: string; storey?: number; purposeTags?: readonly string[] }[];
}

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
    trimColor: '#b45309',
    plinthColor: '#3f3b37',
    accentColor: '#d97706',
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
    trimColor: '#ca8a04',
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
  if (k === 'courthouse' || k === 'court' || k === 'magistrate' || k === 'tribunal' || k === 'assize' || k === 'conclave') return 'courthouse';
  if (k === 'civic' || k === 'town-hall' || k === 'hall' || k === 'castle' || k === 'chapel' || k === 'notice-hall' || k === 'firehouse')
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
        const leftW =
          storey === 0
            ? round2(Math.min(innerW - 2.1, Math.max(innerW * 0.62, innerW / 2 + 1.25)))
            : round2(innerW * 0.6);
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
  const storeyH = stylePack.storeyH;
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
    !!stylePack.hasSmokestack && (category === 'industry' || category === 'workshop' || (kit === 'industrial' && (category === 'venue' || w >= 9)));

  // Interior footprint insets exterior wall thickness (0.24 m per side).
  const innerW = Math.max(3.6, w - 0.56);
  const innerD = Math.max(3.6, d - 0.56);
  const rooms = partitionRooms(innerW, innerD, roomTemplates);

  // Street-side primary door always centered at local (x = 0, z = +d/2), matching OutdoorDoor placement.
  const isWideDoor = category === 'workshop' || category === 'barn' || category === 'industry';
  const doors: BlueprintOpening[] = [
    {
      kind: isWideDoor ? 'wide-door' : 'door',
      storey: 0,
      side: 's',
      offset: 0,
      w: isWideDoor ? Math.min(2.6, Math.max(1.8, w * 0.28)) : 1.08,
      h: isWideDoor ? Math.min(2.45, storeyH - 0.35) : Math.min(2.18, storeyH - 0.35),
    },
  ];
  if (category === 'industry' || category === 'workshop') {
    doors.push({ kind: 'door', storey: 0, side: 'n', offset: 0, w: 1.08, h: Math.min(2.18, storeyH - 0.35) });
  }

  const windows: BlueprintOpening[] = [];
  const bays = Math.max(2, Math.floor((w - 1.2) / 2.6));
  const sideBays = Math.max(1, Math.floor((d - 1.2) / 3.4));
  for (let fl = 0; fl < Math.min(storeys, 4); fl++) {
    for (let i = 0; i < bays; i++) {
      const off = -w / 2 + ((i + 0.5) * w) / bays;
      if (fl === 0 && Math.abs(off) < (isWideDoor ? 1.8 : 1.35)) continue;
      if (fl === 0 && hasShopfront) {
        windows.push({ kind: 'shopfront', storey: fl, side: 's', offset: round2(off), w: Math.min(2.1, w / bays - 0.5), h: 1.85 });
      } else {
        windows.push({ kind: 'window', storey: fl, side: 's', offset: round2(off), w: 1.12, h: 1.35 });
      }
      if (i % 2 === 0) windows.push({ kind: 'window', storey: fl, side: 'n', offset: round2(off), w: 1.04, h: 1.3 });
    }
    for (let i = 0; i < sideBays; i++) {
      const off = -d / 2 + ((i + 0.5) * d) / sideBays;
      windows.push({ kind: 'window', storey: fl, side: 'e', offset: round2(off), w: 1.04, h: 1.3 });
      windows.push({ kind: 'window', storey: fl, side: 'w', offset: round2(off), w: 1.04, h: 1.3 });
    }
  }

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
    seed,
  };
}
