// Run the Vitest suite, isolating CPU-budget timing tests into a sequential pass
// so parallel worker contention does not distort per-frame or save-timing assertions.
import { spawnSync } from 'node:child_process';

const TIMING_FILES = [
  'apps/web/test/body-ports.test.ts',
  'apps/web/test/skin-contacts.test.ts',
  'apps/web/test/saves.test.ts',
  'apps/web/test/species-model.test.ts',
  // Runs 5×60-day simulations (~13 s solo) that exceed the 30 s timeout under 12-worker parallel load.
  'packages/bundled/test/drift.test.ts',
];

const extraArgs = process.argv.slice(2);
const hasExplicitTarget = extraArgs.some((arg) => !arg.startsWith('-'));

function runVitest(args) {
  const res = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) throw res.error;
  return res.status ?? 1;
}

if (hasExplicitTarget) {
  process.exit(runVitest(extraArgs));
}

const excludeArgs = TIMING_FILES.flatMap((file) => ['--exclude', file]);
// With a worker for every core, the long scenarios run out of time though nothing is wrong with them.
const roomy = extraArgs.some((arg) => arg.startsWith('--maxWorkers')) ? [] : ['--maxWorkers=75%'];
const status1 = runVitest([...excludeArgs, ...roomy, ...extraArgs]);
if (status1 !== 0) process.exit(status1);

const status2 = runVitest(['--no-file-parallelism', '--maxWorkers=1', ...TIMING_FILES, ...extraArgs]);
process.exit(status2);
