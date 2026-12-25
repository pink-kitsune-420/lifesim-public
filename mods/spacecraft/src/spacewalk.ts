// Outside, between one place and another: a suit with so much air in it, a line back to the lock, and things to do out
// there. Views draw it and move somebody about in it; how long the air lasts, what is broken and what drifts by are here,
// so that somebody who only reads the game can do all of it too.

import { money, TICK, type ActionCtx, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import {
  airAround,
  airSupplyOf,
  COLD_SLEEP,
  groundAt,
  MONEY,
  pay,
  setWorldPosition,
  whyNoWayOut,
  worldPositionOf,
  type TravelMode,
} from '@lifesim/mod-core-life';

import { spaceOf } from './skiff';

export const SUIT = 'vac-suit';
export const SPACEWALK = 'spacewalk';
/** Minutes of air in a full suit. */
export const TANK = 120;
/** How far the line lets you go from the lock, in metres. */
export const TETHER_M = 30;
const SKILL = 'skill.spacewalking';

/** Something that can be wrong with the outside of a ship. Register more with `api.registry<HullFault>('hull-faults')`. */
export interface HullFault {
  id: string;
  /** What it is: "A pitted plate". */
  label: string;
  /** What is said at the helm when it happens. */
  happens: string;
  /** And outside, when it has been put right. */
  mended: string;
  /** How much more fuel a flight takes for as long as it is there: 0.1 is a tenth. */
  fuel: number;
}
/** One of them on a ship. `spot` says which part of the hull; views know where that is on theirs. */
export interface HullMark {
  id: string;
  fault: string;
  spot: number;
}
/** How many parts of a hull something can go wrong with. */
export const HULL_SPOTS = 6;
/** Nobody flies with more wrong than this: by then it is all one thing. */
const MOST = 3;

const HULLS = 'hulls';
const hulls = (world: World) => (world.flags[HULLS] as unknown as Record<Id, HullMark[]> | undefined) ?? {};
export const hullOf = (world: World, ship: Id): readonly HullMark[] => hulls(world)[ship] ?? [];
export const faultOf = (game: Game, mark: HullMark): HullFault | undefined => game.content.customRegistry<HullFault>('hull-faults')?.get(mark.fault);
/** What a flight costs in fuel with the hull as it is, against a sound one. */
export const hullDrag = (game: Game, ship: Id): number => hullOf(game.world, ship).reduce((n, m) => n + (faultOf(game, m)?.fuel ?? 0), 1);

/** Something adrift that a ship is passing, near enough to go and get. */
export interface Drifter {
  id: string;
  what: 'mail-pod' | 'dead-probe' | 'lost-crate';
  label: string;
  /** Which way it lies from the ship, in radians, and how far: always further than the line reaches. */
  way: number;
  metres: number;
  /** How much higher than the ship. */
  up: number;
}
const DRIFTERS: Record<Drifter['what'], { label: string; found: string; pays: readonly [number, number] }> = {
  'mail-pod': {
    label: 'A mail pod',
    found: 'It’s a mail pod, one side scorched, its light still going. The letters inside are forty years late. The post office pays for every one.',
    pays: [28, 46],
  },
  'dead-probe': {
    label: 'A dead probe',
    found: 'A probe, all folded legs and one blind eye. Whoever sent it wrote “please return” on the bottom, and an address.',
    pays: [36, 60],
  },
  'lost-crate': {
    label: 'A lost crate',
    found: 'A crate off somebody’s deck. Most of it is powdered soup. The rest is worth having.',
    pays: [18, 40],
  },
};
const hashOf = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h ^ (h >>> 13)) >>> 0;
};
const TAKEN = 'driftersTaken';
const taken = (world: World) => (world.flags[TAKEN] as unknown as string[] | undefined) ?? [];
/** What the ship is passing on this flight, if anything is and nobody has been out for it. The same for everyone aboard. */
export function drifterNear(world: World, ship: Id, start: number | undefined): Drifter | null {
  if (start === undefined) return null;
  const seed = hashOf(`${ship}|${start}|adrift`);
  if (seed % 100 >= 60) return null;
  const id = `${ship}@${start}`;
  if (taken(world).includes(id)) return null;
  const whats = Object.keys(DRIFTERS) as Drifter['what'][];
  const what = whats[(seed >>> 8) % whats.length]!;
  return {
    id,
    what,
    label: DRIFTERS[what].label,
    way: (((seed >>> 12) % 360) / 180) * Math.PI,
    metres: TETHER_M + 8 + ((seed >>> 4) % 12),
    up: ((seed >>> 20) % 13) - 4,
  };
}

