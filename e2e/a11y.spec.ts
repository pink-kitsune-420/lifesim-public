import type { Page } from '@playwright/test';
import { a11yProblems } from './a11y';
import { closeView, doOption, expect, openAct, openView, person, test } from './fixtures';

// T-1802: no serious accessibility problems on the screens a first day goes through, at 1280 and 390 px.
const phone = () => test.info().project.name === 'mobile';
const check = async (page: Page, where: string, all: string[]) => {
  for (const p of await a11yProblems(page, { phone: phone() })) all.push(`${where}: ${p}`);
};

test('no serious accessibility problems on the main screens (T-1802)', async ({ page }) => {
  test.setTimeout(90_000);
  const all: string[] = [];
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start a new life' })).toBeVisible();
  await check(page, 'title', all);
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await check(page, 'play', all);
  await openAct(page);
  await check(page, 'act', all);
  await page.keyboard.press('Escape');
  for (const view of ['me', 'goals', 'people', 'journal', 'money', 'jobs', 'settings'] as const) {
    await openView(page, view);
    await check(page, `pause ${view}`, all);
    await closeView(page);
  }
  // Somewhere with people, someone's card, and a conversation.
  await page.evaluate(() => {
    const s = (globalThis as unknown as { lifesim: { session: { perform(k: string): Promise<unknown> } } }).lifesim.session;
    return s.perform('core-life.travel||walk:oldtown.cafe');
  });
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
  await check(page, 'café', all);
  const card = await person(page, /barista with paint/i);
  await check(page, 'person', all);
  await card.getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Leave' })).toBeEnabled();
  await check(page, 'talk', all);
  await page.getByRole('dialog').locator('summary').filter({ hasText: 'Shared activities' }).click();
  await check(page, 'talk activities', all);
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  // A scene card.
  await page.evaluate(() => {
    type S = { game: { emit(t: string, d: object): void; world: { time: number } }; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.game.emit('story.queue', { story: { id: 'drama.burst-pipe', vars: {}, at: session.game.world.time } });
    session.version++;
  });
  const pipe = page.getByRole('dialog', { name: 'A burst pipe' });
  for (let i = 0; i < 4 && !(await pipe.isVisible()); i++) await doOption(page, /^Wait a little/);
  await expect(pipe).toBeVisible();
  await check(page, 'card', all);
  await page.getByRole('dialog', { name: 'A burst pipe' }).getByRole('button').last().click();
  // The keys.
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await check(page, 'keys', all);
  expect(all).toEqual([]);
});

test('text size, contrast and reduced motion: set in Settings, applied at once, kept, still accessible (T-1802)', async ({ page }) => {
  test.setTimeout(90_000);
  const all: string[] = [];
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  const rootSize = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(await rootSize()).toBe(16);
  const view = await openView(page, 'settings');
  await view.getByLabel('Text size').selectOption('larger');
  await view.getByLabel('Contrast').selectOption('high');
  await view.getByLabel(/^Motion\b/).selectOption('reduce');
  expect(await rootSize()).toBe(20);
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await check(page, 'settings, larger', all);
  await page.screenshot({ path: `test-results/screens/m18-display-${test.info().project.name}.png`, animations: 'disabled' });
  await closeView(page);
  // Kept for the next visit, before the first paint.
  await page.reload();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  expect(await rootSize()).toBe(20);
  // Nothing slides: a panel is where it settles at once.
  await openAct(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await check(page, 'act, larger', all);
  await page.keyboard.press('Escape');
  await check(page, 'play, larger', all);
  // Larger text never pushes the page sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: `test-results/screens/m18-larger-${test.info().project.name}.png`, animations: 'disabled' });
  expect(all).toEqual([]);
});
