// Creator asset catalog, building blueprint (.lifesim-building.json), and district world pack
// exporter for LifeSim Base Edition. Pure TypeScript (zero Svelte runes).

import * as THREE from 'three';
import type { Game } from '@lifesim/engine';
import { type FurnitureDesign, draftOfHouse, furnitureInPlace, housesHere, housesOf, roomsOfPlace, snapshotCharacterCard } from '@lifesim/bundled';
import { createZipBlob } from '../rig3d/zip-store';
import { DEFAULT_PROP_COLORS, buildProp, type PropColors, type PropKind } from '../world/prop-parts';
import { eraPropOverride, type PropEra } from '../world/era-props';
import { buildPartsMesh, createWorldMaterials, disposeParts, type WorldMaterials } from '../world/prop-mesh';
import { RIDES, rideLook } from '../world/vehicles';
import { designsIn, type LayoutPiece } from './building-layout';
import { buildExportLicenseNotice, generateBlenderSetupScript } from './blender-script';
import {
  exportScene,
  exportSceneToGlb,
  slugifyExportName,
  type SceneExportFormat,
  type SceneExportInputs,
  type SceneExportOptions,
  type SceneExportResult,
} from './scene-exporter';

export type CreatorAssetCategory = 'furniture' | 'kitchen' | 'bath' | 'decor' | 'vehicle';

export interface CreatorAssetEntry {
  id: string;
  label: string;
  category: CreatorAssetCategory;
  kind: string;
  defaultW: number;
  defaultD: number;
  eraSupported: boolean;
}

export const BUILDING_BLUEPRINT_FORMAT = 'lifesim-building-blueprint' as const;

export interface BuildingBlueprintV1 {
  format: typeof BUILDING_BLUEPRINT_FORMAT;
  version: 1;
  id: string;
  name: string;
  placeKind?: string;
  districtId?: string;
  era?: PropEra;
  rooms: Array<{ id: string; name: string; kind?: string }>;
  furniture: Array<{ id: string; kind: string; roomId?: string; label?: string }>;
  houseDraft?: Record<string, unknown>;
  /** Where everything stands, in metres. Files from before 0.13 have none. */
  layout?: LayoutPiece[];
  /** The designs among it that somebody made. */
  designs?: FurnitureDesign[];
  exportedAt: string;
}

