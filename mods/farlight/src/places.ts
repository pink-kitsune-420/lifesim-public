// Farlight: a station, a planet, and the ship that goes between them. Three pieces of ground, none of them joined.
import { hm, type District, type Place, type RoomDef } from '@lifesim/engine';
import type { Ground } from '@lifesim/mod-core-life';

export const SHIP = 'marigold';
export const PASSAGE = 'the-passage';
const daily = (open: number, close: number) => ({ open, close });
const MON_SAT = [0, 1, 2, 3, 4, 5];

export const GROUNDS: Record<string, Ground> = {
  farlight: {
    id: 'farlight',
    name: 'Farlight Station',
    about: 'Four hundred people on a plate in the dark, with a field to keep the air on it.',
    kit: 'station',
    air: 'kept',
    adrift: true,
    at: { x: 0, y: 0 },
    sky: {
      top: '#070915',
      low: '#0e1328',
      day: 0,
      globes: [
        { color: '#8f6fa6', size: 0.3, way: 3.5, up: 0.36 },
        { color: '#cfc4e6', size: 0.05, way: 2.4, up: 0.5 },
      ],
    },
  },
  oriel: {
    id: 'oriel',
    name: 'Oriel',
    about: 'Violet grass, copper leaves, two moons, and people who were here long before anyone thought to name it.',
    kit: 'otherworld',
    air: 'open',
    pull: 0.82,
    at: { x: 1.4, y: 0.6 },
    sky: {
      top: '#5fa5ae',
      low: '#f1c5a4',
      globes: [
        { color: '#d9a070', size: 0.16, way: 3.5, up: 0.34, ring: '#f0dcb4' },
        { color: '#d5cbe8', size: 0.05, way: 2.7, up: 0.56 },
      ],
    },
  },
  passage: {
    id: 'passage',
    name: 'The Passage',
    about: 'Nothing, with a ship in it.',
    kit: 'station',
    air: 'none',
    adrift: true,
    at: { x: 0.7, y: 0.3 },
    sky: { top: '#05060f', low: '#0a0d1e', day: 0, globes: [{ color: '#8f6fa6', size: 0.1, way: 3.3, up: 0.3 }] },
  },
};

const district = (id: string, name: string, ground: string, cx: number, layout: string, description: string): District => ({
  id,
  name,
  ground,
  x: cx * 0.7,
  y: 0,
  tile: { cx, cy: 0 },
  layout,
  description,
});
export const DISTRICTS: District[] = [
  district('promenade', 'The Promenade', 'farlight', 0, 'promenade', 'Where the station lives: shops, beds, a garden, and a rail to lean on.'),
  district('docks', 'The Docks', 'farlight', 1, 'docks', 'Pads, cranes and people waiting for things that are late.'),
  district('landing', 'Landing', 'oriel', 0, 'landing', 'A field of scorched plates on the edge of somebody else’s meadow.'),
  district('tessel', 'Tessel', 'oriel', 1, 'grown-town', 'A town of round houses, grown rather than built, about a pool that holds both moons.'),
  district(PASSAGE, 'The Passage', 'passage', 0, 'open-space', 'Between one place and another.'),
];

const room = (id: string, kind: string, name: string, description: string, tags: string[], level = 0): RoomDef => ({
  id,
  kind,
  name,
  description,
  tags,
  ...(level ? { level } : {}),
});
type Spot = Omit<Place, 'district' | 'viewpoint' | 'public'> & Partial<Pick<Place, 'public' | 'viewpoint'>>;
const inn = (at: string, p: Spot): Place => ({ public: true, viewpoint: p.rooms ? 'interior' : 'exterior', ...p, district: at });
const homes = (id: string, name: string, at: string, description: string): Place => ({
  id,
  name,
  district: at,
  kind: 'homes',
  viewpoint: 'mixed',
  tags: [],
  public: false,
  hidden: true,
  description,
});

