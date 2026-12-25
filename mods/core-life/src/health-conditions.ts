// Universal, Modular Chronic Health Conditions Registry & Simulation Engine.
// Any mod can register new chronic conditions via `registerChronicCondition(api, def)` or
// `api.registry<ChronicConditionDef>('chronic-conditions').register(...)` and automatically get:
//   - Toggleable character health profile (zero-friction on existing saves)
//   - Deterministic hourly trigger evaluation & gentle passive recovery
//   - Daily preventive & fast-acting rescue medications with pharmacy refills
//   - Automatic HUD/dashboard rendering & GP clinic checkup integration.

import { weatherOver } from './grounds';
import { minuteOfDay, type Game, type Id, type Json, type ModApi, type SimModifier } from '@lifesim/engine';
import { environmentOf, triggerPressure, type TriggerRule } from './environment';
import { absorbNutrients, setDiabetesMode, vitalsOf } from './food-health';
import { customMedicalDefsOf, medicalConfigOf, takeSubstance, type CustomConditionSpec } from './medical-sim';
import { microNeedsOf, microNeedsEnabled, type MicroNeedId } from './micro-needs';

export type ChronicCategory =
  'neurodivergent' | 'mental' | 'reproductive' | 'respiratory' | 'neurological' | 'digestive' | 'endocrine' | 'cardio' | 'musculoskeletal';

export const CHRONIC_CATEGORIES: readonly { id: ChronicCategory; label: string }[] = [
  { id: 'neurodivergent', label: 'Neurodivergent & Sensory' },
  { id: 'mental', label: 'Mental Health' },
  { id: 'reproductive', label: 'Reproductive & Cycle' },
  { id: 'respiratory', label: 'Airway, Allergy & Skin' },
  { id: 'neurological', label: 'Neurological & Sleep' },
  { id: 'digestive', label: 'Digestive & Blood' },
  { id: 'endocrine', label: 'Endocrine' },
  { id: 'cardio', label: 'Cardiovascular' },
  { id: 'musculoskeletal', label: 'Pain & Mobility' },
];

export interface ActiveChronicState {
  /** Current flare buildup (0..100; >= 60 triggers flare condition; <= 35 clears). */
  flare: number;
  /** Last game minute daily preventive med/routine was taken. */
  lastDailyAt?: number;
  /** Last game minute rescue action/med was used. */
  lastRescueAt?: number;
  /** Remaining doses of daily med on hand. */
  dailyDosesLeft: number;
  /** Remaining uses of rescue med on hand. */
  rescueDosesLeft: number;
  /**
   * Flaring right now, for conditions whose flare has no registered engine condition (custom ones from a medical
   * pack): set at flare >= 60, cleared at <= 35. Their effects apply as live modifiers instead.
   */
  flaring?: boolean;
}

export interface ChronicTriggerDef {
  /** Short human-readable trigger name shown in UI (e.g. "Cold / windy weather"). */
  label: string;
  /** Hourly flare pressure contributed when active (0 = inactive, typically 8..28). */
  pressure: (game: Game, who: Id, state: ActiveChronicState) => number;
}

export interface ChronicMedSpec {
  label: string;
  /** Pharmacy refill item id (`sold:pharmacy`). Omit for non-medication routines (e.g. grounding/stretching). */
  itemId?: Id;
  /** Optional item definition registered automatically if not already present. */
  itemDef?: {
    label: string;
    price: number;
    description: string;
  };
  dosesPerPack?: number;
  starterDoses?: number;
  intervalHours?: number;
  minutes?: number;
  narration: string;
  /** Optional custom physiological effect when taken. */
  onUse?: (game: Game, who: Id) => void;
}

export interface ChronicConditionDef {
  id: Id;
  label: string;
  category: ChronicCategory;
  summary: string;
  careTips: string;
  /** Optional authentic strength or positive trait paired with this condition. */
  strengthNote?: string;
  baseline?: Omit<SimModifier, 'label'>;
  linkedNeeds?: string[];
  dailyMed?: ChronicMedSpec;
  rescueAction?: ChronicMedSpec & { reliefAmount?: number };
  flareCondition: {
    id: Id;
    label: string;
    description: string;
    mood: number;
    drains?: Record<string, number>;
    remedyHint: string;
    /** Action time multipliers by category while flaring (defaults from the category profile). */
    minutes?: Record<string, number>;
    /** Micro-need drain multipliers while flaring (defaults from the category profile). */
    microNeeds?: Partial<Record<MicroNeedId, number>>;
  };
  /** Optional positive engine condition granted automatically when well-managed (flare <= 25). */
  managedBonus?: {
    id: Id;
    label: string;
    description: string;
    mood?: number;
    drains?: Record<string, number>;
  };
  triggers: ChronicTriggerDef[];
  environmentTriggers?: TriggerRule[];
  /** Hourly flare reduction when triggers are quiet (default 9). */
  baseRecoveryPerHour?: number;
  /** Multiplier on trigger pressure when daily preventive med is active (default 0.35). */
  dailyProtectionMult?: number;
  /** Optional custom clinic summary line. */
  clinicNote?: (game: Game, who: Id, state: ActiveChronicState) => string;
}

export type ChronicHealthMap = Record<Id, ActiveChronicState>;

const REGISTRY_ID = 'chronic-conditions';

/**
 * How each kind of condition shapes an ordinary day during a flare (never Work: shifts are fixed hours, paid by time), so every built-in, modded and custom condition
 * affects action time and micro-needs consistently. A def's own `flareCondition.minutes` / `microNeeds` win.
 */
export const CHRONIC_CATEGORY_PROFILES: Readonly<
  Record<ChronicCategory, { minutes: Record<string, number>; microNeeds: Partial<Record<MicroNeedId, number>>; note: string }>
> = {
  neurodivergent: {
    minutes: { Social: 1.15, Talk: 1.1 },
    microNeeds: { 'sensory-load': 1.6, 'executive-spoons': 1.3, 'social-battery': 1.25 },
    note: 'Busy places tire faster; quiet time matters more.',
  },
  mental: {
    minutes: { Learning: 1.15, Social: 1.1 },
    microNeeds: { 'executive-spoons': 1.3, 'social-battery': 1.2 },
    note: 'Focus takes longer; fresh air and quiet help.',
  },
  reproductive: {
    minutes: { Fitness: 1.25 },
    microNeeds: { 'pain-mobility': 1.4 },
    note: 'Warmth, water and gentler exercise help.',
  },
  respiratory: {
    minutes: { Fitness: 1.3, Travel: 1.1, Movement: 1.1 },
    microNeeds: { 'airway-comfort': 1.4 },
    note: 'Exertion and travel take longer.',
  },
  neurological: {
    minutes: { Learning: 1.2, Phone: 1.15 },
    microNeeds: { 'sensory-load': 1.5, 'executive-spoons': 1.2 },
    note: 'Screens, light and noise weigh more.',
  },
  digestive: { minutes: { Travel: 1.05 }, microNeeds: { 'pain-mobility': 1.3 }, note: 'More restroom breaks and water.' },
  endocrine: { minutes: { Fitness: 1.15 }, microNeeds: { 'executive-spoons': 1.3 }, note: 'Thirst and restroom breaks come sooner.' },
  cardio: {
    minutes: { Fitness: 1.3, Travel: 1.15, Movement: 1.15 },
    microNeeds: { 'pain-mobility': 1.3 },
    note: 'Pace yourself: exertion takes longer.',
  },
  musculoskeletal: {
    minutes: { Fitness: 1.35, Travel: 1.2, Movement: 1.2 },
    microNeeds: { 'pain-mobility': 1.6 },
    note: 'Stiffness builds: gentle movement and warmth help.',
  },
};

/** Action time multipliers during a flare of `def` (its own, else its category's). */
export function flareTimeMultipliers(def: ChronicConditionDef): Record<string, number> {
  return def.flareCondition.minutes ?? CHRONIC_CATEGORY_PROFILES[def.category]?.minutes ?? {};
}

/** Micro-need drain multipliers during a flare of `def` (its own, else its category's). */
export function flareMicroNeedMultipliers(def: ChronicConditionDef): Partial<Record<MicroNeedId, number>> {
  if (def.linkedNeeds) return Object.fromEntries(def.linkedNeeds.map((id) => [id, def.flareCondition.microNeeds?.[id] ?? 1.3]));
  if (def.flareCondition.microNeeds) return def.flareCondition.microNeeds;
  if (def.id === 'adhd') return { 'dopamine-drive': 1.5, 'executive-spoons': 1.3 };
  if (def.id.startsWith('diabetes-type')) return { 'glycemic-stability': 1.5 };
  if (['atopic-eczema', 'psoriasis'].includes(def.id)) return { 'sensory-load': 1.3 };
  return CHRONIC_CATEGORY_PROFILES[def.category]?.microNeeds ?? {};
}

/** Every registered (built-in, modded or custom) mental-health or neurodivergent condition id. */
export function mentalAndNeuroConditionIds(game: Game): Id[] {
  return chronicConditionsRegistry(game)
    .filter((d) => d.category === 'mental' || d.category === 'neurodivergent')
    .map((d) => d.id);
}
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

export function customSpecToChronicDef(spec: CustomConditionSpec): ChronicConditionDef {
  const triggerPressure: ChronicTriggerDef =
    spec.triggerKind === 'crowds'
      ? {
          label: 'Busy or loud space',
          pressure: (g, who) => (crowdCount(g, who) >= 3 || isNoisyVenue(g, who) ? 18 : 0),
        }
      : spec.triggerKind === 'sleep-debt'
        ? {
            label: 'Low sleep / fatigue',
            pressure: (g, who) => (g.stat(who, 'need.energy') < 34 ? 18 : 0),
          }
        : spec.triggerKind === 'weather'
          ? {
              label: 'Harsh weather',
              pressure: (g) => (isColdOrWet(g) ? 16 : 0),
            }
          : spec.triggerKind === 'hunger'
            ? {
                label: 'Skipped meals',
                pressure: (g, who) => (g.stat(who, 'need.food') < 30 ? 18 : 0),
              }
            : spec.triggerKind === 'fatigue'
              ? {
                  label: 'Overexertion',
                  pressure: (g, who) => (g.stat(who, 'need.energy') < 28 ? 18 : 0),
                }
              : {
                  label: 'High stress',
                  pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 58 ? 18 : 0),
                };

  return {
    id: spec.id,
    label: spec.label,
    category: spec.category,
    summary: spec.summary,
    careTips: spec.careTips,
    strengthNote: spec.strengthNote,
    baseline: spec.baseline,
    ...(spec.dailyMedLabel
      ? {
          dailyMed: {
            label: spec.dailyMedLabel,
            minutes: 3,
            narration: `Completed daily care (${spec.dailyMedLabel}) for ${spec.label}.`,
          },
        }
      : {}),
    ...(spec.rescueLabel
      ? {
          rescueAction: {
            label: spec.rescueLabel,
            minutes: 5,
            reliefAmount: 65,
            narration: `Used ${spec.rescueLabel} to ease ${spec.label} symptoms.`,
          },
        }
      : {}),
    flareCondition: {
      id: `flare.${spec.id}`,
      label: `${spec.label} flare`,
      description: `Heightened ${spec.label.toLowerCase()} symptoms — rest or coping tools help.`,
      mood: -Math.abs(spec.flareMoodPenalty ?? 6),
      ...(spec.flareDrains && Object.keys(spec.flareDrains).length ? { drains: spec.flareDrains } : {}),
      ...(spec.flareMinutes && Object.keys(spec.flareMinutes).length ? { minutes: spec.flareMinutes } : {}),
      ...(spec.flareMicroNeeds && Object.keys(spec.flareMicroNeeds).length
        ? { microNeeds: spec.flareMicroNeeds as Partial<Record<MicroNeedId, number>> }
        : {}),
      remedyHint: spec.careTips,
    },
    triggers: [triggerPressure],
  };
}

export interface ConditionEffectChip {
  kind: 'mood' | 'drain' | 'buff';
  label: string;
  detail: string;
}

export interface ConditionEffectsSummary {
  linkedNeeds: string[];
  baselineLabel: string;
  symptomName: string;
  symptomDesc: string;
  flareChips: ConditionEffectChip[];
  buffChips: ConditionEffectChip[];
  triggerLabels: string[];
  dailyEffect: string | null;
  rescueEffect: string | null;
  recoveryLabel: string;
  /** How a flare shapes an ordinary day (from the category profile), e.g. "Exertion and travel take longer." */
  dayNote: string;
}

const STAT_LABEL_MAP: Record<string, string> = {
  'need.energy': 'Energy',
  'need.food': 'Food',
  'need.fun': 'Fun',
  'need.social': 'Social',
  'need.hygiene': 'Hygiene',
  'fresh-air': 'Fresh air',
  'eye-rest': 'Eye rest',
  quiet: 'Quiet time',
  bladder: 'Bathroom',
};

function humanizeStatKey(key: string): string {
  if (STAT_LABEL_MAP[key]) return STAT_LABEL_MAP[key]!;
  const tail = key.split('.').pop() ?? key;
  return tail.charAt(0).toUpperCase() + tail.slice(1).replace(/[-_]/g, ' ');
}

