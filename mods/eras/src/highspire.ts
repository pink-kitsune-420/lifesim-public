// Highspire: Arcane-Industrial realm pack combining Renaissance masonry, ley-line crystal spires,
// Guild Arcana air-wards, Aether-Barques and a twin-world moon sanctum linked by a Realm Portal.
import { hm, type District, type ModDefinition, type Place, type WorldRulesDef } from '@lifesim/engine';
import type { Ground, Star } from '@lifesim/mod-core-life';
import type { GridDef } from '@lifesim/mod-power';
import type { ArtBible } from '@lifesim/mod-scenes';
import type { WaterDef } from '@lifesim/mod-water';
import { EVERY_DAY, registerEraCore, setupEraWorld, WEEKDAYS, type EraPackBootstrap } from './helpers';

const AURELION: Star = { name: 'Aurelion', mass: 1, color: '#ffe3a8' };
const HOME = 'spireward.tower';

const GROUNDS: readonly Ground[] = [
  {
    id: 'highspire',
    name: 'Highspire',
    about: 'Terraced stone guilds, ley-line crystal spires and warm amber lantern arches beneath Aurelion.',
    kit: 'medieval',
    air: 'open',
    pull: 1,
    size: 6371,
    orbit: { around: AURELION, far: 149_600_000, turn: 0.14 },
    seen: { color: '#6b94c8' },
  },
  {
    id: 'aurelia',
    name: 'Aurelia Moon-Sanctum',
    about: 'Luminous pale crystal flats, thin golden-violet air and Highspire suspended bright above.',
    kit: 'otherworld',
    air: 'thin',
    pull: 0.24,
    size: 1920,
    orbit: { around: 'highspire', far: 240_000, turn: 0.36 },
    sky: {
      top: '#241a3f',
      low: '#a57f9e',
      day: 0.45,
      light: 0.72,
      globes: [{ color: '#6b94c8', size: 0.34, way: 2.3, up: 0.38 }],
    },
    land: {
      grass: '#9e97b8',
      leaves: ['#78d8e8', '#b89cf2'],
      stem: '#5b5678',
      walls: ['#a7a0bf', '#7c7699'],
      lights: ['#7ae8ff', '#d4a6ff'],
    },
    seen: { color: '#d7c4ef' },
  },
];

const DISTRICTS: District[] = [
  {
    id: 'spireward',
    name: 'Spireward',
    ground: 'highspire',
    x: 0,
    y: 0,
    layout: 'village',
    description: 'Rune-bonded ashlar halls, crystal conduits and the humming Aether-Gate Terrace.',
  },
  {
    id: 'foundry-arch',
    name: 'Foundry Arch',
    ground: 'highspire',
    x: 1.4,
    y: 0.2,
    layout: 'village',
    description: 'Guild glassworks, alembic taverns and brass-bound cistern vaults.',
  },
  {
    id: 'aurelia-sanctum',
    name: 'Aurelia Sanctum',
    ground: 'aurelia',
    x: 18,
    y: 0,
    description: 'Low-gravity observatory plateau ringed with singing quartz monoliths.',
  },
];

