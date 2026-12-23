import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    return JSON.stringify([g.player.location, g.world.time, g.log.length, g.world.flags.story]);
  });
test('layout choices persist independently of the life and screen size', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  const before = await snapshot(page),
    small = page.viewportSize()!.width <= 860;
  await page.locator('[data-hub-btn="settings"]').click();
  await page.locator('[data-layout-opener]').click();
  const editor = page.getByRole('dialog', { name: 'Layout' });
  await editor.getByLabel('Preset').selectOption('stats');
  await editor.getByRole('button', { name: 'Arrange panels' }).click();
  await editor.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.people');
  if (!small) {
    await editor.getByRole('button', { name: 'Float People' }).click();
    await editor.getByText('Position and size', { exact: true }).click();
    await editor.getByRole('button', { name: 'Right', exact: true }).click();
    await editor.getByRole('button', { name: 'Wider' }).click();
    await editor.getByRole('button', { name: 'Dock People' }).click();
    await editor.getByRole('button', { name: 'Pack windows' }).click();
  } else await editor.getByRole('button', { name: 'Earlier' }).click();
  await editor.getByLabel('Personal layout name').fill('My afternoon');
  await editor.getByRole('button', { name: 'Save layout' }).click();
  await editor.getByRole('button', { name: 'Restore defaults' }).click();
  await editor.getByRole('button', { name: 'Choose a preset' }).click();
  await editor.getByLabel('Preset').selectOption('user:My afternoon');
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(editor).toBeHidden();
  const panes = page.locator('.window[data-window]');
  await expect(panes.first()).toHaveAttribute('data-window', 'life.stats');
  if (!small) {
    const boxes = await panes.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    for (const [i, a] of boxes.entries()) {
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
      for (const b of boxes.slice(i + 1))
        expect(Math.min(a.right, b.right) - Math.max(a.left, b.left) < 1 || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < 1).toBe(true);
    }
  }
  expect(await snapshot(page)).toBe(before);
  const old = page.viewportSize()!;
  await page.setViewportSize(small ? { width: 1440, height: 900 } : { width: 360, height: 640 });
  await expect(panes.first()).toHaveAttribute('data-window', 'life.scene');
  await page.setViewportSize(old);
  await expect(panes.first()).toHaveAttribute('data-window', 'life.stats');
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  await expect(panes.first()).toHaveAttribute('data-window', 'life.stats');
});

test('a layout pack contributes a panel only on selection and stale panels are recoverable', async ({ page }) => {
  const pack = JSON.parse(readFileSync('examples/packs/reading-desk.json', 'utf8'));
  await page.goto('/');
  await page.getByTestId('title-creator-tools').locator('> summary').click();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  const install = (data: unknown) =>
    page.getByLabel('Mod pack file').setInputFiles({ name: 'desk.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  const bad = structuredClone(pack);
  bad.layout.presets[0].panels[1].width = -30;
  await install(bad);
  await expect(page.getByRole('alert')).toContainText('invalid width');
  await install(pack);
  await expect(page.getByRole('status')).toContainText('Imported desk.json');
  await page.getByTestId('title-play-now').click();
  const panel = page.locator('[data-window="reading-desk.notebook"]');
  await expect(panel).toHaveCount(0);
  await page.locator('[data-hub-btn="settings"]').click();
  await page.locator('[data-layout-opener]').click();
  let editor = page.getByRole('dialog', { name: 'Layout' });
  await editor.getByLabel('Preset').selectOption('reading-desk.study');
  await editor.getByRole('button', { name: 'Arrange panels' }).click();
  await editor.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.people');
  await editor.getByRole('button', { name: 'Collapse People' }).click();
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(panel).toContainText('Who did you meet');
  await expect(page.locator('[data-window="life.people"]')).toHaveCount(0);
  await page.reload();
  await page.getByTestId('title-creator-tools').locator('> summary').click();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel(/Reading desk/).uncheck();
  await page.getByTestId('title-play-now').click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('[data-window="life.scene"]')).toBeVisible();
  await page.reload();
  await page.getByTestId('title-creator-tools').locator('> summary').click();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByTestId('title-play-now').click();
  await expect(panel).toHaveCount(0);
  await page.locator('[data-hub-btn="settings"]').click();
  await page.locator('[data-layout-opener]').click();
  editor = page.getByRole('dialog', { name: 'Layout' });
  await editor.getByRole('button', { name: 'Restore defaults' }).click();
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.locator('[data-window="life.people"] .people')).toBeVisible();
});

test('visible need text and meters update after a meal with large text and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await page.evaluate(() => {
    const s = (window as any).lifesim.session;
    s.game.content.stats.add({ id: 'test.hidden', kind: 'need', label: 'Hidden need', hidden: true }, 'test');
    s.game.emit('stats.set', { who: 'player', values: { 'need.food': 25 } });
    s.needSamples['need.food'] = [{ t: s.game.world.time - 60, v: 25 }];
    s.setShowNumbers(true);
    document.documentElement.style.fontSize = '125%';
    s.version++;
  });
  if (page.viewportSize()!.width <= 860) await button(page, 'Stats').click();
  const list = page.getByRole('list', { name: 'Visible needs' }).first();
  const foodLabel = await page.evaluate(() => (window as any).lifesim.session.game.content.stats.get('need.food').label);
  const food = list.getByRole('meter', { name: foodLabel });
  await expect(food).toHaveAttribute('value', '25');
  await expect(list).not.toContainText('Hidden need');
  await page.evaluate(async () => {
    const s = (window as any).lifesim.session;
    await s.perform(s.game.options().find((o: any) => o.actionId === 'core-life.cook' && o.enabled).key);
  });
  await expect.poll(() => food.evaluate((e) => Number(e.getAttribute('value')))).toBeGreaterThan(25);
  await expect(list.getByRole('button', { name: foodLabel }).locator('..')).toContainText('getting better');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
