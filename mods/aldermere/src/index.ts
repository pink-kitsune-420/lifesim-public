// Aldermere: a grounded medieval setting, built only from mods. A walled market town with a castle above it and a
// village beside it. It uses the same actions as the modern settings through place tags, says a few of them in older
// words, and leaves out the mods that belong to another century.
import type { JailDef } from '@lifesim/mod-jail';
import type { FactionDef } from '@lifesim/mod-factions';
import type { AreaDef } from '@lifesim/mod-governments';
import { AREAS } from './areas';
import { GROUPS } from './groups';
import {
  hm,
  money,
  type ActionDef,
  type Character,
  type CharacterPresetDef,
  type CurrencyDef,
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
  NEEDS,
  pickTraits,
  routineSpot,
  type BackgroundDef,
  type Budget,
  type Sleep,
  type TravelMode,
  type VoiceSheet,
} from '@lifesim/mod-core-life';
import type { AnimalSeed } from '@lifesim/mod-animals';
import { OLD_CROPS, type GrowingPlace } from '@lifesim/mod-farming';
import type { Foe, Keeper, SparringPartner } from '@lifesim/mod-combat';
import type { SpellTeacher } from '@lifesim/mod-magic';
import type { ArtBible } from '@lifesim/mod-scenes';
import { AXES, initialAgendas, type WantDef } from '@lifesim/mod-social';
import type { WaterDef } from '@lifesim/mod-water';
import type { JobDef, LampRound, PayrollRule } from '@lifesim/mod-work';
import {
  ANIMALS,
  COUPLES,
  DISTRICTS,
  HOME,
  ITEMS,
  JOBS,
  LAMP_ROUNDS,
  PLACES,
  CASTLE_CELLS,
  CASTLE_GUARD,
  OUTLAWS,
  RESIDENTS,
  SPELL_TEACHERS,
  STRANGERS,
  SERVED_TEXT,
  SKILLS,
  SPARRING,
  TIES,
  VOICES,
  WANTS,
  type Resident,
} from './data';
import { registerAldermereLines } from './lines';

export { HOME, PLACES, RESIDENTS } from './data';
const START_MONEY = 180;
const RENT = 40;

const SILVER: CurrencyDef = { id: 'silver', code: 'SLV', name: 'Silver pennies', symbol: 'silver', position: 'suffix', decimals: 0, space: true };

/** Fridays are payday, Mondays rent day, like everywhere else core-life knows. */
function lifeFlags(r: Resident): { budget: Budget; sleep?: Sleep } {
  const budget: Budget = { income: r.money.income, payday: 4, rent: r.money.rent, rentDay: 0, daily: 4, mealOut: 6, mealHome: 2, outHour: 5 };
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
    flags: { facts: r.facts, ...(r.secrets ? { secrets: r.secrets } : {}), ...(r.wears ? { outfit: r.wears } : {}), ...lifeFlags(r) },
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
    game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff });
  }
}

