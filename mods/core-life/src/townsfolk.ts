// More people about town, for worlds that want a busier street: ordinary residents with homes, work, habits and
// routines built from whatever places this world has. They live, travel and remember like everyone else.

import { hm, type Character, type Game, type Id, type Json, type ModApi, type Place, type Pronouns, type RoutineBlock } from '@lifesim/engine';
import { MONEY } from './index';
import type { Budget, Sleep } from './lives';

const HOW_MANY: Record<string, number> = { none: 0, some: 8, many: 20 };

const FIRST: Record<'she' | 'he' | 'they', string[]> = {
  she: ['Alma', 'Bea', 'Carys', 'Dalia', 'Elif', 'Freya', 'Hana', 'Imani', 'Jovana', 'Leila', 'Maren', 'Noor', 'Orla', 'Paloma'],
  he: ['Anton', 'Bilal', 'Cormac', 'Dario', 'Emeka', 'Felix', 'Gareth', 'Hugo', 'Idris', 'Kenji', 'Luca', 'Mateus', 'Osman', 'Pavel'],
  they: ['Ash', 'Briar', 'Ellis', 'Jules', 'Kit', 'Quinn', 'Remy', 'Sol'],
};
const LAST = ['Abara', 'Berg', 'Castell', 'Dunne', 'Eriksen', 'Farouk', 'Greco', 'Haas', 'Ibarra', 'Jensen', 'Kaur', 'Lindqvist', 'Moreau', 'Novak', 'Oyelaran', 'Petrov', 'Quist', 'Rahimi', 'Sousa', 'Tanaka', 'Vance', 'Wolff', 'Yilmaz', 'Zeller']; // prettier-ignore

interface Way {
  id: Id;
  ages: [number, number];
  /** What a stranger sees. */
  looks: string[];
  sleep: Sleep;
  income: number;
  /** Parts of the day: where, from when, for how long, on which days. The first tag this world has wins. */
  day: { tags: string[]; days: number[]; from: number; hours: number; doing: string; busy?: boolean; act?: Id }[];
  /** After "she", and after "they". */
  fact: [string, string];
}

const WEEK = [0, 1, 2, 3, 4, 5, 6];
const WORKDAYS = [0, 1, 2, 3, 4];
const WEEKEND = [5, 6];

