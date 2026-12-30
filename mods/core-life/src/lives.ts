// Resident lives (T-401): everyone with a routine eats, sleeps, washes, works, goes out and pays their way. Off-screen
// that is simulated coarsely, once an hour; while they're with the player, every tick. Both levels of detail use the
// same rates, so detail changes how finely time is sliced, not what happens.

import { inWindow, minuteOfDay, routineAt, weekdayOf, type Character, type Game, type Id, type ModApi } from '@lifesim/engine';
import { tripOf } from './living';
import { DIFFICULTY, difficultyOf, MONEY, NEEDS } from './index';
import { sandboxRulesOf } from './sandbox-rules';

/** Weekly money for a resident, in the setting's currency (set by a setting mod in `flags.budget`). */
export type Budget = {
  /** Paid on `payday` (0 = Monday) at 04:00. */
  income: number;
  payday: number;
  /** Paid on `rentDay` at 04:00. */
  rent: number;
  rentDay: number;
  /** Bills, transport, small things: every day at 04:00. */
  daily: number;
  mealOut: number;
  mealHome: number;
  /** Spent per hour out (a drink, a ticket) when they can afford it. */
  outHour: number;
};

/** Hours they sleep at home; `from` 23, `to` 7 by default. */
export type Sleep = {
  from: number;
  to: number;
};

export type Doing = 'asleep' | 'home' | 'working' | 'out' | 'travelling';

const DEFAULT_SLEEP: Sleep = { from: 23, to: 7 };
const HUNGRY = 45;
const MEAL = 45;
const MEAL_GAP = 180;
/** Out only if this many meals out are still affordable after. */
const OUT_IF = 3;
const SPEND_OUT_IF = 50;

export const isResident = (c: Character) => !c.isPlayer && !!c.routine;
const sleepOf = (c: Character) => (c.flags.sleep as unknown as Sleep | undefined) ?? DEFAULT_SLEEP;
const budgetOf = (c: Character) => c.flags.budget as unknown as Budget | undefined;

/** At home in bed in their sleep window, or having a nap because they're worn out. */
export function isAsleep(game: Game, c: Character, t = game.world.time): boolean {
  const s = sleepOf(c);
  return c.location === c.homeId && (inWindow(minuteOfDay(t), s.from * 60, s.to * 60) || game.stat(c.id, 'need.energy') < 20);
}

/** What a resident is doing at time t, as far as their needs are concerned. */
export function doing(game: Game, c: Character, t = game.world.time): Doing {
  const home = c.location === c.homeId;
  if (isAsleep(game, c, t)) return 'asleep';
  if (tripOf(c)) return 'travelling';
  const block = routineAt(c, t);
  if (block?.busy && block.at === c.location) return 'working';
  return home ? 'home' : 'out';
}

/** Need changes per hour for what they're doing. */
function rates(game: Game, c: Character, what: Doing): Record<string, number> {
  const r: Record<string, number> = {};
  for (const n of NEEDS) r[n.id] = -n.perHour;
  const add = (id: string, v: number) => (r[id] = (r[id] ?? 0) + v);
  switch (what) {
    case 'asleep':
      return { 'need.food': -1.5, 'need.energy': 12, 'need.hygiene': -0.5, 'need.fun': 0, 'need.social': 0 };
    case 'home': {
      if (game.stat(c.id, 'need.hygiene') < 60) add('need.hygiene', 20);
      // Free time at home goes to whatever they're missing most: a show, a hobby, a call with a friend.
      const lower = game.stat(c.id, 'need.fun') <= game.stat(c.id, 'need.social') ? 'need.fun' : 'need.social';
      add(lower, 5);
      break;
    }
    case 'working':
      add('need.social', 2.5);
      add('need.fun', -1);
      break;
    case 'out':
      add('need.fun', 7);
      add('need.social', 5);
      break;
  }
  if (what !== 'working' && game.world.places[c.location]?.tags.includes('shower') && game.stat(c.id, 'need.hygiene') < 60) add('need.hygiene', 20);
  return r;
}

export interface LifeRow {
  who: Id;
  d: Record<string, number>;
  meal?: boolean;
}

/** One resident's changes over `hours` (1 off-screen, 0.25 on a tick next to the player). */
export function lifeRow(game: Game, c: Character, hours: number): LifeRow | null {
  const t = game.world.time;
  const what = doing(game, c, t);
  const d: Record<string, number> = {};
  for (const [k, v] of Object.entries(rates(game, c, what))) d[k] = v * hours;
  const b = budgetOf(c);
  let money = game.stat(c.id, MONEY);
  const spend = (x: number) => {
    const paid = Math.min(x, money);
    money -= paid;
    d[MONEY] = (d[MONEY] ?? 0) - paid;
  };
  let meal = false;
  const last = (c.flags.lastMeal as number | undefined) ?? -Infinity;
  if (what !== 'asleep' && what !== 'travelling' && game.stat(c.id, 'need.food') + (d['need.food'] ?? 0) < HUNGRY && t - last >= MEAL_GAP) {
    meal = true;
    d['need.food'] = (d['need.food'] ?? 0) + MEAL;
    if (b) spend(c.location !== c.homeId && money >= OUT_IF * b.mealOut ? b.mealOut : b.mealHome);
  }
  if (b) {
    // Out somewhere that sells things (a café, a bar): a drink, a snack. A walk in the park is free.
    const selling = game.world.places[c.location]?.tags.some((tag) => tag.startsWith('shop:'));
    if (what === 'out' && selling && money >= SPEND_OUT_IF) spend(b.outHour * hours);
    // The day's bills, payday and rent, at 04:00.
    if (minuteOfDay(t) === 4 * 60) {
      const wd = weekdayOf(t);
      if (wd === b.payday) {
        money += b.income;
        d[MONEY] = (d[MONEY] ?? 0) + b.income;
      }
      spend(b.daily);
      if (wd === b.rentDay) spend(b.rent);
    }
  }
  return { who: c.id, d, ...(meal ? { meal } : {}) };
}

