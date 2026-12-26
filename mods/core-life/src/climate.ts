// Chimneys, fireplaces, woodstoves, central heating, boilers, radiators, ducts, and air conditioning (HVAC).
// Every piece of climate state lives in `world.flags.climate` via the `world.climate` event so old saves keep loading
// cleanly and replays stay deterministic. In a world without explicit climate overrides, modern buildings hold 20 °C
// whenever their heating/cooling utilities are running.

import { SLOTS, type ActionCtx, type ConditionDef, type Game, type Id, type ModApi, type Panel, type World } from '@lifesim/engine';
import { groundAt } from './grounds';
import { trackAgeIdOf } from './timelines';
import { gasEraOf, hasGas } from './gas';
import { hasPower } from './mains';
import { registerActionCategory } from './navigation';
import { outdoorTemp } from './seasons';

export type HeatingKind = 'hearth' | 'woodstove' | 'coal-radiator' | 'gas-central' | 'electric-hvac' | 'env-control' | 'none';
export type CoolingKind = 'none' | 'window-ac' | 'central-ac' | 'env-control';
export type ClimateMode = 'auto' | 'heat' | 'cool' | 'off';
export type FuelKind = 'firewood' | 'coal' | 'sticks';

export interface PlaceClimate {
  targetC?: number;
  mode?: ClimateMode;
  fireUntil?: number;
  fireFuel?: FuelKind;
  soot?: number;
  spaceHeater?: boolean;
  windowAc?: boolean;
}

export interface ClimateState {
  places: Record<Id, PlaceClimate>;
}

export interface BuildingClimateSpec {
  heating: HeatingKind;
  cooling: CoolingKind;
  hasChimney: boolean;
  hasThermostat: boolean;
  insulation: number;
}

export interface IndoorClimateStatus {
  tempC: number;
  targetC: number;
  mode: ClimateMode;
  spec: BuildingClimateSpec;
  heatingActive: boolean;
  coolingActive: boolean;
  fireLit: boolean;
  fireFuel?: FuelKind;
  fireMinutesLeft: number;
  soot: number;
  sootHigh: boolean;
  sootBlocked: boolean;
  spaceHeaterOn: boolean;
  windowAcOn: boolean;
  issue?: string;
}

const EMPTY: ClimateState = { places: {} };
const FUEL_MINUTES: Record<FuelKind, number> = { firewood: 240, coal: 360, sticks: 120 };
const FUEL_BOOST: Record<FuelKind, number> = { firewood: 12, coal: 14, sticks: 9 };
const FUEL_SOOT_PER_HOUR: Record<FuelKind, number> = { firewood: 3, coal: 5, sticks: 2 };
const FUEL_ORDER: readonly FuelKind[] = ['firewood', 'coal', 'sticks'];
const MAX_BURN_MINUTES = 720;

export const climateOf = (world: World): ClimateState => (world.flags.climate as unknown as ClimateState | undefined) ?? EMPTY;

export const climateToken = (kind: 'hearth' | 'thermostat' | 'ac', placeId: Id): string => `climate:${kind}:${encodeURIComponent(placeId)}`;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

interface HouseLite {
  place?: Id;
  fittings?: Record<string, { part?: Id; done?: boolean } | undefined>;
  frame?: Record<string, { kind?: string; part?: string } | undefined>;
}

function insulationFromHouse(h: HouseLite): number {
  const pieces = Object.values(h.frame ?? {});
  let total = 0;
  let score = 0;
  for (const p of pieces) {
    if (!p || (p.kind !== 'wall' && p.kind !== 'roof')) continue;
    total++;
    const part = p.part ?? '';
    if (part.includes('hull')) score += 0.94;
    else if (part.includes('brick') || part.includes('stone') || part.includes('logs')) score += 0.86;
    else if (part.includes('frame') || part.includes('tiles') || part.includes('shingles')) score += 0.78;
    else if (part.includes('wattle') || part.includes('thatch')) score += 0.7;
    else if (part.includes('salvage') || part.includes('sheet')) score += 0.48;
    else score += 0.68;
  }
  return total > 0 ? clamp(score / total, 0.45, 0.94) : 0.65;
}

