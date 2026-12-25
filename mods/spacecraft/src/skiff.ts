// Skiffs: small ships flown by hand. One goes up off a pad like anything else that flies, out of the top of the air, and
// into open space, which is one piece of ground with nothing in it. Which world somebody is near out there is their own
// to know: it is what hangs under them, and where they come down. Views do the flying; here is where it can take them,
// so that somebody who only reads the game gets there and back as well.
import { money, TICK, type ActionCtx, type District, type Game, type Id, type ModApi, type Place, type World } from '@lifesim/engine';
import {
  aloft,
  boatOf,
  COLD_SLEEP,
  GROUNDS,
  groundsOf,
  MONEY,
  pay,
  pilotCheck,
  flyFor,
  say,
  setWorldPosition,
  type Ground,
  type TravelMode,
} from '@lifesim/mod-core-life';
import { flightTime, groundOfPort, LONG, portAt, portsOf, tripsBetween, BLINK, driveOf, type PortDef, type Trip } from './ports';

/** The travel mode of one for hire. */
export const SKIFF = 'hired-skiff';
/** The place, district and ground that all of open space is. Made the first time anybody goes there. */
export const OPEN_SPACE = 'open-space';

/** Where somebody out in a skiff is. */
export interface Space {
  /** The port they would come down at, and the ground it is on. */
  near: Id;
  over: Id;
  /** On a course to another: the same two of that, and when it began and ends. */
  to?: Id;
  toward?: Id;
  start?: number;
  until?: number;
}
const FLAG = 'space';
/** Out in open space, or null for whoever is anywhere else. */
export const spaceOf = (world: World, who: Id): Space | null => {
  const c = world.characters[who];
  return c?.location === OPEN_SPACE ? ((c.flags[FLAG] as unknown as Space | undefined) ?? null) : null;
};
const setSpace = (game: Game, who: Id, space: Space | null) => game.setFlag(who, FLAG, space as never);
const portOf = (game: Game, id: Id | undefined): PortDef | null => portsOf(game).find((p) => p.id === id) ?? null;

const NOTHING: Ground = {
  id: OPEN_SPACE,
  name: 'Open space',
  about: 'Everything that isn’t somewhere else.',
  kit: 'station',
  air: 'none',
  adrift: true,
  sky: { top: '#05060f', low: '#0a0d1e', day: 0 },
};
function makeRoom(game: Game): void {
  const { world } = game;
  // Last, so that no other ground lies anywhere but where it did.
  if (!groundsOf(world)[OPEN_SPACE]) game.emit('flag.set', { key: GROUNDS, value: { ...groundsOf(world), [OPEN_SPACE]: NOTHING } as never });
  if (!world.districts[OPEN_SPACE]) {
    const district: District = {
      id: OPEN_SPACE,
      name: 'Open space',
      ground: OPEN_SPACE,
      x: 0,
      y: 0,
      tile: { cx: 0, cy: 0 },
      layout: 'open-space',
      description: 'A great deal of nothing, and a few things floating in it.',
    };
    game.emit('district.add', { district });
  }
  if (!world.places[OPEN_SPACE]) {
    const place: Place = {
      id: OPEN_SPACE,
      name: 'Open space',
      kind: 'space',
      district: OPEN_SPACE,
      viewpoint: 'exterior',
      tags: [],
      public: false,
      hidden: true,
      description: 'You can’t hear anything out there. You keep noticing.',
    };
    game.emit('place.add', { place });
  }
}

/** Why somebody can't go up out of the air from where they are, or null. */
export const whyNoSpace = (game: Game, who: Id): string | null =>
  portAt(game, game.place(game.char(who).location)) ? null : 'There is nowhere to go up to from here.';

/** Out of the top of the air. Returns why not, or null. */
export function leaveForSpace(game: Game, who: Id): string | null {
  const port = portAt(game, game.place(game.char(who).location));
  const over = port && groundOfPort(game.world, port);
  if (!port || !over) return whyNoSpace(game, who);
  makeRoom(game);
  setSpace(game, who, { near: port.id, over: over.id });
  game.emit('move', { who, to: OPEN_SPACE });
  game.as(who, () =>
    game.narrate(
      over.adrift
        ? `The field lets go of you with a small pop in the ears. ${over.name} is a lit plate, and then a coin, and then one more light.`
        : `The blue goes thin, then dark blue, then there isn’t any. The engines go quiet, because there is nothing out there to be loud in. ${over.name} is underneath you, all of it.`,
      'scene',
    ),
  );
  return null;
}

