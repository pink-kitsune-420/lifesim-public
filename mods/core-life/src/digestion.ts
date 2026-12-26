import { abdominalPlan, bodyConfigurationOf } from './body-capabilities';
import type { Game, Id, Json } from '@lifesim/engine';
import { demandWh, rechargeWh, store, type Feed } from './body-power';

// Game parameters, not clinical measurements. The existing nutrition and
// condition systems retain sole ownership of stat changes and diagnoses.
export const DIGESTIVE_MODULES = ['stomach', 'intestine', 'recycler'] as const;
export type DigestiveModule = (typeof DIGESTIVE_MODULES)[number];
type Routing = Record<DigestiveModule, Feed>;
type Portion = { water: number; solids: number; fiber: number };
const empty = (): Portion => ({ water: 0, solids: 0, fiber: 0 });
export const portionMass = (p: Portion) => p.water + p.solids + p.fiber;
const key = 'bodyTransitV1';
export function digestiveDefaults(game: Game, who: Id) {
  const abdomen = abdominalPlan(bodyConfigurationOf(game, who));
  const synthetic = abdomen === 'processor';
  const wiring: Routing = {
    stomach: synthetic ? 'bus' : abdomen === 'alchemical' || abdomen === 'enhanced' ? 'cell' : 'passive',
    intestine: synthetic ? 'bus' : abdomen === 'enhanced' ? 'cell' : 'passive',
    recycler: synthetic ? 'bus' : 'passive',
  };
  return { synthetic, wiring, abdomen };
}
function initial(game: Game, who: Id) {
  const { synthetic, wiring } = digestiveDefaults(game, who);
  return {
    enabled: false,
    gas: false,
    synthetic,
    wiring,
    at: game.world.time,
    bus: store(480, 180),
    cells: { stomach: store(12, 35), intestine: store(16, 30), recycler: store(24, 55) },
    mouth: empty(),
    esophagus: empty(),
    stomach: empty(),
    intestine: empty(),
    colon: empty(),
    bladder: 0,
    bowel: 0,
    absorbed: 0,
    recovered: 0,
    discharged: 0,
    ingested: 0,
    gasMass: 0,
    vents: 0,
    lastVent: -1,
    spentWh: 0,
    recoveredWh: 0,
    externalWh: 0,
  };
}
export type DigestiveState = ReturnType<typeof initial>;
export type DigestiveSettings = Partial<Pick<DigestiveState, 'enabled' | 'gas' | 'synthetic'>> & { wiring?: Partial<Routing> };
export function storedMass(s: DigestiveState) {
  return (
    portionMass(s.mouth) +
    portionMass(s.esophagus) +
    portionMass(s.stomach) +
    portionMass(s.intestine) +
    portionMass(s.colon) +
    s.bladder +
    s.bowel +
    s.gasMass
  );
}
function transfer(from: Portion, to: Portion, fraction: number) {
  for (const k of ['water', 'solids', 'fiber'] as const) {
    const moved = from[k] * fraction;
    from[k] -= moved;
    to[k] += moved;
  }
}
// A first-order emptying rule with a finite throughput. End the tail
// exactly so long rests and time skips become constant cost once empty.
function rate(p: Portion, halfLife: number, max: number) {
  const amount = portionMass(p);
  return amount < 0.001 ? 1 : Math.min(1 - Math.pow(0.5, 1 / halfLife), max / amount);
}
function power(s: DigestiveState, m: DigestiveModule, wanted: number) {
  const feed = s.wiring[m];
  if (feed === 'passive' || wanted <= 0) return 0;
  const source = feed === 'bus' ? s.bus : s.cells[m];
  const before = source.wh;
  const delivered = demandWh(source, wanted, 1, feed === 'bus' ? 0.92 : 1);
  s.spentWh += before - source.wh;
  return delivered / wanted;
}
function available(s: DigestiveState, m: DigestiveModule) {
  const feed = s.wiring[m];
  return !s.synthetic || feed === 'passive' || (feed === 'bus' ? s.bus : s.cells[m]).wh > 0;
}
function conversion(s: DigestiveState, m: DigestiveModule, supplied: number) {
  return !s.synthetic || s.wiring[m] === 'passive' ? 1 : supplied;
}
function minute(s: DigestiveState) {
  // Work downstream first. A swallowed portion cannot pass through every
  // stage during a single clock step.
  const c = s.colon;
  const passed = rate(c, 240, 3);
  const water = c.water * passed,
    solids = c.solids * passed,
    fiber = c.fiber * passed;
  c.water -= water;
  c.solids -= solids;
  c.fiber -= fiber;
  s.absorbed += water * 0.68;
  s.bladder += water * 0.22;
  const fermented = s.gas && !s.synthetic ? fiber * 0.04 : 0;
  s.gasMass += fermented;
  s.bowel += solids + fiber - fermented + water * 0.1;
  const i = s.intestine;
  const filtering = power(s, 'intestine', Math.min(0.36, portionMass(i) * 0.00085));
  const absorbed = conversion(s, 'intestine', filtering) * rate(i, 95 - 52 * filtering, 6 + filtering * 6);
  const drink = i.water * absorbed,
    food = i.solids * absorbed,
    rough = i.fiber * absorbed;
  i.water -= drink;
  i.solids -= food;
  i.fiber -= rough;
  const uptake = food * (0.81 + 0.16 * filtering);
  const filtered = rough * 0.42 * filtering;
  s.absorbed += uptake + drink * 0.48;
  s.recovered += filtered;
  s.bladder += drink * 0.32;
  c.water += drink * 0.2;
  c.solids += food - uptake;
  c.fiber += rough - filtered;
  const foodMass = portionMass(s.stomach);
  const boost = power(s, 'stomach', Math.min(0.42, foodMass * 0.001));
  const liquid = s.stomach.water / Math.max(0.001, foodMass);
  transfer(s.stomach, i, conversion(s, 'stomach', boost) * rate(s.stomach, (86 - 65 * liquid) / (1 + 1.4 * boost), 9 + 11 * boost));
  transfer(s.esophagus, s.stomach, 1);
  transfer(s.mouth, s.esophagus, 1);
  const pending = s.bladder + s.bowel + s.gasMass;
  if (pending > 0 && s.wiring.recycler !== 'passive') {
    const amount = Math.min(pending, 16);
    const work = power(s, 'recycler', amount * 0.036);
    const fraction = (amount * work) / pending;
    s.bladder *= 1 - fraction;
    s.bowel *= 1 - fraction;
    s.gasMass *= 1 - fraction;
    s.recovered += amount * work;
  }
  if (s.gas && s.gasMass >= 0.08) {
    s.discharged += s.gasMass;
    s.gasMass = 0;
    s.vents++;
    s.lastVent = s.at;
  }
  // Fictional fuel cell. Only chemically absorbed solids supply energy.
  if (s.synthetic) s.recoveredWh += rechargeWh(s.bus, uptake * 0.23);
}
const cache = new WeakMap<object, DigestiveState>();
function nonnegative(n: number) {
  return Number.isFinite(n) && n >= 0;
}
function storedTransit(game: Game, who: Id): DigestiveState | undefined {
  const raw = game.char(who).flags[key] as unknown as DigestiveState | undefined;
  if (
    !raw ||
    !Number.isSafeInteger(raw.at) ||
    raw.at < 0 ||
    ![raw.enabled, raw.synthetic, raw.gas].every((v) => typeof v === 'boolean') ||
    ![
      raw.bladder,
      raw.bowel,
      raw.absorbed,
      raw.recovered,
      raw.discharged,
      raw.ingested,
      raw.gasMass,
      raw.spentWh,
      raw.recoveredWh,
      raw.externalWh,
    ].every(nonnegative) ||
    !Number.isSafeInteger(raw.vents) ||
    raw.vents < 0 ||
    !Number.isSafeInteger(raw.lastVent) ||
    raw.lastVent < -1 ||
    !raw.wiring ||
    !raw.bus ||
    !raw.cells ||
    ![raw.bus, ...DIGESTIVE_MODULES.map((m) => raw.cells[m])].every(
      (s) => s && Number.isFinite(s.wh) && s.wh >= 0 && Number.isFinite(s.capacity) && s.wh <= s.capacity && Number.isFinite(s.watts) && s.watts > 0,
    ) ||
    ![raw.mouth, raw.esophagus, raw.stomach, raw.intestine, raw.colon].every(
      (p) => p && [p.water, p.fiber, p.solids, portionMass(p)].every(nonnegative),
    ) ||
    !DIGESTIVE_MODULES.every((m) => raw.cells[m] && ['passive', 'bus', 'cell'].includes(raw.wiring[m]))
  )
    return;
  return raw;
}

