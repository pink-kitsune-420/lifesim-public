// Wrenfield, eleven weeks after the fever came: one street with a wall round it, the town outside that, and the road
// past the hospital. Everything here is data the shared mods read through place tags.
import { COLD_STORE_PLACE } from './lock-up';
import { hm, type District, type ItemDef, type Place, type Pronouns, type RoomDef, type RoutineBlock } from '@lifesim/engine';
import type { AnimalSeed } from '@lifesim/mod-animals';
import type { SparringPartner } from '@lifesim/mod-combat';
import type { VoiceSheet } from '@lifesim/mod-core-life';
import type { FindDef } from '@lifesim/mod-scavenging';
import type { WantDef } from '@lifesim/mod-social';
import type { JobDef } from '@lifesim/mod-work';

export const HOME = 'row.room';
export const STORES = 'row.stores';
const daily = (open: number, close: number) => ({ open, close });
const WEEK = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT = [0, 1, 2, 3, 4, 5];

export const DISTRICTS: District[] = [
  {
    id: 'the-row',
    name: 'Kestrel Row',
    x: 0,
    y: 0,
    tile: { cx: 0, cy: 0 },
    layout: 'holdfast',
    description: 'One street, one wall, two gates. Everyone who is left.',
  },
  {
    id: 'old-town',
    name: 'Old Wrenfield',
    x: 1.1,
    y: 0,
    tile: { cx: 1, cy: 0 },
    layout: 'ruined-town',
    description: 'The shops and flats beyond the east gate. Grass in the road, and nobody to mow it.',
  },
  {
    id: 'hollow-road',
    name: 'Hollow Road',
    x: -1.1,
    y: 0,
    tile: { cx: -1, cy: 0 },
    layout: 'ruined-outskirts',
    description: 'The way out past the hospital, as far as anyone has gone and come back.',
  },
];

const room = (id: string, kind: string, name: string, description: string, tags: string[], level = 0): RoomDef => ({
  id,
  kind,
  name,
  description,
  tags,
  ...(level ? { level } : {}),
});
/** Behind the wall: kept shut against what is outside. */
const kept = (p: Omit<Place, 'district'>): Place => ({ ...p, district: 'the-row', tags: [...p.tags, 'safe-house'] });
/** Somewhere nobody has looked after since. */
const left = (
  district: string,
  id: string,
  name: string,
  kind: string,
  tags: string[],
  description: string,
  rooms: RoomDef[],
  ambience?: Place['ambience'],
): Place => ({
  id,
  name,
  district,
  kind,
  viewpoint: rooms.length ? 'interior' : 'exterior',
  tags: rooms.length ? [...tags, 'derelict'] : [...tags, 'derelict', 'outdoors'],
  public: true,
  description,
  ...(rooms.length ? { rooms } : {}),
  ...(ambience ? { ambience } : {}),
});

