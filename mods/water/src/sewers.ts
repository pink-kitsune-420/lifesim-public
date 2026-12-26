// Down below. Every district with sewers has one way down that opens; what is under it follows from the town, and it becomes
// a real place the first time somebody climbs in. A sewer that is blocked can be dug clear by whoever has the stomach for it.

import { playerIds, type ActionCtx, type Game, type Id, type ModApi, type Place, type RoomDef, type World } from '@lifesim/engine';
import { diceFor, getWet, say, sewersFull, WILD_PLACE } from '@lifesim/mod-core-life';
import { netOf, troublesOf, waterOf } from './net';
import { mendPipes, settleWater } from './state';

export const sewerId = (district: Id): Id => `wild.sewer.${district}`;
/** The district a sewer lies under, or null for any other place. */
export const sewerDistrict = (place: Id): Id | null => (place.startsWith('wild.sewer.') ? place.slice(11) : null);
/** Whether something is stuck in it that hands could shift. */
export const blockedSewer = (world: World, district: Id): boolean => waterOf(world).troubles[`sewer:${district}`]?.cause === 'blocked';

export type SewerFlowDir = 'east' | 'west' | 'north' | 'south';
export interface SewerLateral {
  placeId: Id;
  label: string;
  /** Sewer room id this building drains into: 'tunnel' | 'north-street' | 'south-street' | 'cross-main'. */
  roomId: Id;
  /** Tunnel wall the lateral pipe enters from: 'back' (north/west side) or 'front' (south/east side). */
  side: 'back' | 'front';
  /** Fractional position 0.14..0.86 along that tunnel wall. */
  along: number;
}
export interface SewerStreetMap {
  district: Id;
  flowDir: SewerFlowDir;
  aveName: string;
  northName: string;
  southName: string;
  crossName: string;
  laterals: SewerLateral[];
}

export const lateralTag = (placeId: Id, label: string, side: 'back' | 'front', along: number): string =>
  `lat:${encodeURIComponent(placeId)}:${side}:${Math.round(Math.max(0.14, Math.min(0.86, along)) * 100)}:${encodeURIComponent(label)}`;

export function parseLateralTag(tag: string): { placeId: Id; side: 'back' | 'front'; along: number; label: string } | null {
  if (!tag.startsWith('lat:')) return null;
  const parts = tag.slice(4).split(':');
  if (parts.length < 4) return null;
  const placeId = decodeURIComponent(parts[0]!);
  const side = parts[1] === 'front' ? 'front' : 'back';
  const pct = Number(parts[2]);
  const label = decodeURIComponent(parts.slice(3).join(':'));
  if (!placeId || !Number.isFinite(pct)) return null;
  return { placeId, side, along: Math.max(0.14, Math.min(0.86, pct / 100)), label };
}

export function sewerStreetOf(room: Pick<RoomDef, 'tags' | 'name'>): string | null {
  const tag = room.tags?.find((t) => t.startsWith('street:'));
  return tag ? tag.slice(7) : null;
}

export function sewerFlowOf(room: Pick<RoomDef, 'tags'>): SewerFlowDir {
  const tag = room.tags?.find((t) => t.startsWith('flow:'));
  const dir = tag?.slice(5);
  return dir === 'west' || dir === 'north' || dir === 'south' ? dir : 'east';
}

const HALLS: readonly Omit<RoomDef, 'spots'>[] = [
  {
    id: 'overflow',
    name: 'Storm overflow',
    kind: 'sewer',
    description: 'A chamber as tall as a house, for the one day a year when it is needed. The marks on the wall say how high it came.',
    tags: ['sewer', 'overflow'],
  },
  {
    id: 'old-sewer',
    name: 'The old sewer',
    kind: 'sewer',
    description: 'Older brick, laid by lantern light. Somebody signed the last one, with a date nobody would believe.',
    tags: ['sewer', 'old-brick'],
  },
];
const spots = (x: number): RoomDef['spots'] => [
  { id: 'walkway', name: 'Walkway', posture: 'stand', rx: 0.5, ry: 0.72, capacity: 3, tags: ['entry'] },
  { id: 'ledge', name: 'Ledge', posture: 'sit', rx: x, ry: 0.8, capacity: 1, tags: ['rest'] },
];

