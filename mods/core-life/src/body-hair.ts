// Inclusive Body Hair Growth, Shaving, Trimming, Waxing, Laser Hair Reduction & Electrolysis Engine.
// Tracks per-zone follicle density, permanent reduction, regrowth length (mm), stubble delay (wax/laser),
// and temporary irritation, advancing continuously with the unified world clock.

import { owns } from '@lifesim/engine';
import type { Character, Game, Id, Json, ModApi, PlayerSpec } from '@lifesim/engine';
import { vitalsOf, type CycleMode } from './food-health';
import { pay } from './ledger';
import { identityAnatomyOf } from './mind-body-identity';
import { enterSpot, preferredSpotForAction, roomsOfPlace } from './rooms';

export const BASE_HAIR_ZONES = ['face', 'underarms', 'arms', 'chest', 'abdomen', 'back', 'legs'] as const;
export type BaseHairZoneId = (typeof BASE_HAIR_ZONES)[number];

export type HairVisualStage = 'smooth' | 'stubble' | 'short' | 'natural';
export type HairRemovalMethod = 'shave' | 'trim' | 'wax' | 'laser' | 'electrolysis';
export type BodyHairPreset = 'smooth-none' | 'minimal' | 'moderate' | 'natural-full' | 'heavy';

export interface HairZoneState {
  naturalDensity: number;
  permanentReduction: number;
  lengthMm: number;
  lastRemovedAt: number;
  lastRemovalMethod?: HairRemovalMethod;
  irritation: number;
  laserSessions: number;
  electrolysisProgress: number;
  stubbleDelayUntil?: number;
}

export interface BodyHairProfile {
  enabled: boolean;
  preset: BodyHairPreset;
  growthMultiplier: number;
  zones: Record<string, HairZoneState>;
}

export interface HairZoneMeta {
  id: string;
  label: string;
  maxLengthMm: number;
  mmPerDay: number;
  androgenSensitivity: number;
  defaultDensity: number;
}

export const BASE_HAIR_ZONE_META: Record<BaseHairZoneId, HairZoneMeta> = {
  face: { id: 'face', label: 'Face & Jaw', maxLengthMm: 16, mmPerDay: 0.48, androgenSensitivity: 1.35, defaultDensity: 0.35 },
  underarms: { id: 'underarms', label: 'Underarms', maxLengthMm: 18, mmPerDay: 0.42, androgenSensitivity: 0.95, defaultDensity: 0.8 },
  arms: { id: 'arms', label: 'Forearms & Arms', maxLengthMm: 12, mmPerDay: 0.32, androgenSensitivity: 0.85, defaultDensity: 0.55 },
  chest: { id: 'chest', label: 'Chest', maxLengthMm: 14, mmPerDay: 0.34, androgenSensitivity: 1.25, defaultDensity: 0.42 },
  abdomen: { id: 'abdomen', label: 'Abdomen', maxLengthMm: 13, mmPerDay: 0.33, androgenSensitivity: 1.2, defaultDensity: 0.45 },
  back: { id: 'back', label: 'Back & Shoulders', maxLengthMm: 12, mmPerDay: 0.3, androgenSensitivity: 1.2, defaultDensity: 0.28 },
  legs: { id: 'legs', label: 'Legs & Calves', maxLengthMm: 15, mmPerDay: 0.38, androgenSensitivity: 0.85, defaultDensity: 0.72 },
};

export const BODY_HAIR_PRESET_OPTIONS: { id: BodyHairPreset; label: string }[] = [
  { id: 'smooth-none', label: 'Smooth / Minimal' },
  { id: 'minimal', label: 'Light & Sparse' },
  { id: 'moderate', label: 'Balanced Natural' },
  { id: 'natural-full', label: 'Full Natural' },
  { id: 'heavy', label: 'Dense & Thick' },
];

