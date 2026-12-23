import {
  BUILTIN_POSES,
  characterRigPaletteOf,
  rigPaletteFromVisualSpec,
  roomsOfPlace,
  visualSpecFromCharacter,
  type ArtStylePreset,
  type RigPalette,
  type SkeletonPose,
} from '@lifesim/bundled';
import { ADULT_AGE, minuteOfDay, type Game } from '@lifesim/engine';
import { resolveEffectiveCadencePolicy, type CadenceOverride, type MotionCadencePolicy } from '../../lib/presentation/motion-cadence';
import { resolveRenderStyleFromRender, type RenderStyle } from '../../lib/rig3d/render-styles';
import type { BodyAnimationId } from '../../lib/rig3d/rig3d-types';
import { skyAt } from '../../lib/sky';
import type { ActivityStation } from '../../lib/world/activity-stations';
import { resolveRoomTemplateKind, resolveRoomThemePalette, type RoomTemplateKind, type RoomThemePalette } from '../../lib/world/room-architect';
import type { InteriorZone, WorldActorState, WorldPosture } from '../../lib/world/world-controller';
import type { WorldAABB, WorldPortal } from '../../lib/world/world-interfaces';

export type WorldCardinalDir = 'n' | 's' | 'e' | 'w';

export interface WorldStageActor {
  id: string;
  name: string;
  shortName: string;
  kind: WorldActorState['kind'];
  isPlayer: boolean;
  known: boolean;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  facing: -1 | 1;
  facingDir: WorldCardinalDir;
  posture: WorldPosture;
  locomotion: WorldActorState['locomotion'];
  bodyLoop: BodyAnimationId;
  poseId: keyof typeof BUILTIN_POSES;
  pose: SkeletonPose;
  palette: RigPalette;
  age: number;
  speciesModel: string;
  expression: string;
  roomId: string;
  spotId?: string;
  spotName?: string;
  busy?: boolean;
  energy01: number;
  mood01: number;
  speedMps: number;
}

export interface WorldFurnitureLandmark {
  id: string;
  label: string;
  kind: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  normalizedX: number;
  normalizedZ: number;
  colorHex: string;
  spotId?: string;
  stationId?: string;
  portalId?: string;
}

export interface WorldRoomTab {
  id: string;
  name: string;
  kind: string;
  active: boolean;
}

export interface WorldStageSnapshot {
  placeId: string;
  placeName: string;
  districtName: string;
  roomId: string;
  roomName: string;
  roomKind: string;
  templateKind: RoomTemplateKind;
  roomTheme: RoomThemePalette;
  isOutdoor: boolean;
  minute: number;
  weatherId?: string;
  sky: { top: string; horizon: string; ink: string };
  daylight01: number;
  bounds: WorldAABB;
  widthM: number;
  depthM: number;
  rooms: WorldRoomTab[];
  portals: WorldPortal[];
  landmarks: WorldFurnitureLandmark[];
  stations: ActivityStation[];
  actors: WorldStageActor[];
  activeSpeakerId: string | null;
  renderStyle: RenderStyle;
  cadencePolicy: MotionCadencePolicy;
}

