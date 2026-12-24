// Modular 14-Zone Anatomical & Systemic Body Conditioning Registry,
// Localized Recovery (Fresh / Worked / Sore), Rolling Weekly Volume (Sets/Week),
// Everyday Gameplay Perks & Physique Descriptors.
// 100% deterministic, event-sourced, replay-safe, and setting-free.
// Any mod can register additional zones via `registerBodyZone(api, def)`.

import { MINUTES_PER_DAY, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { activeBodySchemaOf, mapTagsToSchemaZones, type BodySchemaDef } from './body-schemas';
import { biologyProfileOf, applySyntheticTrainingProgress } from './biology-profiles';
import {
  BODY_REGION_LABELS,
  BODY_ZONE_BY_ID,
  BODY_ZONE_LIST,
  type BodyRegion,
  type BodyViewSide,
  type BodyZoneDef,
  type BodyZoneId,
  type BodyZoneMeta,
  type BuiltinBodyZoneId,
  type WeeklyVolumeStatus,
  type ZoneRecoveryState,
  type ZoneTierLabel,
} from './body-zones-data';

export {
  BODY_REGION_LABELS,
  BODY_ZONE_BY_ID,
  BODY_ZONE_LIST,
  type BodyRegion,
  type BodyViewSide,
  type BodyZoneDef,
  type BodyZoneId,
  type BodyZoneMeta,
  type BuiltinBodyZoneId,
  type WeeklyVolumeStatus,
  type ZoneRecoveryState,
  type ZoneTierLabel,
};

const REGISTRY_ID = 'body-zones';

export interface BodyZoneState {
  level: number; // 0..100, never decays
  fatigue: number; // 0..100 (<35 fresh, 35..69 worked, >=70 sore)
  sessions: number;
  weeklySets: number; // working sets accumulated in the current 7-day window
  weekBucket: number; // Math.floor(day / 7)
}

export type BodyConditioningMap = Record<string, BodyZoneState>;

export interface BodyZoneReport {
  meta: BodyZoneDef;
  level: number;
  fatigue: number;
  sessions: number;
  weeklySets: number;
  volumeStatus: WeeklyVolumeStatus;
  tier: ZoneTierLabel;
  recovery: ZoneRecoveryState;
  activePerkText: string;
  descriptor: string | null;
  injury?: {
    defId: Id;
    label: string;
    severity: 1 | 2 | 3;
    healProgress: number;
  };
}

export interface BodyConditioningPerks {
  /** Multiplier applied to walking/cycling minutes (0.80..1.0). */
  travelSpeedMult: number;
  /** Multiplier applied to walking/cycling energy drain (0.80..1.0). */
  travelEnergyMult: number;
  /** Extra kg added to comfortable carry thresholds (0..4.5). */
  carryBonusKg: number;
  /** Multiplier applied to fall sprain probability (0.55..1.0). */
  sprainRiskMult: number;
  /** Multiplier applied to strength/striking workout XP (1.0..1.15). */
  upperOutputMult: number;
  /** Gentle hourly daytime energy buffer from Cardio conditioning (0..0.9). */
  energyBufferPerHour: number;
  /** Multiplier applied to soreness/fatigue recovery speed (1.0..1.45). */
  recoverySpeedMult: number;
  /** Short active perk highlights for UI cards. */
  highlights: string[];
}

const DEFAULT_PERKS: BodyConditioningPerks = {
  travelSpeedMult: 1,
  travelEnergyMult: 1,
  carryBonusKg: 0,
  sprainRiskMult: 1,
  upperOutputMult: 1,
  energyBufferPerHour: 0,
  recoverySpeedMult: 1,
  highlights: [],
};

function clamp(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));
}

function currentWeekBucket(game: Game): number {
  return Math.floor(game.world.time / (MINUTES_PER_DAY * 7));
}

