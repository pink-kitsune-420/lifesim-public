// Trait-Composable Biology Profiles & Divergent Species/Synthetic Physiology (100% anatomy-neutral).
// Governs metabolic substrate, thermoregulation, muscle hypertrophy vs synthetic servo calibration,
// slime gel mass reform, and ectothermic warmth stamina curves cleanly via deterministic game events.

import { ADULT_AGE, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { adultHooksGateAllowed } from './mind-body-identity';
import { speciesCapabilitiesFor } from './species-registry';

export type BiologyPresetId =
  'biological-human' | 'synthetic-android' | 'cyborg-hybrid' | 'slime-gelatinous' | 'genetically-altered-ectotherm' | 'fantasy-monster';

export type CirculatoryFluidId =
  'biological-blood' | 'cyan-synth-coolant' | 'gold-ichor' | 'bioluminescent-mana' | 'translucent-slime-gel' | 'emerald-hemolymph' | 'black-oil';

export type ThermoregulationModeId = 'endothermic-sweat' | 'ectothermic-basking' | 'synth-vent-mist' | 'slime-gel-sheen';

export interface BiologyProfile {
  presetId: BiologyPresetId;
  hasOrganicMuscleGrowth: boolean;
  canSimulateMyomerHypertrophy: boolean;
  usesBatteryNotFood: boolean;
  hasCoolantThermals: boolean;
  reformsGelMass: boolean;
  isEctothermic: boolean;
  hasOrganicMetabolism: boolean;
  hasEndocrineCycle: boolean;
  circulatoryFluidId: CirculatoryFluidId;
  thermoregulationMode: ThermoregulationModeId;
  organOverrides: string[];
}

export interface SyntheticTrainingState {
  servoCalibration: number;
  firmwareOptimization: number;
  modularUpgradeSlots: number;
  sessions: number;
}

export interface DivergentBiologyState {
  syntheticTraining: SyntheticTrainingState;
  batteryPct: number;
  coolantThermalMarginPct: number;
  chassisIntegrityPct: number;
  gelMassPct: number;
  viscosityStabilityPct: number;
  coreIntegrityPct: number;
  thermalWarmthPct: number;
  baskingStaminaBonus: number;
}

export interface BiologyPresetSpec {
  id: BiologyPresetId;
  label: string;
  description: string;
  defaults: BiologyProfile;
}

export const BIOLOGY_PROFILE_PRESETS: Readonly<Record<BiologyPresetId, BiologyPresetSpec>> = {
  'biological-human': {
    id: 'biological-human',
    label: 'Biological Human / Anthro',
    description: 'Standard organic metabolism, muscular hypertrophy from training, endocrine cycle, and sweat thermoregulation.',
    defaults: {
      presetId: 'biological-human',
      hasOrganicMuscleGrowth: true,
      canSimulateMyomerHypertrophy: false,
      usesBatteryNotFood: false,
      hasCoolantThermals: false,
      reformsGelMass: false,
      isEctothermic: false,
      hasOrganicMetabolism: true,
      hasEndocrineCycle: true,
      circulatoryFluidId: 'biological-blood',
      thermoregulationMode: 'endothermic-sweat',
      organOverrides: [],
    },
  },
  'synthetic-android': {
    id: 'synthetic-android',
    label: 'Synthetic Android / Robot',
    description:
      'Battery power & coolant thermals. Gains Servo Calibration, Firmware Optimization, and Modular Upgrade Slots instead of organic muscle bulk unless Myomer Simulation is enabled.',
    defaults: {
      presetId: 'synthetic-android',
      hasOrganicMuscleGrowth: false,
      canSimulateMyomerHypertrophy: false,
      usesBatteryNotFood: true,
      hasCoolantThermals: true,
      reformsGelMass: false,
      isEctothermic: false,
      hasOrganicMetabolism: false,
      hasEndocrineCycle: false,
      circulatoryFluidId: 'cyan-synth-coolant',
      thermoregulationMode: 'synth-vent-mist',
      organOverrides: ['synth-fusion-core', 'radiator-lungs'],
    },
  },
  'cyborg-hybrid': {
    id: 'cyborg-hybrid',
    label: 'Cyborg Hybrid',
    description: 'Blends biological musculature and metabolism with integrated cybernetic pumps, thermal vents, and modular calibration.',
    defaults: {
      presetId: 'cyborg-hybrid',
      hasOrganicMuscleGrowth: true,
      canSimulateMyomerHypertrophy: true,
      usesBatteryNotFood: false,
      hasCoolantThermals: true,
      reformsGelMass: false,
      isEctothermic: false,
      hasOrganicMetabolism: true,
      hasEndocrineCycle: true,
      circulatoryFluidId: 'cyan-synth-coolant',
      thermoregulationMode: 'synth-vent-mist',
      organOverrides: ['cyber-pump-heart'],
    },
  },
  'slime-gelatinous': {
    id: 'slime-gelatinous',
    label: 'Slime / Gelatinous',
    description: 'Tracks Hydration/Gel Mass, Viscosity Stability, and Core Integrity while reforming mass instead of rigid muscle fibers.',
    defaults: {
      presetId: 'slime-gelatinous',
      hasOrganicMuscleGrowth: false,
      canSimulateMyomerHypertrophy: true,
      usesBatteryNotFood: false,
      hasCoolantThermals: false,
      reformsGelMass: true,
      isEctothermic: false,
      hasOrganicMetabolism: false,
      hasEndocrineCycle: false,
      circulatoryFluidId: 'translucent-slime-gel',
      thermoregulationMode: 'slime-gel-sheen',
      organOverrides: ['slime-nucleus'],
    },
  },
  'genetically-altered-ectotherm': {
    id: 'genetically-altered-ectotherm',
    label: 'Genetically Altered / Ectotherm',
    description: 'Ectothermic basking metabolism: gains stamina bonuses when warm, conserves energy at rest, and circulates hemolymph.',
    defaults: {
      presetId: 'genetically-altered-ectotherm',
      hasOrganicMuscleGrowth: true,
      canSimulateMyomerHypertrophy: false,
      usesBatteryNotFood: false,
      hasCoolantThermals: false,
      reformsGelMass: false,
      isEctothermic: true,
      hasOrganicMetabolism: true,
      hasEndocrineCycle: true,
      circulatoryFluidId: 'emerald-hemolymph',
      thermoregulationMode: 'ectothermic-basking',
      organOverrides: [],
    },
  },
  'fantasy-monster': {
    id: 'fantasy-monster',
    label: 'Fantasy / Mythic Form',
    description: 'Mana or ichor circulation paired with high-resilience organic muscle adaptation and mythic physiology.',
    defaults: {
      presetId: 'fantasy-monster',
      hasOrganicMuscleGrowth: true,
      canSimulateMyomerHypertrophy: false,
      usesBatteryNotFood: false,
      hasCoolantThermals: false,
      reformsGelMass: false,
      isEctothermic: false,
      hasOrganicMetabolism: true,
      hasEndocrineCycle: true,
      circulatoryFluidId: 'bioluminescent-mana',
      thermoregulationMode: 'endothermic-sweat',
      organOverrides: ['alchemical-stomach'],
    },
  },
};

export const BIOLOGY_PRESET_LIST: readonly BiologyPresetSpec[] = Object.values(BIOLOGY_PROFILE_PRESETS);

const clamp0100 = (n: unknown, fallback = 50): number => {
  const num = typeof n === 'number' ? n : Number(n);
  return Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num * 10) / 10)) : fallback;
};

