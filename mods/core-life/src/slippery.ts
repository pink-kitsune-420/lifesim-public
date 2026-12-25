// Water lying on the ground, ice, and losing your footing. How much water there is follows from the weather and how long it
// has lasted, so nothing is stored for it but when that weather began. Where the puddles are is up to the land.

import type { GarmentDef, Game, Id, ModApi, World } from '@lifesim/engine';
import { bodyConditioningPerks } from './body-conditioning';
import { snowOn, weatherOver } from './grounds';
import { diceFor, say } from './lines';
import { inflictLocalizedInjury } from './medical-sim';
import { outdoorTemp } from './seasons';

const OPTION = 'world.slippery';
export const isSlippery = (game: Game): boolean => !game.content.worldOptions.get(OPTION) || game.option<boolean>(OPTION);

/** How well somebody's shoes hold on slippery ground, from 0 (like any others) to 1. */
export function soleGrip(game: Game, who: Id): number {
  const garments = game.content.customRegistry<GarmentDef>('garments');
  const worn = Object.values((game.world.characters[who]?.flags.worn as Record<string, string> | undefined) ?? {});
  return Math.min(1, Math.max(0, ...worn.map((id) => garments?.get(id)?.grip ?? 0)));
}
/** How fast people drive in this, against a dry day. */
export function roadPace(world: World): number {
  if (world.options?.[OPTION] === false) return 1;
  if (snowOn(world) || isIcy(world)) return 0.62;
  return 1 - 0.18 * waterOnGround(world);
}

/** What an hour of each kind of weather adds to the puddles, or takes away. */
const HOURLY: Record<string, number> = { rain: 0.28, snow: 0, sunny: -0.14, hot: -0.3, cloudy: -0.07, cold: -0.02 };
/** Left by snow that has melted. */
const MELTED = 0.45;

interface Sky {
  id?: string;
  lying?: boolean;
  /** When this weather began, and how much water lay about then. */
  since?: number;
  pool?: number;
}
/** How much water is standing where the player is, from 0 (dry) to 1 (every hollow full), in steps small enough not to notice. */
export function waterOnGround(world: World): number {
  const sky = weatherOver(world) as Sky | undefined;
  if (!sky?.id) return 0;
  // Weather from before anybody wrote down when it started.
  if (sky.since === undefined) return sky.id === 'rain' ? 0.7 : sky.lying ? 0.3 : 0;
  const now = (sky.pool ?? 0) + ((HOURLY[sky.id] ?? -0.07) * (world.time - sky.since)) / 60;
  return Math.round(Math.min(1, Math.max(0, now)) * 20) / 20;
}
/** What to save along with new weather: `lying` says whether there will be snow on the ground. */
export function groundUnder(world: World, lying: boolean): { since: number; pool: number } {
  const melts = snowOn(world) && !lying ? MELTED : 0;
  return { since: world.time, pool: Math.min(1, waterOnGround(world) + melts) };
}
/** Whether water outside is ice. */
export const isFrozen = (world: World): boolean => !!weatherOver(world) && outdoorTemp(world) <= 0;
/** Ice where people walk and drive. */
export const isIcy = (world: World): boolean => isFrozen(world) && waterOnGround(world) >= 0.15;

export interface Slip {
  /** What it was: 'ice', 'snow', or the id of a liquid. */
  on: Id;
  /** Off a bike rather than their feet. */
  riding?: boolean;
}
/** Somebody has gone down. Usually it is only embarrassing. */
export function slipped(game: Game, who: Id, slip: Slip): void {
  const { on, riding } = slip;
  const kind = riding ? 'ride' : on === 'ice' || on === 'snow' ? 'ice' : 'wet';
  // Dice of its own, so that nothing else in the life comes out differently for it.
  const dice = diceFor(game, `slip|${who}|${game.world.time}`);
  const hurt = dice.next() < (riding ? 0.45 : 0.25) * bodyConditioningPerks(game, who).sprainRiskMult;
  const part = dice.next() < 0.5 ? 'inj.wrist-sprain' : 'inj.ankle-sprain';
  const done = hurt && inflictLocalizedInjury(game, who, part, { severity: 1, cause: 'a fall', silent: true }).ok;
  game.narrate(say(game, `core-life.slip.${kind}`, {}, { who }), 'warn');
  if (done) game.narrate(say(game, part === 'inj.wrist-sprain' ? 'core-life.slip.wrist' : 'core-life.slip.ankle', {}, { who }), 'warn');
  game.emit('body.slipped', { who, on });
}

export function registerSlippery(api: ModApi): void {
  api.worldOption({
    id: OPTION,
    anytime: true,
    label: 'Slippery ground',
    type: 'boolean',
    default: true,
    description: 'Wheels and feet lose their grip on puddles, ice, snow and spilled oil. Running on ice can end in a fall.',
  });
  api.event<{ who: Id; on: Id }>({ id: 'body.slipped', noise: true, reduce() {} });
  api.text('core-life.slip.ice', [
    'Your feet go out from under you, and the ice is every bit as hard as it looks.',
    'One moment you are running. The next you are looking at the sky.',
    'You skate three steps, wave your arms, and sit down hard.',
  ]);
  api.text('core-life.slip.wet', [
    'Your foot slides, and the rest of you follows it down.',
    'You find the one slippery spot there is, and land on it.',
    'Down you go. You look round to see who saw.',
  ]);
  api.text('core-life.slip.ride', [
    'The wheels slide away sideways and you go down with them.',
    'There is no grip at all. You and the road meet at an angle.',
    'It goes from under you before you can put a foot down.',
  ]);
  api.text('core-life.slip.wrist', ['You put a hand out to catch yourself, and your wrist does not thank you for it.']);
  api.text('core-life.slip.ankle', ['Your ankle turned under you on the way down. It holds, but only just.']);
}
