import {
  boatCheck,
  isAircraft,
  isBoat,
  knowsTrack,
  MONEY,
  PILOTING,
  pilotCheck,
  TOWN_GROWTH,
  round5,
  travelEnergyRate,
  worldPositionOf,
  type TravelMode,
  pay,
  registerActionCategory,
  weatherOver,
} from '@lifesim/mod-core-life';
import { hm, minuteOfDay, money, SLOTS, type ActionCtx, type Game, type Id, type ModDefinition, type Panel, type Place, owns } from '@lifesim/engine';

export type VehicleEraTag = 'primitive' | 'medieval' | 'industrial' | 'steampunk' | 'vintage' | 'modern' | 'solarpunk' | 'arcane' | 'scifi';

/** Resolve the active vehicle-shop era tag from the world's kit & techAge. */
export function transportEraOf(game: Game): VehicleEraTag {
  const kit = String(game.world.flags.worldKit ?? '').toLowerCase();
  const age = String(game.world.flags.techAge ?? '').toLowerCase();
  if (kit === 'primitive' || age === 'primitive') return 'primitive';
  if (kit === 'medieval') return 'medieval';
  if (kit === 'steampunk') return 'steampunk';
  if (kit === 'solarpunk') return 'solarpunk';
  if (kit === 'arcane') return 'arcane';
  if (kit === 'industrial') return age === 'electric' ? 'vintage' : 'industrial';
  if (age === 'digital') return 'vintage';
  if (kit === 'sci-fi' || kit === 'station' || kit === 'lunar' || kit === 'martian') return 'scifi';
  return 'modern';
}

/** True when `def` is period-authentic for the current world's vehicle era. */
export function vehicleAllowedInEra(game: Game, def: Pick<VehicleDef, 'eras'>): boolean {
  if (!def.eras || !def.eras.length) return true;
  return def.eras.includes(transportEraOf(game));
}

/** A kind of vehicle you can own. */
export interface VehicleDef {
  id: string;
  label: string;
  /** The travel mode it unlocks. */
  mode: string;
  price: number;
  /** Sold at places tagged `vehicles:<soldAt>`. */
  soldAt: string;
  /** true: it stays where you leave it (bike, car). false: you carry it (skateboard). */
  parks: boolean;
  needsLicence?: boolean;
  /** How far along they have to be in a skill before anyone sells them one. */
  needsSkill?: { stat: string; level: number; reason: string };
  /** It floats: left at a mooring or a shore, never on a street. */
  afloat?: boolean;
  /** Restricts shop availability to matching world eras when provided. */
  eras?: readonly VehicleEraTag[];
  description: string;
  /** Display & mechanical metadata for universal storefronts & garage panels. */
  speedKmh?: number;
  rainProtected?: boolean;
  costPerKm?: number;
  impressionBonus?: number;
  resaleRatio?: number;
  /** Physical trunk, basket, or compartment storage carried by this vehicle. */
  cargo?: { capacity: number; maxSize: 'medium' | 'large' | 'bulky' };
}

import {
  applyTripWear,
  installVehicleMod,
  manufactureVehicle,
  mechanicsModeOf,
  paintVehicle,
  refuelVehicle,
  serviceVehicle,
  VEHICLE_BLUEPRINTS,
  VEHICLE_MODS,
  VEHICLE_PAINTS,
  vehicleHealthPct,
  vehicleMechanicsOf,
  type VehicleMechanics,
  type VehicleModId,
} from './mechanics';

export * from './mechanics';
export * from './shoved';
import { registerShoved } from './shoved';

/** One vehicle someone owns, saved in their flags.vehicles. */
export interface OwnedVehicle {
  uid: string;
  kind: string;
  /** Where it's parked; null = with its owner. */
  at: Id | null;
  /** The exact spot on the street. Without one it stands by the entrance. */
  spot?: { x: number; z: number; yaw: number };
  /** Being ridden right now. */
  riding?: boolean;
  /** Taken while parked; the owner finds out on arrival. */
  stolen?: boolean;
  /** Not to be driven until somebody has mended it: what happened to it, and what that costs. */
  broken?: { by: string; worth: number };
  /** Component wear, fuel/battery, and odometer. */
  mechanics?: VehicleMechanics;
  /** Installed performance/utility upgrades. */
  mods?: VehicleModId[];
  /** Custom hex body paint. */
  paint?: string;
  /** Optional custom player name. */
  customName?: string;
}

export const LICENCE_FLAG = 'drivingLicence';
const TIPSY = 'tipsy';

export function vehiclesOf(game: Game, who: Id): OwnedVehicle[] {
  return (game.char(who).flags.vehicles as unknown as OwnedVehicle[] | undefined) ?? [];
}

export function setVehicles(game: Game, who: Id, list: OwnedVehicle[]): void {
  game.setFlag(who, 'vehicles', list as never);
}

export function vehicleDefs(game: Game) {
  return game.content.customRegistry<VehicleDef>('vehicles')!;
}

