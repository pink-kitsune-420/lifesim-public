// Extracted 3D scene/GLB export collector from WorldStage3D.svelte.
import * as THREE from 'three';
import { artStyleForCharacter, resolveWorldProfile, roomsOfPlace, snapshotCharacterCard } from '@lifesim/bundled';
import { ADULT_AGE, type Game } from '@lifesim/engine';
import { buildDistrictWorldPack, buildPlaceBlueprint } from '../../lib/export/asset-catalog-exporter';
import { layoutOf } from '../../lib/export/building-layout';
import { exportSceneToGlb, triggerBlobDownload } from '../../lib/export/scene-exporter';
import { propEraForKit } from '../../lib/world/era-props';
import type { CollectedExportScene } from './CreatorExportModal.svelte';

export interface ExportSceneInputs3D {
  scene: THREE.Scene | null;
  game: Game | null;
  playerPos: { x: number; y: number; z: number };
  isOutdoors: boolean;
  insideBuilding: boolean;
  insidePlaceId: string | null;
  insideRoomId: string | null;
  activeRoomId: string;
  roomsInPlace: readonly { id: string; name: string }[];
  placeName: string;
  streetScene: {
    group: THREE.Object3D;
    getBuildingExportAt: (
      x: number,
      z: number,
    ) => {
      architecture: THREE.Object3D[];
      furniture: THREE.Object3D[];
      bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    } | null;
  } | null;
  moversGroup: THREE.Object3D | null;
  builtRoomGroup: THREE.Object3D | null;
  actPropsGroup: THREE.Object3D | null;
  playerRigRoot: THREE.Object3D | null;
  actorRigs: ReadonlyMap<string, { rig: { root: THREE.Object3D }; x: number; z: number }>;
  camera: THREE.Camera | null;
  keyLight: THREE.DirectionalLight | null;
  fillLight: THREE.Light | null;
  rimLight: THREE.Light | null;
  ceilingLamp: THREE.Light | null;
}

const _tmpSunDir = new THREE.Vector3();