export const PLACES: Place[] = [
  kept({
    id: HOME,
    name: 'Your room on the Row',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['cottage', 'home', 'bed', 'shower', 'kitchen'],
    public: false,
    owner: 'player',
    description: 'Two floors over what used to be a key-cutter’s. The windows are boarded to head height. Above that there is a good deal of sky.',
    ambience: [
      { from: hm(5), to: hm(8), text: 'Somebody is pumping water in the street, forty strokes, resting at twenty.' },
      { from: hm(22), to: hm(4), text: 'A lantern goes along the wall, stops, and comes back again.' },
    ],
    rooms: [
      room('living', 'living', 'Front room', 'A stove made out of a gas bottle, a door for a table, two chairs that nearly match.', [
        'relax',
        'social',
      ]),
      room('kitchen', 'kitchen', 'Kitchen', 'Shelves where the fridge was, a bucket where the tap was.', ['kitchen', 'cook', 'food']),
      room('bedroom', 'bedroom', 'Bedroom', 'A mattress on pallets and three blankets, one of them army.', ['bed', 'sleep', 'clothes'], 1),
      room(
        'bathroom',
        'bathroom',
        'Washroom',
        'A tank on the roof warms in the sun. By evening it is nearly a shower.',
        ['bathroom', 'shower', 'hygiene'],
        1,
      ),
    ],
  }),
  kept({
    id: 'row.kitchen',
    name: 'The Long Table',
    kind: 'pub',
    viewpoint: 'interior',
    tags: ['shop:bar', 'bar', 'kitchen'],
    hours: daily(hm(6, 30), hm(22, 30)),
    public: true,
    description: 'It was a pub and still looks like one. Everybody eats at the one table, because it was the only way to be sure that everybody ate.',
    ambience: [{ from: hm(18), to: hm(21), text: 'Eight spoons, and for a minute nobody says anything.' }],
    rooms: [
      room(
        'table',
        'bar',
        'The table',
        'Four doors end to end on trestles, scrubbed white. Somebody has carved a tally of days at one end and stopped at sixty.',
        ['bar', 'order', 'social'],
      ),
      room('back', 'kitchen', 'Back kitchen', 'One big pot, one small stove and a string of onions like a trophy.', ['kitchen', 'cook', 'work']),
    ],
  }),
  kept({
    id: 'row.clinic',
    name: 'The surgery',
    kind: 'clinic',
    viewpoint: 'interior',
    tags: ['clinic'],
    hours: daily(hm(8), hm(20)),
    public: true,
    description: 'It was a dentist’s. The chair still tips back. Imani says that is the only thing in here that works as designed.',
    rooms: [
      room('exam', 'clinic-exam', 'Examination room', 'Boiled cloths on a line, labelled jars, a lamp run off a car battery.', ['clinic', 'work']),
    ],
  }),
  kept({
    id: STORES,
    name: 'The stores',
    kind: 'market',
    viewpoint: 'interior',
    tags: ['shop:groceries', 'shop:pharmacy', 'common-store'],
    hours: daily(hm(8), hm(18)),
    public: true,
    description: 'Everything anyone brings in is weighed, written down and shared out from here. The ledger is on a chain. So is the pencil.',
    rooms: [room('counter', 'aisles', 'The counter', 'Shelves with more shelf on them than anyone likes.', ['shop', 'groceries', 'work'])],
  }),
  kept({
    id: 'row.workshop',
    name: 'Lund’s workshop',
    kind: 'workshop',
    viewpoint: 'interior',
    tags: ['workshop', 'shop:workshop'],
    hours: { open: hm(9), close: hm(19), days: MON_SAT },
    public: true,
    description: 'Tools on nails, each with its outline drawn round it. A radio on the bench says nothing, in several languages.',
    rooms: [
      room('bench', 'warehouse', 'The bench', 'Four vices, a treadle lathe, and boxes of things sorted by what they might become.', [
        'work',
        'workshop',
      ]),
    ],
  }),
  kept({
    id: 'row.reading-room',
    name: 'The reading room',
    kind: 'library',
    viewpoint: 'interior',
    tags: ['library', 'quiet'],
    hours: daily(hm(9), hm(21)),
    public: true,
    description:
      'Nine hundred books in what was a building society. The first thing anyone asked for was how to grow potatoes. The second was a love story.',
    rooms: [room('stacks', 'stacks', 'Reading room', 'Mismatched chairs round the only good rug on the Row.', ['library', 'relax', 'study'])],
  }),
  kept({
    id: 'row.wash-house',
    name: 'The wash-house',
    kind: 'bathhouse',
    viewpoint: 'interior',
    tags: ['bathhouse', 'shower', 'public-shower'],
    hours: daily(hm(7), hm(20)),
    public: true,
    description: 'Rainwater, a boiler that burns anything, and a rota nobody is allowed to argue with.',
    rooms: [room('tubs', 'bathroom', 'Tubs', 'Three curtains, three tin baths and one bar of soap on a string.', ['bathroom', 'shower', 'hygiene'])],
  }),
  kept({
    id: 'row.garden',
    name: 'The beds',
    kind: 'farm',
    viewpoint: 'exterior',
    tags: ['farm', 'outdoors'],
    public: true,
    description: 'It was a car park. They took up the tarmac with crowbars in the second week, and there are beans on it now.',
    ambience: [{ from: hm(6), to: hm(9), text: 'A robin follows the fork along the row, very close, like a foreman.' }],
  }),
  kept({
    id: 'row.yard',
    name: 'The watch yard',
    kind: 'yard',
    viewpoint: 'exterior',
    tags: ['training', 'outdoors'],
    public: true,
    description: 'A fire in a drum, two benches and a ladder up to the wall. Somebody is always awake here.',
    ambience: [{ from: hm(20), to: hm(5), text: 'Whoever is on the wall says “clear” to nobody, quietly, every few minutes.' }],
  }),
  kept({ ...COLD_STORE_PLACE, public: true }),

  left(
    'old-town',
    'town.gardens',
    'Market Gardens',
    'park',
    ['park'],
    'The grass is up to your knees and full of poppies. It has never looked better, and there is nobody to say so to.',
    [],
    [{ from: hm(5), to: hm(10), text: 'More birds than there ever used to be.' }],
  ),
  left(
    'old-town',
    'town.supermarket',
    'Fennimore’s',
    'store',
    ['scavenge:food'],
    'The big supermarket. The doors stand open the width of one person.',
    [room('aisles', 'aisles', 'The aisles', 'Shelves on their sides. The smell has mostly gone. The music, thank God, has stopped.', ['shop'])],
  ),
  left(
    'old-town',
    'town.pharmacy',
    'Culpeper’s Pharmacy',
    'store',
    ['scavenge:medicine', 'cure-notes'],
    'The green cross is dark and hangs by one bolt. The dispensary door has been forced, and then, carefully, shut again.',
    [
      room('front', 'aisles', 'Shop floor', 'Sun cream and reading glasses. Nobody took the sun cream.', ['shop']),
      room('dispensary', 'office', 'Dispensary', 'Drawers pulled out in alphabetical order, as far as M.', ['work']),
    ],
  ),
  left(
    'old-town',
    'town.library',
    'Wrenfield Library',
    'library',
    ['scavenge:home', 'cure-notes'],
    'Somebody lived here for a while. There is a tent in Local History.',
    [
      room('stacks', 'stacks', 'Lending floor', 'Books in drifts under the broken skylight, swollen like bread.', []),
      room('reference', 'study', 'Reference room', 'A long table, a lot of candle ends, and papers held down with a stapler.', [], 1),
    ],
  ),
  left(
    'old-town',
    'town.hardware',
    'Pike & Daughter',
    'store',
    ['scavenge:parts', 'scavenge:tools'],
    'Hardware, since 1931. The best shop in town to be wrecked in.',
    [room('shop', 'aisles', 'Shop floor', 'A thousand little drawers. Whoever has been through them did it in a hurry.', ['shop'])],
  ),
  left(
    'old-town',
    'town.flats',
    'Tanner’s Court',
    'homes',
    ['scavenge:home', 'scavenge:food'],
    'Forty front doors, most of them open. Coats still on the hooks.',
    [
      room('flat', 'living', 'Somebody’s flat', 'A calendar with a birthday ringed. It was in the second week.', []),
      room('flat-bedroom', 'bedroom', 'Somebody’s bedroom', 'A half-packed suitcase, and all the wrong things in it.', [], 1),
    ],
  ),
  left(
    'old-town',
    'town.police',
    'Police station',
    'office',
    ['scavenge:arms', 'scavenge:tools'],
    'Sandbags at the front, and nothing behind them. The back is where the door is.',
    [
      room('desk', 'office', 'Front desk', 'A visitors’ book, signed very neatly until page forty.', []),
      room('lock-up', 'warehouse', 'Lock-up', 'Steel cabinets. Two of them were never opened, only dented.', []),
    ],
  ),
  left(
    'old-town',
    'town.regal',
    'The Regal',
    'theatre',
    ['scavenge:home', 'scavenge:parts'],
    'One screen, red seats, and the letters of the last film falling off the front one at a time.',
    [room('house', 'lounge', 'The house', 'Two hundred seats facing a grey rectangle. You find you are whispering.', [])],
  ),

  left(
    'hollow-road',
    'hollow.hospital',
    'St Bride’s Hospital',
    'hospital',
    ['lab', 'scavenge:medicine', 'cure-notes'],
    'It is where everyone went. It is where most of them still are.',
    [
      room('ward', 'clinic-exam', 'Ward six', 'Curtains moving where there is no reason for them to.', []),
      room(
        'lab',
        'clinic-exam',
        'Pathology',
        'A real bench, a real microscope, and a door that somebody has tried to barricade from this side.',
        ['lab', 'work'],
        1,
      ),
    ],
  ),
  left(
    'hollow-road',
    'hollow.camp',
    'The army post',
    'camp',
    ['scavenge:arms', 'scavenge:food'],
    'Two tents, a radio mast and a lorry with the door open. They left the kettle.',
    [],
  ),
  left(
    'hollow-road',
    'hollow.garage',
    'Shaw’s Garage',
    'warehouse',
    ['scavenge:parts', 'scavenge:tools'],
    'Pumps dry, pits full of rain. The parts are all still here, in boxes, in order.',
    [room('bay', 'warehouse', 'Repair bay', 'A little blue car up on the lift, waiting for its MOT.', ['work'])],
  ),
  left(
    'hollow-road',
    'hollow.villa',
    'The doctor’s house',
    'home',
    ['scavenge:home', 'scavenge:medicine'],
    'Dr Vane stopped coming in to St Bride’s a week before anyone else did. The study light was on for days.',
    [
      room('study', 'study', 'Study', 'One wall is all paper, and string, and the same word underlined.', []),
      room('living', 'living', 'Sitting room', 'Two cups on the table, one of them never touched.', []),
    ],
  ),
  left(
    'hollow-road',
    'hollow.farm',
    'Hollow Farm',
    'farm',
    ['farm', 'scavenge:food'],
    'Good soil gone to thistles. Somebody ought to have it back in rows by spring.',
    [],
  ),

  {
    id: 'the-row.homes',
    name: 'Homes on Kestrel Row',
    district: 'the-row',
    kind: 'homes',
    viewpoint: 'mixed',
    tags: ['safe-house'],
    public: false,
    hidden: true,
    description: 'Somewhere behind one of these doors.',
  },
];

