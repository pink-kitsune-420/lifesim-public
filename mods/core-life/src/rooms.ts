// Interior Rooms system: gives homes and indoor venues navigable sub-rooms (Living Room, Kitchen,
// Bedroom, Bathroom, Espresso Counter, Study Alcoves, etc.) with instant switching, automatic room-stepping
// on contextual actions, and full Pack v2 extensibility — without inflating travel maps or breaking schedules.

import { type Game, type World, type Id, type ModApi, type Place, type RoomDef, type RoomSpotDef, type RoomSpotPosture, owns } from '@lifesim/engine';
import { externalFurnitureById } from './bio-extensions';
import { furnitureBookOf, furnitureFromDesign, ownedDesigns, type FurnitureDesign } from './furniture-design';
import { residentDoing } from './living';
import { roomLayouts } from './room-arrangement';

/** Resolve the natural default room inside `place` for a furniture/appliance slot. */
export function defaultRoomForFurniture(place: Place | undefined, def: { slot: string }): string {
  const rooms = roomsOfPlace(place);
  if (!rooms.length) return 'living';
  const pick = (...tags: string[]) => rooms.find((r) => tags.some((t) => r.id === t || r.kind === t || r.tags?.includes(t)))?.id;
  switch (def.slot) {
    case 'bed':
    case 'closet':
    case 'dresser':
      return pick('bedroom', 'bed') ?? rooms[0]!.id;
    case 'kitchen':
    case 'mixer':
    case 'dishwasher':
    case 'pantry':
    case 'fridge':
    case 'counter':
      return pick('kitchen', 'cook') ?? rooms[0]!.id;
    case 'desk':
      return pick('study', 'bedroom', 'living') ?? rooms[0]!.id;
    default:
      return pick('living', 'cottage', 'lounge') ?? rooms[0]!.id;
  }
}

/**
 * What a piece of furniture is, wherever it came from: the game and its packs, something the player designed (kept in
 * the save), or an add-on. Everything that asks about placed furniture asks here.
 */
export function furnitureDefOf<T extends { id: string; slot: string; name: string }>(game: Game, id: string, actorAge?: number): T | undefined {
  const known = game.content.customRegistry<T>('furniture')?.get(id);
  if (known) return known;
  const own = Object.hasOwn(ownedDesigns(game.world), id) ? ownedDesigns(game.world)[id] : undefined;
  if (own) return furnitureFromDesign(own.design, furnitureBookOf(game.content), own.paid) as unknown as T;
  const age = actorAge ?? game.world.characters[game.world.playerId]?.age;
  return externalFurnitureById(id, age)?.def as unknown as T | undefined;
}

/** What it is called on a label: "Oak bench". */
export const furnitureLabel = (game: Game, id: string, fallback: string): string =>
  game.content.items.get(id)?.label ??
  ownedDesigns(game.world)[id]?.design.name ??
  externalFurnitureById(id, game.world.characters[game.world.playerId]?.age)?.label ??
  fallback;

/** The design of a placed piece, when it has one. */
export const designOf = (def: unknown): FurnitureDesign | undefined => (def as { design?: FurnitureDesign } | undefined)?.design;

/**
 * What is set up in a place and which room each thing is in, once for each there is. `key`: its name in a room somebody
 * has arranged; without one it stands wherever there is space for it.
 */
export function roomFurniture<T extends { id: string; slot: string; name: string }>(game: Game, placeId: Id) {
  const place = game.world.places[placeId];
  const rooms = roomsOfPlace(place);
  const validRooms = new Set(rooms.map((r) => r.id));
  const roomMap = ((game.world.flags.furnitureRooms as Record<string, Record<string, string>> | undefined) ?? {})[placeId] ?? {};

  const arranged = new Map<string, { room: string; key: string }[]>();
  for (const [room, { pieces }] of Object.entries(roomLayouts(game.world)[placeId] ?? {}))
    if (validRooms.has(room))
      for (const p of pieces) if (p.own && !p.hidden) arranged.set(p.of, [...(arranged.get(p.of) ?? []), { room, key: p.key }]);

  const out: { id: string; name: string; label: string; slot: string; roomId: string; key?: string; def: T }[] = [];
  for (const id of ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[placeId] ?? []) {
    const def = furnitureDefOf<T>(game, id);
    if (!def) continue;
    const at = arranged.get(id)?.shift();
    const assigned = roomMap[id];
    const roomId = at?.room ?? (assigned && validRooms.has(assigned) ? assigned : defaultRoomForFurniture(place, def));
    const label = furnitureLabel(game, id, def.name);
    out.push({ id, label, name: def.name, slot: def.slot, roomId, ...(at ? { key: at.key } : {}), def });
  }
  return out;
}

const INDOOR_KINDS = new Set([
  'home',
  'cafe',
  'pub',
  'library',
  'gym',
  'dojo',
  'shop',
  'clothes-shop',
  'furniture-shop',
  'pharmacy',
  'bank',
  'office',
  'clinic',
  'hospital',
  'hostel',
  'college',
  'laundrette',
  'takeaway',
  'warehouse',
  'driving-school',
  'market',
  'car-lot',
]);

/** Whether a place represents an indoor interior that can hold rooms. */
export function isInteriorPlace(place: Place | undefined): boolean {
  if (!place) return false;
  if (place.rooms && place.rooms.length > 0) return true;
  if (place.viewpoint === 'interior') return true;
  if (place.viewpoint === 'exterior') return false;
  return INDOOR_KINDS.has(place.kind);
}

