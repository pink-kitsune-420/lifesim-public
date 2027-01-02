import * as THREE from 'three';
import { CUSHION, without } from './small-parts';
import { facingOf, madeSize, rotated, spinParts } from './facing';
import { dress } from './world-style';
import type { Game, Place } from '@lifesim/engine';
import type { InteriorZone } from './world-controller';
import type { WorldAABB } from './world-interfaces';
import { roomPropHooksOf, type RoomPropInstance } from '../rig3d/mod-hooks';
import { buildPartsMesh, disposeParts, type PlacedParts, type WorldMaterials } from './prop-mesh';
import {
  buildApplianceDoorParts,
  buildDoorLeafParts,
  buildProp,
  computeThrowPillowPos,
  hashText,
  propEraForKit,
  seededRandom,
  shade,
  turnParts,
  type PropPart,
  type ThrowPillowSpec,
  rugParts,
} from './prop-parts';
import { flagstones, floorKind, isPanelled, resolveRoomTemplateKind, roomTheme, wallMarks, type RoomThemePalette } from './room-themes';
import { paintWindowSky, type HeavenlySky } from './heavens';
import { createEraAtmosphereParticles } from './atmosphere-particles';
import { createRoomOccupancy, findOpenFloorSlots, findWallSlot } from './room-slot-solver';
import { externalBuildingExtensionsOf } from '@lifesim/bundled';
import { propColorsFor, wallHeightOf } from './scene-plan';
import { around, flightStorey, openingOf, STOREY } from './stairs';
import { disposeImportedGroup, makeOverrideSlotKey, validateAndNormalizeGlb } from '../export/asset-importer';
export { resolveRoomTemplateKind, resolveRoomThemePalette, type RoomTemplateKind, type RoomThemePalette } from './room-themes';

type WallId = 'back' | 'left' | 'right' | 'front';

export interface BuiltArchitecturalRoom {
  group: THREE.Group;
  theme: RoomThemePalette;
  frontWallMesh: THREE.Mesh;
  frontCurbMesh: THREE.Mesh;
  ceilingMesh: THREE.Object3D;
  frontPortalFrames: THREE.Object3D[];
  /** What lies in the openings in the floor, when the room below isn't there to be seen. */
  under: THREE.Group;
  mountedProps: RoomPropInstance[];
  /** Show only the walls that don't block this camera. */
  /** `toward` is the direction back to the camera; pass it for a camera without perspective, whose position says nothing about what it sees. */
  updateCutaway: (camera: { x: number; z: number }, isFirstPerson: boolean, toward?: { x: number; z: number } | null) => void;
  updateTimeOfDay: (minute: number) => void;
  /** Paint what is outside into the windows, where that is worth looking at: from a station, or on another world. */
  showSky: (sky: HeavenlySky) => void;
  hasTvScreen: boolean;
  applyScreenTexture: (tex: THREE.Texture | null) => void;
  updateProps: (dt: number, elapsed: number, actors?: readonly { x: number; z: number }[]) => void;
  updateApplianceDoors: (openTarget: { x: number; z: number; kind: 'fridge' | 'oven' } | null, dt: number) => void;
  updateThrowPillows: (sitters: readonly { x: number; y: number; z: number }[], dt: number) => void;
  dispose: () => void;
}

