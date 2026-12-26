// Spells as data. A spell is a list of effects, each a small thing the `spell-effects` registry knows how to do, so a new
// spell is written by putting effects together. What a spell is called, how strong it is and whether it exists at all is
// up to the world's theme (see themes.ts), so the same spells serve a hedge witch, a wizard and a field medic.
import type { Id } from '@lifesim/engine';

/** Who it can be cast on: yourself, someone willing, or someone you are up against. */
export type Aim = 'self' | 'other' | 'foe';
export type School = 'mending' | 'warding' | 'elements' | 'shadow';

export interface SpellPart {
  /** An id in the `spell-effects` registry. */
  does: Id;
  amount?: number;
  /** For effects that need to know which: a curse, a kind of harm. */
  which?: string;
}

export interface SpellDef {
  id: Id;
  label: string;
  description: string;
  school: School;
  aims: readonly Aim[];
  parts: readonly SpellPart[];
  /** Out of a hundred. */
  cost: number;
  /** Seconds in a fight, and minutes with nobody hurrying you. */
  seconds: number;
  minutes: number;
  /** The skill at which it comes easily. Below it, it often goes wrong. */
  level: number;
  /** Only where magic is common. */
  great?: boolean;
  /** How a view shows it, and in what colour. */
  look: 'glow' | 'bolt' | 'shell' | 'gust' | 'smoke';
  tint: string;
}

