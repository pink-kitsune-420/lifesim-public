// Machines you send instead of going yourself: a camera on four blades, one that can carry, and a rover for where there is no
// air to fly in. A view steers it; here is what there is, how long it lasts and what it can do. None can be lost: with the
// battery low they come home by themselves, and whoever goes elsewhere has theirs with them.
import type { Game, Id, ModApi, ModDefinition, World } from '@lifesim/engine';
import { groundAt, groundPiles, nextPileId, say, worldPositionOf, type GroundPile } from '@lifesim/mod-core-life';

/** One kind of drone, by the item it is. Register more with `api.registry<DroneKind>('drone-kinds')`. */
export interface DroneKind {
  /** The item it is when it is folded up. */
  id: Id;
  label: string;
  /** It goes through the air, and needs some; the others go over the ground. */
  flies: boolean;
  /** How far from whoever steers it, in metres, before the signal goes. */
  range: number;
  /** Seconds of going about on a full battery. */
  lasts: number;
  /** Metres a second. */
  speed: number;
  /** It can take a photo. */
  camera?: boolean;
  /** The largest thing it can bring back. */
  carries?: 'tiny' | 'small' | 'medium';
  /** What a view draws; `camera`, `carrier` and `rover` are built in. */
  look: string;
}
export const DRONE_KINDS: readonly DroneKind[] = [
  { id: 'camera-drone', label: 'Camera drone', flies: true, range: 90, lasts: 300, speed: 11, camera: true, look: 'camera' },
  { id: 'carrying-drone', label: 'Carrying drone', flies: true, range: 70, lasts: 240, speed: 8, camera: true, carries: 'medium', look: 'carrier' },
  { id: 'rover', label: 'Rover', flies: false, range: 80, lasts: 600, speed: 3.4, camera: true, carries: 'medium', look: 'rover' },
];

/** One that is out. */
export interface Drone {
  kind: Id;
  x: number;
  z: number;
  yaw: number;
  /** Metres above the ground. */
  up: number;
  /** What is left in the battery, 0 to 1. */
  charge: number;
  load?: { item: Id };
  /** On its way back by itself. */
  homing?: true;
}
const OUT = 'drone';
const REST = 'droneCharge';
/** Minutes on the charger from nothing to full. */
const FULL_IN = 60;
/** With less than this there is no sending it out. */
const LEAST = 0.15;
/** How near something has to be for it to take hold of it. */
export const GRAB_M = 2.2;

export const droneKind = (game: Game, id: Id): DroneKind | null => game.content.customRegistry<DroneKind>('drone-kinds')?.get(id) ?? null;
/** The one somebody has out, or null. */
export const droneOf = (world: World, who = world.playerId): Drone | null =>
  (world.characters[who]?.flags[OUT] as unknown as Drone | undefined) ?? null;

/** What is in the battery of one that is put away. It charges while nobody uses it. */
export function chargeLeft(game: Game, who: Id, kind: Id): number {
  const was = (game.char(who).flags[REST] as unknown as Record<Id, { charge: number; at: number }> | undefined)?.[kind];
  return was ? Math.min(1, was.charge + (game.world.time - was.at) / FULL_IN) : 1;
}

/** Those somebody has with them, each with why it can't go out right now. */
export function dronesWith(game: Game, who: Id): { kind: DroneKind; charge: number; reason: string | null }[] {
  const kinds = game.content.customRegistry<DroneKind>('drone-kinds')?.all() ?? [];
  return kinds
    .filter((k) => game.has(who, k.id))
    .map((kind) => ({ kind, charge: chargeLeft(game, who, kind.id), reason: whyNoDrone(game, who, kind) }));
}
function whyNoDrone(game: Game, who: Id, kind: DroneKind): string | null {
  if (droneOf(game.world, who)) return 'One at a time.';
  if (kind.flies && groundAt(game.world, game.char(who).location)?.air === 'none') return 'There is no air here for the blades to push on.';
  const charge = chargeLeft(game, who, kind.id);
  return charge < LEAST ? `Charging. Give it ${Math.ceil((LEAST - charge) * FULL_IN) || 1} more minutes.` : null;
}

