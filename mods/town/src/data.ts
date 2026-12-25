// Harrow Bay: a small fishing harbour. Everything here is data the shared mods read through place tags.
import { hm, WORKDAYS, type District, type ItemDef, type Place, type Pronouns, type RoutineBlock } from '@lifesim/engine';
import type { VoiceSheet } from '@lifesim/mod-core-life';
import type { WantDef } from '@lifesim/mod-social';
import type { JobDef } from '@lifesim/mod-work';

export const HOME = 'harbour.cottage';
const daily = (open: number, close: number) => ({ open, close });
const MON_SAT = [0, 1, 2, 3, 4, 5];

export const DISTRICTS: District[] = [
  { id: 'harbour', name: 'The Harbour', x: 0, y: 0, description: 'Boats, nets, gulls and the smell of diesel and salt.' },
  { id: 'hightown', name: 'High Street', x: 0.7, y: 0.5, description: 'One steep street of shops, the surgery and the library.' },
  { id: 'cliffs', name: 'The Cliffs', x: 1.4, y: -0.3, description: 'A path along the cliff top, benches and a lot of wind.' },
];

export const PLACES: Place[] = [
  {
    id: HOME,
    name: 'Your cottage',
    district: 'harbour',
    kind: 'home',
    viewpoint: 'interior' as const,
    tags: ['cottage', 'home', 'bed', 'shower', 'kitchen', 'tv'],
    public: false,
    owner: 'player',
    description: 'Two rooms, low ceilings, a window that looks straight at the boats.',
    ambience: [
      { from: hm(4), to: hm(7), text: 'Engines starting in the harbour. The gulls are already arguing.' },
      { from: hm(22), to: hm(4), text: 'Rigging clinks against masts in the dark.' },
    ],
  },
  {
    id: 'harbour.driftwood',
    name: 'The Driftwood',
    district: 'harbour',
    kind: 'cafe',
    viewpoint: 'interior' as const,
    tags: ['shop:cafe', 'cafe'],
    hours: { open: hm(8), close: hm(17), days: [1, 2, 3, 4, 5, 6] },
    public: true,
    description: 'A café in an old net loft: mismatched mugs, a wood burner, the tide timetable on the wall.',
    ambience: [{ from: hm(8), to: hm(10), text: 'Fishermen back from the morning run, hands round mugs of tea.' }],
  },
  {
    id: 'harbour.anchor',
    name: 'The Anchor',
    district: 'harbour',
    kind: 'pub',
    viewpoint: 'interior' as const,
    tags: ['cash-only', 'shop:bar', 'bar'],
    hours: daily(hm(12), hm(23, 30)),
    public: true,
    description: 'Low beams, a dartboard and a fire. Everyone knows whose stool is whose.',
    ambience: [{ from: hm(20), to: hm(23), text: 'Someone starts a song. Half the pub joins in, badly.' }],
  },
  {
    id: 'harbour.fishmarket',
    name: 'Fish Market',
    district: 'harbour',
    kind: 'market',
    viewpoint: 'interior' as const,
    tags: ['fish-market'],
    hours: { open: hm(5), close: hm(11), days: MON_SAT },
    public: true,
    description: 'A cold hall of ice, crates and shouting, done by eleven.',
  },
  {
    id: 'harbour.boatyard',
    name: 'Hughes Boatyard',
    district: 'harbour',
    kind: 'yard',
    viewpoint: 'exterior' as const,
    tags: ['boatyard'],
    hours: { open: hm(8), close: hm(17), days: WORKDAYS },
    public: true,
    description: 'Hulls up on blocks, the smell of varnish, a radio playing to nobody.',
  },
  {
    id: 'hightown.stores',
    name: "Pryce's Stores",
    district: 'hightown',
    kind: 'shop',
    viewpoint: 'interior' as const,
    tags: ['atm', 'bank', 'shop:groceries', 'shop:pharmacy', 'shop:gear', 'shop:clothes', 'shop:furniture'],
    hours: { open: hm(7), close: hm(19), days: MON_SAT },
    public: true,
    description: 'Groceries, paracetamol, fishing line and opinions, all from one counter.',
  },
  {
    id: 'hightown.library',
    name: 'Harrow Bay Library',
    district: 'hightown',
    kind: 'library',
    viewpoint: 'interior' as const,
    tags: ['library', 'study:skill.computing', 'study:skill.cooking'],
    hours: { open: hm(10), close: hm(18), days: [1, 2, 3, 4, 5] },
    public: true,
    description: 'Two rooms of books, three computers and a very good local history shelf.',
  },
  {
    id: 'hightown.surgery',
    name: 'Harbour Surgery',
    district: 'hightown',
    kind: 'clinic',
    viewpoint: 'interior' as const,
    tags: ['clinic'],
    hours: { open: hm(8, 30), close: hm(17), days: WORKDAYS },
    public: true,
    description: 'A waiting room with a fish tank and very old magazines.',
  },
  {
    id: 'hightown.launderette',
    name: 'Bubbles',
    district: 'hightown',
    kind: 'laundrette',
    viewpoint: 'interior' as const,
    tags: ['laundry'],
    hours: daily(hm(8), hm(20)),
    public: true,
    description: 'Four washers, two dryers, one of them broken since spring.',
  },
  {
    id: 'harbour.dojo',
    name: 'Harbourside Gym & Dojo',
    district: 'harbour',
    kind: 'dojo',
    viewpoint: 'interior' as const,
    tags: ['dojo', 'gym', 'martial-arts', 'shower', 'public-shower'],
    hours: daily(hm(7), hm(21)),
    public: true,
    description: 'A converted brick boat-loft with weights, tatami mats, heavy bags, and sea air through the tall windows.',
  },
  {
    id: 'cliffs.path',
    name: 'Cliff path',
    district: 'cliffs',
    kind: 'park',
    viewpoint: 'exterior' as const,
    tags: ['park', 'outdoors'],
    public: true,
    description: 'Gorse, wind and a view all the way to the lighthouse.',
    ambience: [{ from: hm(6), to: hm(9), text: 'Mist lifts off the sea below.' }],
  },
  {
    id: 'harbour.quay',
    name: 'Harbour quay',
    district: 'harbour',
    kind: 'quay',
    viewpoint: 'exterior',
    tags: ['quay', 'outdoors', 'swimming', 'boats', 'vehicles:boats'],
    public: true,
    description: 'Fishing boats knock gently against the quay. Coiled ropes dry on the stone.',
  },
  {
    id: 'cliffs.airfield',
    name: 'Harrow Airstrip',
    district: 'cliffs',
    kind: 'airfield',
    viewpoint: 'interior',
    tags: ['airfield', 'vehicles:aircraft'],
    hours: daily(hm(7), hm(21)),
    public: true,
    description: 'One runway above the cliffs, a clubhouse with sea wind in the gutters, and aircraft to hire by the minute.',
    ambience: [{ from: hm(7), to: hm(21), text: 'The windsock snaps straight, drops, and snaps straight again.' }],
  },
  ...['harbour', 'hightown'].map((d) => ({
    id: `${d}.homes`,
    name: `Homes in ${d}`,
    district: d,
    kind: 'homes',
    viewpoint: 'mixed' as const,
    tags: [],
    public: false,
    hidden: true,
    description: 'Somewhere behind one of these doors.',
  })),
];

