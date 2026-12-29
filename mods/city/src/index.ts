import {
  appearanceDescriptor,
  applyBackground,
  applyPlayerCustomizations,
  type BackgroundDef,
  MONEY,
  OWN_HOUSE,
  NEEDS,
  pickTraits,
  routineSpot,
  startingMoney,
  type Budget,
  type Sleep,
  pay,
} from '@lifesim/mod-core-life';
import type { GridDef } from '@lifesim/mod-power';
import type { WaterDef } from '@lifesim/mod-water';
import type { FactionDef } from '@lifesim/mod-factions';
import type { AreaDef } from '@lifesim/mod-governments';
import { AREAS } from './areas';
import { GROUPS } from './groups';
import { AXES, initialAgendas, moveIn, moveOut, type WantDef } from '@lifesim/mod-social';
import type { JobDef, PayrollRule } from '@lifesim/mod-work';
import type { VoiceSheet } from '@lifesim/mod-core-life';
import {
  dayOf,
  fmtUntil,
  hm,
  MINUTES_PER_DAY,
  money,
  SLOTS,
  weekdayOf,
  type Character,
  type CharacterPresetDef,
  type Game,
  type Id,
  type Json,
  type ModApi,
  type ModDefinition,
  type ShopDef,
  type Panel,
  type ScenarioDef,
  flagsOf,
  playerIds,
} from '@lifesim/engine';
import { moveHome } from '@lifesim/mod-home';
import type { JailDef } from '@lifesim/mod-jail';
import { EASTFIELD_PRISON } from './jail';
import type { BillDef, PaymentSource } from '@lifesim/mod-bank';
import type { CourseDef, ExamDef } from '@lifesim/mod-learning';
import {
  BANK_PLACES,
  LEARNING_PLACES,
  COUPLES,
  FLATMATES,
  FLATS,
  HOME_PLACES,
  HOSTEL,
  HOSTEL_WEEK,
  DISTRICTS,
  HEALTH_PLACES,
  STYLE_PLACES,
  FLYING_PLACES,
  ITEMS,
  JOBS,
  NPCS,
  PLACES,
  PLAYER_HOME,
  RANGE_PLACE,
  SERVED_TEXT,
  SKILLS,
  TIES,
  VOICES,
  WANTS,
  type NpcSpec,
} from './data';
import type { AnimalSeed } from '@lifesim/mod-animals';
import type { GrowingPlace } from '@lifesim/mod-farming';
import type { FishingWater } from '@lifesim/mod-fishing';
import type { ArtBible } from '@lifesim/mod-scenes';

export * from './data';

export const RENT = 195;

/** A resident (or a new flatmate) as a character, placed where their routine has them at `t`. */
function npcCharacter(n: NpcSpec, t: number, home = n.home): Character {
  const c: Character = {
    id: n.id,
    name: n.name,
    descriptor: n.descriptor,
    pronouns: n.pronouns,
    age: n.age,
    lod: 'abstract',
    location: home,
    homeId: home,
    stats: { [MONEY]: n.money.savings },
    inventory: {},
    conditions: {},
    traits: n.traits,
    routine: n.routine,
    flags: { facts: n.facts, ...(n.secrets ? { secrets: n.secrets } : {}), ...lifeFlags(n) },
    bio: n.bio,
  };
  c.location = routineSpot(c, t)?.at ?? home;
  return c;
}

const rentOf = (game: Game) => (game.world.flags.rent as unknown as RentState | undefined) ?? { amount: RENT, debt: 0, missed: 0 };
/** The flatmate living with the player, if any. */
export const flatmateOf = (game: Game) => {
  const id = game.world.flags.flatmate as string | undefined;
  const c = id ? game.world.characters[id] : undefined;
  return c && c.homeId === game.player.homeId ? c : null;
};
/** In a house of their own there is nobody to pay, unless something is still owed. */
const noRent = (game: Game): boolean => !!game.world.places[game.player.homeId ?? '']?.tags.includes(OWN_HOUSE) && !rentOf(game).debt;
const nextRent = (now: number) => {
  const first = 7 * 1440 + hm(9);
  return first + Math.max(0, Math.floor((now - first) / (7 * 1440)) + 1) * 7 * 1440;
};

/** The other players who live where this one does. */
const housemates = (game: Game) =>
  playerIds(game.world).filter((id) => id !== game.world.playerId && game.char(id).homeId === game.player.homeId && !rentOf(game).hostel);
/** What the player pays each week: an equal share with whoever else lives there and pays. */
const weeklyRent = (game: Game) => {
  const r = rentOf(game);
  const others = housemates(game);
  const lodger = flatmateOf(game) ?? others.some((id) => flagsOf(game.world, id).flatmate);
  return Math.round((r.amount / (1 + others.length + (lodger ? 1 : 0))) * 100) / 100;
};

/** A resident's budget and sleep, as core-life reads them (T-401). Fridays are payday and Mondays rent day. */
function lifeFlags(n: NpcSpec): { budget: Budget; sleep?: Sleep } {
  const budget: Budget = { income: n.money.income, payday: 4, rent: n.money.rent, rentDay: 0, daily: 6, mealOut: 9, mealHome: 3, outHour: 6 };
  return { budget, ...(n.sleep ? { sleep: n.sleep } : {}) };
}

interface RentState {
  amount: number;
  debt: number;
  missed: number;
  /** Living in the hostel (after an eviction): a bed by the week. */
  hostel?: boolean;
}

