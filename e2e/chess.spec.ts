import { expect, test, actPath } from './fixtures';
import { chessPosition, chessRules } from '../mods/activities/src/chess';
test('save a double pawn move, install a piece set and resume the en passant capture', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const choices = await actPath(page, 'Do', 'Games', 'Chess');
  await expect(choices.getByRole('button', { name: /same.device/i })).toHaveCount(0);
  const solo = choices.getByRole('button', { name: /^Practice chess solo/ });
  const shared = choices.getByRole('button', { name: /^Play chess with/ });
  const [first, second] = await Promise.all([solo.boundingBox(), shared.boundingBox()]);
  expect(second!.y - first!.y - first!.height).toBeGreaterThanOrEqual(7);
  expect(second!.x).toBe(first!.x);
  await choices.getByRole('searchbox').fill('same-device seats');
  await expect(choices.getByRole('button', { name: /^Chess · same-device seats/ })).toBeVisible();
  await choices.getByRole('button', { name: 'Clear search' }).click();
  await solo.click();
  await page.getByRole('group', { name: 'Black seat control' }).getByRole('button', { name: 'Same device' }).click();
  const dlg = page.locator('.dialog'),
    board = dlg.getByRole('group', { name: 'Game board' });
  await expect(dlg).toContainText('White to move');
  // Fixed position with both castling rights, immediately before black's double pawn move.
  const initial = chessPosition('r3k2r/3p4/8/4P3/8/8/8/R3K2R b KQkq - 0 1');
  await page.evaluate((position) => {
    const s = (window as any).lifesim.session,
      g = s.game;
    g.setFlag(undefined, 'activities.match', { ...g.world.flags['activities.match'], position });
    s.version++;
  }, initial);
  async function move(a: string, b: string) {
    await board.getByRole('button', { name: new RegExp('^' + a + ' ·') }).press('Enter');
    await board.getByRole('button', { name: new RegExp('^' + b + ' ·') }).press('Enter');
  }
  await move('d7', 'd5');
  await expect(dlg).toContainText('Match saved');
  await page.reload();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/harbour-set.json');
  await expect(page.getByText(/Imported harbour-set/)).toBeVisible();
  await page.getByRole('button', { name: 'Resume same-device chess' }).click();
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 640, height: 360 });
  await dlg.getByRole('button', { name: 'Use Harbour pieces' }).click();
  await expect(board.getByRole('button', { name: 'a8 · Black rook' })).toContainText('⚓');
  const state = () => page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.match']);
  expect((await state()).position.fen).toContain(' w KQkq d6 ');
  await move('e5', 'd6');
  await expect(board.getByRole('button', { name: 'd5 · Empty' })).toBeVisible();
  await move('e8', 'c8');
  await move('e1', 'g1');
  const m = await state();
  expect(m.moves.reduce(chessRules.play, initial)).toEqual(m.position);
  await dlg.getByRole('button', { name: 'Resign and leave' }).click();
  await expect(dlg).toHaveCount(0);
});
test('shares a chess table with a resident who replies offline', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Talk to .*barista/i }).click();
  const dlg = page.locator('.dialog');
  await dlg.locator('summary').filter({ hasText: 'Shared activities' }).click();
  await dlg.getByRole('button', { name: /^Play chess.*Free.*2 min/ }).click();
  await dlg.getByRole('button', { name: 'e2 · White pawn' }).click();
  await dlg.getByRole('button', { name: 'e4 · Empty' }).click();
  await expect(dlg).toContainText('White to move');
  expect(await page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.match'].moves.length)).toBe(2);
});
