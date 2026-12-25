// Ships: homes that go somewhere. A ship is an ordinary place with rooms. Setting a course moves the whole of it, with
// everyone aboard, to another piece of ground, and the time in between is spent living on it. Anyone without a ship
// takes the shuttle. Which ships and ports there are is up to the setting.
import {
  fmtDay,
  fmtClock,
  fmtDuration,
  money,
  owns,
  TICK,
  type Character,
  type Game,
  type Id,
  type ModApi,
  type ModDefinition,
  type Place,
  type World,
} from '@lifesim/engine';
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
  type Ground,
  type GroundSky,
  type Star,
} from '@lifesim/mod-core-life';
import { berthOf, choicesBetween, pathOf, planetAt, type Choices, type Flight } from './orbits';
import { callIn, hullDrag, registerSpacewalk, weatherHull } from './spacewalk';

export * from './orbits';
export * from './spacewalk';

/** A place that can cross from one ground to another. Register with `api.registry<ShipDef>('ships')`. */
export interface ShipDef {
  /** The place it is. */
  id: Id;
  /** The district it is in while it is under way. */
  passage: Id;
  /** Tag of the room its course is set from. */
  helm: string;
  /** How fast it is, against an ordinary one; by real orbits, how much it can change its speed. */
  speed?: number;
}
/** Where ships come down. Register with `api.registry<PortDef>('ports')`. */
export interface PortDef {
  id: Id;
  label: string;
  /** The district ships stand in. */
  district: Id;
  /** Where a passenger gets off the shuttle, and on. */
  stop: Id;
  /** What it is like to come in. */
  arriving?: string;
}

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
const HOUR = 60;
/** Fuel, in money, for an hour's flight. */
const FUEL = 6;
const FARE = 9;
/** A flight long enough to be slept through. */
const LONG = 12 * HOUR;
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
/** Getting up and coming down again. */
const LEAST = 90;

const voyages = (world: World) => (world.flags[FLAG] as unknown as Record<Id, Voyage> | undefined) ?? {};
/** The journey a ship is on, or null while it stands somewhere. */
export const voyageOf = (world: World, ship: Id): Voyage | null => voyages(world)[ship] ?? null;

const shipsOf = (game: Game) => game.content.customRegistry<ShipDef>('ships');
const portsOf = (game: Game) => game.content.customRegistry<PortDef>('ports')?.all() ?? [];
/** The port on the ground a place is on. */
export function portAt(game: Game, place: Place): PortDef | null {
  const ground = groundOfDistrict(game.world, place.district);
  return (ground && portsOf(game).find((p) => groundOfDistrict(game.world, p.district)?.id === ground.id)) ?? null;
}

/** How ships get about: at the speed of a story, with time to live aboard, or by the paths real ones take. */
export type Drive = 'lightspeed' | 'cruise' | 'orbits';
const groundOfPort = (world: World, p: PortDef): Ground | null => groundOfDistrict(world, p.district);
export function driveOf(game: Game): Drive {
  // The map asks in every world, with or without this mod in it.
  if (!game.content.worldOptions.has('spacecraft.travel')) return 'cruise';
  const drive = game.option('spacecraft.travel');
  if (drive === 'lightspeed') return drive;
  // Real orbits need to be told where everything is. A life begun before that, or a setting that doesn't say, cruises.
  return drive === 'orbits' && portsOf(game).every((p) => berthOf(game.world, groundOfPort(game.world, p))) ? 'orbits' : 'cruise';
}
/** Out of the harbour, one long blink, and in again. */
const BLINK = 10;

/** How long it takes from one port to another, in minutes; by real orbits, the cheapest way of leaving now. */
export function flightMinutes(game: Game, from: PortDef, to: PortDef, speed = 1): number {
  const drive = driveOf(game);
  if (drive === 'lightspeed') return BLINK;
  if (drive === 'orbits') return choicesOf(game, from, to, speed)?.now?.minutes ?? 0;
  const at = (p: PortDef) => groundsOf(game.world)[game.world.districts[p.district]?.ground ?? '']?.at ?? { x: 0, y: 0 };
  const [a, b] = [at(from), at(to)];
  return Math.round((LEAST + (Math.hypot(a.x - b.x, a.y - b.y) * HOUR) / speed) / 5) * 5;
}
export const fuelFor = (minutes: number): number => Math.max(8, Math.round((minutes / HOUR) * FUEL));