function fallbackStreetMap(world: World, district: Id): SewerStreetMap {
  const above = world.districts[district];
  const aveName = above ? `${above.name} Ave` : 'Main Avenue';
  const places = Object.values(world.places).filter(
    (p) => p.district === district && p.viewpoint !== 'exterior' && p.kind !== 'park' && p.kind !== 'quay' && p.kind !== 'sewer',
  );
  const rooms: Id[] = ['tunnel', 'north-street', 'south-street'];
  const laterals: SewerLateral[] = places.map((p, i) => ({
    placeId: p.id,
    label: p.name,
    roomId: rooms[i % rooms.length]!,
    side: i % 2 === 0 ? 'back' : 'front',
    along: Math.max(0.14, Math.min(0.86, 0.2 + (Math.floor(i / 3) % 4) * 0.2)),
  }));
  return {
    district,
    flowDir: 'east',
    aveName,
    northName: 'North Street',
    southName: 'South Street',
    crossName: 'Cross Avenue',
    laterals,
  };
}

/** What is under a district: the same in the same world, whoever goes down first. */
export function sewerPlace(world: World, district: Id, streetMap?: SewerStreetMap): Place | null {
  const net = netOf(world, district);
  const above = world.districts[district];
  if (!above || !net?.sewage || net.inside || !net.districts.includes(district)) return null;
  const map = streetMap ?? fallbackStreetMap(world, district);
  const nth = net.districts.indexOf(district);
  const extra = HALLS[nth % HALLS.length]!;
  const tagsFor = (roomId: Id) => map.laterals.filter((l) => l.roomId === roomId).map((l) => lateralTag(l.placeId, l.label, l.side, l.along));
  const noteFor = (roomId: Id, street: string) => {
    const names = map.laterals.filter((l) => l.roomId === roomId).map((l) => l.label);
    const drains = names.length
      ? ` Laterals enter from ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}.`
      : '';
    return `Brick tunnel directly beneath ${street}. Flow runs ${map.flowDir} toward ${net.sewage!.name}.${drains}`;
  };
  return {
    id: sewerId(district),
    name: `Sewers under ${above.name.replace(/^The /, 'the ')}`,
    district,
    kind: 'sewer',
    viewpoint: 'interior',
    tags: [WILD_PLACE, 'sewer', 'quiet'],
    description: `Brick tunnels mapped directly under the streets of ${above.name}, draining ${map.flowDir} to ${net.sewage.name}.`,
    public: true,
    hidden: true,
    ambience: [
      { from: 0, to: 1440, text: 'A long way off, somebody pulls a plug. You wait for it to go by.' },
      { from: 0, to: 1440, text: 'Something small and busy goes past along the ledge, and doesn’t look up.' },
      { from: 0, to: 1440, text: 'A car goes over a cover somewhere above: clunk-clunk.' },
    ],
    rooms: [
      {
        id: 'shaft',
        name: `Foot of the ladder (${map.northName})`,
        kind: 'sewer',
        description: `Iron rungs beneath ${map.northName}, a disc of daylight, and a smell with some history to it.`,
        tags: ['sewer', 'shaft', 'manhole', `street:${map.northName}`, `flow:${map.flowDir}`],
        spots: spots(0.8),
      },
      {
        id: 'tunnel',
        name: `Main sewer under ${map.aveName}`,
        kind: 'sewer',
        description: noteFor('tunnel', map.aveName),
        tags: ['sewer', 'tunnel', 'manhole', `street:${map.aveName}`, `flow:${map.flowDir}`, ...tagsFor('tunnel')],
        spots: spots(0.2),
      },
      {
        id: 'north-street',
        name: `${map.northName} sewer`,
        kind: 'sewer',
        description: noteFor('north-street', map.northName),
        tags: ['sewer', 'tunnel', 'manhole', `street:${map.northName}`, `flow:${map.flowDir}`, ...tagsFor('north-street')],
        spots: spots(0.8),
      },
      {
        id: 'south-street',
        name: `${map.southName} sewer`,
        kind: 'sewer',
        description: noteFor('south-street', map.southName),
        tags: ['sewer', 'tunnel', 'manhole', `street:${map.southName}`, `flow:${map.flowDir}`, ...tagsFor('south-street')],
        spots: spots(0.2),
      },
      {
        id: 'cross-main',
        name: `${map.crossName} collector & pipe gallery`,
        kind: 'sewer',
        description: `Water mains as thick as you are run along the wall above the ${map.crossName} collector. Flow runs ${map.flowDir} toward ${net.sewage.name}.`,
        tags: ['sewer', 'pipes', 'manhole', `street:${map.crossName}`, `flow:${map.flowDir}`, ...tagsFor('cross-main')],
        spots: spots(0.8),
      },
      { ...extra, tags: [...(extra.tags ?? []), `flow:${map.flowDir}`], spots: spots(nth % 2 ? 0.2 : 0.8) },
    ],
  };
}