/** What is turning over near a port, high above it, for whoever goes out in a skiff today. */
export const drifterOver = (world: World, port: Id): Drifter | null => drifterNear(world, `over ${port}`, Math.floor(world.time / 1440) * 1440);

export interface Suited {
  /** What somebody breathes out there: "Vacuum suit". */
  label: string;
  /** Minutes of air left, or null for those who need none. */
  minutes: number | null;
}
const spent = (game: Game, who: Id): number => Number(game.char(who).flags.suitAir ?? 0);
/** What `who` has to breathe with in open space, or null when they have nothing. */
export function suitOf(game: Game, who: Id): Suited | null {
  const by = airSupplyOf(game, who, 'none');
  if (!by) return null;
  const carried = (game.char(who).inventory[by.id] ?? 0) > 0;
  return { label: by.label, minutes: carried ? Math.max(0, TANK - spent(game, who)) : null };
}
/** How hard they can push themselves about, in metres a second every second. */
export const jetOf = (game: Game, who: Id): number => 1.1 + (game.content.stats.has(SKILL) ? Math.min(100, game.stat(who, SKILL)) : 0) * 0.008;

/** Whether somebody is out there now. */
export const isOutThere = (game: Game, who: Id): boolean => airAround(game, who) === 'none';

function practice(game: Game, who: Id, m: number): void {
  if (suitOf(game, who)?.minutes != null) game.setFlag(who, 'suitAir', Math.round(Math.min(TANK, spent(game, who) + m) * 100) / 100);
  game.addStats(who, {
    [SKILL]: (Math.max(0.6, 5 - game.stat(who, SKILL) / 24) * m) / 60,
    'need.fun': (14 * m) / 60,
    'need.energy': (-5 * m) / 60,
  });
  if (m >= 1) game.addCondition(who, 'seen-from-outside', 12);
}

/** Going about out there in person, in the views with a world to move in. Never on a travel menu. */
const mode: TravelMode = {
  id: SPACEWALK,
  label: 'Spacewalk',
  order: 2,
  minutes: (km) => Math.max(5, Math.round((km * 40) / 5) * 5),
  available: () => false,
  tick: practice,
};

const setHull = (game: Game, ship: Id, marks: readonly HullMark[]) => game.emit('spacecraft.hull', { ship, marks: [...marks] });

/** Something the size of a grain of rice, once in a while, for as long as a ship is under way. */
export function weatherHull(game: Game, ship: Id, minutes: number): void {
  const marks = hullOf(game.world, ship);
  if (marks.length >= MOST) return;
  // About one short flight in three, and one or two on a flight of days.
  const expected = 0.35 + minutes / (1440 * 4);
  if (!game.rng.chance(Math.min(0.5, (expected * TICK) / Math.max(TICK, minutes)))) return;
  const faults = game.content.customRegistry<HullFault>('hull-faults')?.all() ?? [];
  const free = Array.from({ length: HULL_SPOTS }, (_, i) => i).filter((i) => !marks.some((m) => m.spot === i));
  if (!faults.length || !free.length) return;
  const fault = game.rng.pick(faults);
  setHull(game, ship, [...marks, { id: `${ship}#${game.world.time}`, fault: fault.id, spot: game.rng.pick(free) }]);
  for (const who of game.players())
    if (game.char(who).location === ship && !game.hasCondition(who, COLD_SLEEP)) game.as(who, () => game.narrate(fault.happens, 'warn'));
}

/** Everybody back through the lock: the ship is about to be somewhere. */
export function callIn(game: Game, ship: Id): void {
  for (const who of game.players())
    if (game.char(who).location === ship && worldPositionOf(game.world, who)?.room === null)
      game.as(who, () => {
        setWorldPosition(game, null);
        game.narrate('A bell in your helmet: coming in to land. You go back along the line hand over hand, and the lock shuts behind you.', 'info');
      });
}