/** Resolve explicit `place.rooms` or synthesize realistic default rooms from `place.kind` and `place.tags`. */
export function roomsOfPlace(place: Place | undefined): RoomDef[] {
  if (!place || !isInteriorPlace(place)) return [];
  if (place.rooms && place.rooms.length > 0) return place.rooms;

  const isCottage = place.tags.includes('cottage') || /cottage/i.test(place.name);
  const isLargerHome = /two-bed|house|cottage|loft|attic/i.test(place.name);

  if (place.kind === 'home' || place.tags.includes('home')) {
    const rooms: RoomDef[] = [
      {
        id: 'living',
        name: isCottage ? 'Front Parlour' : 'Living Room',
        kind: isCottage ? 'cottage' : 'living',
        description: isCottage
          ? 'Low timber beams, a stone hearth, and a sunlit window looking toward the sea.'
          : 'A quiet front room with soft daylight across the floor, seating, and a television corner.',
        tags: ['tv', 'relax', 'social'],
      },
      {
        id: 'kitchen',
        name: 'Kitchen',
        kind: 'kitchen',
        description: 'Stovetop range, butcher-block counter, steel sink, and pantry shelves stocked with everyday staples.',
        tags: ['kitchen', 'cook', 'food'],
      },
      {
        id: 'bedroom',
        name: 'Bedroom',
        kind: 'bedroom',
        description: 'Warm bedside lamp, neatly made bed, and wardrobe space tucked away from street noise.',
        tags: ['bed', 'sleep', 'clothes'],
      },
      {
        id: 'bathroom',
        name: 'Bathroom',
        kind: 'bathroom',
        description: 'Clean ceramic tiles, porcelain sink, oval mirror, and a hot shower stall.',
        tags: ['shower', 'hygiene'],
      },
    ];
    if (isLargerHome) {
      rooms.push({
        id: 'study',
        name: 'Study & Desk',
        kind: 'study',
        description: 'A calm writing desk by the window with bookshelves and space for focused projects.',
        tags: ['desk', 'study', 'work'],
      });
    }
    // A flat is all on one floor; a house has its bedrooms upstairs.
    if (isCottage || /house|loft/i.test(place.name)) for (const r of rooms) if (r.id !== 'living' && r.id !== 'kitchen') r.level = 1;
    return rooms;
  }

  if (place.kind === 'cafe' || place.tags.includes('cafe')) {
    return [
      {
        id: 'counter',
        name: 'Espresso Counter',
        kind: 'counter',
        description: 'Warm steam from the brass espresso machine, chalkboard menus, and fresh pastries under glass.',
        tags: ['order', 'coffee', 'work'],
      },
      {
        id: 'lounge',
        name: 'Window Seating',
        kind: 'lounge',
        description: 'Sun-dappled timber tables, trailing potted plants, and quiet corners for reading or catching up.',
        tags: ['social', 'study', 'relax'],
      },
      {
        id: 'patio',
        name: 'Back Courtyard',
        kind: 'patio',
        description: 'Sheltered brick-walled courtyard with café chairs and overhead string lights.',
        tags: ['social', 'relax'],
      },
    ];
  }

  if (place.kind === 'pub' || place.tags.includes('bar')) {
    return [
      {
        id: 'bar',
        name: 'Main Bar',
        kind: 'bar',
        description: 'Polished oak bar top, brass beer taps, amber pendant lights, and easy conversation.',
        tags: ['bar', 'order', 'social'],
      },
      {
        id: 'booths',
        name: 'Corner Booths',
        kind: 'lounge',
        description: 'Deep leather-trimmed booths tucked beneath framed local prints.',
        tags: ['social', 'relax'],
      },
      {
        id: 'games',
        name: 'Back Room & Boards',
        kind: 'games',
        description: 'Wood-paneled nook with a brass-lit dartboard oche, board-game tables, and worn corner benches.',
        tags: ['games', 'social'],
      },
      {
        id: 'cellar',
        name: 'Beer Cellar',
        kind: 'cellar',
        level: -1,
        description: 'Cool brick, rows of kegs and the drip of a pipe nobody has ever found.',
        tags: ['cellar'],
      },
    ];
  }

  if (place.kind === 'library' || place.tags.includes('library')) {
    return [
      {
        id: 'stacks',
        name: 'Main Reading Hall',
        kind: 'stacks',
        description: 'Tall timber bookcases, arched windows, and long oak tables lined with green reading lamps.',
        tags: ['books', 'study'],
      },
      {
        id: 'study',
        name: 'Quiet Study Alcoves',
        level: 1,
        kind: 'study',
        description: 'Hushed wooden carrels and reference desks for uninterrupted reading and writing.',
        tags: ['study', 'desk', 'work', 'roof'],
      },
    ];
  }

  if (place.kind === 'dojo' || place.tags.includes('dojo') || place.tags.includes('martial-arts')) {
    return [
      {
        id: 'tatami',
        name: 'Main Tatami & Sparring Mats',
        kind: 'mats',
        description: 'Spring-mounted tatami mats, bowing wall, and open floor for BJJ, Judo, Karate, and Taekwondo.',
        tags: ['dojo', 'martial-arts', 'workout', 'fitness'],
      },
      {
        id: 'bags',
        name: 'Heavy Bag & Boxing Floor',
        kind: 'ring',
        description: 'Hanging leather heavy bags, raised boxing ring, focus mitts, and Thai pads.',
        tags: ['dojo', 'martial-arts', 'workout', 'fitness'],
      },
      {
        id: 'studio',
        name: 'Forms & Mobility Hall',
        kind: 'studio',
        description: 'Polished timber floor, full-length mirrors, and cork yoga mats for kata, forms, and stretching.',
        tags: ['studio', 'workout', 'fitness'],
      },
      {
        id: 'locker',
        name: 'Changing Room & Showers',
        kind: 'locker',
        description: 'Cedar benches, gear lockers, belt cubbies, and warm tiled shower stalls.',
        tags: ['shower', 'hygiene'],
      },
    ];
  }

  if (place.kind === 'gym' || place.tags.includes('gym')) {
    return [
      {
        id: 'weights',
        name: 'Weights & Floor',
        kind: 'weights',
        description: 'Rubber gym matting, squat racks, dumbbell benches, and bright mirrored walls.',
        tags: ['workout', 'fitness'],
      },
      {
        id: 'cardio',
        name: 'Cardio Deck',
        kind: 'cardio',
        description: 'Row of treadmills, rowing machines, and stretch mats overlooking the street.',
        tags: ['workout', 'fitness'],
      },
      {
        id: 'studio',
        name: 'Group Studio',
        level: 1,
        kind: 'studio',
        description: 'Sunlit hardwood studio with yoga mats, kettlebells, and space for HIIT & mobility classes.',
        tags: ['studio', 'workout', 'fitness', 'roof'],
      },
      {
        id: 'locker',
        name: 'Locker Room & Showers',
        kind: 'locker',
        description: 'Brushed-steel lockers, timber changing benches, and tiled shower stalls.',
        tags: ['shower', 'hygiene'],
      },
    ];
  }

  if (place.kind === 'market' || place.tags.includes('fish-market')) {
    return [
      {
        id: 'stalls',
        name: 'Ice & Catch Stalls',
        kind: 'market',
        description: 'Shaved-ice trays, salt-wet flagstones, and wooden fish crates stacked along the hall.',
        tags: ['shop', 'groceries', 'fish-market'],
      },
      {
        id: 'counter',
        name: 'Weighing & Auction Desk',
        kind: 'counter',
        description: 'Hanging brass scales, tally clipboards, and the harbour buyer counter.',
        tags: ['work', 'shop'],
      },
    ];
  }

  if (place.tags.includes('shop:groceries')) {
    return [
      {
        id: 'aisles',
        name: 'Produce & Market Aisles',
        kind: 'aisles',
        description: 'Wooden produce crates, bakery shelves, chilled dairy cases, and neatly stocked pantry aisles.',
        tags: ['shop', 'groceries'],
      },
      {
        id: 'counter',
        name: 'Checkout Counter',
        kind: 'counter',
        description: 'Friendly neighborhood checkout register, market bags, and daily specials board.',
        tags: ['shop', 'work'],
      },
    ];
  }

  if (place.tags.includes('vehicles:bikes')) {
    return [
      {
        id: 'workshop',
        name: 'Bike Floor & Repair Stand',
        kind: 'workshop',
        description: 'Hanging frames under brick arches, truing stands, tyre racks, and vintage punk on the radio.',
        tags: ['shop', 'work'],
      },
      {
        id: 'counter',
        name: 'Parts & Till Counter',
        kind: 'counter',
        description: 'Chains, inner tubes, grease tins, and the cluttered service till.',
        tags: ['shop', 'work'],
      },
    ];
  }

  if (place.kind === 'clothes-shop' || place.tags.includes('shop:clothes')) {
    return [
      {
        id: 'floor',
        name: 'Clothing Racks',
        kind: 'shop',
        description: 'Curated rails of coats, knitwear, everyday denim, and footwear displayed in warm light.',
        tags: ['shop', 'clothes'],
      },
      {
        id: 'fitting',
        name: 'Fitting & Mirror Nook',
        kind: 'fitting',
        description: 'Curtained fitting alcove with full-length mirrors, coat hooks, and a low velvet bench.',
        tags: ['clothes'],
      },
    ];
  }

  if (place.kind === 'furniture-shop' || place.tags.includes('shop:furniture')) {
    return [
      {
        id: 'showroom',
        name: 'Room Showroom',
        kind: 'showroom',
        description: 'Staged living rooms, oak wardrobes, bookshelves, and flat-pack beds arranged in walk-through bays.',
        tags: ['shop', 'furniture'],
      },
      {
        id: 'appliances',
        name: 'Kitchen & Appliances Bay',
        kind: 'appliances',
        description: 'Showroom plinths displaying cookware, stand mixers, air fryers, and countertop dishwashers.',
        tags: ['shop', 'furniture'],
      },
    ];
  }

  if (place.tags.includes('shop:gear')) {
    return [
      {
        id: 'floor',
        name: 'Tech & Gear Showroom',
        kind: 'showroom',
        description: 'Refurbished laptops, 35mm cameras, acoustic guitars, espresso makers, and racks of everyday tools.',
        tags: ['shop'],
      },
      {
        id: 'counter',
        name: 'Testing & Service Counter',
        kind: 'counter',
        description: `Soldering station, demo bench, and checkout till inside ${place.name}.`,
        tags: ['shop', 'work'],
      },
    ];
  }

  if (place.kind === 'laundrette' || place.tags.includes('laundry')) {
    return [
      {
        id: 'lobby',
        name: 'Washer Row & Waiting',
        kind: 'laundry',
        description: 'Chrome porthole washers, soap dispensers, a warm waiting bench, and a radio hum.',
        tags: ['laundry', 'clothes'],
      },
      {
        id: 'inner',
        name: 'Dryers & Folding Table',
        kind: 'laundry',
        description: 'Stacked tumble dryers, wide timber folding tables, and wire laundry baskets.',
        tags: ['laundry', 'clothes'],
      },
    ];
  }

  if (place.kind === 'clinic' || place.kind === 'hospital') {
    return [
      {
        id: 'lobby',
        name: place.kind === 'hospital' ? 'Reception & Waiting Area' : 'Waiting Room & Check-In',
        kind: 'clinic-waiting',
        description: place.description,
        tags: ['social', 'clinic'],
      },
      {
        id: 'inner',
        name: place.kind === 'hospital' ? 'Examination & Triage Bay' : 'Consultation & Exam Room',
        kind: 'clinic-exam',
        description: `Quiet medical consultation room with exam couch, vitals cart, and clinician desk inside ${place.name}.`,
        tags: ['work', 'clinic'],
      },
    ];
  }

  if (place.kind === 'warehouse') {
    return [
      {
        id: 'bay',
        name: 'Loading Bay & Dispatch',
        kind: 'warehouse',
        description: 'Shutter doors open to delivery vans, pallet jacks, clipboard racks, and hi-vis jackets.',
        tags: ['work', 'warehouse'],
      },
      {
        id: 'racks',
        name: 'Shelving & Pallet Aisles',
        kind: 'warehouse',
        description: 'Towering steel racking, barcode scanners, and yellow safety walkways.',
        tags: ['work', 'warehouse'],
      },
    ];
  }

  if (place.kind === 'airfield') {
    return [
      {
        id: 'desk',
        name: 'Flight Desk',
        kind: 'office',
        description: 'A counter with a weather chart, a rack of headsets, and a window over the runway.',
        tags: ['shop', 'vehicles:aircraft', 'work'],
      },
      {
        id: 'lounge',
        name: 'Clubroom',
        kind: 'lounge',
        description: 'Sagging sofas, model aeroplanes on strings, and a kettle that never quite cools down.',
        tags: ['social'],
      },
    ];
  }

  if (place.kind === 'car-lot') {
    return [
      {
        id: 'forecourt',
        name: 'Used Car Forecourt',
        kind: 'forecourt',
        description: 'Tarmac forecourt lined with parked hatchbacks and estate cars under fluttering pennants.',
        tags: ['shop', 'vehicles:cars'],
      },
      {
        id: 'office',
        name: 'Sales Portacabin',
        kind: 'office',
        description: 'Pinboard of vehicle logbooks, kettle on the desk, and key hooks behind the glass.',
        tags: ['work'],
      },
    ];
  }

  if (place.kind === 'shop' || place.kind === 'pharmacy' || place.kind === 'takeaway') {
    return [
      {
        id: 'floor',
        name: 'Main Shop Floor',
        kind: place.kind === 'takeaway' ? 'counter' : 'shop',
        description: place.description,
        tags: ['shop'],
      },
      {
        id: 'counter',
        name: 'Service Counter',
        kind: 'counter',
        description: `Front service desk and display counter inside ${place.name}.`,
        tags: ['shop', 'work'],
      },
    ];
  }

  if (place.kind === 'hostel') {
    return [
      {
        id: 'common',
        name: 'Common Lounge',
        kind: 'lounge',
        description: 'Shared sofas, travel noticeboard, and a kettle humming in the corner.',
        tags: ['social', 'relax'],
      },
      {
        id: 'bunks',
        level: 1,
        name: 'Sleeping Room',
        kind: 'bedroom',
        description: 'Simple hostel bunks with reading lights and lockable storage underneath.',
        tags: ['bed', 'sleep'],
      },
      {
        id: 'washroom',
        level: 1,
        name: 'Shared Washroom',
        kind: 'bathroom',
        description: 'Clean tiled sinks and hot shower cubicles down the hall.',
        tags: ['shower', 'hygiene'],
      },
    ];
  }

  if (place.kind === 'college' || place.kind === 'driving-school') {
    return [
      {
        id: 'lobby',
        name: place.kind === 'driving-school' ? 'Portacabin Reception' : 'Hallway & Noticeboard',
        kind: place.kind === 'driving-school' ? 'office' : 'lounge',
        description: place.description,
        tags: ['social'],
      },
      {
        id: 'inner',
        name: place.kind === 'driving-school' ? 'Theory & Route Briefing' : 'Classroom & Lab',
        kind: 'classroom',
        description: `Whiteboard walls, rows of desks, and training equipment inside ${place.name}.`,
        tags: ['work', 'study'],
      },
    ];
  }

  // Offices, banks, and custom modded interiors
  return [
    {
      id: 'lobby',
      name: place.kind === 'bank' ? 'Banking Hall' : place.kind === 'office' ? 'Reception & Lobby' : 'Lobby & Reception',
      kind: place.kind === 'bank' ? 'bank' : place.kind === 'office' ? 'office' : 'lounge',
      description: place.description,
      tags: ['social'],
    },
    {
      id: 'inner',
      name: place.kind === 'bank' ? 'Advisory Counters' : place.kind === 'office' ? 'Broker Floor & Desks' : 'Main Workroom',
      kind: 'office',
      description: `Quiet interior workspace inside ${place.name}.`,
      tags: ['work', 'study'],
      ...(place.kind === 'office' ? { level: 1 } : {}),
    },
  ];
}