/** Modular registration helper for built-in and third-party anatomical/systemic body zones. */
export function registerBodyZone(api: ModApi, def: BodyZoneDef): void {
  api.registry<BodyZoneDef>(REGISTRY_ID).add(def);
}

/** Return all registered body zones (built-in 14 + any modded zones). */
export function bodyZonesRegistry(game: Game): BodyZoneDef[] {
  const reg = game.content.customRegistry<BodyZoneDef>(REGISTRY_ID)?.all() ?? [];
  return reg.length ? reg : [...BODY_ZONE_LIST];
}

export function bodyZoneDef(game: Game, id: Id): BodyZoneDef | undefined {
  return game.content.customRegistry<BodyZoneDef>(REGISTRY_ID)?.get(id) ?? BODY_ZONE_BY_ID[id];
}

function emptyZoneState(weekBucket = 0): BodyZoneState {
  return { level: 10, fatigue: 0, sessions: 0, weeklySets: 0, weekBucket };
}

export function defaultBodyConditioning(zones: readonly BodyZoneDef[] = BODY_ZONE_LIST, weekBucket = 0): BodyConditioningMap {
  const out: BodyConditioningMap = {};
  for (const z of zones) out[z.id] = emptyZoneState(weekBucket);
  return out;
}

// Legacy 6-zone save migration map so older saves seamlessly upgrade to the 14 anatomical zones
const LEGACY_ZONE_EXPANSION: Record<string, readonly BuiltinBodyZoneId[]> = {
  'upper-push': ['chest', 'shoulders', 'triceps'],
  'upper-pull': ['upper-back', 'biceps', 'forearms'],
  core: ['abs', 'lower-back'],
  legs: ['glutes', 'quads', 'hamstrings', 'calves'],
};

/** Return all zones for `who`'s active body schema (Human 14-zone by default, plus any extra modded body-zones). */
export function bodyZonesForCharacter(game: Game, who: Id): BodyZoneDef[] {
  const schema = activeBodySchemaOf(game, who);
  if (schema.id !== 'human') return [...schema.zones];
  const reg = bodyZonesRegistry(game);
  const seen = new Set(schema.zones.map((z) => z.id));
  const extra = reg.filter((z) => !seen.has(z.id));
  return [...schema.zones, ...extra];
}

export function bodyConditioningOf(game: Game, who: Id): BodyConditioningMap {
  const zones = bodyZonesForCharacter(game, who);
  const wb = currentWeekBucket(game);
  const base = defaultBodyConditioning(zones, wb);
  const raw = game.char(who)?.flags.bodyConditioning as Record<string, Partial<BodyZoneState>> | undefined;
  if (!raw || typeof raw !== 'object') return base;

  // Migrate any legacy grouped keys first (overridden below if granular keys already exist)
  for (const [legacyKey, targets] of Object.entries(LEGACY_ZONE_EXPANSION)) {
    const leg = raw[legacyKey];
    if (!leg) continue;
    for (const tid of targets) {
      if (!raw[tid] && base[tid]) {
        base[tid] = {
          level: clamp(typeof leg.level === 'number' ? leg.level : 10),
          fatigue: clamp(typeof leg.fatigue === 'number' ? leg.fatigue : 0),
          sessions: typeof leg.sessions === 'number' ? leg.sessions : 0,
          weeklySets: 0,
          weekBucket: wb,
        };
      }
    }
  }

  for (const z of zones) {
    const r = raw[z.id];
    if (!r) continue;
    const sameWeek = (r.weekBucket ?? wb) === wb;
    base[z.id] = {
      level: clamp(typeof r.level === 'number' ? r.level : 10),
      fatigue: clamp(typeof r.fatigue === 'number' ? r.fatigue : 0),
      sessions: typeof r.sessions === 'number' ? r.sessions : 0,
      weeklySets: sameWeek && typeof r.weeklySets === 'number' ? Math.max(0, Math.round(r.weeklySets * 10) / 10) : 0,
      weekBucket: wb,
    };
  }
  return base;
}

