import { expect, test, goTo, fakeModel } from './fixtures';

test('save a café double jump, reopen the life, finish it and hear the resident recall the win', async ({ page, context, fake }, info) => {
  fake.down = true;
  const mobile = info.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const before = await page.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    return [g.world.time, g.stat('player', 'money')];
  });
  await page.getByRole('button', { name: 'Browse the game table' }).click();
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Checkers / })
    .click();
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Play checkers with/ })
    .click();
  await page
    .getByRole('dialog', { name: /Who’s up for/ })
    .getByRole('button', { name: /barista/i })
    .click();
  const dlg = page.locator('.dialog');
  await expect(dlg).toContainText('2 min to start + 1 min/round');
  await expect(dlg.getByRole('button', { name: /Quick game.*5 min/ })).toBeVisible();
  await dlg.getByRole('button', { name: /Play the board.*2 min/ }).press('Enter');
  await expect(dlg.getByRole('group', { name: 'Game board' })).toBeVisible();
  await expect(dlg).toContainText('1 min per round');
  // Rare-position fixture: only the board is replaced; the invitation, seats and clock came from the café.
  await page.evaluate(() => {
    const s = (window as any).lifesim.session,
      g = s.game,
      m = g.world.flags['activities.match'];
    const squares = Array(64).fill('.');
    for (const [i, p] of [
      [40, 'r'],
      [33, 'b'],
      [19, 'b'],
    ] as const)
      squares[i] = p;
    g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, board: squares.join('') } });
    s.version++;
  });
  for (const name of [/^a3 · Red checker/, /^c5 · Empty/]) {
    const button = dlg.getByRole('button', { name });
    if (mobile) await button.tap();
    else await button.press('Enter');
  }
  await expect(dlg).toContainText('Continue jumping with c5');
  await expect(dlg).toContainText('Match saved');
  await page.close();
  const reopened = await context.newPage();
  (await fakeModel(reopened)).down = true;
  if (mobile) await reopened.setViewportSize({ width: 640, height: 360 });
  await reopened.emulateMedia({ reducedMotion: 'reduce' });
  await reopened.addInitScript(() => {
    localStorage.setItem('lifesim.display.v1', JSON.stringify({ text: 'larger', motion: 'reduce' }));
    localStorage.setItem('lifesim.hidePictures.v1', '1');
  });
  await reopened.goto('/');
  await reopened.getByRole('button', { name: /^Resume checkers with .*barista/i }).click();
  const match = reopened.locator('.dialog');
  await expect(match).toContainText(/Checkers with a barista/i);
  await expect(match).toContainText('Continue jumping with c5');
  await match.getByRole('button', { name: /^e7 · Empty/ }).press('Enter');
  await expect(match).toContainText('You won');
  await expect(match.locator('.latest .resident-line span')).toContainText('spotting the first one');
  await match.getByRole('button', { name: 'Return to the café' }).press('Enter');
  const after = await reopened.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    return [g.world.time, g.stat('player', 'money'), g.memoriesOf('mara', 'player').filter((m: any) => m.kind === 'checkers').length];
  });
  expect(after).toEqual([before[0] + 3, before[1], 1]);
  await goTo(reopened, 'Old Town Library');
  await goTo(reopened, 'Bean & Bloom');
  await reopened.getByRole('button', { name: /^Talk to .*barista/i }).click();
  await expect(reopened.locator('.dialog .said').first()).toContainText('You got me last time');
  await reopened.locator('.dialog').locator('summary').filter({ hasText: 'Shared activities' }).click();
  await reopened
    .locator('.dialog')
    .getByRole('button', { name: /^Play checkers/ })
    .click();
  await reopened
    .locator('.dialog')
    .getByRole('button', { name: /Play the board/ })
    .click();
  await expect(reopened.locator('.latest .resident-line span')).toContainText(/last time.*double jump.*e7/i);
});
test('two café regulars answer the same opening differently, then remember their own game', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  // Equal practice and reasoning scores isolate the two residents' existing personality traits.
  await page.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    for (const id of ['mara', 'jonas']) g.setStats(id, { 'skill.checkers': 55, 'attribute.intelligence': 65 });
  });
  const d = page.locator('.dialog');
  const replies: string[] = [];
  for (const resident of [/barista/i, /flour-dusted apron/i]) {
    await page.getByRole('button', { name: 'All actions…' }).click();
    await page.getByRole('searchbox').fill('checkers');
    await page
      .locator('.pop')
      .getByRole('button', { name: /^Play checkers with/ })
      .click();
    await page
      .getByRole('dialog', { name: /Who’s up for/ })
      .getByRole('button', { name: resident })
      .click();
    await d.getByRole('button', { name: /Play the board/ }).click();
    await expect(d.locator('.latest .resident-line span')).toBeVisible();
    await expect(d.locator('.latest .resident-line span')).not.toContainText('Last time');
    await d.getByRole('button', { name: /^a3 · Red checker/ }).press('Enter');
    await d.getByRole('button', { name: /^b4 · Empty/ }).press('Enter');
    await expect(d.getByRole('button', { name: 'Why that move?' })).toBeVisible();
    replies.push(await d.getByText(/^Moves ·/).innerText());
    await d.getByRole('button', { name: 'Why that move?' }).click();
    await expect(d.locator('.latest .player-line')).toContainText('that move');
    await d.getByRole('button', { name: 'Resign and leave' }).click();
    await expect(d).toHaveCount(0);
  }
  expect(replies[0]).not.toEqual(replies[1]);
  await page.getByRole('button', { name: /^Talk to .*barista/i }).click();
  await d.getByRole('button', { name: /^Play a checkers rematch/ }).click();
  await d.getByRole('button', { name: /Play the board/ }).click();
  await expect(d.locator('.latest .resident-line span')).toContainText('Last time, you opened with a3 to b4.');
});
