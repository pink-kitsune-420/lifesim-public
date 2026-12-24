import { actPath, doOption, expect, openView, test, playNow } from './fixtures';

for (const game of ['checkers', 'chess']) {
  test('practice ' + game + ' offline, reopen and find the earned skill', async ({ page, fake }, testInfo) => {
    fake.down = true;
    // Keep random resident visits from changing the navigation between practice and Skills.
    await page.addInitScript(() => (Math.random = () => 5.5 / 2 ** 32));
    await page.goto('/');
    if (game === 'chess') await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
    else await playNow(page);
    if (game === 'checkers') {
      await doOption(page, /Walk to Corner Market/);
      await doOption(page, /Buy chess and checkers set/);
      await doOption(page, /Buy groceries/i);
      await doOption(page, /Walk to Your flat/);
      await doOption(page, /Cook a meal/);
      const kitchen = page.getByRole('dialog', { name: 'Kitchen' });
      if (await kitchen.count()) {
        await kitchen.getByRole('button', { name: 'Quick cook' }).first().click();
        await kitchen.getByRole('button', { name: 'Close' }).click();
      }
    }
    await doOption(page, new RegExp('Practice ' + game + ' solo'));
    const dialog = page.locator('.dialog');
    const board = dialog.getByRole('group', { name: 'Game board' });
    await expect(dialog).toContainText('solo practice');
    await expect(dialog).toContainText('The computer plays black.');
    for (let i = 0; i < 8; i++) {
      await dialog.getByRole('button', { name: 'Show a hint' }).click();
      if (i === 0) {
        await dialog.getByText('Why this move?', { exact: true }).press('Enter');
        await expect(dialog.locator('details[open] .lesson')).toContainText(/[a-h][1-8]/);
      }
      const hint = await dialog.getByText(/^Try [a-h][1-8] to /).textContent();
      const [, from, to] = /^Try ([a-h][1-8]) to ([a-h][1-8])/.exec(hint!)!;
      await board.getByRole('button', { name: new RegExp('^' + from + ' ·') }).press('Enter');
      await board.getByRole('button', { name: new RegExp('^' + to + ' ·') }).press('Enter');
      await expect(dialog).toContainText('Match saved');
      if (i === 0) {
        await page.reload();
        await page.getByRole('button', { name: 'Resume solo ' + game }).click();
        const skill = dialog.getByRole('button', { name: /skill · level/i });
        const hint = dialog.getByRole('tooltip');
        await expect(skill).toHaveAttribute('aria-expanded', 'false');
        await expect(hint).toBeHidden();
        if (testInfo.project.use.hasTouch) {
          await skill.tap();
          await expect(hint).toContainText('Practice turns: 1/3');
          await skill.tap();
          await expect(hint).toBeHidden();
        } else {
          await skill.hover();
          await expect(hint).toContainText('Practice turns: 1/3');
          await hint.hover();
          await expect(hint).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(hint).toBeHidden();
          await skill.focus();
          await expect(hint).toBeVisible();
          await skill.press('Tab');
          await expect(hint).toBeHidden();
        }
      }
      if (await dialog.getByText(/\+1 this game/).count()) break;
    }
    await expect(dialog).toContainText('1/100. +1 this game.');
    await dialog.getByRole('button', { name: 'End practice' }).click();
    await expect(dialog).toHaveCount(0);
    await openView(page, 'me');
    const title = game[0]!.toUpperCase() + game.slice(1);
    const skills = page.getByRole('region', { name: 'Skills', exact: true });
    await expect(skills.getByRole('heading', { name: 'Board games' })).toBeVisible();
    if (game === 'checkers') {
      await expect(skills.getByRole('list', { name: 'Everyday life' }).getByText('Cooking', { exact: false })).toBeVisible();
      const headings = await skills.getByRole('heading', { level: 4 }).allTextContents();
      expect(headings).toEqual([...headings].sort((a, b) => a.localeCompare(b)));
    }
    const boardGames = skills.getByRole('list', { name: 'Board games' });
    const row = boardGames.getByRole('listitem').filter({ hasText: title });
    await expect(row.getByTitle('1 / 100')).toBeVisible();
    await row.locator('summary').click();
    await expect(row.getByText(/Builds Board strategy/)).toBeVisible();
    const shared = skills.getByRole('list', { name: 'Shared skills in Board games', exact: true });
    await expect(shared).toBeHidden();
    await skills.locator('summary[aria-label="Shared skills in Board games"]').click();
    await expect(shared.getByText(/^Board strategy/)).toBeVisible();
    await expect(shared.getByText(/^Piece positioning/)).toBeVisible();
    await expect(shared.locator('summary').filter({ hasText: title })).toHaveCount(0);
    await expect(skills.getByRole('heading', { name: 'Card games' })).toHaveCount(0);
  });
}

