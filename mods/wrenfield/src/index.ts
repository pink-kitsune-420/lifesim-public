// Wrenfield: a small town eleven weeks after an outbreak, built only from mods. One walled street with eight people on
// it, and round that a town to go through for what they need. The infection, crafting and scavenging mods do the
// work; this says who is here, what is where and how it sounds. Without the infection mod it is only a ruined town.
import type { GridDef, Revival } from '@lifesim/mod-power';
import type { WaterDef } from '@lifesim/mod-water';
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
  type TravelMode,
  type VoiceSheet,
} from '@lifesim/mod-core-life';
import type { AnimalSeed } from '@lifesim/mod-animals';
import { isLost, type SparringPartner } from '@lifesim/mod-combat';
import type { GrowingPlace } from '@lifesim/mod-farming';
import { GRAVE_FEVER, turnedFlags } from '@lifesim/mod-infection';
import type { FindDef } from '@lifesim/mod-scavenging';
import type { ArtBible } from '@lifesim/mod-scenes';
import { AXES, initialAgendas, type WantDef } from '@lifesim/mod-social';
import type { JobDef, PayrollRule } from '@lifesim/mod-work';
import {
  ANIMALS,
  DISTRICTS,
  FINDS,
  HOME,
  ITEMS,
  JOBS,
  PLACES,
  RESIDENTS,
  SERVED_TEXT,
  SKILLS,
  SPARRING,
  TIES,
  TURNED,
  VOICES,
  WANTS,
  type Resident,
  type Turned,
} from './data';
import { registerWrenfieldLines } from './lines';
import { COLD_STORE } from './lock-up';
import type { JailDef } from '@lifesim/mod-jail';
import { registerStores } from './stores';

export { HOME, PLACES, RESIDENTS, STORES, TURNED } from './data';
export { daysLeft, eat, feeds, mouths, storesOf } from './stores';
const START_MONEY = 30;
const ROWS = 'the-row.homes';

const CHITS: CurrencyDef = { id: 'chits', code: 'CHT', name: 'Chits', symbol: 'chits', position: 'suffix', decimals: 0, space: true };

function resident(r: Resident, t: number): Character {
  // Nobody pays rent on the Row. Fridays are when the ledger is settled.
  const budget: Budget = { income: 60, payday: 4, rent: 0, rentDay: 0, daily: 3, mealOut: 3, mealHome: 1, outHour: 3 };
  const c: Character = {
    id: r.id,
    name: r.name,
    descriptor: r.descriptor,
    pronouns: r.pronouns,
    age: r.age,
    lod: 'abstract',
    location: ROWS,
    homeId: ROWS,
    stats: { [MONEY]: r.savings, ...r.stats },
    inventory: {},
    conditions: {},
    traits: r.traits,
    routine: r.routine,
    flags: { facts: r.facts, ...(r.secrets ? { secrets: r.secrets } : {}), budget: budget as never, ...(r.sleep ? { sleep: r.sleep } : {}) },
    bio: r.bio,
  };
  c.location = routineSpot(c, t)?.at ?? ROWS;
  return c;
}
/** Somebody the fever has. What they would do with their days is what they do if they are ever brought back. */
function turned(r: Turned, t: number, ill: boolean): Character {
  const week = [0, 1, 2, 3, 4, 5, 6];
  return {
    id: r.id,
    name: r.name,
    descriptor: r.descriptor,
    pronouns: r.pronouns,
    age: r.age,
    lod: 'abstract',
    location: r.at,
    homeId: ROWS,
    stats: { [MONEY]: 0 },
    inventory: {},
    conditions: {},
    traits: [],
    routine: [
      { days: week, from: hm(9), to: hm(12), at: 'row.garden', doing: 'sitting in the sun with a blanket on' },
      { days: week, from: hm(18, 30), to: hm(20), at: 'row.kitchen', doing: 'at the long table with everyone else' },
    ],
    flags: ill ? turnedFlags(GRAVE_FEVER, t - r.days * 1440) : {},
    bio: r.bio,
  };
}

