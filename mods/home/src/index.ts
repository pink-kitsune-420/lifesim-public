// Home (T-503): furniture that changes how you live (a better bed means better sleep, a sofa makes TV better,
// decorations make a place cosy), and moving house as one event, so a setting can offer flats, hostels or evictions.
// Setting-free: homes are places tagged `home`; `dorm` marks a shared room (a hostel).

import { money, SLOTS, type Game, type Id, type ItemSize, type ModApi, type ModDefinition, owns } from '@lifesim/engine';
import {
  defaultRoomForFurniture,
  designPrice,
  designOf,
  externalFurnitureById,
  furnitureBookOf,
  furnitureDefOf,
  furnitureLabel,
  ownedDesigns,
  sandboxRulesOf,
  externalFurnitureOf,
  registerExternalFurniture,
  roomFurniture,
  unregisterExternalFurniture,
  containerContents,
  containerItemCount,
  homeContainerId,
  pay,
  roomsOfPlace,
  vehicleCargoSummary,
  type FurnitureDesign,
  type ImpressionDef,
  type OwnedDesign,
} from '@lifesim/mod-core-life';

export { externalFurnitureById, externalFurnitureOf, registerExternalFurniture, unregisterExternalFurniture };

export interface FurnitureDef {
  /** Also the item id. */
  id: string;
  /** Room slot: 'bed', 'seat'/'seating', 'desk', 'kitchen', 'lighting', 'storage', 'decor', or any setting-defined slot. */
  slot: string;
  /** Flat top for one garment in the assigned room, in metres (0.7–1). */
  garmentHeight?: number;
  /** "a good mattress": for messages. */
  name: string;
  /** Multiplies the energy you get from sleeping (beds). */
  sleep?: number;
  /** Multiplies the fun from watching TV (seats). */
  tv?: number;
  /** Decoration points; 3 make a home cosy. */
  decor?: number;
  /** Extra meal food recovery multiplier for kitchen gear (e.g. 1.15). */
  mealBonus?: number;
  /** Skill gain multipliers while practicing/studying at home (e.g. { 'skill.computing': 1.15 }). */
  skillBonus?: Record<string, number>;
  /** Fixed resale refund (defaults to 50% of item price). */
  sellValue?: number;
  /** Physical item size when moving/buying (defaults to 'bulky' for large furniture, 'medium' for decor/lighting). */
  size?: ItemSize;
  /** Extra home container capacity granted while placed in your home. */
  storage?: { kind: 'closet' | 'fridge' | 'freezer' | 'pantry' | 'general'; capacity: number };
  /** Which piece of furniture the world views draw, e.g. 'long-table', and its width and depth in metres. Guessed from the name when absent. */
  look?: { shape: string; w: number; d: number };
  /** Put together from parts: drawn, placed and used as it was designed, in every view. Goes before `look`. */
  design?: FurnitureDesign;
}

const COSY_AT = 3;
const MAX_DECOR = 6;
/** Sleep in a shared dorm: bunks, snoring, lights at 3 am. */
const DORM_SLEEP = 0.75;

const defs = (game: Game) => game.content.customRegistry<FurnitureDef>('furniture')!;
export const furnitureAt = (game: Game, place: Id): string[] =>
  ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[place] ?? [];
const pieces = (game: Game, place: Id) =>
  furnitureAt(game, place)
    .map((id) => furnitureDefOf<FurnitureDef>(game, id))
    .filter((d): d is FurnitureDef => !!d);
/** Two sofas don't share a place, but what somebody designed never pushes anything out. */
const replaces = (next: FurnitureDef, old: FurnitureDef): boolean => {
  const norm = (s: string) => (s === 'seat' ? 'seating' : s);
  return next.slot !== 'decor' && !designOf(next) && !designOf(old) && norm(old.slot) === norm(next.slot) && old.id !== next.id;
};

function canFurnishPlace(game: Game, who: Id, placeId: Id): boolean {
  const place = game.world.places[placeId];
  if (!place || place.tags.includes('dorm')) return false;
  if (owns(place, who)) return true;
  const bizMap = (game.world.flags.businesses as { businesses?: Record<string, { placeId?: Id; ownerId?: Id }> } | undefined)?.businesses ?? {};
  return Object.values(bizMap).some((b) => b.placeId === placeId && (!b.ownerId || b.ownerId === who));
}
export const decorOf = (game: Game, place: Id) => pieces(game, place).reduce((s, d) => s + (d.decor ?? 0), 0);
export const homeMealBonus = (game: Game, place: Id) => Math.max(1, ...pieces(game, place).map((d) => d.mealBonus ?? 1));
export const homeSkillBonus = (game: Game, place: Id, skillId: string) => pieces(game, place).reduce((m, d) => m * (d.skillBonus?.[skillId] ?? 1), 1);

export interface PlacedFurnitureView {
  id: string;
  label: string;
  name: string;
  slot: string;
  roomId: string;
  def: FurnitureDef;
  bonusSummary: string;
}

export { defaultRoomForFurniture };

