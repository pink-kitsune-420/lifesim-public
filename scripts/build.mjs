// The game and its wiki, into apps/web/dist.
// Flags:
//   --html   also build the standalone single-file apps/web/dist/lifesim.html in parallel with the wiki.
// Env:
//   LIFESIM_SKIP_WIKI=1   skip generating wiki pages (keeps __WIKI__=true in Vite so the bundle stays identical).
import { spawn } from 'node:child_process';

const withHtml = process.argv.includes('--html');
const skipWiki = process.env.LIFESIM_SKIP_WIKI === '1';

const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32' && cmd === 'npm',
      env: { ...process.env, LIFESIM_WIKI: '1' },
    });
    child.on('error', reject);
    child.on('close', (status) => {
      if (status) reject(new Error(`${cmd} ${args.join(' ')} exited with code ${status}`));
      else resolve();
    });
  });

try {
  // Vite must finish first so it doesn't clean wiki/ or lifesim.html written into apps/web/dist/.
  await run('npm', ['run', 'build', '-w', '@lifesim/web']);

  const postTasks = [];
  if (!skipWiki) postTasks.push(run('npm', ['run', 'wiki']));
  if (withHtml) postTasks.push(run(process.execPath, ['scripts/build-single-html.mjs']));

  if (postTasks.length > 0) await Promise.all(postTasks);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
