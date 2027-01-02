// Arranging rooms: where each thing stands, more than one of a kind, and heavy things pushed about. What an arrangement
// is lives in core-life (`room-arrangement.ts`); here is who may do it, what it costs, and the two events that save it.

import { money, type Game, type Id, type ModApi } from '@lifesim/engine';
import {
  cleanFallen,
  cleanTilt,
  changeLayouts,
  containerItemCount,
  designPrice,
  dropExtra,
  externalFurnitureById,
  furnitureBookOf,
  furnitureDefOf,
  furnitureLabel,
  homeContainerId,
  ownedDesigns,
  pay,
  readArrangement,
  readFurnitureDesign,
  roomFurniture,
  roomLayout,
  roomLayouts,
  roomsOfPlace,
  sandboxRulesOf,
  vehicleCargoSummary,
  roomToStand,
  takesFloor,
  uprightOf,
  type FallenPiece,
  type FurnitureDesign,
  type MovedPile,
  type RoomArrangement,
  type RoomPiece,
} from '@lifesim/mod-core-life';
import { canFurnishPlace, DESIGN_COST, furnitureAt, MAX_DESIGNS, type FurnitureDef } from './placed';

/** World option: where one may arrange rooms. */
export const ARRANGE_WHERE = 'home.arrange-where';
/** World option: how hard furniture is to push. */
export const PUSHING = 'home.pushing';
export type PushingRule = 'real' | 'easy' | 'off';

/** One thing that was pushed, and where it came to rest. */
export interface RoomPieceMove {
  key: string;
  x: number;
  z: number;
  turn: number;
  /** Off the floor, or on it again: only when that has changed. */
  y?: number;
  /** It fell over, or landed on something. Without this it stands. */
  fallen?: FallenPiece;
}

/** Why somebody can't arrange a room here, or null when they can. */
export function whyNotArrange(game: Game, who: Id, placeId: Id): string | null {
  const place = game.world.places[placeId];
  if (!place || !roomsOfPlace(place).length) return 'There is no room here to arrange.';
  if (game.content.worldOptions.has(ARRANGE_WHERE) && game.option<string>(ARRANGE_WHERE) === 'anywhere') return null;
  if (canFurnishPlace(game, who, placeId)) return null;
  return `${place.name} isn’t yours to arrange. A world setting lets you arrange rooms anywhere.`;
}

/** How hard furniture is to push here, or 'off' where it isn't yours to move. */
export function pushingRule(game: Game, who: Id, placeId: Id): PushingRule {
  const rule = game.content.worldOptions.has(PUSHING) ? game.option<PushingRule>(PUSHING) : 'real';
  return rule === 'off' || whyNotArrange(game, who, placeId) ? 'off' : rule;
}

/** How many of a design are packed away, ready to be set up. */
export function designsLeft(game: Game, id: string): number {
  const own = Object.hasOwn(ownedDesigns(game.world), id) ? ownedDesigns(game.world)[id] : undefined;
  if (!own) return 0;
  const standing = Object.values((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {}).flat();
  return Math.max(0, (own.made ?? 1) - standing.filter((x) => x === id).length);
}

/** What changes hands when a room becomes `next`: what is fetched, bought, made and packed up. */
export interface ArrangeBill {
  lines: {
    id: string;
    label: string;
    /** How many more of them stand in the room than now. */
    more: number;
    /** Of those, on hand: carried, in the home stash, or in a vehicle outside. */
    fetched: number;
    /** What one costs to buy or have made; only what isn't on hand is paid for. */
    each: number;
  }[];
  /** Packed up, by id. */
  packed: Record<string, number>;
  total: number;
  /** Things this world doesn't have. */
  unknown: string[];
}

const countOf = (ids: readonly string[]): Map<string, number> => {
  const n = new Map<string, number>();
  for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1);
  return n;
};

/** Where one of an item is at hand, best first. */
function onHand(game: Game, who: Id, placeId: Id, id: string): { count: number; take(): void }[] {
  const stash = homeContainerId(placeId, 'general');
  const from = (container: string) => ({
    count: containerItemCount(game, container, id),
    take: () => void game.emit('storage.adjust', { container, item: id, delta: -1 }),
  });
  return [
    { count: game.has(who, id), take: () => void game.give(who, id, -1) },
    from(stash),
    ...vehicleCargoSummary(game, who)
      .filter((v) => v.here)
      .map((v) => from(v.containerId)),
  ];
}

/** How many of a bought thing are at hand: carried, in the home stash, or in a vehicle outside. */
export const atHand = (game: Game, who: Id, placeId: Id, id: string): number => onHand(game, who, placeId, id).reduce((sum, h) => sum + h.count, 0);

/** Designs an arrangement brings along that aren't in this life yet, by id. */
export type DesignsAlong = Readonly<Record<string, FurnitureDesign>>;