/** Collect live 3D room or street geometry, characters, camera, lights, and blueprint/pack builders for export. */
export function collectWorldExportScene3D(ctx: ExportSceneInputs3D): CollectedExportScene | null {
  const { scene, game: g, playerPos: me, isOutdoors } = ctx;
  if (!scene) return null;

  const curRoomId = ctx.insideBuilding ? ctx.insideRoomId : ctx.activeRoomId;
  const roomName = !isOutdoors ? (ctx.roomsInPlace.find((r) => r.id === curRoomId)?.name ?? null) : null;

  const architecture: THREE.Object3D[] = [];
  const furnitureAndProps: THREE.Object3D[] = [];
  const vehicles: THREE.Object3D[] = [];
  let indoorBounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  let fallbackRadiusM: number | undefined;

  if (isOutdoors) {
    if (ctx.streetScene?.group.visible) architecture.push(ctx.streetScene.group);
    if (ctx.moversGroup?.visible && ctx.moversGroup.children.length > 0) vehicles.push(ctx.moversGroup);
  } else if (ctx.builtRoomGroup?.visible) {
    architecture.push(ctx.builtRoomGroup);
  } else if (ctx.streetScene) {
    const bldg = ctx.streetScene.getBuildingExportAt(me.x, me.z);
    if (bldg) {
      architecture.push(...bldg.architecture);
      furnitureAndProps.push(...bldg.furniture);
      indoorBounds = bldg.bounds;
    } else if (ctx.streetScene.group.visible) {
      architecture.push(ctx.streetScene.group);
      fallbackRadiusM = 16;
    }
  }
  if (ctx.actPropsGroup?.visible && ctx.actPropsGroup.children.length > 0) {
    furnitureAndProps.push(ctx.actPropsGroup);
  }

  const safePassport = (actorId: string): Record<string, unknown> | null => {
    if (!g || !Object.hasOwn(g.world.characters, actorId)) return null;
    try {
      return snapshotCharacterCard(g, actorId, { includeWriting: true, includePortrait: false }) as unknown as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  const characters: Array<{
    id: string;
    name: string;
    root: THREE.Object3D;
    isPlayer: boolean;
    roleLabel: string;
    passport: Record<string, unknown> | null;
  }> = [];
  if (ctx.playerRigRoot?.visible) {
    const pid = g?.player.id ?? 'player';
    characters.push({
      id: pid,
      name: g?.player.name || 'player',
      root: ctx.playerRigRoot,
      isPlayer: true,
      roleLabel: 'You',
      passport: safePassport(pid),
    });
  }
  for (const [id, entry] of ctx.actorRigs.entries()) {
    if (!entry.rig.root.visible) continue;
    if (indoorBounds) {
      if (entry.x < indoorBounds.minX || entry.x > indoorBounds.maxX || entry.z < indoorBounds.minZ || entry.z > indoorBounds.maxZ) continue;
    } else if (fallbackRadiusM) {
      if (Math.hypot(entry.x - me.x, entry.z - me.z) > fallbackRadiusM) continue;
    }
    const actor = g?.world.characters[id];
    const actorName = actor?.name || id;
    const roleFlag = actor?.flags?.role;
    const roleLabel = typeof roleFlag === 'string' && roleFlag.trim() ? roleFlag.trim() : actor ? 'Resident' : 'Passerby';
    characters.push({ id, name: actorName, root: entry.rig.root, isPlayer: false, roleLabel, passport: safePassport(id) });
  }

  const lights: THREE.Light[] = [];
  if (ctx.keyLight) lights.push(ctx.keyLight);
  if (ctx.fillLight) lights.push(ctx.fillLight);
  if (ctx.rimLight) lights.push(ctx.rimLight);
  if (ctx.ceilingLamp) lights.push(ctx.ceilingLamp);

  const skyColorHex = scene.background instanceof THREE.Color ? `#${scene.background.getHexString()}` : '#6e8ec4';
  const sunColorHex = ctx.keyLight ? `#${ctx.keyLight.color.getHexString()}` : '#fff5e0';
  if (ctx.keyLight) _tmpSunDir.copy(ctx.keyLight.position).sub(ctx.keyLight.target.position).normalize();
  else _tmpSunDir.set(0.45, 0.78, 0.42);
  const rawStyle = g ? artStyleForCharacter(g, g.player.id) : 'editorial-realism';
  const artStyleId = typeof rawStyle === 'string' ? rawStyle : rawStyle.id;

  const curPlaceId = (ctx.insideBuilding && ctx.insidePlaceId) || g?.player.location || '';
  const curPlace = curPlaceId && g ? g.world.places[curPlaceId] : undefined;
  const curDistrictId = curPlace?.district ?? '';
  const curDistrict = curDistrictId && g ? g.world.districts[curDistrictId] : undefined;
  const curEra = propEraForKit(g ? resolveWorldProfile(g, curDistrictId || undefined).eraFamily : undefined);
  const districtPlaces = curDistrictId && g ? Object.values(g.world.places).filter((p) => p.district === curDistrictId) : [];
  const districtPlaceIds = new Set(districtPlaces.map((p) => p.id));
  const districtResidentCount = g
    ? Object.values(g.world.characters).filter((ch) => ch.id !== g.player.id && ch.age >= ADULT_AGE && districtPlaceIds.has(ch.location)).length
    : 0;

  return {
    inputs: { characters, architecture, furnitureAndProps, vehicles, camera: ctx.camera, lights },
    defaults: {
      worldName: g?.world.scenario ?? 'LifeSim World',
      placeName: ctx.placeName,
      roomName,
      artStyleId,
      origin: { x: me.x, y: me.y, z: me.z },
      ...(fallbackRadiusM ? { radiusM: fallbackRadiusM } : {}),
      skyColorHex,
      sunColorHex,
      sunDirection: [_tmpSunDir.x, _tmpSunDir.y, _tmpSunDir.z],
      sunIntensity: ctx.keyLight ? Math.max(0.5, ctx.keyLight.intensity * 1.4) : 3.0,
    },
    isOutdoors,
    summary: { placeName: ctx.placeName, roomName, characterCount: characters.length, artStyleId },
    buildingInfo: {
      placeId: curPlaceId,
      placeName: curPlace?.name || ctx.placeName,
      roomCount: curPlace ? roomsOfPlace(curPlace).length : 0,
      era: curEra,
    },
    worldInfo: {
      districtId: curDistrictId,
      districtName: curDistrict?.name || ctx.placeName,
      placeCount: districtPlaces.length,
      residentCount: districtResidentCount,
    },
    buildBlueprint:
      g && curPlaceId
        ? () => buildPlaceBlueprint(g, curPlaceId, { era: curEra, ...(isOutdoors ? {} : { layout: layoutOf(architecture, curRoomId || undefined) }) })
        : undefined,
    buildWorldPack: g && curDistrictId ? () => buildDistrictWorldPack(g, { districtId: curDistrictId }) : undefined,
  };
}

/** Convenience wrapper exporting the current 3D snapshot straight to a downloadable GLB. */
export async function exportWorldQuickGlb(snap: CollectedExportScene | null): Promise<string> {
  if (!snap) return 'Open a 3D scene first to export.';
  try {
    const name = snap.summary.roomName ? `${snap.summary.placeName}-${snap.summary.roomName}` : snap.summary.placeName;
    const res = await exportSceneToGlb(snap.inputs, {
      ...snap.defaults,
      name,
      format: 'glb',
      rigMode: 'rigged',
      recenterToOrigin: true,
      ...(snap.isOutdoors ? { radiusM: 40 } : {}),
    });
    triggerBlobDownload(res.blob, res.filename);
    return `Exported ${res.filename} (${res.manifest.stats.triangleCount.toLocaleString()} tris).`;
  } catch (err) {
    return `Export failed: ${(err as Error).message || String(err)}`;
  }
}
