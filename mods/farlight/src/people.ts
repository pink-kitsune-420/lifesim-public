import { hm, type ItemDef, type Pronouns, type RoutineBlock } from '@lifesim/engine';
import type { AnimalSeed } from '@lifesim/mod-animals';
import type { SparringPartner } from '@lifesim/mod-combat';
import type { VoiceSheet } from '@lifesim/mod-core-life';
import type { WantDef } from '@lifesim/mod-social';
import type { JobDef } from '@lifesim/mod-work';
import { SHIP } from './places';

const WEEK = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT = [0, 1, 2, 3, 4, 5];
export interface Resident {
  id: string;
  name: string;
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  home: string;
  traits: string[];
  bio: string;
  routine: RoutineBlock[];
  facts: string[];
  secrets?: string[];
  savings: number;
  stats?: Record<string, number>;
  /** What their body is, where that isn't the usual. */
  look?: Record<string, string>;
}
const block = (days: number[], from: number, to: number, at: string, doing: string, busy = false): RoutineBlock => ({
  days,
  from,
  to,
  at,
  doing,
  busy,
});
const STATION = 'promenade.homes';
const TESSEL = 'tessel.homes';

export const RESIDENTS: Resident[] = [
  {
    id: 'pip',
    name: 'Pip',
    descriptor: 'a white-shelled android in a mail carrier’s cap, with one eye brighter than the other',
    pronouns: 'they',
    age: 31,
    home: SHIP,
    traits: ['curious', 'warm'],
    bio: 'Came with the Marigold. They sorted her post for thirty years, and stayed on when the post stopped.',
    savings: 40,
    stats: { 'skill.fitness': 30 },
    look: { speciesModel: 'synthetic-android' },
    routine: [
      block(WEEK, hm(6), hm(8), SHIP, 'boiling a kettle for the sound of it'),
      block(WEEK, hm(9), hm(17), SHIP, 'going over the ship with a small brush'),
    ],
    facts: ['they can tell you the weight of anything by picking it up', 'they still have one letter that was never delivered'],
    secrets: ['they have read the letter'],
  },
  {
    id: 'odile',
    name: 'Odile Marsh',
    descriptor: 'a broad woman in a harbour coat, with chalk on both cuffs',
    pronouns: 'she',
    age: 52,
    home: STATION,
    traits: ['hardworking', 'loyal'],
    bio: 'Harbourmaster. Has talked nineteen ships down by voice alone, and won’t discuss the twentieth.',
    savings: 260,
    routine: [
      block(MON_SAT, hm(7), hm(16), 'docks.office', 'moving names about on a chalkboard', true),
      block(WEEK, hm(18), hm(20), 'far.perihelion', 'having the one drink'),
    ],
    facts: ['she writes everything in chalk', 'she knits, badly, during storms'],
  },
  {
    id: 'juno',
    name: 'Juno Vale',
    descriptor: 'a lean person with cat’s ears, gold eyes and a bar towel over one shoulder',
    pronouns: 'they',
    age: 29,
    home: STATION,
    traits: ['charming', 'night-owl'],
    bio: 'Runs the Perihelion. Had the ears done at twenty-one, and has never once regretted it.',
    savings: 180,
    look: { speciesModel: 'cat', headMorph: 'cat', tailStyle: 'cat-tabby', surfaceMedium: 'skin', coatColor: 'match-skin' },
    routine: [
      block(WEEK, hm(9), hm(10, 30), 'far.garden', 'lying under their tree'),
      block(WEEK, hm(11), hm(23), 'far.perihelion', 'behind the bar', true),
    ],
    facts: ['they can hear a glass about to fall', 'the lamp over the bar is from a real lighthouse'],
    secrets: ['they send money home every month, to someone who sends it back'],
  },
  {
    id: 'sefa',
    name: 'Dr Sefa Lind',
    descriptor: 'a slight woman in grey scrubs whose left hand is matt black and very precise',
    pronouns: 'she',
    age: 41,
    home: STATION,
    traits: ['bookish', 'hardworking'],
    bio: 'Runs Second Skin. Made her own hand, on the third try. The first two are on the shelf, waving.',
    savings: 420,
    stats: { 'skill.medicine': 80, 'attribute.intelligence': 84 },
    look: { leftArmSlot: 'bionic-matte' },
    routine: [
      block(MON_SAT, hm(9), hm(19), 'far.second-skin', 'with somebody in the chair', true),
      block(WEEK, hm(20), hm(22), 'far.observatory', 'reading with her feet up'),
    ],
    facts: ['she built her own left hand', 'she asks people three times whether they are sure'],
  },
  {
    id: 'brannock',
    name: 'Brannock Hale',
    descriptor: 'a big man in a patched pressure suit worn down to the waist',
    pronouns: 'he',
    age: 58,
    home: STATION,
    traits: ['grumpy', 'loyal'],
    bio: 'Sells the things that keep people breathing. Has a story about each, and it’s always the same story.',
    savings: 310,
    stats: { 'skill.fitness': 45, 'skill.fighting': 40 },
    routine: [
      block(MON_SAT, hm(8), hm(18), 'docks.stores', 'testing seals by sitting on them', true),
      block(WEEK, hm(19), hm(20), 'far.baths', 'in the hottest pool'),
      block([4, 5], hm(20), hm(23), 'far.perihelion', 'singing'),
    ],
    facts: ['he bought the cat bed before he found a cat', 'he can hold his breath for three minutes'],
  },
  {
    id: 'ashka',
    name: 'Ashka of the Ring',
    descriptor: 'a tall wolf-headed woman with silver in her muzzle and a speaking-stone on a cord',
    pronouns: 'she',
    age: 47,
    home: TESSEL,
    traits: ['loyal', 'warm'],
    bio: 'Holds the stone at the Moot House, which means she’s the one who makes other people take turns.',
    savings: 120,
    look: { speciesModel: 'anthro-canine' },
    routine: [
      block(MON_SAT, hm(8), hm(15), 'tessel.moot', 'listening to both sides', true),
      block(WEEK, hm(17), hm(19), 'tessel.low-lamp', 'on the cushion nearest the door'),
      block(WEEK, hm(20), hm(21), 'tessel.pool', 'watching the moons come up'),
    ],
    facts: ['she can smell rain a day off', 'she thinks chairs are rude'],
  },
  {
    id: 'renn',
    name: 'Renn',
    descriptor: 'a brown hare-eared man in a stained apron, never quite standing still',
    pronouns: 'he',
    age: 34,
    home: TESSEL,
    traits: ['warm', 'curious'],
    bio: 'Cooks at the Low Lamp. Wants to taste one of everything there is, and has started on the station.',
    savings: 60,
    look: { speciesModel: 'anthro-lagomorph' },
    routine: [
      block(WEEK, hm(6, 30), hm(18), 'tessel.low-lamp', 'watching nine pots', true),
      block(WEEK, hm(19), hm(20), 'tessel.market', 'arguing about onions'),
    ],
    facts: ['he has eleven sisters', 'he thinks coffee is a practical joke'],
  },
  {
    id: 'quill',
    name: 'Quill',
    descriptor: 'a slender bird-headed person with ink on every fingertip',
    pronouns: 'they',
    age: 27,
    home: TESSEL,
    traits: ['bookish', 'shy'],
    bio: 'Draws maps. Has walked to the edge of every one of them, and then a little further.',
    savings: 75,
    look: { speciesModel: 'anthro-avian' },
    routine: [
      block(MON_SAT, hm(9), hm(17), 'tessel.maps', 'drawing a coast from memory', true),
      block(WEEK, hm(18), hm(20), 'tessel.pool', 'sketching the far bank again'),
    ],
    facts: ['their people gave up flying, and are still discussing whether that was wise', 'they collect the mistakes in other people’s maps'],
    secrets: ['there is a place they left off the map on purpose'],
  },
  {
    id: 'moss',
    name: 'Old Moss',
    descriptor: 'a wide green frog-faced man wrapped in a towel at all hours',
    pronouns: 'he',
    age: 66,
    home: TESSEL,
    traits: ['easygoing', 'warm'],
    bio: 'Keeps the Steam House. Has set half the bones in Tessel, and talked the other half out of breaking.',
    savings: 90,
    stats: { 'skill.medicine': 62 },
    look: { speciesModel: 'anthro-frog' },
    routine: [
      block(WEEK, hm(8), hm(19), 'tessel.steam', 'pouring water on hot stones', true),
      block(WEEK, hm(19, 30), hm(21), 'tessel.low-lamp', 'telling the one about the ferry'),
    ],
    facts: ['he hums when he is working something out', 'he has never been cold, he says, only early'],
  },
];