export const CREATOR_PROP_CATALOG: readonly CreatorAssetEntry[] = [
  // Furniture
  { id: 'sofa', label: 'Sofa / Couch', category: 'furniture', kind: 'sofa', defaultW: 2.1, defaultD: 0.9, eraSupported: true },
  { id: 'armchair', label: 'Armchair', category: 'furniture', kind: 'armchair', defaultW: 0.95, defaultD: 0.9, eraSupported: true },
  { id: 'bed', label: 'Bed', category: 'furniture', kind: 'bed', defaultW: 1.6, defaultD: 2.1, eraSupported: true },
  { id: 'chair', label: 'Dining Chair', category: 'furniture', kind: 'chair', defaultW: 0.5, defaultD: 0.52, eraSupported: true },
  { id: 'stool', label: 'Stool', category: 'furniture', kind: 'stool', defaultW: 0.42, defaultD: 0.42, eraSupported: true },
  { id: 'table', label: 'Dining Table', category: 'furniture', kind: 'table', defaultW: 1.6, defaultD: 0.95, eraSupported: true },
  { id: 'coffee-table', label: 'Coffee Table', category: 'furniture', kind: 'coffee-table', defaultW: 1.15, defaultD: 0.65, eraSupported: true },
  { id: 'side-table', label: 'Side Table', category: 'furniture', kind: 'side-table', defaultW: 0.52, defaultD: 0.52, eraSupported: true },
  { id: 'desk', label: 'Desk', category: 'furniture', kind: 'desk', defaultW: 1.35, defaultD: 0.68, eraSupported: true },
  { id: 'bookcase', label: 'Bookcase', category: 'furniture', kind: 'bookcase', defaultW: 1.1, defaultD: 0.36, eraSupported: true },
  { id: 'cabinet', label: 'Storage Cabinet', category: 'furniture', kind: 'cabinet', defaultW: 1.0, defaultD: 0.48, eraSupported: true },
  { id: 'tv', label: 'Television & Stand', category: 'furniture', kind: 'tv', defaultW: 1.4, defaultD: 0.45, eraSupported: true },
  { id: 'game-table', label: 'Game Table', category: 'furniture', kind: 'game-table', defaultW: 1.1, defaultD: 1.1, eraSupported: true },
  // Kitchen
  { id: 'fridge', label: 'Refrigerator', category: 'kitchen', kind: 'fridge', defaultW: 0.82, defaultD: 0.74, eraSupported: true },
  { id: 'stove', label: 'Stove & Oven', category: 'kitchen', kind: 'stove', defaultW: 0.76, defaultD: 0.68, eraSupported: true },
  { id: 'kitchen-unit', label: 'Kitchen Counter', category: 'kitchen', kind: 'kitchen-unit', defaultW: 1.2, defaultD: 0.64, eraSupported: true },
  { id: 'island', label: 'Kitchen Island', category: 'kitchen', kind: 'island', defaultW: 1.8, defaultD: 0.9, eraSupported: true },
  { id: 'sink', label: 'Sink Basin', category: 'kitchen', kind: 'sink', defaultW: 0.72, defaultD: 0.56, eraSupported: true },
  { id: 'cafe-counter', label: 'Cafe Counter', category: 'kitchen', kind: 'cafe-counter', defaultW: 2.2, defaultD: 0.78, eraSupported: true },
  // Bath & Laundry
  { id: 'bath', label: 'Bathtub', category: 'bath', kind: 'bath', defaultW: 1.65, defaultD: 0.8, eraSupported: true },
  { id: 'shower', label: 'Shower Stall', category: 'bath', kind: 'shower', defaultW: 1.0, defaultD: 1.0, eraSupported: true },
  { id: 'toilet', label: 'Toilet', category: 'bath', kind: 'toilet', defaultW: 0.46, defaultD: 0.68, eraSupported: true },
  { id: 'vanity', label: 'Bathroom Vanity', category: 'bath', kind: 'vanity', defaultW: 0.95, defaultD: 0.52, eraSupported: true },
  { id: 'washer', label: 'Washing Machine', category: 'bath', kind: 'washer', defaultW: 0.66, defaultD: 0.68, eraSupported: true },
  { id: 'dryer', label: 'Dryer', category: 'bath', kind: 'dryer', defaultW: 0.66, defaultD: 0.68, eraSupported: true },
  // Decor & Lifestyle
  { id: 'plant', label: 'Potted Plant', category: 'decor', kind: 'plant', defaultW: 0.48, defaultD: 0.48, eraSupported: true },
  { id: 'floor-lamp', label: 'Floor Lamp', category: 'decor', kind: 'floor-lamp', defaultW: 0.42, defaultD: 0.42, eraSupported: true },
  { id: 'locker', label: 'Locker', category: 'decor', kind: 'locker', defaultW: 0.55, defaultD: 0.48, eraSupported: true },
  { id: 'crates', label: 'Cargo Crates', category: 'decor', kind: 'crates', defaultW: 0.9, defaultD: 0.9, eraSupported: true },
];

export const CREATOR_VEHICLE_CATALOG: readonly CreatorAssetEntry[] = Object.values(RIDES).map((spec) => ({
  id: `vehicle-${spec.mode}`,
  label: spec.label,
  category: 'vehicle' as const,
  kind: spec.mode,
  defaultW: spec.w,
  defaultD: spec.d,
  eraSupported: false,
}));

export const CREATOR_ASSET_CATALOG: readonly CreatorAssetEntry[] = [...CREATOR_PROP_CATALOG, ...CREATOR_VEHICLE_CATALOG];