export function zoneTierOf(level: number): ZoneTierLabel {
  if (level >= 85) return 'Peak';
  if (level >= 60) return 'Athletic';
  if (level >= 35) return 'Toned';
  if (level >= 15) return 'Active';
  return 'Untrained';
}

export function zoneRecoveryOf(fatigue: number): ZoneRecoveryState {
  if (fatigue >= 70) return 'sore';
  if (fatigue >= 35) return 'worked';
  return 'fresh';
}

export function weeklyVolumeStatusOf(sets: number, optimal: readonly [number, number]): WeeklyVolumeStatus {
  if (sets > optimal[1]) return 'high';
  if (sets >= optimal[0]) return 'optimal';
  return 'low';
}

export function zoneDescriptorOf(def: BodyZoneDef, level: number): string | null {
  if (level >= 85) return def.descriptors[2];
  if (level >= 60) return def.descriptors[1];
  if (level >= 30) return def.descriptors[0];
  return null;
}

/** Map legacy or granular `muscleGroups` tags to primary and secondary BodyZoneIds. */
export function zonesForMuscleGroups(muscleGroups: readonly string[]): { primary: BodyZoneId[]; secondary: BodyZoneId[] } {
  const primary = new Set<BodyZoneId>();
  const secondary = new Set<BodyZoneId>();
  for (const raw of muscleGroups) {
    const m = raw.toLowerCase();
    if (m in BODY_ZONE_BY_ID) {
      primary.add(m as BodyZoneId);
      continue;
    }
    if (m === 'back' || m === 'lats') {
      primary.add('upper-back');
      secondary.add('lower-back');
    } else if (m === 'arms') {
      primary.add('biceps');
      primary.add('triceps');
      secondary.add('forearms');
    } else if (m === 'grip') {
      primary.add('forearms');
    } else if (m === 'core' || m === 'obliques') {
      primary.add('abs');
      secondary.add('lower-back');
    } else if (m === 'legs') {
      primary.add('quads');
      primary.add('glutes');
      secondary.add('hamstrings');
      secondary.add('calves');
    } else if (m === 'striking') {
      primary.add('shoulders');
      primary.add('triceps');
      secondary.add('chest');
      secondary.add('abs');
      secondary.add('cardio');
    } else if (m === 'grappling') {
      primary.add('upper-back');
      primary.add('forearms');
      primary.add('abs');
      secondary.add('lower-back');
      secondary.add('glutes');
    }
  }
  for (const p of primary) secondary.delete(p);
  if (primary.size === 0) primary.add('cardio');
  return { primary: [...primary], secondary: [...secondary] };
}