/** Determine the era-appropriate heating, cooling, chimney, thermostat, and insulation profile for a building. */
export function buildingClimateSpec(world: World, placeId: Id): BuildingClimateSpec {
  const place = world.places[placeId];
  const kit = groundAt(world, placeId)?.kit ?? world.flags.worldKit;
  const age = trackAgeIdOf(world, 'building');

  if (placeId.startsWith('house.')) {
    const houses = (world.flags.houses as Record<string, HouseLite> | undefined) ?? {};
    const h = Object.values(houses).find((q) => q.place === placeId);
    if (h) {
      const hasChimney = !!h.fittings?.chimney?.done;
      const wired = !!h.fittings?.wiring?.done;
      const isSciFi = kit === 'sci-fi' || kit === 'station' || kit === 'lunar' || kit === 'martian' || age === 'automated' || age === 'starfaring';
      const isModern = !isSciFi && kit !== 'medieval' && kit !== 'fey' && kit !== 'ruined';
      const heating: HeatingKind =
        isSciFi && wired ? 'env-control' : isModern && wired ? 'electric-hvac' : hasChimney ? (kit === 'medieval' ? 'hearth' : 'woodstove') : 'none';
      const cooling: CoolingKind = isSciFi && wired ? 'env-control' : isModern && wired ? 'window-ac' : 'none';
      return {
        heating,
        cooling,
        hasChimney,
        hasThermostat: heating === 'electric-hvac' || heating === 'env-control',
        insulation: insulationFromHouse(h),
      };
    }
  }

  if (kit === 'sci-fi' || kit === 'station' || kit === 'lunar' || kit === 'martian' || age === 'automated' || age === 'starfaring') {
    return { heating: 'env-control', cooling: 'env-control', hasChimney: false, hasThermostat: true, insulation: 0.95 };
  }
  if (kit === 'medieval' || kit === 'fey' || age === 'primitive' || age === 'ancient' || age === 'medieval' || age === 'renaissance') {
    return { heating: 'hearth', cooling: 'none', hasChimney: true, hasThermostat: false, insulation: 0.72 };
  }
  if (kit === 'ruined') {
    return { heating: 'woodstove', cooling: 'none', hasChimney: true, hasThermostat: false, insulation: 0.55 };
  }
  if (age === 'steam' || age === 'electric') {
    return { heating: 'coal-radiator', cooling: 'none', hasChimney: true, hasThermostat: false, insulation: 0.78 };
  }

  // Modern city / town default.
  const district = place?.district ?? '';
  const gasNet = world.flags.gasNet as { nets?: Record<Id, { districts?: Id[]; inside?: true }> } | undefined;
  const hasGasNet = !!district && Object.values(gasNet?.nets ?? {}).some((n) => !!n.districts?.includes(district));
  const useGas = hasGasNet && !place?.tags.includes('no-gas');
  return {
    heating: useGas ? 'gas-central' : 'electric-hvac',
    cooling: useGas ? 'central-ac' : 'window-ac',
    hasChimney: place?.kind === 'home',
    hasThermostat: true,
    insulation: useGas ? 0.85 : 0.82,
  };
}

