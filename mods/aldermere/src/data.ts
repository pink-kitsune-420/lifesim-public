// Aldermere: a walled market town, the castle above it and the village beside it. Everything here is data the shared
// mods read through place tags. The land and its people are ordinary; what little magic there is stays half believed.
import type { JailDef } from '@lifesim/mod-jail';
import { hm, type District, type ItemDef, type Place, type Pronouns, type RoomDef, type RoutineBlock } from '@lifesim/engine';
import type { AnimalSeed } from '@lifesim/mod-animals';
import type { Foe, Keeper, SparringPartner } from '@lifesim/mod-combat';
import type { SpellTeacher } from '@lifesim/mod-magic';
import type { VoiceSheet } from '@lifesim/mod-core-life';
import type { WantDef } from '@lifesim/mod-social';
import type { JobDef, LampRound } from '@lifesim/mod-work';

export const HOME = 'withybrook.cottage';
const daily = (open: number, close: number) => ({ open, close });
const WEEK = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT = [0, 1, 2, 3, 4, 5];
const WORKDAYS = [0, 1, 2, 3, 4];

export const DISTRICTS: District[] = [
  {
    id: 'withybrook',
    name: 'Withybrook',
    x: 1.1,
    y: 0,
    tile: { cx: 1, cy: 0 },
    layout: 'village',
    description: 'Thatch, gardens and a windmill, a short walk from the east gate.',
  },
  {
    id: 'market-ward',
    name: 'Market Ward',
    x: 0,
    y: 0,
    tile: { cx: 0, cy: 0 },
    layout: 'walled-town',
    description: 'Timber houses shoulder to shoulder inside the old town wall.',
  },
  {
    id: 'castle-hill',
    name: 'Castle Hill',
    x: 0,
    y: 1,
    tile: { cx: 0, cy: -1 },
    layout: 'castle',
    description: 'The road climbs from the north gate to the castle and its yards.',
  },
];

const room = (id: string, kind: string, name: string, description: string, tags: string[], level = 0, stairs?: string): RoomDef => ({
  id,
  kind,
  name,
  description,
  tags,
  ...(level ? { level } : {}),
  ...(stairs ? { stairs } : {}),
});