const WAYS: Way[] = [
  {
    id: 'office',
    ages: [24, 58],
    looks: ['a commuter with a lanyard still on', 'someone in a smart coat, walking fast', 'a tired-looking desk worker with a big coffee'],
    sleep: { from: 23, to: 6.5 },
    income: 620,
    day: [
      { tags: ['office', 'bank', 'college', 'clinic'], days: WORKDAYS, from: 9, hours: 8, doing: 'getting through the day’s work', busy: true },
      { tags: ['bar', 'cafe', 'park'], days: [2, 4], from: 18, hours: 2.5, doing: 'winding down after work' },
      { tags: ['cafe', 'park'], days: WEEKEND, from: 10.5, hours: 2, doing: 'having a slow weekend morning' },
    ],
    fact: ['works in an office and counts down to Friday', 'work in an office and count down to Friday'],
  },
  {
    id: 'student',
    ages: [18, 27],
    looks: ['a student with an overfull backpack', 'someone in headphones, humming', 'a student with highlighter on both hands'],
    sleep: { from: 1, to: 8.5 },
    income: 240,
    day: [
      { tags: ['college', 'library'], days: WORKDAYS, from: 10, hours: 4, doing: 'studying', busy: true, act: 'read' },
      { tags: ['cafe', 'park'], days: WORKDAYS, from: 15, hours: 2, doing: 'putting off an essay' },
      { tags: ['bar', 'cafe'], days: [4, 5], from: 20, hours: 3, doing: 'out with friends' },
    ],
    fact: ['has an essay due, always', 'have an essay due, always'],
  },
  {
    id: 'early',
    ages: [58, 82],
    looks: ['an older neighbour with a newspaper', 'someone with silver hair and a very good hat', 'a retiree with a tartan shopping trolley'],
    sleep: { from: 22, to: 5.5 },
    income: 380,
    day: [
      { tags: ['park', 'outdoors'], days: WEEK, from: 8, hours: 1.5, doing: 'taking the morning air' },
      { tags: ['cafe', 'library'], days: WEEK, from: 10.5, hours: 2, doing: 'having the usual, at the usual table' },
      { tags: ['library', 'shop:groceries', 'park'], days: [0, 2, 4], from: 14.5, hours: 1.5, doing: 'taking their time' },
    ],
    fact: ['knows how every shop on the street has changed hands', 'know how every shop on the street has changed hands'],
  },
  {
    id: 'active',
    ages: [21, 48],
    looks: ['a runner stretching against a wall', 'someone with a gym bag and a water bottle', 'a cyclist with one trouser leg rolled up'],
    sleep: { from: 22.5, to: 6 },
    income: 540,
    day: [
      { tags: ['gym', 'martial-arts', 'park'], days: [0, 1, 3, 5], from: 7, hours: 1.5, doing: 'training', act: 'exercise' },
      { tags: ['warehouse', 'shop:gear', 'office'], days: WORKDAYS, from: 9.5, hours: 7, doing: 'working', busy: true },
      { tags: ['park', 'cafe'], days: WEEKEND, from: 11, hours: 2, doing: 'out for some fresh air' },
    ],
    fact: ['is training for something and will tell you about it', 'are training for something and will tell you about it'],
  },
  {
    id: 'errands',
    ages: [26, 60],
    looks: ['someone juggling two shopping bags', 'a parent reading a list aloud', 'someone in a paint-spotted jumper'],
    sleep: { from: 23, to: 7 },
    income: 430,
    day: [
      { tags: ['shop:groceries', 'shop:clothes', 'shop'], days: [0, 2, 4, 5], from: 10, hours: 1, doing: 'doing the shopping' },
      { tags: ['laundry', 'shop:pharmacy', 'shop:groceries'], days: [1, 3], from: 11, hours: 1.5, doing: 'getting errands done' },
      { tags: ['cafe', 'park'], days: WEEK, from: 13.5, hours: 1.5, doing: 'taking a breather' },
    ],
    fact: ['is always halfway through a list', 'are always halfway through a list'],
  },
  {
    id: 'late',
    ages: [22, 45],
    looks: ['someone in a band shirt and sunglasses', 'a night-shift worker with a thermos', 'someone who looks like they just woke up'],
    sleep: { from: 3, to: 11 },
    income: 470,
    day: [
      { tags: ['cafe', 'shop:takeaway'], days: WEEK, from: 13, hours: 1.5, doing: 'having breakfast at lunchtime' },
      { tags: ['shop:clothes', 'library', 'park'], days: [1, 3, 5], from: 15.5, hours: 1.5, doing: 'passing the afternoon' },
      { tags: ['bar', 'shop:takeaway'], days: [2, 3, 4, 5], from: 20, hours: 3, doing: 'just getting started' },
    ],
    fact: ['has not seen a sunrise from the right side in years', 'have not seen a sunrise from the right side in years'],
  },
];

const pick = <T>(game: Game, from: readonly T[]): T => from[game.rng.int(0, from.length - 1)]!;
/** Whole ticks, a little different for everyone. */
const quarter = (minutes: number) => Math.round(minutes / 15) * 15;

