// Leaving the ground: who can jump, who can fly, and what flying takes out of them. Views draw it; the rules are here,
// so a broom or a spell from another mod only has to say who it lifts.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { bodyConditioningOf } from './body-conditioning';
import { travelEnergyRate } from './carry';
import type { TravelMode } from './index';
import { getSpeciesEntry } from './species-registry';

/** Something that lets a character fly. Register more with `api.registry<FlightSource>('flight-sources')`. */
export interface FlightSource {
  id: string;
  /** What carries them: "Wings", "Broom". */
  label: string;
  /** true when it lifts them now, a reason when it can't right now, false when they don't have it. */
  lifts(game: Game, who: Id): boolean | string;
  /** How they look in the air. Defaults to beating wings when they have them, else to gliding. */
  motion?: 'flying' | 'gliding';
  /** Energy per hour in the air, compared with wings. */
  effort?: number;
}

/** Something that keeps a character on the ground, such as an injury. Register with `api.registry<AirLimit>('air-limits')`. */
export interface AirLimit {
  id: string;
  /** Why they can't do it right now, or null. */
  stops(game: Game, who: Id, what: 'jump' | 'fly' | 'swim'): string | null;
}

export type Flight = { source: FlightSource; reason: null } | { source: FlightSource; reason: string };

/** Below this they have to come down. */
export const FLIGHT_ENERGY = 6;
const WING_ENERGY_PER_HOUR = 14;

type BodyLook = { speciesModel?: string; wingPairs?: string | number; lowerBody?: string } | undefined;
const lookOf = (game: Game, who: Id) => game.char(who).flags.visualLook as BodyLook;

/** Pairs of wings on their body: their own choice, or what their species has. */
export function wingPairsOf(game: Game, who: Id): number {
  const look = lookOf(game, who);
  const own = look?.wingPairs === undefined || look.wingPairs === 'auto' ? NaN : Number(look.wingPairs);
  return Number.isFinite(own) ? Math.max(0, own) : (getSpeciesEntry(look?.speciesModel)?.bodyPlan.wingPairs ?? 0);
}

const stopped = (game: Game, who: Id, what: 'jump' | 'fly') => {
  for (const l of game.content.customRegistry<AirLimit>('air-limits')?.all() ?? []) {
    const why = l.stops(game, who, what);
    if (why) return why;
  }
  return null;
};

/** What `who` can fly with: the first thing that lifts them, or why it can't. null = they have no way to fly. */
export function flightOf(game: Game, who: Id): Flight | null {
  let not: Flight | null = null;
  for (const source of game.content.customRegistry<FlightSource>('flight-sources')?.all() ?? []) {
    const lifts = source.lifts(game, who);
    if (lifts === false) continue;
    const reason = typeof lifts === 'string' ? lifts : stopped(game, who, 'fly');
    if (!reason) return { source, reason: null };
    not ??= { source, reason };
  }
  return not;
}

/** How high `who` can jump, in metres, or why they can't. */
export function jumpOf(game: Game, who: Id): { metres: number; reason: null } | { metres: 0; reason: string } {
  const look = lookOf(game, who);
  const legs = !look?.lowerBody || look.lowerBody === 'auto' ? (getSpeciesEntry(look?.speciesModel)?.bodyPlan.lowerBody ?? 'biped') : look.lowerBody;
  const spring = { biped: 0.55, digitigrade: 0.8, quadruped: 0.75, arachnid: 0.8, gelatinous: 0.6, serpentine: 0.3 }[legs as string];
  if (spring === undefined) return { metres: 0, reason: "This body isn't made for jumping." };
  if (game.stat(who, 'need.energy') < 4) return { metres: 0, reason: 'Too tired to jump.' };
  const why = stopped(game, who, 'jump');
  if (why) return { metres: 0, reason: why };
  const zones = bodyConditioningOf(game, who);
  const strong = ['quads', 'glutes', 'calves'].reduce((n, z) => n + Math.max(0, (zones[z]?.level ?? 10) - 10) / 270, 0);
  return { metres: Math.round(spring * (1 + strong * 0.6) * 100) / 100, reason: null };
}

/** Energy an hour in the air costs. */
export function flightEffort(game: Game, who: Id): number {
  const flight = flightOf(game, who);
  const wings = Math.max(0, (bodyConditioningOf(game, who).wings?.level ?? 10) - 10) / 90;
  return travelEnergyRate(game, who, WING_ENERGY_PER_HOUR, true) * (flight?.source.effort ?? 1) * (1 - wings * 0.4);
}

export function registerAir(api: ModApi): void {
  api.defineRegistry<AirLimit>('air-limits');
  api.defineRegistry<FlightSource>('flight-sources').add({
    id: 'wings',
    label: 'Wings',
    motion: 'flying',
    lifts: (game, who) => {
      if (wingPairsOf(game, who) < 1) return false;
      return game.stat(who, 'need.energy') < FLIGHT_ENERGY + 4 ? 'Your wings are too tired. Rest first.' : true;
    },
  });
}

/** Flying as a way to travel: only offered to those who can. */
export const flyMode: TravelMode = {
  id: 'fly',
  label: 'Fly',
  order: 1,
  exposed: true,
  minutes: (km) => Math.max(5, Math.round((km * 2.6) / 5) * 5),
  available: (game, who) => {
    const flight = flightOf(game, who);
    return !flight ? false : (flight.reason ?? true);
  },
  energyCost: (game, who, m) => Math.round((flightEffort(game, who) * m) / 60),
  tick: (game, who, m) => game.addStats(who, { 'skill.fitness': (0.6 * m) / 60, 'need.energy': (-flightEffort(game, who) * m) / 60 }),
};