/** How much an ordinary ship can change its speed by before the tanks are dry, km/s. */
const REACH = 30;
/** How fast the engines throw things out of the back, km/s: the rocket equation is why hurrying costs so much. */
const EXHAUST = 12;
/** Fuel, in money, for a flight by real orbits. */
export const fuelForBurns = (dv: number): number => Math.max(8, Math.round(26 * (Math.exp(dv / EXHAUST) - 1)));
/** The same for a ship with its hull as it is now. */
export const flightFuel = (game: Game, ship: Id, f: Flight): number => Math.round(fuelForBurns(f.dv) * hullDrag(game, ship));
/** By real orbits: the ways of getting from one port to another, now and later. */
export const choicesOf = (game: Game, from: PortDef, to: PortDef, speed = 1, at = game.world.time): Choices | null =>
  choicesBetween(game.world, groundOfPort(game.world, from), groundOfPort(game.world, to), at, REACH * speed);

/** How long a flight takes, in words. Hours are for an afternoon; past a day or two people count in days. */
export const flightTime = (minutes: number): string => {
  const [days, hours] = [Math.floor(minutes / 1440), Math.round((minutes % 1440) / HOUR)];
  if (!days) return fmtDuration(minutes);
  return `${days} ${days === 1 ? 'day' : 'days'}${hours ? ` ${hours}h` : ''}`;
};
const when = (t: number): string => `${fmtDay(t)}, ${fmtClock(t)}`;

/** One thing that can be chosen at the helm. */
interface Trip {
  key: string;
  from: PortDef;
  to: PortDef;
  minutes: number;
  fuel: number;
  fast?: true;
  /** Why it can't be done now. */
  not?: string;
  /** A later departure that costs a good deal less. */
  later?: Flight;
}
/** `drag` is how much more fuel than usual this ship takes. */
function tripsBetween(game: Game, from: PortDef, to: PortDef, speed = 1, drag = 1): Trip[] {
  if (driveOf(game) !== 'orbits') {
    const minutes = flightMinutes(game, from, to, speed);
    return [{ key: to.id, from, to, minutes, fuel: Math.round(fuelFor(minutes) * drag) }];
  }
  const all = choicesOf(game, from, to, speed);
  const trip = (f: Flight) => ({ from, to, minutes: f.minutes, fuel: Math.round(fuelForBurns(f.dv) * drag) });
  const best = all?.best && all.best.depart > game.world.time ? all.best : undefined;
  if (!all?.now) {
    const not = best ? `Out of reach from here until ${when(best.depart)}.` : 'No ship like this can reach it.';
    return [{ key: to.id, from, to, minutes: 0, fuel: 0, not, later: best }];
  }
  const now = trip(all.now);
  const later = best && fuelForBurns(best.dv) * drag <= now.fuel * 0.85 ? best : undefined;
  return [{ key: to.id, ...now, later }, ...(all.fast ? [{ key: `${to.id}~fast`, ...trip(all.fast), fast: true as const }] : [])];
}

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
/** What hangs in the windows of a ship under way: where it came from getting smaller, and where it is going getting bigger. */
export function sightsAboard(world: World): Globe[] | null {
  const v = voyageOf(world, world.characters[world.playerId]?.location ?? '');
  if (!v) return null;
  const grounds = groundsOf(world);
  // A station can't be seen from far away, but the planet it goes round can.
  const body = (port?: Id | null) => {
    const ground = port ? grounds[port] : undefined;
    const planet = typeof ground?.orbit?.around === 'string' ? grounds[ground.orbit.around] : ground;
    return planet?.seen ? { id: planet.id, near: planet === ground, ...planet.seen } : null;
  };
  const [a, b] = [body(v.grounds?.[0]), body(v.grounds?.[1])];
  if (!a || !b) return null;
  const done = Math.max(0, Math.min(1, (world.time - v.start) / Math.max(1, v.until - v.start)));
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const look = ({ color, ring }: typeof a) => ({ color, ...(ring ? { ring } : {}) });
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