export interface WorldActorHit2D {
  id: string;
  kind: WorldActorState['kind'];
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

export type WorldDressState = 'clothed' | 'basewear' | 'uncensored';

/**
 * Enforce the `ADULT_AGE = 18` + `adultAllowed` + `dressState === 'uncensored'` boundary
 * uniformly across every live gameplay view mode.
 */
export function safeWorldDressState(wearMode: string | undefined, actorAge: number | undefined, adultAllowed: boolean): WorldDressState {
  const safeAge = typeof actorAge === 'number' && Number.isFinite(actorAge) ? actorAge : 0;
  if (wearMode === 'uncensored' && adultAllowed && safeAge >= ADULT_AGE) return 'uncensored';
  if (wearMode === 'basewear') return 'basewear';
  return 'clothed';
}

/** Read a character's saved wardrobe-backed dress state from `world.flags.dressStates`. */
export function readSavedDressState(game: Game | null | undefined, actorId?: string): WorldDressState {
  if (!game) return 'clothed';
  const id = actorId ?? game.player.id;
  const rawMap = game.world.flags.dressStates;
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return 'clothed';
  const value = (rawMap as Record<string, unknown>)[id];
  if (value === 'basewear' || value === 'uncensored') return value;
  return 'clothed';
}

/** Persist a character's dress state through event-sourced `game.emit('world.dress-state', ...)`. */
export function setSavedDressState(game: Game, dressState: WorldDressState, actorId?: string): void {
  const who = actorId ?? game.player.id;
  game.emit('world.dress-state', { who, dressState });
}

export function postureToBodyLoop(posture: WorldPosture, locomotion: WorldActorState['locomotion']): BodyAnimationId {
  if (locomotion === 'run') return 'run';
  if (locomotion === 'walk') return 'walk';
  if (posture === 'sit') return 'seated';
  if (posture === 'lie') return 'lying';
  if (posture === 'kneel') return 'kneeling';
  return 'idle';
}

export function postureToPoseId(posture: WorldPosture, locomotion: WorldActorState['locomotion']): keyof typeof BUILTIN_POSES {
  if (locomotion === 'run') return 'sprint-right';
  if (locomotion === 'walk') return 'studio-stand';
  if (posture === 'sit') return 'sit-couch-relax';
  if (posture === 'lie') return 'sit-couch-relax';
  if (posture === 'kneel') return 'sit-meditate-out';
  return 'studio-stand';
}

export function postureToSkeletonPose(posture: WorldPosture, locomotion: WorldActorState['locomotion']): SkeletonPose {
  const id = postureToPoseId(posture, locomotion);
  return BUILTIN_POSES[id] ?? BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!;
}

/** Map a world yaw (radians, 0 = +Z toward viewer, +PI/2 = +X right) to 2D side-scroller horizontal facing. */
export function yawToSideFacing(yawRad: number): -1 | 1 {
  const s = Math.sin(yawRad);
  if (Math.abs(s) < 0.08) return 1;
  return s >= 0 ? 1 : -1;
}

/** Map a world yaw (radians, 0 = +Z south/front, PI = -Z north/back, +PI/2 = +X east/right) to cardinal direction. */
export function yawToCardinal(yawRad: number): WorldCardinalDir {
  const twoPi = Math.PI * 2;
  const norm = ((yawRad % twoPi) + twoPi) % twoPi;
  if (norm >= Math.PI * 0.25 && norm < Math.PI * 0.75) return 'e';
  if (norm >= Math.PI * 0.75 && norm < Math.PI * 1.25) return 'n';
  if (norm >= Math.PI * 1.25 && norm < Math.PI * 1.75) return 'w';
  return 's';
}

export function shortActorLabel(name: string, known: boolean): string {
  const trimmed = (name || 'Someone').trim();
  if (known) return trimmed.split(/\s+/)[0] || trimmed;
  const stripped = trimmed.replace(/^(a|an|the|someone)\s+/i, '').split(/\s+(?:with|in|who|from|carrying|holding|reading|wearing)\s+/i)[0] ?? trimmed;
  const words = stripped.split(/\s+/).filter(Boolean);
  return words.slice(-2).join(' ') || trimmed;
}

export function actorVitalityFromGame(game: Game | null | undefined, charId?: string): { energy01: number; mood01: number } {
  if (!game || !charId || !game.world.characters[charId]) return { energy01: 0.72, mood01: 0.65 };
  const energy = game.stat(charId, 'need.energy');
  const mood = game.derived(charId, 'mood');
  return {
    energy01: Number.isFinite(energy) ? clamp01(energy / 100) : 0.72,
    mood01: Number.isFinite(mood) ? clamp01(mood / 100) : 0.65,
  };
}

const SYNTHETIC_SWATCHES: readonly {
  top: string;
  bottom: string;
  skin: string;
  hair: string;
  hairStyle: string;
}[] = [
  { top: '#4338ca', bottom: '#1e293b', skin: 'warm-ivory', hair: 'espresso', hairStyle: 'bob' },
  { top: '#0f766e', bottom: '#334155', skin: 'olive', hair: 'auburn', hairStyle: 'short' },
  { top: '#b45309', bottom: '#27272a', skin: 'chestnut', hair: 'black', hairStyle: 'curly' },
  { top: '#be185d', bottom: '#312e81', skin: 'fair', hair: 'blonde', hairStyle: 'ponytail' },
];

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Resolve a live actor's `RigPalette` consistently across 3D, 2.5D, 2D Side, Top-Down, and VN stages.
 * Uses `characterRigPaletteOf(game, actor.id, ...)` for real characters so species, snouts/beaks,
 * coat markings, hair, and outfits match Studio and Phases A–C verbatim.
 */
export function resolveActorPaletteForWorld(
  game: Game | null | undefined,
  actor: Pick<WorldActorState, 'id' | 'name' | 'kind' | 'wearMode'>,
  overrideWearMode: string | undefined,
  adultAllowed: boolean,
): RigPalette {
  const realChar = game?.world.characters[actor.id];
  if (game && realChar) {
    const rawWear = actor.kind === 'player' ? (overrideWearMode ?? actor.wearMode) : actor.wearMode;
    const safeDress = safeWorldDressState(rawWear, realChar.age, adultAllowed);
    const pal = characterRigPaletteOf(game, realChar.id, 'casual', { dressState: safeDress });
    return {
      ...pal,
      displayName: actor.name || pal.displayName,
      dressState: safeDress,
      age: realChar.age,
    };
  }

  // Deterministic fallback for synthetic AI companions / remote peers not in game.world.characters
  const baseSpec = game ? visualSpecFromCharacter(game.player) : {};
  const sw = SYNTHETIC_SWATCHES[hashString(actor.id) % SYNTHETIC_SWATCHES.length]!;
  const safeDress = safeWorldDressState(actor.wearMode, ADULT_AGE, adultAllowed);
  const pal = rigPaletteFromVisualSpec({
    ...baseSpec,
    speciesModel: 'human',
    skin: sw.skin,
    hairColor: sw.hair,
    hairStyle: sw.hairStyle,
  });
  return {
    ...pal,
    actorId: actor.id,
    displayName: actor.name,
    age: ADULT_AGE,
    dressState: safeDress,
    top: sw.top,
    bottom: sw.bottom,
  };
}

/** Cache key identifying when a rendered 3D/2D actor rig must be rebuilt. */
export function actorRigCacheKey(actor: Pick<WorldActorState, 'id' | 'name'>, pal: RigPalette, artStyleId: string): string {
  return [
    actor.id,
    actor.name,
    artStyleId,
    pal.speciesModel ?? 'human',
    pal.lowerBody ?? 'humanoid',
    pal.dressState ?? 'clothed',
    pal.skin,
    pal.hair,
    pal.hairStyle,
    pal.top,
    pal.bottom,
    pal.coatColor ?? '',
    pal.surfaceMedium ?? '',
  ].join('|');
}

function landmarkColorFor(kind: string, theme: RoomThemePalette): string {
  const k = kind.toLowerCase();
  if (k.includes('bed') || k.includes('sofa') || k.includes('couch') || k.includes('booth')) return theme.rugHex ?? '#5f7a96';
  if (k.includes('plant')) return '#4d8a59';
  if (k.includes('stove') || k.includes('oven')) return '#ea580c';
  if (k.includes('sink') || k.includes('tub') || k.includes('shower')) return '#0ea5e9';
  if (k.includes('counter') || k.includes('bar')) return '#7c5338';
  return theme.floorAccentHex;
}

/**
 * Pure, deterministic snapshot projection shared by `WorldStage3D`, `WorldStage2DSide`,
 * `WorldStageTopDown`, and `WorldStageVN`. Never mutates `game` state.
 */
export function projectWorldStageSnapshot(params: {
  game: Game;
  zone: InteriorZone;
  playerActor: WorldActorState;
  secondaryActors: readonly WorldActorState[];
  stations: readonly ActivityStation[];
  artStyle: ArtStylePreset;
  wearMode?: string;
  adultAllowed: boolean;
  selectedNpcId?: string | null;
  cadenceOverride?: CadenceOverride;
}): WorldStageSnapshot {
  const {
    game,
    zone,
    playerActor,
    secondaryActors,
    stations,
    artStyle,
    wearMode,
    adultAllowed,
    selectedNpcId = null,
    cadenceOverride = 'auto',
  } = params;

  const place = game.world.places[game.player.location];
  const roomsList = place ? roomsOfPlace(place) : [zone.room];
  const templateKind = resolveRoomTemplateKind(place, zone.room);
  const roomTheme = resolveRoomThemePalette(place, zone.room);
  const minute = minuteOfDay(game.world.time);
  const weather = game.world.flags.weather as { id?: string } | undefined;
  const sky = skyAt(minute, weather?.id);
  const daylight01 = Math.max(0.18, Math.sin(Math.max(0, Math.min(Math.PI, ((minute - 330) / 840) * Math.PI))));
  const renderStyle = resolveRenderStyleFromRender(artStyle.render);
  const cadencePolicy = resolveEffectiveCadencePolicy(renderStyle.motion, cadenceOverride);

  const w = Math.max(1, zone.space.width);
  const d = Math.max(1, zone.space.depth);
  const normX = (x: number) => clamp01((x - zone.bounds.minX) / w);
  const normZ = (z: number) => clamp01((z - zone.bounds.minZ) / d);

  const landmarks: WorldFurnitureLandmark[] = [];
  zone.space.furniture.forEach((f, idx) => {
    landmarks.push({
      id: `furn:${zone.room.id}:${idx}:${f.type}`,
      label: f.type,
      kind: f.type,
      x: f.x,
      z: f.z,
      w: f.w,
      d: f.d,
      height: f.type === 'plant' ? 0.9 : f.type === 'cabinet' ? 1.4 : 0.72,
      normalizedX: normX(f.x),
      normalizedZ: normZ(f.z),
      colorHex: landmarkColorFor(f.type, roomTheme),
    });
  });

  if (templateKind === 'cafe' || templateKind === 'bar') {
    const cx = 0;
    const cz = -d / 2 + 0.75;
    landmarks.push({
      id: `sig:${zone.room.id}:counter`,
      label: templateKind === 'cafe' ? 'Espresso Counter' : 'Bar Counter',
      kind: 'counter',
      x: cx,
      z: cz,
      w: Math.min(2.4, w * 0.52),
      d: 0.62,
      height: 1.0,
      normalizedX: normX(cx),
      normalizedZ: normZ(cz),
      colorHex: landmarkColorFor('counter', roomTheme),
    });
  }

  for (const st of stations) {
    landmarks.push({
      id: `station:${st.id}`,
      label: st.label,
      kind: st.furnitureType,
      x: st.x,
      z: st.z,
      w: 0.76,
      d: 0.56,
      height: st.furnitureType === 'mat' ? 0.08 : 0.78,
      normalizedX: normX(st.x),
      normalizedZ: normZ(st.z),
      colorHex: landmarkColorFor(st.furnitureType, roomTheme),
      spotId: st.spotId,
      stationId: st.id,
    });
  }

  const allRaw: WorldActorState[] = [playerActor, ...secondaryActors];
  const baseActors: WorldStageActor[] = allRaw.map((a) => {
    const isPlayer = a.kind === 'player';
    const realChar = game.world.characters[a.id];
    const known = isPlayer || a.kind === 'companion' || a.kind === 'peer' || !!game.rel(game.player.id, a.id).flags.knowsName;
    const palette = resolveActorPaletteForWorld(game, a, isPlayer ? wearMode : undefined, adultAllowed);
    const vit = actorVitalityFromGame(game, realChar?.id);
    const spotMatch = a.spotId ? zone.spots.find((s) => s.spot.id === a.spotId)?.spot : undefined;
    return {
      id: a.id,
      name: a.name,
      shortName: isPlayer ? 'You' : shortActorLabel(a.name, known),
      kind: a.kind,
      isPlayer,
      known,
      x: a.x,
      y: a.y,
      z: a.z,
      yawRad: a.yawRad,
      facing: yawToSideFacing(a.yawRad),
      facingDir: yawToCardinal(a.yawRad),
      posture: a.posture,
      locomotion: a.locomotion,
      bodyLoop: postureToBodyLoop(a.posture, a.locomotion),
      poseId: postureToPoseId(a.posture, a.locomotion),
      pose: postureToSkeletonPose(a.posture, a.locomotion),
      palette,
      age: realChar?.age ?? palette.age ?? ADULT_AGE,
      speciesModel: palette.speciesModel ?? 'human',
      expression: palette.expression ?? 'calm',
      roomId: a.roomId,
      spotId: a.spotId,
      spotName: spotMatch?.name,
      energy01: vit.energy01,
      mood01: vit.mood01,
      speedMps: a.speedMps ?? 0,
    };
  });

  // Deterministic visual fan-out when multiple NPCs share the exact same spot (never mutates Game state).
  const spotBuckets = new Map<string, WorldStageActor[]>();
  for (const a of baseActors) {
    if (a.isPlayer) continue;
    const key = `${a.x.toFixed(2)}:${a.z.toFixed(2)}`;
    const list = spotBuckets.get(key);
    if (list) list.push(a);
    else spotBuckets.set(key, [a]);
  }
  for (const group of spotBuckets.values()) {
    if (group.length < 2) continue;
    const step = 1.08;
    const half = ((group.length - 1) * step) / 2;
    group.forEach((actor, idx) => {
      const nextX = actor.x + idx * step - half;
      actor.x = Math.max(zone.bounds.minX + 0.35, Math.min(zone.bounds.maxX - 0.35, nextX));
    });
  }

  const actors = baseActors.sort((a, b) => a.z - b.z || (a.isPlayer ? 1 : b.isPlayer ? -1 : a.id.localeCompare(b.id)));

  const npcPresent =
    actors.find((a) => !a.isPlayer && a.id === selectedNpcId) ?? actors.find((a) => a.kind === 'npc') ?? actors.find((a) => !a.isPlayer);

  return {
    placeId: place?.id ?? game.player.location,
    placeName: place?.name ?? game.player.location,
    districtName: (place && game.world.districts[place.district]?.name) || '',
    roomId: zone.room.id,
    roomName: zone.room.name,
    roomKind: zone.room.kind,
    templateKind,
    roomTheme,
    isOutdoor: roomTheme.isOutdoor,
    minute,
    weatherId: weather?.id,
    sky,
    daylight01,
    bounds: zone.bounds,
    widthM: w,
    depthM: d,
    rooms: roomsList.map((r) => ({ id: r.id, name: r.name, kind: r.kind, active: r.id === zone.room.id })),
    portals: [...zone.portals],
    landmarks,
    stations: [...stations],
    actors,
    activeSpeakerId: npcPresent?.id ?? null,
    renderStyle,
    cadencePolicy,
  };
}

/** Project a room-meter `(x, z)` coordinate onto a 2D side-scroller stage canvas with subtle depth parallax. */
export function roomMeterToSideScreen(
  x: number,
  z: number,
  bounds: WorldAABB,
  width: number,
  height: number,
  cameraOffsetX = 0,
): { sx: number; sy: number; depthScale: number; depth01: number } {
  const spanX = Math.max(0.5, bounds.maxX - bounds.minX);
  const spanZ = Math.max(0.5, bounds.maxZ - bounds.minZ);
  const nx = clamp01((x - bounds.minX) / spanX);
  const depth01 = clamp01((z - bounds.minZ) / spanZ); // 0 = back wall, 1 = foreground
  const usableW = Math.max(120, width * 0.86);
  const leftPad = (width - usableW) * 0.5;
  const parallaxX = (depth01 - 0.5) * cameraOffsetX * 0.16;
  const floorTop = height * 0.64;
  const floorBot = height * 0.91;
  return {
    sx: leftPad + nx * usableW - cameraOffsetX * 0.35 + parallaxX,
    sy: floorTop + depth01 * (floorBot - floorTop),
    depthScale: 0.78 + depth01 * 0.28,
    depth01,
  };
}

/** Invertible room-meter → Top-Down floorplan canvas projection. */
export function roomMeterToTopDown(
  x: number,
  z: number,
  bounds: WorldAABB,
  pad: number,
  width: number,
  height: number,
): { px: number; py: number; scale: number } {
  const spanX = Math.max(0.5, bounds.maxX - bounds.minX);
  const spanZ = Math.max(0.5, bounds.maxZ - bounds.minZ);
  const availW = Math.max(40, width - pad * 2);
  const availH = Math.max(40, height - pad * 2);
  const scale = Math.min(availW / spanX, availH / spanZ);
  const drawnW = spanX * scale;
  const drawnH = spanZ * scale;
  const ox = (width - drawnW) * 0.5;
  const oy = (height - drawnH) * 0.5;
  return {
    px: ox + (x - bounds.minX) * scale,
    py: oy + (z - bounds.minZ) * scale,
    scale,
  };
}

/** Inverse Top-Down canvas pixel → room-meter `(x, z)` projection. */
export function topDownToRoomMeter(px: number, py: number, bounds: WorldAABB, pad: number, width: number, height: number): { x: number; z: number } {
  const spanX = Math.max(0.5, bounds.maxX - bounds.minX);
  const spanZ = Math.max(0.5, bounds.maxZ - bounds.minZ);
  const availW = Math.max(40, width - pad * 2);
  const availH = Math.max(40, height - pad * 2);
  const scale = Math.min(availW / spanX, availH / spanZ);
  const drawnW = spanX * scale;
  const drawnH = spanZ * scale;
  const ox = (width - drawnW) * 0.5;
  const oy = (height - drawnH) * 0.5;
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, bounds.minX + (px - ox) / scale)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, bounds.minZ + (py - oy) / scale)),
  };
}