/** Build a single catalog prop or vehicle centered horizontally at `(0, *, 0)` and grounded on `y = 0`. */
export function buildCatalogAssetMesh(
  entry: CreatorAssetEntry,
  opts: { era?: PropEra; colors?: PropColors; mats?: WorldMaterials } = {},
): { group: THREE.Group; dispose: () => void } {
  const ownsMats = !opts.mats;
  const mats = opts.mats ?? createWorldMaterials({ cel: false, ink: null });
  const era = opts.era ?? 'modern';
  const colors = opts.colors ?? DEFAULT_PROP_COLORS;

  let parts;
  if (entry.category === 'vehicle') {
    const spec = RIDES[entry.kind];
    parts = spec ? rideLook(spec) : [];
  } else {
    const propKind = entry.kind as PropKind;
    parts = eraPropOverride(propKind, entry.defaultW, entry.defaultD, colors, era) ?? buildProp(propKind, entry.defaultW, entry.defaultD, colors, 1);
  }

  const root = new THREE.Group();
  root.name = entry.label;
  const built = buildPartsMesh([{ kind: entry.category === 'vehicle' ? 'ride' : entry.kind, label: entry.label, x: 0, y: 0, z: 0, parts }], mats, {
    ink: false,
    shadows: false,
  });
  root.add(built);

  // Center XZ to origin and ground min.y onto floor y=0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built);
  if (!box.isEmpty()) {
    const center = new THREE.Vector3();
    box.getCenter(center);
    built.position.set(-center.x, -box.min.y, -center.z);
    root.updateMatrixWorld(true);
  }

  return {
    group: root,
    dispose: () => {
      disposeParts(built);
      if (ownsMats) mats.dispose();
    },
  };
}

/** Export any single catalog prop or vehicle centered at `(0, 0, 0)` as `.glb`, `.stl`, or Blender Bundle `.zip`. */
export async function exportCatalogAsset(
  entry: CreatorAssetEntry,
  opts: { format: SceneExportFormat; era?: PropEra; useToonShading?: boolean; textures?: boolean; appVersion?: string },
): Promise<SceneExportResult> {
  const built = buildCatalogAssetMesh(entry, { era: opts.era });
  try {
    const isVehicle = entry.category === 'vehicle';
    const eraTag = entry.eraSupported && opts.era && opts.era !== 'modern' ? `-${opts.era}` : '';
    const inputs: SceneExportInputs = isVehicle ? { vehicles: [built.group] } : { furnitureAndProps: [built.group] };
    return await exportScene(inputs, {
      name: `${entry.id}${eraTag}`,
      format: opts.format,
      rigMode: 'baked-pose',
      poseMode: 'current-pose',
      recenterToOrigin: false,
      useToonShading: opts.useToonShading ?? true,
      textures: opts.textures,
      appVersion: opts.appVersion,
      layers: {
        characters: false,
        furniture: !isVehicle,
        architecture: false,
        vehicles: isVehicle,
        cameraAndLights: false,
      },
    });
  } finally {
    built.dispose();
  }
}

/** Build a portable `.lifesim-building.json` blueprint from a live Place (and optional custom HouseBoard draft). */
export function buildPlaceBlueprint(
  game: Game,
  placeId: string,
  opts: { houseId?: string; era?: PropEra; houseDraft?: Record<string, unknown>; layout?: LayoutPiece[] } = {},
): BuildingBlueprintV1 {
  const place = game.world.places[placeId];
  const rooms = roomsOfPlace(place).map((r) => ({
    id: r.id,
    name: r.name,
    ...(r.kind ? { kind: r.kind } : {}),
  }));
  const placed = furnitureInPlace(game, placeId);
  const designs = designsIn(
    opts.layout ?? [],
    placed.map((f) => f.def.design),
  );
  const furniture = placed.map((f) => ({
    id: f.id,
    kind: f.slot || f.id,
    ...(f.roomId ? { roomId: f.roomId } : {}),
    ...(f.label || f.name ? { label: f.label || f.name } : {}),
  }));

  let houseDraft: Record<string, unknown> | undefined = opts.houseDraft;
  if (!houseDraft) {
    const h = opts.houseId ? housesOf(game.world)[opts.houseId] : housesHere(game, game.player.id)[0];
    if (h) {
      houseDraft = structuredClone(draftOfHouse(h)) as unknown as Record<string, unknown>;
    }
  }

  return {
    format: BUILDING_BLUEPRINT_FORMAT,
    version: 1,
    id: slugifyExportName(place?.id || opts.houseId || 'custom-building'),
    name: place?.name || (typeof houseDraft?.name === 'string' ? houseDraft.name : 'Custom Building'),
    ...(place?.kind ? { placeKind: place.kind } : {}),
    ...(place?.district ? { districtId: place.district } : {}),
    ...(opts.era ? { era: opts.era } : {}),
    rooms,
    furniture,
    ...(houseDraft ? { houseDraft } : {}),
    ...(opts.layout?.length ? { layout: opts.layout } : {}),
    ...(designs.length ? { designs } : {}),
    exportedAt: new Date().toISOString(),
  };
}