const DEFAULT_FALLBACK_META: HairZoneMeta = {
  id: 'custom',
  label: 'Body Zone',
  maxLengthMm: 18,
  mmPerDay: 0.4,
  androgenSensitivity: 1.0,
  defaultDensity: 0.75,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function hairZoneLabel(zoneId: string): string {
  if (zoneId in BASE_HAIR_ZONE_META) return BASE_HAIR_ZONE_META[zoneId as BaseHairZoneId].label;
  return zoneId.charAt(0).toUpperCase() + zoneId.slice(1);
}

export function hairZoneMetaOf(zoneId: string): HairZoneMeta {
  return (BASE_HAIR_ZONE_META as Record<string, HairZoneMeta>)[zoneId] ?? { ...DEFAULT_FALLBACK_META, id: zoneId, label: hairZoneLabel(zoneId) };
}

function presetDensityScale(preset: BodyHairPreset): number {
  switch (preset) {
    case 'smooth-none':
      return 0.08;
    case 'minimal':
      return 0.48;
    case 'moderate':
      return 0.85;
    case 'natural-full':
      return 1.0;
    case 'heavy':
      return 1.25;
  }
}

function presetInitialFill(preset: BodyHairPreset): number {
  switch (preset) {
    case 'smooth-none':
      return 0;
    case 'minimal':
      return 0.32;
    case 'moderate':
      return 0.52;
    case 'natural-full':
      return 0.82;
    case 'heavy':
      return 0.96;
  }
}

export function makeDefaultHairZone(zoneId: string, preset: BodyHairPreset = 'moderate', baseDensity?: number): HairZoneState {
  const meta = hairZoneMetaOf(zoneId);
  const density = clamp01((baseDensity ?? meta.defaultDensity) * presetDensityScale(preset));
  const fill = presetInitialFill(preset);
  return {
    naturalDensity: round3(density),
    permanentReduction: preset === 'smooth-none' ? 1 : 0,
    lengthMm: round3(preset === 'smooth-none' ? 0 : meta.maxLengthMm * fill * Math.max(0.25, density)),
    lastRemovedAt: 0,
    irritation: 0,
    laserSessions: 0,
    electrolysisProgress: preset === 'smooth-none' ? 1 : 0,
  };
}

function asPreset(v: unknown, fallback: BodyHairPreset): BodyHairPreset {
  return v === 'smooth-none' || v === 'minimal' || v === 'moderate' || v === 'natural-full' || v === 'heavy' ? v : fallback;
}

export function defaultBodyHairProfile(spec?: {
  bodyFrame?: string;
  facialHair?: string;
  bodyHairPreset?: string;
  bodyHairEnabled?: boolean;
}): BodyHairProfile {
  const enabled = spec?.bodyHairEnabled ?? true;
  const preset: BodyHairPreset = asPreset(spec?.bodyHairPreset, enabled ? 'moderate' : 'smooth-none');
  const frame = spec?.bodyFrame ?? 'androgynous';
  const facial = spec?.facialHair ?? (frame === 'masculine' ? 'light' : 'none');

  const zones: Record<string, HairZoneState> = {};
  for (const zoneId of BASE_HAIR_ZONES) {
    let base = BASE_HAIR_ZONE_META[zoneId].defaultDensity;
    if (frame === 'masculine') {
      if (zoneId === 'face') base = facial === 'full' ? 0.92 : facial === 'light' ? 0.62 : 0.4;
      else if (zoneId === 'chest' || zoneId === 'abdomen' || zoneId === 'back') base = Math.min(1, base + 0.32);
      else if (zoneId === 'arms' || zoneId === 'legs') base = Math.min(1, base + 0.2);
    } else if (frame === 'feminine') {
      if (zoneId === 'face') base = facial === 'full' ? 0.72 : facial === 'light' ? 0.25 : 0.08;
      else if (zoneId === 'chest' || zoneId === 'back') base = base * 0.28;
      else if (zoneId === 'abdomen') base = base * 0.45;
    } else {
      if (zoneId === 'face') base = facial === 'full' ? 0.8 : facial === 'light' ? 0.38 : 0.16;
    }
    const st = makeDefaultHairZone(zoneId, preset, base);
    if (zoneId === 'face') {
      if (facial === 'full') st.lengthMm = Math.max(st.lengthMm, 8.5);
      else if (facial === 'light') st.lengthMm = Math.max(0.9, Math.min(st.lengthMm, 1.5));
      else if (enabled && st.naturalDensity < 0.2) st.lengthMm = 0;
    }
    zones[zoneId] = st;
  }

  return {
    enabled,
    preset,
    growthMultiplier: enabled ? 1.0 : 0,
    zones,
  };
}

export function ensureHairZone(profile: BodyHairProfile, zoneId: string, naturalDensity = 0.75): HairZoneState {
  if (!profile.zones[zoneId]) {
    profile.zones[zoneId] = makeDefaultHairZone(zoneId, profile.preset, naturalDensity);
  }
  return profile.zones[zoneId]!;
}

export function effectiveHairDensity(zone: HairZoneState | undefined): number {
  if (!zone) return 0;
  return clamp01(zone.naturalDensity * (1 - clamp01(zone.permanentReduction)));
}

export function hairVisualStage(zone: HairZoneState | undefined): HairVisualStage {
  if (!zone) return 'smooth';
  const eff = effectiveHairDensity(zone);
  if (eff <= 0.02 || zone.lengthMm < 0.35) return 'smooth';
  if (zone.lengthMm < 2.0) return 'stubble';
  if (zone.lengthMm < 6.0) return 'short';
  return 'natural';
}

function normalizeBodyHairProfile(
  raw: unknown,
  spec?: { bodyFrame?: string; facialHair?: string; bodyHairPreset?: string; bodyHairEnabled?: boolean },
): BodyHairProfile {
  const base = defaultBodyHairProfile(spec);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<BodyHairProfile>;
  const zones: Record<string, HairZoneState> = { ...base.zones };
  if (r.zones && typeof r.zones === 'object' && !Array.isArray(r.zones)) {
    for (const [k, val] of Object.entries(r.zones)) {
      if (!val || typeof val !== 'object') continue;
      zones[k] = {
        naturalDensity: clamp01(Number(val.naturalDensity ?? zones[k]?.naturalDensity ?? 0.6)),
        permanentReduction: clamp01(Number(val.permanentReduction ?? 0)),
        lengthMm: Math.max(0, Math.min(18, Number(val.lengthMm ?? 0))),
        lastRemovedAt: Number(val.lastRemovedAt ?? 0),
        ...(val.lastRemovalMethod ? { lastRemovalMethod: val.lastRemovalMethod } : {}),
        irritation: clamp01(Number(val.irritation ?? 0)),
        laserSessions: Math.max(0, Math.round(Number(val.laserSessions ?? 0))),
        electrolysisProgress: clamp01(Number(val.electrolysisProgress ?? 0)),
        ...(val.stubbleDelayUntil !== undefined ? { stubbleDelayUntil: Number(val.stubbleDelayUntil) } : {}),
      };
    }
  }
  return {
    enabled: r.enabled !== false,
    preset: (r.preset as BodyHairPreset) || base.preset,
    growthMultiplier: Number.isFinite(Number(r.growthMultiplier)) ? Math.max(0, Math.min(3, Number(r.growthMultiplier))) : base.growthMultiplier,
    zones,
  };
}

export function bodyHairOf(game: Game, who: Id): BodyHairProfile {
  const c = game.world.characters[who];
  const id = c ? identityAnatomyOf(game, who) : null;
  const spec = { bodyFrame: id?.bodyFrame, facialHair: id?.facialHair };
  return normalizeBodyHairProfile(c?.flags?.bodyHair, spec);
}

export function setBodyHairProfile(game: Game, who: Id, profile: BodyHairProfile): BodyHairProfile {
  const next = normalizeBodyHairProfile(profile);
  game.emit('body.hair.update', { who, profile: next as unknown as Json });
  return next;
}

export function setBodyHairPreset(game: Game, who: Id, preset: BodyHairPreset): BodyHairProfile {
  const id = identityAnatomyOf(game, who);
  const current = bodyHairOf(game, who);
  const nextBase = defaultBodyHairProfile({
    bodyFrame: id.bodyFrame,
    facialHair: id.facialHair,
    bodyHairPreset: preset,
    bodyHairEnabled: preset !== 'smooth-none' ? current.enabled : current.enabled,
  });
  for (const [k, z] of Object.entries(current.zones)) {
    if (!nextBase.zones[k]) {
      nextBase.zones[k] = makeDefaultHairZone(k, preset, z.naturalDensity);
    }
  }
  return setBodyHairProfile(game, who, { ...nextBase, enabled: current.enabled, preset });
}

export function setBodyHairEnabled(game: Game, who: Id, enabled: boolean): BodyHairProfile {
  const cur = bodyHairOf(game, who);
  const next: BodyHairProfile = {
    ...cur,
    enabled,
    growthMultiplier: enabled ? Math.max(0.5, cur.growthMultiplier || 1) : 0,
    zones: enabled ? cur.zones : Object.fromEntries(Object.entries(cur.zones).map(([k, z]) => [k, { ...z, lengthMm: 0, irritation: 0 }])),
  };
  return setBodyHairProfile(game, who, next);
}

function hrtFactorForZone(zoneId: string, cycleMode: CycleMode | undefined): number {
  const meta = hairZoneMetaOf(zoneId);
  if (cycleMode === 'testosterone-hrt') {
    return 1 + 0.25 * meta.androgenSensitivity;
  }
  if (cycleMode === 'estrogen-hrt') {
    return zoneId === 'face' || zoneId === 'chest' || zoneId === 'abdomen' || zoneId === 'back' ? 0.55 : 0.8;
  }
  return 1.0;
}

export function stepBodyHairMinutes(
  profile: BodyHairProfile,
  minutes: number,
  nowTime: number,
  cycleMode?: CycleMode,
): { next: BodyHairProfile; changed: boolean } {
  if (!profile.enabled || minutes <= 0) {
    return { next: profile, changed: false };
  }
  const days = minutes / 1440;
  let changed = false;
  const nextZones: Record<string, HairZoneState> = {};

  for (const [zoneId, z] of Object.entries(profile.zones)) {
    const meta = hairZoneMetaOf(zoneId);
    const effDensity = effectiveHairDensity(z);
    let lengthMm = z.lengthMm;
    let irritation = z.irritation;
    let stubbleDelayUntil = z.stubbleDelayUntil;

    // Irritation settles gradually (~24 hours)
    if (irritation > 0) {
      const nextIrrit = Math.max(0, round3(irritation - days * 1.1));
      if (nextIrrit !== irritation) {
        irritation = nextIrrit;
        changed = true;
      }
    }

    if (stubbleDelayUntil !== undefined && nowTime >= stubbleDelayUntil) {
      stubbleDelayUntil = undefined;
      changed = true;
    }

    if (effDensity > 0.02 && profile.growthMultiplier > 0 && (stubbleDelayUntil === undefined || nowTime >= stubbleDelayUntil)) {
      const activeDays = stubbleDelayUntil !== undefined && nowTime > stubbleDelayUntil ? Math.max(0, (nowTime - stubbleDelayUntil) / 1440) : days;
      const hrtMult = hrtFactorForZone(zoneId, cycleMode);
      const maxLen = Math.min(
        18,
        meta.maxLengthMm * (0.45 + 0.55 * effDensity) * (cycleMode === 'estrogen-hrt' && meta.androgenSensitivity > 1 ? 0.72 : 1),
      );
      if (lengthMm < maxLen && activeDays > 0) {
        const gain = activeDays * meta.mmPerDay * profile.growthMultiplier * hrtMult * (0.65 + 0.35 * effDensity);
        const nextLen = Math.min(maxLen, round3(lengthMm + gain));
        if (nextLen !== lengthMm) {
          lengthMm = nextLen;
          changed = true;
        }
      }
    } else if (effDensity <= 0.02 && lengthMm > 0) {
      lengthMm = 0;
      changed = true;
    }

    nextZones[zoneId] = {
      ...z,
      lengthMm,
      irritation,
      ...(stubbleDelayUntil !== undefined ? { stubbleDelayUntil } : {}),
    };
  }

  return {
    next: changed ? { ...profile, zones: nextZones } : profile,
    changed,
  };
}

export function hairSkinContrastFactor(hairColorId: string | undefined, skinToneHex: string | undefined): number {
  const darkHair = new Set(['black', 'brown', 'dark-brown', 'auburn', 'chestnut', 'blue-black']);
  const mediumHair = new Set(['copper', 'ginger', 'light-brown', 'rose']);
  const lightHair = new Set(['blonde', 'platinum', 'silver', 'white', 'strawberry-blonde', 'pastel']);
  const h = (hairColorId || 'brown').toLowerCase();
  const hairPigment = darkHair.has(h) ? 1.0 : mediumHair.has(h) ? 0.72 : lightHair.has(h) ? 0.25 : 0.75;

  // Estimate skin lightness quickly from hex
  const hex = (skinToneHex || '#e8bda4').replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16) || 220;
  const g = parseInt(hex.slice(2, 4), 16) || 180;
  const b = parseInt(hex.slice(4, 6), 16) || 160;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

  if (hairPigment <= 0.3) return 0.38; // light blonde/red/grey has very low melanin contrast -> ~7% per laser session
  const skinMod = 0.72 + 0.28 * Math.min(1, lum * 1.1);
  return Math.max(0.35, Math.min(1.05, hairPigment * skinMod));
}

