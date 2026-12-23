import { expect, test } from './fixtures';

test('the visible end of a conversation survives reload during slow storage', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.locator('[data-character="mara"]').click();
  await page.getByRole('button', { name: /^Leave(?: 1 min)?$/ }).waitFor();
  await page.evaluate(async () => {
    const s = (window as any).lifesim.session;
    await s.save();
    const write = s.kv.setMany.bind(s.kv);
    s.kv.setMany = async (entries: unknown[]) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return write(entries);
    };
  });
  await page.getByRole('button', { name: /^Leave(?: 1 min)?$/ }).click();
  await page.locator('.dialog').waitFor({ state: 'hidden' });
  const snapshot = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return { world: g.world, log: g.log, rng: g.rng.snapshot() };
    });
  const committed = await snapshot();
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  await page.locator('.play').waitFor();
  expect(await snapshot()).toEqual(committed);
  await expect(page.locator('.dialog')).toHaveCount(0);
});

test('a café shortcut opens a picker from the dock and shared choices are searchable', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await expect(page.locator('.dock').getByRole('button', { name: /^Order coffee/ })).toBeVisible();
  await page.getByRole('button', { name: 'All actions…', exact: true }).click();
  await page.getByRole('searchbox').fill('checkers');
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Play checkers with…/ })
    .click();
  await expect(page.getByRole('dialog', { name: /Who’s up for/ })).toBeVisible();
});

test('a picnic pack uses shared controls, layout presets, per-life pins and exact companions', async ({ page, fake }, info) => {
  fake.down = true;
  await page.goto('/');
  await page.getByTestId('title-creator-tools').locator('> summary').click();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/picnic.json');
  await expect(page.getByRole('status')).toContainText('Imported picnic.json');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return { time: g.world.time, cash: g.stat('player', 'money'), events: g.log.length };
    });
  const before = await state();
  const layout = page.getByRole('dialog', { name: 'Layout', exact: true });
  const openLayout = async () => {
    await page.locator('[data-hub-btn="settings"]').click();
    await page.locator('[data-layout-opener]').click();
  };
  await openLayout();
  await layout.getByLabel('Preset').selectOption('picnic.outdoors');
  await layout.getByRole('button', { name: 'Apply' }).click();
  const scenePicnic = page.locator('.activity-strip').getByRole('button', { name: /Share a picnic…/ });
  await expect(scenePicnic).toBeVisible();
  const originalSize = page.viewportSize()!;
  await page.setViewportSize(originalSize.width <= 860 ? { width: 1440, height: 900 } : { width: 360, height: 640 });
  await expect(scenePicnic).toHaveCount(0);
  await page.setViewportSize(originalSize);
  await expect(scenePicnic).toBeVisible();
  await openLayout();
  await layout.getByLabel('Shared activities').selectOption('dock');
  await layout.getByLabel('Preset').selectOption('picnic.outdoors');
  await layout.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('.activity-strip')).toHaveCount(0);
  await openLayout();
  await layout.getByRole('button', { name: 'Restore defaults' }).click();
  await expect(layout.getByLabel('Shared activities')).toHaveValue('preset');
  await layout.getByRole('button', { name: 'Apply' }).click();
  await page.keyboard.press('a');
  const menu = page.getByRole('dialog', { name: 'What do you do?' });
  await menu.getByRole('button', { name: 'Social', exact: true }).click();
  await expect(menu.getByRole('button', { name: /^Share a picnic…/ })).toBeVisible();
  await menu.getByRole('button', { name: 'Back', exact: true }).click();
  await menu.getByRole('searchbox').fill('picnic');
  await menu.getByRole('button', { name: 'Pin Share a picnic', exact: true }).click();
  const picnic = menu.getByRole('button', { name: /^Share a picnic…/ });
  await picnic.press('Enter');
  const picker = page.getByRole('dialog', { name: /picnic with whom/ });
  await picker.getByRole('button', { name: 'Close' }).click();
  await expect(picnic).toBeFocused();
  await expect(menu.getByRole('searchbox')).toHaveValue('picnic');
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await state()).toEqual(before);
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  await expect(page.locator('.dock [aria-keyshortcuts="1"]')).toContainText('Share a picnic');
  await page.keyboard.press('1');
  const choose = picker.getByRole('button', { name: /flour-dusted apron/ });
  if (info.project.name === 'mobile') await choose.tap();
  else
    await choose.evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
  await expect(page.locator('.story')).toContainText(/flour-dusted apron split a picnic basket/);
  const after = await state();
  expect(after.time - before.time).toBe(10);
  expect(after.cash - before.cash).toBe(-2);
  await page.locator('[data-character="mara"]').click();
  const talk = page.locator('.dialog');
  await talk.locator('summary').filter({ hasText: 'Shared activities' }).press('Enter');
  await talk.getByRole('button', { name: /^Share a picnic.*€2.*10 min/ }).press('Enter');
  await expect(page.locator('.story')).toContainText(/split a picnic basket/);
  await expect.poll(async () => (await state()).time).toBe(after.time + 10);
  expect((await state()).cash).toBe(after.cash - 2);
  expect(
    await page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return ['jonas', 'mara'].map((id) => g.memoriesOf(id, 'player').some((m: any) => m.kind === 'picnic.lunch'));
    }),
  ).toEqual([true, true]);
  await page.reload();
  await page.getByTestId('title-creator-tools').locator('> summary').click();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByRole('checkbox', { name: /Picnic basket/ }).uncheck();
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.keyboard.press('a');
  await menu.getByRole('searchbox').fill('picnic');
  await expect(menu.getByText(/Nothing you can do here fits/)).toBeVisible();
});

