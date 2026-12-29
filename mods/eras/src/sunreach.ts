// Sunreach: Solarpunk / Bio-Industrial alternate-history pack running on 100% clean solar, wind & hydro microgrids,
// mass timber, living sedum roofs and cooperative greenbelt workshops — zero coal and zero gasworks.
import { QUIET_HOUSE } from './amends';
import { hm, type District, type ModDefinition, type Place, type WorldRulesDef } from '@lifesim/engine';
import type { GridDef } from '@lifesim/mod-power';
import type { ArtBible } from '@lifesim/mod-scenes';
import type { WaterDef } from '@lifesim/mod-water';
import { EVERY_DAY, registerEraCore, setupEraWorld, WEEKDAYS, type EraPackBootstrap } from './helpers';

const HOME = 'canopy.loft';
const DISTRICTS: District[] = [
  {
    id: 'canopy',
    name: 'Canopy Quarter',
    x: 0,
    y: 0,
    description: 'Cross-laminated mass-timber apartments, living sedum roofs, bike paths and solar awnings.',
  },
  {
    id: 'greenbelt',
    name: 'Greenbelt Commons',
    x: 1.5,
    y: 0.3,
    description: 'Terraced rainwater gardens, open-air seed markets and the hilltop Solstice Observatory.',
  },
];