/** Universal data-driven summary of any built-in or custom/modded ChronicConditionDef. */
export function describeConditionEffects(def: ChronicConditionDef): ConditionEffectsSummary {
  const flareChips: ConditionEffectChip[] = [];
  if (def.flareCondition.mood !== 0) {
    flareChips.push({
      kind: 'mood',
      label: `Mood ${def.flareCondition.mood}`,
      detail: `${def.flareCondition.label}: ${def.flareCondition.mood} Mood while flaring`,
    });
  }
  for (const [stat, mult] of Object.entries(def.flareCondition.drains ?? {})) {
    if (typeof mult !== 'number' || Math.abs(mult - 1) < 0.01) continue;
    const name = humanizeStatKey(stat);
    if (mult > 1) {
      const pct = Math.round((mult - 1) * 100);
      flareChips.push({
        kind: 'drain',
        label: `${name} -${pct}%`,
        detail: `${name} drains ${pct}% faster during a flare`,
      });
    } else {
      const pct = Math.round((1 - mult) * 100);
      flareChips.push({
        kind: 'buff',
        label: `${name} +${pct}% steady`,
        detail: `${name} drains ${pct}% slower`,
      });
    }
  }

  for (const [cat, mult] of Object.entries(flareTimeMultipliers(def))) {
    if (typeof mult !== 'number' || Math.abs(mult - 1) < 0.01) continue;
    const pct = Math.round(Math.abs(mult - 1) * 100);
    const what = cat === '*' ? 'Everything' : cat;
    flareChips.push({
      kind: mult > 1 ? 'drain' : 'buff',
      label: `${what} ${mult > 1 ? '+' : '-'}${pct}% time`,
      detail: `${what === 'Everything' ? 'Every activity' : `${cat} activities`} take ${pct}% ${mult > 1 ? 'longer' : 'less time'} during a flare`,
    });
  }
  for (const [need, mult] of Object.entries(flareMicroNeedMultipliers(def))) {
    if (typeof mult !== 'number' || Math.abs(mult - 1) < 0.01) continue;
    const name = humanizeStatKey(need);
    const pct = Math.round(Math.abs(mult - 1) * 100);
    flareChips.push({
      kind: mult > 1 ? 'drain' : 'buff',
      label: `${name} need ${mult > 1 ? '+' : '-'}${pct}%`,
      detail: `${name} runs down ${pct}% ${mult > 1 ? 'faster' : 'slower'} during a flare`,
    });
  }

  const buffChips: ConditionEffectChip[] = [];
  if (def.managedBonus) {
    if ((def.managedBonus.mood ?? 0) > 0) {
      buffChips.push({
        kind: 'buff',
        label: `Steady Mood +${def.managedBonus.mood}`,
        detail: `${def.managedBonus.label}: +${def.managedBonus.mood} Mood when well-managed`,
      });
    }
    for (const [stat, mult] of Object.entries(def.managedBonus.drains ?? {})) {
      if (typeof mult !== 'number' || mult >= 1) continue;
      const name = humanizeStatKey(stat);
      const pct = Math.round((1 - mult) * 100);
      buffChips.push({
        kind: 'buff',
        label: `${name} +${pct}% steady`,
        detail: `${name} drains ${pct}% slower when well-managed`,
      });
    }
  }

  if (!def.managedBonus) buffChips.push({ kind: 'buff', label: 'Steady energy', detail: 'Energy drains 3% more slowly when well-managed.' });
  if (careStrengths[def.id])
    buffChips.push({ kind: 'buff', label: effectLabel(careStrengths[def.id]!), detail: def.strengthNote ?? 'Well-managed bonus' });
  const protPct = Math.round((1 - (def.dailyProtectionMult ?? 0.35)) * 100);
  const intervalH = def.dailyMed?.intervalHours ?? 24;
  const dailyEffect = def.dailyMed ? `${def.dailyMed.label}: cuts trigger buildup by ${protPct}% for ${intervalH}h` : null;
  const rescueRelief = def.rescueAction?.reliefAmount ?? 70;
  const rescueEffect = def.rescueAction ? `${def.rescueAction.label}: eases flare pressure by -${rescueRelief}%` : null;
  const recRate = def.baseRecoveryPerHour ?? 9;
  const recoveryLabel = `Recovers -${recRate}%/hr when triggers are quiet`;

  return {
    linkedNeeds: Object.keys(flareMicroNeedMultipliers(def)).map(humanizeStatKey),
    baselineLabel: effectLabel(baselineFor(def)),
    symptomName: def.flareCondition.label,
    symptomDesc: def.flareCondition.description,
    flareChips,
    buffChips,
    triggerLabels: [
      ...def.triggers.map((t) => t.label),
      ...environmentalRules(def).map((r) => r.metric + (r.min !== undefined ? ' ≥ ' + r.min : ' ≤ ' + r.max)),
    ],
    dailyEffect,
    rescueEffect,
    recoveryLabel,
    dayNote: CHRONIC_CATEGORY_PROFILES[def.category]?.note ?? '',
  };
}

export function chronicConditionsRegistry(game: Game): ChronicConditionDef[] {
  const reg = game.content.customRegistry<ChronicConditionDef>(REGISTRY_ID);
  const base = reg ? reg.all() : [];
  const custom = customMedicalDefsOf(game).conditions.map(customSpecToChronicDef);
  if (!custom.length) return base;
  const byId = new Map<string, ChronicConditionDef>();
  for (const d of base) byId.set(d.id, d);
  for (const d of custom) byId.set(d.id, d);
  return [...byId.values()];
}

export function chronicConditionDef(game: Game, condId: Id): ChronicConditionDef | undefined {
  const custom = customMedicalDefsOf(game).conditions.find((c) => c.id === condId);
  if (custom) return customSpecToChronicDef(custom);
  return game.content.customRegistry<ChronicConditionDef>(REGISTRY_ID)?.get(condId);
}

export function chronicHealthOf(game: Game, who: Id): ChronicHealthMap {
  const c = game.world.characters[who];
  return (c?.flags.chronicConditions as unknown as ChronicHealthMap | undefined) ?? {};
}

export interface ChronicConditionReport {
  def: ChronicConditionDef;
  active: boolean;
  state: ActiveChronicState | null;
  flare: number;
  status: 'off' | 'calm' | 'mild' | 'flaring';
  statusWord: string;
  tone: 'good' | 'ok' | 'warn';
  dailyDue: boolean;
  activeTriggers: string[];
  dailyRefillsInBag: number;
  rescueRefillsInBag: number;
}

export function chronicHealthReport(game: Game, who: Id): ChronicConditionReport[] {
  const defs = chronicConditionsRegistry(game);
  const map = chronicHealthOf(game, who);
  return defs.map((def) => {
    const st = map[def.id] ?? null;
    if (!st) {
      return {
        def,
        active: false,
        state: null,
        flare: 0,
        status: 'off',
        statusWord: 'Off',
        tone: 'good',
        dailyDue: false,
        activeTriggers: [],
        dailyRefillsInBag: def.dailyMed?.itemId ? game.has(who, def.dailyMed.itemId) : 0,
        rescueRefillsInBag: def.rescueAction?.itemId ? game.has(who, def.rescueAction.itemId) : 0,
      };
    }
    const flare = Math.round(st.flare);
    const flaring = flare >= 60 || !!st.flaring || game.hasCondition(who, def.flareCondition.id);
    const status: ChronicConditionReport['status'] = flaring ? 'flaring' : flare >= 30 ? 'mild' : 'calm';
    const statusWord = status === 'flaring' ? 'Flaring' : status === 'mild' ? 'Mild symptoms' : 'Well managed';
    const tone: 'good' | 'ok' | 'warn' = status === 'flaring' ? 'warn' : status === 'mild' ? 'ok' : 'good';
    const intervalH = def.dailyMed?.intervalHours ?? 24;
    const dailyDue = !!def.dailyMed && (st.lastDailyAt === undefined || game.world.time - st.lastDailyAt >= intervalH * 60);
    const activeTriggers = def.triggers.filter((t) => t.pressure(game, who, st) > 0).map((t) => t.label);
    return {
      def,
      active: true,
      state: st,
      flare,
      status,
      statusWord,
      tone,
      dailyDue,
      activeTriggers,
      dailyRefillsInBag: def.dailyMed?.itemId ? game.has(who, def.dailyMed.itemId) : 0,
      rescueRefillsInBag: def.rescueAction?.itemId ? game.has(who, def.rescueAction.itemId) : 0,
    };
  });
}

/** Toggle any registered chronic condition on or off for a character (zero-friction on existing saves). */
export function toggleChronicCondition(game: Game, who: Id, condId: Id, enabled: boolean): { ok: boolean; message: string } {
  const def = chronicConditionDef(game, condId);
  if (!def) return { ok: false, message: `Unknown health condition: ${condId}` };
  const cur = { ...chronicHealthOf(game, who) };
  if (!enabled) {
    delete cur[condId];
    game.emit('chronic.update', { who, map: cur as unknown as Json });
    game.removeCondition(who, def.flareCondition.id);
    if (def.managedBonus) game.removeCondition(who, def.managedBonus.id);
    if ((condId === 'diabetes-type1' && !cur['diabetes-type2']) || (condId === 'diabetes-type2' && !cur['diabetes-type1'])) {
      setDiabetesMode(game, who, 'none');
    }
    return { ok: true, message: `Turned off ${def.label}.` };
  }
  if (condId === 'diabetes-type1' && cur['diabetes-type2']) {
    delete cur['diabetes-type2'];
    game.removeCondition(who, 'diabetes-t2-flare');
  } else if (condId === 'diabetes-type2' && cur['diabetes-type1']) {
    delete cur['diabetes-type1'];
    game.removeCondition(who, 'diabetes-t1-flare');
  }
  if (!cur[condId]) {
    cur[condId] = {
      flare: 12,
      dailyDosesLeft: def.dailyMed?.itemId ? (def.dailyMed.starterDoses ?? 14) : 0,
      rescueDosesLeft: def.rescueAction?.itemId ? (def.rescueAction.starterDoses ?? 10) : 0,
    };
    game.emit('chronic.update', { who, map: cur as unknown as Json });
  }
  if (condId === 'diabetes-type1') setDiabetesMode(game, who, 'type1');
  else if (condId === 'diabetes-type2') setDiabetesMode(game, who, 'type2');
  return { ok: true, message: `Enabled ${def.label} tracking (starter kit ready).` };
}