/** Down out of open space again, to the port they are near. Null for whoever has a course to finish, or isn't out there. */
export function comeDown(game: Game, who: Id): PortDef | null {
  const space = spaceOf(game.world, who);
  const port = space && space.until === undefined ? portOf(game, space.near) : null;
  if (!port) return null;
  setSpace(game, who, null);
  game.emit('move', { who, to: port.stop });
  return port;
}

/** Whether somebody aboard with another has yet to be told where that one has got to. */
export function leftBehind(world: World, who: Id, host: Id): boolean {
  const [mine, theirs] = [spaceOf(world, who), spaceOf(world, host)];
  return JSON.stringify(mine) !== JSON.stringify(theirs);
}
/** Whoever is aboard goes where the one at the controls does. */
export function goAlong(game: Game, who: Id, host: Id): void {
  if (!leftBehind(game.world, who, host)) return;
  const space = spaceOf(game.world, host);
  const to = game.char(host).location;
  setSpace(game, who, space);
  if (game.char(who).location !== to) game.emit('move', { who, to });
}
/** Back on the ground by whatever way there is: nobody is left out there without a ship. */
export function bringBack(game: Game, who: Id): void {
  const space = spaceOf(game.world, who);
  const port = portOf(game, space?.near) ?? portsOf(game)[0];
  setSpace(game, who, null);
  if (boatOf(game, who)) game.setFlag(who, 'boat', null);
  if (port) game.emit('move', { who, to: port.stop });
  setWorldPosition(game, null);
}

/** Minutes until they are there: courses end on a tick of the clock. */
export const spaceLeft = (world: World, who: Id): number => {
  const until = spaceOf(world, who)?.until;
  return until === undefined ? 0 : Math.max(0, Math.ceil(until / TICK) * TICK - world.time);
};

function arrive(game: Game, who: Id, { to, toward }: Space): void {
  const port = portOf(game, to);
  if (!port) return setSpace(game, who, { near: portsOf(game)[0]!.id, over: groundOfPort(game.world, portsOf(game)[0]!)!.id });
  setSpace(game, who, { near: port.id, over: toward! });
  game.as(who, () => {
    game.narrate(`The engines turn you round and push, and go on pushing. Then it’s quiet. ${port.label} fills the window.`, 'scene');
    game.interrupt(`You have arrived at ${port.label}.`);
  });
}

/** Light, with small tanks: half the fuel of a ship you could live on, and nothing you could sleep through. */
const THIRST = 0.5;
const PRACTICE_FEE = 34;

