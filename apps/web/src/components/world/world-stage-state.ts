import { hasTool } from '../../lib/world/hand-tools';
import { isCrew } from '../../lib/world/house-crew';
import { isSwimming } from '../../lib/world/in-water';
import {
  BUILTIN_POSES,
  characterRigPaletteOf,
  garbKey,
  rigPaletteFromVisualSpec,
  roomsOfPlace,
  visualSpecFromCharacter,
  type ArtStylePreset,
  type RigPalette,
  type SkeletonPose,
  foeName,
  isLost,
  weatherOver,
  asWorn,
  dressStranger,
} from '@lifesim/bundled';
import { ADULT_AGE, minuteOfDay, type Game } from '@lifesim/engine';
import { resolveEffectiveCadencePolicy, type CadenceOverride, type MotionCadencePolicy } from '../../lib/presentation/motion-cadence';
import { resolveRenderStyleFromRender, type RenderStyle } from '../../lib/rig3d/render-styles';
import type { BodyAnimationId, JointWorldMap } from '../../lib/rig3d/rig3d-types';
import { daylightOver, skyOver, type Sky } from '../../lib/sky';
import { actingFor, type Acting } from '../../lib/world/acting';
import { fightBody, type FightBody, type Stance } from '../../lib/world/fight-body';
import type { HandsAt } from '../../lib/world/hand-body';
import type { OffBalance } from '../../lib/world/ragdoll';
import type { ActivityStation } from '../../lib/world/activity-stations';
import { hashText } from '../../lib/world/prop-parts';
import { resolveRoomTemplateKind, resolveRoomThemePalette, type RoomTemplateKind, type RoomThemePalette } from '../../lib/world/room-themes';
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
  /** The height of what is under them. */
  floorY: number;
  /** The surface of the water they are in. */
  water?: number;
  /** Swimming, treading water, diving: how, and how far they point down. */
  motion?: string;
  pitchRad?: number;
  yawRad: number;
  facing: -1 | 1;
  facingDir: WorldCardinalDir;
  posture: WorldPosture;
  locomotion: WorldActorState['locomotion'];
  bodyLoop: BodyAnimationId;
  poseId: keyof typeof BUILTIN_POSES;
  pose: SkeletonPose;
  /** They hold `pose` exactly, rather than playing a loop over it. */
  held: boolean;
  /** Sword and shield in hand. */
  fight?: { body: FightBody; stance: Stance };
  /** Where their hands are, when those are on something. */
  hands?: HandsAt;
  /** Lying where they fell. */
  fallen?: boolean;
  /** On their way down or up again: every joint of them. */
  limp?: JointWorldMap;
  /** Off balance, and which way. */
  sway?: OffBalance;
  /** Not themselves, and swaying where they stand. */
  adrift?: boolean;
  palette: RigPalette;
  age: number;
  speciesModel: string;
  expression: string;
  roomId: string;
  spotId?: string;
  spotName?: string;
  busy?: boolean;
  /** What they're up to, in words. */
  doing?: string;
  energy01: number;
  mood01: number;
  speedMps: number;
  rides?: WorldActorState['rides'];
  /** Physical standing height in metres when different from standard 1.70 m. */
  physicalHeightM?: number;
  /** True while stooping through a tight doorway. */
  ducking?: boolean;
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
  sky: Sky;
  daylight01: number;
  bounds: WorldAABB;
  widthM: number;
  depthM: number;
  rooms: WorldRoomTab[];
  portals: WorldPortal[];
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

export interface EffectivePrivacyWear {
  dressState: WorldDressState;
  barefoot: boolean;
  mosaic: boolean;
  wet?: number;
  forceSwimsuit?: boolean;
  bedAttire?: 'outfit' | 'pajamas' | 'underwear';
}

/**
 * Resolve effective dress state, barefoot flag, wet sheen, bed attire, and base-mode privacy mosaic
 * for any home activity (shower, bath, toilet, bed). Strictly enforces `ADULT_AGE = 18`.
 */