export const PLACES: Place[] = [
  {
    id: HOME,
    name: 'Your cottage',
    district: 'withybrook',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['cottage', 'home', 'bed', 'shower', 'kitchen'],
    public: false,
    owner: 'player',
    description: 'Thatch above, packed clay below, and a hearth that smokes when the wind is in the east.',
    ambience: [
      { from: hm(4), to: hm(8), text: 'A cockerel announces the morning, and then announces it again.' },
      { from: hm(21), to: hm(4), text: 'The thatch rustles. Something small has opinions about the winter.' },
    ],
    rooms: [
      room('living', 'living', 'Hearth room', 'A low beamed room with a fire at one end and everything you own near it.', ['relax', 'social']),
      room('kitchen', 'kitchen', 'Cooking corner', 'An iron pot on its hook, a scrubbed board and strings of onions.', ['kitchen', 'cook', 'food']),
      room('bedroom', 'bedroom', 'Loft', 'A straw mattress under the slope of the roof, warm from the fire below.', ['bed', 'sleep', 'clothes'], 1),
      room('bathroom', 'bathroom', 'Wash-house', 'A wooden tub, a bucket and a very good drain.', ['bathroom', 'shower', 'hygiene']),
    ],
  },
  {
    id: 'withybrook.mill',
    name: 'Withybrook Mill',
    district: 'withybrook',
    kind: 'mill',
    viewpoint: 'interior',
    tags: ['mill', 'shop:groceries'],
    hours: { open: hm(6), close: hm(18), days: MON_SAT },
    public: true,
    description: 'Flour in the air, the sails creaking overhead, and the first bread of the morning.',
    ambience: [{ from: hm(6), to: hm(10), text: 'The great wheel turns over with a groan, and the whole floor hums.' }],
    rooms: [
      room('shop', 'aisles', 'Bread room', 'Loaves on the board, sacks along the wall, a cat on the sacks.', ['shop', 'groceries']),
      room('floor', 'warehouse', 'Milling floor', 'Up the steps, the stones turn slowly and the flour comes down like snow.', ['work'], 1),
    ],
  },
  {
    id: 'withybrook.healer',
    name: 'Hazel’s garden house',
    district: 'withybrook',
    kind: 'clinic',
    viewpoint: 'interior',
    tags: ['clinic', 'herbs'],
    hours: daily(hm(7), hm(20)),
    public: true,
    description: 'Drying herbs from every beam. People come here before they go to the chapel, and say so quietly.',
    rooms: [
      room('still', 'clinic-exam', 'Still room', 'Jars, a clean bench and a kettle that is never quite empty.', ['clinic']),
      room('garden-room', 'study', 'Book corner', 'Three books, one of them in a hand nobody else can read.', ['relax']),
    ],
  },
  {
    id: 'withybrook.farm',
    name: 'Maud’s farm',
    district: 'withybrook',
    kind: 'farm',
    viewpoint: 'exterior',
    tags: ['farm', 'outdoors', 'animals:livestock', 'animals:dogs'],
    public: true,
    description: 'A barn, a hayrick and long strips of barley running down to the brook.',
    ambience: [{ from: hm(5), to: hm(9), text: 'Mist lies between the furrows.' }],
  },
  {
    id: 'withybrook.green',
    name: 'Village green',
    district: 'withybrook',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['park', 'outdoors', 'swimming', 'boats'],
    public: true,
    description: 'Short grass, an old oak and a bench worn smooth by three generations of gossip.',
  },
  {
    id: 'withybrook.spinney',
    name: 'Crake’s Spinney',
    district: 'withybrook',
    kind: 'camp',
    viewpoint: 'exterior',
    tags: ['camp', 'outdoors'],
    public: true,
    description: 'A patched tent and a fire among the trees, off the end of Mill Road. People in the village walk round it.',
    ambience: [{ from: hm(18), to: hm(23), text: 'Somebody is whistling the same four notes, over and over.' }],
  },
  {
    id: 'market.square',
    name: 'Market Square',
    district: 'market-ward',
    kind: 'market-square',
    viewpoint: 'exterior',
    tags: ['market', 'outdoors', 'shop:groceries'],
    public: true,
    description: 'Striped stalls round the well. If it can be grown, caught or argued over, it is sold here.',
    ambience: [
      { from: hm(7), to: hm(12), text: 'Someone is selling eels, loudly.' },
      { from: hm(19), to: hm(23), text: 'The stalls are shuttered. Two cats discuss the fish market.' },
    ],
  },
  {
    id: 'market.goose',
    name: 'The Gilded Goose',
    district: 'market-ward',
    kind: 'pub',
    viewpoint: 'interior',
    tags: ['shop:bar', 'bar', 'tavern'],
    hours: daily(hm(10), hm(23, 30)),
    public: true,
    description: 'Smoke-dark beams, a fire you could roast an ox in, and the best brown ale inside the walls.',
    ambience: [{ from: hm(19), to: hm(23), text: 'Someone has found a drum. The floorboards join in.' }],
    rooms: [
      room('taproom', 'bar', 'Taproom', 'Barrels behind the board, benches worn to a shine, and a very old goose painted over the fire.', [
        'bar',
        'order',
        'social',
      ]),
      room('snug', 'lounge', 'Fireside', 'Two settles pulled close to the hearth, where the long stories are told.', ['relax', 'social']),
      room(
        'guests',
        'bedroom',
        'Guest room',
        'Two beds, clean straw and a view over the square. The floor carries every word from below.',
        ['private'],
        1,
      ),
      room(
        'cellar',
        'cellar',
        'Ale cellar',
        'Barrels in rows, cool as a well. Somebody has chalked a tally and then argued with it.',
        ['cellar'],
        -1,
      ),
    ],
  },
  {
    id: 'market.smithy',
    name: 'Osric’s smithy',
    district: 'market-ward',
    kind: 'smithy',
    viewpoint: 'interior',
    tags: ['smithy', 'shop:smith'],
    hours: { open: hm(6), close: hm(18), days: MON_SAT },
    public: true,
    description: 'Heat, hammering and the smell of hot iron. Everything in town that closes, cuts or hinges began here.',
    rooms: [
      room('forge', 'smithy', 'Forge floor', 'The fire breathes when the bellows do. Tools hang where a hand would want them.', ['work', 'smithy']),
    ],
  },
  {
    id: 'market.chapel',
    name: 'St Alder’s Chapel',
    district: 'market-ward',
    kind: 'chapel',
    viewpoint: 'interior',
    tags: ['chapel', 'quiet'],
    hours: daily(hm(5), hm(21)),
    public: true,
    description: 'Cool stone, coloured light on the flags, and a bell that is a little flat.',
    rooms: [
      room('nave', 'chapel', 'Nave', 'Rows of plain benches facing a plain altar, and one window nobody could call plain.', ['quiet', 'relax']),
      room('ringing', 'loft', 'Ringing chamber', 'Three ropes through three holes in the ceiling, and a list of who rang for whom.', ['private'], 1),
      room('crypt', 'crypt', 'Crypt', 'Low arches and old names. Somebody still leaves a candle here, and nobody says who.', ['crypt', 'quiet'], -1),
    ],
  },
  {
    id: 'market.scriptorium',
    name: 'The Scriptorium',
    district: 'market-ward',
    kind: 'library',
    viewpoint: 'interior',
    tags: ['library', 'study:skill.letters'],
    hours: { open: hm(8), close: hm(18), days: MON_SAT },
    public: true,
    description: 'Forty-one books, six of them chained. Letters written and read aloud for a small fee.',
    rooms: [
      room('stacks', 'stacks', 'Book room', 'The shelves smell of leather and dust, and the ladder squeaks.', ['library', 'relax']),
      room('desks', 'study', 'Writing desks', 'Up under the roof: tall windows, sloping desks and ink on everything.', ['study', 'work'], 1),
    ],
  },
  {
    id: 'market.bathhouse',
    name: 'The bathhouse',
    district: 'market-ward',
    kind: 'bathhouse',
    viewpoint: 'interior',
    tags: ['bathhouse', 'shower', 'public-shower'],
    hours: daily(hm(7), hm(21)),
    public: true,
    description: 'Hot stones, steam and a row of deep wooden tubs, each with its own curtain.',
    rooms: [room('tubs', 'bathroom', 'Tub room', 'Steam curls up between the curtains. Nobody hurries.', ['bathroom', 'shower', 'hygiene'])],
  },
  {
    id: 'castle.hall',
    name: 'Castle Great Hall',
    district: 'castle-hill',
    kind: 'castle',
    viewpoint: 'interior',
    tags: ['castle', 'hall'],
    hours: daily(hm(7), hm(22)),
    public: true,
    description: 'Long tables, long banners and a long wait if you have come to ask for something.',
    rooms: [
      room('hall', 'hall', 'Great Hall', 'Banners stir under the roof beams. The high table is set for someone important.', ['social', 'relax']),
      room('buttery', 'kitchen', 'Castle kitchen', 'Three fires, one cook and no patience.', ['kitchen', 'work']),
      room(
        'solar',
        'study',
        'The solar',
        'The one warm room in the castle: rugs, a good chair and letters nobody has answered.',
        ['private'],
        1,
        'hall',
      ),
      room('tower', 'loft', 'Tower room', 'Arrow slits on every side and a wind that knows them all.', ['tower', 'roof'], 2),
      room('stores', 'cellar', 'Undercroft', 'Salt, candles and a hundred years of things that might be useful.', ['cellar'], -1, 'buttery'),
      room('cells', 'dungeon', 'The cells', 'Iron bars, a stone bench and one high window. Someone has counted days on the wall.', ['dungeon'], -2),
    ],
  },
  {
    id: 'castle.yard',
    name: 'Training yard',
    district: 'castle-hill',
    kind: 'yard',
    viewpoint: 'exterior',
    tags: ['training', 'outdoors'],
    hours: daily(hm(6), hm(20)),
    public: true,
    description: 'Straw men, wooden swords and a sergeant’s idea of encouragement.',
  },
  {
    id: 'castle.stables',
    name: 'Castle stables',
    district: 'castle-hill',
    kind: 'stable',
    viewpoint: 'interior',
    tags: ['stable', 'animals:horses'],
    hours: daily(hm(5), hm(20)),
    public: true,
    description: 'Warm hay, saddle leather and a row of long curious faces.',
    rooms: [
      room('stalls', 'stable', 'Stalls', 'Straw underfoot, tack along the wall, a pitchfork where someone will trip on it.', ['work', 'stable']),
    ],
  },
  ...DISTRICTS.map((d) => ({
    id: `${d.id}.homes`,
    name: `Homes in ${d.name}`,
    district: d.id,
    kind: 'homes',
    viewpoint: 'mixed' as const,
    tags: [],
    public: false,
    hidden: true,
    description: 'Somewhere behind one of these doors.',
  })),
];