/** Package a BuildingBlueprintV1 into a downloadable `.lifesim-building.json` Blob. */
export function exportBuildingBlueprintJson(blueprint: BuildingBlueprintV1): { blob: Blob; filename: string; byteLength: number } {
  const filename = `${slugifyExportName(blueprint.name || blueprint.id)}.lifesim-building.json`;
  const text = JSON.stringify(blueprint, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  return { blob, filename, byteLength: blob.size };
}

/** Export a building mesh (architecture + furniture, zero characters) paired with `.lifesim-building.json`. */
export async function exportBuildingBundle(
  inputs: SceneExportInputs,
  blueprint: BuildingBlueprintV1,
  opts: SceneExportOptions,
): Promise<SceneExportResult> {
  const cleanOpts: SceneExportOptions = {
    ...opts,
    name: opts.name || blueprint.name,
    rigMode: 'baked-pose',
    layers: {
      characters: false,
      architecture: true,
      furniture: true,
      vehicles: false,
      cameraAndLights: opts.format !== 'stl',
    },
  };
  if (opts.format !== 'blender-zip') {
    return exportScene(inputs, cleanOpts);
  }
  const slug = slugifyExportName(cleanOpts.name);
  const glbFilename = `${slug}.glb`;
  const bpFilename = `${slug}.lifesim-building.json`;
  const zipFilename = `${slug}-building-bundle.zip`;
  const glbResult = await exportSceneToGlb(inputs, { ...cleanOpts, format: 'glb' });
  const glbBytes = new Uint8Array(await glbResult.blob.arrayBuffer());
  const blenderScript = generateBlenderSetupScript({
    glbFilename,
    sceneTitle: cleanOpts.name,
    worldName: opts.worldName,
    placeName: blueprint.name,
    useToonShading: opts.useToonShading,
    skyColorHex: opts.skyColorHex,
    sunColorHex: opts.sunColorHex,
    sunDirection: opts.sunDirection,
    sunIntensity: opts.sunIntensity,
  });
  const files = [glbFilename, bpFilename, 'setup_in_blender.py', 'manifest.json', 'LICENSE-EXPORT.txt'];
  const manifest = { ...glbResult.manifest, exportFormat: 'blender-zip' as const, files };
  const license = buildExportLicenseNotice({ appVersion: opts.appVersion, worldName: opts.worldName, placeName: blueprint.name });
  const blob = createZipBlob([
    { name: glbFilename, data: glbBytes },
    { name: bpFilename, data: JSON.stringify(blueprint, null, 2) },
    { name: 'setup_in_blender.py', data: blenderScript },
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'LICENSE-EXPORT.txt', data: license },
  ]);
  return { blob, filename: zipFilename, byteLength: blob.size, manifest, blenderScript };
}

