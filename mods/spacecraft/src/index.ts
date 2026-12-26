// Ships: homes that go somewhere. A ship is an ordinary place with rooms. Setting a course moves the whole of it, with
// everyone aboard, to another piece of ground, and the time in between is spent living on it. Anyone without a ship
// takes the shuttle. Which ships and ports there are is up to the setting.
import { money, owns, TICK, type Character, type Game, type Id, type ModApi, type ModDefinition, type Place, type World } from '@lifesim/engine';
import {
  airSupplyOf,
  badAirOf,
  COLD_SLEEP,
  groundAt,
  groundOfDistrict,
  groundsOf,
  joined,
  MONEY,
  pay,
  type GroundSky,
  type Star,
} from '@lifesim/mod-core-life';
import { pathOf, planetAt, type Flight } from './orbits';
import {
  choicesOf,
  driveOf,
  flightMinutes,
  flightTime,
  fuelForBurns,
  groundOfPort,
  HOUR,
  LONG,
  portAt,
  portsOf,
  shipsOf,
  tripsBetween,
  when,
  type PortDef,
  type ShipDef,
  type Trip,
} from './ports';
import { registerColonies, tickColonies } from './colonies';
import { registerCrew } from './crew';
import { registerIsru } from './isru';
import { registerRockets } from './rockets';
import { registerRovers, tickRoverCharge } from './rovers';
import { registerSkiffs, spaceOf } from './skiff';
import { callIn, hullDrag, registerSpacewalk, weatherHull } from './spacewalk';

export * from './colonies';
export * from './crew';
export * from './isru';
export * from './orbits';
export * from './ports';
export * from './rockets';
export * from './rovers';
export * from './skiff';
export * from './spacewalk';

export interface Voyage {
  ship: Id;
  /** Ports. */
  from: Id;
  to: Id;
  start: number;
  until: number;
  /** The grounds the ports are on. */
  grounds?: [Id, Id];
}
const FLAG = 'voyages';
const FARE = 9;
const fareFor = (minutes: number) => FARE + (minutes >= LONG ? Math.round((minutes / 1440) * 6) : 0);

/** Minutes until a ship is down: it lands on a tick of the clock. */
function leftOf(world: World, ship: Id): number {
  const v = voyageOf(world, ship);
  return v ? Math.max(0, Math.ceil(v.until / TICK) * TICK - world.time) : 0;
}
function goUnder(game: Game, who: Id, minutes: number): void {
  game.addCondition(who, COLD_SLEEP, minutes / HOUR + 1);
  game.narrate('The lid comes down, the cold comes up, and you get as far as three.', 'scene');
}
function wake(game: Game, who: Id): void {
  game.removeCondition(who, COLD_SLEEP);
  game.narrate('Four. You were counting to four. Your mouth tastes of pennies, and it is another day entirely.', 'scene');
}
const voyages = (world: World) => (world.flags[FLAG] as unknown as Record<Id, Voyage> | undefined) ?? {};
/** The journey a ship is on, or null while it stands somewhere. */
export const voyageOf = (world: World, ship: Id): Voyage | null => voyages(world)[ship] ?? null;

/** The same for a ship with its hull as it is now. */
export const flightFuel = (game: Game, ship: Id, f: Flight): number => Math.round(fuelForBurns(f.dv) * hullDrag(game, ship));

/** What a ship is waiting to leave for, and when. */
export interface Departure {
  to: Id;
  at: number;
  by: Id;
}
const PLANS = 'departures';
const plans = (world: World) => (world.flags[PLANS] as unknown as Record<Id, Departure> | undefined) ?? {};
export const departureOf = (world: World, ship: Id): Departure | null => plans(world)[ship] ?? null;