export function arrangeBill(game: Game, who: Id, placeId: Id, roomId: string, next: RoomArrangement | null, along: DesignsAlong = {}): ArrangeBill {
  const now = countOf(
    roomFurniture(game, placeId)
      .filter((f) => f.roomId === roomId)
      .map((f) => f.id),
  );
  const bill: ArrangeBill = { lines: [], packed: {}, total: 0, unknown: [] };
  if (!next) return bill;
  const want = countOf(next.pieces.flatMap((p) => (p.own && !p.hidden ? [p.of] : [])));
  const age = game.world.characters[who]?.age;
  const free = sandboxRulesOf(game).freeShopping;
  for (const [id, n] of want) {
    const more = n - (now.get(id) ?? 0);
    if (more <= 0) continue;
    const fresh = Object.hasOwn(along, id) ? along[id] : undefined;
    const known = furnitureDefOf<FurnitureDef>(game, id, age);
    if (!known && !fresh) {
      bill.unknown.push(id);
      continue;
    }
    const design = Object.hasOwn(ownedDesigns(game.world), id) ? ownedDesigns(game.world)[id]!.design : known ? undefined : fresh;
    const paidDesigns = game.content.worldOptions.has(DESIGN_COST) && game.option<string>(DESIGN_COST) === 'paid';
    const have = design ? designsLeft(game, id) : onHand(game, who, placeId, id).reduce((sum, h) => sum + h.count, 0);
    const price = design
      ? paidDesigns
        ? designPrice(design, furnitureBookOf(game.content))
        : 0
      : (externalFurnitureById(id, age)?.price ?? game.content.items.get(id)?.price ?? 0);
    const fetched = Math.min(more, have);
    const each = free ? 0 : price;
    bill.lines.push({ id, label: furnitureLabel(game, id, design?.name ?? id), more, fetched, each });
    bill.total += (more - fetched) * each;
  }
  for (const [id, n] of now) if (n > (want.get(id) ?? 0)) bill.packed[id] = n - (want.get(id) ?? 0);
  return bill;
}

/**
 * Leave a room as it has been arranged. What is new in it is fetched, or bought when it isn't at hand; what is gone
 * from it is packed up. `null` lets the room arrange itself again.
 */
export function arrangeRoom(
  game: Game,
  who: Id,
  placeId: Id,
  roomId: string,
  next: RoomArrangement | null,
  piles: readonly MovedPile[] = [],
  along: DesignsAlong = {},
): { ok: boolean; message: string } {
  const no = whyNotArrange(game, who, placeId);
  if (no) return { ok: false, message: no };
  const place = game.world.places[placeId]!;
  const room = roomsOfPlace(place).find((r) => r.id === roomId);
  if (!room) return { ok: false, message: 'That room isn’t here.' };
  if (!next) {
    if (roomLayout(game.world, placeId, roomId)) game.emit('home.arrange', { place: placeId, room: roomId, layout: null });
    return { ok: true, message: `${room.name} arranges itself again.` };
  }
  const { arrangement } = readArrangement(next);
  if (!arrangement) return { ok: false, message: 'This is not an arranged room.' };
  const designs: Record<string, FurnitureDesign> = {};
  for (const [id, raw] of Object.entries(along)) {
    const { design } = readFurnitureDesign(raw, furnitureBookOf(game.content));
    if (design?.id === id) designs[id] = design;
  }
  const bill = arrangeBill(game, who, placeId, roomId, arrangement, designs);
  if (bill.unknown.length) return { ok: false, message: `This world has no ${bill.unknown.join(', ')}.` };
  if (bill.total > 0 && game.content.stats.has('money') && game.stat(who, 'money') < bill.total)
    return { ok: false, message: `This costs ${money(bill.total)}, and you have ${money(game.stat(who, 'money'))}.` };

  const fresh = bill.lines.filter(
    (l) => !Object.hasOwn(ownedDesigns(game.world), l.id) && !furnitureDefOf(game, l.id) && Object.hasOwn(designs, l.id),
  );
  if (fresh.length && Object.keys(ownedDesigns(game.world)).length + fresh.length > MAX_DESIGNS)
    return { ok: false, message: `A life can hold ${MAX_DESIGNS} designs. Scrap one first.` };

  const general = homeContainerId(placeId, 'general');
  const standing = roomFurniture(game, placeId).filter((f) => f.roomId === roomId);
  for (const [id, n] of Object.entries(bill.packed)) {
    // The very ones that were taken out of the room, so that the others stay where they are.
    const gone = standing.filter((f) => f.id === id && (!f.key || !arrangement.pieces.some((p) => p.key === f.key && !p.hidden)));
    for (let i = 0; i < n; i++) {
      game.emit('home.unfurnish', { place: placeId, item: id, room: roomId, ...(gone[i]?.key ? { key: gone[i]!.key } : {}) });
      if (!Object.hasOwn(ownedDesigns(game.world), id)) game.emit('storage.adjust', { container: general, item: id, delta: 1 });
    }
  }
  if (bill.total > 0) pay(game, who, -bill.total, { with: place.name, category: 'home', note: `Furnished ${room.name}` });
  for (const line of bill.lines) {
    const own = Object.hasOwn(ownedDesigns(game.world), line.id) ? ownedDesigns(game.world)[line.id] : undefined;
    const bought = line.more - line.fetched;
    const isFresh = fresh.includes(line);
    if (isFresh) game.emit('home.design.add', { id: line.id, design: designs[line.id]!, paid: line.each, ...(bought > 1 ? { made: bought } : {}) });
    if (own && bought) {
      const made = own.made ?? 1;
      const paid = Math.round((own.paid * made + line.each * bought) / (made + bought));
      game.emit('home.design.add', { id: line.id, design: own.design, paid, made: made + bought });
    }
    for (let i = 0; i < line.more; i++) {
      if (!own && !isFresh && i < line.fetched)
        onHand(game, who, placeId, line.id)
          .find((h) => h.count > 0)
          ?.take();
      game.emit('home.furnish', { place: placeId, item: line.id });
    }
  }
  const layout = { ...arrangement, pieces: arrangement.pieces.filter((p) => !(p.own && p.hidden)) };
  game.emit('home.arrange', { place: placeId, room: roomId, layout, ...(piles.length ? { piles: [...piles] } : {}) });
  return { ok: true, message: `${room.name} is arranged.${bill.total > 0 ? ` You paid ${money(bill.total)}.` : ''}` };
}