export const SKILLS = [
  { id: 'skill.service', label: 'Customer service' },
  { id: 'skill.computing', label: 'Computing' },
  { id: 'skill.seamanship', label: 'Seamanship' },
];

export const JOBS: JobDef[] = [
  {
    id: 'town.cafe-hand',
    title: 'Café hand',
    placeId: 'harbour.driftwood',
    wagePerHour: 11.5,
    shifts: [{ days: [1, 2, 3, 4, 5], from: hm(8), to: hm(14) }],
    skill: 'skill.service',
    hiring: 0.6,
    description: 'Tea for fishermen, scones for walkers, mopping up after both.',
  },
  {
    id: 'town.porter',
    title: 'Fish market porter',
    placeId: 'harbour.fishmarket',
    wagePerHour: 13,
    shifts: [{ days: MON_SAT, from: hm(5), to: hm(10) }],
    skill: 'skill.fitness',
    hiring: 0.65,
    description: 'Crates of ice and fish, before dawn, six days a week. Good money for the hours.',
  },
  {
    id: 'town.yard-hand',
    title: 'Boatyard hand',
    placeId: 'harbour.boatyard',
    wagePerHour: 12,
    shifts: [{ days: WORKDAYS, from: hm(8), to: hm(16) }],
    skill: 'skill.seamanship',
    hiring: 0.5,
    description: 'Sanding, varnishing, fetching. Learn the trade from Gwen, who does not repeat herself.',
  },
];

