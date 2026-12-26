// Keeping warm. What the air, the wet and your clothes add up to pulls body temperature down slowly, and clothes only
// dry as fast as the place you are in lets them.

import type { ConditionDef, Game, Id, ModApi } from '@lifesim/engine';
import { repairPlanOf } from './body-capabilities';
import { hasWeatherProtection } from './character-state';
import { contractAcuteAilment, medicalConfigOf, medicalStateOf, setCoreTemp, settledTemp } from './medical-sim';
import { say } from './lines';
import { airTemp, outInTheOpen } from './seasons';
import { isRainedOn, isWet, stayWet, wetnessOf } from './wet';

/** What a coat is worth, in degrees. */
const COAT = 10;
/** Dripping clothes carry heat away many times faster than dry ones. */
const WET = 16;
/** Felt degrees at which everyday clothes are just enough. */
const ENOUGH = 10;

/** What it feels like to somebody, in degrees: the air, less for being wet, more for being wrapped up. */
export const feltTemp = (game: Game, who: Id): number =>
  Math.round(airTemp(game, who) - WET * wetnessOf(game, who) + (hasWeatherProtection(game, who, 'cold') ? COAT : 0));

/** How many degrees below normal their body would settle at if they stayed as they are. */
export function chillOf(game: Game, who: Id): number {
  if (repairPlanOf(game, who).tissue !== 'living') return 0;
  return Math.max(0, Math.min(2, (ENOUGH - feltTemp(game, who)) * 0.06));
}

export const COLD_CONDITIONS: ConditionDef[] = [
  {
    id: 'chilled',
    label: 'Chilled',
    description: 'You can’t stop shivering.',
    tone: 'bad',
    category: 'weather',
    mood: -6,
    drains: { 'need.energy': 1.15, 'need.fun': 1.1 },
    remedyHint: 'Dry off, change into dry clothes, and get indoors or put a coat on.',
    remedyTags: ['dry-off', 'warm'],
  },
  {
    id: 'freezing',
    label: 'Cold to the bone',
    description: 'Your hands won’t do as they are told, and thinking is slow.',
    tone: 'bad',
    category: 'weather',
    mood: -14,
    drains: { 'need.energy': 1.5, 'need.fun': 1.25 },
    impressions: { general: -0.04, interview: -0.1, date: -0.06 },
    remedyHint: 'Get somewhere warm now, and out of anything wet.',
    remedyTags: ['dry-off', 'warm'],
  },
];

/** Body temperatures at and below which each sets in. */
const CHILLED = 36.4;
const FREEZING = 35.3;
const EVERY = 30;

function stepWarmth(game: Game): void {
  const { id, flags } = game.player;
  if (!flags.hasActed || !medicalConfigOf(game).sleepAndWeather) return;
  const was = medicalStateOf(game, id).coreTempC;
  const target = settledTemp(game, id, chillOf(game, id));
  // The body holds on to its heat for a while, and takes it back faster than it loses it.
  const now = was + (target - was) * (target < was ? 0.3 : 0.5);
  const next = Math.abs(target - now) < 0.05 ? target : now;
  if (Math.abs(next - was) >= 0.01) setCoreTemp(game, id, next);

  const felt = feltTemp(game, id);
  if (felt >= 30) game.addCondition(id, 'overheated', 1);
  else if (felt < 28 && game.hasCondition(id, 'overheated')) game.removeCondition(id, 'overheated');

  const cold = next <= FREEZING ? 'freezing' : next <= CHILLED ? 'chilled' : null;
  for (const { id: c } of COLD_CONDITIONS) if (c !== cold) game.removeCondition(id, c);
  if (!cold) return;
  if (!game.hasCondition(id, cold)) game.narrate(say(game, `core-life.warmth.${cold}`, {}, { who: id }), 'warn');
  game.addCondition(id, cold, 1);
  // Cold doesn't give anyone a cold, but it lets one in.
  if (cold === 'freezing' && game.rng.next() < 0.1) contractAcuteAilment(game, id, 'ail.common-cold');
}

/** How much of each minute counts towards drying: hardly any in the cold, all of it in summer. */
export function dryingPace(game: Game, who: Id): number {
  if (!outInTheOpen(game, who)) return 0.35;
  const air = airTemp(game, who);
  return air >= 20 ? 1 : air >= 12 ? 0.5 : air >= 5 ? 0.25 : 0.1;
}

export function registerWarmth(api: ModApi): void {
  for (const c of COLD_CONDITIONS) api.condition(c);
  api.system({
    id: 'core-life.drying',
    each: 'player',
    every: 15,
    run(game) {
      const { id } = game.player;
      if (isWet(game, id) && !isRainedOn(game, id)) stayWet(game, id, 15 * (1 - dryingPace(game, id)));
    },
  });
  api.system({ id: 'core-life.warmth', each: 'player', every: EVERY, run: stepWarmth });
  api.text('core-life.warmth.chilled', [
    'You are shivering, and it isn’t stopping.',
    'The cold has got in under your clothes.',
    'Your teeth have started to chatter.',
    'You tuck your hands under your arms. It doesn’t help much.',
  ]);
  api.text('core-life.warmth.freezing', [
    'You can’t feel your fingers. You need to get warm, soon.',
    'The shivering has gone deep. Get inside, and out of the wet.',
    'Your thoughts are coming slowly. This is too cold to stay out in.',
  ]);
}