export const SKILLS = [
  { id: 'skill.service', label: 'Hospitality' },
  { id: 'skill.husbandry', label: 'Husbandry' },
  { id: 'skill.watch', label: 'Keeping watch' },
];

export const SPARRING: SparringPartner[] = [
  {
    id: 'marek',
    skill: 62,
    likes: 'side',
    armed: true,
    says: {
      start: '“They don’t get tired,” says Marek. “You do. So we practise that.”',
      won: '“You stopped to look at me. Don’t stop.”',
      lost: 'Marek sits down in the dirt and nods for a while. “Good. Good. Again, tomorrow.”',
    },
  },
  {
    id: 'jonah',
    skill: 38,
    likes: 'low',
    says: {
      start: 'Jonah rolls his shoulders. “All right. Gently. No, I mean me, gently.”',
      won: '“I had brothers,” he says, by way of apology.',
      lost: '“Remind me to be on your side of the gate.”',
    },
  },
];

export const JOBS: JobDef[] = [
  {
    id: 'wrenfield.beds',
    title: 'Hand on the beds',
    placeId: 'row.garden',
    wagePerHour: 5,
    shifts: [{ days: MON_SAT, from: hm(7), to: hm(12) }],
    skill: 'skill.husbandry',
    hiring: 0.9,
    description: 'Dig, water, pick, and do as Bea says. Beans included.',
  },
  {
    id: 'wrenfield.pot',
    title: 'Hand in the kitchen',
    placeId: 'row.kitchen',
    wagePerHour: 5,
    shifts: [{ days: WEEK, from: hm(15), to: hm(20) }],
    skill: 'skill.service',
    hiring: 0.75,
    description: 'Peel, stir, serve, scrub. Rafi talks the whole time, and by the second week you miss it on your days off.',
  },
  {
    id: 'wrenfield.watch',
    title: 'Night watch',
    placeId: 'row.yard',
    wagePerHour: 8,
    shifts: [{ days: [0, 2, 4], from: hm(20), to: hm(24) }],
    skill: 'skill.watch',
    hiring: 0.6,
    description: 'Walk the wall. Say “clear” if it is. Shout if it isn’t.',
  },
];

