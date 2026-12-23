import * as THREE from 'three';
import { roomFurniture } from '@lifesim/bundled';
import type { Game, Place, RoomDef } from '@lifesim/engine';
import type { InteriorZone } from './world-controller';
import { roomPropHooksOf, type RoomPropInstance } from '../rig3d/mod-hooks';

export type RoomTemplateKind =
  'bedroom' | 'living' | 'kitchen' | 'bathroom' | 'study' | 'cafe' | 'bar' | 'gym' | 'dojo' | 'clinic' | 'office' | 'library' | 'store' | 'outdoors';

export interface RoomThemePalette {
  templateKind: RoomTemplateKind;
  floorHex: string;
  floorAccentHex: string;
  wallHex: string;
  trimHex: string;
  ceilingHex: string;
  rugHex?: string;
  hasWindow: boolean;
  isOutdoor: boolean;
}

export interface BuiltArchitecturalRoom {
  group: THREE.Group;
  theme: RoomThemePalette;
  frontWallMesh: THREE.Mesh;
  frontCurbMesh: THREE.Mesh;
  ceilingMesh: THREE.Mesh;
  frontPortalFrames: THREE.Object3D[];
  mountedProps: RoomPropInstance[];
  updateTimeOfDay: (minute: number) => void;
  updateProps: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

const THEME_PRESETS: Record<RoomTemplateKind, RoomThemePalette> = {
  bedroom: {
    templateKind: 'bedroom',
    floorHex: '#b8946e',
    floorAccentHex: '#9a7753',
    wallHex: '#ebe3da',
    trimHex: '#f7f3ee',
    ceilingHex: '#f5f1eb',
    rugHex: '#8d6e82',
    hasWindow: true,
    isOutdoor: false,
  },
  living: {
    templateKind: 'living',
    floorHex: '#c4a27b',
    floorAccentHex: '#a5845d',
    wallHex: '#e7e2d8',
    trimHex: '#f4f0e8',
    ceilingHex: '#f4efe7',
    rugHex: '#5c7c89',
    hasWindow: true,
    isOutdoor: false,
  },
  kitchen: {
    templateKind: 'kitchen',
    floorHex: '#dfe5ea',
    floorAccentHex: '#b7c2cc',
    wallHex: '#edf2f4',
    trimHex: '#cbd5e1',
    ceilingHex: '#f8fafc',
    hasWindow: true,
    isOutdoor: false,
  },
  bathroom: {
    templateKind: 'bathroom',
    floorHex: '#cde3e8',
    floorAccentHex: '#95bac4',
    wallHex: '#e2eff2',
    trimHex: '#ffffff',
    ceilingHex: '#f3f9fb',
    rugHex: '#6fa4b2',
    hasWindow: false,
    isOutdoor: false,
  },
  study: {
    templateKind: 'study',
    floorHex: '#8b6345',
    floorAccentHex: '#6d4b32',
    wallHex: '#d9d2c5',
    trimHex: '#5c412d',
    ceilingHex: '#eae3d6',
    rugHex: '#6c3c44',
    hasWindow: true,
    isOutdoor: false,
  },
  cafe: {
    templateKind: 'cafe',
    floorHex: '#b88b62',
    floorAccentHex: '#8a6240',
    wallHex: '#d6a488',
    trimHex: '#5c3c2e',
    ceilingHex: '#efe5dc',
    rugHex: '#7d4f3c',
    hasWindow: true,
    isOutdoor: false,
  },
  bar: {
    templateKind: 'bar',
    floorHex: '#5c4334',
    floorAccentHex: '#3f2c21',
    wallHex: '#593b39',
    trimHex: '#2e1f1e',
    ceilingHex: '#3b2e32',
    hasWindow: false,
    isOutdoor: false,
  },
  gym: {
    templateKind: 'gym',
    floorHex: '#3c434f',
    floorAccentHex: '#252a33',
    wallHex: '#cfd6df',
    trimHex: '#334155',
    ceilingHex: '#e2e8f0',
    hasWindow: true,
    isOutdoor: false,
  },
  dojo: {
    templateKind: 'dojo',
    floorHex: '#c8be82',
    floorAccentHex: '#99925a',
    wallHex: '#eee7d5',
    trimHex: '#4f3825',
    ceilingHex: '#f2ece0',
    hasWindow: true,
    isOutdoor: false,
  },
  clinic: {
    templateKind: 'clinic',
    floorHex: '#e4edf1',
    floorAccentHex: '#c2d3dc',
    wallHex: '#f3f8fa',
    trimHex: '#94b8c8',
    ceilingHex: '#ffffff',
    hasWindow: true,
    isOutdoor: false,
  },
  office: {
    templateKind: 'office',
    floorHex: '#737d8c',
    floorAccentHex: '#5a6370',
    wallHex: '#e2e6ec',
    trimHex: '#475569',
    ceilingHex: '#f1f5f9',
    hasWindow: true,
    isOutdoor: false,
  },
  library: {
    templateKind: 'library',
    floorHex: '#916d4c',
    floorAccentHex: '#6c4d32',
    wallHex: '#e4dcca',
    trimHex: '#5e432b',
    ceilingHex: '#f2ece0',
    rugHex: '#426b69',
    hasWindow: true,
    isOutdoor: false,
  },
  store: {
    templateKind: 'store',
    floorHex: '#e4dfd7',
    floorAccentHex: '#c9c1b6',
    wallHex: '#f5f2ec',
    trimHex: '#64748b',
    ceilingHex: '#ffffff',
    hasWindow: true,
    isOutdoor: false,
  },
  outdoors: {
    templateKind: 'outdoors',
    floorHex: '#6f9b64',
    floorAccentHex: '#b8b2a4',
    wallHex: '#96b9d8',
    trimHex: '#7c6b56',
    ceilingHex: '#9bd0f5',
    hasWindow: false,
    isOutdoor: true,
  },
};

export function resolveRoomThemePalette(place: Place | undefined, room: RoomDef): RoomThemePalette {
  return { ...THEME_PRESETS[resolveRoomTemplateKind(place, room)] };
}

export function resolveRoomTemplateKind(place: Place | undefined, room: RoomDef): RoomTemplateKind {
  const token = `${room.id} ${room.kind} ${(room.tags ?? []).join(' ')} ${place?.kind ?? ''} ${place?.name ?? ''}`.toLowerCase();
  if (place?.viewpoint === 'exterior' || /\b(park|plaza|outdoor|street|garden)\b/.test(token)) return 'outdoors';
  if (/\b(bed|bedroom)\b/.test(token)) return 'bedroom';
  if (/\b(kitchen|cook|pantry)\b/.test(token)) return 'kitchen';
  if (/\b(bath|bathroom|shower|locker)\b/.test(token)) return 'bathroom';
  if (/\b(study|desk)\b/.test(token)) return 'study';
  if (/\b(dojo|tatami|martial)\b/.test(token)) return 'dojo';
  if (/\b(gym|weights|cardio|fitness)\b/.test(token)) return 'gym';
  if (/\b(cafe|coffee|espresso|patio|bakery)\b/.test(token)) return 'cafe';
  if (/\b(bar|pub|tavern|lounge)\b/.test(token) && !/\bliving\b/.test(token)) return 'bar';
  if (/\b(clinic|hospital|medical|pharmacy)\b/.test(token)) return 'clinic';
  if (/\b(library|stacks|books)\b/.test(token)) return 'library';
  if (/\b(store|shop|aisles|fitting|showroom|market)\b/.test(token)) return 'store';
  if (/\b(office|bank|work)\b/.test(token)) return 'office';
  return 'living';
}

function createProceduralSurfaceTexture(theme: RoomThemePalette, kind: 'floor' | 'wall'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = kind === 'floor' ? theme.floorHex : theme.wallHex;
  ctx.fillRect(0, 0, 256, 256);

  if (kind === 'floor') {
    const k = theme.templateKind;
    ctx.strokeStyle = theme.floorAccentHex;
    if (k === 'kitchen' || k === 'bathroom' || k === 'clinic' || k === 'store') {
      const step = k === 'bathroom' ? 32 : 64;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.45;
      for (let i = 0; i <= 256; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
    } else if (k === 'dojo') {
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.65;
      ctx.strokeRect(4, 4, 120, 248);
      ctx.strokeRect(132, 4, 120, 248);
      ctx.fillStyle = '#3a4a35';
      ctx.fillRect(0, 0, 256, 6);
      ctx.fillRect(126, 0, 4, 256);
    } else if (k === 'outdoors') {
      ctx.fillStyle = theme.floorAccentHex;
      ctx.globalAlpha = 0.36;
      for (let i = 0; i < 48; i++) {
        const px = ((i * 73) % 240) + 8;
        const py = ((i * 137) % 240) + 8;
        ctx.fillRect(px, py, 10, 6);
      }
    } else {
      // Hardwood planks
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.38;
      for (let y = 0; y <= 256; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
        const xOff = (y / 32) % 2 === 0 ? 64 : 160;
        ctx.beginPath();
        ctx.moveTo(xOff, y);
        ctx.lineTo(xOff, y + 32);
        ctx.stroke();
      }
    }
  } else {
    // Subtle wainscoting or brick wall texture
    if (theme.templateKind === 'cafe' || theme.templateKind === 'bar') {
      ctx.strokeStyle = 'rgba(60,30,20,0.22)';
      ctx.lineWidth = 2;
      for (let y = 0; y < 256; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'floor' ? 3 : 2, kind === 'floor' ? 3 : 1);
  return tex;
}

function addFurnitureAsset(
  group: THREE.Group,
  kind: string,
  x: number,
  z: number,
  w: number,
  d: number,
  mats: { wood: THREE.Material; fabric: THREE.Material; accent: THREE.Material; metal: THREE.Material; glow: THREE.Material },
) {
  const k = kind.toLowerCase();
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  if (k.includes('bed')) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), mats.wood);
    frame.position.y = 0.12;
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, 0.08), mats.wood);
    headboard.position.set(0, 0.36, -d * 0.46);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.2, d * 0.92), mats.fabric);
    mattress.position.y = 0.33;
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.1, 0.28), mats.accent);
    pillow.position.set(0, 0.46, -d * 0.28);
    root.add(frame, headboard, mattress, pillow);
  } else if (k.includes('sofa') || k.includes('couch') || k.includes('booth')) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, d), mats.fabric);
    base.position.y = 0.17;
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, 0.14), mats.fabric);
    back.position.set(0, 0.52, -d * 0.4);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, d * 0.94), mats.accent);
      arm.position.set(s * (w * 0.44), 0.38, 0);
      root.add(arm);
    }
    root.add(base, back);
  } else if (k.includes('plant')) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.32, 12), mats.wood);
    pot.position.y = 0.16;
    const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.accent);
    foliage.position.y = 0.52;
    root.add(pot, foliage);
  } else {
    const h = k.includes('fridge') ? 1.55 : k.includes('shelf') || k.includes('rack') || k.includes('stacks') ? 1.45 : 0.78;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), k.includes('gym') || k.includes('clinic') ? mats.metal : mats.wood);
    body.position.y = h * 0.5;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, 0.05, d * 1.03), mats.accent);
    top.position.y = h + 0.02;
    root.add(body, top);
  }
  group.add(root);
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
}): BuiltArchitecturalRoom {
  const { game, place, zone, cameraMode, actorAge, allowAdultProps, enabledPropIds = [], minute = 720 } = opts;
  const templateKind = resolveRoomTemplateKind(place, zone.room);
  const theme = THEME_PRESETS[templateKind];
  const group = new THREE.Group();
  group.name = `world_room_${templateKind}`;

  const w = zone.space.width;
  const d = zone.space.depth;
  const textures: THREE.Texture[] = [];

  const floorTex = createProceduralSurfaceTexture(theme, 'floor');
  if (floorTex) textures.push(floorTex);
  const wallTex = createProceduralSurfaceTexture(theme, 'wall');
  if (wallTex) textures.push(wallTex);

  const floorMat = new THREE.MeshStandardMaterial({
    color: floorTex ? '#ffffff' : theme.floorHex,
    map: floorTex ?? undefined,
    roughness: templateKind === 'clinic' || templateKind === 'bathroom' ? 0.55 : 0.85,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), floorMat);
  floor.position.set(0, -0.03, 0);
  floor.name = 'world_floor';
  group.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({
    color: wallTex ? '#ffffff' : theme.wallHex,
    map: wallTex ?? undefined,
    roughness: 0.9,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.6 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, theme.isOutdoor ? 0.9 : 2.75, 0.12), wallMat);
  backWall.position.set(0, theme.isOutdoor ? 0.45 : 1.375, -d / 2 - 0.06);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, theme.isOutdoor ? 0.9 : 2.75, d), wallMat);
  leftWall.position.set(-w / 2 - 0.06, theme.isOutdoor ? 0.45 : 1.375, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, theme.isOutdoor ? 0.9 : 2.75, d), wallMat);
  rightWall.position.set(w / 2 + 0.06, theme.isOutdoor ? 0.45 : 1.375, 0);

  const frontCurbMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.16, 0.08), trimMat);
  frontCurbMesh.position.set(0, 0.08, d / 2 + 0.04);
  const frontWallMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 2.75, 0.12), wallMat);
  frontWallMesh.position.set(0, 1.375, d / 2 + 0.06);
  frontWallMesh.visible = cameraMode === 'first-person' && !theme.isOutdoor;
  const ceilingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.24, 0.08, d + 0.24),
    new THREE.MeshStandardMaterial({ color: theme.ceilingHex, roughness: 0.92 }),
  );
  ceilingMesh.position.set(0, 2.78, 0);
  ceilingMesh.visible = cameraMode === 'first-person' && !theme.isOutdoor;
  group.add(backWall, leftWall, rightWall, frontCurbMesh, frontWallMesh, ceilingMesh);

  if (!theme.isOutdoor) {
    // Baseboard trim
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, 0.04), trimMat);
    backTrim.position.set(0, 0.05, -d / 2 + 0.01);
    group.add(backTrim);
  }

  if (theme.rugHex) {
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.6, w * 0.56), 0.015, Math.min(2.0, d * 0.5)),
      new THREE.MeshStandardMaterial({ color: theme.rugHex, roughness: 0.96 }),
    );
    rug.position.set(0, 0.008, 0.1);
    rug.name = `room_rug_${templateKind}`;
    group.add(rug);
  }

  // Time-of-day window & practical room lamp
  const windowGlassMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });
  const lampGlowMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: new THREE.Color('#fde68a'), emissiveIntensity: 0.4 });
  if (theme.hasWindow && !theme.isOutdoor) {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 0.08), trimMat);
    winFrame.position.set(0, 1.55, -d / 2 + 0.01);
    const winPane = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.98), windowGlassMat);
    winPane.position.set(0, 1.55, -d / 2 + 0.055);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.04), trimMat);
    crossV.position.set(0, 1.55, -d / 2 + 0.055);
    group.add(winFrame, winPane, crossV);
  }
  const lampStand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 1.45, 10), trimMat);
  lampStand.position.set(-w / 2 + 0.35, 0.72, -d / 2 + 0.35);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.24, 12), lampGlowMat);
  lampShade.position.set(-w / 2 + 0.35, 1.5, -d / 2 + 0.35);
  group.add(lampStand, lampShade);

  const furnMats = {
    wood: new THREE.MeshStandardMaterial({ color: theme.trimHex === '#ffffff' ? '#cbd5e1' : '#8d6a4a', roughness: 0.72 }),
    fabric: new THREE.MeshStandardMaterial({ color: theme.rugHex || '#5f7a96', roughness: 0.88 }),
    accent: new THREE.MeshStandardMaterial({ color: templateKind === 'gym' || templateKind === 'outdoors' ? '#4d8a59' : '#d6d3d1', roughness: 0.78 }),
    metal: new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.35, metalness: 0.65 }),
    glow: lampGlowMat,
  };

  for (const f of zone.space.furniture) {
    addFurnitureAsset(group, f.type, f.x, f.z, f.w, f.d, furnMats);
  }

  // Sync optional engine-owned roomFurniture items into visible 3D furniture in that room
  const placedRoomFurn = game ? roomFurniture(game, place.id).filter((f) => f.roomId === zone.room.id) : [];
  placedRoomFurn.forEach((item, idx) => {
    const slotX = Math.max(-w / 2 + 0.65, Math.min(w / 2 - 0.65, -w * 0.3 + idx * 1.15));
    const slotZ = -d / 2 + 0.58;
    addFurnitureAsset(group, `${item.slot} ${item.name}`, slotX, slotZ, 0.75, 0.55, furnMats);
  });

  // Template-specific signature fixture when not already covered
  if (templateKind === 'bathroom' && !zone.space.furniture.some((f) => f.type.includes('tub'))) {
    addFurnitureAsset(group, 'counter vanity', w * 0.32, -d / 2 + 0.45, 0.95, 0.52, furnMats);
  } else if (templateKind === 'kitchen' && !zone.space.furniture.some((f) => f.type.includes('cabinet'))) {
    addFurnitureAsset(group, 'fridge cabinet', w * 0.35, -d / 2 + 0.45, 0.8, 0.65, furnMats);
  } else if (templateKind === 'cafe' || templateKind === 'bar') {
    addFurnitureAsset(group, 'counter bar', 0, -d / 2 + 0.75, Math.min(2.4, w * 0.52), 0.62, furnMats);
  } else if (templateKind === 'gym' || templateKind === 'dojo') {
    addFurnitureAsset(group, 'gym rack', -w * 0.28, -d / 2 + 0.55, 1.1, 0.55, furnMats);
  } else if (templateKind === 'clinic') {
    addFurnitureAsset(group, 'clinic bed', 0.45, -d / 2 + 0.85, 0.9, 1.6, furnMats);
  }

  // Framed 3D doorways at zone portals (hide front-wall frames in 3rd-person / 2.5D cutaway)
  const frontPortalFrames: THREE.Object3D[] = [];
  for (const portal of zone.portals) {
    const pCol = portal.kind === 'exit' ? '#f59e0b' : '#fbbf24';
    const doorGroup = new THREE.Group();
    doorGroup.position.set(portal.x, 0, portal.z);
    const frameMat = new THREE.MeshStandardMaterial({ color: pCol, emissive: new THREE.Color(pCol), emissiveIntensity: 0.35, roughness: 0.4 });
    const frameGroup = new THREE.Group();
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.05, 0.12), trimMat);
    leftPost.position.set(-0.46, 1.025, 0);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.05, 0.12), trimMat);
    rightPost.position.set(0.46, 1.025, 0);
    const header = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.12), trimMat);
    header.position.set(0, 2.08, 0);
    frameGroup.add(leftPost, rightPost, header);
    if (portal.z > d * 0.32) {
      frameGroup.visible = cameraMode === 'first-person' && !theme.isOutdoor;
      frontPortalFrames.push(frameGroup);
    }
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 20), frameMat);
    pad.position.set(0, 0.02, 0);
    doorGroup.add(frameGroup, pad);
    group.add(doorGroup);
  }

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
    const h = (((min % 1440) + 1440) % 1440) / 60;
    const night = h < 6 || h >= 20;
    const dusk = (h >= 17.5 && h < 20) || (h >= 6 && h < 7.5);
    windowGlassMat.color.set(night ? '#1e293b' : dusk ? '#fb923c' : '#bae6fd');
    lampGlowMat.emissiveIntensity = night ? 1.25 : dusk ? 0.85 : 0.25;
  };
  updateTimeOfDay(minute);

  return {
    group,
    theme,
    frontWallMesh,
    frontCurbMesh,
    ceilingMesh,
    frontPortalFrames,
    mountedProps,
    updateTimeOfDay,
    updateProps: (dt, elapsed) => {
      for (const mp of mountedProps) mp.update?.(dt, elapsed);
    },
    dispose: () => {
      for (const mp of mountedProps) mp.dispose();
      for (const tex of textures) tex.dispose();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose?.();
          if (Array.isArray(o.material)) o.material.forEach((m) => m?.dispose?.());
          else o.material?.dispose?.();
        }
      });
    },
  };
}
