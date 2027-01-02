// Unified modular building geometry generator driven by `BuildingBlueprint`.
// Produces 3 LOD tiers from a single blueprint:
//   - far: ultra-low-poly hull (plinth + mass + roof + optional accent) for distant chunks
//   - mid: era-authentic facade detail (preserving every kit's silhouette, materials, chimneys, signage)
//   - near: full piece-by-piece modular shell with `houseLayer` metadata (split around real doors/windows,
//           interior partition walls matching `bp.rooms`, stairs between storeys)
// Plus lazy `buildModularInterior()` running all furniture/work machines through `RoomSlotSolver`.
// Pure TS, zero `game.rng` mutation.

import { paneNumber } from './window-light';
import {
  BUILTIN_MINIGAMES,
  type BlueprintOpening,
  type BlueprintRoom,
  type BuildingBlueprint,
  type GroundLand,
  type BuildingVisualKit,
  type MassingVolume,
  type RoomPiece,
  type Surface,
} from '@lifesim/bundled';
import type { PlacedProp } from './scene-plan';
import type { ActivityStation } from './activity-stations';
import {
  asDrawn,
  awayPieces,
  collidersOf,
  givesWay,
  pairsOf,
  plainShape,
  smallOf,
  standArrangement,
  standOwn,
  standProp,
  stationOfShape,
  turnedTo,
  WALL_SPOTS,
  type Belongings,
  type OwnThing,
  type StandingPiece,
  type BuiltIn,
} from './arranged-room';
import { boundsOf, rotated, splitTurn } from './facing';
import { fallenSolids } from './fallen-pieces';
import {
  flat,
  lonely,
  RoomSetter,
  scaleWish,
  wishesFor,
  type FurnShape,
  type FurnSpec,
  type FurnStation,
  type PlacedSet,
  type Wish,
} from './room-sets';
import { buildPrimitiveHut, primitiveHearthAccents, primitiveRidgePoles } from './era-buildings';
import { buildFutureBuilding, FUTURE_PLACES, FUTURE_SHOP } from './future-buildings';
import type { HouseRoomZone } from './house-furnish';
import {
  awningParts,
  canDress,
  farParts,
  doorColour,
  farGlass,
  frameColour,
  frontParts,
  glassHeight,
  isDressed,
  nameBoard,
  plinthLook,
  roofParts,
  sillOf,
  wallLook,
  type WallLook,
} from './house-fronts';
import { palletRackParts } from './industry-props';
import { castleMerlonRing, chapelBelltowerAccents, smithyForgeAccents, windmillSailParts } from './medieval-buildings';
import {
  bit,
  ball,
  box,
  buildProp,
  cyl,
  type ApplianceDoorSpec,
  type ThrowPillowSpec,
  furnitureFitsOf,
  hashText,
  openTrussParts,
  propEraForKit,
  propHorizontalScale,
  propVerticalScale,
  ringWallParts,
  rugParts,
  roofCapParts,
  scalePropParts,
  seededRandom,
  shade,
  tieredBowlWedgeParts,
  turnParts,
  type PropEra,
  type PropKind,
  type PropPart,
  type PieceOf,
} from './prop-parts';
import { benchAmong, cellsAmong, type Bench, type Cell } from './cells';
import { createRoomOccupancy, overlaps2D, type RoomAABB2D } from './room-slot-solver';
import {
  designStations,
  designSurfaces,
  placeDesign,
  frontsOf,
  standDesign,
  standsInFor,
  type FloorBox,
  unplaced,
  waysThrough,
  type DrawnDesign,
  type Unplaced,
} from './furniture-parts';
import { buildWornBuilding } from './ruined-buildings';
import type { RoomTemplateKind } from './room-themes';
import { propColorsFor } from './scene-plan';
import { buildCrystalSpire, buildGrownHouse, buildOutpostDome } from './space-props';
import { gateWidth, landmarkParts, porticoOf } from './landmark-fronts';
import { atWing, cellsBeside, farRows, midWing, outward, wingOf, wingRoof, yardOf, yardSide } from './wing-fronts';
import type { WorldAABB } from './world-interfaces';

export interface ModularInteriorResult {
  parts: PropPart[];
  solids: WorldAABB[];
  stations: ActivityStation[];
  rooms: HouseRoomZone[];
  surfaces: (Surface & { roomId: string })[];
  workProps: (PlacedProp & { roomId: string })[];
  applianceDoors: ApplianceDoorSpec[];
  throwPillows: ThrowPillowSpec[];
  placedAABBs: { roomId: string; id: string; minX: number; maxX: number; minZ: number; maxZ: number }[];
  doorsByRoom: Map<string, { x: number; z: number }[]>;
  /** What there is to lock somebody up in, in world metres. */
  cells: (Cell & { roomId: string })[];
  /** Where people are heard: the seat behind the bench, and the spot in front of it. */
  benches: (Bench & { roomId: string })[];
  /** The long seats there are in a room, and the yard those who are locked up may walk in. */
  pews: (Box2D & { roomId: string })[];
  /** The chairs at the tables where visitors sit, by what they are called. */
  visiting: (Box2D & { id: string; roomId: string })[];
  yard: (Box2D & { floorY: number }) | null;
  /** Pieces that belong in one of the rooms but find no room there. */
  unplaced: (Unplaced & { roomId: string })[];
  /** What stands in each room, as an arrangement counts it. */
  standing: (StandingPiece & { roomId: string })[];
  /** What the building itself takes up of each room, in world metres. */
  builtIn: (BuiltIn & { roomId: string })[];
  /** What is being moved about right now: drawn by itself, in world metres. */
  lifted: (PlacedProp & { roomId: string; floorY: number })[];
}

/** One thing to put down in a room, measured as the building is drawn: from its middle, with its front to the south. */
interface SetDown {
  sp: FurnSpec;
  w: number;
  d: number;
  x: number;
  z: number;
  /** In degrees. */
  turn: number;
  y?: number;
  /** Has chairs of its own. */
  seated?: boolean;
  /** How it is made, when that is known already. */
  raw?: PropPart[];
  /** As the arrangement of the room has it. */
  piece?: RoomPiece;
  /** One of somebody's own, by its id. */
  own?: string;
}

interface Box2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const WALL_T = 0.22;
const INNER_WALL_T = 0.14;
const PLINTH_H = 0.3;
const GLASS_TINT = '#9bc4da';

function tag(parts: PropPart[], houseLayer: NonNullable<PropPart['houseLayer']>): PropPart[] {
  for (const p of parts) p.houseLayer = houseLayer;
  return parts;
}