const food = (id: string, label: string, price: number, minutes: number, fill: number, tags: string[], description?: string): ItemDef => ({
  id,
  label,
  price,
  tags,
  minutes,
  effects: { stats: { 'need.food': fill, 'need.fun': Math.round(fill / 10) } },
  ...(description ? { description } : {}),
});
export const ITEMS: ItemDef[] = [
  {
    id: 'groceries',
    label: 'Share of rations',
    price: 7,
    tags: ['groceries', 'ration', 'sold:groceries'],
    description: 'Rice, an onion, something in a tin. Your name in the ledger.',
  },
  food('flatbread', 'Flatbread', 2, 5, 16, ['food', 'snack', 'sold:groceries'], 'Rafi does forty before anyone is up.'),
  food('dried-apple', 'Dried apple rings', 2, 5, 10, ['food', 'snack', 'sold:groceries'], 'On a string. You are meant to share the string.'),
  food('row-stew', 'Bowl of whatever it is', 3, 20, 46, ['served', 'sold:bar']),
  food('bean-soup', 'Bean soup', 2, 15, 32, ['served', 'sold:bar']),
  {
    id: 'nettle-tea',
    label: 'Nettle tea',
    price: 1,
    tags: ['served', 'sold:bar'],
    minutes: 15,
    effects: { stats: { 'need.fun': 4, 'need.energy': 4 } },
  },
  {
    id: 'potato-spirit',
    label: 'Glass of Bea’s spirit',
    price: 4,
    tags: ['served', 'sold:bar'],
    minutes: 25,
    effects: { stats: { 'need.fun': 12, 'need.social': 5 } },
  },
  {
    id: 'film-reel',
    label: 'Reel of film',
    price: 0,
    tags: ['keepsake'],
    description: 'The last thing the Regal was showing. The tin says it is a comedy.',
  },
  { id: 'callums-watch', label: 'A wristwatch', price: 0, tags: ['keepsake'], description: 'Still going. On the back: C., come home on time. J.' },
];
export const SERVED_TEXT: Record<string, string[]> = {
  'row-stew': [
    'Potato, bean, and one piece of something that was once in a tin. It is hot, and it is yours.',
    'You have stopped asking. Rafi has stopped telling. It’s better for everyone.',
    'There is pepper in it. Somebody must have found pepper.',
    'The bowl is chipped, the spoon is silver, and neither of them is from here.',
    'You wipe the bowl with your bread until it shines.',
  ],
  'bean-soup': [
    'Bea’s beans, Rafi’s patience.',
    'Thick, green and better than it has any right to be.',
    'You burn your tongue, and are glad of it.',
    'It tastes of garlic and the inside of a tent.',
    'You could eat this every day. You do.',
  ],
  'nettle-tea': [
    'Green and faintly furious.',
    'It tastes like a hedge, in a friendly way.',
    'You hold it until your fingers come back.',
    'Nobody likes it. Everybody has a second cup.',
    'Hot water with ambitions.',
  ],
  'potato-spirit': [
    'It goes down like a lit match.',
    'Bea says the first batch was worse. You try to picture that.',
    'You can feel your teeth. All of them, individually.',
    'Somebody starts a song and somebody else, mercifully, knows the second verse.',
    'One glass is plenty. Rafi pours you two.',
  ],
};

export interface Resident {
  id: string;
  name: string;
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  traits: string[];
  bio: string;
  routine: RoutineBlock[];
  facts: string[];
  secrets?: string[];
  savings: number;
  sleep?: { from: number; to: number };
  stats?: Record<string, number>;
}
const block = (days: number[], from: number, to: number, at: string, doing: string, busy = false): RoutineBlock => ({
  days,
  from,
  to,
  at,
  doing,
  busy,
});
const supper = (from = hm(18, 30), to = hm(20)) => block(WEEK, from, to, 'row.kitchen', 'at the long table with everyone else');