/** Hit-test a click/tap `(px, py)` against front-most projected 2D actors. */
export function hitTestWorldActor2D(px: number, py: number, hits: readonly WorldActorHit2D[]): WorldActorHit2D | null {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i]!;
    const dx = (px - h.x) / Math.max(1, h.radiusX);
    const dy = (py - h.y) / Math.max(1, h.radiusY);
    if (dx * dx + dy * dy <= 1.0) return h;
  }
  return null;
}

/**
 * Determine the VN dialogue speaker nameplate accurately:
 * prefer explicit dialog speaker, only attribute to an NPC when the latest non-arrival line
 * actually quotes speech or names them speaking, and otherwise credit `Narrator`.
 */
export function resolveVnSpeakerLabel(params: {
  entries: readonly { kind: string; text: string }[];
  focusedNpc: { name: string; shortName: string } | null;
  dialogSpeaker?: string | null;
}): string {
  const { entries, focusedNpc, dialogSpeaker } = params;
  if (dialogSpeaker && dialogSpeaker.trim().length > 0) return dialogSpeaker.trim();
  if (!focusedNpc) return 'Narrator';
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    const text = (entry.text || '').trim();
    if (!text) continue;
    if (entry.kind === 'choice' || /^you arrive\b/i.test(text) || /^your first morning\b/i.test(text)) return 'Narrator';
    const hasQuote = /["“”]/.test(text);
    const lower = text.toLowerCase();
    const shortL = focusedNpc.shortName.toLowerCase();
    const fullL = focusedNpc.name.toLowerCase();
    const namesSpeaker = (shortL.length > 0 && lower.includes(shortL)) || (fullL.length > 0 && lower.includes(fullL));
    if (hasQuote && namesSpeaker) return focusedNpc.shortName;
    if (shortL.length > 0 && (lower.startsWith(`${shortL}:`) || lower.startsWith(`${fullL}:`))) return focusedNpc.shortName;
    return 'Narrator';
  }
  return 'Narrator';
}
