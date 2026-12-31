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
import type { Layer, Key as LayerKey } from '../scene2d/project';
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
