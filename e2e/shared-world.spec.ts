import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, fakeModel, test, watchErrors } from './fixtures';

// One world on a server, as `npm run world:play` starts it, with the page coming from there too.
let port = 0;
let home = '';
const dir = mkdtempSync(path.join(tmpdir(), 'lifesim-shared-'));
let server: ChildProcess | null = null;

/** The same one again after a restart, as people have it in their address bar. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address() as AddressInfo;
  await new Promise((done) => probe.close(done));
  return port;
}
async function serve() {
  port ||= await freePort();
  home = `http://127.0.0.1:${port}`;
  const args = ['apps/world-server/play.ts', '--world', 'aldermere', '--port', String(port), '--save', path.join(dir, 'world.json')];
  server = spawn('node_modules/.bin/tsx', [...args, '--serve-web', 'apps/web/dist', '--name', 'The Vale'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  await expect
    .poll(
      () =>
        fetch(`${home}/api/world/info`).then(
          (r) => r.ok,
          () => false,
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
}
async function stop() {
  const was = server;
  server = null;
  if (!was || was.exitCode !== null) return;
  const gone = new Promise((done) => was.on('exit', done));
  was.kill('SIGTERM');
  await gone;
}
test.afterEach(stop);
test.afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Through the door; `name` for someone new. */
async function enter(page: Page, name?: string) {
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto(home);
  await page.getByTestId('title-hosted-world').click();
  await expect(page.getByTestId('mp-life')).toContainText(name ? 'make a new character' : 'Yours is waiting');
  await page.getByTestId('mp-confirm-18').check();
  await page.getByTestId('mp-confirm-trust').check();
  await page.getByTestId('mp-connect-btn').click();
  if (name) {
    const wizard = page.getByRole('dialog');
    await wizard.getByRole('textbox', { name: /name/i }).first().fill(name);
    await wizard.getByRole('button', { name: /Review/ }).click();
    await wizard.getByRole('button', { name: 'Start life' }).click();
  }
  await expect.poll(() => look(page).then((s) => s.shared)).toBe(true);
}
const look = (page: Page) =>
  page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    const g = s.game;
    const me = g?.player;
    return {
      shared: !!s.shared,
      waiting: s.shared?.unanswered as number | undefined,
      me: me?.name as string | undefined,
      id: me?.id as string | undefined,
      money: me?.stats.money as number | undefined,
      here: (g?.players() ?? []) as string[],
      doing: s.timedActivity?.label as string | undefined,
    };
  });

test('two people share a world, and find it again after the server was away', async ({ page, browser }) => {
  test.slow();
  await serve();
  const errors = watchErrors(page);
  const context = await browser.newContext();
  const other = await context.newPage();
  await fakeModel(other);
  try {
    await enter(page, 'Wren');
    await enter(other, 'Ada');
    await expect.poll(() => look(page).then((s) => s.here.length)).toBe(2);
    const [wren, ada] = [await look(page), await look(other)];
    expect([wren.me, ada.me]).toEqual(['Wren', 'Ada']);

    // What one gives, the other has.
    const gave = await page.evaluate((to) => (globalThis as any).lifesim.session.perform(`core-life.hand-money|${to}|5`), ada.id!);
    expect(gave.ok).toBe(true);
    await expect.poll(() => look(other).then((s) => s.money)).toBe(ada.money! + 5);
    expect((await look(page)).money).toBe(wren.money! - 5);

    // Something that takes a while keeps only the one who does it busy.
    await other.evaluate(() => void (globalThis as any).lifesim.session.perform('core-life.breathe||'));
    await expect.poll(() => look(other).then((s) => s.doing)).toBe('Take a quiet breather');
    expect((await look(page)).doing).toBeUndefined();

    // A copy that is wrong puts itself right.
    await page.evaluate(() => ((globalThis as any).lifesim.session.game.world.flags.nonsense = 1));
    await expect.poll(() => page.evaluate(() => 'nonsense' in (globalThis as any).lifesim.session.game.world.flags), { timeout: 15_000 }).toBe(false);

    // The server goes away and comes back; nobody has to do anything.
    await stop();
    await expect(page.getByTestId('world-lost')).toBeVisible();
    await serve();
    await expect(page.getByTestId('world-lost')).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => look(page).then((s) => s.here.length), { timeout: 15_000 }).toBe(2);
    expect(await look(page)).toMatchObject({ me: 'Wren', money: wren.money! - 5, waiting: 0 });

    // Leaving and coming back later.
    await page.evaluate(() => (globalThis as any).lifesim.session.quit());
    await expect(page.getByTestId('title-hosted-world')).toBeVisible();
    await expect.poll(() => look(other).then((s) => s.here)).toEqual([ada.id]);
    await enter(page);
    expect((await look(page)).id).toBe(wren.id);
    expect(errors.filter((e) => !/WebSocket|ERR_CONNECTION/.test(e))).toEqual([]);
  } finally {
    await context.close();
  }
});