/** Paint a floor or wall surface at real scale: `metres` is how much of the room one tile of the texture covers. */
function createSurfaceTexture(theme: RoomThemePalette, kind: 'floor' | 'wall', wallH = 2.75): { tex: THREE.CanvasTexture; metres: number } | null {
  if (typeof document === 'undefined') return null;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const k = theme.templateKind;
  const under = floorKind(theme);
  const rnd = seededRandom(hashText(`${k}:${kind}`));
  let metres = 2;
  ctx.fillStyle = kind === 'floor' ? (under === 'flags' ? shade(theme.floorAccentHex, -0.18) : theme.floorHex) : theme.wallHex;
  ctx.fillRect(0, 0, S, S);
  if (kind === 'wall') {
    metres = wallH;
    const y = S * (1 - 0.95 / wallH);
    const panelled = isPanelled(theme);
    const px = S / wallH;
    if (theme.finish)
      for (const m of wallMarks(theme, 0, wallH, wallH)) {
        ctx.fillStyle = m.c;
        ctx.fillRect(m.a0 * px, S - m.y1 * px, (m.a1 - m.a0) * px, (m.y1 - m.y0) * px);
      }
    else if (k === 'bathroom' || k === 'kitchen') {
      ctx.strokeStyle = shade(theme.wallHex, -0.1);
      ctx.lineWidth = 2;
      const t = S / 14;
      for (let r = 0; r * t < S; r++)
        for (let c = -1; c < 8; c++) if (r * t > S * (k === 'bathroom' ? 0.24 : 0.42)) ctx.strokeRect(c * t * 2 + (r % 2) * t, r * t, t * 2, t);
    } else if (panelled) {
      ctx.fillStyle = shade(theme.wallHex, k === 'bar' ? -0.22 : -0.07);
      ctx.fillRect(0, y, S, S - y);
      ctx.fillStyle = theme.trimHex;
      ctx.fillRect(0, y - 6, S, 9);
      ctx.strokeStyle = shade(theme.wallHex, k === 'bar' ? -0.4 : -0.17);
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) ctx.strokeRect((i * S) / 4 + 14, y + 20, S / 4 - 28, S - y - 58);
    }
  } else if (under === 'flags') {
    metres = 2.8;
    for (const f of flagstones(0, 4, 0, 4)) {
      ctx.fillStyle = shade(theme.floorHex, f.tone);
      ctx.fillRect((f.x * S) / 4 + 2, (f.z * S) / 4 + 2, (f.w * S) / 4 - 4, S / 4 - 4);
    }
  } else if (under === 'tiles') {
    metres = k === 'store' ? 3 : 1.6;
    const t = S / 4;
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = shade((r + c) % 2 ? theme.floorHex : theme.floorAccentHex, 0.12 + rnd() * 0.06 + ((r + c) % 2 ? 0 : 0.3));
        ctx.fillRect(c * t, r * t, t, t);
        ctx.strokeStyle = shade(theme.floorAccentHex, -0.05);
        ctx.lineWidth = 3;
        ctx.strokeRect(c * t, r * t, t, t);
      }
  } else if (under === 'mats') {
    metres = 1.8;
    for (const x of [0, S / 2]) {
      ctx.fillStyle = shade(theme.floorHex, x ? 0.08 : 0);
      ctx.fillRect(x, 0, S / 2, S);
      ctx.fillStyle = '#4b5b42';
      ctx.fillRect(x, 0, 12, S);
      ctx.fillRect(x, 0, S / 2, 6);
    }
  } else if (under === 'rubber') {
    ctx.fillStyle = shade(theme.floorHex, 0.1);
    for (let i = 0; i < 900; i++) ctx.fillRect(rnd() * S, rnd() * S, 3, 3);
    ctx.strokeStyle = shade(theme.floorHex, -0.3);
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, S, S);
  } else if (under === 'earth') {
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = shade(theme.floorHex, rnd() * 0.12 - 0.07);
      ctx.beginPath();
      ctx.ellipse(rnd() * S, rnd() * S, 14 + rnd() * 42, 10 + rnd() * 22, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Boards along the room, each a slightly different tone
    const rows = 12;
    const h = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * S * 0.5;
      while (x < S) {
        const w = S * (0.4 + rnd() * 0.35);
        ctx.fillStyle = shade(theme.floorHex, rnd() * 0.16 - 0.08);
        ctx.fillRect(x, r * h, w, h);
        ctx.fillStyle = shade(theme.floorHex, -0.26);
        ctx.fillRect(x, r * h, 2, h);
        x += w;
      }
      ctx.fillStyle = shade(theme.floorHex, -0.24);
      ctx.fillRect(0, r * h, S, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return { tex, metres };
}

export function buildArchitecturalRoom(opts: {
  game: Game | null | undefined;
  place: Place;
  zone: InteriorZone;
  cameraMode: string;
  actorAge: number;
  allowAdultProps: boolean;
  enabledPropIds?: readonly string[];
  minute?: number;
  screenStyle?: 'stage-board' | 'magic-lantern' | 'widescreen-tv' | 'scrying-mirror' | 'holo-wall';
  screenGlowHex?: string;
  ambientTintHex?: string;
  eraFamily?: 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
  watchPartyGuests?: readonly { name: string; skinHex?: string; hairHex?: string; shirtHex?: string }[];
  watchPartyGuestNames?: readonly string[];
  roomPalette?: {
    floorHex?: string;
    wallHex?: string;
    trimHex?: string;
    ceilingHex?: string;
    rugHex?: string;
    wallFinish?: 'panel' | 'timber' | 'stone';
    floorKind?: 'boards' | 'tiles' | 'mats' | 'rubber' | 'earth' | 'flags';
  };
  /** Shared by every room and street the stage shows; the stage disposes them. */
  mats: WorldMaterials;
  /** Optional local custom `.glb` mesh override buffers keyed by `prop:<kind>`. */
  customPropOverrides?: ReadonlyMap<string, ArrayBuffer>;
}): BuiltArchitecturalRoom {
  const {
    place,
    zone,
    cameraMode,
    actorAge,
    allowAdultProps,
    enabledPropIds = [],
    minute = 720,
    screenStyle = 'widescreen-tv',
    screenGlowHex = '#38bdf8',
    ambientTintHex,
    eraFamily = 'modern',
    watchPartyGuests,
    watchPartyGuestNames = [],
    roomPalette,
    mats,
    customPropOverrides,
  } = opts;
  const templateKind = zone.plan?.templateKind ?? resolveRoomTemplateKind(place, zone.room);
  const rawBaseTheme = zone.plan?.theme ?? roomTheme(templateKind);
  const styledTheme: RoomThemePalette =
    roomPalette && !rawBaseTheme.isOutdoor && !rawBaseTheme.bare
      ? {
          ...rawBaseTheme,
          ...(roomPalette.floorHex ? { floorHex: roomPalette.floorHex } : {}),
          ...(roomPalette.wallHex ? { wallHex: roomPalette.wallHex } : {}),
          ...(roomPalette.trimHex ? { trimHex: roomPalette.trimHex } : {}),
          ...(roomPalette.ceilingHex ? { ceilingHex: roomPalette.ceilingHex } : {}),
          ...(roomPalette.rugHex ? { rugHex: roomPalette.rugHex } : {}),
          ...(roomPalette.wallFinish === 'timber' || roomPalette.wallFinish === 'stone'
            ? { finish: roomPalette.wallFinish }
            : roomPalette.wallFinish === 'panel'
              ? { finish: undefined }
              : {}),
          ...(roomPalette.floorKind ? { floor: roomPalette.floorKind } : {}),
        }
      : rawBaseTheme;
  const theme = dress(styledTheme, mats.style);
  const props = zone.plan?.props ?? [];
  const occupancy = createRoomOccupancy(zone.bounds, props, zone.portals);
  const group = new THREE.Group();
  group.name = `world_room_${templateKind}`;
  const b = zone.bounds;
  const w = b.maxX - b.minX;
  const d = b.maxZ - b.minZ;
  const [midX, midZ] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  const roomWallH = wallHeightOf(zone.plan);
  const wallH = theme.isOutdoor ? 0.9 : roomWallH;
  const firstPerson = cameraMode === 'first-person' && !theme.isOutdoor;

  const surface = (kind: 'floor' | 'wall') =>
    mats.surface(
      `${kind}:${theme.templateKind}:${theme.floorHex}:${theme.wallHex}${kind === 'wall' && roomWallH !== 2.75 ? `:${roomWallH.toFixed(2)}` : ''}`,
      () => {
        const made = createSurfaceTexture(theme, kind, roomWallH);
        const m = new THREE.MeshStandardMaterial({
          color: made ? '#ffffff' : kind === 'floor' ? theme.floorHex : theme.wallHex,
          map: made?.tex ?? null,
          roughness: kind === 'floor' ? 0.7 : 0.95,
        });
        m.userData.metres = made?.metres ?? 1;
        return m;
      },
    );
  const plain = (hex: string, roughness: number) =>
    mats.surface(`plain:${hex}:${roughness}`, () => new THREE.MeshStandardMaterial({ color: hex, roughness }));
  /** Repeat the pattern at its real size, so one material suits rooms of any size. */
  const tiled = (geometry: THREE.BoxGeometry, material: THREE.MeshStandardMaterial, spanX: number, spanY: number) => {
    const uv = geometry.attributes.uv!;
    const m = material.userData.metres as number;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (spanX / m), uv.getY(i) * (spanY / m));
    return new THREE.Mesh(geometry, material);
  };

  const [down, up] = [false, true].map((way) => zone.flights.filter((f) => f.up === way).map(openingOf)) as [WorldAABB[], WorldAABB[]];
  for (const r of around(b, down)) {
    const [rw, rd] = [r.maxX - r.minX, r.maxZ - r.minZ];
    const material = surface('floor');
    const floor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.06, rd), material);
    floor.position.set((r.minX + r.maxX) / 2, -0.03, (r.minZ + r.maxZ) / 2);
    // The pattern runs on from one piece to the next.
    const uv = floor.geometry.attributes.uv!;
    const m = material.userData.metres as number;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (r.minX - b.minX + uv.getX(i) * rw) / m, (b.maxZ - r.maxZ + uv.getY(i) * rd) / m);
    floor.name = 'world_floor';
    floor.receiveShadow = true;
    group.add(floor);
  }

  // Stairs, and the dark they go down into.
  const under = new THREE.Group();
  group.add(under);
  const pieces = zone.plan?.stairs.flatMap((s) => s.pieces) ?? [];
  const steps = pieces.filter((p) => !p.sunk);
  if (steps.length) group.add(buildPartsMesh(steps, mats));
  const sunk = pieces.filter((p) => p.sunk);
  if (sunk.length) under.add(buildPartsMesh(sunk, mats));
  const shaftStorey = zone.flights[0] ? flightStorey(zone.flights[0]) : STOREY;
  for (const h of down) {
    const [hw, hd, x, z] = [h.maxX - h.minX, h.maxZ - h.minZ, (h.minX + h.maxX) / 2, (h.minZ + h.maxZ) / 2];
    const shaft = new THREE.BoxGeometry(hw, shaftStorey, hd);
    const sides = shaft.clone();
    // All but its lid: that is where you look in.
    sides.setIndex([...shaft.index!.array].filter((_, i) => i < 12 || i >= 18));
    sides.clearGroups();
    const dark = mats.surface('shaft', () => new THREE.MeshStandardMaterial({ color: '#1f1b20', roughness: 1, side: THREE.BackSide }));
    // Seen from outside the room it isn't there: its near sides hide what is in it, and show nothing themselves.
    const unseen = mats.surface('shaft:outside', () => new THREE.MeshStandardMaterial({ colorWrite: false }));
    for (const material of [dark, unseen]) {
      const side = new THREE.Mesh(material === unseen ? sides : shaft, material);
      side.position.set(x, -shaftStorey / 2 - 0.03, z);
      if (material === unseen) side.renderOrder = -1;
      under.add(side);
    }
  }

  const trimParts = (len: number): PropPart[] => [
    { s: 'box', x: 0, y: 0, z: 0, w: len, h: 0.13, d: 0.05, c: theme.trimHex },
    { s: 'box', x: 0, y: wallH - 0.09, z: 0, w: len, h: 0.09, d: 0.07, c: theme.trimHex },
  ];
  const walls: Record<WallId, THREE.Group> = { back: new THREE.Group(), left: new THREE.Group(), right: new THREE.Group(), front: new THREE.Group() };
  const wallMeshes = {} as Record<WallId, THREE.Mesh>;
  for (const id of Object.keys(walls) as WallId[]) {
    const alongX = id === 'back' || id === 'front';
    const len = alongX ? w + 0.24 : d;
    const mesh = tiled(new THREE.BoxGeometry(alongX ? len : 0.12, wallH, alongX ? 0.12 : len), surface('wall'), len, wallH);
    const px = id === 'left' ? b.minX - 0.06 : id === 'right' ? b.maxX + 0.06 : midX;
    const pz = id === 'back' ? b.minZ - 0.06 : id === 'front' ? b.maxZ + 0.06 : midZ;
    mesh.position.set(px, wallH / 2, pz);
    mesh.receiveShadow = true;
    mesh.name = `${id[0]!.toUpperCase()}${id.slice(1)} wall`;
    wallMeshes[id] = mesh;
    walls[id].add(mesh);
    if (!theme.isOutdoor && !theme.bare) {
      const inset = 0.06;
      const turned = turnParts(trimParts(alongX ? w : d), alongX ? 0 : 1);
      walls[id].add(
        buildPartsMesh(
          [
            {
              kind: 'trim',
              parts: turned,
              x: px + (alongX ? 0 : id === 'left' ? inset : -inset),
              y: 0,
              z: pz + (alongX ? (id === 'back' ? inset : -inset) : 0),
            },
          ],
          mats,
          {
            shadows: false,
            ink: false,
          },
        ),
      );
    }
    const hungStatic = props.filter((p) => p.wall === id && p.kind !== 'door');
    if (id !== 'front' && hungStatic.length) walls[id].add(buildPartsMesh(hungStatic, mats, { shadows: false }));
    group.add(walls[id]);
  }

  // Real hinged interior room doors: static jambs/lintel on wall + pivoting era-styled leaf that swings inward on approach.
  interface RoomDoorLeaf {
    x: number;
    z: number;
    pivot: THREE.Group;
    closedYaw: number;
    openYaw: number;
    angle: number;
  }
  const roomDoors: RoomDoorLeaf[] = [];
  const frontDoorGroups: THREE.Object3D[] = [];
  const doorEra = propEraForKit(zone.plan?.kit);
  const doorAccent = zone.plan ? propColorsFor(zone.plan.templateKind, zone.plan.kit).accent : theme.trimHex;
  for (const p of props) {
    if (p.kind !== 'door' || !p.wall) continue;
    const dw = Math.max(p.w, p.d);
    const frameC = doorEra === 'primitive' ? '#5a3d24' : doorEra === 'scifi' ? '#9aa7b4' : theme.trimHex;
    const frameLocal: PropPart[] = [
      { s: 'box', x: -dw / 2 - 0.05, y: 0, z: 0, w: 0.1, h: 2.12, d: 0.12, c: frameC },
      { s: 'box', x: dw / 2 + 0.05, y: 0, z: 0, w: 0.1, h: 2.12, d: 0.12, c: frameC },
      { s: 'box', x: 0, y: 2.06, z: 0, w: dw + 0.2, h: 0.1, d: 0.12, c: frameC },
      // Dark doorway reveal behind the swinging leaf
      { s: 'box', x: 0, y: 0, z: -0.02, w: dw - 0.02, h: 2.06, d: 0.02, c: '#1b1d22' },
    ];
    const turnedFrame = turnParts(frameLocal, p.turns ?? 0);
    const frameMesh = buildPartsMesh([{ kind: 'door-frame', x: p.x, y: p.y, z: p.z, parts: turnedFrame }], mats, { shadows: false });

    const pivot = new THREE.Group();
    pivot.matrixAutoUpdate = true;
    let hx = p.x;
    let hz = p.z;
    let closedYaw = 0;
    let openYaw = 0;
    if (p.wall === 'back') {
      hx = p.x - dw / 2;
      hz = p.z + 0.04;
      closedYaw = 0;
      openYaw = -1.35;
    } else if (p.wall === 'front') {
      hx = p.x - dw / 2;
      hz = p.z - 0.04;
      closedYaw = 0;
      openYaw = 1.35;
    } else if (p.wall === 'left') {
      hx = p.x + 0.04;
      hz = p.z - dw / 2;
      closedYaw = -Math.PI / 2;
      openYaw = -Math.PI / 2 + 1.35;
    } else {
      hx = p.x - 0.04;
      hz = p.z - dw / 2;
      closedYaw = -Math.PI / 2;
      openYaw = -Math.PI / 2 - 1.35;
    }
    pivot.position.set(hx, p.y, hz);
    pivot.rotation.y = closedYaw;
    pivot.add(
      buildPartsMesh([{ kind: 'door', x: 0, y: 0, z: 0, parts: buildDoorLeafParts(dw, 2.06, doorEra, doorAccent, theme.trimHex) }], mats, {
        shadows: false,
      }),
    );
    roomDoors.push({ x: p.x, z: p.z, pivot, closedYaw, openYaw, angle: closedYaw });

    if (p.wall === 'front') {
      frameMesh.visible = firstPerson;
      pivot.visible = firstPerson;
      group.add(frameMesh);
      group.add(pivot);
      frontDoorGroups.push(frameMesh, pivot);
    } else {
      walls[p.wall].add(frameMesh);
      walls[p.wall].add(pivot);
    }
  }

  const offworld =
    zone.plan?.kit === 'station' ||
    zone.plan?.kit === 'otherworld' ||
    zone.plan?.kit === 'lunar' ||
    zone.plan?.kit === 'martian' ||
    zone.plan?.kit === 'fey' ||
    zone.plan?.kit === 'primitive';
  const panes = offworld ? props.filter((p) => p.kind === 'window' && p.wall === 'back') : [];
  let view: { ctx: CanvasRenderingContext2D; map: THREE.CanvasTexture; material: THREE.Material; key: string } | null = null;
  const showSky = (sky: HeavenlySky) => {
    if (!panes.length) return;
    if (!view) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 448;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshBasicMaterial({ map, fog: false, toneMapped: false });
      view = { ctx, map, material, key: '' };
      for (const p of panes) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(p.w - 0.14, 1.06), material);
        // Over the glass and under the bars across it.
        pane.position.set(p.x, p.y + 0.6, p.z + 0.044);
        walls.back.add(pane);
      }
    }
    const key = JSON.stringify([sky.top, sky.horizon, sky.stars, sky.globes]);
    if (key === view.key) return;
    view.key = key;
    paintWindowSky(view.ctx, sky, { x: 0, y: 0, w: 512, h: 448 });
    view.map.needsUpdate = true;
  };

  // The front wall is cut away except in first person, together with its doors.
  const frontPortalFrames: THREE.Object3D[] = [
    ...props
      .filter((p) => p.wall === 'front' && p.kind !== 'door')
      .map((p) => {
        const frame = buildPartsMesh([p], mats, { shadows: false });
        frame.visible = firstPerson;
        group.add(frame);
        return frame;
      }),
    ...frontDoorGroups,
  ];
  walls.front.visible = firstPerson;

  const frontCurbMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.1, 0.1), plain(theme.trimHex, 0.6));
  frontCurbMesh.name = 'Front skirting';
  frontCurbMesh.position.set(midX, 0.05, b.maxZ + 0.05);
  const ceilingMesh = new THREE.Group();
  for (const r of around({ minX: b.minX - 0.12, maxX: b.maxX + 0.12, minZ: b.minZ - 0.12, maxZ: b.maxZ + 0.12 }, up)) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(r.maxX - r.minX, 0.05, r.maxZ - r.minZ), plain(theme.ceilingHex, 0.92));
    piece.position.set((r.minX + r.maxX) / 2, wallH + 0.025, (r.minZ + r.maxZ) / 2);
    piece.name = 'Ceiling';
    ceilingMesh.add(piece);
  }
  ceilingMesh.visible = firstPerson;
  // Left out of the picture, but there all the same for whoever takes the whole room along.
  for (const o of [walls.front, ceilingMesh, ...frontPortalFrames]) o.userData.cutAway = true;
  group.add(frontCurbMesh, ceilingMesh);

  const kit = zone.plan?.kit;
  const useHollowAppliances = !kit || kit === 'solarpunk';
  const applianceDoors: {
    kind: 'fridge' | 'oven';
    x: number;
    z: number;
    root: THREE.Group;
    pivot: THREE.Group;
    closed: number;
    open: number;
    axis: 'y' | 'x';
    angle: number;
  }[] = [];
  const throwPillows: { spec: ThrowPillowSpec; root: THREE.Group }[] = [];
  let roomDisposed = false;
  const customGlbGroups: THREE.Object3D[] = [];
  const soft: PlacedParts[] = [];
  for (const p of props) {
    if (p.wall) continue;
    const overrideKey = makeOverrideSlotKey('prop', p.kind);
    const overrideBuf = customPropOverrides?.get(overrideKey);
    if (overrideBuf) {
      const slot = new THREE.Group();
      slot.name = `custom_prop_${p.kind}`;
      slot.position.set(p.x, p.y, p.z);
      slot.rotation.y = facingOf(p);
      group.add(slot);
      void validateAndNormalizeGlb(overrideBuf, { filename: `${p.kind}.glb`, targetDims: madeSize(p) }).then((res) => {
        if (roomDisposed) {
          if (res.ok) disposeImportedGroup(res.group);
          return;
        }
        if (res.ok) {
          slot.add(res.group);
          customGlbGroups.push(res.group);
        } else {
          const fallback = buildPartsMesh([{ x: 0, y: 0, z: 0, parts: p.parts }], mats, { bevel: 0.025 });
          slot.add(fallback);
        }
      });
      continue;
    }
    if (p.kind === 'sofa' || p.kind === 'armchair') {
      const colors = propColorsFor(templateKind, kit);
      const made = madeSize(p);
      const whole = without(buildProp(p.kind, made.w, made.d, colors, 1, { omitPillow: true }), p.gone);
      const baseParts = spinParts(turnParts(whole, p.turns), p.spin ?? 0);
      if (p.gone?.includes(CUSHION)) {
        soft.push({ kind: p.kind, x: p.x, y: p.y, z: p.z, parts: baseParts });
        continue;
      }
      const inner = made.w - 0.36;
      const lpx = p.kind === 'sofa' ? -inner / 2 + 0.18 : -inner / 2 + 0.16;
      const lpz = p.kind === 'sofa' ? -made.d / 2 + 0.36 : -made.d / 2 + 0.34;
      const t = ((p.turns % 4) + 4) % 4;
      const { x: rx, z: rz } = rotated(lpx, lpz, facingOf(p));
      const spec: ThrowPillowSpec = {
        propX: p.x,
        propY: p.y,
        propZ: p.z,
        restX: p.x + rx,
        restY: p.y + 0.47,
        restZ: p.z + rz,
        w: 0.32,
        h: 0.28,
        d: 0.12,
        color: colors.accent,
        turns: t,
        ...(p.spin ? { spin: p.spin } : {}),
        seatKind: p.kind,
        propW: made.w,
        propD: made.d,
      };
      const root = new THREE.Group();
      root.name = `throw-pillow:${p.kind}`;
      root.position.set(spec.restX, spec.restY, spec.restZ);
      root.rotation.y = facingOf(p);
      const pParts: PropPart[] = [{ s: 'box', x: 0, y: 0, z: 0, w: spec.w, h: spec.h, d: spec.d, c: spec.color }];
      root.add(buildPartsMesh([{ kind: 'cushion', x: 0, y: 0, z: 0, parts: pParts }], mats, { shadows: false }));
      group.add(root);
      throwPillows.push({ spec, root });
      soft.push({ kind: p.kind, x: p.x, y: p.y, z: p.z, parts: baseParts });
      continue;
    }
    if (!useHollowAppliances || (p.kind !== 'fridge' && p.kind !== 'stove')) {
      soft.push(p);
      continue;
    }
    const appKind: 'fridge' | 'oven' = p.kind === 'fridge' ? 'fridge' : 'oven';
    const made = madeSize(p);
    const baseParts = spinParts(
      turnParts(without(buildProp(p.kind, made.w, made.d, propColorsFor(templateKind, kit), 1, { omitDoor: true }), p.gone), p.turns),
      p.spin ?? 0,
    );
    const lhx = appKind === 'fridge' ? -made.w / 2 + 0.015 : 0;
    const lhz = made.d / 2 - 0.015;
    const closedYaw = facingOf(p);
    const { x: rx, z: rz } = rotated(lhx, lhz, closedYaw);
    const root = new THREE.Group();
    root.position.set(p.x + rx, p.y + (appKind === 'fridge' ? 0.66 : 0.16), p.z + rz);
    root.rotation.y = closedYaw;
    const pivot = new THREE.Group();
    pivot.add(
      buildPartsMesh([{ kind: `${appKind}-door`, x: 0, y: 0, z: 0, parts: buildApplianceDoorParts(appKind, made.w, made.d) }], mats, {
        shadows: false,
      }),
    );
    root.add(pivot);
    group.add(root);
    applianceDoors.push({
      kind: appKind,
      x: p.x,
      z: p.z,
      root,
      pivot,
      closed: appKind === 'fridge' ? closedYaw : 0,
      open: appKind === 'fridge' ? closedYaw - Math.PI * 0.58 : Math.PI * 0.44,
      axis: appKind === 'fridge' ? 'y' : 'x',
      angle: appKind === 'fridge' ? closedYaw : 0,
    });
    soft.push({ kind: p.kind, x: p.x, y: p.y, z: p.z, parts: baseParts });
  }
  const rug = zone.plan?.rug;
  if (rug)
    soft.push({
      kind: 'rug',
      x: rug.x,
      y: 0,
      z: rug.z,
      parts: rugParts(rug.w, rug.d, rug.color),
    });
  // A soft mat of light marks each way out
  for (const p of zone.portals.filter((q) => q.kind !== 'stairs'))
    soft.push({
      kind: 'doormat',
      x: p.x,
      y: 0,
      z: p.z,
      parts: [{ s: 'box', x: 0, y: 0, z: 0, w: 0.8, h: 0.016, d: 0.5, c: p.kind === 'exit' ? '#c9824a' : shade(theme.floorHex, -0.3) }],
    });
  group.add(buildPartsMesh(soft, mats, { bevel: 0.025 }));

  // Mount era-morphing live VideoTexture / CanvasTexture screen housings flush onto TV furniture,
  // or attach a compact era-matched wall screen in living/common rooms that lack a modern TV prop.
  const tvScreenMeshes: THREE.Mesh[] = [];
  const tvScreenMat = new THREE.MeshBasicMaterial({ color: '#1b2638', toneMapped: false });
  const tvScreenGeomList: THREE.BufferGeometry[] = [];
  const tvFrameGroup = new THREE.Group();
  tvFrameGroup.name = `world_screen_housing_${screenStyle}`;
  const frameMats: THREE.Material[] = [];
  const addHousingPart = (geom: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, name?: string) => {
    tvScreenGeomList.push(geom);
    frameMats.push(mat);
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    if (name) m.name = name;
    m.userData.skipFlat2D = true;
    tvFrameGroup.add(m);
    return m;
  };
  const mountScreenUnit = (px: number, py: number, pz: number, yaw: number, sw: number, sh: number) => {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const geom = new THREE.PlaneGeometry(sw, sh);
    tvScreenGeomList.push(geom);
    const mesh = new THREE.Mesh(geom, tvScreenMat);
    mesh.position.set(px + fwdX * 0.048, py, pz + fwdZ * 0.048);
    mesh.rotation.y = yaw;
    mesh.name = 'world_tv_screen_live';
    mesh.userData.skipFlat2D = true;
    tvScreenMeshes.push(mesh);
    group.add(mesh);

    if (screenStyle === 'stage-board') {
      const woodMat = new THREE.MeshStandardMaterial({ color: '#6b3e1f', roughness: 0.78 });
      const lanternMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
      addHousingPart(new THREE.BoxGeometry(sw + 0.28, sh + 0.26, 0.05), woodMat, px + fwdX * 0.02, py, pz + fwdZ * 0.02, yaw, 'screen_stage_frame');
      for (const side of [-1, 1]) {
        const lx = px + Math.cos(yaw) * (side * (sw / 2 + 0.18)) + fwdX * 0.09;
        const lz = pz - Math.sin(yaw) * (side * (sw / 2 + 0.18)) + fwdZ * 0.09;
        addHousingPart(new THREE.CylinderGeometry(0.06, 0.07, 0.22, 10), lanternMat, lx, py + sh / 2 - 0.02, lz, yaw);
      }
    } else if (screenStyle === 'magic-lantern') {
      const brassMat = new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.72, roughness: 0.28 });
      const clothMat = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.7 });
      addHousingPart(new THREE.BoxGeometry(sw + 0.2, sh + 0.2, 0.05), clothMat, px + fwdX * 0.02, py, pz + fwdZ * 0.02, yaw, 'screen_lantern_frame');
      addHousingPart(new THREE.BoxGeometry(0.28, 0.22, 0.36), brassMat, px + fwdX * 0.9, py - 0.34, pz + fwdZ * 0.9, yaw, 'screen_lantern_body');
    } else if (screenStyle === 'scrying-mirror') {
      const giltMat = new THREE.MeshStandardMaterial({
        color: '#eab308',
        metalness: 0.8,
        roughness: 0.22,
        emissive: '#92400e',
        emissiveIntensity: 0.55,
      });
      const runeMat = new THREE.MeshBasicMaterial({ color: screenGlowHex || '#c084fc' });
      addHousingPart(new THREE.BoxGeometry(sw + 0.24, sh + 0.26, 0.05), giltMat, px + fwdX * 0.02, py, pz + fwdZ * 0.02, yaw, 'screen_scrying_arch');
      const halo = new THREE.TorusGeometry(Math.max(sw, sh) * 0.56, 0.042, 10, 32);
      addHousingPart(halo, runeMat, px + fwdX * 0.068, py + 0.02, pz + fwdZ * 0.068, yaw, 'screen_scrying_halo');
    } else if (screenStyle === 'holo-wall') {
      const tiMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.8, roughness: 0.22 });
      const glowMat = new THREE.MeshBasicMaterial({ color: screenGlowHex || '#22d3ee' });
      addHousingPart(
        new THREE.BoxGeometry(sw + 0.28, 0.1, 0.12),
        tiMat,
        px + fwdX * 0.04,
        py - sh / 2 - 0.07,
        pz + fwdZ * 0.04,
        yaw,
        'screen_holo_emitter',
      );
      addHousingPart(new THREE.BoxGeometry(sw + 0.24, 0.045, 0.045), glowMat, px + fwdX * 0.065, py - sh / 2 - 0.015, pz + fwdZ * 0.065, yaw);
      addHousingPart(new THREE.BoxGeometry(sw + 0.24, 0.045, 0.045), glowMat, px + fwdX * 0.065, py + sh / 2 + 0.035, pz + fwdZ * 0.065, yaw);
    } else {
      const bezelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45, metalness: 0.2 });
      addHousingPart(new THREE.BoxGeometry(sw + 0.06, sh + 0.06, 0.03), bezelMat, px + fwdX * 0.02, py, pz + fwdZ * 0.02, yaw, 'screen_tv_bezel');
    }
  };
  const tvProps = props.filter((q) => q.kind === 'tv');
  const allowScreens = zone.plan?.kit !== 'primitive';
  if (allowScreens) {
    for (const p of tvProps) {
      const sw = Math.max(0.55, Math.min(madeSize(p).w * 0.86, 1.15) - 0.06);
      mountScreenUnit(p.x, p.y + 0.83, p.z, facingOf(p), sw, 0.56);
    }
    // Where people sit down of an evening, in worlds that have such a thing. Not in a great hall, or before a judge.
    if (
      tvProps.length === 0 &&
      !theme.isOutdoor &&
      zone.plan?.kit !== 'medieval' &&
      ['living', 'bedroom', 'bar', 'cafe', 'lounge'].includes(templateKind)
    ) {
      mountScreenUnit(midX, 1.38, b.minZ + 0.05, 0, Math.min(1.25, Math.max(0.75, w * 0.34)), 0.68);
    }
  }
  if (tvFrameGroup.children.length > 0) group.add(tvFrameGroup);
  let currentScreenMap: THREE.Texture | null = null;
  const applyScreenTexture = (tex: THREE.Texture | null) => {
    if (!tvScreenMeshes.length || tex === currentScreenMap) return;
    currentScreenMap = tex;
    tvScreenMat.map = tex;
    tvScreenMat.color.set(tex ? '#ffffff' : screenGlowHex || '#1b2638');
    tvScreenMat.needsUpdate = true;
  };
  if (ambientTintHex && typeof THREE.Color === 'function') {
    group.userData.ambientTintHex = ambientTintHex;
  }

  // Lightweight pooled era-matched ambient particles (embers, steam, dust, ley-motes, holo-dust)
  const eraParticles = !theme.isOutdoor ? createEraAtmosphereParticles(eraFamily, zone.bounds) : null;
  if (eraParticles) group.add(eraParticles.points);

  // Visible in-room watch-party guest figures placed in collision-free open-floor slots facing the screen.
  const guestGroup = new THREE.Group();
  guestGroup.name = 'world_watch_party_guests';
  const resolvedGuests: readonly { name: string; skinHex?: string; hairHex?: string; shirtHex?: string }[] =
    watchPartyGuests && watchPartyGuests.length > 0 ? watchPartyGuests.slice(0, 4) : watchPartyGuestNames.slice(0, 4).map((name) => ({ name }));
  const guestShirts = ['#3b82f6', '#10b981', '#ec4899', '#f59e0b', '#8b5cf6', '#06b6d4'];
  const guestSkins = ['#e5b89a', '#c99674', '#8d5d42', '#f1d0b8'];
  const guestHairs = ['#2d201a', '#5a3a28', '#1b1d24', '#9a6838'];
  if (!theme.isOutdoor && templateKind === 'living' && resolvedGuests.length > 0) {
    const firstTv = tvProps[0];
    const focus = firstTv ? { x: firstTv.x, z: firstTv.z } : { x: midX, z: b.minZ + 0.5 };
    const openSlots = findOpenFloorSlots(occupancy, resolvedGuests.length, 0.28, { focus, pad: 0.1 });
    resolvedGuests.forEach((guest, idx) => {
      const slot = openSlots[idx];
      if (!slot) return;
      const fig = new THREE.Group();
      fig.name = `watch_party_guest_${idx}_${guest.name}`;
      const shirtMat = new THREE.MeshStandardMaterial({ color: guest.shirtHex ?? guestShirts[idx % guestShirts.length], roughness: 0.62 });
      const skinMat = new THREE.MeshStandardMaterial({ color: guest.skinHex ?? guestSkins[idx % guestSkins.length], roughness: 0.58 });
      const hairMat = new THREE.MeshStandardMaterial({ color: guest.hairHex ?? guestHairs[idx % guestHairs.length], roughness: 0.72 });
      const legMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });
      frameMats.push(shirtMat, skinMat, hairMat, legMat);
      const legG = new THREE.CylinderGeometry(0.055, 0.048, 0.64, 8);
      const hipG = new THREE.BoxGeometry(0.24, 0.12, 0.16);
      const torsoG = new THREE.BoxGeometry(0.28, 0.44, 0.16);
      const armG = new THREE.CylinderGeometry(0.04, 0.035, 0.42, 8);
      const headG = new THREE.SphereGeometry(0.115, 12, 10);
      const hairG = new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
      tvScreenGeomList.push(legG, hipG, torsoG, armG, headG, hairG);
      for (const sx of [-0.075, 0.075]) {
        const leg = new THREE.Mesh(legG, legMat);
        leg.position.set(sx, 0.32, 0);
        fig.add(leg);
        const arm = new THREE.Mesh(armG, shirtMat);
        arm.position.set(sx * 2.35, 0.9, 0);
        fig.add(arm);
      }
      const hips = new THREE.Mesh(hipG, legMat);
      hips.position.y = 0.68;
      const torso = new THREE.Mesh(torsoG, shirtMat);
      torso.position.y = 0.95;
      const head = new THREE.Mesh(headG, skinMat);
      head.position.y = 1.3;
      const hair = new THREE.Mesh(hairG, hairMat);
      hair.position.set(0, 1.32, -0.01);
      fig.add(hips, torso, head, hair);
      fig.position.set(slot.x, 0, slot.z);
      fig.rotation.y = slot.yaw;
      guestGroup.add(fig);
    });
    group.add(guestGroup);
  }

  // Neutral mod room prop hooks placed into verified collision-free wall slots using exact declared footprints.
  const mountedProps: RoomPropInstance[] = [];
  const extPropIds = new Set<string>(enabledPropIds);
  for (const ext of externalBuildingExtensionsOf(actorAge)) {
    const extra = ext.resolveRoomProps?.({
      game: opts.game ?? undefined,
      placeId: place.id,
      roomId: zone.room.id,
      roomKind: theme.templateKind,
    });
    if (extra) for (const id of extra) extPropIds.add(id);
  }
  if (extPropIds.size > 0) {
    const hooks = roomPropHooksOf({ roomKind: theme.templateKind, actorAge, includeAdult: allowAdultProps });
    for (const hook of hooks) {
      if (!extPropIds.has(hook.id)) continue;
      try {
        const fw = Math.max(0.25, hook.footprint?.w ?? 1.15);
        const fd = Math.max(0.25, hook.footprint?.d ?? 0.95);
        const slot = findWallSlot(occupancy, hook.id, fw, fd, { preferWalls: ['right', 'left', 'back', 'front'], pad: 0.1 });
        const inst = hook.build({
          THREE,
          roomId: zone.room.id,
          roomKind: theme.templateKind,
          bounds: zone.bounds,
          slot: { x: slot.x, z: slot.z, yaw: slot.yaw, w: slot.w, d: slot.d, wall: slot.wall },
        });
        if (inst) {
          mountedProps.push(inst);
          group.add(inst.root);
        }
      } catch {
        /* isolate failed mod room prop */
      }
    }
  }

  const updateTimeOfDay = (min: number) => {
    mats.setLight(Math.max(0, Math.sin(Math.max(0, Math.min(Math.PI, ((min - 330) / 840) * Math.PI)))), true);
  };
  updateTimeOfDay(minute);

  return {
    group,
    theme,
    frontWallMesh: wallMeshes.front,
    frontCurbMesh,
    ceilingMesh,
    frontPortalFrames,
    under,
    mountedProps,
    updateCutaway: (cam, isFirstPerson, toward) => {
      // Hide whichever walls stand between the camera and the room. Walls seen edge-on stay: they hide nothing.
      const EDGE = 0.08;
      walls.back.visible = isFirstPerson || (toward ? toward.z > -EDGE : cam.z > b.minZ);
      walls.left.visible = isFirstPerson || (toward ? toward.x > -EDGE : cam.x > b.minX);
      walls.right.visible = isFirstPerson || (toward ? toward.x < EDGE : cam.x < b.maxX);
      walls.front.visible = isFirstPerson || (toward ? toward.z < EDGE : cam.z < b.minZ);
      for (const f of frontPortalFrames) f.visible = walls.front.visible;
      ceilingMesh.visible = isFirstPerson;
      frontCurbMesh.visible = !walls.front.visible;
    },
    updateTimeOfDay,
    showSky,
    hasTvScreen: tvScreenMeshes.length > 0,
    applyScreenTexture,
    updateProps: (dt, elapsed, actors) => {
      for (const mp of mountedProps) mp.update?.(dt, elapsed);
      eraParticles?.update(dt, elapsed);
      if (roomDoors.length) {
        const k = Math.min(1, Math.max(0.05, dt * 8.5));
        for (const d of roomDoors) {
          const near = !!actors?.some((a) => Math.hypot(a.x - d.x, a.z - d.z) <= 1.9);
          const target = near ? d.openYaw : d.closedYaw;
          if (Math.abs(target - d.angle) > 0.004) {
            d.angle += (target - d.angle) * k;
            d.pivot.rotation.y = d.angle;
          } else if (d.angle !== target) {
            d.angle = target;
            d.pivot.rotation.y = target;
          }
        }
      }
    },
    updateApplianceDoors: (openTarget, dt) => {
      const k = Math.min(1, Math.max(0.06, dt * 8.0));
      for (const ad of applianceDoors) {
        const match = openTarget !== null && ad.kind === openTarget.kind && Math.hypot(ad.x - openTarget.x, ad.z - openTarget.z) <= 0.7;
        const target = match ? ad.open : ad.closed;
        if (Math.abs(target - ad.angle) > 0.004) {
          ad.angle += (target - ad.angle) * k;
          if (ad.axis === 'y') ad.root.rotation.y = ad.angle;
          else ad.pivot.rotation.x = ad.angle;
        } else if (ad.angle !== target) {
          ad.angle = target;
          if (ad.axis === 'y') ad.root.rotation.y = ad.angle;
          else ad.pivot.rotation.x = ad.angle;
        }
      }
    },
    updateThrowPillows: (sitters, dt) => {
      const k = Math.min(1, Math.max(0.08, dt * 8.0));
      for (const tp of throwPillows) {
        const dst = computeThrowPillowPos(tp.spec, sitters);
        tp.root.position.x += (dst.x - tp.root.position.x) * k;
        tp.root.position.y += (dst.y - tp.root.position.y) * k;
        tp.root.position.z += (dst.z - tp.root.position.z) * k;
        tp.root.rotation.y = dst.yaw;
      }
    },
    dispose: () => {
      roomDisposed = true;
      for (const cg of customGlbGroups) disposeImportedGroup(cg);
      customGlbGroups.length = 0;
      eraParticles?.dispose();
      for (const mp of mountedProps) mp.dispose();
      for (const g of tvScreenGeomList) g.dispose();
      for (const fm of frameMats) fm.dispose();
      tvScreenMat.dispose();
      view?.map.dispose();
      view?.material.dispose();
      disposeParts(group);
    },
  };
}
