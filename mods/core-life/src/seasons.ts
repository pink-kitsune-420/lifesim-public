// The time of year and how warm it is. Both are read off the clock and never stored, so an old save has them too.
// Ground of its own (another planet, a station) keeps no seasons.

import { MINUTES_PER_DAY, minuteOfDay, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { indoorTemp } from './climate';
import { groundAt, weatherOver } from './grounds';
import { currentRoomOf } from './rooms';
import { worldPositionOf } from './street';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
export const SEASON_LABEL: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };

const DAYS = 'world.season-days';
const FIRST = 'world.first-season';
const USUAL_DAYS = '28';

/** Where in the year it is, from 0 (the first day of spring) to 1. */
export function yearAt(world: World): number {
  const first = Math.max(0, SEASONS.indexOf((world.options?.[FIRST] ?? 'spring') as Season));
  const days = Number(world.options?.[DAYS] ?? USUAL_DAYS);
  // A year that stands still stays in the middle of its season.
  if (!(days > 0)) return (first + 0.5) / 4;
  return (first / 4 + world.time / MINUTES_PER_DAY / days / 4) % 1;
}

/** The season where the player is, or null where there are none. */
export const seasonOf = (world: World): Season | null => (groundAt(world) ? null : SEASONS[Math.floor(yearAt(world) * 4) % 4]!);

/** How much warmer or colder than usual each kind of weather is. */
const BY_WEATHER: Record<string, number> = { sunny: 3, rain: -2, cold: -9, snow: -7, hot: 9 };
/** Ground without seasons is as mild as it looks. */
const NO_SEASON = 15;
const INDOORS = 20;

/** Degrees out in the open. */
export function outdoorTemp(world: World): number {
  const season = groundAt(world) ? NO_SEASON : 12 + 10 * Math.sin(2 * Math.PI * (yearAt(world) - 0.0625));
  // Warmest in the middle of the afternoon, coldest before dawn.
  const hour = 4 * Math.cos(((minuteOfDay(world.time) - 15 * 60) / MINUTES_PER_DAY) * 2 * Math.PI);
  const air = season + hour + (BY_WEATHER[weatherOver(world)?.id ?? ''] ?? 0);
  // Snow is snow.
  return Math.round(weatherOver(world)?.id === 'snow' ? Math.min(0, air) : air);
}

/** Whether `who` is out in the weather: in the street, or somewhere without a roof. */
export function outInTheOpen(game: Game, who: Id): boolean {
  const c = game.world.characters[who];
  if (!c) return false;
  const pos = worldPositionOf(game.world, who);
  if (pos?.room === null) return !pos.deep;
  const tags = (c.isPlayer && currentRoomOf(game)?.tags) || game.world.places[c.location]?.tags;
  return !!tags?.includes('outdoors');
}

/** Degrees where somebody is. */
export const airTemp = (game: Game, who: Id): number => {
  if (outInTheOpen(game, who)) return outdoorTemp(game.world);
  const loc = game.world.characters[who]?.location;
  return loc ? indoorTemp(game.world, loc) : INDOORS;
};

export function registerSeasons(api: ModApi): void {
  api.worldOption({
    id: DAYS,
    anytime: true,
    label: 'How long a season lasts',
    type: 'select',
    default: USUAL_DAYS,
    description: 'Spring, summer, autumn and winter take turns, with weather of their own.',
    options: [
      { value: '7', label: 'A week' },
      { value: '14', label: 'Two weeks' },
      { value: '28', label: 'Four weeks' },
      { value: '91', label: 'Three months, as in life' },
      { value: '0', label: 'It never changes' },
    ],
  });
  api.worldOption({
    id: FIRST,
    anytime: true,
    label: 'The season it starts in',
    type: 'select',
    default: 'spring',
    description: 'What time of year the first day is. If the season never changes, this is the one it stays in.',
    options: SEASONS.map((value) => ({ value, label: SEASON_LABEL[value] })),
  });
}
