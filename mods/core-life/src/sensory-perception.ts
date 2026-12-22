// Universal Sensory Perception Channels & Tactile Feel Curve Engine (100% anatomy-neutral).
// Provides 7 multisensory perception modalities for world observations / NPC awareness
// and 8 tactile/receptor feel curves modulating comfort, pain, thermal, vibration, pressure & friction.

import type { Game, Id, Json, ModApi } from '@lifesim/engine';

export type PerceptionChannelId =
  | 'standard-vision'
  | 'thermal-infrared'
  | 'echolocation-sonar'
  | 'chemosensory-pheromone'
  | 'electroreception-em'
  | 'vibrational-hydrostatic'
  | 'psychic-aura';

export type TactileFeelCurveId =
  | 'organic-nerve'
  | 'cybernetic-haptic-bus'
  | 'gel-pressure-diffusion'
  | 'chitin-vibration-resonant'
  | 'scale-thermal-sensitive'
  | 'ectothermic-heat-seeking'
  | 'hypersensitive'
  | 'low-sensitivity-synthetic';

export interface SensoryProfile {
  activeChannels: PerceptionChannelId[];
  feelCurve: TactileFeelCurveId;
  sensitivityPct: number;
}

export interface TactileCurveSpec {
  id: TactileFeelCurveId;
  label: string;
  description: string;
  comfortMult: number;
  painMult: number;
  temperatureMult: number;
  vibrationMult: number;
  pressureMult: number;
  frictionMult: number;
  zoneGainMult: number;
}

export const PERCEPTION_CHANNELS: Readonly<Record<PerceptionChannelId, { id: PerceptionChannelId; label: string; cuePrefix: string }>> = {
  'standard-vision': { id: 'standard-vision', label: 'Standard Vision', cuePrefix: 'Visual' },
  'thermal-infrared': { id: 'thermal-infrared', label: 'Thermal / Infrared Pit-Organs', cuePrefix: 'Thermal IR' },
  'echolocation-sonar': { id: 'echolocation-sonar', label: 'Echolocation / Sonar', cuePrefix: 'Sonar Echo' },
  'chemosensory-pheromone': { id: 'chemosensory-pheromone', label: 'Chemosensory / Vomeronasal', cuePrefix: 'Scent' },
  'electroreception-em': { id: 'electroreception-em', label: 'Electroreception / EM Suite', cuePrefix: 'EM Field' },
  'vibrational-hydrostatic': { id: 'vibrational-hydrostatic', label: 'Vibrational / Hydrostatic', cuePrefix: 'Vibration' },
  'psychic-aura': { id: 'psychic-aura', label: 'Psychic / Aura Empathy', cuePrefix: 'Aura' },
};