export function defaultBiologyState(): DivergentBiologyState {
  return {
    syntheticTraining: {
      servoCalibration: 0,
      firmwareOptimization: 0,
      modularUpgradeSlots: 2,
      sessions: 0,
    },
    batteryPct: 88,
    coolantThermalMarginPct: 85,
    chassisIntegrityPct: 98,
    gelMassPct: 86,
    viscosityStabilityPct: 82,
    coreIntegrityPct: 96,
    thermalWarmthPct: 68,
    baskingStaminaBonus: 1.08,
  };
}

export function resolveBiology(species?: string, raw?: unknown): BiologyProfile {
  const saved = raw && typeof raw === 'object' ? (raw as Partial<BiologyProfile>) : {};
  const inferred = speciesCapabilitiesFor(species).defaultBiologyPreset;
  const presetId = typeof saved.presetId === 'string' && Object.hasOwn(BIOLOGY_PROFILE_PRESETS, saved.presetId) ? saved.presetId : inferred;
  const base = BIOLOGY_PROFILE_PRESETS[presetId].defaults;
  const profile = { ...base };
  for (const key of Object.keys(base) as (keyof BiologyProfile)[]) {
    if (key !== 'presetId' && typeof saved[key] === typeof base[key] && typeof base[key] !== 'object') Object.assign(profile, { [key]: saved[key] });
  }
  profile.organOverrides = Array.isArray(saved.organOverrides) ? saved.organOverrides.filter((x) => typeof x === 'string') : [...base.organOverrides];
  return profile;
}

