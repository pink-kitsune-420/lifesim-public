import { airTemp } from './seasons';
import { repairPlanOf, zoneRepair, type RepairPlan } from './body-capabilities';
import { digestionOf, portionMass } from './digestion';
// Modular, Data-Driven Medical & Human Body Simulation Engine:
// - Preset profiles (Cozy / Balanced Realistic / Deep Clinical) + per-subsystem toggles & multipliers
// - JSON-serializable registries for Localized Injuries, Pharmacokinetic Substances/Meds & Acute Ailments
// - Closed-form plasma concentration curves (onset -> peak -> half-life decay)
// - Sleep architecture (circadian phase, sleep debt, quality) & Thermoregulation (core temp, electrolytes)
// - Clinical triage, diagnosis, pharmacy prescriptions, vaccines & localized first-aid/physio rehab
// - Portable JSON Rules Pack export/import for players, modders & AI (World Forge)
// 100% deterministic, event-sourced, replay-safe, and setting-free.

import { dayOf, minuteOfDay, MINUTES_PER_DAY, money, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { BODY_ZONE_BY_ID, type BodyZoneId } from './body-zones-data';
import { absorbNutrients, vitalsOf } from './food-health';
import { pay } from './ledger';

const NORMAL_TEMP = 36.8;
/** Degrees of air from which the heat tells. */
const HOT = 27;

export type MedicalPresetId = 'cozy' | 'balanced' | 'clinical' | 'custom';

export interface MedicalSimConfig {
  preset: MedicalPresetId;
  localizedInjuries: boolean;
  substancesAndMeds: boolean;
  sleepAndWeather: boolean;
  acuteIllnesses: boolean;
  npcPhysiology: boolean;
  /** Optional sandbox god-view exposing full NPC vitals, meds & body stats on Person cards. */
  npcVitalsInspector: boolean;
  /** Granular comfort & realism toggles for mental health, neurodivergence, identity & endocrine care. */
  mentalHealthAndNeuro: boolean;
  sensoryAndExecutiveLoad: boolean;
  menstrualCycle: boolean;
  hrtAndEndocrine: boolean;
  /** Comfort toggle: turning dysphoria off still keeps Gender Euphoria active! */
  genderDysphoria: boolean;
  /** Allow NPCs to organically reflect neurodivergence, mental health & diverse gender identities. */
  npcNeuroAndIdentityDiversity: boolean;
  /** Seven everyday micro-needs (hydration, restroom, warmth, movement, fresh air, eye rest, quiet time). */
  microNeeds: boolean;
  /** Fine-tuning multipliers (0.25 .. 2.5). */
  injuryRiskMult: number;
  illnessRiskMult: number;
  recoverySpeedMult: number;
  substancePotencyMult: number;
  sleepSensitivityMult: number;
  npcPrevalenceMult: number;
  mentalSensitivityMult: number;
  sensoryLoadMult: number;
}

export const MEDICAL_PRESETS: Record<Exclude<MedicalPresetId, 'custom'>, MedicalSimConfig> = {
  cozy: {
    preset: 'cozy',
    localizedInjuries: true,
    substancesAndMeds: true,
    sleepAndWeather: true,
    acuteIllnesses: true,
    npcPhysiology: true,
    npcVitalsInspector: false,
    mentalHealthAndNeuro: true,
    sensoryAndExecutiveLoad: true,
    menstrualCycle: true,
    hrtAndEndocrine: true,
    genderDysphoria: false,
    npcNeuroAndIdentityDiversity: true,
    microNeeds: true,
    injuryRiskMult: 0.35,
    illnessRiskMult: 0.4,
    recoverySpeedMult: 1.65,
    substancePotencyMult: 0.75,
    sleepSensitivityMult: 0.55,
    npcPrevalenceMult: 0.65,
    mentalSensitivityMult: 0.55,
    sensoryLoadMult: 0.55,
  },
  balanced: {
    preset: 'balanced',
    localizedInjuries: true,
    substancesAndMeds: true,
    sleepAndWeather: true,
    acuteIllnesses: true,
    npcPhysiology: true,
    npcVitalsInspector: false,
    mentalHealthAndNeuro: true,
    sensoryAndExecutiveLoad: true,
    menstrualCycle: true,
    hrtAndEndocrine: true,
    genderDysphoria: true,
    npcNeuroAndIdentityDiversity: true,
    microNeeds: true,
    injuryRiskMult: 1.0,
    illnessRiskMult: 1.0,
    recoverySpeedMult: 1.0,
    substancePotencyMult: 1.0,
    sleepSensitivityMult: 1.0,
    npcPrevalenceMult: 1.0,
    mentalSensitivityMult: 1.0,
    sensoryLoadMult: 1.0,
  },
  clinical: {
    preset: 'clinical',
    localizedInjuries: true,
    substancesAndMeds: true,
    sleepAndWeather: true,
    acuteIllnesses: true,
    npcPhysiology: true,
    npcVitalsInspector: false,
    mentalHealthAndNeuro: true,
    sensoryAndExecutiveLoad: true,
    menstrualCycle: true,
    hrtAndEndocrine: true,
    genderDysphoria: true,
    npcNeuroAndIdentityDiversity: true,
    microNeeds: true,
    injuryRiskMult: 1.45,
    illnessRiskMult: 1.35,
    recoverySpeedMult: 0.85,
    substancePotencyMult: 1.25,
    sleepSensitivityMult: 1.35,
    npcPrevalenceMult: 1.15,
    mentalSensitivityMult: 1.35,
    sensoryLoadMult: 1.35,
  },
};

export interface LocalizedInjuryDef {
  id: Id;
  label: string;
  zoneId: BodyZoneId;
  summary: string;
  /** Base healing hours at severity 1 (scales with severity 1..3). */
  baseHealHours: number;
  painLevel: number; // 0..100
  careHint: string;
  /** Printable clue for NPCs or self-inspection. */
  visibleClue: string;
  custom?: boolean;
}

export interface SubstanceDef {
  id: Id;
  label: string;
  category: 'stimulant' | 'analgesic' | 'antihistamine' | 'antibiotic' | 'electrolyte' | 'sleep-aid' | 'alcohol' | 'psychiatric' | 'custom';
  summary: string;
  unit: string;
  standardDose: number;
  /** Minutes until effect begins, peaks, and half-life decay after peak. */
  onsetMinutes: number;
  peakMinutes: number;
  halfLifeMinutes: number;
  effects: {
    energyBoost?: number;
    focusBoost?: number;
    painRelief?: number; // 0..100
    feverRelief?: number; // 0..100
    allergyRelief?: number; // 0..100
    sleepPenalty?: number; // positive degrades sleep; negative helps sleep
    stomachIrritationOnEmpty?: number; // 0..30
    hydrationDelta?: number;
    electrolyteDelta?: number;
    moodDelta?: number;
    infectionClearRate?: number; // multiplier bonus against bacterial ailments
  };
  /** Optional OTC pharmacy item metadata. */
  pharmacyPrice?: number;
  requiresPrescription?: boolean;
  custom?: boolean;
}

export interface AcuteAilmentDef {
  id: Id;
  label: string;
  category: 'viral' | 'bacterial' | 'digestive' | 'allergy' | 'neurological' | 'dental' | 'vision' | 'custom';
  summary: string;
  baseDurationHours: number;
  contagious: boolean;
  feverC: number; // additive core temp delta (e.g., 1.1 C)
  fatiguePerHour: number;
  moodPenalty: number;
  visibleClue: string;
  careHint: string;
  /** Substance IDs that actively speed recovery or treat this ailment. */
  treatedBySubstances?: readonly Id[];
  /** Prescription substance ID issued by GP on diagnosis. */
  prescriptionSubstanceId?: Id;
  /** Optional vaccine ID that grants immunity. */
  vaccineId?: Id;
  custom?: boolean;
}

export interface ActiveLocalizedInjury {
  defId: Id;
  zoneId: BodyZoneId;
  severity: 1 | 2 | 3;
  startedAt: number;
  /** Remaining healing progress 0..100 (100 = fully healed). */
  healProgress: number;
  icedAt?: number;
  wrappedAt?: number;
  physioPlanUntil?: number;
  cause?: string;
}

export interface ActiveSubstanceDose {
  /** Game-time absorption window captured on intake. Older saves keep their original curve. */
  absorption?: { onset: number; peak: number };
  id: Id;
  takenAt: number;
  dose: number;
  emptyStomach?: boolean;
}

export interface ActiveAcuteAilment {
  defId: Id;
  startedAt: number;
  /** Remaining hours until resolved (decreases on ticks; speeds up with treatment/rest). */
  hoursLeft: number;
  severity: 1 | 2 | 3;
  diagnosed?: boolean;
  treated?: boolean;
  from?: Id;
}

export interface PrescriptionOrder {
  id: Id;
  substanceId: Id;
  label: string;
  forAilmentId?: Id;
  prescribedAt: number;
  refillsLeft: number;
  filled: boolean;
  instructions: string;
  cost: number;
}

export interface CharacterMedicalState {
  injuries: Record<string, ActiveLocalizedInjury>; // keyed by zoneId
  doses: ActiveSubstanceDose[];
  ailments: Record<string, ActiveAcuteAilment>; // keyed by defId
  prescriptions: PrescriptionOrder[];
  vaccines: Record<string, number>; // vaccineId -> immuneUntil minute
  /** Sleep architecture & thermoregulation */
  sleepDebtHours: number; // 0..24
  lastSleepQuality: number; // 0..100
  circadianOffsetHours: number; // -4..+4
  coreTempC: number; // normal ~36.8 C
  electrolytes: number; // 0..100
  lastUpdatedAt?: number;
}

export type CustomConditionTriggerKind = 'stress' | 'crowds' | 'sleep-debt' | 'fatigue' | 'weather' | 'hunger';

export interface CustomConditionSpec {
  id: Id;
  label: string;
  category: 'neurodivergent' | 'mental' | 'reproductive' | 'respiratory' | 'neurological' | 'digestive' | 'endocrine' | 'cardio' | 'musculoskeletal';
  summary: string;
  careTips: string;
  /** Optional positive strength or coping boon (e.g., hyperfocus, pattern recognition). */
  strengthNote?: string;
  dailyMedLabel?: string;
  rescueLabel?: string;
  triggerKind: CustomConditionTriggerKind;
  flareMoodPenalty: number;
  flareDrains?: Record<string, number>;
  /** Pack v2: action time multipliers by category while flaring (clamped 0.5..2). */
  flareMinutes?: Record<string, number>;
  baseline?: { minutes?: Record<string, number>; gains?: Record<string, number>; drains?: Record<string, number> };
  /** Pack v2: linked reserve drain multipliers while flaring. Older pack identifiers are preserved on import. */
  flareMicroNeeds?: Record<string, number>;
  custom?: boolean;
}

/**
 * A shareable medical rules pack. v2 adds `microNeeds` (on/off) and `chronicConditions` (custom chronic conditions
 * with flare time and micro-need effects). v1 packs still import: `customConditions` is read as before.
 */
export interface MedicalRulesPack {
  format: 'lifesim-medical-pack-v1' | 'lifesim-medical-pack-v2';
  config: MedicalSimConfig;
  customInjuries: LocalizedInjuryDef[];
  customSubstances: SubstanceDef[];
  customAilments: AcuteAilmentDef[];
  /** v1 name for custom chronic conditions (still read; v2 exports write both for older games). */
  customConditions?: CustomConditionSpec[];
  /** v2: everyday micro-needs on or off for lives using this pack. */
  microNeeds?: { enabled: boolean };
  /** v2: custom chronic conditions, including `flareMinutes` and `flareMicroNeeds`. */
  chronicConditions?: CustomConditionSpec[];
}

export const MEDICAL_PACK_FORMATS = ['lifesim-medical-pack-v1', 'lifesim-medical-pack-v2'] as const;
const MICRO_NEED_KEYS = new Set([
  'sensory-load',
  'dopamine-drive',
  'executive-spoons',
  'social-battery',
  'glycemic-stability',
  'pain-mobility',
  'airway-comfort',
  'hydration',
  'bladder',
  'warmth',
  'movement',
  'fresh-air',
  'eye-rest',
  'quiet',
]);

/** Keep only finite multipliers within 0.5..2 (and, for micro-needs, known ids). */
function cleanMultipliers(raw: unknown, allowed?: Set<string>): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || (allowed && !allowed.has(k)) || !k || k.length > 40) continue;
    out[k] = Math.max(0.5, Math.min(2, Math.round(v * 100) / 100));
  }
  return Object.keys(out).length ? out : undefined;
}