export function digestionOf(game: Game, who: Id): Readonly<DigestiveState> | undefined {
  const raw = storedTransit(game, who);
  if (!raw?.enabled) return raw;
  // Check compatibility even on the same tick and for imported saves.
  if (digestiveDefaults(game, who).abdomen === 'none') return { ...raw, enabled: false };
  return advanceTransit(game, raw);
}

// Called on a live appearance event. Settle the old routes up to this
// instant, then store the pause through the same event as a manual stop.
// Replaying either flag needs no clock, hooks or implicit reactivation.
export function suspendMissingTract(game: Game, who: Id) {
  if (!game.world.characters[who]?.flags[key]) return;
  const raw = storedTransit(game, who);
  if (!raw?.enabled || digestiveDefaults(game, who).abdomen !== 'none') return;
  const s = structuredClone(advanceTransit(game, raw));
  s.enabled = false;
  settleGas(s);
  save(game, who, s);
}
function advanceTransit(game: Game, raw: DigestiveState) {
  if (game.world.time <= raw.at) return raw;
  const prior = cache.get(raw);
  if (prior?.at === game.world.time) return prior;
  const s = structuredClone(prior && prior.at < game.world.time ? prior : raw);
  const end = game.world.time;
  while (s.at < end) {
    const active =
      portionMass(s.mouth) +
      portionMass(s.esophagus) +
      (available(s, 'stomach') ? portionMass(s.stomach) : 0) +
      (available(s, 'intestine') ? portionMass(s.intestine) : 0) +
      portionMass(s.colon);
    const battery = s.wiring.recycler === 'bus' ? s.bus : s.cells.recycler;
    const recycling = s.wiring.recycler !== 'passive' && battery.wh > 0 && s.bowel + s.bladder + s.gasMass > 1e-8;
    const dt = active > 0 || recycling ? 1 : end - s.at;
    s.at += dt;
    if (s.synthetic) s.spentWh += demandWh(s.bus, (18 * dt) / 60, dt);
    if (active > 0 || recycling) minute(s);
  }
  cache.set(raw, s);
  return s;
}
function save(game: Game, who: Id, s: DigestiveState) {
  game.setFlag(who, key, s as unknown as Json);
}
export function configureDigestion(game: Game, who: Id, config: DigestiveSettings) {
  const s = structuredClone(digestionOf(game, who) ?? initial(game, who)) as DigestiveState;
  s.at = game.world.time;
  if (config.enabled !== undefined) s.enabled = config.enabled === true && digestiveDefaults(game, who).abdomen !== 'none';
  if (config.synthetic !== undefined) s.synthetic = config.synthetic === true;
  if (config.gas !== undefined) s.gas = config.gas === true;
  for (const m of DIGESTIVE_MODULES) {
    const route = config.wiring?.[m];
    if (route === 'passive' || route === 'cell' || route === 'bus') s.wiring[m] = route;
  }
  settleGas(s);
  save(game, who, s);
}
function settleGas(s: DigestiveState) {
  if (!s.enabled || !s.gas || s.synthetic) {
    s.gas = false;
    s.bowel += s.gasMass;
    s.gasMass = 0;
    s.lastVent = -1;
  }
}
export function ingestPortion(game: Game, who: Id, portion: Partial<Portion>) {
  const current = digestionOf(game, who);
  if (!current?.enabled) return;
  const s = structuredClone(current) as DigestiveState;
  for (const k of ['water', 'solids', 'fiber'] as const) {
    const v = portion[k] ?? 0;
    if (!Number.isFinite(v) || v <= 0) continue;
    const g = Math.min(v, 2000);
    s.mouth[k] += g;
    s.ingested += g;
  }
  if (s.ingested !== current.ingested) save(game, who, s);
}
export interface WasteDischargeEvent {
  who: Id;
  placeId: Id;
  district?: Id;
  urineGrams: number;
  solidGrams: number;
  fluidGrams?: number;
  totalGrams: number;
  source: 'player' | 'npc' | 'household';
}
export type WasteDischargeSink = (game: Game, ev: WasteDischargeEvent) => void;
const WASTE_SINKS = new Map<string, WasteDischargeSink>();