export function resolvePrivacyWearForHome(
  home:
    | {
        domain: string;
        groomingActivity?: string;
        sinkAttire?: 'clothed' | 'basewear' | 'uncensored';
        bedAttire?: 'outfit' | 'pajamas' | 'underwear';
      }
    | null
    | undefined,
  activeWear: string | undefined,
  actorAge: number | undefined,
  adultAllowed: boolean,
  privacyMosaicOn: boolean,
): EffectivePrivacyWear {
  const safeAge = typeof actorAge === 'number' && Number.isFinite(actorAge) ? actorAge : 0;
  const canUncensor = adultAllowed && safeAge >= ADULT_AGE;
  if (home?.domain === 'grooming' && (home.groomingActivity === 'shower' || home.groomingActivity === 'bath')) {
    if (canUncensor) {
      return { dressState: 'uncensored', barefoot: true, mosaic: false, wet: 0.95 };
    }
    return { dressState: 'basewear', barefoot: true, mosaic: privacyMosaicOn, wet: 0.95, forceSwimsuit: true };
  }
  if (home?.domain === 'grooming' && home.groomingActivity === 'sink') {
    const attire = home.sinkAttire ?? 'clothed';
    if (attire === 'uncensored') {
      if (canUncensor) return { dressState: 'uncensored', barefoot: false, mosaic: false, wet: 0.45 };
      return { dressState: 'basewear', barefoot: false, mosaic: privacyMosaicOn, wet: 0.45, forceSwimsuit: true };
    }
    if (attire === 'basewear') return { dressState: 'basewear', barefoot: false, mosaic: false, wet: 0.35 };
    return { dressState: safeWorldDressState(activeWear, actorAge, adultAllowed), barefoot: false, mosaic: false, wet: 0.15 };
  }
  if (home?.domain === 'grooming' && home.groomingActivity === 'toilet') {
    if (canUncensor) {
      return { dressState: 'uncensored', barefoot: false, mosaic: false };
    }
    return { dressState: 'basewear', barefoot: false, mosaic: privacyMosaicOn, forceSwimsuit: true };
  }
  if (home?.domain === 'bed') {
    const attire = home.bedAttire ?? 'outfit';
    return {
      dressState: attire === 'underwear' ? 'basewear' : safeWorldDressState(activeWear, actorAge, adultAllowed),
      barefoot: true,
      mosaic: false,
      bedAttire: attire,
    };
  }
  return {
    dressState: safeWorldDressState(activeWear, actorAge, adultAllowed),
    barefoot: false,
    mosaic: false,
  };
}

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

/** What someone is doing with their body where they are, or null while they're on the move or just standing. */
export function actingOf(a: WorldActorState, seconds: number): Acting | null {
  return a.motion && a.locomotion === 'idle' ? actingFor(a.motion, a.posture, seconds, (hashText(a.id) % 97) / 7) : null;
}

/** How they look in the air, or null with their feet on something. */
export function aloftLook(a: WorldActorState, seconds: number): Acting | null {
  return isAloft(a) ? actingOf({ ...a, locomotion: 'idle', posture: 'stand' }, seconds) : null;
}
/** How they look swimming or weightless, or null on their feet. */
export function swimLook(a: WorldActorState, seconds: number): Acting | null {
  return isSwimming(a) || a.motion === 'drifting' ? actingOf({ ...a, locomotion: 'idle', posture: 'stand' }, seconds) : null;
}
const HANDLING = new Set([
  'riding',
  'driving',
  'rowing',
  'sailing',
  'steering',
  'petting',
  'petting-low',
  'gardening',
  'watering',
  'chopping',
  'sawing',
  'chainsawing',
  'hammering',
  'climbing',
  'perched',
  'fishing',
  'fishing-afloat',
]);
/** Motions the walker's own body takes on while playing, besides what they do at a station. */
export const isHandling = (a: Pick<WorldActorState, 'motion' | 'locomotion'>) => a.locomotion === 'idle' && !!a.motion && HANDLING.has(a.motion);
export const isAloft = (a: Pick<WorldActorState, 'motion'>) => a.motion === 'flying' || a.motion === 'gliding' || a.motion === 'jumping';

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
  if (/^one of the lost$/i.test(trimmed)) return 'one of the lost';
  if (known) return trimmed.split(/\s+/)[0] || trimmed;
  // "a big bearded man polishing glasses" is a "bearded man".
  const stripped = trimmed.replace(/^(a|an|the)\s+/i, '').split(/\s+(?:with|in|on|who|from|buried|\w+ing)\s+/i)[0] ?? trimmed;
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
  actor: Pick<WorldActorState, 'id' | 'name' | 'kind' | 'wearMode' | 'motion'>,
  overrideWearMode: string | undefined,
  adultAllowed: boolean,
  privacy?: EffectivePrivacyWear,
): RigPalette {
  const realChar = game?.world.characters[actor.id];
  if (game && realChar) {
    const rawWear = privacy ? privacy.dressState : actor.kind === 'player' ? (overrideWearMode ?? actor.wearMode) : actor.wearMode;
    const safeDress = safeWorldDressState(rawWear, realChar.age, adultAllowed);
    const pal = characterRigPaletteOf(game, realChar.id, 'casual', { dressState: safeDress });
    const wetVal = privacy?.wet !== undefined ? Math.max(pal.wet ?? 0, privacy.wet) : isSwimming(actor) ? 1 : pal.wet;
    return {
      ...pal,
      displayName: actor.name || pal.displayName,
      dressState: safeDress,
      age: realChar.age,
      ...(privacy?.barefoot ? { shoeLayer: 'removed', shoeStyle: 'barefoot' } : {}),
      ...(privacy?.bedAttire === 'pajamas' ? { topStyle: 'pajamas', bottomStyle: 'pajama-pants', top: '#4f6d9a', bottom: '#3f5a82' } : {}),
      ...(privacy?.forceSwimsuit
        ? {
            underwearTop: pal.underwearTop && pal.underwearTop !== 'none' ? pal.underwearTop : 'swim-top',
            underwearBottom: pal.underwearBottom ?? 'one-piece',
            underwearColor: pal.skin,
          }
        : {}),
      ...(wetVal !== undefined ? { wet: wetVal } : {}),
    };
  }

  // Deterministic fallback for synthetic AI companions / remote peers not in game.world.characters
  const baseSpec = game ? visualSpecFromCharacter(game.player) : {};
  const sw = SYNTHETIC_SWATCHES[hashString(actor.id) % SYNTHETIC_SWATCHES.length]!;
  const safeDress = safeWorldDressState(privacy ? privacy.dressState : actor.wearMode, ADULT_AGE, adultAllowed);
  const pal = rigPaletteFromVisualSpec({
    ...baseSpec,
    speciesModel: 'human',
    skin: sw.skin,
    hairColor: sw.hair,
    hairStyle: sw.hairStyle,
  });
  const made = {
    ...pal,
    actorId: actor.id,
    displayName: actor.name,
    age: ADULT_AGE,
    dressState: safeDress,
    top: sw.top,
    bottom: sw.bottom,
    ...(privacy?.barefoot ? { shoeLayer: 'removed', shoeStyle: 'barefoot' } : {}),
    ...(privacy?.forceSwimsuit ? { underwearColor: pal.skin } : {}),
    ...(privacy?.wet !== undefined ? { wet: Math.max(pal.wet ?? 0, privacy.wet) } : {}),
  };
  if (game && isCrew(actor.id)) dressStranger(game, made, actor.id);
  return made;
}

