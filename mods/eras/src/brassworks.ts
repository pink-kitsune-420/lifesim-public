// Brassworks: Steampunk alternate-history pack combining steam power, coal-gas works, brass clockwork frames,
// telegraph comms and airship docks — with ZERO digital electronics or silicon.
import { hm, type District, type ModDefinition, type Place, type WorldRulesDef } from '@lifesim/engine';
import type { GridDef } from '@lifesim/mod-power';
import type { ArtBible } from '@lifesim/mod-scenes';
import type { WaterDef } from '@lifesim/mod-water';
import { EVERY_DAY, registerEraCore, setupEraWorld, WEEKDAYS, type EraPackBootstrap } from './helpers';

const HOME = 'clockward.loft';
const DISTRICTS: District[] = [
  {
    id: 'clockward',
    name: 'Clockward',
    x: 0,
    y: 0,
    description: 'Brass-riveted arcades, ticking tower gears, coal-gas globes and pneumatic message tubes.',
  },
  { id: 'airdock', name: 'Airdock', x: 1.5, y: 0.4, description: 'Iron mooring masts, verdigris copper hangars and drifting passenger dirigibles.' },
];
const PLACES: Place[] = [
  {
    id: HOME,
    name: 'No. 7 Brass Loft',
    district: 'clockward',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['home', 'bed', 'kitchen', 'shower', 'cottage'],
    description: 'Riveted iron beams, burnished brass pressure gauges, a copper-piped bath and warm gas sconces.',
    public: false,
    owner: 'player',
  },
  {
    id: 'clockward.guild',
    name: 'Horology & Pneumatic Guild',
    district: 'clockward',
    kind: 'office',
    viewpoint: 'interior',
    tags: ['workshop', 'library', 'telegraph', 'work'],
    description: 'Giant escapement wheels, pneumatic brass cylinders and clicking telegraph dispatches.',
    hours: { open: hm(7), close: hm(20), days: WEEKDAYS },
    public: true,
  },
  {
    id: 'clockward.teahouse',
    name: 'The Copper Kettle',
    district: 'clockward',
    kind: 'cafe',
    viewpoint: 'interior',
    tags: ['cafe', 'bar', 'shop:groceries'],
    description: 'Steam-hissing espresso samovars, cardamom scones and tinkers comparing pocket chronometers.',
    hours: { open: hm(7), close: hm(22), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'airdock.bazaar',
    name: 'Brass & Gear Bazaar',
    district: 'airdock',
    kind: 'shop',
    viewpoint: 'interior',
    tags: ['shop:gear', 'shop:smith', 'workshop'],
    description: 'Spools of copper tubing, brass rivets, goggles, valves and spare clockwork springs.',
    hours: { open: hm(8), close: hm(19), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'airdock.field',
    name: 'Dirigible Mooring Field',
    district: 'airdock',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['park', 'outdoors', 'work'],
    description: 'Tall copper mooring towers catching the breeze above canvas airship slips.',
    public: true,
  },
  {
    id: 'clockward.homes',
    name: 'Clockward Terraces',
    district: 'clockward',
    kind: 'home',
    tags: ['home'],
    description: 'Copper-domed townhomes overlooking the central escapement square.',
    public: false,
    hidden: true,
  },
];

const ART_BIBLE: ArtBible = {
  id: 'brassworks',
  style: 'rich painterly steampunk illustration, burnished brass, verdigris copper domes, warm gaslight and billowing steam',
  palette: 'brass gold, dark iron, verdigris teal, warm mahogany, cream steam and amber gas glow',
  light: {
    morning: 'amber sun catching copper domes and moored dirigibles',
    day: 'bright sky streaked with white steam vents',
    evening: 'golden dusk lighting brass gauges and gas globes',
    night: 'indigo sky alive with gas lamps and airship beacons',
  },
  sky: { clear: 'crisp sky with distant airship sails', grey: 'soft silver cloud', wet: 'gleaming riveted brass under warm rain' },
  avoid: 'silicon chips, smartphones, neon cyberpunk, plastic, modern cars',
};

const SPEC: EraPackBootstrap = {
  prefix: 'brassworks',
  startHour: 8,
  techAge: 'steam',
  techTimeline: 'steampunk',
  districts: DISTRICTS,
  places: PLACES,
  home: HOME,
  startMoney: 190,
  startingInventory: { groceries: 2, 'brass-cogs': 2 },
  startingSkills: { 'skill.clockwork': 16, 'skill.charisma': 12 },
  gasNet: {
    id: 'brassworks-gas',
    name: 'Clockward Coal-Gas Guild',
    districts: ['clockward', 'airdock'],
    source: { kind: 'gasworks', name: 'Clockward Coal-Gas Works', at: 'clockward' },
  },
  residents: [
    {
      id: 'beatrice',
      name: 'Beatrice Vance',
      descriptor: 'a master horologist wearing brass loupe spectacles',
      pronouns: 'she',
      age: 39,
      traits: ['bookish', 'ambitious'],
      home: 'clockward.homes',
      bio: 'Tunes the city’s great mainspring clock and designs pneumatic switches.',
      facts: ['Insists electronics are an unnecessary fad', 'Drinks spiced samovar tea every hour'],
      money: { income: 145, rent: 32, savings: 390 },
      routine: [{ days: WEEKDAYS, from: hm(8), to: hm(18), at: 'clockward.guild', doing: 'calibrating brass escapements' }],
    },
    {
      id: 'felix',
      name: 'Felix Mercer',
      descriptor: 'an airship rigger in a brass-buckled coat',
      pronouns: 'he',
      age: 30,
      traits: ['curious', 'easygoing'],
      home: 'clockward.homes',
      bio: 'Handles mooring lines and repairs torn dirigible envelopes.',
      facts: ['Knows every wind current above the Mooring Field', 'Keeps spare copper rivets in his cuffs'],
      money: { income: 120, rent: 26, savings: 260 },
      routine: [{ days: EVERY_DAY, from: hm(7), to: hm(16), at: 'airdock.field', doing: 'checking dirigible mooring cables' }],
    },
    {
      id: 'nadia',
      name: 'Nadia Finch',
      descriptor: 'a teahouse brewer tending a copper samovar',
      pronouns: 'she',
      age: 33,
      traits: ['warm', 'hardworking'],
      home: 'clockward.homes',
      bio: 'Turns steam pressure into the best spiced tea in Clockward.',
      facts: ['Built the teahouse bell tube herself', 'Knows every guild secret before noon'],
      money: { income: 115, rent: 24, savings: 310 },
      routine: [{ days: EVERY_DAY, from: hm(7), to: hm(21), at: 'clockward.teahouse', doing: 'steaming cardamom tea' }],
    },
    {
      id: 'gideon',
      name: 'Gideon Thorne',
      descriptor: 'a gearsmith with soot and brass filings on his gloves',
      pronouns: 'he',
      age: 44,
      traits: ['hardworking', 'warm'],
      home: 'clockward.homes',
      bio: 'Casts bronze valves, rivets iron frames and trades airship parts.',
      facts: ['Never sells a cracked pressure gauge', 'Wears triple-lens goggles'],
      money: { income: 135, rent: 28, savings: 350 },
      routine: [{ days: EVERY_DAY, from: hm(8), to: hm(19), at: 'airdock.bazaar', doing: 'polishing brass valves' }],
    },
  ],
  ties: [
    ['beatrice', 'gideon', 70, 55],
    ['felix', 'nadia', 60, 55],
    ['beatrice', 'nadia', 55, 50],
  ],
  wants: [
    {
      id: 'brassworks.tea',
      who: 'felix',
      text: 'meet someone keen to swap wind tales over tea',
      how: { kind: 'friend' },
      life: { fact: 'Felix Mercer invites {player} out to the Mooring Field whenever a ship docks.' },
    },
  ],
  currency: { id: 'crowns', code: 'CRN', name: 'Brass crowns', symbol: 'cr', position: 'suffix', decimals: 0, space: true },
  items: [
    {
      id: 'samovar-tea',
      label: 'Cup of spiced samovar tea',
      price: 3,
      tags: ['drink', 'served', 'sold:groceries'],
      effects: { stats: { 'need.food': 12, 'need.energy': 14, 'need.fun': 8 } },
      description: 'Steamed under brass pressure with cardamom.',
    },
    {
      id: 'brass-cogs',
      label: 'Tin of brass cogs',
      price: 9,
      tags: ['material', 'material:parts', 'sold:gear', 'sold:smith'],
      description: 'Precision-cut gears for clockwork frames and valves.',
    },
    {
      id: 'brass-goggles',
      label: 'Tinker’s brass goggles',
      price: 16,
      tags: ['tool', 'tool:fixing', 'sold:gear'],
      description: 'Swivel loupe lenses for riveting and watchwork.',
    },
  ],
  jobs: [
    {
      id: 'brassworks.horologist',
      title: 'Guild Horologist',
      placeId: 'clockward.guild',
      wagePerHour: 12,
      shifts: [{ days: WEEKDAYS, from: hm(8), to: hm(16) }],
      skill: 'skill.clockwork',
      hiring: 0.8,
      description: 'Tune mainsprings, pneumatic tubes and telegraph switches.',
    },
    {
      id: 'brassworks.rigger',
      title: 'Airdock Rigger',
      placeId: 'airdock.field',
      wagePerHour: 10,
      shifts: [{ days: EVERY_DAY, from: hm(7), to: hm(15) }],
      skill: 'skill.fitness',
      hiring: 0.9,
      description: 'Moor dirigibles and hoist brass trusses.',
    },
    {
      id: 'brassworks.brewer',
      title: 'Samovar Brewer',
      placeId: 'clockward.teahouse',
      wagePerHour: 9,
      shifts: [{ days: EVERY_DAY, from: hm(9), to: hm(17) }],
      skill: 'skill.cooking',
      hiring: 0.85,
      description: 'Pour spiced pressure-steamed tea at The Copper Kettle.',
    },
  ],
  voices: [
    {
      id: 'beatrice',
      style: 'Precise, witty horologist who checks her pocket chronometer mid-sentence.',
      likes: ['balanced mainsprings', 'spiced samovar tea'],
      dislikes: ['tarnished brass', 'sluggish valves'],
      topics: ['Clockward gears', 'pneumatic lines'],
      samples: ['Give it three ticks past the chime — brass never rushes for anyone.'],
    },
    {
      id: 'felix',
      style: 'Breezy sky-hand full of wind tales who glances skyward while speaking.',
      likes: ['clear tailwinds', 'copper domes'],
      dislikes: ['slack mooring cables', 'thick fog'],
      topics: ['airship schedules', 'the Mooring Field'],
      samples: ['East wind’s up! Mail dirigible will clear the spire ten minutes early.'],
    },
  ],
  backgrounds: [
    {
      id: 'brassworks.tinker',
      label: 'Clockwork Tinker',
      description: 'You grew up around brass cogs, rivets and humming gauges.',
      stats: { 'skill.clockwork': 28 },
    },
    {
      id: 'brassworks.aviator',
      label: 'Dirigible Hand',
      description: 'Steady balance on high mooring masts and copper domes.',
      stats: { 'skill.fitness': 26 },
    },
  ],
  shops: [
    { id: 'brassworks.shop-food', tag: 'shop:groceries', title: 'The Copper Kettle', subtitle: 'Samovar tea, scones and warm pies', kind: 'items' },
    { id: 'brassworks.shop-gear', tag: 'shop:gear', title: 'Brass & Gear Bazaar', subtitle: 'Cogs, goggles, valves and rivets', kind: 'items' },
  ],
  skills: [{ id: 'skill.clockwork', label: 'Clockwork & Brass' }],
  intro:
    'Morning chimes roll out from Clockward’s great mainspring tower. Steam plumes rise past verdigris copper domes, gas lamps hiss along the brass arcade, and a dirigible drifts silently into the Airdock. No silicon here — only steam, brass and clever hands.',
  memory: 'Moved into No. 7 Brass Loft in Clockward.',
};

export const brassworks: ModDefinition = {
  id: 'brassworks',
  name: 'Brassworks',
  version: '0.1.0',
  description:
    'Steampunk alternate history: high steam, coal-gas works, brass clockwork frames, telegraph comms and airship docks — no digital silicon.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: { power: '^0.1.0', water: '^0.1.0', magic: '^0.1.0', scenes: '^0.1.0' },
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
    'phone',
    'internet',
    'drones',
    'spacecraft',
  ],
  tags: ['setting', 'steampunk', 'alternate-history', 'age:steam', 'timeline:steampunk'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'brassworks',
        name: 'Clockward Steam & Pneumatic',
        districts: ['clockward', 'airdock'],
        each: 5,
        stations: [{ id: 'brassworks.coal', kind: 'coal', name: 'Grand Steam Condenser', mw: 14, to: 'clockward' }],
      });
    }
    if (api.isLoaded('water')) {
      api.registry<WaterDef>('water-nets').add({
        id: 'brassworks',
        name: 'Clockward Cistern Works',
        districts: ['clockward', 'airdock'],
        from: { kind: 'reservoir', name: 'the highland aqueduct' },
        works: { name: 'the brass pump hall', powered: 'clockward' },
        tower: { name: 'the copper pressure sphere', hours: 12, at: 'clockward' },
        sewage: { name: 'the lower brass sluices', powered: 'airdock' },
      });
    }
    registerEraCore(api, SPEC);
    api.scenario({
      id: 'brassworks.loft',
      label: 'No. 7 Brass Loft',
      quickStart: 'Start in Clockward',
      description: 'Begin in a brass-framed loft where coal-gas lamps, telegraph keys and dirigible masts rule instead of silicon.',
      tags: ['steampunk', 'alternate-history'],
      setup: setupEraWorld(SPEC),
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'brassworks.rules',
      worldName: 'Brassworks',
      era: 'steampunk',
      tone: 'wondrous alternate-history brass-and-steam city: horology, dirigibles, coal-gas globes and guild pride',
      domainSuffix: '.brass',
      loreSummary:
        'Brassworks follows the Steampunk timeline: high steam, coal gas, brass clockwork frames, telegraph offices and airships, without silicon computers.',
      allowedTopics: ['brass', 'clockwork', 'steam', 'dirigibles', 'coal-gas', 'telegraph', 'copper', 'gears', 'tea'],
      forbiddenConcepts: ['smartphone', 'internet', 'microchip', 'silicon', 'plastic', 'drone', 'spaceship'],
      maxAutoSites: 0,
    });
  },
};