export function bodyConditioningPerks(game: Game, who: Id): BodyConditioningPerks {
  const schema: BodySchemaDef = activeBodySchemaOf(game, who);
  const hasTrained = !!game.char(who)?.flags.bodyConditioning;
  if (!hasTrained && !schema.innatePerks) return DEFAULT_PERKS;
  const map = bodyConditioningOf(game, who);
  const avgRegion = (region: string) => {
    const list = schema.zones.filter((z) => z.region === region);
    if (!list.length) return 0;
    const sum = list.reduce((s, z) => s + Math.max(0, Math.min(1, ((map[z.id]?.level ?? 10) - 10) / 90)), 0);
    return sum / list.length;
  };
  const f = (id: string) => Math.max(0, Math.min(1, ((map[id]?.level ?? 10) - 10) / 90));

  const legsF =
    schema.id === 'human'
      ? f('quads') * 0.45 + f('glutes') * 0.3 + f('calves') * 0.15 + f('hamstrings') * 0.1
      : Math.min(1, avgRegion('lower') + (map.wings ? f('wings') * 0.25 : 0));
  const carryF = schema.id === 'human' ? f('upper-back') * 0.45 + f('forearms') * 0.35 + f('biceps') * 0.2 : Math.min(1, avgRegion('upper'));
  const coreF =
    schema.id === 'human'
      ? f('abs') * 0.45 + f('lower-back') * 0.35 + f('hamstrings') * 0.2
      : Math.min(1, avgRegion('core') + (map.tail ? f('tail') * 0.2 : 0));
  const pushF = schema.id === 'human' ? f('chest') * 0.45 + f('shoulders') * 0.3 + f('triceps') * 0.25 : Math.min(1, avgRegion('upper'));
  const cardioF = map.cardio ? f('cardio') : map['power-core'] ? f('power-core') : avgRegion('systemic');
  const mobF = map.mobility ? f('mobility') : map['thermal-cooling'] ? f('thermal-cooling') : avgRegion('systemic');

  const innate = schema.innatePerks;
  const travelSpeedMult = Math.max(0.72, Math.round((1 - legsF * 0.2 - (innate?.travelSpeedBonus ?? 0)) * 100) / 100);
  const travelEnergyMult = Math.max(0.72, Math.round((1 - legsF * 0.2 - (innate?.travelSpeedBonus ?? 0) * 0.5) * 100) / 100);
  const carryBonusKg = Math.round((carryF * 4.5 + (innate?.carryBonusKg ?? 0)) * 10) / 10;
  const sprainRiskMult = Math.max(0.4, Math.round((1 - coreF * 0.45) * (innate?.sprainRiskMult ?? 1) * 100) / 100);
  const upperOutputMult = Math.round((1 + pushF * 0.15) * 100) / 100;
  const energyBufferPerHour = Math.round(cardioF * 0.9 * 100) / 100;
  const recoverySpeedMult = Math.round((1 + mobF * 0.45 + (innate?.recoveryBonus ?? 0)) * 100) / 100;

  const highlights: string[] = [];
  if (travelSpeedMult <= 0.97) highlights.push(`Movement: ${Math.round((1 - travelSpeedMult) * 100)}% faster walk/bike`);
  if (carryBonusKg >= 0.5) highlights.push(`Carry: +${carryBonusKg.toFixed(1)} kg comfortable load`);
  if (sprainRiskMult <= 0.94) highlights.push(`Balance: -${Math.round((1 - sprainRiskMult) * 100)}% sprain risk`);
  if (pushF >= 0.12) highlights.push(`Output: +${Math.round(pushF * 15)}% upper power`);
  if (cardioF >= 0.12) highlights.push(`${schema.id === 'cybernetic-android' ? 'Power Core' : 'Cardio'}: steadier daily stamina`);
  if (mobF >= 0.12) highlights.push(`${schema.id === 'cybernetic-android' ? 'Cooling' : 'Mobility'}: +${Math.round(mobF * 45)}% faster recovery`);

  return {
    travelSpeedMult,
    travelEnergyMult,
    carryBonusKg,
    sprainRiskMult,
    upperOutputMult,
    energyBufferPerHour,
    recoverySpeedMult,
    highlights,
  };
}