/** Human-readable posture verb for UI status pills (e.g. "Sitting", "Standing", "Lying down"). */
export function postureLabel(posture: RoomSpotPosture): string {
  return posture === 'sit' ? 'Sitting' : posture === 'lie' ? 'Lying down' : 'Standing';
}

/** Resolve explicit `room.spots` or synthesize curated named seats and standing positions for `room.kind`. */
export function spotsOfRoom(room: RoomDef | undefined): RoomSpotDef[] {
  if (!room) return [];
  if (room.spots && room.spots.length > 0) return room.spots;

  switch (room.kind) {
    case 'kitchen':
      return [
        { id: 'stove', name: 'Stove & Counter', posture: 'stand', rx: 0.3, ry: 0.34, capacity: 2, tags: ['cook', 'kitchen'] },
        { id: 'sink', name: 'Kitchen Sink', posture: 'stand', rx: 0.8, ry: 0.34, capacity: 1, tags: ['dishes', 'kitchen'] },
        { id: 'fridge', name: 'Fridge & Freezer', posture: 'stand', rx: 0.16, ry: 0.68, capacity: 1, tags: ['fridge', 'pantry', 'kitchen'] },
        { id: 'table', name: 'Kitchen Table', posture: 'sit', rx: 0.58, ry: 0.68, capacity: 2, tags: ['eat', 'social', 'table'] },
      ];
    case 'bedroom':
      return [
        { id: 'bed', name: 'Bed', posture: 'lie', rx: 0.74, ry: 0.44, capacity: 2, tags: ['bed', 'sleep'] },
        { id: 'wardrobe', name: 'Wardrobe', posture: 'stand', rx: 0.22, ry: 0.4, capacity: 1, tags: ['clothes'] },
        { id: 'desk', name: 'Desk Chair', posture: 'sit', rx: 0.46, ry: 0.68, capacity: 1, tags: ['study', 'desk'] },
      ];
    case 'bathroom':
      return [
        { id: 'vanity', name: 'Sink & Mirror', posture: 'stand', rx: 0.28, ry: 0.48, capacity: 1, tags: ['groom', 'hygiene'] },
        { id: 'shower', name: 'Shower Stall', posture: 'stand', rx: 0.76, ry: 0.42, capacity: 1, tags: ['shower', 'hygiene'] },
      ];
    case 'locker':
      return [
        { id: 'bench', name: 'Locker Bench', posture: 'sit', rx: 0.3, ry: 0.58, capacity: 2, tags: ['hygiene', 'clothes'] },
        { id: 'shower', name: 'Shower Stall', posture: 'stand', rx: 0.74, ry: 0.42, capacity: 1, tags: ['shower', 'hygiene'] },
      ];
    case 'counter':
      return [
        { id: 'entry', name: 'Café Entrance', posture: 'stand', rx: 0.24, ry: 0.8, capacity: 3, tags: ['entry'] },
        { id: 'front', name: 'Order Counter', posture: 'stand', rx: 0.34, ry: 0.56, capacity: 2, tags: ['order', 'shop', 'social'] },
        { id: 'stool', name: 'Counter Stool', posture: 'sit', rx: 0.72, ry: 0.56, capacity: 2, tags: ['order', 'social', 'eat'] },
        { id: 'behind', name: 'Behind Counter', posture: 'stand', rx: 0.5, ry: 0.24, capacity: 2, tags: ['work'] },
      ];
    case 'bar':
      return [
        { id: 'entry', name: 'Pub Entrance', posture: 'stand', rx: 0.24, ry: 0.8, capacity: 3, tags: ['entry'] },
        { id: 'stools', name: 'Bar Stools', posture: 'sit', rx: 0.34, ry: 0.54, capacity: 3, tags: ['order', 'social'] },
        { id: 'booth', name: 'Corner Booth', posture: 'sit', rx: 0.74, ry: 0.56, capacity: 3, tags: ['social', 'games'] },
        { id: 'behind', name: 'Behind Bar', posture: 'stand', rx: 0.52, ry: 0.24, capacity: 2, tags: ['work'] },
      ];
    case 'lounge':
      return [
        { id: 'entry', name: 'Front Entrance', posture: 'stand', rx: 0.26, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'window', name: 'Window Booth', posture: 'sit', rx: 0.3, ry: 0.36, capacity: 2, tags: ['relax', 'social', 'study'] },
        { id: 'armchair', name: 'Reading Chair', posture: 'sit', rx: 0.72, ry: 0.42, capacity: 2, tags: ['relax', 'books', 'games'] },
        { id: 'floor', name: 'Standing Area', posture: 'stand', rx: 0.56, ry: 0.72, capacity: 3, tags: ['social'] },
      ];
    case 'patio':
      return [
        { id: 'bistro-1', name: 'Bistro Table 1', posture: 'sit', rx: 0.3, ry: 0.42, capacity: 2, tags: ['social', 'relax', 'eat'] },
        { id: 'bistro-2', name: 'Bistro Table 2', posture: 'sit', rx: 0.72, ry: 0.44, capacity: 2, tags: ['social', 'relax'] },
        { id: 'path', name: 'Garden Path', posture: 'stand', rx: 0.5, ry: 0.68, capacity: 3, tags: ['relax'] },
      ];
    case 'stacks':
      return [
        { id: 'entry', name: 'Library Entry', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'table', name: 'Reading Table', posture: 'sit', rx: 0.36, ry: 0.52, capacity: 3, tags: ['study', 'books', 'work'] },
        { id: 'carrel', name: 'Quiet Desk', posture: 'sit', rx: 0.74, ry: 0.52, capacity: 1, tags: ['study', 'desk', 'work'] },
        { id: 'shelves', name: 'Bookstacks', posture: 'stand', rx: 0.52, ry: 0.24, capacity: 2, tags: ['books'] },
      ];
    case 'study':
      return [
        { id: 'table', name: 'Reading Table', posture: 'sit', rx: 0.34, ry: 0.54, capacity: 3, tags: ['study', 'books', 'work'] },
        { id: 'carrel', name: 'Quiet Desk', posture: 'sit', rx: 0.74, ry: 0.54, capacity: 1, tags: ['study', 'desk', 'work'] },
        { id: 'shelves', name: 'Bookstacks', posture: 'stand', rx: 0.52, ry: 0.26, capacity: 2, tags: ['books'] },
      ];
    case 'weights':
      return [
        { id: 'entry', name: 'Gym Entry', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'bench', name: 'Weight Bench', posture: 'sit', rx: 0.34, ry: 0.46, capacity: 2, tags: ['workout', 'fitness'] },
        { id: 'rack', name: 'Squat Rack', posture: 'stand', rx: 0.72, ry: 0.46, capacity: 2, tags: ['workout', 'fitness'] },
      ];
    case 'cardio':
      return [
        { id: 'treadmill', name: 'Treadmill Row', posture: 'stand', rx: 0.32, ry: 0.44, capacity: 3, tags: ['workout', 'fitness'] },
        { id: 'rower', name: 'Rowing Ergs', posture: 'sit', rx: 0.72, ry: 0.46, capacity: 2, tags: ['workout', 'fitness'] },
        { id: 'stretch', name: 'Stretch Mat', posture: 'sit', rx: 0.5, ry: 0.72, capacity: 2, tags: ['workout', 'relax'] },
      ];
    case 'mats':
      return [
        { id: 'entry', name: 'Dojo Entry', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'sparring', name: 'Sparring Mat', posture: 'stand', rx: 0.38, ry: 0.48, capacity: 4, tags: ['dojo', 'martial-arts', 'workout'] },
        { id: 'sensei', name: "Instructor's Corner", posture: 'stand', rx: 0.72, ry: 0.34, capacity: 2, tags: ['dojo', 'martial-arts', 'class'] },
        { id: 'warmup', name: 'Warm-Up Circle', posture: 'sit', rx: 0.7, ry: 0.68, capacity: 3, tags: ['dojo', 'workout'] },
      ];
    case 'ring':
      return [
        { id: 'heavy-bags', name: 'Heavy Bags', posture: 'stand', rx: 0.3, ry: 0.48, capacity: 3, tags: ['dojo', 'martial-arts', 'workout'] },
        { id: 'boxing-ring', name: 'Boxing Ring', posture: 'stand', rx: 0.72, ry: 0.5, capacity: 2, tags: ['dojo', 'martial-arts', 'workout'] },
      ];
    case 'studio':
      return [
        { id: 'yoga-mats', name: 'Yoga & Stretch Mats', posture: 'sit', rx: 0.34, ry: 0.52, capacity: 4, tags: ['studio', 'workout', 'fitness'] },
        {
          id: 'mirror',
          name: 'Mirror & Forms Floor',
          posture: 'stand',
          rx: 0.72,
          ry: 0.48,
          capacity: 3,
          tags: ['studio', 'martial-arts', 'workout'],
        },
      ];
    case 'aisles':
    case 'shop':
      return [
        { id: 'entry', name: 'Shop Entrance', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'shelves', name: 'Market Aisles', posture: 'stand', rx: 0.36, ry: 0.44, capacity: 3, tags: ['shop', 'groceries'] },
        { id: 'display', name: 'Fresh Display', posture: 'stand', rx: 0.72, ry: 0.52, capacity: 2, tags: ['shop'] },
      ];
    case 'fitting':
      return [
        { id: 'mirror', name: 'Full-Length Mirror', posture: 'stand', rx: 0.32, ry: 0.48, capacity: 2, tags: ['clothes'] },
        { id: 'booth', name: 'Curtained Booth', posture: 'stand', rx: 0.72, ry: 0.44, capacity: 1, tags: ['clothes'] },
        { id: 'bench', name: 'Velvet Bench', posture: 'sit', rx: 0.5, ry: 0.72, capacity: 2, tags: ['clothes', 'relax'] },
      ];
    case 'showroom':
      return [
        { id: 'entry', name: 'Showroom Entry', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'bay', name: 'Display Floor', posture: 'stand', rx: 0.38, ry: 0.44, capacity: 3, tags: ['shop', 'furniture'] },
        { id: 'browse', name: 'Sample Bay', posture: 'sit', rx: 0.74, ry: 0.52, capacity: 2, tags: ['shop', 'relax'] },
      ];
    case 'appliances':
      return [
        { id: 'plinths', name: 'Appliance Plinths', posture: 'stand', rx: 0.34, ry: 0.46, capacity: 2, tags: ['shop', 'furniture'] },
        { id: 'demo', name: 'Cookware Display', posture: 'stand', rx: 0.7, ry: 0.52, capacity: 2, tags: ['shop'] },
      ];
    case 'laundry':
      return [
        { id: 'entry', name: 'Laundrette Entry', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'machines', name: 'Washers & Dryers', posture: 'stand', rx: 0.36, ry: 0.42, capacity: 3, tags: ['laundry', 'clothes'] },
        { id: 'table', name: 'Folding Table', posture: 'stand', rx: 0.72, ry: 0.44, capacity: 2, tags: ['laundry', 'clothes'] },
        { id: 'bench', name: 'Waiting Bench', posture: 'sit', rx: 0.64, ry: 0.72, capacity: 2, tags: ['relax'] },
      ];
    case 'clinic-waiting':
      return [
        { id: 'entry', name: 'Clinic Entrance', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'reception', name: 'Reception Desk', posture: 'stand', rx: 0.42, ry: 0.36, capacity: 2, tags: ['clinic', 'social'] },
        { id: 'chairs', name: 'Waiting Chairs', posture: 'sit', rx: 0.74, ry: 0.56, capacity: 3, tags: ['relax', 'clinic'] },
      ];
    case 'clinic-exam':
      return [
        { id: 'exam', name: 'Exam Couch', posture: 'sit', rx: 0.34, ry: 0.46, capacity: 2, tags: ['clinic'] },
        { id: 'desk', name: "Clinician's Desk", posture: 'sit', rx: 0.72, ry: 0.48, capacity: 2, tags: ['work', 'clinic'] },
      ];
    case 'warehouse':
      return [
        { id: 'entry', name: 'Bay Entrance', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'bay', name: 'Loading Bay', posture: 'stand', rx: 0.36, ry: 0.44, capacity: 3, tags: ['work', 'warehouse'] },
        { id: 'racks', name: 'Pallet Racks', posture: 'stand', rx: 0.74, ry: 0.48, capacity: 3, tags: ['work', 'warehouse'] },
      ];
    case 'helm':
      return [
        { id: 'pilot', name: 'Pilot’s Seat', posture: 'sit', rx: 0.5, ry: 0.36, capacity: 1, tags: ['helm'] },
        { id: 'second', name: 'Second Seat', posture: 'sit', rx: 0.72, ry: 0.36, capacity: 1, tags: ['relax'] },
      ];
    case 'games':
      return [
        { id: 'table', name: 'Board-Game Table', posture: 'sit', rx: 0.34, ry: 0.5, capacity: 4, tags: ['games', 'social'] },
        { id: 'darts', name: 'Dartboard Oche', posture: 'stand', rx: 0.74, ry: 0.46, capacity: 2, tags: ['games', 'social'] },
      ];
    case 'market':
      return [
        { id: 'entry', name: 'Market Entrance', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'stalls', name: 'Ice & Catch Stalls', posture: 'stand', rx: 0.4, ry: 0.44, capacity: 3, tags: ['shop', 'groceries'] },
        { id: 'crates', name: 'Crate Walkway', posture: 'stand', rx: 0.72, ry: 0.56, capacity: 3, tags: ['shop'] },
      ];
    case 'workshop':
      return [
        { id: 'entry', name: 'Workshop Door', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'stand', name: 'Repair Stand', posture: 'stand', rx: 0.44, ry: 0.42, capacity: 2, tags: ['work', 'shop'] },
        { id: 'racks', name: 'Frame Racks', posture: 'stand', rx: 0.74, ry: 0.52, capacity: 2, tags: ['shop'] },
      ];
    case 'cellar':
    case 'crypt':
    case 'dungeon':
    case 'loft':
      return [
        { id: 'middle', name: 'Open floor', posture: 'stand', rx: 0.52, ry: 0.62, capacity: 3, tags: ['entry'] },
        {
          id: 'corner',
          name: room.kind === 'dungeon' ? 'Stone bench' : 'Upturned crate',
          posture: 'sit',
          rx: 0.76,
          ry: 0.36,
          capacity: 1,
          tags: ['rest'],
        },
      ];
    case 'classroom':
      return [
        { id: 'desk', name: 'Student Desk', posture: 'sit', rx: 0.34, ry: 0.54, capacity: 4, tags: ['study', 'desk'] },
        { id: 'board', name: 'Whiteboard & Bench', posture: 'stand', rx: 0.72, ry: 0.38, capacity: 2, tags: ['work', 'study'] },
      ];
    case 'office':
      return [
        { id: 'entry', name: 'Front Door', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'desk', name: 'Workstation Desk', posture: 'sit', rx: 0.52, ry: 0.42, capacity: 2, tags: ['work', 'desk'] },
        { id: 'chairs', name: 'Visitor Chairs', posture: 'sit', rx: 0.74, ry: 0.62, capacity: 2, tags: ['social', 'relax'] },
      ];
    case 'forecourt':
      return [
        { id: 'entry', name: 'Lot Entrance', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'cars', name: 'Display Row', posture: 'stand', rx: 0.44, ry: 0.44, capacity: 3, tags: ['shop', 'vehicles:cars'] },
        { id: 'hatch', name: 'Test Hatchbacks', posture: 'stand', rx: 0.74, ry: 0.52, capacity: 2, tags: ['shop'] },
      ];
    case 'bank':
      return [
        { id: 'entry', name: 'Bank Entrance', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'teller', name: 'Teller Desk', posture: 'stand', rx: 0.52, ry: 0.32, capacity: 2, tags: ['bank', 'work'] },
        { id: 'waiting', name: 'Waiting Bench', posture: 'sit', rx: 0.66, ry: 0.66, capacity: 3, tags: ['relax'] },
      ];
    default:
      return [
        { id: 'entry', name: 'Front Doorway', posture: 'stand', rx: 0.24, ry: 0.78, capacity: 3, tags: ['entry'] },
        { id: 'sofa', name: 'Sofa', posture: 'sit', rx: 0.36, ry: 0.38, capacity: 3, tags: ['tv', 'relax', 'games', 'social'] },
        { id: 'armchair', name: 'Armchair', posture: 'sit', rx: 0.74, ry: 0.44, capacity: 1, tags: ['relax', 'study', 'books'] },
        { id: 'floor', name: 'Center Floor', posture: 'stand', rx: 0.56, ry: 0.68, capacity: 3, tags: ['social'] },
      ];
  }
}

