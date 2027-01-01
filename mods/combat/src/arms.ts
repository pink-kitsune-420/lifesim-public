// Weapons, shields and armour as data. Other mods add their own through the `weapons` and `armour` registries.
import type { Id, ItemDef } from '@lifesim/engine';
import type { Launcher } from './ranged';

/** What a blow does to a body: slices it, goes into it, knocks it about, or burns it. */
export type HarmKind = 'cut' | 'pierce' | 'blunt' | 'burn';
/** Weapons rarely burn, so leaving that out means none; for armour it means as much as it does against cuts, halved. */
export type Harm = Record<'cut' | 'pierce' | 'blunt', number> & { burn?: number };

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
  /** It shoots; `swing` and `thrust` are what it does when they are too close for that. */
  shoots?: Launcher;
  /** What it does to somebody, when `cut`, `stab` or `hit` isn't the word. */
  verbs?: Partial<Record<Stroke, string>>;
  /** How a view draws it. */
  look: 'wood' | 'steel' | 'none';
  /** What is on the end, if it isn't a blade all the way. */
  head?: 'axe';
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
  /** The share of a bullet it stops, if it was made for that. */
  bullets?: number;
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
  {
    id: 'wooden-longsword',
    label: 'Wooden longsword',
    swing: { cut: 0, pierce: 0, blunt: 29 },
    thrust: { cut: 0, pierce: 0, blunt: 21 },
    reach: 1.08,
    heft: 1.15,
    practice: true,
    look: 'wood',
  },
  {
    id: 'longsword',
    label: 'Longsword',
    swing: { cut: 70, pierce: 0, blunt: 20 },
    thrust: { cut: 0, pierce: 62, blunt: 8 },
    reach: 1.12,
    heft: 1.25,
    look: 'steel',
  },
  {
    id: 'quarterstaff',
    label: 'Quarterstaff',
    swing: { cut: 0, pierce: 0, blunt: 38 },
    thrust: { cut: 0, pierce: 0, blunt: 27 },
    reach: 1.2,
    heft: 1.05,
    look: 'wood',
  },
  {
    id: 'fists',
    label: 'Bare hands',
    swing: { cut: 0, pierce: 0, blunt: 22 },
    thrust: { cut: 0, pierce: 0, blunt: 16 },
    reach: 0.36,
    heft: 0.62,
    look: 'none',
  },
];

export const ARMOUR: readonly Armour[] = [
  { id: LENT_COAT, label: 'Padded coat', layer: 'padding', covers: [...BODY, 'forearms', 'quads'], stops: { cut: 0.35, pierce: 0.2, blunt: 0.45 } },
  { id: 'mail-shirt', label: 'Mail shirt', layer: 'mail', covers: [...BODY], stops: { cut: 0.9, pierce: 0.55, blunt: 0.12 } },
  { id: 'iron-cap', label: 'Iron cap', layer: 'head', covers: ['head'], stops: { cut: 0.92, pierce: 0.8, blunt: 0.5 } },
  { id: LENT_SHIELD, label: 'Round shield', layer: 'shield', covers: [], stops: { cut: 0.95, pierce: 0.9, blunt: 0.85 } },
];

/**
 * How armour looks on whoever has it on, for the `worn-looks` registry the views draw from. `sleeve` runs from the
 * shoulder (0) to the wrist (1), `hem` from the neck (0) past the hips (1) to the knees (2).
 */
export interface ArmourLook {
  id: Id;
  layer?: { cloth: 'quilted' | 'mail' | 'leather'; color: string; trim?: string; sleeve: number; hem: number };
  head?: { kind: 'iron-cap' | 'coif'; color: string; trim?: string };
}
export const ARMOUR_LOOKS: readonly ArmourLook[] = [
  { id: LENT_COAT, layer: { cloth: 'quilted', color: '#b8a67e', trim: '#6b4a30', sleeve: 1, hem: 1.66 } },
  { id: 'mail-shirt', layer: { cloth: 'mail', color: '#a9afb8', sleeve: 0.56, hem: 1.42 } },
  { id: 'iron-cap', head: { kind: 'iron-cap', color: '#9aa1ab', trim: '#767d87' } },
];

export const ARMS_ITEMS: readonly ItemDef[] = [
  {
    id: WASTER,
    label: 'Wooden sword',
    price: 8,
    tags: ['arms', 'sold:smith'],
    description: 'Ash, with a weight in the grip. It teaches the same lessons as steel and lets you keep the arm.',
  },
  {
    id: LENT_SHIELD,
    label: 'Round shield',
    price: 24,
    tags: ['arms', 'sold:smith', 'from:ancient'],
    description: 'Lime planks, a rawhide rim and an iron boss.',
  },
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
    tags: ['arms', 'sold:smith', 'from:ancient'],
    description: 'Thousands of riveted rings. Turns an edge, and does very little about a hammer.',
  },
  { id: 'iron-cap', label: 'Iron cap', price: 55, tags: ['arms', 'sold:smith', 'from:ancient'], description: 'Plain, heavy and lined with wool.' },
  {
    id: 'arming-sword',
    label: 'Arming sword',
    price: 260,
    tags: ['arms', 'sold:smith', 'from:medieval'],
    description: 'Straight, sharp on both sides, and not for the yard.',
  },
  {
    id: 'wooden-longsword',
    label: 'Wooden longsword',
    price: 12,
    tags: ['arms', 'sold:smith'],
    description: 'As long as your leg, and weighted like the real thing.',
  },
  {
    id: 'longsword',
    label: 'Longsword',
    price: 390,
    tags: ['arms', 'sold:smith', 'from:medieval'],
    description: 'Two hands, one long blade and no shield to hide behind.',
  },
  {
    id: 'quarterstaff',
    label: 'Quarterstaff',
    price: 6,
    tags: ['arms', 'sold:smith'],
    description: 'Six feet of oak. A walking stick until it isn’t.',
  },
  { id: 'bandage', label: 'Linen bandage', price: 2, tags: ['care', 'sold:smith'], description: 'Clean and rolled tight. Stops a wound bleeding.' },
];