/** The vehicle for a mode that is usable from where `who` is standing, or why not. */
export function vehicleFor(
  game: Game,
  who: Id,
  mode: string,
  here = game.char(who).location,
): { vehicle: OwnedVehicle; def: VehicleDef } | string | null {
  const defs = vehicleDefs(game);
  const mine = vehiclesOf(game, who).filter((v) => defs.get(v.kind)?.mode === mode);
  if (mine.length === 0) return null;
  const near = (v: OwnedVehicle) => v.at === null || v.at === here;
  const usable = mine.find((v) => v.riding) ?? mine.find((v) => near(v) && !v.broken);
  const wreck = !usable && mine.find(near);
  if (wreck) return wreckSays(game, wreck);
  if (usable) return { vehicle: usable, def: defs.get(usable.kind)! };
  const elsewhere = mine[0]!;
  return `Your ${defs.get(elsewhere.kind)!.label.toLowerCase()} is at ${game.world.places[elsewhere.at!]?.name ?? 'somewhere else'}.`;
}

const calledOf = (game: Game, v: OwnedVehicle): string => vehicleDefs(game).get(v.kind)?.label.toLowerCase() ?? 'vehicle';
/** Why a broken one goes nowhere. */
export const wreckSays = (game: Game, v: OwnedVehicle): string => `Your ${calledOf(game, v)} is not going anywhere until it has been mended.`;
/** Something has come down on a parked vehicle; `share` is how much of its price mending it takes. */
export function breakVehicle(game: Game, who: Id, uid: string, by: string, share = 0.35): void {
  updateVehicle(game, who, uid, (v) => {
    const worth = Math.max(5, Math.round(((vehicleDefs(game).get(v.kind)?.price ?? 100) * share) / 5) * 5);
    return { ...v, broken: { by, worth: Math.max(worth, v.broken?.worth ?? 0) } };
  });
}

export function updateVehicle(game: Game, who: Id, uid: string, change: (v: OwnedVehicle) => OwnedVehicle): void {
  setVehicles(
    game,
    who,
    vehiclesOf(game, who).map((v) => (v.uid === uid ? change(v) : v)),
  );
}

/** Get on a vehicle that is within reach. */
export function takeVehicle(game: Game, who: Id, uid: string): void {
  updateVehicle(game, who, uid, ({ spot: _left, ...v }) => ({ ...v, riding: true, at: v.at === null ? null : game.char(who).location }));
}

/** Get off and leave it exactly here, outside `at` (carried ones stay with you). */
export function parkVehicle(game: Game, who: Id, spot: { x: number; z: number; yaw: number }, at: Id = game.char(who).location): void {
  const v = vehiclesOf(game, who).find((x) => x.riding);
  if (!v) return;
  updateVehicle(game, who, v.uid, ({ riding: _done, ...rest }) => (rest.at === null ? rest : { ...rest, at, spot }));
}

/** What stops `who` from riding, wherever the vehicle is: true when nothing does. */
export function rideCheck(game: Game, who: Id, mode: string): true | string {
  if (isBoat(mode)) return boatCheck(game, who, mode);
  if (isAircraft(mode)) return pilotCheck(game, who);
  if (mode === 'car') {
    if (!game.char(who).flags[LICENCE_FLAG]) return "You don't have a driving licence.";
    if (game.hasCondition(who, TIPSY)) return "You've been drinking. Leave the car.";
    if (mechanicsModeOf(game) !== 'off') {
      const car = vehiclesOf(game, who).find((v) => vehicleDefs(game).get(v.kind)?.mode === 'car' && !v.stolen && !v.broken);
      if (car?.mechanics) {
        if (car.mechanics.fuel <= 0) return 'Out of fuel — refuel with a fuel drum or at a workshop.';
        if (car.mechanics.engine <= 5) return 'Engine seized — service it with machine parts or at a workshop.';
      }
    }
    return true;
  }
  if (game.hasCondition(who, TIPSY)) return 'Not after drinks.';
  const energy = game.stat(who, 'need.energy');
  if (mode === 'bike' && energy < 15) return "You're too exhausted to pedal right now.";
  if (mode === 'ebike' && energy < 8) return "You're too exhausted to ride right now.";
  if (mode === 'skate' && energy < 15) return "You're too tired to balance on the board.";
  return true;
}

/** After a trip: the vehicle used from `from` is now parked at `to` (carried ones stay with you). */
function ride(game: Game, who: Id, mode: string, from: Place, to: Place, km = 0): void {
  const found = vehicleFor(game, who, mode, from.id);
  if (!found || typeof found === 'string') return;
  if (km > 0) applyTripWear(game, who, found.vehicle.uid, km);
  if (!found.def.parks) return;
  // Ridden to the door in person: it stands right there. After a trip from the menu it's simply by the entrance.
  const pos = who === game.world.playerId ? worldPositionOf(game.world) : null;
  const spot = pos?.room === null ? { x: pos.x, z: pos.z, yaw: pos.yaw } : undefined;
  updateVehicle(game, who, found.vehicle.uid, ({ spot: _left, riding: _done, ...v }) => ({ ...v, at: to.id, ...(spot ? { spot } : {}) }));
}

export function ownedMode(mode: string, extra?: (game: Game, who: Id, km: number) => boolean | string) {
  return (game: Game, who: Id, _from: Place, _to: Place, km: number): boolean | string => {
    const found = vehicleFor(game, who, mode);
    if (found === null) return false;
    if (typeof found === 'string') return found;
    return extra ? extra(game, who, km) : true;
  };
}

