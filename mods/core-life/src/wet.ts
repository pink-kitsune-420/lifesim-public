// How wet somebody is, for the rules that ask and the views that show it. Nothing is stored for it: being rained on or
// going swimming adds a condition that runs out, and the less of it is left the drier they are.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { hasWeatherProtection } from './character-state';
import type { TravelMode } from './index';
import { weatherOver } from './grounds';
import { currentRoomOf } from './rooms';
import { worldPositionOf } from './street';

/** What makes somebody wet, and with how many minutes of it left their clothes start to dry. */
const WET = { soaked: 45, 'rain-soaked': 75 } as const;
/** Someone out in it whose day nobody follows closely enough to say how long. */
const PASSING = 0.6;

/** Whether rain is falling on `who` right now: out in the open, with nothing to keep it off. */
export function isRainedOn(game: Game, who: Id): boolean {
  const c = game.world.characters[who];
  if (!c || (weatherOver(game.world) as { id?: string } | undefined)?.id !== 'rain') return false;
  const pos = worldPositionOf(game.world, who);
  if (pos?.room === null) {
    // Down there it makes no difference, and a car has a roof.
    if (pos.deep) return false;
    if (pos.ride && !game.content.customRegistry<TravelMode>('travel-modes')?.get(pos.ride)?.exposed) return false;
  } else {
    const at = (c.isPlayer && currentRoomOf(game)?.tags) || game.world.places[c.location]?.tags;
    if (!at?.includes('outdoors')) return false;
  }
  return !hasWeatherProtection(game, who, 'rain');
}

/** 0 for dry, 1 for dripping. */
export function wetnessOf(game: Game, who: Id): number {
  const c = game.world.characters[who];
  if (!c) return 0;
  let wet = 0;
  for (const [id, drying] of Object.entries(WET)) wet = Math.max(wet, ((c.conditions[id] ?? 0) - game.world.time) / drying);
  if (wet <= 0 && !c.isPlayer && isRainedOn(game, who)) wet = PASSING;
  return Math.min(1, Math.max(0, wet));
}

export const isWet = (game: Game, who: Id): boolean => Object.keys(WET).some((id) => game.hasCondition(who, id));

/** Towelled off, or into something dry. */
export function dryOff(game: Game, who: Id): void {
  for (const id of Object.keys(WET)) game.removeCondition(who, id);
}

/** Soaked to the skin, for this many hours. */
export function getWet(game: Game, who: Id, hours: number): void {
  const left = ((game.world.characters[who]?.conditions.soaked ?? 0) - game.world.time) / 60;
  if (left < hours) game.addCondition(who, 'soaked', hours);
}

/** Put off by `minutes` when they will be dry. */
export function stayWet(game: Game, who: Id, minutes: number): void {
  const { time } = game.world;
  for (const id of Object.keys(WET)) {
    const left = (game.world.characters[who]?.conditions[id] ?? 0) - time;
    if (left > 0) game.addCondition(who, id, (left + minutes) / 60);
  }
}

export function registerWet(api: ModApi): void {
  // Dry clothes are dry.
  for (const id of ['style.wear', 'style.wear-saved']) api.on(id, (ev, game) => dryOff(game, (ev.data as { who: Id }).who));
}
