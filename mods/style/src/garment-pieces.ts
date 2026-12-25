import { owns } from '@lifesim/engine';
import type { Character, Content, EquipmentDef, Game, GarmentDef, Id, ModApi, World } from '@lifesim/engine';
import {
  carriedBagsOf,
  floorplanOfPlace,
  floorplanDoorPath,
  floorplanDoorRoutes,
  type FloorplanDoor,
  applyRoomEntry,
  defaultSpotOfRoom,
  roomFurniture,
  currentRoomOf,
  roomsOfPlace,
  npcLocationOf,
  routineSpot,
  syncEncumbrance,
} from '@lifesim/mod-core-life';

// Counts remain the inventory and storage API. A room piece is outside both.
// The first carried copy is the one referenced by a legacy worn slot.
type Piece = {
  surface?: string;
  look?: PieceLook;
  serial: number;
  item: Id;
  kind: 'person' | 'container' | 'floor';
  at: Id;
  interior?: string;
  owner?: Id;
  /** See upkeep.ts. */
  dirt?: number;
  wear?: number;
  damp?: number;
  stains?: Record<Id, { much: number; at: number }>;
};
export type PieceRecord = Piece;
type Index = { next: number; pieces: Piece[] };
type Movement = { who: Id; from: string; to: string; item: Id; qty: number; wornSerial?: number };
const key = 'style.garments';
const action = 'style.move-piece';
const registry = (content: Content) => content.customRegistry<GarmentDef>('garments');
function shoulderBag(def?: EquipmentDef) {
  return def?.slot === 'bag' && def.carry && def.tags?.includes('shoulder-bag') ? def : undefined;
}
function pieceDefinition(content: Content, item: string) {
  return registry(content)?.get(item) ?? shoulderBag(content.customRegistry<EquipmentDef>('equipment')?.get(item));
}
export function indexShoulderBags(world: World, content: Content) {
  for (const def of content.customRegistry<EquipmentDef>('equipment')?.all() ?? []) if (shoulderBag(def)) sync(world, content, def.id);
}
function read(world: World): Index {
  return (world.flags[key] as Index | undefined) ?? { next: 1, pieces: [] };
}
export const pieceRecords = (world: World): Piece[] => read(world).pieces;
function containers(world: World) {
  return (world.flags.containers ?? {}) as Record<string, Record<string, number>>;
}
function worn(c: Character) {
  return (c.flags.worn ?? {}) as Record<string, string>;
}
function reconcile(index: Index, item: string, kind: 'person' | 'container', at: string, count: number) {
  const matches = index.pieces.filter((p) => p.item === item && p.at === at && p.kind === kind);
  // Imported counts outside the normal inventory range stay count-only.
  const size = Number.isSafeInteger(count) && count >= 0 && count <= 1000 ? count : 0;
  if (matches.length > size) {
    const excess = new Set(matches.slice(size));
    index.pieces = index.pieces.filter((p) => !excess.has(p));
  }
  for (let i = matches.length; i < size; i++) index.pieces.push({ serial: index.next++, item, kind, at });
}
function sync(world: World, content: Content, item: string, move?: Movement) {
  const def = pieceDefinition(content, item);
  if (!def) return;
  const index = read(world);
  const stock = containers(world);
  if (move && move.from !== move.to && move.qty > 0) {
    const source = move.from === 'person' ? move.who : move.from;
    const copies = index.pieces.filter((p) => p.item === item && p.at === source && p.kind === (move.from === 'person' ? 'person' : 'container'));
    const chosen = move.wornSerial ? copies.find((p) => p.serial === move.wornSerial) : undefined;
    // Generic storage moves spare copies first. An explicit wardrobe change
    // carries the identity of the actual coat back into the closet.
    for (const p of chosen ? [chosen] : copies.slice(-move.qty)) {
      p.kind = move.to === 'person' ? 'person' : 'container';
      p.at = move.to === 'person' ? move.who : move.to;
      // Appending keeps any previously worn copy first.
      index.pieces = [...index.pieces.filter((other) => other !== p), p];
    }
  }
  for (const c of Object.values(world.characters)) {
    const count = c.inventory[item] ?? 0;
    if (count || move?.who === c.id || index.pieces.some((p) => p.at === c.id && p.kind === 'person' && p.item === item)) {
      reconcile(index, item, 'person', c.id, count);
      if (count === 0 && !('carry' in def) && worn(c)[def.slot] === item) delete worn(c)[def.slot];
    }
  }
  const stores = new Set([...Object.keys(stock), ...index.pieces.filter((p) => p.kind === 'container' && p.item === item).map((p) => p.at)]);
  for (const id of stores) reconcile(index, item, 'container', id, stock[id]?.[item] ?? 0);
  if (index.next > 1) world.flags[key] = index;
}
export function indexGarments(world: World, content: Content) {
  for (const def of registry(content)?.all() ?? []) sync(world, content, def.id);
}
export function carriedSerial(game: Game, who: Id, item: Id) {
  return read(game.world).pieces.find((p) => p.kind === 'person' && p.at === who && p.item === item)?.serial;
}