test('skip five checkers rounds, take over and keep the clock and skill credit', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const shelf = await actPath(page, 'Do', 'Games', 'Checkers');
  await shelf.getByRole('button', { name: /^Practice checkers solo/i }).click();
  const d = page.getByRole('dialog');
  const read = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game,
        m = g.world.flags['activities.match'];
      return { time: g.world.time, moves: m.moves.length, turns: m.playerTurns ?? 0, skill: g.stat('player', 'skill.checkers') };
    });
  const before = await read();
  await d.getByRole('button', { name: 'Autoplay', exact: true }).click();
  await d.getByRole('button', { name: 'Take over' }).click();
  expect(await read()).toEqual(before);
  await d.getByRole('button', { name: 'Skip 5 rounds' }).click();
  await expect(d.getByRole('button', { name: 'Take over' })).toBeVisible();
  await expect(d.getByRole('button', { name: 'Autoplay', exact: true })).toBeVisible({ timeout: 15000 });
  const after = await read();
  expect(after).toMatchObject({ time: before.time + 5, turns: 5, skill: 0.5 });
  await d.getByRole('button', { name: 'Autoplay', exact: true }).click();
  await expect.poll(async () => (await read()).turns).toBe(6);
  await d.getByRole('button', { name: 'Take over' }).click();
  await page.evaluate(() => (window as any).lifesim.session.save());
  await page.reload();
  await page.getByRole('button', { name: 'Resume solo checkers' }).click();
  await expect(d.getByRole('button', { name: 'Autoplay', exact: true })).toBeVisible();
  expect(await read()).toMatchObject({ time: before.time + 6, turns: 6, skill: 1 });
});

test('reading chess skill keeps the board and controls in place', async ({ page }, info) => {
  const touch = info.project.use.hasTouch;
  await page.setViewportSize(touch ? { width: 320, height: 568 } : { width: 1366, height: 612 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await doOption(page, /Practice chess solo/);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Show a hint' }).click();
  const skill = dialog.getByRole('button', { name: /Chess skill · level/i });
  await skill.scrollIntoViewIfNeeded();
  const geometry = () =>
    dialog.evaluate((el) => ({
      scroll: el.scrollTop,
      height: el.scrollHeight,
      positions: ['.board', '.board-heading', '.guide'].map((selector) => {
        const { x, y, width, height } = el.querySelector(selector)!.getBoundingClientRect();
        return [x, y, width, height];
      }),
    }));
  const before = await geometry();
  if (touch) await skill.tap();
  else await skill.hover();
  const tip = dialog.getByRole('tooltip');
  await expect(tip).toBeInViewport({ ratio: 1 });
  expect(await geometry()).toEqual(before);
  if (!touch) {
    await expect(dialog.getByRole('group', { name: 'Game board' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'End practice' })).toBeInViewport({ ratio: 1 });
    await tip.hover();
    await expect(tip).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  expect(await geometry()).toEqual(before);
});