/** Natural standing entrance spot for arriving at a building/room without teleporting onto a counter or seat. */
export function entrySpotOfRoom(room: RoomDef | undefined): RoomSpotDef | undefined {
  const spots = spotsOfRoom(room);
  if (!spots.length) return undefined;
  return (
    spots.find((s) => s.id === 'entry' || s.tags?.includes('entry')) ??
    spots.find((s) => s.posture === 'stand' && !s.tags?.includes('work')) ??
    spots.find((s) => !s.tags?.includes('work')) ??
    spots[0]
  );
}

/** Default entry spot for a room (prefers the standing entrance spot, then first non-work spot). */
export function defaultSpotOfRoom(room: RoomDef | undefined): RoomSpotDef | undefined {
  return entrySpotOfRoom(room);
}

/** Return the active RoomDef for `placeId` (defaults to the first entry room if unset). */
export function currentRoomOf(game: Game, placeId: Id = game.player.location): RoomDef | undefined {
  const place = game.world.places[placeId];
  const rooms = roomsOfPlace(place);
  if (!rooms.length) return undefined;
  const map = (game.world.flags.currentRoom as Record<string, string> | undefined) ?? {};
  const id = map[placeId];
  return (id ? rooms.find((r) => r.id === id) : undefined) ?? rooms[0];
}

/** Return the active RoomSpotDef for the player inside `placeId`. */
export function currentSpotOf(game: Game, placeId: Id = game.player.location): RoomSpotDef | undefined {
  const room = currentRoomOf(game, placeId);
  if (!room) return undefined;
  const spots = spotsOfRoom(room);
  const map = (game.world.flags.currentSpot as Record<string, string> | undefined) ?? {};
  const sid = map[placeId];
  return (sid ? spots.find((s) => s.id === sid) : undefined) ?? defaultSpotOfRoom(room);
}

/** Instantly step into `roomId` (and optionally a specific `spotId`) inside `placeId` (0 minutes, event-sourced). */
export function enterSpot(game: Game, placeId: Id, roomId: string, spotId?: string): boolean {
  const rooms = roomsOfPlace(game.world.places[placeId]);
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return false;
  const spots = spotsOfRoom(room);
  const targetSpot = (spotId ? spots.find((s) => s.id === spotId) : undefined) ?? defaultSpotOfRoom(room);
  const curRoom = currentRoomOf(game, placeId);
  const curSpot = currentSpotOf(game, placeId);
  if (curRoom?.id === room.id && curSpot?.id === targetSpot?.id) return true;
  game.emit('room.enter', { place: placeId, room: room.id, ...(targetSpot ? { spot: targetSpot.id } : {}) });
  return true;
}

/** Instantly step into `roomId` inside `placeId` (0 minutes, event-sourced for deterministic replay). */
export function enterRoom(game: Game, placeId: Id, roomId: string): boolean {
  return enterSpot(game, placeId, roomId);
}

/** Map a contextual action id to its natural room inside `place`, if that room exists. */
export function preferredRoomForAction(place: Place | undefined, actionId: string): RoomDef | undefined {
  const rooms = roomsOfPlace(place);
  if (!rooms.length) return undefined;
  if (actionId === 'core-life.cook' || actionId === 'core-life.wash-dishes' || actionId === 'core-life.reheat-leftover') {
    return rooms.find((r) => r.id === 'kitchen' || r.kind === 'kitchen' || r.tags?.includes('kitchen'));
  }
  if (actionId === 'core-life.sleep' || actionId === 'core-life.nap') {
    return rooms.find((r) => r.id === 'bedroom' || r.kind === 'bedroom' || r.tags?.includes('bed'));
  }
  if (
    actionId === 'core-life.shower' ||
    actionId === 'core-life.groom' ||
    actionId === 'core-life.shave' ||
    actionId === 'core-life.trim' ||
    actionId === 'core-life.wax'
  ) {
    return rooms.find((r) => r.id === 'bathroom' || r.kind === 'bathroom' || r.tags?.includes('shower'));
  }
  if (actionId === 'core-life.laser-hair' || actionId === 'core-life.electrolysis') {
    return rooms.find((r) => r.kind === 'clinic-exam' || r.tags?.includes('clinic'));
  }
  if (actionId === 'core-life.tv') {
    return rooms.find((r) => r.id === 'living' || r.tags?.includes('tv'));
  }
  return undefined;
}

