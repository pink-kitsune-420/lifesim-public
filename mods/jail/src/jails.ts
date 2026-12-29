// Where people are held, and what is done instead when it is a small thing. Setting-free: a setting says how it is done
// there in the `jails` registry, and any world without a word of its own gets what suits its age.
import type { Game, Id, Place, RoomDef } from '@lifesim/engine';
import { inferWorldEraFamily, type WorldEraFamily } from '@lifesim/mod-core-life';

/**
 * How somebody answers for something. `cell`: behind a lock. `stocks`: out in the open, for everyone to see. `stay`: kept
 * to their own home. `work`: free to go, with hours of work owed.
 */
export type SentenceKind = 'cell' | 'stocks' | 'stay' | 'work';
export interface Sentence {
  as: SentenceKind;
  /** On the button, before the time: "The stocks". */
  offer: string;
  /** "a cell under the gatehouse", "the stocks": how it is spoken of afterwards. */
  holds: string;
  /** What people hear on the way there. */
  taken: string;
  /** What is said when it is over. */
  over: string;
  /** The room, for a cell. */
  room?: string;
  /** For work: what there is to do, as on a button: "Rake the beds". */
  task?: string;
}

export interface JailDef {
  id: Id;
  /** Used where no setting has a word of its own, in worlds of these ages. */
  ages?: readonly WorldEraFamily[];
  /** Whether this is how it is done in this world. */
  heard?(game: Game): boolean;
  /** Where it is: a place there is anyway, or one to put up. */
  at?: Id;
  place?: Omit<Place, 'district' | 'public'> & { district?: Id };
  /** Where they are heard, if that is a building of its own: they are taken there for it, and back. */
  courthouse?: Omit<Place, 'district' | 'public'> & { district?: Id };
  /** The room where visitors sit across a table from them. Without one, they stand at the bars. */
  visits?: string;
  /** For something small: up to this many hours. */
  small?: Sentence & { upTo: number };
  long: Sentence;
  /** Who comes for people, if not "two officers": "two constables". */
  comes?: string;
  /** Whoever has the keys. Without one, it is somebody of the place who sees to it in turn. */
  keeper?: { role: string; looks: string; main: string; trim: string; doing: string };
  /** What is brought in the morning, at noon and in the evening. */
  meals: readonly [string, string, string];
  /** Where your things go meanwhile: "a chest with your name chalked on it". */
  kept: string;
  /** What there is to see out of the window. */
  view: readonly string[];
  /** How many cells there are in its rooms, where it isn't one for small things and two for the rest. */
  cells?: Readonly<Record<string, number>>;
  /** What it is like in the yard, where the building has one: an hour of it a day. */
  yard?: readonly string[];
  /** Who hears people and where, what there is to do that counts, and what gives if you work at it long enough. */
  court?: Court;
}
export interface Court {
  /** "the judge", "the elders". */
  who: string;
  /** The room they are heard in. */
  room: string;
  /** On a button: "Scrub the corridor". */
  chore: string;
  /** "the lower hinge". */
  weak: string;
  /** Whoever decides, as somebody you can see. Without one it is those who are there anyway. */
  judge?: { role: string; looks: string; main: string; trim: string };
}
const COURT: Court = { who: 'the judge', room: 'courtroom', chore: 'Scrub the corridor', weak: 'the lower hinge' };
/** The rooms with cells in them, the one for long sentences first, and how many there are in each. */
export function cellsHere(j: JailDef): { room: string; n: number }[] {
  const [long, small] = [j.long, j.small].map((s) => (s?.as === 'cell' ? s.room : undefined));
  const others = [small, ...(j.place?.rooms ?? []).filter((r) => r.kind === 'dungeon').map((r) => r.id)];
  return [...new Set([long, ...others])].flatMap((r) => (r ? [{ room: r, n: j.cells?.[r] ?? (r === long ? 2 : 1) }] : []));
}
export const courtOf = (game: Game): Court => jailOf(game).court ?? COURT;

export const room = (id: string, kind: string, name: string, description: string, tags: string[], level = 0): RoomDef => ({
  id,
  kind,
  name,
  description,
  tags,
  ...(level ? { level } : {}),
});

/** A courtroom with two cells beside it: the same rooms as the building that goes up for it. */
export const courthouseRooms = (court: string, cellA: string, cellB: string): RoomDef[] => [
  room('courtroom', 'hall', 'Courtroom', court, ['court', 'hall', 'social']),
  room('cell-a', 'dungeon', 'First cell', cellA, ['cells']),
  room('cell-b', 'dungeon', 'Second cell', cellB, ['cells']),
];
export const courthouse = (id: Id, name: string, description: string, rooms: RoomDef[]): JailDef['place'] => ({
  id,
  name,
  kind: 'courthouse',
  viewpoint: 'interior',
  tags: ['court', 'civic', 'jail'],
  description,
  hours: { open: 8 * 60, close: 18 * 60, days: [0, 1, 2, 3, 4] },
  rooms,
});

