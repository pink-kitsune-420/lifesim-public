// Farlight: a station in the dark, a planet with people of its own, and an old mail boat to go between them. Built only
// from mods: ships and separate grounds do the travelling; this says who is here, what is where and how it sounds.
import {
  hm,
  money,
  type Character,
  type CharacterPresetDef,
  type CurrencyDef,
  type ModApi,
  type ModDefinition,
  type ShopDef,
  type WorldRulesDef,
} from '@lifesim/engine';
import type { GridDef } from '@lifesim/mod-power';
import type { WaterDef } from '@lifesim/mod-water';
import type { AnimalKind, AnimalSeed } from '@lifesim/mod-animals';
import type { SparringPartner } from '@lifesim/mod-combat';
import {
  appearanceDescriptor,
  applyBackground,
  applyPlayerCustomizations,
  GROUNDS as GROUNDS_FLAG,
  MONEY,
  NEEDS,
  pickTraits,
  routineSpot,
  type BackgroundDef,
  type Budget,
  type TravelMode,
  type VoiceSheet,
} from '@lifesim/mod-core-life';
import type { FactionDef } from '@lifesim/mod-factions';
import type { GrowingPlace } from '@lifesim/mod-farming';
import type { AreaDef } from '@lifesim/mod-governments';
import type { ArtBible } from '@lifesim/mod-scenes';
import { AXES, initialAgendas, type WantDef } from '@lifesim/mod-social';
import type { PortDef, ShipDef } from '@lifesim/mod-spacecraft';
import type { JobDef, PayrollRule } from '@lifesim/mod-work';
import { ANIMAL_KINDS } from './animals';
import { AREAS } from './areas';
import { GROUPS } from './groups';
import { registerFarlightLines } from './lines';
import { ANIMALS, ITEMS, JOBS, RESIDENTS, SERVED_TEXT, SKILLS, SPARRING, TIES, VOICES, WANTS, type Resident } from './people';
import { DISTRICTS, GROUNDS, PASSAGE, PLACES, SHIP } from './places';

export { DISTRICTS, GROUNDS, PASSAGE, PLACES, SHIP } from './places';
export { RESIDENTS } from './people';
const START_MONEY = 160;
const LUMENS: CurrencyDef = { id: 'lumens', code: 'LMN', name: 'Lumens', symbol: 'lm', position: 'suffix', decimals: 0, space: true };

function resident(r: Resident, t: number): Character {
  const budget: Budget = { income: r.home === SHIP ? 0 : 420, payday: 4, rent: 0, rentDay: 0, daily: 9, mealOut: 8, mealHome: 3, outHour: 5 };
  const c: Character = {
    id: r.id,
    name: r.name,
    descriptor: r.descriptor,
    pronouns: r.pronouns,
    age: r.age,
    lod: 'abstract',
    location: r.home,
    homeId: r.home,
    stats: { [MONEY]: r.savings, ...r.stats },
    inventory: {},
    conditions: {},
    traits: r.traits,
    routine: r.routine,
    flags: {
      facts: r.facts,
      ...(r.secrets ? { secrets: r.secrets } : {}),
      budget: budget as never,
      ...(r.look ? { visualLook: r.look } : {}),
    },
    bio: r.bio,
  };
  c.location = routineSpot(c, t)?.at ?? r.home;
  return c;
}

const PORTS: PortDef[] = [
  {
    id: 'farlight',
    label: 'Farlight Station',
    district: 'docks',
    stop: 'docks.office',
    arriving:
      'A voice from Harbour Office talks you in, a metre at a time. The clamps take hold, the light changes, and there is Farlight: a street with a rail round it, and then nothing at all.',
  },
  {
    id: 'oriel',
    label: 'Oriel',
    district: 'landing',
    stop: 'landing.hut',
    arriving:
      'The sky goes from black to teal in about a minute. Then there is grass, and it is violet, and the ship settles into it with a sigh. You weigh a little less than you did.',
  },
  {
    id: 'nacre',
    label: 'Nacre',
    district: 'shelf',
    stop: 'shelf.breath',
    arriving:
      'You come down out of the dark into a sunset, and it stays one. The ship settles on bare rock with a long glass note. A light on the wall by the door says BREATHER in nine alphabets.',
  },
];
const SHIPS: ShipDef[] = [{ id: SHIP, passage: PASSAGE, helm: 'helm' }];