/** Map a contextual action id to both its natural room AND specific seat/standing spot inside `place`. */
export function preferredSpotForAction(place: Place | undefined, actionId: string): { room: RoomDef; spot: RoomSpotDef } | undefined {
  const room = preferredRoomForAction(place, actionId);
  if (!room) return undefined;
  const spots = spotsOfRoom(room);
  const byTag = (...tags: string[]) => spots.find((s) => tags.some((t) => s.id === t || s.tags?.includes(t))) ?? defaultSpotOfRoom(room);
  let spot: RoomSpotDef | undefined;
  if (actionId === 'core-life.wash-dishes') spot = byTag('sink', 'dishes');
  else if (actionId === 'core-life.cook' || actionId === 'core-life.reheat-leftover') spot = byTag('stove', 'cook');
  else if (actionId === 'core-life.sleep' || actionId === 'core-life.nap') spot = byTag('bed', 'sleep');
  else if (actionId === 'core-life.shower') spot = byTag('shower');
  else if (actionId === 'core-life.groom' || actionId === 'core-life.shave' || actionId === 'core-life.trim' || actionId === 'core-life.wax')
    spot = byTag('vanity', 'groom', 'shower');
  else if (actionId === 'core-life.laser-hair' || actionId === 'core-life.electrolysis') spot = byTag('exam', 'clinic');
  else if (actionId === 'core-life.tv') spot = byTag('sofa', 'tv');
  else spot = defaultSpotOfRoom(room);
  return spot ? { room, spot } : undefined;
}

export interface FloorplanDoor {
  /** First connected room id. */
  a: string;
  /** Second connected room id. */
  b: string;
  x: number;
  y: number;
  horizontal: boolean;
  /**
   * A flight of stairs instead of a doorway: `a` is the lower room and `b` the upper one, `x` and `y` are its foot,
   * and this is where it comes out. The sides say which wall it runs along in each room.
   */
  stairs?: { x: number; y: number; lower: StairSide; upper: StairSide };
}
export type StairSide = 'left' | 'right';

export interface FloorplanSpot {
  spot: RoomSpotDef;
  x: number;
  y: number;
}

export interface FloorplanRoom {
  room: RoomDef;
  x: number;
  y: number;
  w: number;
  h: number;
  doors: FloorplanDoor[];
  spots: FloorplanSpot[];
  /** How wide it is for its depth. The plan is squashed when there are several storeys; the room is not. */
  aspect?: number;
}

/** One storey of a building, as a band of its floor plan. */
export interface FloorplanLevel {
  level: number;
  name: string;
  y: number;
  h: number;
}

export interface FloorplanEntrance {
  roomId: string;
  x: number;
  y: number;
  side: 'bottom' | 'top' | 'left' | 'right';
}

export interface FloorplanLayout {
  width: number;
  height: number;
  rooms: FloorplanRoom[];
  entrance: FloorplanEntrance;
  /** Highest first. Only when there is more than one. */
  levels?: FloorplanLevel[];
}

export interface FloorplanPoint {
  x: number;
  y: number;
}

function buildFloorplanSpots(room: RoomDef, x: number, y: number, w: number, h: number): FloorplanSpot[] {
  const padX = Math.min(18, Math.max(10, w * 0.1));
  const padTop = 14;
  const padBottom = 22;
  const usableW = Math.max(12, w - padX * 2);
  const usableH = Math.max(12, h - padTop - padBottom);
  return spotsOfRoom(room).map((spot) => ({
    spot,
    x: Math.round((x + padX + usableW * spot.rx) * 10) / 10,
    y: Math.round((y + padTop + usableH * spot.ry) * 10) / 10,
  }));
}

const W = 520;
const H = 184;
const pad = 10;
const gap = 5;

type RoomAt = NonNullable<RoomDef['at']>;
/** Where two rooms touch along enough wall for a door, or null. */
function sharedWall(a: RoomAt, b: RoomAt): { x: number; z: number; horizontal: boolean } | null {
  const near = (p: number, q: number) => Math.abs(p - q) < 0.05;
  const [x0, x1] = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)];
  const [z0, z1] = [Math.max(a.z, b.z), Math.min(a.z + a.d, b.z + b.d)];
  if (x1 - x0 >= 1 && (near(a.z + a.d, b.z) || near(b.z + b.d, a.z))) return { x: (x0 + x1) / 2, z: z0, horizontal: true };
  if (z1 - z0 >= 1 && (near(a.x + a.w, b.x) || near(b.x + b.w, a.x))) return { x: x0, z: (z0 + z1) / 2, horizontal: false };
  return null;
}
/** One storey of a building that says where its rooms are: a door from every room to the first that leads to it. */
function layOutAsBuilt(
  rooms: readonly (RoomDef & { at: RoomAt })[],
  make: (r: RoomDef, x: number, y: number, w: number, h: number, doors: FloorplanDoor[]) => FloorplanRoom,
): FloorplanRoom[] {
  const [wide, deep] = [Math.max(...rooms.map((r) => r.at.x + r.at.w)), Math.max(...rooms.map((r) => r.at.z + r.at.d))];
  const [sx, sy] = [(W - pad * 2) / wide, (H - pad * 2) / deep];
  const doors = new Map<string, FloorplanDoor[]>(rooms.map((r) => [r.id, []]));
  const found = [rooms[0]!];
  for (const from of found)
    for (const to of rooms) {
      const wall = found.includes(to) ? null : sharedWall(from.at, to.at);
      if (!wall) continue;
      found.push(to);
      doors.get(from.id)!.push({ a: from.id, b: to.id, x: pad + wall.x * sx, y: pad + wall.z * sy, horizontal: wall.horizontal });
    }
  return rooms.map((r) => {
    const { x, z, w, d } = r.at;
    return { ...make(r, pad + x * sx + gap / 2, pad + z * sy + gap / 2, w * sx - gap, d * sy - gap, doors.get(r.id)!), aspect: w / d };
  });
}

/** The rooms of one storey side by side, with the doorways between them. */
function layOutStorey(rooms: readonly RoomDef[]): FloorplanRoom[] {
  const makeRoom = (room: RoomDef, x: number, y: number, w: number, h: number, doors: FloorplanDoor[]): FloorplanRoom => ({
    room,
    x,
    y,
    w,
    h,
    doors,
    spots: buildFloorplanSpots(room, x, y, w, h),
    aspect: w / Math.max(40, h),
  });

  if (rooms.every((r): r is RoomDef & { at: RoomAt } => !!r.at)) return layOutAsBuilt(rooms, makeRoom);

  if (rooms.length === 1) return [makeRoom(rooms[0]!, pad, pad, W - pad * 2, H - pad * 2, [])];

  if (rooms.length === 2) {
    const w1 = 296;
    const w2 = W - pad * 2 - gap - w1;
    const h = H - pad * 2;
    return [
      makeRoom(rooms[0]!, pad, pad, w1, h, [{ a: rooms[0]!.id, b: rooms[1]!.id, x: pad + w1 + gap / 2, y: H / 2, horizontal: false }]),
      makeRoom(rooms[1]!, pad + w1 + gap, pad, w2, h, []),
    ];
  }

  if (rooms.length === 3) {
    const w1 = 166;
    const w2 = 174;
    const w3 = W - pad * 2 - gap * 2 - w1 - w2;
    const h = H - pad * 2;
    return [
      makeRoom(rooms[0]!, pad, pad, w1, h, [{ a: rooms[0]!.id, b: rooms[1]!.id, x: pad + w1 + gap / 2, y: H / 2, horizontal: false }]),
      makeRoom(rooms[1]!, pad + w1 + gap, pad, w2, h, [
        { a: rooms[1]!.id, b: rooms[2]!.id, x: pad + w1 + gap + w2 + gap / 2, y: H / 2, horizontal: false },
      ]),
      makeRoom(rooms[2]!, pad + w1 + w2 + gap * 2, pad, w3, h, []),
    ];
  }

  if (rooms.length === 4) {
    // Classic flat/house layout: Living Room on left; Kitchen + Bathroom on top-right; Bedroom on bottom-right
    const leftW = 190;
    const rightX = pad + leftW + gap;
    const topH = 78;
    const botY = pad + topH + gap;
    const botH = H - pad - botY;
    const kW = 172;
    const bX = rightX + kW + gap;
    const bW = W - pad - bX;
    return [
      makeRoom(rooms[0]!, pad, pad, leftW, H - pad * 2, [
        { a: rooms[0]!.id, b: rooms[1]!.id, x: pad + leftW + gap / 2, y: pad + topH / 2, horizontal: false },
        { a: rooms[0]!.id, b: rooms[2]!.id, x: pad + leftW + gap / 2, y: botY + botH / 2, horizontal: false },
      ]),
      makeRoom(rooms[1]!, rightX, pad, kW, topH, []),
      makeRoom(rooms[2]!, rightX, botY, W - pad - rightX, botH, [
        { a: rooms[2]!.id, b: rooms[3]!.id, x: bX + bW / 2, y: pad + topH + gap / 2, horizontal: true },
      ]),
      makeRoom(rooms[3]!, bX, pad, bW, topH, []),
    ];
  }

  // 5+ rooms (e.g. Two-bed flat / Cottage with Study): balanced 2-row architectural floorplan
  const topCount = Math.ceil(rooms.length / 2);
  const botCount = rooms.length - topCount;
  const topH = 78;
  const botY = pad + topH + gap;
  const botH = H - pad - botY;
  const out: FloorplanRoom[] = [];
  const topW = Math.floor((W - pad * 2 - gap * (topCount - 1)) / topCount);
  for (let i = 0; i < topCount; i++) {
    const x = pad + i * (topW + gap);
    const w = i === topCount - 1 ? W - pad - x : topW;
    out.push(
      makeRoom(
        rooms[i]!,
        x,
        pad,
        w,
        topH,
        i < topCount - 1 ? [{ a: rooms[i]!.id, b: rooms[i + 1]!.id, x: x + w + gap / 2, y: pad + topH / 2, horizontal: false }] : [],
      ),
    );
  }
  const botW = Math.floor((W - pad * 2 - gap * (botCount - 1)) / botCount);
  for (let i = 0; i < botCount; i++) {
    const x = pad + i * (botW + gap);
    const w = i === botCount - 1 ? W - pad - x : botW;
    const roomIdx = topCount + i;
    const aboveIdx = Math.min(topCount - 1, i);
    const doors: FloorplanDoor[] = [{ a: rooms[roomIdx]!.id, b: rooms[aboveIdx]!.id, x: x + w / 2, y: pad + topH + gap / 2, horizontal: true }];
    if (i < botCount - 1) {
      doors.push({ a: rooms[roomIdx]!.id, b: rooms[roomIdx + 1]!.id, x: x + w + gap / 2, y: botY + botH / 2, horizontal: false });
    }
    out.push(makeRoom(rooms[roomIdx]!, x, botY, w, botH, doors));
  }
  return out;
}

