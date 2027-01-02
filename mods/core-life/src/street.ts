// Being somewhere exact: the player's saved spot, the town plan that must not shift under a save, travelling by
// actually going there, and things left on the ground. Views only draw this; every change is an event.

import { physicsRulesOf } from './physics-rules';
import { fmtDateTime, nextOpening, type ActionCtx, type Game, type Id, type ModApi, type Place, type World, owns, flagsOf } from '@lifesim/engine';
import type { Sunken } from './diving';
import type { TravelMode } from './index';
import { transferStorageItem } from './carry';
import { joined } from './grounds';
import { MONEY, pay } from './ledger';
import { currentRoomOf, roomsOfPlace } from './rooms';
import { bringLook, carryLook, lookCarried, type SmallHome, type SmallLook } from './small-things';
import { sewersFull } from './taps';
import { inHandOf, takeInHand } from './things';

/** Movement since time, fares and tiredness were last settled, by travel mode. */
export interface StreetLeg {
  /** Game minutes spent moving. */
  min: number;
  /** Metres covered. */
  m: number;
}

/** Tag for places out in the country, such as caves: entered from where they lie, and never given a plot in town. */
export const WILD_PLACE = 'wild-place';
/** The tag of a home somebody owns outright: nobody asks rent for it. */
export const OWN_HOUSE = 'own-house';

export interface WorldPosition {
  place: Id;
  /** The room this spot is in; null = outdoors, in street metres. */
  room: string | null;
  x: number;
  z: number;
  yaw: number;
  /** Travel mode being ridden. */
  ride?: string;
  /** Up and about on its deck: where, from its middle, and facing which way. `x` and `z` above are where it is. */
  aboard?: { x: number; z: number; yaw: number };
  /** Behind a hull that keeps the air in, their own or somebody else's. */
  sealed?: true;
  /** How far above the ground: on a roof, or in the air when `flying`. */
  up?: number;
  flying?: boolean;
  /** Up in a tree, at `up`: which one. */
  tree?: Id;
  /** Hanging in open space: `up` can be below the ship, and `line` is whether they are on the end of one. */
  loose?: true;
  line?: boolean;
  /** Animals, and other things to do something with, within arm's reach, as the view that wrote this saw them. */
  beside?: Id[];
  /** Water to get into within a few steps, and a boat to take out, likewise. */
  shore?: true;
  boat?: Id;
  /** Under the water: how far below floating, how much breath is left (0 to 1), and something on the bottom to search. */
  deep?: number;
  breath?: number;
  sunken?: Sunken;
  legs?: Record<string, StreetLeg>;
  /** Minutes of travel done while the clock stood still, still to be charged. */
  owed?: number;
}

/** The map distance one street metre stands for. The town is drawn smaller than its travel times suggest. */
export const KM_PER_STREET_METRE = 0.008;

/** How much larger the town became in 0.3.2, when its roads got their real width. */
export const TOWN_GROWTH = 1.5;

/** Where the player was last seen, if they're still at that place. */
export function worldPositionOf(world: World, who = world.playerId): WorldPosition | null {
  const p = flagsOf(world, who).worldPosition as unknown as WorldPosition | undefined;
  return p && p.place === world.characters[who]?.location ? p : null;
}

/** Save where the player is; null = the spot no longer applies. */
export function setWorldPosition(game: Game, pos: WorldPosition | null): void {
  game.emit('world.position', pos);
}

export interface SavedPlot {
  district: Id;
  x: number;
  y: number;
  w: number;
  h: number;
  front: 'south' | 'north';
}
/** Where districts and venues stand on the map, fixed the first time they're laid out. */
export interface SavedTownPlan {
  districts: Record<Id, { cx: number; cy: number }>;
  places: Record<Id, SavedPlot>;
}
export function savedTownPlan(world: World): SavedTownPlan {
  return (world.flags.townPlan as unknown as SavedTownPlan | undefined) ?? { districts: {}, places: {} };
}

const modesOf = (game: Game) => game.content.customRegistry<TravelMode>('travel-modes');

