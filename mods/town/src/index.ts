// Harrow Bay (T-704): a second setting, built only from mods. A fishing harbour with six residents, three jobs and
// a cottage. It uses the same actions as Linden City through place tags; the engine knows nothing about either.
import type { GridDef } from '@lifesim/mod-power';
import type { WaterDef } from '@lifesim/mod-water';
import type { FactionDef } from '@lifesim/mod-factions';
import type { AreaDef } from '@lifesim/mod-governments';
import { AREAS } from './areas';
import { GROUPS } from './groups';
import {
  hm,
  money,
  type Character,
  type CharacterPresetDef,
  type Game,
  type Id,
  type ModApi,
  type ModDefinition,
  type ShopDef,
  type WorldRulesDef,
} from '@lifesim/engine';
import {
  appearanceDescriptor,
  applyBackground,
  applyPlayerCustomizations,
  MONEY,
  OWN_HOUSE,
  NEEDS,
  pickTraits,
  routineSpot,
  type BackgroundDef,
  type Budget,
  type Sleep,
} from '@lifesim/mod-core-life';
import { AXES, initialAgendas, type WantDef } from '@lifesim/mod-social';
import type { JobDef, PayrollRule } from '@lifesim/mod-work';
import type { VoiceSheet } from '@lifesim/mod-core-life';
import type { BillDef } from '@lifesim/mod-bank';
import { COUPLES, DISTRICTS, HOME, ITEMS, JOBS, PLACES, RESIDENTS, SERVED_TEXT, SKILLS, TIES, VOICES, WANTS, type Resident } from './data';
import type { ArtBible } from '@lifesim/mod-scenes';
import { registerLanding } from './landing';
import { registerTownLines } from './lines';

export { HOME, RESIDENTS } from './data';
const START_MONEY = 520;
const RENT = 110;

/** Fridays are payday, Mondays rent day, like everywhere else core-life knows. */
function lifeFlags(r: Resident): { budget: Budget; sleep?: Sleep } {
  const budget: Budget = { income: r.money.income, payday: 4, rent: r.money.rent, rentDay: 0, daily: 5, mealOut: 9, mealHome: 3, outHour: 6 };
  return { budget, ...(r.sleep ? { sleep: r.sleep } : {}) };
}

function resident(r: Resident, t: number): Character {
  const c: Character = {
    id: r.id,
    name: r.name,
    descriptor: r.descriptor,
    pronouns: r.pronouns,
    age: r.age,
    lod: 'abstract',
    location: r.home,
    homeId: r.home,
    stats: { [MONEY]: r.money.savings },
    inventory: {},
    conditions: {},
    traits: r.traits,
    routine: r.routine,
    flags: { facts: r.facts, ...(r.secrets ? { secrets: r.secrets } : {}), ...lifeFlags(r) },
    bio: r.bio,
  };
  c.location = routineSpot(c, t)?.at ?? r.home;
  return c;
}

function acquaint(game: Game, a: Id, b: Id, fam: number, aff: number): void {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    game.setRelFlag(x, y, 'knowsName', true);
    game.setRelFlag(x, y, 'hasNumber', true);
    game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff });
  }
}