export function bodyConditioningReport(game: Game, who: Id): BodyZoneReport[] {
  const zones = bodyZonesForCharacter(game, who);
  const map = bodyConditioningOf(game, who);
  const perks = bodyConditioningPerks(game, who);
  const rawMed = game.world.characters[who]?.flags.medicalState as
    { injuries?: Record<string, { defId: Id; severity: 1 | 2 | 3; healProgress: number }> } | undefined;
  const injDefs = game.content.customRegistry<{ id: Id; label: string }>('medical-injuries')?.all() ?? [];
  const customInj = (game.world.flags.medicalCustomDefs as { injuries?: { id: Id; label: string }[] } | undefined)?.injuries ?? [];
  const injLabelById = new Map<string, string>([...injDefs, ...customInj].map((d) => [d.id, d.label]));

  return zones.map((meta) => {
    const st = map[meta.id] ?? emptyZoneState(currentWeekBucket(game));
    const rawInj = rawMed?.injuries?.[meta.id];
    const injury = rawInj
      ? {
          defId: rawInj.defId,
          label: injLabelById.get(rawInj.defId) ?? 'Localized Injury',
          severity: rawInj.severity,
          healProgress: Math.round(rawInj.healProgress),
        }
      : undefined;
    const lvl = Math.round(st.level);
    let activePerkText = meta.perkSummary;
    if (meta.id === 'quads' || meta.id === 'glutes' || meta.id === 'calves') {
      activePerkText = `${Math.round((1 - perks.travelSpeedMult) * 100)}% faster walk/bike & less travel fatigue`;
    } else if (meta.id === 'upper-back' || meta.id === 'forearms' || meta.id === 'biceps') {
      activePerkText = `+${perks.carryBonusKg.toFixed(1)} kg comfortable carry capacity`;
    } else if (meta.id === 'abs' || meta.id === 'lower-back' || meta.id === 'hamstrings') {
      activePerkText = `-${Math.round((1 - perks.sprainRiskMult) * 100)}% slip/sprain risk & steadier posture`;
    } else if (meta.id === 'chest' || meta.id === 'shoulders' || meta.id === 'triceps') {
      activePerkText = `+${Math.round((perks.upperOutputMult - 1) * 100)}% pressing & striking workout output`;
    } else if (meta.id === 'cardio') {
      activePerkText = `+${perks.energyBufferPerHour.toFixed(1)}/h daytime endurance buffer`;
    } else if (meta.id === 'mobility') {
      activePerkText = `+${Math.round((perks.recoverySpeedMult - 1) * 100)}% faster soreness & sleep recovery`;
    }

    return {
      meta,
      level: lvl,
      fatigue: Math.round(st.fatigue),
      sessions: st.sessions,
      weeklySets: Math.round(st.weeklySets * 10) / 10,
      volumeStatus: weeklyVolumeStatusOf(st.weeklySets, meta.optimalWeeklySets),
      tier: zoneTierOf(st.level),
      recovery: zoneRecoveryOf(st.fatigue),
      activePerkText,
      descriptor: zoneDescriptorOf(meta, st.level),
      ...(injury ? { injury } : {}),
    };
  });
}

export function physiqueDescriptorsOf(game: Game, who: Id, max = 3): string[] {
  const rep = bodyConditioningReport(game, who)
    .filter((z) => !!z.descriptor)
    .sort((a, b) => b.level - a.level);
  return rep.slice(0, max).map((z) => z.descriptor!);
}

export interface BodyZoneTrainResult {
  primaryZones: BodyZoneId[];
  secondaryZones: BodyZoneId[];
  soreZonesHit: BodyZoneId[];
  xpMult: number;
  freshSuggestion?: BodyZoneId;
  leveledUp: { zone: BodyZoneId; tier: ZoneTierLabel }[];
  syntheticTrainingApplied?: boolean;
}

/**
 * Apply localized anatomical body-area conditioning, rolling weekly volume (sets/week),
 * and fatigue from an exercise, discipline session, or class.
 * Gentle & motivating: working an already-sore primary muscle gives -25% XP (`xpMult = 0.75`)
 * and recommends a fresh muscle group; Mobility/Foam Rolling actively soothes all zones.
 */
