import { readParts, type VectorParts } from '../rig2d/vector-parts';
import { FLAT_2D_STYLE_OPTIONS, type Flat2DRenderStyle } from '../rig3d/flat-anime-uniforms';
import { readStylePack, styleLibrary, type StylePack } from '@lifesim/images';
import {
  artStylePresets,
  CHARACTER_SPECIES_OPTIONS,
  currentSpeciesId,
  SPECIES_VARIANTS,
  speciesPickerId,
  type ArtStyleId,
  type SpeciesModelId,
} from '@lifesim/bundled';
import type { BodyAnimationId } from '../rig3d/rig3d-types';

export const modes = ['model', 'ink', 'paint', 'cel', 'paper', 'pixel'] as const;
export type ActorMode = (typeof modes)[number];
export const modeLabels: Record<ActorMode, string> = {
  model: '3D model',
  ink: 'Ink',
  paint: 'Painted',
  cel: 'Anime cel',
  paper: 'Cut paper',
  pixel: 'Pixel art',
};
export function sceneMode(view: string | null): ActorMode {
  return modes.find((m) => m === view) ?? 'model';
}
export const shaders: readonly { id: Flat2DRenderStyle | 'standard'; label: string }[] = [
  { id: 'standard', label: 'Studio lighting' },
  ...FLAT_2D_STYLE_OPTIONS.filter((s) => s.id !== 'auto'),
];
export const vectorMode = (mode: ActorMode) => mode === 'ink' || mode === 'cel' || mode === 'paint' || mode === 'pixel';
// Every species, variants included (an actor has no separate variant control), labelled under their shared entry.
export const species = CHARACTER_SPECIES_OPTIONS.speciesModel.map((o) => {
  const v = SPECIES_VARIANTS[speciesPickerId(o.id)];
  return v ? { ...o, label: `${v.listLabel} · ${v.label}: ${v.options.find((x) => x.id === o.id)!.label}` } : o;
});
export const actions = [
  'idle',
  'talking',
  'walk',
  'jog',
  'run',
  'seated',
  'lounging',
  'kneeling',
  'sleeping',
  'dance',
  'turn',
  'reaching',
  'stretching',
  'cast-ward',
  'avian-wing-flap',
  'multi-arm-gesture',
] as const satisfies readonly BodyAnimationId[];
export const pins = {
  head: ['neck', 'head'],
  chest: ['hips', 'neck'],
  leftHand: ['lElbow', 'lWrist'],
  rightHand: ['rElbow', 'rWrist'],
  leftArm: ['lShoulder', 'lElbow'],
  rightArm: ['rShoulder', 'rElbow'],
  leftThigh: ['lHip', 'lKnee'],
  rightThigh: ['rHip', 'rKnee'],
  leftShin: ['lKnee', 'lAnkle'],
  rightShin: ['rKnee', 'rAnkle'],
} as const;
export type Pin = keyof typeof pins;
export const looks = ['long', 'short', 'wavy', 'braids', 'bun', 'side-part', 'curly', 'bob', 'buzz'] as const;
export const tones = ['peach', 'olive', 'chestnut', 'espresso'] as const;
export const faces = ['neutral', 'happy', 'surprised', 'sad', 'angry'] as const;
export type Key = {
  frame: number;
  x: number;
  y: number;
  scale: number;
  angle: number;
  action: (typeof actions)[number];
  face: (typeof faces)[number];
};
export type Layer = {
  id: number;
  name: string;
  type: 'rig' | 'image';
  hidden: boolean;
  keys: Key[];
  species: SpeciesModelId;
  mode: ActorMode;
  shader: (typeof shaders)[number]['id'];
  pixelSize: 0 | 2 | 3 | 4;
  style2D?: StylePack;
  style3D?: StylePack;
  parts: VectorParts;
  yaw: number;
  hair: (typeof looks)[number];
  tone: (typeof tones)[number];
  speciesColors: boolean;
  tint: string;
  hairColor: string;
  coat: string;
  bones: boolean;
  src: string;
  cols: number;
  rows: number;
  count: number;
  rate: number;
  cycle: 'loop' | 'once' | 'ping-pong' | 'reverse';
  pivotX: number;
  pivotY: number;
  chroma: number;
  parent: number;
  pin: Pin;
  fit: boolean;
  holds: number[];
};
export type WorldView2DAngle = 'side-2d' | 'angled-2d' | 'top-down';
export type WorldWeather2D = 'clear' | 'rain' | 'snow' | 'fog';
export type WorldScene2D = {
  packId: string;
  placeId: string;
  roomId: string | null;
  mode: 'interior' | 'exterior';
  worldX: number;
  worldZ: number;
  label: string;
  view: WorldView2DAngle;
  tilt: number;
  zoom: number;
  panX: number;
  panY: number;
  timeMinutes: number;
  weather: WorldWeather2D;
  depthSort: boolean;
};
export function defaultWorldScene2D(): WorldScene2D {
  return {
    packId: 'city',
    placeId: 'home',
    roomId: 'living',
    mode: 'interior',
    worldX: 0,
    worldZ: 0,
    label: 'Your Flat — Living Room',
    view: 'side-2d',
    tilt: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    timeMinutes: 17 * 60 + 30,
    weather: 'clear',
    depthSort: true,
  };
}
export type Project = {
  version: 1;
  name: string;
  fps: number;
  frames: number;
  style: ArtStyleId;
  pack?: StylePack;
  backdrop: string;
  worldScene?: WorldScene2D;
  layers: Layer[];
  camera: Key[];
  light: number;
  motes: boolean;
};
export const key = (frame = 0, x = 50, y = 87): Key => ({ frame, x, y, scale: 100, angle: 0, action: 'idle', face: 'neutral' });
export function layer(id: number, type: Layer['type'] = 'rig'): Layer {
  return {
    id,
    name: type === 'rig' ? 'Actor ' + id : 'Artwork ' + id,
    type,
    hidden: false,
    keys: [key()],
    species: 'human',
    mode: 'model',
    shader: 'standard',
    pixelSize: 0,
    parts: readParts(undefined),
    yaw: 32,
    hair: 'long',
    tone: 'olive',
    speciesColors: true,
    tint: '#386776',
    hairColor: '#472a3a',
    coat: '#904e35',
    bones: false,
    src: '',
    cols: 1,
    rows: 1,
    count: 1,
    rate: 8,
    cycle: 'loop',
    pivotX: 50,
    pivotY: 100,
    chroma: 0,
    parent: 0,
    pin: 'rightHand',
    fit: false,
    holds: [],
  };
}
export function initial(): Project {
  const a = layer(1),
    b = layer(2);
  Object.assign(a, { name: 'Rowan', species: 'centaur', hair: 'wavy', yaw: 65, tint: '#245760', hairColor: '#40242c' });
  a.keys = [key(0, 39, 86), { ...key(36, 39, 86), action: 'talking' }, key(102, 39, 86)];
  Object.assign(b, { name: 'Mira', tone: 'peach', yaw: -54, tint: '#a33b39', hairColor: '#302b46' });
  b.keys = [{ ...key(0, 65, 88), action: 'talking', face: 'happy' }, key(36, 65, 88), { ...key(102, 65, 88), action: 'talking', face: 'happy' }];
  return {
    version: 1,
    name: 'Your Flat — Living Room',
    fps: 24,
    frames: 144,
    style: 'semi-realistic-anime',
    pack: styleLibrary().find((s) => s.label === 'Golden Hour'),
    backdrop: 'world',
    worldScene: defaultWorldScene2D(),
    layers: [a, b],
    camera: [key(0, 50, 50)],
    light: 0,
    motes: true,
  };
}
export function at(keys: Key[], frame: number): Key {
  const next = keys.findIndex((k) => k.frame > frame);
  const a = keys[next < 0 ? keys.length - 1 : Math.max(0, next - 1)]!;
  const b = keys[next] ?? a;
  const t = b === a ? 0 : (frame - a.frame) / (b.frame - a.frame);
  const mix = (a: number, b: number) => a + (b - a) * t;
  return { ...a, frame, x: mix(a.x, b.x), y: mix(a.y, b.y), angle: mix(a.angle, b.angle), scale: mix(a.scale, b.scale) };
}
export function place(keys: Key[], value: Key) {
  const i = keys.findIndex((k) => k.frame >= value.frame);
  if (i < 0) keys.push(value);
  else keys.splice(i, Number(keys[i]!.frame === value.frame), value);
}
export function spriteIndex(l: Layer, seconds: number) {
  const n = Math.max(1, Math.min(l.cols * l.rows, l.count));
  const order = Array.from({ length: n }, (_, i) => (l.cycle === 'reverse' ? n - 1 - i : i));
  if (l.cycle === 'ping-pong') order.push(...order.slice(1, -1).reverse());
  const duration = (i: number) => l.holds[i] ?? 1;
  const total = order.reduce((sum, i) => sum + duration(i), 0);
  let tick = Math.floor(seconds * l.rate + 1e-7);
  tick = l.cycle === 'once' ? Math.min(tick, total - 1) : tick % total;
  for (const i of order) if ((tick -= duration(i)) < 0) return i;
  return 0;
}
export function resize(p: Project, frames: number) {
  p.frames = frames;
  for (const keys of [p.camera, ...p.layers.map((l) => l.keys)]) {
    const i = keys.findIndex((k) => k.frame >= frames);
    if (i >= 0) keys.splice(i);
  }
}
function fail(): never {
  throw Error('Invalid scene. Check the artwork, frame limits and rig links.');
}
function number(v: unknown, min: number, max: number, integer = false) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) fail();
  return v;
}
function choice<T>(v: unknown, opts: readonly T[]): T {
  return opts.includes(v as T) ? (v as T) : fail();
}
function name(v: unknown) {
  return typeof v === 'string' && v.length <= 80 ? v : fail();
}
function color(v: unknown) {
  return /^#[0-9a-f]{6}$/i.test(name(v)) ? (v as string) : fail();
}
export function raster(v: unknown) {
  return typeof v === 'string' && v.length <= 16_000_000 && /^data:image\/(png|jpeg|webp);base64,[\w+/]+=*$/i.test(v) ? v : fail();
}
// Reconstruct only the editor schema. Never hydrate settings, URLs or game state from a scene.
export function readProject(text: string): Project {
  if (text.length > 48_000_000) fail();
  const p = JSON.parse(text);
  if (p?.version !== 1 || !Array.isArray(p.layers) || p.layers.length > 16) fail();
  const frames = number(p.frames, 2, 720, true);
  const track = (values: unknown): Key[] => {
    if (!Array.isArray(values) || !values.length || values.length > frames || values[0]?.frame !== 0) fail();
    let prior = -1;
    return values.map((k) => {
      const frame = number(k.frame, prior + 1, frames - 1, true);
      prior = frame;
      return {
        frame,
        x: number(k.x, -200, 300),
        y: number(k.y, -200, 300),
        scale: number(k.scale, 1, 500),
        angle: number(k.angle, -360, 360),
        action: choice(k.action, actions),
        face: choice(k.face, faces),
      };
    });
  };
  const ids = new Set<number>();
  const layers: Layer[] = p.layers.map((v: Layer) => {
    const id = number(v.id, 1, 1000000, true);
    if (ids.has(id)) fail();
    ids.add(id);
    const cols = number(v.cols, 1, 32, true),
      rows = number(v.rows, 1, 32, true);
    if (!Array.isArray(v.holds) || v.holds.length > 1024) fail();
    return {
      id,
      name: name(v.name),
      type: choice(v.type, ['rig', 'image'] as const),
      hidden: v.hidden === true,
      keys: track(v.keys),
      species: choice(
        typeof v.species === 'string' ? currentSpeciesId(v.species) : v.species,
        species.map((s) => s.id),
      ) as SpeciesModelId,
      mode: choice(v.mode, modes),
      shader:
        v.shader === undefined
          ? 'standard'
          : choice(
              v.shader,
              shaders.map((s) => s.id),
            ),
      pixelSize: v.pixelSize === undefined ? 0 : choice(v.pixelSize, [0, 2, 3, 4] as const),
      parts: readParts(v.parts),
      ...(v.style2D === undefined ? {} : { style2D: readStylePack(v.style2D) }),
      ...(v.style3D === undefined ? {} : { style3D: readStylePack(v.style3D) }),
      yaw: number(v.yaw, -180, 180),
      hair: choice(v.hair, looks),
      tone: choice(v.tone, tones),
      speciesColors: v.speciesColors === true,
      tint: color(v.tint),
      hairColor: color(v.hairColor),
      coat: color(v.coat),
      bones: v.bones === true,
      src: v.type === 'image' ? raster(v.src) : '',
      cols,
      rows,
      count: number(v.count, 1, cols * rows, true),
      rate: number(v.rate, 1, 60, true),
      cycle: choice(v.cycle, ['loop', 'once', 'ping-pong', 'reverse'] as const),
      pivotX: number(v.pivotX, 0, 100),
      pivotY: number(v.pivotY, 0, 100),
      chroma: number(v.chroma, 0, 180),
      parent: number(v.parent, 0, 1000000, true),
      pin: choice(v.pin, Object.keys(pins) as Pin[]),
      fit: v.fit === true,
      holds: v.holds.map((h) => number(h, 1, 120, true)),
    };
  });
  if (layers.filter((l) => l.type === 'rig').length > 4) fail();
  for (const l of layers) if (l.parent && (l.type !== 'image' || !layers.some((x) => x.id === l.parent && x.type === 'rig'))) fail();
  return {
    version: 1,
    name: name(p.name),
    frames,
    fps: number(p.fps, 1, 60, true),
    style: choice(
      p.style,
      artStylePresets().map((s) => s.id),
    ),
    ...(p.pack === undefined ? {} : { pack: readStylePack(p.pack) }),
    ...(p.worldScene === undefined ? {} : { worldScene: readWorldScene(p.worldScene) }),
    layers,
    camera: track(p.camera),
    backdrop: p.backdrop === 'harbor' || p.backdrop === 'none' || p.backdrop === 'world' ? p.backdrop : raster(p.backdrop),
    light: number(p.light, -50, 50),
    motes: p.motes === true,
  };
}