type Globe = NonNullable<GroundSky['globes']>[number];
/** Low enough to be seen from inside, through the windows over the helm. */
const AHEAD = { way: 3.3, up: 0.17 };
const round = (n: number) => Math.round(n * 1000) / 1000;
const look = ({ color, ring }: Pick<Globe, 'color' | 'ring'>) => ({ color, ...(ring ? { ring } : {}) });
/** The world somebody at a port on `ground` is at. A station can't be seen from far away, but the planet it goes round can. */
function bodyAt(world: World, ground?: Id): { id: Id; near: boolean; color: string; ring?: string } | null {
  const grounds = groundsOf(world);
  const own = ground ? grounds[ground] : undefined;
  const planet = typeof own?.orbit?.around === 'string' ? grounds[own.orbit.around] : own;
  return planet?.seen ? { id: planet.id, near: planet === own, ...planet.seen } : null;
}
/** What hangs in the windows of whatever the player flies in: where it came from getting smaller, and where it is going getting bigger. */
export function sightsAboard(world: World): Globe[] | null {
  const space = spaceOf(world, world.playerId);
  if (space && space.until === undefined) {
    const body = bodyAt(world, space.over);
    return body && [{ ...look(body), size: body.near ? 0.7 : 0.36, way: 3.3, up: body.near ? 0.06 : 0.2 }];
  }
  const v = voyageOf(world, world.characters[world.playerId]?.location ?? '');
  const [from, to, start, until] = space
    ? [space.over, space.toward, space.start!, space.until!]
    : [v?.grounds?.[0], v?.grounds?.[1], v?.start ?? 0, v?.until ?? 0];
  const [a, b] = [bodyAt(world, from), bodyAt(world, to)];
  if (!a || !b) return null;
  const done = Math.max(0, Math.min(1, (world.time - start) / Math.max(1, until - start)));
  if (a.id === b.id) return [{ ...look(b), size: round(0.3 + 0.4 * (b.near ? done : 1 - done)), ...AHEAD }];
  const seen = (far: number) => round(0.42 / (1 + 40 * far));
  const sights = [
    { ...look(b), size: seen(1 - done), ...AHEAD },
    { ...look(a), size: seen(done), way: 0.4, up: 0.2 },
  ];
  return done < 0.5 ? sights.reverse() : sights;
}

/** The planets as they stand, for a chart of them. Null where nothing says how they move. */
export interface Chart {
  star: Star;
  /** Kilometres from the star; `port` is the one ships come down at. */
  planets: { id: Id; name: string; color: string; ring?: string; far: number; x: number; y: number; port?: Id }[];
  stations: { id: Id; name: string; around: Id; port?: Id }[];
  /** The ground the player is on, unless it is a ship under way. */
  here: Id | null;
  voyage: { to: string; path: { x: number; y: number }[]; done: number; until: number } | null;
}
export function chartOf(game: Game, at = game.world.time): Chart | null {
  if (driveOf(game) !== 'orbits') return null;
  const world = game.world;
  const portOn = new Map(portsOf(game).map((p) => [groundOfPort(world, p)?.id, p.id]));
  const chart: Omit<Chart, 'star'> & { star?: Star } = { planets: [], stations: [], here: null, voyage: null };
  for (const g of Object.values(groundsOf(world))) {
    const around = g.orbit?.around;
    if (!around) continue;
    const port = portOn.get(g.id);
    if (typeof around === 'string') {
      chart.stations.push({ id: g.id, name: g.name, around, port });
      continue;
    }
    chart.star ??= around;
    const { x, y } = planetAt(g, around, at);
    chart.planets.push({ id: g.id, name: g.name, color: '#8f9bb8', ...g.seen, far: g.orbit!.far, x, y, port });
  }
  if (!chart.star) return null;
  const place = game.player.location;
  const v = voyageOf(world, place);
  chart.here = v ? null : (groundAt(world, place)?.id ?? null);
  if (v) {
    const [from, to] = [v.from, v.to].map((id) => portsOf(game).find((p) => p.id === id));
    if (from && to)
      chart.voyage = {
        to: to.label,
        path: pathOf(world, groundOfPort(world, from), groundOfPort(world, to), v.start, v.until - v.start),
        done: Math.min(1, (world.time - v.start) / Math.max(1, v.until - v.start)),
        until: v.until,
      };
  }
  return { ...chart, star: chart.star };
}
/** Where a ship at the player's port could go if it left at some time, and the best time after that, for the same chart. */
export function chartRoutes(
  game: Game,
  at = game.world.time,
): { to: PortDef; now: Flight | null; best: Flight | null; path: { x: number; y: number }[] }[] {
  const from = portAt(game, game.place(game.player.location));
  if (!from || driveOf(game) !== 'orbits') return [];
  return portsOf(game).flatMap((to) => {
    const all = to.id === from.id ? null : choicesOf(game, from, to, shipsOf(game)?.get(game.player.location)?.speed, at);
    if (!all) return [];
    const f = all.now ?? all.best;
    const path = f ? pathOf(game.world, groundOfPort(game.world, from), groundOfPort(game.world, to), f.depart, f.minutes) : [];
    return [{ to, now: all.now, best: all.best, path }];
  });
}