export const SKILLS = [
  { id: 'skill.service', label: 'Hospitality' },
  { id: 'skill.smithing', label: 'Smithing' },
  { id: 'skill.husbandry', label: 'Husbandry' },
  { id: 'skill.letters', label: 'Letters' },
  { id: 'skill.computing', label: 'Reckoning' },
];

/** Who will cross wooden swords with you in the training yard. */
export const SPARRING: SparringPartner[] = [
  {
    id: 'edda',
    skill: 68,
    likes: 'low',
    armed: true,
    says: {
      start: '“Shield up. No, up.”',
      won: '“Better. Your feet still talk before you do.”',
      lost: 'Edda looks at the sword, then at you, and laughs out loud. “Again tomorrow.”',
    },
  },
  {
    id: 'tibalt',
    skill: 24,
    likes: 'high',
    says: {
      start: '“Not the face. Or the hands. I need those.”',
      won: '“Wait. Did I win? Did anyone see?”',
      lost: '“The straw man hits harder,” says Tibalt, generously.',
    },
  },
  {
    id: 'rowan',
    skill: 40,
    likes: 'thrust',
    style: 'bow',
    says: {
      start: 'Rowan paces off the yard, turns round and strings a practice bow in one go. “Blunts only. Mind the horses.”',
      won: '“You keep watching the arrow. Watch my hand.”',
      lost: '“Ow. Fair,” says Rowan, rubbing it.',
    },
  },
];

/** Who comes when there has been a fight. */
export const CASTLE_GUARD: Keeper = {
  id: 'aldermere.guard',
  called: 'two of the castle guard',
  cell: 'castle.hall',
  cellRoom: 'cells',
  holds: 'a cell under the gatehouse with one high window',
  fines: 0.5,
};

/** The stocks for the small things, and the cells under the castle for the rest. */
export const CASTLE_CELLS: JailDef = {
  id: 'aldermere.cells',
  heard: (game) => !!game.world.places['castle.hall'],
  at: 'castle.hall',
  small: {
    as: 'stocks',
    upTo: 8,
    offer: 'The stocks',
    holds: 'the stocks by the castle gate',
    taken: 'Two boards with holes in them close over your wrists. Everybody going up to the castle can see you, which is the idea.',
    over: 'The boards are lifted off. You had forgotten what your shoulders were for.',
  },
  long: {
    as: 'cell',
    room: 'cells',
    offer: 'The castle cells',
    holds: CASTLE_GUARD.holds!,
    taken: 'Down one stair, and then down another. The door is oak, four fingers thick, and a bar drops on the far side of it.',
    over: 'The bar is lifted. You go up one stair, and then another, and the light hurts your eyes.',
  },
  keeper: {
    role: 'Gaoler',
    looks: 'a gaoler with a lantern and a ring of iron keys',
    main: '#5b4636',
    trim: '#a8a29e',
    doing: 'watching over the cells',
  },
  meals: ['Bread and small beer', 'Pottage, mostly turnip', 'Bread, and a rind of cheese'],
  court: {
    who: 'the steward',
    room: 'hall',
    chore: 'Turn the spit in the kitchen',
    weak: 'the rotten end of the door post',
    judge: { role: 'Steward', looks: 'a steward with a white staff and a heavy chain', main: '#1e3a5f', trim: '#d4af37' },
  },
  kept: 'an oak chest on the landing',
  view: ['Boots going by, and once a goose.', 'A slice of sky the width of your hand.', 'Horses, somewhere above, and somebody singing to them.'],
};

/** Those who live off the road. With fights set to training only they are just bad company. */
export const OUTLAWS: Foe[] = [
  {
    id: 'corbin',
    skill: 46,
    likes: 'side',
    style: 'longsword',
    worn: ['padded-coat'],
    nerve: 52,
    purse: 34,
    demand: '“That’s a fine evening to be carrying a purse,” says the man with the long sword, whatever the time of day. “Half of it stays here.”',
    says: {
      start: 'Corbin draws, without any hurry at all.',
      lost: '“Enough. Enough! Take it.”',
    },
  },
  {
    id: 'nettie',
    skill: 34,
    likes: 'low',
    style: 'staff',
    nerve: 40,
    purse: 22,
    demand: 'The woman by the fire doesn’t get up. “Toll,” she says, and holds out a hand.',
    says: {
      start: 'Nettie spits on her palms and picks up her staff. She is muttering something, and it isn’t a prayer.',
      lost: '“All right! All right. No harm done. Well. Some.”',
    },
  },
  {
    id: 'sib',
    skill: 42,
    likes: 'thrust',
    style: 'bow',
    weapon: 'hunting-bow',
    sidearm: 'staff',
    nerve: 34,
    purse: 16,
    demand: 'Something moves up by the big oak. There is an arrow on the string, and it is pointing at the path in front of your feet.',
    says: {
      start: 'Sib draws without standing up straight.',
      lost: '“Not worth it,” says Sib, and lets the bow drop. “Not worth it.”',
    },
  },
];