const PLACES: Place[] = [
  {
    id: HOME,
    name: 'No. 4 Lantern Turret',
    district: 'spireward',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['home', 'bed', 'kitchen', 'shower', 'cottage'],
    description: 'A snug ashlar turret lit by steady crystal conduits and warmed by a ward-purified brass cistern.',
    public: false,
    owner: 'player',
  },
  {
    id: 'spireward.collegium',
    name: 'Collegium of Guild Arcana',
    district: 'spireward',
    kind: 'library',
    viewpoint: 'interior',
    tags: ['library', 'study:skill.magic', 'workshop'],
    description: 'Vaulted galleries of brass astrolabes, rune-bound ledgers and luminous teaching crystals.',
    hours: { open: hm(7), close: hm(21), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'spireward.gate',
    name: 'Aether-Gate Terrace',
    district: 'spireward',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['outdoors', 'park', 'realm-portal', 'launch-site', 'breathers', 'safe-house'],
    description: 'A concentric ley-ring archway linking Highspire to the Aurelia Moon-Sanctum and berthed Aether-Barques.',
    public: true,
  },
  {
    id: 'foundry.workshop',
    name: 'Quartz & Brass Guildhouse',
    district: 'foundry-arch',
    kind: 'shop',
    viewpoint: 'interior',
    tags: ['shop:gear', 'shop:smith', 'workshop'],
    description: 'Resonance crystals, brass pipework, air-ward charms and finely ground lenses.',
    hours: { open: hm(8), close: hm(19), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'foundry.tavern',
    name: 'The Luminous Alembic',
    district: 'foundry-arch',
    kind: 'cafe',
    viewpoint: 'interior',
    tags: ['cafe', 'bar', 'shop:groceries'],
    description: 'Saffron broths, candied citrus tarts and guild artificers swapping sky-chart rumours.',
    hours: { open: hm(6), close: hm(23), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'spireward.homes',
    name: 'Guild Lodgings',
    district: 'spireward',
    kind: 'home',
    tags: ['home'],
    description: 'Stone townhouses fitted with brass shutters and glowing door lanterns.',
    public: false,
    hidden: true,
  },
  {
    id: 'aurelia.landing',
    name: 'Aurelia Sanctum Landing',
    district: 'aurelia-sanctum',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['outdoors', 'park', 'realm-portal', 'launch-site', 'breathers', 'safe-house'],
    description: 'Crystal paving overlooking a pale twilight crater rim beneath the great blue globe of Highspire.',
    public: true,
  },
];

const ART_BIBLE: ArtBible = {
  id: 'highspire',
  style: 'painterly arcane-industrial fantasy illustration, rune-bonded limestone, burnished brass rings and glowing cyan quartz conduits',
  palette: 'cool slate stone, antique brass gold, luminous cyan crystal, warm lantern amber and twilight plum',
  light: {
    morning: 'gold sunlight refracting through crystal spire crowns',
    day: 'crisp cerulean sky veined with drifting aether-sails',
    evening: 'warm violet dusk as rune inlays ignite along the stone walls',
    night: 'star-sharp indigo illuminated by glowing ley-spires and archway rings',
  },
  sky: { clear: 'clear sky with faint gilded shimmer', grey: 'soft silver cloud', wet: 'wet slate gleaming cyan beneath rune arches' },
  avoid: 'plastic, smartphones, neon cyberpunk billboards, coal smokestacks, modern cars',
};

const SPEC: EraPackBootstrap = {
  prefix: 'highspire',
  startHour: 8,
  worldKit: 'medieval',
  techAge: 'renaissance',
  techTimeline: 'arcane-industrial',
  magicTheme: 'arcane-guild',
  magicLevel: 'common',
  grounds: GROUNDS,
  ports: [
    {
      id: 'highspire',
      label: 'Highspire',
      district: 'spireward',
      stop: 'spireward.gate',
      arriving: 'The Aether-Gate settles to a warm chime. Crisp highland air greets you on Spireward Terrace.',
    },
    {
      id: 'aurelia',
      label: 'Aurelia Moon-Sanctum',
      district: 'aurelia-sanctum',
      stop: 'aurelia.landing',
      arriving: 'Silence and thin golden air wrap around the sanctum crystals. Gravity falls away to 0.24 g.',
    },
  ],
  districts: DISTRICTS,
  places: PLACES,
  home: HOME,
  startMoney: 220,
  startingInventory: { 'guild-loaf': 2, 'focus-quartz': 1 },
  startingSkills: { 'skill.magic': 18, 'skill.charisma': 12 },
  spellTeachers: [
    {
      id: 'highspire.vespera',
      who: 'vespera',
      spells: ['air-ward', 'mend', 'ward', 'ember', 'gills'],
      fee: 18,
      says: 'Archmage Vespera traces a clean silver ring across your palm.',
    },
  ],
  residents: [
    {
      id: 'vespera',
      name: 'Archmage Vespera',
      descriptor: 'a guild archmage wearing brass astrolabe cuffs',
      pronouns: 'she',
      age: 48,
      traits: ['bookish', 'curious'],
      home: 'spireward.homes',
      bio: 'Oversees Highspire’s ley-line spire relays and teaches air-ward envelopes for moon crossings.',
      facts: ['Attuned the first arch to Aurelia Moon-Sanctum', 'Insists every apprentice learn Air Ward before flying'],
      money: { income: 165, rent: 28, savings: 480 },
      routine: [{ days: EVERY_DAY, from: hm(8), to: hm(19), at: 'spireward.collegium', doing: 'tuning crystal resonance charts' }],
    },
    {
      id: 'orion',
      name: 'Orion Vale',
      descriptor: 'a calm portal keeper in a slate-blue cloak',
      pronouns: 'he',
      age: 35,
      traits: ['warm', 'hardworking'],
      home: 'spireward.homes',
      bio: 'Inspects the brass bands of the Aether-Gate Terrace and guides travellers stepping across to Aurelia.',
      facts: ['Knows every harmonic shift in the terrace ring', 'Carries spare air-ward charms in his belt'],
      money: { income: 130, rent: 24, savings: 320 },
      routine: [{ days: EVERY_DAY, from: hm(7), to: hm(18), at: 'spireward.gate', doing: 'checking portal ring alignment' }],
    },
    {
      id: 'sabine',
      name: 'Sabine Kestrel',
      descriptor: 'a bright-eyed crystalwright dusted with quartz',
      pronouns: 'she',
      age: 29,
      traits: ['ambitious', 'easygoing'],
      home: 'spireward.homes',
      bio: 'Cuts focus lenses and rigs lift-sigil rings for Highspire’s timber Aether-Barques.',
      facts: ['Prefers brass fittings over iron every time', 'Hums tuning notes while polishing quartz'],
      money: { income: 125, rent: 22, savings: 290 },
      routine: [{ days: WEEKDAYS, from: hm(8), to: hm(18), at: 'foundry.workshop', doing: 'grinding focus crystals' }],
    },
    {
      id: 'tomas',
      name: 'Tomas Alder',
      descriptor: 'a tavern alembic-master with rolled sleeves',
      pronouns: 'he',
      age: 41,
      traits: ['warm', 'easygoing'],
      home: 'spireward.homes',
      bio: 'Brews warm spiced elixirs over rune-heated copper coils at The Luminous Alembic.',
      facts: ['Feeds every scholar coming off night watch', 'Keeps a ledger of Aurelia expedition recipes'],
      money: { income: 118, rent: 20, savings: 310 },
      routine: [{ days: EVERY_DAY, from: hm(7), to: hm(22), at: 'foundry.tavern', doing: 'simmering saffron broth' }],
    },
  ],
  ties: [
    ['vespera', 'orion', 74, 62],
    ['orion', 'sabine', 62, 55],
    ['sabine', 'tomas', 66, 58],
    ['vespera', 'tomas', 58, 50],
  ],
  wants: [
    {
      id: 'highspire.cross',
      who: 'orion',
      text: 'escort a curious newcomer through the Aether-Gate to Aurelia',
      how: { kind: 'friend' },
      life: { fact: 'Orion Vale saves a front place at the Aether-Gate Terrace whenever {player} visits.' },
    },
  ],
  currency: { id: 'guild-crowns', code: 'GC', name: 'Guild Crowns', symbol: 'GC', position: 'suffix', decimals: 0, space: true },
  items: [
    {
      id: 'guild-loaf',
      label: 'Spiced guild loaf',
      price: 4,
      tags: ['food', 'snack', 'sold:groceries'],
      effects: { stats: { 'need.food': 34, 'need.fun': 6 } },
      description: 'Warm cardamom bread baked beside the alembic coils.',
    },
    {
      id: 'focus-quartz',
      label: 'Cut focus quartz',
      price: 18,
      tags: ['material', 'material:glass', 'building-material', 'sold:gear'],
      description: 'Clear resonant crystal used in lantern conduits and portal arches.',
    },
  ],
  jobs: [
    {
      id: 'highspire.scribe',
      title: 'Collegium Archivist',
      placeId: 'spireward.collegium',
      wagePerHour: 11,
      shifts: [{ days: WEEKDAYS, from: hm(8), to: hm(16) }],
      skill: 'skill.magic',
      hiring: 0.9,
      description: 'Catalog rune diagrams, ley-spire logs and Aurelia surveys.',
    },
    {
      id: 'highspire.keeper',
      title: 'Gate Attendant',
      placeId: 'spireward.gate',
      wagePerHour: 10,
      shifts: [{ days: EVERY_DAY, from: hm(9), to: hm(17) }],
      skill: 'skill.charisma',
      hiring: 0.85,
      description: 'Check traveller air-wards and keep the terrace rings tuned.',
    },
    {
      id: 'highspire.wright',
      title: 'Crystalwright',
      placeId: 'foundry.workshop',
      wagePerHour: 12,
      shifts: [{ days: EVERY_DAY, from: hm(8), to: hm(16) }],
      skill: 'skill.fitness',
      hiring: 0.85,
      description: 'Bind brass conduit channels and polish lens crystals.',
    },
  ],
  voices: [
    {
      id: 'vespera',
      style: 'Measured, bright scholar who draws diagrams in the air with a brass stylus.',
      likes: ['steady resonance', 'well-bound ledgers'],
      dislikes: ['unwarded sky crossings', 'cracked lenses'],
      topics: ['Aurelia Moon-Sanctum', 'Air Ward seals'],
      samples: ['Hold the ring quiet for two breaths — the crystal always answers politeness.'],
    },
    {
      id: 'orion',
      style: 'Calm, welcoming watchman who checks straps and lanterns before speaking.',
      likes: ['clear departures', 'warm broth after watch'],
      dislikes: ['rushed crossings', 'loose brass bolts'],
      topics: ['the Aether-Gate Terrace', 'Aether-Barque arrivals'],
      samples: ['Step straight through the blue band — Aurelia feels lighter than you expect.'],
    },
  ],
  backgrounds: [
    {
      id: 'highspire.apprentice',
      label: 'Arcane Apprentice',
      description: 'You spent evenings copying ward rings inside the Collegium.',
      stats: { 'skill.magic': 28 },
    },
    {
      id: 'highspire.artificer',
      label: 'Lens Artificer',
      description: 'Steady hands with brass chisels, mortarless stone and crystal seams.',
      stats: { 'skill.fitness': 22, 'skill.charisma': 14 },
    },
  ],
  shops: [
    { id: 'highspire.shop-food', tag: 'shop:groceries', title: 'The Luminous Alembic', subtitle: 'Broths, tarts and spiced loaves', kind: 'items' },
    { id: 'highspire.shop-gear', tag: 'shop:gear', title: 'Quartz & Brass Guildhouse', subtitle: 'Crystals, wards and fittings', kind: 'items' },
  ],
  intro:
    'Lantern crystals hum softly down Spireward’s ashlar lanes as dawn catches the ley-line spires above Highspire. Beyond the collegium courtyard, the Aether-Gate Terrace glows faint cyan — a steady archway across to Aurelia Moon-Sanctum.',
  memory: 'Moved into No. 4 Lantern Turret in Highspire.',
};

export const highspire: ModDefinition = {
  id: 'highspire',
  name: 'Highspire',
  version: '0.1.0',
  description:
    'Arcane-Industrial realm: Renaissance masonry, ley-line crystal spires, Guild Arcana air-wards, Aether-Barques and a twin-world moon portal.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: { power: '^0.1.0', water: '^0.1.0', magic: '^0.1.0', spacecraft: '^0.1.0', scenes: '^0.1.0' },
  conflicts: [
    'city',
    'town',
    'aldermere',
    'wrenfield',
    'farlight',
    'stone-hearth',
    'ironbridge',
    'new-foundry',
    'oakridge',
    'brassworks',
    'sunreach',
    'glimmerfell',
    'phone',
    'internet',
    'drones',
  ],
  tags: ['setting', 'alternate-history', 'arcane-industrial', 'age:renaissance', 'timeline:arcane-industrial'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'highspire',
        name: 'Highspire Ley-Line Relay',
        districts: ['spireward', 'foundry-arch'],
        each: 6,
        stations: [{ id: 'highspire.ley', kind: 'ley-spire', name: 'Crown Ley-Line Spire', mw: 18, to: 'spireward' }],
      });
    }
    if (api.isLoaded('water')) {
      api.registry<WaterDef>('water-nets').add({
        id: 'highspire',
        name: 'Ward-Purified Highland Cisterns',
        districts: ['spireward', 'foundry-arch'],
        from: { kind: 'reservoir', name: 'the highland snowmelt spring' },
        works: { name: 'the crystal filter cisterns', powered: 'spireward' },
        tower: { name: 'the Spireward brass cistern', hours: 14, at: 'spireward' },
        sewage: { name: 'the stone drainage vaults', powered: 'foundry-arch' },
      });
    }
    registerEraCore(api, SPEC);
    api.scenario({
      id: 'highspire.tower',
      label: 'No. 4 Lantern Turret',
      quickStart: 'Start in Highspire',
      description: 'Begin beneath ley-line crystal spires with Guild Arcana lessons and an active portal to Aurelia Moon-Sanctum.',
      tags: ['alternate-history', 'arcane-industrial'],
      setup: setupEraWorld(SPEC),
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'highspire.rules',
      worldName: 'Highspire',
      era: 'renaissance',
      tone: 'bright arcane-industrial craft city: rune-bonded masonry, brass conduits, ley-line spires and moon-sanctum voyages',
      domainSuffix: '.spire',
      loreSummary: 'Highspire runs on ley-line crystal spires, ward-purified cisterns, Guild Arcana and Aether-Barques rather than coal or silicon.',
      allowedTopics: ['ley-lines', 'crystals', 'Aether-Gate', 'Aurelia', 'brass', 'air-ward', 'guilds'],
      forbiddenConcepts: ['smartphone', 'fossil fuel', 'coal smoke', 'plastic', 'social media'],
      maxAutoSites: 0,
    });
  },
};
