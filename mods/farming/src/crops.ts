import type { Id, ItemDef } from '@lifesim/engine';
import type { PlantLook } from '@lifesim/mod-core-life';

/** How a crop is drawn. Every view knows these shapes. */
export type CropForm = 'grain' | 'leafy' | 'root' | 'bush' | 'climber' | 'sprawl' | 'flower';

/** Something that can be sown. Settings and packs add their own to the `crops` registry. */
export interface CropKind {
  id: Id;
  label: string;
  /** Days from sowing to picking, looked after. The world's pace stretches this. */
  days: number;
  /** Water used up on a dull day, out of 100. */
  thirst: number;
  /** What one well-kept bed gives. */
  yields: readonly { item: Id; qty: number }[];
  /** Gives again this many days after being picked, instead of being pulled up. */
  again?: number;
  /** Days it can be left ripe before it goes over. */
  keeps: number;
  seedPrice: number;
  /** Its seed is saved from plants, and no shop has it. */
  wild?: true;
  look: {
    form: CropForm;
    leaf: string;
    ripe: string;
    tall: number;
    /** For the form `flower`: what is in bloom when it is ready. */
    flower?: PlantLook;
  };
}

export const CROPS: readonly CropKind[] = [
  { id: 'barley', label: 'Barley', days: 12, thirst: 18, yields: [{ item: 'barley-sheaf', qty: 3 }, { item: 'hay', qty: 2 }], keeps: 6, seedPrice: 1, look: { form: 'grain', leaf: '#8fae52', ripe: '#dcc06a', tall: 0.85 } },
  { id: 'wheat', label: 'Wheat', days: 14, thirst: 18, yields: [{ item: 'wheat-sheaf', qty: 3 }, { item: 'hay', qty: 2 }], keeps: 6, seedPrice: 1, look: { form: 'grain', leaf: '#86a84c', ripe: '#e2b953', tall: 1 } },
  { id: 'oats', label: 'Oats', days: 10, thirst: 18, yields: [{ item: 'oats', qty: 2 }, { item: 'hay', qty: 1 }], keeps: 6, seedPrice: 1, look: { form: 'grain', leaf: '#93b263', ripe: '#e6d391', tall: 0.9 } },
  { id: 'carrots', label: 'Carrots', days: 7, thirst: 24, yields: [{ item: 'carrot', qty: 5 }], keeps: 9, seedPrice: 1, look: { form: 'root', leaf: '#5f9a45', ripe: '#e08a3c', tall: 0.3 } },
  { id: 'onions', label: 'Onions', days: 8, thirst: 18, yields: [{ item: 'ing.onions', qty: 3 }], keeps: 12, seedPrice: 1, look: { form: 'root', leaf: '#7aa861', ripe: '#d9b06a', tall: 0.35 } },
  { id: 'potatoes', label: 'Potatoes', days: 9, thirst: 24, yields: [{ item: 'ing.potatoes', qty: 3 }], keeps: 12, seedPrice: 1.5, look: { form: 'bush', leaf: '#4f8a45', ripe: '#e9e2ee', tall: 0.45 } },
  { id: 'cabbages', label: 'Cabbages', days: 10, thirst: 28, yields: [{ item: 'cabbage', qty: 3 }], keeps: 8, seedPrice: 1, look: { form: 'leafy', leaf: '#6fa066', ripe: '#a9cc8c', tall: 0.3 } },
  { id: 'spinach', label: 'Spinach', days: 5, thirst: 30, yields: [{ item: 'ing.spinach', qty: 2 }], keeps: 4, seedPrice: 1, look: { form: 'leafy', leaf: '#3f8049', ripe: '#4c9654', tall: 0.2 } },
  { id: 'beans', label: 'Runner beans', days: 8, thirst: 28, yields: [{ item: 'runner-beans', qty: 3 }], again: 3, keeps: 5, seedPrice: 1.5, look: { form: 'climber', leaf: '#4f9149', ripe: '#d8543f', tall: 1.7 } },
  { id: 'peas', label: 'Peas', days: 7, thirst: 26, yields: [{ item: 'garden-peas', qty: 3 }], again: 3, keeps: 4, seedPrice: 1, look: { form: 'climber', leaf: '#76ad5b', ripe: '#f5f0f2', tall: 1 } },
  { id: 'herbs', label: 'Kitchen herbs', days: 6, thirst: 20, yields: [{ item: 'ing.basil', qty: 2 }], again: 4, keeps: 9, seedPrice: 2, look: { form: 'bush', leaf: '#5d9a5a', ripe: '#a58ac4', tall: 0.3 } },
  { id: 'strawberries', label: 'Strawberries', days: 10, thirst: 30, yields: [{ item: 'ing.berries', qty: 2 }], again: 4, keeps: 3, seedPrice: 2.5, look: { form: 'sprawl', leaf: '#4b8f43', ripe: '#d5393f', tall: 0.22 } },
  { id: 'tomatoes', label: 'Tomatoes', days: 9, thirst: 32, yields: [{ item: 'ing.tomatoes', qty: 2 }], again: 3, keeps: 4, seedPrice: 2, look: { form: 'climber', leaf: '#47803f', ripe: '#dc4530', tall: 1.2 } },
  { id: 'pumpkins', label: 'Pumpkins', days: 14, thirst: 30, yields: [{ item: 'pumpkin', qty: 2 }], keeps: 14, seedPrice: 2, look: { form: 'sprawl', leaf: '#4f8446', ripe: '#e5852b', tall: 0.36 } },
  { id: 'tulips', label: 'Tulips', days: 9, thirst: 16, yields: [{ item: 'cut-flowers', qty: 3 }], keeps: 6, seedPrice: 2, look: { form: 'flower', leaf: '#5f9455', ripe: '#d8475a', tall: 0.4, flower: { form: 'cup', w: 0.13, h: 0.4, petals: ['#d8475a', '#f0b73e', '#f3e9ee', '#a34fa0'], eye: '#3b2b30', n: 6 } } },
  { id: 'sweet-peas', label: 'Sweet peas', days: 8, thirst: 24, yields: [{ item: 'cut-flowers', qty: 2 }], again: 2, keeps: 5, seedPrice: 1.5, look: { form: 'climber', leaf: '#6fa45c', ripe: '#d98bc0', tall: 1.4 } },
  { id: 'sunflowers', label: 'Sunflowers', days: 12, thirst: 26, yields: [{ item: 'cut-flowers', qty: 3 }], keeps: 10, seedPrice: 1.5, look: { form: 'flower', leaf: '#5b8f43', ripe: '#f2b928', tall: 1.5, flower: { form: 'daisy', w: 0.36, h: 1.5, petals: ['#f2b928', '#eea71f'], eye: '#5a3a20', n: 2 } } },
]; // prettier-ignore