/** Who would be carried off by mistake: people aboard who don't live there and aren't travelling with anyone. */
function visitors(game: Game, ship: Id): Character[] {
  return game.presentAt(ship).filter((c) => !c.isPlayer && c.homeId !== ship);
}

/** Why a ship can't leave, or null. */
export function whyNoLaunch(game: Game, who: Id, ship: Place): string | null {
  const under = voyageOf(game.world, ship.id);
  if (under) return `Already on the way to ${portsOf(game).find((p) => p.id === under.to)?.label ?? 'somewhere'}.`;
  if (!owns(ship, who)) return 'It isn’t yours to take.';
  const [guest] = visitors(game, ship.id);
  return guest ? `${game.displayName(who, guest.id)} is still aboard, and hasn’t packed.` : null;
}

const between = (game: Game, from: PortDef, to: PortDef) => {
  const [a, b] = [groundOfPort(game.world, from), groundOfPort(game.world, to)];
  return a && b ? { grounds: [a.id, b.id] as [Id, Id] } : {};
};

function launch(game: Game, ship: Place, def: ShipDef, from: PortDef, to: PortDef, minutes: number): void {
  const now = game.world.time;
  // Whoever lives aboard comes too, wherever on this ground they had got to.
  for (const c of Object.values(game.world.characters)) {
    if (c.isPlayer || c.homeId !== ship.id || c.location === ship.id) continue;
    const at = game.world.places[c.location];
    if (at && !joined(game.world, at, ship)) continue;
    game.emit('move', { who: c.id, to: ship.id });
    game.narrate(`${game.displayName(game.player.id, c.id)} comes up the ramp at a run, just as it lifts.`, 'info');
  }
  game.emit('spacecraft.leave', { ship: ship.id, from: from.id, to: to.id, start: now, until: now + minutes, ...between(game, from, to) });
  game.emit('place.update', { id: ship.id, patch: { district: def.passage } });
}

function land(game: Game, v: Voyage): void {
  const to = portsOf(game).find((p) => p.id === v.to);
  callIn(game, v.ship);
  game.emit('spacecraft.land', { ship: v.ship });
  if (!to || !game.world.places[v.ship]) return;
  game.emit('place.update', { id: v.ship, patch: { district: to.district } });
  for (const who of game.players())
    if (game.char(who).location === v.ship)
      game.as(who, () => {
        game.narrate(
          to.arriving ??
            `The engines wind down. You are standing on something again: ${groundsOf(game.world)[game.world.districts[to.district]?.ground ?? '']?.name ?? to.label}.`,
          'scene',
        );
        game.interrupt(`You have arrived at ${to.label}.`);
      });
}

