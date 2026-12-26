// Whether there is piped gas somewhere, whether a leak is active, and whether a street or building valve is shut off.
// Whoever runs the gas network writes down state here via `world.gas`; appliances, lamps, and every view ask here and
// nowhere else. In a world without a gas net, everything defaults to working normally.

import type { Id, ModApi, World } from '@lifesim/engine';
import { trackAgeIdOf } from './timelines';

export type GasEra = 'none' | 'coal-gas' | 'natural-gas';

const COAL_GAS_AGES = new Set<Id>(['steam', 'electric']);
const NATURAL_GAS_AGES = new Set<Id>(['digital', 'connected', 'automated', 'starfaring']);

/** Which piped gas era this world's gas technology track uses. */
export function gasEraOf(world: World): GasEra {
  const age = trackAgeIdOf(world, 'gas');
  if (COAL_GAS_AGES.has(age)) return 'coal-gas';
  if (NATURAL_GAS_AGES.has(age)) return 'natural-gas';
  return 'none';
}

export interface GasCut {
  since: number;
  /** Why, as it reads after "The gas is off: ". */
  why: string;
  /** When it is expected back. */
  until?: number;
  /** Long gone: nobody expects gas here. */
  gone?: true;
}

export interface GasLeak {
  id: string;
  district: Id;
  place?: Id;
  since: number;
  until: number;
  along: number;
  x?: number;
  z?: number;
  severity: 'minor' | 'major';
  shutOff?: true;
  told?: true;
}

export interface GasMains {
  /** Outages by district. */
  cuts: Record<Id, GasCut>;
  /** Active leaks keyed by leak id. */
  leaks: Record<string, GasLeak>;
  /** Closed shutoff valves by district id, place id, or street valve id. */
  shutoffs: Record<Id, boolean>;
}

const NONE: GasMains = { cuts: {}, leaks: {}, shutoffs: {} };
export const gasOf = (world: World): GasMains => (world.flags.gas as unknown as GasMains | undefined) ?? NONE;

const UNPIPED: GasCut = { since: 0, why: 'there are no gas pipes in the building yet' };
const VALVE_SHUT: GasCut = { since: 0, why: 'the gas shutoff valve is closed' };

export const isGasShutOff = (world: World, id: Id | undefined): boolean => !!(id && gasOf(world).shutoffs[id]);

/** The gas outage affecting a district, or null. */
export function gasCutIn(world: World, district: Id | undefined): GasCut | null {
  if (!district) return null;
  const g = gasOf(world);
  if (g.shutoffs[district]) return VALVE_SHUT;
  return g.cuts[district] ?? null;
}

/** The gas outage affecting a specific place (including closed local valve or unpiped tag). */
export function gasCutAt(world: World, place: Id): GasCut | null {
  const g = gasOf(world);
  if (g.shutoffs[place]) return VALVE_SHUT;
  const p = world.places[place];
  if (!p) return null;
  const cut = gasCutIn(world, p.district);
  return !cut && p.tags.includes('no-gas') ? UNPIPED : cut;
}

/** Whether gas flows to appliances at a place. Returns true in worlds without a gas network. */
export const hasGas = (world: World, place: Id): boolean => {
  const cut = gasCutAt(world, place);
  return !cut || !!cut.gone;
};

/** The first active (non-shutoff) leak in a district, or null. */
export function gasLeakIn(world: World, district: Id | undefined): GasLeak | null {
  if (!district) return null;
  const g = gasOf(world);
  if (g.shutoffs[district]) return null;
  return Object.values(g.leaks).find((l) => l.district === district && !l.shutOff && !g.shutoffs[l.id]) ?? null;
}

/** The first active (non-shutoff) leak affecting a place, or null. */
export function gasLeakAt(world: World, place: Id): GasLeak | null {
  const g = gasOf(world);
  if (g.shutoffs[place]) return null;
  const p = world.places[place];
  if (!p) return null;
  if (g.shutoffs[p.district]) return null;
  return (
    Object.values(g.leaks).find((l) => !l.shutOff && !g.shutoffs[l.id] && (l.place === place || (!l.place && l.district === p.district))) ?? null
  );
}

/** Whether a district's gas street lamps stay lit after dark. */
export function gasLampLit(world: World, district: Id | undefined): boolean {
  return !gasCutIn(world, district);
}

export function registerGas(api: ModApi): void {
  api.event<{ cuts?: Record<Id, GasCut>; leaks?: Record<string, GasLeak>; shutoffs?: Record<Id, boolean> }>({
    id: 'world.gas',
    noise: true,
    reduce(world, d) {
      const was = gasOf(world);
      world.flags.gas = {
        cuts: d.cuts ?? was.cuts,
        leaks: d.leaks ?? was.leaks,
        shutoffs: d.shutoffs ?? was.shutoffs,
      } as never;
    },
  });
}
