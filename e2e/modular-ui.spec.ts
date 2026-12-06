import { expect, test } from './fixtures';

test('the cafe offers practice and resident checkers together with the actual duration', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const unchanged = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return [g.world.time, g.stat('player', 'money'), g.log.length];
    });
  const start = await unchanged();
  await page.getByRole('button', { name: 'All actions…' }).click();
  const menu = page.locator('.pop');
  await expect(menu.getByRole('group', { name: 'On your own' }).getByRole('button', { name: /^Practice checkers solo.*5 min/ })).toBeVisible();
  await menu.getByRole('button', { name: /^Play checkers with….*Free.*5 min/ }).click();
  await expect(page.getByRole('dialog', { name: /with whom/ })).toContainText('5 min');
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('group', { name: 'On your own' })).toBeVisible();
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await unchanged()).toEqual(start);
});
test('Evening and phone arrangements survive canceled previews and a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const editor = page.getByRole('dialog', { name: 'Layout', exact: true });
  const open = () => page.getByRole('button', { name: 'Layout', exact: true }).click();
  const button = (name: string) => editor.getByRole('button', { name, exact: true });
  const windows = page.locator('[data-window]');
  await page.getByRole('button', { name: 'All actions…' }).click();
  await page.getByRole('button', { name: 'Edit pins' }).click();
  await page.getByRole('button', { name: 'Pin Play checkers', exact: true }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const life = () =>
    page.evaluate(() => {
      const s = (window as any).lifesim.session;
      return [s.slotId, s.game.world.time, s.game.log.length, ...s.pins];
    });
  const originalLife = await life();
  const saved = () => page.evaluate(() => [localStorage.getItem('lifesim.layout.v1.desktop'), localStorage.getItem('lifesim.layout.v1.phone')]);
  await open();
  await editor.getByRole('combobox', { name: 'Preset', exact: true }).selectOption('reading');
  await button('Arrange panels').click();
  await editor.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.stats');
  await button('Reopen Stats').click();
  await button('Earlier').click();
  await editor.getByLabel('Personal layout name').fill('Evening');
  await button('Save layout').click();
  await button('Apply').click();
  await expect(windows.nth(1)).toHaveAttribute('data-window', 'life.stats');
  await page.setViewportSize({ width: 360, height: 640 });
  await open();
  await editor.getByRole('combobox', { name: 'Preset', exact: true }).selectOption('stats');
  await button('Arrange panels').click();
  await editor.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.people');
  await button('Earlier').click();
  await button('Earlier').click();
  await button('Apply').click();
  await expect(windows.first()).toHaveAttribute('data-window', 'life.people');
  const committed = await saved();
  for (const cancel of ['Cancel', 'Escape', 'Back']) {
    await open();
    await button('Restore defaults').click();
    if (cancel === 'Back') await page.goBack();
    else if (cancel === 'Escape') await page.keyboard.press('Escape');
    else await button(cancel).click();
    await expect(editor).toBeHidden();
    await expect(windows.first()).toHaveAttribute('data-window', 'life.people');
    expect(await saved()).toEqual(committed);
  }
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  await expect(windows.first()).toHaveAttribute('data-window', 'life.people');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(windows.nth(1)).toHaveAttribute('data-window', 'life.stats');
  await open();
  await editor.getByRole('combobox', { name: 'Preset', exact: true }).selectOption('user:Evening');
  expect(await life()).toEqual(originalLife);
  await button('Restore defaults').click();
  await button('Apply').click();
  await expect(windows.nth(1)).toHaveAttribute('data-window', 'life.people');
});
test('a notebook pack can be arranged, disabled and restored using the standard controls', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lifesim.display.v1', JSON.stringify({ text: 'larger', contrast: 'high', motion: 'reduce' }));
    localStorage.setItem('lifesim.hidePictures.v1', '1');
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const mods = () => page.getByRole('button', { name: /^Mods \(/ }).press('Enter');
  const start = () => page.getByRole('button', { name: 'Start with defaults', exact: true }).press('Enter');
  const panel = page.locator('[data-window="travel-notes.notebook"]');
  await mods();
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/travel-notes.json');
  await expect(page.getByRole('status')).toContainText('Imported');
  await start();
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Layout', exact: true }).press('Enter');
  const ed = page.getByRole('dialog', { name: 'Layout' });
  await ed.getByRole('combobox', { name: 'Preset', exact: true }).selectOption('travel-notes.reading');
  await ed.getByRole('button', { name: 'Arrange panels' }).press('Enter');
  await ed.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('travel-notes.notebook');
  await ed.getByRole('button', { name: 'Earlier' }).press('Enter');
  await ed.getByRole('button', { name: 'Apply' }).press('Enter');
  await expect(page.locator('[data-window]').first()).toHaveAttribute('data-window', 'travel-notes.notebook');
  await expect(panel).toContainText('Which place would you visit again?');
  await expect(panel.getByRole('heading', { name: 'Travel notebook', exact: true })).toHaveCount(1);
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).press('Enter');
  await expect(panel).toBeVisible();
  for (const enabled of [false, true]) {
    await page.reload();
    await mods();
    const pack = page.getByLabel(/Travel notes/);
    await pack.setChecked(enabled);
    await start();
    await expect(panel).toHaveCount(enabled ? 1 : 0);
    if (enabled) await expect(page.locator('[data-window]').first()).toHaveAttribute('data-window', 'travel-notes.notebook');
  }
});
test('the resident talks across the board and answers a question without moving', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: 'All actions…' }).click();
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Play checkers with/ })
    .click();
  await page
    .getByRole('button', { name: /barista/i })
    .filter({ visible: true })
    .last()
    .click();
  const d = page.locator('.dialog');
  await d.getByRole('button', { name: /Play the board/ }).click();
  const line = d.locator('.lines .said').last();
  await expect(line).toBeVisible();
  const opening = await line.innerText();
  expect(opening.length).toBeGreaterThan(0);
  await d.getByRole('button', { name: /^a3 · Red checker/ }).press('Enter');
  await d.getByRole('button', { name: /^b4 · Empty/ }).press('Enter');
  await expect(d.locator('.lines .said')).toHaveCount(0);
  await d.getByRole('button', { name: 'Ask about that move' }).press('Enter');
  await expect(d.locator('.lines .me')).toContainText('What were you thinking');
  await expect(d.locator('.lines li:not(.me) .said')).toBeVisible();
  const reply = await line.innerText();
  await d.getByText('Match saved', { exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: /^Resume checkers with .*barista/i }).click();
  await expect(line).toHaveText(reply);
  await d.getByRole('button', { name: 'Other seat…' }).click();
  await d.getByRole('button', { name: 'Play same-device turns' }).click();
  await expect(d.locator('.lines')).toHaveCount(0);
});
test('an interrupted desktop drag keeps the last applied position', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  await page.getByRole('button', { name: 'Layout', exact: true }).click();
  const ed = page.getByRole('dialog', { name: 'Layout' });
  await ed.getByRole('button', { name: 'Arrange panels' }).click();
  await ed.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.people');
  await ed.getByRole('button', { name: 'Float People' }).click();
  await ed.getByRole('button', { name: 'Apply' }).click();
  const people = page.locator('[data-window="life.people"]');
  const handle = people.locator('.handle');
  const before = await people.boundingBox(),
    box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const saved = () => page.evaluate(() => localStorage.getItem('lifesim.layout.v1.desktop'));
  const old = await saved();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 10, { steps: 5 });
  expect((await people.boundingBox())!.x).toBeGreaterThan(before!.x + 10);
  expect(await saved()).toBe(old);
  await handle.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  expect(await saved()).toBe(old);
  expect(await people.boundingBox()).toEqual(before);
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  expect(await people.boundingBox()).toEqual(before);
});
test('search and companion selection remain reachable with the phone keyboard taking space', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: 'All actions…' }).click();
  const search = page.getByRole('searchbox');
  await search.fill('play checkers');
  await page.evaluate(() => {
    const vp = visualViewport!;
    Object.defineProperty(vp, 'height', { value: 340, configurable: true });
    vp.dispatchEvent(new Event('resize'));
  });
  await expect(search).toBeFocused();
  const menu = page.locator('.pop');
  expect((await menu.boundingBox())!.height).toBeLessThanOrEqual(340);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await menu
    .getByRole('button', { name: /^Play checkers with/ })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: /with whom/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('button', { name: /^Play checkers with/ }).first()).toBeFocused();
});