export function shaveHairZones(
  game: Game,
  who: Id,
  zones: readonly string[] = BASE_HAIR_ZONES,
  opts?: { rushed?: boolean },
): { profile: BodyHairProfile; irritationAdded: number } {
  const profile = bodyHairOf(game, who);
  const c = game.world.characters[who];
  const hygiene = c ? game.stat(who, 'need.hygiene') : 75;
  const irrBase = opts?.rushed ? 0.24 : hygiene < 45 ? 0.18 : 0.07;
  const nextZones = { ...profile.zones };
  let irritationAdded = 0;

  for (const zoneId of zones) {
    const z = nextZones[zoneId] ?? ensureHairZone({ ...profile, zones: nextZones }, zoneId);
    const hadHair = z.lengthMm >= 0.4;
    const irr = hadHair ? clamp01(Math.max(z.irritation, irrBase)) : z.irritation;
    irritationAdded = Math.max(irritationAdded, irr);
    nextZones[zoneId] = {
      ...z,
      lengthMm: 0,
      lastRemovedAt: game.world.time,
      lastRemovalMethod: 'shave',
      irritation: round3(irr),
      stubbleDelayUntil: undefined,
    };
  }
  const saved = setBodyHairProfile(game, who, { ...profile, zones: nextZones });
  if (c && zones.includes('face')) {
    const faceId = identityAnatomyOf(game, who);
    if (faceId.facialHair !== 'none') {
      game.emit('identity.anatomy.update', { who, profile: { ...faceId, facialHair: 'none' } as unknown as Json });
    }
  }
  return { profile: saved, irritationAdded };
}

