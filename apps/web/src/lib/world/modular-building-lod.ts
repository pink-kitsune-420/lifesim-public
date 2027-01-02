// Extracted from modular-building.ts (safe-refactor slice; original file re-exports all public symbols).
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

/** One thing to put down in a room, measured as the building is drawn: from its middle, with its front to the south. */
export interface SetDown {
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

export interface Box2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const WALL_T = 0.22;
export const INNER_WALL_T = 0.14;
export const PLINTH_H = 0.3;
const GLASS_TINT = '#9bc4da';

export function tag(parts: PropPart[], houseLayer: NonNullable<PropPart['houseLayer']>): PropPart[] {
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
export function midWindowTone(bp: BuildingBlueprint): string {
  return isDressed(bp)
    ? blendHex(shade(interiorWallToneForKit(bp.kit), -0.3), GLASS_TINT, 0.3)
    : blendHex(interiorWallToneForKit(bp.kit), GLASS_TINT, 0.48);
}

/** Gives every window its own number, so that its light can go on and off by the clock. */
export function withPanes(parts: PropPart[], bp: BuildingBlueprint): PropPart[] {
  const tone = midWindowTone(bp);
  for (const p of parts) if (p.glass || (p.c === tone && p.s === 'box')) p.pane = paneNumber(p.x, p.y, p.z, p.w, p.d);
  return parts;
}

/** How far up a judge sits. */
export const JUDGE_STEP = 0.48;
export const YARD_H = 2.6;
export const yardGround = (bp: BuildingBlueprint, vol: MassingVolume): string =>
  vol.role === 'yard' ? (bp.kit === 'medieval' ? '#a3967f' : '#a7a8a4') : bp.kit === 'medieval' ? '#a89f8f' : '#8fba74';
/** The sides of a prison yard that no wall of the building closes. */
export function yardFence(bp: BuildingBlueprint, vol: MassingVolume): { x: number; z: number; w: number; d: number }[] {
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
export function yardParts(bp: BuildingBlueprint, vol: MassingVolume): PropPart[] {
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

export function windowStyleForBlueprint(bp: BuildingBlueprint): 'none' | 'shutters' | 'glass' | 'ribbon' | 'stained' | 'boards' {
  if (bp.kit === 'primitive') return 'none';
  if (bp.stylePack.windowStyle === 'shutters') return 'shutters';
  if (bp.stylePack.windowStyle === 'ribbon') return 'ribbon';
  if (bp.stylePack.windowStyle === 'stained') return 'stained';
  if (bp.stylePack.windowStyle === 'boards') return 'boards';
  return 'glass';
}

export function eraVolumeAccents(bp: BuildingBlueprint, vol: MassingVolume, topY: number, named = false): PropPart[] {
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
export const laid = (p: PropPart, look: WallLook): PropPart => (look.finish ? { ...p, finish: look.finish } : p);
/** Round towers of stone show it, in the kits that have the look. */
export const drumLook = (bp: BuildingBlueprint, vol: MassingVolume, colour: string): WallLook =>
  canDress(bp) && vol.wallStyle === 'stone' ? { colour, finish: bp.kit === 'medieval' ? 'rubble' : 'ashlar' } : { colour };

/** A court or a theatre has no use for a factory's chimney, whatever the town around it. */
export const worksBySteam = (bp: BuildingBlueprint): boolean =>
  !['courthouse-jail', 'casino-theatre', 'courtyard-mansion', 'stadium-arena', 'guildhall'].includes(bp.archetype);

/** How much narrower than its foot a tower is where its roof sits. */
export const capShare = (vol: MassingVolume): number => (1 + (vol.taper ?? 0.96)) / 2;

/** What battlements and eaves are made of: on a tower of stone, stone. */
export const capColour = (bp: BuildingBlueprint, vol: MassingVolume): string =>
  canDress(bp) && vol.wallStyle === 'stone' ? shade(vol.wallColor ?? bp.wallColor, vol.wallColor ? 0.08 : -0.2) : bp.trimColor;

/** The painted board of a large building, hung before whatever stands furthest out over its door. */
export function boardAt(bp: BuildingBlueprint, front: number): PropPart[] {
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
export function opensWall(bp: BuildingBlueprint, stair: ReturnType<typeof modularStairSpec>) {
  return (o: BlueprintOpening): boolean => {
    if (o.kind !== 'window') return true;
    if (o.side === 'w' && stair && o.offset + o.w / 2 >= stair.endZ - 0.25 && o.offset - o.w / 2 <= stair.startZ + 0.25) return false;
    return !(o.side === 'n' && o.storey === 0 && bp.footprint.d <= 8.5);
  };
}

/** The board for a name on buildings that aren't dressed by `frontParts`. */
export function plainBoard(bp: BuildingBlueprint): PropPart[] {
  const { w, d } = bp.footprint;
  const boardY = bp.scaleTraditionId && bp.scaleTraditionId !== 'standard' ? Math.min(2.78, PLINTH_H + bp.storeyH - 0.72) : 2.78;
  return [{ ...box(0, boardY, d / 2 + 0.08, Math.min(w - 0.6, 5.8), 0.62, 0.16, shade(bp.trimColor, -0.45)), board: true }];
}

/** Build one exterior wall segment split cleanly around its real door & window openings. */
export function buildSplitWall(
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
export function floorToneForKit(kit: BuildingBlueprint['kit']): string {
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
export function interiorWallToneForKit(kit: BuildingBlueprint['kit']): string {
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
export function rugColorFor(kit: BuildingBlueprint['kit'], roomKind: string): string {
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
