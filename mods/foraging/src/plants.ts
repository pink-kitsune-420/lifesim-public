// What grows wild: where, when, what it is good for, and what it could be mistaken for. Data only; settings and packs
// add their own to the `wild-plants` registry, and every view draws what is in it.
import type { Id, ItemDef } from '@lifesim/engine';
import type { PlantLook, Season } from '@lifesim/mod-core-life';

/** The kinds of ground wild things choose between. `town` is verges, parks and flower beds. */
export type Habitat = 'town' | 'meadow' | 'wood' | 'moor' | 'marsh' | 'hill';

export interface WildPlant {
  id: Id;
  label: string;
  /** What someone calls it who doesn't know it. */
  seen: string;
  /** Where it is out, and in which seasons. */
  grows: Partial<Record<Habitat, readonly Season[]>>;
  /** How many there are beside the others there. 1 when left out. */
  often?: number;
  /** It grows on bushes instead of standing in the grass. */
  bush?: true;
  /** What a whole patch gives. Nothing for what is best left alone. */
  gives?: { item: Id; qty: number };
  /** How much you have to know to be sure of it, 0 to 100. */
  hard?: number;
  /** Another plant it is easily taken for. Say so on the harmless one; it counts both ways. */
  twin?: Id;
  /** Eating it makes you ill: 1 for a bad day, 3 for the worst week of your life. */
  poison?: 1 | 2 | 3;
  /** It stings bare hands. */
  stings?: true;
  /** In town somebody planted these, and would like them left. */
  planted?: true;
  /** Days until it stands there again when all of it is taken. */
  back?: number;
  /** The crop its seed grows into, where there is farming. */
  crop?: Id;
  look: PlantLook;
}

const SP: readonly Season[] = ['spring'];
const SU: readonly Season[] = ['summer'];
const AU: readonly Season[] = ['autumn'];
const WI: readonly Season[] = ['winter'];
const SPSU: readonly Season[] = ['spring', 'summer'];
const SUAU: readonly Season[] = ['summer', 'autumn'];
const NOT_WINTER: readonly Season[] = ['spring', 'summer', 'autumn'];

const POSY = { item: 'wildflowers', qty: 3 } as const;