const INJURY_REG = 'medical-injuries';
const SUBSTANCE_REG = 'medical-substances';
const AILMENT_REG = 'medical-ailments';

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

// ============================================================================
// Built-in Data-Driven Registries
// ============================================================================

export const BUILTIN_INJURY_DEFS: readonly LocalizedInjuryDef[] = [
  {
    id: 'inj.ankle-sprain',
    label: 'Ankle Sprain',
    zoneId: 'calves',
    summary: 'Twisted ankle ligament causing swelling and tender push-off.',
    baseHealHours: 42,
    painLevel: 44,
    careHint: 'Ice & wrap your ankle, rest from sprints/jumps, and train upper body instead.',
    visibleClue: 'favoring one ankle slightly',
  },
  {
    id: 'inj.hamstring-strain',
    label: 'Hamstring Strain',
    zoneId: 'hamstrings',
    summary: 'Pulled posterior thigh fibers from sprinting or heavy hinging while fatigued.',
    baseHealHours: 48,
    painLevel: 48,
    careHint: 'Avoid heavy deadlifts/sprints; gentle Mobility & Ice speed up healing.',
    visibleClue: 'walking with a careful, guarded stride',
  },
  {
    id: 'inj.shoulder-tendinitis',
    label: 'Shoulder Tendinitis',
    zoneId: 'shoulders',
    summary: 'Irritated rotator cuff tendon from high overhead pressing or bag volume.',
    baseHealHours: 54,
    painLevel: 38,
    careHint: 'Ease off overhead presses & boxing; focus on Mobility, Ice, or lower-body sets.',
    visibleClue: 'rolling and rubbing a stiff shoulder',
  },
  {
    id: 'inj.lower-back-strain',
    label: 'Lower Back Strain',
    zoneId: 'lower-back',
    summary: 'Tight lumbar strain from heavy lifting or poor posture while exhausted.',
    baseHealHours: 52,
    painLevel: 50,
    careHint: 'Rest, gentle stretching, and a GP/Physio plan clear lumbar tension safely.',
    visibleClue: 'pressing a hand to their lower back',
  },
  {
    id: 'inj.wrist-sprain',
    label: 'Wrist & Forearm Strain',
    zoneId: 'forearms',
    summary: 'Tender wrist flexor strain from heavy gripping or bag impact.',
    baseHealHours: 36,
    painLevel: 34,
    careHint: 'Wrap the wrist, skip heavy pulls/striking, and let grip fibers settle.',
    visibleClue: 'flexing a wrapped or tender wrist',
  },
  {
    id: 'inj.quad-contusion',
    label: 'Quad Muscle Strain',
    zoneId: 'quads',
    summary: 'Deep thigh tightness from pushing high squat/running volume while sore.',
    baseHealHours: 40,
    painLevel: 40,
    careHint: 'Ice, hydrate, and switch to light upper-body or mobility work until healed.',
    visibleClue: 'massaging a tight thigh',
  },
  ...(
    [
      ['shoulders', 'shoulder', 'rubbing a sore shoulder'],
      ['forearms', 'arm', 'a blue mark on one arm'],
      ['lower-back', 'back', 'getting up carefully, a hand on the back'],
      ['quads', 'thigh', 'rubbing a sore thigh'],
      ['calves', 'shin', 'a blue mark on one shin'],
    ] as const
  ).map(([zoneId, where, visibleClue]) => ({
    id: `inj.bruise-${zoneId}`,
    label: `Bruised ${where}`,
    zoneId,
    summary: `A knock on the ${where}. Blue for a few days, and nothing worse.`,
    baseHealHours: 30,
    painLevel: 14,
    careHint: 'Something cold on it helps. It goes away by itself.',
    visibleClue,
  })),
];