function registerBackgrounds(api: ModApi): void {
  const bgs = api.registry<BackgroundDef>('backgrounds');
  bgs.add({
    id: 'wrenfield.stranger',
    label: 'Off the road',
    description: `You walked in from somewhere worse, with a pack and ${money(START_MONEY, { compact: true })} for the boots you traded. They opened the gate.`,
    stats: { 'skill.fitness': 25, 'skill.scavenging': 12 },
  });
  bgs.add({
    id: 'wrenfield.nurse',
    label: 'Ward nurse',
    description: 'Three years on the wards before all this, and ten weeks of it since. Imani has been hoping for you without knowing your name.',
    stats: { 'skill.medicine': 34 },
    setup(game, who) {
      if (game.content.items.has('antiseptic')) game.give(who, 'antiseptic', 1);
    },
    intro: 'Imani looks at how you hold your hands, away from everything. “Oh, thank God,” she says.',
  });
  bgs.add({
    id: 'wrenfield.mender',
    label: 'Mender',
    description: 'If it has screws in it, you have had it open. Bags of small useful things, and scars to match.',
    stats: { 'skill.making': 34 },
    setup(game, who) {
      if (game.content.items.has('toolbox')) game.give(who, 'toolbox', 1);
    },
    intro: 'Sunny asks what is in the box, and then has to sit down.',
  });
  bgs.add({
    id: 'wrenfield.local',
    label: 'Born here',
    description: 'You grew up two streets away and came home to see who was left. Bea used to wait the bus for you.',
    stats: { 'skill.charisma': 15 },
    setup(game, who) {
      for (const [id, fam, aff] of [
        ['bea', 50, 40],
        ['wes', 40, 30],
      ] as const)
        for (const [x, y] of [
          [who, id],
          [id, who],
        ] as const) {
          game.setRelFlag(x, y, 'knowsName', true);
          game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff });
        }
    },
    intro: '“You’re late,” says Bea at the gate, and doesn’t let go of your sleeve for some time.',
  });

  const presets = api.registry<CharacterPresetDef>('character-presets');
  presets.add({
    id: 'wrenfield.preset-road',
    label: 'Off the Road',
    tagline: 'Light pack, good boots, sleeps with one ear open.',
    bio: 'Walked for nine weeks. Doesn’t say from where.',
    age: 27,
    pronouns: 'they',
    background: 'wrenfield.stranger',
    traits: ['curious', 'easygoing'],
    quirks: ['always knows where the door is', 'early riser'],
    appearance: { hair: 'short-dark', look: 'coat' },
    startingStats: { 'skill.fitness': 25, 'skill.scavenging': 12 },
  });
  presets.add({
    id: 'wrenfield.preset-nurse',
    label: 'Ward Nurse',
    tagline: 'Steady hands. Everything else is negotiable.',
    bio: 'Worked nights. Still does, mostly.',
    age: 31,
    pronouns: 'she',
    background: 'wrenfield.nurse',
    traits: ['hardworking', 'warm'],
    quirks: ['washes hands twice', 'counts pills by twos'],
    appearance: { hair: 'blond-bun', look: 'freckles' },
    startingStats: { 'skill.medicine': 34 },
  });
}

const ART_BIBLE: ArtBible = {
  id: 'wrenfield',
  style: 'warm painterly illustration of a small overgrown town months after everyone left, natural light, quiet and lived-in, fine detail',
  palette: 'faded paint, rust, reclaimed timber, corrugated tin, deep summer green, lamplight',
  light: {
    morning: 'early morning, low mist in the empty street, birds',
    day: 'soft daylight, tall grass, dust and pollen in the air',
    evening: 'evening, long gold light, lanterns being lit along a patched wall',
    night: 'night with no street lights, many stars, a few warm windows',
  },
  sky: { clear: 'wide clear sky', grey: 'low grey cloud, flat light', wet: 'rain on tin roofs, puddles in broken tarmac' },
  avoid: 'gore, crowds, neon, working traffic, skyscrapers, logos',
};

const SAID: Record<string, string> = {
  'core-life.shower': 'Wash under the tank',
  'core-life.unwind': 'Sit by the stove',
  'core-life.drink-water': 'Drink a cup of boiled water',
};
const NOT_HERE = ['core-life.laser-hair', 'core-life.electrolysis', 'core-life.tv'];
const SAID_BY_HEALTH: Record<string, string> = { 'health.gp': 'See Imani', 'health.checkup': 'Have Imani look you over' };
const NOT_HERE_HEALTH = ['health.specialist', 'health.ae'];
/** What Sunny will let go of. */
const WORKSHOP = [
  'scrap-cloth',
  'planks',
  'nails',
  'cord',
  'scrap-metal',
  'spare-parts',
  'toolbox',
  'sewing-kit',
  'quarterstaff',
  'hunting-bow',
  'crossbow',
  'sheaf-of-arrows',
  'case-of-bolts',
  'padded-coat',
  'wooden-sword',
  'bandage',
];