/** Out: the flat is gone (and what was in it), the debt is written off against the deposit, and it's the hostel. */
function evict(game: Game, owed: number): void {
  const p = game.player;
  const mate = flatmateOf(game);
  if (mate) flatmateLeaves(game, mate.id);
  moveHome(game, p.id, HOSTEL, { leaveFurniture: true });
  game.setFlag(undefined, 'rent', { amount: HOSTEL_WEEK, debt: 0, missed: 0, hostel: true });
  game.setFlag(undefined, 'evictionNotice', null);
  game.setFlag(p.id, 'evicted', game.world.time);
  game.narrate(
    `The locks have been changed. Your things are in bags on the landing, minus the furniture: Mr. Albers keeps the deposit against the ${money(owed)} you owe, and the rest. ` +
      `You carry what you can to Riverside Hostel: a bunk, a locker, ${money(HOSTEL_WEEK)} a week.`,
    'bad',
  );
  game.remember(p.id, [], `Got evicted from my flat, owing ${money(owed)}. Living in Riverside Hostel now.`, { kind: 'life', salience: 9 });
}

function flatmateLeaves(game: Game, id: string): void {
  const spec = FLATMATES.find((f) => f.id === id);
  if (!spec) {
    // A partner who moved in (T-603): back to their old place; still together, just not under one roof.
    for (const [a, b] of [
      [game.player.id, id],
      [id, game.player.id],
    ] as const)
      game.setRelFlag(a, b, 'livesWith', null);
    moveOut(game, id);
    if (game.world.flags.flatmate === id) game.emit('city.flatmate', { id, home: game.char(id).homeId!, flatmate: null });
    return;
  }
  game.emit('city.flatmate', { id, home: 'eastfield.homes', flatmate: null });
}
/** The flatmate, if it's a partner who moved in. */
const livesWithPartner = (game: Game) => {
  const m = flatmateOf(game);
  return m && game.rel(game.player.id, m.id).flags.livesWith === true ? m : null;
};

/** Linden City's look for scene pictures (T-806), when the scenes mod is on. */
const ART_BIBLE: ArtBible = {
  id: 'city',
  style: 'cinematic documentary photograph of a modern European city, 35 mm lens, eye level, natural colour, fine film grain',
  palette: 'brick, wet asphalt and concrete, sodium-orange street lights against teal shade, plants and chalkboards in shop windows',
  light: {
    morning: 'early morning, low gold sunlight between buildings, long shadows',
    day: 'soft daylight, even and calm',
    evening: 'evening, warm windows and shop signs glowing, blue hour sky',
    night: 'night, sodium street lights, lit windows, deep blue shadows',
  },
  sky: {
    clear: 'clear sky',
    grey: 'overcast sky, flat soft light',
    wet: 'rain, wet pavements with reflections, droplets on windows',
  },
  avoid: 'snow, palm trees, skyscrapers, fantasy, cartoon',
};