/** Register a downstream sink (such as municipal/district sanitation) invoked when waste is discharged. */
export function registerWasteDischargeSink(id: string, sink: WasteDischargeSink): void {
  if (!id || typeof sink !== 'function') return;
  WASTE_SINKS.set(id, sink);
}

export function unregisterWasteDischargeSink(id: string): boolean {
  return WASTE_SINKS.delete(id);
}

export function useBathroom(game: Game, who: Id): { ok: boolean; urineGrams: number; solidGrams: number; totalGrams: number } {
  const current = digestionOf(game, who);
  if (!current?.enabled || !(current.bladder + current.bowel > 0)) {
    return { ok: false, urineGrams: 0, solidGrams: 0, totalGrams: 0 };
  }
  const s = structuredClone(current) as DigestiveState;
  const urineGrams = Math.round(s.bladder * 100) / 100;
  const solidGrams = Math.round(s.bowel * 100) / 100;
  const totalGrams = Math.round((s.bladder + s.bowel) * 100) / 100;
  s.discharged += s.bladder + s.bowel;
  s.bladder = s.bowel = 0;
  save(game, who, s);
  const ch = game.world.characters[who];
  if (ch && totalGrams > 0) {
    const placeId = ch.location;
    const ev: WasteDischargeEvent = {
      who,
      placeId,
      district: game.world.places[placeId]?.district,
      urineGrams,
      solidGrams,
      fluidGrams: 0,
      totalGrams,
      source: ch.isPlayer ? 'player' : 'npc',
    };
    for (const sink of WASTE_SINKS.values()) {
      try {
        sink(game, ev);
      } catch {
        // Isolate downstream waste sink errors from character transit saves.
      }
    }
  }
  return { ok: true, urineGrams, solidGrams, totalGrams };
}

