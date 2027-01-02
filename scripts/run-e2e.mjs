// Run Playwright E2E tests in parallel locally, with one calm single-worker retry for load-sensitive failures.
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';

const rawArgs = process.argv.slice(2);
const noRetry = rawArgs.includes('--no-retry');
const forwardedArgs = rawArgs.filter((arg) => arg !== '--no-retry');

let explicitWorkers = null;
for (let i = 0; i < forwardedArgs.length; i++) {
  const arg = forwardedArgs[i];
  if (arg.startsWith('--workers=')) {
    explicitWorkers = Number(arg.slice('--workers='.length));
  } else if (arg === '--workers' && i + 1 < forwardedArgs.length) {
    explicitWorkers = Number(forwardedArgs[i + 1]);
  }
}

const envWorkers = process.env.LIFESIM_E2E_WORKERS ? Number(process.env.LIFESIM_E2E_WORKERS) : null;
const defaultWorkers = process.env.CI
  ? 1
  : envWorkers && Number.isFinite(envWorkers) && envWorkers > 0
    ? Math.floor(envWorkers)
    : Math.min(4, Math.max(1, Math.floor(availableParallelism() / 4)));

const workers = explicitWorkers !== null && Number.isFinite(explicitWorkers) && explicitWorkers > 0 ? explicitWorkers : defaultWorkers;
const pwCli = 'node_modules/@playwright/test/cli.js';
const runArgs = explicitWorkers !== null ? forwardedArgs : [...forwardedArgs, `--workers=${workers}`];

const runPw = (args) => {
  const res = spawnSync(process.execPath, [pwCli, 'test', ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) throw res.error;
  return res.status ?? 1;
};

const status = runPw(runArgs);
if (status === 0 || workers <= 1 || noRetry || process.env.CI) {
  process.exit(status);
}

const projectArgs = forwardedArgs.filter((arg, i) => {
  if (arg.startsWith('--project=')) return true;
  if (arg === '--project' && i + 1 < forwardedArgs.length) return true;
  return i > 0 && forwardedArgs[i - 1] === '--project';
});

console.log('\nRetrying failed Playwright tests calmly with --workers=1...');
const retryStatus = runPw(['--last-failed', '--workers=1', ...projectArgs]);
if (retryStatus === 0) {
  console.log('\nAll retried tests passed with --workers=1 (they only failed under parallel load).');
}
process.exit(retryStatus);