export function trimHairZones(game: Game, who: Id, zones: readonly string[] = BASE_HAIR_ZONES, targetMm = 3.0): BodyHairProfile {
  const profile = bodyHairOf(game, who);
  const nextZones = { ...profile.zones };
  for (const zoneId of zones) {
    const z = nextZones[zoneId] ?? ensureHairZone({ ...profile, zones: nextZones }, zoneId);
    nextZones[zoneId] = {
      ...z,
      lengthMm: round3(Math.min(z.lengthMm, Math.max(0.8, targetMm))),
      lastRemovedAt: game.world.time,
      lastRemovalMethod: 'trim',
    };
  }
  return setBodyHairProfile(game, who, { ...profile, zones: nextZones });
}

export function waxHairZones(
  game: Game,
  who: Id,
  zones: readonly string[] = ['legs', 'underarms', 'chest', 'arms'],
  smoothDays = 11,
): BodyHairProfile {
  const profile = bodyHairOf(game, who);
  const nextZones = { ...profile.zones };
  for (const zoneId of zones) {
    const z = nextZones[zoneId] ?? ensureHairZone({ ...profile, zones: nextZones }, zoneId);
    nextZones[zoneId] = {
      ...z,
      lengthMm: 0,
      lastRemovedAt: game.world.time,
      lastRemovalMethod: 'wax',
      irritation: 0.2,
      stubbleDelayUntil: game.world.time + smoothDays * 1440,
    };
  }
  return setBodyHairProfile(game, who, { ...profile, zones: nextZones });
}

