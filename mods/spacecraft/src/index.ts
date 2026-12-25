// Ships: homes that go somewhere. A ship is an ordinary place with rooms. Setting a course moves the whole of it, with
// everyone aboard, to another piece of ground, and the time in between is spent living on it. Anyone without a ship
// takes the shuttle. Which ships and ports there are is up to the setting.
import {
  fmtDuration,
  money,
  owns,
  type Character,
  type Game,
  type Id,
  type ModApi,
  type ModDefinition,
  type Place,
  type World,
} from '@lifesim/engine';
import { airSupplyOf, badAirOf, groundAt, groundOfDistrict, groundsOf, joined, MONEY, pay } from '@lifesim/mod-core-life';

/** A place that can cross from one ground to another. Register with `api.registry<ShipDef>('ships')`. */
export interface ShipDef {
  /** The place it is. */
  id: Id;
  /** The district it is in while it is under way. */
  passage: Id;
  /** Tag of the room its course is set from. */
  helm: string;
  /** How fast it is, against an ordinary one. */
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
}
const FLAG = 'voyages';
const HOUR = 60;
/** Fuel, in money, for an hour's flight. */
const FUEL = 6;
const FARE = 9;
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

/** How ships get about: at the speed of a story, or with time to live aboard. */
export type Drive = 'lightspeed' | 'cruise';
export const driveOf = (game: Game): Drive => (game.option('spacecraft.travel') === 'lightspeed' ? 'lightspeed' : 'cruise');
/** Out of the harbour, one long blink, and in again. */
const BLINK = 10;

/** How long it takes from one port to another, in minutes. */
export function flightMinutes(game: Game, from: PortDef, to: PortDef, speed = 1): number {
  if (driveOf(game) === 'lightspeed') return BLINK;
  const at = (p: PortDef) => groundsOf(game.world)[game.world.districts[p.district]?.ground ?? '']?.at ?? { x: 0, y: 0 };
  const [a, b] = [at(from), at(to)];
  return Math.round((LEAST + (Math.hypot(a.x - b.x, a.y - b.y) * HOUR) / speed) / 5) * 5;
}
export const fuelFor = (minutes: number): number => Math.max(8, Math.round((minutes / HOUR) * FUEL));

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
  game.emit('spacecraft.leave', { ship: ship.id, from: from.id, to: to.id, start: now, until: now + minutes });
  game.emit('place.update', { id: ship.id, patch: { district: def.passage } });
}

function land(game: Game, v: Voyage): void {
  const to = portsOf(game).find((p) => p.id === v.to);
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
      description: 'Lightspeed is best where several people share one clock. A cruise is hours of living aboard, which you can wait through.',
      type: 'select',
      default: 'cruise',
      options: [
        { value: 'lightspeed', label: 'Lightspeed: there in minutes' },
        { value: 'cruise', label: 'Cruise: a few hours aboard' },
      ],
    });
    api.defineRegistry<PortDef>('ports');
    api.event<Voyage>({
      id: 'spacecraft.leave',
      reduce(world, d) {
        world.flags[FLAG] = { ...voyages(world), [d.ship]: d } as never;
      },
    });
    api.event<{ ship: Id }>({
      id: 'spacecraft.land',
      reduce(world, d) {
        const { [d.ship]: _done, ...rest } = voyages(world);
        world.flags[FLAG] = rest as never;
      },
    });
    api.system({
      id: 'spacecraft.voyages',
      run(game) {
        for (const v of Object.values(voyages(game.world))) if (game.world.time >= v.until) land(game, v);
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
    api.action({
      id: 'spacecraft.course',
      label: 'Set a course',
      category: 'Travel',
      description: 'The whole ship goes, and you live aboard until it gets there.',
      visible: (ctx) => !!ctx.actor.isPlayer && !!shipsOf(ctx.game)?.get(ctx.place.id),
      variants(ctx) {
        const def = shipsOf(ctx.game)!.get(ctx.place.id)!;
        return others(ctx.game, ctx.place).map(({ from, to }) => {
          const minutes = flightMinutes(ctx.game, from, to, def.speed);
          return {
            key: to.id,
            label: `Set a course for ${to.label}`,
            description: `${fmtDuration(minutes)} in flight, ${money(fuelFor(minutes))} of fuel.`,
          };
        });
      },
      available(ctx) {
        const no = whyNoLaunch(ctx.game, ctx.actor.id, ctx.place);
        if (no) return no;
        const def = shipsOf(ctx.game)!.get(ctx.place.id)!;
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant?.key);
        return !go || ctx.game.stat(ctx.actor.id, MONEY) >= fuelFor(flightMinutes(ctx.game, go.from, go.to, def.speed))
          ? true
          : 'You can’t pay for the fuel.';
      },
      minutes: 10,
      perform(ctx) {
        const g = ctx.game;
        const def = shipsOf(g)!.get(ctx.place.id)!;
        const go = others(g, ctx.place).find((o) => o.to.id === ctx.variant!.key);
        if (!go) return;
        const minutes = flightMinutes(g, go.from, go.to, def.speed);
        pay(g, ctx.actor.id, -fuelFor(minutes), { with: go.from.label, category: 'transport', note: 'Fuel' });
        launch(g, ctx.place, def, go.from, go.to, minutes);
        g.narrate(
          driveOf(g) === 'lightspeed'
            ? `The clamps let go. You wait for a clear stretch of nothing, read the numbers out loud, and pull the long handle. Every star in the window becomes a line. ${go.to.label} next.`
            : `You read the numbers out loud, because it’s bad luck not to. The clamps let go one at a time, and ${go.from.label} drops away under ${ctx.place.name}. ${fmtDuration(minutes)} to ${go.to.label}.`,
          'scene',
        );
        // At lightspeed setting off is most of it: there is no waiting about.
        if (driveOf(g) === 'lightspeed') land(g, voyageOf(g.world, ctx.place.id)!);
        g.remember(ctx.actor.id, [], `Took ${ctx.place.name} out from ${go.from.label}.`, { kind: 'event', salience: 3 });
      },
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
          const minutes = flightMinutes(ctx.game, from, to);
          return {
            key: to.id,
            label: `Take the shuttle to ${to.label}`,
            description: `${fmtDuration(minutes)}, ${money(FARE)}. Your ship stays where it is.`,
          };
        });
      },
      available: (ctx) => (ctx.game.stat(ctx.actor.id, MONEY) >= FARE ? true : 'You can’t afford the fare.'),
      minutes(ctx) {
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant?.key);
        return go ? flightMinutes(ctx.game, go.from, go.to) : 0;
      },
      start: (ctx) => pay(ctx.game, ctx.actor.id, -FARE, { with: 'Shuttle', category: 'transport', note: 'Fare' }),
      perform(ctx) {
        const go = others(ctx.game, ctx.place).find((o) => o.to.id === ctx.variant!.key);
        if (!go) return;
        ctx.game.emit('move', { who: ctx.actor.id, to: go.to.stop });
        ctx.game.narrate(go.to.arriving ?? `The shuttle sets down at ${go.to.label}.`, 'scene');
      },
    });
  },
};