export function biologyProfileOf(game: Game, who: Id): BiologyProfile {
  const flags = game.char(who)?.flags;
  return resolveBiology((flags?.visualLook as { speciesModel?: string })?.speciesModel, flags?.biologyProfile);
}

/** Whether they live on a charge rather than on food. What they need is counted the same way. */
export const runsOnCharge = (game: Game, who: Id): boolean => biologyProfileOf(game, who).usesBatteryNotFood;

export function setBiologyProfile(game: Game, who: Id, patch: Partial<BiologyProfile> & { applyPresetDefaults?: boolean }): BiologyProfile {
  const current = biologyProfileOf(game, who);
  const reset = typeof patch.presetId === 'string' && Object.hasOwn(BIOLOGY_PROFILE_PRESETS, patch.presetId);
  const base = reset && patch.applyPresetDefaults !== false ? BIOLOGY_PROFILE_PRESETS[patch.presetId!].defaults : current;
  const merged = resolveBiology(undefined, { ...base, ...patch, presetId: reset ? patch.presetId : current.presetId });
  game.emit('biology.profile.update', { who, profile: merged as unknown as Json });
  return merged;
}

export function divergentBiologyStateOf(game: Game, who: Id): DivergentBiologyState {
  const c = game.char(who);
  const raw = c?.flags.biologyState as Partial<DivergentBiologyState> | undefined;
  const def = defaultBiologyState();
  return {
    ...def,
    ...(raw ?? {}),
    syntheticTraining: {
      ...def.syntheticTraining,
      ...(raw?.syntheticTraining ?? {}),
    },
  };
}

export function syntheticTrainingStateOf(game: Game, who: Id): SyntheticTrainingState {
  return divergentBiologyStateOf(game, who).syntheticTraining;
}

/**
 * Advances Synthetic Android / Cyborg training calibration metrics without organic hypertrophy.
 * Every 25 points of combined Servo Calibration + Firmware Optimization unlocks an additional Modular Upgrade Slot.
 */
export function applySyntheticTrainingProgress(
  game: Game,
  who: Id,
  intensity = 1,
  focus: 'servo' | 'firmware' | 'balanced' = 'balanced',
): SyntheticTrainingState {
  const st = divergentBiologyStateOf(game, who);
  const effInt = Math.max(0.25, Math.min(2.5, intensity));
  const servoGain = (focus === 'servo' ? 3.8 : focus === 'firmware' ? 1.4 : 2.6) * effInt;
  const fwGain = (focus === 'firmware' ? 3.8 : focus === 'servo' ? 1.4 : 2.6) * effInt;
  const nextServo = clamp0100(st.syntheticTraining.servoCalibration + servoGain, 0);
  const nextFw = clamp0100(st.syntheticTraining.firmwareOptimization + fwGain, 0);
  const nextSlots = 2 + Math.floor((nextServo + nextFw) / 40);
  const nextTrain: SyntheticTrainingState = {
    servoCalibration: nextServo,
    firmwareOptimization: nextFw,
    modularUpgradeSlots: Math.max(st.syntheticTraining.modularUpgradeSlots, nextSlots),
    sessions: st.syntheticTraining.sessions + 1,
  };
  const nextState: DivergentBiologyState = {
    ...st,
    syntheticTraining: nextTrain,
    batteryPct: clamp0100(st.batteryPct - 3.5 * effInt, 85),
    coolantThermalMarginPct: clamp0100(st.coolantThermalMarginPct - 4 * effInt, 80),
  };
  game.emit('biology.state.update', { who, state: nextState as unknown as Json });
  return nextTrain;
}

