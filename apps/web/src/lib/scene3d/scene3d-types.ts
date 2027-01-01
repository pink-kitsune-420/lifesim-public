import {
  designSize,
  designUses,
  readFurnitureDesign,
  readRoomTemplate,
  type RoomTemplate,
  type FurnitureBook,
  type FurnitureDesign,
  type RigPalette,
} from '@lifesim/bundled';
import { hipsOn } from '../world/furniture-parts';

export const SCENE3D_FORMAT = 'lifesim-scene3d' as const;
export const SCENE3D_VERSION = 1 as const;

export type Scene3DEasing = 'smooth' | 'linear' | 'cut';
export type Scene3DWeather = 'clear' | 'rain' | 'snow' | 'fog';
export type Scene3DShader = 'standard' | 'cel' | 'drawn-anime' | 'watercolor' | 'comic-halftone' | 'pixel-modern';
export type Scene3DWear = 'clothed' | 'basewear' | 'uncensored';
export type Scene3DShotPreset = 'wide' | 'medium' | 'closeup' | 'ots' | 'two-shot';

export interface Scene3DLocation {
  packId: string;
  placeId: string;
  roomId: string | null;
  mode: 'interior' | 'exterior';
  worldX: number;
  worldZ: number;
  label: string;
}

export interface Scene3DActorKey {
  frame: number;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  clip: string;
  expression: string;
  anchorId?: string | null;
  /** How high what they sit or lie on is, in metres over `y`. Without it, they settle on the floor. */
  seatM?: number;
  easing?: Scene3DEasing;
}

export interface Scene3DActor {
  id: string;
  name: string;
  species: string;
  palette: RigPalette;
  wear: Scene3DWear;
  customSlotKey?: string | null;
  keys: Scene3DActorKey[];
}

export interface Scene3DCameraKey {
  frame: number;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  transition: Scene3DEasing;
}

export interface Scene3DProp {
  id: string;
  label: string;
  catalogId?: string;
  customSlotKey?: string;
  /** Furniture made of parts, kept with the scene so that it opens anywhere. */
  design?: FurnitureDesign;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  scale: number;
}

export interface Scene3DAtmosphere {
  timeMinutes: number;
  weather: Scene3DWeather;
  shader: Scene3DShader;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  warmth: number;
  showGuides: boolean;
}

export interface Scene3DProject {
  format: typeof SCENE3D_FORMAT;
  version: typeof SCENE3D_VERSION;
  name: string;
  fps: number;
  frames: number;
  location: Scene3DLocation;
  /** A saved room that the room is furnished as, kept with the scene so that it opens anywhere. */
  set?: RoomTemplate;
  atmosphere: Scene3DAtmosphere;
  actors: Scene3DActor[];
  props: Scene3DProp[];
  cameraKeys: Scene3DCameraKey[];
}

export interface FurnitureHotspot {
  id: string;
  label: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  suggestedClip: string;
  seatM?: number;
}

export interface SampledActorState {
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  clip: string;
  expression: string;
  anchorId: string | null;
  seatM?: number;
}