/**
 * Rows travel packed, `[who, food, energy, hygiene, fun, social, money?, meal?]`, rounded to cents: these events
 * are a third of an uncompacted save otherwise.
 */
type Packed = [Id, ...number[]];
// Built on first use: lives.ts and index.ts import each other, so NEEDS isn't there yet at module load.
let packed: string[] | undefined;
const keys = () => (packed ??= [...NEEDS.map((n) => n.id), MONEY]);
const r2 = (x: number) => Math.round(x * 100) / 100;
/** A quarter-hour of needs wearing down, for someone the player controls. */
export function playerNeedTick(game: Game, c: Character): Record<string, number> {
  if (sandboxRulesOf(game).freezeNeeds) return {};
  const d: Record<string, number> = {};
  const pace = DIFFICULTY[difficultyOf(game)].needs;
  // Traits & active conditions scale need wear declaratively (the tick is a life row, not addStats).
  const drains = c.traits.map((t) => game.content.traits.get(t)?.drains).filter((x) => x !== undefined);
  for (const [cid, until] of Object.entries(c.conditions)) {
    if (until <= game.world.time) continue;
    const condDrains = game.content.conditions.get(cid)?.drains;
    if (condDrains) drains.push(condDrains);
  }
  const vitality = game.content.stats.has('attribute.vitality') ? game.stat(c.id, 'attribute.vitality') : 50;
  const vitalityScale = 1 - ((vitality - 50) / 50) * 0.12;
  for (const n of NEEDS) {
    let rate = n.perHour * pace;
    for (const dr of drains) rate *= dr[n.id] ?? 1;
    if (n.id === 'need.energy' && vitalityScale !== 1) rate *= vitalityScale;
    d[n.id] = -rate / 4;
  }
  return d;
}

export function pack(row: LifeRow): Packed {
  const vals = keys().map((k) => r2(row.d[k] ?? 0));
  if (row.meal) vals.push(1);
  while (vals.length && vals.at(-1) === 0) vals.pop();
  return [row.who, ...vals];
}

export function registerLives(api: ModApi): void {
  api.event<{ rows: Packed[]; lod?: Record<Id, Character['lod']> }>({
    id: 'core-life.lives',
    noise: true,
    reduce(world, data, content) {
      // Level-of-detail changes ride along with the tick's update rather than as events of their own.
      for (const [who, lod] of Object.entries(data.lod ?? {})) {
        const c = world.characters[who];
        if (c) c.lod = lod;
      }
      for (const [who, ...vals] of data.rows) {
        const c = world.characters[who];
        if (!c) continue;
        keys().forEach((k, i) => {
          const delta = vals[i] ?? 0;
          if (!delta) return;
          const def = content.stats.get(k);
          const v = (c.stats[k] ?? def?.initial ?? 0) + delta;
          c.stats[k] = Math.max(def?.min ?? -Infinity, Math.min(def?.max ?? Infinity, Math.round(v * 100) / 100));
        });
        if (vals[keys().length]) c.flags.lastMeal = world.time;
      }
    },
  });

  // One update per tick for everyone: the player's needs, residents next to the player in full detail, everyone else
  // once an hour. Residents' level of detail follows the player.
  api.system({
    id: 'core-life.lives',
    run(game) {
      const watched = new Set(
        game
          .players()
          .map((id) => game.char(id).location)
          .filter((at) => !game.world.places[at]?.hidden),
      );
      const onTheHour = minuteOfDay(game.world.time) % 60 === 0;
      const lod: Record<Id, Character['lod']> = {};
      const rows: Packed[] = [];
      for (const c of game.people()) {
        if (!isResident(c)) {
          // The player (and anyone else in full detail without a routine): needs wear down every tick.
          if (c.lod === 'full') rows.push(pack({ who: c.id, d: playerNeedTick(game, c) }));
          continue;
        }
        const want = watched.has(c.location) ? 'full' : 'abstract';
        if (c.lod !== want) lod[c.id] = want;
        // The 04:00 bills land on the hour whatever the level of detail.
        if (want === 'full') {
          const row = lifeRow(game, c, 0.25);
          if (row) rows.push(pack(row));
        } else if (onTheHour) {
          const row = lifeRow(game, c, 1);
          if (row) rows.push(pack(row));
        }
      }
      if (rows.length || Object.keys(lod).length) game.emit('core-life.lives', { rows, ...(Object.keys(lod).length ? { lod } : {}) });
    },
  });
}