export const WILD_PLANTS: readonly WildPlant[] = [
  // Flowers to look at.
  { id: 'daisy', label: 'Daisies', seen: 'daisies', grows: { town: SPSU, meadow: SPSU, wood: SU, hill: SU }, often: 2, gives: POSY, crop: 'wildflowers', look: { form: 'daisy', w: 0.13, h: 0.2, petals: ['#fbf9f0'], eye: '#f0c23c', n: 7 } },
  { id: 'poppy', label: 'Poppies', seen: 'poppies', grows: { town: SU, meadow: SU }, often: 2, gives: POSY, crop: 'wildflowers', look: { form: 'cup', w: 0.15, h: 0.4, petals: ['#d9432f', '#e2563b'], eye: '#2b2226', n: 5 } },
  { id: 'buttercup', label: 'Buttercups', seen: 'buttercups', grows: { meadow: SP, moor: SP, marsh: SP }, often: 2, gives: POSY, crop: 'wildflowers', look: { form: 'cup', w: 0.09, h: 0.26, petals: ['#f3cd36'], eye: '#d99f1e', n: 8 } },
  { id: 'cornflower', label: 'Cornflowers', seen: 'bright blue flowers', grows: { meadow: SU, hill: SU }, often: 2, gives: POSY, crop: 'wildflowers', look: { form: 'star', w: 0.13, h: 0.38, petals: ['#4f6fd0', '#5f82de'], eye: '#3a3f8c', n: 5 } },
  { id: 'bluebell', label: 'Bluebells', seen: 'bluebells', grows: { wood: SP }, often: 3, gives: POSY, back: 28, look: { form: 'bell', w: 0.1, h: 0.34, petals: ['#6a6fd2', '#7c84dd'], eye: '#4f50a8', n: 6 } },
  { id: 'clover', label: 'Clover', seen: 'clover', grows: { town: SU, meadow: SUAU, marsh: SU }, often: 2, gives: POSY, crop: 'wildflowers', look: { form: 'puff', w: 0.1, h: 0.18, petals: ['#d58fb4', '#efe3ea'], eye: '#b86a96', n: 8 } },
  { id: 'tulip', label: 'Tulips', seen: 'tulips', grows: { town: SP }, planted: true, gives: POSY, crop: 'tulips', look: { form: 'cup', w: 0.12, h: 0.36, petals: ['#d8475a', '#f0b73e', '#f3e9ee', '#a34fa0'], eye: '#3b2b30', n: 6 } },
  { id: 'daffodil', label: 'Daffodils', seen: 'daffodils', grows: { town: SP, wood: SP, hill: SP }, planted: true, gives: POSY, look: { form: 'star', w: 0.15, h: 0.34, petals: ['#f6de5a', '#fbf2c4'], eye: '#f0a02e', n: 6 } },
  { id: 'aster', label: 'Asters', seen: 'mauve flowers with yellow middles', grows: { town: AU, meadow: AU, hill: AU }, often: 2, gives: POSY, crop: 'wildflowers', look: { form: 'star', w: 0.12, h: 0.34, petals: ['#a27cc9', '#c79ad8'], eye: '#f0c23c', n: 7 } },
  { id: 'heather', label: 'Heather', seen: 'heather', grows: { moor: NOT_WINTER }, often: 2, gives: POSY, look: { form: 'spike', w: 0.07, h: 0.3, petals: ['#a56fa8', '#c48bb4'], eye: '#8a558f', n: 11 } },
  { id: 'flag', label: 'Yellow flag', seen: 'yellow irises', grows: { marsh: SPSU }, often: 2, gives: POSY, look: { form: 'star', w: 0.16, h: 0.66, petals: ['#f0cf3a'], eye: '#b9861c', n: 4 } },
  { id: 'snowdrop', label: 'Snowdrops', seen: 'snowdrops', grows: { wood: WI }, gives: POSY, back: 28, look: { form: 'bell', w: 0.08, h: 0.17, petals: ['#f8fbf6'], eye: '#9cc27e', n: 8 } },
  // Herbs.
  { id: 'dandelion', label: 'Dandelions', seen: 'dandelions', grows: { town: SP, meadow: SP, hill: SP }, gives: { item: 'dandelion-leaves', qty: 3 }, back: 8, crop: 'dandelions', look: { form: 'puff', w: 0.11, h: 0.2, petals: ['#f2c62e'], eye: '#dba018', n: 6 } },
  { id: 'lavender', label: 'Lavender', seen: 'lavender', grows: { town: SU, hill: SU }, often: 0.7, planted: true, gives: { item: 'lavender', qty: 4 }, crop: 'lavender', look: { form: 'spike', w: 0.08, h: 0.42, petals: ['#8f78c8', '#a08ad6'], eye: '#6f5ba6', n: 9 } },
  { id: 'chamomile', label: 'Chamomile', seen: 'small daisies that smell of apples', grows: { meadow: SU, hill: SU }, hard: 8, gives: { item: 'chamomile', qty: 4 }, crop: 'chamomile', look: { form: 'daisy', w: 0.085, h: 0.3, petals: ['#fdfcf6'], eye: '#e8b12c', n: 11 } },
  { id: 'nettle', label: 'Nettles', seen: 'nettles', grows: { town: SPSU, meadow: SP, wood: NOT_WINTER }, stings: true, gives: { item: 'nettles', qty: 5 }, back: 10, look: { form: 'leaf', w: 0.3, h: 0.62, petals: ['#4d7f3e', '#5b8f45'], eye: '#8fae6a', n: 6 } },
  { id: 'mint', label: 'Water mint', seen: 'something that smells of mint', grows: { marsh: SUAU }, hard: 4, gives: { item: 'mint', qty: 4 }, back: 10, crop: 'mint', look: { form: 'puff', w: 0.09, h: 0.36, petals: ['#b9a2d4'], eye: '#8f78b4', n: 8 } },
  { id: 'yarrow', label: 'Yarrow', seen: 'flat white heads', grows: { meadow: SUAU, hill: SUAU }, hard: 26, twin: 'hemlock', gives: { item: 'yarrow', qty: 4 }, crop: 'yarrow', look: { form: 'head', w: 0.2, h: 0.46, petals: ['#f3f0e4', '#efe2e4'], eye: '#7f9a62', n: 5 } },
  { id: 'comfrey', label: 'Comfrey', seen: 'big furry leaves and purple bells', grows: { marsh: SPSU, meadow: SP }, hard: 24, twin: 'foxglove', gives: { item: 'comfrey', qty: 4 }, crop: 'comfrey', look: { form: 'bell', w: 0.1, h: 0.56, petals: ['#9b6fb8', '#b98ac0'], eye: '#7a5296', n: 6 } },
  { id: 'meadowsweet', label: 'Meadowsweet', seen: 'creamy froth on tall stems', grows: { marsh: SU }, hard: 18, gives: { item: 'meadowsweet', qty: 4 }, look: { form: 'head', w: 0.17, h: 0.74, petals: ['#f4ead0'], eye: '#8b9b5a', n: 5 } },
  { id: 'st-johns-wort', label: 'St John’s wort', seen: 'yellow stars with dotted leaves', grows: { hill: SU, moor: SU, meadow: SU }, often: 0.6, hard: 30, gives: { item: 'st-johns-wort', qty: 3 }, look: { form: 'star', w: 0.1, h: 0.44, petals: ['#f2c22f'], eye: '#c98f1f', n: 8 } },
  { id: 'wild-garlic', label: 'Wild garlic', seen: 'broad leaves and small white flowers', grows: { wood: SP }, often: 2, hard: 14, twin: 'lily-of-the-valley', gives: { item: 'wild-garlic', qty: 5 }, crop: 'wild-garlic', look: { form: 'star', w: 0.1, h: 0.27, petals: ['#fbfbf4'], eye: '#a9c26f', n: 9 } },
  // Mushrooms.
  { id: 'field-mushroom', label: 'Field mushrooms', seen: 'pale mushrooms', grows: { meadow: AU, hill: AU, wood: AU }, often: 1.5, hard: 30, twin: 'death-cap', gives: { item: 'field-mushrooms', qty: 3 }, back: 6, look: { form: 'cap', w: 0.17, h: 0.13, petals: ['#efe8da', '#e6dccb'], eye: '#f3eee2', n: 5 } },
  { id: 'chanterelle', label: 'Chanterelles', seen: 'orange mushrooms', grows: { wood: SUAU }, hard: 38, twin: 'jack-o-lantern', gives: { item: 'chanterelles', qty: 3 }, back: 10, look: { form: 'cap', w: 0.14, h: 0.12, petals: ['#eba236', '#f0ae48'], eye: '#f0bb62', n: 6 } },
  { id: 'cep', label: 'Ceps', seen: 'fat brown mushrooms', grows: { wood: AU }, hard: 16, gives: { item: 'ceps', qty: 2 }, back: 10, look: { form: 'cap', w: 0.21, h: 0.19, petals: ['#8d5c33', '#9b6a3c'], eye: '#e6d8bd', n: 3 } },
  // On bushes.
  { id: 'blackberry', label: 'Brambles', seen: 'blackberries', bush: true, grows: { meadow: SUAU, wood: SUAU, hill: AU, moor: AU }, often: 2, gives: { item: 'blackberries', qty: 4 }, back: 6, look: { form: 'berry', w: 0.07, h: 1, petals: ['#2f2238', '#4a2440', '#8c2b3f'], eye: '#4d7a3c', n: 16 } },
  { id: 'elder', label: 'Elder', seen: 'a bush hung with black berries', bush: true, grows: { meadow: AU, wood: AU, marsh: AU }, hard: 10, gives: { item: 'elderberries', qty: 4 }, look: { form: 'berry', w: 0.05, h: 1, petals: ['#231c2e', '#33213d'], eye: '#7a3148', n: 26 } },
  { id: 'dog-rose', label: 'Dog rose', seen: 'a thorny bush with red hips', bush: true, grows: { meadow: ['autumn', 'winter'], hill: ['autumn', 'winter'], moor: ['autumn', 'winter'] }, gives: { item: 'rosehips', qty: 4 }, look: { form: 'berry', w: 0.065, h: 1, petals: ['#d2402c', '#c5341f'], eye: '#7c5a3a', n: 16 } },
  { id: 'hazel', label: 'Hazel', seen: 'a bush with nuts on it', bush: true, grows: { wood: AU, hill: AU }, gives: { item: 'hazelnuts', qty: 3 }, look: { form: 'berry', w: 0.065, h: 1, petals: ['#b0794a', '#c08c5a'], eye: '#8fae62', n: 14 } },
  // Best left alone.
  { id: 'foxglove', label: 'Foxgloves', seen: 'tall spikes of purple bells', grows: { wood: SU, hill: SU, marsh: SP, meadow: SP }, often: 0.7, hard: 12, poison: 2, look: { form: 'spike', w: 0.15, h: 0.86, petals: ['#c56aa6', '#d98bbd'], eye: '#f3dcea', n: 3 } },
  { id: 'hemlock', label: 'Hemlock', seen: 'flat white heads', grows: { meadow: SU, marsh: SU, hill: SU }, often: 0.35, hard: 26, poison: 3, look: { form: 'head', w: 0.2, h: 0.72, petals: ['#f3f2ea'], eye: '#8a6f86', n: 5 } },
  { id: 'lily-of-the-valley', label: 'Lily of the valley', seen: 'broad leaves and small white flowers', grows: { wood: SP }, often: 0.5, hard: 14, poison: 2, look: { form: 'bell', w: 0.07, h: 0.23, petals: ['#fbfbf4'], eye: '#a9c26f', n: 11 } },
  { id: 'death-cap', label: 'Death caps', seen: 'pale mushrooms', grows: { wood: AU, meadow: AU }, often: 0.4, hard: 30, poison: 3, look: { form: 'cap', w: 0.16, h: 0.16, petals: ['#dfe0bd', '#d5d8b0'], eye: '#f0eedd', n: 4 } },
  { id: 'jack-o-lantern', label: 'Jack-o’-lanterns', seen: 'orange mushrooms', grows: { wood: SUAU }, often: 0.4, hard: 38, poison: 1, look: { form: 'cap', w: 0.17, h: 0.14, petals: ['#e88a28', '#df7d20'], eye: '#d98a3c', n: 6 } },
  { id: 'fly-agaric', label: 'Fly agaric', seen: 'red mushrooms with white spots', grows: { wood: AU }, often: 0.7, hard: 0, poison: 2, look: { form: 'cap', w: 0.19, h: 0.2, petals: ['#cf2f22'], eye: '#f5f1e6', n: 3 } },
]; // prettier-ignore