export const ITEMS: ItemDef[] = [
  { id: 'groceries', label: 'Groceries', price: 12.2, tags: ['groceries', 'sold:groceries'], description: 'Enough for one proper home-cooked meal.' },
  { id: 'oatcakes', label: 'Oatcakes', price: 1.6, tags: ['food', 'snack', 'sold:groceries'], minutes: 5, effects: { stats: { 'need.food': 12 } } },
  { id: 'pasty', label: 'Pasty', price: 3.4, tags: ['food', 'snack', 'sold:groceries'], minutes: 10, effects: { stats: { 'need.food': 30 } } },
  {
    id: 'tea',
    label: 'Pot of tea',
    price: 2.4,
    tags: ['served', 'sold:cafe'],
    minutes: 20,
    effects: { stats: { 'need.energy': 5, 'need.fun': 3 }, condition: { id: 'caffeinated', hours: 2 } },
  },
  {
    id: 'scone',
    label: 'Scone with jam',
    price: 3.1,
    tags: ['pastry', 'served', 'sold:cafe'],
    minutes: 15,
    effects: { stats: { 'need.food': 18, 'need.fun': 3 } },
  },
  {
    id: 'crab-roll',
    label: 'Crab roll',
    price: 6.5,
    tags: ['served', 'sold:cafe'],
    minutes: 20,
    effects: { stats: { 'need.food': 35, 'need.fun': 4 } },
  },
  {
    id: 'pint',
    label: 'Pint of bitter',
    price: 4.4,
    tags: ['served', 'sold:bar'],
    minutes: 40,
    effects: { stats: { 'need.fun': 10, 'need.social': 4 } },
  },
  {
    id: 'fish-and-chips',
    label: 'Fish and chips',
    price: 9.5,
    tags: ['served', 'sold:bar'],
    minutes: 35,
    effects: { stats: { 'need.food': 55, 'need.fun': 5 } },
  },
];

