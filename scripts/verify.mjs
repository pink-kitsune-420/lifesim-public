// Staged verification runner:
//   Stage 1 (parallel): static checks, typecheck, format, server tests, licenses, sim, build:html
//   Stage 2 (dedicated CPU): full Vitest suite + sequential timing pass
//   Stage 3 (dedicated CPU): full Playwright suite (parallel locally, calm retry for load-sensitive failures)
//
// Flags:
//   --no-unit      skip Stage 2 (unit tests)
//   --no-e2e       skip Stage 3 (useful before pushing to public CI for cloud E2E)
//   --desktop      forward --project=desktop to Playwright
//   --workers=N    forward --workers=N to Playwright
//   --cold         disable incremental caches in typecheck and format:check
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const noUnit = args.includes('--no-unit');
const noE2e = args.includes('--no-e2e');
const desktop = args.includes('--desktop');
const cold = args.includes('--cold');
const useCache = !cold && !process.env.CI;
if (useCache) mkdirSync('node_modules/.cache/prettier', { recursive: true });
const workersArg = args.find((a) => a.startsWith('--workers='));
const overallStart = Date.now();

const runBuffered = (name, cmd, cmdArgs) =>
  new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(cmd, cmdArgs, {
      shell: process.platform === 'win32' && cmd === 'npm',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    child.on('error', (err) => {
      const secs = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`✗ ${name} (${secs} s)`);
      console.error(err.message);
      resolve(false);
    });
    child.on('close', (status) => {
      const ok = status === 0;
      const secs = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`${ok ? '✓' : '✗'} ${name} (${secs} s)`);
      if (!ok && out.trim()) {
        const tail = out.split('\n').slice(-100).join('\n');
        process.stderr.write(tail.endsWith('\n') ? tail : `${tail}\n`);
      }
      resolve(ok);
    });
  });

const runInherit = (name, cmd, cmdArgs) =>
  new Promise((resolve) => {
    const start = Date.now();
    console.log(`\n==> ${name}`);
    const child = spawn(cmd, cmdArgs, {
      shell: process.platform === 'win32' && cmd === 'npm',
      stdio: 'inherit',
      env: process.env,
    });
    child.on('error', (err) => {
      console.error(`✗ ${name}: ${err.message}`);
      resolve(false);
    });
    child.on('close', (status) => {
      const ok = status === 0;
      const secs = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`${ok ? '✓' : '✗'} ${name} (${secs} s)`);
      resolve(ok);
    });
  });

const stage1Start = Date.now();
console.log('==> Stage 1: static checks, server tests, sim & build:html (parallel)');
const stage1 = await Promise.all([
  runBuffered('public:check', process.execPath, ['scripts/check-public-files.mjs']),
  runBuffered('boundary:check', process.execPath, ['scripts/check-base-boundary.mjs']),
  runBuffered('typecheck', process.execPath, cold ? ['scripts/typecheck.mjs', '--cold'] : ['scripts/typecheck.mjs']),
  runBuffered('format:check', process.execPath, [
    'node_modules/prettier/bin/prettier.cjs',
    '--check',
    '.',
    ...(useCache ? ['--cache', '--cache-location', 'node_modules/.cache/prettier/.prettier-cache'] : []),
  ]),
  runBuffered('room:test', 'npm', ['run', 'room:test']),
  runBuffered('world:test', 'npm', ['run', 'world:test']),
  runBuffered('licenses', 'npm', ['run', 'licenses']),
  runBuffered('sim', 'npm', ['run', 'sim', '--', '7', '1', '--quiet']),
  runBuffered('build:html', process.execPath, ['scripts/build.mjs', '--html']),
]);
console.log(`Stage 1 finished in ${((Date.now() - stage1Start) / 1000).toFixed(1)} s`);
if (!stage1.every(Boolean)) process.exit(1);

if (!noUnit) {
  const unitOk = await runInherit('Stage 2: unit tests', process.execPath, ['scripts/run-tests.mjs']);
  if (!unitOk) process.exit(1);
}

if (!noE2e) {
  const e2eArgs = ['scripts/run-e2e.mjs'];
  if (desktop) e2eArgs.push('--project=desktop');
  if (workersArg) e2eArgs.push(workersArg);
  const e2eOk = await runInherit('Stage 3: e2e', process.execPath, e2eArgs);
  if (!e2eOk) process.exit(1);
}

console.log(`\nVerify passed in ${((Date.now() - overallStart) / 1000).toFixed(1)} s.`);