export const spacecraft: ModDefinition = {
  id: 'spacecraft',
  name: 'Ships and shuttles',
  version: '0.1.0',
  description: 'Ships you live aboard and fly from one piece of ground to another, and a shuttle for everyone else.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['travel', 'sci-fi'],
  setup(api: ModApi) {
    api.defineRegistry<ShipDef>('ships');
    api.worldOption({
      id: 'spacecraft.travel',
      label: 'Space travel',
      description:
        'Lightspeed is best where several people share one clock. A cruise is hours of living aboard, which you can wait through. With real orbits the planets move, flights between them take days, and it matters when you leave.',
      anytime: true,
      type: 'select',
      default: 'cruise',
      options: [
        { value: 'lightspeed', label: 'Lightspeed: there in minutes' },
        { value: 'cruise', label: 'Cruise: a few hours aboard' },
        { value: 'orbits', label: 'Real orbits: days aboard, and a right time to leave' },
      ],
    });
    api.defineRegistry<PortDef>('ports');
    registerSpacewalk(
      api,
      (world, ship) => voyageOf(world, ship)?.start,
      (game, place) => !!shipsOf(game)?.get(place),
    );
    registerSkiffs(api);
    registerRockets(api);
    registerRovers(api);
    registerCrew(api);
    registerIsru(api);
    registerColonies(api);
    api.system({
      id: 'spacecraft.colony-tick',
      every: 60,
      run(game) {
        tickRoverCharge(game);
        tickColonies(game);
      },
    });
    api.event<Voyage>({
      id: 'spacecraft.leave',
      reduce(world, d) {
        world.flags[FLAG] = { ...voyages(world), [d.ship]: d } as never;
        const { [d.ship]: _gone, ...rest } = plans(world);
        if (_gone) world.flags[PLANS] = rest as never;
      },
    });
    api.event<{ ship: Id }>({
      id: 'spacecraft.land',
      reduce(world, d) {
        const { [d.ship]: _done, ...rest } = voyages(world);
        world.flags[FLAG] = rest as never;
      },
    });
    api.event<{ ship: Id; plan: Departure | null }>({
      id: 'spacecraft.plan',
      reduce(world, d) {
        const { [d.ship]: _old, ...rest } = plans(world);
        world.flags[PLANS] = (d.plan ? { ...rest, [d.ship]: d.plan } : rest) as never;
      },
    });
    api.system({
      id: 'spacecraft.departures',
      run(game) {
        for (const [ship, plan] of Object.entries(plans(game.world))) {
          if (game.world.time < plan.at - HOUR) continue;
          game.emit('spacecraft.plan', { ship, plan: null });
          const to = portsOf(game).find((p) => p.id === plan.to);
          if (!to || !game.world.places[ship] || !game.world.characters[plan.by]) continue;
          game.as(plan.by, () => {
            game.narrate(
              `It’s nearly time. The planets are where you wanted them: ${to.label} is as easy to reach as it gets, for a few hours.`,
              'info',
            );
            game.interrupt(`A good time to leave for ${to.label}.`);
          });
        }
      },
    });
    api.system({
      id: 'spacecraft.voyages',
      run(game) {
        for (const v of Object.values(voyages(game.world)))
          if (game.world.time >= v.until) land(game, v);
          else weatherHull(game, v.ship, v.until - v.start);
      },
    });

    const others = (game: Game, place: Place) => {
      const from = portAt(game, place);
      return from
        ? portsOf(game)
            .filter((p) => p.id !== from.id && game.world.districts[p.district])
            .map((to) => ({ from, to }))
        : [];
    };
    const trips = (game: Game, place: Place): Trip[] =>
      others(game, place).flatMap(({ from, to }) => tripsBetween(game, from, to, shipsOf(game)?.get(place.id)?.speed, hullDrag(game, place.id)));
    const cheaper = (f: Flight, fuel: number) => `Leaving on ${when(f.depart)} takes ${flightTime(f.minutes)} and ${money(fuel)} of fuel.`;

    api.action({
      id: 'spacecraft.course',
      label: 'Set a course',
      category: 'Travel',
      description: 'The whole ship goes, and you live aboard until it gets there.',
      visible: (ctx) => !!ctx.actor.isPlayer && !!shipsOf(ctx.game)?.get(ctx.place.id),
      variants(ctx) {
        return trips(ctx.game, ctx.place).map((t) => ({
          key: t.key,
          label: t.fast ? `Set a fast course for ${t.to.label}` : `Set a course for ${t.to.label}`,
          description:
            t.not ??
            `${flightTime(t.minutes)} in flight, ${money(t.fuel)} of fuel.${t.later ? ` ${cheaper(t.later, flightFuel(ctx.game, ctx.place.id, t.later))}` : ''}`,
        }));
      },
      available(ctx) {
        const no = whyNoLaunch(ctx.game, ctx.actor.id, ctx.place);
        if (no) return no;
        const go = trips(ctx.game, ctx.place).find((t) => t.key === ctx.variant?.key);
        if (go?.not) return go.not;
        return !go || ctx.game.stat(ctx.actor.id, MONEY) >= go.fuel ? true : 'You can’t pay for the fuel.';
      },
      minutes: 10,
      perform(ctx) {
        const g = ctx.game;
        const def = shipsOf(g)!.get(ctx.place.id)!;
        const go = trips(g, ctx.place).find((t) => t.key === ctx.variant!.key);
        if (!go || go.not) return;
        const minutes = go.minutes;
        pay(g, ctx.actor.id, -go.fuel, { with: go.from.label, category: 'transport', note: 'Fuel' });
        launch(g, ctx.place, def, go.from, go.to, minutes);
        g.narrate(
          driveOf(g) === 'lightspeed'
            ? `The clamps let go. You wait for a clear stretch of nothing, read the numbers out loud, and pull the long handle. Every star in the window becomes a line. ${go.to.label} next.`
            : `You read the numbers out loud, because it’s bad luck not to. The clamps let go one at a time, and ${go.from.label} drops away under ${ctx.place.name}. ${flightTime(minutes)} to ${go.to.label}.`,
          'scene',
        );
        // At lightspeed setting off is most of it: there is no waiting about.
        if (driveOf(g) === 'lightspeed') land(g, voyageOf(g.world, ctx.place.id)!);
        g.remember(ctx.actor.id, [], `Took ${ctx.place.name} out from ${go.from.label}.`, { kind: 'event', salience: 3 });
      },
    });
    // Real orbits: when the planets are somewhere better, wait for them.
    api.action({
      id: 'spacecraft.plan',
      label: 'Wait for a better time to leave',
      category: 'Travel',
      visible: (ctx) =>
        !!ctx.actor.isPlayer && !!shipsOf(ctx.game)?.get(ctx.place.id) && driveOf(ctx.game) === 'orbits' && owns(ctx.place, ctx.actor.id),
      variants(ctx) {
        return trips(ctx.game, ctx.place)
          .filter((t) => t.later)
          .map((t) => ({
            key: t.to.id,
            label: `Plan to leave for ${t.to.label} later`,
            description: cheaper(t.later!, flightFuel(ctx.game, ctx.place.id, t.later!)),
          }));
      },
      available(ctx) {
        const go = trips(ctx.game, ctx.place).find((t) => t.key === ctx.variant?.key);
        const plan = departureOf(ctx.world, ctx.place.id);
        return plan && plan.to === go?.to.id && Math.abs(plan.at - (go.later?.depart ?? 0)) < 1440 ? 'That is already the plan.' : true;
      },
      minutes: 5,
      perform(ctx) {
        const go = trips(ctx.game, ctx.place).find((t) => t.key === ctx.variant!.key);
        if (!go?.later) return;
        ctx.game.emit('spacecraft.plan', { ship: ctx.place.id, plan: { to: go.to.id, at: go.later.depart, by: ctx.actor.id } });
        ctx.game.narrate(
          `You draw it out: where ${go.from.label} will be, where ${go.to.label} will be, and one long curve between. ${when(go.later.depart)}. The helm will tell you when.`,
          'info',
        );
      },
    });
    api.action({
      id: 'spacecraft.sleep',
      label: 'Go into cold sleep until you arrive',
      category: 'Travel',
      description: 'The bunk closes over, and the next thing you know you are there. You won’t get hungry, or older to speak of.',
      visible(ctx) {
        return !!ctx.actor.isPlayer && leftOf(ctx.world, ctx.place.id) >= LONG;
      },
      minutes: (ctx) => leftOf(ctx.world, ctx.place.id),
      start: (ctx) => goUnder(ctx.game, ctx.actor.id, leftOf(ctx.world, ctx.place.id)),
      perform: (ctx) => wake(ctx.game, ctx.actor.id),
    });
    api.item({
      id: 'breather',
      label: 'Breather',
      price: 14,
      tags: ['air:thin', 'sold:workshop'],
      description: 'A mask, a strap and a small tin of better air. For thin places, not for no air at all.',
    });
    // Nobody is sent out of a port without one.
    api.action({
      id: 'spacecraft.breather',
      label: 'Take a breather from the rack',
      category: 'Travel',
      primary: true,
      description: 'It costs nothing. They would much rather have you back.',
      visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.tags.includes('breathers') && !ctx.actor.inventory.breather,
      available(ctx) {
        const air = badAirOf(groundAt(ctx.game.world, ctx.place.id));
        return air && airSupplyOf(ctx.game, ctx.actor.id, air) ? 'You can breathe well enough out there already.' : true;
      },
      minutes: 5,
      perform(ctx) {
        ctx.game.give(ctx.actor.id, 'breather', 1);
        ctx.game.narrate('You pull the strap until it’s snug, then once more. The air in it tastes of tin and mint.', 'good');
      },
    });
    api.action({
      id: 'spacecraft.shuttle',
      label: 'Take the shuttle',
      category: 'Travel',
      visible: (ctx) => !!ctx.actor.isPlayer && portAt(ctx.game, ctx.place)?.stop === ctx.place.id,
      variants(ctx) {
        return others(ctx.game, ctx.place).map(({ from, to }) => {
          const [t] = tripsBetween(ctx.game, from, to);
          return {
            key: to.id,
            label: `Take the shuttle to ${to.label}`,
            description:
              t!.not ??
              `${flightTime(t!.minutes)}, ${money(fareFor(t!.minutes))}. ${t!.minutes >= LONG ? 'You sleep through it. ' : ''}Your ship stays where it is.`,
          };
        });
      },
      available(ctx) {
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant?.key);
        const t = go && tripsBetween(ctx.game, go.from, go.to)[0];
        if (t?.not) return 'No shuttle today: it’s too far off just now.';
        return ctx.game.stat(ctx.actor.id, MONEY) >= fareFor(t?.minutes ?? 0) ? true : 'You can’t afford the fare.';
      },
      minutes(ctx) {
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant?.key);
        return go ? flightMinutes(ctx.game, go.from, go.to) : 0;
      },
      start(ctx) {
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant?.key);
        const minutes = go ? flightMinutes(ctx.game, go.from, go.to) : 0;
        pay(ctx.game, ctx.actor.id, -fareFor(minutes), { with: 'Shuttle', category: 'transport', note: 'Fare' });
        if (minutes >= LONG) goUnder(ctx.game, ctx.actor.id, minutes);
      },
      perform(ctx) {
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant!.key);
        if (ctx.game.hasCondition(ctx.actor.id, COLD_SLEEP)) wake(ctx.game, ctx.actor.id);
        if (!go) return;
        ctx.game.emit('move', { who: ctx.actor.id, to: go.to.stop });
        ctx.game.narrate(go.to.arriving ?? `The shuttle sets down at ${go.to.label}.`, 'scene');
      },
    });
  },
};