export function applyDivergentBiologyStatePatch(game: Game, who: Id, patch: Partial<DivergentBiologyState>): DivergentBiologyState {
  const cur = divergentBiologyStateOf(game, who);
  const next: DivergentBiologyState = {
    ...cur,
    ...patch,
    syntheticTraining: patch.syntheticTraining ? { ...cur.syntheticTraining, ...patch.syntheticTraining } : cur.syntheticTraining,
  };
  game.emit('biology.state.update', { who, state: next as unknown as Json });
  return next;
}

export function evaluateThermoregulation(
  profile: BiologyProfile,
  ambientTempC: number,
  exertion01: number,
): { sweat01: number; staminaMult: number; thermalLoad01: number; note: string } {
  const ex = Math.max(0, Math.min(1, exertion01));
  if (profile.isEctothermic || profile.thermoregulationMode === 'ectothermic-basking') {
    const warmth01 = Math.max(0, Math.min(1, (ambientTempC - 12) / 22));
    const staminaMult = 0.72 + warmth01 * 0.56; // Sluggish when cold (<18C), boosted when warm/basking (>28C)
    return {
      sweat01: ex * 0.2 * warmth01,
      staminaMult,
      thermalLoad01: warmth01,
      note:
        warmth01 < 0.35
          ? 'Cold sluggishness — seek warmth or basking light'
          : warmth01 > 0.72
            ? 'Basking peak — elevated agility & stamina'
            : 'Comfortable ectothermic warmth',
    };
  }
  if (profile.hasCoolantThermals || profile.thermoregulationMode === 'synth-vent-mist') {
    const heat = Math.max(0, Math.min(1, ((ambientTempC - 18) / 30) * 0.4 + ex * 0.68));
    return {
      sweat01: heat,
      staminaMult: heat > 0.82 ? 0.84 : 1.05,
      thermalLoad01: heat,
      note: heat > 0.7 ? 'Active coolant mist venting' : 'Coolant thermal margin nominal',
    };
  }
  if (profile.reformsGelMass || profile.thermoregulationMode === 'slime-gel-sheen') {
    return {
      sweat01: Math.max(0.55, 0.55 + ex * 0.35),
      staminaMult: ambientTempC > 34 ? 0.88 : 1.04,
      thermalLoad01: ex * 0.6,
      note: 'Protective surface gel sheen stable',
    };
  }
  const heat01 = Math.max(0, Math.min(1, ((ambientTempC - 20) / 22) * 0.5 + ex * 0.65));
  return {
    sweat01: heat01,
    staminaMult: heat01 > 0.85 ? 0.86 : 1.0,
    thermalLoad01: heat01,
    note: heat01 > 0.6 ? 'Evaporative perspiration active' : 'Core temperature balanced',
  };
}

export interface DivergentResourceMetric {
  id: string;
  label: string;
  valueText: string;
  pct: number;
}

export interface DivergentNeedHook {
  id: string;
  adultOnly?: boolean;
  metricsFor: (game: Game, who: Id, profile: BiologyProfile, state: DivergentBiologyState) => DivergentResourceMetric[];
}

const DIVERGENT_NEED_HOOKS = new Map<string, DivergentNeedHook>();

/** Register a composable divergent physiology metric hook (e.g. from species/content packs). */
export function registerDivergentNeedHook(hook: DivergentNeedHook): void {
  if (!hook?.id || typeof hook.metricsFor !== 'function') return;
  DIVERGENT_NEED_HOOKS.set(hook.id, hook);
}