/** Not on any shelf here: only what somebody left behind. What people take every day stays in the cupboard for them. */
const FOUND_ONLY: readonly [tag: string, ids: readonly Id[]][] = [
  [
    'scavenge:medicine',
    ['suppressant', 'surgeons-roll', 'painkillers', 'flu-tablets', 'supp.multivitamin', 'supp.vitamin-d', 'supp.iron-b12', 'supp.electrolytes'],
  ],
  ['scavenge:home', ['activities.board-set', 'activities.playing-cards', 'activities.poker-set', 'fishing-rod']],
];
function scarce(api: ModApi): void {
  for (const [tag, ids] of FOUND_ONLY)
    for (const id of ids)
      if (api.content.items.has(id))
        api.patch('item', id, (i) => ({ ...i, tags: [...i.tags.filter((t) => !t.startsWith('sold:') && t !== tag), tag] }));
}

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

/** The one everybody has been waiting for. */
function callumHome(game: Game): void {
  const c = game.world.characters.callum;
  if (!c || isLost(c) || c.flags.fallen || game.world.flags.callumHome || !game.world.flags.outbreak) return;
  game.setFlag(undefined, 'callumHome', true);
  game.emit('move', { who: 'callum', to: 'row.yard' });
  if (!isLost(game.char('jonah')) && !game.char('jonah').flags.fallen) game.emit('move', { who: 'jonah', to: 'row.yard' });
  for (const id of ['callum', 'jonah']) {
    game.setRelFlag(id, game.player.id, 'knowsName', true);
    game.setRelFlag(game.player.id, id, 'knowsName', true);
    game.relate(id, game.player.id, { [AXES.familiarity]: 25, [AXES.affection]: 45 });
  }
  game.narrate(
    'Callum walks in at the east gate on his own feet, in half a red jacket. Jonah has the bolt in his hand and has forgotten what it is for. Nobody on the Row says anything at all, and then everybody does.',
    'scene',
  );
  game.remember(game.player.id, ['callum', 'jonah'], 'Callum came home. Jonah laughed out loud, and nobody had known that he could.', {
    kind: 'life',
    salience: 10,
  });
}