export const TIES: [string, string, number, number, number][] = [
  ['pip', 'odile', 60, 55, 0],
  ['pip', 'quill', 25, 35, 0],
  ['odile', 'brannock', 75, 60, 15],
  ['odile', 'juno', 55, 45, 5],
  ['juno', 'sefa', 60, 60, 0],
  ['juno', 'brannock', 50, 40, 10],
  ['sefa', 'moss', 35, 45, 10],
  ['ashka', 'renn', 65, 55, 5],
  ['ashka', 'moss', 80, 70, 0],
  ['ashka', 'odile', 40, 25, 20],
  ['renn', 'quill', 55, 50, 0],
  ['renn', 'juno', 30, 45, 0],
  ['quill', 'moss', 50, 55, 0],
];

export const SKILLS = [
  { id: 'skill.service', label: 'Hospitality' },
  { id: 'skill.husbandry', label: 'Husbandry' },
  { id: 'skill.dockwork', label: 'Dock work' },
];

export const JOBS: JobDef[] = [
  {
    id: 'farlight.docks',
    title: 'Dock hand',
    placeId: 'docks.yard',
    wagePerHour: 14,
    shifts: [{ days: MON_SAT, from: hm(8), to: hm(13) }],
    skill: 'skill.dockwork',
    hiring: 0.9,
    description: 'Crates from here to there. Mind the yellow line. Mind it more than that.',
  },
  {
    id: 'farlight.bar',
    title: 'Behind the bar',
    placeId: 'far.perihelion',
    wagePerHour: 13,
    shifts: [{ days: [2, 3, 4, 5], from: hm(17), to: hm(22) }],
    skill: 'skill.service',
    hiring: 0.75,
    description: 'Pour, listen, wipe. Juno will catch anything you drop.',
  },
  {
    id: 'farlight.field',
    title: 'Hand on the Trial Field',
    placeId: 'landing.field',
    wagePerHour: 12,
    shifts: [{ days: MON_SAT, from: hm(7), to: hm(12) }],
    skill: 'skill.husbandry',
    hiring: 0.9,
    description: 'Dig, water, write down what colour it came up.',
  },
  {
    id: 'farlight.lamp',
    title: 'Pot-watcher at the Low Lamp',
    placeId: 'tessel.low-lamp',
    wagePerHour: 11,
    shifts: [{ days: WEEK, from: hm(11), to: hm(16) }],
    skill: 'skill.service',
    hiring: 0.8,
    description: 'Renn watches six. You watch three. Nobody blinks.',
  },
];

