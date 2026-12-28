import { hash32 } from '@lifesim/images';
import { WORLD_CHUNK_SIZE, type ChunkLandmark, type ChunkRoadSegment, type WorldMapChunk } from './world-map-chunks';

// What people call the streets, the waters, the woods and the hills. A name comes from where a thing lies and from the
// world it is in, so it is always the same one and nothing has to be saved. What already has a name keeps it.

interface StreetNames {
  first: readonly string[];
  /** For a main road, and for the streets between. */
  main: readonly string[];
  side: readonly string[];
}
const STREETS: Record<string, StreetNames> = {
  modern: {
    first: [
      'Alder',
      'Birch',
      'Chapel',
      'Station',
      'Orchard',
      'Market',
      'Linden',
      'Mercer',
      'Park',
      'School',
      'Rowan',
      'Bridge',
      'Hazel',
      'Harper',
      'Garden',
      'Juniper',
      'Mill',
      'Beacon',
      'Wharf',
      'Willow',
      'Carver',
      'Elm',
      'Quarry',
    ],
    main: ['Avenue', 'Road'],
    side: ['Street', 'Road', 'Lane', 'Terrace', 'Street'],
  },
  medieval: {
    first: [
      'Tanner’s',
      'Cooper’s',
      'Miller’s',
      'Fletcher’s',
      'Swan',
      'Goose',
      'Barley',
      'Well',
      'Abbot’s',
      'Weaver’s',
      'Butter',
      'Honey',
      'Potter’s',
      'Saddler’s',
      'Crow',
      'Thatcher’s',
      'Pilgrim’s',
      'Bramble',
      'Cartwright’s',
    ],
    main: ['Road', 'Way'],
    side: ['Lane', 'Row', 'Lane', 'Path'],
  },
  industrial: {
    first: [
      'Foundry',
      'Coal',
      'Furnace',
      'Tram',
      'Canal',
      'Loom',
      'Engine',
      'Union',
      'Albion',
      'Hammer',
      'Bobbin',
      'Chimney',
      'Kiln',
      'Weighhouse',
      'Cinder',
      'Ropewalk',
      'Shuttle',
      'Copperas',
      'Gasworks',
    ],
    main: ['Road', 'Street'],
    side: ['Street', 'Row', 'Yard', 'Lane', 'Street'],
  },
  steampunk: {
    first: [
      'Cog',
      'Valve',
      'Piston',
      'Escapement',
      'Boiler',
      'Airship',
      'Gauge',
      'Mainspring',
      'Bellows',
      'Pendulum',
      'Rivet',
      'Governor',
      'Flywheel',
      'Manifold',
      'Orrery',
      'Condenser',
      'Whistle',
    ],
    main: ['Parade', 'Road'],
    side: ['Street', 'Row', 'Mews', 'Arcade', 'Street'],
  },
  arcane: {
    first: [
      'Starfall',
      'Quill',
      'Moonwell',
      'Sigil',
      'Lantern',
      'Vellum',
      'Ember',
      'Astrolabe',
      'Candlewick',
      'Rook',
      'Silverthread',
      'Hourglass',
      'Alembic',
      'Wyvern',
      'Inkwell',
      'Prism',
      'Nightbloom',
    ],
    main: ['Way', 'Rise'],
    side: ['Row', 'Steps', 'Court', 'Lane', 'Close'],
  },
  solarpunk: {
    first: [
      'Clover',
      'Sunbeam',
      'Orchard',
      'Pollen',
      'Rainwater',
      'Willow',
      'Beehive',
      'Fern',
      'Skylark',
      'Seedling',
      'Harvest',
      'Dragonfly',
      'Meadow',
      'Compost',
      'Lantern',
      'Trellis',
      'Windmill',
    ],
    main: ['Greenway', 'Way'],
    side: ['Walk', 'Path', 'Green', 'Way', 'Walk'],
  },
  'sci-fi': {
    first: ['Halo', 'Vector', 'Ion', 'Meridian', 'Quasar', 'Zenith', 'Photon', 'Parallax', 'Helix', 'Nova', 'Cobalt', 'Tidal', 'Aurora'],
    main: ['Concourse', 'Way'],
    side: ['Link', 'Way', 'Row', 'Loop'],
  },
  primitive: {
    first: ['Elk', 'Flint', 'Ash', 'Heron', 'Ochre', 'Badger', 'Reed', 'Wolf', 'Antler', 'Hearth', 'Salmon'],
    main: ['Trail'],
    side: ['Trail', 'Path', 'Run'],
  },
  fey: {
    first: ['Foxglove', 'Moth', 'Dewdrop', 'Thistledown', 'Toadstool', 'Gloaming', 'Bellflower', 'Acorn', 'Gossamer'],
    main: ['Ride'],
    side: ['Trail', 'Path', 'Ride'],
  },
  lunar: { first: ['Ridge', 'Basalt', 'Dawn', 'Regolith', 'Shackle', 'Beacon', 'Earthrise', 'Silent'], main: ['Track'], side: ['Track', 'Traverse'] },
};
STREETS.ruined = STREETS.modern!;
STREETS.station = STREETS['sci-fi']!;
STREETS.martian = STREETS.lunar!;
STREETS.otherworld = STREETS.fey!;

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** The name of a street that runs along `line` of a column or row of tiles. It is the same in every tile it goes through. */
export function streetName(town: string, kit: string | undefined, axis: 'x' | 'y', tile: number, line: number, main: boolean, skip = 0): string {
  const { first, main: wide, side } = STREETS[kit ?? 'modern'] ?? STREETS.modern!;
  // Every other name is for streets that go east, the rest for those that go south: two that cross never share one.
  const mine = first.filter((_, i) => i % 2 === (axis === 'x' ? 0 : 1));
  // Three streets to a tile each way: only far across town does a first word come round again, with another ending.
  const at = tile * 3 + Math.min(2, Math.floor(line / 171)) + skip * 3 + (hash32(`${town}|streets|${axis}`) % mine.length);
  const ends = main ? wide : side;
  return `${mine[mod(at, mine.length)]!} ${ends[mod(at + Math.floor(at / mine.length), ends.length)]!}`;
}