export type PieceLook = { topStyle: string; outfitColor: string; leftCuffPct: number; rightCuffPct: number; jacketOpenPct: number };
function validLook(v: PieceLook) {
  return (
    !!v &&
    typeof v.topStyle === 'string' &&
    /^[a-z][a-z0-9.:-]{0,80}$/.test(v.topStyle) &&
    typeof v.outfitColor === 'string' &&
    /^[a-z][a-z0-9-]{0,31}$/.test(v.outfitColor) &&
    [v.leftCuffPct, v.rightCuffPct, v.jacketOpenPct].every((x) => Number.isInteger(x) && x >= 0 && x <= 100)
  );
}
export function migratePieceLooks(world: World) {
  for (const p of read(world).pieces) if (p.look !== undefined && !validLook(p.look)) delete p.look;
}
type LookChange = { who: Id; serial: number; item: Id; look: PieceLook | null };
function writable(world: World, change: LookChange) {
  const { who, serial, item } = change;
  if (who !== world.playerId || !(world.characters[who]?.inventory[item]! > 0)) return;
  return read(world).pieces.find((p) => p.kind === 'person' && p.at === who && p.serial === serial && p.item === item);
}
/** The Studio adapter validates catalog and profile availability before this call.
 * Replay never needs a UI provider. Only the five public outfit fields are copied. */
export function recordPieceLook(game: Game, serial: number, item: string, look: PieceLook | null) {
  const who = game.player.id;
  if (
    !writable(game.world, { who, serial, item, look }) ||
    registry(game.content)?.get(item)?.slot !== 'outerwear' ||
    (look !== null && !validLook(look))
  )
    return false;
  const data = look && {
    topStyle: look.topStyle,
    outfitColor: look.outfitColor,
    leftCuffPct: look.leftCuffPct,
    rightCuffPct: look.rightCuffPct,
    jacketOpenPct: look.jacketOpenPct,
  };
  game.emit('style.piece-look', { who, serial, item, look: data });
  return true;
}