export interface SampledCameraState {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const SCENE3D_WEATHER_OPTIONS: readonly { id: Scene3DWeather; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
  { id: 'fog', label: 'Fog' },
];

export const SCENE3D_SHADER_OPTIONS: readonly { id: Scene3DShader; label: string }[] = [
  { id: 'standard', label: 'Standard 3D' },
  { id: 'cel', label: 'Cel Anime' },
  { id: 'drawn-anime', label: 'Drawn Ink' },
  { id: 'watercolor', label: 'Watercolor' },
  { id: 'comic-halftone', label: 'Comic Halftone' },
  { id: 'pixel-modern', label: 'Pixel Modern' },
];

export const SCENE3D_TIME_PRESETS: readonly { label: string; minutes: number }[] = [
  { label: 'Dawn', minutes: 6 * 60 + 20 },
  { label: 'Noon', minutes: 12 * 60 + 30 },
  { label: 'Golden', minutes: 17 * 60 + 45 },
  { label: 'Night', minutes: 22 * 60 + 15 },
];

export function defaultAtmosphere(): Scene3DAtmosphere {
  return {
    timeMinutes: 17 * 60 + 30,
    weather: 'clear',
    shader: 'standard',
    keyIntensity: 1.0,
    fillIntensity: 0.9,
    rimIntensity: 0.85,
    warmth: 0.15,
    showGuides: false,
  };
}

export function createDefaultScene3DProject(defaultPalette: RigPalette, location?: Scene3DLocation): Scene3DProject {
  const loc: Scene3DLocation = location ?? {
    packId: 'city',
    placeId: 'home',
    roomId: 'living',
    mode: 'interior',
    worldX: 0,
    worldZ: 0,
    label: 'Linden City · Your flat',
  };
  return {
    format: SCENE3D_FORMAT,
    version: SCENE3D_VERSION,
    name: 'Untitled 3D Scene',
    fps: 30,
    frames: 150,
    location: loc,
    atmosphere: defaultAtmosphere(),
    actors: [
      {
        id: 'actor-1',
        name: 'Mira',
        species: defaultPalette.speciesModel ?? 'human',
        palette: { ...defaultPalette, dressState: 'clothed' },
        wear: 'clothed',
        customSlotKey: null,
        keys: [
          { frame: 0, x: -0.65, y: 0, z: 0.25, yawDeg: 22, clip: 'idle', expression: 'happy', anchorId: null, easing: 'smooth' },
          { frame: 90, x: -0.25, y: 0, z: 0.15, yawDeg: 18, clip: 'talking', expression: 'happy', anchorId: null, easing: 'smooth' },
        ],
      },
    ],
    props: [],
    cameraKeys: [
      { frame: 0, pos: [2.6, 1.85, 3.8], target: [-0.2, 1.05, 0], fov: 42, transition: 'smooth' },
      { frame: 149, pos: [1.5, 1.65, 2.9], target: [-0.25, 1.15, 0.1], fov: 38, transition: 'smooth' },
    ],
  };
}

function easeValue(mode: Scene3DEasing | undefined, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  if (mode === 'cut') return x >= 1 ? 1 : 0;
  if (mode === 'linear') return x;
  return x * x * (3 - 2 * x);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return a + diff * t;
}

export function sampleActorTrack(actor: Scene3DActor, frame: number): SampledActorState {
  const sorted = [...actor.keys].sort((a, b) => a.frame - b.frame);
  if (!sorted.length) {
    return { x: 0, y: 0, z: 0, yawDeg: 0, clip: 'idle', expression: 'neutral', anchorId: null };
  }
  const first = sorted[0]!;
  if (frame <= first.frame) {
    return {
      x: first.x,
      y: first.y,
      z: first.z,
      yawDeg: first.yawDeg,
      clip: first.clip,
      expression: first.expression,
      anchorId: first.anchorId ?? null,
      seatM: first.seatM,
    };
  }
  const last = sorted[sorted.length - 1]!;
  if (frame >= last.frame) {
    return {
      x: last.x,
      y: last.y,
      z: last.z,
      yawDeg: last.yawDeg,
      clip: last.clip,
      expression: last.expression,
      anchorId: last.anchorId ?? null,
      seatM: last.seatM,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const u = easeValue(a.easing, (frame - a.frame) / span);
      return {
        x: lerpNum(a.x, b.x, u),
        y: lerpNum(a.y, b.y, u),
        z: lerpNum(a.z, b.z, u),
        yawDeg: lerpAngleDeg(a.yawDeg, b.yawDeg, u),
        clip: a.clip,
        expression: a.expression,
        anchorId: a.anchorId ?? null,
        seatM: a.seatM,
      };
    }
  }
  return {
    x: last.x,
    y: last.y,
    z: last.z,
    yawDeg: last.yawDeg,
    clip: last.clip,
    expression: last.expression,
    anchorId: last.anchorId ?? null,
    seatM: last.seatM,
  };
}

export function sampleCameraTrack(keys: readonly Scene3DCameraKey[], frame: number): SampledCameraState {
  const sorted = [...keys].sort((a, b) => a.frame - b.frame);
  if (!sorted.length) {
    return { pos: [2.8, 1.9, 3.8], target: [0, 1.0, 0], fov: 42 };
  }
  const first = sorted[0]!;
  if (frame <= first.frame) {
    return { pos: [...first.pos], target: [...first.target], fov: first.fov };
  }
  const last = sorted[sorted.length - 1]!;
  if (frame >= last.frame) {
    return { pos: [...last.pos], target: [...last.target], fov: last.fov };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const u = easeValue(a.transition, (frame - a.frame) / span);
      return {
        pos: [lerpNum(a.pos[0], b.pos[0], u), lerpNum(a.pos[1], b.pos[1], u), lerpNum(a.pos[2], b.pos[2], u)],
        target: [lerpNum(a.target[0], b.target[0], u), lerpNum(a.target[1], b.target[1], u), lerpNum(a.target[2], b.target[2], u)],
        fov: lerpNum(a.fov, b.fov, u),
      };
    }
  }
  return { pos: [...last.pos], target: [...last.target], fov: last.fov };
}