/** Blend two `#rrggbb` colors linearly (`t = 0` keeps `a`, `t = 1` keeps `b`). */
function blendHex(a: string, b: string, t: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const ch = (i: number) => {
    const va = parseInt(a.slice(1 + i * 2, 3 + i * 2), 16);
    const vb = parseInt(b.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(va + (vb - va) * t)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}

/** Shared recessed-window glass tone matching what shows through `near`'s translucent panes into warm interiors. */
function midWindowTone(bp: BuildingBlueprint): string {
  return isDressed(bp)
    ? blendHex(shade(interiorWallToneForKit(bp.kit), -0.3), GLASS_TINT, 0.3)
    : blendHex(interiorWallToneForKit(bp.kit), GLASS_TINT, 0.48);
}

/** Gives every window its own number, so that its light can go on and off by the clock. */
function withPanes(parts: PropPart[], bp: BuildingBlueprint): PropPart[] {
  const tone = midWindowTone(bp);
  for (const p of parts) if (p.glass || (p.c === tone && p.s === 'box')) p.pane = paneNumber(p.x, p.y, p.z, p.w, p.d);
  return parts;
}

/** How far up a judge sits. */
export const JUDGE_STEP = 0.48;
const YARD_H = 2.6;
const yardGround = (bp: BuildingBlueprint, vol: MassingVolume): string =>
  vol.role === 'yard' ? (bp.kit === 'medieval' ? '#a3967f' : '#a7a8a4') : bp.kit === 'medieval' ? '#a89f8f' : '#8fba74';
/** The sides of a prison yard that no wall of the building closes. */
function yardFence(bp: BuildingBlueprint, vol: MassingVolume): { x: number; z: number; w: number; d: number }[] {
  const away = yardSide(bp) === 's' ? 1 : -1;
  /** Whether a wall of the building stands all along that side. */
  const walled = (k: 1 | -1) =>
    bp.massing.volumes.some(
      (v) =>
        !v.isVoid &&
        v.kind === 'rect' &&
        Math.abs(v.x - k * (v.w / 2) - vol.x - k * (vol.w / 2)) < 0.3 &&
        Math.abs(vol.z - v.z) + vol.d / 2 <= v.d / 2 + 0.1,
    );
  return [
    { x: vol.x, z: vol.z + away * (vol.d / 2 - 0.08), w: vol.w, d: 0.16 },
    ...(walled(1) ? [] : [{ x: vol.x + vol.w / 2 - 0.08, z: vol.z, w: 0.16, d: vol.d }]),
    ...(walled(-1) ? [] : [{ x: vol.x - vol.w / 2 + 0.08, z: vol.z, w: 0.16, d: vol.d }]),
  ];
}
/** A low wall with railings on it, and a bench: air, and nowhere to go. */
function yardParts(bp: BuildingBlueprint, vol: MassingVolume): PropPart[] {
  const [stone, iron] = [shade(bp.wallColor, -0.12), '#3b424d'];
  const y = PLINTH_H;
  const away = yardSide(bp) === 's' ? 1 : -1;
  return [
    ...yardFence(bp, vol).flatMap((f) => {
      const along = f.w > f.d;
      const long = along ? f.w : f.d;
      const n = Math.max(2, Math.round(long / 0.42));
      const post = Math.max(1, Math.round(long / 3));
      return [
        box(f.x, y, f.z, f.w, 0.5, f.d, stone),
        ...[0.62, YARD_H - 0.25].map((h) => box(f.x, y + h, f.z, along ? long : 0.05, 0.05, along ? 0.05 : long, iron)),
        ...Array.from({ length: n - 1 }, (_, i) => {
          const at = ((i + 1) / n - 0.5) * long;
          return box(f.x + (along ? at : 0), y + 0.5, f.z + (along ? 0 : at), 0.035, YARD_H - 0.5, 0.035, iron);
        }),
        ...Array.from({ length: post + 1 }, (_, i) => {
          const at = (i / post - 0.5) * (long - 0.16);
          return box(f.x + (along ? at : 0), y, f.z + (along ? 0 : at), 0.18, YARD_H + 0.12, 0.18, stone);
        }),
      ];
    }),
    box(vol.x + vol.w * 0.22, y + 0.4, vol.z - away * (vol.d / 2 - 0.42), 1.7, 0.07, 0.4, '#8a6a48'),
    ...[-0.65, 0.65].map((k) => box(vol.x + vol.w * 0.22 + k, y, vol.z - away * (vol.d / 2 - 0.42), 0.1, 0.4, 0.34, stone)),
  ];
}

/** True when this blueprint uses composable multi-volume or non-rectangular massing. */
export function isComposableArchetype(bp: BuildingBlueprint): boolean {
  return bp.archetype !== 'legacy-box' && bp.archetype !== 'worn-ruin';
}

function windowStyleForBlueprint(bp: BuildingBlueprint): 'none' | 'shutters' | 'glass' | 'ribbon' | 'stained' | 'boards' {
  if (bp.kit === 'primitive') return 'none';
  if (bp.stylePack.windowStyle === 'shutters') return 'shutters';
  if (bp.stylePack.windowStyle === 'ribbon') return 'ribbon';
  if (bp.stylePack.windowStyle === 'stained') return 'stained';
  if (bp.stylePack.windowStyle === 'boards') return 'boards';
  return 'glass';
}

function eraVolumeAccents(bp: BuildingBlueprint, vol: MassingVolume, topY: number, named = false): PropPart[] {
  const out: PropPart[] = [];
  const rx = vol.w / 2;
  const rz = vol.d / 2;
  if (bp.kit === 'primitive' && vol.kind === 'drum') {
    const roofH = Math.max(1.5, Math.min(3.4, Math.min(vol.w, vol.d) * 0.44));
    out.push(...primitiveRidgePoles(vol.x, vol.z, topY, roofH));
    out.push(...primitiveHearthAccents(rx, rz, bp.seed));
  } else if (bp.archetype === 'windmill' && vol.kind === 'drum') {
    const hubY = topY + 0.5;
    const hubZ = Math.min(rx, rz) * (vol.taper ?? 0.72) + 0.55;
    out.push(...windmillSailParts(vol.x, vol.z, hubY, hubZ, Math.max(3.6, Math.min(5.2, vol.w * 0.75))));
  } else if (bp.archetype === 'lean-to-smithy' && vol.role === 'main') {
    out.push(...smithyForgeAccents(vol.x, vol.z, vol.w, vol.d));
  } else if (bp.archetype === 'vaulted-chapel' && vol.role === 'belltower') {
    const spireH = Math.max(2.2, Math.min(vol.w, vol.d) * 0.65) + 0.55;
    out.push(...chapelBelltowerAccents(vol.x, vol.z, topY + spireH));
  } else if (bp.archetype === 'castle-keep' && vol.role === 'keep') {
    out.push(...castleMerlonRing(vol.x, vol.z, vol.w, vol.d, topY + 0.26, bp.wallColor));
    if (named) out.push(box(vol.x - vol.w * 0.22, topY - 2.6, vol.z + vol.d / 2 + 0.08, 0.85, 2.2, 0.05, '#8c2f35'));
  } else if (bp.archetype === 'outpost-dome' && vol.kind === 'drum') {
    // Airlock vestibule band & viewport glow ring matching `buildOutpostDome`.
    const dia = Math.min(vol.w, vol.d);
    out.push(cyl(vol.x, PLINTH_H + 1.65, vol.z, dia * 0.96, 0.2, bp.trimColor, 1));
    out.push(cyl(vol.x, PLINTH_H + 1.88, vol.z, dia * 0.92, 0.2, bp.accentColor, 1, true));
  } else if (bp.archetype === 'crystal-spire' && vol.kind === 'drum') {
    const dia = Math.min(vol.w, vol.d);
    out.push(cyl(vol.x, PLINTH_H + vol.storeys * bp.storeyH * 0.45, vol.z, dia * 0.96, 0.16, bp.accentColor, 1, true));
    out.push(ball(vol.x, topY + Math.max(2.2, dia * 0.65) + 0.55, vol.z, 0.62, bp.stylePack.glowColor, 1.1, true));
  } else if (bp.archetype === 'grown-pod' && vol.kind === 'drum') {
    const dia = Math.min(vol.w, vol.d);
    out.push(cyl(vol.x, PLINTH_H + 1.1, vol.z, dia * 0.97, 0.16, bp.accentColor, 1, true));
  } else if (bp.archetype === 'cavern-entrance') {
    // Rough stone mouth framing the south cavern opening.
    out.push(box(vol.x - vol.w * 0.36, 0, vol.z + vol.d * 0.38, vol.w * 0.28, 2.7, 0.9, '#6b656c'));
    out.push(box(vol.x + vol.w * 0.36, 0, vol.z + vol.d * 0.38, vol.w * 0.28, 2.5, 0.9, '#6b656c'));
    out.push(box(vol.x, 2.35, vol.z + vol.d * 0.38, vol.w * 0.96, 0.65, 1.1, '#5a555c'));
  } else if (bp.archetype === 'rail-depot' && vol.kind === 'canopy') {
    const postC = bp.kit === 'steampunk' ? '#b45309' : bp.kit === 'solarpunk' ? '#92623a' : bp.kit === 'arcane' ? '#ca8a04' : '#3f3f46';
    const glowC = bp.kit === 'solarpunk' ? '#34d399' : bp.kit === 'arcane' ? '#38bdf8' : '#fde68a';
    out.push(
      box(vol.x - vol.w * 0.28, PLINTH_H, vol.z - 0.15, Math.min(2.0, vol.w * 0.24), 0.44, 0.52, bp.kit === 'solarpunk' ? '#b48352' : '#5c4028'),
      box(vol.x + vol.w * 0.28, PLINTH_H, vol.z - 0.15, Math.min(2.0, vol.w * 0.24), 0.44, 0.52, bp.kit === 'solarpunk' ? '#b48352' : '#5c4028'),
      cyl(vol.x + vol.w * 0.44, PLINTH_H, vol.z + vol.d * 0.38, 0.14, 2.3, postC, 0.8),
      cyl(vol.x + vol.w * 0.44, PLINTH_H + 2.25, vol.z + vol.d * 0.38, 0.24, 0.34, glowC, 0.9, true),
    );
  }
  return out;
}

/** A part made of what the wall is made of. */
const laid = (p: PropPart, look: WallLook): PropPart => (look.finish ? { ...p, finish: look.finish } : p);
/** Round towers of stone show it, in the kits that have the look. */
const drumLook = (bp: BuildingBlueprint, vol: MassingVolume, colour: string): WallLook =>
  canDress(bp) && vol.wallStyle === 'stone' ? { colour, finish: bp.kit === 'medieval' ? 'rubble' : 'ashlar' } : { colour };

/** A court or a theatre has no use for a factory's chimney, whatever the town around it. */
const worksBySteam = (bp: BuildingBlueprint): boolean =>
  !['courthouse-jail', 'casino-theatre', 'courtyard-mansion', 'stadium-arena', 'guildhall'].includes(bp.archetype);

/** How much narrower than its foot a tower is where its roof sits. */
const capShare = (vol: MassingVolume): number => (1 + (vol.taper ?? 0.96)) / 2;

/** What battlements and eaves are made of: on a tower of stone, stone. */
const capColour = (bp: BuildingBlueprint, vol: MassingVolume): string =>
  canDress(bp) && vol.wallStyle === 'stone' ? shade(vol.wallColor ?? bp.wallColor, vol.wallColor ? 0.08 : -0.2) : bp.trimColor;

/** The painted board of a large building, hung before whatever stands furthest out over its door. */
function boardAt(bp: BuildingBlueprint, front: number): PropPart[] {
  const [only] = bp.massing.volumes;
  const hangs = bp.massing.volumes.length === 1 && only!.kind === 'rect';
  // On a round tower no wider than the wall is nearly straight, and between the pillars of an arena's gate.
  const w =
    bp.massing.volumes.length > 1 || (only!.kind !== 'drum' && only!.kind !== 'bowl')
      ? bp.footprint.w
      : only!.kind === 'drum'
        ? Math.max(3.4, only!.w * 0.4 + 1.6)
        : gateWidth(only!) + 1.5;
  return nameBoard({ ...bp, footprint: { ...bp.footprint, w }, category: 'venue', roof: 'flat', placeKind: hangs ? bp.placeKind : 'hall' }).map(
    (p) => ({
      ...p,
      z: p.z + front - bp.footprint.d / 2,
    }),
  );
}

/** Ultra-low-poly distant hull driven directly from `bp.massing.volumes` (matching silhouette 1:1 with `mid`/`near`). */
export const buildFarHull = (bp: BuildingBlueprint): PropPart[] => withPanes(farHull(bp), bp);
function farHull(bp: BuildingBlueprint): PropPart[] {
  const fH = bp.storeyH;
  const out: PropPart[] = [];
  const vols = bp.massing.volumes;

  if (isDressed(bp)) return turnParts(farParts(bp, midWindowTone(bp)), bp.front === 'north' ? 2 : 0);
  if (!isComposableArchetype(bp) || vols.length === 0) {
    const { w, d } = bp.footprint;
    const totalH = bp.storeys * fH;
    out.push(box(0, 0, 0, w + 0.08, PLINTH_H, d + 0.08, bp.stylePack.plinthColor), box(0, PLINTH_H, 0, w, totalH, d, bp.wallColor));
    const topY = PLINTH_H + totalH;
    if (bp.roof === 'conical') {
      out.push(cyl(0, topY, 0, Math.min(w, d) * 1.08, 2.2, bp.roofColor, 0.08));
    } else if (bp.roof === 'dome') {
      out.push(cyl(0, topY, 0, Math.min(w, d) * 0.72, 1.9, bp.roofColor, 0.34));
    } else if (bp.roof === 'spire') {
      out.push(box(0, topY, 0, w + 0.18, 0.72, d + 0.18, bp.roofColor));
      out.push(cyl(0, topY + 0.72, 0, 0.62, 2.8, bp.accentColor, 0.16, true));
    } else if (bp.roof === 'gable' || bp.roof === 'sawtooth') {
      out.push({ s: 'gable', x: 0, y: topY, z: 0, w: w + 0.5, h: Math.min(2.8, d * 0.32), d: d + 0.7, c: bp.roofColor });
    } else {
      out.push(box(0, topY, 0, w + 0.22, 0.32, d + 0.22, bp.roofColor));
    }
    if (bp.hasSmokestack) {
      out.push(cyl(w * 0.34, topY, -d * 0.24, 0.72, 4.6, bp.trimColor, 0.72));
    } else if (bp.hasChimney) {
      out.push(box(w * 0.3, topY + 0.3, -d * 0.16, 0.75, 2.2, 0.75, shade(bp.wallColor, -0.3)));
    } else if (bp.stylePack.hasNeon) {
      out.push(box(0, topY - 0.18, d / 2 + 0.05, w * 0.85, 0.14, 0.1, bp.accentColor, true));
    }
    const winBandC = midWindowTone(bp);
    const bandW = Math.max(0.8, w - 1.4);
    if (bp.storeys >= 1) out.push(box(0, PLINTH_H + 1.05, d / 2 + 0.025, bandW, 0.9, 0.04, winBandC));
    if (bp.storeys >= 2) out.push(box(0, PLINTH_H + (bp.storeys - 1) * fH + 1.05, d / 2 + 0.025, bandW, 0.9, 0.04, winBandC));
    return turnParts(out, bp.front === 'north' ? 2 : 0);
  }

  // A court stands on one step all round, and behind its columns nobody makes out the windows from here.
  const court = bp.archetype === 'courthouse-jail';
  if (court) out.push(box(0, 0, 0, bp.footprint.w, PLINTH_H, bp.footprint.d, bp.stylePack.plinthColor));
  for (const vol of vols) {
    const baseY = PLINTH_H + (vol.baseStorey ?? 0) * fH;
    const vh = vol.storeys * fH;
    const topY = baseY + vh;
    const wc = vol.wallColor ?? bp.wallColor;
    const rc = vol.roofColor ?? bp.roofColor;
    if (vol.isVoid || vol.kind === 'courtyard') {
      out.push(box(vol.x, 0, vol.z, vol.w, PLINTH_H, vol.d, bp.stylePack.plinthColor));
      continue;
    }
    if (vol.kind === 'drum') {
      const dia = Math.min(vol.w, vol.d);
      out.push(cyl(vol.x, 0, vol.z, dia * 1.04, PLINTH_H, bp.stylePack.plinthColor, 1));
      out.push(cyl(vol.x, baseY, vol.z, dia, vh, wc, vol.taper ?? 0.96));
      if (vol.roof === 'conical') {
        out.push(cyl(vol.x, topY, vol.z, dia * capShare(vol) * 1.12, Math.max(1.5, Math.min(3.2, dia * 0.42)), rc, 0.08));
      } else if (vol.roof === 'dome') {
        out.push(cyl(vol.x, topY, vol.z, dia * 0.9, Math.max(1.2, Math.min(2.4, dia * 0.34)), rc, 0.34));
      } else if (vol.roof === 'spire') {
        out.push(cyl(vol.x, topY, vol.z, Math.max(0.5, dia * 0.48), Math.max(2.2, dia * 0.65), bp.accentColor, 0.14, true));
      } else if (vol.roof === 'crenellated') {
        out.push(cyl(vol.x, topY, vol.z, dia * capShare(vol) * 1.08, 0.52, capColour(bp, vol), 1));
      }
      if (bp.archetype === 'windmill') out.push(...eraVolumeAccents(bp, vol, topY));
    } else if (vol.kind === 'bowl') {
      const dia = Math.min(vol.w, vol.d);
      out.push(cyl(vol.x, 0, vol.z, dia * (vol.innerRatio ?? 0.52), PLINTH_H + 0.06, '#4d8c4a', 1));
      out.push(cyl(vol.x, baseY, vol.z, dia, vh, wc, 1.04));
      out.push(cyl(vol.x, topY, vol.z, dia * 1.05, 0.45, bp.accentColor, 1));
      // Looked into from above: rows of seats, and the field at the bottom.
      out.push(cyl(vol.x, topY + 0.45, vol.z, dia * 0.84, 0.03, shade(bp.accentColor, -0.25), 1));
      out.push(cyl(vol.x, topY + 0.48, vol.z, dia * (vol.innerRatio ?? 0.52), 0.03, '#4d8c4a', 1));
    } else if (vol.kind === 'canopy') {
      if (!court) out.push(box(vol.x, 0, vol.z, vol.w, PLINTH_H, vol.d, bp.stylePack.plinthColor));
      const portico = porticoOf(bp, vol, 'far');
      if (portico) out.push(...portico);
      else {
        out.push(box(vol.x, topY - 0.12, vol.z, vol.w + 0.3, 0.32, vol.d + 0.3, rc));
        for (const k of [-1, 1]) out.push(box(vol.x + k * vol.w * 0.46, baseY, vol.z + vol.d * 0.42, 0.24, vh, 0.24, bp.trimColor));
      }
    } else {
      const wing = wingOf(bp, vol);
      const roof = wing && !court && wingRoof(wing, bp, 'far', midWindowTone(bp));
      const look = wing ? wallLook(wing.bp, vol.storeys - 1) : { colour: wc };
      if (!court) out.push(box(vol.x, 0, vol.z, vol.w + 0.06, PLINTH_H, vol.d + 0.06, bp.stylePack.plinthColor));
      out.push(laid(box(vol.x, baseY, vol.z, vol.w, vh, vol.d, look.colour), look));
      if (wing && !court) out.push(...farRows(wing, midWindowTone(bp)));
      if (roof) out.push(...roof);
      else if (vol.roof === 'gable' || vol.roof === 'sawtooth') {
        out.push({ s: 'gable', x: vol.x, y: topY, z: vol.z, w: vol.w + 0.4, h: Math.min(2.6, vol.d * 0.3), d: vol.d + 0.5, c: rc });
      } else if (vol.roof === 'spire') {
        out.push(cyl(vol.x, topY, vol.z, Math.max(0.5, Math.min(vol.w, vol.d) * 0.36), 2.8, bp.accentColor, 0.14, true));
      } else if (vol.roof === 'hip') {
        out.push(
          ...roofCapParts({ cx: vol.x, cz: vol.z, y: topY, w: vol.w, d: vol.d, roof: 'hip', roofColor: rc, trimColor: bp.trimColor }).slice(1),
        );
      } else if (vol.roof && vol.roof !== 'open') {
        out.push(box(vol.x, topY, vol.z, vol.w + 0.22, 0.34, vol.d + 0.22, rc));
      }
    }
  }
  out.push(...landmarkParts(bp, 'far'));
  return turnParts(out, bp.front === 'north' ? 2 : 0);
}

/** The same house as the near shell from further off: solid walls with the glass laid on them, in the same dress. */
export function buildDressedMid(bp: BuildingBlueprint, named: boolean): PropPart[] {
  const { w, d } = bp.footprint;
  const fH = bp.storeyH;
  const foot = plinthLook(bp);
  const walls = (y: number, h: number, look: WallLook, grow = 0): PropPart => ({
    ...box(0, y, 0, w + grow, h, d + grow, look.colour),
    ...(look.finish ? { finish: look.finish } : {}),
  });
  const parts: PropPart[] = [walls(0, PLINTH_H, foot, 0.08)];
  // Storeys made of the same stuff are one box.
  for (let lv = 0, from = 0; lv < bp.storeys; lv++) {
    const [here, next] = [wallLook(bp, lv), lv + 1 < bp.storeys ? wallLook(bp, lv + 1) : null];
    if (next && next.colour === here.colour && next.finish === here.finish) continue;
    parts.push(walls(PLINTH_H + from * fH, (lv + 1 - from) * fH, here));
    from = lv + 1;
  }
  const tone = midWindowTone(bp);
  const shows = opensWall(bp, modularStairSpec(bp));
  for (const op of bp.windows) if (shows(op)) parts.push(...farGlass(bp, op, tone));
  for (const op of bp.doors) {
    const dh = Math.min(op.h, fH - 0.16);
    const out = op.side === 's' ? 1 : -1;
    parts.push(box(op.offset, PLINTH_H, out * (d / 2 + 0.03), op.w, dh, 0.06, doorColour(bp)));
    if (op.side === 's') parts.push(box(op.offset, 0, d / 2 + 0.22, op.w + 0.5, PLINTH_H - 0.08, 0.44, '#b9b2a6'));
  }
  parts.push(...frontParts(bp, 'mid', shows, tone));
  if (bp.hasAwning) parts.push(...awningParts(bp));
  if (named) parts.push(...nameBoard(bp));
  parts.push(...roofParts(bp, 'mid', tone));
  parts.push(...landmarkParts(bp, 'mid'));
  if (bp.hasSmokestack) parts.push(cyl(w * 0.34, PLINTH_H + bp.storeys * fH, -d * 0.24, 0.72, 4.6, bp.trimColor, 0.72));
  return parts;
}

/** Build unified mid-detail geometry directly from `bp.massing.volumes` so silhouettes NEVER morph at `lodNearM`. */
function buildComposableMidParts(bp: BuildingBlueprint, named: boolean): PropPart[] {
  const fH = bp.storeyH;
  const out: PropPart[] = [];
  const winStyle = windowStyleForBlueprint(bp);
  for (const vol of bp.massing.volumes) {
    const baseY = PLINTH_H + (vol.baseStorey ?? 0) * fH;
    const vh = vol.storeys * fH;
    const topY = baseY + vh;
    const wc = vol.wallColor ?? bp.wallColor;
    const rc = vol.roofColor ?? bp.roofColor;
    if (vol.isVoid || vol.kind === 'courtyard') {
      out.push(box(vol.x, 0, vol.z, vol.w, PLINTH_H - 0.04, vol.d, yardGround(bp, vol)));
      if (vol.role === 'yard') out.push(...yardParts(bp, vol));
      continue;
    }
    if (vol.kind === 'drum') {
      const rx = vol.w / 2;
      const rz = vol.d / 2;
      const dia = Math.min(vol.w, vol.d);
      out.push(cyl(vol.x, 0, vol.z, dia * 1.06, PLINTH_H, bp.stylePack.plinthColor, 0.98));
      out.push(cyl(vol.x, baseY, vol.z, dia, vh, wc, vol.taper ?? 0.96));
      // South doorway portal matching near shell (zero glass windows on primitive!)
      out.push(box(vol.x, baseY, vol.z + rz * 0.94, Math.min(1.4, dia * 0.3), Math.min(2.1, vh - 0.2), 0.28, '#2d1f14'));
      out.push(box(vol.x, baseY + Math.min(2.1, vh - 0.2), vol.z + rz * 0.96, Math.min(1.7, dia * 0.36), 0.14, 0.34, bp.trimColor));
      out.push(
        ...roofCapParts({
          cx: vol.x,
          cz: vol.z,
          y: topY,
          w: vol.w * capShare(vol),
          d: vol.d * capShare(vol),
          roof: vol.roof ?? bp.roof,
          roofColor: rc,
          trimColor: capColour(bp, vol),
          accentColor: bp.accentColor,
          kind: 'drum',
        }),
      );
      out.push(...eraVolumeAccents(bp, vol, topY, named));
    } else if (vol.kind === 'canopy') {
      out.push(box(vol.x, 0, vol.z, vol.w, PLINTH_H - 0.04, vol.d, bp.stylePack.plinthColor));
      const portico = porticoOf(bp, vol, 'mid');
      if (portico) {
        out.push(...portico);
        continue;
      }
      out.push(
        ...openTrussParts({
          cx: vol.x,
          cz: vol.z,
          y0: PLINTH_H,
          h: vh,
          w: vol.w,
          d: vol.d,
          postColor: bp.trimColor,
          trussColor: shade(bp.trimColor, -0.14),
          ...(vol.openSides ? { openSides: vol.openSides } : {}),
        }),
      );
      out.push(
        ...roofCapParts({
          cx: vol.x,
          cz: vol.z,
          y: topY,
          w: vol.w,
          d: vol.d,
          roof: vol.roof ?? 'shed',
          roofColor: rc,
          trimColor: bp.trimColor,
          accentColor: bp.accentColor,
          kind: 'canopy',
        }),
      );
      out.push(...eraVolumeAccents(bp, vol, topY, named));
    } else if (vol.kind === 'bowl') {
      out.push(
        ...tieredBowlWedgeParts({
          cx: vol.x,
          cz: vol.z,
          y0: 0,
          rx: vol.w / 2,
          rz: vol.d / 2,
          innerRatio: vol.innerRatio ?? 0.52,
          tiers: vol.tiers ?? 3,
          sides: vol.sides ?? 12,
          tierH: Math.max(1.2, (vh * 0.85) / (vol.tiers ?? 3)),
          wallColor: wc,
          seatColor: shade(bp.accentColor, -0.25),
          pitchColor: '#4d8c4a',
          accentColor: bp.accentColor,
        }),
      );
    } else {
      const wing = wingOf(bp, vol);
      out.push(box(vol.x, 0, vol.z, vol.w + 0.06, PLINTH_H, vol.d + 0.06, bp.stylePack.plinthColor));
      if (wing && vol.role !== 'gatehouse') out.push(...midWing(wing, midWindowTone(bp), doorColour(bp)));
      else if (vol.role === 'gatehouse') {
        // Leave central arch open in mid LOD so it matches walkable near gatehouse.
        const sideW = Math.max(1.2, (vol.w - 3.0) / 2);
        const look = wing ? wallLook(wing.bp, 0) : { colour: wc };
        out.push(laid(box(vol.x - vol.w / 2 + sideW / 2, baseY, vol.z, sideW, vh, vol.d, look.colour), look));
        out.push(laid(box(vol.x + vol.w / 2 - sideW / 2, baseY, vol.z, sideW, vh, vol.d, look.colour), look));
        out.push(laid(box(vol.x, baseY + 2.6, vol.z, 3.2, Math.max(0.4, vh - 2.6), vol.d, look.colour), look));
      } else {
        out.push(box(vol.x, baseY, vol.z, vol.w, vh, vol.d, wc));
      }
      if (!wing && winStyle !== 'none' && vol.role !== 'curtain' && vol.role !== 'cellblock') {
        const winC = midWindowTone(bp);
        const bays = Math.max(1, Math.floor((vol.w - 1.2) / 2.8));
        for (let fl = 0; fl < Math.min(vol.storeys, 3); fl++) {
          for (let i = 0; i < bays; i++) {
            const wx = vol.x - vol.w / 2 + ((i + 0.5) * vol.w) / bays;
            if (fl === 0 && vol.z + vol.d / 2 > bp.footprint.d / 2 - 0.8 && Math.abs(wx) < 1.2) continue;
            out.push(box(wx, baseY + fl * fH + 0.95, vol.z + vol.d / 2 + 0.04, 1.0, 1.25, 0.06, winC));
          }
        }
      }
      if (vol.role === 'cellblock') {
        for (let i = 0; i < 4; i++) {
          out.push(cyl(vol.x - vol.w * 0.3 + i * (vol.w * 0.2), baseY + 1.0, vol.z + vol.d / 2 + 0.05, 0.06, 1.2, '#334155'));
        }
      }
      out.push(
        ...((wing && wingRoof(wing, bp, 'mid', midWindowTone(bp))) ??
          roofCapParts({
            cx: vol.x,
            cz: vol.z,
            y: topY,
            w: vol.w,
            d: vol.d,
            roof: vol.roof ?? bp.roof,
            roofColor: rc,
            trimColor: capColour(bp, vol),
            accentColor: bp.accentColor,
            kind: 'rect',
          })),
      );
      out.push(...eraVolumeAccents(bp, vol, topY, named));
    }
  }
  if (named) {
    const signW = Math.min(bp.footprint.w - 0.8, 5.2);
    const maxFrontZ = out.reduce(
      (mz, p) => {
        if (p.s !== 'box' || !(2.78 > p.y && 2.78 < p.y + p.h) || Math.abs(p.x) >= signW / 2) return mz;
        const pyaw = p.yaw ?? 0;
        const hd = pyaw ? (p.d * Math.abs(Math.cos(pyaw)) + p.w * Math.abs(Math.sin(pyaw))) * 0.5 : p.d * 0.5;
        return Math.max(mz, p.z + hd);
      },
      bp.footprint.d / 2 + 0.08,
    );
    if (canDress(bp)) out.push(...boardAt(bp, maxFrontZ));
    else out.push({ ...box(0, 2.78, maxFrontZ + 0.08, signW, 0.56, 0.12, shade(bp.trimColor, -0.35)), board: true });
  }
  out.push(...landmarkParts(bp, 'mid'));
  if (bp.stylePack.hasNeon) {
    const first = bp.massing.volumes.find((v) => !v.isVoid && v.kind !== 'courtyard') ?? bp.massing.volumes[0]!;
    out.push(
      box(first.x, PLINTH_H + first.storeys * fH - 0.2, first.z + first.d / 2 + 0.06, Math.max(0.8, first.w * 0.82), 0.14, 0.1, bp.accentColor, true),
    );
  }
  if (bp.hasSmokestack && worksBySteam(bp)) {
    const first = bp.massing.volumes.find((v) => v.kind === 'rect') ?? bp.massing.volumes[0]!;
    out.push(cyl(first.x + first.w * 0.34, PLINTH_H + first.storeys * fH, first.z - first.d * 0.24, 0.68, 4.4, bp.trimColor, 0.72));
  }
  return out;
}

/** Era-authentic mid-detail facade preserving all existing style builders AND composable volume parity. */
export const buildMidFacade = (bp: BuildingBlueprint, opts?: MidFacadeOptions): PropPart[] => withPanes(midFacade(bp, opts), bp);
interface MidFacadeOptions {
  named?: boolean;
  land?: GroundLand | null;
  extraShell?: PropPart[];
}
function midFacade(bp: BuildingBlueprint, opts?: MidFacadeOptions): PropPart[] {
  const { w, d } = bp.footprint;
  const named = !!opts?.named;
  const land = opts?.land ?? undefined;
  let built: PropPart[];
  if (isComposableArchetype(bp) || isDressed(bp)) {
    built = isDressed(bp) ? buildDressedMid(bp, named) : buildComposableMidParts(bp, named);
    if (opts?.extraShell?.length) built.push(...opts.extraShell);
    return turnParts(built, bp.front === 'north' ? 2 : 0);
  }
  switch (bp.kit) {
    case 'primitive':
      built = buildPrimitiveHut(w, d, bp.seed, named);
      break;
    case 'sci-fi':
    case 'station': {
      const fStyle = FUTURE_PLACES[bp.placeKind] ?? (named ? FUTURE_SHOP : { floors: Math.max(1, bp.storeys) });
      built = buildFutureBuilding(
        w,
        d,
        {
          ...fStyle,
          floors: bp.kit === 'station' ? Math.min(3, bp.storeys) : bp.storeys,
          ...(bp.kit === 'station' ? { shell: bp.wallColor } : {}),
        },
        bp.seed,
        named,
      );
      break;
    }
    case 'ruined':
      built = buildWornBuilding(
        w,
        d,
        { wall: bp.wallColor, roof: bp.roofColor, trim: bp.trimColor, floors: bp.storeys, pitched: bp.roof === 'gable', shopfront: bp.hasShopfront },
        bp.seed,
        named,
        !!bp.tended,
      );
      break;
    case 'lunar':
    case 'martian':
      built = buildOutpostDome(w, d, seededRandom(bp.seed), named, land);
      break;
    case 'fey':
      built = buildCrystalSpire(w, d, Math.min(2, bp.storeys), seededRandom(bp.seed), named, land);
      break;
    case 'otherworld':
      built =
        land?.builds === 'spires'
          ? buildCrystalSpire(w, d, Math.min(2, bp.storeys), seededRandom(bp.seed), named, land)
          : land?.builds === 'domes'
            ? buildOutpostDome(w, d, seededRandom(bp.seed), named, land)
            : buildGrownHouse(w, d, Math.min(2, bp.storeys), seededRandom(bp.seed), named, bp.hasShopfront, land);
      break;
    default:
      built = buildDressedMid(bp, named);
      break;
  }
  // Ensure work buildings & named venues carry a clear era-matched roof/sign accent.
  if (named && !built.some((p) => p.board)) {
    built.push({ ...box(0, 2.78, d / 2 + 0.16, Math.min(w - 0.8, 5.2), 0.56, 0.12, shade(bp.trimColor, -0.35)), board: true });
  }
  if (bp.hasSmokestack && bp.kit === 'modern' && bp.category === 'industry') {
    built.push(cyl(w * 0.34, bp.storeys * bp.storeyH, -d * 0.25, 0.65, 4.4, bp.trimColor, 0.72));
  }
  if (opts?.extraShell?.length) built.push(...opts.extraShell);
  return turnParts(built, bp.front === 'north' ? 2 : 0);
}

/** The windows a wall really has: none behind the stairs, and none at the back of a shallow house, where the street would show through. */
function opensWall(bp: BuildingBlueprint, stair: ReturnType<typeof modularStairSpec>) {
  return (o: BlueprintOpening): boolean => {
    if (o.kind !== 'window') return true;
    if (o.side === 'w' && stair && o.offset + o.w / 2 >= stair.endZ - 0.25 && o.offset - o.w / 2 <= stair.startZ + 0.25) return false;
    return !(o.side === 'n' && o.storey === 0 && bp.footprint.d <= 8.5);
  };
}

/** The board for a name on buildings that aren't dressed by `frontParts`. */
function plainBoard(bp: BuildingBlueprint): PropPart[] {
  const { w, d } = bp.footprint;
  const boardY = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? Math.min(2.78, PLINTH_H + bp.storeyH - 0.72) : 2.78;
  return [{ ...box(0, boardY, d / 2 + 0.08, Math.min(w - 0.6, 5.8), 0.62, 0.16, shade(bp.trimColor, -0.45)), board: true }];
}

/** Build one exterior wall segment split cleanly around its real door & window openings. */
function buildSplitWall(
  side: 'n' | 's' | 'e' | 'w',
  span: number,
  fixedCoord: number,
  y0: number,
  h: number,
  look: WallLook,
  trimColor: string,
  glowColor: string,
  openings: readonly BlueprintOpening[],
  storey: number,
  levelLayer: NonNullable<PropPart['houseLayer']>,
  /** Its fronts are dressed by `frontParts`: here only what is in the wall. */
  dressed: boolean,
): PropPart[] {
  const flat = side === 'n' || side === 's';
  const sign = side === 's' || side === 'e' ? 1 : -1;
  const out: PropPart[] = [];
  const wallColor = look.colour;
  const wallBox = (u: number, v: number, len: number, bh: number, thick: number, c: string, glow?: boolean, glass?: boolean): PropPart => {
    const p: PropPart = flat
      ? box(u, y0 + v, fixedCoord, len, bh, thick, c, glow || undefined)
      : box(fixedCoord, y0 + v, u, thick, bh, len, c, glow || undefined);
    if (glass) p.glass = true;
    if (c === wallColor && look.finish) p.finish = look.finish;
    p.houseLayer = levelLayer;
    return p;
  };
  const sorted = [...openings].sort((a, b) => a.offset - b.offset);
  let cursor = -span / 2;
  for (const op of sorted) {
    const a = Math.max(-span / 2, op.offset - op.w / 2);
    const b = Math.min(span / 2, op.offset + op.w / 2);
    if (a > cursor + 0.04) out.push(wallBox((cursor + a) / 2, 0, a - cursor, h, WALL_T, wallColor));
    if (op.kind === 'door' || op.kind === 'wide-door') {
      const dh = Math.min(op.h, h - 0.16);
      out.push(wallBox(op.offset, dh, b - a, Math.max(0.1, h - dh), WALL_T, wallColor));
      // Door jambs & lintel (leaf omitted on primary front door so interior is visibly open/walkable on cutaway).
      const proud = dressed ? 0.02 : 0.06;
      out.push(wallBox(a - 0.03, 0, 0.07, dh, WALL_T + proud, trimColor));
      out.push(wallBox(b + 0.03, 0, 0.07, dh, WALL_T + proud, trimColor));
      out.push(wallBox(op.offset, dh, b - a + 0.14, 0.08, WALL_T + proud + 0.01, trimColor));
      if (storey === 0 && side === 's') {
        const step = box(op.offset, 0, fixedCoord + WALL_T / 2 + 0.22, b - a + 0.5, PLINTH_H - 0.08, 0.44, '#b9b2a6');
        step.houseLayer = { level: 0, role: 'base' };
        out.push(step);
      }
    } else {
      const sill = sillOf(op);
      const wh = glassHeight(op, h);
      out.push(wallBox(op.offset, 0, b - a, sill, WALL_T, wallColor));
      out.push(wallBox(op.offset, sill + wh, b - a, Math.max(0.1, h - sill - wh), WALL_T, wallColor));
      // Translucent clear glass pane so furnished interior shows straight through!
      out.push(wallBox(op.offset, sill, b - a, wh, 0.045, GLASS_TINT, false, true));
      if (dressed) {
        // The frame sits in the wall, with the wall's own thickness showing round it.
        out.push(wallBox(op.offset, sill, b - a, 0.06, 0.1, trimColor), wallBox(op.offset, sill + wh - 0.06, b - a, 0.06, 0.1, trimColor));
        out.push(wallBox(a + 0.03, sill, 0.06, wh, 0.1, trimColor), wallBox(b - 0.03, sill, 0.06, wh, 0.1, trimColor));
        if (side !== 's' && b - a > 0.7) out.push(wallBox(op.offset, sill, 0.05, wh, 0.08, trimColor));
        cursor = Math.max(cursor, b);
        continue;
      }
      out.push(wallBox(op.offset, sill - 0.04, b - a + 0.12, 0.07, WALL_T + 0.08, trimColor));
      out.push(wallBox(op.offset, sill + wh, b - a + 0.12, 0.06, WALL_T + 0.06, trimColor));
      // Subtle exterior mullion bar for architectural detail
      if (b - a > 0.7) out.push(wallBox(op.offset, sill, 0.05, wh, 0.08, trimColor));
      if (op.kind === 'shopfront' && sign > 0 && storey === 0) {
        out.push(wallBox(op.offset, sill + wh + 0.08, b - a, 0.08, 0.22, glowColor, true));
      }
    }
    cursor = Math.max(cursor, b);
  }
  if (span / 2 > cursor + 0.04) out.push(wallBox((cursor + span / 2) / 2, 0, span / 2 - cursor, h, WALL_T, wallColor));
  return out;
}

/** Warm, era-matched interior floor tone (never muddy concrete-grey for living spaces). */
function floorToneForKit(kit: BuildingBlueprint['kit']): string {
  switch (kit) {
    case 'industrial':
    case 'steampunk':
      return '#826146';
    case 'arcane':
    case 'fey':
    case 'otherworld':
      return '#937d65';
    case 'primitive':
      return '#a78c68';
    case 'sci-fi':
    case 'station':
    case 'lunar':
    case 'martian':
      return '#7c8691';
    default:
      return '#b58c62';
  }
}

/** Warm interior wall finish so exterior window sightlines never show dark/cold exterior concrete. */
function interiorWallToneForKit(kit: BuildingBlueprint['kit']): string {
  switch (kit) {
    case 'industrial':
    case 'steampunk':
      return '#d4bea8';
    case 'arcane':
    case 'fey':
    case 'otherworld':
      return '#ded8e8';
    case 'primitive':
      return '#cfb89a';
    case 'medieval':
      return '#e2d6be';
    case 'sci-fi':
    case 'station':
    case 'lunar':
    case 'martian':
      return '#b8c4ce';
    default:
      return '#ebe0ce';
  }
}

/** Cozy non-solid area rug color matched to kit/room. */
function rugColorFor(kit: BuildingBlueprint['kit'], roomKind: string): string {
  const k = roomKind.toLowerCase();
  if (kit === 'sci-fi' || kit === 'station' || kit === 'lunar' || kit === 'martian') return '#4b6174';
  if (kit === 'arcane' || kit === 'fey' || kit === 'otherworld') return '#6b4d7e';
  if (kit === 'industrial' || kit === 'steampunk') return '#7a4b38';
  if (kit === 'primitive') return '#8c6b48';
  if (k === 'bedroom' || k === 'suite') return '#7c8d7a';
  if (k === 'study' || k === 'library') return '#6d4c41';
  return '#9c5a46';
}

export interface ModularStairSpec {
  minX: number;
  maxX: number;
  cx: number;
  w: number;
  startZ: number;
  endZ: number;
  run: number;
  well: { minX: number; maxX: number; minZ: number; maxZ: number };
  bottomLanding: { minX: number; maxX: number; minZ: number; maxZ: number };
  topLanding: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/** Highest storey index that has real rooms (caps stairs, stairwell holes, and guardrails). */
export function maxStairStoreyOf(bp: BuildingBlueprint): number {
  return bp.rooms.length ? Math.min(bp.storeys - 1, Math.max(0, ...bp.rooms.map((r) => r.storey))) : bp.storeys - 1;
}

/** Deterministic stair flight & upper-storey stairwell opening placement for legacy straight-stair modular buildings. */
export function modularStairSpec(bp: BuildingBlueprint): ModularStairSpec | null {
  if (isComposableArchetype(bp)) return null;
  const { w, d } = bp.footprint;
  if (maxStairStoreyOf(bp) <= 0 || w < 4.5 || d < 5.0) return null;
  const stairW = 1.08;
  const minX = -w / 2 + WALL_T + 0.08;
  const maxX = minX + stairW;
  const usableD = d - WALL_T * 2;
  const run = Math.min(2.6, Math.max(1.8, usableD - 2.3));
  const startZ = d / 2 - WALL_T - 1.15;
  const endZ = Math.max(-d / 2 + WALL_T + 1.1, startZ - run);
  const actualRun = Math.max(1.2, startZ - endZ);
  return {
    minX,
    maxX,
    cx: (minX + maxX) / 2,
    w: stairW,
    startZ,
    endZ,
    run: actualRun,
    well: { minX: minX - 0.08, maxX: maxX + 0.14, minZ: endZ - 0.18, maxZ: startZ + 0.14 },
    bottomLanding: { minX: minX - 0.15, maxX: maxX + 0.35, minZ: startZ, maxZ: Math.min(d / 2 - WALL_T, startZ + 1.15) },
    topLanding: { minX: minX - 0.15, maxX: maxX + 0.35, minZ: Math.max(-d / 2 + WALL_T, endZ - 1.15), maxZ: endZ },
  };
}

/** Split a horizontal floor slab around a rectangular stairwell opening into up to 4 non-overlapping slabs. */
function splitSlabAroundHole(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  hole: { minX: number; maxX: number; minZ: number; maxZ: number },
): { minX: number; maxX: number; minZ: number; maxZ: number }[] {
  const hx0 = Math.max(minX, hole.minX);
  const hx1 = Math.min(maxX, hole.maxX);
  const hz0 = Math.max(minZ, hole.minZ);
  const hz1 = Math.min(maxZ, hole.maxZ);
  if (hx1 <= hx0 + 0.05 || hz1 <= hz0 + 0.05) return [{ minX, maxX, minZ, maxZ }];
  const out: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  if (hz0 > minZ + 0.05) out.push({ minX, maxX, minZ, maxZ: hz0 });
  if (maxZ > hz1 + 0.05) out.push({ minX, maxX, minZ: hz1, maxZ });
  if (hx0 > minX + 0.05) out.push({ minX, maxX: hx0, minZ: hz0, maxZ: hz1 });
  if (maxX > hx1 + 0.05) out.push({ minX: hx1, maxX, minZ: hz0, maxZ: hz1 });
  return out;
}

/** Build composable multi-volume/radial/canopy/bowl near shell from `bp.massing.volumes`. */
function buildComposableNearShell(bp: BuildingBlueprint, named?: { placeId: string; label: string }): PropPart[] {
  const fH = bp.storeyH;
  const parts: PropPart[] = [];
  const floorTone = floorToneForKit(bp.kit);
  const winStyle = windowStyleForBlueprint(bp);
  const stairKind = bp.massing.stairKind;

  for (const vol of bp.massing.volumes) {
    const baseSt = vol.baseStorey ?? 0;
    const baseY = PLINTH_H + baseSt * fH;
    const vh = vol.storeys * fH;
    const topY = baseY + vh;
    const wc = vol.wallColor ?? bp.wallColor;
    const rc = vol.roofColor ?? bp.roofColor;
    const vid = vol.id;

    // 1. Open-air Courtyard void: paved/turf ground slab only, no walls or roof.
    if (vol.isVoid || vol.kind === 'courtyard') {
      const slab = box(vol.x, 0, vol.z, vol.w, PLINTH_H, vol.d, yardGround(bp, vol));
      slab.houseLayer = { level: 0, role: 'base', volumeId: vid };
      parts.push(slab);
      if (vol.role === 'yard') for (const p of yardParts(bp, vol)) parts.push({ ...p, houseLayer: { level: 0, role: 'base', volumeId: vid } });
      continue;
    }

    // 2. Round / Polygonal Drum (huts, lodges, windmills, watchtowers, domes, spires, grown pods).
    if (vol.kind === 'drum') {
      const rx = vol.w / 2;
      const rz = vol.d / 2;
      const dia = Math.min(vol.w, vol.d);
      const sides = vol.sides ?? 10;
      const taper = vol.taper ?? 0.96;
      const plinth = cyl(vol.x, 0, vol.z, dia * 1.04, PLINTH_H - 0.08, bp.stylePack.plinthColor, 1);
      plinth.houseLayer = { level: 0, role: 'base', volumeId: vid };
      parts.push(plinth);
      const slab0 = cyl(vol.x, PLINTH_H - 0.08, vol.z, dia * 0.98, 0.08, floorTone, 1);
      slab0.houseLayer = { level: 0, role: 'base', volumeId: vid };
      parts.push(slab0);

      for (let lv = 0; lv < vol.storeys; lv++) {
        const y0 = baseY + lv * fH;
        if (lv > 0 && !vol.doubleHeight) {
          const uSlab = cyl(vol.x, y0 - 0.1, vol.z, dia * 0.96 * taper, 0.1, shade(floorTone, 0.06), 1);
          uSlab.houseLayer = { level: baseSt + lv, role: 'floor', volumeId: vid };
          parts.push(uSlab);
        }
        const doorAngles =
          lv === 0 && (vol.role === 'main' || vol.role === 'grand-hall' || vol.role === 'tower' || bp.massing.volumes.length === 1)
            ? [{ angleRad: Math.PI / 2, width: Math.max(1.25, Math.min(1.65, dia * 0.28)), h: Math.min(2.2, fH - 0.25) }]
            : [];
        parts.push(
          ...ringWallParts({
            cx: vol.x,
            cz: vol.z,
            y0,
            h: fH,
            rx,
            rz,
            sides,
            wallT: WALL_T,
            wallColor: wc,
            trimColor: bp.trimColor,
            glowColor: bp.stylePack.glowColor,
            windowStyle: winStyle,
            doorAngles,
            taper,
            layer: { level: baseSt + lv, role: 'wall', ext: true },
            volumeId: vid,
            skipWindows: vol.role === 'tower' && bp.archetype === 'castle-keep',
            ...(canDress(bp) && vol.wallStyle === 'stone' ? { slits: bp.archetype === 'windmill' ? 0.62 : 0.34 } : {}),
          }).map((p) => (p.c === wc ? laid(p, drumLook(bp, vol, wc)) : p)),
        );
        // Spiral stairs inside multi-storey drums
        if (lv < vol.storeys - 1 && vol.stairKind === 'spiral') {
          const scx = vol.x - rx * 0.35;
          const scz = vol.z - rz * 0.25;
          const newel = cyl(scx, y0, scz, 0.22, fH, bp.trimColor, 1);
          newel.houseLayer = { level: baseSt + lv, role: 'stair', volumeId: vid };
          parts.push(newel);
          for (let s = 0; s < 10; s++) {
            const ang = (s / 10) * Math.PI * 2;
            const tread: PropPart = {
              ...box(
                scx + Math.cos(ang) * 0.52,
                y0 + (s / 10) * fH,
                scz + Math.sin(ang) * 0.52,
                0.62,
                fH / 10,
                0.32,
                shade(bp.trimColor, s % 2 ? -0.06 : 0.06),
              ),
              yaw: -ang,
            };
            tread.houseLayer = { level: baseSt + lv, role: 'stair', volumeId: vid };
            parts.push(tread);
          }
        }
      }
      parts.push(
        ...roofCapParts({
          cx: vol.x,
          cz: vol.z,
          y: topY,
          w: vol.w * capShare(vol),
          d: vol.d * capShare(vol),
          roof: vol.roof ?? bp.roof,
          roofColor: rc,
          trimColor: capColour(bp, vol),
          accentColor: bp.accentColor,
          kind: 'drum',
          layer: { level: baseSt + vol.storeys, role: 'roof' },
          volumeId: vid,
        }),
      );
      const accents = eraVolumeAccents(bp, vol, topY, !!named);
      for (const a of accents) {
        if (a.y >= topY - 0.1) a.houseLayer = { level: baseSt + vol.storeys, role: 'roof', volumeId: vid };
        else a.houseLayer = { level: 0, role: 'base', volumeId: vid };
        parts.push(a);
      }
      continue;
    }

    // 3. Open-sided Canopy (rail depots, drying canopies, smithy lean-tos, open barns, cavern mouth, porticos).
    if (vol.kind === 'canopy') {
      const slab = box(vol.x, 0, vol.z, vol.w, PLINTH_H, vol.d, bp.stylePack.plinthColor);
      slab.houseLayer = { level: 0, role: 'base', volumeId: vid };
      parts.push(slab);
      const portico = porticoOf(bp, vol, 'near');
      if (portico) {
        for (const p of portico) p.houseLayer = { level: 0, role: 'wall', ext: true, facadeOnly: true, volumeId: vid };
        parts.push(...portico);
        continue;
      }
      parts.push(
        ...openTrussParts({
          cx: vol.x,
          cz: vol.z,
          y0: PLINTH_H,
          h: vh,
          w: vol.w,
          d: vol.d,
          postColor: bp.trimColor,
          trussColor: shade(bp.trimColor, -0.14),
          ...(vol.openSides ? { openSides: vol.openSides } : {}),
          layer: { level: 0, role: 'wall', ext: true },
          volumeId: vid,
        }),
      );
      // Solid enclosure ONLY on sides NOT listed in openSides
      const open = new Set(vol.openSides ?? ['s', 'e', 'w']);
      const sideSpecs: { s: 'n' | 's' | 'e' | 'w'; px: number; pz: number; pw: number; pd: number; nx: number; nz: number }[] = [
        { s: 'n', px: vol.x, pz: vol.z - vol.d / 2 + WALL_T / 2, pw: vol.w, pd: WALL_T, nx: 0, nz: -1 },
        { s: 's', px: vol.x, pz: vol.z + vol.d / 2 - WALL_T / 2, pw: vol.w, pd: WALL_T, nx: 0, nz: 1 },
        { s: 'w', px: vol.x - vol.w / 2 + WALL_T / 2, pz: vol.z, pw: WALL_T, pd: vol.d, nx: -1, nz: 0 },
        { s: 'e', px: vol.x + vol.w / 2 - WALL_T / 2, pz: vol.z, pw: WALL_T, pd: vol.d, nx: 1, nz: 0 },
      ];
      for (const sd of sideSpecs) {
        if (open.has(sd.s)) continue;
        const wBox = box(sd.px, PLINTH_H, sd.pz, sd.pw, vh, sd.pd, wc);
        wBox.houseLayer = { level: 0, role: 'wall', ext: true, volumeId: vid, outNx: sd.nx, outNz: sd.nz };
        parts.push(wBox);
      }
      parts.push(
        ...roofCapParts({
          cx: vol.x,
          cz: vol.z,
          y: topY,
          w: vol.w,
          d: vol.d,
          roof: vol.roof ?? 'shed',
          roofColor: rc,
          trimColor: bp.trimColor,
          accentColor: bp.accentColor,
          kind: 'canopy',
          layer: { level: 1, role: 'roof' },
          volumeId: vid,
        }),
      );
      for (const a of eraVolumeAccents(bp, vol, topY, !!named)) {
        a.houseLayer = { level: 0, role: 'base', volumeId: vid };
        parts.push(a);
      }
      continue;
    }

    // 4. Open-center Tiered Bowl (stadiums / arenas).
    if (vol.kind === 'bowl') {
      parts.push(
        ...tieredBowlWedgeParts({
          cx: vol.x,
          cz: vol.z,
          y0: 0,
          rx: vol.w / 2,
          rz: vol.d / 2,
          innerRatio: vol.innerRatio ?? 0.52,
          tiers: vol.tiers ?? 3,
          sides: vol.sides ?? 12,
          tierH: Math.max(1.2, (vh * 0.85) / (vol.tiers ?? 3)),
          wallColor: wc,
          seatColor: shade(bp.accentColor, -0.25),
          pitchColor: '#4d8c4a',
          accentColor: bp.accentColor,
          layer: { level: 0, role: 'wall', ext: true },
          volumeId: vid,
        }),
      );
      continue;
    }

    // 5. Rectangular Wing / Keep / Gatehouse / Nave / Cellblock.
    const plinth = box(vol.x, 0, vol.z, vol.w + 0.06, PLINTH_H - 0.08, vol.d + 0.06, bp.stylePack.plinthColor);
    plinth.houseLayer = { level: 0, role: 'base', volumeId: vid };
    parts.push(plinth);
    const slab0 = box(vol.x, PLINTH_H - 0.08, vol.z, vol.w - 0.06, 0.08, vol.d - 0.06, floorTone);
    slab0.houseLayer = { level: 0, role: 'base', volumeId: vid };
    parts.push(slab0);
    const openSet = new Set(vol.openSides ?? []);
    const wing = wingOf(bp, vol);

    for (let lv = 0; lv < vol.storeys; lv++) {
      const y0 = baseY + lv * fH;
      if (lv > 0) {
        if (vol.doubleHeight && vol.mezzanine) {
          const mw = vol.mezzanine === 'east' || vol.mezzanine === 'west' ? vol.w * 0.42 : vol.w - 0.16;
          const md = vol.mezzanine === 'north' || vol.mezzanine === 'south' ? vol.d * 0.44 : vol.d - 0.16;
          const mx = vol.mezzanine === 'east' ? vol.x + vol.w / 2 - mw / 2 : vol.mezzanine === 'west' ? vol.x - vol.w / 2 + mw / 2 : vol.x;
          const mz = vol.mezzanine === 'south' ? vol.z + vol.d / 2 - md / 2 : vol.mezzanine === 'north' ? vol.z - vol.d / 2 + md / 2 : vol.z;
          const mSlab = box(mx, y0 - 0.1, mz, mw, 0.1, md, shade(floorTone, 0.08));
          mSlab.houseLayer = { level: baseSt + lv, role: 'floor', volumeId: vid };
          parts.push(mSlab);
          const railZ = vol.mezzanine === 'north' ? mz + md / 2 : vol.mezzanine === 'south' ? mz - md / 2 : mz;
          const rail = box(mx, y0, railZ, mw, 0.85, 0.06, bp.trimColor);
          rail.houseLayer = { level: baseSt + lv, role: 'wall', ext: false, volumeId: vid };
          parts.push(rail);
        } else if (!vol.doubleHeight) {
          const uSlab = box(vol.x, y0 - 0.1, vol.z, vol.w - 0.08, 0.1, vol.d - 0.08, shade(floorTone, 0.06));
          uSlab.houseLayer = { level: baseSt + lv, role: 'floor', volumeId: vid };
          parts.push(uSlab);
        }
      }
      const wallL: NonNullable<PropPart['houseLayer']> = { level: baseSt + lv, role: 'wall', ext: true, volumeId: vid };
      const look = wing ? wallLook(wing.bp, lv) : { colour: wc };
      const emitSide = (
        side: 'n' | 's' | 'e' | 'w',
        sx: number,
        sz: number,
        sw: number,
        sd: number,
        nx: number,
        nz: number,
        hasDoor: boolean,
        doorOffset = 0,
      ) => {
        if (lv === 0 && openSet.has(side)) {
          // Leave central arch wide open on gatehouse/open-sided wings.
          const gap = Math.min(sw * 0.55, 3.0);
          if (side === 'n' || side === 's') {
            const sideLen = Math.max(0.4, (sw - gap) / 2);
            const l = laid(box(sx - sw / 2 + sideLen / 2, y0, sz, sideLen, fH, sd, look.colour), look);
            const r = laid(box(sx + sw / 2 - sideLen / 2, y0, sz, sideLen, fH, sd, look.colour), look);
            const top = laid(box(sx, y0 + 2.55, sz, gap, Math.max(0.2, fH - 2.55), sd, look.colour), look);
            for (const p of [l, r, top]) {
              p.houseLayer = { ...wallL, outNx: nx, outNz: nz };
              parts.push(p);
            }
          }
          return;
        }
        if (wing) {
          const flat = side === 'n' || side === 's';
          const [ox, oz] = outward(side);
          const ops = [...wing.bp.doors, ...wing.bp.windows].filter((o) => o.storey === lv && o.side === side);
          const at = flat ? sz - vol.z : sx - vol.x;
          const built = buildSplitWall(
            side,
            flat ? sw : sd,
            at,
            PLINTH_H + lv * fH,
            fH,
            look,
            frameColour(bp),
            bp.stylePack.glowColor,
            ops,
            lv,
            { level: lv, role: 'wall', ext: true },
            true,
          );
          for (const p of atWing(wing, built)) {
            if (p.houseLayer?.role === 'wall') p.houseLayer = { ...p.houseLayer, outNx: ox, outNz: oz };
            parts.push(p);
          }
          return;
        }
        if (hasDoor && lv === 0) {
          const gap = Math.min(
            (side === 'n' || side === 's' ? sw : sd) * 0.45,
            vol.role === 'ticket-office' || vol.role === 'lobby' || (vol.role === 'cellblock' && side !== 'w') ? 1.4 : 1.8,
          );
          if (side === 's' || side === 'n') {
            const dc = Math.max(sx - sw / 2 + gap / 2 + 0.15, Math.min(sx + sw / 2 - gap / 2 - 0.15, sx + doorOffset));
            const leftW = dc - gap / 2 - (sx - sw / 2);
            const rightW = sx + sw / 2 - (dc + gap / 2);
            if (leftW > 0.12) {
              const l = box(sx - sw / 2 + leftW / 2, y0, sz, leftW, fH, sd, wc);
              l.houseLayer = { ...wallL, outNx: nx, outNz: nz };
              parts.push(l);
            }
            if (rightW > 0.12) {
              const r = box(sx + sw / 2 - rightW / 2, y0, sz, rightW, fH, sd, wc);
              r.houseLayer = { ...wallL, outNx: nx, outNz: nz };
              parts.push(r);
            }
            const top = box(dc, y0 + 2.35, sz, gap, Math.max(0.2, fH - 2.35), sd, wc);
            top.houseLayer = { ...wallL, outNx: nx, outNz: nz };
            parts.push(top);
          } else {
            const [z0, z1] = [sz + doorOffset - gap / 2, sz + doorOffset + gap / 2];
            const a = box(sx, y0, (sz - sd / 2 + z0) / 2, sw, fH, Math.max(0.2, z0 - (sz - sd / 2)), wc);
            const b = box(sx, y0, (sz + sd / 2 + z1) / 2, sw, fH, Math.max(0.2, sz + sd / 2 - z1), wc);
            const top = box(sx, y0 + 2.35, sz + doorOffset, sw, Math.max(0.2, fH - 2.35), gap, wc);
            for (const p of [a, b, top]) {
              p.houseLayer = { ...wallL, outNx: nx, outNz: nz };
              parts.push(p);
            }
          }
          return;
        }
        const wb = box(sx, y0, sz, sw, fH, sd, wc);
        wb.houseLayer = { ...wallL, outNx: nx, outNz: nz };
        parts.push(wb);
      };
      const isMainDoorFace =
        vol.z + vol.d / 2 >= bp.footprint.d / 2 - 0.6 ||
        vol.role === 'main' ||
        vol.role === 'keep' ||
        vol.role === 'nave' ||
        vol.role === 'belltower' ||
        vol.role === 'ticket-office' ||
        vol.role === 'courtroom' ||
        vol.role === 'grand-hall';
      const doorOff = vol.role === 'courtroom' ? -vol.x : 0;
      emitSide(
        's',
        vol.x,
        vol.z + vol.d / 2 - WALL_T / 2,
        vol.w,
        WALL_T,
        0,
        1,
        vol.doorSides?.includes('s') ?? (isMainDoorFace || (vol.role === 'cellblock' && yardSide(bp) === 's')),
        doorOff,
      );
      emitSide(
        'n',
        vol.x,
        vol.z - vol.d / 2 + WALL_T / 2,
        vol.w,
        WALL_T,
        0,
        -1,
        vol.doorSides?.includes('n') ?? (vol.role === 'lobby' || vol.role === 'belltower' || (vol.role === 'cellblock' && yardSide(bp) === 'n')),
      );
      emitSide(
        'w',
        vol.x - vol.w / 2 + WALL_T / 2,
        vol.z,
        WALL_T,
        vol.d,
        -1,
        0,
        vol.doorSides?.includes('w') ?? (vol.role === 'wing' || vol.role === 'cellblock'),
      );
      emitSide(
        'e',
        vol.x + vol.w / 2 - WALL_T / 2,
        vol.z,
        WALL_T,
        vol.d,
        1,
        0,
        vol.doorSides?.includes('e') ?? (vol.role === 'wing' || vol.role === 'courtroom'),
        vol.role === 'courtroom' ? cellsBeside(bp, vol) : 0,
      );

      // Grand ceremonial staircase inside primary double-height halls
      if (
        lv < vol.storeys - 1 &&
        (vol.stairKind === 'grand' || stairKind === 'grand') &&
        (vol.role === 'grand-hall' || vol.role === 'keep' || vol.role === 'courtroom')
      ) {
        const g = grandStair(vol);
        const stairArch = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? bp.architecture : undefined;
        for (const p of flightParts(g.x, y0, g.z, g.run, g.w, fH, bp.kit, stairArch?.stairRiserM, stairArch?.needsRamp)) {
          p.houseLayer = { level: baseSt + lv, role: 'stair', volumeId: vid };
          parts.push(p);
        }
      }
    }

    if (wing)
      parts.push(
        ...atWing(
          wing,
          frontParts(wing.bp, 'near', () => true),
        ),
      );
    parts.push(
      ...((wing && wingRoof(wing, bp, 'near', midWindowTone(bp))) ??
        roofCapParts({
          cx: vol.x,
          cz: vol.z,
          y: topY,
          w: vol.w,
          d: vol.d,
          roof: vol.roof ?? bp.roof,
          roofColor: rc,
          trimColor: capColour(bp, vol),
          accentColor: bp.accentColor,
          kind: 'rect',
          layer: { level: baseSt + vol.storeys, role: 'roof' },
          volumeId: vid,
        })),
    );
    for (const a of eraVolumeAccents(bp, vol, topY, !!named)) {
      a.houseLayer = { level: baseSt + vol.storeys, role: a.y >= topY - 0.1 ? 'roof' : 'wall', volumeId: vid };
      parts.push(a);
    }
  }

  if (named) {
    const signW = Math.min(bp.footprint.w - 0.6, 5.8);
    const maxFrontZ = parts.reduce((mz, p) => {
      if (p.s !== 'box' || !(2.78 > p.y && 2.78 < p.y + p.h) || Math.abs(p.x) >= signW / 2) return mz;
      const pyaw = p.yaw ?? 0;
      const hd = pyaw ? (p.d * Math.abs(Math.cos(pyaw)) + p.w * Math.abs(Math.sin(pyaw))) * 0.5 : p.d * 0.5;
      return Math.max(mz, p.z + hd);
    }, bp.footprint.d / 2);
    const signs: PropPart[] = canDress(bp)
      ? boardAt(bp, maxFrontZ)
      : [{ ...box(0, 2.78, maxFrontZ + 0.08, signW, 0.62, 0.16, shade(bp.trimColor, -0.45)), board: true }];
    for (const p of signs) p.houseLayer = { level: 0, role: 'wall', ext: true, facadeOnly: true };
    parts.push(...signs);
  }
  parts.push(...landmarkParts(bp, 'near'));
  if (bp.stylePack.hasNeon) {
    const first = bp.massing.volumes.find((v) => !v.isVoid && v.kind !== 'courtyard') ?? bp.massing.volumes[0]!;
    const neon = box(
      first.x,
      PLINTH_H + first.storeys * fH - 0.2,
      first.z + first.d / 2 + 0.06,
      Math.max(0.8, first.w * 0.82),
      0.14,
      0.1,
      bp.accentColor,
      true,
    );
    neon.houseLayer = { level: Math.max(0, first.storeys - 1), role: 'wall', ext: true, facadeOnly: true, volumeId: first.id };
    parts.push(neon);
  }
  if (bp.hasSmokestack && worksBySteam(bp)) {
    const first = bp.massing.volumes.find((v) => v.kind === 'rect') ?? bp.massing.volumes[0]!;
    const stack = cyl(first.x + first.w * 0.34, PLINTH_H + first.storeys * fH, first.z - first.d * 0.24, 0.72, 4.6, bp.trimColor, 0.72);
    stack.houseLayer = { level: first.storeys, role: 'roof', volumeId: first.id };
    parts.push(stack);
  }
  return turnParts(parts, bp.front === 'north' ? 2 : 0);
}

/** Where the wide stairs of a hall go up: along its side, out of the way of what the hall is for. */
function grandStair(vol: MassingVolume): { x: number; z: number; run: number; w: number } {
  const w = Math.min(2.2, vol.w * 0.28);
  const run = Math.min(2.8, vol.d * 0.52);
  const side = vol.mezzanine === 'east' ? 1 : -1;
  return { x: vol.x + side * (vol.w / 2 - WALL_T - 0.1 - w / 2), z: vol.z + run / 2, run, w };
}
/** Ten steps up towards the back, boarded in below, each with a nose on its tread, and a rail on the open side. */
function flightParts(
  x: number,
  y0: number,
  z0: number,
  run: number,
  w: number,
  fH: number,
  kit: BuildingVisualKit,
  riserM?: number,
  ramp?: boolean,
): PropPart[] {
  const steps = ramp ? 16 : riserM ? Math.max(8, Math.round(fH / riserM)) : 10;
  const treadD = run / steps;
  const rise = fH / steps;
  const railH = riserM ? 0.92 * (fH / 2.8) : 0.92;
  const [wood, dark] = WOODS[propEraForKit(kit)] ?? ['#b98a58', '#8a6238'];
  const out: PropPart[] = [];
  for (let i = 0; i < steps; i++) {
    const z = z0 - (i + 0.5) * treadD;
    if (ramp) {
      out.push(box(x, y0, z, w - 0.06, Math.max(0.04, i * rise), treadD + 0.02, dark));
      out.push(box(x, y0 + i * rise, z, w, rise + 0.02, treadD + 0.04, wood));
      if (i % 2 === 0) out.push(box(x, y0 + (i + 1) * rise + 0.01, z, w - 0.14, 0.018, 0.04, dark));
      out.push(box(x - w / 2 + 0.04, y0 + (i + 1) * rise, z, 0.07, 0.09, treadD + 0.04, dark));
    } else {
      out.push(box(x, y0, z, w - 0.06, (i + 1) * rise - 0.05, treadD, dark));
      out.push(box(x, y0 + (i + 1) * rise - 0.05, z + 0.03, w, 0.05, treadD + 0.06, wood));
    }
  }
  // From post to post.
  const railX = x + w / 2 - 0.05;
  for (let i = 0; i < steps; i += 3) {
    const z = z0 - (i + 0.5) * treadD;
    out.push(box(railX, y0 + (i + 1) * rise, z, 0.07, railH, 0.07, dark));
    if (i + 3 < steps) out.push(box(railX, y0 + (i + 2.5) * rise + railH - 0.14, z - 1.5 * treadD, 0.05, 0.06, 3 * treadD, wood));
  }
  return out;
}

/** Build the full modular shell (with `houseLayer` metadata on every slab, wall, partition, stair, and roof). */
export const buildNearModularShell = (bp: BuildingBlueprint, named?: { placeId: string; label: string }): PropPart[] =>
  withPanes(nearModularShell(bp, named), bp);
function nearModularShell(bp: BuildingBlueprint, named?: { placeId: string; label: string }): PropPart[] {
  if (isComposableArchetype(bp)) return buildComposableNearShell(bp, named);
  const { w, d } = bp.footprint;
  const fH = bp.storeyH;
  const parts: PropPart[] = [];
  const stair = modularStairSpec(bp);
  const maxStairLv = maxStairStoreyOf(bp);

  // Ground plinth (strictly beneath level-0 slab 0.22..0.30 so plinth and floor slab never overlap)
  tag(parts, { level: 0, role: 'base' });
  const foot = plinthLook(bp);
  const plinth: PropPart = { ...box(0, 0, 0, w + 0.08, PLINTH_H - 0.08, d + 0.08, foot.colour), ...(foot.finish ? { finish: foot.finish } : {}) };
  plinth.houseLayer = { level: 0, role: 'base' };
  parts.push(plinth);

  const floorTone = floorToneForKit(bp.kit);
  const innerWallColor = shade(bp.wallColor, 0.12);
  const dressed = isDressed(bp);
  const shows = opensWall(bp, stair);

  for (let lv = 0; lv < bp.storeys; lv++) {
    const y0 = PLINTH_H + lv * fH;
    const floorLayer: NonNullable<PropPart['houseLayer']> = { level: lv, role: lv === 0 ? 'base' : 'floor' };
    const wallLayer: NonNullable<PropPart['houseLayer']> = { level: lv, role: 'wall', ext: true };
    const innerLayer: NonNullable<PropPart['houseLayer']> = { level: lv, role: 'wall', ext: false };

    // Continuous floor slab per storey (cut a real stairwell hole on upper storeys).
    const slabH = lv === 0 ? 0.08 : 0.1;
    const slabColor = lv === 0 ? floorTone : shade(floorTone, 0.06);
    if (lv > 0 && lv <= maxStairLv && stair) {
      const rects = splitSlabAroundHole(-(w - 0.08) / 2, (w - 0.08) / 2, -(d - 0.08) / 2, (d - 0.08) / 2, stair.well);
      for (const r of rects) {
        const sBox = box((r.minX + r.maxX) / 2, y0 - slabH, (r.minZ + r.maxZ) / 2, r.maxX - r.minX, slabH, r.maxZ - r.minZ, slabColor);
        sBox.houseLayer = floorLayer;
        parts.push(sBox);
      }
      // Clean guardrail on east edge of stairwell opening; south edge closed only on topmost landing (open below upper flights).
      const railH = 0.85;
      const eastRail = box(
        stair.well.maxX + 0.03,
        y0,
        (stair.well.minZ + stair.well.maxZ) / 2,
        0.06,
        railH,
        stair.well.maxZ - stair.well.minZ,
        bp.trimColor,
      );
      eastRail.houseLayer = innerLayer;
      parts.push(eastRail);
      if (lv === maxStairLv) {
        const southRail = box(
          (stair.well.minX + stair.well.maxX) / 2,
          y0,
          stair.well.maxZ + 0.03,
          stair.well.maxX - stair.well.minX + 0.06,
          railH,
          0.06,
          bp.trimColor,
        );
        southRail.houseLayer = innerLayer;
        parts.push(southRail);
      }
    } else {
      const slab = box(0, y0 - slabH, 0, w - 0.08, slabH, d - 0.08, slabColor);
      slab.houseLayer = floorLayer;
      parts.push(slab);
    }

    // 4 exterior walls split around real openings (skip west-wall windows overlapping the stair flight,
    // and avoid opposite rear ground-floor windows on shallow buildings so street sightlines hit warm interior walls).
    const openingsOn = (s: 'n' | 's' | 'e' | 'w') => [...bp.doors, ...bp.windows].filter((o) => o.storey === lv && o.side === s && shows(o));
    const look = wallLook(bp, lv);
    const trim = dressed ? frameColour(bp) : bp.trimColor;
    for (const [s, span, at] of [
      ['s', w, d / 2 - WALL_T / 2],
      ['n', w, -d / 2 + WALL_T / 2],
      ['e', d, w / 2 - WALL_T / 2],
      ['w', d, -w / 2 + WALL_T / 2],
    ] as const)
      parts.push(...buildSplitWall(s, span, at, y0, fH, look, trim, bp.stylePack.glowColor, openingsOn(s), lv, wallLayer, dressed));
    if (bp.kit === 'modern')
      // Closes the corner where two walls meet, also when the house is cut open.
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const post = box(sx * (w / 2 - 0.12), y0, sz * (d / 2 - 0.12), 0.26, fH, 0.26, look.colour);
          if (look.finish) post.finish = look.finish;
          post.houseLayer = wallLayer;
          parts.push(post);
        }
    // Warm interior wall lining on north/east/west solid backing so exterior windows look into bright cozy rooms.
    const linerC = interiorWallToneForKit(bp.kit);
    if (lv === 0 && d <= 8.5 && !bp.doors.some((o) => o.storey === 0 && o.side === 'n')) {
      const nLiner = box(0, y0, -d / 2 + WALL_T + 0.015, w - WALL_T * 2, fH - 0.08, 0.03, linerC);
      nLiner.houseLayer = wallLayer;
      parts.push(nLiner);
    }

    // Era-matched exterior trim (tagged facadeOnly so cutaway hides front-wall trim cleanly).
    const extTrim = (p: PropPart) => {
      p.houseLayer = { ...wallLayer, facadeOnly: true };
      parts.push(p);
    };
    const addBand = (y: number, bh: number, out: number, c: string) => {
      for (const side of [1, -1]) {
        const p = box(0, y, side * (d / 2 + out / 2), w + out * 2, bh, out, c);
        p.houseLayer = { ...wallLayer, facadeOnly: true };
        parts.push(p);
      }
      for (const side of [1, -1]) {
        const p = box(side * (w / 2 + out / 2), y, 0, out, bh, d, c);
        p.houseLayer = { ...wallLayer, facadeOnly: true };
        parts.push(p);
      }
    };
    if (bp.kit === 'sci-fi' || bp.kit === 'station') {
      if (lv > 0) addBand(y0 - 0.06, 0.1, 0.04, bp.trimColor);
      addBand(y0 + fH - 0.12, 0.08, 0.05, bp.accentColor);
    } else if (bp.kit === 'primitive') {
      const mudDark = '#7a5837';
      addBand(y0, 0.24, 0.05, mudDark);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) extTrim(box(sx * (w / 2 - 0.08), y0, sz * (d / 2 - 0.08), 0.18, fH, 0.18, '#5a3d24'));
    } else if (bp.kit === 'ruined') {
      const grime = bp.tended ? '#6b726c' : '#57534a';
      addBand(y0 + 0.08, 0.22, 0.05, grime);
      if (bp.tended) {
        extTrim(box(-w * 0.28, y0 + fH - 0.85, d / 2 + 0.07, 1.35, 0.72, 0.06, '#8f9698'));
      } else {
        extTrim({ s: 'leaves', cut: 'small', seed: bp.seed + lv, x: w * 0.36, y: y0 + 0.4, z: d / 2 + 0.1, w: 1.4, h: 1.6, d: 0.34, c: '#5f7f48' });
      }
    } else if (bp.kit === 'lunar' || bp.kit === 'martian') {
      addBand(y0 - 0.06, 0.12, 0.06, bp.trimColor);
      addBand(y0 + fH - 0.14, 0.1, 0.05, bp.accentColor);
    } else if (bp.kit === 'fey' || bp.kit === 'otherworld') {
      addBand(y0 + fH - 0.14, 0.12, 0.06, bp.accentColor);
      for (const sx of [-1, 1]) extTrim(box(sx * (w / 2 + 0.04), y0, d / 2 - 0.2, 0.12, fH, 0.18, bp.trimColor));
    }

    // Interior partition walls between rooms on this storey (leaving a 1.15 m doorway gap and staying clear of stairwell)
    const storeyRooms = bp.rooms.filter((r) => r.storey === lv);
    if (storeyRooms.length > 1) {
      const seenEdges = new Set<string>();
      const pushPartitionZ = (px: number, z0: number, z1: number) => {
        if (z1 - z0 < 0.22) return;
        const p = box(px, y0, (z0 + z1) / 2, INNER_WALL_T, fH - 0.12, z1 - z0, innerWallColor);
        p.houseLayer = { ...innerLayer, axis: 'z' };
        parts.push(p);
      };
      const pushPartitionX = (pz: number, x0: number, x1: number) => {
        if (x1 - x0 < 0.22) return;
        const p = box((x0 + x1) / 2, y0, pz, x1 - x0, fH - 0.12, INNER_WALL_T, innerWallColor);
        p.houseLayer = { ...innerLayer, axis: 'x' };
        parts.push(p);
      };
      const stairClear =
        stair && (lv < maxStairLv || (lv > 0 && lv <= maxStairLv))
          ? {
              minX: stair.well.minX - 0.2,
              maxX: stair.well.maxX + 0.35,
              minZ: stair.topLanding.minZ,
              maxZ: stair.bottomLanding.maxZ,
            }
          : null;
      const partArch = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? bp.architecture : undefined;
      const partDoorGap = partArch ? Math.max(0.92, partArch.doorWidthM + 0.24) : 1.3;
      const pushPartitionFrameZ = (px: number, zA1: number, zB0: number) => {
        const frameH = Math.min(partArch ? partArch.doorHeightM : 2.08, fH - 0.22);
        const frameC = shade(bp.trimColor, -0.14);
        const jambA = box(px, y0, zA1 + 0.03, INNER_WALL_T + 0.04, frameH, 0.06, frameC);
        const jambB = box(px, y0, zB0 - 0.03, INNER_WALL_T + 0.04, frameH, 0.06, frameC);
        const lintel = box(px, y0 + frameH, (zA1 + zB0) / 2, INNER_WALL_T + 0.04, 0.07, Math.max(0.2, zB0 - zA1), frameC);
        jambA.houseLayer = { ...innerLayer, axis: 'z' };
        jambB.houseLayer = { ...innerLayer, axis: 'z' };
        lintel.houseLayer = { ...innerLayer, axis: 'z', lintel: true };
        parts.push(jambA, jambB, lintel);
      };
      const pushPartitionFrameX = (pz: number, xA1: number, xB0: number) => {
        const frameH = Math.min(partArch ? partArch.doorHeightM : 2.08, fH - 0.22);
        const frameC = shade(bp.trimColor, -0.14);
        const jambA = box(xA1 + 0.03, y0, pz, 0.06, frameH, INNER_WALL_T + 0.04, frameC);
        const jambB = box(xB0 - 0.03, y0, pz, 0.06, frameH, INNER_WALL_T + 0.04, frameC);
        const lintel = box((xA1 + xB0) / 2, y0 + frameH, pz, Math.max(0.2, xB0 - xA1), 0.07, INNER_WALL_T + 0.04, frameC);
        jambA.houseLayer = { ...innerLayer, axis: 'x' };
        jambB.houseLayer = { ...innerLayer, axis: 'x' };
        lintel.houseLayer = { ...innerLayer, axis: 'x', lintel: true };
        parts.push(jambA, jambB, lintel);
      };
      const trimForExtDoors = (xRight: number, z0: number, z1: number): [number, number] => {
        if (lv !== 0) return [z0, z1];
        let a = z0;
        let b = z1;
        for (const op of bp.doors) {
          if (op.storey !== 0) continue;
          const clr = Math.max(0.9, op.w / 2 + 0.36);
          if (Math.abs(xRight - op.offset) >= clr) continue;
          if (op.side === 's' && b > d / 2 - WALL_T - 1.15) b = Math.min(b, d / 2 - WALL_T - 1.15);
          if (op.side === 'n' && a < -d / 2 + WALL_T + 1.15) a = Math.max(a, -d / 2 + WALL_T + 1.15);
        }
        return [a, b];
      };
      for (const rm of storeyRooms) {
        const xRight = rm.rect.x + rm.rect.w / 2;
        const zBack = rm.rect.z - rm.rect.d / 2;
        if (xRight < w / 2 - 0.55) {
          const ek = `v:${xRight.toFixed(1)}:${rm.rect.z.toFixed(1)}`;
          if (!seenEdges.has(ek)) {
            seenEdges.add(ek);
            const segLen = Math.max(0.2, (rm.rect.d - partDoorGap) / 2);
            const zA0 = rm.rect.z - rm.rect.d / 2;
            const zA1 = zA0 + segLen;
            const zB1 = rm.rect.z + rm.rect.d / 2;
            const zB0 = zB1 - segLen;
            if (stairClear && xRight >= stairClear.minX && xRight <= stairClear.maxX) {
              const [a0, a1] = trimForExtDoors(xRight, zA0, Math.min(zA1, stairClear.minZ));
              const [b0, b1] = trimForExtDoors(xRight, Math.max(zB0, stairClear.maxZ), zB1);
              pushPartitionZ(xRight, a0, a1);
              pushPartitionZ(xRight, b0, b1);
            } else {
              const [a0, a1] = trimForExtDoors(xRight, zA0, zA1);
              const [b0, b1] = trimForExtDoors(xRight, zB0, zB1);
              pushPartitionZ(xRight, a0, a1);
              pushPartitionZ(xRight, b0, b1);
              if (zB0 - zA1 >= 0.7) pushPartitionFrameZ(xRight, zA1, zB0);
            }
          }
        }
        if (zBack > -d / 2 + 0.55) {
          const ek = `h:${zBack.toFixed(1)}:${rm.rect.x.toFixed(1)}`;
          if (!seenEdges.has(ek)) {
            seenEdges.add(ek);
            const segLen = Math.max(0.2, (rm.rect.w - partDoorGap) / 2);
            const xA0 = rm.rect.x - rm.rect.w / 2;
            const xA1 = xA0 + segLen;
            const xB1 = rm.rect.x + rm.rect.w / 2;
            const xB0 = xB1 - segLen;
            if (stairClear && zBack >= stairClear.minZ && zBack <= stairClear.maxZ) {
              pushPartitionX(zBack, Math.max(xA0, stairClear.maxX), xA1);
              pushPartitionX(zBack, Math.max(xB0, stairClear.maxX), xB1);
            } else {
              pushPartitionX(zBack, xA0, xA1);
              pushPartitionX(zBack, xB0, xB1);
              if (xB0 - xA1 >= 0.7) pushPartitionFrameX(zBack, xA1, xB0);
            }
          }
        }
      }
    }

    // Internal wooden stair flight connecting multi-storey buildings (10 clean treads aligned to stairwell opening)
    if (lv < maxStairLv && stair) {
      const stairArch = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? bp.architecture : undefined;
      for (const p of flightParts(stair.cx, y0, stair.startZ, stair.run, stair.w, fH, bp.kit, stairArch?.stairRiserM, stairArch?.needsRamp)) {
        p.houseLayer = { level: lv, role: 'stair' };
        parts.push(p);
      }
    }
  }

  // What is on the front hides with the front wall.
  const onFront: NonNullable<PropPart['houseLayer']> = { level: 0, role: 'wall', ext: true, facadeOnly: true };
  if (dressed) parts.push(...frontParts(bp, 'near', shows), ...landmarkParts(bp, 'near'));
  if (named) parts.push(...tag(dressed ? nameBoard(bp) : plainBoard(bp), onFront));
  if (bp.hasAwning) parts.push(...tag(awningParts(bp), onFront));

  // Roof layer (always tagged `role: 'roof'` so `splitHouseCut` lifts it cleanly when player enters/occludes)
  const roofY = PLINTH_H + bp.storeys * fH;
  const roofLayer: NonNullable<PropPart['houseLayer']> = { level: bp.storeys, role: 'roof' };
  const addRoof = (...ps: PropPart[]) => parts.push(...tag(ps, roofLayer));
  // Interior ceiling soffit prevents upward exterior window views from exposing empty sky.
  addRoof(box(0, roofY - 0.08, 0, w - WALL_T, 0.08, d - WALL_T, bp.kit === 'sci-fi' || bp.kit === 'station' ? '#c9d3dc' : '#f2eadc'));
  if (dressed) {
    addRoof(...roofParts(bp, 'near', midWindowTone(bp)));
    if (bp.hasSmokestack) addRoof(cyl(w * 0.34, roofY, -d * 0.24, 0.72, 4.6, bp.trimColor, 0.72));
    return turnParts(parts, bp.front === 'north' ? 2 : 0);
  }
  const roofScale = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? Math.max(0.72, Math.min(1.45, fH / bp.stylePack.storeyH)) : 1;
  if (bp.roof === 'conical') {
    addRoof(cyl(0, roofY, 0, Math.min(w, d) * 1.08, 2.2 * roofScale, bp.roofColor, 0.08));
  } else if (bp.roof === 'dome') {
    addRoof(box(0, roofY, 0, w + 0.16, 0.28, d + 0.16, bp.trimColor));
    addRoof(cyl(0, roofY + 0.28, 0, Math.min(w, d) * 0.72, 1.9 * roofScale, bp.roofColor, 0.34));
  } else if (bp.roof === 'spire') {
    addRoof(box(0, roofY, 0, w + 0.18, 0.72 * roofScale, d + 0.18, bp.roofColor));
    addRoof(cyl(0, roofY + 0.72 * roofScale, 0, 0.62, 2.8 * roofScale, bp.accentColor, 0.16, true));
  } else if (bp.roof === 'sawtooth') {
    addRoof(box(0, roofY, 0, w + 0.24, 0.28, d + 0.24, bp.trimColor));
    const bays = Math.max(2, Math.round(w / 3.4));
    for (let i = 0; i < bays; i++) {
      const rx = -w / 2 + ((i + 0.5) * w) / bays;
      addRoof({ s: 'gable', x: rx, y: roofY + 0.28, z: 0, w: w / bays - 0.12, h: 1.35 * roofScale, d: d - 0.2, c: bp.roofColor, across: true });
    }
  } else if (bp.roof === 'gable') {
    addRoof({ s: 'gable', x: 0, y: roofY, z: 0, w: w + 0.5, h: Math.min(2.8, d * 0.32) * roofScale, d: d + 0.7, c: bp.roofColor });
  } else if (bp.roof === 'green') {
    addRoof(box(0, roofY, 0, w + 0.2, 0.22, d + 0.2, bp.roofColor));
    addRoof(box(-w * 0.2, roofY + 0.28, 0, 1.9, 0.08, 1.2, '#1e3a5f'));
    addRoof(box(w * 0.2, roofY + 0.28, 0, 1.9, 0.08, 1.2, '#1e3a5f'));
  } else {
    addRoof(box(0, roofY, 0, w + 0.22, 0.26, d + 0.22, bp.trimColor));
    addRoof(box(0, roofY + 0.26, 0, w - 0.1, 0.06, d - 0.1, bp.roofColor));
    if (bp.kit === 'modern') {
      addRoof(box(-w * 0.24, roofY + 0.32, -d * 0.16, 1.4, 0.85, 1.1, '#9aa5ad'));
    }
  }
  if (bp.hasChimney) {
    addRoof(box(w * 0.3, roofY + 0.3, -d * 0.16, 0.75, 2.2, 0.75, shade(bp.wallColor, -0.3)));
  }
  if (bp.hasSmokestack) {
    addRoof(cyl(w * 0.34, roofY, -d * 0.24, 0.72, 4.6, bp.trimColor, 0.72));
  }

  return turnParts(parts, bp.front === 'north' ? 2 : 0);
}

export interface ModularDoorSpec {
  key: string;
  buildingId: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  side: 'n' | 's' | 'e' | 'w';
  hingeX: number;
  hingeZ: number;
  closedYaw: number;
  openYaw: number;
  era: PropEra;
  accent: string;
  trim: string;
  storey?: number;
  interior?: boolean;
  /** From a room into a yard: it hangs in an outer wall, and goes with it when that is cut away. */
  outer?: true;
}

function roomTemplateFor(roomKind: string): RoomTemplateKind {
  const k = roomKind.toLowerCase();
  if (
    k === 'office' ||
    k === 'clinic' ||
    k === 'medbay' ||
    k === 'study' ||
    k === 'library' ||
    k === 'cafe' ||
    k === 'bar' ||
    k === 'kitchen' ||
    k === 'bedroom' ||
    k === 'bathroom' ||
    k === 'store' ||
    k === 'hall' ||
    k === 'living'
  ) {
    return k as RoomTemplateKind;
  }
  return 'living';
}

function specsForBlueprintRoom(rm: BlueprintRoom, bp: BuildingBlueprint): FurnSpec[] {
  const k = rm.kind.toLowerCase();
  const era = propEraForKit(bp.kit);
  if (rm.purposeTags.includes('depot') || rm.purposeTags.includes('transit')) {
    if (k === 'office' || rm.purposeTags.includes('tickets')) {
      return [
        { id: 'ticket-desk', shape: 'desk', w: 1.25, d: 0.65, preferWalls: ['back', 'right'] },
        { id: 'records', shape: 'bookcase', w: 1.0, d: 0.42, preferWalls: ['left', 'back'] },
      ];
    }
    return [
      { id: 'bench-a', shape: 'bench', w: 1.8, d: 0.55, preferWalls: ['left', 'back'] },
      { id: 'bench-b', shape: 'bench', w: 1.8, d: 0.55, preferWalls: ['right', 'back'] },
      { id: 'clock', shape: 'clock', w: 0.36, d: 0.08, preferWalls: ['back'] },
    ];
  }
  if (bp.category === 'industry') {
    if (k === 'workshop' || rm.purposeTags.includes('industry')) {
      return [
        { id: 'rack-1', shape: 'pallet-rack', w: 2.0, d: 0.75, preferWalls: ['back', 'left'] },
        { id: 'bench-1', shape: 'machine-bench', w: 1.8, d: 0.85, preferWalls: ['right', 'back'] },
        { id: 'crates-1', shape: 'crates', w: 0.9, d: 0.7, preferWalls: ['left', 'front'] },
      ];
    }
    if (k === 'office') {
      return [
        { id: 'desk', shape: 'desk', w: 1.25, d: 0.65, preferWalls: ['back', 'right'] },
        { id: 'shelf', shape: 'bookcase', w: 1.0, d: 0.42, preferWalls: ['left', 'back'] },
      ];
    }
    return [
      { id: 'sofa', shape: 'sofa', w: 1.65, d: 0.78, preferWalls: ['back', 'left'] },
      { id: 'table', shape: 'coffee-table', w: 0.9, d: 0.55, preferWalls: ['right', 'front'] },
    ];
  }
  if (bp.category === 'workshop') {
    if (k === 'workshop') {
      return [
        { id: 'service-lift', shape: 'service-lift', w: 2.0, d: 1.35, preferWalls: ['back', 'left'] },
        { id: 'bench', shape: 'machine-bench', w: 1.85, d: 0.85, preferWalls: ['back', 'right'] },
        { id: 'tool-cab', shape: 'tool-cabinet', w: 1.15, d: 0.56, preferWalls: ['left', 'right'] },
        { id: 'tire-rack', shape: 'tire-rack', w: 1.5, d: 0.58, preferWalls: ['right', 'left'] },
        { id: 'crates', shape: 'crates', w: 0.85, d: 0.65, preferWalls: ['left', 'right'] },
      ];
    }
    return [
      { id: 'desk', shape: 'desk', w: 1.2, d: 0.64, preferWalls: ['back', 'right'] },
      { id: 'shelf', shape: 'bookcase', w: 0.95, d: 0.4, preferWalls: ['left', 'back'] },
      { id: 'crates', shape: 'crates', w: 0.85, d: 0.6, preferWalls: ['right', 'left'] },
    ];
  }
  if (k === 'laundry' || bp.placeKind.toLowerCase() === 'laundrette') {
    const sameStorey = bp.rooms.filter((r) => r.storey === rm.storey);
    const isDryerRoom = /dryer|fold/i.test(rm.name) || /dryer|fold/i.test(rm.id) || (sameStorey.length > 1 && sameStorey.indexOf(rm) > 0);
    if (isDryerRoom) {
      return [
        { id: 'dryer-1', shape: 'dryer', w: 0.82, d: 0.72, preferWalls: ['back', 'right'] },
        { id: 'dryer-2', shape: 'dryer', w: 0.82, d: 0.72, preferWalls: ['back', 'right'] },
        { id: 'folding-1', shape: 'folding-table', w: 1.35, d: 0.76, preferWalls: ['left', 'right'] },
        { id: 'folding-2', shape: 'folding-table', w: 1.25, d: 0.72, preferWalls: ['right', 'front'] },
        { id: 'bench', shape: 'bench', w: 1.35, d: 0.48, preferWalls: ['front', 'left'] },
      ];
    }
    return [
      // As many as fit side by side.
      ...Array.from({ length: Math.max(3, Math.min(6, Math.floor(rm.rect.w / 1.1))) }, (_, i) => ({
        id: `washer-${i + 1}`,
        shape: 'washer' as const,
        w: 0.78,
        d: 0.72,
        preferWalls: ['back', i ? 'right' : 'left'] as const,
      })),
      { id: 'detergent-shelf', shape: 'detergent-shelf', w: 1.15, d: 0.44, preferWalls: ['right', 'left'] },
      { id: 'waiting-bench', shape: 'bench', w: 1.45, d: 0.48, preferWalls: ['front', 'left'] },
    ];
  }
  if (k === 'clinic' || k === 'clinic-exam' || k === 'medbay' || bp.placeKind.toLowerCase() === 'pharmacy') {
    if (k === 'clinic-exam' || /treat|exam/i.test(rm.name)) {
      return [
        { id: 'exam-bed', shape: 'bed', w: 1.0, d: 1.85, preferWalls: ['back', 'left'] },
        { id: 'desk', shape: 'desk', w: 1.1, d: 0.58, preferWalls: ['right', 'back'] },
        { id: 'sink', shape: 'sink', w: 0.74, d: 0.54, preferWalls: ['left', 'right'] },
        { id: 'cabinet', shape: 'bookcase', w: 0.95, d: 0.4, preferWalls: ['right', 'front'] },
      ];
    }
    return [
      {
        id: 'counter',
        shape: 'shop-counter',
        w: 1.55,
        d: 0.62,
        preferWalls: ['back'],
        station: { label: 'Reception', kind: 'shop', furnitureType: 'counter', posture: 'stand' },
      },
      { id: 'apothecary', shape: 'bookcase', w: 1.1, d: 0.42, preferWalls: ['left', 'back'] },
      { id: 'waiting-bench', shape: 'bench', w: 1.4, d: 0.48, preferWalls: ['right', 'front'] },
      { id: 'plant', shape: 'plant', w: 0.48, d: 0.48, preferWalls: ['left', 'front'] },
    ];
  }
  if (k === 'gym' || k === 'dojo') {
    if (k === 'dojo') {
      return [
        { id: 'weapon-rack', shape: 'bookcase', w: 1.1, d: 0.42, preferWalls: ['back'] },
        { id: 'weights', shape: 'weights', w: 1.15, d: 0.52, preferWalls: ['left', 'right'] },
        { id: 'bench', shape: 'bench', w: 1.3, d: 0.48, preferWalls: ['right', 'front'] },
      ];
    }
    return [
      { id: 'treadmill-1', shape: 'treadmill', w: 0.85, d: 1.55, preferWalls: ['back', 'left'] },
      { id: 'treadmill-2', shape: 'treadmill', w: 0.85, d: 1.55, preferWalls: ['back', 'right'] },
      { id: 'weights', shape: 'weights', w: 1.35, d: 0.58, preferWalls: ['left', 'right'] },
      { id: 'bench', shape: 'bench', w: 1.3, d: 0.48, preferWalls: ['right', 'front'] },
    ];
  }
  if (bp.category === 'infill' && k === 'living') {
    return [
      ...(bp.storeys === 1
        ? [
            {
              id: 'bed',
              shape: 'bed' as const,
              w: 1.35,
              d: 1.75,
              preferWalls: ['back', 'left'] as const,
              station: { label: 'Sleep / Rest', kind: 'sleep' as const, furnitureType: 'bed' as const, posture: 'lie' as const },
            },
          ]
        : []),
      { id: 'sofa', shape: 'sofa', w: 1.5, d: 0.76, preferWalls: ['back', 'left'] },
      { id: 'coffee-table', shape: 'coffee-table', w: 0.85, d: 0.5, preferWalls: ['right', 'front'] },
      { id: 'bookcase', shape: 'bookcase', w: 0.95, d: 0.4, preferWalls: ['left', 'right'] },
      { id: 'lamp', shape: 'floor-lamp', w: 0.42, d: 0.42, preferWalls: ['back', 'right'] },
      { id: 'plant', shape: 'plant', w: 0.48, d: 0.48, preferWalls: ['front', 'right'] },
    ];
  }
  if (bp.category === 'barn') {
    if (k === 'stable') {
      return [
        { id: 'stall-a', shape: 'crates', w: 1.35, d: 0.95, preferWalls: ['back', 'left'] },
        { id: 'stall-b', shape: 'crates', w: 1.35, d: 0.95, preferWalls: ['right', 'back'] },
      ];
    }
    return [{ id: 'tack', shape: 'table', w: 1.25, d: 0.65, preferWalls: ['back', 'left'] }];
  }
  if (bp.category === 'courthouse') {
    if (k === 'hall') {
      return [
        { id: 'judge-bench', shape: 'court-bench', w: 2.2, d: 0.85, preferWalls: ['back'] },
        { id: 'pew-1', shape: 'table', w: 1.4, d: 0.6, preferWalls: ['left', 'right'] },
      ];
    }
    if (k === 'cellar' || rm.purposeTags.includes('cells')) {
      return [{ id: 'cell-1', shape: 'cell-bars', w: 1.7, d: 0.55, preferWalls: ['back', 'right'] }];
    }
    return [
      { id: 'desk', shape: 'desk', w: 1.25, d: 0.65, preferWalls: ['back', 'left'] },
      { id: 'records', shape: 'bookcase', w: 1.05, d: 0.42, preferWalls: ['right', 'back'] },
    ];
  }
  if (bp.category === 'sanitation') {
    if (k === 'workshop') {
      return [
        { id: 'pump-1', shape: 'pump-unit', w: 1.45, d: 1.05, preferWalls: ['back', 'left'] },
        { id: 'crates', shape: 'crates', w: 0.8, d: 0.6, preferWalls: ['right', 'back'] },
      ];
    }
    return [{ id: 'desk', shape: 'desk', w: 1.1, d: 0.6, preferWalls: ['back', 'right'] }];
  }
  // Standard homes, infill, venues, civic halls (richly furnished through RoomSlotSolver; era-adapted via era-props.ts)
  if (k === 'bedroom' || k === 'suite') {
    return [
      {
        id: 'bed',
        shape: 'bed',
        w: 1.5,
        d: 1.9,
        preferWalls: ['back', 'left'],
        station: { label: 'Sleep / Rest', kind: 'sleep', furnitureType: 'bed', posture: 'lie' },
      },
      { id: 'nightstand', shape: 'nightstand', w: 0.48, d: 0.42, preferWalls: ['back', 'left'] },
      { id: 'wardrobe', shape: 'wardrobe', w: 1.05, d: 0.52, preferWalls: ['right', 'left'] },
      {
        id: 'desk',
        shape: 'desk',
        w: 1.1,
        d: 0.58,
        preferWalls: ['right', 'front'],
        station: { label: 'Desk', kind: 'course', furnitureType: 'desk', posture: 'sit' },
      },
      { id: 'plant', shape: 'plant', w: 0.5, d: 0.5, preferWalls: ['front', 'left'] },
    ];
  }
  if (k === 'kitchen') {
    return [
      {
        id: 'stove',
        shape: 'stove',
        w: 0.84,
        d: 0.64,
        preferWalls: ['back'],
        station: { label: 'Stove', kind: 'cooking', furnitureType: 'stove', posture: 'stand' },
      },
      {
        id: 'sink',
        shape: 'sink',
        w: 0.8,
        d: 0.6,
        preferWalls: ['back', 'left'],
        station: { label: 'Sink', kind: 'dishwash', furnitureType: 'sink', posture: 'stand' },
      },
      { id: 'fridge', shape: 'fridge', w: 0.78, d: 0.68, preferWalls: ['right', 'back'] },
      { id: 'unit', shape: 'kitchen-unit', w: 1.15, d: 0.62, preferWalls: ['left', 'right'] },
      { id: 'dining-table', shape: 'table', w: 1.2, d: 0.78, preferWalls: ['right', 'front'] },
    ];
  }
  if (k === 'bathroom' || k === 'spa') {
    return [
      {
        id: 'bath',
        shape: era === 'modern' || era === 'scifi' ? 'shower' : 'bath',
        w: 1.05,
        d: 0.78,
        preferWalls: ['back', 'left'],
        station: { label: 'Shower / Wash up', kind: 'wash', furnitureType: 'sink', posture: 'stand' },
      },
      {
        id: 'sink',
        shape: 'sink',
        w: 0.72,
        d: 0.52,
        preferWalls: ['right', 'left'],
        station: { label: 'Bathroom Sink', kind: 'grooming', furnitureType: 'sink', posture: 'stand' },
      },
      {
        id: 'toilet',
        shape: 'toilet',
        w: 0.56,
        d: 0.66,
        preferWalls: ['right', 'back'],
        station: { label: 'Use Toilet', kind: 'toilet', furnitureType: 'sink', posture: 'sit' },
      },
    ];
  }
  if (k === 'cafe' || k === 'bar' || k === 'cabaret' || k === 'lounge') {
    return [
      {
        id: 'counter',
        shape: k === 'cafe' ? 'cafe-counter' : 'bar-counter',
        w: 1.9,
        d: 0.72,
        preferWalls: ['back'],
        station: { label: 'Counter', kind: 'shop', furnitureType: 'counter', posture: 'stand' },
      },
      { id: 'table-1', shape: 'table', w: 1.05, d: 0.72, preferWalls: ['left', 'front'] },
      { id: 'table-2', shape: 'table', w: 1.05, d: 0.72, preferWalls: ['right', 'front'] },
      { id: 'bookcase', shape: 'bookcase', w: 1.05, d: 0.42, preferWalls: ['left', 'back'] },
      { id: 'plant', shape: 'plant', w: 0.5, d: 0.5, preferWalls: ['right', 'left'] },
    ];
  }
  if (k === 'clinic' || k === 'medbay') {
    return [
      {
        id: 'desk',
        shape: 'desk',
        w: 1.15,
        d: 0.6,
        preferWalls: ['back'],
        station: { label: 'Desk', kind: 'course', furnitureType: 'desk', posture: 'sit' },
      },
      { id: 'shelf', shape: 'bookcase', w: 0.95, d: 0.42, preferWalls: ['right', 'left'] },
      { id: 'plant', shape: 'plant', w: 0.5, d: 0.5, preferWalls: ['left', 'front'] },
    ];
  }
  if (k === 'library' || k === 'study') {
    return [
      {
        id: 'bookcase',
        shape: 'bookcase',
        w: 1.2,
        d: 0.44,
        preferWalls: ['back', 'left'],
        station: { label: 'Books', kind: 'course', furnitureType: 'desk', posture: 'stand' },
      },
      {
        id: 'desk',
        shape: 'desk',
        w: 1.15,
        d: 0.62,
        preferWalls: ['right', 'back'],
        station: { label: 'Desk', kind: 'course', furnitureType: 'desk', posture: 'sit' },
      },
      { id: 'armchair', shape: 'armchair', w: 0.85, d: 0.82, preferWalls: ['left', 'front'] },
      { id: 'lamp', shape: 'floor-lamp', w: 0.42, d: 0.42, preferWalls: ['back', 'right'] },
    ];
  }
  if (k === 'office' || k === 'store' || k === 'hall' || k === 'sanctum') {
    return [
      {
        id: k === 'store' ? 'counter' : 'desk',
        shape: k === 'store' ? 'shop-counter' : 'desk',
        w: k === 'store' ? 1.6 : 1.25,
        d: 0.65,
        preferWalls: ['back', 'right'],
        station:
          k === 'store'
            ? { label: 'Counter', kind: 'shop', furnitureType: 'counter', posture: 'stand' }
            : { label: 'Desk', kind: 'course', furnitureType: 'desk', posture: 'sit' },
      },
      { id: 'shelf', shape: 'bookcase', w: 1.05, d: 0.42, preferWalls: ['left', 'back'] },
      { id: 'table', shape: 'table', w: 1.15, d: 0.72, preferWalls: ['right', 'front'] },
      { id: 'plant', shape: 'plant', w: 0.5, d: 0.5, preferWalls: ['left', 'front'] },
    ];
  }
  if (k === 'workshop') {
    return [
      { id: 'bench', shape: 'table', w: 1.3, d: 0.7, preferWalls: ['back', 'left'] },
      { id: 'crates', shape: 'crates', w: 0.8, d: 0.6, preferWalls: ['right', 'left'] },
    ];
  }
  return [
    { id: 'sofa', shape: 'sofa', w: 1.75, d: 0.82, preferWalls: ['back', 'left'] },
    { id: 'table', shape: 'table', w: 0.92, d: 0.88, preferWalls: ['right', 'front'] },
    { id: 'coffee-table', shape: 'coffee-table', w: 0.95, d: 0.56, preferWalls: ['front', 'right'] },
    { id: 'tv', shape: 'tv', w: 1.15, d: 0.44, preferWalls: ['front', 'right', 'left'] },
    { id: 'bookcase', shape: 'bookcase', w: 1.1, d: 0.42, preferWalls: ['left', 'back'] },
    { id: 'armchair', shape: 'armchair', w: 0.85, d: 0.82, preferWalls: ['right', 'left'] },
    { id: 'lamp', shape: 'floor-lamp', w: 0.42, d: 0.42, preferWalls: ['back', 'left'] },
    { id: 'plant', shape: 'plant', w: 0.5, d: 0.5, preferWalls: ['right', 'front'] },
  ];
}

const WOODS: Partial<Record<PropEra, [string, string]>> = {
  primitive: ['#7a5433', '#5a3d24'],
  medieval: ['#8a6440', '#5a3d24'],
  arcane: ['#57436b', '#3f304f'],
  scifi: ['#9aa7b4', '#475569'],
};
/** Boarded in on three sides, a gate on the fourth, straw on the floor and hay in the corner. */
function stallParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#94693f', '#5f4128'];
  const out: PropPart[] = [box(0, 0, 0, w - 0.1, 0.05, d - 0.1, '#d8b968')];
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) out.push(box(x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06), 0.12, 1.5, 0.12, dark));
    for (const y of [0.25, 0.62, 0.99]) out.push(box(x * (w / 2 - 0.06), y, 0, 0.05, 0.3, d - 0.24, wood));
  }
  for (const y of [0.35, 0.75, 1.15]) out.push(box(0, y, d / 2 - 0.06, w - 0.24, 0.12, 0.05, wood));
  out.push(box(-w * 0.26, 0.05, -d / 2 + 0.36, w * 0.4, 0.42, 0.5, '#c9a44c'), box(w * 0.26, 0.05, -d / 2 + 0.32, 0.7, 0.4, 0.4, dark));
  out.push(box(w * 0.26, 0.4, -d / 2 + 0.32, 0.6, 0.03, 0.3, '#6f9fb8'));
  return out;
}
/** Boards at knee height, a curtain behind and at both sides. */
function stageParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#a9794a', '#4b3324'];
  const cloth = era === 'scifi' ? '#1e4e6b' : era === 'arcane' ? '#5b2a86' : '#8e2430';
  const out: PropPart[] = [box(0, 0, 0, w, 0.52, d, dark), box(0, 0.52, 0, w, 0.06, d, wood)];
  const folds = Math.max(6, Math.round(w / 0.7));
  for (let i = 0; i < folds; i++)
    out.push(box(-w / 2 + ((i + 0.5) * w) / folds, 0.58, -d / 2 + 0.1 + (i % 2) * 0.06, w / folds, 2.7, 0.08, shade(cloth, i % 2 ? -0.12 : 0)));
  for (const x of [-1, 1]) out.push(box(x * (w / 2 - 0.3), 0.58, d * 0.12, 0.5, 2.7, 0.12, shade(cloth, -0.05)));
  return out;
}
/** A long seat with a back to it. */
function pewParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#8d6238', '#5f4128'];
  const out: PropPart[] = [
    box(0, 0.4, 0.04, w, 0.05, d * 0.74, shade(wood, 0.16)),
    // Darker below and open at the seat, with a light rail on top: rows behind each other stay apart to the eye.
    box(0, 0.52, -d / 2 + 0.05, w, 0.28, 0.04, shade(wood, -0.2)),
    box(0, 0.8, -d / 2 + 0.05, w + 0.02, 0.09, 0.1, shade(wood, 0.24)),
  ];
  for (const x of [-1, 1]) out.push(box(x * (w / 2 - 0.04), 0, 0, 0.07, 0.92, d, dark));
  if (w > 2.6) out.push(box(0, 0, 0.04, 0.07, 0.4, d * 0.7, dark));
  return out;
}