export function furnitureBonusSummary(d: FurnitureDef): string {
  const parts: string[] = [];
  if (d.sleep && d.sleep > 1) parts.push(`Sleep ×${d.sleep}`);
  if (d.tv && d.tv > 1) parts.push(`TV ×${d.tv}`);
  if (d.mealBonus && d.mealBonus > 1) parts.push(`Meals +${Math.round((d.mealBonus - 1) * 100)}%`);
  if (d.skillBonus) {
    for (const [k, v] of Object.entries(d.skillBonus)) {
      if (v > 1) parts.push(`${k.replace(/^skill\./, '')} +${Math.round((v - 1) * 100)}%`);
    }
  }
  if (d.storage) parts.push(`+${d.storage.capacity} ${d.storage.kind}`);
  if (d.decor) parts.push(`+${d.decor} cosy`);
  if (d.slot === 'dishwasher') parts.push('2-min dishwash');
  return parts.join(' · ');
}

/** Return all furniture pieces currently placed in `placeId` along with their assigned room and bonus summary. */
export function furnitureInPlace(game: Game, placeId: Id): PlacedFurnitureView[] {
  return roomFurniture<FurnitureDef>(game, placeId).map((row) => ({ ...row, bonusSummary: furnitureBonusSummary(row.def) }));
}

/** Move an already-placed piece of furniture to `roomId` inside `placeId` (0 game-minutes, event-sourced). */
export function moveFurnitureToRoom(game: Game, placeId: Id, itemId: string, roomId: string): { ok: boolean; message: string } {
  const place = game.world.places[placeId];
  const rooms = roomsOfPlace(place);
  const target = rooms.find((r) => r.id === roomId);
  if (!target) return { ok: false, message: 'Room not found.' };
  if (!furnitureAt(game, placeId).includes(itemId)) return { ok: false, message: 'Furniture is not placed here.' };
  const label = furnitureLabel(game, itemId, itemId);
  game.emit('home.placeInRoom', { place: placeId, item: itemId, room: target.id });
  return { ok: true, message: `Moved ${label} to ${target.name}.` };
}

/** Place an owned furniture piece (from bag, home stash, or parked vehicle) straight into `roomId` (event-sourced). */
export function placeFurnitureInRoom(game: Game, who: Id, placeId: Id, itemId: string, roomId?: string): { ok: boolean; message: string } {
  const place = game.world.places[placeId];
  if (!place || !canFurnishPlace(game, who, placeId)) {
    return { ok: false, message: "You can't place furniture here." };
  }
  const d = furnitureDefOf<FurnitureDef>(game, itemId, game.world.characters[who]?.age);
  if (!d) return { ok: false, message: 'Not a placeable furniture item.' };
  const here = pieces(game, placeId);
  if (d.slot !== 'decor' && here.some((p) => p.slot === d.slot && p.id === d.id)) {
    return { ok: false, message: `You already have ${d.name} set up.` };
  }
  if (d.slot === 'decor' && decorOf(game, placeId) >= MAX_DECOR) {
    return { ok: false, message: 'Your home is already at maximum decor capacity.' };
  }
  // A design is kept as a design, not as a thing in a bag: once it is yours it can be set up wherever you live.
  if (Object.hasOwn(ownedDesigns(game.world), itemId)) return setUpDesign(game, placeId, d, roomId);
  const homeStashId = homeContainerId(placeId, 'general');
  const veh = vehicleCargoSummary(game, who).find((v) => v.here && containerItemCount(game, v.containerId, d.id) > 0);
  if (game.has(who, d.id) > 0) {
    game.give(who, d.id, -1);
  } else if (containerItemCount(game, homeStashId, d.id) > 0) {
    game.emit('storage.adjust', { container: homeStashId, item: d.id, delta: -1 });
  } else if (veh) {
    game.emit('storage.adjust', { container: veh.containerId, item: d.id, delta: -1 });
  } else {
    return { ok: false, message: 'You do not have that furniture item on hand.' };
  }
  const existing = here.find((p) => replaces(d, p));
  if (existing) {
    game.emit('home.unfurnish', { place: placeId, item: existing.id });
    game.emit('storage.adjust', { container: homeStashId, item: existing.id, delta: 1 });
  }
  const targetRoom = roomId && roomsOfPlace(place).some((r) => r.id === roomId) ? roomId : defaultRoomForFurniture(place, d);
  game.emit('home.furnish', { place: placeId, item: d.id });
  game.emit('home.placeInRoom', { place: placeId, item: d.id, room: targetRoom });
  const rName = roomsOfPlace(place).find((r) => r.id === targetRoom)?.name ?? targetRoom;
  return {
    ok: true,
    message: existing ? `Replaced ${existing.name} with ${d.name} in ${rName} (old one moved to Home Stash).` : `Placed ${d.name} in ${rName}.`,
  };
}