export const SERVED_TEXT: Record<string, string[]> = {
  tea: [
    'A brown pot, a chipped mug, steam on the window. The harbour goes about its business.',
    'Tea strong enough to stand a spoon in. Just right.',
    'A pot for one, and the sea through the window.',
    'Tea, milk, two sugars. The day can wait.',
    'You pour a second cup from the pot and settle in.',
  ],
  scone: [
    'Jam first, then cream. Kai pretends not to watch which way round you do it.',
    'Still warm, with clotted cream piled high.',
    'A fruit scone, crumbly and gone in a minute.',
    'You split the scone and do it your way. Nobody judges. Much.',
    'A cheese scone with butter. A Harrow Bay classic.',
  ],
  'crab-roll': [
    'Crab caught this morning, in a soft roll, eaten looking at the boat it came off.',
    'Sweet crab, lemon, a soft roll. Pure summer.',
    'You eat it in four bites and think about a second one.',
    'Crab, mayonnaise, a sprinkle of pepper. You see why people come here.',
    "The best thing you've eaten all week, probably.",
  ],
  pint: [
    'A pint by the fire while the darts go on behind you.',
    'Bitter, flat and somehow exactly right.',
    'A pint of the local, cloudy and good.',
    'Your pint and the sound of the sea outside.',
    'Cold beer and a warm fire.',
  ],
  'fish-and-chips': [
    'Fish and chips, too much vinegar, wrapped in paper at a corner table.',
    'Crisp batter, soft fish, chips too hot to touch.',
    'You eat them out of the paper, fingers burning.',
    'Salt, vinegar, sea air. Nothing better.',
    "A huge portion. You don't leave a single chip.",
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
}

const block = (days: number[], from: number, to: number, at: string, doing: string, busy = false): RoutineBlock => ({
  days,
  from,
  to,
  at,
  doing,
  busy,
});

export const RESIDENTS: Resident[] = [
  {
    id: 'bryn',
    name: 'Bryn Hughes',
    descriptor: 'a weathered man in oilskins',
    pronouns: 'he',
    age: 52,
    traits: ['grumpy', 'sporty'],
    home: 'harbour.homes',
    bio: 'Fishes from the Morwenna. Married to Gwen.',
    money: { income: 520, rent: 0, savings: 2600 },
    sleep: { from: hm(20, 30), to: hm(3, 30) },
    routine: [
      block(MON_SAT, hm(4), hm(10, 30), 'harbour.fishmarket', 'landing the catch', true),
      block([0, 2, 4], hm(11), hm(13), 'harbour.dojo', 'working the heavy bag and lifting'),
      block([0, 2, 4], hm(17), hm(19, 30), 'harbour.anchor', 'on his stool by the fire'),
      block([6], hm(10), hm(12), 'cliffs.path', 'walking with Gwen'),
    ],
    facts: [
      'his boat, the Morwenna, was his father’s and his grandfather’s',
      'he has never once been seasick, and says so often',
      'he thinks the town is dying and hopes he is wrong',
    ],
    secrets: ['the bank has written twice about the loan on the Morwenna'],
  },
  {
    id: 'gwen',
    name: 'Gwen Hughes',
    descriptor: 'a woman with varnish on her forearms',
    pronouns: 'she',
    age: 49,
    traits: ['ambitious', 'friendly'],
    home: 'harbour.homes',
    bio: 'Runs Hughes Boatyard.',
    money: { income: 480, rent: 0, savings: 1800 },
    routine: [
      block(WORKDAYS, hm(8), hm(16, 30), 'harbour.boatyard', 'working on a hull', true),
      block([4], hm(19), hm(22), 'harbour.anchor', 'playing darts'),
      block([6], hm(10), hm(12), 'cliffs.path', 'walking with Bryn'),
    ],
    facts: ['she took over the boatyard from an old man who had no one else to leave it to', 'she wants to build a boat of her own design one day'],
  },
  {
    id: 'ffion',
    name: 'Ffion Pryce',
    descriptor: 'a sharp-eyed woman in a cardigan',
    pronouns: 'she',
    age: 61,
    traits: ['nosy', 'friendly'],
    home: 'hightown.homes',
    bio: "Runs Pryce's Stores. Your landlady.",
    money: { income: 420, rent: 0, savings: 9000 },
    routine: [
      block(MON_SAT, hm(7), hm(19), 'hightown.stores', 'behind the counter', true),
      block([6], hm(12), hm(15), 'harbour.anchor', 'having Sunday lunch'),
    ],
    facts: [
      'she has run the shop for thirty years',
      'she owns three cottages on the harbour, including yours',
      'she knows everything that happens in Harrow Bay, usually first',
    ],
  },
  {
    id: 'kai',
    name: 'Kai Okafor',
    descriptor: 'a tall man with a tea towel over his shoulder',
    pronouns: 'he',
    age: 31,
    traits: ['outgoing', 'creative'],
    home: 'harbour.homes',
    bio: 'Opened The Driftwood two summers ago.',
    money: { income: 380, rent: 140, savings: 600 },
    routine: [
      block([1, 2, 3, 4, 5, 6], hm(7, 30), hm(17, 15), 'harbour.driftwood', 'running the café', true),
      block([0], hm(8, 30), hm(10, 30), 'harbour.dojo', 'sparring and bag work'),
      block([0], hm(11), hm(14), 'cliffs.path', 'taking photos of the sea'),
      block([1, 3], hm(18), hm(19, 30), 'harbour.dojo', 'training on the mats'),
      block([0, 4], hm(19), hm(22, 30), 'harbour.anchor', 'chatting at the bar'),
    ],
    facts: ['he came for one summer from Manchester and stayed', 'he takes a photo of the sea every day from the same spot'],
  },
  {
    id: 'rosa',
    name: 'Rosa Lind',
    descriptor: 'a woman in running gear and a fleece',
    pronouns: 'she',
    age: 36,
    traits: ['bookish', 'ambitious'],
    home: 'hightown.homes',
    bio: 'The town GP.',
    money: { income: 900, rent: 210, savings: 7000 },
    routine: [
      block(WORKDAYS, hm(8, 15), hm(17, 15), 'hightown.surgery', 'seeing patients', true),
      block([0, 2, 5], hm(6, 30), hm(7, 30), 'cliffs.path', 'running the cliff path'),
      block([1, 3], hm(17, 45), hm(19, 30), 'harbour.dojo', 'stretching and boxing drills'),
      block([5], hm(9), hm(10, 30), 'harbour.dojo', 'leading a morning conditioning class'),
      block([5], hm(11), hm(13), 'hightown.library', 'reading in the local history corner'),
    ],
    facts: ['she is the only doctor for twenty miles', 'she moved here after burning out in a big city hospital'],
  },
  {
    id: 'theo',
    name: 'Theo Marsh',
    descriptor: 'someone with a notebook and a lifeguard whistle',
    pronouns: 'they',
    age: 23,
    traits: ['shy', 'creative'],
    home: 'hightown.homes',
    bio: 'Library assistant. Writes songs.',
    money: { income: 260, rent: 120, savings: 300 },
    routine: [
      block([1, 2, 3, 4, 5], hm(9, 45), hm(18), 'hightown.library', 'shelving books', true),
      block([4, 5], hm(20), hm(23), 'harbour.anchor', 'in the corner with a guitar'),
      block([6], hm(14), hm(17), 'cliffs.path', 'writing on a bench'),
    ],
    facts: ['they grew up here and left for college, then came back', 'they write songs about the sea and never play them for anyone'],
  },
];

/** [a, b, familiarity, affection, tension]: who already knows whom. */
export const TIES: [string, string, number, number, number][] = [
  ['bryn', 'gwen', 90, 75, 15],
  ['ffion', 'bryn', 70, 40, 10],
  ['ffion', 'gwen', 70, 55, 0],
  ['ffion', 'kai', 55, 45, 0],
  ['ffion', 'rosa', 50, 50, 0],
  ['ffion', 'theo', 70, 60, 0],
  ['kai', 'theo', 55, 55, 0],
  ['rosa', 'gwen', 40, 45, 0],
];
export const COUPLES: [string, string, number][] = [['bryn', 'gwen', 50]];

export const WANTS: WantDef[] = [
  {
    id: 'kai.terrace',
    who: 'kai',
    text: 'build a terrace on the harbour side of The Driftwood before summer',
    how: { kind: 'ask', label: 'Spend a Sunday helping {name} build the terrace', minutes: 240, times: 2, needs: { familiarity: 25 } },
    life: { fact: 'The Driftwood has a terrace over the harbour now; {player} helped Kai Okafor build it.' },
  },
  {
    id: 'theo.friend',
    who: 'theo',
    text: 'have one friend in town who isn’t old enough to be their parent',
    how: { kind: 'friend' },
    life: {
      add: [block([6], hm(19), hm(22), 'harbour.anchor', 'playing a song, finally')],
      fact: 'Theo Marsh played one of their songs at The Anchor.',
    },
  },
];

/** How each resident talks (T-1001): style, likes, opinions of the others, topics and lines that sound like them. */
export const VOICES: VoiceSheet[] = [
  {
    id: 'bryn',
    style: 'Few words, slow and blunt; talks about the sea and the weather as if they were old acquaintances.',
    likes: ['a calm sea at four in the morning', 'the stool by the fire at The Anchor', 'Gwen’s stubbornness'],
    dislikes: ['quotas', 'second-home owners', 'being asked about the loan'],
    topics: ['the catch', 'the weather coming in', 'how the town used to be'],
    opinions: {
      gwen: 'your wife, the cleverest person in Harrow Bay; you would never say it in company',
      ffion: 'she knows your business before you do',
      kai: 'the café lad is all right, for a city man',
    },
    samples: ['Wind’s backing west. Be rough by Thursday.', 'Never been seasick. Not once. Forty years.'],
    tableThreads: [
      {
        mentions: ['calm sea', 'four in the morning'],
        followUp: { said: 'What’s it like out that early?', answer: 'Quiet. You can hear the water working its way along the hull.' },
        share: { said: 'I like the quiet, too.', answer: 'Aye. Worth an early start for that.' },
      },
    ],
    lines: {
      'table.turn': ['Aye. {Fact}.'],
      'table.answer': ['{Fact}. Had my eye on it.'],
      'table.explain': ['{Fact}. Aye, that decided it.'],
      'talk.bye.plain': ['"Aye."', '{Name} nods once.', '"Mind the tide."', '"Right, then."', '{Name} turns back to the water.'],
    },
  },
  {
    id: 'gwen',
    style: 'Brisk, cheerful and practical; explains things with both hands and never finishes a sentence about boats without a plan in it.',
    likes: ['the smell of fresh varnish', 'a good drawing of a hull', 'darts on Thursdays'],
    dislikes: ['people who call a boat "it"', 'waiting for parts'],
    topics: ['a boat of a new design, one day', 'the yard', 'Bryn being Bryn'],
    opinions: {
      bryn: 'your husband: stubborn as a tide, and worried about money he thinks you do not know about',
      rosa: 'a good doctor and a good friend; she runs too much',
      ffion: 'a gossip with a heart of gold',
    },
    samples: [
      "Look at that line. Clinker-built, eighty years old, and she's still sweet as anything.",
      'Bryn says it’ll never float. Bryn says that about everything.',
    ],
    lines: {
      'table.turn': ['Right then. {Fact}. Let’s have a look.'],
      'table.answer': ['{Fact}. Here, have a look.'],
      'table.explain': ['{Fact}. Follow the line from my chair.'],
    },
  },
  {
    id: 'ffion',
    style: 'Bright, nosy and motherly; trades news for news, drops to a whisper for the good bits, calls people "bach".',
    likes: ['a full shop on a Saturday', 'knowing first', 'well-kept cottages'],
    dislikes: ['people who pay late', 'the supermarket delivery vans'],
    topics: ['who is doing what in town', 'the shop', 'how the tenant is settling in'],
    opinions: {
      bryn: 'a good man with a bad temper and a loan he thinks is a secret',
      gwen: 'the brains of that marriage',
      kai: 'a lovely boy who brought some life to the harbour',
      rosa: 'too clever to stay, you think, but you hope she will',
      theo: 'you have known them since they were in nappies; they need a friend their age',
    },
    samples: ["Now then, bach. You'll never guess who was in here this morning.", "I'm not one to talk, mind. But."],
    lines: {
      'table.turn': ['Well, well. {Fact}. I’ll remember that.'],
      'table.answer': ['{Fact}. Between you and me, that was enough.'],
      'table.explain': ['{Fact}. I was wondering what you’d do next.'],
      'talk.greet.stranger': [
        '"Now then, bach. You\'re the one in my cottage, aren\'t you?"',
        '"I don\'t think we\'ve met. Well, I know who you are."',
        '{Name} leans on the counter. "New, are you? Tell me everything."',
        '"Hello, love. Settling in all right?"',
        '"I was wondering when you\'d come in."',
      ],
      'talk.greet.known': [
        '"Now then, bach. You\'ll never guess."',
        '"Come here, I\'ve got news."',
        '{Name} beckons you closer. "Did you hear?"',
        '"There you are. I was just talking about you. Nicely!"',
        '"Hello, bach. What can I do you for?"',
      ],
    },
  },
  {
    id: 'kai',
    style: 'Easy, upbeat Manchester talk; turns everything into a plan for the café and laughs at the size of the ideas.',
    likes: ['the sea at first light', 'a busy Saturday', 'photos from the same spot every day'],
    dislikes: ['the winter quiet', 'people who walk past without looking in'],
    topics: ['a terrace over the harbour', 'the daily sea photo', 'coming for a summer and staying'],
    opinions: {
      ffion: 'she adopted you on your first day, whether you liked it or not',
      theo: 'a quiet one with real talent, if they would ever play for anyone',
    },
    samples: [
      'Came for one summer. That was three summers ago. Tea?',
      'Picture it: a terrace, right over the water. Fairy lights. I just need a Sunday and some mates.',
    ],
    lines: {
      'table.turn': ['Oh, that’s good. {Fact}. I want another go already.'],
      'table.answer': ['{Fact}. That’s as far as the plan got.'],
      'table.explain': ['{Fact}. I worked it out twice.'],
    },
  },
  {
    id: 'rosa',
    style: 'Calm and precise, a doctor’s directness; asks one more question than you expect and listens to the answer.',
    likes: ['running the cliff path at dawn', 'the local history corner', 'a day with no emergencies'],
    dislikes: ['being stopped in the shop for medical advice', 'city noise'],
    topics: ['running', 'Harrow Bay’s history', 'how people are actually doing'],
    opinions: {
      gwen: 'your closest friend here; she makes you laugh',
      ffion: 'she knows your patients’ news before you do, which is unsettling',
    },
    samples: ['How are you sleeping? Actually sleeping, I mean.', 'Did you know the harbour wall is older than the church? I read it on Saturday.'],
    lines: {
      'table.turn': ['A moment. {Fact}. Did you see it coming?'],
      'table.answer': ['{Fact}. Look from my chair.'],
      'table.explain': ['{Fact}. I turned it round in my head first.'],
    },
  },
  {
    id: 'theo',
    style: 'Soft-spoken and hesitant; trails off, then says something unexpectedly lovely; hides behind library facts.',
    likes: ['the library when it is empty', 'writing on the cliff bench', 'old sea shanties'],
    dislikes: ['being looked at', 'crowds at The Anchor on Fridays'],
    topics: ['books', 'songs written and never played', 'growing up here'],
    opinions: {
      kai: 'easy to talk to, which almost nobody is',
      ffion: 'she has known you all your life, and still asks too many questions',
    },
    samples: ['Oh. Hi. Sorry, I was... the returns trolley.', "There's a line I can't finish. About the tide. Never mind."],
    lines: {
      'table.turn': ['Oh. {Fact}. That’s rather beautiful, actually.'],
      'table.answer': ['{Fact}. That’s my best guess.'],
      'table.explain': ['{Fact}. Try looking at it from this end.'],
    },
  },
];
