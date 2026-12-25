// Condition-linked reserves. High values mean comfortable. The sensory comfort reserve is the inverse of legacy sensory load.

import { COLD_SLEEP } from './grounds';
import type { ActionCtx, ActionDef, Game, Id, Json, ModApi, SimModifier } from '@lifesim/engine';
import { environmentOf, triggerPressure, type TriggerRule } from './environment';
import { chronicConditionDef, chronicHealthOf, flareMicroNeedMultipliers } from './health-conditions';
import { mindStateOf } from './mind-body-identity';
import { vitalsOf } from './food-health';
import { medicalConfigOf } from './medical-sim';

export type MicroNeedId = string;

export interface MicroNeedDef {
  id: string;
  label: string;
  description: string;
  lowLabel: string;
  care: { label: string; minutes: number; restore: number; narration: string };
  triggers: TriggerRule[];
  low: Omit<SimModifier, 'label'>;
  veryLow: Omit<SimModifier, 'label'>;
  traits?: string[];
  high?: Omit<SimModifier, 'label'>;
}

function need(
  id: string,
  label: string,
  description: string,
  lowLabel: string,
  care: string,
  triggers: TriggerRule[],
  low: MicroNeedDef['low'],
): MicroNeedDef {
  return {
    id,
    label,
    description,
    lowLabel,
    care: { label: care, minutes: 10, restore: 35, narration: care + '. You feel a little more settled.' },
    high: { mood: 1 },
    triggers,
    low,
    veryLow: { ...low, mood: (low.mood ?? -2) * 2 },
  };
}

export const MICRO_NEEDS: readonly MicroNeedDef[] = [
  need(
    'sensory-load',
    'Sensory comfort',
    'Remaining capacity for noise and stimulation.',
    'Overstimulated',
    'Take a quiet break',
    [{ metric: 'noise', min: 60, pressure: 12 }],
    { mood: -3, minutes: { Social: 1.1 } },
  ),
  need(
    'dopamine-drive',
    'Motivation',
    'Interest and variety help sustain attention.',
    'Understimulated',
    'Switch to an engaging activity',
    [{ metric: 'exertion', max: 20, pressure: 4 }],
    { mood: -2, gains: { 'skill.*': 0.95 } },
  ),
  need(
    'executive-spoons',
    'Executive spoons',
    'Capacity for planning and starting tasks.',
    'Low on spoons',
    'Break a task into small steps',
    [{ metric: 'exertion', min: 55, pressure: 9 }],
    { mood: -2, minutes: { Learning: 1.1 } },
  ),
  need(
    'social-battery',
    'Social battery',
    'Energy for time with other people.',
    'Socially drained',
    'Take some time alone',
    [{ metric: 'crowd', min: 45, pressure: 10 }],
    { mood: -2, minutes: { Talk: 1.1 } },
  ),
  need(
    'glycemic-stability',
    'Glycemic stability',
    'Comfort follows the existing simulation of blood glucose.',
    'Glucose fluctuating',
    'Pause to review your routine',
    [],
    { mood: -2, drains: { 'need.energy': 1.08 } },
  ),
  need(
    'pain-mobility',
    'Mobility comfort',
    'How comfortable movement feels today.',
    'Movement feels difficult',
    'Take a paced rest break',
    [{ metric: 'exertion', min: 50, pressure: 10 }],
    { mood: -2, minutes: { Fitness: 1.12 } },
  ),
  need(
    'airway-comfort',
    'Airway comfort',
    'Breathing comfort varies with air quality and exertion.',
    'Breathing feels uncomfortable',
    'Rest in a comfortable spot',
    [
      { metric: 'airQuality', max: 55, pressure: 12 },
      { metric: 'exertion', min: 70, pressure: 8 },
    ],
    { mood: -2, minutes: { Fitness: 1.1 } },
  ),
];
export const MICRO_NEED_IDS = MICRO_NEEDS.map((n) => n.id);
const FULL = 88;
const LOW = 30;
const VERY_LOW = 12;
const OFFER_BELOW = 45;
const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));
export type MicroNeeds = Record<string, number>;
export const microNeedsEnabled = (game: Game) => medicalConfigOf(game).microNeeds;
export const microNeedDef = (id: string, game?: Game) =>
  game?.content.customRegistry<MicroNeedDef>('micro-needs')?.get(id) ?? MICRO_NEEDS.find((n) => n.id === id);