const raining = (game: Game) => (weatherOver(game.world) as { id?: string } | undefined)?.id === 'rain';
const parkingFee = (to: Place) => (to.tags.includes('paid-parking') ? 2.5 : 0);

export const transport: ModDefinition = {
  id: 'transport',
  name: 'Getting Around',
  version: '0.1.1',
  description: 'Bikes, skateboards, rental e-scooters, cars, taxis, boats and aircraft. Bikes, cars, boats and aircraft stay where you leave them.',
  requires: { 'core-life': '^0.3.2' },
  migrations: [
    {
      to: '0.1.1',
      describe: 'the town is laid out larger; vehicles parked on the street moved with it',
      run(world) {
        for (const c of Object.values(world.characters))
          for (const v of (c.flags?.vehicles as unknown as OwnedVehicle[] | undefined) ?? [])
            if (v.spot) v.spot = { ...v.spot, x: v.spot.x * TOWN_GROWTH, z: v.spot.z * TOWN_GROWTH };
      },
    },
  ],
  setup(api) {
    registerShoved(api);
    api.worldOption({
      id: 'transport.mechanics',
      anytime: true,
      label: 'Vehicle wear & fuel',
      type: 'select',
      default: 'gentle',
      description: 'Gentle: gradual wear & fuel drain with early warnings. Realistic: faster wear. Off: unlimited fuel and no wear.',
      options: [
        { value: 'gentle', label: 'Gentle (balanced)' },
        { value: 'realistic', label: 'Realistic (faster wear)' },
        { value: 'off', label: 'Off (no wear/fuel)' },
      ],
    });
    api.stat({
      id: 'skill.mechanics',
      label: 'Mechanics',
      kind: 'skill',
      skill: { category: 'Transport' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });
    const vehicles = api.defineRegistry<VehicleDef>('vehicles');
    for (const bp of VEHICLE_BLUEPRINTS) vehicles.add(bp);
    const modes = api.registry<TravelMode>('travel-modes');

    api.panel({
      id: 'transport.rides',
      slot: SLOTS.me,
      order: 40,
      render(game, ctx) {
        const me = game.char(ctx.viewer);
        // A stolen bike still shows as parked: you don't know yet.
        const items = vehiclesOf(game, me.id).map((v) => {
          const def = vehicles.get(v.kind);
          const loc = v.at === null ? 'with you' : v.at === me.location ? 'here' : `at ${game.world.places[v.at]?.name ?? '?'}`;
          const m = v.mechanics ? vehicleMechanicsOf(v) : null;
          const extra: string[] = [];
          if (m) {
            extra.push(`${vehicleHealthPct(v)}% cond`);
            if (def?.mode === 'car') extra.push(`${Math.round(m.fuel)}% fuel`);
            if (m.odometerKm > 0) extra.push(`${m.odometerKm} km`);
          }
          if (v.mods?.length) extra.push(`${v.mods.length} mod${v.mods.length === 1 ? '' : 's'}`);
          return {
            text: v.customName ?? def?.label ?? v.kind,
            note: [loc, ...extra].join(' · '),
          };
        });
        const blocks: Panel['blocks'] = items.length ? [{ type: 'list', items }] : [{ type: 'text', text: 'On foot for now.', tone: 'muted' }];
        blocks.push({ type: 'text', text: me.flags[LICENCE_FLAG] ? 'You have a driving licence.' : 'No driving licence yet.', tone: 'muted' });
        return { title: 'Getting around', blocks };
      },
    });

    api.stat({
      id: 'skill.skating',
      label: 'Skating',
      kind: 'skill',
      skill: { category: 'Movement', scale: 'specialist', parent: 'skill.fitness' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });
    api.stat({
      id: 'skill.driving',
      label: 'Driving',
      kind: 'skill',
      skill: { category: 'Transport' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });
    api.condition({ id: 'scraped', label: 'Scraped', description: 'Grazed palms and a bruised ego.', tone: 'bad', mood: -4 });

    vehicles.add({
      id: 'draisine',
      label: 'Wooden Draisine (1817 Velocipede)',
      mode: 'bike',
      price: 95,
      soldAt: 'bikes',
      parks: true,
      speedKmh: 13,
      resaleRatio: 0.55,
      eras: ['industrial', 'steampunk'],
      description: 'An early pedal-less wooden running machine steered by a brass bar and iron-rimmed wheels.',
    });
    vehicles.add({
      id: 'bike',
      label: 'Bike',
      mode: 'bike',
      price: 140,
      soldAt: 'bikes',
      parks: true,
      speedKmh: 16,
      resaleRatio: 0.6,
      eras: ['steampunk', 'vintage', 'modern', 'solarpunk'],
      cargo: { capacity: 4, maxSize: 'medium' },
      description: 'A sturdy bicycle with a rear rack basket, lock, and bell.',
    });
    vehicles.add({
      id: 'ebike',
      label: 'City E-Bike',
      mode: 'ebike',
      price: 540,
      soldAt: 'bikes',
      parks: true,
      speedKmh: 25,
      impressionBonus: 0.03,
      resaleRatio: 0.65,
      eras: ['modern', 'solarpunk', 'scifi'],
      cargo: { capacity: 4, maxSize: 'medium' },
      description: 'Pedal-assist electric bike with rear pannier rack — flattens hills and cuts commute fatigue.',
    });
    vehicles.add({
      id: 'cargo-ebike',
      label: 'Solar Cargo E-Bike',
      mode: 'ebike',
      price: 680,
      soldAt: 'bikes',
      parks: true,
      speedKmh: 26,
      impressionBonus: 0.04,
      resaleRatio: 0.7,
      eras: ['solarpunk', 'modern'],
      cargo: { capacity: 12, maxSize: 'large' },
      description: 'Long-tail timber-and-alloy cargo e-bike topped with a trickle-charge solar canopy.',
    });
    vehicles.add({
      id: 'skateboard',
      label: 'Skateboard',
      mode: 'skate',
      price: 60,
      soldAt: 'bikes',
      parks: false,
      speedKmh: 12,
      resaleRatio: 0.55,
      eras: ['vintage', 'modern', 'solarpunk'],
      description: 'A cruiser board. Fits under a café table.',
    });
    vehicles.add({
      id: 'moped',
      label: 'City Moped',
      mode: 'car',
      price: 950,
      soldAt: 'bikes',
      parks: true,
      needsLicence: true,
      speedKmh: 42,
      costPerKm: 0.07,
      resaleRatio: 0.65,
      eras: ['vintage', 'modern'],
      cargo: { capacity: 3, maxSize: 'medium' },
      description: 'Zippy 50cc scooter with under-seat storage. Cheap on fuel and easy to park anywhere.',
    });
    vehicles.add({
      id: 'horse-carriage',
      label: 'Horse-Drawn Carriage',
      mode: 'car',
      price: 620,
      soldAt: 'cars',
      parks: true,
      speedKmh: 18,
      rainProtected: true,
      costPerKm: 0.02,
      resaleRatio: 0.6,
      eras: ['medieval', 'industrial', 'steampunk', 'arcane'],
      cargo: { capacity: 14, maxSize: 'bulky' },
      description: 'Enclosed timber-and-iron carriage with spoked wheels and harnessed team.',
    });
    vehicles.add({
      id: 'steam-wagon',
      label: 'Steam Traction Wagon',
      mode: 'car',
      price: 1150,
      soldAt: 'cars',
      parks: true,
      speedKmh: 24,
      rainProtected: true,
      costPerKm: 0.09,
      resaleRatio: 0.62,
      eras: ['industrial', 'steampunk'],
      cargo: { capacity: 20, maxSize: 'bulky' },
      description: 'Coal-fired boiler wagon with brass pressure valves and heavy spoked iron wheels.',
    });
    vehicles.add({
      id: 'vintage-sedan',
      label: 'Period Sedan',
      mode: 'car',
      price: 1950,
      soldAt: 'cars',
      parks: true,
      needsLicence: true,
      speedKmh: 46,
      rainProtected: true,
      costPerKm: 0.16,
      impressionBonus: 0.05,
      resaleRatio: 0.68,
      eras: ['vintage'],
      cargo: { capacity: 14, maxSize: 'bulky' },
      description: 'Steel-fendered touring sedan with chrome bumpers and bench seating.',
    });
    vehicles.add({
      id: 'solar-pod',
      label: 'Solar Micro-EV Pod',
      mode: 'car',
      price: 2250,
      soldAt: 'cars',
      parks: true,
      speedKmh: 48,
      rainProtected: true,
      costPerKm: 0.01,
      impressionBonus: 0.08,
      resaleRatio: 0.72,
      eras: ['solarpunk', 'scifi'],
      cargo: { capacity: 12, maxSize: 'large' },
      description: 'Whisper-quiet two-seat electric pod with an integrated photovoltaic glass canopy.',
    });
    vehicles.add({
      id: 'car',
      label: 'Car',
      mode: 'car',
      price: 2600,
      soldAt: 'cars',
      parks: true,
      needsLicence: true,
      speedKmh: 52,
      rainProtected: true,
      costPerKm: 0.15,
      resaleRatio: 0.65,
      eras: ['vintage', 'modern'],
      cargo: { capacity: 14, maxSize: 'bulky' },
      description: 'A used hatchback with a roomy boot, 140,000 km, one previous owner who smoked.',
    });
    vehicles.add({
      id: 'hatchback',
      label: 'Vintage Hatchback',
      mode: 'car',
      price: 4200,
      soldAt: 'cars',
      parks: true,
      needsLicence: true,
      speedKmh: 58,
      rainProtected: true,
      costPerKm: 0.14,
      impressionBonus: 0.06,
      resaleRatio: 0.7,
      eras: ['vintage', 'modern'],
      cargo: { capacity: 18, maxSize: 'bulky' },
      description: 'Clean, well-kept hatchback with heated seats and fold-flat trunk for furniture & big hauls.',
    });

    modes.add({
      id: 'bike',
      label: 'Bike',
      verb: 'Cycle',
      order: 10,
      exposed: true,
      minutes: (km) => round5(km * 4 + 3),
      available: ownedMode('bike', (game, who) => (game.hasCondition(who, TIPSY) ? false : rideCheck(game, who, 'bike'))),
      energyCost: (game, who, m) => Math.round((travelEnergyRate(game, who, 12, true) * m) / 60),
      tick: (game, who, m) =>
        game.addStats(who, {
          'skill.fitness': (1.2 * m) / 60,
          'need.energy': (-travelEnergyRate(game, who, 12, true) * m) / 60,
          'need.fun': (2 * m) / 60,
        }),
      arrive: (game, who, from, to, km) => ride(game, who, 'bike', from, to, km),
    });

    modes.add({
      id: 'ebike',
      label: 'E-Bike',
      verb: 'Ride e-bike',
      order: 12,
      exposed: true,
      minutes: (km) => round5(km * 2.8 + 2),
      available: ownedMode('ebike', (game, who) =>
        !knowsTrack(game, 'transport', 'connected') ? false : game.hasCondition(who, TIPSY) ? false : rideCheck(game, who, 'ebike'),
      ),
      energyCost: (game, who, m) => Math.round((travelEnergyRate(game, who, 3.5, true) * m) / 60),
      tick: (game, who, m) =>
        game.addStats(who, {
          'skill.fitness': (0.3 * m) / 60,
          'need.energy': (-travelEnergyRate(game, who, 3.5, true) * m) / 60,
          'need.fun': (2.5 * m) / 60,
        }),
      arrive: (game, who, from, to, km) => ride(game, who, 'ebike', from, to, km),
    });

    modes.add({
      id: 'skate',
      label: 'Skate',
      order: 20,
      exposed: true,
      minutes: (km) => round5(km * 5.5 + 2),
      available: ownedMode('skate', (game, who, km) => (km > 4 ? false : rideCheck(game, who, 'skate'))),
      energyCost: (game, who, m) => Math.round((travelEnergyRate(game, who, 10, true) * m) / 60),
      tick: (game, who, m) =>
        game.addStats(who, {
          'need.fun': (8 * m) / 60,
          'skill.skating': (Math.max(0.6, 3 - game.stat(who, 'skill.skating') / 35) * m) / 60,
          'need.energy': (-travelEnergyRate(game, who, 10, true) * m) / 60,
        }),
      arrive(game, who) {
        const skill = game.stat(who, 'skill.skating');
        const risk = Math.max(0.02, 0.22 - skill / 300) + (raining(game) ? 0.15 : 0);
        if (game.rng.chance(risk)) {
          game.addStats(who, { 'need.hygiene': -8, 'need.fun': -6, 'skill.skating': 1 });
          game.addCondition(who, 'scraped', 8);
          game.narrate(
            game.rng.pick([
              'Your wheel catches a crack in the pavement and you go down hard. Scraped palms, bruised pride.',
              'A pebble stops the board dead. You do not stop. Someone across the street winces for you.',
            ]),
            'bad',
          );
        }
      },
    });

    // Rental e-scooters: unlock with the app wherever you are, pay by the minute (only once connected-era transport exists).
    modes.add({
      id: 'scooter',
      label: 'E-scooter',
      verb: 'Scoot',
      order: 30,
      exposed: true,
      minutes: (km) => round5(km * 3.3 + 4),
      cost: (_g, _w, _km, minutes) => 1 + 0.22 * minutes,
      available(game, who, _from, _to, km) {
        if (!knowsTrack(game, 'transport', 'connected')) return false;
        if (km < 0.5) return false;
        if (game.hasCondition(who, TIPSY)) return 'The app makes you confirm you haven’t been drinking. You have.';
        const m = minuteOfDay(game.world.time);
        if (m >= hm(1) && m < hm(5)) return 'Scooters are locked overnight.';
        return true;
      },
    });

    modes.add({
      id: 'train',
      label: 'Train',
      verb: 'Take the train',
      order: 45,
      exposed: false,
      minutes: (km) => round5(km * 1.9 + 5),
      cost: (_g, _w, km) => Math.max(2, Math.round(1.5 + 0.65 * km)),
      available: (game, _w, _f, _t, km) =>
        km >= 0.4 && ['industrial', 'steampunk', 'vintage', 'modern', 'solarpunk', 'arcane'].includes(transportEraOf(game)),
    });

    modes.add({
      id: 'car',
      label: 'Car',
      verb: 'Drive',
      order: 50,
      minutes: (km) => round5(km * 2.2 + 6),
      cost: (_g, _w, km) => 0.14 * km,
      available: ownedMode('car', (game, who) => rideCheck(game, who, 'car')),
      energyCost: (_game, _who, m) => Math.round((1 * m) / 60),
      tick: (game, who, m) => game.addStats(who, { 'skill.driving': (0.8 * m) / 60, 'need.energy': (-1 * m) / 60 }),
      arrive(game, who, from, to, km) {
        ride(game, who, 'car', from, to, km);
        const fee = parkingFee(to);
        if (fee) {
          pay(game, who, -fee, { with: `Parking, ${to.name}`, category: 'transport' });
          game.narrate(`You circle the block twice and pay ${money(fee)} for parking.`, 'info');
        }
      },
    });

    modes.add({
      id: 'taxi',
      label: 'Taxi',
      order: 60,
      minutes: (km) => round5(km * 2.2 + 8),
      cost: (_g, _w, km) => 3.6 + 1.9 * km,
      available: (game, _w, _f, _t, km) => knowsTrack(game, 'transport', 'electric') && km >= 0.5,
    });

    vehicles.add({
      id: 'rowing-boat',
      label: 'Rowing boat',
      mode: 'rowboat',
      price: 320,
      soldAt: 'boats',
      parks: true,
      afloat: true,
      speedKmh: 6,
      resaleRatio: 0.6,
      cargo: { capacity: 8, maxSize: 'large' },
      description: 'Clinker-built, freshly tarred, with a pair of oars and a tin for bailing.',
    });
    vehicles.add({
      id: 'dinghy',
      label: 'Sailing dinghy',
      mode: 'sail',
      price: 1450,
      soldAt: 'boats',
      parks: true,
      afloat: true,
      speedKmh: 14,
      resaleRatio: 0.65,
      cargo: { capacity: 6, maxSize: 'large' },
      description: 'One mast, one sail, and room for a picnic. The wind does the work.',
    });

    vehicles.add({
      id: 'cabin-boat',
      label: 'Cabin boat',
      mode: 'launch',
      price: 11800,
      soldAt: 'boats',
      parks: true,
      afloat: true,
      speedKmh: 30,
      resaleRatio: 0.7,
      cargo: { capacity: 30, maxSize: 'large' },
      description: 'A small cabin, a big engine, and a deck you can walk all the way round while she goes.',
    });

    const hours = { stat: PILOTING, level: 8, reason: 'They want to see more hours in your logbook first. Hire one, or take lessons.' };
    vehicles.add({
      id: 'light-plane',
      label: 'Light plane',
      mode: 'plane',
      price: 28500,
      soldAt: 'aircraft',
      parks: true,
      needsSkill: hours,
      speedKmh: 180,
      rainProtected: true,
      resaleRatio: 0.75,
      cargo: { capacity: 24, maxSize: 'large' },
      description: 'One propeller, low wings, eight seats and an aisle to walk down while she flies herself.',
    });
    vehicles.add({
      id: 'helicopter',
      label: 'Helicopter',
      mode: 'helicopter',
      price: 46000,
      soldAt: 'aircraft',
      parks: true,
      needsSkill: hours,
      speedKmh: 200,
      rainProtected: true,
      resaleRatio: 0.75,
      cargo: { capacity: 14, maxSize: 'large' },
      description: 'Lifts straight up, stands still in the air, and comes down anywhere flat.',
    });

    // Buying: places tagged vehicles:<cat> sell vehicles whose soldAt is <cat>.
    api.action({
      id: 'transport.buy',
      label: 'Buy a vehicle',
      category: 'Shop',
      visible: (ctx) => ctx.place.tags.some((t) => t.startsWith('vehicles:')),
      variants(ctx) {
        const cats = ctx.place.tags.filter((t) => t.startsWith('vehicles:')).map((t) => t.slice(9));
        return vehicles
          .all()
          .filter((v) => cats.includes(v.soldAt) && vehicleAllowedInEra(ctx.game, v))
          .map((v) => ({ key: v.id, label: `Buy a ${v.label.toLowerCase()} (${money(v.price)})`, description: v.description }));
      },
      available(ctx) {
        const g = ctx.game;
        const def = vehicles.require(ctx.variant!.key);
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (vehiclesOf(g, ctx.actor.id).some((v) => v.kind === def.id)) return 'You already have one.';
        if (def.needsLicence && !ctx.actor.flags[LICENCE_FLAG]) return 'You need a driving licence first.';
        if (def.needsSkill && g.stat(ctx.actor.id, def.needsSkill.stat) < def.needsSkill.level) return def.needsSkill.reason;
        if (g.stat(ctx.actor.id, MONEY) < def.price) return "You can't afford it.";
        return true;
      },
      minutes: (ctx) => (vehicles.get(ctx.variant?.key ?? '')?.needsLicence ? 60 : 20),
      perform(ctx) {
        const g = ctx.game;
        const def = vehicles.require(ctx.variant!.key);
        pay(g, ctx.actor.id, -def.price, { with: ctx.place.name, category: 'transport', note: def.label });
        const uid = `${def.id}-${g.world.time}`;
        setVehicles(g, ctx.actor.id, [...vehiclesOf(g, ctx.actor.id), { uid, kind: def.id, at: def.parks ? ctx.place.id : null }]);
        g.narrate(
          def.parks
            ? `You buy the ${def.label.toLowerCase()}. It's ${def.afloat ? 'tied up by the shore' : 'waiting outside'}.`
            : `You buy the ${def.label.toLowerCase()} and tuck it under your arm.`,
          'good',
        );
        g.remember(ctx.actor.id, [], `Bought a ${def.label.toLowerCase()} for ${money(def.price)}.`, {
          kind: 'purchase',
          salience: def.price > 1000 ? 6 : 4,
        });
      },
    });

    api.action({
      id: 'transport.mend',
      label: 'Have a vehicle mended',
      category: 'Damage',
      visible: (ctx) => !!ctx.actor.isPlayer && vehiclesOf(ctx.game, ctx.actor.id).some((v) => v.broken && !v.stolen),
      variants: (ctx) =>
        vehiclesOf(ctx.game, ctx.actor.id)
          .filter((v) => v.broken && !v.stolen)
          .map((v) => ({
            key: v.uid,
            label: `Have your ${calledOf(ctx.game, v)} mended (${money(v.broken!.worth)})`,
            description: `${v.broken!.by} came down on it.`,
          })),
      available(ctx) {
        const v = vehiclesOf(ctx.game, ctx.actor.id).find((x) => x.uid === ctx.variant?.key);
        return !v?.broken || ctx.game.stat(ctx.actor.id, MONEY) >= v.broken.worth || "You can't afford it yet.";
      },
      minutes: 60,
      perform(ctx) {
        const v = vehiclesOf(ctx.game, ctx.actor.id).find((x) => x.uid === ctx.variant?.key);
        if (!v?.broken) return;
        pay(ctx.game, ctx.actor.id, -v.broken.worth, { with: 'Repairs', category: 'transport', note: calledOf(ctx.game, v) });
        updateVehicle(ctx.game, ctx.actor.id, v.uid, ({ broken: _mended, ...rest }) => rest);
        ctx.game.narrate(`Somebody comes out to your ${calledOf(ctx.game, v)} with a hammer and a great deal of patience. It runs again.`, 'good');
      },
    });

    api.action({
      id: 'transport.sell',
      label: 'Sell a vehicle',
      category: 'Shop',
      listed: false,
      visible: (ctx) => !!ctx.actor.isPlayer && vehiclesOf(ctx.game, ctx.actor.id).some((v) => !v.stolen),
      variants(ctx) {
        return vehiclesOf(ctx.game, ctx.actor.id)
          .filter((v) => !v.stolen)
          .map((v) => {
            const def = vehicles.get(v.kind);
            const refund = Math.round((def?.price ?? 0) * (def?.resaleRatio ?? 0.6));
            return { key: v.uid, label: `Sell ${def?.label ?? v.kind} (+${money(refund)})` };
          });
      },
      available(ctx) {
        const v = vehiclesOf(ctx.game, ctx.actor.id).find((x) => x.uid === ctx.variant!.key && !x.stolen);
        if (!v) return "You don't own that vehicle.";
        if (v.broken) return 'Nobody will buy it in that state.';
        if (v.at !== null && v.at !== ctx.place.id && !ctx.place.tags.some((t) => t.startsWith('vehicles:'))) {
          return `Pick it up at ${ctx.game.world.places[v.at]?.name ?? 'where you parked it'} or visit a dealer.`;
        }
        return true;
      },
      minutes: 15,
      perform(ctx) {
        const list = vehiclesOf(ctx.game, ctx.actor.id);
        const v = list.find((x) => x.uid === ctx.variant!.key);
        if (!v) return;
        const def = vehicles.get(v.kind);
        const refund = Math.round((def?.price ?? 0) * (def?.resaleRatio ?? 0.6));
        setVehicles(
          ctx.game,
          ctx.actor.id,
          list.filter((x) => x.uid !== v.uid),
        );
        if (refund > 0) pay(ctx.game, ctx.actor.id, refund, { with: ctx.place.name, category: 'sales', note: `Sold ${def?.label ?? v.kind}` });
        ctx.game.narrate(`You sell your ${(def?.label ?? v.kind).toLowerCase()} for ${money(refund)}.`, 'info');
      },
    });

    const atWorkshop = (ctx: ActionCtx) =>
      ctx.place.tags.some((t) => t.startsWith('vehicles:') || ['workshop', 'smithy', 'factory', 'warehouse', 'driving-school'].includes(t)) ||
      (worldPositionOf(ctx.game.world, ctx.actor.id)?.beside ?? []).some((b) => b.startsWith('workshop:'));
    registerActionCategory(api, {
      id: 'Transport',
      group: 'living',
      order: 127,
      description: 'Servicing, refuelling and upgrading vehicles',
    });
    api.action({
      id: 'transport.service',
      label: 'Service & repair vehicle',
      category: 'Transport',
      minutes: 45,
      visible: (ctx) => !!ctx.actor.isPlayer && vehiclesOf(ctx.game, ctx.actor.id).some((v) => !v.stolen),
      variants: (ctx) =>
        vehiclesOf(ctx.game, ctx.actor.id)
          .filter((v) => !v.stolen)
          .map((v) => ({
            key: v.uid,
            label: `Service ${v.customName ?? calledOf(ctx.game, v)} (${vehicleHealthPct(v)}% cond)`,
            description: 'Restore engine, chassis, brakes & tires. Carried machine parts discount the cost.',
          })),
      perform(ctx) {
        const res = serviceVehicle(ctx.game, ctx.actor.id, ctx.variant!.key, true);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not service vehicle.', 'warn');
      },
    });
    api.action({
      id: 'transport.refuel',
      label: 'Refuel / recharge vehicle',
      category: 'Transport',
      minutes: 10,
      visible: (ctx) => !!ctx.actor.isPlayer && vehiclesOf(ctx.game, ctx.actor.id).some((v) => !v.stolen),
      variants: (ctx) =>
        vehiclesOf(ctx.game, ctx.actor.id)
          .filter((v) => !v.stolen)
          .map((v) => ({
            key: v.uid,
            label: `Refuel ${v.customName ?? calledOf(ctx.game, v)}`,
            description: 'Uses a carried fuel drum / aether flask if present, or pays pump rates.',
          })),
      perform(ctx) {
        const res = refuelVehicle(ctx.game, ctx.actor.id, ctx.variant!.key);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not refuel vehicle.', 'warn');
      },
    });
    api.action({
      id: 'transport.upgrade',
      label: 'Modify / upgrade vehicle',
      category: 'Transport',
      minutes: 60,
      visible: (ctx) => !!ctx.actor.isPlayer && vehiclesOf(ctx.game, ctx.actor.id).some((v) => !v.stolen) && atWorkshop(ctx),
      variants: (ctx) =>
        vehiclesOf(ctx.game, ctx.actor.id)
          .filter((v) => !v.stolen)
          .flatMap((v) =>
            VEHICLE_MODS.filter((m) => !v.mods?.includes(m.id)).map((m) => ({
              key: `${v.uid}~${m.id}`,
              label: `${m.label} → ${v.customName ?? calledOf(ctx.game, v)}`,
              description: `${m.description} (${money(m.cash)}, half with parts)`,
            })),
          ),
      perform(ctx) {
        const [uid, modId] = (ctx.variant?.key ?? '').split('~');
        if (!uid || !modId) return;
        const res = installVehicleMod(ctx.game, ctx.actor.id, uid, modId as VehicleModId);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not install upgrade.', 'warn');
      },
    });
    api.action({
      id: 'transport.paint',
      label: 'Repaint vehicle',
      category: 'Transport',
      minutes: 30,
      visible: (ctx) => !!ctx.actor.isPlayer && vehiclesOf(ctx.game, ctx.actor.id).some((v) => !v.stolen) && atWorkshop(ctx),
      variants: (ctx) =>
        vehiclesOf(ctx.game, ctx.actor.id)
          .filter((v) => !v.stolen)
          .flatMap((v) =>
            VEHICLE_PAINTS.map((p) => ({
              key: `${v.uid}~${p.id}`,
              label: `${p.label} → ${v.customName ?? calledOf(ctx.game, v)} (${money(p.price)})`,
            })),
          ),
      perform(ctx) {
        const [uid, paintId] = (ctx.variant?.key ?? '').split('~');
        if (!uid || !paintId) return;
        const res = paintVehicle(ctx.game, ctx.actor.id, uid, paintId);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not repaint vehicle.', 'warn');
      },
    });
    api.action({
      id: 'transport.manufacture',
      label: 'Build custom vehicle',
      category: 'Transport',
      minutes: 120,
      visible: (ctx) => !!ctx.actor.isPlayer,
      variants: () =>
        VEHICLE_BLUEPRINTS.map((bp) => ({
          key: bp.id,
          label: `Build ${bp.label} (${bp.era})`,
          description: `${bp.description} Parts: ${Object.entries(bp.parts)
            .map(([id, n]) => `${n}× ${id.replace('-', ' ')}`)
            .join(', ')}.`,
        })),
      perform(ctx) {
        const res = manufactureVehicle(ctx.game, ctx.actor.id, ctx.variant!.key);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not build vehicle.', 'warn');
      },
    });

    // Bikes left overnight on a public street can disappear. You find out when you come back for it.
    api.system({
      id: 'transport.bike-theft',
      every: 1440,
      offset: hm(3),
      run(game) {
        for (const c of Object.values(game.world.characters)) {
          const list = vehiclesOf(game, c.id);
          if (!list.length) continue;
          let changed = false;
          const next = list.map((v) => {
            const place = v.at ? game.world.places[v.at] : null;
            if (v.stolen || v.kind !== 'bike' || !place || owns(place, c.id) || !place.public) return v;
            if (!game.rng.chance(place.tags.includes('secure-parking') ? 0.01 : 0.07)) return v;
            changed = true;
            return { ...v, stolen: true };
          });
          if (changed) setVehicles(game, c.id, next);
        }
      },
    });

    api.on('move', (ev, game) => {
      const { who, to } = ev.data as { who: Id; to: Id };
      // Whatever they rode to the door is left standing there. A ride's own `arrive` then brings it along.
      const pos = game.world.flags.worldPosition as unknown as { x: number; z: number; yaw: number; ride?: string } | undefined;
      if (vehiclesOf(game, who).some((v) => v.riding)) {
        const spot = who === game.world.playerId && pos?.ride ? { x: pos.x, z: pos.z, yaw: pos.yaw } : undefined;
        setVehicles(
          game,
          who,
          vehiclesOf(game, who).map(({ riding, ...v }) => (riding && v.at !== null && spot ? { ...v, spot } : v)),
        );
      }
      const gone = vehiclesOf(game, who).filter((v) => v.stolen && v.at === to);
      if (!gone.length) return;
      setVehicles(
        game,
        who,
        vehiclesOf(game, who).filter((v) => !gone.includes(v)),
      );
      if (who === game.world.playerId) {
        game.narrate('Your bike is gone. Just the cut lock lying on the pavement by the rack.', 'bad');
        game.remember(who, [], `My bike was stolen outside ${game.place(to).name}.`, { kind: 'loss', salience: 5 });
      }
    });
  },
};
