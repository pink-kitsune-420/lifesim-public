// What can be made out of what, as data. Nothing here knows which world it is in: a smithy, a kitchen table and a
// laboratory are all just places with a tag, and "any cloth" is an item with the tag `material:cloth`.
import type { Game, Id, ItemDef } from '@lifesim/engine';

/** Something a recipe asks for: one particular item, or anything with a tag. */
export interface Need {
  item?: Id;
  tag?: string;
  n?: number;
  /** What to call it, when the tag doesn't say it well. */
  label?: string;
}

export interface CraftingRecipe {
  id: Id;
  label: string;
  description?: string;
  /** Heading it is listed under: 'Repairs', 'Medicine', 'Arms'... */
  group?: string;
  /** Used up. */
  needs: readonly Need[];
  /** Needed, and kept. */
  tools?: readonly Need[];
  /** Place tags where it can be done, any of them. Anywhere without this. */
  at?: readonly string[];
  makes: { item: Id; n?: number };
  minutes: number;
  /** The skill it takes and trains. `skill.making` without one. */
  skill?: Id;
  /** 0 to 100: how good you have to be before it always comes out. */
  hard?: number;
  /** What you must be able to do before you can try at all. */
  able?: readonly { stat: Id; min: number; reason: string }[];
  /** Nobody knows it until they have been shown or have read it. */
  secret?: boolean;
  /** World kits it belongs to (`modern` for a world without one). Everywhere without this. */
  kits?: readonly string[];
  /** Anything else that has to be so before anybody would think of it. */
  heard?(game: Game, who: Id): boolean;
  /** What is said when it is done. */
  says?: string;
}

/** What comes out of something when you take it apart. */
export interface SalvageDef {
  id: Id;
  item?: Id;
  tag?: string;
  gives: Readonly<Record<Id, number>>;
  tools?: readonly Need[];
  minutes?: number;
}

/** Where a secret recipe can be learned: from a person, at a place, or out of something you carry. */
export interface RecipeSource {
  id: Id;
  who?: Id;
  place?: Id;
  item?: Id;
  /** What it is called: "Greta's notebook". */
  label?: string;
  recipes: readonly Id[];
  minutes?: number;
  needs?: { stat: Id; min: number; reason: string };
  says?: string;
}

export const MAKING = 'skill.making';

const material = (id: Id, label: string, price: number, tag: string, description: string, more: string[] = []): ItemDef => ({
  id,
  label,
  price,
  tags: ['material', `material:${tag}`, 'sold:gear', 'sold:smith', 'scavenge:parts', ...more],
  description,
});
export const MATERIALS: readonly ItemDef[] = [
  material('scrap-cloth', 'Cloth', 2, 'cloth', 'Clean enough, and more useful than it looks.'),
  material('planks', 'Planks', 3, 'wood', 'Sawn boards, most of them straight.'),
  material('nails', 'Handful of nails', 1, 'fastening', 'Some of them have been used before.'),
  material('cord', 'Cord', 2, 'cord', 'A good length of it, wound up tight.'),
  material('scrap-metal', 'Scrap metal', 2, 'metal', 'Bits of iron and tin that used to be something.'),
  material('spirits', 'Bottle of strong spirits', 6, 'spirit', 'For cleaning. Mostly for cleaning.'),
  {
    ...material('spare-parts', 'Spare parts', 5, 'parts', 'Springs, switches, wire: the insides of things.'),
    tags: ['material', 'material:parts', 'sold:gear', 'scavenge:parts'],
  },
];
export const TOOLS: readonly ItemDef[] = [
  {
    id: 'toolbox',
    label: 'Toolbox',
    price: 28,
    tags: ['tool', 'tool:hammer', 'tool:cutting', 'tool:fixing', 'sold:gear', 'sold:smith', 'scavenge:tools'],
    description: 'Hammer, saw, pliers and a drawer of things nobody has a name for.',
  },
  {
    id: 'sewing-kit',
    label: 'Sewing kit',
    price: 6,
    tags: ['tool', 'tool:sewing', 'sold:gear', 'sold:smith', 'sold:groceries', 'scavenge:tools'],
    description: 'Needles, thread and a pair of small sharp scissors.',
  },
];
/** They do the same as doing it by hand, only sooner, for as long as there is something in the battery. */
export const POWER_TOOLS: readonly (ItemDef & { runs: number; hours: number })[] = [
  { id: 'cordless-drill', label: 'Cordless drill', price: 65, tags: ['from:connected', 'tool', 'tool:power', 'tool:drill', 'sold:gear', 'scavenge:tools'], description: 'Drives a screw in the time it takes to find the screwdriver.', runs: 60, hours: 1 },
  { id: 'circular-saw', label: 'Circular saw', price: 95, tags: ['from:digital', 'tool', 'tool:power', 'sold:gear', 'scavenge:tools'], description: 'Straight cuts, all day, or for forty minutes at a time.', runs: 40, hours: 1.5 },
]; // prettier-ignore
export const MADE: readonly ItemDef[] = [
  { id: 'carved-bird', label: 'Carved bird', price: 7, tags: ['keepsake', 'gift'], description: 'Small, plain, and just about to fly off.' },
  {
    id: 'patchwork-blanket',
    label: 'Patchwork blanket',
    price: 22,
    tags: ['keepsake', 'gift'],
    description: 'No two squares the same, and every one of them came from something.',
  },
];