export const BUILTIN_SUBSTANCE_DEFS: readonly SubstanceDef[] = [
  {
    id: 'sub.caffeine',
    label: 'Caffeine',
    category: 'stimulant',
    summary: 'Sharpens alertness and delays fatigue for 4–6 hours; late doses degrade deep sleep.',
    unit: 'mg',
    standardDose: 95,
    onsetMinutes: 15,
    peakMinutes: 45,
    halfLifeMinutes: 300,
    effects: { energyBoost: 12, focusBoost: 16, sleepPenalty: 26, hydrationDelta: -4 },
  },
  {
    id: 'sub.alcohol',
    label: 'Alcohol',
    category: 'alcohol',
    summary: 'Brief social relaxation followed by dehydration and lighter REM sleep.',
    unit: 'drinks',
    standardDose: 1,
    onsetMinutes: 12,
    peakMinutes: 40,
    halfLifeMinutes: 110,
    effects: { moodDelta: 6, sleepPenalty: 22, hydrationDelta: -10, electrolyteDelta: -8, focusBoost: -12 },
  },
  {
    id: 'sub.ibuprofen',
    label: 'Ibuprofen (NSAID)',
    category: 'analgesic',
    summary: 'Eases fever, headaches, and localized injury pain; take with food to avoid stomach upset.',
    unit: 'mg',
    standardDose: 400,
    onsetMinutes: 25,
    peakMinutes: 75,
    halfLifeMinutes: 180,
    effects: { painRelief: 58, feverRelief: 62, stomachIrritationOnEmpty: 14 },
    pharmacyPrice: 7,
  },
  {
    id: 'sub.antihistamine',
    label: 'Antihistamine',
    category: 'antihistamine',
    summary: 'Calms pollen allergies and sinus pressure steadily through the day.',
    unit: 'mg',
    standardDose: 10,
    onsetMinutes: 35,
    peakMinutes: 110,
    halfLifeMinutes: 480,
    effects: { allergyRelief: 75, sleepPenalty: -6 },
    pharmacyPrice: 9,
  },
  {
    id: 'sub.antibiotic',
    label: 'Amoxicillin (Rx Antibiotic)',
    category: 'antibiotic',
    summary: 'Prescription antibiotic clearing bacterial infections like strep throat cleanly.',
    unit: 'mg',
    standardDose: 500,
    onsetMinutes: 30,
    peakMinutes: 90,
    halfLifeMinutes: 360,
    effects: { infectionClearRate: 2.6, stomachIrritationOnEmpty: 8 },
    pharmacyPrice: 14,
    requiresPrescription: true,
  },
  {
    id: 'sub.electrolytes',
    label: 'Electrolyte Mix',
    category: 'electrolyte',
    summary: 'Restores sodium, potassium & hydration rapidly after heat, cardio, or stomach upset.',
    unit: 'packet',
    standardDose: 1,
    onsetMinutes: 10,
    peakMinutes: 35,
    halfLifeMinutes: 240,
    effects: { hydrationDelta: 28, electrolyteDelta: 34, energyBoost: 6 },
    pharmacyPrice: 6,
  },
  {
    id: 'sub.melatonin',
    label: 'Melatonin (Sleep Aid)',
    category: 'sleep-aid',
    summary: 'Gently nudges circadian rhythm and deepens overnight sleep recovery.',
    unit: 'mg',
    standardDose: 3,
    onsetMinutes: 20,
    peakMinutes: 60,
    halfLifeMinutes: 150,
    effects: { sleepPenalty: -28 },
    pharmacyPrice: 8,
  },
  {
    id: 'sub.ssri',
    label: 'Daily SSRI (Sertraline / Escitalopram)',
    category: 'psychiatric',
    summary: 'Steady serotonin support easing depression, anxiety spirals, and OCD loops across the day.',
    unit: 'mg',
    standardDose: 50,
    onsetMinutes: 45,
    peakMinutes: 240,
    halfLifeMinutes: 1200,
    effects: { moodDelta: 10 },
    pharmacyPrice: 16,
    requiresPrescription: true,
  },
  {
    id: 'sub.stimulant',
    label: 'ADHD Focus Medication (XR)',
    category: 'psychiatric',
    summary: 'Sustained executive-function & attention support with a smooth afternoon taper; avoid late evening doses.',
    unit: 'mg',
    standardDose: 20,
    onsetMinutes: 30,
    peakMinutes: 150,
    halfLifeMinutes: 360,
    effects: { focusBoost: 24, energyBoost: 12, sleepPenalty: 22 },
    pharmacyPrice: 18,
    requiresPrescription: true,
  },
  {
    id: 'sub.mood-stabilizer',
    label: 'Daily Mood Stabilizer',
    category: 'psychiatric',
    summary: 'Smooths bipolar energy peaks and depressive lows while protecting circadian stability.',
    unit: 'mg',
    standardDose: 100,
    onsetMinutes: 45,
    peakMinutes: 200,
    halfLifeMinutes: 1080,
    effects: { moodDelta: 8, sleepPenalty: -6 },
    pharmacyPrice: 18,
    requiresPrescription: true,
  },
];

export const BUILTIN_AILMENT_DEFS: readonly AcuteAilmentDef[] = [
  {
    id: 'ail.common-cold',
    label: 'Common Cold',
    category: 'viral',
    summary: 'Scratchy throat, sniffles, and mild fatigue that clears in 2–3 days with rest and fluids.',
    baseDurationHours: 54,
    contagious: true,
    feverC: 0.4,
    fatiguePerHour: 2.2,
    moodPenalty: 4,
    visibleClue: 'sniffling with a slight cold',
    careHint: 'Hydrate, eat warm meals, and rest — ibuprofen eases body aches.',
    treatedBySubstances: ['sub.ibuprofen', 'sub.electrolytes'],
  },
  {
    id: 'ail.strep-throat',
    label: 'Strep Throat (Bacterial)',
    category: 'bacterial',
    summary: 'Painful sore throat and fever that clears dramatically faster with a GP antibiotic prescription.',
    baseDurationHours: 96,
    contagious: true,
    feverC: 1.4,
    fatiguePerHour: 3.6,
    moodPenalty: 8,
    visibleClue: 'speaking hoarsely and looking feverish',
    careHint: 'Visit the GP clinic for a throat swab & Amoxicillin prescription, plus warm fluids.',
    treatedBySubstances: ['sub.antibiotic', 'sub.ibuprofen'],
    prescriptionSubstanceId: 'sub.antibiotic',
  },
  {
    id: 'ail.food-poisoning',
    label: 'Stomach Bug / Food Upset',
    category: 'digestive',
    summary: 'Nausea and dehydration from spoiled food; clears within a day with electrolytes and rest.',
    baseDurationHours: 26,
    contagious: false,
    feverC: 0.5,
    fatiguePerHour: 4.0,
    moodPenalty: 9,
    visibleClue: 'looking pale and queasy',
    careHint: 'Sip water or Electrolytes and avoid heavy meals until your stomach settles.',
    treatedBySubstances: ['sub.electrolytes'],
  },
  {
    id: 'ail.pollen-allergy',
    label: 'Seasonal Pollen Flare',
    category: 'allergy',
    summary: 'Itchy eyes and sneezing triggered by windy outdoor days.',
    baseDurationHours: 24,
    contagious: false,
    feverC: 0,
    fatiguePerHour: 1.2,
    moodPenalty: 3,
    visibleClue: 'rubbing itchy eyes and sneezing',
    careHint: 'An OTC Antihistamine clears allergy symptoms rapidly.',
    treatedBySubstances: ['sub.antihistamine'],
  },
  {
    id: 'ail.tension-headache',
    label: 'Tension Headache',
    category: 'neurological',
    summary: 'Dull throbbing band across the temples from sleep debt, dehydration, or screen stress.',
    baseDurationHours: 10,
    contagious: false,
    feverC: 0,
    fatiguePerHour: 1.6,
    moodPenalty: 5,
    visibleClue: 'pinching the bridge of their nose with a headache',
    careHint: 'Drink some water, rest your eyes, lie down for a while, or take ibuprofen.',
    treatedBySubstances: ['sub.ibuprofen', 'sub.electrolytes'],
  },
  {
    id: 'ail.dental-toothache',
    label: 'Sensitive Toothache',
    category: 'dental',
    summary: 'Sharp ache when eating cold or sweet foods — needs a quick clinic/dental check to resolve.',
    baseDurationHours: 72,
    contagious: false,
    feverC: 0.1,
    fatiguePerHour: 1.2,
    moodPenalty: 6,
    visibleClue: 'holding a hand near their jaw',
    careHint: 'Ibuprofen eases the ache temporarily; book a clinic checkup to fix it.',
    treatedBySubstances: ['sub.ibuprofen'],
  },
  {
    id: 'ail.eye-strain',
    label: 'Digital Eye Strain',
    category: 'vision',
    summary: 'Dry, tired eyes from long desk/screen sessions without breaks.',
    baseDurationHours: 8,
    contagious: false,
    feverC: 0,
    fatiguePerHour: 1.0,
    moodPenalty: 3,
    visibleClue: 'blinking slowly with tired eyes',
    careHint: 'Take a walk outdoors or rest your eyes for a bit.',
  },
];

// ============================================================================
// World Config & Runtime Custom Registry Accessors
// ============================================================================

export function medicalConfigOf(game: Game): MedicalSimConfig {
  const raw = game.world.flags.medicalConfig as Partial<MedicalSimConfig> | undefined;
  const presetKey = raw?.preset && raw.preset !== 'custom' && raw.preset in MEDICAL_PRESETS ? raw.preset : 'balanced';
  const base = MEDICAL_PRESETS[presetKey];
  if (!raw) return { ...base };
  return {
    preset: raw.preset ?? base.preset,
    localizedInjuries: raw.localizedInjuries ?? base.localizedInjuries,
    substancesAndMeds: raw.substancesAndMeds ?? base.substancesAndMeds,
    sleepAndWeather: raw.sleepAndWeather ?? base.sleepAndWeather,
    acuteIllnesses: raw.acuteIllnesses ?? base.acuteIllnesses,
    npcPhysiology: raw.npcPhysiology ?? base.npcPhysiology,
    npcVitalsInspector: raw.npcVitalsInspector ?? base.npcVitalsInspector,
    mentalHealthAndNeuro: raw.mentalHealthAndNeuro ?? base.mentalHealthAndNeuro,
    sensoryAndExecutiveLoad: raw.sensoryAndExecutiveLoad ?? base.sensoryAndExecutiveLoad,
    menstrualCycle: raw.menstrualCycle ?? base.menstrualCycle,
    hrtAndEndocrine: raw.hrtAndEndocrine ?? base.hrtAndEndocrine,
    genderDysphoria: raw.genderDysphoria ?? base.genderDysphoria,
    npcNeuroAndIdentityDiversity: raw.npcNeuroAndIdentityDiversity ?? base.npcNeuroAndIdentityDiversity,
    microNeeds: raw.microNeeds ?? base.microNeeds,
    injuryRiskMult: clamp(raw.injuryRiskMult ?? base.injuryRiskMult, 0.25, 2.5),
    illnessRiskMult: clamp(raw.illnessRiskMult ?? base.illnessRiskMult, 0.25, 2.5),
    recoverySpeedMult: clamp(raw.recoverySpeedMult ?? base.recoverySpeedMult, 0.35, 2.5),
    substancePotencyMult: clamp(raw.substancePotencyMult ?? base.substancePotencyMult, 0.25, 2.5),
    sleepSensitivityMult: clamp(raw.sleepSensitivityMult ?? base.sleepSensitivityMult, 0.25, 2.5),
    npcPrevalenceMult: clamp(raw.npcPrevalenceMult ?? base.npcPrevalenceMult, 0, 2.0),
    mentalSensitivityMult: clamp(raw.mentalSensitivityMult ?? base.mentalSensitivityMult, 0.25, 2.5),
    sensoryLoadMult: clamp(raw.sensoryLoadMult ?? base.sensoryLoadMult, 0.25, 2.5),
  };
}

