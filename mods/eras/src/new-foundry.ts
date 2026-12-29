// New Foundry: 2nd Industrial Revolution steel & electric city with early skyscrapers, streetcars, electric grid, telephone exchange and radiator heat.
import { hm, type District, type ModDefinition, type Place, type WorldRulesDef } from '@lifesim/engine';
import type { GridDef } from '@lifesim/mod-power';
import type { ArtBible } from '@lifesim/mod-scenes';
import type { WaterDef } from '@lifesim/mod-water';
import { STEELWORKS_GAOL } from './gaols';
import { EVERY_DAY, registerEraCore, setupEraWorld, WEEKDAYS, type EraPackBootstrap } from './helpers';

const HOME = 'exchange.flat';
const DISTRICTS: District[] = [
  {
    id: 'exchange',
    name: 'Exchange Square',
    x: 0,
    y: 0,
    description: 'Early steel skyscrapers, streetcar tracks, bright arc lamps and the telephone exchange.',
  },
  { id: 'steelworks', name: 'Steelworks', x: 1.6, y: 0.4, description: 'Bessemer converters, rail sidings, riveted girders and brick powerhouses.' },
];
const PLACES: Place[] = [
  {
    id: HOME,
    name: 'Exchange Walk-Up 3B',
    district: 'exchange',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['home', 'bed', 'kitchen', 'shower'],
    description: 'High plaster ceilings, humming cast-iron radiators and knob-and-tube incandescent lights.',
    public: false,
    owner: 'player',
  },
  {
    id: 'exchange.tower',
    name: 'Bessemer Tower & Exchange',
    district: 'exchange',
    kind: 'office',
    viewpoint: 'interior',
    tags: ['work', 'library', 'telegraph'],
    description: 'Ten floors of riveted steel frame, brass elevators and switchboard operators.',
    hours: { open: hm(7), close: hm(20), days: WEEKDAYS },
    public: true,
  },
  {
    id: 'exchange.counter',
    name: 'Streetcar Lunch Counter',
    district: 'exchange',
    kind: 'cafe',
    viewpoint: 'interior',
    tags: ['cafe', 'shop:groceries'],
    description: 'Marble counters, percolator coffee, cherry sodas and morning newspapers.',
    hours: { open: hm(6), close: hm(22), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'steelworks.yard',
    name: 'Steel & Hardware Emporium',
    district: 'steelworks',
    kind: 'shop',
    viewpoint: 'interior',
    tags: ['shop:smith', 'shop:gear', 'workshop'],
    description: 'Steel I-beams, porcelain insulators, riveted tanks and heavy work boots.',
    hours: { open: hm(7), close: hm(18), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'steelworks.rail',
    name: 'Central Rail Yard',
    district: 'steelworks',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['outdoors', 'park', 'work'],
    description: 'Steel girders waiting on flatcars beneath clanking gantry cranes.',
    public: true,
  },
  {
    id: 'exchange.homes',
    name: 'Exchange Apartments',
    district: 'exchange',
    kind: 'home',
    tags: ['home'],
    description: 'Brick-and-limestone apartment blocks along the streetcar line.',
    public: false,
    hidden: true,
  },
];

const ART_BIBLE: ArtBible = {
  id: 'new-foundry',
  style: 'painterly illustration of a bustling 1905 steel-and-electric city, crisp morning sunlight and brass streetcars',
  palette: 'limestone, deep brick, structural steel grey, warm tungsten bulbs, streetcar amber',
  light: {
    morning: 'golden sunlight cutting between early steel towers',
    day: 'bright urban sky over rail yards',
    evening: 'warm glowing office grids and street lamps',
    night: 'bright arc lamps along glistening tram rails',
  },
  sky: { clear: 'crisp blue sky', grey: 'overcast industrial sky', wet: 'wet granite streets mirroring tram lamps' },
  avoid: 'smartphones, flatscreen TVs, modern glass curtain skyscrapers, spaceships, magic',
};

const SPEC: EraPackBootstrap = {
  jail: STEELWORKS_GAOL,
  prefix: 'new-foundry',
  startHour: 8,
  worldKit: 'industrial',
  techAge: 'electric',
  worldProfile: {
    id: 'pack.new-foundry',
    eraFamily: 'industrial',
    label: '1920s Electric & Steel',
    packId: 'new-foundry',
    capabilities: { screens: 'magic-lantern', comms: 'telegraph' },
    atmosphere: {
      soundscape: 'steam-foundry',
      ambientTintHex: '#e4ddd2',
      accentHex: '#b45309',
      signPrimaryHex: '#334155',
      signTrimHex: '#eab308',
      screenGlowHex: '#fbbf24',
      floorHex: '#6b5b4b',
      wallHex: '#b5a292',
      trimHex: '#374151',
      ceilingHex: '#4b5563',
      rugHex: '#7f1d1d',
      wallFinish: 'stone',
      floorKind: 'boards',
    },
  },
  districts: DISTRICTS,
  places: PLACES,
  home: HOME,
  startMoney: 260,
  startingInventory: { groceries: 2, coffee: 1 },
  startingSkills: { 'skill.engineering': 14, 'skill.fitness': 18 },
  gasNet: {
    id: 'new-foundry-gas',
    name: 'New Foundry Coal-Gas Co.',
    districts: ['exchange', 'steelworks'],
    source: { kind: 'gasworks', name: 'Steelworks Gasometers', at: 'steelworks' },
  },
  residents: [
    {
      id: 'clara',
      name: 'Clara Novak',
      descriptor: 'a chief switchboard operator with neat pinned hair',
      pronouns: 'she',
      age: 31,
      traits: ['hardworking', 'warm'],
      home: 'exchange.homes',
      bio: 'Connects every call on Exchange Square without ever tangling a cord.',
      facts: ['Knows the city’s best coffee is at the Streetcar Counter', 'Studies electrical engineering at night'],
      money: { income: 160, rent: 42, savings: 380 },
      routine: [{ days: WEEKDAYS, from: hm(8), to: hm(17), at: 'exchange.tower', doing: 'patching telephone trunk lines' }],
    },
    {
      id: 'victor',
      name: 'Victor Reyes',
      descriptor: 'a steel ironworker carrying a rivet bag',
      pronouns: 'he',
      age: 35,
      traits: ['ambitious', 'hardworking'],
      home: 'exchange.homes',
      bio: 'Walks riveted steel beams six floors above the tram bells.',
      facts: ['Helped raise Bessemer Tower', 'Collects blueprints for suspension bridges'],
      money: { income: 175, rent: 40, savings: 410 },
      routine: [{ days: WEEKDAYS, from: hm(7), to: hm(16), at: 'steelworks.rail', doing: 'rigging steel girders' }],
    },
    {
      id: 'ruby',
      name: 'Ruby Patel',
      descriptor: 'a brisk lunch-counter owner in a crisp white cap',
      pronouns: 'she',
      age: 28,
      traits: ['easygoing', 'warm'],
      home: 'exchange.homes',
      bio: 'Feeds the whole exchange between streetcar chimes.',
      facts: ['Never runs out of hot coffee', 'Buys eggs straight from the early train'],
      money: { income: 150, rent: 36, savings: 320 },
      routine: [{ days: EVERY_DAY, from: hm(6), to: hm(19), at: 'exchange.counter', doing: 'pouring percolator coffee' }],
    },
    {
      id: 'oscar',
      name: 'Oscar Lind',
      descriptor: 'a dynamo electrician wearing rubber gloves',
      pronouns: 'he',
      age: 40,
      traits: ['bookish', 'curious'],
      home: 'exchange.homes',
      bio: 'Wires knob-and-tube lighting and keeps the early electric grid steady.',
      facts: ['Swears electricity will replace every gas lamp inside ten years', 'Tests fuse blocks personally'],
      money: { income: 170, rent: 38, savings: 490 },
      routine: [{ days: WEEKDAYS, from: hm(8), to: hm(17), at: 'steelworks.yard', doing: 'checking porcelain insulators' }],
    },
  ],
  ties: [
    ['clara', 'ruby', 65, 55],
    ['victor', 'oscar', 60, 45],
    ['clara', 'oscar', 55, 50],
  ],
  wants: [
    {
      id: 'new-foundry.coffee',
      who: 'victor',
      text: 'find a regular to talk girders with over coffee',
      how: { kind: 'friend' },
      life: { fact: 'Victor Reyes counts {player} among his Exchange Square friends.' },
    },
  ],
  currency: { id: 'dollars', code: 'USD', name: 'Dollars', symbol: '$', position: 'prefix', decimals: 2, space: false },
  items: [
    {
      id: 'lunch-plate',
      label: 'Counter lunch plate',
      price: 0.45,
      tags: ['food', 'served', 'sold:groceries'],
      effects: { stats: { 'need.food': 44, 'need.fun': 6 } },
      description: 'Roast beef, mash and hot gravy.',
    },
    {
      id: 'porcelain-fuse',
      label: 'Porcelain fuse box',
      price: 2.5,
      tags: ['material', 'material:parts', 'sold:gear'],
      description: 'Early glass-and-porcelain breaker kit.',
    },
    {
      id: 'steel-wrench',
      label: 'Forged spanner',
      price: 1.8,
      tags: ['tool', 'tool:fixing', 'sold:smith'],
      description: 'Heavy drop-forged girder wrench.',
    },
  ],
  jobs: [
    {
      id: 'new-foundry.riveter',
      title: 'Structural Ironworker',
      placeId: 'steelworks.rail',
      wagePerHour: 14,
      shifts: [{ days: WEEKDAYS, from: hm(7), to: hm(15) }],
      skill: 'skill.fitness',
      hiring: 0.85,
      description: 'Raise and rivet steel girders on the rail yard.',
    },
    {
      id: 'new-foundry.operator',
      title: 'Switchboard Operator',
      placeId: 'exchange.tower',
      wagePerHour: 12,
      shifts: [{ days: WEEKDAYS, from: hm(8), to: hm(16) }],
      skill: 'skill.charisma',
      hiring: 0.8,
      description: 'Patch telephone calls and telegrams inside Bessemer Tower.',
    },
    {
      id: 'new-foundry.counter',
      title: 'Lunch Counter Server',
      placeId: 'exchange.counter',
      wagePerHour: 10,
      shifts: [{ days: EVERY_DAY, from: hm(7), to: hm(15) }],
      skill: 'skill.cooking',
      hiring: 0.9,
      description: 'Pour coffee and serve the streetcar rush.',
    },
  ],
  voices: [
    {
      id: 'clara',
      style: 'Crisp, polite switchboard operator who wraps up with “line is clear”.',
      likes: ['smooth calls', 'hot percolator coffee'],
      dislikes: ['crossed wires', 'impatient callers'],
      topics: ['Exchange Square', 'electric arc lamps'],
      samples: ['One moment while I ring that through — line is clear.'],
    },
    {
      id: 'victor',
      style: 'Bold, loud over rivet noise, and laughs easily at heights.',
      likes: ['riveted steel', 'strong coffee'],
      dislikes: ['loose bolts', 'high crosswinds'],
      topics: ['Bessemer Tower', 'streetcar schedules'],
      samples: ['Wait till you see the view from the sixth girder — whole city lights up at dusk.'],
    },
  ],
  backgrounds: [
    {
      id: 'new-foundry.electrician',
      label: 'Dynamo Hand',
      description: 'You know porcelain knobs, copper wire and live busbars.',
      stats: { 'skill.engineering': 28 },
    },
    {
      id: 'new-foundry.clerk',
      label: 'Exchange Clerk',
      description: 'Sharp with ledgers, tram lines and busy switchboards.',
      stats: { 'skill.charisma': 25 },
    },
  ],
  shops: [
    {
      id: 'new-foundry.shop-food',
      tag: 'shop:groceries',
      title: 'Streetcar Counter',
      subtitle: 'Fresh coffee, pies and daily plates',
      kind: 'items',
    },
    { id: 'new-foundry.shop-gear', tag: 'shop:gear', title: 'Steel & Hardware', subtitle: 'Electrical fittings and forged tools', kind: 'items' },
  ],
  skills: [{ id: 'skill.engineering', label: 'Steel & Electrical' }],
  intro:
    'Welcome to New Foundry. Streetcar bells echo between riveted steel towers, electric arc lamps hum along Exchange Square, and the cast-iron radiator in your walk-up ticks warmly awake.',
  memory: 'Moved into Exchange Walk-Up 3B in New Foundry.',
};

export const newFoundry: ModDefinition = {
  id: 'new-foundry',
  name: 'New Foundry',
  version: '0.1.0',
  description:
    'Second Industrial Revolution city: riveted steel skyscrapers, streetcars, early electric grid, coal-gas works, telephone exchange and radiator heat.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: { jail: '^0.1.0', power: '^0.1.0', water: '^0.1.0', bank: '^0.1.0', scenes: '^0.1.0' },
  conflicts: [
    'city',
    'town',
    'aldermere',
    'wrenfield',
    'farlight',
    'stone-hearth',
    'ironbridge',
    'oakridge',
    'brassworks',
    'sunreach',
    'highspire',
    'glimmerfell',
    'phone',
    'internet',
    'drones',
    'spacecraft',
    'magic',
  ],
  tags: ['setting', 'industrial', 'historical', 'age:electric'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'new-foundry',
        name: 'New Foundry Electric',
        districts: ['exchange', 'steelworks'],
        each: 6,
        stations: [
          { id: 'new-foundry.coal', kind: 'coal', name: 'Central Steam-Dynamo Station', mw: 14, to: 'steelworks' },
          { id: 'new-foundry.hydro', kind: 'hydro', name: 'Foundry Falls Hydro', mw: 8, to: 'exchange' },
        ],
      });
    }
    if (api.isLoaded('water')) {
      api.registry<WaterDef>('water-nets').add({
        id: 'new-foundry',
        name: 'New Foundry Water',
        districts: ['exchange', 'steelworks'],
        from: { kind: 'reservoir', name: 'the high ridge reservoir' },
        works: { name: 'the brick filter house', powered: 'steelworks' },
        tower: { name: 'the steel standpipe tower', hours: 12, at: 'exchange' },
        sewage: { name: 'the lower river works', powered: 'steelworks' },
      });
    }
    registerEraCore(api, SPEC);
    api.scenario({
      id: 'new-foundry.walkup',
      label: 'Exchange Walk-Up 3B',
      quickStart: 'Start in Exchange Square',
      description: 'Begin in a radiator-heated brick apartment amid steel towers, streetcars, dynamos and the telephone exchange.',
      tags: ['industrial', 'historical'],
      setup: setupEraWorld(SPEC),
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'new-foundry.rules',
      worldName: 'New Foundry',
      era: 'electric',
      tone: 'turn-of-the-century booming steel city: optimism, electricity, rail freight and bustling cafés',
      domainSuffix: '.foundry',
      loreSummary:
        'New Foundry is a 2nd Industrial Revolution city built on steel frames, electric dynamos, coal-gas mains and telephone switchboards.',
      allowedTopics: ['steel', 'electricity', 'streetcars', 'telephone', 'skyscrapers', 'radiators', 'rail', 'coffee'],
      forbiddenConcepts: ['smartphone', 'internet', 'computer', 'spaceship', 'robot', 'laser', 'magic'],
      maxAutoSites: 0,
    });
  },
};
