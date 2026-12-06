import { doOption, expect, openView, test } from './fixtures';

for (const game of ['checkers', 'chess']) {
  test('practice ' + game + ' offline, reopen and find the earned skill', async ({ page, fake }) => {
    fake.down = true;
    // Keep random resident visits from changing the navigation between practice and Skills.
    await page.addInitScript(() => (Math.random = () => 5.5 / 2 ** 32));
    await page.goto('/');
    await page.getByRole('button', { name: game === 'chess' ? 'Start at Bean & Bloom' : 'Start with defaults' }).click();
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
        await expect(dialog).toContainText('1/3 turns');
      }
      if (await dialog.getByText(/\+1 this game/).count()) break;
    }
    await expect(dialog).toContainText('1/100. +1 this game.');
    await dialog.getByRole('button', { name: 'End practice' }).click();
    await expect(dialog).toHaveCount(0);
    await openView(page, 'me');
    const title = game[0]!.toUpperCase() + game.slice(1);
    await expect(page.getByRole('region', { name: 'You', exact: true }).locator('li').filter({ hasText: title }).getByTitle('1 / 100')).toBeVisible();
  });
}
