// Weapons, shields and armour as data. Other mods add their own through the `weapons` and `armour` registries.
import type { Id, ItemDef } from '@lifesim/engine';

/** What a blow does to a body: slices it, goes into it, or knocks it about. */
export type HarmKind = 'cut' | 'pierce' | 'blunt';
export type Harm = Record<HarmKind, number>;

export type Stroke = 'high' | 'side' | 'low' | 'thrust';
export const STROKES: readonly Stroke[] = ['high', 'side', 'low', 'thrust'];

export interface Weapon {
  /** The item it is. */
  id: Id;
  label: string;
  /** Harm of a full swing by someone of ordinary strength, about 0 to 70 each. */
  swing: Harm;
  /** The same for a thrust. */
  thrust: Harm;
  /** From the hand to the tip, in metres. */
  reach: number;
  /** How tiring it is to swing: 1 for an ordinary sword. */
  heft: number;
  /** Made for practice: nobody comes away with more than bruises. */
  practice?: boolean;
  /** How a view draws it. */
  look: 'wood' | 'steel';
}

export interface Armour {
  id: Id;
  label: string;
  /** Pieces of one layer don't go over each other. */
  layer: 'padding' | 'mail' | 'head' | 'shield';
  /** Body zones it lies over. A shield covers whatever it is held in front of. */
  covers: readonly string[];
  /** The share of each kind of harm it stops, 0 to 1. */
  stops: Harm;
}

const BODY = ['chest', 'abs', 'shoulders', 'upper-back', 'lower-back', 'biceps', 'triceps'] as const;

export const WASTER = 'wooden-sword';
export const LENT_SHIELD = 'round-shield';
export const LENT_COAT = 'padded-coat';

export const WEAPONS: readonly Weapon[] = [
  {
    id: WASTER,
    label: 'Wooden sword',
    swing: { cut: 0, pierce: 0, blunt: 24 },
    thrust: { cut: 0, pierce: 0, blunt: 18 },
    reach: 0.85,
    heft: 0.9,
    practice: true,
    look: 'wood',
  },
  {
    id: 'arming-sword',
    label: 'Arming sword',
    swing: { cut: 58, pierce: 0, blunt: 16 },
    thrust: { cut: 0, pierce: 54, blunt: 6 },
    reach: 0.9,
    heft: 1,
    look: 'steel',
  },
];

export const ARMOUR: readonly Armour[] = [
  { id: LENT_COAT, label: 'Padded coat', layer: 'padding', covers: [...BODY, 'forearms', 'quads'], stops: { cut: 0.35, pierce: 0.2, blunt: 0.45 } },
  { id: 'mail-shirt', label: 'Mail shirt', layer: 'mail', covers: [...BODY], stops: { cut: 0.9, pierce: 0.55, blunt: 0.12 } },
  { id: 'iron-cap', label: 'Iron cap', layer: 'head', covers: ['head'], stops: { cut: 0.92, pierce: 0.8, blunt: 0.5 } },
  { id: LENT_SHIELD, label: 'Round shield', layer: 'shield', covers: [], stops: { cut: 0.95, pierce: 0.9, blunt: 0.85 } },
];

export const ARMS_ITEMS: readonly ItemDef[] = [
  {
    id: WASTER,
    label: 'Wooden sword',
    price: 8,
    tags: ['arms', 'sold:smith'],
    description: 'Ash, with a weight in the grip. It teaches the same lessons as steel and lets you keep the arm.',
  },
  { id: LENT_SHIELD, label: 'Round shield', price: 24, tags: ['arms', 'sold:smith'], description: 'Lime planks, a rawhide rim and an iron boss.' },
  {
    id: LENT_COAT,
    label: 'Padded coat',
    price: 40,
    tags: ['arms', 'sold:smith'],
    description: 'Twenty layers of linen, quilted. Takes the sting out of most things.',
  },
  {
    id: 'mail-shirt',
    label: 'Mail shirt',
    price: 180,
    tags: ['arms', 'sold:smith'],
    description: 'Thousands of riveted rings. Turns an edge, and does very little about a hammer.',
  },
  { id: 'iron-cap', label: 'Iron cap', price: 55, tags: ['arms', 'sold:smith'], description: 'Plain, heavy and lined with wool.' },
  { id: 'arming-sword', label: 'Arming sword', price: 260, tags: ['arms'], description: 'Straight, sharp on both sides, and not for the yard.' },
  { id: 'bandage', label: 'Linen bandage', price: 2, tags: ['care', 'sold:smith'], description: 'Clean and rolled tight. Stops a wound bleeding.' },
];