function activeNeeds(game: Game, who: Id): MicroNeedDef[] {
  const character = game.world.characters[who];
  if (!character) return [];
  const defs = game.content.customRegistry<MicroNeedDef>('micro-needs')?.all() ?? [];
  if (!character.flags.chronicConditions && !defs.some((d) => d.traits?.some((t) => character.traits.includes(t)))) return [];
  if (!microNeedsEnabled(game)) return [];
  const ids = new Set<string>();
  for (const cid of Object.keys(chronicHealthOf(game, who))) {
    const def = chronicConditionDef(game, cid);
    if (def) for (const id of Object.keys(flareMicroNeedMultipliers(def))) ids.add(id);
  }
  return defs.filter((def) => ids.has(def.id) || def.traits?.some((t) => character.traits.includes(t)));
}
export function microNeedsOf(game: Game, who: Id): MicroNeeds {
  return readReserves(game, who, activeNeeds(game, who));
}
function readReserves(game: Game, who: Id, defs: MicroNeedDef[]): MicroNeeds {
  if (!defs.length) return {};
  const out: MicroNeeds = {};
  const raw = game.world.characters[who]?.flags.microNeeds as MicroNeeds | undefined;
  const mind = mindStateOf(game, who);
  const legacy = game.world.characters[who]?.flags.mindWellbeing
    ? ({ 'sensory-load': 100 - mind.sensoryLoad, 'executive-spoons': mind.executiveSpoons, 'social-battery': mind.socialBattery } as MicroNeeds)
    : {};
  for (const def of defs) {
    const value = legacy[def.id] ?? raw?.[def.id] ?? FULL;
    out[def.id] = Number.isFinite(value) ? clamp(value) : FULL;
  }
  return out;
}

export interface MicroNeedReport {
  def: MicroNeedDef;
  value: number;
  status: 'fine' | 'low' | 'very-low';
  statusWord: string;
}

export function microNeedsReport(game: Game, who: Id): MicroNeedReport[] {
  const defs = activeNeeds(game, who);
  if (!defs.length) return [];
  const cur = readReserves(game, who, defs);
  return defs.map((def) => {
    const value = Math.round(cur[def.id]!);
    const status = value < VERY_LOW ? 'very-low' : value < LOW ? 'low' : 'fine';
    return { def, value, status, statusWord: status === 'fine' ? 'Fine' : def.lowLabel };
  });
}

export function microNeedModifiers(game: Game, who: Id): SimModifier[] {
  return microNeedsReport(game, who).flatMap((r): SimModifier[] => {
    if (r.status === 'fine') return r.value >= 90 && r.def.high ? [{ label: r.def.label + ' · comfortable', tone: 'good', ...r.def.high }] : [];
    return [{ label: r.def.lowLabel, tone: 'bad', ...(r.status === 'very-low' ? r.def.veryLow : r.def.low) }];
  });
}
export function tendMicroNeeds(game: Game, who: Id, patch: Partial<MicroNeeds>, mode: 'restore' | 'set' = 'restore'): void {
  const cur = microNeedsOf(game, who);
  const next = { ...(game.world.characters[who]?.flags.microNeeds as MicroNeeds | undefined) };
  let changed = false;
  const mind = mindStateOf(game, who);
  let mindChanged = false;
  for (const [id, v] of Object.entries(patch)) {
    if (!(id in cur) || typeof v !== 'number' || !Number.isFinite(v)) continue;
    const value = clamp(mode === 'set' ? v : cur[id]! + v);
    if (next[id] === value && cur[id] === value) continue;
    next[id] = value;
    changed = true;
    if (id === 'sensory-load') {
      mind.sensoryLoad = 100 - value;
      mindChanged = true;
    }
    if (id === 'executive-spoons') {
      mind.executiveSpoons = value;
      mindChanged = true;
    }
    if (id === 'social-battery') {
      mind.socialBattery = value;
      mindChanged = true;
    }
  }
  if (changed) game.setFlag(who, 'microNeeds', next);
  if (mindChanged) game.emit('mind.wellbeing.update', { who, state: mind as unknown as Json });
}
export function microNeedsHour(game: Game, who: Id, cur = microNeedsOf(game, who)): MicroNeeds {
  const next = { ...cur };
  if (!Object.keys(cur).length) return next;
  const env = environmentOf(game, who);
  const chronic = chronicHealthOf(game, who);
  for (const def of activeNeeds(game, who)) {
    let mult = 1;
    for (const [id, state] of Object.entries(chronic)) {
      const condition = state.flare >= 60 && chronicConditionDef(game, id);
      if (condition) mult = Math.max(mult, flareMicroNeedMultipliers(condition)[def.id] ?? 1);
    }
    let pressure = def.triggers.reduce((sum, rule) => sum + triggerPressure(env, rule), 0);
    if (def.id === 'glycemic-stability') pressure += Math.min(15, Math.abs(vitalsOf(game, who).diabetes.glucoseMgDl - 100) / 7);
    const delta = pressure > 0 ? -pressure * mult : 5;
    next[def.id] = clamp(cur[def.id]! + delta);
  }
  return next;
}