/** What little there is to learn, and where. */
export const SPELL_TEACHERS: SpellTeacher[] = [
  {
    id: 'aldermere.hazel',
    who: 'hazel',
    spells: ['mend', 'second-wind', 'renew', 'lift-curse', 'ward'],
    fee: 25,
    says: '“It isn’t magic,” says Hazel. “It’s paying attention. Hands here. No, here.”',
  },
  {
    id: 'aldermere.chained-book',
    place: 'market.scriptorium',
    label: 'The sixth chained book',
    spells: ['gust', 'ember', 'frost', 'weaken', 'stumble', 'misfortune'],
    fee: 0,
    needs: { stat: 'skill.letters', min: 12, reason: 'The sixth chained book is in no hand you can read. Better letters would help.' },
    says: 'The sixth chained book falls open where it always falls open.',
  },
];

/** Which streets have lamps at all, and who lights them. Out in the villages people carry their own light. */
export const LAMP_ROUNDS: LampRound[] = [
  { id: 'market-ward', lamps: 24, job: 'aldermere.lamplighter', by: 'old Tam' },
  { id: 'castle-hill', lamps: 8, by: 'the castle guard' },
  { id: 'withybrook', lamps: 1, by: 'whoever goes home last' },
];

export const JOBS: JobDef[] = [
  {
    id: 'aldermere.pot-hand',
    title: 'Pot hand at the Goose',
    placeId: 'market.goose',
    wagePerHour: 6,
    shifts: [{ days: [1, 2, 3, 4, 5], from: hm(14), to: hm(21) }],
    skill: 'skill.service',
    hiring: 0.65,
    description: 'Carry ale out and stories back. Wenna pays fairly and misses nothing.',
  },
  {
    id: 'aldermere.striker',
    title: 'Striker at the smithy',
    placeId: 'market.smithy',
    wagePerHour: 8,
    shifts: [{ days: WORKDAYS, from: hm(7), to: hm(15) }],
    skill: 'skill.smithing',
    hiring: 0.45,
    description: 'Swing the big hammer where Osric taps the small one. Good arms needed; good arms provided.',
  },
  {
    id: 'aldermere.field-hand',
    title: 'Field hand',
    placeId: 'withybrook.farm',
    wagePerHour: 5,
    shifts: [{ days: MON_SAT, from: hm(6), to: hm(12) }],
    skill: 'skill.husbandry',
    hiring: 0.8,
    description: 'Weeding, stooking, mending what the sheep have undone. Dinner included.',
  },
  {
    id: 'aldermere.copyist',
    title: 'Copyist',
    placeId: 'market.scriptorium',
    wagePerHour: 7,
    shifts: [{ days: WORKDAYS, from: hm(9), to: hm(15) }],
    skill: 'skill.letters',
    requires: [{ stat: 'skill.letters', min: 20, label: 'Letters 20' }],
    hiring: 0.5,
    description: 'Copy what is in front of you, exactly, including the mistakes. Piers will show you which ones are holy.',
  },
  {
    id: 'aldermere.lamplighter',
    title: 'Lamplighter',
    placeId: 'market.square',
    wagePerHour: 7,
    shifts: [{ days: MON_SAT, from: hm(18), to: hm(21) }],
    hiring: 0.4,
    posts: 1,
    description:
      'There is one, for the whole ward: a ladder, a can of oil and every street lamp lit by nine. Old Tam’s knees are done with the ladder, and the council is looking.',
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
    label: 'Provisions',
    price: 8,
    tags: ['groceries', 'sold:groceries'],
    description: 'Roots, flour, a bit of bacon: one proper supper.',
  },
  food('brown-loaf', 'Brown loaf', 2, 5, 18, ['food', 'snack', 'sold:groceries'], 'Still warm if you are early.'),
  food('hard-cheese', 'Wedge of hard cheese', 3, 5, 16, ['food', 'snack', 'sold:groceries']),
  food('honey-cake', 'Honey cake', 3, 5, 12, ['food', 'snack', 'pastry', 'sold:groceries']),
  food('apple', 'Apple', 1, 5, 7, ['food', 'snack', 'sold:groceries']),
  {
    id: 'brown-ale',
    label: 'Mug of brown ale',
    price: 2,
    tags: ['served', 'sold:bar'],
    minutes: 30,
    effects: { stats: { 'need.fun': 10, 'need.social': 4 } },
  },
  {
    id: 'spiced-cider',
    label: 'Hot spiced cider',
    price: 3,
    tags: ['served', 'sold:bar'],
    minutes: 25,
    effects: { stats: { 'need.fun': 8, 'need.energy': 4 } },
  },
  food('pottage', 'Bowl of pottage', 4, 20, 40, ['served', 'sold:bar']),
  food('goose-pie', 'Slice of goose pie', 7, 30, 58, ['served', 'sold:bar']),
  {
    id: 'iron-knife',
    label: 'Belt knife',
    price: 14,
    tags: ['tool', 'sold:smith'],
    description: 'Plain, sharp and properly balanced. Osric does not do any other kind.',
  },
  {
    id: 'horseshoe',
    label: 'Lucky horseshoe',
    price: 5,
    tags: ['keepsake', 'sold:smith'],
    description: 'Hang it points up, or the luck runs out. Osric is quite serious about this.',
  },
  {
    id: 'tinderbox',
    label: 'Tinderbox',
    price: 6,
    tags: ['tool', 'tool:flame', 'sold:smith'],
    description: 'Flint, steel and dry moss in a little iron box.',
  },
];