export const city: ModDefinition = {
  id: 'city',
  name: 'Linden City',
  version: '0.7.3',
  migrations: [
    {
      to: '0.2.0',
      describe: 'residents have savings, weekly income and rent, shift workers sleep by day, Sam and Nina are a couple, and everyone wants something',
      run(world) {
        for (const n of NPCS) {
          const c = world.characters[n.id];
          if (!c) continue;
          Object.assign(c.flags, lifeFlags(n));
          c.stats[MONEY] ??= n.money.savings;
        }
        // Everyone's wants (T-403), from the start.
        world.flags.agendas ??= initialAgendas(WANTS) as unknown as Json;
        // Sam and Nina were a couple all along; older saves just hadn't said so.
        for (const [a, b] of COUPLES) {
          if (!world.characters[a] || !world.characters[b]) continue;
          for (const [x, y] of [
            [a, b],
            [b, a],
          ]) {
            const rel = ((world.relations[x!] ??= {})[y!] ??= { axes: {}, flags: {} });
            if (rel.flags.partner === undefined) rel.flags.partner = true;
          }
        }
      },
    },
    {
      to: '0.3.0',
      describe: 'a pharmacy and a GP practice open, and St Brigid’s Hospital can be visited',
      run(world) {
        for (const id of HEALTH_PLACES) world.places[id] = structuredClone(PLACES.find((p) => p.id === id)!);
      },
    },
    {
      to: '0.4.0',
      describe: 'a clothes shop (Second Look) and a laundrette (Suds) open',
      run(world) {
        for (const id of STYLE_PLACES) world.places[id] = structuredClone(PLACES.find((p) => p.id === id)!);
      },
    },
    {
      to: '0.5.0',
      describe: 'flats to move to, a hostel and a furniture shop',
      run(world) {
        for (const id of HOME_PLACES) world.places[id] ??= structuredClone(PLACES.find((p) => p.id === id)!);
      },
    },
    {
      to: '0.6.0',
      describe: 'Linden Savings Bank opens (phone and electricity bills start arriving if the bank mod is on)',
      run(world) {
        for (const id of BANK_PLACES) world.places[id] ??= structuredClone(PLACES.find((p) => p.id === id)!);
      },
    },
    {
      to: '0.7.0',
      describe: 'Linden Adult College and Ringroad Driving School open; a bookkeeper job at the office',
      run(world) {
        for (const id of LEARNING_PLACES) world.places[id] ??= structuredClone(PLACES.find((p) => p.id === id)!);
      },
    },
    {
      to: '0.7.1',
      describe: 'Existing shops and cash machines accept their new payment methods.',
      run(world) {
        for (const [id, tag] of [
          ['eastfield.noodle', 'cash-only'],
          ['oldtown.bank', 'atm'],
        ] as const) {
          const place = world.places[id];
          if (place && !place.tags.includes(tag)) place.tags.push(tag);
        }
      },
    },
    {
      to: '0.7.2',
      describe: 'a shooting range on Depot Road, for worlds with guns in them',
      run(world, { content }) {
        if (content.mods.some((m) => m.id === 'firearms')) world.places[RANGE_PLACE] ??= structuredClone(PLACES.find((p) => p.id === RANGE_PLACE)!);
      },
    },
    {
      to: '0.7.3',
      describe: 'an airfield opens east of town',
      run(world) {
        for (const id of FLYING_PLACES) world.places[id] ??= structuredClone(PLACES.find((p) => p.id === id)!);
      },
    },
  ],
  description:
    'A realistic small city: four districts, twenty-three places to go, ten residents with routines, five direct-entry jobs and weekly rent.',
  requires: { 'core-life': '^0.3.0', social: '^0.2.0', work: '^0.1.0', home: '^0.1.0' },
  optional: {
    jail: '^0.1.0',
    factions: '^0.1.0',
    governments: '^0.1.0',
    animals: '^0.1.0',
    farming: '^0.1.0',
    fishing: '^0.1.0',
    firearms: '^0.1.0',
    power: '^0.1.0',
    water: '^0.1.0',
    weather: '^0.2.0',
    transport: '^0.1.0',
    bank: '^0.1.0',
    learning: '^0.1.0',
    scenes: '^0.1.0',
  },
  conflicts: [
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
    'highspire',
    'glimmerfell',
  ],
  tags: ['setting', 'modern', 'realistic'],
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('rent', 'evictionNotice', 'flatmate', 'flatmateAd');
    if (api.isLoaded('power'))
      api.registry<GridDef>('power-grids').add({
        id: 'linden',
        name: 'City Power',
        districts: ['oldtown', 'northgate', 'eastfield', 'riverside'],
        // The old streets have had their cables underground since before anybody can remember where.
        buried: ['oldtown', 'northgate'],
        each: 10,
        stations: [
          { id: 'linden.wind', kind: 'wind', name: 'Harrow Hill wind farm', mw: 9, to: 'northgate' },
          { id: 'linden.solar', kind: 'solar', name: 'Eastfield solar field', mw: 8, to: 'eastfield' },
          { id: 'linden.nuclear', kind: 'nuclear', name: 'Marsh Point nuclear power station', mw: 16, to: 'northgate', far: 4 },
          { id: 'linden.hydro', kind: 'hydro', name: 'Linden Weir', mw: 6, to: 'riverside' },
          { id: 'linden.coal', kind: 'coal', name: 'Eastfield coal power station', mw: 16, to: 'eastfield' },
        ],
        tie: { name: 'the national grid', mw: 14 },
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
          id: 'linden-gas',
          name: 'Linden Gas',
          districts: ['oldtown', 'northgate', 'eastfield', 'riverside'],
          source: { kind: 'regulator', name: 'Eastfield gas regulator station', at: 'eastfield' },
        });
    if (api.isLoaded('water'))
      api.registry<WaterDef>('water-nets').add({
        id: 'linden',
        name: 'Linden Water',
        districts: ['oldtown', 'northgate', 'eastfield', 'riverside'],
        from: { kind: 'river', name: 'the river, upstream of everybody' },
        works: { name: 'Linden waterworks', powered: 'oldtown' },
        tower: { name: 'the Northgate water tower', hours: 10, at: 'northgate' },
        sewage: { name: 'Riverside sewage works', powered: 'riverside' },
      });
    if (api.isLoaded('factions')) for (const f of GROUPS) api.registry<FactionDef>('factions').add(f);
    if (api.isLoaded('governments')) for (const a of AREAS) api.registry<AreaDef>('areas').add(a);
    if (api.isLoaded('animals')) {
      const seeds = api.registry<AnimalSeed>('animal-seeds');
      seeds.add({ id: 'city.pepper', kind: 'dog', name: 'Pepper', coat: 'brown', home: 'riverside.homes', owner: 'greta', withOwner: true });
      seeds.add({ id: 'city.moritz', kind: 'dog', name: 'Moritz', coat: 'grey', home: 'oldtown.homes', owner: 'jonas', withOwner: true });
      // Somebody's once. The park has been home since the summer.
      seeds.add({ id: 'city.biscuit', kind: 'dog', name: 'Biscuit', coat: 'golden', home: 'riverside.park' });
    }
    if (api.isLoaded('fishing')) api.registry<FishingWater>('fishing-waters').add({ id: 'riverside.park', kind: 'river', depth: 2.5 });
    // Allotments by the river, for people who live up four flights of stairs.
    if (api.isLoaded('farming')) api.registry<GrowingPlace>('growing-places').add({ id: 'riverside.park', beds: 6 });
    if (api.isLoaded('jail')) api.registry<JailDef>('jails').add(EASTFIELD_PRISON);
    if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add(ART_BIBLE);
    for (const s of SKILLS)
      api.stat({ id: s.id, label: s.label, kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 0, format: 'level' });
    for (const item of ITEMS) api.item(item);
    for (const [id, variants] of Object.entries(SERVED_TEXT)) api.text(`served.${id}`, variants);
    const voiceSheets = api.registry<VoiceSheet>('voices');
    for (const v of VOICES) voiceSheets.add(v);
    // A walk here (T-1004): core-life's walk lines get these for this setting's parks.
    api.text('core-life.walk.day.park', [
      'You do a slow loop past the pond. Dogs, joggers, a man feeding pigeons.',
      'The path along the river is busy. You walk until your head is clear.',
      'Sun on the water, a breeze. You come back calmer.',
      'You walk under the plane trees and watch the river boats go by.',
      'Joggers, prams, a man asleep on a bench. The park at its most ordinary, and you like it.',
    ]);
    api.text('core-life.walk.night.park', [
      'The park is dark and quiet. Streetlights on wet paths.',
      'The river is black and slow. City lights wobble on the water.',
      'Under the plane trees, the city hums somewhere far away.',
    ]);
    api.registry<PayrollRule>('payroll').add({ id: 'weekly', weekday: 4, hour: 18, allowance: 100, rate: 0.1 });
    const jobs = api.registry<JobDef>('jobs');
    for (const job of JOBS) jobs.add(job);
    const wants = api.registry<WantDef>('agendas');
    // Classes, lessons and the driving test, if the learning mod is on (T-602).
    if (api.isLoaded('learning')) {
      const courses = api.registry<CourseDef>('courses');
      courses.add({
        id: 'bookkeeping',
        title: 'Bookkeeping',
        tag: 'college',
        fee: 120,
        schedule: [{ days: [0, 2], from: hm(19), to: hm(21) }],
        sessions: 8,
        skill: { stat: 'skill.computing', gain: 1.5 },
        certificate: { id: 'bookkeeping', label: 'Bookkeeping certificate' },
        description: 'Double entry, VAT returns and spreadsheets, twice a week for four weeks.',
      });
      courses.add({
        id: 'home-cooking',
        title: 'Home cooking',
        tag: 'college',
        fee: 90,
        schedule: [{ days: [1, 3], from: hm(19), to: hm(21) }],
        sessions: 6,
        skill: { stat: 'skill.cooking', gain: 4 },
        certificate: { id: 'food-hygiene', label: 'Food hygiene certificate' },
        description: 'Knife skills, stocks, and a food hygiene certificate at the end.',
      });
      courses.add({
        id: 'driving-lessons',
        title: 'Driving',
        tag: 'driving-school',
        fee: 0,
        lessonFee: 35,
        minutes: 60,
        lessonLabel: 'Take a driving lesson',
        firstLesson: 'Your first driving lesson. Mirror, signal, manoeuvre, apparently.',
        skill: { stat: 'skill.driving', gain: 8 },
        description: 'An hour round the industrial estate with an instructor who has seen everything.',
      });
      api.registry<ExamDef>('exams').add({
        id: 'driving-test',
        label: 'Driving test',
        tag: 'driving-school',
        fee: 62,
        minutes: 60,
        needs: [{ stat: 'skill.driving', min: 40, label: 'driving level 4' }],
        // About half pass at the minimum; practice helps.
        chance: (game, who) => 0.45 + (game.stat(who, 'skill.driving') - 40) / 50,
        grants: { flag: 'drivingLicence', label: 'You have a driving licence' },
        retakeDays: 3,
      });
    }

    // Bills, if the bank mod is on (T-504): the phone from day 10 and the electricity from day 20, every four weeks.
    if (api.isLoaded('bank')) {
      api.registry<PaymentSource>('payment-schedules').add({
        id: 'city.rent',
        schedule(game) {
          return game.world.flags.rent && !noRent(game)
            ? { label: 'Rent', due: nextRent(game.world.time), every: 7, amount: weeklyRent(game), owed: rentOf(game).debt }
            : null;
        },
      });
      const bills = api.registry<BillDef>('bills');
      bills.add({ id: 'phone', label: 'Phone bill', payee: 'Linden Mobile', amount: 15, every: 28, first: 10, cuts: 'phone' });
      bills.add({
        id: 'electricity',
        label: 'Electricity bill',
        payee: 'City Power',
        amount: 42,
        every: 28,
        first: 20,
        cuts: 'power',
        // The hostel's price includes the lights. Where several players live it comes to one of them.
        applies: (game) =>
          game.player.homeId !== HOSTEL && game.players().find((id) => game.char(id).homeId === game.player.homeId) === game.world.playerId,
      });
    }
    for (const w of WANTS) wants.add(w);

    api.text('work.shift.city.barista', [
      'Six hours of flat whites and small talk. Your feet hurt.',
      'The morning rush, then the lull. You only got one order wrong.',
      'You pull a perfect shot and nobody notices. You notice.',
      'Three regulars, one spilled latte, a tip jar with actual money in it.',
      'A slow, sunny shift. You learn a new latte art pattern.',
    ]);
    api.text('work.shift.city.kitchen-helper', [
      'Chopping, washing, the wok roaring. You eat leftovers standing up.',
      'A blur of orders. You smell of garlic for the rest of the night.',
      'The dishwasher breaks halfway through. You wash by hand.',
      'A quiet night for once. You prep for tomorrow.',
      'You burn your hand on a pan, slightly. The chef pretends not to see.',
    ]);
    api.text('work.shift.city.warehouse-picker', [
      'Eight hours of scanner beeps and aisles. Your step counter says 24,000.',
      'Pick, scan, stack, repeat. The shift ends in a haze of hi-vis.',
      'A pallet goes over in aisle six. Not your fault this time.',
      'Your scanner dies twice. The shift goes on.',
      "Rain on the roof all shift. Inside, it's boxes and more boxes.",
    ]);
    api.text('work.shift.city.office-assistant', [
      'Spreadsheets, a printer jam, three meetings that could have been emails.',
      'You answer the phones and fix the shared calendar. Nobody says thanks, but nobody complains.',
      'The printer works all day. Something must be wrong.',
      "You reorganise a filing cabinet. It's oddly satisfying.",
      'A long call with a supplier. You win, mostly.',
    ]);

    api.panel({
      id: 'city.rent',
      slot: SLOTS.money,
      order: 30,
      render(game) {
        const rent = game.world.flags.rent as unknown as RentState | undefined;
        if (!rent || noRent(game)) return null;
        const nextMonday = nextRent(game.world.time);
        const due = weeklyRent(game);
        const what = rent.hostel ? 'Hostel bed: ' : '';
        const mates = [flatmateOf(game)?.name, ...housemates(game).map((id) => game.char(id).name)].flatMap((n) => (n ? [n.split(' ')[0]!] : []));
        const share =
          mates.length === 1 ? ` (your half; ${mates[0]} pays the rest)` : mates.length ? ` (your share, with ${mates.join(' and ')})` : '';
        const blocks: Panel['blocks'] = [
          { type: 'text', text: `${what}${money(due)} due Monday 09:00, in ${fmtUntil(nextMonday - game.world.time)}${share}.` },
        ];
        if (rent.debt > 0) blocks.push({ type: 'text', text: `Behind by ${money(rent.debt)}.`, tone: 'bad' });
        if (game.world.flags.evictionNotice)
          blocks.push({ type: 'text', text: 'There is an eviction notice on your door.', tone: 'bad', strong: true });
        return { title: rent.hostel ? 'Hostel' : 'Rent', blocks };
      },
    });

    // What's new (T-1406): rent due within three days, or rent owed.
    api.panel({
      id: 'city.rent-note',
      slot: SLOTS.notes,
      order: 20,
      render(game) {
        const rent = game.world.flags.rent as unknown as RentState | undefined;
        if (!rent || noRent(game)) return null;
        const nextMonday = nextRent(game.world.time);
        const left = nextMonday - game.world.time;
        if (rent.debt <= 0 && left > 3 * 1440) return null;
        const due = weeklyRent(game);
        return {
          title: rent.debt > 0 ? `Rent: behind by ${money(rent.debt)}` : `Rent ${money(due)} due Monday 09:00`,
          opens: 'money',
          blocks: [{ type: 'text', text: `In ${fmtUntil(left)}.`, tone: rent.debt > 0 ? 'bad' : 'muted' }],
        };
      },
    });

    // Weekly rent, Mondays at 09:00. The first week was paid with the deposit.
    api.system({
      id: 'city.rent',
      each: 'player',
      every: 1440,
      offset: hm(9),
      run(game) {
        const t = game.world.time;
        if (weekdayOf(t) !== 0 || dayOf(t) === 0 || noRent(game)) return;
        const rent = rentOf(game);
        const p = game.player;
        const due = weeklyRent(game) + rent.debt;
        const cash = game.stat(p.id, MONEY);
        const to = rent.hostel ? 'the hostel' : 'Mr. Albers';
        if (cash >= due) {
          pay(game, p.id, -due, { with: rent.hostel ? 'The hostel' : 'Mr. Albers', category: 'housing', note: 'Rent' });
          game.narrate(`Rent day: ${money(due)} goes to ${to}.${rent.debt ? ' The arrears are cleared.' : ''}`, 'info');
          game.setFlag(undefined, 'rent', { ...rent, debt: 0, missed: 0 });
          if (game.world.flags.evictionNotice) game.setFlag(undefined, 'evictionNotice', null);
        } else if (game.world.flags.evictionNotice && !rent.hostel) {
          evict(game, due);
        } else {
          const missed = rent.missed + 1;
          game.setFlag(undefined, 'rent', { ...rent, debt: due, missed });
          const msg = rent.hostel
            ? `You can't pay for the week at the hostel. The manager lets it go, once: ${money(due)} by next Monday.`
            : missed === 1
              ? `Rent day, and you can't cover ${money(due)}. Mr. Albers leaves a polite note under the door.`
              : missed === 2
                ? `Second missed rent. The note under the door is not polite anymore: ${money(due)} by next Monday.`
                : `An eviction notice is taped to your door. You owe ${money(due)}. Pay it all by next Monday or you're out.`;
          game.narrate(msg, 'bad');
          game.remember(p.id, [], `Couldn't pay the rent (${money(due)} owed).`, { kind: 'money', salience: missed >= 2 ? 6 : 4 });
          if (missed >= 3 && !rent.hostel) game.setFlag(undefined, 'evictionNotice', true);
        }
      },
    });

    // Paying off arrears before rent day takes the eviction notice down.
    api.action({
      id: 'city.pay-rent',
      label: 'Pay your rent arrears',
      category: 'Phone',
      visible: (ctx) => ctx.actor.isPlayer === true && rentOf(ctx.game).debt > 0,
      variants: (ctx) => [{ key: 'all', label: `Pay your rent arrears (${money(rentOf(ctx.game).debt)})` }],
      available: (ctx) => (ctx.game.stat(ctx.actor.id, MONEY) < rentOf(ctx.game).debt ? "You can't cover it yet." : true),
      minutes: 5,
      perform(ctx) {
        const g = ctx.game;
        const r = rentOf(g);
        pay(g, ctx.actor.id, -r.debt, { with: r.hostel ? 'The hostel' : 'Mr. Albers', category: 'housing', note: 'Rent arrears' });
        g.setFlag(undefined, 'rent', { ...r, debt: 0, missed: 0 });
        if (g.world.flags.evictionNotice) g.setFlag(undefined, 'evictionNotice', null);
        g.narrate(
          `You transfer ${money(r.debt)} to ${r.hostel ? 'the hostel' : 'Mr. Albers'}. ${r.hostel ? '' : 'The notice comes down off your door.'}`.trim(),
          'good',
        );
      },
    });

    // Moving flats: two weeks' deposit and the first week up front.
    api.action({
      id: 'city.move',
      label: 'Move',
      category: 'Phone',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        FLATS.filter((f) => f.id !== ctx.actor.homeId && ctx.game.world.places[f.id]).map((f) => ({
          key: f.id,
          label: `Move to ${f.label} (${money(f.rent)} a week, ${money(2 * f.rent)} deposit)`,
        })),
      available(ctx) {
        const g = ctx.game;
        const f = FLATS.find((x) => x.id === ctx.variant!.key)!;
        if (f.id === PLAYER_HOME && ctx.actor.flags.evicted !== undefined) return "Mr. Albers won't rent to you again.";
        const r = rentOf(g);
        if (r.debt > 0 && !r.hostel) return 'Settle your rent arrears first.';
        if (g.stat(ctx.actor.id, MONEY) < 3 * f.rent) return `You need ${money(3 * f.rent)} for the deposit and the first week.`;
        return true;
      },
      minutes: 4 * 60,
      perform(ctx) {
        const g = ctx.game;
        const f = FLATS.find((x) => x.id === ctx.variant!.key)!;
        const mate = flatmateOf(g);
        const partner = livesWithPartner(g);
        if (mate && !partner) flatmateLeaves(g, mate.id);
        pay(g, ctx.actor.id, -3 * f.rent, { with: 'Letting agent', category: 'housing', note: 'Deposit and first rent' });
        moveHome(g, ctx.actor.id, f.id);
        // A partner comes too.
        if (partner) moveIn(g, partner.id, f.id);
        g.setFlag(undefined, 'rent', { amount: f.rent, debt: 0, missed: 0 });
        g.narrate(
          `Boxes, a borrowed van and four hours later, you live in ${f.label.replace(/^the /, 'the ')}. ${money(3 * f.rent)} gone on the deposit and the first week.`,
          'good',
        );
        g.remember(ctx.actor.id, [], `Moved into ${f.label}.`, { kind: 'life', salience: 7 });
      },
    });

    // A spare room: advertise, and someone answers within a few days.
    api.event<{ id: string; home: string; flatmate: string | null }>({
      id: 'city.flatmate',
      reduce(world, d) {
        const c = world.characters[d.id];
        if (c) c.homeId = d.home;
        if (d.flatmate) world.flags.flatmate = d.flatmate;
        else delete world.flags.flatmate;
        delete world.flags.flatmateAd;
      },
    });
    // A partner moving in shares the rent like a flatmate (T-603); moving out stops it.
    api.on('social.move-in', (ev, game) => {
      const d = ev.data as { who: string; home: string };
      if (d.home === game.player.homeId && game.world.flags.flatmate !== d.who)
        game.emit('city.flatmate', { id: d.who, home: d.home, flatmate: d.who });
    });
    api.on('social.move-out', (ev, game) => {
      const d = ev.data as { who: string };
      if (game.world.flags.flatmate === d.who) game.emit('city.flatmate', { id: d.who, home: game.char(d.who).homeId!, flatmate: null });
    });
    api.gate({
      id: 'city.flat-full',
      check(ctx, o) {
        if (o.actionId !== 'social.ask-move-in') return true;
        const mate = flatmateOf(ctx.game);
        return mate && mate.id !== ctx.target?.id ? `Your flat is full: ${mate.name.split(' ')[0]} has the spare room.` : true;
      },
    });
    api.action({
      id: 'city.advertise',
      label: 'Advertise for a flatmate',
      category: 'Phone',
      visible: (ctx) => ctx.actor.isPlayer === true && !!ctx.game.world.places[ctx.actor.homeId ?? '']?.tags.includes('spare-room'),
      available(ctx) {
        if (flatmateOf(ctx.game)) return 'You already have a flatmate.';
        if (ctx.game.world.flags.flatmateAd !== undefined) return 'Your ad is up. Give it a few days.';
        return true;
      },
      minutes: 20,
      perform(ctx) {
        ctx.game.setFlag(undefined, 'flatmateAd', ctx.game.world.time);
        ctx.game.narrate('You photograph the spare room in its best light and post the ad: half the rent, bills split.', 'info');
      },
    });
    api.system({
      id: 'city.flatmate',
      each: 'player',
      every: 1440,
      offset: hm(10),
      run(game) {
        const ad = game.world.flags.flatmateAd as number | undefined;
        if (ad === undefined || game.world.time - ad < 2 * MINUTES_PER_DAY) return;
        const p = game.player;
        const spec = FLATMATES.find((f) => !game.world.characters[f.id] || game.world.characters[f.id]!.homeId !== p.homeId) ?? FLATMATES[0]!;
        if (!game.world.characters[spec.id]) game.emit('character.add', { character: npcCharacter(spec, game.world.time, p.homeId!) });
        game.emit('city.flatmate', { id: spec.id, home: p.homeId!, flatmate: spec.id });
        for (const [a, b] of [
          [p.id, spec.id],
          [spec.id, p.id],
        ] as const) {
          game.setRelFlag(a, b, 'knowsName', true);
          game.relate(a, b, { [AXES.familiarity]: 15 });
        }
        game.narrate(`${spec.name} answers your ad, comes to see the room and moves in two days later. Half the rent is theirs now.`, 'good');
        game.remember(p.id, [spec.id], `${spec.name} moved into the spare room.`, { kind: 'life', salience: 6 });
      },
    });

    registerBackgrounds(api);

    // The pause screen is a smartphone here (T-1406).
    api.look({
      id: 'city.phone',
      title: 'Phone',
      icon: 'phone',
      frame: 'phone',
      names: { people: 'Contacts' },
      colors: { bg: '#1d212a', ink: '#ebe6dc', muted: '#9aa3b2', tile: '#2c323f', line: '#3a4152', accent: '#f0a43a' },
    });

    const firstMorning: ScenarioDef = {
      id: 'city.new-in-town',
      label: 'New in town',
      description: `You've just moved to Linden City with a suitcase, your savings and no job. Rent is ${money(RENT)} a week, due Mondays. The first week is paid.`,
      tags: ['modern', 'realistic', 'city'],
      setup({ game, player }) {
        const cafe = game.world.scenario === 'city.cafe-visit';
        const t0 = hm(7, 30);
        game.emit('time.advance', { to: t0 });
        for (const d of DISTRICTS) game.emit('district.add', { district: d });
        for (const p of PLACES) if (p.id !== RANGE_PLACE || api.isLoaded('firearms')) game.emit('place.add', { place: p });

        const needs = Object.fromEntries(NEEDS.map((n) => [n.id, 70]));
        const me: Character = {
          id: 'player',
          name: player.name,
          // How strangers see you (T-702); 'you' when no looks were picked (older callers).
          descriptor: player.appearance ? appearanceDescriptor(player.appearance) : 'you',
          pronouns: player.pronouns,
          age: player.age,
          isPlayer: true,
          lod: 'full',
          location: cafe ? 'oldtown.cafe' : PLAYER_HOME,
          homeId: PLAYER_HOME,
          stats: {
            ...needs,
            [MONEY]: startingMoney(game, 640),
            'skill.cooking': 8,
            'skill.fitness': 12,
            'skill.charisma': 10,
            'skill.computing': 15,
            'skill.service': 0,
          },
          inventory: { groceries: 2, 'instant-noodles': 3 },
          conditions: {},
          traits: pickTraits(game, player.traits, 3, !!player.sandbox),
          // No licence: Ringroad Driving School is in Eastfield (T-602). A background can bring one.
          flags: player.appearance ? { appearance: { ...player.appearance } } : {},
        };
        game.emit('character.add', { character: me });
        game.emit('player.set', { id: me.id });

        for (const n of NPCS) game.emit('character.add', { character: npcCharacter(n, t0) });
        for (const [a, b, fam, aff, ten] of TIES) {
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const) {
            game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff, [AXES.tension]: ten });
            game.setRelFlag(x, y, 'knowsName', true);
          }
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
        game.setFlag(undefined, 'rent', { amount: RENT, debt: 0, missed: 0 });
        // Who you were before (T-702): skills, money, papers, people you already know.
        const bg = applyBackground(game, me.id, player.background, 640);
        applyPlayerCustomizations(game, me.id, player);
        const cash = money(game.stat(me.id, MONEY));
        game.remember(me.id, [], `Moved into Linden Street 12, flat 4B, with ${cash} and no job.`, { kind: 'life', salience: 7 });
        game.narrate(
          cafe
            ? 'At Bean & Bloom a barista wipes the counter. A streak of paint runs across her fingers. Your boxes can wait at the flat.'
            : 'Your first morning in Linden City. Boxes in the hall, a mattress on the floor, sun through curtains that came with the flat. ' +
                `You have ${cash}, two bags of groceries and a week until rent is due. Time to find work, and maybe a few people to know.`,
          'scene',
        );
        if (bg?.intro) game.narrate(bg.intro, 'scene');
      },
    };
    api.scenario(firstMorning);
    api.scenario({
      ...firstMorning,
      id: 'city.cafe-visit',
      label: 'Morning at Bean & Bloom',
      quickStart: 'Start at Bean & Bloom',
      description: 'Your boxes are unpacked enough. Begin your first morning at the café in Old Town.',
    });
  },
};

