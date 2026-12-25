// Environment model: where someone is, the weather, the hour and the crowd, read from the world (never stored).
// Feeds condition-linked reserves, flare triggers and AI continuity.
// Setting-free: reads place tags and the optional `world.flags.weather` ({ id, label }) any weather mod may set.

import { weatherOver } from './grounds';
import { minuteOfDay, type Game, type Id } from '@lifesim/engine';

import { currentRoomOf } from './rooms';

export type EnvironmentMetric = 'noise' | 'crowd' | 'brightness' | 'exertion' | 'airQuality' | 'calm';
export interface TriggerRule {
  metric: EnvironmentMetric;
  min?: number;
  max?: number;
  pressure: number;
}

export function triggerPressure(env: EnvironmentReading, rule: TriggerRule): number {
  const value = env.levels[rule.metric];
  return Number.isFinite(value) && Number.isFinite(rule.pressure) && value >= (rule.min ?? 0) && value <= (rule.max ?? 100)
    ? Math.max(0, Math.min(100, rule.pressure))
    : 0;
}

export type TemperatureBand = 'cold' | 'cool' | 'mild' | 'warm' | 'hot';
export type NoiseBand = 'quiet' | 'moderate' | 'loud';
export type LightBand = 'dawn' | 'daylight' | 'dusk' | 'night';

export interface EnvironmentReading {
  levels: Record<EnvironmentMetric, number>;
  strangers: number;
  weatherId: string;
  weatherLabel: string;
  /** Outside or in an open place (park, street, exterior view): weather applies. */
  outdoors: boolean;
  /** In a home (anyone's), sheltered and usually warm. */
  atHome: boolean;
  /** What the air feels like where they are (shelter evens out the weather). */
  temperature: TemperatureBand;
  noise: NoiseBand;
  light: LightBand;
  /** Other people in the same place. */
  crowd: number;
  /** 0..100: how pleasant the surroundings are right now. */
  comfort: number;
  /** Short plain-English notes ("Steady rain outside", "Busy and loud"). */
  notes: string[];
}

const NOISY = ['bar', 'club', 'shop', 'cafe', 'restaurant', 'gym', 'station', 'market'];
const CALM = ['home', 'park', 'library', 'garden'];

const weatherOf = (game: Game): { id: string; label: string } => {
  const w = weatherOver(game.world) as { id?: unknown; label?: unknown } | undefined;
  const id = typeof w?.id === 'string' && w.id ? w.id.toLowerCase() : 'mild';
  const label = typeof w?.label === 'string' && w.label ? w.label : 'Mild';
  return { id, label };
};

export function lightBand(game: Game): LightBand {
  const m = minuteOfDay(game.world.time);
  if (m >= 5 * 60 && m < 7 * 60) return 'dawn';
  if (m >= 7 * 60 && m < 18 * 60 + 30) return 'daylight';
  if (m >= 18 * 60 + 30 && m < 21 * 60) return 'dusk';
  return 'night';
}

/** The surroundings of `who` right now. Pure: safe in views, modifiers and AI prompts. */
export function environmentOf(game: Game, who: Id): EnvironmentReading {
  const c = game.world.characters[who];
  const place = c ? game.world.places[c.location] : undefined;
  const room = c?.isPlayer ? currentRoomOf(game) : undefined;
  const tags = [...(place?.tags ?? []), ...(room?.tags ?? []), room?.kind ?? ''];
  const { id: weatherId, label: weatherLabel } = weatherOf(game);
  const outdoors =
    place?.viewpoint === 'exterior' || tags.includes('park') || tags.includes('outdoor') || tags.includes('outdoors') || tags.includes('street');
  const atHome = tags.includes('home');
  const light = lightBand(game);
  const crowd = c ? Object.values(game.world.characters).filter((o) => o.id !== who && o.location === c.location).length : 0;

  // Outdoor temperature from the weather and hour; indoors evens it towards mild.
  const night = light === 'night' || light === 'dawn';
  const outside: TemperatureBand = /cold|snow|frost|ice/.test(weatherId)
    ? 'cold'
    : /rain|storm|wind|fog|wet/.test(weatherId)
      ? night
        ? 'cold'
        : 'cool'
      : /hot|heat/.test(weatherId)
        ? 'hot'
        : /sun|clear/.test(weatherId)
          ? night
            ? 'cool'
            : light === 'daylight' && minuteOfDay(game.world.time) >= 11 * 60 && minuteOfDay(game.world.time) < 17 * 60
              ? 'warm'
              : 'mild'
          : night
            ? 'cool'
            : 'mild';
  const temperature: TemperatureBand = outdoors ? outside : outside === 'cold' && !atHome ? 'cool' : outside === 'hot' ? 'warm' : 'mild';

  const noisy = tags.some((t) => NOISY.includes(t));
  const calm = tags.some((t) => CALM.includes(t));
  const loudness = (noisy ? 2 : calm ? 0 : 1) + (crowd >= 6 ? 2 : crowd >= 3 ? 1 : 0);
  const noise: NoiseBand = loudness >= 3 ? 'loud' : loudness >= 1 ? 'moderate' : 'quiet';

  let comfort = 70;
  if (temperature === 'cold') comfort -= 25;
  else if (temperature === 'cool') comfort -= 8;
  else if (temperature === 'hot') comfort -= 18;
  else if (temperature === 'warm' && outdoors) comfort += 6;
  if (outdoors && /rain|storm|snow/.test(weatherId)) comfort -= 12;
  if (noise === 'loud') comfort -= 14;
  else if (noise === 'quiet') comfort += 8;
  if (atHome) comfort += 6;
  comfort = Math.max(0, Math.min(100, comfort));

  const notes: string[] = [];
  if (outdoors) notes.push(`${weatherLabel} outside`);
  if (temperature === 'cold' || temperature === 'hot') notes.push(temperature === 'cold' ? 'Cold air' : 'Hot air');
  if (noise === 'loud') notes.push('Busy and loud');
  else if (noise === 'quiet') notes.push('Calm and quiet');
  if (light === 'night') notes.push('After dark');

  const category = c?.activity && game.content.actions.get(c.activity.action)?.category;
  const exertion = category === 'Fitness' ? 85 : category === 'Travel' || category === 'Movement' ? 60 : 15;
  const brightness = light === 'night' ? (outdoors ? 12 : 40) : light === 'daylight' ? (outdoors ? 95 : 60) : 36;
  const levels = {
    noise: Math.min(100, loudness * 24),
    crowd: Math.min(100, crowd * 15),
    brightness,
    exertion,
    airQuality: /smoke|smog|pollen|dust/.test(weatherId) && outdoors ? 25 : tags.includes('traffic') ? 48 : 85,
    calm: Math.max(0, Math.min(100, comfort - crowd * 3)),
  };
  const strangers = Object.values(game.world.characters).filter(
    (o) => o.id !== who && o.location === c?.location && !game.memoriesOf(who, o.id).length,
  ).length;
  return { levels, strangers, weatherId, weatherLabel, outdoors, atHome, temperature, noise, light, crowd, comfort, notes };
}