export function computeShotPreset(
  preset: Scene3DShotPreset,
  actors: readonly { x: number; y: number; z: number; yawDeg: number }[],
): SampledCameraState {
  const primary = actors[0] ?? { x: 0, y: 0, z: 0, yawDeg: 0 };
  const second = actors[1] ?? primary;
  const rad = (primary.yawDeg * Math.PI) / 180;
  const fwdX = Math.sin(rad);
  const fwdZ = Math.cos(rad);
  const rightX = Math.cos(rad);
  const rightZ = -Math.sin(rad);

  switch (preset) {
    case 'closeup':
      return {
        pos: [primary.x + fwdX * 1.15 + rightX * 0.28, primary.y + 1.56, primary.z + fwdZ * 1.15 + rightZ * 0.28],
        target: [primary.x, primary.y + 1.48, primary.z],
        fov: 32,
      };
    case 'medium':
      return {
        pos: [primary.x + fwdX * 2.25 + rightX * 0.55, primary.y + 1.45, primary.z + fwdZ * 2.25 + rightZ * 0.55],
        target: [primary.x, primary.y + 1.18, primary.z],
        fov: 38,
      };
    case 'ots':
      return {
        pos: [primary.x - fwdX * 1.15 + rightX * 0.52, primary.y + 1.58, primary.z - fwdZ * 1.15 + rightZ * 0.52],
        target: [
          actors.length > 1 ? second.x : primary.x + fwdX * 2.0,
          (actors.length > 1 ? second.y : primary.y) + 1.38,
          actors.length > 1 ? second.z : primary.z + fwdZ * 2.0,
        ],
        fov: 38,
      };
    case 'two-shot': {
      const mx = (primary.x + second.x) * 0.5;
      const my = (primary.y + second.y) * 0.5;
      const mz = (primary.z + second.z) * 0.5;
      const dist = Math.max(2.6, Math.hypot(second.x - primary.x, second.z - primary.z) * 1.45 + 1.6);
      return {
        pos: [mx + fwdX * dist * 0.72 + rightX * dist * 0.45, my + 1.55, mz + fwdZ * dist * 0.72 + rightZ * dist * 0.45],
        target: [mx, my + 1.12, mz],
        fov: 42,
      };
    }
    case 'wide':
    default: {
      const cx = actors.length ? actors.reduce((s, a) => s + a.x, 0) / actors.length : 0;
      const cy = actors.length ? actors.reduce((s, a) => s + a.y, 0) / actors.length : 0;
      const cz = actors.length ? actors.reduce((s, a) => s + a.z, 0) / actors.length : 0;
      return {
        pos: [cx + 3.6, cy + 2.55, cz + 4.4],
        target: [cx, cy + 1.0, cz],
        fov: 46,
      };
    }
  }
}

export function serializeScene3DProject(project: Scene3DProject): string {
  return JSON.stringify(project, null, 2);
}