/** Build a portable `lifesim-pack` JSON describing a district, its places/rooms, and adult resident cards. */
export function buildDistrictWorldPack(game: Game, opts: { districtId?: string } = {}): Record<string, unknown> {
  const playerPlace = game.world.places[game.player.location];
  const districtId = opts.districtId || playerPlace?.district || Object.keys(game.world.districts)[0] || 'district';
  const district = game.world.districts[districtId];
  const placesInDistrict = Object.values(game.world.places).filter((p) => p.district === districtId);

  const placesPayload = placesInDistrict.map((p) => ({
    id: p.id,
    name: p.name,
    district: p.district,
    kind: p.kind,
    tags: [...p.tags],
    description: p.description,
    public: p.public,
    rooms: roomsOfPlace(p).map((r) => ({ id: r.id, name: r.name, ...(r.kind ? { kind: r.kind } : {}) })),
  }));

  const placeIdSet = new Set(placesInDistrict.map((p) => p.id));
  const castPayload: Record<string, unknown>[] = [];
  for (const ch of Object.values(game.world.characters)) {
    if (ch.id === game.player.id || ch.age < 18) continue;
    if (!placeIdSet.has(ch.location)) continue;
    try {
      const card = snapshotCharacterCard(game, ch.id, { includeWriting: true, includePortrait: false });
      castPayload.push(card as unknown as Record<string, unknown>);
    } catch {
      // Skip transient or non-serializable actors safely
    }
  }

  const packName = district?.name ? `${district.name} Block` : 'LifeSim District Pack';
  return {
    format: 'lifesim-pack',
    id: `export-${slugifyExportName(districtId)}`,
    name: packName,
    version: '1.0.0',
    description: `Exported district pack from ${game.world.scenario ?? 'LifeSim'} containing ${placesPayload.length} place(s) and ${castPayload.length} resident card(s).`,
    meta: {
      sourceScenario: game.world.scenario ?? 'LifeSim World',
      districtId,
      exportedAt: new Date().toISOString(),
    },
    districts: district ? [{ id: district.id, name: district.name, x: district.x, y: district.y }] : [],
    places: placesPayload,
    characters: castPayload,
  };
}

/** Export a district world pack as `.lifesim-pack.json` or a combined `.zip` with a simplified 3D town block `.glb`. */
export async function exportWorldDistrictBundle(
  inputs: SceneExportInputs | null,
  packJson: Record<string, unknown>,
  opts: {
    name: string;
    format: 'pack-json' | 'pack-zip';
    radiusM?: 40 | 80;
    origin?: { x: number; y: number; z: number };
    useToonShading?: boolean;
    textures?: boolean;
    appVersion?: string;
  },
): Promise<{ blob: Blob; filename: string; byteLength: number; summary: string }> {
  const slug = slugifyExportName(opts.name);
  const packFilename = `${slug}.lifesim-pack.json`;
  const packText = JSON.stringify(packJson, null, 2);

  if (opts.format === 'pack-json') {
    const blob = new Blob([packText], { type: 'application/json' });
    return {
      blob,
      filename: packFilename,
      byteLength: blob.size,
      summary: `${Array.isArray(packJson.places) ? packJson.places.length : 0} places · ${Array.isArray(packJson.characters) ? packJson.characters.length : 0} residents`,
    };
  }

  const entries: Array<{ name: string; data: Uint8Array | string }> = [{ name: packFilename, data: packText }];
  let meshSummary = 'pack data only';

  if (inputs && ((inputs.architecture?.length ?? 0) > 0 || (inputs.furnitureAndProps?.length ?? 0) > 0 || (inputs.vehicles?.length ?? 0) > 0)) {
    const blockGlbFilename = `${slug}-block.glb`;
    const glbRes = await exportSceneToGlb(inputs, {
      name: `${slug}-block`,
      format: 'glb',
      rigMode: 'baked-pose',
      radiusM: opts.radiusM ?? 40,
      origin: opts.origin,
      recenterToOrigin: true,
      textures: opts.textures,
      layers: { characters: false, architecture: true, furniture: true, vehicles: true, cameraAndLights: false },
    });
    entries.push({ name: blockGlbFilename, data: new Uint8Array(await glbRes.blob.arrayBuffer()) });
    entries.push({
      name: 'setup_in_blender.py',
      data: generateBlenderSetupScript({
        glbFilename: blockGlbFilename,
        sceneTitle: `${opts.name} (Town Block)`,
        useToonShading: opts.useToonShading ?? true,
      }),
    });
    meshSummary = `${glbRes.manifest.stats.triangleCount.toLocaleString()} tris block mesh`;
  }

  entries.push({ name: 'LICENSE-EXPORT.txt', data: buildExportLicenseNotice({ appVersion: opts.appVersion, placeName: opts.name }) });
  const zipFilename = `${slug}-world-pack.zip`;
  const blob = createZipBlob(entries);
  return {
    blob,
    filename: zipFilename,
    byteLength: blob.size,
    summary: `${Array.isArray(packJson.places) ? packJson.places.length : 0} places · ${meshSummary}`,
  };
}