export function setMedicalConfig(game: Game, patch: Partial<MedicalSimConfig>): MedicalSimConfig {
  const cur = medicalConfigOf(game);
  const next: MedicalSimConfig =
    patch.preset && patch.preset !== 'custom' && patch.preset in MEDICAL_PRESETS
      ? { ...MEDICAL_PRESETS[patch.preset], ...patch, preset: patch.preset }
      : { ...cur, ...patch, preset: patch.preset ?? 'custom' };
  game.emit('medical.config', { config: next as unknown as Json });
  return next;
}

export function customMedicalDefsOf(game: Game): {
  injuries: LocalizedInjuryDef[];
  substances: SubstanceDef[];
  ailments: AcuteAilmentDef[];
  conditions: CustomConditionSpec[];
} {
  const raw = game.world.flags.medicalCustomDefs as
    | {
        injuries?: LocalizedInjuryDef[];
        substances?: SubstanceDef[];
        ailments?: AcuteAilmentDef[];
        conditions?: CustomConditionSpec[];
      }
    | undefined;
  return {
    injuries: raw?.injuries ? structuredClone(raw.injuries) : [],
    substances: raw?.substances ? structuredClone(raw.substances) : [],
    ailments: raw?.ailments ? structuredClone(raw.ailments) : [],
    conditions: raw?.conditions ? structuredClone(raw.conditions) : [],
  };
}

export function registerInjuryDef(api: ModApi, def: LocalizedInjuryDef): void {
  api.registry<LocalizedInjuryDef>(INJURY_REG).add(def);
}

export function registerSubstanceDef(api: ModApi, def: SubstanceDef): void {
  api.registry<SubstanceDef>(SUBSTANCE_REG).add(def);
}

export function registerAcuteAilmentDef(api: ModApi, def: AcuteAilmentDef): void {
  api.registry<AcuteAilmentDef>(AILMENT_REG).add(def);
}

export function injuryDefsRegistry(game: Game): LocalizedInjuryDef[] {
  const reg = game.content.customRegistry<LocalizedInjuryDef>(INJURY_REG)?.all() ?? [...BUILTIN_INJURY_DEFS];
  const custom = customMedicalDefsOf(game).injuries;
  const byId = new Map<string, LocalizedInjuryDef>();
  for (const d of reg) byId.set(d.id, d);
  for (const d of custom) byId.set(d.id, d);
  return [...byId.values()];
}

export function substanceDefsRegistry(game: Game): SubstanceDef[] {
  const reg = game.content.customRegistry<SubstanceDef>(SUBSTANCE_REG)?.all() ?? [...BUILTIN_SUBSTANCE_DEFS];
  const custom = customMedicalDefsOf(game).substances;
  const byId = new Map<string, SubstanceDef>();
  for (const d of reg) byId.set(d.id, d);
  for (const d of custom) byId.set(d.id, d);
  return [...byId.values()];
}

export function acuteAilmentDefsRegistry(game: Game): AcuteAilmentDef[] {
  const reg = game.content.customRegistry<AcuteAilmentDef>(AILMENT_REG)?.all() ?? [...BUILTIN_AILMENT_DEFS];
  const custom = customMedicalDefsOf(game).ailments;
  const byId = new Map<string, AcuteAilmentDef>();
  for (const d of reg) byId.set(d.id, d);
  for (const d of custom) byId.set(d.id, d);
  return [...byId.values()];
}

/** Add or update a runtime custom JSON injury, substance/med, ailment, or chronic/mental condition (used by Rules UI & AI World Forge). */
export function addCustomMedicalDef(
  game: Game,
  entry:
    | { kind: 'injury'; def: LocalizedInjuryDef }
    | { kind: 'substance'; def: SubstanceDef }
    | { kind: 'ailment'; def: AcuteAilmentDef }
    | { kind: 'condition'; def: CustomConditionSpec },
): { ok: boolean; message: string } {
  const cur = customMedicalDefsOf(game);
  if (entry.kind === 'injury') {
    const clean: LocalizedInjuryDef = { ...entry.def, custom: true, baseHealHours: Math.max(4, Math.min(240, entry.def.baseHealHours || 36)) };
    cur.injuries = [...cur.injuries.filter((x) => x.id !== clean.id), clean];
    game.emit('medical.custom-defs', { defs: cur as unknown as Json });
    return { ok: true, message: `Added custom injury "${clean.label}" (${clean.zoneId}).` };
  }
  if (entry.kind === 'substance') {
    const clean: SubstanceDef = {
      ...entry.def,
      custom: true,
      onsetMinutes: Math.max(1, entry.def.onsetMinutes || 15),
      peakMinutes: Math.max(5, entry.def.peakMinutes || 45),
      halfLifeMinutes: Math.max(15, entry.def.halfLifeMinutes || 180),
    };
    cur.substances = [...cur.substances.filter((x) => x.id !== clean.id), clean];
    game.emit('medical.custom-defs', { defs: cur as unknown as Json });
    return { ok: true, message: `Added custom substance "${clean.label}".` };
  }
  if (entry.kind === 'condition') {
    const { flareMinutes, flareMicroNeeds, baseline, ...rest } = entry.def;
    const minutes = cleanMultipliers(flareMinutes);
    const registered = game.content.customRegistry<{ id: string }>('micro-needs')?.all() ?? [];
    const micro = cleanMultipliers(flareMicroNeeds, new Set([...MICRO_NEED_KEYS, ...registered.map((n) => n.id)]));
    const clean: CustomConditionSpec = {
      ...rest,
      custom: true,
      flareMoodPenalty: Math.max(2, Math.min(20, Math.abs(entry.def.flareMoodPenalty || 6))),
      ...(baseline && typeof baseline === 'object'
        ? {
            baseline: Object.fromEntries(
              ['minutes', 'gains', 'drains'].flatMap((k) => {
                const values = cleanMultipliers(baseline[k as keyof typeof baseline]);
                return values ? [[k, values]] : [];
              }),
            ),
          }
        : {}),
      ...(minutes ? { flareMinutes: minutes } : {}),
      ...(micro ? { flareMicroNeeds: micro } : {}),
    };
    cur.conditions = [...cur.conditions.filter((x) => x.id !== clean.id), clean];
    game.emit('medical.custom-defs', { defs: cur as unknown as Json });
    return { ok: true, message: `Added custom condition "${clean.label}" (${clean.category}).` };
  }
  const clean: AcuteAilmentDef = {
    ...entry.def,
    custom: true,
    baseDurationHours: Math.max(2, Math.min(336, entry.def.baseDurationHours || 24)),
  };
  cur.ailments = [...cur.ailments.filter((x) => x.id !== clean.id), clean];
  game.emit('medical.custom-defs', { defs: cur as unknown as Json });
  return { ok: true, message: `Added custom ailment "${clean.label}".` };
}

export function removeCustomMedicalDef(game: Game, kind: 'injury' | 'substance' | 'ailment' | 'condition', id: Id): void {
  const cur = customMedicalDefsOf(game);
  if (kind === 'injury') cur.injuries = cur.injuries.filter((x) => x.id !== id);
  else if (kind === 'substance') cur.substances = cur.substances.filter((x) => x.id !== id);
  else if (kind === 'condition') cur.conditions = cur.conditions.filter((x) => x.id !== id);
  else cur.ailments = cur.ailments.filter((x) => x.id !== id);
  game.emit('medical.custom-defs', { defs: cur as unknown as Json });
}

export function exportMedicalRulesPack(game: Game): MedicalRulesPack {
  const custom = customMedicalDefsOf(game);
  const config = medicalConfigOf(game);
  return {
    format: 'lifesim-medical-pack-v2',
    config,
    customInjuries: custom.injuries,
    customSubstances: custom.substances,
    customAilments: custom.ailments,
    customConditions: custom.conditions,
    microNeeds: { enabled: config.microNeeds },
    chronicConditions: custom.conditions,
  };
}

