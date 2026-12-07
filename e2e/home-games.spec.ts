import { actPath, expect, test, doOption } from './fixtures';

test('borrow the café deck, resume the deal at home with purchased cards and open board practice', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const shelf = await actPath(page, 'Do', 'Games', 'Cards');
  await shelf.getByRole('button', { name: /^Play solitaire/i }).click();
  const dialog = page.locator('.dialog');
  const waste = dialog.getByRole('button', { name: /^Waste:/ });
  await dialog.getByRole('button', { name: 'Draw a card' }).click();
  const cafeCard = await waste.getAttribute('aria-label');
  expect(cafeCard).toBeTruthy();
  await dialog.getByRole('button', { name: 'Put deck away' }).click();
  await doOption(page, /Walk to Your flat/);
  const start = shelf.getByRole('button', { name: /^Resume solitaire/i });
  await actPath(page, 'Do', 'Games', 'Cards');
  await expect(start).toBeDisabled();
  await expect(shelf.getByText('You need a deck of playing cards.').first()).toBeVisible();
  await shelf.getByRole('button', { name: 'Back', exact: true }).click();
  await shelf.getByRole('button', { name: /Walk to Corner Market/ }).click();
  await actPath(page, 'Do', 'Game equipment');
  await shelf
    .getByRole('button', { name: /Buy deck of playing cards/ })
    .first()
    .click();
  await shelf
    .getByRole('button', { name: /Buy chess and checkers set/ })
    .first()
    .click();
  await shelf.getByRole('button', { name: /Walk to Your flat/ }).click();
  await actPath(page, 'Do', 'Games', 'Cards');
  await start.click();
  await expect(waste).toHaveAttribute('aria-label', cafeCard!);
  await expect(dialog.getByRole('region', { name: 'Solitaire table' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Draw a card' }).click();
  const after = await waste.getAttribute('aria-label');
  expect(after).toBeTruthy();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.evaluate(() => (window as any).lifesim.session.save());
  await page.reload();
  await page.getByRole('button', { name: 'Resume Solitaire', exact: true }).click();
  await expect(waste).toHaveAttribute('aria-label', after!);
  await dialog.getByRole('button', { name: 'Put deck away' }).click();
  const chess = shelf.getByRole('button', { name: /^Practice chess solo/ });
  await actPath(page, 'Do', 'Games', 'Chess');
  await chess.click();
  await expect(dialog.getByRole('button', { name: 'End practice' })).toBeVisible();
});
