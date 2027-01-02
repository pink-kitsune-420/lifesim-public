// The tests that have to do with what was just changed, within a minute or so. The whole suite is `npm run verify`.
//
//   npm run check                 what is not committed yet, or else the last commit: types, format and the nearest unit tests
//   npm run check -- --browser    that, and the nearest browser tests in a desktop window
//   npm run check -- --since main everything since then
//   --list          only say what would run          --minutes 5   more time for the browser tests (3)
//   --phone         browser tests at phone size too
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { BROAD } from './check/areas.mjs';
import { distances, graphOf, pickSpecs, pickUnits } from './check/pick.mjs';

const root = process.cwd();
const args = process.argv.slice(2);
const has = (f) => args.includes(`--${f}`);
const value = (f, other) => (has(f) ? args[args.indexOf(`--${f}`) + 1] : other);
const git = (...a) => spawnSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout;
const lines = (t) => t.split('\n').filter(Boolean);

const loose = () => lines(git('ls-files', '-o', '--exclude-standard'));
const since = value('since', lines(git('status', '--porcelain')).length ? 'HEAD' : 'HEAD~1');
const changed = [...new Set([...lines(git('diff', '--name-only', '--diff-filter=d', since)), ...loose()])];
const removed = lines(git('diff', '--name-only', '--diff-filter=D', since));
if (!changed.length && !removed.length) {
  console.log('Nothing has changed.');
  process.exit(0);
}

const files = [...lines(git('ls-files')), ...loose()].filter((f) => existsSync(f));
const isTest = (f) => /^(packages|mods|apps|templates)\/[^/]+\/test\/.*\.test\.ts$/.test(f);
const isSpec = (f) => /^e2e\/.*\.spec\.ts$/.test(f);
const isCode = (f) => /\.(ts|svelte|mjs)$/.test(f) && !isTest(f) && !isSpec(f);
const code = files.filter((f) => /\.(ts|svelte)$/.test(f) && !f.endsWith('.d.ts'));
const textOf = (list) => new Map(list.map((f) => [f, readFileSync(f, 'utf8')]));

// The names on the changed lines of the code itself.
const diff = git('diff', '-U0', since, '--', ...changed.filter(isCode), ...removed);
const added = loose()
  .filter(isCode)
  .map((f) => readFileSync(f, 'utf8'));
const words = new Set([...lines(diff).filter((l) => /^[+-](?![+-])/.test(l)), ...added].flatMap((l) => l.match(/[A-Za-z_$][\w$-]{3,}/g) ?? []));

// How long each took the last time.
const store = 'node_modules/.cache/lifesim-check.json';
const known = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : { specs: {} };
const unitTimes = {};
const results = 'node_modules/.vite/vitest';
for (const d of existsSync(results) ? readdirSync(results, { withFileTypes: true }).filter((e) => e.isDirectory()) : []) {
  const path = `${results}/${d.name}/results.json`;
  if (!existsSync(path)) continue;
  for (const p of Object.values(JSON.parse(readFileSync(path, 'utf8')).projects ?? {}))
    for (const [f, r] of Object.entries(p.files ?? {})) unitTimes[f] = r.duration / 1000;
}

const cores = Math.max(2, Math.floor(availableParallelism() * 0.75));
const units = files.filter(isTest);
const far = distances(graphOf(root, code), changed);
const unit = pickUnits({ tests: units, far, changed, words, texts: textOf(units), seconds: 40 * cores, longest: 30, times: unitTimes, broad: BROAD });

const pages = Math.min(4, Math.max(2, Math.floor(availableParallelism() / 4)));
const minutes = Number(value('minutes', 3));
const specs = files.filter(isSpec);
const inBrowser = has('browser');
const spec = pickSpecs({ specs, changed, words, texts: textOf(specs), seconds: (minutes * 60 * pages) / (has('phone') ? 2 : 1), times: known.specs });

