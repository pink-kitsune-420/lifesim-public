// How well things hold to what they stand on: what is under them, and what is under that. Two short lists that packs add
// to, and one sum. It is looked up once, when something starts to move.

import type { Game, ModApi } from '@lifesim/engine';
import type { FurnitureDesign } from './furniture-design';

/** What a thing stands on. Registry `thing-feet`. */
export interface FeetDef {
  id: string;
  label: string;
  /** How hard it is to start and to keep going on a wooden floor, as a share of its weight. */
  starts: number;
  slides: number;
  /** Rolls: what it stands on makes it harder, but hardly holds it. */
  rolls?: true;
}
/** What is underfoot. Registry `floor-grips`. */
export interface FloorGripDef {
  id: string;
  label: string;
  /** Times as good as wood. */
  holds: number;
  /** What feet sink into holds them by itself, and wheels most of all. */
  sinks: number;
}
export interface Grip {
  /** Share of its weight it takes to get it going, and to keep it going. */
  starts: number;
  slides: number;
}

export const THING_FEET: readonly FeetDef[] = [
  { id: 'wood', label: 'Wooden feet', starts: 0.48, slides: 0.38 },
  { id: 'base', label: 'Flat on the floor', starts: 0.4, slides: 0.36 },
  { id: 'felt', label: 'Felt pads', starts: 0.3, slides: 0.24 },
  { id: 'rubber', label: 'Rubber feet', starts: 0.58, slides: 0.5 },
  { id: 'metal', label: 'Metal feet', starts: 0.44, slides: 0.33 },
  { id: 'stone', label: 'Stone', starts: 0.6, slides: 0.5 },
  { id: 'plastic', label: 'Plastic feet', starts: 0.38, slides: 0.3 },
  { id: 'cloth', label: 'Cushions and covers', starts: 0.55, slides: 0.46 },
  { id: 'castors', label: 'Castors', starts: 0.07, slides: 0.05, rolls: true },
];
export const FLOOR_GRIPS: readonly FloorGripDef[] = [
  { id: 'boards', label: 'Floorboards', holds: 1, sinks: 0 },
  { id: 'tiles', label: 'Tiles', holds: 0.92, sinks: 0 },
  { id: 'flags', label: 'Flagstones', holds: 1.1, sinks: 0.03 },
  { id: 'rubber', label: 'Rubber floor', holds: 1.3, sinks: 0.02 },
  { id: 'mats', label: 'Mats', holds: 1.1, sinks: 0.06 },
  { id: 'carpet', label: 'Carpet', holds: 1.05, sinks: 0.08 },
  { id: 'earth', label: 'Earth', holds: 1.1, sinks: 0.1 },
];

/** How well `feet` hold on `floor`. `dry`: 1 is dry, 0.1 is ice. Unknown ones count as wood. */
export function gripOn(game: Pick<Game, 'content'>, feet: string, floor: string, dry = 1): Grip {
  const f = game.content.customRegistry<FeetDef>('thing-feet')?.get(feet) ?? THING_FEET[0]!;
  const g = game.content.customRegistry<FloorGripDef>('floor-grips')?.get(floor) ?? FLOOR_GRIPS[0]!;
  // Wheels don't slip: only what they sink into counts.
  const holds = f.rolls ? 1 : g.holds * dry;
  const of = (share: number) => Math.min(1.2, Math.max(0.02, share * holds + g.sinks));
  return { starts: of(f.starts), slides: of(Math.min(f.starts, f.slides)) };
}

/** What each material stands on the floor like. */
const LIKE: Readonly<Record<string, string>> = {
  wood: 'wood',
  painted: 'wood',
  metal: 'metal',
  iron: 'metal',
  brass: 'metal',
  glass: 'stone',
  stone: 'stone',
  ceramic: 'stone',
  plastic: 'plastic',
  fabric: 'cloth',
  leather: 'cloth',
};
/** What a design stands on: whatever is lowest. Wheels first. */
export function feetOfDesign(game: Pick<Game, 'content'>, design: FurnitureDesign): string {
  const low = Math.min(...design.parts.map((p) => p.y));
  const on = design.parts.filter((p) => p.y < low + 0.02);
  if (on.some((p) => p.kind === 'wheels')) return 'castors';
  const widest = on.sort((a, b) => b.w * b.d - a.w * a.d)[0];
  const material = widest && design.slots[widest.slot]?.material;
  if (!material) return 'wood';
  return game.content.customRegistry<{ id: string; feet?: string }>('furniture-materials')?.get(material)?.feet ?? LIKE[material] ?? 'wood';
}

export function registerGrips(api: ModApi): void {
  const feet = api.defineRegistry<FeetDef>('thing-feet');
  for (const def of THING_FEET) feet.add(def);
  const floors = api.defineRegistry<FloorGripDef>('floor-grips');
  for (const def of FLOOR_GRIPS) floors.add(def);
}