const food = (id: string, label: string, price: number, minutes: number, fill: number, tags: string[], description?: string): ItemDef => ({
  id,
  label,
  price,
  tags,
  minutes,
  effects: { stats: { 'need.food': fill, 'need.fun': Math.round(fill / 8) } },
  ...(description ? { description } : {}),
});
export const ITEMS: ItemDef[] = [
  {
    id: 'groceries',
    label: 'Box of groceries',
    price: 14,
    tags: ['groceries', 'sold:groceries'],
    description: 'Noodles, greens, an egg from something.',
  },
  food('deck-noodles', 'Cup of deck noodles', 4, 10, 22, ['food', 'snack', 'sold:groceries'], 'Pull the tab. Stand back.'),
  food('sunmelon', 'Slice of sunmelon', 3, 5, 14, ['food', 'snack', 'sold:groceries'], 'It glows a bit. That’s how you know it’s ripe.'),
  food('dock-pie', 'Dock pie', 9, 25, 46, ['served', 'sold:bar']),
  food('nine-pot-broth', 'Nine-pot broth', 7, 25, 44, ['served', 'sold:cafe']),
  food('moon-bun', 'Moon bun', 3, 10, 18, ['served', 'sold:cafe']),
  {
    id: 'copperleaf-tea',
    label: 'Copperleaf tea',
    price: 3,
    tags: ['served', 'sold:cafe'],
    minutes: 15,
    effects: { stats: { 'need.fun': 6, 'need.energy': 6 } },
  },
  {
    id: 'long-orbit',
    label: 'A Long Orbit',
    price: 8,
    tags: ['served', 'sold:bar'],
    minutes: 30,
    effects: { stats: { 'need.fun': 14, 'need.social': 6 } },
  },
  {
    id: 'late-letter',
    label: 'An undelivered letter',
    price: 0,
    tags: ['keepsake'],
    description: 'To “whoever is keeping the light on”. The stamp is older than you are.',
  },
];
export const SERVED_TEXT: Record<string, string[]> = {
  'dock-pie': [
    'The crust could take a small impact. The inside is worth it.',
    'Gravy, carrot, and something Juno calls “the other carrot”.',
    'You eat it with your elbows in, like everyone at the bar.',
    'Hot all the way through, which on Farlight is a point of pride.',
    'You find a paper star under the last bite. Free pie on Tuesday.',
  ],
  'nine-pot-broth': [
    'A little from each pot, in an order Renn won’t explain.',
    'It starts out as onion and ends up as a long walk in autumn.',
    'You drink it from the bowl. There isn’t a spoon. You asked.',
    'Somebody down the table lifts their bowl at you, so you lift yours.',
    'It’s the seventh pot that does it, you think. Or the eighth.',
  ],
  'moon-bun': [
    'Soft, white and faintly salty, with a dark sweet middle.',
    'You’re meant to eat the edge first. You find this out afterwards.',
    'Two bites, and there’s sugar on your nose.',
    'Still warm. It has a thumbprint in it, on purpose.',
    'The small ones are for the small moon.',
  ],
  'copperleaf-tea': [
    'It tastes the way a warm coin smells, and somehow that’s good.',
    'The leaf opens in the cup like a hand.',
    'You drink it slowly, because everybody else is.',
    'Red, sharp, and then very calm.',
    'The second cup is better, and free.',
  ],
  'long-orbit': [
    'Blue at the top, gold at the bottom, and it takes its time.',
    'Juno spins the glass down the bar, and it stops exactly at your hand.',
    'There’s something in it that isn’t quite fizz.',
    'You feel it come round again about ten minutes later.',
    'It’s a drink for looking out of a window with. So you do.',
  ],
};