/** What the ride so far costs: rentals by the minute, fuel by the kilometre. */
export function rideFare(game: Game, who: Id, mode: string, leg: StreetLeg | undefined): number {
  if (!leg) return 0;
  const cost =
    modesOf(game)
      ?.get(mode)
      ?.cost?.(game, who, leg.m * KM_PER_STREET_METRE, leg.min) ?? 0;
  return Math.round(cost * 100) / 100;
}

/** Charge what getting here took: tiredness and practice, fares, and (unless `timeToo` is false) any time the stopped clock missed. */
export function settleStreet(game: Game, timeToo = true): void {
  const pos = game.world.flags.worldPosition as unknown as WorldPosition | undefined;
  if (!pos?.legs && !pos?.owed) return;
  const { legs = {}, owed = 0, ...rest } = pos;
  const who = game.world.playerId;
  // Cleared first, so nothing below can charge it twice.
  game.emit('world.position', rest);
  for (const [id, leg] of Object.entries(legs)) {
    const mode = modesOf(game)?.get(id);
    if (!mode) continue;
    mode.tick?.(game, who, leg.min);
    const fare = Math.min(rideFare(game, who, id, leg), Math.max(0, game.stat(who, MONEY)));
    if (fare > 0) pay(game, who, -fare, { with: mode.label, category: 'transport', note: 'Fare' });
  }
  if (timeToo && owed >= 1) game.advance(Math.round(owed));
}

/** Why the door of `p` won't open right now, or null. */
export function doorClosed(game: Game, who: Id, p: Place): string | null {
  if (p.tags.includes('sewer')) return sewersFull(game.world, p.district);
  if (!p.hours || owns(p, who) || game.isOpen(p)) return null;
  const job = game.char(who).flags.job as { id?: string } | undefined;
  // Staff can get in before opening.
  if (job?.id && game.content.customRegistry<{ id: string; placeId?: Id }>('jobs')?.get(job.id)?.placeId === p.id) return null;
  const opens = nextOpening(p.hours, game.world.time);
  return opens === undefined ? 'Closed.' : `Closed. Opens ${fmtDateTime(opens)}.`;
}

/** Something lying around. What it is lives in the storage container `ground:<id>`. */
export interface GroundItem {
  id: string;
  place: Id;
  /** null = outdoors. */
  room: string | null;
  /** Unknown when it was put down in a view without positions. */
  x?: number;
  z?: number;
  /** On top of the furniture at this spot, rather than on the floor. */
  up?: true;
  /** Quarter turns it is set down at. */
  turns?: number;
  /** Metres above the floor of its room, or the ground, where something lighter than air or the top of a heap is. */
  y?: number;
  /** How it lies, if not upright: a turn in space as x, y, z, w. */
  tilt?: readonly [number, number, number, number];
  /** It was part of some furniture: how it looks, and where it belongs. */
  look?: SmallLook;
  home?: SmallHome;
  /** Whatever was inside has already spilled out. */
  spilled?: true;
}
export interface GroundPile extends GroundItem {
  items: { id: Id; label: string; qty: number }[];
}

const groundOf = (world: World) => (world.flags.groundItems as unknown as Record<string, GroundItem> | undefined) ?? {};

export function groundPiles(game: Game): GroundPile[] {
  const containers = (game.world.flags.containers as Record<string, Record<string, number>> | undefined) ?? {};
  return Object.values(groundOf(game.world)).map((g) => ({
    ...g,
    items: Object.entries(containers[`ground:${g.id}`] ?? {}).map(([id, qty]) => ({ id, qty, label: game.content.items.get(id)?.label ?? id })),
  }));
}

export const nextPileId = (game: Game) => String(1 + Math.max(0, ...Object.keys(groundOf(game.world)).map(Number)));

/** More things than this about somebody, and what they put down goes together in a heap. */
const APART = 24;

/** Where the player is standing, as far as things on the floor are concerned. */
export function footing(game: Game): Omit<GroundItem, 'id'> {
  const place = game.player.location;
  const pos = worldPositionOf(game.world);
  const room = currentRoomOf(game, place)?.id ?? null;
  // A saved spot in another room is out of date: only the room is certain.
  if (pos && (pos.room === null || pos.room === room)) {
    return { place, room: pos.room, x: pos.x, z: pos.z };
  }
  return { place, room };
}