export function applyBodyZoneTraining(
  game: Game,
  who: Id,
  muscleGroupsOrPrimary: readonly string[],
  opts?: {
    secondaryZones?: readonly BodyZoneId[];
    setsWorked?: number;
    intensity?: number; // ~0.4..2.5 (default 1.0)
    soothesSoreness?: boolean;
    proteinBonus?: boolean;
    cleanForm?: boolean;
  },
): BodyZoneTrainResult {
  const schema = activeBodySchemaOf(game, who);
  const zones = bodyZonesForCharacter(game, who);
  const validIds = new Set(zones.map((z) => z.id));
  const cur = bodyConditioningOf(game, who);
  const wb = currentWeekBucket(game);

  let primary: BodyZoneId[];
  let secondary: BodyZoneId[];
  if (schema.id !== 'human') {
    const mapped = mapTagsToSchemaZones(schema, [...muscleGroupsOrPrimary, ...(opts?.secondaryZones ?? [])]);
    primary = mapped.primary.filter((id) => validIds.has(id));
    secondary = mapped.secondary.filter((id) => validIds.has(id));
  } else if (opts?.secondaryZones !== undefined) {
    primary = muscleGroupsOrPrimary.filter((id): id is BodyZoneId => validIds.has(id));
    secondary = opts.secondaryZones.filter((id) => validIds.has(id) && !primary.includes(id));
    if (!primary.length) primary = zonesForMuscleGroups(muscleGroupsOrPrimary).primary;
  } else {
    const mapped = zonesForMuscleGroups(muscleGroupsOrPrimary);
    primary = mapped.primary.filter((id) => validIds.has(id));
    secondary = mapped.secondary.filter((id) => validIds.has(id));
  }

  const intensity = Math.max(0.35, Math.min(2.5, opts?.intensity ?? 1));
  const soothes = !!opts?.soothesSoreness;
  const bioProfile = biologyProfileOf(game, who);
  if (!bioProfile.hasOrganicMuscleGrowth && !bioProfile.canSimulateMyomerHypertrophy) {
    const focus = soothes ? 'firmware' : primary.includes('core') || primary.includes('forearms') ? 'servo' : 'balanced';
    const synth = applySyntheticTrainingProgress(game, who, intensity, focus);
    game.narrate(
      `Calibration updated (Servo ${synth.servoCalibration.toFixed(1)}, Firmware ${synth.firmwareOptimization.toFixed(1)}, Slots ${synth.modularUpgradeSlots}).`,
      'good',
    );
    return {
      primaryZones: primary,
      secondaryZones: secondary,
      soreZonesHit: [],
      xpMult: 1,
      leveledUp: [],
      syntheticTrainingApplied: true,
    };
  }
  const setsWorked = Math.max(0.5, opts?.setsWorked ?? Math.max(1, Math.round(intensity * 2.5)));

  const soreZonesHit = soothes ? [] : primary.filter((z) => zoneRecoveryOf(cur[z]?.fatigue ?? 0) === 'sore');
  const xpMult = soreZonesHit.length > 0 ? 0.75 : 1;
  const gainMult = xpMult * (opts?.proteinBonus ? 1.15 : 1) * (opts?.cleanForm ? 1.15 : 1);

  const next: BodyConditioningMap = {};
  for (const z of zones) next[z.id] = { ...(cur[z.id] ?? emptyZoneState(wb)), weekBucket: wb };

  const leveledUp: { zone: BodyZoneId; tier: ZoneTierLabel }[] = [];

  for (const z of primary) {
    const st = next[z]!;
    const prevTier = zoneTierOf(st.level);
    const dim = Math.max(0.35, 1 - st.level / 145);
    st.level = clamp(st.level + 2.8 * intensity * gainMult * dim);
    st.sessions += 1;
    st.weeklySets = Math.round((st.weeklySets + setsWorked) * 10) / 10;
    if (!soothes) {
      st.fatigue = clamp(st.fatigue + 25 * intensity);
    }
    const afterTier = zoneTierOf(st.level);
    if (afterTier !== prevTier) leveledUp.push({ zone: z, tier: afterTier });
  }

  for (const z of secondary) {
    const st = next[z]!;
    const prevTier = zoneTierOf(st.level);
    const dim = Math.max(0.35, 1 - st.level / 145);
    st.level = clamp(st.level + 1.1 * intensity * gainMult * dim);
    st.weeklySets = Math.round((st.weeklySets + setsWorked * 0.5) * 10) / 10;
    if (!soothes) {
      st.fatigue = clamp(st.fatigue + 10 * intensity);
    }
    const afterTier = zoneTierOf(st.level);
    if (afterTier !== prevTier) leveledUp.push({ zone: z, tier: afterTier });
  }

  if (soothes) {
    const mobPerks = bodyConditioningPerks(game, who);
    const relief = Math.round(22 * intensity * mobPerks.recoverySpeedMult);
    for (const z of zones) {
      next[z.id]!.fatigue = clamp(next[z.id]!.fatigue - relief);
    }
  }

  game.emit('body.conditioning.update', { who, map: next as unknown as Json });

  let freshSuggestion: BodyZoneId | undefined;
  if (soreZonesHit.length > 0) {
    freshSuggestion =
      zones.find((z) => !primary.includes(z.id) && z.region !== 'systemic' && zoneRecoveryOf(next[z.id]!.fatigue) === 'fresh')?.id ?? 'mobility';
  }

  if (leveledUp.length > 0) {
    const first = leveledUp[0]!;
    const meta = bodyZoneDef(game, first.zone);
    if (meta) game.narrate(`${meta.label} conditioning reached ${first.tier}! (${meta.perkTitle})`, 'good');
  }

  return { primaryZones: primary, secondaryZones: secondary, soreZonesHit, xpMult, freshSuggestion, leveledUp };
}