const careAction: ActionDef = {
  id: 'core-life.micro-care',
  label: 'Look after yourself',
  category: 'Needs',
  menuGroup: 'Self-care',
  priority: 70,
  description: 'Take a break or tend to a need linked to a health condition or trait.',
  visible: (ctx) => microNeedsEnabled(ctx.game) && ctx.actor.id === ctx.world.playerId,
  variants(ctx) {
    const cur = microNeedsOf(ctx.game, ctx.actor.id);
    // Offered once a need is actually low, so menus stay calm; the needs panel shows the levels before then.
    return activeNeeds(ctx.game, ctx.actor.id)
      .filter((n) => cur[n.id]! < OFFER_BELOW)
      .map((n) => ({
        key: n.id,
        label: n.care.label,
        description: `${n.label}: ${Math.round(cur[n.id]!)}%. ${n.description}`,
        data: { need: n.id },
      }));
  },
  available(ctx) {
    const def = microNeedDef(ctx.variant?.key ?? '', ctx.game);
    return !!def;
  },
  urgency(ctx: ActionCtx) {
    const def = microNeedDef(ctx.variant?.key ?? '', ctx.game);
    if (!def) return 0;
    const v = microNeedsOf(ctx.game, ctx.actor.id)[def.id]!;
    return v < VERY_LOW ? 0.6 : v < LOW ? 0.2 : 0;
  },
  minutes: (ctx) => microNeedDef(ctx.variant?.key ?? '', ctx.game)?.care.minutes ?? 3,
  perform(ctx) {
    const def = microNeedDef(ctx.variant?.key ?? '', ctx.game);
    if (!def) return;
    const patch: Partial<Record<MicroNeedId, number>> = { [def.id]: def.care.restore };
    tendMicroNeeds(ctx.game, ctx.actor.id, patch);
    ctx.game.narrate(def.care.narration, 'good');
  },
};

export function microNeedsOnConsume(game: Game, who: Id, _itemId: string, tags: readonly string[]): void {
  if (tags.includes('meal') || tags.includes('food')) tendMicroNeeds(game, who, { 'glycemic-stability': 4 });
}
export function registerMicroNeeds(api: ModApi): void {
  const registry = api.defineRegistry<MicroNeedDef>('micro-needs');
  for (const def of MICRO_NEEDS) registry.add(def);
  api.action(careAction);
  api.modifier({ id: 'core-life.micro-needs', resolve: microNeedModifiers });
  api.system({
    id: 'core-life.micro-needs',
    every: 60,
    run(game) {
      if (!microNeedsEnabled(game)) return;
      for (const person of game.people()) {
        if (!Object.keys(chronicHealthOf(game, person.id)).length && !person.traits.length) continue;
        if (game.hasCondition(person.id, COLD_SLEEP)) continue;
        const current = microNeedsOf(game, person.id);
        if (Object.keys(current).length) tendMicroNeeds(game, person.id, microNeedsHour(game, person.id, current), 'set');
      }
    },
  });
}
