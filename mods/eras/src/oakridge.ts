// Oakridge 1978: 3rd Industrial Revolution pre-digital town with CRT TVs, payphones, copper plumbing, window AC and gas/electric mains.
import { hm, type District, type ModDefinition, type Place, type WorldRulesDef } from '@lifesim/engine';
import type { GridDef } from '@lifesim/mod-power';
import type { ArtBible } from '@lifesim/mod-scenes';
import type { WaterDef } from '@lifesim/mod-water';
import { EVERY_DAY, registerEraCore, setupEraWorld, WEEKDAYS, type EraPackBootstrap } from './helpers';

const HOME = 'maple.ranch';
const DISTRICTS: District[] = [
  { id: 'maple', name: 'Maple Lane', x: 0, y: 0, description: 'Ranch homes, window AC units, copper plumbing, station wagons and shade trees.' },
  {
    id: 'plaza',
    name: 'Oakridge Plaza',
    x: 1.5,
    y: 0.3,
    description: 'Neon diner signs, a glass payphone booth, hardware store and public library.',
  },
];
const PLACES: Place[] = [
  {
    id: HOME,
    name: '112 Maple Lane',
    district: 'maple',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['home', 'bed', 'kitchen', 'shower', 'tv', 'cottage'],
    description: 'A mid-century ranch house with drywall rooms, copper pipes, a window AC unit and a warm CRT television.',
    public: false,
    owner: 'player',
  },
  {
    id: 'plaza.diner',
    name: 'Starlight Diner',
    district: 'plaza',
    kind: 'cafe',
    viewpoint: 'interior',
    tags: ['cafe', 'shop:groceries'],
    description: 'Chrome booths, bottomless coffee, jukebox singles and a glass payphone booth by the door.',
    hours: { open: hm(6), close: hm(23), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'plaza.hardware',
    name: 'Oakridge Lumber & Hardware',
    district: 'plaza',
    kind: 'shop',
    viewpoint: 'interior',
    tags: ['shop:gear', 'shop:smith', 'workshop'],
    description: 'Plywood sheets, drywall mud, copper elbows, PVC glue and corded power drills.',
    hours: { open: hm(8), close: hm(18), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'plaza.library',
    name: 'Oakridge Library & Bowling',
    district: 'plaza',
    kind: 'library',
    viewpoint: 'interior',
    tags: ['library', 'study:skill.electronics', 'bar'],
    description: 'Microfiche readers, early mainframes in the annex, wood lanes and league trophies.',
    hours: { open: hm(9), close: hm(21), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'maple.park',
    name: 'Cedar Creek Park',
    district: 'maple',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['park', 'outdoors'],
    description: 'Wide lawns, picnic pavilions and maple trees along the creek.',
    public: true,
  },
  {
    id: 'maple.homes',
    name: 'Maple Lane Houses',
    district: 'maple',
    kind: 'home',
    tags: ['home'],
    description: 'Quiet split-level and ranch houses along Maple Lane.',
    public: false,
    hidden: true,
  },
];

const ART_BIBLE: ArtBible = {
  id: 'oakridge',
  style: 'warm 1978 35mm film photograph of a suburban mid-century town, natural golden light and gentle grain',
  palette: 'avocado, mustard, cedar siding, warm chrome, red vinyl booths and sky blue',
  light: {
    morning: 'crisp sunny suburb morning with sprinklers on lawns',
    day: 'bright afternoon light on wide asphalt',
    evening: 'pastel dusk and glowing neon diner sign',
    night: 'sodium streetlights and warm TV flicker behind curtains',
  },
  sky: { clear: 'clear summer sky', grey: 'flat autumn cloud', wet: 'rain shining on station wagons and diner chrome' },
  avoid: 'smartphones, flatscreen monitors, drones, futuristic skylines, magic',
};

const SPEC: EraPackBootstrap = {
  prefix: 'oakridge',
  startHour: 8,
  techAge: 'digital',
  worldProfile: {
    id: 'pack.oakridge',
    eraFamily: 'modern',
    label: 'Mid-Century Ranch Suburb',
    packId: 'oakridge',
    capabilities: { screens: 'widescreen-tv', comms: 'cellular' },
    atmosphere: {
      soundscape: 'modern-city',
      ambientTintHex: '#f5ebd6',
      accentHex: '#d97706',
      signPrimaryHex: '#4b5563',
      signTrimHex: '#f59e0b',
      screenGlowHex: '#60a5fa',
      floorHex: '#b68652',
      wallHex: '#f4ecd8',
      trimHex: '#6b4423',
      ceilingHex: '#faf6ee',
      rugHex: '#2f855a',
      wallFinish: 'panel',
      floorKind: 'boards',
    },
  },
  districts: DISTRICTS,
  places: PLACES,
  home: HOME,
  startMoney: 520,
  startingInventory: { groceries: 2, quarters: 4 },
  startingSkills: { 'skill.electronics': 14, 'skill.driving': 20 },
  gasNet: {
    id: 'oakridge-gas',
    name: 'Oakridge Natural Gas',
    districts: ['maple', 'plaza'],
    source: { kind: 'regulator', name: 'Oakridge Gas Regulator', at: 'plaza' },
  },
  residents: [
    {
      id: 'diane',
      name: 'Diane Brooks',
      descriptor: 'a diner waitress with a pencil behind her ear',
      pronouns: 'she',
      age: 34,
      traits: ['warm', 'hardworking'],
      home: 'maple.homes',
      bio: 'Runs the morning shift at the Starlight and saves quarters for the jukebox.',
      facts: ['Leaves the payphone door propped open in summer', 'Loves late-night bowling'],
      money: { income: 240, rent: 75, savings: 620 },
      routine: [{ days: EVERY_DAY, from: hm(7), to: hm(16), at: 'plaza.diner', doing: 'pouring diner coffee' }],
    },
    {
      id: 'gary',
      name: 'Gary Miller',
      descriptor: 'a hardware clerk in a plaid shirt',
      pronouns: 'he',
      age: 46,
      traits: ['easygoing', 'hardworking'],
      home: 'maple.homes',
      bio: 'Can cut drywall straight by eye and fix any leaky copper elbow.',
      facts: ['Knows every homeowner on Maple Lane', 'Swears by corded steel drills'],
      money: { income: 290, rent: 80, savings: 940 },
      routine: [{ days: EVERY_DAY, from: hm(8), to: hm(18), at: 'plaza.hardware', doing: 'sorting copper pipe fittings' }],
    },
    {
      id: 'linda',
      name: 'Linda Sato',
      descriptor: 'a librarian carrying punched-card decks',
      pronouns: 'she',
      age: 30,
      traits: ['bookish', 'curious'],
      home: 'maple.homes',
      bio: 'Runs the town archive and the shiny new terminal in the library annex.',
      facts: ['Maintains the local radio club logbook', 'Lends cassette tapes to regulars'],
      money: { income: 280, rent: 78, savings: 780 },
      routine: [{ days: WEEKDAYS, from: hm(9), to: hm(17), at: 'plaza.library', doing: 'feeding punch cards into the annex reader' }],
    },
    {
      id: 'ray',
      name: 'Ray Ortiz',
      descriptor: 'a TV repairman with a leather tool case',
      pronouns: 'he',
      age: 38,
      traits: ['ambitious', 'curious'],
      home: 'maple.homes',
      bio: 'Fixes flickering CRTs, window AC compressors and rotary phones.',
      facts: ['Keeps spare vacuum tubes in his wagon', 'Bowl-captain every Thursday night'],
      money: { income: 270, rent: 72, savings: 710 },
      routine: [
        { days: EVERY_DAY, from: hm(9), to: hm(13), at: 'plaza.hardware', doing: 'picking up solder and fuses' },
        { days: EVERY_DAY, from: hm(14), to: hm(20), at: 'plaza.library', doing: 'reading wiring schematics' },
      ],
    },
  ],
  ties: [
    ['diane', 'gary', 70, 55],
    ['linda', 'ray', 65, 55],
    ['diane', 'linda', 55, 50],
  ],
  wants: [
    {
      id: 'oakridge.diner',
      who: 'ray',
      text: 'make a buddy for Thursday bowling nights',
      how: { kind: 'friend' },
      life: { fact: 'Ray Ortiz saves a lane ticket for {player} every Thursday.' },
    },
  ],
  currency: { id: 'dollars', code: 'USD', name: 'Dollars', symbol: '$', position: 'prefix', decimals: 2, space: false },
  items: [
    {
      id: 'diner-pancakes',
      label: 'Stack of pancakes',
      price: 2.25,
      tags: ['food', 'served', 'sold:groceries'],
      effects: { stats: { 'need.food': 46, 'need.fun': 7 } },
      description: 'Buttermilk pancakes with maple syrup.',
    },
    { id: 'quarters', label: 'Roll of quarters', price: 1, tags: ['misc', 'sold:groceries'], description: 'Handy for payphones and the jukebox.' },
    {
      id: 'cassette-tape',
      label: 'Mixtape cassette',
      price: 3.5,
      tags: ['misc', 'sold:gear'],
      effects: { stats: { 'need.fun': 12 } },
      description: 'Ninety minutes of chrome-tape favourites.',
    },
  ],
  jobs: [
    {
      id: 'oakridge.diner',
      title: 'Diner Cook',
      placeId: 'plaza.diner',
      wagePerHour: 11,
      shifts: [{ days: EVERY_DAY, from: hm(7), to: hm(15) }],
      skill: 'skill.cooking',
      hiring: 0.9,
      description: 'Flip pancakes and refill mugs under the chrome hoods.',
    },
    {
      id: 'oakridge.hardware',
      title: 'Hardware Clerk',
      placeId: 'plaza.hardware',
      wagePerHour: 12,
      shifts: [{ days: EVERY_DAY, from: hm(9), to: hm(17) }],
      skill: 'skill.electronics',
      hiring: 0.85,
      description: 'Cut plywood, match copper fittings and test power drills.',
    },
    {
      id: 'oakridge.library',
      title: 'Library Assistant',
      placeId: 'plaza.library',
      wagePerHour: 13,
      shifts: [{ days: WEEKDAYS, from: hm(10), to: hm(18) }],
      skill: 'skill.electronics',
      hiring: 0.75,
      description: 'Shelve books and mind the punch-card terminal.',
    },
  ],
  voices: [
    {
      id: 'diane',
      style: 'Warm, upbeat mid-century diner server who calls regulars “hun”.',
      likes: ['jukebox singles', 'tidy booths'],
      dislikes: ['burned coffee', 'jammed coin slots'],
      topics: ['Thursday bowling', 'Maple Lane'],
      samples: ['Fresh pot just finished, hun — want pancakes or the usual?'],
    },
    {
      id: 'ray',
      style: 'Easygoing tinkerer who smells faintly of rosin solder and taps CRT cabinets gently.',
      likes: ['clean copper elbows', 'vacuum tubes'],
      dislikes: ['fuzzy sync', 'tripped breakers'],
      topics: ['window AC units', 'ham radio'],
      samples: ['Give it a light tap on the side — nine times out of ten it’s just a warm tube.'],
    },
  ],
  backgrounds: [
    {
      id: 'oakridge.tech',
      label: 'Radio & TV Tinkerer',
      description: 'You can diagnose a fuzzy CRT or tripped breaker in minutes.',
      stats: { 'skill.electronics': 28 },
    },
    { id: 'oakridge.driver', label: 'Route Driver', description: 'You know every plaza and creek road around town.', stats: { 'skill.driving': 28 } },
  ],
  shops: [
    { id: 'oakridge.shop-food', tag: 'shop:groceries', title: 'Starlight Diner', subtitle: 'Pancakes, burgers and coffee', kind: 'items' },
    { id: 'oakridge.shop-gear', tag: 'shop:gear', title: 'Oakridge Hardware', subtitle: 'Copper, PVC, drywall and corded tools', kind: 'items' },
  ],
  skills: [{ id: 'skill.electronics', label: 'Electronics' }],
  intro:
    'Welcome to Oakridge, 1978. The window AC hums softly against the warm morning, your CRT TV glows with the news, and down at the Starlight Diner the payphone booth gleams in the sun.',
  memory: 'Moved into 112 Maple Lane in Oakridge.',
  hasPhone: true,
};

export const oakridge: ModDefinition = {
  id: 'oakridge',
  name: 'Oakridge 1978',
  version: '0.1.0',
  description:
    'Third Industrial Revolution mid-century town: CRT TVs, payphones, copper plumbing, drywall, window AC and natural-gas/electric mains.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: { jail: '^0.1.0', power: '^0.1.0', water: '^0.1.0', bank: '^0.1.0', scenes: '^0.1.0', spacecraft: '^0.1.0' },
  conflicts: [
    'city',
    'town',
    'aldermere',
    'wrenfield',
    'farlight',
    'stone-hearth',
    'ironbridge',
    'new-foundry',
    'brassworks',
    'sunreach',
    'highspire',
    'glimmerfell',
    'internet',
    'drones',
    'magic',
  ],
  tags: ['setting', 'historical', 'industrial', 'age:digital'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'oakridge',
        name: 'Oakridge Power & Light',
        districts: ['maple', 'plaza'],
        each: 7,
        stations: [
          { id: 'oakridge.coal', kind: 'coal', name: 'Oakridge Thermal Station', mw: 16, to: 'plaza' },
          { id: 'oakridge.nuclear', kind: 'nuclear', name: 'Cedar Ridge Reactor', mw: 18, to: 'maple', far: 3 },
        ],
      });
    }
    if (api.isLoaded('water')) {
      api.registry<WaterDef>('water-nets').add({
        id: 'oakridge',
        name: 'Oakridge Municipal Water',
        districts: ['maple', 'plaza'],
        from: { kind: 'reservoir', name: 'Cedar Creek reservoir' },
        works: { name: 'Oakridge waterworks', powered: 'plaza' },
        tower: { name: 'the Plaza water tower', hours: 14, at: 'plaza' },
        sewage: { name: 'Creek Bend treatment plant', powered: 'maple' },
      });
    }
    registerEraCore(api, SPEC);
    api.scenario({
      id: 'oakridge.ranch',
      label: '112 Maple Lane',
      quickStart: 'Start on Maple Lane',
      description: 'Begin in a pre-digital mid-century ranch house with copper pipes, window AC, CRT TV and gas/electric mains.',
      tags: ['historical', 'industrial'],
      setup: setupEraWorld(SPEC),
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'oakridge.rules',
      worldName: 'Oakridge 1978',
      era: 'digital',
      tone: 'pre-internet late-1970s suburb: diners, payphones, cassette tapes, vinyl booths and DIY garages',
      domainSuffix: '.oak',
      loreSummary:
        'Oakridge 1978 is a 3rd Industrial Revolution town built around drywall ranch homes, copper plumbing, natural gas, CRT TVs and early electronics.',
      allowedTopics: ['TV', 'payphone', 'bowling', 'hardware', 'copper', 'cassette', 'diner', 'cars', 'radio'],
      forbiddenConcepts: ['smartphone', 'social media', 'AI chatbot', 'spaceship', 'laser', 'magic'],
      maxAutoSites: 0,
    });
  },
};