function registerBackgrounds(api: ModApi): void {
  const bgs = api.registry<BackgroundDef>('backgrounds');
  bgs.add({
    id: 'aldermere.wayfarer',
    label: 'Wayfarer',
    description: `You came in by the south road with a pack and ${money(START_MONEY, { compact: true })}. Nobody here knows you yet.`,
  });
  bgs.add({
    id: 'aldermere.farm-born',
    label: 'Farm born',
    description: 'You grew up in Withybrook, went away, and came back. Strong, handy with animals, and Maud remembers you.',
    money: 110,
    stats: { 'skill.fitness': 35, 'skill.husbandry': 28 },
    setup(game, who) {
      acquaint(game, who, 'maud', 50, 35);
      acquaint(game, who, 'tibalt', 45, 40);
    },
    intro: 'There is a loaf on the step, wrapped in a cloth you remember. Tibalt never could keep a secret.',
  });
  bgs.add({
    id: 'aldermere.apprentice',
    label: 'Runaway apprentice',
    description: 'Two years with a scribe in the city, and one night to leave it. You can read, write and avoid questions.',
    money: 90,
    stats: { 'skill.letters': 38, 'skill.charisma': 18 },
    intro: 'Nobody here will know that hand of yours. You hope.',
  });

  const presets = api.registry<CharacterPresetDef>('character-presets');
  presets.add({
    id: 'aldermere.preset-wayfarer',
    label: 'Wayfarer',
    tagline: 'Good boots, a light pack and no particular hurry.',
    bio: 'Walked the south road until a town looked back. Aldermere did.',
    age: 26,
    pronouns: 'they',
    background: 'aldermere.wayfarer',
    traits: ['curious', 'easygoing'],
    quirks: ['collects smooth stones', 'early riser'],
    appearance: { hair: 'short-dark', look: 'coat' },
    startingStats: { 'skill.fitness': 20, 'skill.cooking': 15 },
  });
  presets.add({
    id: 'aldermere.preset-farm',
    label: 'Farm Hand',
    tagline: 'Back in the village, stronger than when you left.',
    bio: 'Grew up between the barley and the brook. Knows every gate and which ones stick.',
    age: 29,
    pronouns: 'she',
    background: 'aldermere.farm-born',
    traits: ['hardworking', 'warm'],
    quirks: ['talks to animals', 'weather eye'],
    appearance: { hair: 'blond-bun', look: 'freckles' },
    startingStats: { 'skill.fitness': 35, 'skill.husbandry': 28 },
  });
  presets.add({
    id: 'aldermere.preset-apprentice',
    label: 'Runaway Apprentice',
    tagline: 'Inky fingers, quick feet, a new name if anyone asks.',
    bio: 'Left a good place for good reasons. Writes a beautiful hand and looks over one shoulder.',
    age: 23,
    pronouns: 'he',
    background: 'aldermere.apprentice',
    traits: ['bookish', 'ambitious'],
    quirks: ['never sits with back to the door', 'hums while copying'],
    appearance: { hair: 'long-red', look: 'glasses' },
    startingStats: { 'skill.letters': 38, 'skill.charisma': 18 },
  });

  const shops = api.registry<ShopDef>('shops');
  shops.add({
    id: 'aldermere.shop-provisions',
    tag: 'shop:groceries',
    title: 'Provisions',
    subtitle: 'Bread, cheese and whatever came in this morning',
    kind: 'items',
  });
  shops.add({ id: 'aldermere.shop-smith', tag: 'shop:smith', title: 'The smith’s bench', subtitle: 'Plain iron, made to last', kind: 'items' });
}

/** Aldermere's look for scene pictures, when the scenes mod is on. */
const ART_BIBLE: ArtBible = {
  id: 'aldermere',
  style: 'warm painterly illustration of a grounded late medieval market town, natural light, muted earth pigments, fine detail',
  palette: 'oak beams and pale plaster, thatch and slate, undyed wool, moss, iron and candlelight',
  light: {
    morning: 'early morning, mist between the houses, smoke rising straight up',
    day: 'soft daylight, drifting cloud, dust in the air',
    evening: 'evening, low gold light on the town wall, first candles in the windows',
    night: 'night, torchlight and moonlight, warm slits of window, deep blue shadow',
  },
  sky: {
    clear: 'clear sky over the hills',
    grey: 'low grey cloud, flat light',
    wet: 'rain on thatch and cobbles, puddles, dripping eaves',
  },
  avoid: 'cars, electric light, modern clothes, plastic, glass towers, wizards, dragons',
};

/** Shared actions said the way they'd say it here. */
const SAID: Record<string, string> = {
  'core-life.shower': 'Wash in the tub',
  'core-life.unwind': 'Sit by the fire',
  'core-life.freshen-up': 'Wash your face',
  'core-life.wash-dishes': 'Scrub the pots',
  'core-life.workout': 'Train',
  'core-life.drink-water': 'Drink a cup of water',
};
const SAID_BY_HEALTH: Record<string, string> = {
  'health.gp': 'See the healer',
  'health.checkup': 'Have the healer look you over',
};
/** Nothing here offers these. */
const NOT_HERE = ['core-life.laser-hair', 'core-life.electrolysis', 'core-life.tv'];
const NOT_HERE_HEALTH = ['health.bloodwork', 'health.specialist', 'health.ae'];