/** Recover localized fatigue across all zones (hourly passive recovery or overnight sleep). */
export function recoverBodyZones(game: Game, who: Id, baseRelief: number): void {
  if (!game.char(who)?.flags.bodyConditioning) return;
  const zones = bodyZonesForCharacter(game, who);
  const cur = bodyConditioningOf(game, who);
  const anyFatigued = zones.some((z) => (cur[z.id]?.fatigue ?? 0) > 0);
  if (!anyFatigued) return;
  const perks = bodyConditioningPerks(game, who);
  const relief = Math.max(1, Math.round(baseRelief * perks.recoverySpeedMult));
  const next: BodyConditioningMap = {};
  for (const z of zones) {
    const st = cur[z.id] ?? emptyZoneState(currentWeekBucket(game));
    next[z.id] = { ...st, fatigue: clamp(st.fatigue - relief) };
  }
  game.emit('body.conditioning.update', { who, map: next as unknown as Json });
}

export interface PhysiqueState {
  baselineBodyFatPct: number;
  bodyFatPct: number;
  locked: boolean;
  lastDriftDay?: number;
}

const clampBf = (v: unknown, fallback = 22) => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(10, Math.min(40, Math.round(n * 10) / 10));
};

export function physiqueStateOf(game: Game, who: Id, fallbackBaseline?: number): PhysiqueState {
  const c = game.char(who);
  const vl = c?.flags.visualLook as { bodyFatPct?: unknown } | undefined;
  const fallback = clampBf(fallbackBaseline ?? vl?.bodyFatPct, 22);
  const raw = c?.flags.physiqueState as Partial<PhysiqueState> | undefined;
  if (!raw || typeof raw !== 'object') {
    return { baselineBodyFatPct: fallback, bodyFatPct: fallback, locked: false };
  }
  const baseline = clampBf(raw.baselineBodyFatPct, fallback);
  const lo = Math.max(10, baseline - 6);
  const hi = Math.min(40, baseline + 6);
  const bf = Math.max(lo, Math.min(hi, clampBf(raw.bodyFatPct, baseline)));
  return {
    baselineBodyFatPct: baseline,
    bodyFatPct: bf,
    locked: !!raw.locked,
    ...(typeof raw.lastDriftDay === 'number' ? { lastDriftDay: raw.lastDriftDay } : {}),
  };
}

