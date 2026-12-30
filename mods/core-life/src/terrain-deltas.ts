// Setting-free sparse terrain deltas, geological strata & multi-layer underground spaces.
// Keeps procedural `landPatch()` as zero-cost base terrain and persists only edited 2 m x 2 m cells
// via replayable `world.terrain.edit` events (permanent world edits, NOT noise).
// Pure deterministic FNV-1a hashing — NEVER mutates `game.rng`.

import type { Game, Id, Json, ModApi, World } from '@lifesim/engine';
import { groundsOf } from './grounds';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef } from './world-verbs';

export const TERRAIN_DELTAS_FLAG = 'terrainDeltas';
export const TERRAIN_CHUNK_METRES = 192;
export const TERRAIN_CELL_M = 2;
export const TERRAIN_CHUNK_CELLS = TERRAIN_CHUNK_METRES / TERRAIN_CELL_M; // 96
export const TERRAIN_LAYER_HEIGHT_M = 3.0;
export const MIN_TERRAIN_LAYER = -3;
export const MAX_SURFACE_DIG_MM = 3600;
export const MAX_SURFACE_FILL_MM = 2000;
export const UNSUPPORTED_TUNNEL_SPAN = 2;

export type TerrainEditOp = 'dig' | 'fill' | 'grade' | 'shore' | 'pave';

export type TerrainMaterialId =
  | 'topsoil'
  | 'clay'
  | 'sand'
  | 'gravel'
  | 'limestone'
  | 'bedrock'
  | 'iron-ore'
  | 'coal-seam'
  | 'crystal-seam'
  | 'cobble'
  | 'asphalt'
  | 'concrete'
  | 'timber-shoring'
  | 'masonry-shoring'
  | 'steel-shoring';

export type ShoringMaterialId = 'timber-shoring' | 'masonry-shoring' | 'steel-shoring';

export type UndergroundKind = 'pit' | 'trench' | 'quarry' | 'cellar' | 'shaft' | 'tunnel' | 'utility-corridor';

export interface TerrainEditEvent {
  cx: number;
  cy: number;
  gx: number;
  gz: number;
  layer: number;
  op: TerrainEditOp;
  material: TerrainMaterialId;
  depthMm: number;
  actorId: Id;
}

export interface TerrainCellDelta {
  /** Signed vertical offset in mm relative to layer floor (negative = dug down, positive = filled/mounded). */
  depthMm: number;
  material: TerrainMaterialId;
  shored?: boolean;
  shoringMaterial?: ShoringMaterialId;
  kind?: UndergroundKind;
  paved?: boolean;
  editedAt?: number;
}

/** Chunk key (`"cx:cy"`) -> cell key (`"gx:gz:layer"`) -> compact delta record. */
export type TerrainDeltasState = Record<string, Record<string, TerrainCellDelta>>;

export interface StratumSample {
  material: TerrainMaterialId;
  colorHex: string;
  hardness: number;
  depthMinM: number;
  depthMaxM: number;
}

export interface UndergroundFloorHit {
  floorY: number;
  ceilingY: number | null;
  layer: number;
  cell: TerrainCellDelta;
}

export interface ShoringStatus {
  shored: boolean;
  stable: boolean;
  unsupportedSpan: number;
  recommendedMaterial: ShoringMaterialId;
}

export const TERRAIN_MATERIAL_COLORS: Readonly<Record<TerrainMaterialId, string>> = Object.freeze({
  topsoil: '#5a432c',
  clay: '#9a5f3e',
  sand: '#c9ad78',
  gravel: '#8c8982',
  limestone: '#b9b2a1',
  bedrock: '#595e66',
  'iron-ore': '#7a5244',
  'coal-seam': '#2f3136',
  'crystal-seam': '#68b7d4',
  cobble: '#8b867b',
  asphalt: '#45484f',
  concrete: '#b8bcc2',
  'timber-shoring': '#7f5631',
  'masonry-shoring': '#9c9487',
  'steel-shoring': '#6f7b87',
});