export const TACTILE_FEEL_CURVES: Readonly<Record<TactileFeelCurveId, TactileCurveSpec>> = {
  'organic-nerve': {
    id: 'organic-nerve',
    label: 'Organic Nerve Curve',
    description: 'Balanced cutaneous pressure, warmth, vibration, and light friction sensitivity.',
    comfortMult: 1.0,
    painMult: 1.0,
    temperatureMult: 1.0,
    vibrationMult: 1.0,
    pressureMult: 1.0,
    frictionMult: 1.0,
    zoneGainMult: 1.0,
  },
  'cybernetic-haptic-bus': {
    id: 'cybernetic-haptic-bus',
    label: 'Cybernetic Haptic Bus',
    description: 'Clean telemetry feedback prioritizing harmonic vibration and high-precision pressure encoding.',
    comfortMult: 1.12,
    painMult: 0.45,
    temperatureMult: 0.72,
    vibrationMult: 1.48,
    pressureMult: 1.24,
    frictionMult: 0.82,
    zoneGainMult: 1.15,
  },
  'gel-pressure-diffusion': {
    id: 'gel-pressure-diffusion',
    label: 'Gel Pressure Diffusion',
    description: 'Viscoelastic body-wide pressure waves and buoyant tactile comfort.',
    comfortMult: 1.28,
    painMult: 0.35,
    temperatureMult: 1.15,
    vibrationMult: 1.32,
    pressureMult: 1.54,
    frictionMult: 0.55,
    zoneGainMult: 1.18,
  },
  'chitin-vibration-resonant': {
    id: 'chitin-vibration-resonant',
    label: 'Chitin Vibration Resonant',
    description: 'Rigid plates damp light brushing while amplifying high-frequency structural vibration.',
    comfortMult: 0.96,
    painMult: 0.52,
    temperatureMult: 0.65,
    vibrationMult: 1.72,
    pressureMult: 1.1,
    frictionMult: 0.68,
    zoneGainMult: 1.12,
  },
  'scale-thermal-sensitive': {
    id: 'scale-thermal-sensitive',
    label: 'Scale Thermal-Sensitive',
    description: 'Keen thermal contrast through overlapping scale margins and sub-scale receptors.',
    comfortMult: 1.05,
    painMult: 0.78,
    temperatureMult: 1.62,
    vibrationMult: 0.94,
    pressureMult: 1.18,
    frictionMult: 0.88,
    zoneGainMult: 1.08,
  },
  'ectothermic-heat-seeking': {
    id: 'ectothermic-heat-seeking',
    label: 'Ectothermic Heat-Seeking',
    description: 'Deep comfort reward and heightened response under radiant warmth.',
    comfortMult: 1.32,
    painMult: 0.84,
    temperatureMult: 1.85,
    vibrationMult: 0.98,
    pressureMult: 1.16,
    frictionMult: 0.92,
    zoneGainMult: 1.14,
  },
  hypersensitive: {
    id: 'hypersensitive',
    label: 'Hypersensitive',
    description: 'Amplified response across touch, vibration, pressure, warmth, and friction.',
    comfortMult: 1.18,
    painMult: 1.45,
    temperatureMult: 1.48,
    vibrationMult: 1.58,
    pressureMult: 1.46,
    frictionMult: 1.52,
    zoneGainMult: 1.42,
  },
  'low-sensitivity-synthetic': {
    id: 'low-sensitivity-synthetic',
    label: 'Low-Sensitivity Synthetic',
    description: 'Muted surface receptors tuned for durability with low pain response.',
    comfortMult: 0.85,
    painMult: 0.18,
    temperatureMult: 0.42,
    vibrationMult: 0.62,
    pressureMult: 0.58,
    frictionMult: 0.35,
    zoneGainMult: 0.55,
  },
};

export const PERCEPTION_CHANNEL_LIST = Object.values(PERCEPTION_CHANNELS);
export const TACTILE_CURVE_LIST = Object.values(TACTILE_FEEL_CURVES);

export function defaultSensoryProfile(): SensoryProfile {
  return {
    activeChannels: ['standard-vision'],
    feelCurve: 'organic-nerve',
    sensitivityPct: 100,
  };
}

export function sensoryProfileOf(game: Game, who: Id): SensoryProfile {
  const c = game.char(who);
  const raw = c?.flags.sensoryProfile as Partial<SensoryProfile> | undefined;
  const def = defaultSensoryProfile();
  const validChannels = Array.isArray(raw?.activeChannels)
    ? raw.activeChannels.filter((ch): ch is PerceptionChannelId => ch in PERCEPTION_CHANNELS)
    : def.activeChannels;
  return {
    activeChannels: validChannels.length ? [...new Set(validChannels)] : def.activeChannels,
    feelCurve: raw?.feelCurve && raw.feelCurve in TACTILE_FEEL_CURVES ? raw.feelCurve : def.feelCurve,
    sensitivityPct:
      typeof raw?.sensitivityPct === 'number' && Number.isFinite(raw.sensitivityPct)
        ? Math.max(20, Math.min(250, raw.sensitivityPct))
        : def.sensitivityPct,
  };
}

export function setSensoryProfile(game: Game, who: Id, patch: Partial<SensoryProfile>): SensoryProfile {
  const cur = sensoryProfileOf(game, who);
  const validChannels = Array.isArray(patch.activeChannels)
    ? patch.activeChannels.filter((ch): ch is PerceptionChannelId => ch in PERCEPTION_CHANNELS)
    : cur.activeChannels;
  const next: SensoryProfile = {
    activeChannels: validChannels.length ? [...new Set(validChannels)] : ['standard-vision'],
    feelCurve: patch.feelCurve && patch.feelCurve in TACTILE_FEEL_CURVES ? patch.feelCurve : cur.feelCurve,
    sensitivityPct:
      typeof patch.sensitivityPct === 'number' && Number.isFinite(patch.sensitivityPct)
        ? Math.max(20, Math.min(250, patch.sensitivityPct))
        : cur.sensitivityPct,
  };
  game.emit('sensory.profile.update', { who, profile: next as unknown as Json });
  return next;
}

