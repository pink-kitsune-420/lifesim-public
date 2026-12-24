import { actPath, expect, goTo, openAct, test, startLife } from './fixtures';
import type { Page } from '@playwright/test';

// T-1405: a star pins up to three things to the top bar. Pins belong to the save (they survive a reload), show only
// when they can be done here, and never change the world.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });
const logLength = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { lifesim: { session: { game: { log: unknown[] } } } }).lifesim.session.game.log.length);

test('pinned shortcuts: up to three, kept with the save, shown when they can be done (T-1405)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await startLife(page);
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  const bar = page.getByRole('banner');
  const dock = page.getByRole('navigation', { name: 'What you do' });

  // Pin a shower from a search, and the café from Go: nothing happens in the world.
  const before = await logLength(page);
  const act = await openAct(page);
  await act.getByRole('searchbox', { name: 'What do you do?' }).fill('shower');
  await act.getByRole('button', { name: 'Pin Take a shower to the top bar' }).click();
  await expect(act.getByRole('button', { name: 'Unpin Take a shower' })).toHaveAttribute('aria-pressed', 'true');
  await actPath(page, 'Go', 'Old Town');
  await act.getByRole('button', { name: 'Pin Bean & Bloom to the top bar' }).click();
  await actPath(page, 'Do', 'Time');
  await act.getByRole('button', { name: /^Pin Wait a little/ }).click();
  // Three is the most.
  await actPath(page, 'Do', 'Time');
  await expect(act.getByRole('button', { name: 'Three shortcuts are pinned already' }).first()).toBeDisabled();
  await page.keyboard.press('Escape');
  expect(await logLength(page)).toBe(before);
  // Default pin placement is Dock (single non-duplicated surface)
  await expect(dock.getByRole('button', { name: /Take a shower/ })).toBeVisible();
  await expect(bar.getByRole('button', { name: /Take a shower/ })).toHaveCount(0);
  await shot(page, 'm14-pins');

  // Kept with the save.
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  await expect(dock.getByRole('button', { name: /Take a shower/ })).toBeVisible();

  // Configurable pin placement: switch to Top bar in Settings and they move there, and only there. A phone's bar has no
  // room for them, so there they stay in the dock, which shows the first.
  await page.locator('[data-hub-btn="settings"]').click();
  await page.getByLabel('Pinned shortcuts').selectOption('topbar');
  await page.getByRole('button', { name: 'Back to the world' }).click();
  const phone = test.info().project.name === 'mobile';
  const [shown, other] = phone ? [dock, bar] : [bar, dock];
  await expect(shown.getByRole('button', { name: /Take a shower/ })).toBeVisible();
  if (!phone) await expect(shown.getByRole('button', { name: /Bean & Bloom/ })).toBeVisible();
  await expect(other.getByRole('button', { name: /Bean & Bloom/ })).toHaveCount(0);

  // A pin does what it says; one that can't be done here is hidden.
  if (phone) await goTo(page, 'Bean & Bloom');
  else await shown.getByRole('button', { name: /Bean & Bloom/ }).click();
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
  await expect(shown.getByRole('button', { name: /Take a shower/ })).toHaveCount(0);
  await expect(shown.getByRole('button', { name: /Bean & Bloom/ })).toHaveCount(0);
  await goTo(page, 'Your flat');
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await expect(shown.getByRole('button', { name: /Take a shower/ })).toBeVisible();

  // A new life starts with none.
  await page.evaluate(() =>
    (globalThis as unknown as { lifesim: { session: { newGame(s: string, p: object): void } } }).lifesim.session.newGame('city.new-in-town', {
      name: 'Sam',
      pronouns: 'they',
      age: 30,
    }),
  );
  await expect(bar.getByRole('button', { name: /Take a shower/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

// T-1405: a face opens that person's panel; a stranger is a description until introduced.
test('a face opens their panel, next to it or as a sheet (T-1405)', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    type S = {
      newGame(s: string, p: object, seed?: number): void;
      game: { emit(t: string, d: object): void; advance(m: number): void };
      version: number;
    };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    session.game.emit('move', { who: 'player', to: 'oldtown.cafe' });
    session.game.advance(60);
    session.version++;
  });
  const face = page.getByRole('region', { name: 'People here' }).getByRole('button', { name: /^Inspect a barista with paint on her fingers$/ });
  const at = (await face.boundingBox())!;
  await face.click();
  const pop = page.getByRole('dialog', { name: /^A barista with paint/ });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText("You haven't met.");
  await expect(pop.getByRole('button', { name: /^Introduce yourself/ })).toBeVisible();
  // A sheet from the bottom on a phone (once it has slid up); next to the face on a desktop.
  if (test.info().project.name === 'mobile')
    await expect.poll(async () => Math.round((await pop.boundingBox())!.y + (await pop.boundingBox())!.height)).toBe(page.viewportSize()!.height);
  else expect((await pop.boundingBox())!.y).toBeGreaterThan(at.y);
  await shot(page, 'm14-person');
  // One at a time: the place's panel replaces it.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bean & Bloom' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'Bean & Bloom' })).toContainText('Here you can');
});