/** Two people who already know each other (and have each other's number, if `number`). */
function acquaint(game: Game, a: Id, b: Id, fam: number, aff: number, number: boolean): void {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    game.setRelFlag(x, y, 'knowsName', true);
    if (number) game.setRelFlag(x, y, 'hasNumber', true);
    game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff });
  }
}

/** Starting backgrounds for Linden City (T-702). */
function registerBackgrounds(api: ModApi): void {
  const bgs = api.registry<BackgroundDef>('backgrounds');
  bgs.add({
    id: 'city.fresh-start',
    label: 'Fresh start',
    description: `New city, no history. ${money(640)} saved, a bit of everything, nobody you know.`,
  });
  bgs.add({
    id: 'city.back-home',
    label: 'Back home',
    description: `You grew up here and came back. ${money(420)}, a driving licence, and two old friends: Mara and Tom.`,
    money: 420,
    flags: { drivingLicence: true },
    setup(game, who) {
      acquaint(game, who, 'mara', 40, 40, true);
      acquaint(game, who, 'tom', 35, 35, true);
      game.remember('mara', [who], `${game.char(who).name} is back in town. We were at school together.`, { kind: 'life', salience: 5 });
    },
    intro: 'Mara and Tom both know you are back. Linden City looks smaller than you remember.',
  });
  bgs.add({
    id: 'city.hospitality',
    label: 'Hospitality veteran',
    description: `Years of cafés and kitchens elsewhere. Good with customers and a stove. ${money(520)}; you've met Jonas.`,
    money: 520,
    stats: { 'skill.service': 30, 'skill.cooking': 22 },
    setup(game, who) {
      acquaint(game, who, 'jonas', 20, 20, false);
    },
    intro: 'Jonas from Bean & Bloom said to drop by if you ever wanted work.',
  });
  bgs.add({
    id: 'city.bookkeeper',
    label: 'Bookkeeper between jobs',
    description: `A bookkeeping certificate, a driving licence and ${money(1100)} saved, but no friends here yet.`,
    money: 1100,
    stats: { 'skill.computing': 32 },
    flags: { drivingLicence: true, 'cert:bookkeeping': true },
    intro: 'Northgate has offices. Your certificate is in the folder on top of the boxes.',
  });
  bgs.add({
    id: 'city.student',
    label: 'Student',
    description: `Starting at the college, on ${money(260)} and good with computers. Elif is in your year.`,
    money: 260,
    stats: { 'skill.computing': 22, 'skill.fitness': 8 },
    setup(game, who) {
      acquaint(game, who, 'elif', 25, 25, true);
    },
    intro: 'Elif texted to say welcome. Money will be tight.',
  });

  // Curated starting archetypes for the Character Wizard.
  const presets = api.registry<CharacterPresetDef>('character-presets');
  presets.add({
    id: 'city.preset-drifter',
    label: 'Café Regular',
    tagline: 'Fresh in town with a curious streak and good energy.',
    bio: 'Just arrived in Linden City with two suitcases, a loose plan, and a habit of striking up conversations at coffee counters.',
    age: 24,
    pronouns: 'they',
    background: 'city.fresh-start',
    traits: ['friendly', 'creative'],
    quirks: ['coffee person', 'people watcher'],
    appearance: { hair: 'short-dark', look: 'denim' },
    startingStats: {
      'attribute.intelligence': 50,
      'attribute.vitality': 45,
      'attribute.presence': 62,
      'attribute.creativity': 53,
      'attribute.composure': 40,
      'skill.charisma': 18,
      'skill.cooking': 14,
    },
  });
  presets.add({
    id: 'city.preset-hometown',
    label: 'Hometown Returnee',
    tagline: 'Back on familiar streets with old friends and a licence.',
    bio: 'Left Linden City after school and came back five years later to see what stuck—and who still remembers the old stories.',
    age: 27,
    pronouns: 'she',
    background: 'city.back-home',
    traits: ['outgoing', 'ambitious'],
    quirks: ['knows shortcuts', 'nostalgic'],
    appearance: { hair: 'long-red', look: 'coat' },
    startingStats: {
      'attribute.intelligence': 52,
      'attribute.vitality': 54,
      'attribute.presence': 58,
      'attribute.creativity': 38,
      'attribute.composure': 48,
      'skill.charisma': 16,
      'skill.fitness': 18,
    },
  });
  presets.add({
    id: 'city.preset-chef',
    label: 'Night-Shift Cook',
    tagline: 'Quick on your feet, sharp at the stove, handy with regulars.',
    bio: 'Spent three winters working bustling cafés and bistros up north. Ready to build a quieter routine—or run the best counter in Old Town.',
    age: 29,
    pronouns: 'he',
    background: 'city.hospitality',
    traits: ['ambitious', 'sporty'],
    quirks: ['night owl', 'taste-tests everything'],
    appearance: { hair: 'curly-black', look: 'tattoos' },
    startingStats: {
      'attribute.intelligence': 42,
      'attribute.vitality': 62,
      'attribute.presence': 48,
      'attribute.creativity': 50,
      'attribute.composure': 48,
      'skill.cooking': 28,
      'skill.service': 32,
    },
  });
  presets.add({
    id: 'city.preset-student',
    label: 'Broke Creative',
    tagline: 'Tight budget, sharp mind, big plans for the semester.',
    bio: 'Living on instant noodles, library Wi-Fi, and late-night ideas. Stretches every euro while trying to turn skills into something real.',
    age: 21,
    pronouns: 'they',
    background: 'city.student',
    traits: ['bookish', 'creative'],
    quirks: ['sketchbook everywhere', 'over-caffeinated'],
    appearance: { hair: 'dyed-blue', look: 'glasses' },
    startingStats: {
      'attribute.intelligence': 64,
      'attribute.vitality': 38,
      'attribute.presence': 42,
      'attribute.creativity': 64,
      'attribute.composure': 42,
      'skill.computing': 28,
      'skill.charisma': 14,
    },
  });

  // Declarative storefront metadata for Linden City shops.
  const shops = api.registry<ShopDef>('shops');
  shops.add({
    id: 'city.shop-clothes',
    tag: 'shop:clothes',
    title: 'Wardrobe & Outfits',
    subtitle: 'Clothes, coats and everyday staples',
    kind: 'clothes',
  });
  shops.add({
    id: 'city.shop-furniture',
    tag: 'shop:furniture',
    title: 'Home & Furniture',
    subtitle: 'Beds, seating, desks and decor',
    kind: 'furniture',
  });
  shops.add({
    id: 'city.shop-gear',
    tag: 'shop:gear',
    title: 'Gear & Electronics',
    subtitle: 'Tools, hobbies, bags and everyday equipment',
    kind: 'equipment',
  });
  shops.add({
    id: 'city.shop-groceries',
    tag: 'shop:groceries',
    title: 'Groceries & Snacks',
    subtitle: 'Fresh ingredients and quick bites',
    kind: 'items',
  });
  shops.add({
    id: 'city.shop-bikes',
    tag: 'vehicles:bikes',
    title: 'Bikes & Boards',
    subtitle: 'City bikes, e-bikes, skateboards and mopeds',
    kind: 'vehicles',
  });
  api.registry<import('@lifesim/engine').WorldRulesDef>('world-rules').add({
    id: 'city.rules',
    worldName: 'Linden City',
    era: 'contemporary',
    tone: 'grounded, realistic small-city everyday life',
    domainSuffix: '.linden',
    loreSummary:
      'Linden City is a realistic, walkable small European-style city of four districts (Old Town, Riverside, Northgate, and Station Quarter) with local cafés, shops, commuter rail, and a regional stock exchange.',
    allowedTopics: [
      'cafe',
      'coffee',
      'food',
      'recipes',
      'cooking',
      'jobs',
      'work',
      'housing',
      'rent',
      'flats',
      'weather',
      'rain',
      'news',
      'markets',
      'stocks',
      'banking',
      'savings',
      'parks',
      'fitness',
      'gym',
      'books',
      'library',
      'music',
      'guitar',
      'photography',
      'fashion',
      'clothes',
      'bikes',
      'transit',
      'nightlife',
      'pubs',
      'community',
      'events',
      'hobbies',
      'vinyl',
      'art',
      'tech',
      'study',
    ],
    forbiddenConcepts: [
      'magic',
      'spell',
      'spells',
      'wizard',
      'dragon',
      'dragons',
      'dungeon',
      'elf',
      'elves',
      'orc',
      'spaceship',
      'starship',
      'laser',
      'lightsaber',
      'alien',
      'aliens',
      'teleport',
      'vampire',
      'zombie',
      'werewolf',
      'cyberware',
      'mech',
    ],
    maxAutoSites: 24,
  });
  shops.add({ id: 'city.shop-cars', tag: 'vehicles:cars', title: 'Used Cars', subtitle: 'Reliable commuters and hatchbacks', kind: 'vehicles' });
  shops.add({
    id: 'city.shop-aircraft',
    tag: 'vehicles:aircraft',
    title: 'Aircraft',
    subtitle: 'For people with hours in their logbook',
    kind: 'vehicles',
  });
}