export function bathroomUrgencyOf(game: Game, who: Id): { bladderPct: number; bowelPct: number; urgency: 'none' | 'mild' | 'urgent' | 'critical' } {
  const s = digestionOf(game, who);
  if (!s?.enabled) return { bladderPct: 0, bowelPct: 0, urgency: 'none' };
  const bladderPct = Math.min(100, Math.round((s.bladder / 450) * 1000) / 10);
  const bowelPct = Math.min(100, Math.round(((s.bowel + portionMass(s.colon)) / 400) * 1000) / 10);
  const peak = Math.max(bladderPct, bowelPct);
  const urgency = peak >= 92 ? 'critical' : peak >= 75 ? 'urgent' : peak >= 50 ? 'mild' : 'none';
  return { bladderPct, bowelPct, urgency };
}

/** Apply gentle or realistic comfort pressure when bladder/bowel urgency is high. */
export function stepDigestionNeeds(game: Game, who: Id, mode: 'off' | 'gentle' | 'realistic' = 'gentle'): void {
  if (mode === 'off') return;
  const { urgency } = bathroomUrgencyOf(game, who);
  if (urgency !== 'urgent' && urgency !== 'critical') return;
  if (!game.content.stats.has('need.fun')) return;
  const base = mode === 'realistic' ? -3.5 : -1.5;
  const delta = urgency === 'critical' ? base - 1.5 : base;
  game.addStats(who, { 'need.fun': delta });
}