export function pilesHere(game: Game): GroundPile[] {
  const at = footing(game);
  const curRoom = currentRoomOf(game, at.place)?.id;
  return groundPiles(game).filter((p) => {
    if (at.room === null) {
      if (p.room === null) return at.x === undefined || p.x === undefined || Math.hypot(p.x - at.x, p.z! - at.z!) <= 3;
      if (at.x === undefined || p.x === undefined) return false;
      return p.place === at.place && p.room === curRoom && Math.hypot(p.x - at.x, p.z! - at.z!) <= 3;
    }
    if (p.room !== at.room) return false;
    return p.place === at.place;
  });
}

const round2 = (n: number) => Math.round(n * 100) / 100;
export const droppable = (game: Game, item: Id) => {
  const tags = game.content.items.get(item)?.tags ?? [];
  // Clothes have their own places in a room (Room garments).
  return game.content.items.has(item) && !tags.includes('garment') && !tags.includes('outfit');
};

export function registerStreet(api: ModApi): void {
  api.event<WorldPosition | null>({
    id: 'world.position',
    noise: true,
    reduce(world, d) {
      if (d) world.flags.worldPosition = d as never;
      else delete world.flags.worldPosition;
    },
  });
  api.event<SavedTownPlan>({
    id: 'world.town-plan',
    noise: true,
    reduce(world, d) {
      const now = savedTownPlan(world);
      // What is already standing stays put.
      world.flags.townPlan = { districts: { ...d.districts, ...now.districts }, places: { ...d.places, ...now.places } } as never;
    },
  });
  api.event<GroundItem>({
    id: 'world.ground.add',
    noise: true,
    reduce(world, d) {
      world.flags.groundItems = { ...groundOf(world), [d.id]: d } as never;
    },
  });
  api.event<{ id: string }>({
    id: 'world.ground.remove',
    noise: true,
    reduce(world, d) {
      const { [d.id]: _gone, ...rest } = groundOf(world);
      world.flags.groundItems = rest as never;
    },
  });

  // However the player leaves, what the walk or ride took is charged once. The trip that moved them has its own time.
  api.on('move', (ev, game) => {
    if (ev.data.who === game.world.playerId) settleStreet(game, false);
  });

  const target = (ctx: ActionCtx) => ctx.game.place(ctx.variant!.key);
  api.action({
    id: 'core-life.arrive',
    label: 'Go in',
    category: 'Travel',
    listed: false,
    description: 'Go in at a door you walked or rode to. Getting there was the journey.',
    visible: (ctx) => !!ctx.actor.isPlayer && worldPositionOf(ctx.game.world)?.room === null,
    variants: (ctx) =>
      Object.values(ctx.game.world.places)
        .filter(
          (p) =>
            p.id !== ctx.place.id &&
            (!p.hidden || p.tags.includes(WILD_PLACE)) &&
            (p.public || owns(p, ctx.actor.id)) &&
            joined(ctx.game.world, ctx.place, p),
        )
        .map((p) => ({ key: p.id, label: `Go in: ${p.name}` })),
    available: (ctx) => doorClosed(ctx.game, ctx.actor.id, target(ctx)) ?? true,
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const to = target(ctx);
      const pos = worldPositionOf(g.world)!;
      const km = (pos.legs?.[pos.ride ?? '']?.m ?? 0) * KM_PER_STREET_METRE;
      settleStreet(g);
      const openAir = roomsOfPlace(to).length === 0;
      g.emit('move', { who: ctx.actor.id, to: to.id });
      // At the entrance now, so a vehicle ridden here is left at this exact spot.
      setWorldPosition(g, { place: to.id, room: null, x: pos.x, z: pos.z, yaw: pos.yaw });
      g.narrate(`You arrive at ${to.name.replace(/\.$/, '')}.`, 'info', to.id);
      if (pos.ride) modesOf(g)?.get(pos.ride)?.arrive?.(g, ctx.actor.id, ctx.place, to, km);
      // Open-air places have no door: you carry on from the same spot. Elsewhere you're inside.
      if (!openAir) setWorldPosition(g, null);
    },
  });

  api.action({
    id: 'core-life.put-down',
    label: 'Put something down',
    category: 'Items',
    // Never what the Now list puts first: with nothing better to do, key 1 would pick up and put down forever.
    urgency: () => -1,
    visible: (ctx) => !!ctx.actor.isPlayer && Object.keys(ctx.actor.inventory).some((id) => droppable(ctx.game, id)),
    variants: (ctx) =>
      Object.entries(ctx.actor.inventory)
        .filter(([id, n]) => n > 0 && droppable(ctx.game, id))
        .map(([id]) => ({ key: id, label: `Put down ${ctx.game.content.items.get(id)!.label.toLowerCase()}` })),
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const item = ctx.variant!.key;
      const at = footing(g);
      const yaw = worldPositionOf(g.world)?.yaw ?? 0;
      // In front of your feet, not on them.
      if (at.x !== undefined) Object.assign(at, { x: round2(at.x + Math.sin(yaw) * 0.6), z: round2(at.z! + Math.cos(yaw) * 0.6) });
      const close = (p: GroundPile, far: number) => Math.hypot(p.x! - at.x!, p.z! - at.z!) < far;
      const floor = pilesHere(g).filter((p) => !p.up && (p.x === undefined) === (at.x === undefined));
      // Where things fall and roll, each is a thing of its own, unless there are more than anybody can tell apart.
      const apart = !physicsRulesOf(g).still && floor.length < APART;
      // What looks like itself and nothing else doesn't go into a heap.
      const near = lookCarried(g.world, ctx.actor.id, item)
        ? undefined
        : floor.find((p) => !p.look && (p.x === undefined || (!apart && close(p, 0.8))));
      if (!near && at.x !== undefined) {
        // Beside what lies there already, not inside it.
        const spot = { x: at.x, z: at.z! };
        for (let i = 0; i < 24 && floor.some((p) => close(p, 0.22)); i++) {
          const [far, a] = [0.26 * (1 + Math.floor(i / 8)), yaw + (i * Math.PI) / 4];
          Object.assign(at, { x: round2(spot.x + Math.cos(a) * far), z: round2(spot.z + Math.sin(a) * far) });
        }
      }
      const id = near?.id ?? nextPileId(g);
      // On an upper floor or a roof, as high up as they are themselves.
      const pos = worldPositionOf(g.world);
      const up = at.room === null && pos?.up && !pos.flying && !pos.loose && !pos.ride && !pos.tree ? pos.up : 0;
      const was = bringLook(g, ctx.actor.id, item);
      if (!near) g.emit('world.ground.add', { id, ...at, ...(up > 0 ? { y: round2(up) } : {}), ...was });
      // The one they held, and not the next one out of the bag.
      if (inHandOf(g, ctx.actor.id) === item) takeInHand(g, null, ctx.actor.id);
      transferStorageItem(g, ctx.actor.id, 'person', `ground:${id}`, item);
      g.narrate(`You put down the ${g.content.items.get(item)!.label.toLowerCase()}.`, 'info');
    },
  });
  api.action({
    id: 'core-life.pick-up',
    label: 'Pick something up',
    category: 'Items',
    urgency: () => -1,
    visible: (ctx) => !!ctx.actor.isPlayer && pilesHere(ctx.game).length > 0,
    variants: (ctx) =>
      pilesHere(ctx.game).flatMap((p) =>
        p.items.map((i) => ({ key: `${p.id}:${i.id}`, label: `Pick up ${i.label.toLowerCase()}${i.qty > 1 ? ` ×${i.qty}` : ''}` })),
      ),
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const [pile, ...rest] = ctx.variant!.key.split(':');
      const item = rest.join(':');
      const found = pilesHere(g).find((p) => p.id === pile);
      const stack = found?.items.find((i) => i.id === item);
      if (!found || !stack) return;
      if (!transferStorageItem(g, ctx.actor.id, `ground:${pile}`, 'person', item, stack.qty).ok) return;
      carryLook(g, ctx.actor.id, found, item);
      if (found.items.length === 1) g.emit('world.ground.remove', { id: pile! });
      g.narrate(`You pick up the ${stack.label.toLowerCase()}.`, 'info');
    },
  });
}