const green = (id: Id, label: string, price: number, description: string, more: string[] = []): ItemDef => ({
  id,
  label,
  price,
  size: 'tiny',
  weightKg: 0.1,
  tags: ['wild', 'material', 'material:herb', ...more],
  description,
});
const food = (id: Id, label: string, price: number, fill: number, description: string, more: string[] = []): ItemDef => ({
  id,
  label,
  price,
  size: 'small',
  weightKg: 0.2,
  minutes: 5,
  tags: ['ingredient', 'food', 'produce', 'wild', ...more],
  effects: { stats: { 'need.food': fill } },
  description,
});
/** Everything the land gives. What you can eat as it is has the tag `snack`; the rest wants cooking first. */
export const WILD_ITEMS: readonly ItemDef[] = [
  { id: 'wildflowers', label: 'Wildflowers', price: 1, size: 'small', weightKg: 0.1, tags: ['wild', 'flowers', 'gift'], description: 'A handful of whatever was out. They will want water soon.' },
  green('lavender', 'Lavender', 1.5, 'Everything in your pocket smells of it now.', ['flowers', 'material:calming']),
  green('chamomile', 'Chamomile', 1.5, 'Little daisies that smell of apples.', ['material:calming']),
  green('mint', 'Mint', 1, 'Crush a leaf and your nose clears.', ['material:calming']),
  green('yarrow', 'Yarrow', 2, 'Feathery leaves and a flat white head. Old soldiers packed wounds with it.', ['material:healing']),
  green('comfrey', 'Comfrey', 2, 'Big, furry leaves. People used to call it knitbone.', ['material:healing']),
  green('meadowsweet', 'Meadowsweet', 2, 'Froth on a stem, with a smell of almonds.', ['material:soothing']),
  green('st-johns-wort', 'St John’s wort', 2.5, 'Hold a leaf up and the light comes through in pinpricks.', ['material:soothing']),
  green('nettles', 'Nettles', 0.5, 'Bundled with care, and carried at arm’s length.', ['ingredient', 'produce']),
  food('dandelion-leaves', 'Dandelion leaves', 0.6, 3, 'Bitter, in a way you can get used to.', ['snack', 'material:herb']),
  food('wild-garlic', 'Wild garlic', 1, 3, 'You could find your way back to the wood by the smell of your bag.', ['snack', 'material:herb']),
  food('blackberries', 'Blackberries', 1.6, 7, 'Fewer than you picked, since you have been eating them.', ['snack']),
  food('elderberries', 'Elderberries', 1.4, 2, 'Sharp, and not to be eaten raw. Cooked, they are another matter.'),
  food('rosehips', 'Rosehips', 1.2, 3, 'Red, hard and full of what winter is short of.', ['snack']),
  food('hazelnuts', 'Hazelnuts', 1.8, 9, 'Still in their frills.', ['snack']),
  food('field-mushrooms', 'Field mushrooms', 1.8, 4, 'Pink underneath, and smelling of rain.'),
  food('chanterelles', 'Chanterelles', 4, 4, 'The colour of egg yolk, with a smell of apricots.'),
  food('ceps', 'Ceps', 4.5, 5, 'Fat, firm and heavier than they look.'),
]; // prettier-ignore