/** What a farm in the old style grew. */
export const OLD_CROPS: readonly Id[] = [
  'barley',
  'wheat',
  'oats',
  'carrots',
  'onions',
  'cabbages',
  'beans',
  'peas',
  'herbs',
  'strawberries',
  'sweet-peas',
];

const raw = (id: Id, label: string, price: number, fill: number, description: string, more: Partial<ItemDef> = {}): ItemDef => ({
  id,
  label,
  price,
  tags: ['ingredient', 'food', 'snack', 'produce'],
  minutes: 5,
  effects: { stats: { 'need.food': fill } },
  description,
  ...more,
});

export const seedOf = (crop: Id): Id => `seed.${crop}`;
export const seedItem = (c: CropKind): ItemDef => ({
  id: seedOf(c.id),
  label: `${c.label} seed`,
  price: c.seedPrice,
  tags: ['seeds'],
  size: 'tiny',
  weightKg: 0.05,
  description: `Enough for one bed. Ready about ${c.days} days after sowing${c.again ? `, and again every ${c.again}` : ''}.`,
});

/** Things only a garden gives; the rest are ingredients the kitchen knows already. */
export const PRODUCE: readonly ItemDef[] = [
  raw('carrot', 'Carrot', 0.6, 5, 'Pulled this morning, by the look of the mud.'),
  raw('cabbage', 'Cabbage', 1.6, 10, 'Tight, squeaky and heavier than it looks.'),
  raw('runner-beans', 'Runner beans', 1.4, 7, 'A good double handful, best eaten today.'),
  raw('garden-peas', 'Garden peas', 1.4, 7, 'Still in the pod. Few of them reach the pot.'),
  raw('pumpkin', 'Pumpkin', 3.5, 14, 'It takes two arms.', { size: 'medium', weightKg: 3 } as Partial<ItemDef>),
  { id: 'cut-flowers', label: 'Cut flowers', price: 2.5, size: 'small', weightKg: 0.2, tags: ['flowers', 'gift', 'produce'], description: 'Out of your own garden, which is the whole point of them.' },
  { id: 'barley-sheaf', label: 'Sheaf of barley', price: 2, tags: ['material', 'produce'], weightKg: 1, description: 'Tied with its own straw, and it prickles.' },
  { id: 'wheat-sheaf', label: 'Sheaf of wheat', price: 2.4, tags: ['material', 'produce'], weightKg: 1, description: 'Bread, eventually.' },
]; // prettier-ignore

/** For making a bed where there is none. */
export const SPADE: Id = 'spade';
export const RAISED_BED: Id = 'raised-bed';
export const GARDEN_TOOLS: readonly ItemDef[] = [
  { id: SPADE, label: 'Spade', price: 18, size: 'large', weightKg: 1.9, tags: ['tool', 'tool:digging', 'sold:gear', 'sold:smith', 'scavenge:tools'], description: 'For turning a piece of grass into a garden, one square at a time.' },
  { id: RAISED_BED, label: 'Raised bed', price: 32, size: 'large', weightKg: 9, tags: ['garden', 'sold:gear', 'sold:smith'], description: 'Boards, corner posts and a sack of earth. It stands anywhere, paving included.' },
]; // prettier-ignore
