import {
  BUNDLED_MODS,
  rigPaletteFromVisualSpec,
  roomsOfPlace,
  settingsIn,
  visualSpecFromCharacter,
  isAdultHooksAllowed,
  type RigPalette,
} from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods, type Character, type ModDefinition, type Place } from '@lifesim/engine';
import {
  actions,
  key as makeLayerKey,
  layer as makeLayer,
  tones,
  type Layer,
  type Key as LayerKey,
  type WorldScene2D,
  type WorldView2DAngle,
  type WorldWeather2D,
} from '../scene2d/project';
import { scenePalette } from '../scene2d/renderer';
import {
  SCENE3D_FORMAT,
  SCENE3D_VERSION,
  computeShotPreset,
  defaultAtmosphere,
  type Scene3DActor,
  type Scene3DLocation,
  type Scene3DProject,
  type Scene3DWear,
} from './scene3d-types';

export interface StudioWorldPackOption {
  id: string;
  label: string;
  isActiveSave?: boolean;
}

export interface StudioLocationOption {
  key: string;
  placeId: string;
  roomId: string | null;
  mode: 'interior' | 'exterior';
  label: string;
  placeName: string;
  worldX: number;
  worldZ: number;
}

export interface StudioNpcOption {
  id: string;
  name: string;
  species: string;
  palette: RigPalette;
}

let cachedWorldMods: readonly ModDefinition[] | null = null;
const cachedWorldGames = new Map<string, Game>();

function worldSettingMods(): readonly ModDefinition[] {
  if (!cachedWorldMods) cachedWorldMods = settingsIn(BUNDLED_MODS);
  return cachedWorldMods;
}

export function listStudioWorldPacks(activeGame?: Game | null): StudioWorldPackOption[] {
  const out: StudioWorldPackOption[] = [];
  if (activeGame) {
    out.push({ id: 'active-save', label: `Active Save · ${activeGame.player.name}`, isActiveSave: true });
  }
  for (const mod of worldSettingMods()) {
    const label = (mod.name || mod.id).trim();
    out.push({ id: mod.id, label });
  }
  return out;
}

export function resolveStudioWorldGame(packId: string, activeGame?: Game | null): Game | null {
  if (packId === 'active-save' && activeGame) return activeGame;
  const cached = cachedWorldGames.get(packId);
  if (cached) return cached;

  const targetMod = worldSettingMods().find((m) => m.id === packId) ?? worldSettingMods()[0];
  if (!targetMod) return activeGame ?? null;

  try {
    const enabled = BUNDLED_MODS.map((m) => m.id).filter((id) => id === targetMod.id || !worldSettingMods().some((w) => w.id === id));
    const { content } = loadMods(BUNDLED_MODS, enabled);
    const scenario = content.scenarios.all()[0]?.id;
    if (!scenario) return activeGame ?? null;
    const game = Game.create(content, scenario, {
      player: {
        name: 'Director',
        age: 25,
        pronouns: 'she',
      },
      seed: 1,
    });
    cachedWorldGames.set(packId, game);
    return game;
  } catch {
    return activeGame ?? null;
  }
}