export type ColonInfusionSolution = 'warm-water' | 'saline' | 'herbal' | 'mineral-oil' | 'arcane-tonic' | 'synth-flush';

export interface ColonPrepState {
  activeSolution: ColonInfusionSolution | null;
  retainedMl: number;
  retentionUntil: number;
  lastCleansedAt: number;
  cleanliness01: number;
  cleanUntil: number;
}

const prepKey = 'colonPrepV1';
const EMPTY_PREP: ColonPrepState = {
  activeSolution: null,
  retainedMl: 0,
  retentionUntil: -1,
  lastCleansedAt: -1,
  cleanliness01: 0,
  cleanUntil: -1,
};

const SOLUTION_MOBILIZE: Record<ColonInfusionSolution, number> = {
  'warm-water': 0.55,
  saline: 0.72,
  herbal: 0.62,
  'mineral-oil': 0.78,
  'arcane-tonic': 0.85,
  'synth-flush': 0.88,
};

function readPrep(game: Game, who: Id): ColonPrepState {
  const raw = game.world.characters[who]?.flags[prepKey] as unknown as Partial<ColonPrepState> | undefined;
  if (!raw || typeof raw !== 'object') return EMPTY_PREP;
  return {
    activeSolution: raw.activeSolution && raw.activeSolution in SOLUTION_MOBILIZE ? raw.activeSolution : null,
    retainedMl: Number.isFinite(raw.retainedMl) ? Math.max(0, Number(raw.retainedMl)) : 0,
    retentionUntil: Number.isFinite(raw.retentionUntil) ? Number(raw.retentionUntil) : -1,
    lastCleansedAt: Number.isFinite(raw.lastCleansedAt) ? Number(raw.lastCleansedAt) : -1,
    cleanliness01: Number.isFinite(raw.cleanliness01) ? Math.max(0, Math.min(1, Number(raw.cleanliness01))) : 0,
    cleanUntil: Number.isFinite(raw.cleanUntil) ? Number(raw.cleanUntil) : -1,
  };
}

/** Read current colon cleansing/prep status without mutating state or `game.rng`. */
export function colonCleanlinessOf(
  game: Game,
  who: Id,
): {
  cleanliness01: number;
  retainedMl: number;
  retentionMinutesLeft: number;
  activeSolution: ColonInfusionSolution | null;
  cleanHoursLeft: number;
} {
  const prep = readPrep(game, who);
  const now = game.world.time;
  const retentionMinutesLeft = prep.retainedMl > 0 && prep.retentionUntil > now ? Math.ceil(prep.retentionUntil - now) : 0;
  let cleanliness01 = 0;
  let cleanHoursLeft = 0;
  if (prep.cleanUntil > now && prep.cleanliness01 > 0) {
    cleanHoursLeft = Math.round(((prep.cleanUntil - now) / 60) * 10) / 10;
    const totalWindow = Math.max(60, prep.cleanUntil - Math.max(0, prep.lastCleansedAt));
    const timeFactor = Math.max(0.15, Math.min(1, (prep.cleanUntil - now) / totalWindow));
    cleanliness01 = prep.cleanliness01 * timeFactor;
    const d = digestionOf(game, who);
    if (d?.enabled) {
      const load = d.bowel + portionMass(d.colon);
      if (load > 120) cleanliness01 *= Math.max(0.15, 1 - (load - 120) / 360);
    }
    cleanliness01 = Math.max(0, Math.min(1, Math.round(cleanliness01 * 100) / 100));
  }
  return {
    cleanliness01,
    retainedMl: Math.round(prep.retainedMl),
    retentionMinutesLeft,
    activeSolution: prep.activeSolution,
    cleanHoursLeft,
  };
}

