// Performance budgets: options() < 5 ms, a perform < 20 ms (AI excluded), a simulated week
// < 1 s headless, a simulated year of resident lives < 2 s (T-401), save + load of a 60-day game < 300 ms. Prints the numbers; exits 1 if any budget is broken.
//   npm run bench [-- --seed 3]
import { Game, loadMods, MINUTES_PER_DAY, Rng } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';

const seedArg = process.argv.indexOf('--seed');
const seed = seedArg > 0 ? Number(process.argv[seedArg + 1]) : 1;
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = () => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]!;

const g = start();
const bot = new Rng([seed, 7, 7, 7]);
const optionTimes: number[] = [];
const performTimes: number[] = [];
const t0 = performance.now();
let weekMs = 0;
while (g.world.time < 60 * MINUTES_PER_DAY) {
  let t = performance.now();
  const opts = g.options().filter((o) => o.enabled && !o.input && o.minutes <= 8 * 60);
  optionTimes.push(performance.now() - t);
  const low = ['need.food', 'need.energy', 'need.hygiene'].some((n) => g.stat('player', n) < 30);
  const pool = low ? opts.filter((o) => ['Needs', 'Travel', 'Shop'].includes(o.category)) : opts;
  const pick = bot.pick(pool.length ? pool : opts);
  t = performance.now();
  g.perform(pick.key);
  // Long actions (sleep, shifts) simulate hours; budget the per-perform cost per hour of game time.
  performTimes.push((performance.now() - t) / Math.max(1, pick.minutes / 60));
  if (g.world.time >= 7 * MINUTES_PER_DAY && !weekMs) weekMs = performance.now() - t0;
  if (g.world.time % MINUTES_PER_DAY < pick.minutes) g.compact();
}
let t = performance.now();
const save = JSON.parse(JSON.stringify(g.save()));
const saveMs = performance.now() - t;
t = performance.now();
const loaded = Game.load(content, save).game;
const loadMs = performance.now() - t;
if (JSON.stringify(loaded.world) !== JSON.stringify(g.world)) throw new Error('load mismatch');

// A year of the city with the player idle: residents' coarse lives, routines, gossip, compaction every day.
const year = start();
t = performance.now();
for (let d = 0; d < 365; d++) {
  year.advance(MINUTES_PER_DAY);
  year.compact();
}
const yearMs = performance.now() - t;
if (year.runtimeProblems.length) throw new Error(`year: ${year.runtimeProblems[0]}`);

const rows: [string, number, number][] = [
  ['options() p95 ms', pct(optionTimes, 0.95), 5],
  ['perform p95 ms (per game hour)', pct(performTimes, 0.95), 20],
  ['simulated week s (random play)', weekMs / 1000, 1],
  ['simulated year s (residents, player idle)', yearMs / 1000, 2],
  ['save+load 60 days ms (JSON round trip)', saveMs + loadMs, 300],
];
let failed = false;
for (const [name, value, budget] of rows) {
  const ok = value < budget;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'OVER'} ${name.padEnd(40)} ${value.toFixed(2).padStart(8)}  (budget ${budget})`);
}
console.log(`seed ${seed}: ${g.log.length} events after 60 days, ${optionTimes.length} actions`);
process.exit(failed ? 1 : 0);