test('a broke shopper can inspect the price, keep a pin and find a free alternative', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.keyboard.press('a');
  const menu = page.getByRole('dialog', { name: 'What do you do?' });
  await menu.getByRole('button', { name: 'Edit pins' }).click();
  await menu.getByRole('button', { name: 'Pin Share a coffee', exact: true }).click();
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  // Fixture: an empty wallet. All subsequent navigation uses the player's controls.
  await page.evaluate(() => {
    const s = (window as any).lifesim.session;
    s.game.addStats('player', { money: -s.game.stat('player', 'money') });
    s.version++;
  });
  const count = () => page.evaluate(() => (window as any).lifesim.session.game.log.length);
  const before = await count();
  await page.keyboard.press('a');
  await menu.getByRole('button', { name: 'Order', exact: true }).click();
  await menu.getByRole('button', { name: /^Share a coffee…/ }).click();
  const picker = page.getByRole('dialog', { name: /Who’s up for coffee/ });
  await expect(picker.locator('li button').first()).toBeDisabled();
  await expect(picker.locator('li').first()).toContainText('€3');
  await picker.getByRole('button', { name: 'Close' }).click();
  await menu.getByRole('button', { name: 'Back', exact: true }).click();
  await menu.getByRole('button', { name: 'Edit pins' }).click();
  await expect(menu.getByRole('button', { name: 'Unpin Share a coffee' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /^Play checkers with….*Free/ })).toBeVisible();
  expect(await count()).toBe(before);
  await menu.getByRole('searchbox').fill('grab a coffee');
  await expect(menu.getByRole('button', { name: /^Order coffee/ }).first()).toBeDisabled();
});

test('an urgent meal takes unpinned space while a valid shared pin stays put', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const menu = page.getByRole('dialog', { name: 'What do you do?' });
  const first = page.locator('.dock [aria-keyshortcuts="1"]');
  await page.keyboard.press('a');
  await menu.getByRole('button', { name: 'Edit pins' }).click();
  await menu.getByRole('button', { name: 'Pin Play checkers', exact: true }).click();
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(first).toContainText('Play checkers');
  const baseline = await page.evaluate(() => {
    const s = (window as any).lifesim.session;
    const g = s.game;
    g.emit('stats.set', { who: 'player', values: { 'need.food': 3 } });
    s.version++;
    return { cash: g.stat('player', 'money'), events: g.log.length };
  });
  await expect(first).toContainText('Play checkers');
  await page.keyboard.press('a');
  await menu.getByRole('button', { name: 'Edit pins' }).click();
  await menu.getByRole('button', { name: 'Unpin Play checkers', exact: true }).click();
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(first).toContainText(/Order pastry.*€2.90/);
  expect(await page.evaluate(() => (window as any).lifesim.session.game.log.length)).toBe(baseline.events);
  await first.click();
  const after = await page.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    return [g.stat('player', 'need.food'), g.stat('player', 'money')];
  });
  expect(after[0]).toBeGreaterThan(3);
  expect(after[1]).toBeCloseTo(baseline.cash - 2.9);
});

test('solo and shared café choices are peers and a local category opens directly', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const dock = page.getByRole('navigation', { name: 'What you do' });
  await expect(dock.getByRole('button', { name: /^Order coffee/ })).toBeVisible();
  await expect(dock.locator('.now button')).toHaveCount(page.viewportSize()!.width <= 860 ? 1 : 4);
  await expect(page.locator('.scene summary').filter({ hasText: 'Table games' })).toHaveCount(0);
  await dock.getByRole('button', { name: 'All actions…' }).click();
  const menu = page.getByRole('dialog', { name: 'What do you do?' });
  for (const name of ['Games', 'Work', 'People here', 'Go somewhere']) {
    await expect(menu.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  const order = menu.getByRole('button', { name: 'Order', exact: true });
  await order.click();
  await expect(menu.getByRole('heading', { name: 'Order', exact: true })).toBeVisible();
  await expect(menu.getByRole('button', { name: /^Share a coffee/ })).toBeVisible();
  await menu.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(order).toBeFocused();
  await order.click();
  await menu.getByRole('button', { name: /^Order coffee/ }).click();
  await expect(page.getByLabel('What happened')).toContainText('Order coffee');
  await expect(page.getByRole('dialog', { name: /Who’s up for/ })).toHaveCount(0);
});