export const PLACES: Place[] = [
  inn('docks', {
    id: SHIP,
    name: 'The Marigold',
    kind: 'ship',
    tags: ['ship', 'built:station', 'cottage', 'home', 'bed', 'shower', 'kitchen'],
    public: false,
    owner: 'player',
    description: 'Short, square and orange at the edges. She was a mail boat for thirty years, and still pulls slightly toward post offices.',
    ambience: [
      { from: hm(0), to: hm(5), text: 'The hull ticks as it cools, or warms. You’ve never worked out which.' },
      { from: hm(6), to: hm(9), text: 'Pip has put the kettle on. Pip doesn’t drink tea. Pip likes the noise.' },
    ],
    rooms: [
      room(
        'lounge',
        'living',
        'Lounge',
        'A bench bolted to the floor, a table bolted to the bench, and a rug that has never once stayed where it was put.',
        ['relax', 'social', 'work'],
      ),
      room('helm', 'helm', 'Helm', 'Two seats, one of them yours. Everything you need is within reach, and so is everything you mustn’t press.', [
        'helm',
        'relax',
      ]),
      room('kitchen', 'kitchen', 'Galley', 'Two rings, a cold box, and a strap for the cook.', ['kitchen', 'cook', 'food']),
      room(
        'bedroom',
        'bedroom',
        'Cabin',
        'A bunk under a round window. The stars go past it very slowly, like cattle.',
        ['bed', 'sleep', 'clothes'],
        1,
      ),
      room('bathroom', 'bathroom', 'Wash', 'Four minutes of hot water, and it counts them aloud.', ['bathroom', 'shower', 'hygiene'], 1),
    ],
  }),
  inn('docks', {
    id: 'docks.office',
    name: 'Harbour Office',
    kind: 'office',
    tags: ['office', 'shuttle', 'moot'],
    description: 'Odile Marsh knows where every ship is. It’s written on the wall, in chalk, because chalk doesn’t crash.',
    rooms: [
      room('desk', 'office', 'The desk', 'A counter, a bell, and a board of names and times with a great many crossings-out.', [
        'work',
        'office',
        'social',
      ]),
    ],
  }),
  inn('docks', {
    id: 'docks.stores',
    name: 'Hale’s Dock Stores',
    kind: 'workshop',
    tags: ['workshop', 'shop:workshop'],
    hours: { open: hm(8), close: hm(20), days: MON_SAT },
    description: 'If it holds air in or keeps cold out, Brannock Hale has one, and will tell you what’s wrong with it.',
    rooms: [room('bench', 'warehouse', 'The bench', 'Seals, valves, half an engine, and a cat bed with nobody in it.', ['work', 'workshop', 'shop'])],
  }),
  inn('docks', {
    id: 'docks.yard',
    name: 'The Loading Floor',
    kind: 'yard',
    tags: ['training', 'outdoors'],
    description: 'Painted lines, stacked crates, and a corner with mats where people settle things politely.',
  }),
  inn('promenade', {
    id: 'far.perihelion',
    name: 'The Perihelion',
    kind: 'pub',
    tags: ['shop:bar', 'bar', 'kitchen'],
    hours: daily(hm(11), hm(1)),
    description: 'As close as you can get to the light, says the sign. It means the lamp over the bar, which is from an actual lighthouse.',
    ambience: [{ from: hm(20), to: hm(1), text: 'Somebody from the docks is singing something in a language with no words for flat.' }],
    rooms: [
      room('bar', 'bar', 'The bar', 'Brass rail, low lamps, and one long window with the planet in it.', ['bar', 'order', 'social']),
      room('galley', 'kitchen', 'Kitchen', 'Juno’s. You may look.', ['kitchen', 'cook', 'work']),
    ],
  }),
  inn('promenade', {
    id: 'far.market',
    name: 'Green Deck Market',
    kind: 'market',
    tags: ['shop:groceries', 'shop:pharmacy'],
    hours: daily(hm(7), hm(22)),
    description: 'Grown under lamps two decks down. The tomatoes are excellent, and slightly smug.',
    rooms: [room('aisles', 'aisles', 'The stalls', 'Trays of leaves, bottled weather, a wall of noodles.', ['shop', 'groceries', 'work'])],
  }),
  inn('promenade', {
    id: 'far.second-skin',
    name: 'Second Skin',
    kind: 'clinic',
    tags: ['clinic', 'body-shop'],
    hours: { open: hm(9), close: hm(19), days: MON_SAT },
    description: 'Dr Lind mends people the ordinary way in the mornings. In the afternoons she asks what they’d like to be.',
    rooms: [
      room('exam', 'clinic-exam', 'The chair', 'Clean light, quiet arms folded against the ceiling, a bowl of sweets.', ['clinic', 'work']),
      room('fitting', 'clinic-exam', 'Fitting room', 'Hands on stands, a drawer of eyes, a mirror that’s kind but honest.', ['clinic', 'body-shop']),
    ],
  }),
  inn('promenade', {
    id: 'far.garden',
    name: 'The Garden',
    kind: 'park',
    tags: ['park', 'outdoors'],
    description: 'Eleven trees. Everyone on Farlight can tell you which one is theirs.',
    ambience: [{ from: hm(6), to: hm(21), text: 'A child is explaining to a tree what rain is.' }],
  }),
  inn('promenade', {
    id: 'far.observatory',
    name: 'The Reading Dome',
    kind: 'library',
    tags: ['library', 'quiet'],
    hours: daily(hm(8), hm(23)),
    description: 'Books along the walls, a telescope in the middle, and a standing disagreement about which it’s for.',
    rooms: [room('stacks', 'stacks', 'Under the dome', 'Deep chairs facing up.', ['library', 'relax', 'study'])],
  }),
  inn('promenade', {
    id: 'far.baths',
    name: 'The Warm Deck',
    kind: 'bathhouse',
    tags: ['bathhouse', 'shower', 'public-shower'],
    hours: daily(hm(6), hm(23)),
    description: 'All the heat the engines throw away, put somewhere useful.',
    rooms: [room('tubs', 'bathroom', 'Pools', 'Three pools, warm, warmer and Brannock.', ['bathroom', 'shower', 'hygiene'])],
  }),
  homes('promenade.homes', 'Cabins off the Promenade', 'promenade', 'A door in a row of doors, with somebody’s boots outside.'),

  inn('landing', {
    id: 'landing.hut',
    name: 'The Landing Hut',
    kind: 'office',
    tags: ['office', 'shuttle'],
    description: 'A kettle, a radio and a visitors’ book. The first page says please wipe your feet, in nine alphabets.',
    rooms: [room('desk', 'office', 'The hut', 'Maps with the edges left blank, on purpose.', ['work', 'office', 'social'])],
  }),
  inn('landing', {
    id: 'landing.field',
    name: 'The Trial Field',
    kind: 'farm',
    tags: ['farm', 'outdoors'],
    description: 'What happens if you put a potato in violet earth? So far, purple potatoes. Nobody minds.',
  }),
  inn('tessel', {
    id: 'tessel.low-lamp',
    name: 'The Low Lamp',
    kind: 'cafe',
    tags: ['cafe', 'shop:cafe', 'kitchen'],
    hours: daily(hm(7), hm(22)),
    description: 'Tea, broth and floor cushions. You take your boots off, unless they’re feet.',
    ambience: [{ from: hm(17), to: hm(21), text: 'The lamps are lit low, one by one, so the moons don’t feel upstaged.' }],
    rooms: [
      room('floor', 'cafe', 'The round room', 'One table, very large, worn into a different dip at every place.', ['cafe', 'order', 'social']),
      room('back', 'kitchen', 'Hearth', 'Nine pots, and a stool for reaching the ninth.', ['kitchen', 'cook', 'work']),
    ],
  }),
  inn('tessel', {
    id: 'tessel.moot',
    name: 'The Moot House',
    kind: 'hall',
    tags: ['hall', 'moot'],
    hours: daily(hm(8), hm(20)),
    description: 'Where Tessel makes up its mind. There’s no chair at the front, because there’s no front.',
    rooms: [room('ring', 'office', 'The ring', 'Benches in a circle, and a stone you hold while you’re talking.', ['work', 'social'])],
  }),
  inn('tessel', {
    id: 'tessel.maps',
    name: 'Quill’s Map Room',
    kind: 'library',
    tags: ['library', 'quiet'],
    hours: daily(hm(9), hm(21)),
    description: 'Every map ever made of Oriel, including the wrong ones, which are the best ones.',
    rooms: [room('stacks', 'stacks', 'The map room', 'Long drawers, long tables, a perch.', ['library', 'relax', 'study'])],
  }),
  inn('tessel', {
    id: 'tessel.market',
    name: 'Tessel Market',
    kind: 'market',
    tags: ['shop:groceries', 'shop:workshop'],
    hours: daily(hm(7), hm(18)),
    description: 'Baskets, bread, bells, and somebody’s uncle asleep behind the melons.',
    rooms: [room('stalls', 'aisles', 'The stalls', 'You pay what it says, and then they give you a bit more.', ['shop', 'groceries', 'work'])],
  }),
  inn('tessel', {
    id: 'tessel.pool',
    name: 'The Moon Pool',
    kind: 'park',
    tags: ['park', 'outdoors'],
    description: 'Flat stones, still water, and both moons in it on a good night. You’re allowed to paddle. You’re expected to be quiet about it.',
    ambience: [{ from: hm(20), to: hm(4), text: 'Something under the water lights up, thinks better of it, and goes out.' }],
  }),
  inn('tessel', {
    id: 'tessel.steam',
    name: 'The Steam House',
    kind: 'bathhouse',
    tags: ['bathhouse', 'shower', 'public-shower', 'clinic'],
    hours: daily(hm(8), hm(21)),
    description: 'Half bath, half surgery. Moss says there’s no difference if you do it properly.',
    rooms: [
      room('tubs', 'bathroom', 'Steam', 'Hot stones, cold bucket, a shelf of jars with leaves in.', ['bathroom', 'shower', 'hygiene', 'clinic']),
    ],
  }),
  homes('tessel.homes', 'Houses in Tessel', 'tessel', 'Round, warm, and rather full of relatives.'),
];