export function importMedicalRulesPack(game: Game, raw: unknown): { ok: boolean; message: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, message: 'Invalid medical rules pack JSON.' };
  const obj = raw as Partial<MedicalRulesPack>;
  if (obj.format !== undefined && !(MEDICAL_PACK_FORMATS as readonly unknown[]).includes(obj.format)) {
    return { ok: false, message: `Unsupported medical rules pack format "${String(obj.format)}".` };
  }
  const microOn =
    obj.microNeeds && typeof obj.microNeeds === 'object' && typeof obj.microNeeds.enabled === 'boolean' ? obj.microNeeds.enabled : undefined;
  if (obj.config && typeof obj.config === 'object')
    setMedicalConfig(game, { ...obj.config, ...(microOn === undefined ? {} : { microNeeds: microOn }) });
  else if (microOn !== undefined) setMedicalConfig(game, { microNeeds: microOn, preset: 'custom' });
  let added = 0;
  for (const inj of obj.customInjuries ?? []) {
    if (inj?.id && inj?.label && inj?.zoneId) {
      addCustomMedicalDef(game, { kind: 'injury', def: inj });
      added++;
    }
  }
  for (const sub of obj.customSubstances ?? []) {
    if (sub?.id && sub?.label) {
      addCustomMedicalDef(game, { kind: 'substance', def: sub });
      added++;
    }
  }
  for (const ail of obj.customAilments ?? []) {
    if (ail?.id && ail?.label) {
      addCustomMedicalDef(game, { kind: 'ailment', def: ail });
      added++;
    }
  }
  const conditions = new Map<string, CustomConditionSpec>();
  for (const cond of [
    ...(Array.isArray(obj.customConditions) ? obj.customConditions : []),
    ...(Array.isArray(obj.chronicConditions) ? obj.chronicConditions : []),
  ]) {
    if (cond?.id) conditions.set(cond.id, cond);
  }
  for (const cond of conditions.values()) {
    if (cond?.id && cond?.label) {
      addCustomMedicalDef(game, { kind: 'condition', def: cond });
      added++;
    }
  }
  return { ok: true, message: `Imported medical rules pack (${added} custom rule${added === 1 ? '' : 's'} + config).` };
}

// ============================================================================
// Per-Character Medical State & Closed-Form Pharmacokinetics
// ============================================================================

export function defaultMedicalState(): CharacterMedicalState {
  return {
    injuries: {},
    doses: [],
    ailments: {},
    prescriptions: [],
    vaccines: {},
    sleepDebtHours: 0,
    lastSleepQuality: 82,
    circadianOffsetHours: 0,
    coreTempC: 36.8,
    electrolytes: 78,
  };
}

export function medicalStateOf(game: Game, who: Id): CharacterMedicalState {
  const c = game.world.characters[who];
  const raw = c?.flags.medicalState as Partial<CharacterMedicalState> | undefined;
  if (!raw) return defaultMedicalState();
  return {
    injuries: raw.injuries ? structuredClone(raw.injuries) : {},
    doses: raw.doses ? structuredClone(raw.doses) : [],
    ailments: raw.ailments ? structuredClone(raw.ailments) : {},
    prescriptions: raw.prescriptions ? structuredClone(raw.prescriptions) : [],
    vaccines: raw.vaccines ? { ...raw.vaccines } : {},
    sleepDebtHours: raw.sleepDebtHours ?? 0,
    lastSleepQuality: raw.lastSleepQuality ?? 82,
    circadianOffsetHours: raw.circadianOffsetHours ?? 0,
    coreTempC: raw.coreTempC ?? 36.8,
    electrolytes: raw.electrolytes ?? 78,
    lastUpdatedAt: raw.lastUpdatedAt,
  };
}

function saveMedicalState(game: Game, who: Id, state: CharacterMedicalState): void {
  game.emit('medical.update', { who, state: state as unknown as Json });
}

/**
 * Closed-form pharmacokinetic plasma concentration (0..1.5) for one dose at timestamp `now`.
 * Smooth ramp from 0 -> 1 through onset/peak, then exponential half-life decay.
 */
export function dosePlasmaLevel(def: SubstanceDef, dose: ActiveSubstanceDose, now: number): number {
  const dt = now - dose.takenAt;
  if (dt < 0) return 0;
  const scale = Math.max(0.25, Math.min(2.5, dose.dose / Math.max(1, def.standardDose)));
  const peak = dose.absorption?.peak ?? Math.max(5, def.peakMinutes);
  const onset = dose.absorption?.onset ?? 0;
  if (dt < onset) return 0;
  const hl = Math.max(15, def.halfLifeMinutes);
  let curve = 0;
  if (dt <= peak) {
    const t = (dt - onset) / Math.max(1, peak - onset);
    curve = dose.absorption ? t * t * (3 - 2 * t) : t * (2 - t);
  } else {
    curve = Math.pow(0.5, (dt - peak) / hl);
  }
  const val = curve * scale;
  return val < 0.03 ? 0 : Math.min(1.8, Math.round(val * 100) / 100);
}

export interface ActiveSubstanceView {
  def: SubstanceDef;
  level: number; // 0..1.8 combined active plasma level
  pct: number; // 0..100 display gauge
  minutesSinceLast: number;
  stage: 'rising' | 'peaking' | 'tapering';
}

export function activeSubstancesOf(game: Game, who: Id): ActiveSubstanceView[] {
  const cfg = medicalConfigOf(game);
  if (!cfg.substancesAndMeds) return [];
  const st = medicalStateOf(game, who);
  if (!st.doses.length) return [];
  const defs = new Map(substanceDefsRegistry(game).map((d) => [d.id, d]));
  const byId = new Map<string, { def: SubstanceDef; level: number; lastAt: number; peak?: number }>();
  const now = game.world.time;

  for (const dose of st.doses) {
    const def = defs.get(dose.id);
    if (!def) continue;
    const lv = dosePlasmaLevel(def, dose, now);
    if (lv <= 0) continue;
    const cur = byId.get(def.id);
    if (cur) {
      cur.level = Math.min(1.8, Math.round((cur.level + lv) * 100) / 100);
      if (dose.takenAt >= cur.lastAt) {
        cur.lastAt = dose.takenAt;
        cur.peak = dose.absorption?.peak;
      }
    } else {
      byId.set(def.id, { def, level: lv, lastAt: dose.takenAt, peak: dose.absorption?.peak });
    }
  }

  return [...byId.values()]
    .map(({ def, level, lastAt, peak }) => {
      const dt = Math.max(0, now - lastAt);
      const stage: 'rising' | 'peaking' | 'tapering' =
        peak !== undefined
          ? dt < peak * 0.9
            ? 'rising'
            : dt <= peak * 1.1
              ? 'peaking'
              : 'tapering'
          : dt < def.onsetMinutes
            ? 'rising'
            : dt <= def.peakMinutes * 1.4
              ? 'peaking'
              : 'tapering';
      return {
        def,
        level,
        pct: Math.min(100, Math.round(level * 100)),
        minutesSinceLast: dt,
        stage,
      };
    })
    .sort((a, b) => b.level - a.level);
}

/** Administer a substance/medication dose (coffee, ibuprofen, antihistamine, antibiotic, electrolytes, melatonin, custom). */
export function takeSubstance(
  game: Game,
  who: Id,
  substanceId: Id,
  opts: { dose?: number; silent?: boolean; skipNeedStats?: boolean } = {},
): { ok: boolean; message: string } {
  const cfg = medicalConfigOf(game);
  const def = substanceDefsRegistry(game).find((d) => d.id === substanceId);
  if (!def) return { ok: false, message: 'Unknown substance.' };
  if (!cfg.substancesAndMeds) return { ok: true, message: `Took ${def.label} (substance simulation is paused).` };

  const st = medicalStateOf(game, who);
  const now = game.world.time;
  const transit = digestionOf(game, who);
  const load = transit?.enabled ? portionMass(transit.mouth) + portionMass(transit.esophagus) + portionMass(transit.stomach) : undefined;
  const emptyStomach = load === undefined ? game.stat(who, 'need.food') < 30 : load < 25;
  // A gameplay transit delay only. Never infer a change in potency from
  // food, filters or body type. Custom routes keep their authored kinetics.
  const delay = Math.round(20 * Math.min(1, (load ?? 0) / 550));
  const onset = Math.max(0, def.onsetMinutes) + delay;
  const absorption = load !== undefined && def.category !== 'custom' ? { onset, peak: Math.max(onset + 1, def.peakMinutes + delay) } : undefined;
  const pot = cfg.substancePotencyMult;

  // Prune only genuinely expired post-peak doses (keep doses still absorbing toward peak!)
  const defs = new Map(substanceDefsRegistry(game).map((d) => [d.id, d]));
  const kept = st.doses.filter((d) => {
    const df = defs.get(d.id);
    if (!df) return false;
    return now - d.takenAt <= (d.absorption?.peak ?? df.peakMinutes) || dosePlasmaLevel(df, d, now) > 0;
  });
  kept.push({ id: def.id, takenAt: now, dose: opts.dose ?? def.standardDose, emptyStomach, ...(absorption ? { absorption } : {}) });

  let nextElectrolytes = st.electrolytes;
  if (def.effects.electrolyteDelta) nextElectrolytes = clamp(nextElectrolytes + def.effects.electrolyteDelta * pot);
  if (!opts.skipNeedStats) {
    if (def.effects.hydrationDelta) absorbNutrients(game, who, { hydration: def.effects.hydrationDelta * pot });
    if (def.effects.energyBoost) game.addStats(who, { 'need.energy': Math.round(def.effects.energyBoost * pot * 0.55) });
    if (def.effects.moodDelta) game.addStats(who, { 'need.fun': Math.round(def.effects.moodDelta * pot * 0.5) });
  }

  // Mark any matching active ailments as treated when a matching therapeutic med is taken
  const nextAilments = { ...st.ailments };
  const ailDefs = new Map(acuteAilmentDefsRegistry(game).map((a) => [a.id, a]));
  for (const [aid, active] of Object.entries(nextAilments)) {
    const ad = ailDefs.get(aid);
    if (ad?.treatedBySubstances?.includes(def.id)) {
      nextAilments[aid] = { ...active, treated: true };
    }
  }

  saveMedicalState(game, who, { ...st, doses: kept, electrolytes: nextElectrolytes, ailments: nextAilments });

  const stomachWarn = emptyStomach && (def.effects.stomachIrritationOnEmpty ?? 0) >= 8 ? ' (a light snack helps settle it on an empty stomach)' : '';
  const msg = `Took ${def.label}${stomachWarn}.`;
  if (!opts.silent && game.char(who).isPlayer) game.narrate(msg, 'info');
  return { ok: true, message: msg };
}

