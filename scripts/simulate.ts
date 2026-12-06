// Headless playthrough: a simple bot plays N days and prints what the player would read.
//   npm run sim -- [days=3] [seed=1] [--quiet] [--setting town] [--packs examples/packs] [--with narrator]
import { fmtDateTime, Game, loadMods, MINUTES_PER_DAY, money } from '@lifesim/engine';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { speakerLabel } from '@lifesim/mod-ai-dialogue';
import { ledgerProblems } from '@lifesim/mod-core-life';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  emptyMetrics,
  makeBot,
  lifeEventStats,
  metricsMod,
  momentRate,
  modsForSetting,
  packToMod,
  readPackBytes,
  repetition,
  CHORE_CATEGORIES,
  MenuStats,
  settingScenarios,
} from '@lifesim/bundled';
import type { ModDefinition } from '@lifesim/engine';

const settingAt = process.argv.indexOf('--setting');
const setting = settingAt > 0 ? process.argv[settingAt + 1]! : 'city';
const packsAt = process.argv.indexOf('--packs');
// Optional bundled mods to turn on as well (`--with narrator,portraits`).
const withAt = process.argv.indexOf('--with');
const extra = withAt > 0 ? process.argv[withAt + 1]!.split(',').filter(Boolean) : [];
const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !['--setting', '--packs', '--with'].includes(all[i - 1]!));

// User mods from a folder (T-801): every .json or .zip pack in it, checked before anything runs.
const packs: ModDefinition[] = [];
if (packsAt > 0) {
  const dir = process.argv[packsAt + 1]!;
  for (const file of readdirSync(dir)
    .filter((f) => /\.(json|zip)$/i.test(f))
    .sort()) {
    const r = packToMod(await readPackBytes(new Uint8Array(readFileSync(join(dir, file)))));
    if (!r.ok) {
      console.log(`[packs] ${file} not loaded:\n  ${r.errors.join('\n  ')}`);
      process.exitCode = 1;
      continue;
    }
    packs.push(r.mod);
    console.log(`[packs] ${file}: ${r.mod.name} ${r.mod.version}`);
  }
}
const days = Number(args[0] ?? 3);
const seed = Number(args[1] ?? 1);
const quiet = process.argv.includes('--quiet');

const metrics = emptyMetrics();
const observer = metricsMod(
  metrics,
  [...BUNDLED_MODS, ...packs].map((m) => m.id),
);
const all = [...BUNDLED_MODS, ...packs, observer];
const { content } = loadMods(all, [...modsForSetting(all, setting, [...DEFAULT_MODS, ...extra]), ...packs.map((p) => p.id), observer.id]);
for (const p of content.problems) console.log(`[mods] ${p.severity}: ${p.message}`);
const scenario = settingScenarios(content, setting)[0]!.id;
const g = Game.create(content, scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const choose = makeBot(g, seed);

let shown = g.log.length - 1;
const flush = () => {
  for (const ev of g.log.slice(shown + 1)) {
    if (quiet) continue;
    if (ev.type === 'talk.line') {
      const who = speakerLabel(g, g.world.playerId, ev.data.line);
      console.log(`${fmtDateTime(ev.t).padEnd(22)}   ${who ? `${who}: ` : ''}${ev.data.line.text}`);
    }
    if (ev.type !== 'narrate') continue;
    console.log(`${fmtDateTime(ev.t).padEnd(22)} ${ev.data.kind === 'scene' ? '' : `[${ev.data.kind}] `}${ev.data.text}`);
  }
  shown = g.log.length - 1;
};
flush();
let actions = 0;
let day = 0;
let rawEvents = g.log.length;
const menu = new MenuStats();
while (g.world.time < days * MINUTES_PER_DAY) {
  const options = g.options();
  const opt = choose(options);
  menu.note(options, opt, g);
  if (!quiet) console.log(`${''.padEnd(22)} > ${opt.label}`);
  const before = g.log.length;
  g.perform(opt.key);
  rawEvents += g.log.length - before;
  actions++;
  flush();
  if (Math.floor(g.world.time / MINUTES_PER_DAY) !== day) {
    day = Math.floor(g.world.time / MINUTES_PER_DAY);
    g.compact();
    shown = g.log.length - 1;
  }
}

const p = g.player;
console.log('\n--- summary ---');
console.log(
  `${fmtDateTime(g.world.time)} · ${actions} actions · ${g.log.length} events kept of ${rawEvents} · money ${money(g.stat(p.id, 'money'))}`,
);
console.log(`job: ${JSON.stringify(p.flags.job ?? null)}`);
console.log(
  `mood ${g.derived(p.id, 'mood')} · ` +
    ['need.food', 'need.energy', 'need.hygiene', 'need.fun', 'need.social'].map((n) => `${n.slice(5)} ${Math.round(g.stat(p.id, n))}`).join(' · '),
);
const known = Object.entries(g.world.relations[p.id] ?? {}).filter(([, r]) => r.flags.knowsName);
console.log(
  `knows: ${known.map(([id]) => `${g.char(id).name} (fam ${Math.round(g.axis(id, p.id, 'rel.familiarity'))}, aff ${Math.round(g.axis(id, p.id, 'rel.affection'))})`).join(', ') || 'nobody'}`,
);
console.log(
  `seen: ${momentRate(metrics)} NPC moments per public hour (${metrics.moments} in ${metrics.publicHours} h) · ${metrics.npcTalks} talks started by residents`,
);
const life = lifeEventStats(metrics);
console.log(
  `life events: ${life.events} (${Math.round(life.personalShare * 100)}% with your own people or history) · ${life.follows} follow-ups · ${life.repeats} openings repeated within 14 days · ${life.fewChoices} with fewer than 2 choices`,
);
const rep = repetition(g);
console.log(
  `menu: median ${menu.median} options visible (Now and Act; ${menu.sizes.length} decisions); Act tree: median ${menu.levelMedian} rows a level`,
);
console.log(`chores: ${Math.round(menu.choreShare * 100)}% of actions (${menu.chores} of ${menu.actions}: ${CHORE_CATEGORIES.join(', ')})`);
console.log(
  `lines: ${rep.lines} shown, ${(rep.rate * 100).toFixed(1)}% repeat one from the last two days (${rep.repeated}; written text, info notices aside)`,
);
// Soak checks: no runtime problems, every stat finite, money plausible, the log replays.
const checks: string[] = [];
if (g.runtimeProblems.length) checks.push(`runtime problems: ${JSON.stringify(g.runtimeProblems.slice(0, 5))}`);
for (const c of Object.values(g.world.characters))
  for (const [k, v] of Object.entries(c.stats)) if (!Number.isFinite(v)) checks.push(`${c.id}.${k} is ${v}`);
const cash = g.stat(p.id, 'money');
if (cash < -500 || cash > 100000) checks.push(`implausible money ${cash}`);
for (const m of ledgerProblems(g)) checks.push(`ledger: ${m}`);
if (JSON.stringify(Game.replay(g.content, g.log).world) !== JSON.stringify(g.world)) checks.push('replay does not rebuild the world');
console.log(
  checks.length
    ? `CHECKS FAILED:\n- ${checks.join('\n- ')}`
    : 'checks: ok (no runtime problems, stats finite, money plausible, ledger reconciles, replay equal)',
);
if (checks.length) process.exitCode = 1;