export interface PerceptionEnvironmentContext {
  ambientTempC?: number;
  npcCount?: number;
  activeDevices?: number;
  inWaterOrRain?: boolean;
  enclosedSpace?: boolean;
  emotionalTension01?: number;
}

export function generatePerceptionObservations(
  profile: SensoryProfile,
  env: PerceptionEnvironmentContext = {},
): Array<{ channel: PerceptionChannelId; cue: string }> {
  const out: Array<{ channel: PerceptionChannelId; cue: string }> = [];
  const tempC = env.ambientTempC ?? 22;
  const npcs = env.npcCount ?? 0;
  for (const ch of profile.activeChannels) {
    if (ch === 'standard-vision') {
      out.push({ channel: ch, cue: `Clear spatial sightlines (${npcs} nearby persona${npcs === 1 ? '' : 's'}).` });
    } else if (ch === 'thermal-infrared') {
      out.push({
        channel: ch,
        cue: `Thermal IR map at ${Math.round(tempC)}°C highlights ${npcs} warm silhouette${npcs === 1 ? '' : 's'} & basking gradients.`,
      });
    } else if (ch === 'echolocation-sonar') {
      out.push({
        channel: ch,
        cue: env.enclosedSpace
          ? 'Crisp short-latency acoustic returns outline close geometry and doorway alcoves.'
          : 'Wide ambient sonar sweep maps room clearance and subtle posture shifts.',
      });
    } else if (ch === 'chemosensory-pheromone') {
      out.push({
        channel: ch,
        cue:
          npcs > 0 ? 'Vomeronasal receptors detect elevated exertion, mood, and scent trails nearby.' : 'Airflow carries clean indoor trace notes.',
      });
    } else if (ch === 'electroreception-em') {
      const dev = env.activeDevices ?? 1;
      out.push({
        channel: ch,
        cue: `EM array locks onto ${dev} active power/haptic bus${dev === 1 ? '' : 'es'} and nearby neuromuscular fields.`,
      });
    } else if (ch === 'vibrational-hydrostatic') {
      out.push({
        channel: ch,
        cue: env.inWaterOrRain
          ? 'Hydrostatic receptors amplify fluid currents and ambient droplets cleanly.'
          : 'Subtle floor-transmitted footstep and structural vibrations detected.',
      });
    } else if (ch === 'psychic-aura') {
      const mood = Math.round((env.emotionalTension01 ?? 0.35) * 100);
      out.push({
        channel: ch,
        cue: `Aura resonance reads ~${mood}% emotional engagement across present companions.`,
      });
    }
  }
  return out;
}

export function evaluateTactileSensation(
  profile: SensoryProfile,
  stimulus: {
    modality?: 'vibration' | 'pressure' | 'friction' | 'temperature' | 'stroking';
    intensity01?: number;
    pain01?: number;
  } = {},
): {
  curve: TactileCurveSpec;
  effectiveIntensity: number;
  comfortDelta: number;
  painMult: number;
  temperatureMult: number;
  vibrationMult: number;
  pressureMult: number;
  frictionMult: number;
  zoneGainMult: number;
} {
  const curve = TACTILE_FEEL_CURVES[profile.feelCurve] ?? TACTILE_FEEL_CURVES['organic-nerve'];
  const s = Math.max(0.2, Math.min(2.5, (profile.sensitivityPct ?? 100) / 100));
  const rawI = Math.max(0, Math.min(2, stimulus.intensity01 ?? 0.5));
  const modMult =
    stimulus.modality === 'vibration'
      ? curve.vibrationMult
      : stimulus.modality === 'pressure'
        ? curve.pressureMult
        : stimulus.modality === 'temperature'
          ? curve.temperatureMult
          : stimulus.modality === 'friction' || stimulus.modality === 'stroking'
            ? curve.frictionMult
            : curve.zoneGainMult;
  return {
    curve,
    effectiveIntensity: rawI * modMult * s,
    comfortDelta: (rawI * curve.comfortMult - (stimulus.pain01 ?? 0) * curve.painMult) * s,
    painMult: curve.painMult * s,
    temperatureMult: curve.temperatureMult * s,
    vibrationMult: curve.vibrationMult * s,
    pressureMult: curve.pressureMult * s,
    frictionMult: curve.frictionMult * s,
    zoneGainMult: curve.zoneGainMult * s,
  };
}

export function registerSensoryPerceptionSystem(api: ModApi): void {
  api.event<{ who: Id; profile: Json }>({
    id: 'sensory.profile.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.sensoryProfile = structuredClone(d.profile);
    },
    describe: () => null,
  });
}