export const SERVED_TEXT: Record<string, string[]> = {
  'brown-ale': [
    'Dark, bready and gone sooner than you meant.',
    'The mug is chipped in the same place as last time. You turn it round.',
    'You nurse the ale and listen to three conversations at once.',
    'It tastes of smoke and barley. So does everything in here.',
    'Wenna sets it down without spilling a drop. You cannot promise the same.',
  ],
  'spiced-cider': [
    'Apples, clove and steam. Your hands thaw first.',
    'Somebody has been generous with the ginger.',
    'You breathe it in before you drink it. That is half the good of it.',
    'Hot, sharp and sweet, in that order.',
    'The cider goes down like a small bright fire.',
  ],
  pottage: [
    'Peas, barley and something that might be rabbit. You do not ask.',
    'Thick enough to hold up the spoon. That is how you know it is right.',
    'You mop the bowl with the heel of the loaf.',
    'It has been on that fire since Tuesday, and is better for it.',
    'Plain, hot and plenty of it.',
  ],
  'goose-pie': [
    'Crust like a castle wall, and well worth the siege.',
    'Rich, peppery and dripping down your wrist.',
    'The goose on the sign looks away tactfully.',
    'You had meant to save half. You had meant to.',
    'Wenna watches the first bite. She always watches the first bite.',
  ],
};

export interface Resident {
  id: string;
  name: string;
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  traits: string[];
  home: string;
  bio: string;
  routine: RoutineBlock[];
  facts: string[];
  secrets?: string[];
  money: { income: number; rent: number; savings: number };
  sleep?: { from: number; to: number };
  /** What they wear, out of the world's wardrobe. */
  wears?: string;
}

const block = (days: number[], from: number, to: number, at: string, doing: string, busy = false): RoutineBlock => ({
  days,
  from,
  to,
  at,
  doing,
  busy,
});
const early = { from: hm(21), to: hm(5) };

