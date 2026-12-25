// Boats: your own, and those tied up at jetties for anyone to take out. Each is one thing in the world, saved where it
// was left, so everyone finds it there. Where the jetties are is up to the map.

import { hm, minuteOfDay, type ActionCtx, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { travelEnergyRate } from './carry';
import type { TravelMode } from './index';
import { MONEY, pay } from './ledger';
import { say } from './lines';
import { worldPositionOf } from './street';

/** Tag for places with boats to take out. */
export const BOAT_PLACE = 'boats';

/** What each kind of boat is called, by travel mode. */
export const BOATS: Readonly<Record<string, string>> = {
  rowboat: 'Rowing boat',
  'hired-boat': 'Hired rowing boat',
  sail: 'Sailing dinghy',
  launch: 'Cabin boat',
  'hired-launch': 'Hired cabin boat',
  cog: 'Old cog',
};
/** Moved by whoever is in them, and nothing else. */
const ROWED = ['rowboat', 'hired-boat'];
export const isBoat = (mode: string): boolean => mode in BOATS;

export interface BoatSpot {
  x: number;
  z: number;
  yaw: number;
}
/** Public boats that aren't at their mooring, by id. */
export function boatsAway(world: World): Record<Id, BoatSpot> {
  return (world.flags.boats as unknown as Record<Id, BoatSpot> | undefined) ?? {};
}
/** The public boat someone is out in. */
export const boatOf = (game: Game, who: Id): Id | null => (game.char(who).flags.boat as string | undefined) ?? null;
/** Who has a public boat out right now. */
export const boatTakenBy = (game: Game, id: Id): Id | null => Object.values(game.world.characters).find((c) => c.flags.boat === id)?.id ?? null;

/** Step into a public boat. Returns why not, or null. */
export function takeBoat(game: Game, who: Id, id: Id): string | null {
  const by = boatTakenBy(game, id);
  if (by && by !== who) return `${game.displayName(who, by)} has that one out.`;
  game.setFlag(who, 'boat', id);
  return null;
}

/** Step out and leave it here. */
export function leaveBoat(game: Game, who: Id, spot: BoatSpot): void {
  const id = boatOf(game, who);
  if (!id) return;
  game.setFlag(who, 'boat', null);
  game.emit('core-life.boat-left', { id, spot });
}

const row = (game: Game, who: Id, m: number) =>
  game.addStats(who, {
    'skill.boating': (Math.max(0.6, 3 - game.stat(who, 'skill.boating') / 40) * m) / 60,
    'skill.fitness': (0.9 * m) / 60,
    'need.fun': (7 * m) / 60,
    'need.energy': (-rowEffort(game, who) * m) / 60,
  });
const rowEffort = (game: Game, who: Id) => travelEnergyRate(game, who, 11, true) * (1.2 - game.stat(who, 'skill.boating') / 250);

/** Standing about on a deck, with something else doing the work. */
const cruise = (game: Game, who: Id, m: number) =>
  game.addStats(who, { 'skill.boating': (1.6 * m) / 60, 'need.fun': (8 * m) / 60, 'need.energy': (-1.5 * m) / 60 });

/** Only ever taken out in person, so never on a travel menu. */
const afloat = { order: 40, exposed: true, minutes: (km: number) => Math.max(5, Math.round(km * 12)), available: () => false } as const;
export const boatModes: readonly TravelMode[] = [
  { ...afloat, id: 'rowboat', label: BOATS.rowboat!, tick: row },
  { ...afloat, id: 'hired-boat', label: BOATS['hired-boat']!, cost: (_g, _w, _km, minutes) => (minutes > 0 ? 1 + 0.08 * minutes : 0), tick: row },
  {
    ...afloat,
    id: 'sail',
    label: BOATS.sail!,
    tick: (game, who, m) => game.addStats(who, { 'skill.boating': (2.4 * m) / 60, 'need.fun': (9 * m) / 60, 'need.energy': (-3 * m) / 60 }),
  },
  { ...afloat, id: 'launch', label: BOATS.launch!, cost: (_g, _w, km) => 0.45 * km, tick: cruise },
  {
    ...afloat,
    id: 'hired-launch',
    label: BOATS['hired-launch']!,
    cost: (_g, _w, _km, minutes) => (minutes > 0 ? 4 + 0.35 * minutes : 0),
    tick: cruise,
  },
  { ...afloat, id: 'cog', label: BOATS.cog!, tick: cruise },
];

/** What keeps `who` off the water: true when nothing does. */
export function boatCheck(game: Game, who: Id, mode: string): true | string {
  if (game.hasCondition(who, 'tipsy')) return 'Not on the water after drinks.';
  if (ROWED.includes(mode) && game.stat(who, 'need.energy') < 8) return "You're too tired to row.";
  return true;
}

export function registerBoats(api: ModApi): void {
  api.stat({
    id: 'skill.boating',
    label: 'Boating',
    kind: 'skill',
    skill: { category: 'Transport' },
    min: 0,
    max: 100,
    initial: 0,
    format: 'level',
  });
  api.event<{ id: Id; spot: BoatSpot }>({
    id: 'core-life.boat-left',
    noise: true,
    reduce(world, d) {
      world.flags.boats = { ...boatsAway(world), [d.id]: d.spot } as never;
    },
  });
  api.event<{ ids: Id[] }>({
    id: 'core-life.boats-home',
    noise: true,
    reduce(world, d) {
      world.flags.boats = Object.fromEntries(Object.entries(boatsAway(world)).filter(([id]) => !d.ids.includes(id))) as never;
    },
  });

  // Whoever looks after the jetty rows strays back before dawn, unless you are standing by one.
  api.system({
    id: 'core-life.boats-home',
    every: 1440,
    offset: hm(4),
    run(game) {
      const out = game.players().flatMap((id) => {
        const pos = worldPositionOf(game.world, id);
        return pos?.room === null ? [pos] : [];
      });
      const near = (s: BoatSpot) => out.some((pos) => Math.hypot(s.x - pos.x, s.z - pos.z) < 60);
      const ids = Object.entries(boatsAway(game.world))
        .filter(([id, s]) => !boatTakenBy(game, id) && !near(s))
        .map(([id]) => id);
      if (ids.length) game.emit('core-life.boats-home', { ids });
    },
  });

  // Taking a boat out without steering it yourself: for the text and story views.
  const own = (game: Game, who: Id, at: Id) => {
    const kinds = game.content.customRegistry<{ id: string; afloat?: boolean }>('vehicles');
    const mine = (game.char(who).flags.vehicles as unknown as { kind: string; at: Id | null; stolen?: boolean }[] | undefined) ?? [];
    return mine.some((v) => !v.stolen && v.at === at && kinds?.get(v.kind)?.afloat);
  };
  const byBoat = (ctx: ActionCtx) => {
    const pos = worldPositionOf(ctx.game.world);
    return ctx.place.tags.includes(BOAT_PLACE) || own(ctx.game, ctx.actor.id, ctx.place.id) || (pos?.room === null && !!pos.boat);
  };
  const fee = (ctx: ActionCtx) => (ctx.place.tags.includes(BOAT_PLACE) && !own(ctx.game, ctx.actor.id, ctx.place.id) ? 5 : 0);
  api.action({
    id: 'core-life.boat-trip',
    label: 'Take a boat out',
    category: 'Leisure',
    description: 'Three quarters of an hour on the water.',
    visible: (ctx) => !!ctx.actor.isPlayer && byBoat(ctx) && !boatOf(ctx.game, ctx.actor.id),
    available(ctx) {
      const can = boatCheck(ctx.game, ctx.actor.id, 'rowboat');
      if (can !== true) return can;
      const m = minuteOfDay(ctx.game.world.time);
      if (m >= hm(23) || m < hm(5)) return 'Not in the dark.';
      return ctx.game.stat(ctx.actor.id, MONEY) < fee(ctx) ? "You can't afford to hire one." : true;
    },
    minutes: 45,
    tick: (ctx, m) => row(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      const { game } = ctx;
      if (fee(ctx)) pay(game, ctx.actor.id, -fee(ctx), { with: ctx.place.name, category: 'transport', note: 'Boat hire' });
      game.narrate(say(game, 'core-life.boat-trip', {}, { who: ctx.actor.id, at: ctx.place.id }), 'good');
    },
  });
  api.text('core-life.boat-trip', [
    'You row out until the shore is a thin line, ship the oars, and let the boat turn slowly by itself.',
    'The oars find their rhythm. A bird you cannot name keeps pace for a while, then gives up on you.',
    'You go in a wide circle, partly on purpose.',
    'Nothing but the knock of the oars and the water running along the boards.',
    'You lie back on the thwarts for a bit and watch the clouds go the other way.',
  ]);
}