export const RESIDENTS: Resident[] = [
  {
    id: 'imani',
    name: 'Dr Imani Okoro',
    descriptor: 'a tall woman with grey at her temples and her sleeves pinned up',
    pronouns: 'she',
    age: 46,
    traits: ['hardworking', 'bookish'],
    bio: 'The only doctor left in Wrenfield. She was on nights at St Bride’s when it began, and walked out of it with one bag.',
    savings: 90,
    stats: { 'skill.medicine': 78, 'attribute.intelligence': 82 },
    routine: [
      block(WEEK, hm(8), hm(18), 'row.clinic', 'seeing whoever is next', true),
      supper(),
      block([1, 4], hm(20), hm(21), 'row.reading-room', 'reading something that isn’t about medicine'),
    ],
    facts: ['she boils everything twice', 'she can sleep sitting up, and does'],
    secrets: ['she is nearly sure it can be cured, and frightened to say so before she is certain'],
  },
  {
    id: 'jonah',
    name: 'Jonah Wray',
    descriptor: 'a big quiet man with a wedding ring on a cord round his neck',
    pronouns: 'he',
    age: 37,
    traits: ['shy', 'warm'],
    bio: 'Keeps the east gate. His husband Callum went out for medicine three days ago, and Jonah saw him come back as far as the gardens.',
    savings: 60,
    routine: [
      block(WEEK, hm(7), hm(17), 'row.yard', 'watching the east road', true),
      supper(hm(18, 30), hm(19, 30)),
      block(WEEK, hm(19, 30), hm(21, 30), 'row.yard', 'still watching the east road'),
    ],
    facts: ['he taught woodwork at the college', 'he sets two places at the table and moves one of them back'],
    secrets: ['he has been leaving the gate lamp lit all night, in case'],
  },
  {
    id: 'bea',
    name: 'Bea Tolliver',
    descriptor: 'a small old woman in enormous gloves',
    pronouns: 'she',
    age: 71,
    traits: ['outgoing', 'easygoing'],
    bio: 'Drove the number nine for thirty years, and then drove it across the end of the road, sideways, with the doors locked. Grows the beans.',
    savings: 140,
    sleep: { from: hm(21), to: hm(5) },
    routine: [
      block(WEEK, hm(6), hm(12), 'row.garden', 'having words with the beans', true),
      block(WEEK, hm(14), hm(17), 'row.garden', 'on her knees between the rows', true),
      supper(),
    ],
    facts: ['the bus outside the west gate is hers, and she still has the keys', 'she makes a spirit out of potatoes that also cleans brass'],
  },
  {
    id: 'rafi',
    name: 'Rafi Haddad',
    descriptor: 'a wiry man with a tea towel over his shoulder, talking',
    pronouns: 'he',
    age: 29,
    traits: ['outgoing', 'friendly'],
    bio: 'Cooks for everyone, out of nothing, twice a day. He used to do it for money, he says, and it was exactly the same nothing.',
    savings: 45,
    routine: [
      block(WEEK, hm(6, 30), hm(9), 'row.kitchen', 'doing the bread', true),
      block(WEEK, hm(9, 30), hm(10, 30), STORES, 'negotiating for an onion'),
      block(WEEK, hm(12), hm(21, 30), 'row.kitchen', 'over the big pot', true),
    ],
    facts: ['he names every stew, and the names are lies', 'he keeps one tin of saffron and will not say what for'],
    secrets: ['some days he doesn’t eat, so the pot comes out even'],
  },
  {
    id: 'sunny',
    name: 'Sunniva Lund',
    descriptor: 'a young woman with a soldering burn on every finger',
    pronouns: 'she',
    age: 26,
    traits: ['curious', 'ambitious'],
    bio: 'Everyone calls her Sunny, though not before ten in the morning. She mends things and listens to the radio say nothing.',
    savings: 50,
    stats: { 'skill.making': 58 },
    sleep: { from: hm(1), to: hm(8, 30) },
    routine: [
      block(MON_SAT, hm(9, 30), hm(18), 'row.workshop', 'taking something apart', true),
      supper(),
      block(WEEK, hm(20, 30), hm(24), 'row.workshop', 'turning the dial a hair at a time'),
    ],
    facts: ['she built the wash-house boiler from a tuba and a water tank', 'she has never once left the Row since the wall went up'],
    secrets: ['twelve nights ago the radio said something back'],
  },
  {
    id: 'priya',
    name: 'Priya Nair',
    descriptor: 'a neat woman with a pencil behind each ear',
    pronouns: 'she',
    age: 41,
    traits: ['hardworking', 'nosy'],
    bio: 'Keeps the stores and the ledger. She inspected other people’s accounts for a living, and says this is the first honest set she has seen.',
    savings: 110,
    routine: [
      block(WEEK, hm(8), hm(18), STORES, 'counting', true),
      supper(),
      block([3, 6], hm(20), hm(21), 'row.reading-room', 'doing the crossword in pen'),
    ],
    facts: ['she knows to the day how long the food will last', 'the ledger has a page for people, and she won’t cross anyone off it'],
    secrets: ['she rounds up when she tells the others how much is left'],
  },
  {
    id: 'wes',
    name: 'Wes Calloway',
    descriptor: 'someone long and elegant in a very good moth-eaten coat',
    pronouns: 'they',
    age: 58,
    traits: ['bookish', 'warm'],
    bio: 'Ran the Regal until there was nobody to sell a ticket to. Looks after the books now, and reads aloud on Sundays.',
    savings: 70,
    routine: [
      block(WEEK, hm(10), hm(17), 'row.reading-room', 'pressing a wet book between two dry ones', true),
      supper(),
      block([6], hm(20), hm(21, 30), 'row.reading-room', 'reading aloud, with voices'),
    ],
    facts: ['they can do the whole of the last film by heart, badly', 'they lock up the reading room every night and leave the key in the door'],
  },
  {
    id: 'marek',
    name: 'Marek Dudek',
    descriptor: 'a man with an army coat and somebody else’s name on it',
    pronouns: 'he',
    age: 33,
    traits: ['shy', 'hardworking'],
    bio: 'Came in off Hollow Road in the fifth week and asked what needed doing. He teaches people to keep hold of a stick.',
    savings: 30,
    stats: { 'skill.fitness': 60 },
    sleep: { from: hm(4), to: hm(11) },
    routine: [
      block(WEEK, hm(12), hm(18), 'row.yard', 'teaching somebody to keep their feet', true),
      supper(),
      block(WEEK, hm(20), hm(24), 'row.yard', 'walking the wall', true),
    ],
    facts: ['he counts people under his breath whenever they sit down', 'he whittles spoons and is very good at it'],
    secrets: ['he was at the army post when it was ordered to leave, and he didn’t get on the lorry'],
  },
];

