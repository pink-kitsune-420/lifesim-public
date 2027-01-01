// The game and its wiki, into apps/web/dist.
import { spawnSync } from 'node:child_process';

const run = (script, ...args) => {
  const { status } = spawnSync('npm', ['run', script, ...args], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, LIFESIM_WIKI: '1' },
  });
  if (status) process.exit(status);
};
run('build', '-w', '@lifesim/web');
run('wiki');