/** Take a chronic condition's daily preventive medication or routine. */
export function takeChronicDailyMed(game: Game, who: Id, condId: Id): { ok: boolean; message: string } {
  const def = chronicConditionDef(game, condId);
  if (!def?.dailyMed) return { ok: false, message: 'No daily preventive routine for this condition.' };
  const map = { ...chronicHealthOf(game, who) };
  const st = map[condId];
  if (!st) return { ok: false, message: `${def.label} is not active.` };

  const med = def.dailyMed;
  const next: ActiveChronicState = { ...st, lastDailyAt: game.world.time, flare: clamp(st.flare - 16) };
  let refillNote = '';
  if (med.itemId) {
    if (next.dailyDosesLeft > 0) {
      next.dailyDosesLeft -= 1;
    } else if (game.has(who, med.itemId) > 0) {
      game.give(who, med.itemId, -1);
      next.dailyDosesLeft = Math.max(0, (med.dosesPerPack ?? 30) - 1);
    } else {
      refillNote = ` (Used a spare — pick up ${med.itemDef?.label ?? med.label} at the pharmacy soon.)`;
    }
  }
  map[condId] = next;
  game.emit('chronic.update', { who, map: map as unknown as Json });
  if (next.flare <= 35) {
    game.removeCondition(who, def.flareCondition.id);
  }
  med.onUse?.(game, who);
  game.advance(med.minutes ?? 2);
  const msg = `${med.narration}${refillNote}`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** Use a chronic condition's fast-acting rescue medication or grounding/relief action. */
export function useChronicRescue(game: Game, who: Id, condId: Id): { ok: boolean; message: string } {
  const def = chronicConditionDef(game, condId);
  if (!def?.rescueAction) return { ok: false, message: 'No rescue action for this condition.' };
  const map = { ...chronicHealthOf(game, who) };
  const st = map[condId];
  if (!st) return { ok: false, message: `${def.label} is not active.` };

  const act = def.rescueAction;
  const relief = act.reliefAmount ?? 65;
  const next: ActiveChronicState = { ...st, lastRescueAt: game.world.time, flare: clamp(st.flare - relief) };
  let refillNote = '';
  if (act.itemId) {
    if (next.rescueDosesLeft > 0) {
      next.rescueDosesLeft -= 1;
    } else if (game.has(who, act.itemId) > 0) {
      game.give(who, act.itemId, -1);
      next.rescueDosesLeft = Math.max(0, (act.dosesPerPack ?? 15) - 1);
    } else {
      refillNote = ` (Used your spare — pick up ${act.itemDef?.label ?? act.label} at the pharmacy soon.)`;
    }
  }
  map[condId] = next;
  game.emit('chronic.update', { who, map: map as unknown as Json });
  if (next.flare <= 45) {
    game.removeCondition(who, def.flareCondition.id);
  }
  act.onUse?.(game, who);
  game.advance(act.minutes ?? 2);
  const msg = `${act.narration}${refillNote}`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** Unpack any matching chronic-condition pharmacy refills from the player's bag into their active kits. */
export function refillChronicMedsFromBag(game: Game, who: Id, onlyCondId?: Id): { ok: boolean; message: string } {
  const map = { ...chronicHealthOf(game, who) };
  const added: string[] = [];
  for (const [condId, st] of Object.entries(map)) {
    if (onlyCondId && condId !== onlyCondId) continue;
    const def = chronicConditionDef(game, condId);
    if (!def) continue;
    const next = { ...st };
    let touched = false;
    if (def.dailyMed?.itemId) {
      const qty = game.has(who, def.dailyMed.itemId);
      if (qty > 0) {
        const pack = def.dailyMed.dosesPerPack ?? 30;
        game.give(who, def.dailyMed.itemId, -qty);
        next.dailyDosesLeft += qty * pack;
        added.push(`+${qty * pack} ${def.dailyMed.label}`);
        touched = true;
      }
    }
    if (def.rescueAction?.itemId && def.rescueAction.itemId !== def.dailyMed?.itemId) {
      const qty = game.has(who, def.rescueAction.itemId);
      if (qty > 0) {
        const pack = def.rescueAction.dosesPerPack ?? 15;
        game.give(who, def.rescueAction.itemId, -qty);
        next.rescueDosesLeft += qty * pack;
        added.push(`+${qty * pack} ${def.rescueAction.label}`);
        touched = true;
      }
    }
    if (touched) map[condId] = next;
  }
  if (!added.length) return { ok: false, message: 'No matching prescription refills in your bag — check the pharmacy.' };
  game.emit('chronic.update', { who, map: map as unknown as Json });
  const msg = `Restocked medications: ${added.join(', ')}.`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** Generate GP clinic review lines for every active chronic condition. */
export function summarizeChronicForClinic(game: Game, who: Id): string[] {
  const reports = chronicHealthReport(game, who).filter((r) => r.active && r.state);
  return reports.map((r) => {
    if (r.def.clinicNote) return r.def.clinicNote(game, who, r.state!);
    return `${r.def.label}: ${r.statusWord.toLowerCase()}${r.dailyDue ? ' (daily routine due)' : ''}`;
  });
}

/** Modular registration helper: registers a ChronicConditionDef, its flare ConditionDef, and any new pharmacy items. */
export function registerChronicCondition(api: ModApi, def: ChronicConditionDef): void {
  const reg = api.registry<ChronicConditionDef>(REGISTRY_ID);
  reg.add(def);

  api.condition(
    {
      id: def.flareCondition.id,
      label: def.flareCondition.label,
      description: def.flareCondition.description,
      tone: 'bad',
      category: 'physical',
      mood: def.flareCondition.mood,
      drains: def.flareCondition.drains,
      minutes: flareTimeMultipliers(def),
      remedyHint: def.flareCondition.remedyHint,
    },
    { override: true },
  );

  if (def.managedBonus) {
    api.condition(
      {
        id: def.managedBonus.id,
        label: def.managedBonus.label,
        description: def.managedBonus.description,
        tone: 'good',
        category: 'mental',
        mood: def.managedBonus.mood ?? 0,
        drains: def.managedBonus.drains,
      },
      { override: true },
    );
  }

  for (const med of [def.dailyMed, def.rescueAction]) {
    if (med?.itemId && med.itemDef) {
      api.item(
        {
          id: med.itemId,
          label: med.itemDef.label,
          price: med.itemDef.price,
          size: 'tiny',
          weightKg: 0.1,
          tags: ['medicine', 'chronic', 'sold:pharmacy'],
          description: med.itemDef.description,
        },
        { override: true },
      );
    }
  }
}

// ---- Helper Trigger Predicates (100% deterministic & setting-free) -----------------------------

const isOutdoors = (game: Game, who: Id) => {
  const p = game.world.places[game.char(who).location];
  return p?.viewpoint === 'exterior' || !!p?.tags.includes('park') || !!p?.tags.includes('outdoor');
};
const weatherId = (game: Game) => ((weatherOver(game.world) as { id?: string } | undefined)?.id ?? 'clear').toLowerCase();
const isColdOrWet = (game: Game) => /rain|storm|wind|snow|cold|fog/.test(weatherId(game));
const isWarmOrSunny = (game: Game) => /clear|sun|warm|hot/.test(weatherId(game));
const crowdCount = (game: Game, who: Id) => {
  const loc = game.char(who).location;
  return Object.values(game.world.characters).filter((c) => c.id !== who && c.location === loc).length;
};
const isNoisyVenue = (game: Game, who: Id) => {
  const p = game.world.places[game.char(who).location];
  return !!(p?.tags.includes('bar') || p?.tags.includes('club') || p?.tags.includes('shop') || p?.tags.includes('cafe'));
};

// ---- Built-in Comprehensive Common Conditions --------------------------------------------------

export const BUILTIN_CHRONIC_CONDITIONS: readonly ChronicConditionDef[] = [
  // 1. Asthma
  {
    id: 'asthma',
    label: 'Asthma',
    category: 'respiratory',
    summary: 'Sensitive airways that can tighten in cold/damp air, vigorous exercise, or high stress.',
    careTips: 'Keep up with your daily preventer inhaler and carry a reliever inhaler for exercise or chilly walks.',
    dailyMed: {
      label: 'Preventer Inhaler',
      itemId: 'med.preventer-inhaler',
      itemDef: {
        label: 'Preventer Inhaler (30 doses)',
        price: 12,
        description: 'Daily maintenance inhaler that keeps airways calm and prevents asthma flares.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take a puff of your daily preventer inhaler. Breathing feels open and easy.',
    },
    rescueAction: {
      label: 'Reliever Inhaler (Albuterol)',
      itemId: 'med.reliever-inhaler',
      itemDef: {
        label: 'Reliever Inhaler (20 puffs)',
        price: 9,
        description: 'Fast-acting bronchodilator inhaler that quickly eases asthma tightness and wheezing.',
      },
      dosesPerPack: 20,
      starterDoses: 12,
      reliefAmount: 75,
      narration: 'Two puffs of your reliever inhaler — within moments your chest opens up and breathing settles.',
    },
    flareCondition: {
      id: 'asthma-flare',
      label: 'Asthma tightness',
      description: 'Chest feels tight and breathing takes extra effort.',
      mood: -6,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use your Reliever Inhaler in Health → Conditions and step indoors to rest.',
    },
    triggers: [
      { label: 'Cold or damp outdoor air', pressure: (g, who) => (isOutdoors(g, who) && isColdOrWet(g) ? 20 : 0) },
      { label: 'Heavy exertion', pressure: (g, who) => (g.hasCondition(who, 'endorphins') ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 14 : 0) },
    ],
  },

  // 2. Seasonal Allergies / Hay Fever
  {
    id: 'allergies',
    label: 'Seasonal Allergies',
    category: 'respiratory',
    summary: 'Pollen and outdoor allergens spark sneezing, itchy eyes, and mild sinus fatigue.',
    careTips: 'Take a daily non-drowsy antihistamine before heading to parks or walking outside on sunny days.',
    dailyMed: {
      label: 'Daily Antihistamine',
      itemId: 'med.antihistamine',
      itemDef: { label: 'Daily Antihistamine (30 tabs)', price: 7, description: 'Once-daily non-drowsy allergy relief for pollen and hay fever.' },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily antihistamine with a sip of water.',
    },
    rescueAction: {
      label: 'Saline Nasal Spray & Drops',
      itemId: 'med.allergy-relief',
      itemDef: {
        label: 'Allergy Spray & Drops (15 uses)',
        price: 6,
        description: 'Soothing saline nasal spray and eye drops for fast hay fever relief.',
      },
      dosesPerPack: 15,
      starterDoses: 10,
      reliefAmount: 70,
      narration: 'A quick spritz of saline spray and cooling eye drops clears the sniffles right up.',
    },
    flareCondition: {
      id: 'allergy-flare',
      label: 'Hay fever flare',
      description: 'Sneezing, watery eyes, and a stuffy head from pollen.',
      mood: -4,
      drains: { 'need.energy': 1.08, 'need.hygiene': 1.08 },
      remedyHint: 'Take your Antihistamine or use Allergy Spray in Health → Conditions.',
    },
    triggers: [
      { label: 'Outdoor pollen', pressure: (g, who) => (isOutdoors(g, who) && isWarmOrSunny(g) ? 22 : isOutdoors(g, who) ? 10 : 0) },
      { label: 'Park greenery', pressure: (g, who) => (g.world.places[g.char(who).location]?.tags.includes('park') ? 12 : 0) },
    ],
  },

  // 3. Migraines
  {
    id: 'migraine',
    label: 'Migraines',
    category: 'neurological',
    summary: 'Throbbing headaches and light sensitivity triggered by dehydration, poor sleep, skipped meals, or stress.',
    careTips: 'Stay hydrated, avoid skipping meals, keep a steady sleep schedule, and use migraine relief early.',
    dailyMed: {
      label: 'Magnesium + B2 Preventive',
      itemId: 'med.migraine-prev',
      itemDef: {
        label: 'Migraine Preventive (30 caps)',
        price: 9,
        description: 'Daily magnesium glycinate and riboflavin blend to reduce migraine frequency.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily migraine preventive capsules.',
    },
    rescueAction: {
      label: 'Triptan Relief Tablet',
      itemId: 'med.triptan',
      itemDef: {
        label: 'Migraine Triptan Pack (8 tabs)',
        price: 11,
        description: 'Fast-acting prescription migraine relief for acute throbbing and light sensitivity.',
      },
      dosesPerPack: 8,
      starterDoses: 6,
      reliefAmount: 75,
      narration: 'You take a migraine tablet with cool water and dim the lights. The throbbing gradually loosens its grip.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 10 }, { carbsGrams: 0 }),
    },
    flareCondition: {
      id: 'migraine-flare',
      label: 'Migraine',
      description: 'Pulsing headache and sensitivity to bright light and noise.',
      mood: -8,
      drains: { 'need.energy': 1.2 },
      remedyHint: 'Use Triptan Relief in Health → Conditions, drink water, and rest indoors.',
    },
    triggers: [
      { label: 'Dehydration', pressure: (g, who) => (vitalsOf(g, who).nutrients.hydration < 42 ? 18 : 0) },
      { label: 'Low sleep / fatigue', pressure: (g, who) => (g.stat(who, 'need.energy') < 28 ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 14 : 0) },
      { label: 'Skipped meal / low blood sugar', pressure: (g, who) => (vitalsOf(g, who).hormones.bloodSugar < 44 ? 14 : 0) },
    ],
  },

  // 4. ADHD (Executive Attention & Hyperfocus)
  {
    id: 'adhd',
    label: 'ADHD',
    category: 'neurodivergent',
    summary: 'Neurodivergent attention & executive rhythm — thrives on structure, novelty, movement, and optional focus medication.',
    careTips: 'A steady morning med or brief structured reset clears executive fog; walks, hobbies, and Hyperfocus Bursts lift dopamine.',
    strengthNote: 'Creative Hyperfocus Bursts & rapid ideation when engaged in something stimulating.',
    dailyMed: {
      label: 'Daily ADHD Medication',
      itemId: 'med.adhd-rx',
      itemDef: {
        label: 'ADHD Prescription (30 doses)',
        price: 16,
        description: 'Once-daily prescription support for executive focus, clarity, and smooth task switching.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your morning ADHD medication. The mental static settles into clear, quiet focus.',
      onUse: (g, who) => {
        takeSubstance(g, who, 'sub.stimulant', { silent: true });
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: { ...cur, hormones: { ...cur.hormones, serotonin: clamp(cur.hormones.serotonin + 6) } } as unknown as Json,
        });
      },
    },
    rescueAction: {
      label: 'Structured 5-Min Reset',
      minutes: 5,
      reliefAmount: 65,
      narration: 'You write down one tiny next step, stretch, and take a breath. The executive fog clears.',
    },
    flareCondition: {
      id: 'adhd-fog',
      label: 'Executive fog',
      description: 'Scatterbrained and struggling to start tasks — a reset, movement, or routine helps.',
      mood: -4,
      drains: { 'need.fun': 1.2 },
      remedyHint: 'Do a 5-Minute Reset or take your daily routine in Health → Conditions.',
    },
    managedBonus: {
      id: 'adhd-flow',
      label: 'Stimulated ADHD flow',
      description: 'Engaged and energized — Fun stays steady longer when channeling curiosity.',
      mood: 1,
      drains: { 'need.fun': 0.88 },
    },
    triggers: [
      { label: 'Low sleep', pressure: (g, who) => (g.stat(who, 'need.energy') < 30 ? 18 : 0) },
      { label: 'Low dopamine / boredom', pressure: (g, who) => (g.stat(who, 'need.fun') < 30 || vitalsOf(g, who).hormones.serotonin < 44 ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 12 : 0) },
    ],
  },

  // 5. Insomnia (Circadian Sleep)
  {
    id: 'insomnia',
    label: 'Insomnia',
    category: 'neurological',
    summary: 'Light, easily disrupted sleep cycle — sensitive to late caffeine and evening stress.',
    careTips: 'Skip late coffee, unwind before 21:00, and use evening melatonin to anchor your circadian curve.',
    dailyMed: {
      label: 'Evening Melatonin (3mg)',
      itemId: 'med.melatonin',
      itemDef: { label: 'Melatonin 3mg (30 tabs)', price: 7, description: 'Gentle evening melatonin tablets that cue a smooth sleep window.' },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take a gentle 3mg melatonin tablet. Your eyelids feel warmly heavy.',
      onUse: (g, who) => {
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: {
            ...cur,
            hormones: { ...cur.hormones, melatonin: clamp(cur.hormones.melatonin + 24), cortisol: clamp(cur.hormones.cortisol - 6) },
          } as unknown as Json,
        });
      },
    },
    rescueAction: {
      label: 'Guided Wind-Down',
      minutes: 10,
      reliefAmount: 65,
      narration: 'Ten calm minutes of slow breathing settles your racing mind.',
      onUse: (g, who) => {
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: {
            ...cur,
            hormones: { ...cur.hormones, cortisol: clamp(cur.hormones.cortisol - 10), melatonin: clamp(cur.hormones.melatonin + 12) },
          } as unknown as Json,
        });
      },
    },
    flareCondition: {
      id: 'insomnia-wired',
      label: 'Restless & wired',
      description: 'Mind is still buzzing even when your body wants sleep.',
      mood: -5,
      drains: { 'need.energy': 1.1 },
      remedyHint: 'Take Evening Melatonin or do a Guided Wind-Down in Health → Conditions.',
    },
    triggers: [
      { label: 'Late caffeine', pressure: (g, who) => (g.hasCondition(who, 'caffeinated') && minuteOfDay(g.world.time) >= 16 * 60 ? 24 : 0) },
      { label: 'Evening stress', pressure: (g, who) => (minuteOfDay(g.world.time) >= 19 * 60 && vitalsOf(g, who).hormones.cortisol > 54 ? 18 : 0) },
    ],
  },

  // 6. Iron-Deficiency Anemia
  {
    id: 'anemia',
    label: 'Iron-Deficiency Anemia',
    category: 'digestive',
    summary: 'Low iron reserves cause quicker fatigue and chilly hands unless replenished with iron-rich foods or supplements.',
    careTips: 'Pair spinach, beans, eggs, or beef with Vitamin C for better absorption, or take daily Iron + B12.',
    dailyMed: {
      label: 'Daily Iron + B12 Tablet',
      itemId: 'supp.iron-b12',
      dosesPerPack: 10,
      starterDoses: 10,
      narration: 'You take your daily Iron + B12 tablet with a splash of citrus water.',
      onUse: (g, who) => absorbNutrients(g, who, { ironB12: 32, vitC: 6 }, { carbsGrams: 0 }),
    },
    rescueAction: {
      label: 'Rest & Warm Drink',
      minutes: 10,
      reliefAmount: 60,
      narration: 'You pause to sit, warm your hands around a mug, and let your stamina catch up.',
      onUse: (g, who) => g.addStats(who, { 'need.energy': 6 }),
    },
    flareCondition: {
      id: 'anemia-fatigue',
      label: 'Low-iron fatigue',
      description: 'Legs feel heavy and stamina fades faster than usual.',
      mood: -4,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Take Iron + B12 in Health → Conditions or eat spinach, beans, eggs, salmon, or beef.',
    },
    triggers: [
      { label: 'Low Iron & B12', pressure: (g, who) => (vitalsOf(g, who).nutrients.ironB12 < 52 ? 22 : 0) },
      { label: 'Heavy exertion', pressure: (g, who) => (g.hasCondition(who, 'endorphins') ? 10 : 0) },
    ],
  },

  // 7. Acid Reflux / GERD
  {
    id: 'gerd',
    label: 'Acid Reflux (GERD)',
    category: 'digestive',
    summary: 'Sensitive stomach lining flares with excess caffeine, high stress, or late-night heavy eating.',
    careTips: 'Keep caffeine moderate, eat dinner earlier in the evening, and keep antacids handy.',
    dailyMed: {
      label: 'Daily Omeprazole (PPI)',
      itemId: 'med.omeprazole',
      itemDef: {
        label: 'Omeprazole 20mg (30 caps)',
        price: 8,
        description: 'Once-daily acid-reducing capsules for smooth, heartburn-free digestion.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your morning omeprazole capsule before breakfast.',
    },
    rescueAction: {
      label: 'Antacid Chewables',
      itemId: 'med.antacid',
      itemDef: { label: 'Antacid Chewables (20 tabs)', price: 5, description: 'Minty fast-acting chewable tablets that calm heartburn in minutes.' },
      dosesPerPack: 20,
      starterDoses: 12,
      reliefAmount: 75,
      narration: 'Two minty antacid tablets quickly soothe the burn in your chest.',
    },
    flareCondition: {
      id: 'gerd-flare',
      label: 'Heartburn',
      description: 'Uncomfortable acid reflux after coffee, stress, or a late meal.',
      mood: -5,
      drains: { 'need.food': 1.12 },
      remedyHint: 'Chew an Antacid in Health → Conditions and sip cool water.',
    },
    triggers: [
      { label: 'Caffeine', pressure: (g, who) => (g.hasCondition(who, 'caffeinated') ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 62 ? 14 : 0) },
      { label: 'Late-night eating', pressure: (g, who) => (minuteOfDay(g.world.time) >= 21 * 60 && g.stat(who, 'need.food') > 82 ? 18 : 0) },
    ],
  },

  // 8. IBS / Sensitive Digestion
  {
    id: 'ibs',
    label: 'IBS (Sensitive Gut)',
    category: 'digestive',
    summary: 'Gut-brain sensitivity reacting to stress, skipped meals, and low fiber intake.',
    careTips: 'Eat steady fiber-rich meals (oats, berries, beans, greens), stay hydrated, and unwind stress.',
    dailyMed: {
      label: 'Daily Probiotic Capsule',
      itemId: 'med.probiotic',
      itemDef: { label: 'Daily Probiotic (30 caps)', price: 10, description: 'Gentle gut-flora support that steadies sensitive digestion.' },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily probiotic capsule with water.',
      onUse: (g, who) => absorbNutrients(g, who, { fiber: 10 }, { carbsGrams: 0 }),
    },
    rescueAction: {
      label: 'Peppermint Soothing Cap',
      itemId: 'med.peppermint-caps',
      itemDef: {
        label: 'Peppermint Gut Caps (15 caps)',
        price: 6,
        description: 'Enteric peppermint oil capsules for gentle relief from IBS cramps.',
      },
      dosesPerPack: 15,
      starterDoses: 10,
      reliefAmount: 70,
      narration: 'A soothing peppermint capsule and a brief pause relax the stomach cramps.',
    },
    flareCondition: {
      id: 'ibs-flare',
      label: 'IBS cramps',
      description: 'Sensitive stomach and mild cramping from stress or low fiber.',
      mood: -5,
      drains: { 'need.food': 1.15, 'need.energy': 1.08 },
      remedyHint: 'Take a Peppermint Cap in Health → Conditions and eat gentle fiber-rich foods.',
    },
    triggers: [
      { label: 'Low fiber', pressure: (g, who) => (vitalsOf(g, who).nutrients.fiber < 42 ? 18 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 16 : 0) },
      { label: 'Skipped meals', pressure: (g, who) => (g.stat(who, 'need.food') < 25 ? 12 : 0) },
    ],
  },

  // 9. Hypothyroidism
  {
    id: 'hypothyroid',
    label: 'Hypothyroidism',
    category: 'endocrine',
    summary: 'Underactive thyroid slows baseline energy and warmth unless kept topped up with daily Levothyroxine.',
    careTips: 'Take Levothyroxine once a day and keep Vitamin D topped up for steady energy.',
    dailyMed: {
      label: 'Daily Levothyroxine',
      itemId: 'med.levothyroxine',
      itemDef: {
        label: 'Levothyroxine (30 tabs)',
        price: 9,
        description: 'Daily thyroid hormone replacement that restores steady metabolism and warmth.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your morning Levothyroxine tablet with a full glass of water.',
      onUse: (g, who) => g.addStats(who, { 'need.energy': 4 }),
    },
    rescueAction: {
      label: 'Warm Tea & Rest Break',
      minutes: 10,
      reliefAmount: 55,
      narration: 'A warm mug and a cosy pause ease the chilly sluggishness.',
      onUse: (g, who) => g.addStats(who, { 'need.energy': 5 }),
    },
    flareCondition: {
      id: 'thyroid-sluggish',
      label: 'Thyroid fatigue',
      description: 'Feeling chilly, foggy, and slow — likely missed your daily thyroid tablet.',
      mood: -5,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Take Daily Levothyroxine in Health → Conditions.',
    },
    triggers: [
      {
        label: 'Missed daily thyroid dose',
        pressure: (g, _who, st) => (st.lastDailyAt === undefined || g.world.time - st.lastDailyAt >= 26 * 60 ? 16 : 0),
      },
      { label: 'Low Vitamin D', pressure: (g, who) => (vitalsOf(g, who).nutrients.vitD < 40 ? 10 : 0) },
    ],
  },

  // 10. Hypertension (High Blood Pressure)
  {
    id: 'hypertension',
    label: 'Hypertension',
    category: 'cardio',
    summary: 'Elevated blood pressure that responds well to daily medication, gentle walks, and low stress.',
    careTips: 'Take your daily BP med, watch excess caffeine, and use slow breathing during stressful stretches.',
    dailyMed: {
      label: 'Daily Blood Pressure Med',
      itemId: 'med.bp-med',
      itemDef: {
        label: 'Blood Pressure Rx (30 tabs)',
        price: 9,
        description: 'Once-daily prescription medication keeping blood pressure calm and in range.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily blood pressure tablet. Pulse stays calm and steady.',
    },
    rescueAction: {
      label: '5-Min Slow Breathing',
      minutes: 5,
      reliefAmount: 65,
      narration: 'Five minutes of slow box breathing lowers your pulse and clears the tension behind your eyes.',
      onUse: (g, who) => {
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: { ...cur, hormones: { ...cur.hormones, cortisol: clamp(cur.hormones.cortisol - 12) } } as unknown as Json,
        });
      },
    },
    flareCondition: {
      id: 'bp-spike',
      label: 'Elevated blood pressure',
      description: 'Mild tension headache and flushed tension from elevated blood pressure.',
      mood: -5,
      remedyHint: 'Take your daily BP med or do 5-Min Slow Breathing in Health → Conditions.',
    },
    triggers: [
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 18 : 0) },
      { label: 'Caffeine', pressure: (g, who) => (g.hasCondition(who, 'caffeinated') ? 14 : 0) },
      {
        label: 'Missed daily BP med',
        pressure: (g, _who, st) => (st.lastDailyAt === undefined || g.world.time - st.lastDailyAt >= 28 * 60 ? 12 : 0),
      },
    ],
  },

  // 11. POTS / Orthostatic Intolerance
  {
    id: 'pots',
    label: 'POTS',
    category: 'cardio',
    summary: 'Postural orthostatic tachycardia — standing long stretches or getting dehydrated causes light-headedness.',
    careTips: 'Hydration and electrolytes are your best friend! Sit down whenever dizzy and keep salt/water topped up.',
    dailyMed: {
      label: 'Electrolytes & Compression',
      itemId: 'supp.electrolytes',
      dosesPerPack: 10,
      starterDoses: 10,
      narration: 'You mix a tall electrolyte drink and put on your compression socks. Circulation feels rock-steady.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 36 }, { carbsGrams: 0 }),
    },
    rescueAction: {
      label: 'Sit & Hydrate Reset',
      minutes: 5,
      reliefAmount: 75,
      narration: 'You sit down with your feet up and sip salty water until the dizzy spell passes cleanly.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 22 }, { carbsGrams: 0 }),
    },
    flareCondition: {
      id: 'pots-flare',
      label: 'Orthostatic dizziness',
      description: 'Heart racing and light-headed from low hydration or standing too long.',
      mood: -5,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Sit & Hydrate Reset or take Electrolytes in Health → Conditions.',
    },
    triggers: [
      { label: 'Low hydration', pressure: (g, who) => (vitalsOf(g, who).nutrients.hydration < 55 ? 24 : 0) },
      { label: 'Warm outdoor heat', pressure: (g, who) => (isOutdoors(g, who) && isWarmOrSunny(g) ? 14 : 0) },
    ],
  },

  // 12. Generalized Anxiety
  {
    id: 'anxiety',
    label: 'Generalized Anxiety',
    category: 'mental',
    summary: 'Elevated baseline tension and overthinking during stress, poor sleep, or excess caffeine.',
    careTips: 'Grounding exercises, steady sleep, therapy, and optional daily medication keep worry manageable and gentle.',
    strengthNote: 'Thoughtful preparation and keen awareness of details once grounded.',
    dailyMed: {
      label: 'Daily Calming Med (SSRI)',
      itemId: 'med.ssri',
      itemDef: {
        label: 'Daily Anxiety Rx (30 tabs)',
        price: 11,
        description: 'Once-daily SSRI support that smooths anxious spirals and steadies serotonin.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily medication — keeping the background static quiet and steady.',
      onUse: (g, who) => {
        takeSubstance(g, who, 'sub.ssri', { silent: true });
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: {
            ...cur,
            hormones: { ...cur.hormones, serotonin: clamp(cur.hormones.serotonin + 7), cortisol: clamp(cur.hormones.cortisol - 6) },
          } as unknown as Json,
        });
      },
    },
    rescueAction: {
      label: '5-4-3-2-1 Grounding',
      minutes: 5,
      reliefAmount: 70,
      narration: 'Five things you see, four you can touch, three you hear… your shoulders drop and breath deepens.',
      onUse: (g, who) => {
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: {
            ...cur,
            hormones: { ...cur.hormones, cortisol: clamp(cur.hormones.cortisol - 14), serotonin: clamp(cur.hormones.serotonin + 5) },
          } as unknown as Json,
        });
      },
    },
    flareCondition: {
      id: 'anxiety-flare',
      label: 'Anxious spiral',
      description: 'Restless, tense, and caught in a loop of what-ifs.',
      mood: -7,
      drains: { 'need.energy': 1.12, 'need.fun': 1.12 },
      remedyHint: 'Do 5-4-3-2-1 Grounding in Health → Conditions or chat with someone you trust.',
    },
    triggers: [
      { label: 'High cortisol / stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 58 ? 20 : 0) },
      { label: 'Excess caffeine', pressure: (g, who) => (g.hasCondition(who, 'caffeinated') ? 14 : 0) },
      { label: 'Low sleep', pressure: (g, who) => (g.stat(who, 'need.energy') < 28 ? 14 : 0) },
    ],
  },

  // 13. Chronic Joint / Back Pain
  {
    id: 'chronic-pain',
    label: 'Chronic Joint / Back Pain',
    category: 'musculoskeletal',
    summary: 'Aching joints or lower back stiffness that flares in damp weather, low Vitamin D, or heavy exertion.',
    careTips: 'Gentle daily stretching keeps stiffness away; warm rest or painkillers ease flare days.',
    dailyMed: {
      label: 'Daily Mobility & Stretch',
      minutes: 10,
      narration: 'Ten minutes of gentle stretching and mobility work loosens every stiff joint.',
      onUse: (g, who) => g.addStats(who, { 'skill.fitness': 0.5 }),
    },
    rescueAction: {
      label: 'Painkiller & Heat Relief',
      itemId: 'painkillers',
      dosesPerPack: 10,
      starterDoses: 8,
      reliefAmount: 70,
      narration: 'Pain relief and a warm pad melt the dull ache right out of your joints.',
    },
    flareCondition: {
      id: 'pain-flare',
      label: 'Joint / back flare',
      description: 'Deep stiffness and aching joints slowing your stride.',
      mood: -6,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Painkiller & Heat Relief or Daily Stretch in Health → Conditions.',
    },
    triggers: [
      { label: 'Cold or rainy weather', pressure: (g) => (isColdOrWet(g) ? 18 : 0) },
      { label: 'Low Vitamin D', pressure: (g, who) => (vitalsOf(g, who).nutrients.vitD < 44 ? 14 : 0) },
      { label: 'Heavy exertion', pressure: (g, who) => (g.hasCondition(who, 'endorphins') ? 12 : 0) },
    ],
  },

  // 14. Autism Spectrum
  {
    id: 'autism',
    label: 'Autism Spectrum',
    category: 'neurodivergent',
    summary:
      'Deep sensory processing & pattern-focused mind — loud, crowded spaces drain sensory/social battery while quiet routines and special interests bring deep joy.',
    careTips:
      'Use noise-cancelling headphones, stimming, or quiet breaks in Mind & Neuro; enjoy Special-Interest Deep Flow when sensory load is calm.',
    strengthNote: 'Special-Interest Deep Flow (+20% skill & creativity focus) and crisp pattern recognition when sensory load is comfortable.',
    dailyMed: {
      label: 'Morning Sensory & Routine Check-In',
      minutes: 5,
      narration: 'You set a clear, gentle plan for the day and pack your headphones — predictable structure feels grounding.',
    },
    rescueAction: {
      label: 'Quiet Sensory Decompression / Stim',
      minutes: 10,
      reliefAmount: 75,
      narration: 'Stepping away from bright lights and chatter to stim freely lets the sensory static melt away.',
      onUse: (g, who) => {
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: { ...cur, hormones: { ...cur.hormones, cortisol: clamp(cur.hormones.cortisol - 14) } } as unknown as Json,
        });
      },
    },
    flareCondition: {
      id: 'sensory-overload',
      label: 'Sensory overload',
      description: 'Lights feel harsh and chatter blurs together — a quiet space, headphones, or stimming helps immediately.',
      mood: -7,
      drains: { 'need.energy': 1.15, 'need.social': 1.2 },
      remedyHint: 'Use Quiet Sensory Decompression in Health → Mind & Neuro or head somewhere calm.',
    },
    managedBonus: {
      id: 'autism-calm',
      label: 'Grounded pattern flow',
      description: 'Predictable routine and calm sensory space conserve focus and energy.',
      mood: 1,
      drains: { 'need.energy': 0.9 },
    },
    triggers: [
      { label: 'Loud or crowded venue', pressure: (g, who) => (isNoisyVenue(g, who) || crowdCount(g, who) >= 3 ? 20 : 0) },
      { label: 'Low sleep / masking fatigue', pressure: (g, who) => (g.stat(who, 'need.energy') < 30 ? 16 : 0) },
      { label: 'High cortisol / abrupt stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 14 : 0) },
    ],
  },

  // 15. Depression
  {
    id: 'depression',
    label: 'Depression',
    category: 'mental',
    summary:
      'Heavy, low-spoon days and muted pleasure during isolation, low sunlight, or exhaustion — responds warmly to gentle routines, therapy, movement, and optional SSRIs.',
    careTips: 'Use Gentle Low-Spoon Self-Care in Mind & Neuro, get daylight walks (Vitamin D), chat with a trusted friend, or attend therapy.',
    dailyMed: {
      label: 'Daily Antidepressant (SSRI)',
      itemId: 'med.ssri',
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily SSRI — steady support that keeps the floor from dropping out on heavy days.',
      onUse: (g, who) => {
        takeSubstance(g, who, 'sub.ssri', { silent: true });
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: { ...cur, hormones: { ...cur.hormones, serotonin: clamp(cur.hormones.serotonin + 9) } } as unknown as Json,
        });
      },
    },
    rescueAction: {
      label: 'Gentle Sunlight & Kindness Reset',
      minutes: 10,
      reliefAmount: 65,
      narration: 'Ten gentle minutes by the light with warm water and zero self-judgment softens the grey fog.',
      onUse: (g, who) => {
        const cur = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: { ...cur, hormones: { ...cur.hormones, serotonin: clamp(cur.hormones.serotonin + 8) } } as unknown as Json,
        });
      },
    },
    flareCondition: {
      id: 'depression-low',
      label: 'Low-spoon depressive dip',
      description: 'Everything feels heavier than usual today — small, kind steps count.',
      mood: -9,
      drains: { 'need.energy': 1.12, 'need.fun': 1.25 },
      remedyHint: 'Use Gentle Low-Spoon Care, therapy, or spend time with a supportive friend.',
    },
    triggers: [
      {
        label: 'Low serotonin / isolation',
        pressure: (g, who) => (g.stat(who, 'need.social') < 28 || vitalsOf(g, who).hormones.serotonin < 42 ? 18 : 0),
      },
      { label: 'Low daylight / Vitamin D', pressure: (g, who) => (vitalsOf(g, who).nutrients.vitD < 40 ? 14 : 0) },
      { label: 'Exhaustion', pressure: (g, who) => (g.stat(who, 'need.energy') < 25 ? 14 : 0) },
    ],
  },

  // 16. Social Anxiety
  {
    id: 'social-anxiety',
    label: 'Social Anxiety',
    category: 'mental',
    summary: 'Anticipation tension in crowded or unfamiliar public spaces; melts away around trusted friends and quiet venues.',
    careTips: 'Take brief breathing breaks, spend time with close friends, or attend CBT sessions to build steady social comfort.',
    dailyMed: {
      label: 'Morning Confidence & Breathing Prep',
      minutes: 5,
      narration: 'A few slow exhales remind you that you do not have to perform for anyone today.',
    },
    rescueAction: {
      label: 'Step Aside & Box-Breathe',
      minutes: 5,
      reliefAmount: 70,
      narration: 'Four seconds in, hold, four seconds out — your pulse slows and the room feels friendlier.',
    },
    flareCondition: {
      id: 'social-anxiety-flare',
      label: 'Social tension',
      description: 'Self-conscious and keyed up in a busy crowd — stepping aside for a minute helps.',
      mood: -6,
      drains: { 'need.social': 1.25, 'need.energy': 1.1 },
      remedyHint: 'Use Box-Breathe or decompress in a calmer room.',
    },
    triggers: [
      { label: 'Crowded public space', pressure: (g, who) => (crowdCount(g, who) >= 3 ? 22 : 0) },
      { label: 'High cortisol / stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 12 : 0) },
    ],
  },

  // 17. OCD
  {
    id: 'ocd',
    label: 'OCD',
    category: 'mental',
    summary: 'Sticky intrusive loops that spike under stress and sleep deprivation; eased by ERP grounding, therapy, and optional SSRI support.',
    careTips: 'Label the intrusive thought gently without chasing certainty, protect sleep, and use CBT/ERP therapy.',
    dailyMed: {
      label: 'Daily SSRI Support',
      itemId: 'med.ssri',
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily SSRI — turning down the volume on sticky thought loops.',
      onUse: (g, who) => takeSubstance(g, who, 'sub.ssri', { silent: true }),
    },
    rescueAction: {
      label: 'ERP Mindful Defusion',
      minutes: 5,
      reliefAmount: 70,
      narration: 'You notice the urge, let the thought pass like background radio, and return to what matters right now.',
    },
    flareCondition: {
      id: 'ocd-loop',
      label: 'Intrusive thought loop',
      description: 'Mind stuck re-checking a worry — ERP defusion or grounding breaks the cycle.',
      mood: -6,
      drains: { 'need.energy': 1.1, 'need.fun': 1.15 },
      remedyHint: 'Use ERP Mindful Defusion in Health → Conditions or attend CBT therapy.',
    },
    triggers: [
      { label: 'High stress / cortisol', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 58 ? 20 : 0) },
      { label: 'Sleep deprivation', pressure: (g, who) => (g.stat(who, 'need.energy') < 28 ? 16 : 0) },
    ],
  },

  // 18. PTSD / Trauma Response
  {
    id: 'ptsd',
    label: 'PTSD / Trauma Response',
    category: 'mental',
    summary: 'Heightened hypervigilance and startle spikes under loud crowds, exhaustion, or high stress — eased by safe grounding and therapy.',
    careTips: 'Anchor in the present moment with bilateral/sensory grounding, protect sleep, and lean on safe spaces and counseling.',
    dailyMed: {
      label: 'Safe-Space Grounding Routine',
      minutes: 5,
      narration: 'You orient to the room, feel your feet on the floor, and remind your nervous system that right now is safe.',
    },
    rescueAction: {
      label: 'Cold Water & Present-Anchor Reset',
      minutes: 5,
      reliefAmount: 75,
      narration: 'Cool water on your wrists and slow grounding breaths bring your nervous system cleanly back to the present.',
    },
    flareCondition: {
      id: 'ptsd-hypervigilance',
      label: 'Hypervigilant spike',
      description: 'On edge and scanning the room — a safe quiet reset brings your pulse back down.',
      mood: -7,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Present-Anchor Reset, Sensory Decompression, or Therapy.',
    },
    triggers: [
      { label: 'High cortisol / stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 20 : 0) },
      { label: 'Loud crowded space', pressure: (g, who) => (isNoisyVenue(g, who) && crowdCount(g, who) >= 3 ? 16 : 0) },
      { label: 'Nighttime exhaustion', pressure: (g, who) => (g.stat(who, 'need.energy') < 25 ? 14 : 0) },
    ],
  },

  // 19. Bipolar Spectrum
  {
    id: 'bipolar',
    label: 'Bipolar Spectrum',
    category: 'mental',
    summary:
      'Mood and energy swings closely sensitive to circadian rhythm and sleep consistency; steadied by regular sleep and daily mood stabilizer.',
    careTips: 'Consistent bedtimes are your strongest superpower; daily mood stabilizer and therapy keep swings smooth.',
    dailyMed: {
      label: 'Daily Mood Stabilizer',
      itemId: 'med.mood-stabilizer',
      itemDef: {
        label: 'Mood Stabilizer Rx (30 tabs)',
        price: 18,
        description: 'Once-daily psychiatric support keeping energy highs and lows smoothly balanced.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily mood stabilizer — keeping your energy and sleep rhythm evenly anchored.',
      onUse: (g, who) => takeSubstance(g, who, 'sub.mood-stabilizer', { silent: true }),
    },
    rescueAction: {
      label: 'Circadian Quiet Wind-Down',
      minutes: 15,
      reliefAmount: 65,
      narration: 'Dim lights, zero screens, and slow breathing settle a racing or dipping mood wave.',
    },
    flareCondition: {
      id: 'bipolar-swing',
      label: 'Mood / energy wave',
      description: 'Restless high-wired buzz or sudden crash — steady sleep and quiet routine smooth it out.',
      mood: -7,
      drains: { 'need.energy': 1.15, 'need.fun': 1.15 },
      remedyHint: 'Use Circadian Wind-Down, take daily mood stabilizer, and prioritize regular sleep.',
    },
    triggers: [
      { label: 'Late-night sleep disruption', pressure: (g, who) => (minuteOfDay(g.world.time) < 300 && g.stat(who, 'need.energy') < 55 ? 22 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 62 ? 14 : 0) },
    ],
  },

  // 20. PCOS
  {
    id: 'pcos',
    label: 'PCOS (Polycystic Ovary Syndrome)',
    category: 'reproductive',
    summary: 'Endocrine & metabolic sensitivity causing energy dips, cycle irregularity, and insulin-sensitivity shifts.',
    careTips: 'Protein-and-fiber meals, strength training, and daily endocrine care keep energy and hormones remarkably steady.',
    dailyMed: {
      label: 'Daily Inositol / Endocrine Care',
      itemId: 'med.pcos-care',
      itemDef: {
        label: 'Myo-Inositol & Endocrine Support (30d)',
        price: 14,
        description: 'Daily endocrine & insulin-sensitivity support for PCOS comfort and energy.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily PCOS support — helping steady blood sugar and hormone balance.',
    },
    rescueAction: {
      label: 'Warm Compress & Protein Snack',
      minutes: 10,
      reliefAmount: 60,
      narration: 'Warmth and balanced nourishment ease cramping and bring energy back up.',
    },
    flareCondition: {
      id: 'pcos-flare',
      label: 'Endocrine fatigue',
      description: 'Hormonal sluggishness and mild cramping — balanced meals and rest help.',
      mood: -5,
      drains: { 'need.energy': 1.12 },
      remedyHint: 'Take daily PCOS care and focus on fiber + protein meals.',
    },
    triggers: [
      {
        label: 'Low fiber / blood sugar dip',
        pressure: (g, who) => (vitalsOf(g, who).nutrients.fiber < 40 || vitalsOf(g, who).hormones.bloodSugar < 45 ? 16 : 0),
      },
      { label: 'High cortisol / stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 62 ? 14 : 0) },
    ],
  },

  // 21. Endometriosis
  {
    id: 'endometriosis',
    label: 'Endometriosis',
    category: 'reproductive',
    summary: 'Cyclic pelvic inflammation and deep cramps that intensify during menstrual days and respond to heat, NSAIDs, and hormonal care.',
    careTips: 'Track your cycle in Cycle & HRT, keep heat packs and pain relief on hand during menstrual days, and rest guilt-free.',
    dailyMed: {
      label: 'Daily Anti-Inflammatory / Hormonal Care',
      itemId: 'med.endo-care',
      itemDef: {
        label: 'Cyclic Care Rx (30 doses)',
        price: 15,
        description: 'Daily hormonal/anti-inflammatory care that reduces endometriosis flare intensity.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You take your daily endometriosis care — softening cyclic inflammation ahead of time.',
    },
    rescueAction: {
      label: 'Heating Pad & NSAID Relief',
      itemId: 'painkillers',
      dosesPerPack: 10,
      starterDoses: 8,
      reliefAmount: 72,
      narration: 'A hot water bottle and anti-inflammatory relief take the sharp edge off pelvic cramps.',
      onUse: (g, who) => takeSubstance(g, who, 'sub.ibuprofen', { silent: true }),
    },
    flareCondition: {
      id: 'endo-flare',
      label: 'Pelvic pain flare',
      description: 'Deep cramping and fatigue — heat, NSAIDs, and gentle rest ease it significantly.',
      mood: -7,
      drains: { 'need.energy': 1.2 },
      remedyHint: 'Use Heating Pad & NSAID Relief in Health → Conditions.',
    },
    triggers: [
      {
        label: 'Menstrual cycle phase (Days 1–5)',
        pressure: (g, who) => {
          const cyc = vitalsOf(g, who).cycle;
          return cyc.mode === 'natural' && cyc.cycleDay <= 5 ? 24 : 0;
        },
      },
      { label: 'High fatigue / stress', pressure: (g, who) => (g.stat(who, 'need.energy') < 28 ? 14 : 0) },
    ],
  },

  // 22. Fibromyalgia
  {
    id: 'fibromyalgia',
    label: 'Fibromyalgia',
    category: 'musculoskeletal',
    summary: 'Widespread muscular tenderness, brain fog, and sensitivity to cold weather, poor sleep, and overexertion.',
    careTips: 'Pace workouts gently, stay warm in cold weather, prioritize sleep, and use warm baths or daily gentle mobility.',
    dailyMed: {
      label: 'Daily Gentle Mobility & Warmth',
      minutes: 10,
      narration: 'Slow, warm-water stretching eases widespread muscle tenderness without pushing past your spoons.',
    },
    rescueAction: {
      label: 'Warm Bath & Nerve-Soothing Rest',
      minutes: 20,
      reliefAmount: 72,
      narration: 'Soaking in warm water quiets tender trigger points and clears fibro fog.',
    },
    flareCondition: {
      id: 'fibro-flare',
      label: 'Fibromyalgia flare',
      description: 'Achy muscles and heavy fibro fog — gentle warmth and pacing bring relief.',
      mood: -7,
      drains: { 'need.energy': 1.2 },
      remedyHint: 'Use Warm Bath & Rest and avoid pushing through exhaustion.',
    },
    triggers: [
      { label: 'Cold / wet weather', pressure: (g) => (isColdOrWet(g) ? 18 : 0) },
      { label: 'Poor sleep / fatigue', pressure: (g, who) => (g.stat(who, 'need.energy') < 30 ? 18 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 14 : 0) },
    ],
  },

  // 23. Eczema (Atopic Dermatitis)
  {
    id: 'atopic-eczema',
    label: 'Eczema (Atopic Dermatitis)',
    category: 'respiratory',
    summary: 'Dry, itchy skin patches triggered by cold dry air, hot showers, or stress; stays calm with daily barrier cream.',
    careTips: 'Apply barrier moisturizer daily and keep soothing balm handy during winter or stressed weeks.',
    dailyMed: {
      label: 'Daily Barrier Moisturizer',
      itemId: 'med.eczema-cream',
      itemDef: {
        label: 'Soothing Barrier Cream (30 uses)',
        price: 10,
        description: 'Fragrance-free ceramide cream that protects sensitive skin against eczema flares.',
      },
      dosesPerPack: 30,
      starterDoses: 14,
      narration: 'You smooth on gentle barrier cream — your skin feels calm and protected.',
    },
    rescueAction: {
      label: 'Cool Compress & Soothing Balm',
      minutes: 5,
      reliefAmount: 70,
      narration: 'Cool soothing balm calms the itch immediately.',
    },
    flareCondition: {
      id: 'eczema-flare',
      label: 'Skin eczema flare',
      description: 'Dry, irritated skin itching for attention — soothing balm calms it fast.',
      mood: -4,
      drains: { 'need.hygiene': 1.12 },
      remedyHint: 'Use Soothing Balm or Daily Barrier Moisturizer.',
    },
    triggers: [
      { label: 'Cold / windy air', pressure: (g) => (isColdOrWet(g) ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 62 ? 12 : 0) },
    ],
  },

  // 24. Celiac Disease
  {
    id: 'celiac',
    label: 'Celiac Disease',
    category: 'digestive',
    summary: 'Autoimmune gluten sensitivity requiring gluten-free meal choices to protect gut comfort and nutrient absorption.',
    careTips: 'Choose whole foods, rice, eggs, produce, and gluten-free home cooking; rest and hydrate if cross-contact happens.',
    dailyMed: {
      label: 'Gluten-Free Meal Prep Check',
      minutes: 3,
      narration: 'You double-check ingredients and keep your kitchen space cleanly gluten-free.',
    },
    rescueAction: {
      label: 'Ginger Tea & Gut Rest',
      minutes: 10,
      reliefAmount: 65,
      narration: 'Warm ginger tea and electrolytes gently soothe stomach inflammation.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 18 }),
    },
    flareCondition: {
      id: 'celiac-flare',
      label: 'Gluten cross-contact flare',
      description: 'Bloated, crampy, and foggy after stray gluten — fluids and gentle food help.',
      mood: -6,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Ginger Tea & Gut Rest and stick to safe home-cooked meals.',
    },
    triggers: [
      { label: 'Low fiber / rushed cafe snacks', pressure: (g, who) => (vitalsOf(g, who).nutrients.fiber < 36 && isNoisyVenue(g, who) ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 65 ? 10 : 0) },
    ],
  },

  // 25. Sleep Apnea
  {
    id: 'sleep-apnea',
    label: 'Sleep Apnea',
    category: 'neurological',
    summary: 'Interrupted airway rest overnight causing morning grogginess unless nightly CPAP therapy is used.',
    careTips: 'Using your nightly CPAP routine restores deep, crisp sleep and wipes out morning fatigue.',
    dailyMed: {
      label: 'Nightly CPAP Setup',
      minutes: 3,
      narration: 'You set up your quiet CPAP mask — guaranteeing deep, uninterrupted oxygen all night.',
      onUse: (g, who) => g.addStats(who, { 'need.energy': 10 }),
    },
    rescueAction: {
      label: 'Fresh Air & 15-Min Power Reset',
      minutes: 15,
      reliefAmount: 60,
      narration: 'Cool fresh air and a brief upright rest shake off the heavy morning grogginess.',
    },
    flareCondition: {
      id: 'apnea-groggy',
      label: 'Unrefreshed apnea fatigue',
      description: 'Woke up feeling like you barely slept — use your Nightly CPAP routine tonight.',
      mood: -5,
      drains: { 'need.energy': 1.18 },
      remedyHint: 'Use Nightly CPAP Setup in Health → Conditions.',
    },
    triggers: [
      { label: 'Missed nightly CPAP', pressure: (g, who, st) => (st.lastDailyAt === undefined || g.world.time - st.lastDailyAt > 26 * 60 ? 16 : 0) },
      { label: 'Low energy', pressure: (g, who) => (g.stat(who, 'need.energy') < 35 ? 10 : 0) },
    ],
  },

  // 26. Type 1 Diabetes (integrated seamlessly into universal conditions + optional CGM tracker)
  {
    id: 'diabetes-type1',
    label: 'Type 1 Diabetes',
    category: 'endocrine',
    summary: 'Autoimmune insulin dependence — unlocks meal glycemic load, basal/rapid insulin, glucose tablets & live CGM tracking.',
    careTips: 'Check glucose before meals, match rapid insulin to carbs, and carry glucose tablets for lows.',
    dailyMed: {
      label: 'Daily Basal Insulin Dose',
      minutes: 2,
      narration: 'Took steady daily basal insulin to anchor baseline blood sugar.',
    },
    rescueAction: {
      label: 'Chew Glucose Tablets',
      minutes: 2,
      reliefAmount: 75,
      narration: 'Fast-acting glucose tablets stabilize sudden dips quickly.',
    },
    flareCondition: {
      id: 'diabetes-t1-flare',
      label: 'Glycemic swing',
      description: 'Blood sugar drifted out of range — check your Glucose & CGM tab.',
      mood: -5,
      remedyHint: 'Open Health → Glucose & CGM for insulin or glucose tablets.',
    },
    triggers: [
      {
        label: 'Skipped meals / high stress',
        pressure: (g, who) => (g.stat(who, 'need.food') < 24 || vitalsOf(g, who).hormones.cortisol > 72 ? 12 : 0),
      },
    ],
  },

  // 27. Type 2 Diabetes
  {
    id: 'diabetes-type2',
    label: 'Type 2 Diabetes',
    category: 'endocrine',
    summary: 'Insulin resistance & glycemic sensitivity — unlocks daily Metformin, low-glycemic meal tracking & optional CGM.',
    careTips: 'Pair balanced fiber + protein meals with daily Metformin and light movement after eating.',
    dailyMed: {
      label: 'Daily Metformin Dose',
      minutes: 2,
      narration: 'Took your daily Metformin dose to steady post-meal insulin sensitivity.',
    },
    rescueAction: {
      label: '10-Min Brisk Walk & Water',
      minutes: 10,
      reliefAmount: 65,
      narration: 'A light walk and water gently smooth out a post-meal glucose spike.',
    },
    flareCondition: {
      id: 'diabetes-t2-flare',
      label: 'Post-meal glucose fatigue',
      description: 'Feeling sluggish after a heavy spike — check your Glucose & CGM tab.',
      mood: -4,
      remedyHint: 'Open Health → Glucose & CGM to review readings and medication.',
    },
    triggers: [{ label: 'Low energy / high stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 70 ? 12 : 0) }],
  },

  // 28. Panic Disorder
  {
    id: 'panic-disorder',
    label: 'Panic Disorder',
    category: 'mental',
    summary: 'Sudden adrenaline surges with racing heart and breathlessness in crowded or overwhelming moments.',
    careTips: 'Slow paced breathing, stepping outside for fresh air, and daily SSRI/anxiolytic care keep episodes rare.',
    dailyMed: {
      label: 'Daily Nervous-System Stabilizer',
      minutes: 2,
      narration: 'Took daily calming maintenance medication — chest tightness stays quieter today.',
    },
    rescueAction: {
      label: '5-4-3-2-1 Grounding Breath',
      minutes: 4,
      reliefAmount: 72,
      narration: 'Grounded all five senses and slowed your exhale — the panic wave recedes cleanly.',
      onUse: (g, who) => g.addStats(who, { 'need.fun': 5 }),
    },
    flareCondition: {
      id: 'panic-surge',
      label: 'Panic wave',
      description: 'Heart pounding fast and chest feels tight — use 5-4-3-2-1 Grounding Breath.',
      mood: -7,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use 5-4-3-2-1 Grounding Breath in Health → Conditions.',
    },
    triggers: [
      { label: 'Crowded / noisy venue', pressure: (g, who) => (crowdCount(g, who) >= 3 || isNoisyVenue(g, who) ? 16 : 0) },
      { label: 'High cortisol / stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 14 : 0) },
    ],
  },

  // 29. BPD / Emotional Intensity
  {
    id: 'bpd',
    label: 'BPD / Emotional Intensity',
    category: 'mental',
    summary: 'Deep emotional sensitivity and rapid mood shifts around closeness, abandonment cues, and high stress.',
    careTips: 'DBT mindfulness skills, trusted relationships, and steady sleep cushion intense emotional waves.',
    strengthNote: 'Deep empathy, passionate devotion, and vivid creative emotional depth.',
    dailyMed: {
      label: 'Morning DBT Emotional Check-In',
      minutes: 5,
      narration: 'Checked in with your feelings non-judgmentally — grounded for the day.',
    },
    rescueAction: {
      label: 'TIPP Cool Water & Grounding',
      minutes: 5,
      reliefAmount: 75,
      narration: 'Splashing cool water and paced breathing resets your emotional baseline fast.',
      onUse: (g, who) => g.addStats(who, { 'need.fun': 6 }),
    },
    flareCondition: {
      id: 'bpd-overwhelm',
      label: 'Emotional storm',
      description: 'Feelings feel raw and loud right now — TIPP Cool Water & Grounding helps steady you.',
      mood: -7,
      drains: { 'need.social': 1.15, 'need.fun': 1.15 },
      remedyHint: 'Use TIPP Cool Water & Grounding in Health → Conditions.',
    },
    triggers: [
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 60 ? 15 : 0) },
      { label: 'Low social or sleep', pressure: (g, who) => (g.stat(who, 'need.social') < 28 || g.stat(who, 'need.energy') < 28 ? 14 : 0) },
    ],
  },

  // 30. Seasonal Affective Disorder (SAD)
  {
    id: 'seasonal-affective',
    label: 'Seasonal Affective Disorder (SAD)',
    category: 'mental',
    summary: 'Cloudy weather and short grey days noticeably drain energy and spark seasonal low mood.',
    careTips: 'Morning bright-light therapy lamps, outdoor midday walks, and vitamin D lift gloomy days quickly.',
    dailyMed: {
      label: 'Morning Bright-Light Lamp (15m)',
      minutes: 10,
      narration: 'Basked in warm 10,000-lux light — brain fog lifts gently even under grey skies.',
      onUse: (g, who) => g.addStats(who, { 'need.energy': 6, 'need.fun': 5 }),
    },
    rescueAction: {
      label: 'Step Outside for Daylight',
      minutes: 10,
      reliefAmount: 65,
      narration: 'Fresh air and natural sky brightness take the heavy edge off seasonal gloom.',
    },
    flareCondition: {
      id: 'sad-slump',
      label: 'Grey-sky slump',
      description: 'Overcast skies are pulling mood and pep downward — light therapy helps.',
      mood: -5,
      drains: { 'need.energy': 1.12 },
      remedyHint: 'Use Morning Bright-Light Lamp in Health → Conditions.',
    },
    triggers: [
      { label: 'Grey / rainy weather', pressure: (g) => (isColdOrWet(g) ? 18 : 0) },
      { label: 'Indoor isolation', pressure: (g, who) => (!isOutdoors(g, who) && !isWarmOrSunny(g) ? 8 : 0) },
    ],
  },

  // 31. Eating / Appetite Recovery
  {
    id: 'appetite-recovery',
    label: 'Eating & Appetite Recovery',
    category: 'mental',
    summary: 'Navigating irregular hunger cues, mealtime stress, and steady body-neutral nourishment goals.',
    careTips: 'Gentle regular snacks, warm comforting meals, and zero-guilt hydration keep nourishment steady.',
    dailyMed: {
      label: 'Mindful Nourishment Check',
      minutes: 3,
      narration: 'Paused calmly to honor your body with gentle, guilt-free nourishment.',
    },
    rescueAction: {
      label: 'Warm Tea & Safe Snack',
      minutes: 8,
      reliefAmount: 70,
      narration: 'Warm herbal tea and a small comforting bite settle mealtime anxiety smoothly.',
      onUse: (g, who) => g.addStats(who, { 'need.food': 12 }),
    },
    flareCondition: {
      id: 'appetite-stress',
      label: 'Mealtime overwhelm',
      description: 'Appetite feels tangled right now — low-pressure hydration and safe snacks help.',
      mood: -5,
      drains: { 'need.food': 1.15 },
      remedyHint: 'Use Warm Tea & Safe Snack in Health → Conditions.',
    },
    triggers: [
      { label: 'Low hunger / skipped meal', pressure: (g, who) => (g.stat(who, 'need.food') < 28 ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 12 : 0) },
    ],
  },

  // 32. Dyslexia / Reading Processing
  {
    id: 'dyslexia',
    label: 'Dyslexia / Reading Processing',
    category: 'neurodivergent',
    summary: 'Dense text blocks and rushed reading tax eyes and energy faster, while big-picture visual thinking shines.',
    careTips: 'Short structured breaks, high-legibility Display font, and audio/hands-on learning unlock effortless flow.',
    strengthNote: 'Exceptional spatial intuition, storytelling vision, and creative big-picture synthesis.',
    dailyMed: {
      label: 'Set Comfortable Reading Rhythm',
      minutes: 2,
      narration: 'Enabled clean chunked notes and generous spacing — zero strain today.',
    },
    rescueAction: {
      label: '20-20-20 Eye & Visual Reset',
      minutes: 3,
      reliefAmount: 70,
      narration: 'Rested your eyes on the horizon — reading focus feels fresh again.',
    },
    flareCondition: {
      id: 'reading-fatigue',
      label: 'Visual text fatigue',
      description: 'Letters are swimming slightly after long study — take a brief eye reset.',
      mood: -3,
      drains: { 'need.energy': 1.1 },
      remedyHint: 'Use 20-20-20 Eye & Visual Reset in Health → Conditions.',
    },
    managedBonus: {
      id: 'dyslexia-creative',
      label: 'Big-picture visual flow',
      description: 'Relaxed pacing highlights creative synthesis and lower frustration.',
      mood: 1,
      drains: { 'need.fun': 0.9 },
    },
    triggers: [{ label: 'Low energy during study', pressure: (g, who) => (g.stat(who, 'need.energy') < 38 ? 14 : 0) }],
  },

  // 33. Sensory Processing / Misophonia
  {
    id: 'sensory-processing',
    label: 'Sensory Processing / Misophonia',
    category: 'neurodivergent',
    summary: 'Sharp repetitive background sounds, flickering lights, and scratchy fabrics spike irritation quickly.',
    careTips: 'Noise-dampening earbuds, soft textures, and quiet rooms restore calm fast.',
    strengthNote: 'Fine-tuned environmental awareness and sensitivity to texture, music, and lighting details.',
    dailyMed: {
      label: 'Pack Noise-Filtering Earplugs',
      minutes: 2,
      narration: 'High-fidelity acoustic earplugs soften harsh clatter wherever you go.',
    },
    rescueAction: {
      label: 'Deep Calm & White Noise Reset',
      minutes: 6,
      reliefAmount: 78,
      narration: 'Soothing pink noise washes out grating triggers completely.',
      onUse: (g, who) => g.addStats(who, { 'need.fun': 5 }),
    },
    flareCondition: {
      id: 'sensory-spiky',
      label: 'Sensory irritation',
      description: 'Every clink and hum feels grating — earplugs or quiet calm help immediately.',
      mood: -5,
      drains: { 'need.fun': 1.12, 'need.energy': 1.1 },
      remedyHint: 'Use Deep Calm & White Noise Reset in Health → Conditions.',
    },
    managedBonus: {
      id: 'sensory-tuned',
      label: 'Attuned sensory calm',
      description: 'Quiet acoustics make music, textures, and details feel deeply rewarding.',
      mood: 1,
      drains: { 'need.fun': 0.92 },
    },
    triggers: [{ label: 'Loud venue / crowd', pressure: (g, who) => (isNoisyVenue(g, who) || crowdCount(g, who) >= 3 ? 18 : 0) }],
  },

  // 34. Chronic Fatigue (ME/CFS)
  {
    id: 'burnout-cfs',
    label: 'Chronic Fatigue (ME/CFS)',
    category: 'neurological',
    summary: 'Deep post-exertional fatigue when pacing is pushed too far, requiring gentle energy-envelope budgeting.',
    careTips: 'Spread tasks out with unhurried pacing, hydrate with electrolytes, and take horizontal rest before hitting empty.',
    dailyMed: {
      label: 'Morning Energy Envelope Check',
      minutes: 3,
      narration: 'Mapped today’s pace carefully to avoid post-exertional crashes.',
    },
    rescueAction: {
      label: 'Horizontal Quiet Rest (15m)',
      minutes: 15,
      reliefAmount: 70,
      narration: 'Closed your eyes in stillness — cellular fatigue softens gently.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 14 }),
    },
    flareCondition: {
      id: 'cfs-crash',
      label: 'Post-exertional heaviness',
      description: 'Arms and legs feel leaden from overdoing it — rest and electrolytes help.',
      mood: -6,
      drains: { 'need.energy': 1.22 },
      remedyHint: 'Use Horizontal Quiet Rest and sleep early.',
    },
    triggers: [{ label: 'Low energy reserve', pressure: (g, who) => (g.stat(who, 'need.energy') < 34 ? 18 : 0) }],
  },

  // 35. Epilepsy / Seizure Care
  {
    id: 'epilepsy',
    label: 'Epilepsy / Seizure Care',
    category: 'neurological',
    summary: 'Neurological threshold kept steady by consistent sleep, regular meals, and daily anti-seizure medication.',
    careTips: 'Never skip evening sleep or daily medication; avoid strobe fatigue and excessive alcohol.',
    dailyMed: {
      label: 'Daily Anti-Seizure Dose',
      minutes: 2,
      narration: 'Took your steady daily neurological medication right on schedule.',
    },
    rescueAction: {
      label: 'Quiet Dim-Light Rest',
      minutes: 10,
      reliefAmount: 75,
      narration: 'Dimmed harsh lights and rested calmly until aura ripples passed.',
    },
    flareCondition: {
      id: 'epilepsy-aura',
      label: 'Neurological aura warning',
      description: 'Visual shimmer and fatigue signal you need rest, water, and zero stress right now.',
      mood: -6,
      remedyHint: 'Use Quiet Dim-Light Rest and stay hydrated.',
    },
    triggers: [
      { label: 'Sleep deprivation', pressure: (g, who) => (g.stat(who, 'need.energy') < 24 ? 18 : 0) },
      { label: 'Missed daily med', pressure: (g, who, st) => (st.lastDailyAt === undefined || g.world.time - st.lastDailyAt > 26 * 60 ? 14 : 0) },
    ],
  },

  // 36. Tinnitus / Sound Sensitivity
  {
    id: 'tinnitus',
    label: 'Tinnitus / Sound Sensitivity',
    category: 'neurological',
    summary: 'Faint phantom ringing or hum in quiet rooms that spikes temporarily with stress or loud venues.',
    careTips: 'Ambient rain soundscapes, jaw/neck relaxation, and ear protection in loud bars keep ringing barely noticeable.',
    dailyMed: {
      label: 'Neck & Jaw Release Routine',
      minutes: 3,
      narration: 'Gently massaged neck and jaw tension — ambient ringing stays whisper quiet.',
    },
    rescueAction: {
      label: 'Soft Rain Ambient Masking',
      minutes: 5,
      reliefAmount: 74,
      narration: 'Warm rain soundscape blends out ear ringing effortlessly.',
    },
    flareCondition: {
      id: 'tinnitus-ring',
      label: 'Loud ear ringing',
      description: 'Persistent ear hum is distracting — ambient sound masking helps immediately.',
      mood: -4,
      drains: { 'need.fun': 1.12 },
      remedyHint: 'Use Soft Rain Ambient Masking in Health → Conditions.',
    },
    triggers: [
      { label: 'Noisy venue', pressure: (g, who) => (isNoisyVenue(g, who) ? 16 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 10 : 0) },
    ],
  },

  // 37. Hyperthyroidism
  {
    id: 'hyperthyroid',
    label: 'Hyperthyroidism',
    category: 'endocrine',
    summary: 'Overactive thyroid metabolism sparking rapid pulse, warmth intolerance, and hunger spikes unless balanced.',
    careTips: 'Take daily thyroid-balancing medication, eat steady calories, and pace workouts calmly.',
    dailyMed: {
      label: 'Daily Thyroid Balancer (Methimazole)',
      minutes: 2,
      narration: 'Took your daily thyroid regulator — pulse and metabolic warmth settle calmly.',
    },
    rescueAction: {
      label: 'Cool Water & Seated Pace Break',
      minutes: 6,
      reliefAmount: 68,
      narration: 'Cool water and a calm seated pause slow your racing heartbeat.',
    },
    flareCondition: {
      id: 'hyperthyroid-buzz',
      label: 'Thyroid over-revving',
      description: 'Feeling jittery, overheated, and hungry quickly — cool water and rest help.',
      mood: -4,
      drains: { 'need.food': 1.15 },
      remedyHint: 'Take Daily Thyroid Balancer or Cool Water & Seated Break.',
    },
    triggers: [{ label: 'Warm weather / stress', pressure: (g, who) => (isWarmOrSunny(g) && vitalsOf(g, who).hormones.cortisol > 58 ? 14 : 0) }],
  },

  // 38. Low Blood Pressure (Hypotension)
  {
    id: 'hypotension',
    label: 'Low Blood Pressure (Hypotension)',
    category: 'cardio',
    summary: 'Occasional head-rush dizziness when standing fast or skipping fluids and savory salt.',
    careTips: 'Stay hydrated, enjoy salty snacks or broth, and rise smoothly from bed or low chairs.',
    dailyMed: {
      label: 'Morning Electrolyte & Salt Drink',
      minutes: 3,
      narration: 'Sipped a crisp electrolyte mix — blood volume and head clarity feel strong.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 22 }),
    },
    rescueAction: {
      label: 'Sit Down & Savory Snack',
      minutes: 5,
      reliefAmount: 76,
      narration: 'Seated rest with water and salted crackers clears dizziness fast.',
    },
    flareCondition: {
      id: 'hypotension-dizzy',
      label: 'Lightheaded head-rush',
      description: 'Room tilted slightly standing up — hydrate with electrolytes.',
      mood: -4,
      remedyHint: 'Use Sit Down & Savory Snack in Health → Conditions.',
    },
    triggers: [
      { label: 'Dehydration / warm weather', pressure: (g, who) => (vitalsOf(g, who).nutrients.hydration < 42 || isWarmOrSunny(g) ? 14 : 0) },
    ],
  },

  // 39. Crohn's / IBD
  {
    id: 'crohns-ibd',
    label: "Crohn's / IBD",
    category: 'digestive',
    summary: 'Inflammatory bowel sensitivity requiring gentle cooked meals, hydration, and anti-inflammatory upkeep.',
    careTips: 'Favor well-cooked proteins, rice, hydration, and daily maintenance meds; ease off harsh caffeine during flares.',
    dailyMed: {
      label: 'Daily IBD Maintenance Dose',
      minutes: 2,
      narration: 'Took your daily gut anti-inflammatory maintenance dose cleanly.',
    },
    rescueAction: {
      label: 'Warm Broth & Heating Pad',
      minutes: 12,
      reliefAmount: 72,
      narration: 'Warm broth electrolytes and soothing heat ease abdominal cramps gently.',
      onUse: (g, who) => absorbNutrients(g, who, { hydration: 18 }),
    },
    flareCondition: {
      id: 'ibd-flare',
      label: 'IBD gut flare',
      description: 'Stomach cramps and drained energy — warm broth and rest settle the flare.',
      mood: -6,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Warm Broth & Heating Pad in Health → Conditions.',
    },
    triggers: [{ label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 16 : 0) }],
  },

  // 40. Psoriasis
  {
    id: 'psoriasis',
    label: 'Psoriasis',
    category: 'respiratory',
    summary: 'Autoimmune skin patches on elbows or knees that flare in dry cold weather or high stress.',
    careTips: 'Daily topical barrier care, warm light, and stress pacing keep skin calm and comfortable.',
    dailyMed: {
      label: 'Daily Topical Skin Therapy',
      minutes: 3,
      narration: 'Applied soothing topical lotion — skin plaques stay calm and soft.',
    },
    rescueAction: {
      label: 'Warm Oatmeal Soak / Balm',
      minutes: 8,
      reliefAmount: 72,
      narration: 'Gentle oatmeal balm calms tightness and skin flaking cleanly.',
    },
    flareCondition: {
      id: 'psoriasis-flare',
      label: 'Psoriasis skin flare',
      description: 'Dry scaly patches feel tight and itchy — topical skin care helps.',
      mood: -4,
      drains: { 'need.hygiene': 1.12 },
      remedyHint: 'Use Daily Topical Skin Therapy or Oatmeal Balm.',
    },
    triggers: [
      { label: 'Cold / dry air', pressure: (g) => (isColdOrWet(g) ? 14 : 0) },
      { label: 'High stress', pressure: (g, who) => (vitalsOf(g, who).hormones.cortisol > 64 ? 12 : 0) },
    ],
  },

  // 41. Rheumatoid Arthritis
  {
    id: 'rheumatoid-arthritis',
    label: 'Rheumatoid Arthritis',
    category: 'musculoskeletal',
    summary: 'Autoimmune morning joint stiffness in hands and knees eased by gentle warm-ups and anti-inflammatory meds.',
    careTips: 'Warm water in the morning, low-impact movement, and consistent prescription meds protect joint ease.',
    dailyMed: {
      label: 'Daily Joint Care Med',
      minutes: 2,
      narration: 'Took daily joint anti-inflammatory medication — hands move smoothly today.',
    },
    rescueAction: {
      label: 'Warm Paraffin / Hand Soak',
      minutes: 8,
      reliefAmount: 74,
      narration: 'Soaking stiff joints in warm water melts away soreness.',
    },
    flareCondition: {
      id: 'ra-stiffness',
      label: 'Joint stiffness flare',
      description: 'Knuckles and knees ache and feel stiff — warm soak relieves it fast.',
      mood: -6,
      remedyHint: 'Use Warm Paraffin / Hand Soak in Health → Conditions.',
    },
    triggers: [
      { label: 'Damp / cold weather', pressure: (g) => (isColdOrWet(g) ? 16 : 0) },
      { label: 'Fatigue', pressure: (g, who) => (g.stat(who, 'need.energy') < 30 ? 10 : 0) },
    ],
  },

  // 42. PMDD (Premenstrual Dysphoric)
  {
    id: 'pmdd',
    label: 'PMDD (Luteal Sensitivity)',
    category: 'reproductive',
    summary: 'Sharp premenstrual mood, sensory, and fatigue shifts during the late luteal phase.',
    careTips: 'Track cycle phase gently, prioritize extra rest during luteal days, and lean on calming self-care.',
    dailyMed: {
      label: 'Luteal Support & B6 Routine',
      minutes: 2,
      narration: 'Took calming luteal support — hormone mood turbulence softens noticeably.',
    },
    rescueAction: {
      label: 'Cozy Rest & Warm Compress',
      minutes: 10,
      reliefAmount: 72,
      narration: 'Warm comfort and zero social pressure restore emotional equilibrium.',
      onUse: (g, who) => g.addStats(who, { 'need.fun': 6 }),
    },
    flareCondition: {
      id: 'pmdd-wave',
      label: 'PMDD luteal storm',
      description: 'Heavy luteal irritability and sadness hitting hard — gentle rest helps.',
      mood: -7,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Cozy Rest & Warm Compress in Health → Conditions.',
    },
    triggers: [
      {
        label: 'Luteal cycle / stress',
        pressure: (g, who) => {
          const v = vitalsOf(g, who);
          return (v.cycle.mode === 'natural' && v.cycle.cycleDay >= 19) || v.hormones.cortisol > 64 ? 16 : 0;
        },
      },
    ],
  },
];

const careStrengths: Record<string, Omit<SimModifier, 'label'>> = {
  adhd: { gains: { 'attribute.creativity': 1.12 } },
  autism: { gains: { 'skill.*': 1.2, 'attribute.creativity': 1.2 } },
  anxiety: { gains: { 'skill.computing': 1.05 } },
  bpd: { impressions: { social: 0.05 }, gains: { 'attribute.creativity': 1.08 } },
  dyslexia: { gains: { 'attribute.creativity': 1.12 } },
  'sensory-processing': { gains: { 'attribute.creativity': 1.12 } },
};
function effectLabel(effect: Omit<SimModifier, 'label'>): string {
  return Object.entries(effect)
    .flatMap(([kind, values]) =>
      typeof values === 'number'
        ? [kind + ' ' + values]
        : typeof values === 'object' && values
          ? Object.entries(values).map(([key, amount]) => humanizeStatKey(key) + ' ' + kind + ' ' + (kind === 'impressions' ? '+' : '×') + amount)
          : [],
    )
    .join(', ');
}
function environmentalRules(def: ChronicConditionDef): TriggerRule[] {
  if (def.environmentTriggers) return def.environmentTriggers;
  const linked = flareMicroNeedMultipliers(def);
  if (linked['airway-comfort']) return [{ metric: 'airQuality', max: 45, pressure: 5 }];
  if (linked['sensory-load']) return [{ metric: 'noise', min: 75, pressure: 4 }];
  if (linked['pain-mobility']) return [{ metric: 'exertion', min: 75, pressure: 4 }];
  if (linked['social-battery']) return [{ metric: 'crowd', min: 75, pressure: 3 }];
  return [];
}
function baselineFor(def: ChronicConditionDef): Omit<SimModifier, 'label'> {
  if (def.baseline) return def.baseline;
  const minutes = Object.fromEntries(
    Object.entries(flareTimeMultipliers(def)).map(([category, mult]) => [category, Math.round((1 + (mult - 1) * 0.2) * 100) / 100]),
  );
  return { minutes: { ...minutes, Needs: 0.98 } };
}

/** Live effects of flaring custom conditions (built-in and modded flares are engine conditions instead). */
export function customFlareModifiers(game: Game, who: Id): SimModifier[] {
  const out: SimModifier[] = [];
  for (const [cid, st] of Object.entries(chronicHealthOf(game, who))) {
    const def = chronicConditionDef(game, cid);
    if (!def) continue;
    out.push({ label: def.label, tone: 'neutral', ...baselineFor(def) });
    if (st.flare <= 25 && careStrengths[cid]) out.push({ label: def.strengthNote ?? def.label, tone: 'good', ...careStrengths[cid] });
    if (st.flare <= 25 && !def.managedBonus) out.push({ label: def.label + ' · well managed', tone: 'good', drains: { 'need.energy': 0.97 } });
    if (!st.flaring || game.content.conditions.has(def.flareCondition.id)) continue;
    out.push({
      label: def.flareCondition.label,
      tone: 'bad',
      mood: def.flareCondition.mood,
      ...(def.flareCondition.drains ? { drains: def.flareCondition.drains } : {}),
      minutes: flareTimeMultipliers(def),
    });
  }
  return out;
}

export function registerChronicHealthSystem(api: ModApi): void {
  api.defineRegistry<ChronicConditionDef>(REGISTRY_ID);
  api.modifier({ id: 'core-life.custom-flares', resolve: customFlareModifiers });
  for (const def of BUILTIN_CHRONIC_CONDITIONS) {
    registerChronicCondition(api, def);
  }

  api.event<{ who: Id; map: Json }>({
    id: 'chronic.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.chronicConditions = structuredClone(d.map);
    },
    describe: () => null,
  });

  // Hourly deterministic evaluation across ALL registered chronic conditions (built-in + modded!)
  api.system({
    id: 'core-life.chronic-health',
    each: 'player',
    every: 60,
    run(game) {
      const me = game.player;
      const cur = chronicHealthOf(game, me.id);
      const ids = Object.keys(cur);
      if (!ids.length) return;

      const next: ChronicHealthMap = {};
      let changed = false;

      const cfg = medicalConfigOf(game);
      for (const condId of ids) {
        const st = cur[condId]!;
        const def = chronicConditionDef(game, condId);
        if (!def) continue;
        const isMentalOrNeuro = def.category === 'mental' || def.category === 'neurodivergent';
        if (isMentalOrNeuro && !cfg.mentalHealthAndNeuro) {
          next[condId] = st;
          continue;
        }

        const needs = microNeedsEnabled(game) ? microNeedsOf(game, me.id) : {};
        let pressure = Object.keys(flareMicroNeedMultipliers(def)).reduce((sum, id) => sum + Math.max(0, 30 - (needs[id] ?? 100)) * 0.4, 0);
        for (const trig of def.triggers) {
          pressure += Math.max(0, trig.pressure(game, me.id, st));
        }
        const rules = environmentalRules(def);
        if (rules.length) {
          const env = environmentOf(game, me.id);
          for (const rule of rules) pressure += triggerPressure(env, rule);
        }
        if (isMentalOrNeuro) pressure *= cfg.mentalSensitivityMult;

        const intervalH = def.dailyMed?.intervalHours ?? 24;
        const dailyProtected = !!def.dailyMed && st.lastDailyAt !== undefined && game.world.time - st.lastDailyAt < intervalH * 60;
        const protMult = dailyProtected ? (def.dailyProtectionMult ?? 0.35) : 1;
        const effectivePressure = pressure * protMult;

        const recovery = (def.baseRecoveryPerHour ?? 9) * cfg.recoverySpeedMult;
        const delta = effectivePressure > 0 ? Math.min(26, effectivePressure) - (dailyProtected ? recovery * 0.5 : 2) : -recovery;
        const nextFlare = clamp(st.flare + delta, 0, 100);

        next[condId] = { ...st, flare: nextFlare };
        if (nextFlare !== st.flare) changed = true;

        // Custom (pack) conditions have no engine condition: track the flare in state, applied as a live modifier.
        if (!game.content.conditions.has(def.flareCondition.id)) {
          const wasFlaring = !!st.flaring;
          const flaring = nextFlare >= 60 ? true : nextFlare <= 35 ? false : wasFlaring;
          if (flaring !== wasFlaring) {
            changed = true;
            if (flaring) next[condId] = { ...next[condId]!, flaring: true };
            else {
              const { flaring: _off, ...rest } = next[condId]!;
              next[condId] = rest;
            }
            if (flaring) game.narrate(`${def.label} flare-up: ${def.flareCondition.description}`, 'bad');
          }
          continue;
        }

        if (nextFlare >= 60 && game.content.conditions.has(def.flareCondition.id)) {
          const already = game.hasCondition(me.id, def.flareCondition.id);
          game.addCondition(me.id, def.flareCondition.id, 3);
          if (def.managedBonus) game.removeCondition(me.id, def.managedBonus.id);
          if (!already) {
            game.narrate(`${def.label} flare-up: ${def.flareCondition.description}`, 'bad');
          }
        } else if (nextFlare <= 35) {
          game.removeCondition(me.id, def.flareCondition.id);
          if (nextFlare <= 25 && def.managedBonus && game.content.conditions.has(def.managedBonus.id)) {
            game.addCondition(me.id, def.managedBonus.id, 3);
          }
        }
      }

      if (changed) {
        game.emit('chronic.update', { who: me.id, map: next as unknown as Json });
      }
    },
  });
}
