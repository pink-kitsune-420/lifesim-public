import type { Page } from '@playwright/test';
import { a11yProblems } from './a11y';
import { expect, test, watchErrors } from './fixtures';

const life = (page: Page) =>
  page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    // Still loading.
    if (!session.game) return { drawings: [], town: [], busy: true };
    const { world } = session.game;
    const all = (world.flags.drawings?.list ?? []) as { tool: string; sign?: true; strokes: string; town?: true; found?: true; what?: string }[];
    // What the player made, and what the town did.
    return { drawings: all.filter((d) => !d.town), town: all.filter((d) => d.town), busy: !!session.timedActivity };
  });
async function line(page: Page) {
  const box = (await page.getByTestId('drawing-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.7, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 6 });
  await page.mouse.up();
}

test('you can spray a wall and paint your sign by hand, and take both off again', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    for (const item of ['spray-paint', 'scrubbing-brush']) session.game.give(session.game.player.id, item, 1);
  });
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  const stage = page.getByTestId('world-stage-side-2d');
  await stage.getByRole('button', { name: 'Go outside', exact: true }).click();

  const here = stage.getByRole('button', { name: 'Spray here' });
  const hud = page.getByTestId('drawing-hud');
  await here.click();
  await expect(hud.getByRole('button', { name: /^Done/ })).toBeDisabled();
  await line(page);
  await line(page);
  await page.keyboard.press('Control+z');
  expect((await a11yProblems(page)).filter((p) => p.includes('drawing') || p.startsWith('dialog') || p.startsWith('name'))).toEqual([]);
  // Put away, it waits for them to come back to it.
  await page.keyboard.press('Escape');
  await expect(hud).toHaveCount(0);
  await here.click();
  await hud.getByRole('button', { name: /^Done/ }).click();
  await expect.poll(() => life(page).then((l) => l.drawings.length), { timeout: 30_000 }).toBe(1);

  await here.click();
  await hud.getByRole('button', { name: 'The sign' }).click();
  await line(page);
  await hud.getByRole('button', { name: /^Done/ }).click();
  await expect.poll(() => life(page).then((l) => l.drawings.map((d) => !!d.sign)), { timeout: 30_000 }).toEqual([false, true]);
  const before = (await life(page)).drawings;

  await page.evaluate(() => (globalThis as any).lifesim.session.save());
  await page.reload();
  await page
    .getByRole('button', { name: /continue|resume/i })
    .first()
    .click();
  await expect.poll(() => life(page).then((l) => l.drawings)).toEqual(before);

  await stage.getByRole('button', { name: 'Scrub off' }).click();
  await page.evaluate(() => ((globalThis as any).lifesim.session.manualWarp = true));
  await expect.poll(() => life(page).then((l) => l.drawings.map((d) => !!d.sign)), { timeout: 30_000 }).toEqual([true]);
  expect(errors).toEqual([]);
});

test('what somebody of the town drew is on a wall when you come by', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await page.evaluate(() => {
    const { game } = (globalThis as any).lifesim.session;
    const { time } = game.world;
    const at = { by: 'mara', tool: 'spray', place: game.player.location, w: 1, h: 0.8, what: 'a test' };
    // The strokes of another, whatever it was: only that it goes up counts here.
    game.emit('drawing.town', { ...at, strokes: 'FBGgGgYgYgsgGg', at: time - 60, until: time - 20 });
  });
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  await page.getByTestId('world-stage-side-2d').getByRole('button', { name: 'Go outside', exact: true }).click();
  await expect.poll(() => life(page).then((l) => l.town.find((d) => d.what === 'a test')?.found), { timeout: 30_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('a picture AI is only asked when you switched that on and press the button, and what it thinks up can be changed and drawn', async ({
  page,
}) => {
  test.slow();
  const errors = watchErrors(page);
  const sent: { prompt: string }[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route('http://127.0.0.1:7860/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (!route.request().url().endsWith('/sdapi/v1/txt2img')) return route.fulfill({ status: 404, headers: cors });
    sent.push(route.request().postDataJSON());
    // A red ball with a dark rim on white, or on the second try nothing but white.
    const image = await page.evaluate((empty) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const c = canvas.getContext('2d')!;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 256, 256);
      if (!empty) {
        c.fillStyle = '#d63a34';
        c.strokeStyle = '#111';
        c.lineWidth = 7;
        c.arc(128, 128, 90, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
      return canvas.toDataURL('image/png').split(',')[1]!;
    }, sent.length === 2);
    return route.fulfill({ json: { images: [image] }, headers: cors });
  });
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  const setUp = (on: boolean) =>
    page.evaluate((ai) => {
      const { session } = (globalThis as any).lifesim;
      session.setSetting('scenes', 'source', 'sdapi');
      session.setSetting('scenes', 'endpoint', 'http://127.0.0.1:7860');
      session.setSetting('drawing', 'ai', ai);
      if (!session.game.has(session.game.player.id, 'paint-box')) session.game.give(session.game.player.id, 'paint-box', 1);
    }, on);
  await setUp(false);
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  const stage = page.getByTestId('world-stage-side-2d');
  await stage.getByRole('button', { name: 'Go outside', exact: true }).click();
  const here = stage.getByRole('button', { name: 'Paint here' });
  const hud = page.getByTestId('drawing-hud');
  const words = hud.getByRole('textbox', { name: 'What it should be' });
  await here.click();
  await expect(hud).toBeVisible();
  await expect(words).toHaveCount(0);
  await page.keyboard.press('Escape');

  await setUp(true);
  await here.click();
  await expect(hud).toContainText('Asks your own picture AI (127.0.0.1)');
  await words.fill('a red ball');
  expect(sent).toHaveLength(0);
  await words.press('Enter');
  const done = hud.getByRole('button', { name: /^Done/ });
  await expect(done).toBeEnabled({ timeout: 20_000 });
  expect(sent.map((s) => s.prompt)).toEqual([expect.stringMatching(/^a red ball, /)]);
  // Nothing about who they are or where they live goes along.
  expect(JSON.stringify(sent)).not.toMatch(/Alex|Linden/);
  expect((await a11yProblems(page)).filter((p) => p.includes('drawing') || p.startsWith('dialog') || p.startsWith('name'))).toEqual([]);

  // One that comes to nothing leaves what is there.
  await hud.getByRole('button', { name: 'Think of another' }).click();
  await expect(hud).toContainText('There was nothing on it that could be drawn');
  await expect(done).toBeEnabled();
  // With a line of their own on it, no idea takes its place.
  await line(page);
  await expect(hud.getByRole('button', { name: 'Think it up for me' })).toBeDisabled();
  await hud.getByRole('button', { name: 'Undo' }).click();
  await expect(hud.getByRole('button', { name: 'Think of another' })).toBeEnabled();
  await words.fill('naked people');
  await words.press('Enter');
  await expect(hud).toContainText('Everybody who walks past sees it');
  expect(sent).toHaveLength(2);
  await line(page);
  await done.click();
  await expect.poll(() => life(page).then((l) => l.drawings.length), { timeout: 60_000 }).toBe(1);
  const [drawn] = (await life(page)).drawings;
  expect(drawn!.strokes.split('.').length).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});