function registerBackgrounds(api: ModApi): void {
  const bgs = api.registry<BackgroundDef>('backgrounds');
  bgs.add({
    id: 'town.incomer',
    label: 'Down from the city',
    description: `You wanted somewhere quieter. ${money(START_MONEY)} and nobody here knows you yet.`,
  });
  bgs.add({
    id: 'town.harbour-born',
    label: 'Harbour born',
    description: `You grew up on these boats. Fit, handy on deck, ${money(300)}, and Bryn and Ffion remember you.`,
    money: 300,
    stats: { 'skill.fitness': 35, 'skill.seamanship': 25 },
    setup(game, who) {
      acquaint(game, who, 'bryn', 45, 35);
      acquaint(game, who, 'ffion', 50, 45);
    },
    intro: 'Ffion has left a pint of milk and a note on the step: "Welcome home. Rent Mondays."',
  });
  bgs.add({
    id: 'town.remote',
    label: 'Remote worker',
    description: `Good with computers, ${money(1400)} saved, and a laptop that needs better signal than the harbour gets.`,
    money: 1400,
    stats: { 'skill.computing': 40 },
    intro: 'One bar of signal by the window, none anywhere else.',
  });

  const presets = api.registry<CharacterPresetDef>('character-presets');
  presets.add({
    id: 'town.preset-coastal',
    label: 'Harbour Newcomer',
    tagline: 'Traded city noise for salt air and a crooked cottage.',
    bio: 'Came to Harrow Bay for a quieter pace, long walks on the quay, and honest work by the tide.',
    age: 26,
    pronouns: 'they',
    background: 'town.incomer',
    traits: ['curious', 'easygoing'],
    quirks: ['early riser', 'tea drinker'],
    appearance: { hair: 'short-dark', look: 'coat' },
    startingStats: { 'skill.cooking': 16, 'skill.fitness': 18 },
  });
  presets.add({
    id: 'town.preset-harbour',
    label: 'Harbour Born',
    tagline: 'Knows the boats, the tides, and half the cottages by heart.',
    bio: 'Grew up hauling creels and mending lines in Harrow Bay. Came back to see if the sea still fits.',
    age: 30,
    pronouns: 'he',
    background: 'town.harbour-born',
    traits: ['hardworking', 'warm'],
    quirks: ['weather eye', 'knows every tide'],
    appearance: { hair: 'shaved', look: 'tattoos' },
    startingStats: { 'skill.fitness': 36, 'skill.seamanship': 28 },
  });
  presets.add({
    id: 'town.preset-remote',
    label: 'Coastal Freelancer',
    tagline: 'Laptop by the harbour window, hunting for decent signal.',
    bio: 'Moved to the coast with savings and remote clients, trying to balance deadlines with harbour life.',
    age: 28,
    pronouns: 'she',
    background: 'town.remote',
    traits: ['bookish', 'ambitious'],
    quirks: ['signal hunter', 'coffee pot on all morning'],
    appearance: { hair: 'blond-bun', look: 'glasses' },
    startingStats: { 'skill.computing': 42, 'skill.charisma': 15 },
  });

  const shops = api.registry<ShopDef>('shops');
  shops.add({
    id: 'town.shop-store',
    tag: 'shop:groceries',
    title: 'Harbour Store',
    subtitle: 'Groceries, oatcakes and daily supplies',
    kind: 'items',
  });
  shops.add({ id: 'town.shop-gear', tag: 'shop:gear', title: 'Harbour Supply', subtitle: 'Waterproof gear and everyday tools', kind: 'equipment' });
  shops.add({
    id: 'town.shop-furniture',
    tag: 'shop:furniture',
    title: 'Harbour Home & Hardware',
    subtitle: 'Home furnishings, appliances, and compact gym gear',
    kind: 'furniture',
  });
}

/** Harrow Bay's look for scene pictures (T-806), when the scenes mod is on. */
const ART_BIBLE: ArtBible = {
  id: 'town',
  style: 'quiet documentary photograph of a small Welsh fishing harbour town, 35 mm lens, eye level, natural colour, gentle film grain',
  palette: 'whitewashed and slate cottages, weathered blue and red paint, rope, nets and harbour stone, grey-green sea',
  light: {
    morning: 'early morning, pale sun low over the water, mist lifting',
    day: 'bright sea light, soft shadows',
    evening: 'evening, warm windows, the sky going pink and violet over the bay',
    night: 'night, a few lamps on the quay, lit cottage windows, dark water',
  },
  sky: {
    clear: 'clear sky over the sea',
    grey: 'low grey cloud, flat light, calm sea',
    wet: 'rain and sea spray, wet stone and slate, rough water',
  },
  avoid: 'city, skyscrapers, palm trees, tropical, fantasy, cartoon',
};