/** Their week, at places this world has, inside opening hours. */
function routineFor(game: Game, way: Way, open: readonly Place[]): RoutineBlock[] {
  const shift = game.rng.int(-2, 2) * 15;
  const out: RoutineBlock[] = [];
  for (const part of way.day) {
    const tag = part.tags.find((t) => open.some((p) => p.tags.includes(t)));
    if (!tag) continue;
    const place = pick(
      game,
      open.filter((p) => p.tags.includes(tag)),
    );
    const latest = hm(23, 45);
    const from = Math.max(quarter(hm(0) + part.from * 60) + shift, place.hours ? Math.ceil(place.hours.open / 15) * 15 : 0);
    const to = Math.min(quarter(from + part.hours * 60), latest, place.hours && place.hours.close > place.hours.open ? place.hours.close : latest);
    const days = part.days.filter((d) => place.hours?.days?.includes(d) ?? true);
    if (to - from < 45 || !days.length) continue;
    out.push({
      days,
      from,
      to,
      at: place.id,
      doing: part.doing,
      ...(part.busy ? { busy: true } : {}),
      ...(part.act ? { act: part.act } : {}),
    });
  }
  return out;
}

function addTownsfolk(game: Game, count: number): void {
  const places = Object.values(game.world.places);
  const open = places.filter((p) => p.public && !p.hidden && p.kind !== 'home');
  // They live in the same buildings as the other residents, never in a flat the player could rent.
  const settled = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.homeId !== game.player.homeId);
  const homes = [...new Set(settled.flatMap((c) => c.homeId ?? []))].filter((id) => {
    const home = game.world.places[id];
    return home?.hidden && !home.owner;
  });
  const taken = new Set(Object.values(game.world.characters).flatMap((c) => c.name.split(' ')));
  const looks = new Set(Object.values(game.world.characters).map((c) => c.descriptor));
  const fresh = (from: readonly string[]) => {
    const free = from.filter((n) => !taken.has(n));
    const name = pick(game, free.length ? free : from);
    taken.add(name);
    return name;
  };
  for (let i = 0; i < count; i++) {
    const way = WAYS[i % WAYS.length]!;
    const routine = routineFor(game, way, open);
    // A world without such buildings has them live where they spend their days.
    const homeId = homes.length ? homes[i % homes.length]! : routine[0]?.at;
    if (!routine.length || !homeId) continue;
    const pronouns: Pronouns = pick(game, ['she', 'he', 'she', 'he', 'they'] as const);
    const unseen = way.looks.filter((l) => !looks.has(l));
    const descriptor = pick(game, unseen.length ? unseen : way.looks);
    looks.add(descriptor);
    const budget: Budget = { income: way.income, payday: 4, rent: 150, rentDay: 0, daily: 6, mealOut: 9, mealHome: 3, outHour: 6 };
    const name = `${fresh(FIRST[pronouns])} ${fresh(LAST)}`;
    const character: Character = {
      id: `townsfolk.${i + 1}`,
      name,
      descriptor,
      pronouns,
      age: game.rng.int(way.ages[0], way.ages[1]),
      lod: 'abstract',
      location: homeId,
      homeId,
      stats: { [MONEY]: 300 + game.rng.int(0, 12) * 50 },
      inventory: {},
      conditions: {},
      traits: [],
      routine,
      flags: {
        facts: [`${pronouns} ${way.fact[pronouns === 'they' ? 1 : 0]}`],
        budget: budget as unknown as Json,
        sleep: way.sleep as unknown as Json,
      },
    };
    game.emit('character.add', { character });
  }
}

export function registerTownsfolk(api: ModApi): void {
  api.worldOption({
    id: 'core-life.townsfolk',
    label: 'Extra townsfolk',
    type: 'select',
    default: 'none',
    description: 'More residents with their own homes, work and habits, so places and streets are busier. Many needs a faster computer.',
    options: [
      { value: 'none', label: 'None' },
      { value: 'some', label: `Some (${HOW_MANY.some} more)` },
      { value: 'many', label: `Many (${HOW_MANY.many} more)` },
    ],
  });
  // Once, as the world's clock first moves: by then the setting has put its own people and places in.
  api.system({
    id: 'core-life.townsfolk',
    every: 15,
    run(game) {
      const count = HOW_MANY[String(game.option('core-life.townsfolk'))] ?? 0;
      if (!count || game.world.flags.townsfolk) return;
      game.setFlag(undefined, 'townsfolk', count);
      addTownsfolk(game, count);
    },
  });
}