export const SPELLS: readonly SpellDef[] = [
  {
    id: 'mend',
    label: 'Mend',
    description: 'Closes a wound and stops the bleeding.',
    school: 'mending',
    aims: ['self', 'other'],
    parts: [{ does: 'staunch' }, { does: 'mend', amount: 60 }],
    cost: 28,
    seconds: 1.7,
    minutes: 10,
    level: 0,
    look: 'glow',
    tint: '#7ed7a0',
  },
  {
    id: 'second-wind',
    label: 'Second wind',
    description: 'Breath back in the lungs and a clear head.',
    school: 'mending',
    aims: ['self', 'other'],
    parts: [
      { does: 'breath', amount: 45 },
      { does: 'clear', amount: 45 },
    ],
    cost: 18,
    seconds: 0.9,
    minutes: 5,
    level: 5,
    look: 'glow',
    tint: '#9fd8e8',
  },
  {
    id: 'renew',
    label: 'Renew',
    description: 'Gives back blood that was lost.',
    school: 'mending',
    aims: ['self', 'other'],
    parts: [{ does: 'staunch' }, { does: 'blood', amount: 28 }],
    cost: 34,
    seconds: 2,
    minutes: 15,
    level: 25,
    look: 'glow',
    tint: '#e58a8a',
  },
  {
    id: 'great-mend',
    label: 'Great mending',
    description: 'Heals grave wounds in moments.',
    school: 'mending',
    aims: ['self', 'other'],
    parts: [{ does: 'staunch' }, { does: 'mend', amount: 220 }, { does: 'blood', amount: 15 }],
    cost: 60,
    seconds: 2.6,
    minutes: 20,
    level: 50,
    great: true,
    look: 'glow',
    tint: '#a8f0b8',
  },
  {
    id: 'regrow',
    label: 'Make whole',
    description: 'Gives back a hand or a foot that was lost. Hours of work, and nothing left afterwards.',
    school: 'mending',
    aims: ['self', 'other'],
    parts: [{ does: 'regrow' }],
    cost: 100,
    seconds: 0,
    minutes: 180,
    level: 75,
    great: true,
    look: 'glow',
    tint: '#f3e6a0',
  },
  {
    id: 'gills',
    label: 'Breathe water',
    description: 'For a few hours, water is as good as air.',
    school: 'warding',
    aims: ['self', 'other'],
    parts: [{ does: 'breathe-water', amount: 4 }],
    cost: 30,
    seconds: 0,
    minutes: 5,
    level: 10,
    look: 'glow',
    tint: '#6cc6d8',
  },
  {
    id: 'lift-curse',
    label: 'Lift a curse',
    description: 'Unpicks whatever has been laid on someone.',
    school: 'warding',
    aims: ['self', 'other'],
    parts: [{ does: 'lift' }],
    cost: 36,
    seconds: 2.2,
    minutes: 30,
    level: 15,
    look: 'glow',
    tint: '#f0e2b0',
  },
  {
    id: 'ward',
    label: 'Ward',
    description: 'Something in the air that takes the next blows for you.',
    school: 'warding',
    aims: ['self'],
    parts: [{ does: 'ward', amount: 48 }],
    cost: 24,
    seconds: 0.9,
    minutes: 0,
    level: 10,
    look: 'shell',
    tint: '#8fb4f0',
  },
  {
    id: 'gust',
    label: 'Gust',
    description: 'A shove from nowhere: it drives them back and takes their breath.',
    school: 'elements',
    aims: ['foe'],
    parts: [
      { does: 'push', amount: 1.6 },
      { does: 'wind', amount: 20 },
      { does: 'daze', amount: 12 },
    ],
    cost: 16,
    seconds: 0.6,
    minutes: 0,
    level: 8,
    look: 'gust',
    tint: '#dfeaf2',
  },
  {
    id: 'ember',
    label: 'Ember',
    description: 'A handful of fire, thrown.',
    school: 'elements',
    aims: ['foe'],
    parts: [{ does: 'harm', which: 'burn', amount: 36 }],
    cost: 24,
    seconds: 1,
    minutes: 0,
    level: 15,
    look: 'bolt',
    tint: '#ff9a3c',
  },
  {
    id: 'frost',
    label: 'Frost',
    description: 'Cold that gets into the legs and stays there.',
    school: 'elements',
    aims: ['foe'],
    parts: [
      { does: 'harm', which: 'burn', amount: 14 },
      { does: 'curse', which: 'chill' },
    ],
    cost: 22,
    seconds: 0.9,
    minutes: 0,
    level: 20,
    look: 'bolt',
    tint: '#a9e2ff',
  },
  {
    id: 'spark',
    label: 'Spark',
    description: 'Lightning, briefly. It leaves them reeling.',
    school: 'elements',
    aims: ['foe'],
    parts: [
      { does: 'harm', which: 'burn', amount: 30 },
      { does: 'daze', amount: 34 },
    ],
    cost: 38,
    seconds: 1.3,
    minutes: 0,
    level: 45,
    great: true,
    look: 'bolt',
    tint: '#cdb8ff',
  },
  {
    id: 'weaken',
    label: 'Curse of weakness',
    description: 'Their arms turn heavy. It lasts a day.',
    school: 'shadow',
    aims: ['foe', 'other'],
    parts: [{ does: 'curse', which: 'weakness' }],
    cost: 32,
    seconds: 1.4,
    minutes: 5,
    level: 20,
    look: 'smoke',
    tint: '#8a6bb0',
  },
  {
    id: 'stumble',
    label: 'Curse of stumbling',
    description: 'Nothing is quite where their feet expect it. It lasts a day.',
    school: 'shadow',
    aims: ['foe', 'other'],
    parts: [{ does: 'curse', which: 'stumbling' }],
    cost: 30,
    seconds: 1.4,
    minutes: 5,
    level: 25,
    look: 'smoke',
    tint: '#6f7bb5',
  },
  {
    id: 'misfortune',
    label: 'Curse of misfortune',
    description: 'Milk sours, laces snap, and nothing they do goes well for three days.',
    school: 'shadow',
    aims: ['other'],
    parts: [{ does: 'curse', which: 'misfortune' }],
    cost: 45,
    seconds: 0,
    minutes: 15,
    level: 35,
    look: 'smoke',
    tint: '#5d5570',
  },
  {
    id: 'leech',
    label: 'Leech',
    description: 'Takes the breath out of them and gives it to you.',
    school: 'shadow',
    aims: ['foe'],
    parts: [{ does: 'leech', amount: 26 }],
    cost: 28,
    seconds: 1.1,
    minutes: 0,
    level: 40,
    great: true,
    look: 'smoke',
    tint: '#b0506e',
  },
  {
    id: 'air-ward',
    label: 'Air ward',
    description: 'Seals a shimmer of fresh, breathable air around you — even on thin-air worlds or in open vacuum.',
    school: 'warding',
    aims: ['self', 'other'],
    parts: [{ does: 'air-ward', amount: 6 }],
    cost: 34,
    seconds: 0,
    minutes: 5,
    level: 15,
    look: 'shell',
    tint: '#7ee6f2',
  },
];
