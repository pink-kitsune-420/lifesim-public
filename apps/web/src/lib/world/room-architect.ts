import * as THREE from 'three';
import type { Game, Place } from '@lifesim/engine';
import type { InteriorZone } from './world-controller';
import { roomPropHooksOf, type RoomPropInstance } from '../rig3d/mod-hooks';
import { buildPartsMesh, disposeParts, type PlacedParts, type WorldMaterials } from './prop-mesh';
import { hashText, seededRandom, shade, turnParts, type PropPart } from './prop-parts';
import { flagstones, floorKind, isPanelled, resolveRoomTemplateKind, roomTheme, wallMarks, type RoomThemePalette } from './room-themes';
import { WALL_HEIGHT } from './scene-plan';
export { resolveRoomTemplateKind, resolveRoomThemePalette, type RoomTemplateKind, type RoomThemePalette } from './room-themes';

type WallId = 'back' | 'left' | 'right' | 'front';

export interface BuiltArchitecturalRoom {
  group: THREE.Group;
  theme: RoomThemePalette;
  frontWallMesh: THREE.Mesh;
  frontCurbMesh: THREE.Mesh;
  ceilingMesh: THREE.Mesh;
  frontPortalFrames: THREE.Object3D[];
  mountedProps: RoomPropInstance[];
  /** Show only the walls that don't block this camera. */
  /** `toward` is the direction back to the camera; pass it for a camera without perspective, whose position says nothing about what it sees. */
  updateCutaway: (camera: { x: number; z: number }, isFirstPerson: boolean, toward?: { x: number; z: number } | null) => void;
  updateTimeOfDay: (minute: number) => void;
  updateProps: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

/** Paint a floor or wall surface at real scale: `metres` is how much of the room one tile of the texture covers. */
function createSurfaceTexture(theme: RoomThemePalette, kind: 'floor' | 'wall'): { tex: THREE.CanvasTexture; metres: number } | null {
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
    metres = WALL_HEIGHT;
    const y = S * (1 - 0.95 / WALL_HEIGHT);
    const panelled = isPanelled(theme);
    const px = S / WALL_HEIGHT;
    if (theme.finish)
      for (const m of wallMarks(theme, 0, WALL_HEIGHT, WALL_HEIGHT)) {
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
  /** Shared by every room and street the stage shows; the stage disposes them. */
  mats: WorldMaterials;
}): BuiltArchitecturalRoom {
  const { place, zone, cameraMode, actorAge, allowAdultProps, enabledPropIds = [], minute = 720, mats } = opts;
  const templateKind = zone.plan?.templateKind ?? resolveRoomTemplateKind(place, zone.room);
  const theme = zone.plan?.theme ?? roomTheme(templateKind);
  const props = zone.plan?.props ?? [];
  const group = new THREE.Group();
  group.name = `world_room_${templateKind}`;
  const w = zone.space.width;
  const d = zone.space.depth;
  const wallH = theme.isOutdoor ? 0.9 : WALL_HEIGHT;
  const firstPerson = cameraMode === 'first-person' && !theme.isOutdoor;

  const surface = (kind: 'floor' | 'wall') =>
    mats.surface(`${kind}:${theme.templateKind}:${theme.floorHex}:${theme.wallHex}`, () => {
      const made = createSurfaceTexture(theme, kind);
      const m = new THREE.MeshStandardMaterial({
        color: made ? '#ffffff' : kind === 'floor' ? theme.floorHex : theme.wallHex,
        map: made?.tex ?? null,
        roughness: kind === 'floor' ? 0.7 : 0.95,
      });
      m.userData.metres = made?.metres ?? 1;
      return m;
    });
  const plain = (hex: string, roughness: number) =>
    mats.surface(`plain:${hex}:${roughness}`, () => new THREE.MeshStandardMaterial({ color: hex, roughness }));
  /** Repeat the pattern at its real size, so one material suits rooms of any size. */
  const tiled = (geometry: THREE.BoxGeometry, material: THREE.MeshStandardMaterial, spanX: number, spanY: number) => {
    const uv = geometry.attributes.uv!;
    const m = material.userData.metres as number;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (spanX / m), uv.getY(i) * (spanY / m));
    return new THREE.Mesh(geometry, material);
  };