/** What everybody wears and looks like, worked out again only once something in the game has changed. */
export class WorldPalettes {
  private readonly made = new Map<string, { game: unknown; version: number; key: string; pal: RigPalette }>();

  constructor(private readonly finish: (pal: RigPalette) => RigPalette = (pal) => pal) {}

  of(
    game: Game | null | undefined,
    version: number,
    actor: Pick<WorldActorState, 'id' | 'name' | 'kind' | 'wearMode' | 'motion'>,
    overrideWearMode: string | undefined,
    adultAllowed: boolean,
  ): RigPalette {
    const key = `${actor.name}|${actor.kind}|${actor.wearMode ?? ''}|${overrideWearMode ?? ''}|${adultAllowed}|${isSwimming(actor)}`;
    const was = this.made.get(actor.id);
    if (was && was.game === game && was.version === version && was.key === key) return was.pal;
    const pal = this.finish(resolveActorPaletteForWorld(game, actor, overrideWearMode, adultAllowed));
    if (this.made.size >= 64) this.made.clear();
    this.made.set(actor.id, { game, version, key, pal });
    return pal;
  }
}

/**
 * Pure gate determining whether an open-world 3D actor may use the clothed rig fast path
 * (skipping hidden internal organs, torso surface-region subdivision/morphs, soft-tissue springs,
 * skin contacts, and idle fluid/physiology simulation).
 * Always returns `false` for non-clothed/underwear/lingerie/swimwear/topless/bottomless/exposed/nude/skeletal/gel
 * palettes or whenever organ inspection is requested. Look Studio never enables this flag.
 */
export function isWorldClothedFastPath(pal: RigPalette, _adultAllowed = false): boolean {
  if (pal.dressState && pal.dressState !== 'clothed') return false;
  if (pal.topStyle === 'none' || pal.bottomStyle === 'none') return false;
  const exposedWear = /underwear|lingerie|swim|bikini|topless|bottomless|nude|naked|basewear|uncensored/i;
  if (pal.topStyle && exposedWear.test(pal.topStyle)) return false;
  if (pal.bottomStyle && exposedWear.test(pal.bottomStyle)) return false;
  const raw = pal as unknown as Record<string, unknown>;
  if (raw.naked || raw.nude || raw.inspectOrgans || raw.showInternalOrgans || raw.skeletal) return false;
  if (typeof raw.anatomyLayer === 'string' && raw.anatomyLayer !== 'skin') return false;
  if (pal.surfaceMedium === 'translucent-gel') return false;
  const custom = pal.customAnatomy as Record<string, unknown> | undefined;
  if (custom && (custom.exposed || custom.nude || custom.inspectOrgans)) return false;
  return true;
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
    garbKey(pal.garb),
  ].join('|');
}