function speakPlainly(api: ModApi): void {
  const say = (words: Record<string, string>) => {
    for (const [id, label] of Object.entries(words)) api.patch('action', id, (a: ActionDef) => ({ ...a, label }));
  };
  const drop = (ids: string[]) => {
    for (const id of ids) api.patch('action', id, (a: ActionDef) => ({ ...a, visible: () => false }));
  };
  say(SAID);
  drop(NOT_HERE);
  if (api.isLoaded('health')) {
    say(SAID_BY_HEALTH);
    drop(NOT_HERE_HEALTH);
  }
  api.registry<TravelMode>('travel-modes').patch('bus', (m) => ({ ...m, available: () => false }));
}

export const aldermere: ModDefinition = {
  id: 'aldermere',
  name: 'Aldermere',
  version: '0.1.0',
  description:
    'A walled medieval market town, its castle and the village beside it: nine residents, two outlaws, five jobs and a thatched cottage. Little magic.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' },
  optional: {
    factions: '^0.1.0',
    governments: '^0.1.0',
    animals: '^0.1.0',
    farming: '^0.1.0',
    combat: '^0.2.0',
    jail: '^0.1.0',
    magic: '^0.1.0',
    water: '^0.1.0',
    weather: '^0.2.0',
    health: '^0.1.0',
    scenes: '^0.1.0',
  },
  // One world at a time, and nothing that needs a telephone, a bank or an engine.
  conflicts: [
    'city',
    'town',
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
    'phone',
    'internet',
    'bank',
    'transport',
    'drama',
    'learning',
    'firearms',
    'drones',
    'power',
  ],
  tags: ['setting', 'medieval', 'small-town', 'countryside'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('factions')) for (const f of GROUPS) api.registry<FactionDef>('factions').add(f);
    if (api.isLoaded('governments')) for (const a of AREAS) api.registry<AreaDef>('areas').add(a);
    if (api.isLoaded('combat')) {
      for (const p of SPARRING) api.registry<SparringPartner>('sparring-partners').add(p);
      for (const f of OUTLAWS) api.registry<Foe>('foes').add(f);
      api.registry<Keeper>('keepers').add(CASTLE_GUARD);
    }
    if (api.isLoaded('jail')) api.registry<JailDef>('jails').add(CASTLE_CELLS);
    if (api.isLoaded('magic')) for (const t of SPELL_TEACHERS) api.registry<SpellTeacher>('spell-teachers').add(t);
    if (api.isLoaded('animals')) {
      const seeds = api.registry<AnimalSeed>('animal-seeds');
      for (const a of ANIMALS) seeds.add(a);
      // Every baker and stallholder here keeps feed as well.
      for (const id of ['hay', 'oats']) api.patch('item', id, (i) => ({ ...i, tags: [...(i.tags ?? []), 'sold:groceries'] }));
    }
    if (api.isLoaded('farming')) {
      const growing = api.registry<GrowingPlace>('growing-places');
      growing.add({ id: 'withybrook.farm', beds: 8, share: 1 / 3, crops: OLD_CROPS });
      growing.add({ id: HOME, beds: 4 });
    }
    for (const s of SKILLS)
      api.stat({ id: s.id, label: s.label, kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.registry<CurrencyDef>('currencies').add(SILVER);
    for (const item of ITEMS) api.item(item);
    for (const [id, variants] of Object.entries(SERVED_TEXT)) api.text(`served.${id}`, variants);
    const voiceSheets = api.registry<VoiceSheet>('voices');
    for (const v of VOICES) voiceSheets.add(v);
    api.registry<PayrollRule>('payroll').add({ id: 'weekly', weekday: 4, hour: 17, allowance: 100, rate: 0.1 });
    const jobs = api.registry<JobDef>('jobs');
    for (const job of JOBS) jobs.add(job);
    if (api.isLoaded('water'))
      api.registry<WaterDef>('water-nets').add({
        id: 'aldermere',
        name: 'The Conduit Wardens',
        // Lead pipes from the hill, laid by monks. The ward is proud of them, and everybody else walks to the well.
        districts: ['market-ward'],
        from: { kind: 'springs', name: 'the hill springs' },
        works: { name: 'the conduit house' },
        tower: { name: 'the stone cistern', hours: 8 },
        carried: ['withybrook', 'castle-hill'],
        by: 'well',
      });
    for (const r of LAMP_ROUNDS) api.registry<LampRound>('lamp-rounds').add(r);
    const wants = api.registry<WantDef>('agendas');
    for (const w of WANTS) wants.add(w);
    registerBackgrounds(api);
    registerAldermereLines(api);
    speakPlainly(api);

    api.look({
      id: 'aldermere.satchel',
      title: 'Satchel',
      icon: 'bag',
      frame: 'satchel',
      font: 'serif',
      names: { people: 'Acquaintances', money: 'Purse', journal: 'Day-book' },
      colors: { bg: '#2b2119', ink: '#f1e6d2', muted: '#b7a58a', tile: '#3b2e22', line: '#574532', accent: '#d9a441' },
    });

    api.scenario({
      id: 'aldermere.cottage',
      label: 'A cottage in Withybrook',
      quickStart: 'Start in the village',
      description: `You have taken a thatched cottage outside the walls of Aldermere. ${RENT} silver a week to Maud Ackerley, who farms the land behind it. No work yet.`,
      tags: ['medieval', 'small-town', 'countryside'],
      setup({ game, player }) {
        const t0 = hm(7);
        game.emit('time.advance', { to: t0 });
        // What everything is built and furnished from.
        game.emit('flag.set', { key: 'worldKit', value: 'medieval' });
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
            'skill.letters': 8,
          },
          inventory: { groceries: 2, 'brown-loaf': 2 },
          conditions: {},
          traits: pickTraits(game, player.traits, 3, !!player.sandbox),
          flags: player.appearance ? { appearance: { ...player.appearance } } : {},
        };
        game.emit('character.add', { character: me });
        game.emit('player.set', { id: me.id });
        for (const r of RESIDENTS) game.emit('character.add', { character: resident(r, t0) });
        for (const s of STRANGERS) {
          const character = resident(s, t0);
          if (s.spells) Object.assign(character.flags, { spells: s.spells, magicSkill: s.magic ?? 0 });
          game.emit('character.add', { character });
        }
        for (const [x, y] of [
          ['corbin', 'nettie'],
          ['nettie', 'corbin'],
          ['corbin', 'sib'],
          ['sib', 'corbin'],
          ['nettie', 'sib'],
          ['sib', 'nettie'],
        ] as const)
          game.setRelFlag(x, y, 'knowsName', true);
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
        const purse = `${Math.round(game.stat(me.id, MONEY))} silver`;
        game.remember(me.id, [], `Took a cottage in Withybrook, outside the walls of Aldermere, with ${purse}.`, { kind: 'life', salience: 7 });
        game.narrate(
          'Your first morning in Withybrook. Smoke stands straight up from the chimneys, the mill is creaking awake, and beyond the fields the town wall catches the sun. ' +
            `You have ${purse}, two loaves and a door of your own. The bell in the town rings, a little flat.`,
          'scene',
        );
        if (bg?.intro) game.narrate(bg.intro, 'scene');
      },
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'aldermere.rules',
      worldName: 'Aldermere',
      era: 'medieval',
      tone: 'grounded late medieval life: work, weather, neighbours, dry humour, wonder kept small and half believed',
      domainSuffix: '.alder',
      loreSummary:
        'Aldermere is a small walled market town under a castle, with the farming village of Withybrook outside its east gate. People farm, trade, pray and gossip. Magic is rare, quiet and never certain.',
      allowedTopics: [
        'harvest',
        'market',
        'weather',
        'horses',
        'bread',
        'smithing',
        'the castle',
        'the guard',
        'herbs',
        'the chapel',
        'letters',
        'festivals',
        'old stories',
        'the hills',
        'caves',
      ],
      forbiddenConcepts: [
        'smartphone',
        'telephone',
        'internet',
        'car',
        'train',
        'electricity',
        'television',
        'spaceship',
        'laser',
        'robot',
        'alien',
        'dragon',
        'fireball',
        'cyberware',
      ],
      maxAutoSites: 0,
    });
  },
};