/** A plain table to write at, closed in front, with papers, a book and something to write with. Whoever sits there has it at +z. */
function writingTableParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#8d6238', '#5f4128'];
  const out: PropPart[] = [box(0, 0.72, 0, w, 0.05, d, wood), box(0, 0.16, -d / 2 + 0.06, w - 0.12, 0.54, 0.04, shade(wood, -0.1))];
  for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(box(x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06), 0.08, 0.72, 0.08, dark));
  out.push(
    ...bit('papers.1', box(-w * 0.2, 0.77, 0.03, 0.3, 0.012, 0.22, '#f6f1e2')),
    ...bit('papers.2', box(-w * 0.2 + 0.09, 0.782, 0.06, 0.28, 0.01, 0.2, '#fdfaf0')),
  );
  if (w > 1)
    out.push(
      ...bit('book.1', box(w * 0.24, 0.77, -0.02, 0.24, 0.07, 0.18, '#7a2f35')),
      ...bit('book.2', box(w * 0.24, 0.84, -0.02, 0.22, 0.05, 0.17, '#2f5568')),
    );
  out.push(...bit('jar.1', cyl(w * 0.4, 0.77, -d * 0.24, 0.07, 0.1, dark)));
  return out;
}
/** Bottles, jars and mugs on shelves, behind whoever serves. */
function bottleShelfParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#8d6238', '#5f4128'];
  const glass =
    era === 'medieval' || era === 'primitive'
      ? ['#b06d49', '#9c7a52', '#c9b48a', '#7d5a3c']
      : ['#3f7d5a', '#8a4a2c', '#d9b35a', '#5b7fa8', '#e9e2d2'];
  const out: PropPart[] = [
    box(0, 0, 0, w, 0.86, d, wood),
    box(0, 0.86, 0, w + 0.03, 0.05, d + 0.03, dark),
    box(0, 0.91, -d / 2 + 0.03, w, 1.09, 0.05, shade(wood, -0.18)),
  ];
  for (const x of [-1, 1]) out.push(box(x * (w / 2 - 0.03), 0.91, -0.06, 0.06, 1.09, d - 0.12, dark));
  const n = Math.max(4, Math.round(w / 0.24));
  for (const [row, y] of [0.91, 1.42].entries()) {
    if (row) out.push(box(0, y - 0.04, -0.06, w, 0.04, d - 0.12, dark));
    for (let i = 0; i < n; i++) {
      const h = 0.18 + (((i * 7 + row * 5) % 5) / 5) * 0.16;
      const made = cyl(-w / 2 + ((i + 0.5) * w) / n, y, -0.04, 0.09 + ((i + row) % 3) * 0.02, h, glass[(i * 3 + row) % glass.length]!, 0.7);
      out.push(...bit(`bottle.${row * 100 + i + 1}`, made));
    }
  }
  return out;
}
const WARES = ['#a65f43', '#c7a55a', '#5f7a6b', '#7b5a7a', '#d8cbb0', '#4f6d86'];
/** Boxes, pots and folded cloth in a row. */
const waresOn = (w: number, y: number, z: number, d: number, seed: number): PropPart[] => {
  const n = Math.max(3, Math.round(w / 0.32));
  return Array.from({ length: n }, (_, i) => {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    const c = WARES[(i * 5 + seed) % WARES.length]!;
    const k = (i * 3 + seed) % 3;
    const h = 0.12 + ((i * 7 + seed) % 4) * 0.045;
    const made = k === 0 ? cyl(x, y, z, 0.18, h + 0.05, c, 0.8) : box(x, y, z, (w / n) * (k === 1 ? 0.8 : 0.6), h, Math.min(d, 0.3), c);
    return { ...made, bit: `goods.${seed * 100 + i + 1}` };
  });
};
/** Boards on uprights with a shop's wares on them. */
function wareShelfParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#7d5230', '#4f331f'];
  const out: PropPart[] = [box(0, 0, -d / 2 + 0.03, w, 1.6, 0.05, shade(wood, -0.18))];
  for (const x of [-1, 1]) out.push(box(x * (w / 2 - 0.03), 0, 0, 0.06, 1.66, d, dark));
  for (const [i, y] of [0.12, 0.62, 1.12].entries())
    out.push(box(0, y, 0, w - 0.08, 0.05, d, wood), ...waresOn(w - 0.16, y + 0.05, 0.04, d * 0.7, i));
  return out;
}
/** A table with what is for sale laid out on it. */
function displayTableParts(w: number, d: number, era: PropEra): PropPart[] {
  const [wood, dark] = WOODS[era] ?? ['#a9794a', '#6b4730'];
  const out: PropPart[] = [box(0, 0.74, 0, w, 0.05, d, wood), box(0, 0.2, 0, w - 0.16, 0.04, d - 0.16, wood)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(box(x * (w / 2 - 0.05), 0, z * (d / 2 - 0.05), 0.07, 0.74, 0.07, dark));
  out.push(
    ...waresOn(w - 0.2, 0.79, -d * 0.22, d * 0.4, 1),
    ...waresOn(w - 0.2, 0.79, d * 0.22, d * 0.4, 4),
    ...waresOn(w - 0.4, 0.24, 0, d * 0.5, 2),
  );
  return out;
}
/** Two stones in their tub, the hopper over them and the shaft that turns them. */
function millstoneParts(w: number): PropPart[] {
  return [
    cyl(0, 0, 0, w, 0.5, '#6f4b2f'),
    cyl(0, 0.5, 0, w * 0.86, 0.2, '#a8a294'),
    cyl(0, 0.7, 0, w * 0.82, 0.22, '#8f897c'),
    ...[-1, 1].map((x) => box(x * w * 0.4, 0.5, 0, 0.1, 1, 0.1, '#5a3d24')),
    box(0, 1.42, 0, w * 0.9, 0.1, 0.12, '#5a3d24'),
    box(0, 1.3, 0, w * 0.42, 0.34, w * 0.42, '#94693f'),
    cyl(0, 0.92, 0, 0.12, 1.7, '#5a3d24'),
  ];
}
/** What is written on in front of a class. */
function boardParts(w: number, era: PropEra): PropPart[] {
  const [, dark] = WOODS[era] ?? ['#8d6238', '#5f4128'];
  const face = era === 'scifi' ? '#164e63' : era === 'primitive' ? '#8a7a66' : '#2f4a3e';
  return [
    ...[-1, 1].map((x) => box(x * (w / 2 - 0.1), 0, 0, 0.08, 2, 0.08, dark)),
    box(0, 0.85, 0, w, 1.15, 0.06, dark),
    box(0, 0.91, 0.04, w - 0.12, 1.03, 0.02, face, era === 'scifi'),
    ...[0.32, 0.5, 0.24].map((k, i) => box(-w * 0.12 + (i - 1) * 0.08, 1.7 - i * 0.24, 0.055, w * k, 0.035, 0.01, '#e9ece4')),
    box(0, 0.85, 0.08, w * 0.7, 0.03, 0.08, dark),
  ];
}
/** A canvas floor with a post at each corner and three ropes round it, open where one steps in. */
function ringParts(w: number, d: number, era: PropEra): PropPart[] {
  const [, dark] = WOODS[era] ?? ['#8d6238', '#5f4128'];
  const out: PropPart[] = [box(0, 0, 0, w, 0.05, d, '#7b2d32'), box(0, 0.05, 0, w - 0.2, 0.02, d - 0.2, '#d9d2c2')];
  for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(box(x * (w / 2 - 0.12), 0.05, z * (d / 2 - 0.12), 0.12, 1.3, 0.12, dark));
  for (const y of [0.5, 0.85, 1.2]) {
    out.push(box(0, y, -d / 2 + 0.12, w - 0.36, 0.035, 0.035, '#f0ead8'));
    for (const s of [-1, 1]) out.push(box(s * (w / 2 - 0.12), y, 0, 0.035, 0.035, d - 0.36, '#f0ead8'));
  }
  return out;
}
/** A heavy bag on its stand. */
function punchBagParts(): PropPart[] {
  return [
    box(0, 0, -0.1, 0.76, 0.06, 0.56, '#2c333f'),
    box(0, 0.06, -0.34, 0.09, 2.04, 0.09, '#2c333f'),
    box(0, 2.02, -0.14, 0.08, 0.08, 0.48, '#2c333f'),
    cyl(0, 1.72, 0.06, 0.05, 0.3, '#a7b2bf'),
    cyl(0, 0.62, 0.06, 0.36, 1.1, '#8c2f2b'),
    cyl(0, 1.34, 0.06, 0.37, 0.09, '#e9e2d2'),
  ];
}

function buildCustomWorkProp(
  shape: FurnSpec['shape'],
  w: number,
  d: number,
  bp: BuildingBlueprint,
  roomKind = 'living',
  opts?: { omitDoor?: boolean; omitPillow?: boolean },
): PropPart[] {
  const pal = bp.stylePack;
  const era = propEraForKit(bp.kit);
  if (shape === 'detergent-shelf') {
    const shelfC = era === 'primitive' || era === 'medieval' ? '#6b472a' : era === 'scifi' ? '#475569' : '#d6d3d1';
    const jarA = era === 'modern' ? '#2563eb' : era === 'scifi' ? '#38bdf8' : '#b0895f';
    const jarB = era === 'modern' ? '#f59e0b' : era === 'arcane' ? '#a855f7' : '#8c6b43';
    return [
      // Open shelving frame (thin back panel, side uprights, 3 horizontal shelves)
      box(0, 0, -d / 2 + 0.03, w, 1.48, 0.06, shade(shelfC, -0.08)),
      box(-w / 2 + 0.025, 0, 0, 0.05, 1.48, d, shelfC),
      box(w / 2 - 0.025, 0, 0, 0.05, 1.48, d, shelfC),
      box(0, 0.08, 0, w - 0.04, 0.05, d, shelfC),
      box(0, 0.54, 0, w - 0.04, 0.05, d, shelfC),
      box(0, 1.02, 0, w - 0.04, 0.05, d, shelfC),
      // Detergent bottles resting visibly on shelves
      ...bit('bottle.1', box(-w * 0.25, 0.59, 0.02, 0.2, 0.26, 0.18, jarA)),
      ...bit('bottle.2', box(0.05, 0.59, 0.02, 0.2, 0.22, 0.18, jarB)),
      ...bit('bottle.3', box(w * 0.28, 0.59, 0.02, 0.18, 0.28, 0.18, '#10b981')),
      ...bit('bottle.4', box(-w * 0.2, 1.07, 0.02, 0.22, 0.24, 0.18, '#e5e7eb')),
      ...bit('bottle.5', box(w * 0.18, 1.07, 0.02, 0.22, 0.24, 0.18, jarA)),
    ];
  }
  if (shape === 'folding-table') {
    const topC = era === 'modern' ? '#e5e7eb' : era === 'scifi' ? '#9aa7b4' : '#c8a982';
    const legC = era === 'modern' ? '#475569' : '#5c3c24';
    return [
      box(-w / 2 + 0.08, 0, -d / 2 + 0.08, 0.07, 0.78, 0.07, legC),
      box(w / 2 - 0.08, 0, -d / 2 + 0.08, 0.07, 0.78, 0.07, legC),
      box(-w / 2 + 0.08, 0, d / 2 - 0.08, 0.07, 0.78, 0.07, legC),
      box(w / 2 - 0.08, 0, d / 2 - 0.08, 0.07, 0.78, 0.07, legC),
      box(0, 0.78, 0, w, 0.06, d, topC),
      // Neatly folded linen stacks
      ...bit('linen.1', box(-w * 0.22, 0.84, 0, 0.34, 0.12, 0.28, '#93c5fd')),
      ...bit('linen.2', box(w * 0.18, 0.84, 0.04, 0.36, 0.14, 0.26, '#f8fafc')),
      ...bit('linen.3', box(w * 0.18, 0.98, 0.04, 0.3, 0.09, 0.22, '#fca5a5')),
    ];
  }
  if (shape === 'tool-cabinet') {
    const bodyC = era === 'primitive' || era === 'medieval' ? '#5a3d24' : era === 'industrial' ? '#6b472a' : era === 'scifi' ? '#334155' : '#b91c1c';
    const pullC = era === 'primitive' ? '#b8a07a' : era === 'industrial' ? '#c4943a' : '#d1d5db';
    return [
      box(0, 0, 0, w, 0.96, d, bodyC),
      box(0, 0.96, 0, w + 0.04, 0.05, d + 0.04, '#27272a'),
      box(0, 0.24, d / 2 + 0.015, w - 0.14, 0.04, 0.025, pullC),
      box(0, 0.5, d / 2 + 0.015, w - 0.14, 0.04, 0.025, pullC),
      box(0, 0.76, d / 2 + 0.015, w - 0.14, 0.04, 0.025, pullC),
    ];
  }
  if (shape === 'tire-rack') {
    const rackC = era === 'primitive' || era === 'medieval' ? '#5a3d24' : '#334155';
    const tireC = era === 'primitive' || era === 'medieval' ? '#8c6b43' : '#1f232a';
    const out: PropPart[] = [
      box(-w / 2 + 0.06, 0, 0, 0.09, 1.38, d, rackC),
      box(w / 2 - 0.06, 0, 0, 0.09, 1.38, d, rackC),
      box(0, 0.36, 0, w, 0.06, d * 0.85, rackC),
      box(0, 0.92, 0, w, 0.06, d * 0.85, rackC),
    ];
    for (let i = 0; i < 3; i++) {
      const tx = -w * 0.28 + i * w * 0.28;
      out.push(...bit(`goods.${i + 1}`, cyl(tx, 0.42, 0, 0.36, 0.34, tireC)));
      out.push(...bit(`goods.${i + 4}`, cyl(tx, 0.98, 0, 0.34, 0.32, tireC)));
    }
    return out;
  }
  if (shape === 'service-lift') {
    if (era === 'primitive' || era === 'medieval') {
      return [
        box(-w * 0.34, 0, 0, 0.24, 1.4, 0.24, '#5a3d24'),
        box(w * 0.34, 0, 0, 0.24, 1.4, 0.24, '#5a3d24'),
        box(0, 1.36, 0, w * 0.9, 0.16, 0.26, '#7a5433'),
        box(0, 0, 0, w * 0.6, 0.24, d * 0.65, '#3b3e42'),
      ];
    }
    const postC = era === 'industrial' ? '#b45309' : era === 'arcane' ? '#4f46e5' : era === 'scifi' ? '#0ea5e9' : '#2563eb';
    return [
      box(-w / 2 + 0.14, 0, 0, 0.22, 2.05, 0.24, postC),
      box(w / 2 - 0.14, 0, 0, 0.22, 2.05, 0.24, postC),
      box(-w / 2 + 0.36, 0.18, 0, 0.52, 0.08, d * 0.72, '#334155'),
      box(w / 2 - 0.36, 0.18, 0, 0.52, 0.08, d * 0.72, '#334155'),
      box(0, 0.01, 0, w * 0.5, 0.03, d * 0.52, '#27272a'),
    ];
  }
  if (shape === 'dryer') {
    if (era === 'modern') {
      return [
        box(0, 0, 0, w, 0.92, d, '#e5e7eb'),
        box(0, 0.84, -d * 0.28, w - 0.04, 0.14, 0.14, '#cbd5e1'),
        cyl(0, 0.42, d / 2 - 0.02, Math.min(w, d) * 0.56, 0.06, '#334155'),
        cyl(0, 0.42, d / 2 + 0.01, Math.min(w, d) * 0.44, 0.04, '#fde68a', 1, true),
      ];
    }
    return buildProp('dryer', w, d, propColorsFor(roomTemplateFor(roomKind), bp.kit === 'modern' ? undefined : bp.kit), hashText(`${bp.id}:dryer`));
  }
  if (shape === 'washer' && era === 'modern') {
    return [
      box(0, 0, 0, w, 0.9, d, '#f1f5f9'),
      box(0, 0.82, -d * 0.28, w - 0.04, 0.12, 0.14, '#94a3b8'),
      box(-w * 0.24, 0.86, -d * 0.22, 0.18, 0.05, 0.06, '#3b82f6'),
      cyl(0, 0.4, d / 2 - 0.02, Math.min(w, d) * 0.56, 0.06, '#334155'),
      cyl(0, 0.4, d / 2 + 0.01, Math.min(w, d) * 0.44, 0.04, '#7dd3fc', 1, true),
    ];
  }
  if (shape === 'pallet-rack') {
    if (era === 'primitive' || era === 'medieval' || era === 'industrial') {
      return [
        box(-w / 2 + 0.08, 0, 0, 0.14, 1.8, d, '#5a3d24'),
        box(w / 2 - 0.08, 0, 0, 0.14, 1.8, d, '#5a3d24'),
        box(0, 0.45, 0, w, 0.08, d, '#7a5433'),
        box(0, 1.15, 0, w, 0.08, d, '#7a5433'),
        ...bit('box.1', box(-w * 0.22, 0.53, 0, w * 0.36, 0.42, d * 0.72, '#9c7852')),
        ...bit('box.2', box(w * 0.2, 1.23, 0, w * 0.34, 0.38, d * 0.7, '#b0895f')),
      ];
    }
    return palletRackParts(w, d, 0.8);
  }
  if (shape === 'machine-bench') {
    if (era === 'primitive' || era === 'medieval') {
      return [
        box(0, 0, 0, w, 0.84, d, '#5a3d24'),
        box(0, 0.84, 0, w + 0.04, 0.08, d + 0.04, '#7a5433'),
        box(-w * 0.22, 0.92, 0, 0.56, 0.36, 0.32, '#3b3e42'),
        cyl(w * 0.26, 0.92, 0, 0.28, 0.3, '#8c6b43', 0.85),
      ];
    }
    if (era === 'industrial') {
      return [
        box(0, 0, 0, w, 0.86, d, '#3f3b37'),
        box(0, 0.86, 0, w + 0.04, 0.08, d + 0.04, '#6f4b2f'),
        box(-w * 0.26, 0.94, 0, 0.52, 0.38, 0.4, '#52525b'),
        cyl(w * 0.26, 0.94, 0, 0.28, 0.42, '#c4943a', 0.85),
      ];
    }
    return [
      box(0, 0, 0, w, 0.86, d, era === 'modern' ? '#5d6a76' : pal.trimColor),
      box(0, 0.86, 0, w + 0.04, 0.08, d + 0.04, era === 'modern' ? '#a9794a' : shade(pal.trimColor, 0.2)),
      box(-w * 0.26, 0.94, 0, 0.48, 0.36, 0.4, pal.accentColor),
      cyl(w * 0.26, 0.94, 0, 0.28, 0.42, pal.glowColor, 0.85, era === 'arcane' || era === 'scifi'),
    ];
  }
  if (shape === 'court-bench') {
    const [wood, dark] = WOODS[era] ?? ['#7d5230', '#4f331f'];
    const panels = Math.max(2, Math.round(w / 0.85));
    return [
      box(0, 0, 0, w, 0.16, d, shade(dark, -0.15)),
      box(0, 0.16, 0, w - 0.1, 1.02, d - 0.08, wood),
      ...Array.from({ length: panels }, (_, i) =>
        box(((i + 0.5) / panels - 0.5) * (w - 0.2), 0.3, d / 2 - 0.03, (w - 0.2) / panels - 0.16, 0.74, 0.03, shade(wood, -0.14)),
      ),
      box(0, 1.18, 0, w, 0.08, d + 0.06, dark),
      cyl(w * 0.32, 1.26, 0, 0.14, 0.05, dark),
      ...bit('tool.1', box(w * 0.32, 1.31, 0, 0.22, 0.08, 0.08, shade(wood, 0.15))),
    ];
  }
  if (shape === 'judge-seat') {
    // Up on a step, so that whoever sits there looks over the bench.
    const [wood, dark] = WOODS[era] ?? ['#7d5230', '#4f331f'];
    const seat = JUDGE_STEP + 0.42;
    return [
      box(0, 0, 0, w, JUDGE_STEP, d, shade(dark, -0.1)),
      box(0, JUDGE_STEP, 0.02, 0.62, 0.36, Math.min(0.55, d - 0.06), dark),
      box(0, seat - 0.06, 0.02, 0.56, 0.08, Math.min(0.5, d - 0.08), pal.accentColor),
      box(0, seat, -Math.min(0.3, d / 2 - 0.04), 0.66, 0.98, 0.08, wood),
      box(0, seat + 0.12, -Math.min(0.3, d / 2 - 0.04) + 0.045, 0.46, 0.7, 0.02, pal.accentColor),
      ...[-0.31, 0.31].map((x) => box(x, seat, 0.02, 0.07, 0.22, Math.min(0.46, d - 0.1), wood)),
    ];
  }
  if (shape === 'pump-unit') {
    if (era === 'primitive' || era === 'medieval') {
      return [
        cyl(0, 0, 0, Math.min(w, d) * 0.85, 0.72, '#8b8579'),
        cyl(0, 0.72, 0, Math.min(w, d) * 0.65, 0.06, '#5a7f96'),
        box(-w * 0.35, 0.72, 0, 0.1, 1.1, 0.1, '#5a3d24'),
        box(w * 0.35, 0.72, 0, 0.1, 1.1, 0.1, '#5a3d24'),
        box(0, 1.78, 0, w * 0.78, 0.12, 0.14, '#5a3d24'),
      ];
    }
    return [
      box(0, 0, 0, w, 0.2, d, '#475569'),
      cyl(-w * 0.22, 0.2, 0, Math.min(0.68, d * 0.65), 1.35, era === 'industrial' ? '#b86b3e' : pal.accentColor, 0.94),
      cyl(w * 0.26, 0.2, 0, Math.min(0.54, d * 0.55), 0.95, pal.trimColor, 0.92),
      box(0, 1.05, 0, w * 0.55, 0.14, 0.14, era === 'industrial' ? '#c4943a' : '#94a3b8'),
    ];
  }
  if (shape === 'stall') return stallParts(w, d, era);
  if (shape === 'stage') return stageParts(w, d, era);
  if (shape === 'pew') return pewParts(w, d, era);
  if (shape === 'writing-table') return writingTableParts(w, d, era);
  if (shape === 'bottle-shelf') return bottleShelfParts(w, d, era);
  if (shape === 'board') return boardParts(w, era);
  if (shape === 'display-table') return displayTableParts(w, d, era);
  if (shape === 'millstone') return millstoneParts(w);
  if (shape === 'goods-shelf' && era !== 'modern' && era !== 'scifi') return wareShelfParts(w, d, era);
  if (shape === 'punch-bag') return punchBagParts();
  if (shape === 'ring') return ringParts(w, d, era);
  return buildProp(
    shape,
    w,
    d,
    propColorsFor(roomTemplateFor(roomKind), bp.kit === 'modern' ? undefined : bp.kit),
    hashText(`${bp.id}:${shape}`),
    opts,
  );
}

/**
 * Compute hinged world-space door specs for every ground-floor door in a modular building's `BuildingBlueprint`.
 * Closed yaw lies flush along its wall; open yaw swings smoothly inward into the building.
 */
export function modularDoorSpecs(o: { id: string; x: number; y: number; z: number; blueprint?: BuildingBlueprint }): ModularDoorSpec[] {
  const bp = o.blueprint;
  if (!bp) return [];
  // Open canopies, bowls, and drums use wide open portal/archways rather than rectangular swinging leaves.
  if (bp.massing.primaryKind === 'canopy' || bp.massing.primaryKind === 'bowl' || bp.massing.primaryKind === 'drum') {
    return [];
  }
  const { w, d } = bp.footprint;
  const flip = bp.front === 'north';
  const era = propEraForKit(bp.kit);
  const out: ModularDoorSpec[] = [];
  bp.doors.forEach((op, idx) => {
    if (op.storey !== 0) return;
    const dw = Math.max(0.6, Math.min(1.6, op.w));
    const dh = Math.min(op.h, bp.storeyH - 0.16);
    let lx = 0;
    let lz = 0;
    let hx = 0;
    let hz = 0;
    let closedYaw = 0;
    let openYaw = 0;
    if (op.side === 's') {
      lx = op.offset;
      lz = d / 2 - WALL_T / 2;
      hx = op.offset - dw / 2;
      hz = lz;
      closedYaw = 0;
      openYaw = 1.42;
    } else if (op.side === 'n') {
      lx = op.offset;
      lz = -d / 2 + WALL_T / 2;
      hx = op.offset - dw / 2;
      hz = lz;
      closedYaw = 0;
      openYaw = -1.42;
    } else if (op.side === 'e') {
      lx = w / 2 - WALL_T / 2;
      lz = op.offset;
      hx = lx;
      hz = op.offset - dw / 2;
      closedYaw = -Math.PI / 2;
      openYaw = -Math.PI / 2 - 1.42;
    } else {
      lx = -w / 2 + WALL_T / 2;
      lz = op.offset;
      hx = lx;
      hz = op.offset - dw / 2;
      closedYaw = -Math.PI / 2;
      openYaw = -Math.PI / 2 + 1.42;
    }
    const worldSide: 'n' | 's' | 'e' | 'w' = flip ? ({ s: 'n', n: 's', e: 'w', w: 'e' } as const)[op.side] : op.side;
    out.push({
      key: `${o.id}:door:${idx}`,
      buildingId: o.id,
      x: o.x + (flip ? -lx : lx),
      y: o.y + PLINTH_H,
      z: o.z + (flip ? -lz : lz),
      w: dw,
      h: dh,
      side: worldSide,
      hingeX: o.x + (flip ? -hx : hx),
      hingeZ: o.z + (flip ? -hz : hz),
      closedYaw: flip ? closedYaw + Math.PI : closedYaw,
      openYaw: flip ? openYaw + Math.PI : openYaw,
      era,
      accent: doorColour(bp),
      trim: bp.trimColor,
      storey: 0,
      interior: false,
    });
  });

  // Interior hinged partition doors on all habitable storeys (matching partition doorways in buildNearModularShell)
  const stair = modularStairSpec(bp);
  const maxStairLv = maxStairStoreyOf(bp);
  let idoorIdx = 0;
  const cellWings = yardSide(bp) ? bp.massing.volumes.filter((v) => v.role === 'cellblock' && yardOf(bp, v)) : [];
  /** Some wings say where there is a way through; the rest have one wherever rooms meet. */
  const shut = (rm: BlueprintRoom, side: 'e' | 'n') => {
    const sides = bp.massing.volumes.find((v) => v.id === rm.volumeId)?.doorSides;
    return !!sides && !sides.includes(side);
  };
  /** Rooms that share a wing have no wall between them to hang a door in. */
  const openTo = (rm: BlueprintRoom, side: 'e' | 'n'): boolean =>
    isComposableArchetype(bp) &&
    bp.rooms.some((o) => {
      if (o === rm || o.storey !== rm.storey || !rm.volumeId || o.volumeId !== rm.volumeId) return false;
      const [dx, dz] = [o.rect.x - rm.rect.x, rm.rect.z - o.rect.z];
      return side === 'e'
        ? Math.abs(dx - (o.rect.w + rm.rect.w) / 2) < 0.4 && Math.abs(dz) < (o.rect.d + rm.rect.d) / 2
        : Math.abs(dz - (o.rect.d + rm.rect.d) / 2) < 0.4 && Math.abs(dx) < (o.rect.w + rm.rect.w) / 2;
    });
  for (let lv = 0; lv <= maxStairLv; lv++) {
    const storeyRooms = bp.rooms.filter((r) => r.storey === lv);
    if (storeyRooms.length <= 1) continue;
    const seenEdges = new Set<string>();
    const stairClear =
      stair && (lv < maxStairLv || (lv > 0 && lv <= maxStairLv))
        ? {
            minX: stair.well.minX - 0.2,
            maxX: stair.well.maxX + 0.35,
            minZ: stair.topLanding.minZ,
            maxZ: stair.bottomLanding.maxZ,
          }
        : null;
    const dh = Math.min(2.08, bp.storeyH - 0.22);
    const dw = 1.05;
    const dy = o.y + PLINTH_H + lv * bp.storeyH;
    for (const rm of storeyRooms) {
      const xRight = rm.rect.x + rm.rect.w / 2;
      const zBack = rm.rect.z - rm.rect.d / 2;
      if (xRight < w / 2 - 0.55 && !shut(rm, 'e')) {
        const ek = `v:${xRight.toFixed(1)}:${rm.rect.z.toFixed(1)}`;
        if (!seenEdges.has(ek) && !openTo(rm, 'e')) {
          seenEdges.add(ek);
          const blockedByStair = stairClear && xRight >= stairClear.minX && xRight <= stairClear.maxX;
          if (!blockedByStair) {
            const lx = xRight;
            // Where the wall has its gap.
            const wing = bp.massing.volumes.find((v) => v.id === rm.volumeId && v.role === 'courtroom');
            const lz = wing ? wing.z + cellsBeside(bp, wing) : rm.rect.z;
            const hx = xRight;
            const hz = lz - dw / 2;
            out.push({
              key: `${o.id}:idoor:${lv}:v:${idoorIdx++}`,
              buildingId: o.id,
              x: o.x + (flip ? -lx : lx),
              y: dy,
              z: o.z + (flip ? -lz : lz),
              w: dw,
              h: dh,
              side: flip ? 'w' : 'e',
              hingeX: o.x + (flip ? -hx : hx),
              hingeZ: o.z + (flip ? -hz : hz),
              closedYaw: flip ? Math.PI / 2 : -Math.PI / 2,
              openYaw: flip ? Math.PI / 2 + 1.35 : -Math.PI / 2 + 1.35,
              era,
              accent: shade(bp.trimColor, -0.22),
              trim: bp.trimColor,
              storey: lv,
              interior: true,
            });
          }
        }
      }
      if (zBack > -d / 2 + 0.55 && !shut(rm, 'n')) {
        const ek = `h:${zBack.toFixed(1)}:${rm.rect.x.toFixed(1)}`;
        if (!seenEdges.has(ek) && !openTo(rm, 'n') && !cellWings.some((v) => v.id === rm.volumeId)) {
          seenEdges.add(ek);
          const blockedByStair = stairClear && zBack >= stairClear.minZ && zBack <= stairClear.maxZ;
          if (!blockedByStair) {
            const lx = rm.rect.x;
            const lz = zBack;
            const hx = rm.rect.x - dw / 2;
            const hz = zBack;
            out.push({
              key: `${o.id}:idoor:${lv}:h:${idoorIdx++}`,
              buildingId: o.id,
              x: o.x + (flip ? -lx : lx),
              y: dy,
              z: o.z + (flip ? -lz : lz),
              w: dw,
              h: dh,
              side: flip ? 'n' : 's',
              hingeX: o.x + (flip ? -hx : hx),
              hingeZ: o.z + (flip ? -hz : hz),
              closedYaw: flip ? Math.PI : 0,
              openYaw: flip ? Math.PI + 1.35 : 1.35,
              era,
              accent: shade(bp.trimColor, -0.22),
              trim: bp.trimColor,
              storey: lv,
              interior: true,
            });
          }
        }
      }
    }
  }
  for (const cells of cellWings) {
    // Out to the yard.
    const [dw, side] = [1.05, yardSide(bp)!];
    const lz = cells.z + (side === 's' ? 1 : -1) * (cells.d / 2 - WALL_T / 2);
    out.push({
      key: `${o.id}:idoor:yard${cellWings.length > 1 ? `:${cells.id}` : ''}`,
      buildingId: o.id,
      x: o.x + (flip ? -cells.x : cells.x),
      y: o.y + PLINTH_H,
      z: o.z + (flip ? -lz : lz),
      w: dw,
      h: 2.08,
      side: 's',
      hingeX: o.x + (flip ? -cells.x : cells.x) - dw / 2,
      hingeZ: o.z + (flip ? -lz : lz),
      closedYaw: 0,
      openYaw: 1.35,
      era,
      accent: '#4b5563',
      trim: bp.trimColor,
      storey: 0,
      interior: true,
      outer: true,
    });
  }
  return out;
}

/**
 * Lazily furnish every room of a `BuildingBlueprint` using `RoomSlotSolver` (`findWallSlot` / `findOpenFloorSlots`)
 * guaranteeing zero overlap, zero wall/door clipping, and complete room-rect alignment.
 */
const MODULAR_SURFACE_TOPS: Partial<Record<FurnSpec['shape'], [label: string, y: number, round?: boolean]>> = {
  table: ['Table', 0.755, true],
  'long-table': ['Table', 0.75],
  'coffee-table': ['Coffee table', 0.42],
  'folding-table': ['Folding table', 0.84],
  desk: ['Desk', 0.75],
  'standing-desk': ['Standing desk', 1.06],
  'writing-table': ['Desk', 0.77],
  'side-table': ['Side table', 0.56],
  island: ['Kitchen island', 0.92],
  nightstand: ['Bedside table', 0.5],
  'kitchen-unit': ['Worktop', 0.91],
  washer: ['Washing machine', 0.92],
  'cafe-counter': ['Counter', 1.02],
  'shop-counter': ['Counter', 1.02],
  'bar-counter': ['Bar', 1.02],
};

/** What hangs on a wall. */
const HANGS = new Set<string>(['clock', 'picture', 'mirror']);

const MODULAR_WORK_KINDS = new Set<string>([
  'fridge',
  'stove',
  'kitchen-unit',
  'sink',
  'wardrobe',
  'shower',
  'bath',
  'toilet',
  'tv',
  'bookcase',
  'vanity',
  'chair',
  'stool',
  'sofa',
  'armchair',
  'bench',
  'backless-bench',
  'resting-stall',
  'coil-cushion',
  'wide-perch',
  'standing-desk',
  'water-basin',
  'bed',
  'exam-bed',
  'treadmill',
  'mat',
  'washer',
  'table',
  'long-table',
  'desk',
  'writing-table',
  'cafe-counter',
  'bar-counter',
  'shop-counter',
]);

/** Where one can walk out of a room through its walls: the middle of each way, and the floor to keep free before it. */
function gapsRound(
  room: { minX: number; maxX: number; minZ: number; maxZ: number },
  walls: readonly WorldAABB[],
  y: number,
): { x: number; z: number; w: number; d: number }[] {
  const near = walls.filter((s) => !s.ramp && (s.baseM ?? 0) < y && (s.baseM ?? 0) + (s.heightM ?? 3) > y);
  const out: { x: number; z: number; w: number; d: number }[] = [];
  const STEP = 0.15;
  for (const [across, edge, side] of [
    [true, room.minZ, -1],
    [true, room.maxZ, 1],
    [false, room.minX, -1],
    [false, room.maxX, 1],
  ] as const) {
    const [lo, hi] = across ? [room.minX, room.maxX] : [room.minZ, room.maxZ];
    // Through the thickness of the wall, wherever exactly it stands.
    const shut = (t: number) =>
      [-0.1, 0.05, 0.2, 0.35, 0.5].some((k) => {
        const [x, z] = across ? [t, edge + side * k] : [edge + side * k, t];
        return near.some((s) => x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ);
      });
    let from: number | null = null;
    for (let t = lo; t <= hi + STEP; t += STEP) {
      const open = t <= hi && !shut(t);
      if (open && from === null) from = t;
      if (open || from === null) continue;
      const wide = t - from;
      // Narrower is a crack, wider is not a wall at all.
      if (wide > 0.5 && wide < 4.5) {
        const mid = (from + t) / 2;
        out.push(across ? { x: mid, z: edge, w: wide, d: 2.4 } : { x: edge, z: mid, w: 2.4, d: wide });
      }
      from = null;
    }
  }
  return out;
}

export function buildModularInterior(
  bp: BuildingBlueprint,
  worldX = 0,
  worldZ = 0,
  groundY = 0,
  /** What whoever lives here has, and how they have arranged it. */
  belongs?: Belongings,
): ModularInteriorResult {
  const noRoom: ModularInteriorResult['unplaced'] = [];
  const standing: ModularInteriorResult['standing'] = [];
  const builtIn: ModularInteriorResult['builtIn'] = [];
  const held: ModularInteriorResult['lifted'] = [];
  const labelOf = (id: string) => belongs?.thing(id)?.label;
  const parts: PropPart[] = [];
  const solids: WorldAABB[] = [];
  const stations: ActivityStation[] = [];
  const rooms: HouseRoomZone[] = [];
  const surfaces: (Surface & { roomId: string })[] = [];
  const workProps: (PlacedProp & { roomId: string })[] = [];
  const applianceDoors: ApplianceDoorSpec[] = [];
  const throwPillows: ThrowPillowSpec[] = [];
  const placedAABBs: ModularInteriorResult['placedAABBs'] = [];
  const doorsByRoom = new Map<string, { x: number; z: number }[]>();
  const flip = bp.front === 'north' ? 2 : 0;

  const stair = modularStairSpec(bp);
  const arch = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? bp.architecture : undefined;
  const furnHScale = arch ? propHorizontalScale(arch) : 1;
  const { w: bw, d: bd } = bp.footprint;
  const walls = isComposableArchetype(bp) ? composableWallSolids({ ...bp, front: 'south' }, 0, 0, 0) : null;
  const TALL_PROP_SHAPES = new Set<string>([
    'fridge',
    'wardrobe',
    'bookcase',
    'goods-shelf',
    'court-bench',
    'judge-seat',
    'pallet-rack',
    'shower',
    'stove',
    'washer',
    'dryer',
    'tool-cabinet',
    'tire-rack',
    'detergent-shelf',
    'machine-bench',
    'clock',
    'pump-unit',
    'bottle-shelf',
    'locker',
    'punch-bag',
  ]);
  const clipToRoom = (
    id: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ): RoomAABB2D | null => {
    const a0 = Math.max(minX, x0);
    const a1 = Math.min(maxX, x1);
    const b0 = Math.max(minZ, z0);
    const b1 = Math.min(maxZ, z1);
    if (a1 - a0 < 0.05 || b1 - b0 < 0.05) return null;
    return { id, minX: a0, maxX: a1, minZ: b0, maxZ: b1 };
  };

  for (const rm of bp.rooms) {
    const rw = rm.rect.w;
    const rd = rm.rect.d;
    const minX = rm.rect.x - rw / 2;
    const maxX = rm.rect.x + rw / 2;
    const minZ = rm.rect.z - rd / 2;
    const maxZ = rm.rect.z + rd / 2;
    const yOff = PLINTH_H + rm.storey * bp.storeyH;

    // Room zone in world metres
    const wCx = worldX + (flip ? -rm.rect.x : rm.rect.x);
    const wCz = worldZ + (flip ? -rm.rect.z : rm.rect.z);
    rooms.push({
      houseId: bp.id,
      ...(bp.placeId ? { placeId: bp.placeId } : {}),
      roomId: rm.id,
      roomName: rm.name,
      kind: rm.kind,
      level: rm.storey,
      minX: wCx - rw / 2,
      maxX: wCx + rw / 2,
      minZ: wCz - rd / 2,
      maxZ: wCz + rd / 2,
      floorY: groundY + yOff,
    });

    if (rw < 1.6 || rd < 1.6) continue;

    // Reserve ALL exterior doors (>= 1.45 m deep apron), interior partition doors, and stair flight/landings.
    const doorPt =
      rm.doorSide === 's'
        ? { x: rm.rect.x, z: maxZ - 0.1 }
        : rm.doorSide === 'n'
          ? { x: rm.rect.x, z: minZ + 0.1 }
          : rm.doorSide === 'e'
            ? { x: maxX - 0.1, z: rm.rect.z }
            : { x: minX + 0.1, z: rm.rect.z };
    const roomDoors: { x: number; z: number }[] = [doorPt];
    const doorZones: RoomAABB2D[] = [];
    const windowZones: RoomAABB2D[] = [];
    const stairZones: RoomAABB2D[] = [];
    const shopfrontZones: RoomAABB2D[] = [];

    for (let i = 0; i < bp.doors.length; i++) {
      const op = bp.doors[i]!;
      if (op.storey !== rm.storey) continue;
      const hw = Math.max(op.w / 2 + 0.45, 0.95);
      const depth = 1.55;
      const boxZ =
        op.side === 's'
          ? clipToRoom(`extdoor:${i}`, op.offset - hw, op.offset + hw, bd / 2 - depth, bd / 2, minX, maxX, minZ, maxZ)
          : op.side === 'n'
            ? clipToRoom(`extdoor:${i}`, op.offset - hw, op.offset + hw, -bd / 2, -bd / 2 + depth, minX, maxX, minZ, maxZ)
            : op.side === 'e'
              ? clipToRoom(`extdoor:${i}`, bw / 2 - depth, bw / 2, op.offset - hw, op.offset + hw, minX, maxX, minZ, maxZ)
              : clipToRoom(`extdoor:${i}`, -bw / 2, -bw / 2 + depth, op.offset - hw, op.offset + hw, minX, maxX, minZ, maxZ);
      if (boxZ) {
        doorZones.push(boxZ);
        roomDoors.push({ x: (boxZ.minX + boxZ.maxX) / 2, z: (boxZ.minZ + boxZ.maxZ) / 2 });
      }
    }
    // Interior partition doorways (1.15 m gap at midpoint of shared wall edges)
    const storeyRooms = bp.rooms.filter((r) => r.storey === rm.storey);
    if (storeyRooms.length > 1) {
      for (const srm of storeyRooms) {
        if (srm.id === rm.id) continue;
        const srMinX = srm.rect.x - srm.rect.w / 2;
        const srMaxX = srm.rect.x + srm.rect.w / 2;
        const srMinZ = srm.rect.z - srm.rect.d / 2;
        const srMaxZ = srm.rect.z + srm.rect.d / 2;
        if (Math.abs(srMinX - maxX) < 0.25 || Math.abs(srMaxX - minX) < 0.25) {
          const edgeX = Math.abs(srMinX - maxX) < 0.25 ? maxX : minX;
          const gz = Math.abs(srMinX - maxX) < 0.25 ? rm.rect.z : srm.rect.z;
          const b = clipToRoom(`intdoor:${srm.id}:v`, edgeX - 0.88, edgeX + 0.88, gz - 0.88, gz + 0.88, minX, maxX, minZ, maxZ);
          if (b) doorZones.push(b);
        }
        if (Math.abs(srMinZ - maxZ) < 0.25 || Math.abs(srMaxZ - minZ) < 0.25) {
          const edgeZ = Math.abs(srMinZ - maxZ) < 0.25 ? maxZ : minZ;
          const gx = Math.abs(srMaxZ - minZ) < 0.25 ? rm.rect.x : srm.rect.x;
          const b = clipToRoom(`intdoor:${srm.id}:h`, gx - 0.88, gx + 0.88, edgeZ - 0.88, edgeZ + 0.88, minX, maxX, minZ, maxZ);
          if (b) doorZones.push(b);
        }
      }
    }
    // The ways through the walls of a building of several wings are where its walls have gaps.
    if (walls && rm.shape !== 'circle')
      for (const way of gapsRound({ minX, maxX, minZ, maxZ }, walls, yOff + 0.5)) {
        const b = clipToRoom(
          `way:${way.x}:${way.z}`,
          way.x - way.w / 2 - 0.1,
          way.x + way.w / 2 + 0.1,
          way.z - way.d / 2 - 0.1,
          way.z + way.d / 2 + 0.1,
          minX,
          maxX,
          minZ,
          maxZ,
        );
        if (b) doorZones.push(b);
      }
    /** The stairs as they are, and the floor at the end of them. */
    const takesUp = (x0: number, x1: number, z0: number, z1: number, way = false) => {
      const b = clipToRoom('', x0, x1, z0, z1, minX, maxX, minZ, maxZ);
      if (!b) return;
      const [xs, zs] = [[b.minX, b.maxX].map((x) => worldX + (flip ? -x : x)), [b.minZ, b.maxZ].map((z) => worldZ + (flip ? -z : z))];
      const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
      builtIn.push({ ...box, label: 'Stairs', ...(way ? { way } : {}), roomId: rm.id });
    };
    // Wide or winding stairs in a wing, with room to step on at the foot and off at the head.
    for (const [i, s] of (walls ?? []).entries())
      if (s.ramp && Math.abs((s.baseM ?? 0) - yOff) < 0.3) {
        const b = clipToRoom(
          `flight:${i}`,
          s.minX - 0.15,
          s.maxX + 0.15,
          s.minZ - (s.ramp.low ? 0.15 : 0.9),
          s.maxZ + (s.ramp.low ? 0.15 : 0.9),
          minX,
          maxX,
          minZ,
          maxZ,
        );
        if (b) stairZones.push(b);
        takesUp(s.minX, s.maxX, s.minZ, s.maxZ);
        if (!s.ramp.low) takesUp(s.minX, s.maxX, s.maxZ, s.maxZ + 0.8, true);
      }
    // Stairwell + landings clearance
    if (stair) {
      const maxStairLv = maxStairStoreyOf(bp);
      const { well, startZ, endZ } = stair;
      if (rm.storey <= maxStairLv) takesUp(well.minX, well.maxX, well.minZ, well.maxZ);
      if (rm.storey < maxStairLv) takesUp(well.minX, well.maxX, startZ, startZ + 0.8, true);
      if (rm.storey > 0 && rm.storey <= maxStairLv) takesUp(well.minX, well.maxX, endZ - 0.8, endZ, true);
      if (rm.storey < maxStairLv) {
        const sb = clipToRoom(
          'stair:flight',
          stair.well.minX - 0.12,
          stair.well.maxX + 0.2,
          stair.topLanding.minZ,
          stair.bottomLanding.maxZ,
          minX,
          maxX,
          minZ,
          maxZ,
        );
        if (sb) doorZones.push(sb);
      }
      if (rm.storey > 0 && rm.storey <= maxStairLv) {
        const sb = clipToRoom(
          'stair:well',
          stair.well.minX - 0.2,
          stair.well.maxX + 0.35,
          stair.topLanding.minZ,
          stair.well.maxZ + 0.35,
          minX,
          maxX,
          minZ,
          maxZ,
        );
        if (sb) doorZones.push(sb);
      }
    }
    // Exterior window clearance (all furniture avoids shopfront glass; tall props avoid standard windows)
    for (let i = 0; i < bp.windows.length; i++) {
      const op = bp.windows[i]!;
      if (op.storey !== rm.storey) continue;
      const hw = op.w / 2 + 0.12;
      const depth = op.kind === 'shopfront' ? 0.9 : 0.75;
      const bz =
        op.side === 's'
          ? clipToRoom(`win:${i}`, op.offset - hw, op.offset + hw, bd / 2 - depth, bd / 2, minX, maxX, minZ, maxZ)
          : op.side === 'n'
            ? clipToRoom(`win:${i}`, op.offset - hw, op.offset + hw, -bd / 2, -bd / 2 + depth, minX, maxX, minZ, maxZ)
            : op.side === 'e'
              ? clipToRoom(`win:${i}`, bw / 2 - depth, bw / 2, op.offset - hw, op.offset + hw, minX, maxX, minZ, maxZ)
              : clipToRoom(`win:${i}`, -bw / 2, -bw / 2 + depth, op.offset - hw, op.offset + hw, minX, maxX, minZ, maxZ);
      if (bz) {
        if (op.kind === 'shopfront') shopfrontZones.push(bz);
        else windowZones.push(bz);
      }
    }
    doorsByRoom.set(rm.id, roomDoors);

    const occ = createRoomOccupancy(
      {
        minX,
        maxX,
        minZ,
        maxZ,
      },
      [],
      [],
      0.72,
    );
    if (doorZones.length > 0) occ.doorZones.push(...doorZones);
    else occ.doorZones.push({ id: `${rm.id}:door`, minX: doorPt.x - 0.9, maxX: doorPt.x + 0.9, minZ: doorPt.z - 0.9, maxZ: doorPt.z + 0.9 });
    if (rm.shape === 'circle' && rm.radius) {
      occ.doorZones.push({
        id: `${rm.id}:radial-entry`,
        minX: rm.rect.x - 1.15,
        maxX: rm.rect.x + 1.15,
        // As far as it lies in the square that is furnished.
        minZ: Math.min(rm.rect.z + rm.radius - 2.2, maxZ - 0.8),
        maxZ: Math.min(rm.rect.z + rm.radius, maxZ),
      });
    }
    const ways = [...occ.doorZones];
    // Nobody has a shop window in the room they lock people up in: a cell can stand in front of it.
    occ.doorZones.push(...(rm.kind.toLowerCase() === 'dungeon' ? [] : shopfrontZones), ...stairZones);
    // Keep open-air courtyards & arena pitches unobstructed for free movement.
    if (rm.isCourtyard) continue;
    const layer: NonNullable<PropPart['houseLayer']> = { level: rm.storey, role: 'floor' };

    const rk = rm.kind.toLowerCase();
    const layout = belongs?.layout(rm.id) ?? null;
    const mine = (belongs?.things ?? []).filter((t) => t.roomId === rm.id);
    const sign = flip ? -1 : 1;
    /** The room with everything in it, the way it stands in the world. */
    const here: PlacedProp[] = [];
    const mid = { x: wCx, z: wCz };
    const note = (kind: string, at: SetDown, h: number, solid: boolean): PlacedProp => {
      const { turns, spin } = splitTurn(at.turn + flip * 90);
      const wall = HANGS.has(kind) ? (['back', 'left', 'front', 'right'] as const)[turns] : undefined;
      const it: PlacedProp = {
        id: `${rm.id}:${at.sp.id}`,
        kind: kind as PropKind,
        x: worldX + sign * at.x,
        y: at.y ?? 0,
        z: worldZ + sign * at.z,
        w: turns % 2 ? at.d : at.w,
        d: turns % 2 ? at.w : at.d,
        h,
        turns,
        ...(spin ? { spin } : {}),
        solid,
        parts: [],
        ...(wall ? { wall } : {}),
        ...(at.own ? { own: at.own } : {}),
        ...(at.piece ? { piece: at.piece } : {}),
      };
      here.push(it);
      return it;
    };
    const rugHex = rugColorFor(bp.kit, rm.kind);
    const spread = (x: number, z: number, w: number, d: number, more: Partial<SetDown> = {}) => {
      const at: SetDown = { sp: { id: 'rug', shape: 'rug', w, d }, x, z, w, d, turn: 0, ...more };
      // One's own shows its border.
      const made = at.own ? rugParts(w, d, rugHex) : [box(0, 0.006, 0, w, 0.014, d, rugHex)];
      for (const q of turnedTo(made, at.turn))
        parts.push({
          ...q,
          x: q.x + x,
          y: q.y + yOff,
          z: q.z + z,
          houseLayer: { level: rm.storey, role: rm.storey === 0 ? 'base' : 'floor' },
          of: { name: 'rug', room: rm.id },
        });
      note('rug', at, 0.02, false);
    };
    /** What a usual thing is made of here, its front to +z. Doors that open and cushions that move are drawn by themselves. */
    const madeOf = (shape: FurnShape, w: number, d: number, whole = false): PropPart[] => {
      const omit = whole
        ? undefined
        : swings(shape)
          ? { omitDoor: true }
          : shape === 'sofa' || shape === 'armchair'
            ? { omitPillow: true }
            : undefined;
      return scalePropParts(buildCustomWorkProp(shape, w, d, bp, rm.kind, omit) ?? [], 1, arch ? propVerticalScale(shape, arch) : 1, 1);
    };
    const swings = (shape: string) => (shape === 'fridge' || shape === 'stove') && (bp.kit === 'modern' || bp.kit === 'solarpunk');
    const tallOf = (made: readonly PropPart[]) => made.reduce((m, p) => Math.max(m, p.y + p.h), 0);
    /** Puts one thing down: what is drawn, what is walked into, what is put on it and what is done at it. */
    /** What the parts of each piece say they are a part of: it gets its name once everything stands. */
    const pieceOf = new Map<PlacedProp, PieceOf>();
    const put = (at: SetDown) => {
      const { sp, w: sw, d: sd, seated } = at;
      const isWallMount = HANGS.has(sp.shape);
      const up = at.y ?? (sp.shape === 'clock' ? (arch ? 1.65 * (bp.storeyH / 2.8) : 1.65) : 0);
      const mountY = yOff + up;
      const { turns, spin } = splitTurn(at.turn);
      const yaw = (at.turn * Math.PI) / 180;
      const aabb = boundsOf({ x: at.x, z: at.z, w: turns % 2 ? sd : sw, d: turns % 2 ? sw : sd, turns, spin });
      const slot = { x: at.x, z: at.z, yaw, aabb };
      if (!flat(sp.shape)) placedAABBs.push({ roomId: rm.id, id: sp.id, ...aabb });
      const vScale = arch ? propVerticalScale(sp.shape, arch) : 1;
      const hollowAppliance = swings(sp.shape);
      const hasThrowPillow = sp.shape === 'sofa' || sp.shape === 'armchair';
      const raw = at.raw ?? madeOf(sp.shape, sw, sd);
      const piece: PieceOf = { name: sp.shape, room: rm.id, turns: (turns + flip) % 4, ...(spin ? { spin } : {}) };
      const topH = tallOf(raw);
      for (const p of turnedTo(raw, at.turn)) parts.push({ ...p, of: piece, x: p.x + slot.x, y: p.y + mountY, z: p.z + slot.z, houseLayer: layer });
      const solid = !isWallMount && sp.shape !== 'chair' && sp.shape !== 'stool' && !flat(sp.shape);
      const stands = note(sp.shape, { ...at, y: up }, topH, solid);
      pieceOf.set(stands, piece);
      const whole = hasThrowPillow ? madeOf(sp.shape, sw, sd, true) : raw;
      stands.small = smallOf(whole);
      stands.made = () => whole;
      if (hasThrowPillow) {
        const inner = sw - 0.36;
        const lpx = sp.shape === 'sofa' ? -inner / 2 + 0.18 : -inner / 2 + 0.16;
        const lpz = sp.shape === 'sofa' ? -sd / 2 + 0.36 : -sd / 2 + 0.34;
        const totalTurns = ((turns + (flip ? 2 : 0)) % 4) as 0 | 1 | 2 | 3;
        const { x: rx, z: rz } = rotated(lpx, lpz, yaw);
        const rLocalX = slot.x + rx;
        const rLocalZ = slot.z + rz;
        throwPillows.push({
          propX: worldX + (flip ? -slot.x : slot.x),
          propY: groundY + yOff,
          propZ: worldZ + (flip ? -slot.z : slot.z),
          restX: worldX + (flip ? -rLocalX : rLocalX),
          restY: groundY + yOff + 0.47 * vScale,
          restZ: worldZ + (flip ? -rLocalZ : rLocalZ),
          w: 0.32,
          h: 0.28 * vScale,
          d: 0.12,
          color: propColorsFor(roomTemplateFor(rm.kind), bp.kit === 'modern' ? undefined : bp.kit).accent,
          turns: totalTurns,
          ...(spin ? { spin } : {}),
          seatKind: sp.shape === 'sofa' ? 'sofa' : 'armchair',
          propW: sw,
          propD: sd,
          storey: rm.storey,
          at: piece as { room: string; key?: string },
        });
      }
      if (hollowAppliance) {
        const lhx = sp.shape === 'fridge' ? -sw / 2 + 0.015 : 0;
        const lhz = sd / 2 - 0.015;
        const lhy = sp.shape === 'fridge' ? 0.66 * vScale : 0.16 * vScale;
        const { x: rx, z: rz } = rotated(lhx, lhz, yaw);
        const hLocalX = slot.x + rx;
        const hLocalZ = slot.z + rz;
        const closedYaw = (((turns + flip) % 4) * Math.PI) / 2 + spin;
        applianceDoors.push({
          kind: sp.shape === 'fridge' ? 'fridge' : 'oven',
          propX: worldX + (flip ? -slot.x : slot.x),
          propZ: worldZ + (flip ? -slot.z : slot.z),
          hingeX: worldX + (flip ? -hLocalX : hLocalX),
          hingeY: groundY + yOff + lhy,
          hingeZ: worldZ + (flip ? -hLocalZ : hLocalZ),
          w: sw,
          d: sd,
          closedYaw,
          openYaw: sp.shape === 'fridge' ? closedYaw - Math.PI * 0.58 : Math.PI * 0.44,
          hingeAxis: sp.shape === 'fridge' ? 'y' : 'x',
          storey: rm.storey,
        });
      }
      if (!isWallMount) {
        const wMinX = worldX + (flip ? -slot.aabb.maxX : slot.aabb.minX);
        const wMaxX = worldX + (flip ? -slot.aabb.minX : slot.aabb.maxX);
        const wMinZ = worldZ + (flip ? -slot.aabb.maxZ : slot.aabb.minZ);
        const wMaxZ = worldZ + (flip ? -slot.aabb.minZ : slot.aabb.maxZ);
        // Chairs are pushed aside.
        if (solid) solids.push(...collidersOf(stands).map((c) => ({ ...c, baseM: groundY + yOff, heightM: Math.max(0.4, topH) })));
        const wx = worldX + (flip ? -slot.x : slot.x);
        const wz = worldZ + (flip ? -slot.z : slot.z);
        const top = MODULAR_SURFACE_TOPS[sp.shape];
        if (top) {
          const isKitchenTable = (sp.shape === 'table' || sp.shape === 'long-table') && rk === 'kitchen';
          const label = (at.own && labelOf(at.own)) || (isKitchenTable ? 'Kitchen table' : top[0]);
          surfaces.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}`,
            roomId: rm.id,
            label,
            x: wx,
            z: wz,
            w: stands.w,
            d: stands.d,
            ...(spin ? { turn: (spin * 180) / Math.PI } : {}),
            y: groundY + yOff + top[1] * vScale,
            // What is drawn on it is in the way of what is put on it, until somebody takes it.
            fixed: turnedTo(raw, at.turn)
              .filter((p) => p.y >= top[1] * vScale - 0.012)
              .map((p) => ({
                x: wx + (flip ? -p.x : p.x),
                z: wz + (flip ? -p.z : p.z),
                w: p.w,
                d: p.d,
                ...(p.bit ? { bit: p.bit, of: piece } : {}),
              })),
            ...(top[2] && !isKitchenTable ? { round: true } : {}),
          });
        }
        if (MODULAR_WORK_KINDS.has(sp.shape)) {
          const wt = ((turns + (flip ? 2 : 0)) % 4) as 0 | 1 | 2 | 3;
          workProps.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}`,
            roomId: rm.id,
            kind: (sp.shape === 'long-table' ? 'table' : sp.shape === 'writing-table' ? 'desk' : sp.shape) as PropKind,
            x: wx,
            y: 0,
            z: wz,
            w: stands.w,
            d: stands.d,
            h: Math.max(0.5, topH),
            turns: wt,
            ...(spin ? { spin } : {}),
            solid,
            parts: [],
          });
          if (sp.shape === 'table' && !seated) {
            const seatDist = (wMaxZ - wMinZ) / 2 + 0.34;
            const seatZ = wz + seatDist <= wCz + rd / 2 - 0.2 ? wz + seatDist : wz - seatDist;
            workProps.push({
              id: `bldg:${bp.id}:${rm.id}:${sp.id}:chair`,
              roomId: rm.id,
              kind: 'chair',
              x: wx,
              y: 0,
              z: seatZ,
              w: 0.44,
              d: 0.44,
              h: 0.85,
              turns: seatZ >= wz ? 2 : 0,
              solid: false,
              parts: [],
            });
          }
        }
      }
      if (sp.station) {
        stations.push({
          id: `bldg:${bp.id}:${rm.id}:${sp.id}`,
          roomId: rm.id,
          label: sp.station.label,
          kind: sp.station.kind,
          furnitureType: sp.station.furnitureType,
          x: worldX + (flip ? -slot.x : slot.x),
          y: groundY + yOff,
          z: worldZ + (flip ? -slot.z : slot.z),
          radiusM: sp.station.kind === 'sleep' ? 2.15 : sp.station.kind === 'wash' ? 1.85 : 1.4,
          posture: sp.station.posture,
          ...(arch && (sp.station.posture === 'sit' || sp.station.posture === 'lie') ? { seatHeightM: arch.seatHeightM } : {}),
          fits: furnitureFitsOf(sp.shape, sp.fits),
          seats: 1,
          yaw: slot.yaw,
        });
      } else {
        const shape = sp.shape;
        const sx = worldX + (flip ? -slot.x : slot.x);
        const sz = worldZ + (flip ? -slot.z : slot.z);
        if (shape === 'chair' || shape === 'armchair' || shape === 'sofa' || shape === 'bench' || shape === 'stool') {
          const nice =
            shape === 'sofa' ? 'Sofa' : shape === 'armchair' ? 'Armchair' : shape === 'bench' ? 'Bench' : shape === 'stool' ? 'Stool' : 'Chair';
          stations.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}:seat:${stations.length}`,
            roomId: rm.id,
            label: nice,
            kind: 'couch',
            furnitureType: 'couch',
            x: sx,
            y: groundY + yOff,
            z: sz,
            radiusM: shape === 'sofa' || shape === 'bench' ? 1.55 : 1.15,
            posture: 'sit',
            ...(arch ? { seatHeightM: arch.seatHeightM } : {}),
            fits: furnitureFitsOf(sp.shape, sp.fits),
            seats: shape === 'sofa' ? 3 : shape === 'bench' ? 2 : 1,
            yaw: slot.yaw,
          });
        } else if (shape === 'bed') {
          const bw = Math.abs(slot.aabb.maxX - slot.aabb.minX);
          const bd = Math.abs(slot.aabb.maxZ - slot.aabb.minZ);
          stations.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}:bed:${stations.length}`,
            roomId: rm.id,
            label: 'Bed',
            kind: 'sleep',
            furnitureType: 'bed',
            x: sx,
            y: groundY + yOff,
            z: sz,
            radiusM: 2.15,
            posture: 'lie',
            ...(arch ? { seatHeightM: arch.seatHeightM } : {}),
            fits: furnitureFitsOf(sp.shape, sp.fits),
            seats: bw >= 1.4 || bd >= 1.4 ? 2 : 1,
            yaw: slot.yaw,
          });
        } else if (shape === 'shower' || shape === 'bath') {
          stations.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}:${shape}:${stations.length}`,
            roomId: rm.id,
            label: shape === 'bath' ? 'Bathtub' : 'Shower',
            kind: 'wash',
            furnitureType: 'sink',
            x: sx,
            y: groundY + yOff,
            z: sz,
            radiusM: 1.85,
            posture: 'stand',
            fits: furnitureFitsOf(sp.shape, sp.fits),
            seats: 1,
            yaw: slot.yaw,
          });
        } else if ((shape === 'sink' || shape === 'vanity' || shape === 'water-basin') && rk !== 'kitchen') {
          stations.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}:${shape}:${stations.length}`,
            roomId: rm.id,
            label: shape === 'vanity' ? 'Vanity Sink' : 'Bathroom Sink',
            kind: 'grooming',
            furnitureType: 'sink',
            x: sx,
            y: groundY + yOff,
            z: sz,
            radiusM: 1.55,
            posture: 'stand',
            seats: 1,
            yaw: slot.yaw,
          });
        } else if (shape === 'cafe-counter' || shape === 'shop-counter' || shape === 'bar-counter') {
          stations.push({
            id: `bldg:${bp.id}:${rm.id}:${sp.id}:${shape}:${stations.length}`,
            roomId: rm.id,
            label: shape === 'cafe-counter' ? 'Café Counter' : shape === 'bar-counter' ? 'Bar Counter' : 'Shop Counter',
            kind: 'shop',
            furnitureType: 'counter',
            x: sx,
            y: groundY + yOff,
            z: sz,
            radiusM: 2.35,
            posture: 'stand',
            seats: 1,
            yaw: slot.yaw,
          });
        }
      }
    };

    const wishes = wishesFor({
      kind: rk,
      w: rw,
      d: rd,
      tags: rm.purposeTags,
      category: bp.category,
      archetype: bp.massing.archetype,
      placeKind: bp.placeKind.toLowerCase(),
      storeys: bp.storeys,
      others: bp.rooms.filter((x) => x !== rm && x.storey === rm.storey).map((x) => x.kind.toLowerCase()),
      alone: bp.category === 'home' && bp.rooms.filter((x) => !x.isCourtyard).length === 1,
      electric: ['modern', 'scifi'].includes(propEraForKit(bp.kit)),
      hearth: ['primitive', 'medieval'].includes(propEraForKit(bp.kit)),
      turned: bp.front === 'north',
      ...(bp.acceptedFits?.length ? { acceptedFits: bp.acceptedFits } : {}),
      ...(bp.inclusive ? { inclusive: true } : {}),
    });
    // Somewhere to stand in the middle of a home: it is where one comes in and where people meet.
    if (['home', 'infill'].includes(bp.category) && ['living', 'hall', 'cottage', 'parlour', 'common'].includes(rk) && rw * rd > 24 && rd > 5)
      occ.doorZones.push({ id: `${rm.id}:middle`, minX: rm.rect.x - 0.5, maxX: rm.rect.x + 0.5, minZ: rm.rect.z - 0.5, maxZ: rm.rect.z + 0.5 });
    /** One of somebody's own designs, at its real size. */
    const putOwn = (drawn: DrawnDesign, at: Omit<SetDown, 'sp' | 'w' | 'd'>) => {
      const p: RoomPiece = at.piece ?? { key: drawn.id, of: drawn.id, own: true, x: 0, z: 0, turn: 0, w: drawn.w, d: drawn.d };
      const local = standOwn(drawn, { ...p, turn: at.turn }, at);
      placedAABBs.push({ id: local.id, ...boundsOf(local), roomId: rm.id });
      const piece = { name: drawn.name, room: rm.id, turns: (local.turns + flip) % 4, ...(local.spin ? { spin: local.spin } : {}), design: drawn.id };
      for (const q of local.parts) parts.push({ ...q, of: piece, x: q.x + at.x, y: q.y + yOff, z: q.z + at.z, houseLayer: layer });
      const turned = standOwn(drawn, { ...p, turn: at.turn + flip * 90 }, { x: worldX + sign * at.x, z: worldZ + sign * at.z });
      const it: PlacedProp = { ...turned, piece: at.piece, own: drawn.id };
      const floorY = groundY + yOff;
      if (it.solid) solids.push(...collidersOf(it).map((c) => ({ ...c, baseM: floorY, heightM: Math.max(0.4, it.h) })));
      stations.push(...designStations(it, rm.id, `bldg:${bp.id}:`, floorY));
      surfaces.push(...designSurfaces(it, floorY).map((t) => ({ ...t, id: `bldg:${bp.id}:${rm.id}:${t.id}`, roomId: rm.id })));
      workProps.push({ ...it, parts: [], roomId: rm.id });
      here.push(it);
      return local;
    };
    const wished = (wishes ?? lonely(specsForBlueprintRoom(rm, bp))).map((w) => (arch ? scaleWish(w, furnHScale) : w));
    /** What is done at a usual piece of this kind in this room. */
    const stationFor = (shape: string): FurnStation | undefined => {
      for (const wish of wished) for (const set of wish) for (const p of set.pieces) if (p.shape === shape && p.station) return p.station;
      // Beds and seats say that for themselves.
      const s = stationOfShape(shape, rk);
      return s && s.kind !== 'couch' && s.kind !== 'sleep' ? s : undefined;
    };
    const specOf = (t: OwnThing, id: string): FurnSpec => {
      const station = stationFor(t.shape);
      return { id, shape: t.shape as FurnShape, w: t.w, d: t.d, ...(station ? { station } : {}) };
    };
    const replaced = new Set<string>();
    const theirs: RoomAABB2D[] = [];
    const fronts: FloorBox[] = [];
    const ownHere: SetDown[] = [];
    const posters: OwnThing[] = [];
    let mat: OwnThing | undefined;
    for (const t of layout ? [] : [...mine].sort((a, b) => b.w * b.d - a.w * a.d)) {
      if (t.shape === 'picture') {
        posters.push(t);
        continue;
      }
      if (t.shape === 'rug') {
        if (mat) noRoom.push({ id: t.id, name: t.label, w: t.w, d: t.d, roomId: rm.id });
        else mat = t;
        continue;
      }
      const raw = t.drawn ? undefined : madeOf(t.shape as FurnShape, t.w, t.d);
      const drawn = asDrawn(t, raw ? tallOf(raw) : 0);
      const floor = {
        ...occ.bounds,
        free: (q: Box2D, h: number) =>
          ![...occ.doorZones, ...occ.obstacles, ...(h > 1.1 ? windowZones : [])].some((o) => overlaps2D({ ...q, id: '' }, o, 0.02)),
      };
      const doorsHere = ways.map((z) => ({ x: (z.minX + z.maxX) / 2, z: (z.minZ + z.maxZ) / 2 }));
      const at =
        standDesign({ ...floor, passable: waysThrough(occ, doorsHere) }, drawn, undefined, fronts) ?? standDesign(floor, drawn, undefined, fronts);
      if (!at) {
        noRoom.push({ id: t.id, name: t.label, w: t.w, d: t.d, roomId: rm.id });
        continue;
      }
      const usual = givesWay(t);
      if (usual) replaced.add(usual);
      const turn = at.turns * 90;
      const p = placeDesign(drawn, at.x, at.z, at.turns);
      if (t.drawn) putOwn(t.drawn, { x: at.x, z: at.z, turn });
      else ownHere.push({ sp: specOf(t, `own:${t.id}`), w: t.w, d: t.d, x: at.x, z: at.z, turn, raw, own: t.id });
      fronts.push(...frontsOf(p));
      const aabb = { id: p.id, ...boundsOf(p) };
      occ.obstacles.push(aabb);
      theirs.push(aabb);
    }
    fronts.forEach((f, i) => occ.doorZones.push({ ...f, id: `${rm.id}:front:${i}` }));
    const setter = new RoomSetter(
      occ,
      windowZones,
      (shape) => TALL_PROP_SHAPES.has(shape),
      ways.map((z) => ({ x: (z.minX + z.maxX) / 2, z: (z.minZ + z.maxZ) / 2 })),
      theirs,
    );
    const without = (wish: Wish): Wish =>
      replaced.size
        ? wish.flatMap((set) => {
            const pieces = set.pieces.filter((p) => !replaced.has(p.shape));
            return pieces.length ? [{ ...set, pieces }] : [];
          })
        : wish;
    const laid: PlacedSet[] = [];
    for (const wish of wished) laid.push(...setter.grant(without(wish)));
    const rugs = laid.flatMap(({ rug }) => (rug ? [rug] : []));
    if (!rugs.length && rw >= 3.2 && rd >= 3 && ['bedroom', 'suite', 'study', 'library'].includes(rk))
      rugs.push({ x: rm.rect.x, z: rm.rect.z, w: Math.min(rw * 0.54, 3.4), d: Math.min(rd * 0.5, 2.5) });
    const sets: SetDown[] = laid.flatMap(({ pieces }) => {
      const seated = pieces.some((p) => p.shape === 'chair');
      return pieces.map((p) => ({ sp: p, w: p.w, d: p.d, x: p.at.x, z: p.at.z, turn: p.quarter * 90, seated }));
    });
    if (!layout || !belongs) {
      if (mat) {
        const first = rugs.shift() ?? { ...rm.rect, w: rw * 0.6, d: rd * 0.5 };
        rugs.unshift({ x: first.x, z: first.z, w: Math.min(mat.w, rw * 0.6), d: Math.min(mat.d, rd * 0.5) });
      }
      rugs.forEach((r, i) => spread(r.x, r.z, r.w, r.d, mat && !i ? { own: mat.id } : {}));
      for (const at of [...ownHere, ...sets]) put(at);
      for (const t of posters) {
        const z = worldBack(0.06);
        const f = WALL_SPOTS.find((k) => {
          const q = { id: '', minX: rm.rect.x + k * rw - t.w / 2, maxX: rm.rect.x + k * rw + t.w / 2, minZ: z - 0.3, maxZ: z + 0.3 };
          return (
            ![...doorZones, ...windowZones, ...shopfrontZones, ...stairZones].some((o) => overlaps2D(q, o, 0)) &&
            !here.some((p) => p.y + p.h > 1.5 && p.y < 2.1 && overlaps2D(q, { id: '', ...localBox(boundsOf(p)) }, 0))
          );
        });
        if (f === undefined) noRoom.push({ id: t.id, name: t.label, w: t.w, d: t.d, roomId: rm.id });
        else put({ sp: specOf(t, `own:${t.id}`), w: t.w, d: t.d, x: rm.rect.x + f * rw, z, turn: flip * 90, y: 1.55, own: t.id });
      }
    } else {
      // As it has been arranged. What would stand here by itself is worked out first, and says what is done at each piece.
      const raws = new Map<PlacedProp, SetDown>();
      for (const r of rugs)
        raws.set(note('rug', { sp: { id: 'rug', shape: 'rug', w: r.w, d: r.d }, ...r, turn: 0 }, 0.02, false), {
          sp: { id: 'rug', shape: 'rug', w: r.w, d: r.d },
          ...r,
          turn: 0,
        });
      for (const at of sets) {
        const raw = madeOf(at.sp.shape, at.w, at.d);
        const y = at.sp.shape === 'clock' ? (arch ? 1.65 * (bp.storeyH / 2.8) : 1.65) : 0;
        raws.set(note(at.sp.shape, { ...at, y }, tallOf(raw), true), { ...at, raw });
      }
      const usual = pairsOf(here, mid, undefined, bp.kit);
      here.length = 0;
      const made = standArrangement<PlacedProp>({
        ...layout,
        mid,
        w: rw,
        d: rd,
        usual,
        things: mine,
        thing: (id) => belongs.thing(id),
        tall: (t) => tallOf(madeOf(t.shape as FurnShape, t.w, t.d)),
        floor: { minX: wCx - rw / 2 + 0.1, maxX: wCx + rw / 2 - 0.1, minZ: wCz - rd / 2 + 0.1, maxZ: wCz + rd / 2 - 0.1 },
        open: (q, h) => {
          const box = { id: '', ...localBox(q) };
          return ![...doorZones, ...shopfrontZones, ...stairZones, ...(h > 1.1 ? windowZones : [])].some((o) => overlaps2D(box, o, 0.02));
        },
      });
      noRoom.push(...made.noRoom.map((u) => ({ ...u, roomId: rm.id })));
      const seated = made.stood.some((s) => s.piece.of === 'chair');
      for (const { piece: p, thing, usual: was, like, lifted, h } of made.stood) {
        const at = { x: rm.rect.x + sign * p.x, z: rm.rect.z + sign * p.z, turn: p.turn + flip * 90, piece: p };
        const from = raws.get((was ?? like)!);
        const shape = (thing?.shape ?? p.of) as FurnShape;
        if (lifted) {
          const world = { x: wCx + p.x, z: wCz + p.z };
          const raw = shape === 'rug' ? rugParts(p.w, p.d, rugHex) : thing?.drawn ? [] : madeOf(shape, p.w, p.d, true);
          const it = thing?.drawn ? standOwn(thing.drawn, p, world) : standProp(plainShape(shape), raw, p, world);
          held.push({ ...it, h: it.h || h, roomId: rm.id, floorY: groundY + yOff });
          solids.push(...fallenSolids(it, groundY + yOff));
        } else if (thing?.drawn) putOwn(thing.drawn, at);
        else if (shape === 'rug') spread(at.x, at.z, p.w, p.d, { ...at, ...(thing ? { own: thing.id } : {}) });
        else {
          const sp: FurnSpec = thing
            ? specOf(thing, p.key)
            : from
              ? { ...from.sp, id: was ? from.sp.id : p.key }
              : { id: p.key, shape, w: p.w, d: p.d };
          if (!sp.station) {
            const station = stationFor(shape);
            if (station && !from) sp.station = station;
          }
          const raw = was && from?.raw && from.w === p.w && from.d === p.d ? from.raw : madeOf(shape, p.w, p.d);
          if (raw.length)
            put({ ...at, sp, w: p.w, d: p.d, raw, seated, ...(p.y !== undefined ? { y: p.y } : {}), ...(thing ? { own: thing.id } : {}) });
        }
      }
      standing.push(...awayPieces(made.away, labelOf).map((p) => ({ ...p, roomId: rm.id })));
    }
    const up = held.filter((p) => p.roomId === rm.id);
    for (const { it, piece } of pairsOf([...here, ...up], mid, labelOf, bp.kit)) {
      standing.push({ ...piece, roomId: rm.id });
      const drawn = pieceOf.get(it);
      if (drawn) drawn.key = piece.key;
    }

    /** Just off the wall that is at the back in the world. */
    function worldBack(off: number) {
      return flip ? maxZ - off : minZ + off;
    }
    /** From the world to how the building is drawn. */
    function localBox(q: Box2D): Box2D {
      const [x0, x1, z0, z1] = [sign * (q.minX - worldX), sign * (q.maxX - worldX), sign * (q.minZ - worldZ), sign * (q.maxZ - worldZ)];
      return { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) };
    }
  }

  /** Where the things of a room stand in the world, by name. */
  const thingsIn = (roomId: string, named: string) => {
    const turn = flip ? -1 : 1;
    const [xs, zs] = [(x: number) => worldX + turn * x, (z: number) => worldZ + turn * z];
    return placedAABBs.flatMap((b) => {
      if (b.roomId !== roomId || !b.id.startsWith(named)) return [];
      const [x0, x1, z0, z1] = [xs(b.minX), xs(b.maxX), zs(b.minZ), zs(b.maxZ)];
      return [{ id: b.id, minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) }];
    });
  };
  // The last of them, where there are more: the one beside the long sentences.
  const yardVol = bp.massing.volumes.filter((v) => v.role === 'yard').at(-1);
  const turn = flip ? -1 : 1;
  const yard = yardVol && {
    minX: worldX + turn * yardVol.x - yardVol.w / 2 + 0.2,
    maxX: worldX + turn * yardVol.x + yardVol.w / 2 - 0.2,
    minZ: worldZ + turn * yardVol.z - yardVol.d / 2 + 0.2,
    maxZ: worldZ + turn * yardVol.z + yardVol.d / 2 - 0.2,
    floorY: groundY + PLINTH_H,
  };
  return {
    parts: turnParts(parts, flip),
    solids,
    stations,
    rooms,
    surfaces,
    workProps,
    applianceDoors,
    throwPillows,
    placedAABBs,
    doorsByRoom,
    pews: bp.rooms.flatMap((rm) => thingsIn(rm.id, 'pew').map(({ id: _, ...b }) => ({ ...b, roomId: rm.id }))),
    visiting: bp.rooms.flatMap((rm) => thingsIn(rm.id, 'visiting-chair').map((b) => ({ ...b, roomId: rm.id }))),
    yard: yard ?? null,
    unplaced: noRoom,
    standing,
    builtIn,
    lifted: held,
    cells: bp.rooms.flatMap((rm) => cellsAmong(thingsIn(rm.id, 'cell-')).map((c) => ({ ...c, roomId: rm.id }))),
    benches: bp.rooms.flatMap((rm) => {
      const it = benchAmong(thingsIn(rm.id, ''));
      return it ? [{ ...it, roomId: rm.id }] : [];
    }),
  };
}