// A surface is an optional address within an existing room location. A missing
// surface always falls back to the floor, including after a content pack change.
export type GarmentSurface = { id: string; label: string; height: number; furniture?: { slot: string; index: number } };
const validSurface = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(id);
export function migratePieceSurfaces(world: World) {
  for (const piece of read(world).pieces) if (piece.kind !== 'floor' || !validSurface(piece.surface)) delete piece.surface;
}
function surfaces(room: ReturnType<typeof currentRoomOf>) {
  const list: GarmentSurface[] = [];
  if (!room) return list;
  // Room packs can mark individual stable spots. They take priority over defaults.
  for (const spot of room.spots ?? []) {
    if (!spot.tags?.includes('garment-surface') || !validSurface(spot.id) || !spot.name.trim() || list.some((s) => s.id === spot.id)) continue;
    list.push({ id: spot.id, label: spot.name, height: spot.tags.includes('high') ? 0.94 : 0.8 });
  }
  if (list.length) return list;
  const tags = room.tags ?? [];
  if (tags.includes('desk')) list.push({ id: 'desk', label: 'Desk', height: 0.78 });
  else if (tags.includes('bed')) list.push({ id: 'dresser', label: 'Dresser', height: 0.9 });
  else if (tags.includes('kitchen')) list.push({ id: 'counter', label: 'Counter', height: 0.94 });
  else if (tags.includes('relax')) list.push({ id: 'console', label: 'Console table', height: 0.82 });
  return list;
}
function supports(game: Game, room: ReturnType<typeof currentRoomOf>) {
  const list = surfaces(room);
  if (!room || !game.player.homeId) return list;
  const pieces = roomFurniture<{ id: string; slot: string; name: string; garmentHeight?: number }>(game, game.player.homeId).filter(
    (f) => f.roomId === room.id,
  );
  for (const [index, f] of pieces.entries()) {
    const height = f.def.garmentHeight,
      id = 'home:' + f.id;
    if (typeof height !== 'number' || !Number.isFinite(height) || height < 0.7 || height > 1 || !validSurface(id) || list.some((s) => s.id === id))
      continue;
    list.push({ id, label: f.label, height, furniture: { slot: f.slot, index } });
  }
  return list;
}
export function garmentSurfaces(game: Game, roomId?: string) {
  const me = game.player;
  if (me.homeId !== me.location || !owns(game.place(me.location), me.id)) return [];
  const room = roomId === undefined ? currentRoomOf(game) : roomsOfPlace(game.place(me.location)).find((r) => r.id === roomId);
  return supports(game, room).map((s) => ({
    ...s,
    occupied: read(game.world).pieces.some(
      (p) => p.kind === 'floor' && p.owner === me.id && p.at === me.location && p.interior === room?.id && p.surface === s.id,
    ),
  }));
}
// Room packs can close a passage to a bulky load on either side.
function garmentPlan(game: Game) {
  const me = game.player;
  if (me.homeId !== me.location || !owns(game.place(me.location), me.id)) return;
  const layout = floorplanOfPlace(game.place(me.location)),
    source = currentRoomOf(game);
  if (!layout || !source) return;
  const rooms = new Map(layout.rooms.map((r) => [r.room.id, r.room]));
  // Ambiguous addresses cannot safely identify a destination or form a unique action key.
  if (rooms.size !== layout.rooms.length || layout.rooms.some((r) => !r.room.id?.trim())) return;
  const closed = (a: string, b: string) => rooms.get(a)?.tags?.some((tag) => tag === 'garment-door-closed' || tag === 'garment-door-closed:' + b);
  const allowed = (d: FloorplanDoor) => !closed(d.a, d.b) && !closed(d.b, d.a);
  return { layout, source, allowed };
}
// Alternatives are for physical previews only. The gameplay menu pays
// for one ordinary reachability check per destination.
export function* garmentDoorRoutes(game: Game, destination: string) {
  const plan = garmentPlan(game);
  if (plan) yield* floorplanDoorRoutes(plan.layout, plan.source.id, destination, plan.allowed);
}
export function garmentRooms(game: Game) {
  const plan = garmentPlan(game);
  if (!plan) return [];
  const { layout, source, allowed } = plan;
  return layout.rooms
    .filter((r) => r.room.id !== source.id)
    .map(({ room }) => ({
      id: room.id,
      name: room.name,
      doors: floorplanDoorPath(layout, source.id, room.id, allowed),
      targets: garmentSurfaces(game, room.id),
    }));
}
export type PieceMove = {
  destination?: string;
  surface?: string;
  serial: number;
  item: Id;
  mode: 'deliver' | 'relocate' | 'place' | 'collect' | 'wear' | 'give';
  recipient?: Id;
};
export function garmentPieces(game: Game) {
  const me = game.player;
  if (!registry(game.content) || !game.content.actions.get(action)) return [];
  const activeBag = carriedBagsOf(game.content, me).chosenBag?.id;
  return read(game.world).pieces.flatMap((p) => {
    if (p.kind === 'container' || (p.kind === 'person' ? p.at !== me.id : p.owner !== me.id)) return [];
    const def = pieceDefinition(game.content, p.item);
    if (!def) return [];
    const bag = 'carry' in def;
    const equipped = p.kind === 'person' && (bag ? activeBag : worn(me)[def.slot]) === p.item && carriedSerial(game, me.id, p.item) === p.serial;
    const interior = p.kind === 'floor' && p.at === me.homeId ? roomsOfPlace(game.world.places[p.at]).find((r) => r.id === p.interior) : undefined;
    const here = p.kind === 'floor' && me.location === me.homeId && (!interior || currentRoomOf(game)?.id === interior.id);
    return [
      {
        ...p,
        ...(p.look ? { look: { ...p.look } } : {}),
        label: def.label,
        slot: def.slot,
        bag,
        equipped,
        here,
        roomName: interior?.name ?? 'Home',
        support: p.surface && interior ? supports(game, interior).find((s) => s.id === p.surface) : undefined,
      },
    ];
  });
}
function blocked(
  game: Game,
  m: PieceMove,
  piece = garmentPieces(game).find((p) => p.serial === m.serial && p.item === m.item),
  availableSurfaces?: ReturnType<typeof garmentSurfaces>,
  destinations?: ReturnType<typeof garmentRooms>,
) {
  const me = game.player,
    room = game.place(me.location);
  if (!piece) return 'This garment is no longer available.';
  const home = owns(room, me.id) && me.homeId === room.id;
  if (m.mode === 'wear' || m.mode === 'collect') {
    if (piece.kind !== 'floor' || piece.owner !== me.id) return 'That garment is no longer on the floor.';
    // A move to another home must not strand the owner's belongings.
    if (!home) return 'Return to your home to collect this garment.';
    if (!piece.here) return 'Go to ' + piece.roomName + ' to pick it up.';
    if (m.mode === 'wear' && !piece.bag && worn(me)[piece.slot]) return 'Free the clothing slot first.';
    return;
  }
  if (m.mode === 'relocate' || m.mode === 'deliver') {
    if (!home || piece.kind !== 'floor' || !piece.here || piece.owner !== me.id || piece.at !== room.id || piece.interior !== currentRoomOf(game)?.id)
      return 'Pick up the garment in its original room.';
    if (m.mode === 'deliver') {
      const dest = (destinations ?? garmentRooms(game)).find((r) => r.id === m.destination);
      if (!dest?.doors?.length) return 'No open doorway route for this garment.';
      availableSurfaces = dest.targets;
    } else if (piece.support?.id === m.surface) return 'Already here.';
  } else if (piece.kind !== 'person' || game.has(me.id, m.item) < 1) return 'Pick up the garment first.';
  if (m.mode === 'place' || m.mode === 'relocate' || m.mode === 'deliver') {
    if (!home) return 'Place garments inside your own home.';
    if (m.surface === undefined) return;
    const target = (availableSurfaces ?? garmentSurfaces(game)).find((s) => s.id === m.surface);
    if (!target) return 'That surface is unavailable.';
    if (target.occupied) return 'Pick up the garment already on this surface first.';
    return;
  }
  if (piece.equipped) return 'Take this off before offering it.';
  const other = m.recipient && game.world.characters[m.recipient];
  if (!other || other.isPlayer || other.id === me.id || other.location !== me.location || !game.rel(me.id, other.id).flags.knowsName)
    return 'Choose someone you know who is here.';
  const location = npcLocationOf(game, room, other.id);
  if (location && location.roomId !== currentRoomOf(game)?.id) return 'Join ' + other.name + ' in ' + location.room.name + '.';
  const shift = routineSpot(other, game.world.time);
  if (other.activity || location?.busy || (shift?.busy && shift.at === other.location)) return other.name + ' is busy.';
  if (
    !game.rel(other.id, me.id).flags.knowsName ||
    game.axis(other.id, me.id, 'rel.affection') < 0 ||
    game.axis(other.id, me.id, 'rel.tension') >= 30 ||
    game.axis(other.id, me.id, 'rel.trust') < 0
  )
    return other.name + ' declines the gift.';
}
// Validate the projected row once per variant. The engine rebuilds variants
// on perform and the action checks the live serial again before emitting.
type Choice = { key: string; label: string; data: PieceMove; unavailable: string | undefined };
function choices(game: Game) {
  const me = game.player;
  const list: Choice[] = [];
  const targets = garmentSurfaces(game);
  let destinations: ReturnType<typeof garmentRooms> | undefined;
  for (const p of garmentPieces(game)) {
    const add = (mode: PieceMove['mode'], label: string, recipient?: Id, surface?: string, destination?: string) => {
      const data: PieceMove = {
        ...(destination ? { destination } : {}),
        serial: p.serial,
        item: p.item,
        mode,
        ...(recipient ? { recipient } : {}),
        ...(surface ? { surface } : {}),
      };
      const stamp = [
        p.serial,
        mode,
        ...(destination ? [encodeURIComponent(destination)] : []),
        encodeURIComponent(recipient ?? surface ?? ''),
        encodeURIComponent(me.location),
        game.log.at(-1)?.seq ?? 0,
      ].join(':');
      list.push({ key: stamp, label, data, unavailable: blocked(game, data, p, targets, destinations) });
    };
    if (p.kind === 'floor') {
      add('collect', 'Pick up ' + p.label);
      add('wear', 'Pick up and wear ' + p.label);
      if (p.here) {
        if (p.support) add('relocate', 'Move ' + p.label + ' to the floor');
        for (const target of targets)
          if (target.id !== p.support?.id) add('relocate', 'Move ' + p.label + ' to ' + target.label, undefined, target.id);
        destinations ??= garmentRooms(game);
        for (const dest of destinations) {
          for (const t of [...dest.targets, { id: undefined, label: 'Floor' }])
            add('deliver', 'Carry ' + p.label + ' to ' + dest.name + ' · ' + t.label, undefined, t.id, dest.id);
        }
      }
    } else {
      add('place', (p.equipped ? 'Take off and place ' : 'Place ') + p.label + ' at home');
      for (const target of targets) add('place', 'Place ' + p.label + ' on ' + target.label, undefined, target.id);
      if (!p.equipped)
        for (const other of game.presentAt(me.location, me.id)) {
          if (!other.isPlayer && game.rel(me.id, other.id).flags.knowsName)
            add('give', 'Give ' + p.label + ' #' + p.serial + ' to ' + other.name, other.id);
        }
    }
  }
  return list;
}
export function garmentMoves(game: Game) {
  if (!garmentPieces(game).length) return [];
  return game.options(game.player.id, { action }).map((o) => ({ ...o, move: o.data as PieceMove }));
}
export function registerGarmentPieces(api: ModApi) {
  api.event<LookChange>({
    id: 'style.piece-look',
    reduce(world, change) {
      const p = writable(world, change);
      if (!p) return;
      if (change.look === null) delete p.look;
      else if (validLook(change.look)) p.look = { ...change.look };
    },
  });
  // Hooks issue recorded events. Replay invokes only reducers.
  api.event<{ item: Id; move?: Movement }>({
    id: 'style.index-stock',
    noise: true,
    reduce(world, data, content) {
      sync(world, content, data.item, data.move);
    },
  });
  for (const type of ['item.add', 'storage.adjust', 'storage.transfer', 'character.add']) {
    api.on(type, (ev, game) => {
      const items = type === 'character.add' ? Object.keys(ev.data.character.inventory) : [ev.data.item];
      for (const item of items)
        if (pieceDefinition(game.content, item)) game.emit('style.index-stock', { item, ...(type === 'storage.transfer' ? { move: ev.data } : {}) });
    });
  }
  // Removing a support releases its load in the original room. Record the
  // release so buying the same furniture later cannot reclaim that garment.
  api.event<{ place: Id; serial: number; surface: string }>({
    id: 'style.detach-surface',
    noise: true,
    reduce(world, { place, serial, surface }) {
      const p = read(world).pieces.find((row) => row.serial === serial);
      if (p?.kind === 'floor' && p.at === place && p.surface === surface) delete p.surface;
    },
  });
  for (const type of ['home.unfurnish', 'home.placeInRoom'])
    api.on(type, (ev, game) => {
      const { place, item, room } = ev.data;
      for (const p of read(game.world).pieces)
        if (p.kind === 'floor' && p.at === place && p.surface === 'home:' + item && p.interior !== room)
          game.emit('style.detach-surface', { place, serial: p.serial, surface: p.surface });
    });
  api.event<PieceMove & { spot?: string; who: Id; room: Id; interior?: string }>({
    id: 'style.move-piece',
    reduce(world, m, content) {
      const me = world.characters[m.who],
        index = read(world);
      const p = index.pieces.find((row) => row.serial === m.serial && row.item === m.item);
      const def = pieceDefinition(content, m.item);
      if (!me || !p || !def || me.location !== m.room || me.id !== world.playerId) return;
      const bag = 'carry' in def;
      const slots = worn(me);
      const home = me.homeId === m.room && owns(world.places[m.room], me.id);
      if (m.mode === 'collect' || m.mode === 'wear') {
        if (!home || p.kind !== 'floor' || p.owner !== me.id || (m.mode === 'wear' && !bag && slots[def.slot])) return;
        p.kind = 'person';
        p.at = me.id;
        delete p.owner;
        delete p.interior;
        delete p.surface;
        me.inventory[p.item] = (me.inventory[p.item] ?? 0) + 1;
        if (m.mode === 'wear') {
          index.pieces = [p, ...index.pieces.filter((other) => other !== p)];
          if (bag) me.flags.activeBag = p.item;
          else me.flags.worn = { ...slots, [def.slot]: p.item };
        } else index.pieces = [...index.pieces.filter((other) => other !== p), p];
        return;
      }
      if (m.mode === 'relocate' || m.mode === 'deliver') {
        if (!home || p.kind !== 'floor' || p.owner !== me.id || p.at !== m.room || p.interior !== m.interior) return;
        const to = m.mode === 'deliver' ? m.destination : m.interior;
        if (m.mode === 'deliver' && (!to || to === m.interior || !m.interior)) return;
        if (
          m.surface !== undefined &&
          (!validSurface(m.surface) ||
            !to ||
            index.pieces.some((other) => other.kind === 'floor' && other.at === m.room && other.interior === to && other.surface === m.surface))
        )
          return;
        if (m.surface === undefined) delete p.surface;
        else p.surface = m.surface;
        if (m.mode === 'deliver' && to) {
          p.interior = to;
          applyRoomEntry(world, { place: m.room, room: to, spot: m.spot });
        }
        return;
      }
      if (p.kind !== 'person' || p.at !== me.id || !(me.inventory[p.item]! > 0)) return;
      const equipped =
        (bag ? carriedBagsOf(content, me).chosenBag?.id : slots[def.slot]) === p.item &&
        index.pieces.find((other) => other.kind === 'person' && other.at === me.id && other.item === p.item) === p;
      if (m.mode === 'give') {
        const other = m.recipient && world.characters[m.recipient];
        if (equipped || !other || other.id === me.id || other.location !== m.room) return;
        other.inventory[p.item] = (other.inventory[p.item] ?? 0) + 1;
        p.at = other.id;
        index.pieces = [...index.pieces.filter((other) => other !== p), p];
      } else if (home && m.mode === 'place') {
        if (m.surface !== undefined) {
          if (
            !validSurface(m.surface) ||
            !m.interior ||
            index.pieces.some(
              (other) => other.kind === 'floor' && other.at === m.room && other.interior === m.interior && other.surface === m.surface,
            )
          )
            return;
          p.surface = m.surface;
        }
        if (equipped) {
          if (!bag) delete slots[def.slot];
          else if (me.flags.activeBag === p.item && me.inventory[p.item] === 1) delete me.flags.activeBag;
        }
        p.kind = 'floor';
        p.at = m.room;
        p.owner = me.id;
        if (m.interior) p.interior = m.interior;
      } else return;
      const remaining = me.inventory[p.item]! - 1;
      if (remaining === 0) delete me.inventory[p.item];
      else me.inventory[p.item] = remaining;
    },
  });
  api.action({
    id: action,
    label: 'Move a garment',
    category: 'Clothes',
    listed: false,
    visible: (ctx) => ctx.actor.id === ctx.game.player.id,
    variants: (ctx) => choices(ctx.game),
    available: (ctx) => (ctx.variant as Choice).unavailable ?? true,
    minutes: 0,
    perform(ctx) {
      const m = ctx.variant!.data as PieceMove;
      if (blocked(ctx.game, m)) return;
      const interior = currentRoomOf(ctx.game)?.id;
      const spot = m.destination ? defaultSpotOfRoom(roomsOfPlace(ctx.place).find((r) => r.id === m.destination))?.id : undefined;
      ctx.game.emit(action, { ...m, ...(spot ? { spot } : {}), who: ctx.actor.id, room: ctx.actor.location, ...(interior ? { interior } : {}) });
      syncEncumbrance(ctx.game, ctx.actor.id);
      ctx.game.narrate(ctx.variant!.label + '.', 'info');
    },
  });
}
