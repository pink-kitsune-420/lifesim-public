import { owns, type Game, type Id, type ItemSize } from '@lifesim/engine';
import type { FurnitureDesign } from '@lifesim/mod-core-life';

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

/** What a design costs to have made: nothing, or its materials and the work. */
export const DESIGN_COST = 'home.designs';
/** Everything set up in a place, once for each there is. */
export const furnitureAt = (game: Game, place: Id): string[] =>
  ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[place] ?? [];

export function canFurnishPlace(game: Game, who: Id, placeId: Id): boolean {
  const place = game.world.places[placeId];
  if (!place || place.tags.includes('dorm')) return false;
  if (owns(place, who)) return true;
  const bizMap = (game.world.flags.businesses as { businesses?: Record<string, { placeId?: Id; ownerId?: Id }> } | undefined)?.businesses ?? {};
  return Object.values(bizMap).some((b) => b.placeId === placeId && (!b.ownerId || b.ownerId === who));
}

/** How many designs a life can hold. */
export const MAX_DESIGNS = 60;