/**
 * Pure, deterministic snapshot projection shared by `WorldStage3D`, `WorldStage2D`,
 * and `WorldStageVN`. Never mutates `game` state.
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
  /** How the player is holding themselves in something hands-on. */
  playerPose?: SkeletonPose | null;
  /** Drives what people are doing with their hands. */
  elapsedSeconds?: number;
  /** Looks kept from the last picture (finished with `asWorn`), good for as long as the game's version is the same. */
  palettes?: { kept: WorldPalettes; version: number };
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
    playerPose = null,
    elapsedSeconds = 0,
    palettes,
  } = params;

  const place = game.world.places[game.player.location];
  const roomsList = place ? roomsOfPlace(place) : [zone.room];
  const templateKind = resolveRoomTemplateKind(place, zone.room);
  const roomTheme = zone.plan?.theme ?? resolveRoomThemePalette(place, zone.room);
  const minute = minuteOfDay(game.world.time);
  const weather = weatherOver(game.world) as { id?: string } | undefined;
  const sky = skyOver(game.world);
  const daylight01 = zone.plan?.theme.dark ? 0.18 : daylightOver(game.world);
  const renderStyle = resolveRenderStyleFromRender(artStyle.render);
  const cadencePolicy = resolveEffectiveCadencePolicy(renderStyle.motion, cadenceOverride);

  const w = Math.max(1, zone.space.width);
  const d = Math.max(1, zone.space.depth);
  const allRaw: WorldActorState[] = [playerActor, ...secondaryActors];
  const baseActors: WorldStageActor[] = allRaw.map((a) => {
    const isPlayer = a.kind === 'player';
    const realChar = game.world.characters[a.id];
    const known = isPlayer || a.kind === 'companion' || a.kind === 'peer' || !!game.rel(game.player.id, a.id).flags.knowsName;
    const wear = isPlayer ? wearMode : undefined;
    const palette = palettes
      ? palettes.kept.of(game, palettes.version, a, wear, adultAllowed)
      : asWorn(resolveActorPaletteForWorld(game, a, wear, adultAllowed));
    const vit = actorVitalityFromGame(game, realChar?.id);
    const fight = a.stance && { body: fightBody(a.stance), stance: a.stance };
    const act: Acting | null = fight
      ? { bodyLoop: 'pose-static', pose: fight.body.pose }
      : isPlayer && playerPose
        ? { bodyLoop: 'pose-static', pose: playerPose }
        : actingOf(a, elapsedSeconds);
    const spotMatch = a.spotId ? zone.spots.find((s) => s.spot.id === a.spotId)?.spot : undefined;
    return {
      id: a.id,
      name: a.name,
      shortName: isPlayer ? 'You' : shortActorLabel(isLost(realChar) ? foeName(game, a.id) : a.name, known),
      kind: a.kind,
      isPlayer,
      known,
      x: a.x,
      y: a.y,
      z: a.z,
      floorY: a.floorY ?? a.y,
      ...(hasTool(a.motion) && a.locomotion === 'idle' ? { motion: a.motion } : {}),
      ...(a.water !== undefined || a.motion === 'drifting' ? { water: a.water, motion: a.motion, pitchRad: a.pitchRad } : {}),
      yawRad: a.yawRad,
      facing: yawToSideFacing(a.yawRad),
      facingDir: yawToCardinal(a.yawRad),
      posture: a.posture,
      locomotion: a.locomotion,
      bodyLoop: act?.bodyLoop ?? postureToBodyLoop(a.posture, a.locomotion),
      poseId: postureToPoseId(a.posture, a.locomotion),
      held: !!act?.pose,
      pose: act?.pose ?? postureToSkeletonPose(a.posture, a.locomotion),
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
      ...(a.rides ? { rides: a.rides } : {}),
      ...(a.doing ? { doing: a.doing } : {}),
      ...(a.physicalHeightM !== undefined ? { physicalHeightM: a.physicalHeightM } : {}),
      ...(a.ducking ? { ducking: true } : {}),
      ...(fight ? { fight } : {}),
      ...(a.hands ? { hands: a.hands } : {}),
      ...(a.motion === 'fallen' ? { fallen: true } : {}),
      ...(a.limp ? { limp: a.limp } : {}),
      ...(a.sway ? { sway: a.sway } : {}),
      ...(a.motion === 'adrift' && a.locomotion === 'idle' ? { adrift: true } : {}),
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
    stations: [...stations],
    actors,
    activeSpeakerId: npcPresent?.id ?? null,
    renderStyle,
    cadencePolicy,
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