function registerBackgrounds(api: ModApi): void {
  const bgs = api.registry<BackgroundDef>('backgrounds');
  bgs.add({
    id: 'farlight.owner',
    label: 'New owner of an old ship',
    description: `You put everything into the Marigold and have ${money(START_MONEY, { compact: true })} left. She came with an android.`,
    stats: { 'skill.fitness': 15, 'skill.dockwork': 10 },
  });
  bgs.add({
    id: 'farlight.stationborn',
    label: 'Born on Farlight',
    description: 'You have never seen weather. Odile Marsh taught you to read off a chalkboard.',
    stats: { 'skill.dockwork': 22, 'skill.charisma': 14 },
    setup(game, who) {
      for (const id of ['odile', 'juno'])
        for (const [x, y] of [
          [who, id],
          [id, who],
        ] as const) {
          game.setRelFlag(x, y, 'knowsName', true);
          game.relate(x, y, { [AXES.familiarity]: 40, [AXES.affection]: 35 });
        }
    },
    intro: 'There’s a line on the Harbour Office door frame with your name and a date, and it is a good deal lower than you are now.',
  });
  const presets = api.registry<CharacterPresetDef>('character-presets');
  presets.add({
    id: 'farlight.preset-pilot',
    label: 'Small-Ship Pilot',
    tagline: 'One ship, one mug, no fixed address.',
    bio: 'Learned to fly from a manual with two pages missing.',
    age: 28,
    pronouns: 'she',
    background: 'farlight.owner',
    traits: ['curious', 'easygoing'],
    quirks: ['pats the hull before launch', 'sleeps best with engines on'],
    appearance: { hair: 'short-dark', look: 'coat' },
    startingStats: { 'skill.dockwork': 14 },
  });
}

const ART_BIBLE: ArtBible = {
  id: 'farlight',
  style: 'warm hand-painted science fiction illustration, lived-in and gentle, rounded machinery, clear shapes, fine detail',
  palette: 'deep night blue, pale panelling, cyan light, marigold orange, violet grass, copper leaves',
  light: {
    morning: 'low peach light under a teal sky, or lamps coming up along a deck',
    day: 'clear soft light, long views',
    evening: 'two moons rising, small round lamps being lit',
    night: 'many stars, a ringed planet, warm windows',
  },
  sky: { clear: 'teal sky with a ringed planet low in it', grey: 'pearly cloud', wet: 'fine silver rain on violet grass' },
  avoid: 'gore, weapons, franchise ships or uniforms, logos',
};

