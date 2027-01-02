import {
  containerContents,
  designWeight,
  feetOfDesign,
  furnitureBookOf,
  furnitureDefOf,
  homeContainerId,
  itemPhysical,
  type FurnitureDesign,
  type HomeContainerKind,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { plainShape, shapeOfThing, type StandingPiece } from './arranged-room';

// What furniture weighs, and how well it stands.

/** Kilograms, and the footprint in metres that goes with them. */
const KILOS: Record<string, readonly [kg: number, w: number, d: number]> = {
  sofa: [46, 1.9, 0.9],
  armchair: [24, 0.9, 0.85],
  bed: [62, 1.5, 2],
  'straw-bed': [28, 1, 2],
  'exam-bed': [55, 0.75, 1.9],
  'coffee-table': [15, 1.1, 0.6],
  tv: [24, 1.3, 0.42],
  bookcase: [32, 1, 0.35],
  desk: [34, 1.3, 0.62],
  'standing-desk': [42, 1.3, 0.65],
  chair: [5.5, 0.48, 0.5],
  stool: [4, 0.4, 0.4],
  table: [26, 1.4, 0.85],
  'long-table': [48, 2.2, 0.95],
  'side-table': [7, 0.5, 0.5],
  'game-table': [95, 2, 1.1],
  'card-table': [18, 1, 1],
  island: [130, 1.6, 0.9],
  stove: [58, 0.66, 0.64],
  fridge: [72, 0.78, 0.68],
  washer: [68, 0.6, 0.6],
  dryer: [42, 0.6, 0.6],
  wardrobe: [68, 1.1, 0.58],
  cabinet: [38, 0.95, 0.48],
  locker: [32, 0.9, 0.45],
  nightstand: [11, 0.45, 0.4],
  'goods-shelf': [30, 1, 0.45],
  'pallet-rack': [110, 2.4, 1],
  'clothes-rack': [14, 1.2, 0.5],
  'floor-lamp': [4.5, 0.42, 0.42],
  plant: [9, 0.5, 0.5],
  weights: [140, 1.1, 0.45],
  treadmill: [95, 0.74, 1.6],
  bench: [16, 1.2, 0.45],
  'backless-bench': [13, 1.2, 0.4],
  crates: [30, 0.9, 0.7],
  parcel: [6, 0.5, 0.4],
};
/** Held by pipes or screws. */
const BOLTED = new Set(['sink', 'toilet', 'bath', 'shower', 'vanity', 'kitchen-unit', 'cafe-counter', 'bar-counter', 'shop-counter', 'clock', 'window', 'door']); // prettier-ignore
/** What is usually in it, by kilograms to a square metre of floor, and what of a home is kept there. */
const HOLDS: Record<string, readonly [full: number, kind?: HomeContainerKind]> = {
  bookcase: [140],
  wardrobe: [45, 'closet'],
  cabinet: [30, 'general'],
  'goods-shelf': [60, 'pantry'],
  fridge: [20, 'fridge'],
  desk: [8],
};
/** What they stand on, as `thing-feet` has it. Anything else has wooden feet, and boxes that go down to the floor a flat base. */
const FEET: Record<string, string> = {
  fridge: 'plastic',
  washer: 'rubber',
  dryer: 'rubber',
  stove: 'metal',
  treadmill: 'rubber',
  weights: 'rubber',
  locker: 'metal',
  'goods-shelf': 'metal',
  'pallet-rack': 'metal',
  'clothes-rack': 'castors',
  'floor-lamp': 'metal',
  tv: 'base',
  bookcase: 'base',
  wardrobe: 'base',
  cabinet: 'base',
  nightstand: 'base',
  crates: 'base',
  parcel: 'base',
  island: 'base',
  plant: 'stone',
  'straw-bed': 'cloth',
};
/** Chairs go under these, and under nothing else. */
export const TUCKS = new Set(['chair', 'stool']);
export const HOLLOW = new Set(['table', 'long-table', 'desk', 'standing-desk', 'island', 'card-table', 'side-table']);

export interface Heft {
  shape: string;
  kg: number;
  /** What it stands on: an entry of `thing-feet`. */
  feet: string;
}
/** `alike` is how many pieces here share what is stored at home: each has a part of it. */
export function heftOf(game: Game, place: string, p: StandingPiece, extra?: ReadonlyMap<string, FurnitureDesign>, alike = 1): Heft {
  const def = p.own
    ? furnitureDefOf<{ id: string; slot: string; name: string; design?: FurnitureDesign; look?: { shape: string; w: number; d: number } }>(game, p.of)
    : undefined;
  const design = def?.design ?? extra?.get(p.of);
  if (design) return { shape: 'design', kg: Math.max(1, designWeight(design, furnitureBookOf(game.content))), feet: feetOfDesign(game, design) };
  const shape = plainShape(def ? (shapeOfThing(def)?.shape ?? p.of) : p.of);
  if (p.fixed || BOLTED.has(shape)) return { shape, kg: Infinity, feet: 'base' };
  const area = p.w * p.d;
  const known = KILOS[shape];
  // Of anything else, about as much as wood with air in it.
  let kg = known ? known[0] * (area / (known[1] * known[2])) : Math.max(3, area * Math.min(2, Math.max(0.3, p.h)) * 75);
  const holds = HOLDS[shape];
  if (holds) {
    // What stands in it for everybody to see may have been taken out of it, or have fallen out.
    const [left, out] = [p.small?.length ?? 0, p.out ?? 0];
    kg += holds[0] * area * (holds[1] || !out ? 1 : left / (left + out));
    const inside = holds[1] ? containerContents(game, homeContainerId(place, holds[1])) : {};
    for (const [id, n] of Object.entries(inside)) {
      const item = game.content.items.get(id);
      if (item && n > 0) kg += (itemPhysical(item).weightKg * n) / Math.max(1, alike);
    }
  }
  return { shape, kg, feet: FEET[shape] ?? 'wood' };
}