export const RESIDENTS: Resident[] = [
  {
    id: 'wenna',
    name: 'Wenna Goss',
    wears: 'apron-gown',
    descriptor: 'a broad-shouldered woman with her sleeves rolled up',
    pronouns: 'she',
    age: 44,
    traits: ['outgoing', 'nosy'],
    home: 'market-ward.homes',
    bio: 'Keeps the Gilded Goose, and most of the town’s secrets.',
    money: { income: 420, rent: 0, savings: 3100 },
    routine: [
      block([0], hm(7, 30), hm(9), 'market.square', 'haggling over geese'),
      block(WEEK, hm(9, 45), hm(22), 'market.goose', 'running the taproom', true),
    ],
    facts: ['she won the Goose in a card game and has not played since', 'she knows who owes what to whom, back to her grandmother’s day'],
    secrets: ['the card game was not entirely honest, and she was not the one cheating'],
  },
  {
    id: 'osric',
    name: 'Osric Hale',
    wears: 'smith',
    descriptor: 'a soft-spoken man with burn-scarred forearms',
    pronouns: 'he',
    age: 38,
    traits: ['shy', 'hardworking'],
    home: 'market-ward.homes',
    bio: 'The town smith. Gentle with everything that isn’t iron.',
    money: { income: 460, rent: 0, savings: 1900 },
    sleep: early,
    routine: [
      block(MON_SAT, hm(6), hm(17, 30), 'market.smithy', 'at the forge', true),
      block([2, 5], hm(18), hm(20, 30), 'market.goose', 'in the corner by the fire'),
      block([6], hm(9), hm(11), 'withybrook.green', 'whittling on the bench'),
    ],
    facts: ['he carves small wooden birds and gives them away', 'he learned the trade from his mother, who was stronger'],
    secrets: ['he has been asked to make swords for the castle and does not want to'],
  },
  {
    id: 'tibalt',
    name: 'Tibalt Rusk',
    wears: 'baker',
    descriptor: 'a round man dusted white to the eyebrows',
    pronouns: 'he',
    age: 51,
    traits: ['friendly', 'easygoing'],
    home: 'withybrook.homes',
    bio: 'Miller and baker at Withybrook.',
    money: { income: 390, rent: 0, savings: 2400 },
    sleep: { from: hm(20), to: hm(4) },
    routine: [
      block(MON_SAT, hm(5), hm(17), 'withybrook.mill', 'minding the stones and the ovens', true),
      block([6], hm(10), hm(12), 'market.chapel', 'singing, a little flat'),
      block([6], hm(13), hm(16), 'market.goose', 'having his one long dinner'),
    ],
    facts: ['he talks to the mill as if it were an old horse', 'he can tell the weather by how the flour falls'],
  },
  {
    id: 'hazel',
    name: 'Hazel Thornley',
    wears: 'gown',
    descriptor: 'an old woman with green-stained fingers and very bright eyes',
    pronouns: 'she',
    age: 67,
    traits: ['bookish', 'warm'],
    home: 'withybrook.healer',
    bio: 'The healer. Some say more than that, but only after dark.',
    money: { income: 240, rent: 0, savings: 800 },
    routine: [
      block(WEEK, hm(5, 30), hm(6, 45), 'withybrook.green', 'gathering what grows in the dew'),
      block(WEEK, hm(7), hm(17), 'withybrook.healer', 'grinding something fragrant', true),
      block([0, 3], hm(17, 30), hm(19), 'market.scriptorium', 'arguing with a herbal'),
    ],
    facts: ['she has delivered half the people in this valley', 'she never picks yarrow without asking it first'],
    secrets: ['when she hums in the hill caves, the glow-worms brighten, and she does not know why'],
  },
  {
    id: 'maud',
    name: 'Maud Ackerley',
    wears: 'shepherd',
    descriptor: 'a weathered woman with a crook over her shoulder',
    pronouns: 'she',
    age: 47,
    traits: ['ambitious', 'grumpy'],
    home: 'withybrook.homes',
    bio: 'Works the best land in Withybrook. You rent your cottage from her.',
    money: { income: 520, rent: 0, savings: 5200 },
    sleep: early,
    routine: [
      block(MON_SAT, hm(5, 30), hm(16), 'withybrook.farm', 'working the strips', true),
      block([5], hm(17), hm(20), 'market.goose', 'settling the week’s accounts'),
      block([6], hm(10), hm(12), 'market.chapel', 'sitting at the back'),
    ],
    facts: ['she can count a flock at a glance and is never wrong', 'she owns four cottages, including yours'],
  },
  {
    id: 'edda',
    name: 'Edda Voss',
    wears: 'guard',
    descriptor: 'a tall woman in a worn guard’s coat',
    pronouns: 'she',
    age: 35,
    traits: ['sporty', 'ambitious'],
    home: 'castle-hill.homes',
    bio: 'Captain of the castle guard.',
    money: { income: 610, rent: 0, savings: 2700 },
    routine: [
      block(WORKDAYS, hm(6, 30), hm(12), 'castle.yard', 'drilling the guard', true),
      block(WORKDAYS, hm(13), hm(18), 'castle.hall', 'keeping an eye on the door', true),
      block([4, 5], hm(19), hm(22), 'market.goose', 'off duty, in theory'),
      block([6], hm(14), hm(17), 'castle.stables', 'brushing down her mare'),
    ],
    facts: ['she walked here from the coast at sixteen with one boot', 'she has never lost a wrestling match and never brings it up'],
  },
  {
    id: 'anselm',
    name: 'Brother Anselm',
    wears: 'habit',
    descriptor: 'a stooped man in a patched grey habit',
    pronouns: 'he',
    age: 58,
    traits: ['warm', 'nosy'],
    home: 'market.chapel',
    bio: 'Keeps the chapel, the bell and the bees.',
    money: { income: 120, rent: 0, savings: 90 },
    sleep: early,
    routine: [
      block(WEEK, hm(5), hm(11), 'market.chapel', 'sweeping, slowly', true),
      block(MON_SAT, hm(12), hm(14), 'market.square', 'accepting other people’s cheese'),
      block(WEEK, hm(15), hm(20), 'market.chapel', 'minding the candles', true),
    ],
    facts: ['he was a soldier once and will not say whose', 'the bell is flat because he dropped it'],
  },
  {
    id: 'piers',
    name: 'Piers Lorimer',
    wears: 'surcoat',
    descriptor: 'a slight person with ink on their chin',
    pronouns: 'they',
    age: 26,
    traits: ['shy', 'creative'],
    home: 'market-ward.homes',
    bio: 'Scribe at the Scriptorium. Writes everyone’s letters but their own.',
    money: { income: 280, rent: 60, savings: 240 },
    routine: [
      block(MON_SAT, hm(8), hm(17, 30), 'market.scriptorium', 'copying a very dull psalter', true),
      block([1, 4], hm(19), hm(21, 30), 'market.goose', 'watching people and pretending not to'),
      block([6], hm(13), hm(16), 'withybrook.green', 'drawing the oak again'),
    ],
    facts: ['they draw snails in the margins when nobody is looking', 'they know what is in every love letter sent this year'],
  },
  {
    id: 'rowan',
    name: 'Rowan Tuck',
    wears: 'farmhand',
    descriptor: 'a young groom with straw in their hair',
    pronouns: 'they',
    age: 23,
    traits: ['friendly', 'sporty'],
    home: 'castle-hill.homes',
    bio: 'Groom at the castle stables.',
    money: { income: 250, rent: 40, savings: 160 },
    sleep: early,
    routine: [
      block(WEEK, hm(5), hm(12), 'castle.stables', 'mucking out', true),
      block([0, 2, 4], hm(14), hm(16), 'castle.yard', 'losing to the straw man'),
      block([3, 5], hm(18), hm(21), 'market.goose', 'telling a story about a horse'),
    ],
    facts: ['they can whistle a horse in from the far field', 'they want to see the sea'],
  },
];

/** Not neighbours, exactly: they keep to the spinney, and only come into it where people can be robbed or fought. */
export const STRANGERS: (Resident & { spells?: string[]; magic?: number })[] = [
  {
    id: 'corbin',
    name: 'Corbin Ashby',
    wears: 'wayfarer',
    descriptor: 'a lean man with a scar through one eyebrow and a sword too good for his boots',
    pronouns: 'he',
    age: 36,
    traits: ['easygoing'],
    home: 'withybrook.homes',
    bio: 'Was a soldier until the pay stopped. Lives off the road now, and calls it a toll.',
    money: { income: 0, rent: 0, savings: 40 },
    routine: [block(WEEK, hm(8), hm(22), 'withybrook.spinney', 'watching the road')],
    facts: ['he fought for three lords and was paid by one', 'he never robs anyone with children along'],
  },
  {
    id: 'nettie',
    name: 'Nettie Crake',
    wears: 'shepherd',
    descriptor: 'a broad woman in a patched cloak, stirring something that isn’t soup',
    pronouns: 'she',
    age: 44,
    traits: ['bookish'],
    home: 'withybrook.homes',
    bio: 'Knows a few words better left alone. The spinney was her mother’s, she says, and so is the toll.',
    money: { income: 0, rent: 0, savings: 60 },
    routine: [block(WEEK, hm(7), hm(23), 'withybrook.spinney', 'minding the fire')],
    facts: ['she and Hazel learned from the same old woman, and do not speak', 'she is owed for a cow'],
    spells: ['gust', 'weaken', 'second-wind'],
    magic: 34,
  },
  {
    id: 'sib',
    name: 'Sib Marrow',
    wears: 'hooded-tunic',
    descriptor: 'someone thin in a green hood, who is always further away than you thought',
    pronouns: 'they',
    age: 28,
    traits: ['shy'],
    home: 'withybrook.homes',
    bio: 'Took one deer too many from the wrong lord’s wood. Keeps watch for the other two, from a distance.',
    money: { income: 0, rent: 0, savings: 20 },
    routine: [block(WEEK, hm(8), hm(21), 'withybrook.spinney', 'keeping an eye on the path')],
    facts: ['they have never missed a hare', 'they would rather be a fletcher'],
  },
];