export function setPhysiqueState(
  game: Game,
  who: Id,
  patch: Partial<Pick<PhysiqueState, 'baselineBodyFatPct' | 'bodyFatPct' | 'locked'>>,
): PhysiqueState {
  const cur = physiqueStateOf(game, who);
  const baseline = patch.baselineBodyFatPct !== undefined ? clampBf(patch.baselineBodyFatPct, cur.baselineBodyFatPct) : cur.baselineBodyFatPct;
  const lo = Math.max(10, baseline - 6);
  const hi = Math.min(40, baseline + 6);
  const rawBf = patch.bodyFatPct !== undefined ? clampBf(patch.bodyFatPct, baseline) : cur.bodyFatPct;
  const next: PhysiqueState = {
    baselineBodyFatPct: baseline,
    bodyFatPct: Math.max(lo, Math.min(hi, rawBf)),
    locked: patch.locked !== undefined ? !!patch.locked : cur.locked,
    ...(cur.lastDriftDay !== undefined ? { lastDriftDay: cur.lastDriftDay } : {}),
  };
  game.emit('body.physique.update', { who, state: next as unknown as Json });
  return next;
}

export function applyDailyPhysiqueDrift(game: Game, who: Id): PhysiqueState {
  const cur = physiqueStateOf(game, who);
  if (cur.locked) return cur;
  const day = Math.floor(game.world.time / MINUTES_PER_DAY);
  if (day <= (cur.lastDriftDay ?? 0)) return cur;

  const cond = bodyConditioningOf(game, who);
  const cardioSets = cond.cardio?.weeklySets ?? 0;
  let totalSets = 0;
  for (const st of Object.values(cond)) totalSets += st.weeklySets ?? 0;
  const nutrients = (game.char(who)?.flags.nutrients as Record<string, number> | undefined) ?? {};
  const protein = typeof nutrients.protein === 'number' ? nutrients.protein : 65;
  const hydration = typeof nutrients.hydration === 'number' ? nutrients.hydration : 70;

  let delta = 0;
  if (cardioSets >= 12) delta = -0.25;
  else if ((cardioSets >= 6 || totalSets >= 18) && protein >= 55 && hydration >= 55) delta = -0.2;
  else if (totalSets === 0 && day >= 3) delta = 0.15;

  if (delta === 0) return cur;
  const lo = Math.max(10, cur.baselineBodyFatPct - 6);
  const hi = Math.min(40, cur.baselineBodyFatPct + 6);
  const nextBf = Math.max(lo, Math.min(hi, Math.round((cur.bodyFatPct + delta) * 10) / 10));
  if (nextBf === cur.bodyFatPct) return cur;

  const next: PhysiqueState = { ...cur, bodyFatPct: nextBf, lastDriftDay: day };
  game.emit('body.physique.update', { who, state: next as unknown as Json });
  return next;
}

export function registerBodyConditioningSystem(api: ModApi): void {
  api.defineRegistry<BodyZoneDef>(REGISTRY_ID);
  for (const def of BODY_ZONE_LIST) {
    registerBodyZone(api, def);
  }

  api.event<{ who: Id; map: Json }>({
    id: 'body.conditioning.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.bodyConditioning = structuredClone(d.map);
    },
    describe: () => null,
  });

  api.event<{ who: Id; state: Json }>({
    id: 'body.physique.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.physiqueState = structuredClone(d.state);
    },
    describe: () => null,
  });

  // Gentle hourly localized soreness recovery, Cardio endurance buffer & daily body-fat drift
  api.system({
    id: 'core-life.body-conditioning-tick',
    each: 'player',
    every: 60,
    run(game) {
      const who = game.player.id;
      recoverBodyZones(game, who, 4);
      applyDailyPhysiqueDrift(game, who);
      const perks = bodyConditioningPerks(game, who);
      if (perks.energyBufferPerHour >= 0.15) {
        game.addStats(who, { 'need.energy': perks.energyBufferPerHour });
      }
    },
  });
}
