// Aircraft: your own, and those an airfield lends by the minute. A public one is one thing in the world, saved where it
// was left, exactly like a boat at a jetty.

import { hm, minuteOfDay, type Game, type Id, type ModApi } from '@lifesim/engine';
import type { TravelMode } from './index';
import { MONEY, pay } from './ledger';
import { say } from './lines';

/** Tag for places with aircraft to take up. */
export const AIRFIELD_PLACE = 'airfield';
/** The kind of place that gets a tile of its own outside town, with room to land. */
export const AIRFIELD_KIND = 'airfield';
export const PILOTING = 'skill.piloting';

/** What each kind of aircraft is called, by travel mode. */
export const AIRCRAFT: Readonly<Record<string, string>> = {
  helicopter: 'Helicopter',
  'hired-helicopter': 'Hired helicopter',
  plane: 'Light plane',
  'hired-plane': 'Hired light plane',
  'hired-skiff': 'Hired skiff',
};
export const isAircraft = (mode: string): boolean => mode in AIRCRAFT;

/** What time at the controls does for somebody. */
export const flyFor = (game: Game, who: Id, m: number) =>
  game.addStats(who, {
    [PILOTING]: (Math.max(1, 5 - game.stat(who, PILOTING) / 25) * m) / 60,
    'need.fun': (11 * m) / 60,
    'need.energy': (-4 * m) / 60,
  });
/** Only ever flown in person, so never on a travel menu: the start of a travel mode for one more. */
export const aloft = { order: 41, minutes: (km: number) => Math.max(5, Math.round(km * 1.5)), available: () => false, tick: flyFor } as const;
export const aircraftModes: readonly TravelMode[] = [
  { ...aloft, id: 'helicopter', label: AIRCRAFT.helicopter!, cost: (_g, _w, km) => 1.6 * km },
  { ...aloft, id: 'plane', label: AIRCRAFT.plane!, cost: (_g, _w, km) => 0.9 * km },
  { ...aloft, id: 'hired-helicopter', label: AIRCRAFT['hired-helicopter']!, cost: (_g, _w, _km, m) => (m > 0 ? 25 + 1.5 * m : 0) },
  { ...aloft, id: 'hired-plane', label: AIRCRAFT['hired-plane']!, cost: (_g, _w, _km, m) => (m > 0 ? 15 + 0.9 * m : 0) },
];

/** What keeps `who` on the ground: true when nothing does. */
export function pilotCheck(game: Game, who: Id): true | string {
  if (game.hasCondition(who, 'tipsy')) return 'Nobody flies after drinks.';
  if (game.stat(who, 'need.energy') < 12) return "You're too tired to fly.";
  return true;
}

const FEE = 45;
export function registerAircraft(api: ModApi): void {
  api.stat({
    id: PILOTING,
    label: 'Piloting',
    kind: 'skill',
    skill: { category: 'Transport' },
    min: 0,
    max: 100,
    initial: 0,
    format: 'level',
  });
  // Going up without flying it yourself: for the text and story views.
  api.action({
    id: 'core-life.flight',
    label: 'Take a flying lesson',
    category: 'Leisure',
    description: 'Forty-five minutes in the air with an instructor beside you.',
    visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.tags.includes(AIRFIELD_PLACE),
    available(ctx) {
      const can = pilotCheck(ctx.game, ctx.actor.id);
      if (can !== true) return can;
      if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
      const m = minuteOfDay(ctx.game.world.time);
      if (m >= hm(21) || m < hm(6)) return 'Not in the dark.';
      return ctx.game.stat(ctx.actor.id, MONEY) < FEE ? "You can't afford a lesson." : true;
    },
    minutes: 45,
    tick: (ctx, m) => flyFor(ctx.game, ctx.actor.id, m * 1.4),
    perform(ctx) {
      const { game } = ctx;
      pay(game, ctx.actor.id, -FEE, { with: ctx.place.name, category: 'transport', note: 'Flying lesson' });
      game.narrate(say(game, 'core-life.flight', {}, { who: ctx.actor.id, at: ctx.place.id }), 'good');
    },
  });
  api.text('core-life.flight', [
    'The ground lets go so gently that you only notice when the shadow comes away from the wheels.',
    'From up here the whole town fits between your two hands, and nobody in it is in a hurry.',
    'You hold her level for a full minute by yourself. The instructor says nothing, which is the highest praise there is.',
    'Your landing is three landings. The instructor counts them out loud, kindly.',
    'You bank over the fields and the horizon tips like a plate. Then you find the horizon again, and grin.',
  ]);
}