/** Purchase and place a registered external furniture item directly into a home or owned business room (event-sourced). */
export function acquireAndPlaceExternalFurniture(
  game: Game,
  who: Id,
  placeId: Id,
  itemId: string,
  roomId?: string,
): { ok: boolean; message: string } {
  const place = game.world.places[placeId];
  if (!place || !canFurnishPlace(game, who, placeId)) {
    return { ok: false, message: "You can't furnish this place." };
  }
  const spec = externalFurnitureById(itemId, game.world.characters[who]?.age);
  if (!spec) return { ok: false, message: 'Furniture item is not available.' };
  if (furnitureAt(game, placeId).includes(itemId)) {
    return { ok: false, message: `${spec.label} is already placed here.` };
  }
  const cash = game.content.stats.has('money') ? game.stat(who, 'money') : spec.price;
  if (cash < spec.price) {
    return { ok: false, message: `Need ${money(spec.price)} to buy ${spec.label}.` };
  }
  if (spec.price > 0) {
    pay(game, who, -spec.price, { with: place.name, category: 'home', note: `Bought ${spec.label}` });
  }
  const targetRoom = roomId && roomsOfPlace(place).some((r) => r.id === roomId) ? roomId : defaultRoomForFurniture(place, spec.def);
  game.emit('home.furnish', { place: placeId, item: itemId });
  game.emit('home.placeInRoom', { place: placeId, item: itemId, room: targetRoom });
  const rName = roomsOfPlace(place).find((r) => r.id === targetRoom)?.name ?? targetRoom;
  return { ok: true, message: `Purchased and placed ${spec.label} in ${rName}.` };
}

/** Pack up a placed furniture piece back into Home Stash (event-sourced). */
export function packUpFurniture(game: Game, placeId: Id, itemId: string): { ok: boolean; message: string } {
  if (!furnitureAt(game, placeId).includes(itemId)) return { ok: false, message: 'Not placed here.' };
  const label = furnitureLabel(game, itemId, itemId);
  game.emit('home.unfurnish', { place: placeId, item: itemId });
  if (Object.hasOwn(ownedDesigns(game.world), itemId)) return { ok: true, message: `Packed up ${label}. Set it up again whenever you like.` };
  game.emit('storage.adjust', { container: homeContainerId(placeId, 'general'), item: itemId, delta: 1 });
  return { ok: true, message: `Packed up ${label} into Home Stash.` };
}

// ---- Furniture people design themselves ----

export const DESIGN_COST = 'home.designs';