/** Things made out of them. */
export const MADE_ITEMS: readonly ItemDef[] = [
  { id: 'posy', label: 'Posy', price: 7, size: 'small', weightKg: 0.2, tags: ['flowers', 'gift', 'keepsake'], description: 'Tied with cord, and arranged until it looked as if it hadn’t been.' },
  { id: 'calming-tea', label: 'Calming tea', price: 4, size: 'small', tags: ['drink', 'food', 'snack', 'tea'], minutes: 10, effects: { stats: { 'need.fun': 6, 'need.energy': 4 }, condition: { id: 'foraging.calm', hours: 5 } }, description: 'Dried flowers in a twist of paper. Hot water does the rest.' },
  { id: 'soothing-tea', label: 'Soothing tea', price: 5, size: 'small', tags: ['drink', 'food', 'snack', 'tea'], minutes: 10, effects: { stats: { 'need.energy': 3 }, condition: { id: 'foraging.soothed', hours: 8 } }, description: 'It tastes of hay and almonds, and takes the edge off things.' },
  { id: 'herb-salve', label: 'Herb salve', price: 9, size: 'small', tags: ['care', 'herbal'], description: 'Green, greasy and good for cuts and bruises.' },
  { id: 'dried-herbs', label: 'Bundle of dried herbs', price: 6, size: 'small', weightKg: 0.1, tags: ['wild', 'herbal', 'gift'], description: 'Hung from a beam until they rustled. They keep all winter.' },
  { id: 'bramble-jam', label: 'Jar of bramble jam', price: 6, size: 'small', weightKg: 0.4, minutes: 5, tags: ['food', 'snack', 'gift'], effects: { stats: { 'need.food': 14, 'need.fun': 4 } }, description: 'Dark, and it set at the second attempt.' },
]; // prettier-ignore
export const FIELD_GUIDE: ItemDef = {
  id: 'field-guide',
  label: 'Field guide to wild plants',
  price: 14,
  size: 'small',
  tags: ['book', 'field-guide', 'sold:gear', 'sold:groceries', 'scavenge:home'],
  description: 'Coloured plates, and a good many warnings. Carry it and you can look things up where they grow.',
};
/** How much further looking it up gets you. */
export const GUIDE_HELPS = 24;

/** Whether two of them can be mixed up, and which is the harmless one that people hope it is. */
export function pairOf(plants: readonly WildPlant[], p: WildPlant): { good: WildPlant; bad: WildPlant } | null {
  const good = p.twin ? p : plants.find((q) => q.twin === p.id);
  const bad = good && plants.find((q) => q.id === good.twin);
  return good && bad ? { good, bad } : null;
}

/** What grows at a spot now, or null while there is nothing. `roll` from 0 to 1 is that spot's own. Without seasons it is always early summer. */
export function plantAt(
  plants: readonly WildPlant[],
  habitat: Habitat,
  season: Season | null | undefined,
  roll: number,
  bush = false,
): WildPlant | null {
  const out = plants.filter((p) => !!p.bush === bush && p.grows[habitat]?.includes(season ?? 'summer'));
  let at = roll * out.reduce((n, p) => n + (p.often ?? 1), 0);
  return out.find((p) => (at -= p.often ?? 1) < 0) ?? out.at(-1) ?? null;
}