  const floor = tiled(new THREE.BoxGeometry(w, 0.06, d), surface('floor'), w, d);
  floor.position.y = -0.03;
  floor.name = 'world_floor';
  floor.receiveShadow = true;
  group.add(floor);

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
    const px = id === 'left' ? -w / 2 - 0.06 : id === 'right' ? w / 2 + 0.06 : 0;
    const pz = id === 'back' ? -d / 2 - 0.06 : id === 'front' ? d / 2 + 0.06 : 0;
    mesh.position.set(px, wallH / 2, pz);
    mesh.receiveShadow = true;
    wallMeshes[id] = mesh;
    walls[id].add(mesh);
    if (!theme.isOutdoor && !theme.bare) {
      const inset = 0.06;
      const turned = turnParts(trimParts(alongX ? w : d), alongX ? 0 : 1);
      walls[id].add(
        buildPartsMesh([{ parts: turned, x: px + Math.sign(-px) * inset, y: 0, z: pz + Math.sign(-pz) * inset }], mats, {
          shadows: false,
          ink: false,
        }),
      );
    }
    const hung = props.filter((p) => p.wall === id);
    if (id !== 'front' && hung.length) walls[id].add(buildPartsMesh(hung, mats, { shadows: false }));
    group.add(walls[id]);
  }

  // The front wall is cut away except in first person, together with its doors.
  const frontPortalFrames: THREE.Object3D[] = props
    .filter((p) => p.wall === 'front')
    .map((p) => {
      const frame = buildPartsMesh([p], mats, { shadows: false });
      frame.visible = firstPerson;
      group.add(frame);
      return frame;
    });
  walls.front.visible = firstPerson;

  const frontCurbMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.1, 0.1), plain(theme.trimHex, 0.6));
  frontCurbMesh.position.set(0, 0.05, d / 2 + 0.05);
  const ceilingMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.08, d + 0.24), plain(theme.ceilingHex, 0.92));
  ceilingMesh.position.set(0, wallH + 0.04, 0);
  ceilingMesh.visible = firstPerson;
  group.add(frontCurbMesh, ceilingMesh);

  const soft: PlacedParts[] = props.filter((p) => !p.wall);
  const rug = zone.plan?.rug;
  if (rug)
    soft.push({
      x: rug.x,
      y: 0,
      z: rug.z,
      parts: [
        { s: 'box', x: 0, y: 0, z: 0, w: rug.w, h: 0.014, d: rug.d, c: shade(rug.color, 0.45) },
        { s: 'box', x: 0, y: 0.006, z: 0, w: rug.w - 0.16, h: 0.014, d: rug.d - 0.16, c: rug.color },
        { s: 'box', x: 0, y: 0.012, z: 0, w: rug.w - 0.5, h: 0.012, d: rug.d - 0.5, c: shade(rug.color, 0.18) },
      ],
    });
  // A soft mat of light marks each way out
  for (const p of zone.portals)
    soft.push({
      x: p.x,
      y: 0,
      z: p.z,
      parts: [{ s: 'box', x: 0, y: 0, z: 0, w: 0.8, h: 0.016, d: 0.5, c: p.kind === 'exit' ? '#c9824a' : shade(theme.floorHex, -0.3) }],
    });
  group.add(buildPartsMesh(soft, mats, { bevel: 0.025 }));

  // Neutral mod room prop hooks (gated cleanly by adult/room rules inside hook registry)
  const mountedProps: RoomPropInstance[] = [];
  if (enabledPropIds.length > 0) {
    const hooks = roomPropHooksOf({ roomKind: theme.templateKind, actorAge, includeAdult: allowAdultProps });
    for (const hook of hooks) {
      if (!enabledPropIds.includes(hook.id)) continue;
      try {
        const inst = hook.build({
          THREE,
          roomId: zone.room.id,
          roomKind: theme.templateKind,
          bounds: zone.bounds,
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
    mountedProps,
    updateCutaway: (cam, isFirstPerson, toward) => {
      // Hide whichever walls stand between the camera and the room. Walls seen edge-on stay: they hide nothing.
      const EDGE = 0.08;
      walls.back.visible = isFirstPerson || (toward ? toward.z > -EDGE : cam.z > -d / 2);
      walls.left.visible = isFirstPerson || (toward ? toward.x > -EDGE : cam.x > -w / 2);
      walls.right.visible = isFirstPerson || (toward ? toward.x < EDGE : cam.x < w / 2);
      walls.front.visible = isFirstPerson || (toward ? toward.z < EDGE : cam.z < -d / 2);
      for (const f of frontPortalFrames) f.visible = walls.front.visible;
      ceilingMesh.visible = isFirstPerson;
      frontCurbMesh.visible = !walls.front.visible;
    },
    updateTimeOfDay,
    updateProps: (dt, elapsed) => {
      for (const mp of mountedProps) mp.update?.(dt, elapsed);
    },
    dispose: () => {
      for (const mp of mountedProps) mp.dispose();
      disposeParts(group);
    },
  };
}
