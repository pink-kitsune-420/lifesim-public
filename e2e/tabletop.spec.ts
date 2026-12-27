import { expect, test, watchErrors } from './fixtures';

test('a chess set put on a table is there to play after reloading the view', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByTestId('world-stage-top-down')).toBeVisible();
  await page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    session.setClockConfig({ paused: true });
    const who = session.game.player.id;
    for (const item of ['activities.board-set', 'apple']) session.game.emit('item.add', { who, item, qty: 1 });
    session.version++;
  });

  // Walk to the table by the wall.
  const put = page.getByRole('button', { name: 'Put something on' });
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  try {
    await expect(put).toBeVisible({ timeout: 10_000 });
  } finally {
    await page.keyboard.up('w');
    await page.keyboard.up('d');
  }
  await put.click();
  const picker = page.getByTestId('put-picker');
  await picker.getByRole('button', { name: /Chess and checkers set/ }).click();
  await picker.getByRole('button', { name: /Apple/ }).click();
  await expect(picker.getByRole('button', { name: /Apple/ })).toHaveCount(0);
  if (await picker.isVisible()) await picker.getByRole('button', { name: 'Done' }).click();

  // The same table in another view.
  await page.evaluate(() => (globalThis as any).lifesim.ui.setWorldViewMode('vn'));
  const play = page.getByRole('button', { name: 'Play: Chess and checkers set' });
  await expect(play).toBeEnabled();
  await play.click();
  await expect(page.getByRole('button', { name: 'End practice' })).toBeVisible();
  expect(errors).toEqual([]);
});