/** Things that were pushed have come to rest. `whole`: the room as it stood before, at the size it has here. */
export function settlePushed(
  game: Game,
  who: Id,
  placeId: Id,
  roomId: string,
  moves: readonly RoomPieceMove[],
  whole: RoomArrangement,
  piles: readonly MovedPile[] = [],
): boolean {
  if (!moves.length || pushingRule(game, who, placeId) === 'off') return false;
  // Spots count from the room as it is seen now. One that was arranged at another size is written down anew first.
  const saved = roomLayout(game.world, placeId, roomId);
  if (!saved || Math.abs(saved.w - whole.w) > 0.02 || Math.abs(saved.d - whole.d) > 0.02) {
    const { arrangement } = readArrangement(whole);
    if (!arrangement) return false;
    game.emit('home.arrange', { place: placeId, room: roomId, layout: arrangement });
  }
  game.emit('home.nudge', { place: placeId, room: roomId, moves: [...moves], ...(piles.length ? { piles: [...piles] } : {}) });
  return true;
}

const movedTo = (p: RoomPiece, { x, z, turn, y, fallen: lies }: RoomPieceMove): RoomPiece => {
  const { fallen: _, ...stood } = p;
  const fallen = cleanFallen(lies);
  const next = { ...stood, x, z, turn, ...(fallen ? { fallen } : {}) };
  if (y === undefined) return next;
  if (y > 0) return { ...next, y };
  delete next.y;
  return next;
};

/** Everything in a place that has fallen over. */
export const fallenIn = (game: Game, placeId: Id): { room: string; piece: RoomPiece; label: string }[] =>
  Object.entries(roomLayouts(game.world)[placeId] ?? {}).flatMap(([room, r]) =>
    r.pieces.flatMap((piece) => {
      if (!piece.fallen || piece.hidden) return [];
      const plain = piece.of.charAt(0).toUpperCase() + piece.of.slice(1).replace(/-/g, ' ');
      const name = piece.own ? furnitureDefOf<FurnitureDef>(game, piece.of)?.name : undefined;
      return [{ room, piece, label: piece.own ? furnitureLabel(game, piece.of, name ?? plain) : plain }];
    }),
  );
/** Put a fallen piece up again, where there is room for it. False when nothing lies there. */
export function standUp(game: Game, placeId: Id, roomId: string, key: string): boolean {
  const room = roomLayout(game.world, placeId, roomId);
  const p = room?.pieces.find((q) => q.key === key);
  if (!room || !p?.fallen) return false;
  const taken = room.pieces.filter((q) => q !== p && takesFloor(q));
  const at = roomToStand(p, room, taken) ?? uprightOf(p);
  game.emit('home.nudge', { place: placeId, room: roomId, moves: [{ key, ...at, ...((p.y ?? 0) > 0 ? { y: 0 } : {}) }] });
  return true;
}