/** Those the fever has. Somebody misses every one of them. */
export interface Turned {
  id: string;
  name: string;
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  at: string;
  /** Days since they turned. Up to a fortnight there is still somebody to bring back. */
  days: number;
  bio: string;
}
export const TURNED: Turned[] = [
  {
    id: 'callum',
    name: 'Callum Wray',
    descriptor: 'a man in a red rain jacket with one sleeve gone',
    pronouns: 'he',
    age: 34,
    at: 'town.gardens',
    days: 3,
    bio: 'A nurse, and Jonah’s husband. He went out for medicine because he knew what to look for.',
  },
  {
    id: 'odile',
    name: 'Odile Vane',
    descriptor: 'a woman in a white coat with writing up both arms',
    pronouns: 'she',
    age: 52,
    at: 'hollow.hospital',
    days: 9,
    bio: 'She ran pathology at St Bride’s, and was very close to something.',
  },
  {
    id: 'gus',
    name: 'Gus Pike',
    descriptor: 'a broad man in a shop apron, still holding a tape measure',
    pronouns: 'he',
    age: 61,
    at: 'town.hardware',
    days: 12,
    bio: 'Pike & Daughter was his mother’s joke. She was the daughter.',
  },
  {
    id: 'hana',
    name: 'Hana Sorel',
    descriptor: 'a woman in running clothes, one shoe',
    pronouns: 'she',
    age: 28,
    at: 'town.gardens',
    days: 11,
    bio: 'Ran this loop every morning, and does still, slowly.',
  },
  {
    id: 'lost-porter',
    name: 'Desmond Achterberg',
    descriptor: 'a porter with a ring of keys that knocks as he walks',
    pronouns: 'he',
    age: 55,
    at: 'hollow.hospital',
    days: 70,
    bio: 'Thirty years at St Bride’s.',
  },
  {
    id: 'lost-patient',
    name: 'Moira Teague',
    descriptor: 'a woman in a hospital gown and a man’s overcoat',
    pronouns: 'she',
    age: 63,
    at: 'hollow.hospital',
    days: 66,
    bio: 'In for her knee.',
  },
  {
    id: 'lost-visitor',
    name: 'Ansel Birch',
    descriptor: 'a man with a paper-wrapped stick that was once flowers',
    pronouns: 'he',
    age: 40,
    at: 'hollow.hospital',
    days: 68,
    bio: 'Came at visiting time.',
  },
  {
    id: 'lost-cashier',
    name: 'Tilda Rooke',
    descriptor: 'a woman in a green tabard with a name badge',
    pronouns: 'she',
    age: 24,
    at: 'town.supermarket',
    days: 60,
    bio: 'Till four. Always waved.',
  },
  {
    id: 'lost-shopper',
    name: 'Bernard Coyle',
    descriptor: 'a man pushing a trolley with nothing in it',
    pronouns: 'he',
    age: 58,
    at: 'town.supermarket',
    days: 59,
    bio: 'He only went in for milk.',
  },
  {
    id: 'lost-constable',
    name: 'Nadia Frost',
    descriptor: 'a police officer with her hat on straight',
    pronouns: 'she',
    age: 35,
    at: 'town.police',
    days: 48,
    bio: 'Last one at the desk.',
  },
  {
    id: 'lost-tenant',
    name: 'Lionel Adair',
    descriptor: 'an old man in slippers',
    pronouns: 'he',
    age: 77,
    at: 'town.flats',
    days: 52,
    bio: 'Second floor, on the left. Played the cello.',
  },
  {
    id: 'lost-usher',
    name: 'Pim Delacroix',
    descriptor: 'someone in a red waistcoat with a torch that went out weeks ago',
    pronouns: 'they',
    age: 22,
    at: 'town.regal',
    days: 45,
    bio: 'Wes taught them to thread a projector.',
  },
  {
    id: 'lost-soldier',
    name: 'Owen Strand',
    descriptor: 'a soldier with no helmet and no hurry',
    pronouns: 'he',
    age: 27,
    at: 'hollow.camp',
    days: 38,
    bio: 'It’s his name on Marek’s coat.',
  },
  {
    id: 'lost-driver',
    name: 'Greta Shaw',
    descriptor: 'a woman in overalls, black to the elbows',
    pronouns: 'she',
    age: 49,
    at: 'hollow.garage',
    days: 50,
    bio: 'She could tell what was wrong with an engine from across the road.',
  },
];