export const LASER_COST_PER_ZONE = 75;
export const ELECTROLYSIS_COST_PER_ZONE = 65;

export function applyLaserHairReduction(
  game: Game,
  who: Id,
  zoneId: string,
  opts?: { hairColorId?: string; skinToneHex?: string },
): { profile: BodyHairProfile; gain: number; lowContrastTip: boolean } {
  const c = game.world.characters[who];
  const hairId =
    opts?.hairColorId ??
    (c?.flags?.visualLook as Record<string, string> | undefined)?.hairColor ??
    (c?.flags?.appearance as Record<string, string> | undefined)?.hairColor;
  const skinHex = opts?.skinToneHex ?? (c?.flags?.appearance as Record<string, string> | undefined)?.skinColor;
  const contrast = hairSkinContrastFactor(hairId, skinHex);
  const gain = round3(Math.max(0.06, Math.min(0.22, 0.2 * contrast)));

  const profile = bodyHairOf(game, who);
  const nextZones = { ...profile.zones };
  const z = nextZones[zoneId] ?? ensureHairZone({ ...profile, zones: nextZones }, zoneId);
  const nextReduction = clamp01(round3(z.permanentReduction + gain));

  nextZones[zoneId] = {
    ...z,
    permanentReduction: nextReduction,
    laserSessions: z.laserSessions + 1,
    lengthMm: 0,
    lastRemovedAt: game.world.time,
    lastRemovalMethod: 'laser',
    irritation: 0.24,
    stubbleDelayUntil: game.world.time + 14 * 1440,
  };
  return {
    profile: setBodyHairProfile(game, who, { ...profile, zones: nextZones }),
    gain,
    lowContrastTip: contrast < 0.5,
  };
}