/** Which storey a room is on: 0 is the ground floor. */
export const levelOf = (room: Pick<RoomDef, 'level'> | undefined): number => Math.round(room?.level ?? 0);

export const levelName = (level: number): string =>
  level === 0 ? 'Ground floor' : level === 1 ? 'Upstairs' : level > 1 ? `Floor ${level}` : level === -1 ? 'Below ground' : `${-level} floors down`;

/** The walls of a room with nothing in the way of a flight of stairs. */
function freeSides(r: FloorplanRoom, all: readonly FloorplanRoom[], entrance: FloorplanEntrance): StairSide[] {
  const taken = new Set<StairSide>();
  const mid = r.x + r.w / 2;
  for (const d of all.flatMap((q) => q.doors))
    if ((d.a === r.room.id || d.b === r.room.id) && !d.stairs && !d.horizontal) taken.add(d.x < mid ? 'left' : 'right');
    else if (d.stairs && d.a === r.room.id) taken.add(d.stairs.lower);
    else if (d.stairs && d.b === r.room.id) taken.add(d.stairs.upper);
  if (entrance.roomId === r.room.id && (entrance.side === 'left' || entrance.side === 'right')) taken.add(entrance.side);
  return (['left', 'right'] as const).filter((s) => !taken.has(s));
}

/** Generate a clean, proportional 2D top-down architectural floorplan for any interior place's rooms and spots. */
export function floorplanOfPlace(place: Place | undefined): FloorplanLayout | null {
  const rooms = roomsOfPlace(place);
  if (rooms.length < 2) return null;

  const storeys = [...new Set(rooms.map(levelOf))].sort((a, b) => b - a);
  // A tall building is drawn as bands, one above the other, each a little flatter.
  const squash = storeys.length === 1 ? 1 : storeys.length === 2 ? 0.8 : 0.66;
  const ground = levelOf(rooms[0]);
  const built = new Map(storeys.map((level) => [level, layOutStorey(rooms.filter((r) => levelOf(r) === level))]));

  const r0 = built.get(ground)![0]!;
  const entrySpot = entrySpotOfRoom(r0.room);
  const entryPt = r0.spots.find((s) => s.spot.id === entrySpot?.id) ?? { x: r0.x + Math.min(38, r0.w * 0.28), y: r0.y + r0.h - 14 };
  const entrance: FloorplanEntrance =
    r0.y + r0.h >= H - pad - 4
      ? { roomId: r0.room.id, x: Math.round(Math.max(r0.x + 24, Math.min(r0.x + r0.w - 24, entryPt.x)) * 10) / 10, y: H - pad, side: 'bottom' }
      : { roomId: r0.room.id, x: pad, y: Math.round(Math.max(r0.y + 18, Math.min(r0.y + r0.h - 18, entryPt.y)) * 10) / 10, side: 'left' };
  if (storeys.length === 1) return { width: W, height: H, rooms: built.get(ground)!, entrance };

  const levels = storeys.map((level, i) => ({ level, name: levelName(level), y: Math.round(i * H * squash), h: Math.round(H * squash) }));
  const down = (level: number) => (y: number) => Math.round((levels.find((l) => l.level === level)!.y + y * squash) * 10) / 10;
  for (const [level, list] of built) {
    const at = down(level);
    for (const r of list) {
      Object.assign(r, { y: at(r.y), h: Math.round(r.h * squash * 10) / 10 });
      for (const d of r.doors) d.y = at(d.y);
      for (const s of r.spots) s.y = at(s.y);
    }
  }
  entrance.y = down(ground)(entrance.y);

  // Stairs, from the ground floor outward.
  const all = [...built.values()].flat();
  const byId = new Map(all.map((r) => [r.room.id, r]));
  const join = (near: FloorplanRoom, far: FloorplanRoom): boolean => {
    const up = levelOf(far.room) > levelOf(near.room);
    const [lower, upper] = up ? [near, far] : [far, near];
    const [below, above] = [freeSides(lower, all, entrance), freeSides(upper, all, entrance)];
    if (!below.length || !above.length) return false;
    // The same wall on both storeys if it can be, as in a real house.
    const same = below.find((s) => above.includes(s));
    const [ls, us] = [same ?? below[0]!, same ?? above[0]!];
    const x = (r: FloorplanRoom, side: StairSide) => (side === 'left' ? r.x + 9 : r.x + r.w - 9);
    near.doors.push({
      a: lower.room.id,
      b: upper.room.id,
      x: x(lower, ls),
      y: Math.round((lower.y + lower.h * 0.66) * 10) / 10,
      horizontal: true,
      stairs: { x: x(upper, us), y: Math.round((upper.y + upper.h * 0.34) * 10) / 10, lower: ls, upper: us },
    });
    return true;
  };
  for (const level of [...storeys].sort((a, b) => Math.abs(a - ground) - Math.abs(b - ground))) {
    if (level === ground) continue;
    const toward = storeys.filter((l) => (level > ground ? l < level : l > level)).sort((a, b) => Math.abs(a - level) - Math.abs(b - level))[0]!;
    const here = built.get(level)!;
    const asked = here.filter((r) => r.room.stairs && byId.has(r.room.stairs) && levelOf(byId.get(r.room.stairs)!.room) !== level);
    let joined = asked.filter((r) => join(byId.get(r.room.stairs!)!, r)).length;
    for (const near of built.get(toward)!) for (const far of here) if (!joined && join(near, far)) joined++;
  }
  return { width: W, height: Math.round(storeys.length * H * squash), rooms: all, entrance, levels };
}

/** Resolve the exact SVG coordinates of a room/spot on `layout` (falls back to room center). */
export function floorplanCoords(layout: FloorplanLayout, roomId: string, spotId?: string): FloorplanPoint {
  const r = layout.rooms.find((rm) => rm.room.id === roomId) ?? layout.rooms[0]!;
  if (spotId) {
    const sp = r.spots.find((s) => s.spot.id === spotId);
    if (sp) return { x: sp.x, y: sp.y };
  }
  if (r.spots.length) return { x: r.spots[0]!.x, y: r.spots[0]!.y };
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** Compute the shortest doorway-to-doorway walking polyline between two room/spot positions on `layout`. */
export function floorplanPath(
  layout: FloorplanLayout,
  fromRoomId: string,
  fromSpotId: string | undefined,
  toRoomId: string,
  toSpotId: string | undefined,
): FloorplanPoint[] {
  const start = floorplanCoords(layout, fromRoomId, fromSpotId);
  const end = floorplanCoords(layout, toRoomId, toSpotId);
  if (fromRoomId === toRoomId) return [start, end];

  let at = fromRoomId;
  const points = (floorplanDoorPath(layout, fromRoomId, toRoomId) ?? []).flatMap((d) => {
    const up = d.a === at;
    at = up ? d.b : d.a;
    const foot = { x: d.x, y: d.y };
    if (!d.stairs) return [foot];
    const top = { x: d.stairs.x, y: d.stairs.y };
    return up ? [foot, top] : [top, foot];
  });
  return [start, ...points, end];
}

/** Preserve doorway identity for actions that must distinguish a missing
 * route from a straight line drawn on the map. */
export function floorplanDoorPath(
  layout: FloorplanLayout,
  fromRoomId: string,
  toRoomId: string,
  allowed: (d: FloorplanDoor) => boolean = () => true,
) {
  if (fromRoomId === toRoomId) return [];
  const adj = doorGraph(layout, allowed);
  const visited = new Set<string>([fromRoomId]);
  const queue: { room: string; doors: FloorplanDoor[] }[] = [{ room: fromRoomId, doors: [] }];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const edge of adj.get(cur.room) ?? []) {
      if (visited.has(edge.to)) continue;
      const nextDoors = [...cur.doors, edge.door];
      if (edge.to === toRoomId) return nextDoors;
      visited.add(edge.to);
      queue.push({ room: edge.to, doors: nextDoors });
    }
  }
  return undefined;
}

function doorGraph(layout: FloorplanLayout, allowed: (d: FloorplanDoor) => boolean) {
  const adj = new Map<string, { to: string; door: FloorplanDoor }[]>();
  for (const r of layout.rooms) {
    for (const d of r.doors) {
      if (!allowed(d)) continue;
      const la = adj.get(d.a) ?? [];
      la.push({ to: d.b, door: d });
      adj.set(d.a, la);
      const lb = adj.get(d.b) ?? [];
      lb.push({ to: d.a, door: d });
      adj.set(d.b, lb);
    }
  }

  return adj;
}

/** Loop-free preview candidates in stable, increasing door count order.
 * Distances back from the target prune branches that cannot fit the current
 * depth. Budget the search separately from ordinary room reachability. */
export function* floorplanDoorRoutes(layout: FloorplanLayout, from: string, to: string, allowed: (d: FloorplanDoor) => boolean = () => true) {
  const graph = doorGraph(layout, allowed);
  const distance = new Map([[to, 0]]);
  for (const [id, hops] of distance) {
    for (const edge of graph.get(id) ?? []) {
      if (!distance.has(edge.to)) distance.set(edge.to, hops + 1);
    }
  }
  const shortest = distance.get(from);
  if (!shortest) return;
  let budget = 512;
  for (let length = shortest; length <= Math.min(shortest + 4, graph.size - 1); length++) {
    const stack = [{ room: from, index: 0 }];
    const seen = new Set([from]);
    const doors: FloorplanDoor[] = [];
    while (stack.length) {
      const node = stack[stack.length - 1]!;
      const edge = graph.get(node.room)?.[node.index++];
      if (!edge) {
        seen.delete(node.room);
        stack.pop();
        doors.pop();
        continue;
      }
      if (--budget < 0) return;
      if (seen.has(edge.to) || doors.length + 1 + distance.get(edge.to)! > length) continue;
      if (edge.to === to) {
        if (doors.length + 1 === length) yield [...doors, edge.door];
        continue;
      }
      doors.push(edge.door);
      seen.add(edge.to);
      stack.push({ room: edge.to, index: 0 });
    }
  }
}

/**
 * Classify which interior room an action option naturally belongs to (or `null` for building-wide / phone / time actions).
 * Drives the room-focused Action Tree in ActionsRail while keeping all other rooms 1 click away.
 */