/** Full indoor climate state for a place: live temperature, active equipment, fire/soot status, and fault reasons. */
export function indoorClimate(world: World, placeId: Id): IndoorClimateStatus {
  const spec = buildingClimateSpec(world, placeId);
  const rec = climateOf(world).places[placeId] ?? {};
  const targetC = clamp(Math.round(rec.targetC ?? 20), 14, 28);
  const mode: ClimateMode = rec.mode ?? 'auto';
  const soot = clamp(Math.round(rec.soot ?? 0), 0, 100);
  const sootHigh = soot >= 75;
  const sootBlocked = soot >= 95;
  const fireMinutesLeft = Math.max(0, Math.round((rec.fireUntil ?? 0) - world.time));
  const fireLit = spec.hasChimney && fireMinutesLeft > 0 && !sootBlocked;
  const spaceHeaterOn = !!rec.spaceHeater && hasPower(world, placeId);
  const windowAcOn = !!rec.windowAc && hasPower(world, placeId);

  const out = outdoorTemp(world);
  const passive = out + (18 - out) * (spec.insulation * 0.45);
  let temp = passive;
  let heatingActive = false;
  let coolingActive = false;
  let issue: string | undefined;

  const canHeat = mode !== 'off' && mode !== 'cool';
  const canCool = mode !== 'off' && mode !== 'heat';

  if (spec.heating === 'gas-central' && canHeat) {
    const gasOk = hasGas(world, placeId);
    const ignOk = gasEraOf(world) === 'coal-gas' || hasPower(world, placeId);
    if (gasOk && ignOk) {
      if (passive < targetC) {
        temp = Math.max(passive, targetC);
        heatingActive = true;
      }
    } else if (passive < targetC) {
      issue = !gasOk ? 'Heating off: no gas.' : 'Boiler has no power for ignition.';
    }
  } else if (spec.heating === 'coal-radiator' && canHeat) {
    if (hasGas(world, placeId) || fireLit) {
      if (passive < targetC) {
        temp = Math.max(passive, targetC);
        heatingActive = true;
      }
    } else if (passive < targetC) {
      issue = 'Radiators are cold: light a fire or restore gas.';
    }
  } else if ((spec.heating === 'electric-hvac' || spec.heating === 'env-control') && canHeat) {
    if (hasPower(world, placeId)) {
      if (passive < targetC) {
        temp = Math.max(passive, targetC);
        heatingActive = true;
      }
    } else if (passive < targetC) {
      issue = spec.heating === 'env-control' ? 'Environmental climate offline: no power.' : 'Heating off: no power.';
    }
  }

  if (fireLit) {
    const boost = FUEL_BOOST[rec.fireFuel ?? 'firewood'];
    const targetFire = Math.max(passive, 23);
    temp = Math.max(temp, Math.min(targetFire, passive + boost));
    heatingActive = true;
  } else if (sootBlocked && spec.hasChimney && !issue) {
    issue = 'Chimney blocked with soot — sweep it before lighting a fire.';
  }

  if (spaceHeaterOn) {
    if (temp < 21) {
      temp = Math.min(21, temp + 8);
      heatingActive = true;
    }
  } else if (rec.spaceHeater && !hasPower(world, placeId) && !issue) {
    issue = 'Space heater has no power.';
  }

  if ((spec.cooling === 'central-ac' || spec.cooling === 'env-control') && canCool) {
    if (hasPower(world, placeId)) {
      if (temp > targetC) {
        temp = Math.min(temp, targetC);
        coolingActive = true;
      }
    } else if (temp > targetC && !issue) {
      issue = spec.cooling === 'env-control' ? 'Cooling offline: no power.' : 'Air conditioning off: no power.';
    }
  }

  if (windowAcOn) {
    if (temp > targetC) {
      temp = Math.max(targetC, temp - 9);
      coolingActive = true;
    }
  } else if (rec.windowAc && !hasPower(world, placeId) && !issue) {
    issue = 'Window AC has no power.';
  }

  return {
    tempC: Math.round(temp),
    targetC,
    mode,
    spec,
    heatingActive,
    coolingActive,
    fireLit,
    ...(fireLit && rec.fireFuel ? { fireFuel: rec.fireFuel } : {}),
    fireMinutesLeft: fireLit ? fireMinutesLeft : 0,
    soot,
    sootHigh,
    sootBlocked,
    spaceHeaterOn,
    windowAcOn,
    ...(issue ? { issue } : {}),
  };
}

/** Indoor air temperature in whole degrees Celsius. */
export const indoorTemp = (world: World, placeId: Id): number => indoorClimate(world, placeId).tempC;

function emitClimate(game: Game, placeId: Id, patch: Partial<PlaceClimate>): void {
  game.emit('world.climate', { placeId, patch });
}

export function setThermostat(game: Game, placeId: Id, patch: { targetC?: number; mode?: ClimateMode }): void {
  const next: Partial<PlaceClimate> = {};
  if (patch.targetC !== undefined) next.targetC = clamp(Math.round(patch.targetC), 14, 28);
  if (patch.mode !== undefined) next.mode = patch.mode;
  emitClimate(game, placeId, next);
}

/**
 * Light or stoke the fireplace/woodstove at `placeId`. When `fuel` is passed explicitly, no inventory item is deducted
 * (handy for tests and scripted events); otherwise 1 unit of firewood, coal, or sticks is consumed from `who`.
 */
export function lightFire(game: Game, placeId: Id, fuel?: FuelKind, who?: Id): { ok: boolean; reason?: string; fuel?: FuelKind } {
  const spec = buildingClimateSpec(game.world, placeId);
  if (!spec.hasChimney) return { ok: false, reason: 'There is no fireplace or chimney flue here.' };
  const rec = climateOf(game.world).places[placeId] ?? {};
  if ((rec.soot ?? 0) >= 95) return { ok: false, reason: 'The chimney is choked with soot. Sweep it first.' };
  let picked: FuelKind | undefined = fuel;
  if (!picked) {
    const actor = who ? game.char(who) : game.player;
    picked = FUEL_ORDER.find((id) => (actor.inventory[id] ?? 0) > 0);
    if (!picked) return { ok: false, reason: 'You need firewood, coal, or sticks to light a fire.' };
    game.give(actor.id, picked, -1);
  }
  const base = Math.max(game.world.time, rec.fireUntil ?? 0);
  const until = Math.min(game.world.time + MAX_BURN_MINUTES, base + FUEL_MINUTES[picked]);
  emitClimate(game, placeId, { fireUntil: until, fireFuel: picked });
  return { ok: true, fuel: picked };
}