/** [a, b, familiarity, affection, tension]: who already knows whom. */
export const TIES: [string, string, number, number, number][] = [
  ['wenna', 'osric', 65, 60, 0],
  ['wenna', 'maud', 60, 35, 20],
  ['wenna', 'edda', 55, 50, 5],
  ['osric', 'piers', 40, 45, 0],
  ['osric', 'edda', 45, 35, 15],
  ['tibalt', 'maud', 75, 55, 10],
  ['tibalt', 'hazel', 70, 60, 0],
  ['hazel', 'anselm', 65, 55, 10],
  ['hazel', 'piers', 45, 50, 0],
  ['edda', 'rowan', 60, 50, 0],
  ['anselm', 'wenna', 60, 45, 5],
];
export const COUPLES: [string, string, number][] = [];

export const WANTS: WantDef[] = [
  {
    id: 'rowan.letters',
    who: 'rowan',
    text: 'learn to read well enough to manage a map',
    how: { kind: 'ask', label: 'Spend an hour teaching {name} letters', minutes: 60, times: 3, needs: { familiarity: 20 } },
    life: { fact: 'Rowan Tuck can read a map now; {player} taught them their letters.' },
  },
  {
    id: 'piers.friend',
    who: 'piers',
    text: 'have one letter to write that is their own',
    how: { kind: 'friend' },
    life: {
      add: [block([6], hm(17), hm(20), 'market.goose', 'reading a letter of their own, twice')],
      fact: 'Piers Lorimer finally had a letter of their own to write.',
    },
  },
];

const table = (turn: string, answer: string, explain: string) => ({ 'table.turn': [turn], 'table.answer': [answer], 'table.explain': [explain] });

