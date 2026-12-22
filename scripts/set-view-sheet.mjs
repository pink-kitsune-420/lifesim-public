// Phase P gate: a contact sheet of every view in an angle set, per renderer, so each set view can be judged by eye.
// Needs a built app being served (npm run build, then vite preview). Writes one PNG per mode × set plus a JSON
// summary that flags blank frames and views drawn by the 3D fallback.
//
//   node scripts/set-view-sheet.mjs [--url http://127.0.0.1:4178] [--out set-view-sheets]
//        [--modes 2D,2.5D,3D] [--sets cutscene,side-scroller,studio] [--presets "Anthro Wolf,Harpy"]
//        [--styles modern-anime-cel,hard-cel,editorial-realism]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(' ')
    .split(/\s*--/)
    .filter(Boolean)
    .map((a) => {
      const [k, ...v] = a.split(' ');
      return [k, v.join(' ')];
    }),
);
const url = args.url || process.env.LIFESIM_TEST_URL || 'http://127.0.0.1:4178';
const out = args.out || 'set-view-sheets';
const modes = (args.modes || '2D,2.5D,3D').split(',');
const wantedSets = args.sets ? args.sets.split(',') : null;
const presets = args.presets ? args.presets.split(',').map((p) => p.trim()) : [null];
const styles = args.styles
  ? args.styles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  : [null];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: Number(args.scale || 1) });
await page.goto(url + '/#animation-lab');
await page.locator('#lab-group-character').click();
const stage = page.locator('[data-rig-renderer]').first();
const canvas = stage.locator('canvas').first();
const sets = page.getByLabel('Angle set', { exact: true });
const views = page.getByRole('group', { name: '3D orbit angle' });
const summary = [];

async function applyStyle(styleId) {
  if (!styleId) return;
  const menu = page.locator('details.look-menu');
  if (!(await menu.evaluate((el) => el.open))) await menu.locator('> summary').click();
  await page.getByLabel('Art style', { exact: true }).selectOption(styleId);
  if (await menu.evaluate((el) => el.open)) await menu.locator('> summary').click();
  await page.waitForTimeout(800);
}

for (const preset of presets) {
  if (preset) {
    await page
      .getByRole('navigation', { name: 'Studio navigation' })
      .getByRole('button', { name: 'Browse Species & Body Plan', exact: true })
      .click();
    await page.getByRole('group', { name: 'Species model presets' }).getByRole('button', { name: preset, exact: true }).click();
    await page.waitForTimeout(1500);
  }
  for (const styleId of styles) {
    await applyStyle(styleId);
    for (const mode of modes) {
      await page.getByRole('group', { name: 'Render mode' }).getByRole('button', { name: mode, exact: true }).click();
      await page.waitForTimeout(1200);
      const offered = await sets.locator('option').evaluateAll((o) => o.map((x) => x.value));
      for (const set of offered.filter((s) => !wantedSets || wantedSets.includes(s))) {
        await sets.selectOption(set);
        await page.waitForTimeout(400);
        // View buttons carry data-view; the group also holds toggles such as Spin, Snap and Tilt.
        const viewIds = await views.locator('[data-view]').evaluateAll((b) => b.map((x) => [x.dataset.view, x.textContent.trim()]));
        const frames = [];
        for (const [id, label] of viewIds) {
          await views.locator(`[data-view="${id}"]`).click();
          await page.waitForTimeout(1600);
          const box = await canvas.boundingBox();
          const shot = await page.screenshot({ clip: { x: box.x + box.width * 0.2, y: box.y, width: box.width * 0.6, height: box.height } });
          const fallback = (await stage.getAttribute('data-drawing-fallback')) ?? null;
          frames.push({ label, fallback, png: shot.toString('base64') });
        }
        // Compose in the page: one labelled row, and a coverage measure so a blank frame stands out.
        const composed = await page.evaluate(async (frames) => {
          const imgs = await Promise.all(
            frames.map(
              (f) =>
                new Promise((res) => {
                  const i = new Image();
                  i.onload = () => res(i);
                  i.src = 'data:image/png;base64,' + f.png;
                }),
            ),
          );
          const w = imgs[0].width,
            h = imgs[0].height,
            band = 34;
          const c = document.createElement('canvas');
          c.width = w * imgs.length;
          c.height = h + band;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#111';
          ctx.fillRect(0, 0, c.width, c.height);
          const coverage = imgs.map((img, k) => {
            ctx.drawImage(img, k * w, band);
            const data = ctx.getImageData(k * w, band, w, h).data;
            const [r0, g0, b0] = [data[0], data[1], data[2]];
            let differ = 0;
            for (let p = 0; p < data.length; p += 16)
              if (Math.abs(data[p] - r0) + Math.abs(data[p + 1] - g0) + Math.abs(data[p + 2] - b0) > 40) differ++;
            ctx.fillStyle = frames[k].fallback ? '#f0b44c' : '#e8e8f0';
            ctx.font = '600 18px sans-serif';
            ctx.fillText(frames[k].label + (frames[k].fallback ? ' (3D fallback)' : ''), k * w + 10, 23);
            return differ / (data.length / 16);
          });
          return { png: c.toDataURL('image/png').split(',')[1], coverage };
        }, frames);
        const name = [preset, styleId, mode, set]
          .filter(Boolean)
          .join('-')
          .replace(/[^\w.-]+/g, '_');
        writeFileSync(join(out, name + '.png'), Buffer.from(composed.png, 'base64'));
        summary.push({
          preset,
          style: styleId,
          mode,
          set,
          views: frames.map((f, k) => ({
            view: f.label,
            fallback: f.fallback,
            coverage: +composed.coverage[k].toFixed(3),
            blank: composed.coverage[k] < 0.02,
          })),
        });
        console.log(`${name}: ${frames.length} views${frames.some((f) => f.fallback) ? ', some drawn by the 3D fallback' : ''}`);
      }
    }
  }
}
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2));
await browser.close();
const blank = summary.flatMap((s) => s.views.filter((v) => v.blank).map((v) => `${s.mode}/${s.set}/${v.view}`));
if (blank.length) {
  console.error('Blank frames: ' + blank.join(', '));
  process.exitCode = 1;
}
