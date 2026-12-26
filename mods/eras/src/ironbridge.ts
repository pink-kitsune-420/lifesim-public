// Ironbridge: 1st Industrial Revolution brick mill town with coal-gas works, gasometers, gas street lamps, telegraph poles and steam cranes.
import { hm, type District, type ModDefinition, type Place, type WorldRulesDef } from '@lifesim/engine';
import type { GridDef } from '@lifesim/mod-power';
import type { ArtBible } from '@lifesim/mod-scenes';
import type { WaterDef } from '@lifesim/mod-water';
import { EVERY_DAY, registerEraCore, setupEraWorld, WEEKDAYS, type EraPackBootstrap } from './helpers';

const HOME = 'millgate.terrace';
const DISTRICTS: District[] = [
  { id: 'millgate', name: 'Millgate', x: 0, y: 0, description: 'Soot-darkened brick terraces, iron foundries and flickering gas street lamps.' },
  { id: 'wharfside', name: 'Wharfside', x: 1.5, y: 0.3, description: 'Canal locks, coal barges, timber yards and the telegraph wire office.' },
];
const PLACES: Place[] = [
  {
    id: HOME,
    name: 'No. 14 Foundry Row',
    district: 'millgate',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['home', 'bed', 'kitchen', 'shower', 'cottage'],
    description: 'A snug brick terrace lit by brass coal-gas mantles with a cast-iron range.',
    public: false,
    owner: 'player',
  },
  {
    id: 'millgate.foundry',
    name: 'Ironbridge Mill & Foundry',
    district: 'millgate',
    kind: 'office',
    viewpoint: 'interior',
    tags: ['workshop', 'work'],
    description: 'Cast-iron columns, wrought-iron beams, steam boilers and clattering belt looms.',
    hours: { open: hm(6), close: hm(20), days: WEEKDAYS },
    public: true,
  },
  {
    id: 'millgate.tavern',
    name: 'The Brass Boiler',
    district: 'millgate',
    kind: 'pub',
    viewpoint: 'interior',
    tags: ['bar', 'cafe', 'shop:groceries'],
    description: 'Steam-warmed ale, beef pies and coal-dust news beneath yellow gas lamps.',
    hours: { open: hm(10), close: hm(23), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'wharfside.telegraph',
    name: 'Telegraph & Post Office',
    district: 'wharfside',
    kind: 'office',
    viewpoint: 'interior',
    tags: ['library', 'telegraph', 'work'],
    description: 'Clicking brass Morse keys, aqua-glass line insulators and chalkboards of dispatches.',
    hours: { open: hm(8), close: hm(18), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'wharfside.wharf',
    name: 'Coal Wharf & Stores',
    district: 'wharfside',
    kind: 'shop',
    viewpoint: 'exterior',
    tags: ['shop:smith', 'shop:gear', 'outdoors', 'park'],
    description: 'Barges of anthracite coal, iron rivets, timber cranes and sack barrows.',
    hours: { open: hm(7), close: hm(19), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'millgate.homes',
    name: 'Foundry Row Cottages',
    district: 'millgate',
    kind: 'home',
    tags: ['home'],
    description: 'Rows of brick workers’ terraces beside the mill.',
    public: false,
    hidden: true,
  },
];

const ART_BIBLE: ArtBible = {
  id: 'ironbridge',
  style: 'painterly illustration of an 1820s industrial canal town, warm coal-gas lamplight through crisp morning mist',
  palette: 'red mill brick, black cast iron, brass valves, slate roofs, canal green and amber gaslight',
  light: {
    morning: 'blue haze rising from brick boiler stacks',
    day: 'cool northern light over iron bridges',
    evening: 'amber gas street lamps flickering along brick terraces',
    night: 'deep soot sky with bright gas mantles and furnace glow',
  },
  sky: { clear: 'pale clear sky with distant steam plumes', grey: 'low coal-grey cloud', wet: 'slick cobbles reflecting warm gas lamps' },
  avoid: 'smartphones, neon, skyscrapers, plastic, cars, airplanes',
};

const SPEC: EraPackBootstrap = {
  prefix: 'ironbridge',
  startHour: 7,
  techAge: 'steam',
  districts: DISTRICTS,
  places: PLACES,
  home: HOME,
  startMoney: 140,
  startingInventory: { groceries: 2, coal: 2 },
  startingSkills: { 'skill.steamwork': 12, 'skill.fitness': 20 },
  gasNet: {
    id: 'ironbridge-gas',
    name: 'Ironbridge Coal-Gas Works',
    districts: ['millgate', 'wharfside'],
    source: { kind: 'gasworks', name: 'Ironbridge Coal-Gas Works', at: 'millgate' },
  },
  residents: [
    {
      id: 'hannah',
      name: 'Hannah Bell',
      descriptor: 'a foundry forewoman in a leather apron',
      pronouns: 'she',
      age: 36,
      traits: ['hardworking', 'ambitious'],
      home: 'millgate.homes',
      bio: 'Runs the riveting floor and keeps an eagle eye on the pressure gauges.',
      facts: ['Trained on the first iron arch bridge', 'Swears by Flemish-bond mill brick'],
      money: { income: 110, rent: 24, savings: 240 },
      routine: [{ days: WEEKDAYS, from: hm(7), to: hm(18), at: 'millgate.foundry', doing: 'checking boiler steam pressure' }],
    },
    {
      id: 'edwin',
      name: 'Edwin Shaw',
      descriptor: 'a telegraph clerk with ink-stained cuffs',
      pronouns: 'he',
      age: 29,
      traits: ['bookish', 'curious'],
      home: 'millgate.homes',
      bio: 'Sends dispatches down the canal line and hears every rumour first.',
      facts: ['Can tap twenty-two words a minute on the brass key', 'Collects railway timetables'],
      money: { income: 95, rent: 20, savings: 190 },
      routine: [{ days: EVERY_DAY, from: hm(8), to: hm(17), at: 'wharfside.telegraph', doing: 'tapping out canal dispatches' }],
    },
    {
      id: 'marta',
      name: 'Marta Croft',
      descriptor: 'the tavern keeper polishing brass taps',
      pronouns: 'she',
      age: 45,
      traits: ['warm', 'easygoing'],
      home: 'millgate.homes',
      bio: 'Pours warm stout and dries soaked stokers beside the iron stove.',
      facts: ['Runs The Brass Boiler with her sister', 'Knows every barge captain on the canal'],
      money: { income: 100, rent: 18, savings: 310 },
      routine: [{ days: EVERY_DAY, from: hm(10), to: hm(22), at: 'millgate.tavern', doing: 'serving pies under the gas lamps' }],
    },
    {
      id: 'arthur',
      name: 'Arthur Cole',
      descriptor: 'a gasworks lamplighter in a soot-streaked cap',
      pronouns: 'he',
      age: 32,
      traits: ['hardworking', 'easygoing'],
      home: 'millgate.homes',
      bio: 'Tends the coal retorts, checks street valves and lights the dusk mantles.',
      facts: ['Never skips a sniff-check at the gasometer valve', 'Hauls iron on a steam wagon'],
      money: { income: 88, rent: 20, savings: 150 },
      routine: [
        { days: EVERY_DAY, from: hm(7), to: hm(15), at: 'wharfside.wharf', doing: 'unloading coal barges' },
        { days: EVERY_DAY, from: hm(16), to: hm(21), at: 'millgate.tavern', doing: 'warming up after the round' },
      ],
    },
  ],
  ties: [
    ['hannah', 'arthur', 60, 45],
    ['edwin', 'marta', 55, 50],
    ['hannah', 'marta', 50, 45],
  ],
  wants: [
    {
      id: 'ironbridge.ale',
      who: 'arthur',
      text: 'share a warm pint after the lamplight round',
      how: { kind: 'friend' },
      life: { fact: 'Arthur Cole always saves {player} a seat near the stove.' },
    },
  ],
  currency: { id: 'shillings', code: 'SHG', name: 'Shillings', symbol: 's', position: 'suffix', decimals: 0, space: false },
  items: [
    {
      id: 'beef-pie',
      label: 'Hot beef pie',
      price: 4,
      tags: ['food', 'served', 'sold:groceries'],
      effects: { stats: { 'need.food': 38, 'need.fun': 5 } },
      description: 'Steaming flaky crust straight from the range.',
    },
    {
      id: 'coal-hod',
      label: 'Bucket of coal',
      price: 6,
      tags: ['fuel', 'sold:smith', 'sold:gear'],
      description: 'Anthracite lumps for boilers and grates.',
    },
    {
      id: 'rivet-hammer',
      label: 'Riveting hammer',
      price: 14,
      tags: ['tool', 'tool:hammer', 'tool:fixing', 'sold:smith'],
      description: 'Heavy iron peen hammer for steam frames.',
    },
  ],
  jobs: [
    {
      id: 'ironbridge.stoker',
      title: 'Boiler Stoker',
      placeId: 'millgate.foundry',
      wagePerHour: 8,
      shifts: [{ days: WEEKDAYS, from: hm(7), to: hm(15) }],
      skill: 'skill.steamwork',
      hiring: 0.85,
      description: 'Feed the coal boilers and keep iron steam cranes humming.',
    },
    {
      id: 'ironbridge.clerk',
      title: 'Telegraph Clerk',
      placeId: 'wharfside.telegraph',
      wagePerHour: 9,
      shifts: [{ days: EVERY_DAY, from: hm(9), to: hm(17) }],
      skill: 'skill.charisma',
      hiring: 0.7,
      description: 'Receive and post Morse dispatches along the line.',
    },
    {
      id: 'ironbridge.wharfhand',
      title: 'Wharf Hand',
      placeId: 'wharfside.wharf',
      wagePerHour: 7,
      shifts: [{ days: EVERY_DAY, from: hm(8), to: hm(16) }],
      skill: 'skill.fitness',
      hiring: 0.9,
      description: 'Hoist coal, bricks and iron plates off the barges.',
    },
  ],
  voices: [
    {
      id: 'hannah',
      style: 'Crisp, no-nonsense foundry boss who taps gauges with her knuckles.',
      likes: ['true rivets', 'dry anthracite'],
      dislikes: ['leaking valves', 'sloppy brick bond'],
      topics: ['boiler pressure', 'the iron bridge'],
      samples: ['Hear that steady thump? That’s a boiler earning its coal.'],
    },
    {
      id: 'edwin',
      style: 'Quick, newsy telegraph clerk who speaks in clipped sentences.',
      likes: ['clear wire weather', 'fresh ink'],
      dislikes: ['storm static', 'late barges'],
      topics: ['canal dispatches', 'new rail lines'],
      samples: ['Line cleared from the junction at six. Prices up, rain coming.'],
    },
  ],
  backgrounds: [
    {
      id: 'ironbridge.apprentice',
      label: 'Mill Apprentice',
      description: 'You know cast iron, rivets and the hiss of a good valve.',
      stats: { 'skill.steamwork': 24 },
    },
    {
      id: 'ironbridge.clerk',
      label: 'Signal Clerk',
      description: 'Quick ear for Morse code and tidy ledger handwriting.',
      stats: { 'skill.charisma': 22 },
    },
  ],
  shops: [
    { id: 'ironbridge.shop-food', tag: 'shop:groceries', title: 'The Brass Boiler Kitchen', subtitle: 'Hot pies, tea and provisions', kind: 'items' },
    { id: 'ironbridge.shop-iron', tag: 'shop:smith', title: 'Wharfside Ironmonger', subtitle: 'Coal, rivets and foundry tools', kind: 'items' },
  ],
  skills: [{ id: 'skill.steamwork', label: 'Steam & Ironwork' }],
  intro:
    'First morning in Ironbridge. Steam whistles blow across the brick mill yards, coal-gas lamps hiss low along Foundry Row, and the telegraph office clicks steadily down by the canal wharf.',
  memory: 'Moved to No. 14 Foundry Row in Ironbridge.',
};

export const ironbridge: ModDefinition = {
  id: 'ironbridge',
  name: 'Ironbridge',
  version: '0.1.0',
  description:
    'First Industrial Revolution mill town: brick foundries, coal-gas works & gasometers, gas street lamps, telegraph office and steam cranes.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: { power: '^0.1.0', water: '^0.1.0', scenes: '^0.1.0' },
  conflicts: [
    'city',
    'town',
    'aldermere',
    'wrenfield',
    'farlight',
    'stone-hearth',
    'new-foundry',
    'oakridge',
    'brassworks',
    'phone',
    'internet',
    'drones',
    'spacecraft',
    'magic',
  ],
  tags: ['setting', 'industrial', 'historical', 'age:steam'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'ironbridge',
        name: 'Ironbridge Steam & Telegraph',
        districts: ['millgate', 'wharfside'],
        each: 4,
        stations: [{ id: 'ironbridge.coal', kind: 'coal', name: 'Ironbridge Boiler House', mw: 12, to: 'millgate' }],
      });
    }
    if (api.isLoaded('water')) {
      api.registry<WaterDef>('water-nets').add({
        id: 'ironbridge',
        name: 'Ironbridge Pumping Works',
        districts: ['millgate', 'wharfside'],
        from: { kind: 'river', name: 'the canal basin' },
        works: { name: 'the steam pumping station', powered: 'millgate' },
        tower: { name: 'the cast-iron water tank', hours: 9, at: 'millgate' },
        sewage: { name: 'the brick canal outfall', powered: 'wharfside' },
      });
    }
    registerEraCore(api, SPEC);
    api.scenario({
      id: 'ironbridge.terrace',
      label: 'No. 14 Foundry Row',
      quickStart: 'Start in Millgate',
      description: 'Begin in a gaslit brick terrace next to the iron mill, coal-gas works and canal telegraph office.',
      tags: ['industrial', 'historical'],
      setup: setupEraWorld(SPEC),
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'ironbridge.rules',
      worldName: 'Ironbridge',
      era: 'steam',
      tone: 'early industrial canal town: coal, steam, cast iron, gaslight and telegraph news',
      domainSuffix: '.iron',
      loreSummary: 'Ironbridge is a 1st Industrial Revolution brick mill town powered by coal boilers, coal-gas works and telegraph wires.',
      allowedTopics: ['steam', 'iron', 'coal-gas', 'telegraph', 'canal', 'mills', 'bricks', 'foundries'],
      forbiddenConcepts: ['smartphone', 'internet', 'computer', 'plastic', 'spaceship', 'robot', 'laser', 'magic'],
      maxAutoSites: 0,
    });
  },
};
