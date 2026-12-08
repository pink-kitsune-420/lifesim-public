// Universal, Modular Chronic Health Conditions Registry & Simulation Engine.
// Any mod can register new chronic conditions via `registerChronicCondition(api, def)` or
// `api.registry<ChronicConditionDef>('chronic-conditions').register(...)` and automatically get:
//   - Toggleable character health profile (zero-friction on existing saves)
//   - Deterministic hourly trigger evaluation & gentle passive recovery
//   - Daily preventive & fast-acting rescue medications with pharmacy refills
//   - Automatic HUD/dashboard rendering & GP clinic checkup integration.

import { minuteOfDay, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { absorbNutrients, vitalsOf } from './food-health';
import { customMedicalDefsOf, medicalConfigOf, takeSubstance, type CustomConditionSpec } from './medical-sim';

export type ChronicCategory =
  'neurodivergent' | 'mental' | 'reproductive' | 'respiratory' | 'neurological' | 'digestive' | 'endocrine' | 'cardio' | 'musculoskeletal';

export const CHRONIC_CATEGORIES: readonly { id: ChronicCategory; label: string }[] = [
  { id: 'neurodivergent', label: 'Neurodivergent & Sensory' },
  { id: 'mental', label: 'Mental Health' },
  { id: 'reproductive', label: 'Reproductive & Cycle' },
  { id: 'respiratory', label: 'Airway, Allergy & Skin' },
  { id: 'neurological', label: 'Neurological & Sleep' },
  { id: 'digestive', label: 'Digestive & Blood' },
  { id: 'endocrine', label: 'Endocrine & Cardio' },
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
  dailyMed?: ChronicMedSpec;
  rescueAction?: ChronicMedSpec & { reliefAmount?: number };
  flareCondition: {
    id: Id;
    label: string;
    description: string;
    mood: number;
    drains?: Record<string, number>;
    remedyHint: string;
  };
  triggers: ChronicTriggerDef[];
  /** Hourly flare reduction when triggers are quiet (default 9). */
  baseRecoveryPerHour?: number;
  /** Multiplier on trigger pressure when daily preventive med is active (default 0.35). */
  dailyProtectionMult?: number;
  /** Optional custom clinic summary line. */
  clinicNote?: (game: Game, who: Id, state: ActiveChronicState) => string;
}

export type ChronicHealthMap = Record<Id, ActiveChronicState>;

const REGISTRY_ID = 'chronic-conditions';
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

function customSpecToChronicDef(spec: CustomConditionSpec): ChronicConditionDef {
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
      mood: -Math.abs(spec.flareMoodPenalty || 6),
      remedyHint: spec.careTips,
    },
    triggers: [triggerPressure],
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
    const flaring = flare >= 60 || game.hasCondition(who, def.flareCondition.id);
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
    return { ok: true, message: `Turned off ${def.label}.` };
  }
  if (!cur[condId]) {
    cur[condId] = {
      flare: 12,
      dailyDosesLeft: def.dailyMed?.itemId ? (def.dailyMed.starterDoses ?? 14) : 0,
      rescueDosesLeft: def.rescueAction?.itemId ? (def.rescueAction.starterDoses ?? 10) : 0,
    };
    game.emit('chronic.update', { who, map: cur as unknown as Json });
  }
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
      remedyHint: def.flareCondition.remedyHint,
    },
    { override: true },
  );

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
const weatherId = (game: Game) => ((game.world.flags.weather as { id?: string } | undefined)?.id ?? 'clear').toLowerCase();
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
      remedyHint: 'Do a 5-Minute Reset or take your daily routine in Health → Conditions.',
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
      narration: 'Ten calm minutes away from screens with slow breathing settles your racing mind.',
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
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Use Quiet Sensory Decompression in Health → Mind & Neuro or head somewhere calm.',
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
      drains: { 'need.energy': 1.12 },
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
];

export function registerChronicHealthSystem(api: ModApi): void {
  api.defineRegistry<ChronicConditionDef>(REGISTRY_ID);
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

        let pressure = 0;
        for (const trig of def.triggers) {
          pressure += Math.max(0, trig.pressure(game, me.id, st));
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

        if (nextFlare >= 60 && game.content.conditions.has(def.flareCondition.id)) {
          const already = game.hasCondition(me.id, def.flareCondition.id);
          game.addCondition(me.id, def.flareCondition.id, 3);
          if (!already) {
            game.narrate(`${def.label} flare-up: ${def.flareCondition.description}`, 'bad');
          }
        } else if (nextFlare <= 35) {
          game.removeCondition(me.id, def.flareCondition.id);
        }
      }

      if (changed) {
        game.emit('chronic.update', { who: me.id, map: next as unknown as Json });
      }
    },
  });
}