/**
 * Emit per-volume & segmented-ring colliders honoring `openSides` canopies, `courtyard` voids,
 * `bowl` arena gates, `drum` door arcs, double-height mezzanine slabs, and spiral/grand stair ramps.
 */
function composableWallSolids(bp: BuildingBlueprint, worldX: number, worldZ: number, groundY = 0): WorldAABB[] {
  const fH = bp.storeyH;
  const flip = bp.front === 'north';
  const solids: WorldAABB[] = [];
  const pushBox = (lx0: number, lx1: number, lz0: number, lz1: number, baseY: number, heightM: number) => {
    if (lx1 - lx0 < 0.06 || lz1 - lz0 < 0.06) return;
    const minX = flip ? worldX - lx1 : worldX + lx0;
    const maxX = flip ? worldX - lx0 : worldX + lx1;
    const minZ = flip ? worldZ - lz1 : worldZ + lz0;
    const maxZ = flip ? worldZ - lz0 : worldZ + lz1;
    solids.push({ minX, maxX, minZ, maxZ, baseM: baseY, heightM });
  };
  const angleDiff = (a: number, b: number) => {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  };

  for (const vol of bp.massing.volumes) {
    const baseSt = vol.baseStorey ?? 0;
    const baseY = groundY + PLINTH_H + baseSt * fH;
    const vh = vol.storeys * fH;

    // 1. Courtyard void: walkable open ground slab only.
    if (vol.isVoid || vol.kind === 'courtyard') {
      pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, vol.z - vol.d / 2, vol.z + vol.d / 2, groundY, PLINTH_H);
      if (vol.role === 'yard') for (const f of yardFence(bp, vol)) pushBox(f.x - f.w / 2, f.x + f.w / 2, f.z - f.d / 2, f.z + f.d / 2, baseY, YARD_H);
      continue;
    }

    // 2. Round / Polygonal Drum: floor slab + segmented ring wall skipping doorway arc.
    if (vol.kind === 'drum') {
      const rx = vol.w / 2;
      const rz = vol.d / 2;
      const n = Math.max(16, vol.sides ?? 16);
      const midScale = (1 + (vol.taper ?? 0.96)) / 2;
      pushBox(vol.x - rx * 0.95, vol.x + rx * 0.95, vol.z - rz * 0.95, vol.z + rz * 0.95, groundY, PLINTH_H);
      const scx = vol.x - rx * 0.35;
      const scz = vol.z - rz * 0.25;
      const rHole = 0.85;
      for (let lv = 1; lv < vol.storeys; lv++) {
        if (!vol.doubleHeight) {
          if (vol.stairKind === 'spiral') {
            const rects = splitSlabAroundHole(vol.x - rx * 0.85, vol.x + rx * 0.85, vol.z - rz * 0.85, vol.z + rz * 0.85, {
              minX: scx - rHole,
              maxX: scx + rHole,
              minZ: scz - rHole,
              maxZ: scz + rHole,
            });
            for (const r of rects) pushBox(r.minX, r.maxX, r.minZ, r.maxZ, baseY + lv * fH - 0.1, 0.1);
          } else {
            pushBox(vol.x - rx * 0.85, vol.x + rx * 0.85, vol.z - rz * 0.85, vol.z + rz * 0.85, baseY + lv * fH - 0.1, 0.1);
          }
        }
      }
      if (vol.stairKind === 'spiral' && vol.storeys > 1) {
        const flipDir = (dir: 'n' | 's' | 'e' | 'w'): 'n' | 's' | 'e' | 'w' => (flip ? ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[dir] : dir);
        const pushRamp = (
          lx0: number,
          lx1: number,
          lz0: number,
          lz1: number,
          rBaseY: number,
          dir: 'n' | 's' | 'e' | 'w',
          low: number,
          high: number,
        ) => {
          solids.push({
            minX: flip ? worldX - lx1 : worldX + lx0,
            maxX: flip ? worldX - lx0 : worldX + lx1,
            minZ: flip ? worldZ - lz1 : worldZ + lz0,
            maxZ: flip ? worldZ - lz0 : worldZ + lz1,
            baseM: rBaseY,
            heightM: high,
            ramp: { to: flipDir(dir), low, high },
          });
        };
        for (let lv = 0; lv < vol.storeys - 1; lv++) {
          const rBaseY = baseY + lv * fH;
          // 4 connected quarter-turn ramps around the newel post climbing E -> N -> W -> S cleanly to the split slab opening.
          pushRamp(scx + 0.14, scx + rHole, scz - 0.14, scz + rHole, rBaseY, 'n', 0, fH * 0.25);
          pushRamp(scx - 0.14, scx + rHole, scz - rHole, scz - 0.14, rBaseY, 'w', fH * 0.25, fH * 0.5);
          pushRamp(scx - rHole, scx - 0.14, scz - rHole, scz + 0.14, rBaseY, 's', fH * 0.5, fH * 0.75);
          pushRamp(scx - rHole, scx + 0.14, scz + 0.14, scz + rHole, rBaseY, 'e', fH * 0.75, fH);
        }
      }
      const hasDoor = vol.role === 'main' || vol.role === 'grand-hall' || vol.role === 'tower' || bp.massing.volumes.length === 1;
      const doorW = Math.max(1.4, Math.min(1.9, Math.min(vol.w, vol.d) * 0.3));
      const doorGapAngle = Math.max(0.32, doorW / (2 * Math.max(1.5, (rx + rz) / 2)) + (Math.PI / n) * 0.72);
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2 + Math.PI / 2 - Math.PI / n;
        const a1 = a0 + (Math.PI * 2) / n;
        const midA = (a0 + a1) / 2;
        if (hasDoor && angleDiff(midA, Math.PI / 2) < doorGapAngle) continue;
        const x0 = vol.x + Math.cos(a0) * rx * midScale;
        const z0 = vol.z + Math.sin(a0) * rz * midScale;
        const x1 = vol.x + Math.cos(a1) * rx * midScale;
        const z1 = vol.z + Math.sin(a1) * rz * midScale;
        const bw = Math.max(WALL_T, Math.abs(x1 - x0) * 0.5 + WALL_T * 0.35);
        const bd = Math.max(WALL_T, Math.abs(z1 - z0) * 0.5 + WALL_T * 0.35);
        for (const t of [0.25, 0.75]) {
          const sx = x0 + (x1 - x0) * t;
          const sz = z0 + (z1 - z0) * t;
          pushBox(sx - bw / 2, sx + bw / 2, sz - bd / 2, sz + bd / 2, baseY, vh);
        }
      }
      continue;
    }

    // 3. Open-sided Canopy: floor slab + thin corner posts + walls only on non-open sides.
    if (vol.kind === 'canopy') {
      pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, vol.z - vol.d / 2, vol.z + vol.d / 2, groundY, PLINTH_H);
      const open = new Set(vol.openSides ?? ['s', 'e', 'w']);
      const ps = 0.24;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = vol.x + sx * (vol.w / 2 - ps / 2 - 0.06);
          const pz = vol.z + sz * (vol.d / 2 - ps / 2 - 0.06);
          pushBox(px - ps / 2, px + ps / 2, pz - ps / 2, pz + ps / 2, baseY, vh);
        }
      }
      if (!open.has('n')) pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, vol.z - vol.d / 2, vol.z - vol.d / 2 + WALL_T, baseY, vh);
      if (!open.has('s')) pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, vol.z + vol.d / 2 - WALL_T, vol.z + vol.d / 2, baseY, vh);
      if (!open.has('w')) pushBox(vol.x - vol.w / 2, vol.x - vol.w / 2 + WALL_T, vol.z - vol.d / 2, vol.z + vol.d / 2, baseY, vh);
      if (!open.has('e')) pushBox(vol.x + vol.w / 2 - WALL_T, vol.x + vol.w / 2, vol.z - vol.d / 2, vol.z + vol.d / 2, baseY, vh);
      continue;
    }

    // 4. Open-center Bowl (stadium/arena): open pitch floor + outer wall ring split around south gate.
    if (vol.kind === 'bowl') {
      const rx = vol.w / 2;
      const rz = vol.d / 2;
      const n = Math.max(8, vol.sides ?? 12);
      const innerR = vol.innerRatio ?? 0.52;
      const rMid = (innerR + 1) / 2;
      pushBox(vol.x - rx * innerR, vol.x + rx * innerR, vol.z - rz * innerR, vol.z + rz * innerR, groundY, PLINTH_H);
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2 + Math.PI / 2 - Math.PI / n;
        const a1 = a0 + (Math.PI * 2) / n;
        const midA = (a0 + a1) / 2;
        if (angleDiff(midA, Math.PI / 2) < (Math.PI / n) * 0.95) continue;
        const mx = vol.x + Math.cos(midA) * rx * rMid;
        const mz = vol.z + Math.sin(midA) * rz * rMid;
        const segW = Math.max(1.2, ((2 * Math.PI) / n) * rx * rMid * 0.65);
        const segD = Math.max(0.8, Math.min(rx, rz) * (1 - innerR) * 0.85);
        const swap = Math.abs(Math.cos(midA)) > Math.abs(Math.sin(midA));
        const bw = swap ? segD : segW;
        const bd = swap ? segW : segD;
        pushBox(mx - bw / 2, mx + bw / 2, mz - bd / 2, mz + bd / 2, baseY, vh);
      }
      continue;
    }

    // 5. Rectangular wing / keep / gatehouse / nave / cellblock.
    pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, vol.z - vol.d / 2, vol.z + vol.d / 2, groundY, PLINTH_H);
    const open = new Set(vol.openSides ?? []);
    const isMainDoorFace =
      vol.z + vol.d / 2 >= bp.footprint.d / 2 - 0.6 ||
      vol.role === 'main' ||
      vol.role === 'keep' ||
      vol.role === 'nave' ||
      vol.role === 'belltower' ||
      vol.role === 'ticket-office' ||
      vol.role === 'courtroom' ||
      vol.role === 'grand-hall';
    const emitEW = (side: 'n' | 's', z0: number, z1: number, hasDoor: boolean, doorOffset = 0) => {
      if (open.has(side)) {
        const gapHalf = Math.min(vol.w * 0.28, 1.5);
        pushBox(vol.x - vol.w / 2, vol.x - gapHalf, z0, z1, baseY, vh);
        pushBox(vol.x + gapHalf, vol.x + vol.w / 2, z0, z1, baseY, vh);
        return;
      }
      if (hasDoor) {
        const gapHalf = Math.min(vol.w * 0.22, vol.role === 'ticket-office' || vol.role === 'lobby' || vol.role === 'cellblock' ? 0.75 : 0.95);
        const dc = Math.max(vol.x - vol.w / 2 + gapHalf + 0.12, Math.min(vol.x + vol.w / 2 - gapHalf - 0.12, vol.x + doorOffset));
        pushBox(vol.x - vol.w / 2, dc - gapHalf, z0, z1, baseY, vh);
        pushBox(dc + gapHalf, vol.x + vol.w / 2, z0, z1, baseY, vh);
        return;
      }
      pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, z0, z1, baseY, vh);
    };
    const emitNS = (side: 'w' | 'e', x0: number, x1: number, hasDoor: boolean, aside = 0) => {
      if (open.has(side)) return;
      if (hasDoor) {
        const gapHalf = 0.75;
        pushBox(x0, x1, vol.z - vol.d / 2, vol.z + aside - gapHalf, baseY, vh);
        pushBox(x0, x1, vol.z + aside + gapHalf, vol.z + vol.d / 2, baseY, vh);
        return;
      }
      pushBox(x0, x1, vol.z - vol.d / 2, vol.z + vol.d / 2, baseY, vh);
    };
    // Center courthouse courtroom's south doorway at x=0 right behind the front portico.
    const southDoorOff = vol.role === 'courtroom' ? -vol.x : 0;
    const yard = vol.role === 'cellblock' ? yardSide(bp) : null;
    emitEW('s', vol.z + vol.d / 2 - WALL_T, vol.z + vol.d / 2, vol.doorSides?.includes('s') ?? (isMainDoorFace || yard === 's'), southDoorOff);
    emitEW(
      'n',
      vol.z - vol.d / 2,
      vol.z - vol.d / 2 + WALL_T,
      vol.doorSides?.includes('n') ?? (vol.role === 'lobby' || vol.role === 'belltower' || yard === 'n'),
    );
    emitNS('w', vol.x - vol.w / 2, vol.x - vol.w / 2 + WALL_T, vol.doorSides?.includes('w') ?? (vol.role === 'wing' || vol.role === 'cellblock'));
    emitNS(
      'e',
      vol.x + vol.w / 2 - WALL_T,
      vol.x + vol.w / 2,
      vol.doorSides?.includes('e') ?? (vol.role === 'wing' || vol.role === 'courtroom'),
      vol.role === 'courtroom' ? cellsBeside(bp, vol) : 0,
    );

    for (let lv = 1; lv < vol.storeys; lv++) {
      const y0 = baseY + lv * fH;
      if (vol.doubleHeight && vol.mezzanine) {
        const mw = vol.mezzanine === 'east' || vol.mezzanine === 'west' ? vol.w * 0.42 : vol.w - 0.16;
        const md = vol.mezzanine === 'north' || vol.mezzanine === 'south' ? vol.d * 0.44 : vol.d - 0.16;
        const mx = vol.mezzanine === 'east' ? vol.x + vol.w / 2 - mw / 2 : vol.mezzanine === 'west' ? vol.x - vol.w / 2 + mw / 2 : vol.x;
        const mz = vol.mezzanine === 'south' ? vol.z + vol.d / 2 - md / 2 : vol.mezzanine === 'north' ? vol.z - vol.d / 2 + md / 2 : vol.z;
        pushBox(mx - mw / 2, mx + mw / 2, mz - md / 2, mz + md / 2, y0 - 0.1, 0.1);
      } else if (!vol.doubleHeight) {
        pushBox(vol.x - vol.w / 2 + WALL_T, vol.x + vol.w / 2 - WALL_T, vol.z - vol.d / 2 + WALL_T, vol.z + vol.d / 2 - WALL_T, y0 - 0.1, 0.1);
      }
    }
    // Walkable roof slab for keep/curtain/gatehouse and flat/crenellated/green/sawtooth roofs.
    if (vol.roof && vol.roof !== 'open') {
      const roofCapH = vol.roof === 'crenellated' ? 0.26 : vol.roof === 'flat' || vol.roof === 'green' || vol.roof === 'sawtooth' ? 0.24 : 0.1;
      pushBox(vol.x - vol.w / 2, vol.x + vol.w / 2, vol.z - vol.d / 2, vol.z + vol.d / 2, baseY + vh, roofCapH);
    }
    // Walkable grand stair ramp inside double-height halls
    if (
      vol.storeys > 1 &&
      (vol.stairKind === 'grand' || bp.massing.stairKind === 'grand') &&
      (vol.role === 'grand-hall' || vol.role === 'keep' || vol.role === 'courtroom')
    ) {
      const { x: gx, z: sz0, run, w: gw } = grandStair(vol);
      const sz1 = sz0 - run;
      solids.push({
        minX: flip ? worldX - (gx + gw / 2) : worldX + (gx - gw / 2),
        maxX: flip ? worldX - (gx - gw / 2) : worldX + (gx + gw / 2),
        minZ: flip ? worldZ - sz0 : worldZ + sz1,
        maxZ: flip ? worldZ - sz1 : worldZ + sz0,
        baseM: baseY,
        heightM: fH,
        ramp: { to: flip ? 's' : 'n', low: 0, high: fH },
      });
    }
  }
  return solids;
}

