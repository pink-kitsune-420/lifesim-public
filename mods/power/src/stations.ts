// What makes electricity, and how much of it there is at any moment. All of it is read off the clock and the weather
// and never stored, so it is the same for everybody and in every save.

import { MINUTES_PER_DAY, minuteOfDay, type World } from '@lifesim/engine';
import { isStormy, outdoorTemp, weatherOver, yearAt } from '@lifesim/mod-core-life';

export interface StationKind {
  id: string;
  label: string;
  about: string;
  /** How much of what it was built for it can give right now, 0 to 1. */
  gives(world: World, salt: string): number;
  /** Whether it gives whatever it can, before those that can be turned up and down. */
  first?: true;
  /** What else it does, for those who look at it. */
  smokes?: true;
  /** Hours it takes to get going again after it has stopped. */
  restart: number;
}

const hourOf = (world: World) => Math.floor(world.time / 60);
/** A repeatable number from 0 to 1. */
export function chance(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
/** One that changes slowly: the same for a while, and then on its way to something else. */
function drifting(world: World, salt: string, hours: number): number {
  const t = hourOf(world) / hours;
  const [a, b] = [Math.floor(t), t - Math.floor(t)];
  const at = (n: number) => chance(`${world.seed}|${salt}|${n}`);
  return at(a) * (1 - b) + at(a + 1) * b;
}

const WINDY: Record<string, number> = { sunny: 0.35, cloudy: 0.55, rain: 0.75, cold: 0.3, snow: 0.45, hot: 0.15 };
/** How well the wind blows for a turbine: 0 is still. Past 1 they are turned out of it and stand. */
export const windOver = (world: World): number =>
  isStormy(world) ? 1.2 : (WINDY[weatherOver(world)?.id ?? ''] ?? 0.5) * (0.55 + 0.9 * drifting(world, 'wind', 5));

const CLEAR: Record<string, number> = { sunny: 1, hot: 1, cold: 0.8, cloudy: 0.4, rain: 0.22, snow: 0.12 };
/** How much sun falls on a panel, 0 to 1. */
export function sunOver(world: World): number {
  const m = minuteOfDay(world.time);
  // Longer and higher days in summer.
  const summer = 0.5 + 0.5 * Math.sin(2 * Math.PI * (yearAt(world) - 0.125));
  const half = 270 + 170 * summer;
  const up = Math.cos((Math.min(half, Math.abs(m - 12.5 * 60)) / half) * (Math.PI / 2));
  return up * (0.55 + 0.45 * summer) * (isStormy(world) ? 0.08 : (CLEAR[weatherOver(world)?.id ?? ''] ?? 0.7));
}

/** How full the rivers are, from a dry August to a wet spring. */
export function riverOver(world: World): number {
  const spring = 0.72 + 0.26 * Math.sin(2 * Math.PI * (yearAt(world) + 0.12));
  const wet = weatherOver(world)?.id === 'rain' ? 0.12 : 0;
  return Math.min(1, (spring + wet) * (outdoorTemp(world) < -6 ? 0.5 : 1));
}

export const STATIONS: StationKind[] = [
  { id: 'wind', label: 'Wind farm', about: 'Gives what the wind gives, and stands still in a gale.', first: true, restart: 2, gives: (w) => (windOver(w) > 1.1 ? 0 : Math.min(1, windOver(w))) },
  { id: 'solar', label: 'Solar field', about: 'Everything at noon, nothing at night.', first: true, restart: 2, gives: (w) => sunOver(w) },
  { id: 'nuclear', label: 'Nuclear power station', about: 'The same day and night, and slow to start again when it stops.', first: true, restart: 40, gives: () => 1 },
  { id: 'hydro', label: 'Hydroelectric station', about: 'A weir, a gate and a turbine. More in a wet spring than a dry summer.', restart: 3, gives: (w) => riverOver(w) },
  { id: 'coal', label: 'Coal power station', about: 'Turned up when everything else isn’t enough. It smokes.', smokes: true, restart: 14, gives: () => 0.95 },
  { id: 'reactor', label: 'Reactor', about: 'Small, quiet and looked at very often.', first: true, restart: 1, gives: () => 1 },
  { id: 'ley-spire', label: 'Ley-line crystal spire', about: 'Draws steady arcane current from deep ley conduits day and night.', first: true, restart: 1, gives: () => 0.96 },
]; // prettier-ignore

/** How much people draw at this hour, against the busiest there is. */
export function drawnAt(world: World): number {
  const h = minuteOfDay(world.time) / 60;
  const bump = (at: number, wide: number) => Math.exp(-(((h - at) / wide) ** 2));
  const heat = Math.max(0, 14 - outdoorTemp(world)) * 0.012 + Math.max(0, outdoorTemp(world) - 25) * 0.015;
  return Math.min(1.2, 0.42 + 0.22 * bump(8, 2) + 0.14 * bump(13, 3.5) + 0.36 * bump(19, 2.6) + heat);
}
export const dayNumber = (world: World): number => Math.floor(world.time / MINUTES_PER_DAY);