export function registerSkiffs(api: ModApi): void {
  api.registry<TravelMode>('travel-modes').add({
    ...aloft,
    id: SKIFF,
    label: 'Hired skiff',
    cost: (_g, _w, _km, m) => (m > 0 ? 12 + 0.6 * m : 0),
  });
  api.system({
    id: 'spacecraft.skiffs',
    run(game) {
      for (const who of game.players()) {
        const space = spaceOf(game.world, who);
        if (space?.until !== undefined && game.world.time >= space.until) arrive(game, who, space);
      }
    },
  });

  const out = (ctx: ActionCtx) => (ctx.actor.isPlayer ? spaceOf(ctx.world, ctx.actor.id) : null);
  /** Only whoever has the controls; a guest goes where they are taken. */
  const pilot = (ctx: ActionCtx) => !!boatOf(ctx.game, ctx.actor.id);
  const trips = (ctx: ActionCtx): Trip[] => {
    const from = portOf(ctx.game, out(ctx)?.near);
    if (!from) return [];
    const others = portsOf(ctx.game).filter((p) => p.id !== from.id && ctx.world.districts[p.district]);
    return others.flatMap((to) => tripsBetween(ctx.game, from, to, 1, THIRST).slice(0, 1));
  };
  const tooFar = (t: Trip) => (t.minutes >= LONG ? `${flightTime(t.minutes)}: too far for a skiff. That takes a ship with a bed in it.` : null);

  api.action({
    id: 'spacecraft.skiff-course',
    label: 'Set a course',
    category: 'Travel',
    description: 'The skiff flies itself there, and you can walk about in it meanwhile.',
    visible: (ctx) => out(ctx)?.until === undefined && !!out(ctx) && pilot(ctx),
    variants: (ctx) =>
      trips(ctx).map((t) => ({
        key: t.to.id,
        label: `Set a course for ${t.to.label}`,
        description: t.not ?? tooFar(t) ?? `${flightTime(t.minutes)}, ${money(t.fuel)} of fuel.`,
      })),
    available(ctx) {
      const t = trips(ctx).find((x) => x.key === ctx.variant?.key);
      const no = t && (t.not ?? tooFar(t));
      if (no) return no;
      return !t || ctx.game.stat(ctx.actor.id, MONEY) >= t.fuel ? true : 'You can’t pay for the fuel.';
    },
    minutes: 5,
    perform(ctx) {
      const { game, actor } = ctx;
      const [space, t] = [out(ctx), trips(ctx).find((x) => x.key === ctx.variant!.key)];
      if (!space || !t || t.not) return;
      pay(game, actor.id, -t.fuel, { with: 'Hired skiff', category: 'transport', note: 'Fuel' });
      const [start, toward] = [game.world.time, groundOfPort(game.world, t.to)!.id];
      const going = { ...space, to: t.to.id, toward, start, until: start + Math.max(BLINK, t.minutes) };
      if (driveOf(game) === 'lightspeed') {
        game.narrate('You line her up on nothing in particular, and pull the long handle. Every star becomes a line, and then a star.', 'scene');
        return arrive(game, actor.id, going);
      }
      setSpace(game, actor.id, going);
      game.narrate(
        `You turn her until ${t.to.label} sits in the middle of the glass, and let the numbers have her. ${flightTime(t.minutes)}. There is a kettle behind the second seat.`,
        'scene',
      );
    },
  });
  api.action({
    id: 'spacecraft.skiff-wait',
    label: 'Wait until you arrive',
    category: 'Travel',
    primary: true,
    description: 'Watch it get bigger.',
    visible: (ctx) => spaceLeft(ctx.world, ctx.actor.id) > 0 && !ctx.game.hasCondition(ctx.actor.id, COLD_SLEEP),
    minutes: (ctx) => spaceLeft(ctx.world, ctx.actor.id),
    perform: () => undefined,
  });
  api.action({
    id: 'spacecraft.skiff-down',
    label: 'Come down and hand the skiff back',
    category: 'Travel',
    visible: (ctx) => !!out(ctx) && out(ctx)!.until === undefined && pilot(ctx),
    minutes: 15,
    perform(ctx) {
      const port = comeDown(ctx.game, ctx.actor.id);
      if (!port) return;
      ctx.game.setFlag(ctx.actor.id, 'boat', null);
      setWorldPosition(ctx.game, null);
      ctx.game.narrate(`You bring her down at ${port.label}, a little sideways. Somebody with a clipboard walks once round her and nods.`, 'good');
    },
  });
  // Going up without flying it yourself: for the text and story views.
  api.action({
    id: 'spacecraft.skiff-trip',
    label: 'Take a skiff out',
    category: 'Leisure',
    description: 'Up out of the air, once round, and down again. An hour.',
    visible: (ctx) => !!ctx.actor.isPlayer && portAt(ctx.game, ctx.place)?.stop === ctx.place.id,
    available(ctx) {
      const can = pilotCheck(ctx.game, ctx.actor.id);
      if (can !== true) return can;
      return ctx.game.stat(ctx.actor.id, MONEY) < PRACTICE_FEE ? 'You can’t afford to hire one.' : true;
    },
    minutes: 60,
    tick: (ctx, m) => flyFor(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      pay(ctx.game, ctx.actor.id, -PRACTICE_FEE, { with: ctx.place.name, category: 'transport', note: 'Skiff hire' });
      ctx.game.narrate(say(ctx.game, 'spacecraft.skiff-trip', {}, { who: ctx.actor.id, at: ctx.place.id }), 'good');
    },
  });
  api.text('spacecraft.skiff-trip', [
    'You stop the engines and she goes on, exactly as fast as before, forever. You let her, for a bit.',
    'You learn to stop: turn right round, push the way you came, and let go at the moment you would rather not.',
    'There’s a rock out there the size of a house, turning over once every nine minutes. You go round it the other way and it seems to stand still.',
    'Coming down, the windows go orange, then white, then ordinary. Your hands are steady. You check, twice.',
  ]);
}