/**
 * Infuse a measured cleansing fluid into the lower tract (mass-conserving; requires digestion enabled).
 * Softens and mobilizes colon contents into the bowel ready for `flushBowel`.
 */
export function infuseColonFluid(
  game: Game,
  who: Id,
  opts: { volumeMl: number; retentionMinutes?: number; solution?: ColonInfusionSolution },
): { ok: boolean; infusedGrams: number; colonFill01: number; bowelGrams: number; retentionUntil: number } {
  const current = digestionOf(game, who);
  if (!current?.enabled) {
    return { ok: false, infusedGrams: 0, colonFill01: 0, bowelGrams: 0, retentionUntil: -1 };
  }
  const volumeMl = Math.max(50, Math.min(2000, Math.round(Number(opts.volumeMl) || 0)));
  const solution: ColonInfusionSolution = opts.solution && opts.solution in SOLUTION_MOBILIZE ? opts.solution : 'warm-water';
  const defaultRetention = Math.round(4 + (volumeMl / 2000) * 10);
  const retentionMinutes = Math.max(2, Math.min(30, Math.round(Number(opts.retentionMinutes ?? defaultRetention))));
  const s = structuredClone(current) as DigestiveState;

  // Mass conservation: infused fluid enters both colon.water and ingested.
  s.colon.water += volumeMl;
  s.ingested += volumeMl;

  const mobilizeFrac = Math.min(0.96, SOLUTION_MOBILIZE[solution] * Math.min(1, 0.45 + volumeMl / 1400));
  const movedSolids = s.colon.solids * mobilizeFrac;
  const movedFiber = s.colon.fiber * mobilizeFrac;
  s.colon.solids -= movedSolids;
  s.colon.fiber -= movedFiber;
  s.bowel += movedSolids + movedFiber;
  save(game, who, s);

  const prev = readPrep(game, who);
  const retainedMl = Math.min(2200, prev.retainedMl + volumeMl);
  const retentionUntil = game.world.time + retentionMinutes;
  const nextPrep: ColonPrepState = {
    ...prev,
    activeSolution: solution,
    retainedMl,
    retentionUntil,
  };
  game.setFlag(who, prepKey, nextPrep as unknown as Json);

  return {
    ok: true,
    infusedGrams: volumeMl,
    colonFill01: Math.min(1, portionMass(s.colon) / 900),
    bowelGrams: Math.round(s.bowel * 100) / 100,
    retentionUntil,
  };
}

/**
 * Flush retained cleansing fluid and mobilized bowel contents into discharged mass and district waste sinks.
 * Preserves exact mass conservation and computes resulting cleanliness window.
 */
