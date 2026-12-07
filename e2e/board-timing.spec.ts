import { readFile } from 'node:fs/promises';
import { expect, test, openView } from './fixtures';

test('a recorded board round separates rendering, the opponent pause and saving', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  const recorder = page
    .locator('details')
    .filter({ has: page.locator('summary').filter({ hasText: /^Playtest recorder/ }) })
    .first();
  await recorder.locator('summary').first().click();
  await page.getByLabel('Record this playtest').check();
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Inspect .*barista/i }).click();
  await page.locator('.pop').getByText('Shared activities', { exact: true }).click();
  await page.getByRole('button', { name: /^Play chess/ }).click();
  const board = page.locator('.dialog');
  // Hold the next storage write until the player's updated board has reached a render frame.
  await page.evaluate(async () => {
    const win = window as any,
      session = win.lifesim.session;
    await session.save();
    const write = session.kv.setMany.bind(session.kv);
    const held = new Promise<void>((resolve) => {
      win.finishBoardWrite = resolve;
    });
    session.kv.setMany = async (entries: unknown[]) => {
      session.kv.setMany = write;
      await held;
      return write(entries);
    };
  });
  await board.getByRole('button', { name: /^e2 · White pawn/ }).click();
  await board.getByRole('button', { name: /^e4 · Empty/ }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(sessionStorage)
          .filter((k) => k.endsWith('.records'))
          .some((k) => JSON.parse(sessionStorage.getItem(k)!).some((r: { kind: string }) => r.kind === 'timing.board.move')),
      ),
    )
    .toBe(true);
  await expect(board.getByText('Saving move…')).toBeVisible();
  await page.evaluate(() => (window as any).finishBoardWrite());
  await expect(board.getByRole('button', { name: /Ask about that move/ })).toBeVisible();
  await board.getByRole('button', { name: 'Resign and leave' }).click();
  await openView(page, 'settings');
  await recorder.locator('summary').first().click();
  await recorder.getByText('Latest timings', { exact: true }).click({ timeout: 5000 });
  await expect(recorder).toContainText('Opponent reply');
  const file = page.waitForEvent('download');
  await recorder.getByRole('button', { name: 'Download playtest log' }).click();
  const log = JSON.parse(await readFile((await (await file).path())!, 'utf8'));
  const timings = (name: string): number[] =>
    log.records.filter((row: { kind: string }) => row.kind === 'timing.' + name).map((row: { data: { ms: number } }) => row.data.ms);
  expect(timings('board.move')).toHaveLength(1);
  expect(timings('board.reply')).toHaveLength(1);
  expect(timings('board.reply')[0]).toBeGreaterThan(900);
  expect(timings('autosave').length).toBeGreaterThan(0);
  expect([...timings('autosave'), ...timings('board.move')].every((ms) => Number.isFinite(ms) && ms >= 0)).toBe(true);
});
