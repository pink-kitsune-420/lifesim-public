import type { Id, ItemDef } from '@lifesim/engine';

/** A kind of animal. Settings and packs add their own to the `animal-kinds` registry. */
export interface AnimalKind {
  id: Id;
  label: string;
  /** The body the views draw: one of the built-in shapes. */
  body: 'dog' | 'horse' | 'cow' | 'sheep' | 'hen' | 'lope' | 'tuft' | 'nib';
  /** Coats to choose from, by the names the views know. */
  coats: readonly string[];
  /** Hours a full belly lasts. */
  lastsHours: number;
  /** Item ids or tags it will eat, best first. */
  eats: readonly string[];
  /** Out at its own place it finds enough grass by itself. */
  grazes?: boolean;
  /** Comes indoors with people. */
  indoors?: boolean;
  /** How well it must know someone before it will walk with them. */
  followsAt: number;
  /** Can be ridden by someone it knows this well. */
  ride?: { trustedAt: number; minutesPerKm: number };
  /** What it gives when looked after. `together`: one round sees to every one of its kind here, and no trust is needed. */
  gives?: { item: Id; qty: number; everyHours: number; label: string; done: string; minutes: number; together?: boolean };
  /** Runs after a thrown stick. */
  fetches?: boolean;
  price: number;
  /** Sold at places tagged `animals:<soldAt>`. */
  soldAt?: string;
  names: readonly string[];
  /** Where it likes to be touched, for the words when you do. */
  likes: readonly string[];
}

export const KINDS: readonly AnimalKind[] = [
  {
    id: 'dog',
    label: 'Dog',
    body: 'dog',
    coats: ['brown', 'grey', 'black', 'golden', 'collie'],
    lastsHours: 30,
    eats: ['dog-food', 'pet-treat', 'meat', 'fish'],
    indoors: true,
    followsAt: 25,
    fetches: true,
    price: 60,
    soldAt: 'dogs',
    names: ['Bramble', 'Biscuit', 'Moss', 'Tansy', 'Rook', 'Fennel', 'Otter', 'Pip'],
    likes: ['behind the ears', 'under the chin', 'along the back'],
  },
  {
    id: 'horse',
    label: 'Horse',
    body: 'horse',
    coats: ['bay', 'chestnut', 'grey', 'black', 'dun'],
    lastsHours: 26,
    eats: ['oats', 'hay', 'apple', 'carrot'],
    grazes: true,
    followsAt: 20,
    ride: { trustedAt: 15, minutesPerKm: 4.6 },
    price: 150,
    soldAt: 'horses',
    names: ['Juniper', 'Thistle', 'Barley', 'Sorrel', 'Flint', 'Clover', 'Hob', 'Merle'],
    likes: ['on the neck', 'between the eyes', 'on the shoulder'],
  },
  {
    id: 'cow',
    label: 'Cow',
    body: 'cow',
    coats: ['red', 'pied', 'cream'],
    lastsHours: 24,
    eats: ['hay', 'oats', 'apple'],
    grazes: true,
    followsAt: 45,
    gives: {
      item: 'fresh-milk',
      qty: 2,
      everyHours: 20,
      label: 'Milk',
      done: 'Two pails of warm milk, and only one kick.',
      minutes: 20,
    },
    price: 90,
    soldAt: 'livestock',
    names: ['Buttercup', 'Damson', 'Marigold', 'Hazelnut', 'Primrose', 'Dapple'],
    likes: ['behind the horns', 'under the chin', 'on the brow'],
  },
  {
    id: 'sheep',
    label: 'Sheep',
    body: 'sheep',
    coats: ['white', 'blackface', 'brown'],
    lastsHours: 28,
    eats: ['hay', 'oats', 'apple'],
    grazes: true,
    followsAt: 40,
    gives: {
      item: 'raw-wool',
      qty: 3,
      everyHours: 24 * 21,
      label: 'Shear',
      done: 'The fleece comes away in one piece. The sheep looks half the size and twice as cross.',
      minutes: 30,
    },
    price: 25,
    soldAt: 'livestock',
    names: ['Nettle', 'Burdock', 'Dumpling', 'Cloud', 'Teasel', 'Oatcake', 'Button'],
    likes: ['deep in the wool', 'on the nose', 'under the chin'],
  },
  {
    id: 'hen',
    label: 'Hen',
    body: 'hen',
    coats: ['red', 'speckled', 'white', 'black'],
    lastsHours: 30,
    eats: ['oats', 'barley-sheaf', 'wheat-sheaf', 'hay'],
    grazes: true,
    followsAt: 60,
    gives: {
      item: 'ing.eggs',
      qty: 1,
      everyHours: 22,
      label: 'Collect the eggs',
      done: 'Warm eggs, one of them somewhere no sensible hen would have put it.',
      minutes: 10,
      together: true,
    },
    price: 8,
    soldAt: 'livestock',
    names: ['Pepper', 'Dot', 'Ginger', 'Henrietta', 'Speck', 'Duchess', 'Mabel', 'Plum'],
    likes: ['on the back', 'under the wing', 'on the breast'],
  },
];

export const ANIMAL_ITEMS: readonly ItemDef[] = [
  {
    id: 'hay',
    label: 'Armful of hay',
    price: 1,
    tags: ['animal-feed', 'sold:feed'],
    description: 'Sweet and dry. Horses, cows and sheep all agree about it.',
  },
  { id: 'oats', label: 'Bag of oats', price: 3, tags: ['animal-feed', 'sold:feed'], description: 'A treat for anything with hooves.' },
  {
    id: 'dog-food',
    label: 'Dog’s dinner',
    price: 3,
    tags: ['animal-feed', 'sold:groceries', 'sold:feed'],
    description: 'Meat scraps and barley. One good meal for a dog.',
  },
  { id: 'fresh-milk', label: 'Fresh milk', price: 3, tags: ['food', 'snack'], minutes: 5, effects: { stats: { 'need.food': 14, 'need.fun': 2 } } },
  { id: 'raw-wool', label: 'Raw wool', price: 6, tags: ['material'], description: 'Greasy, warm and smelling strongly of sheep.' },
];
