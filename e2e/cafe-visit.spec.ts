import { actPath, expect, test } from './fixtures';

test('a café visit remembers the chosen words and charges once for the chosen companion', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await expect(page.locator('.place-name')).toHaveText('Bean & Bloom');
  const dlg = page.locator('.dialog');
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return { cash: g.stat('player', 'money'), time: g.world.time, events: g.log.length };
    });
  async function approach(who: string) {
    await page.locator(`[data-character="${who}"]`).click();
    await expect(dlg.locator('.said').first()).toBeVisible();
  }
  const line = 'Did you sketch this café?',
    callback = 'How did the sketch turn out?';
  await approach('mara');
  await expect(dlg.getByRole('button', { name: callback })).toHaveCount(0);
  await dlg.getByRole('button', { name: line }).click();
  await expect(dlg.locator('.said').nth(1)).toHaveText(line);
  await expect(dlg.locator('.said').last()).toContainText('chair by the window');
  await dlg.getByRole('button', { name: 'Can I see the sketch?' }).click();
  await expect(dlg.locator('.said').last()).toContainText('peek');
  await dlg.getByRole('button', { name: 'Leave' }).click();
  await expect(dlg).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  await approach('mara');
  await dlg.getByRole('button', { name: callback }).click();
  await expect(dlg.locator('.said').last()).toContainText('crooked legs');
  const before = await state();
  await dlg.locator('summary').filter({ hasText: 'Shared activities' }).click();
  await expect(dlg.getByRole('group', { name: /With a barista .* at Bean & Bloom/ })).toBeVisible();
  const coffee = dlg.getByRole('button', { name: /Share a coffee.*€3.*5 min/ });
  await expect(coffee).toBeVisible();
  expect(await state()).toEqual(before);
  await coffee.click();
  await expect(dlg.getByText(/cups warm your hands/)).toBeVisible();
  const after = await state();
  expect(after.cash).toBe(before.cash - 3);
  expect(after.time).toBe(before.time + 5);
  await expect(coffee).toHaveCount(0);
});

test('Talk opens the chosen resident directly from the scene and the People menu', async ({ page, fake }, info) => {
  fake.down = true;
  const touch = info.project.name === 'mobile';
  if (touch) await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const here = page.getByRole('region', { name: 'People here' });
  const talk = here.getByRole('button', { name: /^Talk to .*barista/i });
  await expect(talk).toBeVisible();
  const inspect = here.getByRole('button', { name: /^Inspect (?!or talk).*barista/i });
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      // Approaching the resident can reposition the player inside the same room.
      return [g.world.time, g.stat('player', 'money'), g.player.location, g.log.filter((e: { type: string }) => e.type !== 'room.enter').length];
    });
  const before = await state();
  await inspect.click();
  const card = page.locator('.pop');
  await expect(card.getByRole('button', { name: /^Introduce yourself/ })).toBeVisible();
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(inspect).toBeFocused();
  expect(await state()).toEqual(before);
  if (touch) await talk.tap();
  else await talk.press('Enter');
  const dialogue = page.locator('.dialog');
  await expect(dialogue.locator('[data-speaker]').first()).toHaveAttribute('data-speaker', 'mara');
  await dialogue.getByRole('button', { name: 'Leave' }).click();
  await expect(talk).toBeFocused();
  await page.getByRole('button', { name: 'All actions…', exact: true }).click();
  const menu = page.locator('.pop');
  await menu.locator('button[data-branch-label=People]').click();
  const inspectOther = menu.getByRole('button', { name: /^Inspect (?!or talk).*flour-dusted apron/i });
  const beforeMenu = await state();
  await inspectOther.click();
  await expect(menu.getByRole('button', { name: /^Introduce yourself/ })).toBeVisible();
  await menu.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(inspectOther).toBeFocused();
  expect(await state()).toEqual(beforeMenu);
  const other = menu.getByRole('button', { name: /^Talk to .*flour-dusted apron/i });
  if (!touch) {
    await page.keyboard.press('ArrowUp');
    await expect(other).toBeFocused();
  }
  if (touch) await other.tap();
  else await other.press('Enter');
  await expect(dialogue.locator('[data-speaker]').first()).toHaveAttribute('data-speaker', 'jonas');
});

test('choose a café activity, back out freely, then commit with the chosen companion', async ({ page, fake }, info) => {
  fake.down = true;
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await actPath(page, 'Do', 'Order');
  const coffee = page.getByRole('button', { name: /Share a coffee.*€3.*5 min/ });
  await expect(coffee).toBeInViewport({ ratio: 1 });
  expect((await page.locator('.story').boundingBox())!.height).toBeGreaterThanOrEqual(180);
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return { time: g.world.time, cash: g.stat('player', 'money'), events: g.log.length, story: g.world.flags.story?.with };
    });
  const before = await state();
  await coffee.press('Enter');
  const picker = page.getByRole('dialog', { name: /Who’s up for coffee/ });
  await expect(picker).toContainText('Bean & Bloom');
  await picker.getByRole('button', { name: 'Close' }).click();
  await expect(coffee).toBeFocused();
  expect(await state()).toEqual(before);
  await coffee.click();
  await page.evaluate(() => {
    const s = (window as any).lifesim.session;
    s.game.emit('move', { who: 'mara', to: 'oldtown.library' });
    s.version++;
  });
  await expect(picker.getByRole('status')).toContainText(/barista.*no longer available/i);
  await expect(picker.getByRole('button', { name: /barista/i })).toHaveCount(0);
  const jonas = picker.getByRole('button', { name: /flour-dusted apron/i });
  if (info.project.name === 'mobile') await jonas.tap();
  else await jonas.press('Enter');
  await expect(page.locator('.dialog')).toContainText('cups warm your hands');
  const after = await state();
  expect(after).toMatchObject({ time: before.time + 5, cash: before.cash - 3, story: 'jonas' });
});

test('a name learned over coffee follows the resident to chess and survives reopening the life', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await actPath(page, 'Do', 'Order');
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Share a coffee…/ })
    .click();
  const picker = page.getByRole('dialog', { name: 'Who’s up for coffee?' });
  await expect(picker).not.toContainText('Mara');
  await picker.getByRole('button', { name: /The barista.*Paint on her fingers/ }).click();
  const story = page.locator('.dialog');
  await story.getByRole('button', { name: 'Introduce yourself', exact: true }).click();
  await expect(story).toContainText('Mara Kovač');
  await story.getByRole('button', { name: /Get back to your day/ }).click();
  await page.evaluate(() => (window as any).lifesim.session.save());
  await page.reload();
  await page.getByRole('button', { name: /Continue your life/ }).click();
  await page.getByRole('button', { name: 'All actions…', exact: true }).click();
  await page.getByRole('searchbox').fill('chess');
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Play chess with…/ })
    .click();
  const chess = page.getByRole('dialog', { name: 'Who’s up for chess?' });
  await expect(chess.getByRole('button', { name: /Mara.*Barista.*paint on her fingers.*Shared a coffee at Bean & Bloom/ })).toBeVisible();
  await expect(chess.getByRole('button', { name: /The broad man/ })).not.toContainText('Shared a coffee');
});