/**
 * Emit exterior perimeter wall colliders split around real street-side (and optional rear) doorways,
 * allowing the player and NPCs to walk straight into full-sized modular work buildings and trigger cutaway.
 */
export function perimeterWallSolids(bp: BuildingBlueprint, worldX: number, worldZ: number, groundY = 0): WorldAABB[] {
  if (isComposableArchetype(bp)) return composableWallSolids(bp, worldX, worldZ, groundY);
  const { w, d } = bp.footprint;
  const fH = bp.storeyH;
  const h = bp.storeys * fH + PLINTH_H;
  const flip = bp.front === 'north';
  const solids: WorldAABB[] = [];
  const pushBox = (lx0: number, lx1: number, lz0: number, lz1: number, baseY = groundY, heightM = h) => {
    if (lx1 - lx0 < 0.08 || lz1 - lz0 < 0.08) return;
    const minX = flip ? worldX - lx1 : worldX + lx0;
    const maxX = flip ? worldX - lx0 : worldX + lx1;
    const minZ = flip ? worldZ - lz1 : worldZ + lz0;
    const maxZ = flip ? worldZ - lz0 : worldZ + lz1;
    solids.push({ minX, maxX, minZ, maxZ, baseM: baseY, heightM });
  };
  const splitEW = (side: 's' | 'n', z0: number, z1: number) => {
    const ops = bp.doors.filter((o) => o.storey === 0 && o.side === side).sort((a, b) => a.offset - b.offset);
    let cursor = -w / 2;
    for (const op of ops) {
      const gapHalf = Math.max(0.65, op.w / 2);
      const a = Math.max(-w / 2, op.offset - gapHalf);
      const b = Math.min(w / 2, op.offset + gapHalf);
      pushBox(cursor, a, z0, z1);
      cursor = Math.max(cursor, b);
    }
    pushBox(cursor, w / 2, z0, z1);
  };
  // Ground plinth floor slab so players stand cleanly on y = groundY + PLINTH_H inside buildings
  pushBox(-w / 2, w / 2, -d / 2, d / 2, groundY, PLINTH_H);
  // Roof slab for `roofOf(placeId)` and roof-top walking (aligned flush with flat roof cap top at roofY + 0.32).
  const flatCapH = bp.roof === 'flat' || bp.roof === 'green' || bp.roof === 'sawtooth' ? 0.32 : 0.1;
  pushBox(-w / 2, w / 2, -d / 2, d / 2, groundY + PLINTH_H + bp.storeys * fH, flatCapH);

  // Exterior perimeter walls (split around ground-floor doors)
  splitEW('s', d / 2 - WALL_T, d / 2);
  splitEW('n', -d / 2, -d / 2 + WALL_T);
  pushBox(-w / 2, -w / 2 + WALL_T, -d / 2, d / 2);
  pushBox(w / 2 - WALL_T, w / 2, -d / 2, d / 2);

  // Interior room partitions (split leaving >= 1.15 m doorways), upper-storey slabs with stairwell hole, guardrails, and ramp stairs
  const stair = modularStairSpec(bp);
  const maxStairLv = maxStairStoreyOf(bp);
  for (let lv = 0; lv < bp.storeys; lv++) {
    const y0 = groundY + PLINTH_H + lv * fH;
    if (lv > 0) {
      if (lv <= maxStairLv && stair) {
        const rects = splitSlabAroundHole(-w / 2 + WALL_T, w / 2 - WALL_T, -d / 2 + WALL_T, d / 2 - WALL_T, stair.well);
        for (const r of rects) pushBox(r.minX, r.maxX, r.minZ, r.maxZ, y0 - 0.1, 0.1);
        // Solid stairwell guardrail on east edge; south edge closed only on topmost landing (north topLanding stays open).
        pushBox(stair.well.maxX, stair.well.maxX + 0.08, stair.well.minZ, stair.well.maxZ + 0.08, y0, 0.95);
        if (lv === maxStairLv) {
          pushBox(stair.well.minX, stair.well.maxX + 0.08, stair.well.maxZ, stair.well.maxZ + 0.08, y0, 0.95);
        }
      } else {
        pushBox(-w / 2 + WALL_T, w / 2 - WALL_T, -d / 2 + WALL_T, d / 2 - WALL_T, y0 - 0.1, 0.1);
      }
    }
    const storeyRooms = bp.rooms.filter((r) => r.storey === lv);
    if (storeyRooms.length > 1) {
      const seenEdges = new Set<string>();
      const stairClear =
        stair && (lv < maxStairLv || (lv > 0 && lv <= maxStairLv))
          ? {
              minX: stair.well.minX - 0.2,
              maxX: stair.well.maxX + 0.35,
              minZ: stair.topLanding.minZ,
              maxZ: stair.bottomLanding.maxZ,
            }
          : null;
      const trimForExtDoors = (xRight: number, z0: number, z1: number): [number, number] => {
        if (lv !== 0) return [z0, z1];
        let a = z0;
        let b = z1;
        for (const op of bp.doors) {
          if (op.storey !== 0) continue;
          const clr = Math.max(0.9, op.w / 2 + 0.36);
          if (Math.abs(xRight - op.offset) >= clr) continue;
          if (op.side === 's' && b > d / 2 - WALL_T - 1.15) b = Math.min(b, d / 2 - WALL_T - 1.15);
          if (op.side === 'n' && a < -d / 2 + WALL_T + 1.15) a = Math.max(a, -d / 2 + WALL_T + 1.15);
        }
        return [a, b];
      };
      for (const rm of storeyRooms) {
        const xRight = rm.rect.x + rm.rect.w / 2;
        const zBack = rm.rect.z - rm.rect.d / 2;
        if (xRight < w / 2 - 0.55) {
          const ek = `v:${xRight.toFixed(1)}:${rm.rect.z.toFixed(1)}`;
          if (!seenEdges.has(ek)) {
            seenEdges.add(ek);
            const segLen = Math.max(0.2, (rm.rect.d - 1.3) / 2);
            const zA0 = rm.rect.z - rm.rect.d / 2;
            const zA1 = zA0 + segLen;
            const zB1 = rm.rect.z + rm.rect.d / 2;
            const zB0 = zB1 - segLen;
            if (stairClear && xRight >= stairClear.minX && xRight <= stairClear.maxX) {
              const [a0, a1] = trimForExtDoors(xRight, zA0, Math.min(zA1, stairClear.minZ));
              const [b0, b1] = trimForExtDoors(xRight, Math.max(zB0, stairClear.maxZ), zB1);
              pushBox(xRight - INNER_WALL_T / 2, xRight + INNER_WALL_T / 2, a0, a1, y0, fH - 0.12);
              pushBox(xRight - INNER_WALL_T / 2, xRight + INNER_WALL_T / 2, b0, b1, y0, fH - 0.12);
            } else {
              const [a0, a1] = trimForExtDoors(xRight, zA0, zA1);
              const [b0, b1] = trimForExtDoors(xRight, zB0, zB1);
              pushBox(xRight - INNER_WALL_T / 2, xRight + INNER_WALL_T / 2, a0, a1, y0, fH - 0.12);
              pushBox(xRight - INNER_WALL_T / 2, xRight + INNER_WALL_T / 2, b0, b1, y0, fH - 0.12);
            }
          }
        }
        if (zBack > -d / 2 + 0.55) {
          const ek = `h:${zBack.toFixed(1)}:${rm.rect.x.toFixed(1)}`;
          if (!seenEdges.has(ek)) {
            seenEdges.add(ek);
            const segLen = Math.max(0.2, (rm.rect.w - 1.3) / 2);
            const xA0 = rm.rect.x - rm.rect.w / 2;
            const xA1 = xA0 + segLen;
            const xB1 = rm.rect.x + rm.rect.w / 2;
            const xB0 = xB1 - segLen;
            if (stairClear && zBack >= stairClear.minZ && zBack <= stairClear.maxZ) {
              pushBox(Math.max(xA0, stairClear.maxX), xA1, zBack - INNER_WALL_T / 2, zBack + INNER_WALL_T / 2, y0, fH - 0.12);
              pushBox(Math.max(xB0, stairClear.maxX), xB1, zBack - INNER_WALL_T / 2, zBack + INNER_WALL_T / 2, y0, fH - 0.12);
            } else {
              pushBox(xA0, xA1, zBack - INNER_WALL_T / 2, zBack + INNER_WALL_T / 2, y0, fH - 0.12);
              pushBox(xB0, xB1, zBack - INNER_WALL_T / 2, zBack + INNER_WALL_T / 2, y0, fH - 0.12);
            }
          }
        }
      }
    }
    if (lv < maxStairLv && stair) {
      const minX = flip ? worldX - stair.maxX : worldX + stair.minX;
      const maxX = flip ? worldX - stair.minX : worldX + stair.maxX;
      const minZ = flip ? worldZ - stair.startZ : worldZ + stair.endZ;
      const maxZ = flip ? worldZ - stair.endZ : worldZ + stair.startZ;
      solids.push({
        minX,
        maxX,
        minZ,
        maxZ,
        baseM: y0,
        heightM: fH,
        ramp: { to: flip ? 's' : 'n', low: 0, high: fH },
      });
    }
  }
  return solids;
}