function setUpDesign(game: Game, placeId: Id, d: FurnitureDef, roomId?: string): { ok: boolean; message: string } {
  const place = game.world.places[placeId]!;
  if (furnitureAt(game, placeId).includes(d.id)) return { ok: false, message: `You already have ${d.name} set up.` };
  // There is one of it: it moves here from wherever it stood.
  for (const [at, ids] of Object.entries((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {}))
    if (ids.includes(d.id)) game.emit('home.unfurnish', { place: at, item: d.id });
  const room = roomId && roomsOfPlace(place).some((r) => r.id === roomId) ? roomId : defaultRoomForFurniture(place, d);
  game.emit('home.furnish', { place: placeId, item: d.id });
  game.emit('home.placeInRoom', { place: placeId, item: d.id, room });
  return { ok: true, message: `Placed ${d.name} in ${roomsOfPlace(place).find((r) => r.id === room)?.name ?? room}.` };
}

/** What having this made costs in this life: nothing where designs or shopping are free, or once it is yours. */
export function designCost(game: Game, design: FurnitureDesign): number {
  if (Object.hasOwn(ownedDesigns(game.world), design.id)) return 0;
  if (!game.content.worldOptions.has(DESIGN_COST) || game.option<string>(DESIGN_COST) !== 'paid' || sandboxRulesOf(game).freeShopping) return 0;
  return designPrice(design, furnitureBookOf(game.content));
}

/** Why somebody can't put their own furniture here, or null when they can. */
export function whyNotFurnish(game: Game, who: Id, placeId: Id): string | null {
  const place = game.world.places[placeId];
  if (!place) return 'You are not anywhere you can furnish.';
  if (place.tags.includes('dorm')) return "There's nowhere to put it in a dorm.";
  return canFurnishPlace(game, who, placeId) ? null : `${place.name} isn’t yours to furnish.`;
}

/**
 * Make a design real in this life: a copy goes into the save, it is paid for if designs cost money, and it is set up.
 * The same design again changes the one that is there. The design has to be a clean one, see `readFurnitureDesign`.
 */
export function buildDesign(game: Game, who: Id, placeId: Id, design: FurnitureDesign, roomId?: string): { ok: boolean; message: string } {
  const no = whyNotFurnish(game, who, placeId);
  if (no) return { ok: false, message: no };
  if (game.content.customRegistry<FurnitureDef>('furniture')?.has(design.id))
    return { ok: false, message: 'Something else already goes by that id.' };
  const before = Object.hasOwn(ownedDesigns(game.world), design.id) ? ownedDesigns(game.world)[design.id] : undefined;
  if (!before && Object.keys(ownedDesigns(game.world)).length >= MAX_DESIGNS)
    return { ok: false, message: `A life can hold ${MAX_DESIGNS} designs. Scrap one first.` };
  const cost = designCost(game, design);
  if (cost > 0 && game.content.stats.has('money') && game.stat(who, 'money') < cost)
    return { ok: false, message: `Having it made costs ${money(cost)}.` };
  if (cost > 0) pay(game, who, -cost, { with: 'Workshop', category: 'home', note: `Had ${design.name} made` });
  game.emit('home.design.add', { id: design.id, design, paid: before?.paid ?? cost });
  const d = furnitureDefOf<FurnitureDef>(game, design.id)!;
  if (furnitureAt(game, placeId).includes(design.id)) {
    if (roomId) game.emit('home.placeInRoom', { place: placeId, item: design.id, room: roomId });
    return { ok: true, message: `Updated ${d.name}.` };
  }
  return setUpDesign(game, placeId, d, roomId);
}

/** Take a design out of this life for good, from wherever it stands. */
export function scrapDesign(game: Game, id: string): { ok: boolean; message: string } {
  const own = Object.hasOwn(ownedDesigns(game.world), id) ? ownedDesigns(game.world)[id] : undefined;
  if (!own) return { ok: false, message: 'That design is not in this life.' };
  for (const [at, ids] of Object.entries((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {}))
    if (ids.includes(id)) game.emit('home.unfurnish', { place: at, item: id });
  game.emit('home.design.remove', { id });
  return { ok: true, message: `Scrapped ${own.design.name}.` };
}
const MAX_DESIGNS = 60;

export function registerFurniture(api: ModApi, def: FurnitureDef, label: string, price: number, description: string): void {
  api.registry<FurnitureDef>('furniture').add(def);
  const size: ItemSize = def.size ?? (def.slot === 'decor' || def.slot === 'lighting' || def.slot === 'kitchen' ? 'medium' : 'bulky');
  api.item({ id: def.id, label, price, size, tags: ['furniture', `slot:${def.slot}`, 'sold:furniture'], description });
}
const isHome = (game: Game, who: Id, place: { id: Id; owner?: Id; tags: string[] }) =>
  owns(place, who) && game.char(who).homeId === place.id && place.tags.includes('home');

/**
 * Move someone's home (a new flat, a hostel after an eviction): the old home is given up (hidden, no owner), the new
 * one becomes theirs. Furniture comes along unless `leaveFurniture` (an eviction).
 */
export function moveHome(game: Game, who: Id, to: Id, opts: { leaveFurniture?: boolean } = {}): void {
  game.emit('home.move', { who, from: game.char(who).homeId ?? null, to, leaveFurniture: !!opts.leaveFurniture });
}

export const home: ModDefinition = {
  id: 'home',
  name: 'Home',
  version: '0.1.0',
  description: 'Furniture that changes your days (a better bed, a sofa, plants and posters), and moving house.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    const reg = api.defineRegistry<FurnitureDef>('furniture');
    const add = (d: FurnitureDef, label: string, price: number, description: string) => {
      reg.add(d);
      const size: ItemSize = d.size ?? (d.slot === 'decor' || d.slot === 'lighting' || d.slot === 'kitchen' ? 'medium' : 'bulky');
      api.item({ id: d.id, label, price, size, tags: ['furniture', `slot:${d.slot}`, 'sold:furniture'], description });
    };
    add(
      { id: 'good-mattress', slot: 'bed', name: 'a good mattress', sleep: 1.3 },
      'A good mattress',
      180,
      'Memory foam. You will wonder how you slept before.',
    );
    add(
      { id: 'luxury-bed', slot: 'bed', name: 'a pocket-spring bed', sleep: 1.5, decor: 1 },
      'Pocket-spring bed',
      420,
      'Hotel-grade mattress on a solid oak frame. Deep, restorative sleep.',
    );
    add({ id: 'sofa', slot: 'seat', name: 'a sofa', tv: 1.4 }, 'A sofa', 150, 'Second-hand, deep and very soft.');
    add({ id: 'armchair', slot: 'seat', name: 'a reading armchair', tv: 1.25, decor: 1 }, 'Reading armchair', 110, 'Tufted velvet corner chair.');
    add(
      {
        id: 'study-desk',
        garmentHeight: 0.78,
        slot: 'desk',
        name: 'an oak study desk',
        skillBonus: { 'skill.computing': 1.2 },
        decor: 1,
        storage: { kind: 'general', capacity: 4 },
      },
      'Oak study desk',
      135,
      'Wide workspace with drawers (+4 home stash). Sharpens focus when studying or working from home.',
    );
    add(
      {
        id: 'standing-desk',
        garmentHeight: 0.98,
        slot: 'desk',
        name: 'a standing desk',
        skillBonus: { 'skill.computing': 1.3 },
        decor: 1,
        storage: { kind: 'general', capacity: 4 },
      },
      'Standing ergonomic desk',
      240,
      'Motorised desk built for long creative and coding sessions (+4 home stash).',
    );
    // Tables and counters: somewhere to put things. Each has its own slot, so they can all stand in one home.
    add(
      { id: 'side-table', slot: 'side-table', name: 'a small side table', size: 'large', look: { shape: 'side-table', w: 0.5, d: 0.5 } },
      'Small side table',
      35,
      'Room for a lamp, a book and a cup of tea. Things you put on it stay where you leave them.',
    );
    add(
      {
        id: 'dining-table',
        slot: 'dining-table',
        name: 'an oak dining table',
        decor: 1,
        size: 'bulky',
        look: { shape: 'long-table', w: 1.5, d: 0.8 },
      },
      'Oak dining table',
      165,
      'Seats four. Big enough for dinner and a board game side by side.',
    );
    add(
      {
        id: 'kitchen-island',
        slot: 'counter',
        name: 'a kitchen island',
        size: 'bulky',
        storage: { kind: 'pantry', capacity: 6 },
        look: { shape: 'island', w: 1.3, d: 0.65 },
      },
      'Kitchen island',
      230,
      'A free-standing counter with cupboards under it (+6 home pantry space). Plenty of worktop.',
    );
    add(
      { id: 'cookware-set', slot: 'kitchen', name: 'a cast-iron cookware set', mealBonus: 1.2, size: 'medium' },
      'Cast-iron cookware set',
      75,
      'Heavy Dutch oven and skillet. Unlocks pan-seared recipes and boosts home-cooked meal quality.',
    );
    add(
      { id: 'stand-mixer', slot: 'mixer', name: 'a stand mixer & bakeware set', mealBonus: 1.15, size: 'large' },
      'Stand Mixer & Bakeware',
      195,
      'Heavy-duty planetary mixer and tart pans. Unlocks artisan baking recipes (tarts, tea cakes, breads).',
    );
    add(
      { id: 'dishwasher', slot: 'dishwasher', name: 'a countertop dishwasher', size: 'bulky' },
      'Countertop Dishwasher',
      245,
      'Compact plumbed dishwasher — clears an entire sink of dirty dishes in 2 minutes with zero effort.',
    );
    add(
      { id: 'floor-lamp', slot: 'lighting', name: 'a warm floor lamp', decor: 1, size: 'medium' },
      'Warm floor lamp',
      48,
      'Amber linen shade that softens the whole flat.',
    );
    add(
      { id: 'bookshelf', slot: 'storage', name: 'a tall bookshelf', decor: 2, storage: { kind: 'general', capacity: 12 } },
      'Tall bookshelf',
      85,
      'Solid pine shelves for books, records, gear, and curios (+12 home stash).',
    );
    add(
      { id: 'oak-wardrobe', slot: 'closet', name: 'an oak wardrobe', decor: 1, storage: { kind: 'closet', capacity: 18 } },
      'Oak Wardrobe',
      260,
      'Full-height hanging wardrobe with deep drawers (+18 home closet space).',
    );
    add(
      {
        id: 'chest-of-drawers',
        garmentHeight: 0.9,
        slot: 'dresser',
        name: 'a pine chest of drawers',
        decor: 1,
        storage: { kind: 'closet', capacity: 10 },
      },
      'Pine Chest of Drawers',
      145,
      'Five tidy drawers for folded knitwear, shirts, and seasonal clothes (+10 home closet space).',
    );
    add(
      { id: 'pantry-rack', slot: 'pantry', name: 'a kitchen pantry rack', storage: { kind: 'pantry', capacity: 14 }, size: 'large' },
      'Kitchen Pantry Rack',
      95,
      'Tiered steel & timber pantry shelves for bulk groceries and dry goods (+14 home pantry space).',
    );
    add(
      { id: 'fridge-freezer', slot: 'fridge', name: 'a tall fridge-freezer', storage: { kind: 'fridge', capacity: 14 }, size: 'bulky' },
      'Tall Fridge-Freezer',
      380,
      'Quiet frost-free refrigerator with crisp produce drawers (+14 home fridge space).',
    );
    add(
      { id: 'home-yoga-mat', slot: 'fitness-mat', name: 'a cork yoga & stretch mat', skillBonus: { 'skill.fitness': 1.15 }, size: 'medium' },
      'Cork Yoga & Stretch Mat',
      28,
      'Grippy natural cork mat — boosts home Yoga, Mobility, BJJ/Judo solo drills, and Calisthenics (+30% XP).',
    );
    add(
      { id: 'home-dumbbells', slot: 'fitness-weights', name: 'an adjustable dumbbell set', skillBonus: { 'skill.fitness': 1.2 }, size: 'large' },
      'Adjustable Dumbbell Set',
      85,
      'Compact cast-iron dumbbell rack — boosts home Strength & Lifting sessions (+30% XP).',
    );
    add(
      { id: 'home-pullup-bar', slot: 'fitness-bar', name: 'a doorway pull-up & dip bar', skillBonus: { 'skill.fitness': 1.15 }, size: 'medium' },
      'Doorway Pull-Up & Dip Bar',
      45,
      'Sturdy multi-grip bar — boosts home Calisthenics and Strength workouts (+30% XP).',
    );
    add(
      { id: 'home-heavy-bag', slot: 'fitness-bag', name: 'a standing heavy punching bag', skillBonus: { 'skill.fitness': 1.25 }, size: 'bulky' },
      'Standing Heavy Punching Bag',
      120,
      'Weighted leather striking bag — boosts home Boxing, Muay Thai, Karate & Taekwondo training (+30% XP).',
    );
    add(
      { id: 'home-bench', slot: 'fitness-bench', name: 'a foldable weight bench', skillBonus: { 'skill.fitness': 1.15 }, size: 'large' },
      'Foldable Weight Bench',
      110,
      'Sturdy incline/flat workout bench — boosts home Dumbbell Press & Rows (+25% XP) and folds away neatly.',
    );
    add(
      { id: 'home-rower', slot: 'fitness-cardio', name: 'a compact rowing machine', skillBonus: { 'skill.fitness': 1.25 }, size: 'bulky' },
      'Compact Rowing Machine',
      260,
      'Smooth magnetic ergometer rower — unlocks low-impact home Rowing Intervals cardio workouts.',
    );
    add(
      { id: 'home-rings', slot: 'fitness-rings', name: 'wooden gymnastic rings', skillBonus: { 'skill.fitness': 1.2 }, size: 'medium' },
      'Wooden Gymnastic Rings',
      55,
      'Birch-wood rings with numbered straps — unlocks Ring Rows, Dips, and Pull-Ups at home.',
    );
    add(
      {
        id: 'storage-bench',
        slot: 'storage-bench',
        name: 'an upholstered storage bench',
        decor: 1,
        storage: { kind: 'general', capacity: 8 },
        size: 'large',
      },
      'Upholstered Storage Bench',
      120,
      'Entryway bench with a hinged trunk for bags, umbrellas, and everyday gear (+8 home stash).',
    );
    add({ id: 'houseplant', slot: 'decor', name: 'a houseplant', decor: 1 }, 'A houseplant', 15, 'A monstera that may outlive you.');
    add({ id: 'poster', slot: 'decor', name: 'a framed poster', decor: 1 }, 'A framed poster', 12, 'An exhibition you never went to, nicely framed.');
    add({ id: 'rug', slot: 'decor', name: 'a rug', decor: 2 }, 'A rug', 40, 'Warm underfoot, hides the worst of the floor.');
    api.condition({ id: 'cosy', label: 'Cosy', description: 'Home feels like home.', tone: 'good', mood: 5 });

    api.worldOption({
      id: DESIGN_COST,
      anytime: true,
      label: 'Furniture you design',
      type: 'select',
      default: 'free',
      description: 'Free: put your own designs in your home whenever you like. Costs money: you pay for materials and making.',
      options: [
        { value: 'free', label: 'Free' },
        { value: 'paid', label: 'Costs money' },
      ],
    });
    api.event<{ id: string; design: FurnitureDesign; paid: number }>({
      id: 'home.design.add',
      reduce(world, d) {
        const own: Record<string, OwnedDesign> = { ...ownedDesigns(world), [d.id]: { design: d.design, paid: d.paid } };
        world.flags.furnitureDesigns = own as unknown as (typeof world.flags)[string];
      },
      describe: () => null,
    });
    api.event<{ id: string }>({
      id: 'home.design.remove',
      reduce(world, d) {
        const own = { ...ownedDesigns(world) };
        delete own[d.id];
        if (Object.keys(own).length) world.flags.furnitureDesigns = own as unknown as (typeof world.flags)[string];
        else delete world.flags.furnitureDesigns;
      },
      describe: () => null,
    });
    api.event<{ place: Id; item: string }>({
      id: 'home.furnish',
      reduce(world, d) {
        const all = { ...((world.flags.furniture as Record<string, string[]> | undefined) ?? {}) };
        all[d.place] = [...(all[d.place] ?? []), d.item];
        world.flags.furniture = all;
      },
    });
    api.event<{ place: Id; item: string }>({
      id: 'home.unfurnish',
      reduce(world, d) {
        const all = { ...((world.flags.furniture as Record<string, string[]> | undefined) ?? {}) };
        const list = [...(all[d.place] ?? [])];
        const idx = list.indexOf(d.item);
        if (idx >= 0) list.splice(idx, 1);
        all[d.place] = list;
        world.flags.furniture = all;
        const roomsMap = { ...((world.flags.furnitureRooms as Record<string, Record<string, string>> | undefined) ?? {}) };
        if (roomsMap[d.place] && !list.includes(d.item)) {
          const byPlace = { ...roomsMap[d.place] };
          delete byPlace[d.item];
          roomsMap[d.place] = byPlace;
          world.flags.furnitureRooms = roomsMap;
        }
      },
    });
    api.event<{ place: Id; item: string; room: string }>({
      id: 'home.placeInRoom',
      reduce(world, d) {
        const all = { ...((world.flags.furnitureRooms as Record<string, Record<string, string>> | undefined) ?? {}) };
        const byPlace = { ...(all[d.place] ?? {}) };
        byPlace[d.item] = d.room;
        all[d.place] = byPlace;
        world.flags.furnitureRooms = all;
      },
      describe: () => null,
    });
    api.event<{ who: Id; from: Id | null; to: Id; leaveFurniture: boolean }>({
      id: 'home.move',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const old = d.from ? world.places[d.from] : undefined;
        const next = world.places[d.to]!;
        const all = { ...((world.flags.furniture as Record<string, string[]> | undefined) ?? {}) };
        // Someone else lives there: it stays theirs, with everything in it.
        const stays = old?.sharers?.filter((id) => id !== d.who) ?? [];
        if (old?.owner && old.owner !== d.who) stays.unshift(old.owner);
        if (old && stays.length) {
          old.owner = stays[0]!;
          if (stays.length > 1) old.sharers = stays.slice(1);
          else delete old.sharers;
        } else if (old) {
          delete old.owner;
          delete old.sharers;
          old.hidden = true;
          old.public = false;
          // Furniture comes along (or stays behind: an eviction); either way the old place is empty to us now.
          if (!d.leaveFurniture && all[old.id]?.length && !next.tags.includes('dorm')) all[next.id] = [...(all[next.id] ?? []), ...all[old.id]!];
          delete all[old.id];
        }
        world.flags.furniture = all;
        if (next.owner && next.owner !== d.who && world.characters[next.owner]?.isPlayer) next.sharers = [...(next.sharers ?? []), d.who];
        else next.owner = d.who;
        next.hidden = false;
        c.homeId = d.to;
        if (c.location === d.from) c.location = d.to;
      },
      describe: (d, world) => `${world.characters[d.who]?.name ?? d.who} moves to ${world.places[d.to]?.name ?? d.to}.`,
    });

    api.action({
      id: 'home.set-up',
      label: 'Set up',
      category: 'Home',
      visible: (ctx) => owns(ctx.place, ctx.actor.id) && ctx.place.tags.some((t) => t === 'home' || t === 'dorm'),
      variants(ctx) {
        const homeStashId = homeContainerId(ctx.place.id, 'general');
        const parkedContainers = vehicleCargoSummary(ctx.game, ctx.actor.id)
          .filter((v) => v.here)
          .map((v) => v.containerId);
        const ids = new Set<string>([
          ...Object.keys(ctx.actor.inventory).filter((id) => (ctx.actor.inventory[id] ?? 0) > 0),
          ...Object.keys(containerContents(ctx.game, homeStashId)),
          ...parkedContainers.flatMap((cid) => Object.keys(containerContents(ctx.game, cid))),
        ]);
        return [...ids]
          .map((id) => defs(ctx.game).get(id))
          .filter((d): d is FurnitureDef => !!d)
          .map((d) => ({ key: d.id, label: `Set up ${d.name}` }));
      },
      available(ctx) {
        if (ctx.place.tags.includes('dorm')) return "There's nowhere to put it in a dorm.";
        const d = defs(ctx.game).require(ctx.variant!.key);
        const here = pieces(ctx.game, ctx.place.id);
        if (d.slot !== 'decor' && here.some((p) => p.slot === d.slot && p.id === d.id)) return `You already have ${d.name}.`;
        if (d.slot === 'decor' && decorOf(ctx.game, ctx.place.id) >= MAX_DECOR) return 'There is no room for more.';
        return true;
      },
      minutes: 30,
      perform(ctx) {
        const d = defs(ctx.game).require(ctx.variant!.key);
        const existing = pieces(ctx.game, ctx.place.id).find((p) => replaces(d, p));
        const homeStashId = homeContainerId(ctx.place.id, 'general');
        if (ctx.game.has(ctx.actor.id, d.id) > 0) {
          ctx.game.give(ctx.actor.id, d.id, -1);
        } else if (containerItemCount(ctx.game, homeStashId, d.id) > 0) {
          ctx.game.emit('storage.adjust', { container: homeStashId, item: d.id, delta: -1 });
        } else {
          const veh = vehicleCargoSummary(ctx.game, ctx.actor.id).find((v) => v.here && containerItemCount(ctx.game, v.containerId, d.id) > 0);
          if (veh) ctx.game.emit('storage.adjust', { container: veh.containerId, item: d.id, delta: -1 });
        }
        if (existing) {
          ctx.game.emit('home.unfurnish', { place: ctx.place.id, item: existing.id });
          ctx.game.emit('storage.adjust', { container: homeStashId, item: existing.id, delta: 1 });
        }
        ctx.game.emit('home.furnish', { place: ctx.place.id, item: d.id });
        ctx.game.narrate(
          existing
            ? `You swap out ${existing.name} for ${d.name}. The place feels like an upgrade.`
            : `You set up ${d.name}. The place looks a little more like yours.`,
          'good',
        );
      },
    });

    api.action({
      id: 'home.sell',
      label: 'Sell furniture',
      category: 'Home',
      listed: false,
      visible: (ctx) => owns(ctx.place, ctx.actor.id) && pieces(ctx.game, ctx.place.id).length > 0,
      variants(ctx) {
        const seen = new Set<string>();
        const out: { key: string; label: string }[] = [];
        for (const d of pieces(ctx.game, ctx.place.id)) {
          if (seen.has(d.id)) continue;
          seen.add(d.id);
          const item = ctx.game.content.items.get(d.id);
          const refund = d.sellValue ?? Math.round((item?.price ?? 0) * 0.5);
          out.push({ key: d.id, label: `Sell ${d.name} (+${money(refund)})` });
        }
        return out;
      },
      available: (ctx) => furnitureAt(ctx.game, ctx.place.id).includes(ctx.variant!.key) || 'Not placed here.',
      minutes: 15,
      perform(ctx) {
        const d = furnitureDefOf<FurnitureDef>(ctx.game, ctx.variant!.key)!;
        const item = ctx.game.content.items.get(d.id);
        const refund = d.sellValue ?? Math.round((item?.price ?? 0) * 0.5);
        ctx.game.emit('home.unfurnish', { place: ctx.place.id, item: d.id });
        if (Object.hasOwn(ownedDesigns(ctx.game.world), d.id)) ctx.game.emit('home.design.remove', { id: d.id });
        if (refund > 0) pay(ctx.game, ctx.actor.id, refund, { with: ctx.place.name, category: 'sales', note: `Sold ${d.name}` });
        ctx.game.narrate(`You sell ${d.name} for ${money(refund)}.`, 'info');
      },
    });

    // Sleep: a better bed adds energy; a dorm bunk takes some away.
    const bedFactor = (game: Game, place: Id) => {
      const p = game.world.places[place];
      if (p?.tags.includes('dorm')) return DORM_SLEEP;
      return Math.max(1, ...pieces(game, place).map((d) => d.sleep ?? 1));
    };
    api.patch('action', 'core-life.sleep', (def) => {
      const tick = def.tick;
      def.tick = (ctx, m) => {
        tick?.(ctx, m);
        const f = bedFactor(ctx.game, ctx.place.id);
        if (f !== 1) ctx.game.addStats(ctx.actor.id, { 'need.energy': ((f - 1) * 16.2 * m) / 60 });
      };
    });
    api.patch('action', 'core-life.tv', (def) => {
      const tick = def.tick;
      def.tick = (ctx, m) => {
        tick?.(ctx, m);
        const f = Math.max(1, ...pieces(ctx.game, ctx.place.id).map((d) => d.tv ?? 1));
        if (f !== 1) ctx.game.addStats(ctx.actor.id, { 'need.fun': ((f - 1) * 9 * m) / 60 });
      };
    });

    // A decorated home is cosy while you're in it.
    api.system({
      id: 'home.cosy',
      each: 'player',
      every: 60,
      run(game) {
        const p = game.char(game.world.playerId);
        const place = game.world.places[p.location];
        if (!place || !isHome(game, p.id, place) || decorOf(game, place.id) < COSY_AT) return;
        const until = p.conditions.cosy ?? -1;
        if (until - game.world.time <= 60) game.addCondition(p.id, 'cosy', 2);
      },
    });

    // No fixed address: a dorm bed as your home makes interviews harder.
    api.registry<ImpressionDef>('impressions').add({
      id: 'no-fixed-address',
      apply: (game, who, context) => (context === 'interview' && game.world.places[game.char(who).homeId ?? '']?.tags.includes('dorm') ? -0.08 : 0),
    });

    api.panel({
      id: 'home.home',
      slot: SLOTS.me,
      order: 35,
      render(game, ctx) {
        const me = game.char(ctx.viewer);
        const place = game.world.places[me.homeId ?? ''];
        if (!place) return null;
        const items = pieces(game, place.id).map((d) => ({ text: d.name.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase()) }));
        const blocks: ({ type: 'text'; text: string; tone?: 'muted' } | { type: 'list'; items: { text: string }[] })[] = [
          { type: 'text', text: place.name },
        ];
        if (!items.length)
          blocks.push({ type: 'text', text: place.tags.includes('dorm') ? 'A bunk in a shared dorm.' : 'Bare walls for now.', tone: 'muted' });
        else blocks.push({ type: 'list', items });
        const hh = (
          game.world.flags.households as
            | { byHome?: Record<string, { members?: { npcId: string; role: string }[]; poolBalance?: number; harmony?: number; heirId?: string }> }
            | undefined
        )?.byHome?.[place.id];
        if (hh) {
          const heirName = hh.heirId ? (game.world.characters[hh.heirId]?.name ?? hh.heirId) : 'None';
          blocks.push({
            type: 'text',
            text: `Household: ${(hh.members?.length ?? 0) + 1} adults · Harmony ${hh.harmony ?? 0}% · Pool ${money(hh.poolBalance ?? 0)} · Heir: ${heirName}`,
            tone: 'muted',
          });
        }
        return { title: 'Home', blocks };
      },
    });
  },
};