/** What the main street of a district is called after it. */
export function mainStreetName(district: string, kit: string | undefined): string {
  const ends: Record<string, string> = { industrial: 'Road', steampunk: 'Parade', arcane: 'Way', solarpunk: 'Greenway' };
  return `${district} ${ends[kit ?? ''] ?? 'Ave'}`;
}

const HEAD = [
  'Alder',
  'Brack',
  'Corr',
  'Dun',
  'Ember',
  'Fen',
  'Glim',
  'Harrow',
  'Ivel',
  'Kell',
  'Lorn',
  'Mar',
  'Oster',
  'Pell',
  'Raven',
  'Sel',
  'Thorn',
  'Wether',
  'Wren',
  'Yar',
];
const TAIL = ['mere', 'wick', 'den', 'low', 'by', 'ford', 'ley', 'holt', 'combe', 'wold', 'dale', 'ridge', 'stead'];
const FORMS: Record<string, readonly string[]> = {
  river: ['River {h}', 'The {h} Water', 'River {n}'],
  sea: ['The {n} Sea', 'Sea of {n}', '{n} Bay'],
  lake: ['{n} Water', 'Lake {n}', '{h} Mere', '{h} Tarn'],
  forest: ['{n} Wood', '{h} Forest', '{n} Woods', '{h} Holt'],
  crag: ['{h} Crag', '{n} Rocks', '{h} Tor'],
  hill: ['{n} Hill', '{h} Fell', '{h} Down'],
  stones: ['The {h} Stones', '{n} Ring'],
  park: ['{n} Park', '{h} Gardens', '{n} Green'],
  lighthouse: ['{n} Light', '{h} Head Light'],
  bridge: ['{n} Bridge', '{h} Bridge'],
  cave: ['{h} Hole', '{n} Cave'],
  ruin: ['{n} Priory', 'Old {n}', '{h} Keep'],
};

/** A name for something nobody built, by what it is and where it lies. */
export function natureName(what: string, key: string): string | null {
  const forms = FORMS[what];
  if (!forms) return null;
  const h = hash32(`${what}|${key}`);
  const head = HEAD[h % HEAD.length]!;
  const tail = TAIL[(h >>> 7) % TAIL.length]!;
  return forms[(h >>> 13) % forms.length]!.replace('{h}', head).replace('{n}', head + tail);
}

/** River and coast run on from tile to tile: those have one name for the whole world. */
function named(lm: ChunkLandmark, chunk: WorldMapChunk): ChunkLandmark {
  if (lm.label) return lm;
  const wide = lm.kind === 'water-body';
  const label = wide
    ? natureName(lm.id.startsWith('river') ? 'river' : 'sea', chunk.worldId)
    : natureName(lm.kind, `${chunk.worldId}|${chunk.cx}|${chunk.cy}|${lm.id}`);
  return label ? { ...lm, label } : lm;
}

const isMain = (r: ChunkRoadSegment): boolean => ['avenue', 'highway', 'high-street', 'dirt-road'].includes(r.road);

const across = (r: ChunkRoadSegment): boolean => r.y1 === r.y2;
const lineOf = (r: ChunkRoadSegment): string => (across(r) ? `x${r.y1}` : `y${r.x1}`);

/** What the streets of a town tile are called, by the line they lie on. */
function streetsOf(chunk: WorldMapChunk): Map<string, string> {
  const names = new Map<string, string>();
  for (const r of chunk.roads) if (r.name) names.set(lineOf(r), r.name);
  const taken = new Set(names.values());
  const open = chunk.roads.filter((r) => (across(r) || r.x1 === r.x2) && !names.has(lineOf(r)));
  // Streets that run on into the next tile choose first, so that they are called the same there.
  const long = (r: ChunkRoadSegment) => Number(across(r) ? r.x1 <= 0 || r.x2 >= WORLD_CHUNK_SIZE : r.y1 <= 0 || r.y2 >= WORLD_CHUNK_SIZE);
  for (const r of [...open].sort((a, b) => long(b) - long(a))) {
    const key = lineOf(r);
    if (names.has(key)) continue;
    const [tile, line] = across(r) ? [chunk.cy, r.y1] : [chunk.cx, r.x1];
    let name = '';
    for (let skip = 0; skip < 9 && (!name || taken.has(name)); skip++)
      name = streetName(chunk.worldId, chunk.kit, across(r) ? 'x' : 'y', tile, line, isMain(r), skip);
    names.set(key, name);
    taken.add(name);
  }
  return names;
}

/** The same tile with a name on every street in town, and on every water, wood and height. */
export function withNames(chunk: WorldMapChunk): WorldMapChunk {
  const streets = chunk.curated ? streetsOf(chunk) : null;
  return {
    ...chunk,
    roads: chunk.roads.map((r) => {
      const name = r.name ?? streets?.get(lineOf(r));
      return name && !r.name ? { ...r, name } : r;
    }),
    landmarks: chunk.landmarks.map((lm) => named(lm, chunk)),
  };
}
