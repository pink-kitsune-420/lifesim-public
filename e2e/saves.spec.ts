import { readFileSync } from 'node:fs';
import { expect, openView, test } from './fixtures';

// Save slots in IndexedDB: autosave, slots after a reload, a copy, download and import, and the 60-day budget.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
});

test('slots, copies, download and import', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.locator('details.quick-edit-wrap > summary').click();
  await page.getByLabel('Name').fill('Kim');
  await page.getByRole('button', { name: 'Start with custom settings' }).click();
  await openView(page, 'settings');
  await page.getByRole('button', { name: 'Save a copy' }).click();
  await expect(page.getByRole('status')).toContainText('Saved a copy');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download save file' }).click()]);
  const file = await download.path();
  const save = JSON.parse(readFileSync(file, 'utf8'));
  expect(save.format).toBe('lifesim-save');

  await page.getByRole('button', { name: 'Back to title' }).click();
  await page.reload();
  const slots = page.getByRole('region', { name: 'Saved games' }).getByRole('listitem');
  await expect(slots).toHaveCount(2);
  await expect(slots.filter({ hasText: 'copy' })).toHaveCount(1);

  // Hold the slot write open to reproduce closing an imported life before IndexedDB commits it.
  await page.evaluate(() => {
    const w = window as any,
      session = w.lifesim.session,
      save = session.save.bind(session);
    session.save = async () => {
      await new Promise<void>((resolve) => {
        w.releaseImport = resolve;
      });
      session.save = save;
      return save();
    };
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await page.waitForFunction(() => typeof (window as any).releaseImport === 'function');
  await expect(page.getByRole('status', { name: 'Save import' })).toHaveText('Opening saved life…');
  await expect(page.locator('.place-name')).toHaveCount(0);
  await page.evaluate(() => (window as any).releaseImport());
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await openView(page, 'settings');
  await page.getByRole('button', { name: 'Back to title' }).click();
  await expect(slots).toHaveCount(3);
  await test.info().attach('slots', { body: await page.screenshot(), contentType: 'image/png' });
  await page.screenshot({ path: `test-results/screens/07-slots-${test.info().project.name}.png`, fullPage: true });

  await page.getByRole('button', { name: /Delete Kim \(imported\)/ }).click();
  const confirmBox = page.getByTestId('confirm-delete-slot');
  await expect(confirmBox).toBeVisible();
  await confirmBox.getByRole('button', { name: 'Cancel' }).click();
  await expect(slots).toHaveCount(3);
  await page.getByRole('button', { name: /Delete Kim \(imported\)/ }).click();
  await page.getByTestId('confirm-delete-slot').getByRole('button', { name: 'Confirm delete' }).click();
  await expect(slots).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('a 60-day game saves and loads in under 300 ms', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'timing once is enough');
  test.setTimeout(120_000);
  const r = await page.evaluate(async () => {
    type S = {
      newGame(s: string, p: object, seed?: number): void;
      game: {
        world: { time: number };
        log: unknown[];
        options(): { enabled: boolean; minutes: number; category: string; key: string; input?: unknown }[];
        perform(k: string): void;
        stat(w: string, s: string): number;
      };
      save(): Promise<void>;
      open(id: string): Promise<boolean>;
      slotId: string;
    };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Long', pronouns: 'they', age: 30 }, 9);
    await session.save();
    let seed = 9;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const g = session.game;
    while (g.world.time < 60 * 1440) {
      const opts = g.options().filter((o) => o.enabled && !o.input && o.minutes <= 480);
      const low = ['need.food', 'need.energy', 'need.hygiene'].some((n) => g.stat('player', n) < 30);
      const pool = low ? opts.filter((o) => ['Needs', 'Travel', 'Shop'].includes(o.category)) : opts;
      const list = pool.length ? pool : opts;
      g.perform(list[Math.floor(rand() * list.length)]!.key);
    }
    const raw = g.log.length;
    const t0 = performance.now();
    await session.save(); // compacts first, then writes
    const t1 = performance.now();
    const ok = await session.open(session.slotId);
    const t2 = performance.now();
    // Autosave after one more action only writes what changed.
    const g2 = session.game;
    g2.perform(g2.options().find((o) => o.key === 'core-life.wait||15')!.key);
    const t3 = performance.now();
    await session.save();
    const t4 = performance.now();
    return { raw, events: g.log.length, ok, save: t1 - t0, load: t2 - t1, autosave: t4 - t3 };
  });
  console.log(`browser 60 days: ${JSON.stringify(r)}`);
  expect(r.ok).toBe(true);
  expect(r.raw).toBeGreaterThan(15000);
  expect(r.events).toBeLessThan(15000);
  expect(r.save).toBeLessThan(300);
  expect(r.load).toBeLessThan(300);
  expect(r.autosave).toBeLessThan(100);
});