export function listLocationsForWorld(game: Game | null | undefined, packId: string): StudioLocationOption[] {
  if (!game) return [];
  const places = Object.values(game.world.places ?? {}) as Place[];
  const out: StudioLocationOption[] = [];
  const seenKeys = new Set<string>();

  for (const place of places) {
    const rooms = roomsOfPlace(place);
    for (const room of rooms) {
      const key = `in:${place.id}:${room.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push({
        key,
        placeId: place.id,
        roomId: room.id,
        mode: 'interior',
        label: `${place.name} — ${room.name}`,
        placeName: place.name,
        worldX: 0,
        worldZ: 0,
      });
    }
    const exKey = `ex:${place.id}`;
    if (!seenKeys.has(exKey)) {
      seenKeys.add(exKey);
      out.push({
        key: exKey,
        placeId: place.id,
        roomId: null,
        mode: 'exterior',
        label: `${place.name} — Exterior Street`,
        placeName: place.name,
        worldX: 0,
        worldZ: 0,
      });
    }
  }
  if (!out.length) {
    out.push({
      key: `ex:${packId}`,
      placeId: 'plaza',
      roomId: null,
      mode: 'exterior',
      label: 'Town Exterior',
      placeName: 'Town',
      worldX: 0,
      worldZ: 0,
    });
  }
  return out;
}

export function listNpcsForWorld(game: Game | null | undefined): StudioNpcOption[] {
  if (!game) return [];
  const chars = Object.values(game.world.characters ?? {}) as Character[];
  const seenIds = new Set<string>();
  const out: StudioNpcOption[] = [];
  for (const c of chars) {
    if (!c.id || seenIds.has(c.id)) continue;
    seenIds.add(c.id);
    const spec = visualSpecFromCharacter(c);
    const palette = rigPaletteFromVisualSpec(spec, {
      actorId: c.id,
      age: c.age ?? ADULT_AGE,
      dressState: 'clothed',
    });
    out.push({
      id: c.id,
      name: c.name,
      species: palette.speciesModel ?? 'human',
      palette,
    });
    if (out.length >= 64) break;
  }
  return out;
}

export function canUseWearMode(palette: RigPalette, wear: Scene3DWear): boolean {
  if (wear !== 'uncensored') return true;
  const age = palette.age ?? 0;
  return age >= ADULT_AGE && isAdultHooksAllowed(age);
}

// One-shot handoff from live WorldStage3D ("Stage This Location") into SceneStudio 3D mode.
let pendingHandoff: Scene3DProject | null = null;
let openIn3DFlag = false;

export function stageCurrentWorldLocation(opts: {
  game: Game;
  place: Place;
  roomId: string | null;
  mode: 'interior' | 'exterior';
  worldX: number;
  worldZ: number;
  timeMinutes: number;
  weather: string;
  actors: {
    id: string;
    name: string;
    palette: RigPalette;
    x: number;
    y: number;
    z: number;
    yawRad: number;
    clip: string;
    expression?: string;
    wear?: Scene3DWear;
  }[];
}): void {
  const roomName = opts.roomId
    ? (roomsOfPlace(opts.game.world.places[opts.place.id] ?? opts.place).find((r) => r.id === opts.roomId)?.name ?? opts.roomId)
    : 'Exterior Street';
  const loc: Scene3DLocation = {
    packId: 'active-save',
    placeId: opts.place.id,
    roomId: opts.roomId,
    mode: opts.mode,
    worldX: opts.worldX,
    worldZ: opts.worldZ,
    label: `${opts.place.name} — ${roomName}`,
  };
  const stagedActors: Scene3DActor[] = opts.actors.slice(0, 4).map((a) => {
    const wear: Scene3DWear = a.wear && canUseWearMode(a.palette, a.wear) ? a.wear : 'clothed';
    const yawDeg = Math.round(((a.yawRad * 180) / Math.PI + 360) % 360);
    return {
      id: a.id,
      name: a.name,
      species: a.palette.speciesModel ?? 'human',
      palette: { ...a.palette, dressState: wear },
      wear,
      customSlotKey: null,
      keys: [
        {
          frame: 0,
          x: Math.round(a.x * 100) / 100,
          y: Math.round(a.y * 100) / 100,
          z: Math.round(a.z * 100) / 100,
          yawDeg,
          clip: a.clip || 'idle',
          expression: a.expression || 'neutral',
          anchorId: null,
          easing: 'smooth',
        },
      ],
    };
  });
  const shot = computeShotPreset(
    stagedActors.length > 1 ? 'two-shot' : 'wide',
    stagedActors.map((a) => a.keys[0]!),
  );
  const wx = opts.weather.toLowerCase();
  const weather = wx.includes('rain') ? 'rain' : wx.includes('snow') ? 'snow' : wx.includes('fog') ? 'fog' : 'clear';
  pendingHandoff = {
    format: SCENE3D_FORMAT,
    version: SCENE3D_VERSION,
    name: `${opts.place.name} Scene`,
    fps: 30,
    frames: 150,
    location: loc,
    atmosphere: {
      ...defaultAtmosphere(),
      timeMinutes: Math.max(0, Math.min(1439, opts.timeMinutes)),
      weather,
    },
    actors: stagedActors,
    props: [],
    cameraKeys: [{ frame: 0, pos: shot.pos, target: shot.target, fov: shot.fov, transition: 'smooth' }],
  };
  openIn3DFlag = true;
  if (typeof window !== 'undefined') {
    window.location.hash = '#scene-studio';
  }
}

export function consumeScene3DHandoff(): { project: Scene3DProject | null; openIn3D: boolean } {
  const project = pendingHandoff;
  const openIn3D = openIn3DFlag;
  pendingHandoff = null;
  openIn3DFlag = false;
  return { project, openIn3D };
}

function normalizeWeather(raw: string): WorldWeather2D {
  const wx = raw.toLowerCase();
  if (wx.includes('rain')) return 'rain';
  if (wx.includes('snow')) return 'snow';
  if (wx.includes('fog') || wx.includes('mist')) return 'fog';
  return 'clear';
}

function toValid2DAction(clip: string): LayerKey['action'] {
  if ((actions as readonly string[]).includes(clip)) return clip as LayerKey['action'];
  if (clip === 'sit' || clip === 'sitting') return 'seated';
  if (clip === 'lie' || clip === 'sleep') return 'sleeping';
  if (clip === 'run' || clip === 'sprint') return 'walk';
  return 'idle';
}

function nearestTone(hex: string): (typeof tones)[number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 'olive';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum > 205) return 'peach';
  if (lum > 155) return 'olive';
  if (lum > 110) return 'chestnut';
  return 'espresso';
}

export interface Scene2DHandoffPayload {
  name: string;
  worldScene: WorldScene2D;
  layers: Layer[];
}

let pendingHandoff2D: Scene2DHandoffPayload | null = null;

export function stageCurrentWorldLocation2D(opts: {
  game: Game;
  place: Place;
  roomId: string | null;
  mode: 'interior' | 'exterior';
  worldX: number;
  worldZ: number;
  view: WorldView2DAngle;
  tilt: number;
  zoom: number;
  timeMinutes: number;
  weather: string;
  actors: {
    id: string;
    name: string;
    palette: RigPalette;
    x: number;
    y: number;
    z: number;
    yawRad: number;
    clip: string;
  }[];
}): void {
  const roomName = opts.roomId
    ? (roomsOfPlace(opts.game.world.places[opts.place.id] ?? opts.place).find((r) => r.id === opts.roomId)?.name ?? opts.roomId)
    : 'Exterior Street';
  const label = `${opts.place.name} — ${roomName}`;
  const worldScene: WorldScene2D = {
    packId: 'active-save',
    placeId: opts.place.id,
    roomId: opts.roomId,
    mode: opts.mode,
    worldX: opts.worldX,
    worldZ: opts.worldZ,
    label,
    view: opts.view,
    tilt: Math.max(0, Math.min(1, opts.tilt)),
    zoom: Math.max(0.5, Math.min(2.5, opts.zoom)),
    panX: 0,
    panY: 0,
    timeMinutes: Math.max(0, Math.min(1439, Math.round(opts.timeMinutes))),
    weather: normalizeWeather(opts.weather),
    depthSort: true,
  };
  const staged = opts.actors.slice(0, 4);
  const layers: Layer[] = staged.map((a, idx) => {
    const l = makeLayer(idx + 1, 'rig');
    const spread = staged.length > 1 ? 36 + (idx / Math.max(1, staged.length - 1)) * 28 : 50;
    const xPct = Math.round(Math.max(14, Math.min(86, spread + (idx > 0 ? a.x * 2.5 : 0))));
    const yPct = Math.round(Math.max(66, Math.min(90, 86 + (opts.mode === 'interior' ? a.z * 2.2 : 0))));
    const yawDeg = Math.round(((a.yawRad * 180) / Math.PI) % 360);
    const wrappedYaw = yawDeg > 180 ? yawDeg - 360 : yawDeg < -180 ? yawDeg + 360 : yawDeg;
    Object.assign(l, {
      name: a.name || `Actor ${idx + 1}`,
      species: a.palette.speciesModel || 'human',
      mode: 'cel',
      yaw: Math.max(-180, Math.min(180, wrappedYaw || (idx % 2 === 0 ? 40 : -40))),
      tone: nearestTone(a.palette.skin),
      tint: a.palette.top || '#386776',
      hairColor: a.palette.hair || '#472a3a',
      keys: [{ ...makeLayerKey(0, xPct, yPct), action: toValid2DAction(a.clip) }],
    });
    return l;
  });
  pendingHandoff2D = {
    name: `${opts.place.name} (2D)`,
    worldScene,
    layers,
  };
  if (typeof window !== 'undefined') {
    window.location.hash = '#scene-studio';
  }
}

export function consumeScene2DHandoff(): Scene2DHandoffPayload | null {
  const payload = pendingHandoff2D;
  pendingHandoff2D = null;
  return payload;
}

export function syncWorldLocation2DTo3D(ws: WorldScene2D, proj3D: Scene3DProject): Scene3DProject {
  proj3D.location = {
    packId: ws.packId,
    placeId: ws.placeId,
    roomId: ws.roomId,
    mode: ws.mode,
    worldX: ws.worldX,
    worldZ: ws.worldZ,
    label: ws.label,
  };
  proj3D.atmosphere.timeMinutes = Math.max(0, Math.min(1439, Math.round(ws.timeMinutes)));
  proj3D.atmosphere.weather = ws.weather;
  return proj3D;
}

export function syncWorldLocation3DTo2D(proj3D: Scene3DProject, prev?: WorldScene2D): WorldScene2D {
  return {
    packId: proj3D.location.packId,
    placeId: proj3D.location.placeId,
    roomId: proj3D.location.roomId,
    mode: proj3D.location.mode,
    worldX: proj3D.location.worldX,
    worldZ: proj3D.location.worldZ,
    label: proj3D.location.label,
    view: prev?.view ?? 'side-2d',
    tilt: prev?.tilt ?? 0,
    zoom: prev?.zoom ?? 1,
    panX: prev?.panX ?? 0,
    panY: prev?.panY ?? 0,
    timeMinutes: Math.max(0, Math.min(1439, Math.round(proj3D.atmosphere.timeMinutes))),
    weather: proj3D.atmosphere.weather,
    depthSort: prev?.depthSort ?? true,
  };
}

export function sync2DLayersTo3DActors(layers: readonly Layer[], existing: readonly Scene3DActor[]): Scene3DActor[] {
  const rigs = layers.filter((l) => l.type === 'rig').slice(0, 4);
  if (!rigs.length) return [...existing];
  const usedIds = new Set<string>();
  return rigs.map((l, idx) => {
    const unused = existing.filter((a) => !usedIds.has(a.id));
    const prev = unused.find((a) => a.id === `layer-${l.id}`) ?? unused.find((a) => a.name === l.name);
    let id = prev?.id ?? `layer-${l.id}`;
    if (usedIds.has(id)) {
      let n = 2;
      while (usedIds.has(`${id}-${n}`)) n++;
      id = `${id}-${n}`;
    }
    usedIds.add(id);
    const pal = scenePalette(l);
    const wear: Scene3DWear = prev && canUseWearMode(pal, prev.wear) ? prev.wear : 'clothed';
    const xBase = (idx - (rigs.length - 1) / 2) * 1.15;
    const keys = prev?.keys.length
      ? prev.keys
      : l.keys.map((k: LayerKey) => ({
          frame: k.frame,
          x: Math.round(((k.x - 50) / 22 + xBase * 0.25) * 100) / 100,
          y: 0,
          z: 0,
          yawDeg: l.yaw,
          clip: k.action,
          expression: k.face,
          anchorId: null,
          easing: 'smooth' as const,
        }));
    return {
      id,
      name: l.name,
      species: pal.speciesModel ?? 'human',
      palette: { ...pal, dressState: wear },
      wear,
      customSlotKey: prev?.customSlotKey ?? null,
      keys: keys.length ? keys : [{ frame: 0, x: xBase, y: 0, z: 0, yawDeg: l.yaw, clip: 'idle', expression: 'neutral', easing: 'smooth' }],
    };
  });
}

// Something from My Library on its way to the 3D stage, and the stage as it was last left, so that it joins what was there.
let waiting: string | null = null;
let parked: Scene3DProject | null = null;
export const offerProp = (libraryId: string): void => void (waiting = libraryId);
export const propWaits = (): boolean => waiting !== null;
export function takeProp(): string | null {
  const id = waiting;
  waiting = null;
  return id;
}
export const parkScene3D = (project: Scene3DProject): void => void (parked = project);
export const parkedScene3D = (): Scene3DProject | null => parked;