const round = (n: number) => Math.round(n * 100) / 100;
/** Write down where it is. */
export function keepDrone(game: Game, who: Id, d: Drone): void {
  const next = { ...d, x: round(d.x), z: round(d.z), yaw: round(d.yaw), up: round(d.up), charge: round(d.charge) };
  if (JSON.stringify(next) !== JSON.stringify(droneOf(game.world, who))) game.setFlag(who, OUT, next as never);
}
/** Off it goes from beside whoever has it. Returns why not, or null. */
export function sendDrone(game: Game, who: Id, kind: Id, at: { x: number; z: number; yaw: number }): string | null {
  const d = dronesWith(game, who).find((k) => k.kind.id === kind);
  if (!d) return 'You don’t have one with you.';
  if (d.reason) return d.reason;
  keepDrone(game, who, { kind, ...at, up: 0, charge: d.charge });
  return null;
}
/** Back in the bag, and whatever it brought with it. */
export function stowDrone(game: Game, who: Id): Id | null {
  const d = droneOf(game.world, who);
  if (!d) return null;
  game.setFlag(who, REST, { ...(game.char(who).flags[REST] as object | undefined), [d.kind]: { charge: d.charge, at: game.world.time } } as never);
  game.setFlag(who, OUT, null);
  if (!d.load) return null;
  game.give(who, d.load.item, 1);
  if (who === game.world.playerId)
    game.narrate(
      `It sets down the ${game.content.items.get(d.load.item)?.label.toLowerCase() ?? 'load'} in front of you, and folds itself up.`,
      'good',
    );
  return d.load.item;
}

const SIZES = ['tiny', 'small', 'medium', 'large', 'bulky'];
/** Something lying out of doors within its reach that it could bring, or null. */
export function inItsReach(game: Game, who: Id, d: Drone): GroundPile | null {
  const kind = droneKind(game, d.kind);
  if (!kind?.carries || d.load || d.up > 3) return null;
  const small = (id: Id) => SIZES.indexOf(game.content.items.get(id)?.size ?? 'small') <= SIZES.indexOf(kind.carries!);
  const gap = (p: GroundPile) => Math.hypot((p.x ?? 1e9) - d.x, (p.z ?? 1e9) - d.z);
  const near = groundPiles(game).filter((p) => p.room === null && !p.up && gap(p) <= GRAB_M && p.items.some((i) => small(i.id)));
  return near.sort((a, b) => gap(a) - gap(b))[0] ?? null;
}
export function takeHold(game: Game, who: Id): boolean {
  const d = droneOf(game.world, who);
  const pile = d && inItsReach(game, who, d);
  const kind = d && droneKind(game, d.kind);
  const got = pile?.items.find((i) => SIZES.indexOf(game.content.items.get(i.id)?.size ?? 'small') <= SIZES.indexOf(kind?.carries ?? 'tiny'));
  if (!d || !pile || !got) return false;
  // Out of the pile and off the books; it is theirs again when the drone puts it down.
  game.emit('storage.transfer', { who, from: `ground:${pile.id}`, to: 'person', item: got.id, qty: 1 });
  game.give(who, got.id, -1);
  if (pile.items.length === 1 && got.qty === 1) game.emit('world.ground.remove', { id: pile.id });
  keepDrone(game, who, { ...d, load: { item: got.id } });
  return true;
}
/** Leave what it carries where it is now. */
export function letGo(game: Game, who: Id): boolean {
  const d = droneOf(game.world, who);
  if (!d?.load) return false;
  const { load, ...rest } = d;
  const id = nextPileId(game);
  game.emit('world.ground.add', { id, place: game.char(who).location, room: null, x: d.x, z: d.z });
  game.give(who, load.item, 1);
  game.emit('storage.transfer', { who, from: 'person', to: `ground:${id}`, item: load.item, qty: 1 });
  keepDrone(game, who, rest);
  return true;
}

