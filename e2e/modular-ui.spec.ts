import { actPath, expect, test } from './fixtures';

test('the cafe offers practice and resident checkers together with the actual duration', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const unchanged = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return [g.world.time, g.stat('player', 'money'), g.log.length];
    });
  const start = await unchanged();
  const menu = await actPath(page, 'Do', 'Games', 'Checkers');
  await expect(menu.getByRole('button', { name: /^Practice checkers solo.*2 min/ })).toBeVisible();
  await menu.getByRole('button', { name: /^Play checkers with….*Free.*5 min/ }).click();
  await expect(page.getByRole('dialog', { name: /Who’s up for checkers/ })).not.toContainText('5 min');
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('heading', { name: 'Checkers' })).toBeVisible();
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await unchanged()).toEqual(start);
});
test('Evening and phone arrangements survive canceled previews and a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const editor = page.getByRole('dialog', { name: 'Layout', exact: true });
  const open = async () => {
    await page.locator('[data-hub-btn="settings"]').click();
    await page.locator('[data-layout-opener]').click();
  };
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
  const saved = () => page.evaluate(() => [localStorage.getItem('lifesim.layout.v4.desktop'), localStorage.getItem('lifesim.layout.v4.phone')]);
  await open();
  await editor.getByRole('combobox', { name: 'Preset', exact: true }).selectOption('reading');
  await button('Arrange panels').click();
  await editor.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.stats');
  await button('Reopen Needs').click();
  await button('Earlier').click();
  await editor.getByLabel('Personal layout name').fill('Evening');
  await button('Save layout').click();
  await button('Apply').click();
  await expect(windows.first()).toHaveAttribute('data-window', 'life.stats');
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
  await expect(windows.first()).toHaveAttribute('data-window', 'life.stats');
  await open();
  await editor.getByRole('combobox', { name: 'Preset', exact: true }).selectOption('user:Evening');
  expect(await life()).toEqual(originalLife);
  await button('Restore defaults').click();
  await button('Apply').click();
  await expect(windows.first()).toHaveAttribute('data-window', 'life.scene');
  await expect(windows.nth(1)).toHaveAttribute('data-window', 'life.stats');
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
  await page.locator('[data-hub-btn="settings"]').press('Enter');
  await page.locator('[data-layout-opener]').press('Enter');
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
  await page.locator('.pop').getByRole('searchbox').fill('checkers');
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
  const line = d.locator('.latest .resident-line span').last();
  await expect(line).toBeVisible();
  const opening = await line.innerText();
  expect(opening.length).toBeGreaterThan(0);
  await d.getByRole('button', { name: /^a3 · Red checker/ }).press('Enter');
  await d.getByRole('button', { name: /^b4 · Empty/ }).press('Enter');
  await d.getByRole('button', { name: 'Why that move?' }).press('Enter');
  await expect(d.locator('.latest .player-line')).toContainText('Why that move?');
  await expect(d.locator('.latest .resident-line span')).toBeVisible();
  const reply = await line.innerText();
  await d.getByText('Match saved', { exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: /^Resume checkers with .*barista/i }).click();
  await expect(line).toHaveText(reply);
  await d.getByRole('button', { name: 'Same device', exact: true }).click();
  await expect(d.locator('.chat')).toHaveCount(0);
});
test('an interrupted desktop drag keeps the last applied position', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  await page.locator('[data-hub-btn="settings"]').click();
  await page.locator('[data-layout-opener]').click();
  const ed = page.getByRole('dialog', { name: 'Layout' });
  await ed.getByRole('button', { name: 'Arrange panels' }).click();
  await ed.getByRole('combobox', { name: 'Panel', exact: true }).selectOption('life.people');
  await ed.getByRole('button', { name: 'Float People here' }).click();
  await ed.getByRole('button', { name: 'Apply' }).click();
  const people = page.locator('[data-window="life.people"]');
  const handle = people.locator('.handle');
  const before = await people.boundingBox(),
    box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const saved = () => page.evaluate(() => localStorage.getItem('lifesim.layout.v4.desktop'));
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
  await expect(page.getByRole('dialog', { name: /Who’s up for/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('button', { name: /^Play checkers with/ }).first()).toBeFocused();
});

test('category shortcuts preserve play state and the bar size belongs to the chosen layout', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const bar = page.getByRole('navigation', { name: 'What you do' });
  const go = bar.getByRole('button', { name: 'Go', exact: true });
  const clock = await page.locator('.clock').innerText();
  await go.press('Enter');
  const menu = page.getByRole('dialog', { name: 'What do you do?' });
  await expect(menu.getByRole('heading', { name: 'Go' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(go).toBeFocused();
  expect(await page.locator('.clock').innerText()).toBe(clock);

  const layout = page.getByRole('dialog', { name: 'Layout', exact: true });
  const open = async () => {
    await page.locator('[data-hub-btn="settings"]').click();
    await page.locator('[data-layout-opener]').click();
  };
  await open();
  await layout.getByLabel('Action bar shortcuts').selectOption('0');
  await layout.getByLabel('Personal layout name').fill('Quiet');
  await layout.getByRole('button', { name: 'Save layout' }).click();
  await layout.getByRole('button', { name: 'Apply' }).click();
  await expect(bar.locator('.now button')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  await expect(bar.locator('.now button')).toHaveCount(0);
  await open();
  await layout.getByLabel('Action bar shortcuts').selectOption('3');
  await layout.getByRole('button', { name: 'Cancel' }).click();
  await expect(bar.locator('.now button')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(bar.locator('.now button')).toHaveCount(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open();
  await layout.getByRole('button', { name: 'Restore defaults' }).click();
  await layout.getByLabel('Preset').selectOption('user:Quiet');
  await expect(layout.getByLabel('Action bar shortcuts')).toHaveValue('0');
});