const VALID_WEATHERS = new Set<string>(['clear', 'rain', 'snow', 'fog']);
const VALID_SHADERS = new Set<string>(['standard', 'cel', 'drawn-anime', 'watercolor', 'comic-halftone', 'pixel-modern']);
const VALID_EASINGS = new Set<string>(['smooth', 'linear', 'cut']);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isVec3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length === 3 && v.every(isFiniteNum);
}

/** A scene from a file is from anybody: its furniture is read like any other. */
function withDesign(raw: unknown): { design?: FurnitureDesign } {
  const design = raw === undefined ? null : readFurnitureDesign(raw).design;
  return design ? { design } : {};
}

/** The nearest clear floor for something new `w` by `d` metres, so that it doesn't land on anybody or on the last piece. */
export function freeSpot(project: Pick<Scene3DProject, 'actors' | 'props'>, w: number, d: number): { x: number; z: number } {
  const taken = [
    ...project.actors.flatMap((a) => a.keys.map((k) => ({ x: k.x, z: k.z, w: 0.6, d: 0.6 }))),
    ...project.props.map((p) => {
      const size = p.design ? designSize(p.design) : { w: 0.9, d: 0.9 };
      const across = Math.round(p.yawDeg / 90) % 2 !== 0;
      return { x: p.x, z: p.z, w: (across ? size.d : size.w) * p.scale, d: (across ? size.w : size.d) * p.scale };
    }),
  ];
  const clear = (x: number, z: number) => taken.every((t) => Math.abs(t.x - x) >= (t.w + w) / 2 + 0.05 || Math.abs(t.z - z) >= (t.d + d) / 2 + 0.05);
  for (let r = 0; r <= 3; r += 0.3)
    for (let i = 0; i < 16; i++) {
      const turn = (i * Math.PI) / 8;
      const at = { x: Math.round(Math.sin(turn) * r * 100) / 100, z: Math.round(Math.cos(turn) * r * 100) / 100 };
      if (clear(at.x, at.z)) return at;
    }
  return { x: 0, z: 0 };
}

/** Where one can sit or lie on the furniture somebody put in a scene. */
export function propSpots(props: readonly Scene3DProp[], book?: FurnitureBook): FurnitureHotspot[] {
  const cm = (v: number) => Math.round(v * 100) / 100;
  return props.flatMap((p) => {
    if (!p.design) return [];
    const turn = (p.yawDeg * Math.PI) / 180;
    return designUses(p.design, book).flatMap((u, i): FurnitureHotspot[] => {
      if (u.kind !== 'sit' && u.kind !== 'lie') return [];
      const at = hipsOn(u);
      const lies = u.kind === 'lie';
      return [
        {
          id: `${p.id}:${u.kind}:${i}`,
          label: `${p.label} (${lies ? 'lie' : 'sit'})`,
          kind: lies ? 'bed' : 'couch',
          x: cm(p.x + (Math.cos(turn) * at.x + Math.sin(turn) * at.z) * p.scale),
          y: cm(p.y),
          z: cm(p.z + (Math.cos(turn) * at.z - Math.sin(turn) * at.x) * p.scale),
          yawDeg: Math.round((((p.yawDeg + (u.turns ?? 0) * 90) % 360) + 360) % 360),
          suggestedClip: lies ? 'lying' : 'seated',
          seatM: cm(u.y * p.scale),
        },
      ];
    });
  });
}