const SHOTS = 'droneShots';
/** A photo of what is under it. The first of a place each day is worth something to whoever takes it. */
export function takePhoto(game: Game, who: Id, of: string): string {
  const today = Math.floor(game.world.time / 1440);
  const seen = { ...(game.char(who).flags[SHOTS] as unknown as Record<string, number> | undefined) };
  if (seen[of] === today) return `Another one of ${of}. It looks like the last one.`;
  const first = seen[of] === undefined;
  // The last few dozen will do.
  const kept = Object.entries({ ...seen, [of]: today }).slice(-40);
  game.setFlag(who, SHOTS, Object.fromEntries(kept) as never);
  game.addStats(who, { 'need.fun': first ? 7 : 3 });
  const line = say(game, 'drones.photo', { place: of }, { who }, of);
  if (first) game.remember(who, [], `Took a photo of ${of} from the air.`, { kind: 'event', salience: 2 });
  return line;
}

const item = (id: Id, label: string, price: number, description: string) => ({
  id,
  label,
  price,
  size: 'medium' as const,
  weightKg: 1.2,
  tags: ['gear', 'drone', 'sold:gear', 'sold:workshop'],
  description,
});
export const DRONE_ITEMS = [
  item('camera-drone', 'Camera drone', 145, 'Four blades, one eye, and a controller that tells you off. Good for five minutes in the air.'),
  item('carrying-drone', 'Carrying drone', 230, 'Six blades and a grab. It can fetch anything you could lift with one hand.'),
  item('rover', 'Rover', 120, 'A box on six wheels with a camera on a stalk. Slow, patient, and happy where there is no air.'),
];

export const drones: ModDefinition = {
  id: 'drones',
  name: 'Drones',
  version: '0.1.0',
  description: 'Camera drones, carrying drones and rovers to steer from where you stand.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['modern', 'gear'],
  setup(api: ModApi) {
    const kinds = api.defineRegistry<DroneKind>('drone-kinds');
    for (const k of DRONE_KINDS) kinds.add(k);
    for (const i of DRONE_ITEMS) if (!api.content.items.has(i.id)) api.item(i);
    // Gone through a door or down the road: it has come along.
    api.on('move', (ev, game) => {
      if (droneOf(game.world, ev.data.who)) stowDrone(game, ev.data.who);
    });
    // Without steering it yourself: for the text and story views.
    api.action({
      id: 'drones.outing',
      label: 'Send out a drone',
      category: 'Leisure',
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        (!ctx.place.rooms?.length || worldPositionOf(ctx.game.world, ctx.actor.id)?.room === null) &&
        dronesWith(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) =>
        dronesWith(ctx.game, ctx.actor.id).map(({ kind }) => ({
          key: kind.id,
          label: `Send out the ${kind.label.toLowerCase()}`,
          description: kind.flies ? 'Up, round, and back before the battery goes.' : 'A slow look round, close to the ground.',
        })),
      available: (ctx) => dronesWith(ctx.game, ctx.actor.id).find((d) => d.kind.id === ctx.variant?.key)?.reason ?? true,
      minutes: 15,
      perform(ctx) {
        const { game, actor } = ctx;
        const kind = droneKind(game, ctx.variant!.key);
        if (!kind || droneOf(game.world, actor.id)) return;
        const at = worldPositionOf(game.world, actor.id);
        keepDrone(game, actor.id, { kind: kind.id, x: at?.x ?? 0, z: at?.z ?? 0, yaw: 0, up: 0, charge: 0.1 });
        stowDrone(game, actor.id);
        const line = say(game, kind.flies ? 'drones.flown' : 'drones.driven', {}, { who: actor.id, at: ctx.place.id });
        game.narrate(kind.camera ? `${line} ${takePhoto(game, actor.id, ctx.place.name)}` : line, 'good');
      },
    });
    api.text('drones.photo', [
      'You take one of {place}. From up there it looks planned.',
      '{place}, from an angle nobody built it for. You keep that one.',
      'You wait for the light to come round, and get {place} with every shadow pointing the same way.',
      '{place}, a little crooked. You like it better crooked.',
    ]);
    api.text('drones.flown', [
      'It goes up with the sound of a cross bee, and then there you are on the little screen, very small, looking down at a little screen.',
      'You learn that left is left only when it faces away from you.',
      'A bird comes to look at it, circles once, and leaves with its opinion.',
    ]);
    api.text('drones.driven', [
      'It trundles off, stops at every kerb to think, and climbs each one.',
      'You follow a beetle for six minutes. It is the best film you have seen this month.',
      'It gets stuck, unsticks itself, and comes back with grass in its wheels.',
    ]);
  },
};