export function unregisterDivergentNeedHook(id: string): boolean {
  return DIVERGENT_NEED_HOOKS.delete(id);
}

export function divergentNeedHooksOf(actorAge?: number): DivergentNeedHook[] {
  return [...DIVERGENT_NEED_HOOKS.values()].filter((hook) => {
    if (!hook.adultOnly) return true;
    if (actorAge !== undefined && actorAge < ADULT_AGE) return false;
    return adultHooksGateAllowed(actorAge ?? ADULT_AGE);
  });
}

export function divergentNeedSummaryOf(
  game: Game,
  who: Id,
): {
  profile: BiologyProfile;
  state: DivergentBiologyState;
  organicHypertrophyEnabled: boolean;
  metrics: DivergentResourceMetric[];
} {
  const profile = biologyProfileOf(game, who);
  const state = divergentBiologyStateOf(game, who);
  const organicHypertrophyEnabled = profile.hasOrganicMuscleGrowth || profile.canSimulateMyomerHypertrophy;
  const metrics: DivergentResourceMetric[] = [];
  if (profile.usesBatteryNotFood || profile.hasCoolantThermals) {
    metrics.push(
      { id: 'battery', label: 'Battery Charge', valueText: `${Math.round(state.batteryPct)}%`, pct: state.batteryPct },
      { id: 'coolant', label: 'Coolant Margin', valueText: `${Math.round(state.coolantThermalMarginPct)}%`, pct: state.coolantThermalMarginPct },
      { id: 'chassis', label: 'Chassis Integrity', valueText: `${Math.round(state.chassisIntegrityPct)}%`, pct: state.chassisIntegrityPct },
      {
        id: 'servo',
        label: 'Servo Calibration',
        valueText: `${state.syntheticTraining.servoCalibration.toFixed(1)}`,
        pct: state.syntheticTraining.servoCalibration,
      },
      {
        id: 'firmware',
        label: 'Firmware Optimization',
        valueText: `${state.syntheticTraining.firmwareOptimization.toFixed(1)}`,
        pct: state.syntheticTraining.firmwareOptimization,
      },
      {
        id: 'slots',
        label: 'Upgrade Slots',
        valueText: `${state.syntheticTraining.modularUpgradeSlots}`,
        pct: Math.min(100, state.syntheticTraining.modularUpgradeSlots * 20),
      },
    );
  }
  if (profile.reformsGelMass) {
    metrics.push(
      { id: 'gelMass', label: 'Gel Mass / Hydration', valueText: `${Math.round(state.gelMassPct)}%`, pct: state.gelMassPct },
      { id: 'viscosity', label: 'Viscosity Stability', valueText: `${Math.round(state.viscosityStabilityPct)}%`, pct: state.viscosityStabilityPct },
      { id: 'core', label: 'Nucleus Core Integrity', valueText: `${Math.round(state.coreIntegrityPct)}%`, pct: state.coreIntegrityPct },
    );
  }
  if (profile.isEctothermic) {
    metrics.push({
      id: 'warmth',
      label: 'Thermal Warmth / Basking',
      valueText: `${Math.round(state.thermalWarmthPct)}%`,
      pct: state.thermalWarmthPct,
    });
  }
  const actorAge = game.world.characters[who]?.age;
  for (const hook of divergentNeedHooksOf(actorAge)) {
    try {
      const extra = hook.metricsFor(game, who, profile, state);
      if (Array.isArray(extra) && extra.length) metrics.push(...extra);
    } catch {
      // Isolate optional divergent need hook errors.
    }
  }
  return { profile, state, organicHypertrophyEnabled, metrics };
}

export function registerBiologyProfileSystem(api: ModApi): void {
  api.event<{ who: Id; profile: Json }>({
    id: 'biology.profile.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.biologyProfile = structuredClone(d.profile);
    },
    describe: () => null,
  });

  api.event<{ who: Id; state: Json }>({
    id: 'biology.state.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.biologyState = structuredClone(d.state);
    },
    describe: () => null,
  });
}