export const wrenfield: ModDefinition = {
  id: 'wrenfield',
  name: 'Wrenfield',
  version: '0.1.0',
  description:
    'A small town eleven weeks after an outbreak: one walled street, eight survivors, and ruined shops, flats and a hospital to search. Some of the lost can be brought home.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0', combat: '^0.2.0' },
  optional: {
    factions: '^0.1.0',
    governments: '^0.1.0',
    jail: '^0.1.0',
    activities: '^1.0.0',
    animals: '^0.1.0',
    farming: '^0.1.0',
    crafting: '^0.1.0',
    firearms: '^0.1.0',
    fishing: '^0.1.0',
    infection: '^0.1.0',
    scavenging: '^0.1.0',
    power: '^0.1.0',
    water: '^0.1.0',
    weather: '^0.2.0',
    health: '^0.1.0',
    scenes: '^0.1.0',
  },
  // One world at a time, and nothing that needs a network, a bank or petrol.
  conflicts: [
    'city',
    'town',
    'aldermere',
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
    'industry',
    'learning',
    'magic',
  ],
  tags: ['setting', 'post-apocalyptic', 'small-town', 'survival'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    // Nothing has come out of a tap since the pumps stopped. There is a hand pump at the end of the Row.
    if (api.isLoaded('water'))
      api.registry<WaterDef>('water-nets').add({
        id: 'wrenfield',
        name: 'The pump on the Row',
        districts: [],
        from: { kind: 'springs', name: 'the bore under the Row' },
        works: { name: 'the hand pump' },
        tower: { name: 'the tank on the roof', hours: 1 },
        carried: DISTRICTS.map((d) => d.id),
        by: 'pump',
      });
    if (api.isLoaded('power')) {
      api.registry<GridDef>('power-grids').add({
        id: 'wrenfield',
        name: 'What is left of the electricity',
        districts: DISTRICTS.map((d) => d.id),
        stations: [{ id: 'wrenfield.coal', kind: 'coal', name: 'Wrenfield power station', mw: 20, to: 'old-town' }],
        dead: { back: [] },
      });
      api.registry<Revival>('power-revivals').add({
        id: 'wrenfield.row',
        district: 'the-row',
        at: ['workshop'],
        stages: [
          { label: 'Get old solar panels going', needs: { parts: 4, metal: 2 }, minutes: 180, says: 'Eleven panels off the garage roofs, seven that still do something. You carry the needle on the meter around in your head for the rest of the day.' },
          { label: 'Make a battery out of car batteries', needs: { parts: 5, metal: 3 }, minutes: 210, says: 'Twenty-two car batteries on a shelf, wired in rows. You check it four times, and then you check it again.' },
          { label: 'Run the wire down the Row', needs: { parts: 4, cord: 2, fastening: 3 }, minutes: 240, says: 'House to house along the wall, a clip every arm’s length, and a switch at the end that you made somebody promise not to touch.' },
        ],
        done: 'You throw the switch. One after another, all the way down Kestrel Row, the windows light up. Nobody says anything for a while.',
      }); // prettier-ignore
    }
    if (api.isLoaded('factions')) for (const f of GROUPS) api.registry<FactionDef>('factions').add(f);
    if (api.isLoaded('jail')) api.registry<JailDef>('jails').add(COLD_STORE);
    if (api.isLoaded('governments')) for (const a of AREAS) api.registry<AreaDef>('areas').add(a);
    for (const p of SPARRING) api.registry<SparringPartner>('sparring-partners').add(p);
    if (api.isLoaded('animals')) for (const a of ANIMALS) api.registry<AnimalSeed>('animal-seeds').add(a);
    if (api.isLoaded('farming')) {
      const growing = api.registry<GrowingPlace>('growing-places');
      growing.add({ id: 'row.garden', beds: 8, share: 1 / 3 });
      growing.add({ id: 'hollow.farm', beds: 8, share: 0 });
    }
    for (const s of SKILLS)
      api.stat({ id: s.id, label: s.label, kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.registry<CurrencyDef>('currencies').add(CHITS);
    for (const item of ITEMS) api.item(item);
    for (const id of WORKSHOP) if (api.content.items.has(id)) api.patch('item', id, (i) => ({ ...i, tags: [...i.tags, 'sold:workshop'] }));
    for (const [id, variants] of Object.entries(SERVED_TEXT)) api.text(`served.${id}`, variants);
    if (api.isLoaded('scavenging')) for (const f of FINDS) api.registry<FindDef>('finds').add(f);
    const voiceSheets = api.registry<VoiceSheet>('voices');
    for (const v of VOICES) voiceSheets.add(v);
    api.registry<PayrollRule>('payroll').add({ id: 'weekly', weekday: 4, hour: 17, allowance: 100, rate: 0 });
    const jobs = api.registry<JobDef>('jobs');
    for (const job of JOBS) jobs.add(job);
    const wants = api.registry<WantDef>('agendas');
    for (const w of WANTS) wants.add(w);
    const shops = api.registry<ShopDef>('shops');
    shops.add({
      id: 'wrenfield.shop-stores',
      tag: 'shop:groceries',
      title: 'The stores',
      subtitle: 'One share each. Priya is watching.',
      kind: 'items',
    });
    shops.add({
      id: 'wrenfield.shop-pharmacy',
      tag: 'shop:pharmacy',
      title: 'The locked cupboard',
      subtitle: 'What people here take every day, and not much else',
      kind: 'items',
    });
    shops.add({
      id: 'wrenfield.shop-workshop',
      tag: 'shop:workshop',
      title: 'Sunny’s shelf',
      subtitle: 'Mended, sorted, and only slightly on fire',
      kind: 'items',
    });
    registerBackgrounds(api);
    registerWrenfieldLines(api);
    registerStores(api);
    speakPlainly(api);
    scarce(api);
    api.system({ id: 'wrenfield.callum', every: 30, run: callumHome });

    api.look({
      id: 'wrenfield.rucksack',
      title: 'Rucksack',
      icon: 'bag',
      frame: 'satchel',
      names: { people: 'The Row', money: 'Chits', journal: 'Notebook' },
      colors: { bg: '#23271f', ink: '#ece6d2', muted: '#a9a78d', tile: '#31372b', line: '#4b523f', accent: '#e0a04a' },
    });

    api.scenario({
      id: 'wrenfield.the-row',
      label: 'A room on Kestrel Row',
      quickStart: 'Start behind the wall',
      description:
        'Eleven weeks after the fever, one street in Wrenfield still has its lamps lit. They have given you a room. There are eight of them, food for a fortnight, and a town outside to get more from.',
      tags: ['post-apocalyptic', 'small-town', 'survival'],
      setup({ game, player }) {
        const t0 = hm(7);
        game.emit('time.advance', { to: t0 });
        game.emit('flag.set', { key: 'worldKit', value: 'ruined' });
        game.emit('flag.set', { key: 'outbreak', value: true });
        for (const d of DISTRICTS) game.emit('district.add', { district: d });
        for (const p of PLACES) game.emit('place.add', { place: p });
        const inventory: Record<string, number> = { groceries: 1, flatbread: 2 };
        for (const id of ['antiseptic', 'quarterstaff']) if (game.content.items.has(id)) inventory[id] = 1;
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
            ...Object.fromEntries(NEEDS.map((n) => [n.id, 70])),
            [MONEY]: START_MONEY,
            'skill.cooking': 10,
            'skill.fitness': 18,
            'skill.charisma': 8,
          },
          inventory,
          conditions: {},
          traits: pickTraits(game, player.traits, 3, !!player.sandbox),
          flags: player.appearance ? { appearance: { ...player.appearance } } : {},
        };
        game.emit('character.add', { character: me });
        game.emit('player.set', { id: me.id });
        for (const r of RESIDENTS) game.emit('character.add', { character: resident(r, t0) });
        const ill = game.content.mods.some((m) => m.id === 'infection');
        if (ill) for (const r of TURNED) game.emit('character.add', { character: turned(r, t0, true) });
        const met = new Set(Object.keys(game.world.characters));
        for (const [a, b, fam, aff, ten] of TIES)
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const) {
            if (!met.has(x) || !met.has(y)) continue;
            game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff, [AXES.tension]: ten });
            game.setRelFlag(x, y, 'knowsName', true);
          }
        for (const [x, y] of [
          ['jonah', 'callum'],
          ['callum', 'jonah'],
        ] as [Id, Id][])
          if (met.has('callum')) {
            game.relate(x, y, { [AXES.attraction]: 80 });
            game.setRelFlag(x, y, 'partner', true);
          }
        game.emit('agenda.init', { agendas: initialAgendas(WANTS) });
        const bg = applyBackground(game, me.id, player.background, START_MONEY);
        applyPlayerCustomizations(game, me.id, player);
        game.remember(me.id, [], 'They gave me a room on Kestrel Row, behind the wall. Eight people, and now me.', { kind: 'life', salience: 7 });
        game.narrate(
          'Your first morning on the Row. Somebody is pumping water, somebody is singing at a frying pan, and along the wall a man with an army coat says “clear” to nobody. ' +
            'Past the gate the town goes on without anyone in it: grass in the road, a bus on its side of the street for ever.',
          'scene',
        );
        if (ill)
          game.narrate(
            'They told you the rules last night. Be in by dark. Be quiet out there, because noise brings them. If you are bitten, say so. And be kind to Jonah on the east gate. His husband has been out there for three days, and he can see him from the wall.',
            'info',
          );
        if (bg?.intro) game.narrate(bg.intro, 'scene');
      },
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'wrenfield.rules',
      worldName: 'Wrenfield',
      era: 'post-apocalyptic',
      tone: 'a small community after a disaster: work, scarcity, grief, dry humour and stubborn kindness; danger is real and outside, and people come first',
      domainSuffix: '.wren',
      loreSummary:
        'Wrenfield is a small town eleven weeks after grave fever, which spreads by bites and takes people’s minds. Eight survivors live behind a wall on Kestrel Row and search the empty town for food, medicine and parts. Those who have turned are called the lost. A cure is thought possible.',
      allowedTopics: [
        'food',
        'the stores',
        'the wall',
        'the watch',
        'the lost',
        'grave fever',
        'a cure',
        'the garden',
        'mending things',
        'the radio',
        'books',
        'the weather',
        'people they miss',
        'the hospital',
        'before',
      ],
      forbiddenConcepts: [
        'smartphone',
        'social media',
        'internet',
        'online shopping',
        'working mains electricity',
        'spaceship',
        'alien',
        'dragon',
        'spell',
        'cyberware',
      ],
      maxAutoSites: 0,
    });
  },
};