export const JAILS: readonly JailDef[] = [
  {
    id: 'jail.modern',
    ages: ['modern'],
    place: courthouse(
      'jail.courthouse',
      'Courthouse and cells',
      'Stone steps, a flag, and a corridor round the side that nobody takes on purpose.',
      courthouseRooms(
        'A high desk, two tables that face it, and rows of benches worn shiny by people waiting.',
        'A bunk bolted to the wall, a steel toilet and a door that is mostly bars.',
        'The bunk has initials scratched into it, from every year since they painted it.',
      ),
    ),
    small: {
      as: 'cell',
      upTo: 12,
      room: 'cell-a',
      offer: 'A cell at the courthouse',
      holds: 'a cell at the courthouse',
      taken: 'They write down your name, twice, and lock the door as if they had done it a thousand times.',
      over: '“That’s your time,” somebody says, and the door slides open.',
    },
    long: {
      as: 'cell',
      room: 'cell-b',
      offer: 'The cells',
      holds: 'the cells behind the courthouse',
      taken: 'A blanket, a pillow, a plastic cup. The door shuts, and the sound of it takes a while to stop.',
      over: 'Somebody says your name and a number, and holds the door for you.',
    },
    keeper: { role: 'Custody officer', looks: 'an officer with a ring of keys and reading glasses', main: '#1e3a8a', trim: '#cbd5e1', doing: 'looking after the cells' }, // prettier-ignore
    court: {
      who: 'the judge',
      room: 'courtroom',
      chore: 'Fold sheets in the laundry',
      weak: 'the bolts of the food hatch',
      judge: { role: 'Judge', looks: 'a judge in a black robe with half-moon glasses', main: '#18181b', trim: '#e5e7eb' },
    },
    meals: ['Porridge and an apple', 'A cheese sandwich in plastic', 'Rice, beans and something orange'],
    kept: 'a grey tray with your name on a label',
    yard: [
      'Twenty steps, turn, eight steps, turn. The sky is a lot bigger than it looked from the bunk.',
      'A ball comes over the fence, and everybody looks at it. Somebody throws it back.',
      'You sit on the bench with your face to the sun. Nobody tells you not to.',
    ],
    view: [
      'A strip of car park, and a gull that owns it.',
      'Somebody across the road is having trouble with a parking meter.',
      'The flag, from behind. It never does anything.',
    ],
  },
  {
    id: 'jail.industrial',
    ages: ['industrial'],
    comes: 'two constables',
    place: courthouse(
      'jail.assize',
      'Assize court and gaol',
      'Red brick and soot, with small high windows on the side where the cells are.',
      courthouseRooms(
        'Dark wood from floor to ceiling, and a clock that is louder than any of the witnesses.',
        'Brick, whitewash and an iron bed. It smells of carbolic.',
        'An iron door with a hatch in it. Somebody has counted the bricks and written down how many.',
      ),
    ),
    small: {
      as: 'cell',
      upTo: 12,
      room: 'cell-a',
      offer: 'The constable’s lock-up',
      holds: 'the constable’s lock-up',
      taken: 'The constable walks you there with one hand on your elbow, as though you were crossing the road.',
      over: '“Off you go, then,” says the constable, and means it kindly.',
    },
    long: {
      as: 'cell',
      room: 'cell-b',
      offer: 'The gaol',
      holds: 'the brick gaol',
      taken: 'Up three steps, down nine, and the key turns twice.',
      over: 'The key turns twice, the other way round.',
    },
    keeper: { role: 'Turnkey', looks: 'a turnkey with a grand moustache and iron keys', main: '#27303f', trim: '#c9a227', doing: 'minding the gaol' },
    court: {
      who: 'the magistrate',
      room: 'courtroom',
      chore: 'Pick old rope apart',
      weak: 'the lower hinge',
      judge: { role: 'Magistrate', looks: 'a magistrate with enormous whiskers and a black coat', main: '#1c1917', trim: '#d6d3d1' },
    },
    meals: ['Gruel, and a heel of bread', 'Broth with a potato in it', 'Bread, dripping and weak tea'],
    kept: 'a numbered sack on a hook',
    yard: [
      'Cinders under your boots, round and round. The air is mostly smoke, and it is still better out here.',
      'A works whistle goes, a long way off. Somebody says what time that makes it.',
      'You can hear a barrel organ two streets away, playing the same four bars.',
    ],
    view: [
      'Chimneys, and the smoke all leaning the same way.',
      'The lamplighter goes by with a ladder on one shoulder.',
      'A yard, a pump and a cat asleep on the coal.',
    ],
  },
  {
    id: 'jail.medieval',
    ages: ['medieval'],
    comes: 'two of the watch',
    place: courthouse(
      'jail.gaol',
      'Moot hall and gaol',
      'Where quarrels are heard at one end and slept off at the other.',
      courthouseRooms(
        'A long bench for those who judge and a short one for those who are judged.',
        'Straw, a stone ledge and a slit of daylight.',
        'The straw is fresh. The marks on the wall are not.',
      ),
    ),
    small: {
      as: 'stocks',
      upTo: 8,
      offer: 'The stocks',
      holds: 'the stocks',
      taken: 'Two boards with holes in them close over your wrists. The whole street can see you, which is the idea.',
      over: 'The boards are lifted off. You had forgotten what your shoulders were for.',
    },
    long: {
      as: 'cell',
      room: 'cell-b',
      offer: 'The gaol',
      holds: 'the gaol under the moot hall',
      taken: 'The door is oak, four fingers thick. You hear the bar drop on the other side.',
      over: 'The bar is lifted, and the light hurts your eyes.',
    },
    keeper: {
      role: 'Gaoler',
      looks: 'a gaoler with a lantern and a ring of iron keys',
      main: '#5b4636',
      trim: '#a8a29e',
      doing: 'watching over the gaol',
    },
    court: {
      who: 'the reeve',
      room: 'courtroom',
      chore: 'Card wool',
      weak: 'the rotten end of the door post',
      judge: { role: 'Reeve', looks: 'a reeve in a fur-edged gown, with ink on every finger', main: '#7f1d1d', trim: '#e7d8b1' },
    },
    meals: ['Bread and small beer', 'Pottage, mostly turnip', 'Bread, and a rind of cheese'],
    kept: 'an oak chest under the bench',
    yard: [
      'Mud, a wall and a hen that isn’t supposed to be here. You are glad of all three.',
      'You walk until your legs remember what they are for.',
      'Bells. You count them, and then you stand still for a bit.',
    ],
    view: ['Boots going by, and once a goose.', 'A slice of sky the width of your hand.', 'Somebody is selling eggs, loudly.'],
  },
  {
    id: 'jail.arcane',
    ages: ['arcane'],
    comes: 'two wardkeepers',
    place: courthouse(
      'jail.wardhouse',
      'Conclave court and wardhouse',
      'White stone, silver letters over the door, and air that hums if you stand still in it.',
      courthouseRooms(
        'A round of seats, and a lectern that will not let anybody lie while they lean on it.',
        'No lock. The doorway glows, and pushes back.',
        'Runes round the walls, brighter when you raise your voice.',
      ),
    ),
    small: {
      as: 'stay',
      upTo: 12,
      offer: 'Give your word to stay at home',
      holds: 'a promise that wouldn’t be broken',
      taken: 'You say the words, and something light and cold closes round your wrist. Your own door will not open for you until it goes.',
      over: 'The thread round your wrist goes out like a candle. You kept your word.',
    },
    long: {
      as: 'cell',
      room: 'cell-b',
      offer: 'The wardhouse',
      holds: 'a warded cell',
      taken: 'There is no door, only light where a door would be. It lets you in. It does not let you out.',
      over: 'The light in the doorway dims, and is only a doorway.',
    },
    keeper: {
      role: 'Wardkeeper',
      looks: 'a wardkeeper in a long robe with a chain of small lights',
      main: '#312e81',
      trim: '#67e8f9',
      doing: 'tending the wards',
    },
    court: {
      who: 'the conclave',
      room: 'courtroom',
      chore: 'Polish the lamps of the conclave',
      weak: 'the faintest of the runes',
      judge: { role: 'Speaker of the conclave', looks: 'a conclave speaker in white and silver', main: '#e2e8f0', trim: '#67e8f9' },
    },
    meals: ['Honeyed oats that stay warm', 'Bread, fruit and well water', 'Mushroom stew, and it is good'],
    kept: 'a box that only opens for you',
    yard: [
      'The moss on the wall leans a little towards whoever is walking past. You walk past again.',
      'Snow falls in one corner of the yard and nowhere else. Nobody seems to think it is odd.',
      'You walk round and round. Your shadow takes the corners a little late.',
    ],
    view: [
      'Lights moving between the trees, taking their time.',
      'A bird of a colour you have no word for.',
      'Two apprentices are arguing about whose fault the frogs are.',
    ],
  },
  {
    id: 'jail.scifi',
    ages: ['scifi'],
    comes: 'two from security',
    place: courthouse(
      'jail.brig',
      'Tribunal and brig',
      'Two chairs, a recorder that is always on, and a corridor with a yellow line you do not cross.',
      courthouseRooms(
        'A plain table under a bright light. Everything said here is kept.',
        'A bunk that folds out of the wall and a door that is one sheet of glass.',
        'Padded, quiet and exactly as wide as you are tall.',
      ),
    ),
    small: {
      as: 'stay',
      upTo: 12,
      offer: 'Confined to your quarters',
      holds: 'your own quarters, with the door locked',
      taken: 'They walk you home and tap twice on the panel. The door shuts behind you, and the light on it is red.',
      over: 'The light on your door goes from red to green.',
    },
    long: {
      as: 'cell',
      room: 'cell-b',
      offer: 'The brig',
      holds: 'the brig',
      taken: 'The glass slides across without a sound. Your ears feel it before you hear it.',
      over: 'The glass slides back. “Mind how you go,” says a recording.',
    },
    keeper: {
      role: 'Brig officer',
      looks: 'a brig officer in a plain dark jumpsuit',
      main: '#1e293b',
      trim: '#38bdf8',
      doing: 'on watch at the brig',
    },
    court: {
      who: 'the tribunal',
      room: 'courtroom',
      chore: 'Clean filters',
      weak: 'the panel beside the door',
      judge: { role: 'Tribunal chair', looks: 'a tribunal chair in a grey uniform with one silver bar', main: '#475569', trim: '#e2e8f0' },
    },
    meals: ['A warm pouch marked “breakfast”', 'Noodles, and a square of something green', 'A tray with four compartments, three of them known'],
    kept: 'a sealed locker with your face on it',
    yard: [
      'A square of real sky, or a very good one. You don’t ask.',
      'The ground gives a little under your feet, the way it was made to. Round and round.',
      'A small machine sweeps behind you all the way round, and pretends that it isn’t.',
    ],
    view: [
      'A maintenance light, on and off, on and off.',
      'Someone goes by with a cart of plants.',
      'Your own reflection, and past it nothing much.',
    ],
  },
];