export function parseScene3DProject(raw: string): Scene3DProject {
  const data = JSON.parse(raw) as Record<string, unknown>;
  if (!data || typeof data !== 'object' || data.format !== SCENE3D_FORMAT || data.version !== SCENE3D_VERSION) {
    throw new Error('Not a valid .lifesim-scene3d.json project file.');
  }
  const loc = data.location as Record<string, unknown> | undefined;
  const atmo = data.atmosphere as Record<string, unknown> | undefined;
  if (!loc || !atmo || !Array.isArray(data.actors) || !Array.isArray(data.cameraKeys) || !Array.isArray(data.props)) {
    throw new Error('3D scene file is missing required sections.');
  }
  const weather = String(atmo.weather ?? 'clear');
  const shader = String(atmo.shader ?? 'standard');
  if (!VALID_WEATHERS.has(weather) || !VALID_SHADERS.has(shader)) {
    throw new Error('3D scene file has invalid atmosphere settings.');
  }
  const cameraKeys: Scene3DCameraKey[] = data.cameraKeys.map((k) => {
    const rec = k as Record<string, unknown>;
    if (!isFiniteNum(rec.frame) || !isVec3(rec.pos) || !isVec3(rec.target) || !isFiniteNum(rec.fov)) {
      throw new Error('Invalid camera keyframe in 3D scene file.');
    }
    const transition = VALID_EASINGS.has(String(rec.transition)) ? (rec.transition as Scene3DEasing) : 'smooth';
    return {
      frame: Math.max(0, Math.round(rec.frame)),
      pos: rec.pos,
      target: rec.target,
      fov: Math.max(15, Math.min(95, rec.fov)),
      transition,
    };
  });
  const set = data.set ? readRoomTemplate(data.set).template : null;
  return {
    format: SCENE3D_FORMAT,
    version: SCENE3D_VERSION,
    ...(set ? { set } : {}),
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 64) : 'Untitled 3D Scene',
    fps: isFiniteNum(data.fps) ? Math.max(12, Math.min(60, Math.round(data.fps))) : 30,
    frames: isFiniteNum(data.frames) ? Math.max(2, Math.min(1800, Math.round(data.frames))) : 150,
    location: {
      packId: String(loc.packId ?? 'city'),
      placeId: String(loc.placeId ?? 'home'),
      roomId: loc.roomId === null || loc.roomId === undefined ? null : String(loc.roomId),
      mode: loc.mode === 'exterior' ? 'exterior' : 'interior',
      worldX: isFiniteNum(loc.worldX) ? loc.worldX : 0,
      worldZ: isFiniteNum(loc.worldZ) ? loc.worldZ : 0,
      label: String(loc.label ?? 'Location'),
    },
    atmosphere: {
      timeMinutes: isFiniteNum(atmo.timeMinutes) ? ((atmo.timeMinutes % 1440) + 1440) % 1440 : 1050,
      weather: weather as Scene3DWeather,
      shader: shader as Scene3DShader,
      keyIntensity: isFiniteNum(atmo.keyIntensity) ? Math.max(0, Math.min(3, atmo.keyIntensity)) : 1,
      fillIntensity: isFiniteNum(atmo.fillIntensity) ? Math.max(0, Math.min(3, atmo.fillIntensity)) : 0.9,
      rimIntensity: isFiniteNum(atmo.rimIntensity) ? Math.max(0, Math.min(3, atmo.rimIntensity)) : 0.85,
      warmth: isFiniteNum(atmo.warmth) ? Math.max(-1, Math.min(1, atmo.warmth)) : 0.15,
      showGuides: Boolean(atmo.showGuides),
    },
    actors: (data.actors as Scene3DActor[]).slice(0, 4).map((a, idx) => ({
      ...a,
      id: typeof a.id === 'string' && a.id ? a.id : `actor-${idx + 1}`,
      name: typeof a.name === 'string' && a.name.trim() ? a.name.trim().slice(0, 32) : `Actor ${idx + 1}`,
      wear: a.wear === 'basewear' || a.wear === 'uncensored' ? a.wear : 'clothed',
      keys: Array.isArray(a.keys) && a.keys.length ? a.keys : [{ frame: 0, x: 0, y: 0, z: 0, yawDeg: 0, clip: 'idle', expression: 'neutral' }],
    })),
    props: (data.props as Scene3DProp[]).map(({ design, ...p }, idx) => ({
      ...p,
      ...withDesign(design),
      id: typeof p.id === 'string' && p.id ? p.id : `prop-${idx + 1}`,
      label: typeof p.label === 'string' ? p.label.slice(0, 40) : 'Prop',
      scale: isFiniteNum(p.scale) ? Math.max(0.15, Math.min(5, p.scale)) : 1,
    })),
    cameraKeys,
  };
}