test('what one draws on a wall, the other sees there', async ({ page, browser }) => {
  test.slow();
  await serve();
  const errors = watchErrors(page);
  const context = await browser.newContext();
  const other = await context.newPage();
  await fakeModel(other);
  const drawn = (at: Page) =>
    at.evaluate(() =>
      // What the town's own people draw is there as well.
      ((globalThis as any).lifesim.session.game.world.flags.drawings?.list ?? [])
        .filter((d: any) => !d.town)
        .map((d: any) => [d.by, d.tool, d.strokes]),
    );
  try {
    await enter(page, 'Wren');
    await enter(other, 'Ada');
    const { id } = await look(page);
    await page.evaluate(() => (globalThis as any).lifesim.session.mutate((g: any) => g.give(g.player.id, 'drawing-chalk', 1)));
    const stage = page.getByTestId('world-stage-top-down');
    await stage.getByRole('button', { name: 'Go outside', exact: true }).click();
    const chalk = stage.getByRole('button', { name: 'Chalk here' });
    // An omnibus before the door can leave them a step too far from the wall.
    await expect(async () => {
      if (!(await chalk.isVisible())) await page.keyboard.press('w', { delay: 250 });
      await expect(chalk).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 40_000 });
    await chalk.click();
    const box = (await page.getByTestId('drawing-canvas').boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.getByTestId('drawing-hud').getByRole('button', { name: /^Done/ }).click();
    // With both of them busy nobody has to wait for the clock.
    await expect.poll(() => look(page).then((s) => s.doing)).toBe('Draw');
    await other.evaluate(() => void (globalThis as any).lifesim.session.perform('core-life.breathe||'));
    await expect.poll(() => drawn(other).then((list) => list.length), { timeout: 60_000 }).toBe(1);
    const [there, here] = [await drawn(other), await drawn(page)];
    expect(there).toEqual(here);
    expect(there[0].slice(0, 2)).toEqual([id, 'chalk']);
  } finally {
    await context.close();
  }
  expect(errors).toEqual([]);
});

test('two players can choose different chibi proportions and see both choices', async ({ page, browser }) => {
  await serve();
  const context = await browser.newContext();
  const other = await context.newPage();
  await fakeModel(other);
  const choose = async (at: Page, preset: string) => {
    await at.locator('[data-hub-btn="settings"]').click();
    await at.getByRole('button', { name: '2D chibi designer', exact: true }).click();
    const editor = at.getByRole('dialog', { name: '2D chibi designer' });
    await expect(editor.getByLabel('Chibi character').locator('option')).toHaveCount(1);
    await editor.getByRole('button', { name: preset, exact: true }).click();
    await editor.getByRole('button', { name: 'Apply to character' }).click();
    await editor.getByRole('button', { name: 'Done', exact: true }).click();
    await at.getByRole('button', { name: 'Back to the world' }).click();
  };
  try {
    await enter(page, 'Wren');
    await enter(other, 'Ada');
    const ids = [(await look(page)).id!, (await look(other)).id!];
    await choose(page, 'A · Rounded');
    await choose(other, 'B · Compact');
    for (const client of [page, other]) {
      await expect
        .poll(() =>
          client.evaluate((ids) => {
            const people = (globalThis as any).lifesim.session.game.world.characters;
            return ids.map((id) => people[id]?.flags.chibi2D?.shape.compact);
          }, ids),
        )
        .toEqual([0, 100]);
    }
  } finally {
    await context.close();
  }
});

test('two players can choose different regular 2D designs and see both choices', async ({ page, browser }) => {
  await serve();
  const context = await browser.newContext();
  const other = await context.newPage();
  await fakeModel(other);
  const choose = async (at: Page, label: string, waist: string) => {
    await at.locator('[data-hub-btn="settings"]').click();
    await at.getByRole('button', { name: 'Regular character designer', exact: true }).click();
    const editor = at.getByRole('dialog', { name: 'Regular character designer' });
    await expect(editor.getByLabel('Regular character').locator('option')).toHaveCount(1);
    await editor.getByLabel('Design name').fill(label);
    await editor.getByLabel('Waist', { exact: true }).fill(waist);
    await editor.getByRole('button', { name: 'Apply to character' }).click();
    await editor.getByRole('button', { name: 'Done', exact: true }).click();
    await at.getByRole('button', { name: 'Back to the world' }).click();
  };
  try {
    await enter(page, 'Wren');
    await enter(other, 'Ada');
    const ids = [(await look(page)).id!, (await look(other)).id!];
    await choose(page, 'Wren Look', '96');
    await choose(other, 'Ada Look', '112');
    for (const client of [page, other]) {
      await expect
        .poll(() =>
          client.evaluate((ids) => {
            const people = (globalThis as any).lifesim.session.game.world.characters;
            return ids.map((id) => [people[id]?.flags.figure2D?.label, people[id]?.flags.figure2D?.body.waist]);
          }, ids),
        )
        .toEqual([
          ['Wren Look', 0.96],
          ['Ada Look', 1.12],
        ]);
    }
  } finally {
    await context.close();
  }
});