// ============================================================================
// Localized Anatomical Injuries & First-Aid / Physio Rehab
// ============================================================================

function injuryView(def: LocalizedInjuryDef, plan: RepairPlan): LocalizedInjuryDef {
  if (plan.tissue === 'living' || def.custom) return def;
  return {
    ...def,
    label: plan.tissue === 'gel' ? 'Gel disruption' : plan.tissue === 'mechanical' ? 'Component damage' : 'Structural damage',
    summary: 'Reduced function in the affected region.',
    visibleClue: 'moving a damaged area carefully',
    careHint: plan.rate ? 'Over time this area recovers. Manual repair also helps.' : 'This area needs manual repair.',
  };
}

export function inflictLocalizedInjury(
  game: Game,
  who: Id,
  defId: Id,
  opts: { severity?: 1 | 2 | 3; cause?: string; silent?: boolean } = {},
): { ok: boolean; injury?: ActiveLocalizedInjury; message: string } {
  const cfg = medicalConfigOf(game);
  if (!cfg.localizedInjuries) return { ok: false, message: 'Localized injuries are disabled.' };
  const def = injuryDefsRegistry(game).find((d) => d.id === defId);
  if (!def) return { ok: false, message: 'Unknown injury definition.' };
  const st = medicalStateOf(game, who);
  const existing = st.injuries[def.zoneId];
  const severity: 1 | 2 | 3 = opts.severity ?? 1;
  if (existing && existing.severity >= severity && existing.healProgress < 50) {
    return { ok: false, injury: existing, message: `${def.label} is already active on ${def.zoneId}.` };
  }
  const injury: ActiveLocalizedInjury = {
    defId: def.id,
    zoneId: def.zoneId,
    severity,
    startedAt: game.world.time,
    healProgress: 0,
    cause: opts.cause,
  };
  saveMedicalState(game, who, { ...st, injuries: { ...st.injuries, [def.zoneId]: injury } });
  const view = injuryView(def, zoneRepair(game, who, def.zoneId));
  const msg = `${view.label} (${BODY_ZONE_BY_ID[def.zoneId]?.shortLabel ?? def.zoneId}) — ${view.careHint}`;
  if (!opts.silent && game.char(who).isPlayer) game.narrate(msg, 'warn');
  return { ok: true, injury, message: msg };
}