/** Make it part of the game the first time somebody goes down. */
export function openSewer(game: Game, district: Id): Place | null {
  const id = sewerId(district);
  if (!game.world.places[id]) {
    const place = sewerPlace(game.world, district);
    if (!place) return null;
    game.emit('place.add', { place });
  }
  return game.world.places[id] ?? null;
}

const me = (ctx: ActionCtx) => ctx.actor.id;
const under = (ctx: Pick<ActionCtx, 'place'>) => sewerDistrict(ctx.place.id);
const digs = (ctx: ActionCtx) => Object.entries(ctx.actor.inventory).some(([id, n]) => n > 0 && !!ctx.game.content.items.get(id)?.tags.includes('tool:digging')); // prettier-ignore

export function registerSewers(api: ModApi): void {
  api.text('water.climb-down', [
    'You lift the cover, count to three, and climb down out of the daylight.',
    'Eleven rungs, each one wetter than the last.',
  ]);
  api.text('water.unblock', [
    'You will not be telling anybody what it was made of. It goes with a noise like a giant’s bath, and the water follows it.',
    'Wet wipes, mostly, set like concrete round a child’s scooter. It gives all at once, and everything behind it does too.',
    'Fat, hair, a parasol. You lean, it leans back, and then it is on its way to somebody else.',
  ]);
  api.text('water.rising', [
    'The water in the channel is over the walkway, brown and quick. Time to be somewhere higher.',
    'It has started raining up there. Down here it arrives all at once.',
  ]);
  // For whoever reads the world rather than walks it. In the street you go down where the cover is.
  api.action({
    id: 'water.climb-down',
    label: 'Climb down into the sewer',
    category: 'Water',
    description: 'There is a cover at the side of the road that isn’t bolted.',
    visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.viewpoint === 'exterior' && !under(ctx) && !!sewerPlace(ctx.game.world, ctx.place.district), // prettier-ignore
    available: (ctx) => sewersFull(ctx.game.world, ctx.place.district) ?? true,
    minutes: 5,
    perform(ctx) {
      const { game } = ctx;
      const to = openSewer(game, ctx.place.district);
      if (!to) return;
      game.emit('move', { who: me(ctx), to: to.id });
      game.narrate(say(game, 'water.climb-down', {}, { who: me(ctx), at: to.id }), 'info');
    },
  });
  api.action({
    id: 'water.unblock',
    label: 'Clear the blockage',
    category: 'Water',
    primary: true,
    description: 'It has to be done by hand. Yours, if you like.',
    note: (ctx) => (digs(ctx) ? 'with the spade' : 'a spade would make it quicker'),
    visible: (ctx) => !!under(ctx) && blockedSewer(ctx.game.world, under(ctx)!),
    available: (ctx) => ctx.game.stat(me(ctx), 'need.energy') >= 15 || 'You are too tired for this, and it is not a job to do tired.',
    minutes: (ctx) => (digs(ctx) ? 35 : 60),
    perform(ctx) {
      const { game } = ctx;
      const at = under(ctx)!;
      mendPipes(game, [`sewer:${at}`]);
      settleWater(game);
      game.addStats(me(ctx), { 'need.energy': digs(ctx) ? -12 : -18, 'need.hygiene': -45, 'need.fun': 4 });
      getWet(game, me(ctx), 1.5);
      game.narrate(say(game, 'water.unblock', {}, { who: me(ctx), at: ctx.place.id }), 'good');
      if (diceFor(game, `sofa|${at}`).next() < 0.5)
        game.narrate('Up in the street, drains you will never meet begin to go down. Nobody will ever know it was you.', 'info');
    },
  });
}

/** Rain gets down there faster than people get out. */
export function floodSewers(game: Game): void {
  for (const who of playerIds(game.world)) {
    const place = game.char(who).location;
    const at = sewerDistrict(place);
    if (!at) continue;
    const told = game.char(who).flags.sewerFull === true;
    const full = !!sewersFull(game.world, at);
    if (full !== told) game.setFlag(who, 'sewerFull', full || null);
    if (!full) continue;
    if (!told) game.narrate(say(game, 'water.rising', {}, { who, at: place }), 'warn');
    getWet(game, who, 1.5);
    game.addStats(who, { 'need.hygiene': -6 });
  }
}
/** What a street would see of it, for the views. */
export const blockedIn = (world: World): Id[] => troublesOf(world).flatMap((t) => (t.id.startsWith('sewer:') ? [t.id.slice(6)] : []));
