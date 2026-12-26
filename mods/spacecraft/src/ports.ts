// Which ships and ports there are, how far apart they lie, and what it takes to get from one to another.
import { fmtClock, fmtDay, fmtDuration, type Game, type Id, type Place, type World } from '@lifesim/engine';
import { groundOfDistrict, groundsOf, type Ground } from '@lifesim/mod-core-life';
import { berthOf, choicesBetween, type Choices, type Flight } from './orbits';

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

export const HOUR = 60;
/** Fuel, in money, for an hour's flight. */
const FUEL = 6;
/** A flight long enough to be slept through. */
export const LONG = 12 * HOUR;
/** Getting up and coming down again. */
const LEAST = 90;

/** World flag holding lazily bootstrapped or dynamic landing ports (e.g., Earth/LEO/Luna/Mars). */
export const DYNAMIC_PORTS = 'dynamicPorts';
/** World flag tracking player-built launchpads and pressurized habitat domes registered by `mods/building`. */
export const BUILT_SPACE_SITES = 'builtSpaceSites';

export interface BuiltSpaceSite {
  id: Id;
  houseId: Id;
  placeId: Id;
  district: Id;
  name: string;
  kind: 'launch-pad' | 'habitat-dome' | 'realm-portal';
}

export const builtSpaceSitesOf = (world: World): Record<Id, BuiltSpaceSite> =>
  (world.flags[BUILT_SPACE_SITES] as unknown as Record<Id, BuiltSpaceSite> | undefined) ?? {};

export const shipsOf = (game: Game) => game.content.customRegistry<ShipDef>('ships');
export const portsOf = (game: Game): PortDef[] => {
  const base = game.content.customRegistry<PortDef>('ports')?.all() ?? [];
  const dynamic = (game.world.flags[DYNAMIC_PORTS] as unknown as PortDef[] | undefined) ?? [];
  const out: PortDef[] = [];
  const seen = new Set<Id>();
  const groundsWithPort = new Set<Id>();
  for (const p of [...base, ...dynamic]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    const g = groundOfPort(game.world, p);
    if (g) groundsWithPort.add(g.id);
  }
  for (const site of Object.values(builtSpaceSitesOf(game.world))) {
    if (seen.has(site.id) || !game.world.districts[site.district]) continue;
    const g = groundOfDistrict(game.world, site.district);
    if (site.kind !== 'launch-pad' && g && groundsWithPort.has(g.id)) continue;
    seen.add(site.id);
    if (g) groundsWithPort.add(g.id);
    out.push({
      id: site.id,
      label: site.name,
      district: site.district,
      stop: site.placeId,
      arriving:
        site.kind === 'launch-pad'
          ? `Touchdown on ${site.name}. Blast deflectors cool beneath the pad.`
          : site.kind === 'realm-portal'
            ? `Silver mist parts inside ${site.name} as the runed arch settles back to a low hum.`
            : `Docked beside ${site.name}. Airlock seals close and breathable air fills the bay.`,
    });
  }
  return out;
};
/** The port on the ground a place is on. */
export function portAt(game: Game, place: Place): PortDef | null {
  const ground = groundOfDistrict(game.world, place.district);
  return (ground && portsOf(game).find((p) => groundOfDistrict(game.world, p.district)?.id === ground.id)) ?? null;
}

/** How ships get about: at the speed of a story, with time to live aboard, or by the paths real ones take. */
export type Drive = 'lightspeed' | 'cruise' | 'orbits';
export const groundOfPort = (world: World, p: PortDef): Ground | null => groundOfDistrict(world, p.district);
export function driveOf(game: Game): Drive {
  // The map asks in every world, with or without this mod in it.
  if (!game.content.worldOptions.has('spacecraft.travel')) return 'cruise';
  const drive = game.option('spacecraft.travel');
  if (drive === 'lightspeed') return drive;
  // Real orbits need to be told where everything is. A life begun before that, or a setting that doesn't say, cruises.
  return drive === 'orbits' && portsOf(game).every((p) => berthOf(game.world, groundOfPort(game.world, p))) ? 'orbits' : 'cruise';
}
/** Out of the harbour, one long blink, and in again. */
export const BLINK = 10;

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
/** By real orbits: the ways of getting from one port to another, now and later. */
export const choicesOf = (game: Game, from: PortDef, to: PortDef, speed = 1, at = game.world.time): Choices | null =>
  choicesBetween(game.world, groundOfPort(game.world, from), groundOfPort(game.world, to), at, REACH * speed);

/** How long a flight takes, in words. Hours are for an afternoon; past a day or two people count in days. */
export const flightTime = (minutes: number): string => {
  const [days, hours] = [Math.floor(minutes / 1440), Math.round((minutes % 1440) / HOUR)];
  if (!days) return fmtDuration(minutes);
  return `${days} ${days === 1 ? 'day' : 'days'}${hours ? ` ${hours}h` : ''}`;
};
export const when = (t: number): string => `${fmtDay(t)}, ${fmtClock(t)}`;

/** One thing that can be chosen at the helm. */
export interface Trip {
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
export function tripsBetween(game: Game, from: PortDef, to: PortDef, speed = 1, drag = 1): Trip[] {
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