/** `startOf` says when the flight a ship is on began; undefined while it stands somewhere. */
export function registerSpacewalk(
  api: ModApi,
  startOf: (world: World, ship: Id) => number | undefined,
  isShip: (game: Game, place: Id) => boolean,
): void {
  api.stat({
    id: SKILL,
    label: 'Spacewalking',
    kind: 'skill',
    skill: { category: 'Movement', scale: 'specialist', parent: 'skill.fitness' },
    min: 0,
    max: 100,
    initial: 4,
    format: 'level',
  });
  api.item({
    id: SUIT,
    label: 'Vacuum suit',
    price: 120,
    tags: ['air:none', 'sold:workshop'],
    description: 'White where it isn’t orange, with a glass bowl for your head and two hours of air on your back.',
  });
  // How it looks on whoever has it on. The views read this; see `worn-looks` for the shape of it.
  api.defineRegistry<{ id: Id; suit: unknown }>('suit-looks').add({
    id: SUIT,
    suit: {
      layers: [
        { id: 'suit', cloth: 'quilted', color: '#e6e8ea', trim: '#d8733a', sleeve: 1, hem: 1.2 },
        { id: 'collar', cloth: 'leather', color: '#d8733a', sleeve: 0.1, hem: 0.13 },
      ],
      belt: '#5a6778',
      legs: { color: '#dfe2e5', boots: '#5a6778' },
      head: { id: 'bubble', kind: 'bubble', color: '#bfe6f5', trim: '#8c98a6' },
      pack: { color: '#c9ced4', trim: '#d8733a' },
      gloves: '#5a6778',
    },
  });
  const faults = api.defineRegistry<HullFault>('hull-faults');
  faults.add({
    id: 'pitted-plate',
    label: 'A pitted plate',
    happens: 'Tick. Something the size of a grain of rice has been and gone. One lamp on the helm turns from green to orange.',
    mended: 'You press the patch flat and hold it until it takes. Under your glove the whole ship hums.',
    fuel: 0.1,
  });
  faults.add({
    id: 'sprung-panel',
    label: 'A sprung panel',
    happens: 'Somewhere aft, a panel has worked loose. It taps, about once a minute, just when you’ve stopped listening.',
    mended: 'Four bolts, a quarter turn each, and then round again. The tapping stops. You hadn’t known how much you minded it.',
    fuel: 0.12,
  });
  faults.add({
    id: 'weeping-seam',
    label: 'A weeping seam',
    happens: 'The fuel needle has slipped, only a hair. Out of the window a few bright beads go by, and they’re yours.',
    mended: 'You run the sealant along the seam as if you were icing a cake. The last bead of fuel floats off, round and gold.',
    fuel: 0.16,
  });
  api.condition({
    id: 'seen-from-outside',
    label: 'Seen from outside',
    description: 'You have been out there, with nothing under your boots and everything you own in one small lit window.',
    tone: 'good',
    mood: 6,
  });
  api.condition({
    id: 'air-starved',
    label: 'Light-headed',
    description: 'You ran out of air. Your head aches, and the edges of things are still a little dark.',
    tone: 'bad',
    mood: -12,
    drains: { 'need.energy': 5 },
    remedyHint: 'Sit down somewhere with air in it.',
  });
  api.registry<TravelMode>('travel-modes').add(mode);
  api.event<{ ship: Id; marks: HullMark[] }>({
    id: 'spacecraft.hull',
    reduce(world, { ship, marks }) {
      const { [ship]: _was, ...rest } = hulls(world);
      world.flags[HULLS] = (marks.length ? { ...rest, [ship]: marks } : rest) as never;
    },
  });
  api.event<{ id: string }>({
    id: 'spacecraft.drifter-taken',
    reduce(world, { id }) {
      // Only flights still going can be asked about, so the last few are plenty.
      world.flags[TAKEN] = [...taken(world).filter((t) => t !== id), id].slice(-8) as never;
    },
  });
  // Indoors a suit hangs on the wall and fills itself.
  api.system({
    id: 'spacecraft.suits',
    run(game) {
      for (const who of game.players()) if (spent(game, who) && !isOutThere(game, who)) game.setFlag(who, 'suitAir', 0);
    },
  });

  /** In a ship under way, over nothing at all. */
  const inPassage = (ctx: ActionCtx) => {
    const ground = groundAt(ctx.game.world, ctx.place.id);
    return !!ctx.actor.isPlayer && isShip(ctx.game, ctx.place.id) && !!ground?.adrift && ground.air === 'none';
  };
  const drifter = (ctx: ActionCtx) => {
    const space = spaceOf(ctx.world, ctx.actor.id);
    if (space) return space.until === undefined ? drifterOver(ctx.world, space.near) : null;
    return drifterNear(ctx.world, ctx.place.id, startOf(ctx.world, ctx.place.id));
  };
  const noGo = (ctx: ActionCtx, minutes: number): string | true => {
    const no = whyNoWayOut(ctx.game, ctx.actor.id, ctx.place.id);
    if (no) return no;
    const air = suitOf(ctx.game, ctx.actor.id)?.minutes;
    if (air != null && air < minutes + 5) return 'There isn’t enough air in the suit. Hang it up for a quarter of an hour.';
    return ctx.game.stat(ctx.actor.id, 'need.energy') < 12 ? 'You’re too tired to go out there and be sure of coming back.' : true;
  };
  const take = (game: Game, who: Id, d: Drifter) => {
    const { found, pays } = DRIFTERS[d.what];
    game.emit('spacecraft.drifter-taken', { id: d.id });
    const reward = game.rng.int(pays[0], pays[1]);
    pay(game, who, reward, { with: d.label, category: 'other', note: 'Salvage' });
    game.narrate(`${found} ${money(reward)}.`, 'good');
    game.remember(who, [], `Brought in ${d.label.toLowerCase()} from outside.`, { kind: 'event', salience: 4 });
  };

  api.action({
    id: 'spacecraft.suit',
    label: 'Take a suit from the locker',
    category: 'Travel',
    primary: true,
    description: 'By the lock, behind the mops. It has been let out and taken in so often that it fits anybody.',
    visible: (ctx) => inPassage(ctx) && !ctx.actor.inventory[SUIT] && !isOutThere(ctx.game, ctx.actor.id),
    available: (ctx) => (suitOf(ctx.game, ctx.actor.id) ? 'You don’t need one.' : true),
    minutes: 5,
    perform(ctx) {
      ctx.game.give(ctx.actor.id, SUIT, 1);
      ctx.game.narrate(
        'Legs first, then arms, then a long argument with the collar. The bowl clicks shut, and all you can hear is yourself. You can go outside now.',
        'good',
      );
    },
  });
  api.action({
    id: 'spacecraft.spacewalk',
    label: 'Go for a spacewalk',
    category: 'Leisure',
    description: 'Half an hour outside, on the end of a line.',
    visible: (ctx) => inPassage(ctx) && !isOutThere(ctx.game, ctx.actor.id),
    available: (ctx) => noGo(ctx, 30),
    minutes: 30,
    tick: (ctx, m) => practice(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      const { game, actor } = ctx;
      game.narrate(game.text('spacecraft.spacewalk'), 'good');
      const d = drifter(ctx);
      if (!d) return;
      // Out there in person you see it for yourself, and go or don't.
      if (game.rng.chance(0.3 + game.stat(actor.id, SKILL) / 150)) take(game, actor.id, d);
      else
        game.narrate(
          `Something is turning over and over, a little way off. ${d.label}. You reach the end of the line, and it stays a little way off.`,
          'info',
        );
    },
  });
  api.text('spacecraft.spacewalk', [
    'You let go of the rail, and nothing happens. That’s the part nobody tells you. You hang there, and nothing goes on happening, for miles.',
    'You turn over slowly. Ship, stars, planet, stars, ship. After a while you stop asking which way is up.',
    'From out here you can see your own kitchen window, with the light on. It’s very small. You look at it for a long time.',
    'You click the lamp off and let your eyes get used to it. There are more stars than dark.',
  ]);
  api.action({
    id: 'spacecraft.mend',
    label: 'Mend the hull',
    category: 'Travel',
    visible: (ctx) => inPassage(ctx) && hullOf(ctx.world, ctx.place.id).length > 0,
    variants: (ctx) =>
      hullOf(ctx.world, ctx.place.id).map((m) => {
        const fault = faultOf(ctx.game, m);
        return {
          key: m.id,
          label: `${isOutThere(ctx.game, ctx.actor.id) ? 'Mend' : 'Go out and mend'} ${(fault?.label ?? 'the hull').toLowerCase()}`,
          description: `Flights take ${Math.round((fault?.fuel ?? 0) * 100)}% more fuel until it’s done.`,
        };
      }),
    available(ctx) {
      // Somebody out there already has to be beside it.
      if (isOutThere(ctx.game, ctx.actor.id))
        return worldPositionOf(ctx.world)?.beside?.includes(ctx.variant?.key ?? '') ? true : 'You have to be right beside it.';
      return noGo(ctx, 40);
    },
    minutes: (ctx) => (isOutThere(ctx.game, ctx.actor.id) ? 10 : 40),
    tick: (ctx, m) => practice(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      const { game, place } = ctx;
      const mark = hullOf(game.world, place.id).find((m) => m.id === ctx.variant!.key);
      if (!mark) return;
      setHull(
        game,
        place.id,
        hullOf(game.world, place.id).filter((m) => m !== mark),
      );
      game.addStats(ctx.actor.id, { [SKILL]: 1.5 });
      game.narrate(faultOf(game, mark)?.mended ?? 'There. As good as it was.', 'good');
    },
  });
  // In a harbour there are people for it.
  api.action({
    id: 'spacecraft.yard',
    label: 'Have the hull seen to',
    category: 'Travel',
    visible: (ctx) => !!ctx.actor.isPlayer && isShip(ctx.game, ctx.place.id) && !inPassage(ctx) && hullOf(ctx.world, ctx.place.id).length > 0,
    variants: (ctx) => [
      { key: 'all', label: 'Have the hull seen to', description: `${money(yardFee(ctx))}, and an hour of somebody walking about on your roof.` },
    ],
    available: (ctx) => (ctx.game.stat(ctx.actor.id, MONEY) >= yardFee(ctx) ? true : 'You can’t afford it.'),
    minutes: 60,
    perform(ctx) {
      pay(ctx.game, ctx.actor.id, -yardFee(ctx), { with: 'The yard', category: 'transport', note: 'Hull repairs' });
      setHull(ctx.game, ctx.place.id, []);
      ctx.game.narrate('Boots on the roof, a good deal of whistling, and then a knock. Every lamp on the helm is green.', 'good');
    },
  });
  const yardFee = (ctx: ActionCtx) => 22 * hullOf(ctx.world, ctx.place.id).length;
  api.action({
    id: 'spacecraft.salvage',
    label: 'Bring in what is drifting there',
    category: 'Travel',
    visible(ctx) {
      const d = isOutThere(ctx.game, ctx.actor.id) || spaceOf(ctx.world, ctx.actor.id) ? drifter(ctx) : null;
      return !!d && !!worldPositionOf(ctx.world)?.beside?.includes(d.id);
    },
    minutes: 5,
    tick: (ctx, m) => !spaceOf(ctx.world, ctx.actor.id) && practice(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      const d = drifter(ctx);
      if (d) take(ctx.game, ctx.actor.id, d);
    },
  });
  // The needle on nothing, and too far from the lock.
  api.action({
    id: 'spacecraft.hauled-in',
    label: 'Get hauled in',
    category: 'Travel',
    listed: false,
    visible: (ctx) => inPassage(ctx),
    minutes: 30,
    perform(ctx) {
      const { game, actor, place } = ctx;
      setWorldPosition(game, null);
      game.setFlag(actor.id, 'suitAir', 0);
      game.addCondition(actor.id, 'air-starved', 6);
      const mate = Object.values(game.world.characters).find((c) => !c.isPlayer && c.location === place.id);
      game.narrate(
        `The needle lies down on nothing. You breathe in, and there’s nothing in it. ${
          mate
            ? `Then the floor of the lock, very hard and very welcome, and ${game.displayName(actor.id, mate.id)} pulling the bowl off your head.`
            : 'The suit does what suits are for: it turns you round and takes you home by itself. You come to on the floor of the lock.'
        }`,
        'bad',
      );
      game.remember(actor.id, mate ? [mate.id] : [], 'Ran out of air outside the ship, and nearly didn’t come back.', {
        kind: 'danger',
        salience: 7,
      });
    },
  });
}