/** [a, b, familiarity, affection, tension] both ways. */
export const TIES: [string, string, number, number, number][] = [
  ['imani', 'jonah', 65, 55, 5],
  ['imani', 'priya', 60, 45, 20],
  ['imani', 'marek', 40, 30, 10],
  ['jonah', 'bea', 60, 65, 0],
  ['jonah', 'marek', 50, 35, 15],
  ['jonah', 'callum', 95, 95, 0],
  ['bea', 'rafi', 65, 60, 5],
  ['bea', 'wes', 80, 60, 10],
  ['rafi', 'priya', 60, 35, 30],
  ['rafi', 'sunny', 55, 50, 0],
  ['sunny', 'wes', 45, 50, 0],
  ['priya', 'wes', 50, 45, 0],
];

export const WANTS: WantDef[] = [
  {
    id: 'sunny.aerial',
    who: 'sunny',
    text: 'get an aerial up high enough to hear who is out there',
    how: { kind: 'ask', label: 'Hold the ladder while {name} works on the aerial', minutes: 60, times: 3, needs: { familiarity: 15 } },
    life: {
      fact: 'There is an aerial on the workshop roof now, and somebody a long way off reads out the weather at nine. {player} held the ladder.',
    },
  },
  {
    id: 'wes.pictures',
    who: 'wes',
    text: 'show one film, on a bedsheet, to anyone who will come',
    how: {
      kind: 'ask',
      label: 'Help {name} thread the projector',
      minutes: 90,
      times: 1,
      needs: { familiarity: 15, item: ['film-reel', 'There is no film to show. The last one was at the Regal.'] },
    },
    life: {
      add: [block([5], hm(20), hm(22), 'row.kitchen', 'showing the only film there is, again')],
      fact: 'Wes Calloway shows a film at the Long Table on Saturdays. It is always the same one. Everybody goes.',
    },
  },
  {
    id: 'bea.friend',
    who: 'bea',
    text: 'have somebody to leave the bus keys to',
    how: { kind: 'friend' },
    life: { fact: 'Bea Tolliver has told {player} where the bus keys are.' },
  },
];

/** What is in one place and nowhere else. */
export const FINDS: FindDef[] = [
  { id: 'wrenfield.reel', place: 'town.regal', item: 'film-reel', says: 'In the projection box, in its tin, dry as the day it came: the last reel.' },
  {
    id: 'wrenfield.watch',
    place: 'town.pharmacy',
    item: 'callums-watch',
    says: 'Under the counter there is a wristwatch, still going. Somebody took it off to wash their hands.',
  },
  {
    id: 'wrenfield.toolbox',
    place: 'town.hardware',
    item: 'toolbox',
    after: 1,
    says: 'Behind the till, where the family kept it: the shop’s own toolbox.',
  },
  { id: 'wrenfield.sewing', place: 'town.flats', item: 'sewing-kit', after: 1 },
  {
    id: 'wrenfield.pistol',
    place: 'town.police',
    item: 'pistol',
    after: 3,
    says: 'The third cabinet gives. One was left behind, in its case, with a form that nobody signed.',
  },
  { id: 'wrenfield.rounds', place: 'town.police', item: 'box-of-pistol-rounds', after: 4 },
  { id: 'wrenfield.shells', place: 'hollow.farm', item: 'box-of-shells', after: 1 },
  { id: 'wrenfield.suppressant', place: 'hollow.hospital', item: 'suppressant', n: 2 },
  { id: 'wrenfield.roll', place: 'hollow.villa', item: 'surgeons-roll' },
  { id: 'wrenfield.masks', place: 'hollow.camp', item: 'filter-mask', n: 2 },
];

export const ANIMALS: AnimalSeed[] = [
  { id: 'wrenfield.clipper', kind: 'dog', name: 'Clipper', coat: 'brown', home: 'row.yard', owner: 'jonah' },
  ...(
    [
      ['marguerite', 'Marguerite', 'red'],
      ['the-duchess', 'The Duchess', 'white'],
      ['number-nine', 'Number Nine', 'speckled'],
    ] as const
  ).map(([id, name, coat]) => ({ id: `wrenfield.${id}`, kind: 'hen', name, coat, home: 'row.garden', owner: 'bea' })),
];

