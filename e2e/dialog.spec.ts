import { expect, fakeModel, person, test } from './fixtures';
import type { Page } from '@playwright/test';

// M12 (T-1204): the Talk dialog shows who you're with, how they seem, and the clock moving as you talk.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png` });

test('the talk dialog: face, mood, a clock that moves (M12)', async ({ page }) => {
  const fake = await fakeModel(page);
  fake.down = true;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    type G = {
      emit(t: string, d: object): void;
      setRelFlag(a: string, b: string, k: string, v: unknown): void;
      advance(m: number): void;
      world: { time: number };
    };
    type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    const g = session.game;
    g.advance(10 * 60 - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.emit('stats.set', { who: 'player', values: { 'need.food': 80, 'need.energy': 75, 'need.hygiene': 80, 'need.fun': 60 } });
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ])
      g.setRelFlag(a!, b!, 'knowsName', true);
    session.version++;
  });
  await (await person(page, /^Mara Kovač/)).getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  const clock = dialog.locator('.person .clock');
  const roomFace = page.locator('button.face').filter({ hasText: 'Mara' });
  const portrait = (await roomFace.locator('img').count()) ? await roomFace.locator('img').getAttribute('src') : null;
  if (portrait) await expect(dialog.locator('.person img.face')).toHaveAttribute('src', portrait);
  else await expect(dialog.locator('.person .face')).toHaveText('MK');
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await dialog.getByRole('button', { name: 'Leave' }).focus();
  await page.keyboard.press('Tab');
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await expect(dialog.locator('.person .mood')).toHaveText(/^Seems (great|good|okay|low|miserable)\.$/);
  const before = await clock.textContent();
  await shot(page, 'm12-dialog');
  for (let i = 0; i < 3; i++) {
    await expect(dialog.getByRole('button', { name: 'Leave' })).toBeEnabled();
    await dialog.locator('.actions').first().getByRole('button').first().click();
  }
  await expect(clock).not.toHaveText(before!);
  await expect(dialog.locator('.person .since')).toHaveText(/^Talking for \d+ min$/);
  await shot(page, 'm12-dialog-later');
  expect(errors).toEqual([]);
});

test('talk keeps the field and exit reachable while browsing replies and activities on a short screen', async ({ page, fake }) => {
  fake.down = true;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Talk to .*barista/i }).click();
  const dialog = page.getByRole('dialog');
  const field = dialog.getByRole('textbox', { name: 'Say something' });
  const leave = dialog.getByRole('button', { name: /^Leave/ });
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return [g.world.time, g.stat('player', 'money'), g.world.flags.talk.lines.length];
    });
  const before = await state();
  await expect(dialog.getByRole('button', { name: /^Play chess/ })).toHaveCount(0);
  await field.fill('I have been meaning to ask.');
  await page.setViewportSize({ width: 320, height: 320 });
  for (const name of ['More replies', 'Shared activities']) {
    const toggle = dialog.locator('summary').filter({ hasText: name });
    await toggle.press('Enter');
    if (name === 'Shared activities') await expect(dialog.getByRole('button', { name: /^Play chess/ })).toBeVisible();
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(leave).toBeInViewport({ ratio: 1 });
    await toggle.press('Enter');
  }
  await expect(field).toHaveValue('I have been meaning to ask.');
  expect(await state()).toEqual(before);
  await leave.click();
  await expect(dialog).toHaveCount(0);
});