export const TERRAIN_MATERIAL_HARDNESS: Readonly<Record<TerrainMaterialId, number>> = Object.freeze({
  topsoil: 1,
  sand: 1,
  clay: 1.4,
  gravel: 1.6,
  limestone: 2.5,
  'coal-seam': 2.6,
  'iron-ore': 3.4,
  bedrock: 4.5,
  'crystal-seam': 3.8,
  cobble: 2.4,
  asphalt: 2.6,
  concrete: 3.2,
  'timber-shoring': 2.0,
  'masonry-shoring': 3.5,
  'steel-shoring': 4.8,
});

export function terrainMaterialColor(material: TerrainMaterialId): string {
  return TERRAIN_MATERIAL_COLORS[material] ?? '#595e66';
}

/** Pure deterministic FNV-1a 32-bit hash in `[0, 1)`. Never touches `game.rng`. */
function hash01(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function euclidMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

export function terrainChunkKey(cx: number, cy: number): string {
  return `${Math.trunc(cx)}:${Math.trunc(cy)}`;
}

export function terrainCellKey(gx: number, gz: number, layer = 0): string {
  return `${Math.trunc(gx)}:${Math.trunc(gz)}:${Math.trunc(layer)}`;
}

export function parseTerrainCellKey(key: string): { gx: number; gz: number; layer: number } | null {
  const parts = key.split(':');
  if (parts.length !== 3) return null;
  const gx = Number(parts[0]);
  const gz = Number(parts[1]);
  const layer = Number(parts[2]);
  if (!Number.isInteger(gx) || !Number.isInteger(gz) || !Number.isInteger(layer)) return null;
  return { gx, gz, layer };
}

/** Convert world metres `(x, z)` to chunk coords `(cx, cy)` and cell coords `(gx, gz)` in `0..95`. */
export function worldToTerrainCell(x: number, z: number): { cx: number; cy: number; gx: number; gz: number } {
  const cx = Math.floor(x / TERRAIN_CHUNK_METRES);
  const cy = Math.floor(z / TERRAIN_CHUNK_METRES);
  const lx = Math.floor(x / TERRAIN_CELL_M);
  const lz = Math.floor(z / TERRAIN_CELL_M);
  return { cx, cy, gx: euclidMod(lx, TERRAIN_CHUNK_CELLS), gz: euclidMod(lz, TERRAIN_CHUNK_CELLS) };
}

/** Return the world-metre center `(x, z)` of a terrain cell. */
export function terrainCellToWorld(cx: number, cy: number, gx: number, gz: number): { x: number; z: number } {
  return {
    x: cx * TERRAIN_CHUNK_METRES + (gx + 0.5) * TERRAIN_CELL_M,
    z: cy * TERRAIN_CHUNK_METRES + (gz + 0.5) * TERRAIN_CELL_M,
  };
}

/** Normalize a cell coordinate that may step outside `0..95` across chunk boundaries. */
export function normalizeTerrainCell(cx: number, cy: number, gx: number, gz: number): { cx: number; cy: number; gx: number; gz: number } {
  const dcx = Math.floor(gx / TERRAIN_CHUNK_CELLS);
  const dcy = Math.floor(gz / TERRAIN_CHUNK_CELLS);
  return {
    cx: cx + dcx,
    cy: cy + dcy,
    gx: euclidMod(gx, TERRAIN_CHUNK_CELLS),
    gz: euclidMod(gz, TERRAIN_CHUNK_CELLS),
  };
}

function worldGeologyBias(world: World): { arid: boolean; crystalRich: boolean } {
  const kit = String(world.flags.worldKit ?? '').toLowerCase();
  const groundKinds = Object.values(groundsOf(world))
    .map((g) => `${g.id} ${g.kit ?? ''}`.toLowerCase())
    .join(' ');
  const combined = `${kit} ${groundKinds}`;
  return {
    arid: /\b(martian|lunar|desert|arid|ruined)\b/.test(combined),
    crystalRich: /\b(arcane|fey|otherworld|lunar|martian|station)\b/.test(combined),
  };
}

/**
 * Deterministic geological stratum at `(cx, cy, gx, gz)` for a given positive depth in metres below surface.
 * Uses pure FNV-1a hashing — never mutates `game.rng`.
 */
export function strataAt(world: World, cx: number, cy: number, gx: number, gz: number, depthM: number): StratumSample {
  const d = Math.max(0, depthM);
  const { arid, crystalRich } = worldGeologyBias(world);
  const r1 = hash01(`strata:${world.seed}:${cx}:${cy}:${gx}:${gz}`);
  const rSeam = hash01(`seam:${world.seed}:${cx}:${cy}:${Math.floor(gx / 2)}:${Math.floor(gz / 2)}`);

  const make = (material: TerrainMaterialId, depthMinM: number, depthMaxM: number): StratumSample => ({
    material,
    colorHex: TERRAIN_MATERIAL_COLORS[material],
    hardness: TERRAIN_MATERIAL_HARDNESS[material],
    depthMinM,
    depthMaxM,
  });

  if (d < 0.8) {
    return make(arid ? 'sand' : 'topsoil', 0, 0.8);
  }
  if (d < 2.2) {
    if (arid) return make(r1 < 0.65 ? 'sand' : 'gravel', 0.8, 2.2);
    return make(r1 < 0.45 ? 'clay' : r1 < 0.78 ? 'sand' : 'gravel', 0.8, 2.2);
  }
  if (d < 4.5) {
    if (rSeam > 0.78) return make('coal-seam', 2.2, 4.5);
    return make(r1 < 0.68 ? 'limestone' : 'bedrock', 2.2, 4.5);
  }
  // Deep seam band (> 4.5 m)
  if (crystalRich && rSeam > 0.72) return make('crystal-seam', 4.5, 12);
  if (!crystalRich && rSeam > 0.88) return make('crystal-seam', 4.5, 12);
  if (rSeam > 0.56) return make('iron-ore', 4.5, 12);
  if (rSeam > 0.42) return make('coal-seam', 4.5, 12);
  return make('bedrock', 4.5, 12);
}

/** Return ordered geological stratum bands from surface (`0 m`) down to `maxDepthM` (default `9 m`). */
export function strataProfileAt(world: World, cx: number, cy: number, gx: number, gz: number, maxDepthM = 9): StratumSample[] {
  const probes = [0.2, 1.4, 3.2, 6.0];
  const out: StratumSample[] = [];
  for (const p of probes) {
    if (p > maxDepthM && out.length > 0) break;
    out.push(strataAt(world, cx, cy, gx, gz, p));
  }
  return out;
}

export function terrainDeltasOf(world: World): TerrainDeltasState | undefined {
  const raw = world.flags[TERRAIN_DELTAS_FLAG] as unknown as TerrainDeltasState | undefined;
  return raw && typeof raw === 'object' ? raw : undefined;
}

export function terrainChunkDeltasOf(world: World, cx: number, cy: number): Record<string, TerrainCellDelta> | undefined {
  const all = terrainDeltasOf(world);
  if (!all) return undefined;
  const ch = all[terrainChunkKey(cx, cy)];
  return ch && Object.keys(ch).length > 0 ? ch : undefined;
}

export function hasTerrainEditsInChunk(world: World, cx: number, cy: number): boolean {
  return terrainChunkDeltasOf(world, cx, cy) !== undefined;
}

/** Compact deterministic invalidation signature for a chunk's terrain deltas (`""` when untouched). */
export function terrainChunkSignature(world: World, cx: number, cy: number): string {
  const ch = terrainChunkDeltasOf(world, cx, cy);
  if (!ch) return '';
  const keys = Object.keys(ch).sort();
  return keys
    .map((k) => {
      const c = ch[k]!;
      return `${k}=${c.depthMm}:${c.material}:${c.shored ? 1 : 0}:${c.paved ? 1 : 0}`;
    })
    .join('|');
}

export function terrainDeltaAt(world: World, cx: number, cy: number, gx: number, gz: number, layer = 0): TerrainCellDelta | null {
  const ch = terrainChunkDeltasOf(world, cx, cy);
  if (!ch) return null;
  return ch[terrainCellKey(gx, gz, layer)] ?? null;
}

/** O(1) surface vertical offset (metres) at `(x, z)`. Returns `0` immediately on untouched worlds. */
export function terrainSurfaceOffsetAt(world: World, x: number, z: number): number {
  const all = terrainDeltasOf(world);
  if (!all) return 0;
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  const cell = all[terrainChunkKey(cx, cy)]?.[terrainCellKey(gx, gz, 0)];
  if (!cell) return 0;
  return clamp(cell.depthMm / 1000, -MAX_SURFACE_DIG_MM / 1000, MAX_SURFACE_FILL_MM / 1000);
}

/** Check whether `(x, z)` lies inside an excavated underground layer (`-1..-3`) compatible with `feetY`. */
export function undergroundFloorAt(world: World, x: number, z: number, baseGroundY: number, feetY: number): UndergroundFloorHit | null {
  const all = terrainDeltasOf(world);
  if (!all) return null;
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  const ch = all[terrainChunkKey(cx, cy)];
  if (!ch) return null;

  for (let layer = -1; layer >= MIN_TERRAIN_LAYER; layer--) {
    const cell = ch[terrainCellKey(gx, gz, layer)];
    if (!cell) continue;
    const floorY = baseGroundY + layer * TERRAIN_LAYER_HEIGHT_M;
    if (feetY >= floorY - 0.8 && feetY <= floorY + TERRAIN_LAYER_HEIGHT_M * 0.85) {
      const aboveOpen = layer === -1 ? (ch[terrainCellKey(gx, gz, 0)]?.depthMm ?? 0) <= -2200 : !!ch[terrainCellKey(gx, gz, layer + 1)];
      return {
        floorY,
        ceilingY: aboveOpen ? null : floorY + 2.65,
        layer,
        cell,
      };
    }
  }
  return null;
}

export function recommendedShoringForWorld(world: World): ShoringMaterialId {
  const kit = String(world.flags.worldKit ?? '').toLowerCase();
  if (kit === 'primitive' || kit === 'medieval' || kit === 'ruined') return 'timber-shoring';
  if (kit === 'industrial' || kit === 'steampunk' || kit === 'arcane' || kit === 'fey') return 'masonry-shoring';
  return 'steel-shoring';
}

/** Count connected unshored cells on `layer < 0` around `(cx, cy, gx, gz)` to assess tunnel stability. */
export function shoringStatusAt(world: World, cx: number, cy: number, gx: number, gz: number, layer: number): ShoringStatus {
  const recommendedMaterial = recommendedShoringForWorld(world);
  if (layer >= 0) {
    return { shored: true, stable: true, unsupportedSpan: 0, recommendedMaterial };
  }
  const start = terrainDeltaAt(world, cx, cy, gx, gz, layer);
  if (!start) {
    return { shored: false, stable: true, unsupportedSpan: 0, recommendedMaterial };
  }
  if (start.shored) {
    return { shored: true, stable: true, unsupportedSpan: 0, recommendedMaterial };
  }

  const visited = new Set<string>();
  const queue: { cx: number; cy: number; gx: number; gz: number }[] = [{ cx, cy, gx, gz }];
  const maxCheck = UNSUPPORTED_TUNNEL_SPAN + 2;
  let unshoredCount = 0;

  while (queue.length > 0 && unshoredCount < maxCheck) {
    const cur = queue.shift()!;
    const key = `${cur.cx}:${cur.cy}:${cur.gx}:${cur.gz}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const cell = terrainDeltaAt(world, cur.cx, cur.cy, cur.gx, cur.gz, layer);
    if (!cell || cell.shored) continue;
    unshoredCount++;

    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = normalizeTerrainCell(cur.cx, cur.cy, cur.gx + dx, cur.gz + dz);
      const nk = `${next.cx}:${next.cy}:${next.gx}:${next.gz}`;
      if (!visited.has(nk)) queue.push(next);
    }
  }

  return {
    shored: false,
    stable: unshoredCount <= UNSUPPORTED_TUNNEL_SPAN,
    unsupportedSpan: unshoredCount,
    recommendedMaterial,
  };
}

function inferUndergroundKind(
  layer: number,
  depthMm: number,
  ch: Record<string, TerrainCellDelta>,
  gx: number,
  gz: number,
): UndergroundKind | undefined {
  if (layer < 0) {
    const openAbove = layer === -1 ? (ch[terrainCellKey(gx, gz, 0)]?.depthMm ?? 0) <= -2200 : !!ch[terrainCellKey(gx, gz, layer + 1)];
    if (openAbove) return 'shaft';
    return 'tunnel';
  }
  if (depthMm <= -2200) return 'shaft';
  if (depthMm <= -1200) return 'quarry';
  if (depthMm < -100) return 'pit';
  return undefined;
}

function cloneChunk(ch: Record<string, TerrainCellDelta> | undefined): Record<string, TerrainCellDelta> {
  const out: Record<string, TerrainCellDelta> = {};
  if (!ch) return out;
  for (const [k, v] of Object.entries(ch)) out[k] = { ...v };
  return out;
}

function applyTerrainEditToWorld(world: World, d: TerrainEditEvent): void {
  const cx = Math.trunc(d.cx);
  const cy = Math.trunc(d.cy);
  const gx = euclidMod(Math.trunc(d.gx), TERRAIN_CHUNK_CELLS);
  const gz = euclidMod(Math.trunc(d.gz), TERRAIN_CHUNK_CELLS);
  const layer = clamp(Math.trunc(d.layer), MIN_TERRAIN_LAYER, 0);
  const cKey = terrainChunkKey(cx, cy);
  const kKey = terrainCellKey(gx, gz, layer);

  const prevAll = terrainDeltasOf(world);
  const nextAll: TerrainDeltasState = prevAll ? { ...prevAll } : {};
  const chunk = cloneChunk(prevAll?.[cKey]);
  const prev = chunk[kKey];

  const amount = Math.max(0, Math.round(Math.abs(d.depthMm)));

  if (d.op === 'dig') {
    const nextDepth = layer === 0 ? clamp((prev?.depthMm ?? 0) - Math.max(200, amount || 600), -MAX_SURFACE_DIG_MM, MAX_SURFACE_FILL_MM) : 0;
    const mat =
      layer < 0 && d.material === 'topsoil' ? strataAt(world, cx, cy, gx, gz, Math.abs(layer) * TERRAIN_LAYER_HEIGHT_M + 0.5).material : d.material;
    const cell: TerrainCellDelta = {
      depthMm: nextDepth,
      material: mat,
      ...(prev?.shored ? { shored: true } : {}),
      ...(prev?.shoringMaterial ? { shoringMaterial: prev.shoringMaterial } : {}),
      editedAt: world.time,
    };
    const kind = inferUndergroundKind(layer, nextDepth, { ...chunk, [kKey]: cell }, gx, gz);
    if (kind) cell.kind = kind;
    chunk[kKey] = cell;
  } else if (d.op === 'fill') {
    if (layer < 0) {
      delete chunk[kKey];
    } else {
      const prevDepth = prev?.depthMm ?? 0;
      const nextDepth = clamp(prevDepth + (amount || 600), -MAX_SURFACE_DIG_MM, MAX_SURFACE_FILL_MM);
      // Filling a pit cleanly restores base terrain when crossing zero back to untouched height.
      const snapped = prevDepth < 0 && nextDepth >= 0 && nextDepth <= 250 ? 0 : nextDepth;
      if (snapped === 0 && !prev?.paved && !prev?.shored) {
        delete chunk[kKey];
      } else {
        chunk[kKey] = {
          depthMm: snapped,
          material: d.material,
          ...(prev?.paved ? { paved: prev.paved } : {}),
          ...(prev?.shored ? { shored: prev.shored } : {}),
          ...(prev?.shoringMaterial ? { shoringMaterial: prev.shoringMaterial } : {}),
          editedAt: world.time,
        };
      }
    }
  } else if (d.op === 'grade') {
    const targetDepth = clamp(Math.round(d.depthMm), -MAX_SURFACE_DIG_MM, MAX_SURFACE_FILL_MM);
    if (layer === 0 && targetDepth === 0 && !prev?.paved && !prev?.shored) {
      delete chunk[kKey];
    } else {
      chunk[kKey] = {
        depthMm: targetDepth,
        material: prev?.material ?? d.material,
        ...(prev?.paved ? { paved: prev.paved } : {}),
        ...(prev?.shored ? { shored: prev.shored } : {}),
        ...(prev?.shoringMaterial ? { shoringMaterial: prev.shoringMaterial } : {}),
        editedAt: world.time,
      };
    }
  } else if (d.op === 'shore') {
    const shoringMat: ShoringMaterialId =
      d.material === 'timber-shoring' || d.material === 'masonry-shoring' || d.material === 'steel-shoring'
        ? d.material
        : recommendedShoringForWorld(world);
    const baseCell: TerrainCellDelta = prev ?? {
      depthMm: layer === 0 ? -600 : 0,
      material: strataAt(world, cx, cy, gx, gz, layer < 0 ? Math.abs(layer) * TERRAIN_LAYER_HEIGHT_M : 0.6).material,
    };
    chunk[kKey] = {
      ...baseCell,
      shored: true,
      shoringMaterial: shoringMat,
      editedAt: world.time,
    };
  } else if (d.op === 'pave') {
    const paveMat: TerrainMaterialId = d.material === 'cobble' || d.material === 'asphalt' || d.material === 'concrete' ? d.material : 'cobble';
    chunk[kKey] = {
      depthMm: prev?.depthMm ?? 0,
      material: paveMat,
      paved: true,
      ...(prev?.shored ? { shored: prev.shored } : {}),
      ...(prev?.shoringMaterial ? { shoringMaterial: prev.shoringMaterial } : {}),
      editedAt: world.time,
    };
  }

  if (Object.keys(chunk).length > 0) nextAll[cKey] = chunk;
  else delete nextAll[cKey];

  if (Object.keys(nextAll).length > 0) world.flags[TERRAIN_DELTAS_FLAG] = nextAll as unknown as Json;
  else delete world.flags[TERRAIN_DELTAS_FLAG];
}

/** Resolve the best available item ID for a geological stratum yield (prefers industry/building items when loaded). */
export function strataYieldItemFor(game: Game, material: TerrainMaterialId): { itemId: Id; qty: number } | null {
  const pick = (candidates: readonly Id[], qty = 1) => {
    for (const id of candidates) {
      if (game.content.items.has(id)) return { itemId: id, qty };
    }
    return null;
  };
  switch (material) {
    case 'topsoil':
      return pick(['terrain.topsoil'], 1);
    case 'clay':
      return pick(['clay', 'terrain.clay'], 1);
    case 'sand':
      return pick(['terrain.sand'], 1);
    case 'gravel':
      return pick(['terrain.gravel'], 1);
    case 'limestone':
      return pick(['limestone', 'building-stone', 'terrain.stone'], 1);
    case 'bedrock':
      return pick(['building-stone', 'limestone', 'terrain.stone'], 1);
    case 'iron-ore':
      return pick(['raw-ore', 'terrain.ore'], 1);
    case 'coal-seam':
      return pick(['coal-seam', 'terrain.stone'], 1);
    case 'crystal-seam':
      return pick(['raw-crystal', 'terrain.crystal'], 1);
    default:
      return null;
  }
}

export interface TerrainEditResult {
  cx: number;
  cy: number;
  gx: number;
  gz: number;
  layer: number;
  material: TerrainMaterialId;
  cell: TerrainCellDelta | null;
  yielded?: { itemId: Id; qty: number };
  shoring?: ShoringStatus;
}

/** Emit a deterministic, replayable `world.terrain.edit` event and optionally grant geological stratum yields. */
export function applyTerrainEdit(
  game: Game,
  edit: Omit<TerrainEditEvent, 'actorId' | 'material'> & { actorId?: Id; material?: TerrainMaterialId; yieldItems?: boolean },
): TerrainEditResult {
  const norm = normalizeTerrainCell(edit.cx, edit.cy, edit.gx, edit.gz);
  const layer = clamp(Math.trunc(edit.layer), MIN_TERRAIN_LAYER, 0);
  const actorId = edit.actorId ?? game.player.id;
  const prev = terrainDeltaAt(game.world, norm.cx, norm.cy, norm.gx, norm.gz, layer);
  const sampleDepthM =
    layer < 0 ? Math.abs(layer) * TERRAIN_LAYER_HEIGHT_M + 0.5 : Math.max(0.2, (Math.abs(prev?.depthMm ?? 0) + Math.abs(edit.depthMm) * 0.5) / 1000);
  const sample = strataAt(game.world, norm.cx, norm.cy, norm.gx, norm.gz, sampleDepthM);
  const material: TerrainMaterialId =
    edit.material ??
    (edit.op === 'shore'
      ? recommendedShoringForWorld(game.world)
      : edit.op === 'pave'
        ? String(game.world.flags.worldKit ?? '').match(/modern|industrial|sci-fi|station/)
          ? 'asphalt'
          : 'cobble'
        : sample.material);

  game.emit('world.terrain.edit', {
    cx: norm.cx,
    cy: norm.cy,
    gx: norm.gx,
    gz: norm.gz,
    layer,
    op: edit.op,
    material,
    depthMm: Math.round(edit.depthMm),
    actorId,
  });

  let yielded: TerrainEditResult['yielded'];
  if (edit.op === 'dig' && edit.yieldItems !== false) {
    const drop = strataYieldItemFor(game, material);
    if (drop && game.world.characters[actorId]) {
      game.give(actorId, drop.itemId, drop.qty);
      yielded = drop;
    }
  }

  const cell = terrainDeltaAt(game.world, norm.cx, norm.cy, norm.gx, norm.gz, layer);
  const shoring = layer < 0 ? shoringStatusAt(game.world, norm.cx, norm.cy, norm.gx, norm.gz, layer) : undefined;
  return {
    cx: norm.cx,
    cy: norm.cy,
    gx: norm.gx,
    gz: norm.gz,
    layer,
    material,
    cell,
    ...(yielded ? { yielded } : {}),
    ...(shoring ? { shoring } : {}),
  };
}

export function digTerrainAt(
  game: Game,
  x: number,
  z: number,
  opts?: { layer?: number; depthMm?: number; actorId?: Id; yieldItems?: boolean },
): TerrainEditResult {
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  return applyTerrainEdit(game, {
    cx,
    cy,
    gx,
    gz,
    layer: opts?.layer ?? 0,
    op: 'dig',
    depthMm: opts?.depthMm ?? 600,
    actorId: opts?.actorId,
    yieldItems: opts?.yieldItems,
  });
}

export function fillTerrainAt(
  game: Game,
  x: number,
  z: number,
  opts?: { layer?: number; depthMm?: number; material?: TerrainMaterialId; actorId?: Id },
): TerrainEditResult {
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  return applyTerrainEdit(game, {
    cx,
    cy,
    gx,
    gz,
    layer: opts?.layer ?? 0,
    op: 'fill',
    depthMm: opts?.depthMm ?? 600,
    material: opts?.material,
    actorId: opts?.actorId,
  });
}

export function gradeTerrainAt(game: Game, x: number, z: number, opts?: { targetDepthMm?: number; actorId?: Id }): TerrainEditResult {
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  return applyTerrainEdit(game, {
    cx,
    cy,
    gx,
    gz,
    layer: 0,
    op: 'grade',
    depthMm: opts?.targetDepthMm ?? 0,
    actorId: opts?.actorId,
  });
}

export function shoreTerrainAt(
  game: Game,
  x: number,
  z: number,
  opts?: { layer?: number; material?: ShoringMaterialId; actorId?: Id },
): TerrainEditResult {
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  return applyTerrainEdit(game, {
    cx,
    cy,
    gx,
    gz,
    layer: opts?.layer ?? -1,
    op: 'shore',
    depthMm: 0,
    material: opts?.material,
    actorId: opts?.actorId,
  });
}

export function paveTerrainAt(
  game: Game,
  x: number,
  z: number,
  opts?: { material?: 'cobble' | 'asphalt' | 'concrete'; actorId?: Id },
): TerrainEditResult {
  const { cx, cy, gx, gz } = worldToTerrainCell(x, z);
  return applyTerrainEdit(game, {
    cx,
    cy,
    gx,
    gz,
    layer: 0,
    op: 'pave',
    depthMm: 0,
    material: opts?.material,
    actorId: opts?.actorId,
  });
}

const FALLBACK_EARTH_ITEMS: readonly { id: Id; label: string; weightKg: number; description: string }[] = [
  { id: 'terrain.topsoil', label: 'Topsoil', weightKg: 1.5, description: 'Rich dark surface earth suitable for grading or garden beds.' },
  { id: 'terrain.clay', label: 'Raw clay', weightKg: 2.0, description: 'Dense subsoil clay dug from below the turf.' },
  { id: 'terrain.sand', label: 'Sand', weightKg: 1.8, description: 'Loose mineral sand suited for mortar, glass, or fill.' },
  { id: 'terrain.gravel', label: 'Gravel', weightKg: 2.1, description: 'Coarse drainage gravel useful for beds, paths, and footings.' },
  { id: 'terrain.stone', label: 'Excavated stone', weightKg: 2.6, description: 'Broken limestone or bedrock ready for walls and ballast.' },
  { id: 'terrain.ore', label: 'Raw ore chunk', weightKg: 3.0, description: 'Heavy iron-bearing seam rock extracted from deep strata.' },
  { id: 'terrain.crystal', label: 'Crystal shard', weightKg: 1.6, description: 'Rare mineral crystal prized in arcane and orbital workshops.' },
];

const TERRAIN_WORLD_VERBS: readonly WorldVerbDef[] = [
  {
    id: 'terrain.dig',
    label: 'Dig ground or tunnel',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['land', 'terrain', 'underground'],
    requiredTools: ['tool:digging'],
    minutes: 15,
    interruptible: true,
  },
  {
    id: 'terrain.fill',
    label: 'Fill excavation',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['land', 'terrain', 'underground'],
    minutes: 12,
    interruptible: true,
  },
  {
    id: 'terrain.grade',
    label: 'Grade level ground',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['land', 'terrain'],
    minutes: 15,
    interruptible: true,
  },
  {
    id: 'terrain.shore',
    label: 'Shore tunnel walls',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['terrain', 'underground'],
    minutes: 20,
    interruptible: false,
  },
  {
    id: 'terrain.pave',
    label: 'Pave ground surface',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['land', 'terrain'],
    minutes: 15,
    interruptible: true,
  },
];

export function registerTerrainDeltas(api: ModApi): void {
  for (const it of FALLBACK_EARTH_ITEMS) {
    api.item({
      id: it.id,
      label: it.label,
      price: 2,
      size: 'small',
      weightKg: it.weightKg,
      tags: ['material', 'earth', 'terrain'],
      description: it.description,
    });
  }

  api.event<TerrainEditEvent>({
    id: 'world.terrain.edit',
    reduce(world, d) {
      applyTerrainEditToWorld(world, d);
    },
  });

  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  for (const v of TERRAIN_WORLD_VERBS) verbs.add(v);
}