export function applyFirstAid(
  game: Game,
  who: Id,
  zoneId: BodyZoneId,
  method: 'ice' | 'wrap' | 'physio-rehab' | 'repair',
): { ok: boolean; message: string } {
  const st = medicalStateOf(game, who);
  const inj = st.injuries[zoneId];
  if (!inj) return { ok: false, message: 'No active injury on that body zone.' };
  const def = injuryDefsRegistry(game).find((d) => d.id === inj.defId);
  if (!['ice', 'wrap', 'physio-rehab', 'repair'].includes(method)) return { ok: false, message: 'Unknown care method.' };
  const plan = zoneRepair(game, who, zoneId);
  const service = method === 'repair';
  if (service !== (plan.tissue !== 'living'))
    return { ok: false, message: service ? 'Use first aid for living tissue.' : 'This area needs a repair action.' };
  const now = game.world.time;
  const next: ActiveLocalizedInjury = { ...inj };
  if (method === 'ice') next.icedAt = now;
  if (method === 'wrap') next.wrappedAt = now;
  if (method === 'physio-rehab') next.physioPlanUntil = now + 4 * MINUTES_PER_DAY;
  const [progress, minutes, verb] = (
    {
      ice: [12, 10, 'Iced'],
      wrap: [10, 5, 'Wrapped'],
      'physio-rehab': [24, 25, 'Completed rehab for'],
      repair: [35, 25, 'Repaired'],
    } as const
  )[method];
  next.healProgress = clamp(next.healProgress + progress);
  const injuries = { ...st.injuries, [zoneId]: next };
  if (next.healProgress >= 100) delete injuries[zoneId];
  // Commit before advancing. A medical tick during care may also update
  // other injuries, doses or ailments and must never be overwritten.
  saveMedicalState(game, who, { ...st, injuries });
  game.advance(minutes);
  const remaining = medicalStateOf(game, who).injuries[zoneId];
  const label = service ? zoneId : (def?.label ?? zoneId);
  const msg = remaining
    ? `${verb} your ${label} (${Math.round(remaining.healProgress)}% ${service ? 'repaired' : 'healed'}).`
    : `${label} has fully ${service ? 'recovered' : 'healed'} after care!`;
  if (game.char(who).isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

// ============================================================================
// Acute Ailments, Clinical Triage, Prescriptions & Vaccines
// ============================================================================

export function contractAcuteAilment(
  game: Game,
  who: Id,
  defId: Id,
  opts: { severity?: 1 | 2 | 3; from?: Id; silent?: boolean } = {},
): { ok: boolean; message: string } {
  const cfg = medicalConfigOf(game);
  if (!cfg.acuteIllnesses) return { ok: false, message: 'Acute illnesses are disabled.' };
  const def = acuteAilmentDefsRegistry(game).find((d) => d.id === defId);
  if (!def) return { ok: false, message: 'Unknown ailment.' };
  if (!def.custom && BUILTIN_AILMENT_DEFS.some((d) => d.id === def.id) && repairPlanOf(game, who).tissue !== 'living')
    return { ok: false, message: 'This ailment requires compatible living tissue.' };
  const st = medicalStateOf(game, who);
  if (st.ailments[def.id]) return { ok: false, message: `Already experiencing ${def.label}.` };
  if (def.vaccineId && (st.vaccines[def.vaccineId] ?? 0) > game.world.time) {
    return { ok: false, message: `Protected by vaccination against ${def.label}.` };
  }
  const severity: 1 | 2 | 3 = opts.severity ?? 1;
  const hoursLeft = Math.round(def.baseDurationHours * (0.75 + severity * 0.25));
  const next: ActiveAcuteAilment = { defId: def.id, startedAt: game.world.time, hoursLeft, severity, from: opts.from };
  saveMedicalState(game, who, { ...st, ailments: { ...st.ailments, [def.id]: next } });
  const msg = `Coming down with ${def.label} — ${def.careHint}`;
  if (!opts.silent && game.char(who).isPlayer) game.narrate(msg, 'warn');
  return { ok: true, message: msg };
}

export function administerVaccine(game: Game, who: Id, vaccineId = 'vac.seasonal-flu', cost = 15): { ok: boolean; message: string } {
  if (cost > 0 && game.stat(who, 'money') < cost) return { ok: false, message: `Need ${money(cost, { compact: true })} for vaccination.` };
  if (cost > 0) pay(game, who, -cost, { with: 'Clinic Vaccination', category: 'health', note: 'Seasonal flu & viral vaccine' });
  const st = medicalStateOf(game, who);
  const until = game.world.time + 60 * MINUTES_PER_DAY;
  saveMedicalState(game, who, { ...st, vaccines: { ...st.vaccines, [vaccineId]: until } });
  const c = game.char(who);
  if (vaccineId === 'vac.seasonal-flu') {
    game.emit('medical.flu-immune', { who, until });
  }
  game.advance(15);
  const msg = `Received Seasonal Flu Vaccine — immune protection active for 60 days.`;
  if (c.isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** Full clinical triage & diagnosis at any clinic/hospital: diagnoses ailments, writes prescriptions & physio plans. */
export function runClinicalTriageAndDiagnose(
  game: Game,
  who: Id,
  fee = 25,
): { ok: boolean; diagnosed: string[]; prescriptionsIssued: PrescriptionOrder[]; message: string } {
  if (fee > 0 && game.stat(who, 'money') < fee)
    return { ok: false, diagnosed: [], prescriptionsIssued: [], message: `Need ${money(fee, { compact: true })} for clinic triage.` };
  if (fee > 0) pay(game, who, -fee, { with: 'Clinic Triage & Exam', category: 'health', note: 'Medical diagnosis & care plan' });

  const st = medicalStateOf(game, who);
  const ailDefs = new Map(acuteAilmentDefsRegistry(game).map((a) => [a.id, a]));
  const subDefs = new Map(substanceDefsRegistry(game).map((s) => [s.id, s]));
  const diagnosed: string[] = [];
  const issued: PrescriptionOrder[] = [];
  const nextAilments = { ...st.ailments };
  const nextRx = [...st.prescriptions];

  for (const [aid, act] of Object.entries(nextAilments)) {
    const ad = ailDefs.get(aid);
    if (!ad) continue;
    diagnosed.push(ad.label);
    // Dental toothache resolves directly with in-clinic care; others get diagnosis + prescription if applicable
    if (ad.category === 'dental') {
      delete nextAilments[aid];
      continue;
    }
    nextAilments[aid] = { ...act, diagnosed: true, treated: true, hoursLeft: Math.max(4, Math.round(act.hoursLeft * 0.72)) };
    if (ad.prescriptionSubstanceId && !nextRx.some((r) => r.substanceId === ad.prescriptionSubstanceId && !r.filled)) {
      const sd = subDefs.get(ad.prescriptionSubstanceId);
      if (sd) {
        const order: PrescriptionOrder = {
          id: `rx-${game.world.time}-${nextRx.length + 1}`,
          substanceId: sd.id,
          label: sd.label,
          forAilmentId: ad.id,
          prescribedAt: game.world.time,
          refillsLeft: 1,
          filled: false,
          instructions: `Take ${sd.standardDose}${sd.unit} as prescribed for ${ad.label}.`,
          cost: sd.pharmacyPrice ?? 14,
        };
        nextRx.push(order);
        issued.push(order);
      }
    }
  }

  // Upgrade any active localized injuries onto a supervised Physio Rehab Plan (+45% heal speed)
  const nextInjuries = { ...st.injuries };
  const injDefs = new Map(injuryDefsRegistry(game).map((i) => [i.id, i]));
  for (const [zid, inj] of Object.entries(nextInjuries)) {
    if (zoneRepair(game, who, zid).tissue !== 'living') {
      diagnosed.push(zid + ' (manual repair available)');
      continue;
    }
    nextInjuries[zid] = { ...inj, physioPlanUntil: game.world.time + 7 * MINUTES_PER_DAY, healProgress: clamp(inj.healProgress + 16) };
    diagnosed.push(`${injDefs.get(inj.defId)?.label ?? zid} (Physio plan)`);
  }

  saveMedicalState(game, who, { ...st, ailments: nextAilments, injuries: nextInjuries, prescriptions: nextRx });
  game.advance(30);

  const summary =
    diagnosed.length > 0
      ? `Clinic exam complete: assessed ${diagnosed.join(', ')}${issued.length ? ` · Prescribed ${issued.map((r) => r.label).join(', ')} (pick up at Pharmacy)` : ''}.`
      : `Clinic triage complete: vitals steady (${st.coreTempC.toFixed(1)}°C, electrolytes ${Math.round(st.electrolytes)}%), no acute infections found.`;
  if (game.char(who).isPlayer) game.narrate(summary, 'good');
  return { ok: true, diagnosed, prescriptionsIssued: issued, message: summary };
}

export function fillPrescription(game: Game, who: Id, rxId: Id): { ok: boolean; message: string } {
  const st = medicalStateOf(game, who);
  const idx = st.prescriptions.findIndex((r) => r.id === rxId && !r.filled);
  if (idx < 0) return { ok: false, message: 'Prescription not found or already filled.' };
  const rx = st.prescriptions[idx]!;
  if (game.stat(who, 'money') < rx.cost) return { ok: false, message: `Need ${money(rx.cost, { compact: true })} to pick up ${rx.label}.` };
  pay(game, who, -rx.cost, { with: 'Pharmacy Prescription', category: 'health', note: rx.label });
  const nextRx = st.prescriptions.map((r, i) => (i === idx ? { ...r, filled: true } : r));
  saveMedicalState(game, who, { ...st, prescriptions: nextRx });
  takeSubstance(game, who, rx.substanceId, { silent: true });
  game.advance(10);
  const msg = `Picked up and started ${rx.label} from the pharmacy (${money(rx.cost, { compact: true })}).`;
  if (game.char(who).isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

// ============================================================================
// Hourly Physiology Step (Shared by Player AND NPCs!)
// ============================================================================

export function recordSleepSession(game: Game, who: Id, sleepHours: number): { quality: number; sleepDebtHours: number } {
  const cfg = medicalConfigOf(game);
  const st = medicalStateOf(game, who);
  if (!cfg.sleepAndWeather) return { quality: 85, sleepDebtHours: 0 };

  const activeSubs = activeSubstancesOf(game, who);
  let substancePenalty = 0;
  for (const s of activeSubs) {
    substancePenalty += (s.def.effects.sleepPenalty ?? 0) * s.level * cfg.substancePotencyMult;
  }
  const vit = vitalsOf(game, who);
  const cortisolPenalty = Math.max(0, (vit.hormones.cortisol - 55) * 0.45);
  const quality = clamp(88 - substancePenalty * cfg.sleepSensitivityMult - cortisolPenalty, 28, 98);
  const effectiveHours = sleepHours * (0.65 + (quality / 100) * 0.42);
  const nextDebt = clamp(Math.max(0, st.sleepDebtHours + (7.5 - effectiveHours) * 0.55), 0, 18);

  saveMedicalState(game, who, { ...st, lastSleepQuality: Math.round(quality), sleepDebtHours: Math.round(nextDebt * 10) / 10 });
  return { quality: Math.round(quality), sleepDebtHours: Math.round(nextDebt * 10) / 10 };
}

export function stepCharacterMedicalHour(game: Game, who: Id, hours = 1): void {
  const cfg = medicalConfigOf(game);
  const c = game.world.characters[who];
  if (!c) return;
  const st = medicalStateOf(game, who);
  const now = game.world.time;
  const subs = activeSubstancesOf(game, who);
  const defsSub = new Map(substanceDefsRegistry(game).map((d) => [d.id, d]));
  const defsInj = new Map(injuryDefsRegistry(game).map((d) => [d.id, d]));
  const defsAil = new Map(acuteAilmentDefsRegistry(game).map((d) => [d.id, d]));

  let changed = false;

  // 1. Prune only genuinely expired post-peak doses
  const keptDoses = st.doses.filter((d) => {
    const df = defsSub.get(d.id);
    if (!df) return false;
    return now - d.takenAt <= (d.absorption?.peak ?? df.peakMinutes) || dosePlasmaLevel(df, d, now) > 0;
  });
  if (keptDoses.length !== st.doses.length) changed = true;

  // Compute active therapeutic effects
  let feverRelief = 0;
  let allergyRelief = 0;
  let antibioticBonus = 1;
  for (const s of subs) {
    const p = s.level * cfg.substancePotencyMult;
    feverRelief += (s.def.effects.feverRelief ?? 0) * p;
    allergyRelief += (s.def.effects.allergyRelief ?? 0) * p;
    if (s.def.effects.infectionClearRate) antibioticBonus = Math.max(antibioticBonus, 1 + (s.def.effects.infectionClearRate - 1) * Math.min(1.2, p));
  }

  // 2. Progress Localized Injuries
  const nextInjuries = { ...st.injuries };
  if (cfg.localizedInjuries && Object.keys(nextInjuries).length > 0) {
    let proteinBoost: number | undefined;
    for (const [zid, inj] of Object.entries(nextInjuries)) {
      const def = defsInj.get(inj.defId);
      const baseHrs = (def?.baseHealHours ?? 42) * (0.7 + inj.severity * 0.35);
      const iced = inj.icedAt !== undefined && now - inj.icedAt <= 6 * 60 ? 1.25 : 1;
      const wrapped = inj.wrappedAt !== undefined && now - inj.wrappedAt <= 12 * 60 ? 1.15 : 1;
      const physio = inj.physioPlanUntil !== undefined && inj.physioPlanUntil > now ? 1.45 : 1;
      const plan = zoneRepair(game, who, zid);
      if (!plan.rate) continue;
      if (plan.tissue === 'living' && proteinBoost === undefined) proteinBoost = vitalsOf(game, who).nutrients.protein >= 60 ? 1.15 : 0.95;
      const support = plan.tissue === 'living' ? (proteinBoost ?? 1) * iced * wrapped * physio : 1;
      const deltaPct = (100 / baseHrs) * hours * cfg.recoverySpeedMult * plan.rate * support;
      const nextProg = inj.healProgress + deltaPct;
      changed = true;
      if (nextProg >= 100) {
        delete nextInjuries[zid];
        if (c.isPlayer)
          game.narrate(plan.tissue === 'living' ? `Your ${def?.label ?? zid} has fully healed.` : `Your ${zid} have recovered.`, 'good');
      } else {
        nextInjuries[zid] = { ...inj, healProgress: clamp(nextProg) };
      }
    }
  }

  // 3. Progress Acute Ailments & Compute Fever
  const nextAilments = { ...st.ailments };
  let feverDelta = 0;
  if (cfg.acuteIllnesses && Object.keys(nextAilments).length > 0) {
    for (const [aid, act] of Object.entries(nextAilments)) {
      const def = defsAil.get(aid);
      const clearRate =
        cfg.recoverySpeedMult *
        (def?.category === 'bacterial' ? antibioticBonus : 1) *
        (def?.category === 'allergy' && allergyRelief >= 40 ? 2.2 : 1) *
        (act.treated ? 1.25 : 1);
      const rem = act.hoursLeft - hours * clearRate;
      changed = true;
      if (rem <= 0) {
        delete nextAilments[aid];
        if (c.isPlayer) game.narrate(`Recovered from ${def?.label ?? aid}.`, 'good');
      } else {
        nextAilments[aid] = { ...act, hoursLeft: Math.round(rem * 10) / 10 };
        if (def) {
          const reducedFever = Math.max(0, def.feverC * (1 - Math.min(0.75, feverRelief / 100)));
          feverDelta += reducedFever;
          if (c.isPlayer && def.fatiguePerHour > 0) {
            game.addStats(who, { 'need.energy': -Math.round(def.fatiguePerHour * hours * 0.4) });
          }
        }
      }
    }
  }

  // 4. Fever, heat & sleep debt (keeping warm is in warmth.ts)
  let nextTemp = st.coreTempC;
  let nextElec = st.electrolytes;
  let nextDebt = st.sleepDebtHours;
  if (cfg.sleepAndWeather) {
    const hotExposed = airTemp(game, who) >= HOT;
    const settled = NORMAL_TEMP + feverDelta + (hotExposed ? 0.35 : 0);
    // Someone who is cold gets colder or warms up by the half-hour, in warmth.ts.
    const targetTemp = settled <= NORMAL_TEMP && st.coreTempC < NORMAL_TEMP ? st.coreTempC : settled;
    nextTemp = Math.round((st.coreTempC + (targetTemp - st.coreTempC) * Math.min(1, 0.45 * hours)) * 10) / 10;
    if (hotExposed || feverDelta > 0.2) {
      const elecDrain = (hotExposed ? 2.8 : 1.4) * hours;
      nextElec = Math.round(clamp(st.electrolytes - elecDrain));
    }

    // Late-night waking adds mild sleep debt (between 01:00 and 04:30) when player is awake
    const mod = minuteOfDay(now);
    if (c.isPlayer && mod >= 60 && mod < 270 && game.stat(who, 'need.energy') < 70) {
      nextDebt = Math.round(clamp(st.sleepDebtHours + 0.35 * hours * cfg.sleepSensitivityMult, 0, 18) * 10) / 10;
    }
    if (nextTemp !== st.coreTempC || Math.abs(nextElec - st.electrolytes) >= 2 || nextDebt !== st.sleepDebtHours) {
      changed = true;
    }
  }

  if (changed) {
    saveMedicalState(game, who, {
      ...st,
      doses: keptDoses,
      injuries: nextInjuries,
      ailments: nextAilments,
      coreTempC: nextTemp,
      electrolytes: nextElec,
      sleepDebtHours: nextDebt,
      lastUpdatedAt: now,
    });
  }
}

/** What their body temperature is heading for, when the cold is pulling it down by `chill` degrees. */
export function settledTemp(game: Game, who: Id, chill: number): number {
  const defs = acuteAilmentDefsRegistry(game);
  const potency = medicalConfigOf(game).substancePotencyMult;
  const eased = activeSubstancesOf(game, who).reduce((sum, s) => sum + (s.def.effects.feverRelief ?? 0) * s.level * potency, 0);
  const relief = 1 - Math.min(0.75, eased / 100);
  const fever = Object.keys(medicalStateOf(game, who).ailments).reduce((sum, a) => sum + (defs.find((d) => d.id === a)?.feverC ?? 0) * relief, 0);
  return NORMAL_TEMP + Math.max(0, fever) + (airTemp(game, who) >= HOT ? 0.35 : 0) - chill;
}

export function setCoreTemp(game: Game, who: Id, to: number): void {
  saveMedicalState(game, who, { ...medicalStateOf(game, who), coreTempC: Math.round(to * 100) / 100 });
}

export interface MedicalOverviewReport {
  config: MedicalSimConfig;
  state: CharacterMedicalState;
  activeSubstances: ActiveSubstanceView[];
  activeInjuries: { injury: ActiveLocalizedInjury; def: LocalizedInjuryDef; repair: RepairPlan }[];
  activeAilments: { ailment: ActiveAcuteAilment; def: AcuteAilmentDef }[];
  pendingPrescriptions: PrescriptionOrder[];
  fluVaccinated: boolean;
  tempLabel: string;
  sleepLabel: string;
}

export function medicalOverviewReport(game: Game, who: Id): MedicalOverviewReport {
  const config = medicalConfigOf(game);
  const state = medicalStateOf(game, who);
  const injDefs = new Map(injuryDefsRegistry(game).map((d) => [d.id, d]));
  const ailDefs = new Map(acuteAilmentDefsRegistry(game).map((d) => [d.id, d]));

  const activeInjuries = Object.values(state.injuries)
    .map((injury) => ({ injury, def: injDefs.get(injury.defId) }))
    .filter((x): x is { injury: ActiveLocalizedInjury; def: LocalizedInjuryDef } => !!x.def)
    .map(({ injury, def }) => {
      const repair = zoneRepair(game, who, injury.zoneId);
      return { injury, def: injuryView(def, repair), repair };
    });

  const activeAilments = Object.values(state.ailments)
    .map((ailment) => ({ ailment, def: ailDefs.get(ailment.defId) }))
    .filter((x): x is { ailment: ActiveAcuteAilment; def: AcuteAilmentDef } => !!x.def);

  const tempLabel =
    state.coreTempC >= 38.0
      ? 'Feverish'
      : state.coreTempC >= 37.4
        ? 'Warm'
        : state.coreTempC <= 35.3
          ? 'Dangerously cold'
          : state.coreTempC <= 36.4
            ? 'Chilled'
            : 'Normal';
  const sleepLabel =
    state.sleepDebtHours >= 6
      ? 'Heavy sleep debt'
      : state.sleepDebtHours >= 3
        ? 'Mild sleep debt'
        : state.lastSleepQuality >= 80
          ? 'Well rested'
          : 'Rested';

  return {
    config,
    state,
    activeSubstances: activeSubstancesOf(game, who),
    activeInjuries,
    activeAilments,
    pendingPrescriptions: state.prescriptions.filter((p) => !p.filled),
    fluVaccinated: (state.vaccines['vac.seasonal-flu'] ?? 0) > game.world.time,
    tempLabel,
    sleepLabel,
  };
}

export function registerMedicalSimSystem(api: ModApi): void {
  api.defineRegistry<LocalizedInjuryDef>(INJURY_REG);
  for (const d of BUILTIN_INJURY_DEFS) registerInjuryDef(api, d);

  api.defineRegistry<SubstanceDef>(SUBSTANCE_REG);
  for (const d of BUILTIN_SUBSTANCE_DEFS) registerSubstanceDef(api, d);

  api.defineRegistry<AcuteAilmentDef>(AILMENT_REG);
  for (const d of BUILTIN_AILMENT_DEFS) registerAcuteAilmentDef(api, d);

  api.event<{ config: Json }>({
    id: 'medical.config',
    reduce(world, d) {
      world.flags.medicalConfig = structuredClone(d.config);
    },
    describe: () => null,
  });

  api.event<{ defs: Json }>({
    id: 'medical.custom-defs',
    reduce(world, d) {
      world.flags.medicalCustomDefs = structuredClone(d.defs);
    },
    describe: () => null,
  });

  api.event<{ who: Id; state: Json }>({
    id: 'medical.update',
    noise: true,
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.medicalState = structuredClone(d.state);
    },
    describe: () => null,
  });

  api.event<{ who: Id; until: number }>({
    id: 'medical.flu-immune',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.fluImmune = d.until;
    },
    describe: () => null,
  });

  // Register OTC Pharmacy Items for built-in OTC substances (skipping any already registered by chronic conditions)
  for (const sub of BUILTIN_SUBSTANCE_DEFS) {
    if (!sub.pharmacyPrice || sub.requiresPrescription) continue;
    const itemId = `med.${sub.id.replace(/^sub\./, '')}`;
    try {
      api.item({
        id: itemId,
        label: sub.label,
        price: sub.pharmacyPrice,
        size: 'tiny',
        weightKg: 0.1,
        tags: ['health', 'medicine', 'sold:pharmacy'],
        description: sub.summary,
      });
    } catch {
      /* item already registered by another subsystem */
    }
  }

  // 3-hourly player medical simulation tick (zero-event fast path when healthy & steady)
  api.system({
    id: 'core-life.medical-sim-tick',
    each: 'player',
    every: 180,
    run(game) {
      stepCharacterMedicalHour(game, game.player.id, 3);

      // Gentle deterministic daily tension headache check when severe sleep debt + dehydration combine
      if (minuteOfDay(game.world.time) < 180 && dayOf(game.world.time) > 0) {
        const cfg = medicalConfigOf(game);
        if (cfg.acuteIllnesses) {
          const st = medicalStateOf(game, game.player.id);
          const vit = vitalsOf(game, game.player.id);
          if (st.sleepDebtHours >= 8 && vit.nutrients.hydration < 35 && !st.ailments['ail.tension-headache']) {
            contractAcuteAilment(game, game.player.id, 'ail.tension-headache', { severity: 1 });
          }
        }
      }
    },
  });
}