export function bankFire(game: Game, placeId: Id): void {
  emitClimate(game, placeId, { fireUntil: 0 });
}

export function sweepChimney(game: Game, placeId: Id): void {
  emitClimate(game, placeId, { soot: 0 });
}

export function toggleSpaceHeater(game: Game, placeId: Id, on?: boolean): boolean {
  const cur = !!climateOf(game.world).places[placeId]?.spaceHeater;
  const next = on ?? !cur;
  emitClimate(game, placeId, { spaceHeater: next });
  return next;
}

export function toggleWindowAc(game: Game, placeId: Id, on?: boolean): boolean {
  const cur = !!climateOf(game.world).places[placeId]?.windowAc;
  const next = on ?? !cur;
  emitClimate(game, placeId, { windowAc: next });
  return next;
}

/** Whether a building's chimney should emit drifting smoke puffs right now. */
export function chimneySmokeActive(world: World, placeId: Id | undefined): boolean {
  if (!placeId) return outdoorTemp(world) <= 8;
  const spec = buildingClimateSpec(world, placeId);
  if (!spec.hasChimney) return false;
  const rec = climateOf(world).places[placeId];
  if (rec?.fireUntil !== undefined) return rec.fireUntil > world.time && (rec.soot ?? 0) < 95;
  const isPlayerHome = Object.values(world.characters).some((c) => c.isPlayer && c.homeId === placeId);
  if (isPlayerHome) return false;
  return outdoorTemp(world) <= 8;
}

/** Whether a building's exterior AC condenser fan should run right now. */
export function acCondenserRunning(world: World, placeId: Id | undefined): boolean {
  if (!placeId) return outdoorTemp(world) >= 26;
  const status = indoorClimate(world, placeId);
  if (status.coolingActive) return true;
  const isPlayerHome = Object.values(world.characters).some((c) => c.isPlayer && c.homeId === placeId);
  return !isPlayerHome && status.spec.cooling === 'central-ac' && outdoorTemp(world) >= 26 && hasPower(world, placeId);
}

const OVERHEATED: ConditionDef = {
  id: 'overheated',
  label: 'Overheated',
  description: 'The heat is wearing you down.',
  tone: 'bad',
  category: 'weather',
  mood: -5,
  drains: { 'need.energy': 1.15 },
  remedyHint: 'Turn on the air conditioning, cool the thermostat, or step into the shade.',
  remedyTags: ['cool'],
};

const THERMOSTAT_CYCLE: readonly { mode: ClimateMode; targetC: number; label: string }[] = [
  { mode: 'auto', targetC: 20, label: '20 °C Auto' },
  { mode: 'heat', targetC: 23, label: '23 °C Heat' },
  { mode: 'cool', targetC: 18, label: '18 °C Cool' },
  { mode: 'off', targetC: 20, label: 'Off' },
];

const hasChimneyBrush = (ctx: ActionCtx) =>
  Object.entries(ctx.actor.inventory).some(([id, n]) => n > 0 && !!ctx.game.content.items.get(id)?.tags.includes('tool:chimney'));
const hasFuel = (ctx: ActionCtx) => FUEL_ORDER.some((id) => (ctx.actor.inventory[id] ?? 0) > 0);
const isIndoors = (ctx: Pick<ActionCtx, 'place'>) => ctx.place.viewpoint === 'interior' && ctx.place.kind !== 'sewer' && ctx.place.kind !== 'cave';

