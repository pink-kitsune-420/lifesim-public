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
export function useBathroom(game: Game, who: Id) {
  const current = digestionOf(game, who);
  if (!current?.enabled || !(current.bladder + current.bowel > 0)) return;
  const s = structuredClone(current) as DigestiveState;
  s.discharged += s.bladder + s.bowel;
  s.bladder = s.bowel = 0;
  save(game, who, s);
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