export const town: ModDefinition = {
  id: 'town',
  name: 'Harrow Bay',
  version: '0.1.4',
  migrations: [
    {
      to: '0.1.4',
      describe: 'an airstrip opens above the cliffs',
      run(world) {
        const field = PLACES.find((p) => p.id === 'cliffs.airfield')!;
        world.places[field.id] ??= structuredClone(field);
      },
    },
    {
      to: '0.1.3',
      describe: 'Add harbour landing landmarks to the market, cottage and boatyard.',
      run(world) {
        for (const [id, tag] of [
          ['harbour.fishmarket', 'fish-market'],
          ['harbour.boatyard', 'boatyard'],
          [HOME, 'cottage'],
        ] as const) {
          const place = world.places[id];
          if (place && !place.tags.includes(tag)) place.tags.push(tag);
        }
      },
    },
    {
      to: '0.1.2',
      describe: 'The harbour quay is open for a walk.',
      run(world) {
        const quay = PLACES.find((p) => p.id === 'harbour.quay')!;
        world.places[quay.id] ??= structuredClone(quay);
      },
    },
    {
      to: '0.1.1',
      describe: 'Existing shops and cash machines accept their new payment methods.',
      run(world) {
        for (const [id, tag] of [
          ['harbour.anchor', 'cash-only'],
          ['hightown.stores', 'atm'],
          ['hightown.stores', 'bank'],
        ] as const) {
          const place = world.places[id];
          if (place && !place.tags.includes(tag)) place.tags.push(tag);
        }
      },
    },
  ],
  description: 'A small fishing harbour: three parts of town, eleven places, six residents, three jobs and a cottage by the boats.',
  requires: { 'core-life': '^0.3.0', social: '^0.2.0', work: '^0.1.0' },
  optional: {
    factions: '^0.1.0',
    governments: '^0.1.0',
    bank: '^0.1.0',
    power: '^0.1.0',
    water: '^0.1.0',
    weather: '^0.2.0',
    transport: '^0.1.0',
    scenes: '^0.1.0',
  },
  // Two settings define the same skills and shop items; pick one world at a time.
  conflicts: [
    'city',
    'aldermere',
    'wrenfield',
    'farlight',
    'stone-hearth',
    'ironbridge',
    'new-foundry',
    'oakridge',
    'brassworks',
    'sunreach',
    'highspire',
    'glimmerfell',
  ],
  tags: ['setting', 'modern', 'small-town', 'coastal'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power'))
      api.registry<GridDef>('power-grids').add({
        id: 'harrow',
        name: 'Harrow Bay Electricity',
        districts: ['harbour', 'hightown', 'cliffs'],
        buried: ['hightown'],
        each: 4,
        stations: [
          { id: 'harrow.wind', kind: 'wind', name: 'The Cliffs wind farm', mw: 9, to: 'cliffs' },
          { id: 'harrow.solar', kind: 'solar', name: 'The solar field', mw: 3, to: 'hightown' },
        ],
        // One cable, along the sea bed.
        tie: { name: 'the cable to the mainland', mw: 10 },
      });
    if (api.isLoaded('power'))
      api
        .registry<{
          id: string;
          name: string;
          districts: string[];
          source: { kind: 'gasworks' | 'regulator'; name: string; at?: string; far?: number };
        }>('gas-nets')
        .add({
          id: 'harrow-gas',
          name: 'Harrow Bay Gas',
          districts: ['harbour', 'hightown', 'cliffs'],
          source: { kind: 'regulator', name: 'Cliffs gas regulator station', at: 'cliffs' },
        });
    if (api.isLoaded('water'))
      api.registry<WaterDef>('water-nets').add({
        id: 'harrow',
        name: 'Harrow Bay Water',
        districts: ['harbour', 'hightown', 'cliffs'],
        from: { kind: 'springs', name: 'the springs behind the Cliffs' },
        works: { name: 'the filter beds', powered: 'cliffs' },
        tower: { name: 'the Hightown water tower', hours: 14, at: 'hightown' },
        sewage: { name: 'the works at the point', powered: 'harbour' },
      });
    if (api.isLoaded('factions')) for (const f of GROUPS) api.registry<FactionDef>('factions').add(f);
    if (api.isLoaded('governments')) for (const a of AREAS) api.registry<AreaDef>('areas').add(a);
    for (const s of SKILLS)
      api.stat({ id: s.id, label: s.label, kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 0, format: 'level' });
    for (const item of ITEMS) api.item(item);
    for (const [id, variants] of Object.entries(SERVED_TEXT)) api.text(`served.${id}`, variants);
    const voiceSheets = api.registry<VoiceSheet>('voices');
    for (const v of VOICES) voiceSheets.add(v);
    // A walk here (T-1004): core-life's walk lines get these for this setting's parks.
    api.text('core-life.walk.day.park', [
      'The wind on the cliff top takes your breath and your worries with it.',
      'Gulls hang in the air beside you. Far below, the sea grinds at the rocks.',
      'You walk the cliff path to the bench and back. The harbour looks like a toy from up here.',
      'Gorse, sheep, a long view of grey sea. You come back windblown and calm.',
      'A fishing boat heads out below you, the Morwenna maybe. You watch it go.',
    ]);
    api.text('core-life.walk.night.park', [
      'The sea booms in the dark below the path. You keep well back from the edge.',
      'The lighthouse beam sweeps the water. Stars everywhere.',
      'The harbour lights glitter far below. The wind has dropped.',
    ]);
    api.registry<PayrollRule>('payroll').add({ id: 'weekly', weekday: 4, hour: 17, allowance: 100, rate: 0.1 });
    const jobs = api.registry<JobDef>('jobs');
    for (const job of JOBS) jobs.add(job);
    const wants = api.registry<WantDef>('agendas');
    for (const w of WANTS) wants.add(w);
    if (api.isLoaded('bank')) {
      // The cottage's rent goes to Ffion, as a weekly bill (with the bank's reminders and overdraft).
      api.registry<BillDef>('bills').add({
        id: 'cottage-rent',
        label: 'Cottage rent',
        payee: 'Ffion Pryce',
        amount: RENT,
        every: 7,
        first: 7,
        applies: (g) => !g.world.places[g.player.homeId ?? '']?.tags.includes(OWN_HOUSE),
      });
    }
    registerBackgrounds(api);
    registerTownLines(api);
    registerLanding(api);

    // The pause screen is a smartphone here (T-1406).
    api.look({
      id: 'town.phone',
      title: 'Phone',
      icon: 'phone',
      frame: 'phone',
      names: { people: 'Contacts' },
      colors: { bg: '#1d212a', ink: '#ebe6dc', muted: '#9aa3b2', tile: '#2c323f', line: '#3a4152', accent: '#f0a43a' },
    });

    api.scenario({
      id: 'town.cottage',
      label: 'A cottage by the harbour',
      quickStart: 'Start at the Harbour',
      description: `You've taken a cottage on the harbour at Harrow Bay. ${money(RENT)} a week to Ffion Pryce, who runs the shop. No job yet.`,
      tags: ['modern', 'small-town', 'coastal'],
      setup({ game, player }) {
        const t0 = hm(8);
        game.emit('time.advance', { to: t0 });
        for (const d of DISTRICTS) game.emit('district.add', { district: d });
        for (const p of PLACES) game.emit('place.add', { place: p });
        const me: Character = {
          id: 'player',
          name: player.name,
          descriptor: player.appearance ? appearanceDescriptor(player.appearance) : 'you',
          pronouns: player.pronouns,
          age: player.age,
          isPlayer: true,
          lod: 'full',
          location: HOME,
          homeId: HOME,
          stats: {
            ...Object.fromEntries(NEEDS.map((n) => [n.id, 72])),
            [MONEY]: START_MONEY,
            'skill.cooking': 10,
            'skill.fitness': 15,
            'skill.charisma': 10,
            'skill.computing': 12,
          },
          inventory: { groceries: 2, oatcakes: 2 },
          conditions: {},
          traits: pickTraits(game, player.traits, 3, !!player.sandbox),
          flags: player.appearance ? { appearance: { ...player.appearance } } : {},
        };
        game.emit('character.add', { character: me });
        game.emit('player.set', { id: me.id });
        for (const r of RESIDENTS) game.emit('character.add', { character: resident(r, t0) });
        for (const [a, b, fam, aff, ten] of TIES)
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const) {
            game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff, [AXES.tension]: ten });
            game.setRelFlag(x, y, 'knowsName', true);
          }
        for (const [a, b, attraction] of COUPLES)
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const) {
            game.relate(x, y, { [AXES.attraction]: attraction });
            game.setRelFlag(x, y, 'partner', true);
          }
        game.emit('agenda.init', { agendas: initialAgendas(WANTS) });
        const bg = applyBackground(game, me.id, player.background, START_MONEY);
        applyPlayerCustomizations(game, me.id, player);
        const cash = money(game.stat(me.id, MONEY));
        game.remember(me.id, [], `Moved into a cottage on the harbour at Harrow Bay with ${cash}.`, { kind: 'life', salience: 7 });
        game.narrate(
          'Your first morning in Harrow Bay. The tide is out, the boats sit crooked in the mud, and a gull is staring at you from the wall. ' +
            `You have ${cash}, a bag of groceries and a week until the rent. There is a landing notice on the quay chalkboard.`,
          'scene',
        );
        if (bg?.intro) game.narrate(bg.intro, 'scene');
      },
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'town.rules',
      worldName: 'Harrow Bay',
      era: 'contemporary-coastal',
      tone: 'salt-air fishing harbour, small-town warmth, coastal rhythms',
      domainSuffix: '.bay',
      loreSummary:
        'Harrow Bay is a small contemporary coastal fishing harbour built around the quay, cliff cottages, local boats, tide schedules, and close-knit harbour neighbours.',
      allowedTopics: [
        'harbour',
        'fishing',
        'tides',
        'boats',
        'cafes',
        'food',
        'cottages',
        'cliffs',
        'weather',
        'local news',
        'jobs',
        'markets',
        'music',
        'books',
        'hiking',
        'community',
      ],
      forbiddenConcepts: [
        'magic',
        'dragon',
        'wizard',
        'spaceship',
        'laser',
        'alien',
        'teleport',
        'vampire',
        'zombie',
        'dungeon',
        'spell',
        'cyberware',
        'lightsaber',
        'sorcerer',
      ],
      maxAutoSites: 24,
    });
  },
};