const short = (f) =>
  f
    .replace(/\.(test|spec)\.ts$/, '')
    .replace(/^(apps|mods|packages)\/([^/]+)\/test\//, '$2/')
    .replace(/^e2e\//, '');
const list = (l) => l.map((t) => short(t.file)).join(', ') || 'none';
console.log(`${changed.length} changed files since ${since}.`);
console.log(`\nUnit tests: ${unit.picked.length} of ${units.length}.  ${list(unit.picked)}`);
if (unit.left.length) console.log(`  Related too, but further off: ${unit.left.length} files.`);
if (inBrowser) {
  console.log(`\nBrowser tests (${spec.areas.join(', ') || 'no area'}): ${spec.picked.length} of ${specs.length}.  ${list(spec.picked)}`);
  if (spec.left.length) console.log(`  Left for the whole suite: ${list(spec.left)}`);
}
if (has('list')) process.exit(0);

/** Runs something, and shows what it said only if it failed. */
const run = (name, cmd, more, env = {}) =>
  new Promise((done) => {
    const from = Date.now();
    const p = spawn(cmd, more, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (out += b));
    p.on('close', (status) => {
      console.log(`${status === 0 ? '✓' : '✗'} ${name} (${Math.round((Date.now() - from) / 1000)} s)`);
      if (status !== 0) console.log(out.split('\n').slice(-90).join('\n'));
      done({ ok: status === 0, out });
    });
  });
const bin = (f) => `node_modules/${f}`;
console.log('');
const pretty = changed.filter((f) => /\.(ts|mjs|js|svelte|md|json|css|ya?ml|html)$/.test(f));
const done = [];
const first = [run('unit tests', process.execPath, [bin('vitest/vitest.mjs'), 'run', `--maxWorkers=${cores}`, ...unit.picked.map((t) => t.file)])];
// Both remember what has not changed. `npm run typecheck` starts afresh.
const tsc = ['-p', 'tsconfig.json', '--noEmit', '--incremental', '--tsBuildInfoFile', 'node_modules/.cache/tsc.tsbuildinfo'];
first.push(run('types', process.execPath, [bin('typescript/bin/tsc'), ...tsc]));
const svelte = ['check', '-w', '@lifesim/web', '--silent', '--', '--incremental', '--threshold', 'error', '--output', 'human'];
if (changed.some((f) => /^(apps\/web|mods|packages)\//.test(f))) first.push(run('components', 'npm', ['run', ...svelte]));
if (pretty.length) first.push(run('format', process.execPath, [bin('prettier/bin/prettier.cjs'), '--check', '--ignore-unknown', ...pretty]));
done.push(...(await Promise.all(first)));
// A test with a stopwatch can be too slow while everything runs at once. Few that failed get a second go with the computer to themselves.
// eslint-disable-next-line no-control-regex
const plain = done[0].out.replace(/\x1b\[[0-9;]*m/g, '');
const fell = [...new Set([...plain.matchAll(/^\s*FAIL\s+(\S+\.test\.ts)/gm)].map((m) => m[1]))];
if (!done[0].ok && fell.length && fell.length <= 3) {
  done[0] = await run(`again by themselves: ${fell.join(', ')}`, process.execPath, [bin('vitest/vitest.mjs'), 'run', '--maxWorkers=1', ...fell]);
  if (done[0].ok) console.log('  They only fail under load. Worth a look if you changed what they measure.');
}

if (inBrowser) {
  const needsWiki = spec.picked.some((t) => t.file === 'e2e/wiki.spec.ts');
  done.push(await run('build', 'npm', ['run', 'build', '--silent'], needsWiki ? {} : { LIFESIM_SKIP_WIKI: '1' }));
  if (done.at(-1).ok) {
    const sizes = has('phone') ? ['--project=desktop', '--project=mobile'] : ['--project=desktop'];
    // One that fails gets a second go by itself: with others beside it, it may only have been slow.
    const args = (f, n) => [bin('@playwright/test/cli.js'), 'test', ...f, ...sizes, `--workers=${n}`, '--reporter=json'];
    const path = 'test-results/check.json';
    mkdirSync('test-results', { recursive: true });
    const go = (f, n, name) => run(name, process.execPath, args(f, n), { PLAYWRIGHT_JSON_OUTPUT_NAME: path });
    const files = () => {
      const all = {};
      const walk = (s, file) => {
        for (const q of s.specs ?? [])
          for (const t of q.tests)
            for (const r of t.results) {
              const it = (all[`e2e/${file}`] ??= { seconds: 0, ok: true });
              it.seconds += r.duration / 1000 / (has('phone') ? 2 : 1);
              if (!q.ok) it.ok = false;
            }
        for (const q of s.suites ?? []) walk(q, file);
      };
      for (const s of JSON.parse(readFileSync(path, 'utf8')).suites ?? []) walk(s, s.file);
      return all;
    };
    let last = await go(
      spec.picked.map((t) => t.file),
      pages,
      'browser tests',
    );
    if (existsSync(path)) {
      const all = files();
      for (const [f, r] of Object.entries(all)) known.specs[f] = Math.round(r.seconds);
      mkdirSync('node_modules/.cache', { recursive: true });
      writeFileSync(store, JSON.stringify(known));
      const again = Object.keys(all).filter((f) => !all[f].ok);
      if (!last.ok && again.length) last = await go(again, 1, `again, by themselves: ${again.map(short).join(', ')}`);
    }
    done.push(last);
  }
}
const ok = done.every((d) => d.ok);
console.log(ok ? '\nAll good. The whole suite runs in CI, or with `npm run verify`.' : '\nSomething failed.');
process.exit(ok ? 0 : 1);
