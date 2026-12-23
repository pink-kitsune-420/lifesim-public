// Capture every world view mode in several places so world art can be reviewed side by side.
// Usage: node scripts/world-view-sheet.mjs --url http://127.0.0.1:4178 --out <dir> [--places "Bean & Bloom,home"] [--modes 3d,2.5d] [--size 1280x800] [--jobs 3]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://127.0.0.1:4178');
const out = arg('out', 'test-results/world-views');
const places = arg('places', 'home,Bean & Bloom').split(',');
const modes = arg('modes', '3d,2.5d,side-2d,top-down,vn').split(',');
const jobs = Number(arg('jobs', '3'));
const [width, height] = arg('size', '1280x800').split('x').map(Number);
// A place may end in "+outside" to step onto the street first; a 3d mode may name a camera, as in "3d:Top".
const LABELS = { '3d': '3D World', '2.5d': '2.5D World', 'side-2d': '2D Side', 'top-down': 'Top-Down', vn: 'VN' };

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function setMode(page, label) {
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: label, exact: true }).click();
}

/** One isolated life per place, so places can be captured at the same time. */
async function capture(spec) {
  const [place, ...extras] = spec.split('+');
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => errors.push(`${place}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${place}: ${m.text()}`));
  try {
    await page.goto(url);
    await page.getByTestId('title-play-now').click();
    await page.locator('button.act').waitFor();
    if (place !== 'home') {
      await page.locator('button.act').click();
      await page.getByRole('searchbox').fill(place);
      await page.locator('.rows .opt:enabled').first().click();
      await page.waitForTimeout(500);
    }
    let out3d = extras.includes('outside');
    for (const entry of modes) {
      const [mode, camera] = entry.split(':');
      await setMode(page, LABELS[mode]);
      if (out3d) {
        await page.getByRole('button', { name: 'Go outside', exact: true }).click();
        out3d = false;
      }
      if (camera) await page.getByRole('button', { name: camera, exact: true }).click();
      await page.waitForTimeout(mode === '3d' || mode === '2.5d' ? 3500 : 1000);
      const file = join(out, `${spec.toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${entry.toLowerCase().replace(/[^a-z0-9.-]+/g, '-')}.png`);
      await page.screenshot({ path: file, timeout: 30_000 });
      console.log(file);
    }
  } catch (e) {
    errors.push(`${place}: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
}

// A few at a time: software WebGL is CPU-heavy.
const queue = [...places];
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) await capture(queue.shift());
  }),
);
await browser.close();
if (errors.length) {
  console.log('ERRORS', [...new Set(errors)].slice(0, 12));
  process.exitCode = 1;
}