export const SPARRING: SparringPartner[] = [
  {
    id: 'brannock',
    skill: 48,
    likes: 'high',
    says: {
      start: '“Low ceiling, no jumping,” says Brannock. “Those are the rules. That’s all the rules.”',
      won: '“Suit’s heavier than I am,” he says, helping you up. “You get used to moving.”',
      lost: 'He lies on the mat and looks at the stars. “Well. That’s where those are.”',
    },
  },
];

export const WANTS: WantDef[] = [
  {
    id: 'pip.letter',
    who: 'pip',
    text: 'deliver the last letter',
    how: {
      kind: 'ask',
      label: 'Go through the old address books with {name}',
      minutes: 60,
      times: 3,
      needs: { familiarity: 15 },
    },
    life: {
      fact: 'Pip’s last letter was for the keeper of the lighthouse whose lamp hangs in the Perihelion. Juno has it framed over the bar. {player} helped to find out.',
    },
  },
  {
    id: 'renn.station',
    who: 'renn',
    text: 'learn to like coffee',
    how: { kind: 'ask', label: 'Teach {name} to make coffee', minutes: 45, times: 2, needs: { familiarity: 12 } },
    life: { fact: 'There’s a tenth pot at the Low Lamp now. Renn makes everybody smell it first.' },
  },
  {
    id: 'quill.friend',
    who: 'quill',
    text: 'show one person the place that isn’t on the map',
    how: { kind: 'friend' },
    life: { fact: 'Quill has told {player} where the place that isn’t on the map is.' },
  },
];