const table = (turn: string, answer: string, explain: string) => ({ 'table.turn': [turn], 'table.answer': [answer], 'table.explain': [explain] });
export const VOICES: VoiceSheet[] = [
  {
    id: 'imani',
    style: 'Clear, tired and exact; says the hard thing first and the kind thing straight after.',
    likes: ['clean water', 'people who finish the course', 'silence at breakfast'],
    dislikes: ['guessing', 'being thanked too early'],
    topics: ['what she is short of', 'St Bride’s', 'the difference between a fever and the fever'],
    opinions: {
      jonah: 'not sleeping, and you have told him so',
      priya: 'right about the numbers, which doesn’t help',
      marek: 'good hands; he should have been a nurse',
    },
    samples: ['That will scar. You will have an arm to put it on, though.', 'If you are bitten you come to me first. Not second. First.'],
    lines: table('Yes. {Fact}. Good.', '{Fact}. I looked it up.', '{Fact}. Watch, and then you do it.'),
  },
  {
    id: 'jonah',
    style: 'Few words, long gaps; talks about wood when he means something else. Speaks of Callum in the present tense.',
    likes: ['a gate that closes', 'oak', 'the hour when everyone is back inside'],
    dislikes: ['being told he is brave', 'whistling'],
    topics: ['who is out and when they are due', 'Callum', 'the east road'],
    opinions: {
      bea: 'she sits with you and doesn’t talk, which you know costs her',
      marek: 'he counts too',
      imani: 'she will tell you when there is something to tell',
    },
    samples: ['You’re back. Good. That’s everyone, then. Nearly.', 'He’s got the red jacket on. You can see it a long way off.'],
    lines: table('Hm. {Fact}. Nice.', '{Fact}. Sort of comes to you, up there.', '{Fact}. Slowly, with the grain.'),
  },
  {
    id: 'bea',
    style: 'Cheerful, rude and unhurried; gives everything the tone of a bus announcement when it suits her.',
    likes: ['beans', 'a dirty joke', 'people who wipe their feet'],
    dislikes: ['pigeons', 'being helped up'],
    topics: ['the beds', 'the number nine', 'who is courting whom'],
    opinions: {
      rafi: 'feeds everyone but himself, and thinks you haven’t noticed',
      wes: 'you have known them forty years and they were always like that',
      sunny: 'wants sun',
    },
    samples: ['Hold tight, please. That’s a slug.', 'Thirty years I never missed a stop. I’m not starting now.'],
    lines: table('Ding ding. {Fact}.', '{Fact}. Had it off a passenger.', '{Fact}. Mind the gap, now.'),
  },
  {
    id: 'rafi',
    style: 'Quick, funny and never still; turns every worry into a menu.',
    likes: ['salt', 'an audience', 'clean plates'],
    dislikes: ['tinned carrots', 'quiet'],
    topics: ['tonight’s stew and its false name', 'what he would cook if', 'the onion situation'],
    opinions: {
      priya: 'she counts onions like a dragon',
      bea: 'your best supplier and worst critic',
      sunny: 'if she eats standing up once more you will nail down a chair',
    },
    samples: ['Tonight it’s boeuf bourguignon, if you’ve never had it.', 'Sit. Eat. Then tell me it’s terrible, with your mouth full.'],
    lines: table('Oh, that’s good. {Fact}. Seasoned.', '{Fact}. I know things. I contain soups.', '{Fact}. It’s like an onion. Everything is.'),
  },
  {
    id: 'sunny',
    style: 'Dry, fast and technical; warms up over ten minutes like an old valve.',
    likes: ['a good schematic', 'static', 'being asked how it works'],
    dislikes: ['mornings', 'the gate opening'],
    topics: ['the radio', 'the boiler', 'what she needs from outside and won’t go and get'],
    opinions: {
      rafi: 'he leaves food on the bench and pretends he forgot it there',
      wes: 'the only person here who listens to the end',
      marek: 'he hears the radio too, and doesn’t say',
    },
    samples: ['It isn’t broken. It’s disassembled. There’s a difference, and the difference is me.', 'Shh. No. Nothing. I thought that was a voice.'],
    lines: table('Okay, {fact}. That actually works.', '{Fact}. It’s just a circuit.', '{Fact}. Hold this. Not there.'),
  },
  {
    id: 'priya',
    style: 'Precise and brisk; jokes so drily that people find them the next day.',
    likes: ['a column that adds up', 'a sharp pencil', 'people who bring things back'],
    dislikes: ['“about”', 'favours'],
    topics: ['days of food left', 'what came in', 'the crossword'],
    opinions: {
      rafi: 'he will thank you in February',
      imani: 'she tells the truth and you tell the total; you both lie awake',
      wes: 'has nine books out on their own ticket',
    },
    samples: ['Two tins, one dented. I have written “dented”.', 'We are not low. We are at a level from which low is visible.'],
    lines: table('Correct. {Fact}.', '{Fact}. It’s in the ledger.', '{Fact}. Carry the one.'),
  },
  {
    id: 'wes',
    style: 'Theatrical and gentle; every sentence is staged, and every one is meant.',
    likes: ['an entrance', 'the smell of old paper', 'last lines'],
    dislikes: ['people who talk in the quiet bits', 'mould'],
    topics: ['the Regal', 'what they are reading out on Sunday', 'young Pim, who could thread a projector blind'],
    opinions: {
      bea: 'she drove you home from every first night for twenty years',
      sunny: 'a leading lady who insists she is crew',
      jonah: 'you would give the coat off your back to see that boy laugh',
    },
    samples: ['Sit anywhere, darling. It’s a very small house tonight.', 'We are between reels, that is all. One waits.'],
    lines: table('Bravo. {Fact}.', '{Fact}. I had it from a very good book.', '{Fact}. And now you, from the top.'),
  },
  {
    id: 'marek',
    style: 'Careful, formal English; short sentences; apologises for things that aren’t his fault.',
    likes: ['work with an end to it', 'soup', 'a clear night'],
    dislikes: ['his coat', 'orders'],
    topics: ['how to keep your feet', 'the wall', 'spoons'],
    opinions: {
      imani: 'she asked for no papers',
      jonah: 'you will not tell him there is no hope; you have been wrong before',
      bea: 'she called you “love” on the first day and you had to go outside',
    },
    samples: ['Clear. … Clear. … Clear.', 'I am sorry. You were good. Do it again.'],
    lines: table('Yes. {Fact}. Sorry, that is good.', '{Fact}. Somebody taught me.', '{Fact}. Slow first. Fast is only slow, many times.'),
  },
];