export const farlight: ModDefinition = {
  id: 'farlight',
  name: 'Farlight',
  version: '0.1.0',
  description:
    'A station in the dark, two planets with people and animals of their own, and an old mail boat to live in and fly between them. Humans, androids, and folk with fur, feathers and gills.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0', combat: '^0.2.0', spacecraft: '^0.1.0' },
  optional: {
    augments: '^0.1.0',
    factions: '^0.1.0',
    governments: '^0.1.0',
    activities: '^1.0.0',
    animals: '^0.1.0',
    farming: '^0.1.0',
    crafting: '^0.1.0',
    firearms: '^0.1.0',
    fishing: '^0.1.0',
    power: '^0.1.0',
    water: '^0.1.0',
    weather: '^0.2.0',
    health: '^0.1.0',
    scenes: '^0.1.0',
  },
  conflicts: [
    'city',
    'town',
    'aldermere',
    'wrenfield',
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
    'magic',
    'infection',
    'scavenging',
  ],
  tags: ['setting', 'sci-fi', 'space', 'aliens'],
  setup(api) {
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    if (api.isLoaded('power')) {
      const grids = api.registry<GridDef>('power-grids');
      const inside = (id: string, name: string, districts: string[], station: string, mw: number) =>
        grids.add({ id, name, districts, inside: true, each: 2, stations: [{ id: `${id}.reactor`, kind: 'reactor', name: station, mw }] });
      inside('farlight', 'Station Power', ['promenade', 'docks'], 'The reactor under the Docks', 8);
      inside('oriel', 'Landing Power', ['landing', 'tessel'], 'The reactor at Landing', 6);
      inside('nacre', 'Shelf Power', ['shelf', 'lull'], 'The reactor on the Shelf', 6);
    }
    if (api.isLoaded('water')) {
      const nets = api.registry<WaterDef>('water-nets');
      const around = (id: string, name: string, districts: string[], from: WaterDef['from'], works: string) =>
        nets.add({
          id,
          name,
          districts,
          inside: true,
          from,
          works: { name: works, powered: districts[0]! },
          tower: { name: 'the main tank', hours: 12 },
          sewage: { name: 'the reclaimer', powered: districts[0]! },
        });
      around('farlight', 'Station Water', ['docks', 'promenade'], { kind: 'recycled', name: 'everybody, over and over' }, 'the recyclers');
      around('oriel', 'Landing Water', ['landing', 'tessel'], { kind: 'springs', name: 'the ice under the ridge' }, 'the melt house');
      around('nacre', 'Shelf Water', ['shelf', 'lull'], { kind: 'sea', name: 'the sea outside' }, 'the desalters');
    }
    if (api.isLoaded('factions')) for (const f of GROUPS) api.registry<FactionDef>('factions').add(f);
    if (api.isLoaded('governments')) for (const a of AREAS) api.registry<AreaDef>('areas').add(a);
    if (api.isLoaded('animals')) {
      for (const k of ANIMAL_KINDS) api.registry<AnimalKind>('animal-kinds').add(k);
      for (const a of ANIMALS) api.registry<AnimalSeed>('animal-seeds').add(a);
    }
    if (api.isLoaded('farming')) api.registry<GrowingPlace>('growing-places').add({ id: 'landing.field', beds: 8, share: 1 / 3 });
    for (const p of SPARRING) api.registry<SparringPartner>('sparring-partners').add(p);
    for (const s of SHIPS) api.registry<ShipDef>('ships').add(s);
    for (const p of PORTS) api.registry<PortDef>('ports').add(p);
    for (const s of SKILLS)
      api.stat({ id: s.id, label: s.label, kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.registry<CurrencyDef>('currencies').add(LUMENS);
    for (const item of ITEMS) api.item(item);
    for (const [id, variants] of Object.entries(SERVED_TEXT)) api.text(`served.${id}`, variants);
    for (const v of VOICES) api.registry<VoiceSheet>('voices').add(v);
    api.registry<PayrollRule>('payroll').add({ id: 'weekly', weekday: 4, hour: 17, allowance: 100, rate: 0 });
    for (const job of JOBS) api.registry<JobDef>('jobs').add(job);
    for (const w of WANTS) api.registry<WantDef>('agendas').add(w);
    const shops = api.registry<ShopDef>('shops');
    const shop = (id: string, title: string, subtitle: string) =>
      shops.add({ id: `farlight.shop-${id}`, tag: `shop:${id}`, title, subtitle, kind: 'items' });
    shop('groceries', 'The stalls', 'Whatever came up today');
    shop('pharmacy', 'The medicine drawer', 'Labelled twice, once in pictures');
    shop('workshop', 'Useful things', 'Tested by being sat on');
    registerBackgrounds(api);
    registerFarlightLines(api);
    const modes = api.registry<TravelMode>('travel-modes');
    modes.patch('bus', (m) => ({ ...m, available: () => false }));
    if (api.isLoaded('animals')) modes.patch('horse', (m) => ({ ...m, label: 'Lope' }));

    api.look({
      id: 'farlight.slate',
      title: 'Slate',
      icon: 'bag',
      frame: 'phone',
      names: { people: 'Aboard and about', money: 'Lumens', journal: 'Log' },
      colors: { bg: '#141a2e', ink: '#e8ecf7', muted: '#9aa6c4', tile: '#1f2742', line: '#36406a', accent: '#f0a24a' },
    });

    api.scenario({
      id: 'farlight.marigold',
      label: 'A ship of your own',
      quickStart: 'Start aboard the Marigold',
      description:
        'You have bought an old mail boat, and an android came with her. She’s standing on pad three at Farlight Station with the kettle on. The planet Oriel is three hours away and has people on it. Nacre is further, and it’s always evening there.',
      tags: ['sci-fi', 'space', 'aliens'],
      setup({ game, player }) {
        const t0 = hm(8);
        game.emit('time.advance', { to: t0 });
        game.emit('flag.set', { key: 'worldKit', value: 'station' });
        game.emit('flag.set', { key: GROUNDS_FLAG, value: GROUNDS as never });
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
          location: SHIP,
          homeId: SHIP,
          stats: {
            ...Object.fromEntries(NEEDS.map((n) => [n.id, 72])),
            [MONEY]: START_MONEY,
            'skill.cooking': 8,
            'skill.fitness': 14,
            'skill.charisma': 10,
          },
          inventory: { groceries: 2, 'deck-noodles': 2, 'late-letter': 1 },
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
        for (const [x, y] of [
          [me.id, 'pip'],
          ['pip', me.id],
        ] as const) {
          game.relate(x, y, { [AXES.familiarity]: 20, [AXES.affection]: 20 });
          game.setRelFlag(x, y, 'knowsName', true);
        }
        game.emit('agenda.init', { agendas: initialAgendas(WANTS) });
        const bg = applyBackground(game, me.id, player.background, START_MONEY);
        applyPlayerCustomizations(game, me.id, player);
        game.remember(me.id, ['pip'], 'I bought a ship. Pip was already aboard, and offered to carry my bag.', { kind: 'life', salience: 7 });
        game.narrate(
          'Your first morning on your own ship. The kettle is on, though you didn’t put it on, and somebody is humming one note in the galley. ' +
            'Through the round window there’s a street with lamps along it, and past the rail at the end of the street there are stars, all the way down.',
          'scene',
        );
        game.narrate(
          '“Good morning,” says Pip. “It is a morning. I have checked. The helm is through there, if you would like to go anywhere. Oriel is nice. It has a ground.”',
          'info',
        );
        if (bg?.intro) game.narrate(bg.intro, 'scene');
      },
    });
    api.registry<WorldRulesDef>('world-rules').add({
      id: 'farlight.rules',
      worldName: 'Farlight',
      era: 'sci-fi',
      tone: 'gentle lived-in science fiction: small ships, odd neighbours, dry humour; bodies come in many kinds and nobody makes a fuss about it',
      domainSuffix: '.far',
      loreSummary:
        'Farlight Station holds four hundred people above the planet Oriel, with a field to keep its air in. Oriel has violet grass, two moons, and people with the heads of wolves, hares, birds and frogs who have always lived there. Androids are people. So are humans who have changed their bodies with grown or built parts. Small ships and a shuttle go between. Further out is Nacre, where it is always evening, the air is too thin for most visitors, and moth, jelly and lizard folk live in a town of shells called Lull. Oriel’s animals all have six legs: lopes are ridden, tufts are combed for wool, and nibs sleep in your hood.',
      allowedTopics: [
        'ships',
        'the docks',
        'Oriel',
        'Tessel',
        'the moons',
        'Nacre',
        'Lull',
        'thin air and breathers',
        'lopes, tufts and nibs',
        'bodies and changing them',
        'food',
        'letters',
        'maps',
        'the field',
        'androids',
        'gossip',
      ],
      forbiddenConcepts: ['smartphone', 'social media', 'petrol', 'faster than light war', 'galactic empire', 'magic'],
      maxAutoSites: 0,
    });
  },
};