export function roomIdForOption(place: Place | undefined, opt: { actionId: string; category: string; label: string }): string | null {
  const rooms = roomsOfPlace(place);
  if (rooms.length < 2) return null;

  const findTag = (...tags: string[]) => rooms.find((r) => tags.some((t) => r.id === t || r.kind === t || r.tags?.includes(t)))?.id ?? null;

  const pref = preferredRoomForAction(place, opt.actionId);
  if (pref) return pref.id;

  const id = opt.actionId.toLowerCase();
  const cat = opt.category.toLowerCase();
  const lbl = opt.label.toLowerCase();

  // Phone, Time, Money/Bank, and Travel are anywhere-actions
  if (cat === 'phone' || cat === 'time' || cat === 'travel' || id.startsWith('bank.') || id.startsWith('phone.')) return null;

  if (id === 'core-life.drink-water') {
    return findTag('kitchen', 'bathroom', 'locker');
  }
  if (id === 'core-life.freshen-up') {
    return findTag('bathroom', 'locker', 'hygiene');
  }
  if (id === 'core-life.people-watch') {
    return findTag('lounge', 'patio', 'bar', 'counter');
  }
  if (id === 'core-life.unwind') {
    return findTag('living', 'cottage', 'lounge');
  }
  if (id === 'core-life.desk-focus') {
    return findSpotRoomId('study', 'office', 'classroom', 'bedroom', 'living');
  }
  function findSpotRoomId(...tags: string[]): string | null {
    return rooms.find((r) => tags.some((t) => r.id === t || r.kind === t || r.tags?.includes(t)))?.id ?? null;
  }
  if (id.includes('cook') || id.includes('dish') || id.includes('leftover') || /cook|dish|leftover|reheat|kitchen/.test(lbl)) {
    return findTag('kitchen', 'cook');
  }
  if (id === 'core-life.eat') {
    return findTag('kitchen', 'counter', 'lounge');
  }
  if (id.includes('shower') || id.includes('groom') || /shower|groom|wash up|dry off|freshen|get ready/.test(lbl)) {
    return findTag('bathroom', 'locker', 'shower', 'hygiene');
  }
  if (id.includes('laundry') || /wash clothes|laundry|tumble|fold/.test(lbl)) {
    return findTag('laundry', 'clothes');
  }
  if (id.includes('sleep') || id.includes('nap') || cat === 'clothes' || /sleep|nap|outfit|wardrobe|dress|fitting/.test(lbl)) {
    return findTag('bedroom', 'fitting', 'bed', 'clothes');
  }
  if (cat === 'games' || id.includes('board') || id.includes('solitaire') || id.includes('poker') || /chess|checkers|card|game|dart/.test(lbl)) {
    return findTag('games', 'living', 'lounge');
  }
  if (cat === 'shop' || id.includes('buy') || id.includes('sell') || /buy|sell|shop|browse/.test(lbl)) {
    return findTag('aisles', 'stalls', 'market', 'floor', 'workshop', 'forecourt', 'showroom', 'appliances', 'counter', 'shop');
  }
  if (cat === 'order' || /order|coffee|tea|drink|pint|pastry|meal/.test(lbl)) {
    return findTag('counter', 'bar', 'order');
  }
  if (cat === 'work' || id.startsWith('work.')) {
    return findTag('counter', 'bar', 'inner', 'racks', 'bay', 'office', 'workshop', 'clinic-exam', 'study', 'work');
  }
  if (cat === 'fitness' || /work out|exercise|lift|cardio|run|gym|stretch|weights|routine|class|sparring|dojo|self-train/.test(lbl)) {
    return findTag('mats', 'ring', 'studio', 'weights', 'cardio', 'workout', 'living');
  }
  if (cat === 'skills' || /study|read|book|write|class|practice|learn|theory/.test(lbl)) {
    return findTag('classroom', 'study', 'stacks', 'office', 'living', 'books');
  }
  if (cat === 'home' || cat === 'leisure' || /tv|relax|clean|rest/.test(lbl)) {
    return findTag('living', 'lounge', 'relax');
  }
  return null;
}

/**
 * Classify which specific seat or standing spot inside `roomId` an action belongs to (or `null` if general to the room).
 */
export function spotIdForOption(place: Place | undefined, roomId: string, opt: { actionId: string; category: string; label: string }): string | null {
  const room = roomsOfPlace(place).find((r) => r.id === roomId);
  if (!room) return null;
  const spots = spotsOfRoom(room);
  if (!spots.length) return null;

  const findSpot = (...tags: string[]) => spots.find((s) => tags.some((t) => s.id === t || s.tags?.includes(t)))?.id ?? null;

  const pref = preferredSpotForAction(place, opt.actionId);
  if (pref && pref.room.id === roomId) return pref.spot.id;

  const id = opt.actionId.toLowerCase();
  const cat = opt.category.toLowerCase();
  const lbl = opt.label.toLowerCase();

  if (id === 'core-life.drink-water') return findSpot('sink', 'fridge', 'vanity');
  if (id === 'core-life.freshen-up') return findSpot('vanity', 'groom', 'hygiene');
  if (id === 'core-life.people-watch') return findSpot('window', 'bistro-1', 'bistro-2', 'stool', 'stools', 'booth');
  if (id === 'core-life.unwind') return findSpot('sofa', 'armchair', 'window', 'relax');
  if (id === 'core-life.desk-focus') return findSpot('desk', 'carrel', 'table', 'study');
  if (id.includes('dish') || /wash dish|scrub|sink/.test(lbl)) return findSpot('sink', 'dishes');
  if (id.includes('cook') || id.includes('leftover') || /cook|reheat|meal/.test(lbl)) return findSpot('stove', 'cook');
  if (id === 'core-life.eat' || /eat /.test(lbl)) return findSpot('table', 'stool', 'bistro-1', 'eat');
  if (id.includes('shower') || /shower/.test(lbl)) return findSpot('shower');
  if (id.includes('groom') || /groom|get ready|mirror|freshen/.test(lbl)) return findSpot('vanity', 'groom', 'hygiene');
  if (id.includes('sleep') || id.includes('nap') || /sleep|nap/.test(lbl)) return findSpot('bed', 'sleep');
  if (cat === 'clothes' || /outfit|wardrobe|dress|change clothes/.test(lbl)) return findSpot('wardrobe', 'bench', 'clothes');
  if (id === 'core-life.tv' || /watch tv|tv/.test(lbl)) return findSpot('sofa', 'tv');
  if (cat === 'games' || /chess|checkers|card|game|poker|solitaire/.test(lbl)) return findSpot('sofa', 'booth', 'armchair', 'games');
  if (cat === 'work' || id.startsWith('work.')) return findSpot('behind', 'work', 'teller', 'desk', 'bay', 'stand', 'table');
  if (cat === 'order' || /order|coffee|tea|drink|pint|pastry|sandwich/.test(lbl)) return findSpot('front', 'stools', 'order');
  if (cat === 'shop' || /buy|shop|browse/.test(lbl)) return findSpot('shelves', 'stalls', 'bay', 'plinths', 'cars', 'stand', 'front', 'shop');
  if (/study|read|book|write|learn|theory/.test(lbl)) return findSpot('desk', 'table', 'carrel', 'window', 'armchair', 'study', 'books');
  if (/work out|exercise|lift|weights|cardio|treadmill|row/.test(lbl)) return findSpot('bench', 'rack', 'treadmill', 'rower', 'workout');
  return null;
}

/** Determine which room an NPC inside `place` is naturally hanging out in (stateless fallback). */
export function npcRoomId(place: Place | undefined, npcId: string, busy = false): string | undefined {
  const rooms = roomsOfPlace(place);
  if (!rooms.length) return undefined;
  if (busy) {
    const workRoom = rooms.find((r) => r.id === 'counter' || r.id === 'bar' || r.tags?.includes('work'));
    if (workRoom) return workRoom.id;
  }
  const socialRooms = rooms.filter((r) => r.id !== 'bathroom' && r.id !== 'bedroom' && r.id !== 'locker' && levelOf(r) >= 0);
  const pool = socialRooms.length ? socialRooms : rooms;
  let h = 0;
  for (let i = 0; i < npcId.length; i++) h = (h * 31 + npcId.charCodeAt(i)) >>> 0;
  return pool[h % pool.length]!.id;
}

/** The room and spot a resident is at inside `place`, if they're there. */
export function npcLocationOf(
  game: Game,
  place: Place | undefined,
  npcId: string,
): { roomId: string; spotId: string; spot: RoomSpotDef; room: RoomDef; busy: boolean } | undefined {
  if (!place || game.world.characters[npcId]?.location !== place.id) return undefined;
  const at = residentDoing(game, npcId);
  return at ? { roomId: at.room.id, spotId: at.spot.id, spot: at.spot, room: at.room, busy: at.busy } : undefined;
}

/** Walk the player over to `npcId`'s room and right next to them (sharing their booth/sofa, or standing across the counter). */
export function walkToNpc(game: Game, npcId: Id): boolean {
  const place = game.world.places[game.player.location];
  const loc = npcLocationOf(game, place, npcId);
  if (!place || !loc) return false;

  const spots = spotsOfRoom(loc.room);
  let targetSpotId = loc.spotId;
  // If the NPC is behind a work counter/bar, walk up to the customer side of that counter!
  if (loc.spot.tags?.includes('work')) {
    const customerSpot = spots.find((s) => !s.tags?.includes('work') && !s.tags?.includes('entry')) ?? spots.find((s) => !s.tags?.includes('work'));
    if (customerSpot) targetSpotId = customerSpot.id;
  } else if ((loc.spot.capacity ?? 1) < 2) {
    const openSpot = spots.find((s) => s.id !== loc.spotId && !s.tags?.includes('work'));
    if (openSpot) targetSpotId = openSpot.id;
  }
  // They stay put for the company rather than wandering off mid-sentence.
  if (!loc.busy) game.emit('room.npcSpot', { place: place.id, who: npcId, room: loc.roomId, spot: loc.spotId, until: game.world.time + 60 });
  return enterSpot(game, place.id, loc.roomId, targetSpotId);
}