export function flushBowel(
  game: Game,
  who: Id,
): { ok: boolean; urineGrams: number; solidGrams: number; fluidGrams: number; totalGrams: number; cleanliness01: number } {
  const current = digestionOf(game, who);
  if (!current?.enabled) {
    return { ok: false, urineGrams: 0, solidGrams: 0, fluidGrams: 0, totalGrams: 0, cleanliness01: 0 };
  }
  const prep = readPrep(game, who);
  const retentionFactor = prep.retainedMl > 0 ? (game.world.time >= prep.retentionUntil ? 1.0 : 0.78) : 0.5;
  const s = structuredClone(current) as DigestiveState;

  let solidGrams = s.bowel;
  s.bowel = 0;

  const fluidGrams = Math.min(s.colon.water, Math.max(prep.retainedMl, s.colon.water * 0.85));
  s.colon.water -= fluidGrams;

  if (prep.retainedMl >= 200) {
    const clearFrac = 0.65 * retentionFactor;
    const cs = s.colon.solids * clearFrac;
    const cf = s.colon.fiber * clearFrac;
    s.colon.solids -= cs;
    s.colon.fiber -= cf;
    solidGrams += cs + cf;
  }

  const totalGrams = solidGrams + fluidGrams;
  if (totalGrams <= 0) {
    return { ok: false, urineGrams: 0, solidGrams: 0, fluidGrams: 0, totalGrams: 0, cleanliness01: colonCleanlinessOf(game, who).cleanliness01 };
  }

  s.discharged += totalGrams;
  save(game, who, s);

  const cleanliness01 =
    prep.retainedMl >= 200
      ? Math.min(1, Math.round((0.72 + Math.min(0.28, (prep.retainedMl / 1200) * 0.28) * retentionFactor) * 100) / 100)
      : Math.min(0.65, prep.cleanliness01);
  const cleanHours = prep.retainedMl >= 800 ? 12 : prep.retainedMl >= 350 ? 8 : prep.retainedMl >= 200 ? 5 : 0;
  const nextPrep: ColonPrepState = {
    activeSolution: null,
    retainedMl: 0,
    retentionUntil: -1,
    lastCleansedAt: game.world.time,
    cleanliness01,
    cleanUntil: cleanHours > 0 ? game.world.time + cleanHours * 60 : -1,
  };
  game.setFlag(who, prepKey, nextPrep as unknown as Json);

  const ch = game.world.characters[who];
  if (ch) {
    const placeId = ch.location;
    const ev: WasteDischargeEvent = {
      who,
      placeId,
      district: game.world.places[placeId]?.district,
      urineGrams: 0,
      solidGrams: Math.round(solidGrams * 100) / 100,
      fluidGrams: Math.round(fluidGrams * 100) / 100,
      totalGrams: Math.round(totalGrams * 100) / 100,
      source: ch.isPlayer ? 'player' : 'npc',
    };
    for (const sink of WASTE_SINKS.values()) {
      try {
        sink(game, ev);
      } catch {
        // Isolate downstream waste sink errors from character transit saves.
      }
    }
  }

  return {
    ok: true,
    urineGrams: 0,
    solidGrams: Math.round(solidGrams * 100) / 100,
    fluidGrams: Math.round(fluidGrams * 100) / 100,
    totalGrams: Math.round(totalGrams * 100) / 100,
    cleanliness01,
  };
}
export function chargeOrgans(game: Game, who: Id) {
  if (!digestionOf(game, who)?.enabled) return;
  game.advance(30);
  const s = structuredClone(digestionOf(game, who)!) as DigestiveState;
  // Half an hour on a 300 W charging station, split across four circuits.
  s.externalWh += rechargeWh(s.bus, 120);
  for (const m of DIGESTIVE_MODULES) s.externalWh += rechargeWh(s.cells[m], 10);
  save(game, who, s);
}

// Portion sizes approximate a serving from the game's abstract nutrient
// scores. Medicines, passive hydration changes and exercise bypass intake.
export function recordMeal(game: Game, who: Id, profile: { fiber?: number; hydration?: number }, kind: 'meal' | 'snack' | 'drink') {
  if (!digestionOf(game, who)?.enabled) return;
  const drink = kind === 'drink';
  ingestPortion(game, who, {
    water: drink ? 250 : (kind === 'meal' ? 150 : 50) + Math.max(0, profile.hydration ?? 0) * 2,
    solids: drink ? 0 : kind === 'meal' ? 170 : 65,
    fiber: Math.max(0, profile.fiber ?? 0) * 0.5,
  });
}
export function digestiveFill(game: Game, who: Id) {
  const s = digestionOf(game, who);
  if (!s?.enabled) return undefined;
  return {
    stomachFill01: Math.min(1, portionMass(s.stomach) / 850),
    bladderFill01: Math.min(1, s.bladder / 450),
    bowelFill01: Math.min(1, (s.bowel + portionMass(s.colon)) / 400),
  };
}