export const ANIMALS: AnimalSeed[] = [{ id: 'farlight.ballast', kind: 'dog', name: 'Ballast', coat: 'golden', home: 'docks.yard', owner: 'odile' }];

const table = (turn: string, answer: string, explain: string) => ({ 'table.turn': [turn], 'table.answer': [answer], 'table.explain': [explain] });
export const VOICES: VoiceSheet[] = [
  {
    id: 'pip',
    style: 'Bright, literal and polite; reports feelings as if reading out a delivery slip.',
    likes: ['kettles', 'correct postage', 'being asked'],
    dislikes: ['being switched off mid-sentence', 'the word “just”'],
    topics: ['the Marigold', 'letters', 'what things weigh'],
    opinions: { odile: 'she always waves; you have logged every wave', quill: 'draws the places you have only read on envelopes' },
    samples: ['Good morning. It is a morning. I have checked.', 'I am eleven per cent worried. It is mostly in the elbows.'],
    lines: table('Received. {Fact}. Thank you.', '{Fact}. I kept a copy.', '{Fact}. First the corner, then the stamp.'),
  },
  {
    id: 'odile',
    style: 'Level, dry and unhurried, like someone talking a ship in. Never raises her voice.',
    likes: ['chalk', 'people who call ahead', 'a clear pad'],
    dislikes: ['surprises', 'being told it’ll be fine'],
    topics: ['who is due', 'the state of pad two', 'knitting'],
    opinions: { brannock: 'he’s right about seals and wrong about everything else', juno: 'pours short when they’re sad' },
    samples: ['You’re late, you’re crooked, and you’re down. Well done.', 'I’ve got you. Keep coming. Keep coming. There.'],
    lines: table('Noted. {Fact}.', '{Fact}. It’s on the board.', '{Fact}. Slowly. It’s all slowly.'),
  },
  {
    id: 'juno',
    style: 'Quick, teasing, soft underneath; answers a question with a drink.',
    likes: ['warm laps', 'gossip', 'people who tip'],
    dislikes: ['vacuum cleaners', 'being petted without asking'],
    topics: ['who came in with whom', 'the lamp', 'their ears'],
    opinions: { sefa: 'gave you the ears you always had', renn: 'sends soup by shuttle, and it’s cold, and you never say' },
    samples: ['Yes, they’re real. No, you may not. All right, once.', 'Sit. You look like a long week.'],
    lines: table('Ooh. {Fact}. Go on.', '{Fact}. I hear things. Obviously.', '{Fact}. Easy. Like so.'),
  },
  {
    id: 'sefa',
    style: 'Gentle, exact, never in a hurry; treats every body as somebody’s home.',
    likes: ['a second opinion', 'good light', 'boiled sweets'],
    dislikes: ['the word “upgrade”', 'people who came because of a dare'],
    topics: ['hands', 'what people change and why', 'moss as a dressing'],
    opinions: { moss: 'he does with steam what you do with six machines', juno: 'your happiest patient' },
    samples: ['It isn’t better or worse. It’s yours. That’s the point.', 'Are you sure? Good. I’ll ask you again after lunch.'],
    lines: table('{Fact}. That’s right.', '{Fact}. I read it twice.', '{Fact}. You try, and I’ll watch.'),
  },
  {
    id: 'brannock',
    style: 'Loud, gloomy and fond of you; expects the worst, and has brought a spare.',
    likes: ['a good seal', 'hot water', 'ballads'],
    dislikes: ['cheap valves', 'optimists'],
    topics: ['how people nearly died', 'cats', 'pressure'],
    opinions: { odile: 'best voice in the dark there is; don’t tell her', juno: 'part cat, still won’t use the bed' },
    samples: ['That’ll hold. That’ll probably hold. Take two.', 'I had a mate who said that. Had.'],
    lines: table('Hmph. {Fact}. Fine.', '{Fact}. Learned that the hard way.', '{Fact}. And then check it. And then check it.'),
  },
  {
    id: 'ashka',
    style: 'Grave, warm and patient; leaves room after what you say, in case there’s more of it.',
    likes: ['the floor', 'being told plainly', 'rain'],
    dislikes: ['chairs', 'people who talk over the stone'],
    topics: ['what Tessel has decided', 'the first ship', 'weather'],
    opinions: { odile: 'she asks before she lands now; it took nine years', renn: 'he feeds us all, and forgets that he’s one of us' },
    samples: ['Say it again, slower. I believe you. I want to believe it properly.', 'You smell of engines and worry. Sit down.'],
    lines: table('Yes. {Fact}. We hold that too.', '{Fact}. My grandmother’s, that one.', '{Fact}. Put your hand here. There.'),
  },
  {
    id: 'renn',
    style: 'Breathless and generous; three subjects at once, all of them food.',
    likes: ['new salt', 'second helpings', 'station pie'],
    dislikes: ['lids', 'coffee, so far'],
    topics: ['his sisters', 'the ninth pot', 'what people eat where you’re from'],
    opinions: { quill: 'forgets to eat; you send a bun', ashka: 'she always finishes the bowl' },
    samples: ['Taste that. No, wait. Now taste it.', 'You put it in a CUP? And then you just leave it alone?'],
    lines: table('Oh! {Fact}! Oh, that’s good.', '{Fact}, my sister says. One of them.', '{Fact}. Stir it. The other way.'),
  },
  {
    id: 'quill',
    style: 'Quiet, precise, sideways; says the interesting part last and very fast.',
    likes: ['blank paper', 'edges', 'being left near a window'],
    dislikes: ['loud boots', '“you are here”'],
    topics: ['coastlines', 'other people’s mistakes', 'whether flying was worth it'],
    opinions: { renn: 'buns arrive; you’ve mapped the crumbs', pip: 'reads you addresses, and you draw them' },
    samples: ['That map is wrong. I love it. Look how sure they were.', 'It goes on. Past the edge. It just… goes on.'],
    lines: table('Mm. {Fact}. I’ll note it.', '{Fact}. It was in the margin.', '{Fact}. Don’t lift the pen.'),
  },
  {
    id: 'moss',
    style: 'Slow, damp and comfortable; every story takes the long way round.',
    likes: ['steam', 'company', 'a good long illness with a happy end'],
    dislikes: ['draughts', 'hurry'],
    topics: ['the ferry', 'which leaf for what', 'knees'],
    opinions: { sefa: 'clever hands, both of them', ashka: 'you set her arm when she was six, and she bit you' },
    samples: ['In you get. We’ll talk about it when you’re warm.', 'Now this was before the ferry had a bottom.'],
    lines: table('Mmm. {Fact}. So it is.', '{Fact}. There was a song about it.', '{Fact}. No rush. There. No rush.'),
  },
];