export function registerArranging(api: ModApi): void {
  // In the views where one walks about they stand it up themselves, if they are strong enough. This always works, and takes its time.
  api.action({
    id: 'home.stand-up',
    label: 'Stand up what fell over',
    category: 'Home',
    urgency: () => 0,
    visible: (ctx) => !!ctx.actor.isPlayer && fallenIn(ctx.game, ctx.actor.location).length > 0,
    available: (ctx) => whyNotArrange(ctx.game, ctx.actor.id, ctx.actor.location) ?? true,
    variants: (ctx) => fallenIn(ctx.game, ctx.actor.location).map((f) => ({ key: `${f.room}|${f.piece.key}`, label: `Stand up: ${f.label}` })),
    minutes: 5,
    perform(ctx) {
      const [room, key] = (ctx.variant?.key ?? '').split('|');
      const it = fallenIn(ctx.game, ctx.actor.location).find((f) => f.room === room && f.piece.key === key);
      if (!it || !standUp(ctx.game, ctx.actor.location, it.room, it.piece.key)) return;
      ctx.game.narrate(`Bit by bit you get it up again: ${it.label.toLowerCase()}.`, 'info');
    },
  });
  api.worldOption({
    id: ARRANGE_WHERE,
    anytime: true,
    label: 'Arrange rooms',
    type: 'select',
    default: 'own',
    description: 'Where you can move furniture about: in places that are yours, or in any room you can walk into.',
    options: [
      { value: 'own', label: 'In my own places' },
      { value: 'anywhere', label: 'Anywhere' },
    ],
  });
  api.worldOption({
    id: PUSHING,
    anytime: true,
    label: 'Moving furniture by hand',
    type: 'select',
    default: 'real',
    description: 'Take hold of furniture to drag, turn or lift it. Like real life: a full wardrobe hardly moves. Easy: everything is light.',
    options: [
      { value: 'real', label: 'Like real life' },
      { value: 'easy', label: 'Easy' },
      { value: 'off', label: 'Off' },
    ],
  });

  type World = Game['world'];
  /** What lay on a piece goes where the piece went. */
  const movePiles = (world: World, piles: readonly MovedPile[] | undefined) => {
    const now = world.flags.groundItems as unknown as
      Record<string, { x?: number; z?: number; turns?: number; tilt?: readonly number[] }> | undefined;
    if (!now || !piles?.length) return;
    const next = { ...now };
    for (const { id, x, z, turns, tilt: lies } of piles) {
      if (!Object.hasOwn(next, id)) continue;
      const tilt = cleanTilt(lies);
      next[id] = { ...next[id], x, z, ...(turns === undefined ? {} : { turns }), ...(tilt ? { tilt } : {}) };
    }
    world.flags.groundItems = next as never;
  };
  api.event<{ place: Id; room: string; layout: RoomArrangement | null; piles?: MovedPile[] }>({
    id: 'home.arrange',
    reduce(world, d) {
      const at = ((world.flags.furnitureRooms as Record<string, Record<string, string>> | undefined) ?? {})[d.place];
      const was = roomLayout(world, d.place, d.room);
      const own = (d.layout ?? was)?.pieces.filter((p) => p.own) ?? [];
      // Each thing is still known by its room as well, for whoever only asks that.
      if (own.length) {
        const rooms = { ...at };
        for (const p of own) rooms[p.of] = d.room;
        world.flags.furnitureRooms = { ...(world.flags.furnitureRooms as object | undefined), [d.place]: rooms } as never;
      }
      changeLayouts(world, d.place, (rooms) => {
        // Last in line, so that what there is too much of is taken from the other rooms last.
        delete rooms[d.room];
        if (!d.layout) return;
        rooms[d.room] = d.layout;
        const have = ((world.flags.furniture as Record<string, string[]> | undefined) ?? {})[d.place] ?? [];
        for (const id of new Set(own.map((p) => p.of))) dropExtra(rooms, id, have.filter((x) => x === id).length);
      });
      movePiles(world, d.piles);
    },
    describe: () => null,
  });
  api.event<{ place: Id; room: string; moves: RoomPieceMove[]; piles?: MovedPile[] }>({
    id: 'home.nudge',
    noise: true,
    reduce(world, d) {
      changeLayouts(world, d.place, (rooms) => {
        const room = rooms[d.room];
        if (!room) return;
        const to = new Map(d.moves.map((m) => [m.key, m]));
        rooms[d.room] = { ...room, pieces: room.pieces.map((p) => (to.has(p.key) && !p.fixed ? movedTo(p, to.get(p.key)!) : p)) };
      });
      movePiles(world, d.piles);
    },
    describe: () => null,
  });
}

/** Everything set up in a place that isn't in any arranged room: it finds its own spot. */
export const looseIn = (game: Game, placeId: Id, roomId: string): string[] =>
  furnitureAt(game, placeId).length
    ? roomFurniture(game, placeId)
        .filter((f) => f.roomId === roomId && !f.key)
        .map((f) => f.id)
    : [];