export function applyElectrolysisSession(game: Game, who: Id, zoneId: string): { profile: BodyHairProfile; complete: boolean } {
  const profile = bodyHairOf(game, who);
  const nextZones = { ...profile.zones };
  const z = nextZones[zoneId] ?? ensureHairZone({ ...profile, zones: nextZones }, zoneId);
  const nextProgress = clamp01(round3(z.electrolysisProgress + 0.34));
  const nextReduction = clamp01(Math.max(z.permanentReduction, nextProgress >= 0.99 ? 1 : nextProgress));

  nextZones[zoneId] = {
    ...z,
    electrolysisProgress: nextProgress >= 0.99 ? 1 : nextProgress,
    permanentReduction: nextReduction,
    lengthMm: nextReduction >= 1 ? 0 : z.lengthMm * (1 - 0.34),
    lastRemovedAt: game.world.time,
    lastRemovalMethod: 'electrolysis',
    irritation: 0.2,
  };
  return {
    profile: setBodyHairProfile(game, who, { ...profile, zones: nextZones }),
    complete: nextReduction >= 1,
  };
}

function zoneVariants(actor: Character, zoneIds: readonly string[], action: 'shave' | 'trim' | 'wax' | 'laser' | 'electrolysis') {
  const raw = (actor.flags?.bodyHair as unknown as BodyHairProfile | undefined)?.zones ?? {};
  const list = [...zoneIds];
  if (action === 'shave') {
    const out = [{ key: 'all', label: 'Quick Shave All Zones' }];
    for (const id of list) out.push({ key: id, label: `Shave ${hairZoneLabel(id)}` });
    return out;
  }
  return list
    .filter((id) => {
      const z = raw[id];
      if (!z) return true;
      if (action === 'laser' || action === 'electrolysis') return z.permanentReduction < 0.995;
      return z.lengthMm >= 0.25 || action === 'trim';
    })
    .map((id) => ({ key: id, label: `${hairZoneLabel(id)}` }));
}

function hasBathroomOrShower(game: Game, place: { id: Id; owner?: Id; tags: readonly string[] }): boolean {
  if (place.tags.includes('shower') && (owns(place, game.player.id) || place.tags.includes('public-shower'))) return true;
  return roomsOfPlace(place as never).some((r) => r.kind === 'bathroom' || r.kind === 'locker');
}

function isClinicOrSalon(place: { kind?: string; tags: readonly string[] }): boolean {
  return (
    place.kind === 'clinic' || place.kind === 'hospital' || place.kind === 'salon' || place.tags.includes('clinic') || place.tags.includes('salon')
  );
}