// Reducer shared with actions that must change rooms and belongings atomically.
export function applyRoomEntry(world: World, d: { place: Id; room: string; spot?: string }) {
  const allRooms = { ...((world.flags.currentRoom as Record<string, string> | undefined) ?? {}) };
  allRooms[d.place] = d.room;
  world.flags.currentRoom = allRooms;

  const allSpots = { ...((world.flags.currentSpot as Record<string, string> | undefined) ?? {}) };
  if (d.spot) allSpots[d.place] = d.spot;
  else delete allSpots[d.place];
  world.flags.currentSpot = allSpots;
}
export function registerRoomSystem(api: ModApi): void {
  api.event<{ place: Id; room: string; spot?: string }>({
    id: 'room.enter',
    reduce: applyRoomEntry,
    describe: () => null,
  });

  api.event<{ place: Id; who: Id; room: string; spot: string; until?: number }>({
    id: 'room.npcSpot',
    reduce(world, d) {
      const all = { ...((world.flags.npcSpots as Record<string, Record<string, { room: string; spot: string; until?: number }>> | undefined) ?? {}) };
      const byPlace = { ...(all[d.place] ?? {}) };
      byPlace[d.who] = { room: d.room, spot: d.spot, ...(d.until ? { until: d.until } : {}) };
      all[d.place] = byPlace;
      world.flags.npcSpots = all;
    },
    describe: () => null,
  });

  // Reset the destination's active room/spot cleanly to its standing entrance whenever the player arrives from elsewhere
  api.on('move', (ev, game) => {
    const who = ev.data.who as Id | undefined;
    const to = ev.data.to as Id | undefined;
    if (!who || !to) return;
    if (who !== game.world.playerId) return;
    const rooms = roomsOfPlace(game.world.places[to]);
    if (!rooms.length) return;
    const firstSpot = entrySpotOfRoom(rooms[0]!);
    const map = (game.world.flags.currentRoom as Record<string, string> | undefined) ?? {};
    const smap = (game.world.flags.currentSpot as Record<string, string> | undefined) ?? {};
    if (map[to] !== rooms[0]!.id || (firstSpot && smap[to] !== firstSpot.id)) {
      game.emit('room.enter', { place: to, room: rooms[0]!.id, ...(firstSpot ? { spot: firstSpot.id } : {}) });
    }
  });

  // ---- Spot-native everyday life actions (with home furniture synergy) ----
  const placedFurnitureDefs = (game: Game, placeId: Id) => {
    const ids = ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[placeId] ?? [];
    const reg = game.content.customRegistry<{
      id: string;
      slot: string;
      tv?: number;
      decor?: number;
      skillBonus?: Record<string, number>;
    }>('furniture');
    return ids.map((id) => reg?.get(id)).filter((d): d is NonNullable<typeof d> => !!d);
  };

  api.text('core-life.unwind', [
    'You put your feet up for twenty quiet minutes and let your shoulders drop.',
    'Twenty unhurried minutes with nowhere you have to be. Your thoughts settle.',
    'You lean back, listen to the hum of the building, and take a slow breath.',
    'A quiet pause on the couch takes the edge off the day.',
    'You stretch out for a bit and watch the light drift across the floor.',
    'Nothing urgent, nobody knocking — just twenty calm minutes to yourself.',
  ]);
  api.text('core-life.unwind.cosy', [
    'You sink into your cosy corner for twenty unhurried minutes. The room feels genuinely yours.',
    'Soft light, familiar furniture, and twenty minutes to breathe. Home is working.',
    'You curl up where you like best and let the day loosen its grip.',
    'The flat feels warm and lived-in as you take twenty easy minutes for yourself.',
    'You lean back into the cushions and enjoy how comfortable you have made this room.',
    'A quiet twenty minutes in a room that actually feels like home.',
  ]);
  api.text('core-life.freshen-up', [
    'Cold water on your face, tidy your hair in the mirror — quick reset.',
    'A quick splash at the sink and a fresh towel. Much better.',
    'You rinse your face, straighten your collar, and feel sharper at once.',
    'Five minutes at the mirror and cool water wake you right back up.',
    'You wash your hands and face with brisk cold water. Ready to carry on.',
    'A quick freshen-up at the basin takes the staleness off the hour.',
  ]);
  api.text('core-life.people-watch', [
    'You settle in, watch conversations drift past, and enjoy the hum of the room.',
    'Cups clink, coats rustle, and snippets of other lives float by for a pleasant quarter-hour.',
    'You sit back by the window and watch the street move at its own pace.',
    'A quiet fifteen minutes taking in the regulars, the chatter, and the warm light.',
    'You let your gaze wander across the room — laughter at one table, quiet focus at another.',
    'Nobody needs anything from you for fifteen minutes; it is good just to be around people.',
  ]);
  api.text('core-life.desk-focus', [
    'You clear a quiet stretch at your desk and sharpen your workflow with focused practice.',
    'Forty-five clean minutes at your desk — notes tidy, mind clear, real progress made.',
    'You work through a tricky problem at your own pace and leave smarter than you sat down.',
    'A good home-desk session: no distractions, steady focus, and something finally clicks.',
    'You open your notes, practice deliberately, and feel the skill settling into habit.',
    'Having a proper workspace pays off — forty-five minutes fly by in crisp concentration.',
  ]);

  api.action({
    id: 'core-life.unwind',
    label: 'Unwind on the couch',
    category: 'Leisure',
    priority: 65,
    note: (ctx) => {
      const furn = placedFurnitureDefs(ctx.game, ctx.place.id);
      const seatBoost = Math.max(1, ...furn.map((d) => d.tv ?? 1));
      const decor = furn.reduce((s, d) => s + (d.decor ?? 0), 0);
      if (seatBoost > 1 || decor >= 2) return `Boosted by your furniture (+${Math.round(8 * seatBoost + Math.min(4, decor))} fun)`;
      return 'Put your feet up and breathe';
    },
    visible: (ctx) => owns(ctx.place, ctx.actor.id) && ctx.place.tags.includes('home') && !ctx.place.tags.includes('dorm'),
    minutes: 20,
    benefits: (ctx) => {
      const furn = placedFurnitureDefs(ctx.game, ctx.place.id);
      const seatBoost = Math.max(1, ...furn.map((d) => d.tv ?? 1));
      const decor = furn.reduce((s, d) => s + (d.decor ?? 0), 0);
      return { 'need.fun': Math.round(8 * seatBoost + Math.min(4, decor)), 'need.energy': 4 };
    },
    perform(ctx) {
      const living = roomsOfPlace(ctx.place).find((r) => r.id === 'living' || r.kind === 'living' || r.kind === 'cottage');
      if (living) enterSpot(ctx.game, ctx.place.id, living.id, 'sofa');
      const furn = placedFurnitureDefs(ctx.game, ctx.place.id);
      const seatBoost = Math.max(1, ...furn.map((d) => d.tv ?? 1));
      const decor = furn.reduce((s, d) => s + (d.decor ?? 0), 0);
      const funGain = Math.round(8 * seatBoost + Math.min(4, decor));
      ctx.game.addStats(ctx.actor.id, { 'need.fun': funGain, 'need.energy': 4 });
      ctx.game.narrate(ctx.game.text(seatBoost > 1 || decor >= 3 ? 'core-life.unwind.cosy' : 'core-life.unwind'));
    },
  });

  api.action({
    id: 'core-life.freshen-up',
    label: 'Freshen up at the sink',
    category: 'Needs',
    note: 'Quick splash of water',
    visible: (ctx) => ctx.place.tags.includes('shower') && (owns(ctx.place, ctx.actor.id) || ctx.place.tags.includes('public-shower')),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.hygiene') > 95 ? "You're already fresh." : true),
    minutes: 5,
    benefits: () => ({ 'need.hygiene': 18 }),
    perform(ctx) {
      const bath = roomsOfPlace(ctx.place).find((r) => r.id === 'bathroom' || r.kind === 'bathroom' || r.kind === 'locker');
      if (bath) enterSpot(ctx.game, ctx.place.id, bath.id, 'vanity');
      ctx.game.addStats(ctx.actor.id, { 'need.hygiene': 18 });
      ctx.game.narrate(ctx.game.text('core-life.freshen-up'));
    },
  });

  api.action({
    id: 'core-life.people-watch',
    label: 'People-watch & soak it in',
    category: 'Leisure',
    priority: 65,
    note: 'Relax from a window seat or patio table',
    visible: (ctx) =>
      ctx.place.public &&
      (ctx.place.kind === 'cafe' || ctx.place.kind === 'pub' || ctx.place.tags.includes('cafe') || ctx.place.tags.includes('bar')),
    available: (ctx) => (ctx.game.isOpen(ctx.place) ? true : 'Closed.'),
    minutes: 15,
    benefits: () => ({ 'need.fun': 6, 'need.social': 4 }),
    perform(ctx) {
      const curRoom = currentRoomOf(ctx.game, ctx.place.id);
      if (!curRoom || (curRoom.id !== 'lounge' && curRoom.id !== 'patio')) {
        const lounge = roomsOfPlace(ctx.place).find((r) => r.id === 'lounge' || r.id === 'patio');
        if (lounge) enterSpot(ctx.game, ctx.place.id, lounge.id);
      }
      ctx.game.addStats(ctx.actor.id, { 'need.fun': 6, 'need.social': 4 });
      ctx.game.narrate(ctx.game.text('core-life.people-watch'));
    },
  });

  api.action({
    id: 'core-life.desk-focus',
    label: 'Practice at your desk',
    category: 'Skills',
    note: (ctx) => {
      const furn = placedFurnitureDefs(ctx.game, ctx.place.id);
      const mult = furn.reduce((m, d) => m * (d.skillBonus?.['skill.computing'] ?? 1), 1);
      return mult > 1 ? `Desk bonus +${Math.round((mult - 1) * 100)}% computing` : 'Focused home practice';
    },
    visible: (ctx) =>
      owns(ctx.place, ctx.actor.id) &&
      placedFurnitureDefs(ctx.game, ctx.place.id).some((d) => d.slot === 'desk') &&
      ctx.game.content.stats.has('skill.computing'),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 18 ? 'Too tired to focus.' : true),
    minutes: 45,
    benefits: () => ({ 'skill.computing': 1.5 }),
    perform(ctx) {
      const furn = placedFurnitureDefs(ctx.game, ctx.place.id);
      const mult = furn.reduce((m, d) => m * (d.skillBonus?.['skill.computing'] ?? 1), 1);
      const deskRoom = roomsOfPlace(ctx.place).find((r) => r.id === 'study' || r.id === 'bedroom') ?? roomsOfPlace(ctx.place)[0];
      if (deskRoom) enterSpot(ctx.game, ctx.place.id, deskRoom.id, 'desk');
      const curSkill = ctx.game.stat(ctx.actor.id, 'skill.computing');
      const gain = Math.max(0.5, (2.0 - curSkill / 45) * 0.75 * mult);
      ctx.game.addStats(ctx.actor.id, { 'skill.computing': gain, 'need.energy': -4, 'need.fun': -1 });
      ctx.game.narrate(ctx.game.text('core-life.desk-focus'));
    },
  });
}