export const VOICES: VoiceSheet[] = [
  {
    id: 'wenna',
    style: 'Loud, warm and quick; calls everyone "my duck" and finishes other people’s stories for them.',
    likes: ['a full taproom', 'news with names in it', 'people who settle up'],
    dislikes: ['card games', 'long goodbyes at closing time'],
    topics: ['who was in last night', 'the price of barley', 'the goose over the fire'],
    opinions: {
      osric: 'too gentle for his own good, bless him',
      maud: 'tight as a drum, but her barley is honest',
      anselm: 'drinks for free and thinks you have not noticed',
    },
    samples: ['Sit down, my duck, you look like a wet hen.', 'I never gossip. I just remember things out loud.'],
    lines: table('Oh, sharp. {Fact}. I like you.', '{Fact}. Seen it done before, my duck.', '{Fact}. Watch my hands, there now.'),
  },
  {
    id: 'osric',
    style: 'Quiet and careful; long pauses, plain words, sometimes a very dry joke.',
    likes: ['a clean weld', 'small birds', 'rain on the smithy roof'],
    dislikes: ['shouting', 'swords'],
    topics: ['the job on the anvil', 'the birds in the eaves', 'his mother’s hammer'],
    opinions: { edda: 'a fine captain who wants things you would rather not make', piers: 'easy to sit beside without talking' },
    samples: ['It’ll hold. I’d not have handed it to you otherwise.', 'Iron’s patient. People forget that.'],
    lines: table('Hm. {Fact}. That’s neat work.', '{Fact}. Took me a while.', '{Fact}. Here. Slowly.'),
  },
  {
    id: 'tibalt',
    style: 'Cheerful and rambling; everything comes back to bread sooner or later.',
    likes: ['a steady west wind', 'singing', 'the first loaf out'],
    dislikes: ['still days', 'mice, professionally'],
    topics: ['the wind', 'the mill’s moods', 'how the rye is coming on'],
    opinions: { maud: 'a hard bargainer with a soft spot for lambs', hazel: 'she cured your cough and you ask no questions' },
    samples: ['She’s sulking today. The mill, I mean. Not the wife; I haven’t a wife.', 'You can’t hurry a loaf. Nor a miller.'],
    lines: table('Ha! {Fact}. Well risen, that.', '{Fact}. Felt it in the flour.', '{Fact}. It’s like kneading, see.'),
  },
  {
    id: 'hazel',
    style: 'Dry, kind and direct; answers the question you should have asked.',
    likes: ['yarrow after rain', 'an argument with a book', 'being asked properly'],
    dislikes: ['the word witch', 'people who wait until it is bad'],
    topics: ['what is flowering', 'the caves in the hills', 'who is not sleeping'],
    opinions: { anselm: 'a good man who thinks he is keeping an eye on you', tibalt: 'would live longer if he sat down less and chewed more' },
    samples: ['Drink that. No, all of it. Then complain.', 'There’s nothing strange about it. It’s only that nobody else looked.'],
    lines: table('Well now. {Fact}. You were paying attention.', '{Fact}. It wanted to be found.', '{Fact}. Look again, and don’t look hard.'),
  },
  {
    id: 'maud',
    style: 'Blunt, dry and practical; measures everything in work and weather.',
    likes: ['straight furrows', 'rent on the day', 'lambs, privately'],
    dislikes: ['excuses', 'poetry about farming'],
    topics: ['the barley', 'the state of the lane', 'whether you are keeping the thatch sound'],
    opinions: { wenna: 'waters nothing but the truth', tibalt: 'talks all day and still gets the flour done, somehow' },
    samples: ['Roof sound? Good. Rent’s on Monday.', 'Rain by supper. Don’t argue, look at the sheep.'],
    lines: table('Hah. {Fact}. Fair enough.', '{Fact}. Counted it.', '{Fact}. Same as a hedge: start at the bottom.'),
  },
  {
    id: 'edda',
    style: 'Clipped and wry; gives orders by habit and apologises for it afterwards.',
    likes: ['a clean drill', 'her mare', 'honest answers'],
    dislikes: ['excuses from recruits', 'ceremony'],
    topics: ['the guard', 'the road to the coast', 'who has been climbing the wall again'],
    opinions: {
      osric: 'the best smith for leagues, and he will not make you a sword',
      rowan: 'good with horses, hopeless with a staff, never gives up',
    },
    samples: ['Feet apart. Sorry. Habit. Sit how you like.', 'Quiet night’s the best kind. I’ve had the other kind.'],
    lines: table('Good. {Fact}. Again.', '{Fact}. Saw your shoulder move.', '{Fact}. Think two steps on.'),
  },
  {
    id: 'anselm',
    style: 'Gentle and meandering; a joke hidden in every blessing.',
    likes: ['bees', 'other people’s cheese', 'a full bench on a wet morning'],
    dislikes: ['the bell being mentioned', 'war stories'],
    topics: ['the bees', 'who has not been lately', 'the window and who paid for it'],
    opinions: { hazel: 'wiser than most bishops, which you would never write down', wenna: 'a saint in an apron, with a saint’s temper' },
    samples: ['Bless you. Is that cheese?', 'The bell is not flat. It is humble.'],
    lines: table('Ah. {Fact}. Providence, or practice.', '{Fact}. The bees do much the same.', '{Fact}. Patience, and then a little cunning.'),
  },
  {
    id: 'piers',
    style: 'Hesitant and exact; corrects their own words halfway through and then says something lovely.',
    likes: ['good vellum', 'snails', 'the hour before anyone is up'],
    dislikes: ['blots', 'being read over the shoulder'],
    topics: ['the book they are copying', 'the oak on the green', 'letters, never whose'],
    opinions: { osric: 'gave you a wooden wren, and you have not said what it meant', hazel: 'the only one who argues with the books out loud' },
    samples: ['It’s a psalter. It’s... no, it’s very dull. The snails help.', 'I know how to say anything, as long as it’s for someone else.'],
    lines: table('Oh. {Fact}. That’s, that’s rather fine.', '{Fact}. I think. Yes.', '{Fact}. It’s clearer if you draw it.'),
  },
  {
    id: 'rowan',
    style: 'Bright, breathless and full of horses; every story starts in the middle.',
    likes: ['horses, all of them', 'races', 'anyone who has seen the sea'],
    dislikes: ['early frost', 'being told to stand still'],
    topics: ['the captain’s mare', 'the sea, which they have never seen', 'a horse, a gate and a pie'],
    opinions: { edda: 'you would follow her anywhere, preferably on a horse', wenna: 'lets you eat the burnt pies' },
    samples: ['So the gate’s open, right, and she looks at me.', 'Is it true you can’t see the other side? Of the sea?'],
    lines: table('Whoa! {Fact}. Do it again!', '{Fact}. Lucky, that.', '{Fact}. You sort of lean with it.'),
  },
];

/** Who else lives here. */
export const ANIMALS: AnimalSeed[] = [
  { id: 'aldermere.burr', kind: 'dog', name: 'Burr', coat: 'collie', home: 'withybrook.farm', owner: 'maud', withOwner: true },
  { id: 'aldermere.damson', kind: 'cow', name: 'Damson', coat: 'red', home: 'withybrook.farm', owner: 'maud' },
  { id: 'aldermere.buttercup', kind: 'cow', name: 'Buttercup', coat: 'pied', home: 'withybrook.farm', owner: 'maud' },
  ...(
    [
      ['nettle', 'Nettle', 'white'],
      ['dumpling', 'Dumpling', 'white'],
      ['burdock', 'Burdock', 'blackface'],
      ['teasel', 'Teasel', 'white'],
      ['oatcake', 'Oatcake', 'brown'],
    ] as const
  ).map(([id, name, coat]) => ({ id: `aldermere.${id}`, kind: 'sheep', name, coat, home: 'withybrook.farm', owner: 'maud' })),
  ...(
    [
      ['dot', 'Dot', 'speckled'],
      ['ginger', 'Ginger', 'red'],
      ['duchess', 'Duchess', 'white'],
      ['mabel', 'Mabel', 'red'],
      ['plum', 'Plum', 'black'],
    ] as const
  ).map(([id, name, coat]) => ({ id: `aldermere.${id}`, kind: 'hen', name, coat, home: 'withybrook.farm', owner: 'maud' })),
  { id: 'aldermere.gull', kind: 'horse', name: 'Gull', coat: 'grey', home: 'castle.stables', owner: 'edda' },
  { id: 'aldermere.hob', kind: 'horse', name: 'Hob', coat: 'bay', home: 'castle.stables', owner: 'rowan' },
  { id: 'aldermere.sorrel', kind: 'horse', name: 'Sorrel', coat: 'chestnut', home: 'castle.stables', owner: 'rowan' },
  // Nobody's dog, for now.
  { id: 'aldermere.tansy', kind: 'dog', name: 'Tansy', coat: 'brown', home: 'withybrook.green' },
];