export function applyCharacterBodyHairSpec(game: Game, who: Id, spec: PlayerSpec): void {
  const id = identityAnatomyOf(game, who);
  const profile = defaultBodyHairProfile({
    ...spec,
    bodyFrame: id.bodyFrame,
    facialHair: id.facialHair,
  });
  setBodyHairProfile(game, who, profile);
}

export function registerBodyHairSystem(api: ModApi): void {
  api.event<{ who: Id; profile: Json }>({
    id: 'body.hair.update',
    noise: true,
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.bodyHair = structuredClone(d.profile);
    },
    describe: () => null,
  });

  api.event<{ updates: Record<Id, Json> }>({
    id: 'body.hair.batch',
    noise: true,
    reduce(world, d) {
      for (const [who, profile] of Object.entries(d.updates)) {
        const c = world.characters[who];
        if (c) c.flags.bodyHair = structuredClone(profile);
      }
    },
    describe: () => null,
  });

  // Hourly biological regrowth for the player (12-hourly for NPCs), batched into a single event per tick.
  api.system({
    id: 'core-life.body-hair-tick',
    every: 60,
    run(game) {
      const tickNpcs = game.world.time % 720 === 0;
      const updates: Record<Id, Json> = {};
      for (const [who, c] of Object.entries(game.world.characters)) {
        const isPlayer = !!c.isPlayer || who === game.player.id;
        if (!isPlayer && !tickNpcs) continue;
        const cur = bodyHairOf(game, who);
        if (!cur.enabled) continue;
        const cycleMode = vitalsOf(game, who).cycle.mode;
        const stepMins = isPlayer ? 60 : 720;
        const { next, changed } = stepBodyHairMinutes(cur, stepMins, game.world.time, cycleMode);
        if (changed) updates[who] = next as unknown as Json;
      }
      if (Object.keys(updates).length > 0) {
        game.emit('body.hair.batch', { updates });
      }
    },
  });

  api.action({
    id: 'core-life.shave',
    label: 'Shave',
    category: 'Grooming',
    description: 'Smooth shave at the sink or shower; fast regrowth returns as stubble within 1–2 days.',
    visible: (ctx) => hasBathroomOrShower(ctx.game, ctx.place),
    variants: (ctx) => zoneVariants(ctx.actor, BASE_HAIR_ZONES, 'shave'),
    minutes: (ctx) => (ctx.variant?.key === 'all' ? 18 : 8),
    perform(ctx) {
      const target = preferredSpotForAction(ctx.place, 'core-life.shave');
      if (target) enterSpot(ctx.game, ctx.place.id, target.room.id, target.spot.id);
      const zones = !ctx.variant || ctx.variant.key === 'all' ? BASE_HAIR_ZONES : [ctx.variant.key];
      const res = shaveHairZones(ctx.game, ctx.actor.id, zones);
      ctx.game.addStats(ctx.actor.id, { 'need.hygiene': 4 });
      ctx.game.narrate(
        `You finish a clean shave (${zones.length > 1 ? 'all zones' : hairZoneLabel(zones[0]!)}).${res.irritationAdded > 0.14 ? ' Skin feels a touch sensitive afterward.' : ''}`,
      );
    },
  });

  api.action({
    id: 'core-life.trim',
    label: 'Trim Body Hair',
    category: 'Grooming',
    description: 'Neat clipper trim (~3 mm) with zero razor irritation.',
    visible: (ctx) => hasBathroomOrShower(ctx.game, ctx.place),
    variants: (ctx) => zoneVariants(ctx.actor, BASE_HAIR_ZONES, 'trim'),
    minutes: 8,
    perform(ctx) {
      const target = preferredSpotForAction(ctx.place, 'core-life.trim');
      if (target) enterSpot(ctx.game, ctx.place.id, target.room.id, target.spot.id);
      const zone = ctx.variant?.key ?? 'face';
      trimHairZones(ctx.game, ctx.actor.id, [zone], 3.0);
      ctx.game.addStats(ctx.actor.id, { 'need.hygiene': 3 });
      ctx.game.narrate(`You neatly trim your ${hairZoneLabel(zone).toLowerCase()} hair.`);
    },
  });

  api.action({
    id: 'core-life.wax',
    label: 'Wax / Epilate',
    category: 'Grooming',
    description: 'Removes hair from the root for ~11 days of smooth skin before regrowth starts.',
    visible: (ctx) => hasBathroomOrShower(ctx.game, ctx.place) || isClinicOrSalon(ctx.place),
    variants: (ctx) => zoneVariants(ctx.actor, BASE_HAIR_ZONES, 'wax'),
    minutes: 20,
    perform(ctx) {
      const target = preferredSpotForAction(ctx.place, 'core-life.wax');
      if (target) enterSpot(ctx.game, ctx.place.id, target.room.id, target.spot.id);
      const zone = ctx.variant?.key ?? 'legs';
      waxHairZones(ctx.game, ctx.actor.id, [zone], 11);
      ctx.game.narrate(`Waxing leaves your ${hairZoneLabel(zone).toLowerCase()} smooth from the root for over a week.`);
    },
  });

  api.action({
    id: 'core-life.laser-hair',
    label: 'Laser Hair Reduction',
    category: 'Clinic & Salon',
    description: `$${LASER_COST_PER_ZONE}/session — cumulative permanent follicle thinning modulated by pigment contrast.`,
    visible: (ctx) => isClinicOrSalon(ctx.place),
    variants: (ctx) => zoneVariants(ctx.actor, BASE_HAIR_ZONES, 'laser'),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'stat.money') >= LASER_COST_PER_ZONE ? true : `Requires $${LASER_COST_PER_ZONE}.`),
    minutes: 40,
    perform(ctx) {
      const target = preferredSpotForAction(ctx.place, 'core-life.laser-hair');
      if (target) enterSpot(ctx.game, ctx.place.id, target.room.id, target.spot.id);
      const zone = ctx.variant?.key ?? 'legs';
      pay(ctx.game, ctx.actor.id, -LASER_COST_PER_ZONE, { with: 'Clinic', category: 'care', note: `Laser Hair Reduction (${hairZoneLabel(zone)})` });
      const res = applyLaserHairReduction(ctx.game, ctx.actor.id, zone);
      const pct = Math.round((res.profile.zones[zone]?.permanentReduction ?? 0) * 100);
      ctx.game.narrate(
        `Laser session complete for ${hairZoneLabel(zone)} (${pct}% cumulative reduction).${res.lowContrastTip ? ' Low pigment contrast slowed response slightly — Electrolysis works equally well on lighter hair.' : ''}`,
      );
    },
  });

  api.action({
    id: 'core-life.electrolysis',
    label: 'Electrolysis (Permanent)',
    category: 'Clinic & Salon',
    description: `$${ELECTROLYSIS_COST_PER_ZONE}/session — follicle-by-follicle permanent removal effective on every hair & skin tone.`,
    visible: (ctx) => isClinicOrSalon(ctx.place),
    variants: (ctx) => zoneVariants(ctx.actor, BASE_HAIR_ZONES, 'electrolysis'),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'stat.money') >= ELECTROLYSIS_COST_PER_ZONE ? true : `Requires $${ELECTROLYSIS_COST_PER_ZONE}.`),
    minutes: 45,
    perform(ctx) {
      const target = preferredSpotForAction(ctx.place, 'core-life.electrolysis');
      if (target) enterSpot(ctx.game, ctx.place.id, target.room.id, target.spot.id);
      const zone = ctx.variant?.key ?? 'face';
      pay(ctx.game, ctx.actor.id, -ELECTROLYSIS_COST_PER_ZONE, { with: 'Clinic', category: 'care', note: `Electrolysis (${hairZoneLabel(zone)})` });
      const res = applyElectrolysisSession(ctx.game, ctx.actor.id, zone);
      const pct = Math.round((res.profile.zones[zone]?.permanentReduction ?? 0) * 100);
      ctx.game.narrate(
        res.complete
          ? `Electrolysis complete on ${hairZoneLabel(zone)} — 100% permanent smooth finish achieved.`
          : `Electrolysis session cleared more follicles on ${hairZoneLabel(zone)} (${pct}% permanent progress).`,
      );
    },
  });
}