export function registerClimate(api: ModApi): void {
  api.condition(OVERHEATED);
  api.item({
    id: 'coal',
    label: 'Sack of coal',
    price: 5,
    weightKg: 2.5,
    size: 'small',
    tags: ['fuel', 'material:coal', 'sold:gear', 'sold:smith'],
    description: 'Burns hotter and longer than firewood, though it leaves more soot in the flue.',
  });
  api.item({
    id: 'chimney-brush',
    label: 'Chimney brush',
    price: 18,
    weightKg: 1.8,
    size: 'bulky',
    tags: ['tool:chimney', 'sold:gear', 'sold:smith'],
    description: 'Stiff wire bristles on screwed rods for clearing soot out of a chimney.',
  });

  api.event<{ placeId: Id; patch: Partial<PlaceClimate> }>({
    id: 'world.climate',
    noise: true,
    reduce(world, d) {
      const was = climateOf(world);
      const prev = was.places[d.placeId] ?? {};
      world.flags.climate = {
        places: {
          ...was.places,
          [d.placeId]: { ...prev, ...d.patch },
        },
      } as never;
    },
  });

  api.system({
    id: 'core-life.climate-soot',
    every: 60,
    run(game) {
      const state = climateOf(game.world);
      for (const [placeId, rec] of Object.entries(state.places)) {
        if ((rec.fireUntil ?? 0) <= game.world.time) continue;
        const prevSoot = rec.soot ?? 0;
        if (prevSoot >= 100) continue;
        const inc = FUEL_SOOT_PER_HOUR[rec.fireFuel ?? 'firewood'];
        const nextSoot = Math.min(100, prevSoot + inc);
        emitClimate(game, placeId, { soot: nextSoot });
        if (game.player.homeId === placeId && game.player.flags.hasActed) {
          if (prevSoot < 95 && nextSoot >= 95) {
            game.narrate('The chimney is choked with soot and the fire dies back in a puff of smoke. Sweep it before lighting another.', 'warn');
          } else if (prevSoot < 75 && nextSoot >= 75) {
            game.narrate('Soot is building up thickly in the chimney flue. It wants sweeping soon.', 'warn');
          }
        }
      }
    },
  });

  registerActionCategory(api, { id: 'Climate', group: 'purpose', order: 30, description: 'Fires, chimneys, heating and cooling' });

  api.action({
    id: 'climate.light-fire',
    label: (ctx) => {
      const st = indoorClimate(ctx.game.world, ctx.place.id);
      return st.fireLit ? 'Stoke the fire' : st.spec.heating === 'woodstove' ? 'Light the woodstove' : 'Light the fireplace';
    },
    category: 'Climate',
    description: 'Burn firewood, coal, or sticks to warm the room and send smoke up the chimney.',
    visible: (ctx) => isIndoors(ctx) && buildingClimateSpec(ctx.game.world, ctx.place.id).hasChimney,
    available: (ctx) => {
      const st = indoorClimate(ctx.game.world, ctx.place.id);
      if (st.sootBlocked) return 'The chimney is choked with soot. Sweep it first.';
      return hasFuel(ctx) || 'You need firewood, coal, or sticks.';
    },
    minutes: 5,
    perform(ctx) {
      const res = lightFire(ctx.game, ctx.place.id, undefined, ctx.actor.id);
      if (!res.ok) return;
      ctx.game.addStats(ctx.actor.id, { 'need.fun': 3 });
      ctx.game.narrate(
        `You feed ${res.fuel === 'coal' ? 'coal' : res.fuel === 'sticks' ? 'sticks' : 'firewood'} into the grate. Warmth spreads through the room.`,
        'good',
      );
    },
  });

  api.action({
    id: 'climate.bank-fire',
    label: 'Put out the fire',
    category: 'Climate',
    description: 'Bank the embers and let the grate cool.',
    visible: (ctx) => isIndoors(ctx) && indoorClimate(ctx.game.world, ctx.place.id).fireLit,
    minutes: 3,
    perform(ctx) {
      bankFire(ctx.game, ctx.place.id);
      ctx.game.narrate('You rake the embers down and shut the damper. The fire settles out.', 'info');
    },
  });

  api.action({
    id: 'climate.sweep-chimney',
    label: 'Sweep the chimney',
    category: 'Climate',
    description: 'Clear soot out of the flue so the fire draws cleanly.',
    note: (ctx) => (hasChimneyBrush(ctx) ? 'with the chimney brush' : 'a brush makes it quicker'),
    visible: (ctx) => {
      const st = indoorClimate(ctx.game.world, ctx.place.id);
      return isIndoors(ctx) && st.spec.hasChimney && st.soot >= 25;
    },
    minutes: (ctx) => (hasChimneyBrush(ctx) ? 20 : 40),
    perform(ctx) {
      sweepChimney(ctx.game, ctx.place.id);
      ctx.game.addStats(ctx.actor.id, { 'need.energy': hasChimneyBrush(ctx) ? -6 : -11, 'need.hygiene': -22 });
      ctx.game.narrate('Down comes a shower of black soot into the grate. You bag it up — the flue is clear again.', 'good');
    },
  });

  api.action({
    id: 'climate.thermostat',
    label: 'Adjust the thermostat',
    category: 'Climate',
    description: 'Cycle between 20 °C Auto, 23 °C Heat, 18 °C Cool, and Off.',
    note: (ctx) => {
      const st = indoorClimate(ctx.game.world, ctx.place.id);
      return `${st.tempC} °C now · target ${st.mode === 'off' ? 'off' : `${st.targetC} °C ${st.mode}`}`;
    },
    visible: (ctx) => isIndoors(ctx) && buildingClimateSpec(ctx.game.world, ctx.place.id).hasThermostat,
    minutes: 1,
    perform(ctx) {
      const cur = indoorClimate(ctx.game.world, ctx.place.id);
      const idx = THERMOSTAT_CYCLE.findIndex((c) => c.mode === cur.mode && (cur.mode === 'off' || c.targetC === cur.targetC));
      const next = THERMOSTAT_CYCLE[(idx + 1) % THERMOSTAT_CYCLE.length]!;
      setThermostat(ctx.game, ctx.place.id, { mode: next.mode, targetC: next.targetC });
      ctx.game.narrate(`Thermostat set to ${next.label}.`, 'info');
    },
  });

  api.action({
    id: 'climate.space-heater',
    label: (ctx) => (climateOf(ctx.game.world).places[ctx.place.id]?.spaceHeater ? 'Switch off space heater' : 'Switch on space heater'),
    category: 'Climate',
    description: 'Plug-in electric warmth for cold rooms.',
    visible: (ctx) => {
      const spec = buildingClimateSpec(ctx.game.world, ctx.place.id);
      return isIndoors(ctx) && spec.heating !== 'hearth' && spec.heating !== 'woodstove' && spec.heating !== 'none';
    },
    available: (ctx) => hasPower(ctx.game.world, ctx.place.id) || 'There is no power for the space heater.',
    minutes: 1,
    perform(ctx) {
      const on = toggleSpaceHeater(ctx.game, ctx.place.id);
      ctx.game.narrate(on ? 'The space heater coils glow orange and hum softly.' : 'You click the space heater off.', 'info');
    },
  });

  api.action({
    id: 'climate.window-ac',
    label: (ctx) => (climateOf(ctx.game.world).places[ctx.place.id]?.windowAc ? 'Switch off window AC' : 'Switch on window AC'),
    category: 'Climate',
    description: 'Cool a stuffy room during warm weather.',
    visible: (ctx) => {
      const spec = buildingClimateSpec(ctx.game.world, ctx.place.id);
      return isIndoors(ctx) && (spec.cooling === 'window-ac' || spec.cooling === 'central-ac');
    },
    available: (ctx) => hasPower(ctx.game.world, ctx.place.id) || 'There is no power for the air conditioner.',
    minutes: 1,
    perform(ctx) {
      const on = toggleWindowAc(ctx.game, ctx.place.id);
      ctx.game.narrate(on ? 'The window AC shudders to life, pushing out cold air.' : 'You switch the window AC off.', 'info');
    },
  });

  api.panel({
    id: 'climate.notes',
    slot: SLOTS.notes,
    order: 8,
    render(game, ctx) {
      const placeId = ctx.viewer && (game.char(ctx.viewer).homeId ?? game.char(ctx.viewer).location);
      if (!placeId || !game.world.places[placeId]) return null;
      const st = indoorClimate(game.world, placeId);
      const lines: string[] = [];
      if (st.fireLit) lines.push(`Fire burning (${st.fireFuel ?? 'firewood'}, ${st.fireMinutesLeft} min left).`);
      if (st.soot >= 60) lines.push(`Chimney soot: ${st.soot}%${st.sootBlocked ? ' (blocked!)' : st.sootHigh ? ' (sweep soon)' : ''}.`);
      if (st.issue) lines.push(st.issue);
      if (st.spaceHeaterOn) lines.push('Space heater running.');
      if (st.windowAcOn) lines.push('Window AC running.');
      if (st.tempC < 16 || st.tempC > 26) lines.push(`Indoor temperature: ${st.tempC} °C.`);
      return lines.length ? ({ title: 'Climate', blocks: [{ type: 'text', text: lines.join(' ') }] } satisfies Panel) : null;
    },
  });
}