const cloth = (n: number): Need => ({ tag: 'material:cloth', n });
const wood = (n: number): Need => ({ tag: 'material:wood', n });
const cord = (n = 1): Need => ({ tag: 'material:cord', n });
const metal = (n = 1): Need => ({ tag: 'material:metal', n });
const CUT: Need = { tag: 'tool:cutting', label: 'something to cut with' };
const SEW: Need = { tag: 'tool:sewing', label: 'a sewing kit' };

/** Things people have always been able to make. One whose items no loaded mod has is left out by itself. */
export const RECIPES: readonly CraftingRecipe[] = [
  {
    id: 'bandages',
    label: 'Bandages',
    group: 'Medicine',
    needs: [cloth(1)],
    makes: { item: 'bandage', n: 2 },
    minutes: 10,
    says: 'Boiled, dried, torn into strips and rolled up tight.',
  },
  { id: 'cord-from-cloth', label: 'Cord out of cloth', group: 'Materials', needs: [cloth(2)], makes: { item: 'cord' }, minutes: 15 },
  {
    id: 'felt',
    label: 'Cloth out of wool',
    group: 'Materials',
    needs: [{ item: 'raw-wool' }],
    makes: { item: 'scrap-cloth', n: 3 },
    minutes: 60,
    hard: 10,
  },
  {
    id: 'staff',
    label: 'A staff',
    group: 'Arms',
    needs: [wood(2), cord()],
    tools: [CUT],
    makes: { item: 'quarterstaff' },
    minutes: 90,
    hard: 12,
  },
  {
    id: 'arrows',
    label: 'Arrows',
    group: 'Arms',
    needs: [wood(1), cord(), metal()],
    tools: [CUT],
    makes: { item: 'sheaf-of-arrows' },
    minutes: 120,
    hard: 28,
    says: 'Twelve of them. You sight along each one and pretend not to see the bend in the seventh.',
  },
  {
    id: 'padded-coat',
    label: 'A padded coat',
    group: 'Clothes',
    needs: [cloth(6), cord(2)],
    tools: [SEW],
    makes: { item: 'padded-coat' },
    minutes: 240,
    hard: 34,
  },
  {
    id: 'carved-bird',
    label: 'A carved bird',
    group: 'For somebody',
    needs: [wood(1)],
    tools: [CUT],
    makes: { item: 'carved-bird' },
    minutes: 75,
    hard: 22,
    says: 'It takes three tries to get the beak right.',
  },
  {
    id: 'patchwork-blanket',
    label: 'A patchwork blanket',
    group: 'For somebody',
    needs: [cloth(5)],
    tools: [SEW],
    makes: { item: 'patchwork-blanket' },
    minutes: 180,
    hard: 18,
  },
];
export const SALVAGE: readonly SalvageDef[] = [
  { id: 'clothes', tag: 'salvage:clothes', gives: { 'scrap-cloth': 3 } },
  { id: 'furniture', tag: 'salvage:furniture', gives: { planks: 2, nails: 1 }, tools: [{ tag: 'tool:hammer', label: 'a hammer' }], minutes: 25 },
  { id: 'gadget', tag: 'salvage:gadget', gives: { 'spare-parts': 2, 'scrap-metal': 1 }, minutes: 25 },
  { id: 'old-coat', item: 'padded-coat', gives: { 'scrap-cloth': 4 } },
];
