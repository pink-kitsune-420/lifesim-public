import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot } from '@lifesim/bundled';
import { expect, openAct, openView, pauseScreen, test, playNow } from './fixtures';
import type { Page } from '@playwright/test';

const state = (page: Page) =>
  page.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    return [g.world.time, g.stat(g.player.id, 'money'), g.player.location, g.log.length];
  });

test('job and rent searches reach planning and Back restores the search and route position', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /Harrow Bay/ }).check();
  await playNow(page);
  const before = await state(page);
  const act = await openAct(page);
  const menu = pauseScreen(page);
  for (const term of ['job', 'rent']) {
    const field = act.getByRole('searchbox');
    await field.fill(term);
    const link = act
      .locator('[data-planning-link]')
      .filter({ hasText: term === 'job' ? /^Jobs/ : /^Money/ })
      .first();
    await link.focus();
    const scroll = await link.evaluate((el) => el.closest('.panel-body')!.scrollTop);
    await page.keyboard.press('Enter');
    if (term === 'job') {
      const routes = menu.locator('summary').filter({ hasText: 'Travel to workplace' });
      await expect(routes).toHaveCount(3);
      await routes.first().click();
      await expect(menu.getByRole('button', { name: /Walk to.*€/ }).first()).toBeVisible();
    } else await expect(menu.getByText(/Cottage rent/i).first()).toBeVisible();
    await menu.getByRole('button', { name: 'Back to All actions' }).click();
    await expect(link).toBeFocused();
    await expect(field).toHaveValue(term);
    expect(await link.evaluate((el) => el.closest('.panel-body')!.scrollTop)).toBe(scroll);
    expect(await state(page)).toEqual(before);
  }
});

test('a café visitor can recover Food and apply from the counter listing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Keep resident-initiated conversations reproducible during the meal.
  await page.addInitScript(() => {
    Math.random = () => 1.5 / 2 ** 32;
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const act = await openAct(page);
  await expect(act.getByRole('button', { name: /^Work/ }).first()).toBeInViewport();
  await expect(act.getByRole('button', { name: 'Go somewhere' })).toBeInViewport();
  await act.getByRole('button', { name: 'Close', exact: true }).click();
  const food = () => page.evaluate(() => (window as any).lifesim.session.game.stat('player', 'need.food'));
  const before = await food();
  await page.getByRole('button', { name: 'Stats', exact: true }).click();
  await page.getByRole('button', { name: 'Food', exact: true }).click();
  const fixes = page.getByRole('dialog').last();
  await expect(fixes.getByRole('button', { name: /coffee|barista/i })).toHaveCount(0);
  await fixes
    .getByRole('button', { name: /^Order (.*sandwich|pastry)/ })
    .first()
    .click();
  expect(await food()).toBeGreaterThan(before);
  const jobs = await openView(page, 'jobs');
  await jobs.getByRole('button', { name: /Apply here · Barista/ }).click();
  await expect.poll(() => state(page).then((s) => s[0])).toBeGreaterThan(480);
});

function monthOldSave() {
  const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 1,
    player: { name: 'Alex', age: 24, pronouns: 'they' },
  });
  const choose = makeBot(g, 1);
  let day = 0;
  while (g.world.time < 30 * 1440) {
    g.perform(choose(g.options()).key);
    if (Math.floor(g.world.time / 1440) > day) {
      g.compact();
      day = Math.floor(g.world.time / 1440);
    }
  }
  // A day in the past with something to remember in it; which ones have that depends on how this life went.
  const remembered = g.memoriesOf(g.player.id).map((m) => Math.floor(m.t / 1440) + 1);
  // The last turn can end on a story card. Remember a real choice so we also check that import restores it.
  const pendingChoice = g
    .options(g.player.id, { action: 'story.choose' })
    .filter((o) => o.enabled)
    .at(-1)?.label;
  return { save: Buffer.from(JSON.stringify(g.save())), remembered: remembered.find((d) => d >= 3 && d < 28)!, pendingChoice };
}

test('an imported month-old life supports large-text keyboard lookup and jumps', async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 390, height: info.project.name === 'mobile' ? 568 : 844 });
  const { save, remembered, pendingChoice } = monthOldSave();
  expect(remembered).toBeDefined();
  await page.goto('/');
  await page.getByLabel('Save file', { exact: true }).setInputFiles({ name: 'day-31.json', mimeType: 'application/json', buffer: save });
  await expect(page.getByRole('region', { name: 'Previously' }).getByText('Next commitment')).toBeVisible();
  if (pendingChoice) {
    const card = page.getByRole('dialog');
    const choice = card.getByRole('button', { name: pendingChoice });
    await expect(choice).toBeEnabled();
    await choice.press('Enter');
    await expect(card).toBeHidden();
  }
  const settings = await openView(page, 'settings');
  await settings.getByLabel('Text size').selectOption('larger');
  const contacts = await openView(page, 'people');
  await expect(contacts.getByRole('heading', { name: 'People you know' })).toBeVisible();
  await contacts.getByRole('searchbox', { name: 'Find a resident' }).focus();
  await page.keyboard.type('Mara');
  await expect(contacts.locator('.card')).toHaveCount(1);
  await expect(contacts.locator('.card')).toContainText('Mara');
  const journal = await openView(page, 'journal');
  const query = journal.getByRole('searchbox');
  await query.focus();
  await page.keyboard.type(`Day ${remembered}`);
  await expect(journal.getByRole('heading', { name: new RegExp(`, day ${remembered}$`) })).toBeVisible();
  await expect(journal.getByText(/day 31/i)).toHaveCount(0);
  await query.fill('Mara');
  await expect(journal.locator('.diary')).toContainText(/Mara/);
  const money = await openView(page, 'money');
  for (const section of ['Budget', 'Statement', 'Credit']) {
    await money
      .getByRole('navigation', { name: 'Money sections' })
      .getByRole('button', { name: new RegExp(section, 'i') })
      .first()
      .press('Enter');
    await expect(money.locator('.block:focus')).toContainText(new RegExp(section, 'i'));
    if (section === 'Budget') await expect(money.locator('.block:focus')).toContainText(/Day 36 · Rent\s*€\d/);
  }
  const me = await openView(page, 'me');
  await me.getByRole('button', { name: 'Skills', exact: true }).press('Enter');
  await expect(me.getByRole('heading', { name: 'Skills', exact: true })).toBeFocused();
  await expect(me.getByRole('region', { name: 'Skills' })).toContainText(/Cooking/i);
  const before = await state(page);
  await me.getByRole('button', { name: 'Inventory', exact: true }).press('Enter');
  await expect(me.getByRole('heading', { name: 'You have' })).toBeFocused();
  expect(await state(page)).toEqual(before);
});