/** The rooms of a jail that is a building of its own: the same as those of the building that goes up for it. */
const prisonRooms = (gate: string, a: string, b: string, c: string): RoomDef[] => [
  room('gate', 'office', 'Gatehouse and visiting room', gate, ['guardroom', 'visiting', 'desk']),
  room('wing-a', 'dungeon', 'Wing A', a, ['cells']),
  room('wing-b', 'dungeon', 'Wing B', b, ['cells']),
  room('wing-c', 'dungeon', 'Wing C', c, ['cells']),
];
/** Where a town is large enough for a jail apart from its courthouse. Everything else is as it is done in that age. */
export interface OwnJail {
  id: Id;
  /** The id of the age it is like. */
  like: string;
  heard(game: Game): boolean;
  place: { id: Id; name: string; district: Id; description: string; rooms: readonly [string, string, string, string] };
  /** In another part of town, as a rule. */
  courthouse: { district: Id; name?: string; description?: string };
  /** How it is spoken of: "Eastfield Prison". */
  offer: string;
  small: Partial<Sentence>;
  long: Partial<Sentence>;
  view?: readonly string[];
  yard?: readonly string[];
}
export function jailApart(o: OwnJail): JailDef {
  const age = JAILS.find((j) => j.id === o.like)!;
  const { rooms, ...place } = o.place;
  return {
    ...age,
    id: o.id,
    ages: [],
    heard: o.heard,
    place: { ...place, kind: 'prison', viewpoint: 'interior', tags: ['jail', 'civic'], rooms: prisonRooms(...rooms) },
    courthouse: { ...age.place!, ...o.courthouse },
    visits: 'gate',
    small: { ...(age.small ?? { ...age.long, upTo: 12 }), as: 'cell', room: 'wing-a', offer: o.offer, ...o.small },
    long: { ...age.long, room: 'wing-c', offer: o.offer, ...o.long },
    cells: { 'wing-a': 4, 'wing-b': 4, 'wing-c': 4 },
    ...(o.view ? { view: o.view } : {}),
    ...(o.yard ? { yard: o.yard } : {}),
  };
}

/** How it is done in this world: what the setting says, or else what suits its age. */
export function jailOf(game: Game): JailDef {
  const all = game.content.customRegistry<JailDef>('jails')?.all() ?? JAILS;
  const own = all.find((j) => j.heard?.(game));
  if (own) return own;
  const age = inferWorldEraFamily(game.world);
  return all.find((j) => j.ages?.includes(age)) ?? JAILS[0]!;
}
/** The place itself, once it stands. */
export const jailPlace = (game: Game, j = jailOf(game)): Place | undefined => game.world.places[j.at ?? j.place?.id ?? ''];
/** And the one where people are heard: the same, unless there is a courthouse apart from it. */
export const courtPlace = (game: Game, j = jailOf(game)): Place | undefined => game.world.places[j.courthouse?.id ?? ''] ?? jailPlace(game, j);
