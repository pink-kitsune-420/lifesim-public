import { expect, test } from './fixtures';

test('a first café board and chat stay usable with a short viewport', async ({ page, fake }, info) => {
  fake.down = true;
  const touch = info.project.name === 'mobile';
  if (touch) await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
  const menu = page.locator('.pop');
  await menu.getByText('Shared activities', { exact: true }).press('Enter');
  await menu.getByRole('button', { name: /^Play chess/ }).press('Enter');
  const board = page.getByRole('dialog', { name: /Chess with/i });
  await board.getByRole('button', { name: /^e2 · White pawn/ }).press('Enter');
  await board.getByRole('button', { name: /^e4 · Empty/ }).press('Enter');
  await expect(board.getByText(/is thinking…/)).toBeVisible();
  const input = board.getByRole('textbox', { name: 'Talk to your opponent' });
  await input.focus();
  if (touch) await page.setViewportSize({ width: 360, height: 355 });
  await input.fill('What are you painting?');
  await input.press('Enter');
  await expect(board.getByText('What are you painting?', { exact: true })).toBeVisible();
  await expect(board.getByText(/watercolours/i).first()).toBeVisible();
  const exit = board.getByRole('button', { name: 'Resign and leave' });
  if (touch) await expect(exit).toBeInViewport({ ratio: 1 });
  await exit.click();
  await expect(board).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'All actions…', exact: true })).toBeVisible();
});

test('a saved next-day café conversation can become a rematch', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
  await page.locator('.pop').getByText('Shared activities', { exact: true }).click();
  await page.getByRole('button', { name: /^Play chess/ }).click();
  const board = page.getByRole('dialog', { name: /Chess with/i });
  await board.getByRole('button', { name: /^e2 · White pawn/ }).click();
  await board.getByRole('button', { name: /^e4 · Empty/ }).click();
  await expect(board.getByRole('button', { name: 'Why that move?' })).toBeVisible();
  await board.getByRole('button', { name: 'Resign and leave' }).click();
  await expect(board).toHaveCount(0);
  await page.evaluate(async () => {
    const s = (window as any).lifesim.session,
      g = s.game;
    for (const destination of ['riverside.flat', 'oldtown.cafe']) {
      if (destination === 'oldtown.cafe') g.advance(1440 + 450 - g.world.time);
      if (!g.perform('core-life.travel||walk:' + destination).ok) throw Error('Could not travel to ' + destination);
    }
    await s.save();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  await page.getByRole('button', { name: /^Talk to .*barista/i }).click();
  const talk = page.locator('.dialog');
  await expect(talk).toContainText('You opened with e2 to e4');
  await talk.getByRole('button', { name: /What stayed with you about that game/ }).click();
  await expect(talk).toContainText(/sketch|squares/i);
  await talk.getByRole('button', { name: /Play a chess rematch/i }).click();
  await expect(board.getByRole('button', { name: /^e2 · White pawn/ })).toBeEnabled();
});

test('a suspended computer turn resumes exactly once', async ({ page, context, fake, browserName }) => {
  test.skip(browserName !== 'chromium', 'The lifecycle control is specific to Chromium.');
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
  await page.locator('.pop').getByText('Shared activities', { exact: true }).click();
  await page.getByRole('button', { name: /^Play chess/ }).click();
  const board = page.getByRole('dialog', { name: /Chess with/i });
  const lifecycle = await context.newCDPSession(page);
  await board.getByRole('button', { name: /^e2 · White pawn/ }).click();
  await board.getByRole('button', { name: /^e4 · Empty/ }).click();
  await expect(board.getByText(/is thinking…/)).toBeVisible();
  await lifecycle.send('Page.setWebLifecycleState', { state: 'frozen' });
  await new Promise((resolve) => setTimeout(resolve, 1400));
  await lifecycle.send('Page.setWebLifecycleState', { state: 'active' });
  await expect(board.getByRole('button', { name: 'Why that move?' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Resume chess/ }).click();
  await expect(board.getByRole('button', { name: 'Why that move?' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.match'].moves.length)).toBe(2);
});