const PLACES: Place[] = [
  {
    id: HOME,
    name: 'Solstice Timber Loft',
    district: 'canopy',
    kind: 'home',
    viewpoint: 'interior',
    tags: ['home', 'bed', 'kitchen', 'shower', 'tv', 'cottage'],
    description: 'Warm laminated spruce walls, DC solar microgrid outlets, sunlit herb boxes and a mossy living roof overhead.',
    public: false,
    owner: 'player',
  },
  {
    id: 'canopy.commons',
    name: 'Seed & Kettle Commons',
    district: 'canopy',
    kind: 'cafe',
    viewpoint: 'interior',
    tags: ['cafe', 'library', 'shop:groceries'],
    description: 'A glass-roofed café sharing heirloom seed packets, sourdough loaves and community tool schedules.',
    hours: { open: hm(6), close: hm(22), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'canopy.atelier',
    name: 'Glulam & Repair Atelier',
    district: 'canopy',
    kind: 'shop',
    viewpoint: 'interior',
    tags: ['shop:gear', 'shop:smith', 'workshop'],
    description: 'Shared woodshop, DC battery servicing, solar glass shingles and modular timber connectors.',
    hours: { open: hm(8), close: hm(19), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'greenbelt.market',
    name: 'Greenbelt Co-op Market',
    district: 'greenbelt',
    kind: 'shop',
    viewpoint: 'exterior',
    tags: ['outdoors', 'park', 'shop:groceries'],
    description: 'Shaded stalls bursting with orchard fruit, rainwater greens and woven baskets under solar pergolas.',
    hours: { open: hm(7), close: hm(20), days: EVERY_DAY },
    public: true,
  },
  {
    id: 'greenbelt.observatory',
    name: 'Solstice Observatory',
    district: 'greenbelt',
    kind: 'park',
    viewpoint: 'exterior',
    tags: ['outdoors', 'park', 'launch-site', 'breathers', 'safe-house'],
    description: 'Hilltop sky-chart deck and reusable launch pad framed by wind turbines and meadow terraces.',
    public: true,
  },
  {
    id: 'canopy.homes',
    name: 'Canopy Terraces',
    district: 'canopy',
    kind: 'home',
    tags: ['home'],
    description: 'Neighbourhood timber homes shaded by climbing vines and photovoltaic louvres.',
    public: false,
    hidden: true,
  },
];

const ART_BIBLE: ArtBible = {
  id: 'sunreach',
  style: 'luminous painterly solarpunk illustration, curved mass timber, lush living roofs, clean glass pavilions and blue sky',
  palette: 'warm spruce timber, meadow sage, sunlit gold, sky cerulean, terracotta accents and clean glass white',
  light: {
    morning: 'golden sun glittering across solar canopies and dew-covered sedum roofs',
    day: 'bright crisp daylight through dappled vine pergolas',
    evening: 'amber sunset catching wind turbine blades and terrace lanterns',
    night: 'calm indigo sky dotted with soft warm DC microgrid lights',
  },
  sky: {
    clear: 'vivid azure sky with high fair-weather clouds',
    grey: 'gentle mist over green roofs',
    wet: 'gleaming timber and brimming rainwater beds',
  },
  avoid: 'coal smog, oil derricks, dystopian grime, neon clutter, concrete brutalism',
};

const SPEC: EraPackBootstrap = {
  jail: QUIET_HOUSE,
  prefix: 'sunreach',
  startHour: 8,
  worldKit: 'solarpunk',
  techAge: 'connected',
  techTimeline: 'solarpunk',
  worldProfile: {
    id: 'pack.sunreach',
    eraFamily: 'modern',
    label: 'Solarpunk Canopy Town',
    packId: 'sunreach',
    capabilities: { screens: 'holo-wall', comms: 'holo-net' },
    atmosphere: {
      soundscape: 'orbital-hum',
      ambientTintHex: '#dcfce7',
      accentHex: '#10b981',
      signPrimaryHex: '#064e3b',
      signTrimHex: '#34d399',
      screenGlowHex: '#34d399',
      floorHex: '#c7d9b7',
      wallHex: '#ecfdf5',
      trimHex: '#047857',
      ceilingHex: '#f0fdf4',
      rugHex: '#10b981',
      wallFinish: 'panel',
      floorKind: 'tiles',
    },
  },
  districts: DISTRICTS,
  places: PLACES,
  home: HOME,
  startMoney: 240,
  startingInventory: { 'sun-loaf': 2, 'solar-cell': 1 },
  startingSkills: { 'skill.cooking': 16, 'skill.charisma': 14 },
  residents: [
    {
      id: 'kora',
      name: 'Kora Solis',
      descriptor: 'a timber architect with sawdust on her linen apron',
      pronouns: 'she',
      age: 34,
      traits: ['warm', 'ambitious'],
      home: 'canopy.homes',
      bio: 'Designs curved glulam pavilions and living roofs across Canopy Quarter.',
      facts: ['Swears by passive cooling and sedum insulation', 'Runs Saturday repair nights at the atelier'],
      money: { income: 145, rent: 24, savings: 380 },
      routine: [{ days: WEEKDAYS, from: hm(8), to: hm(17), at: 'canopy.atelier', doing: 'sketching glulam arch joints' }],
    },
    {
      id: 'milo',
      name: 'Milo Park',
      descriptor: 'a grid steward wearing a woven sun hat',
      pronouns: 'he',
      age: 31,
      traits: ['curious', 'hardworking'],
      home: 'canopy.homes',
      bio: 'Balances Sunreach’s solar, wind and hydro microgrid storage without a single barrel of fuel.',
      facts: ['Tracks river levels and afternoon gusts by heart', 'Helps neighbours wire rooftop solar shingles'],
      money: { income: 138, rent: 22, savings: 350 },
      routine: [{ days: EVERY_DAY, from: hm(8), to: hm(16), at: 'greenbelt.observatory', doing: 'checking wind and solar telemetry' }],
    },
    {
      id: 'zara',
      name: 'Zara Okafor',
      descriptor: 'a baker and seed-library keeper',
      pronouns: 'she',
      age: 38,
      traits: ['warm', 'easygoing'],
      home: 'canopy.homes',
      bio: 'Tends the heirloom seed drawer while pulling warm sourdough from a solar oven.',
      facts: ['Trades rosemary starters for workshop help', 'Hosts Sunday morning porch tea'],
      money: { income: 122, rent: 20, savings: 310 },
      routine: [{ days: EVERY_DAY, from: hm(6), to: hm(18), at: 'canopy.commons', doing: 'cataloguing heirloom seeds' }],
    },
    {
      id: 'ren',
      name: 'Ren Takahashi',
      descriptor: 'an orchard grower cycling with wooden crates',
      pronouns: 'they',
      age: 27,
      traits: ['curious', 'warm'],
      home: 'canopy.homes',
      bio: 'Brings bio-filtered terrace harvests into the Greenbelt Co-op Market every dawn.',
      facts: ['Grows figs directly beside the rainwater bioswale', 'Helps repair neighbours’ e-bikes'],
      money: { income: 118, rent: 19, savings: 280 },
      routine: [{ days: EVERY_DAY, from: hm(7), to: hm(16), at: 'greenbelt.market', doing: 'stacking orchard harvest crates' }],
    },
  ],
  ties: [
    ['kora', 'milo', 72, 66],
    ['milo', 'zara', 64, 60],
    ['zara', 'ren', 70, 68],
    ['kora', 'ren', 60, 58],
  ],
  wants: [
    {
      id: 'sunreach.build',
      who: 'kora',
      text: 'share a morning sketch session on mass timber and living roofs',
      how: { kind: 'friend' },
      life: { fact: 'Kora Solis keeps a spare cedar drafting stool for {player} at the Glulam Atelier.' },
    },
  ],
  currency: { id: 'sun-credits', code: 'SC', name: 'Sun Credits', symbol: 'SC', position: 'suffix', decimals: 0, space: true },
  items: [
    {
      id: 'sun-loaf',
      label: 'Solar-baked sourdough',
      price: 4,
      tags: ['food', 'snack', 'sold:groceries'],
      effects: { stats: { 'need.food': 36, 'need.fun': 6 } },
      description: 'Crisp rosemary loaf baked in a mirrored thermal oven.',
    },
    {
      id: 'solar-cell',
      label: 'Modular solar tile',
      price: 22,
      tags: ['material', 'material:glass', 'building-material', 'sold:gear'],
      description: 'Snap-in photovoltaic glass shingle wired for DC microgrids.',
    },
  ],
  jobs: [
    {
      id: 'sunreach.carpenter',
      title: 'Timber & Repair Wright',
      placeId: 'canopy.atelier',
      wagePerHour: 12,
      shifts: [{ days: WEEKDAYS, from: hm(8), to: hm(16) }],
      skill: 'skill.fitness',
      hiring: 0.9,
      description: 'Mill glulam joints, mend shared tools and wire solar canopies.',
    },
    {
      id: 'sunreach.steward',
      title: 'Commons Steward',
      placeId: 'canopy.commons',
      wagePerHour: 11,
      shifts: [{ days: EVERY_DAY, from: hm(8), to: hm(16) }],
      skill: 'skill.charisma',
      hiring: 0.9,
      description: 'Pour herbal tea and curate the community seed archive.',
    },
    {
      id: 'sunreach.grower',
      title: 'Terrace Grower',
      placeId: 'greenbelt.market',
      wagePerHour: 10,
      shifts: [{ days: EVERY_DAY, from: hm(7), to: hm(15) }],
      skill: 'skill.cooking',
      hiring: 0.9,
      description: 'Tend rainwater beds and run morning harvest stalls.',
    },
  ],
  voices: [
    {
      id: 'kora',
      style: 'Enthusiastic, practical maker who pats timber walls affectionately.',
      likes: ['mass timber', 'pollinator roofs', 'well-kept tools'],
      dislikes: ['single-use plastic', 'wasted shade'],
      topics: ['glulam arches', 'living roof meadows'],
      samples: ['Spruce breathes with the weather — you’ll never hear a steel echo in here.'],
    },
    {
      id: 'milo',
      style: 'Cheerful systems thinker who checks wind direction before answering.',
      likes: ['clear noon sun', 'fresh river runoff'],
      dislikes: ['dead batteries', 'smokestacks'],
      topics: ['the renewable microgrid', 'Solstice Observatory'],
      samples: ['Wind and hydro have us at 110% reserve tonight — great day to charge everything.'],
    },
  ],
  backgrounds: [
    {
      id: 'sunreach.builder',
      label: 'Mass-Timber Maker',
      description: 'You know glulam pegs, solar roof flashing and sedum drainage mats.',
      stats: { 'skill.fitness': 24 },
    },
    {
      id: 'sunreach.ecologist',
      label: 'Terrace Botanist',
      description: 'Skilled at rainwater bioswales, composting and seed keeping.',
      stats: { 'skill.cooking': 22, 'skill.charisma': 14 },
    },
  ],
  shops: [
    { id: 'sunreach.shop-food', tag: 'shop:groceries', title: 'Greenbelt Co-op Market', subtitle: 'Orchard fruit, bread and tea', kind: 'items' },
    { id: 'sunreach.shop-gear', tag: 'shop:gear', title: 'Glulam & Repair Atelier', subtitle: 'Timber, solar tiles and tools', kind: 'items' },
  ],
  intro:
    'Morning sun warms the sedum roof overhead and trickles power straight into the DC microgrid. Below your loft, cyclists coast past herb gardens toward the Greenbelt market, while the hilltop wind turbines turn smoothly beside Solstice Observatory.',
  memory: 'Moved into Solstice Timber Loft in Canopy Quarter.',
};

export const sunreach: ModDefinition = {
  id: 'sunreach',
  name: 'Sunreach',
  version: '0.1.0',
  description:
    'Solarpunk alternate history: 100% solar, wind and hydro power, mass-timber housing, living roofs, local mesh comms and zero fossil fuel.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: {
    jail: '^0.1.0',
    power: '^0.1.0',
    water: '^0.1.0',
    phone: '^0.1.0',
    internet: '^0.1.0',
    drones: '^0.1.0',
    spacecraft: '^0.1.0',
    scenes: '^0.1.0',
  },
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
    'highspire',
    'glimmerfell',
    'magic',
  ],
  tags: ['setting', 'solarpunk', 'alternate-history', 'age:connected', 'timeline:solarpunk'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'sunreach',
        name: 'Sunreach Renewable Microgrid',
        districts: ['canopy', 'greenbelt'],
        buried: ['canopy', 'greenbelt'],
        each: 6,
        stations: [
          { id: 'sunreach.solar', kind: 'solar', name: 'Terrace Solar Field', mw: 14, to: 'canopy' },
          { id: 'sunreach.wind', kind: 'wind', name: 'Ridge Wind Collective', mw: 12, to: 'greenbelt' },
          { id: 'sunreach.hydro', kind: 'hydro', name: 'Meadow Brook Hydro', mw: 10, to: 'canopy' },
        ],
      });
    }
    if (api.isLoaded('water')) {
      api.registry<WaterDef>('water-nets').add({
        id: 'sunreach',
        name: 'Terraced Rainwater & Bio-Filter Net',
        districts: ['canopy', 'greenbelt'],
        from: { kind: 'reservoir', name: 'the terraced rainwater catchment' },
        works: { name: 'the reed-bed bio-filter works', powered: 'canopy' },
        tower: { name: 'the timber cistern tower', hours: 16, at: 'greenbelt' },
        sewage: { name: 'the wetland reclamation ponds', powered: 'greenbelt' },
      });
    }
    registerEraCore(api, SPEC);
    api.scenario({
      id: 'sunreach.loft',
      label: 'Solstice Timber Loft',
      quickStart: 'Start in Sunreach',
      description: 'Begin in a clean solarpunk town powered solely by solar, wind and hydro with mass-timber homes and living roofs.',
      tags: ['solarpunk', 'alternate-history'],
      setup: setupEraWorld(SPEC),
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'sunreach.rules',
      worldName: 'Sunreach',
      era: 'connected',
      tone: 'warm optimistic solarpunk town: mass timber, living roofs, clean renewable microgrids, co-op gardens and open skies',
      domainSuffix: '.sun',
      loreSummary:
        'Sunreach runs exclusively on solar, wind and hydro power, rainwater bio-filtration, mass-timber construction and shared repair ateliers.',
      allowedTopics: ['solar', 'wind', 'mass timber', 'living roof', 'seeds', 'cycling', 'cooperative', 'observatory'],
      forbiddenConcepts: ['coal smoke', 'oil spill', 'gasworks', 'magic spell'],
      maxAutoSites: 0,
    });
  },
};