function readWorldScene(raw: unknown): WorldScene2D {
  if (!raw || typeof raw !== 'object') fail();
  const w = raw as Record<string, unknown>;
  const mode = choice(w.mode, ['interior', 'exterior'] as const);
  const view = choice(w.view, ['side-2d', 'angled-2d', 'top-down'] as const);
  const weather = choice(w.weather, ['clear', 'rain', 'snow', 'fog'] as const);
  const packId = typeof w.packId === 'string' && w.packId.trim().length > 0 && w.packId.length <= 80 ? w.packId.trim() : fail();
  const placeId = typeof w.placeId === 'string' && w.placeId.trim().length > 0 && w.placeId.length <= 80 ? w.placeId.trim() : fail();
  const roomId = w.roomId === null || w.roomId === undefined ? null : typeof w.roomId === 'string' && w.roomId.length <= 80 ? w.roomId : fail();
  const label = typeof w.label === 'string' && w.label.length <= 120 ? w.label : '';
  return {
    packId,
    placeId,
    roomId,
    mode,
    worldX: typeof w.worldX === 'number' && Number.isFinite(w.worldX) ? Math.max(-100000, Math.min(100000, w.worldX)) : 0,
    worldZ: typeof w.worldZ === 'number' && Number.isFinite(w.worldZ) ? Math.max(-100000, Math.min(100000, w.worldZ)) : 0,
    label,
    view,
    tilt:
      typeof w.tilt === 'number' && Number.isFinite(w.tilt)
        ? Math.max(0, Math.min(1, w.tilt))
        : view === 'top-down'
          ? 1
          : view === 'angled-2d'
            ? 0.5
            : 0,
    zoom: typeof w.zoom === 'number' && Number.isFinite(w.zoom) ? Math.max(0.5, Math.min(2.5, w.zoom)) : 1,
    panX: typeof w.panX === 'number' && Number.isFinite(w.panX) ? Math.max(-12, Math.min(12, w.panX)) : 0,
    panY: typeof w.panY === 'number' && Number.isFinite(w.panY) ? Math.max(-8, Math.min(8, w.panY)) : 0,
    timeMinutes: typeof w.timeMinutes === 'number' && Number.isFinite(w.timeMinutes) ? Math.max(0, Math.min(1439, Math.round(w.timeMinutes))) : 1050,
    weather,
    depthSort: w.depthSort !== false,
  };
}

export function actorStyle(layer: Layer | undefined) {
  return layer?.type === 'rig' ? (layer.mode === 'model' ? layer.style3D : layer.style2D) : undefined;
}

export function pixelFinish(layer: Layer, scene?: StylePack) {
  return [actorStyle(layer), scene].some((style) => style?.finish.technique === 'pixel' && style.finish.strength > 0);
}
