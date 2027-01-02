// Run TypeScript and Svelte checks in parallel (with incremental caches locally).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const cold = process.argv.includes('--cold') || Boolean(process.env.CI);
if (!cold) mkdirSync('node_modules/.cache', { recursive: true });

const run = (name, cmd, args) =>
  new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(cmd, args, {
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
      if (!ok && out.trim()) process.stderr.write(out.endsWith('\n') ? out : `${out}\n`);
      resolve(ok);
    });
  });

const tscArgs = ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json', '--noEmit'];
if (!cold) tscArgs.push('--incremental', '--tsBuildInfoFile', 'node_modules/.cache/tsc.tsbuildinfo');

const svelteArgs = ['run', 'check', '-w', '@lifesim/web', '--silent', '--', '--threshold', 'error', '--output', 'human'];
if (!cold) svelteArgs.push('--incremental');

const results = await Promise.all([run('tsc', process.execPath, tscArgs), run('svelte-check', 'npm', svelteArgs)]);
process.exit(results.every(Boolean) ? 0 : 1);
