import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

async function sitDown(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: 'All actions…' }).click();
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Play checkers with/ })
    .click();
  await page
    .getByRole('button', { name: /barista/i })
    .filter({ visible: true })
    .last()
    .click();
  const board = page.locator('.dialog');
  await board.getByRole('button', { name: /Play the board/ }).click();
  return board;
}
test('talk at the table while playing and reopen the conversation and moves', async ({ page, fake }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const board = await sitDown(page);
  const input = board.getByRole('textbox', { name: 'Talk to your opponent' });
  await expect(input).toBeVisible();
  const grid = board.getByRole('group', { name: 'Game board' });
  const box = (await grid.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(300);
  expect(box.y + box.height).toBeLessThan(640);
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return [g.world.time, g.world.flags['activities.match'].moves.length];
    });
  const start = await state();
  fake.delay = 1800;
  fake.reply = () => JSON.stringify({ say: 'I sketch between shifts. Do you draw too?' });
  await input.fill('Do you still paint?');
  await input.press('Enter');
  await expect(board.getByText('Do you still paint?', { exact: true })).toBeVisible();
  expect(await state()).toEqual([start[0]! + 2, start[1]]);
  await grid.getByRole('button', { name: /^a3 · Red checker/ }).click();
  await grid.getByRole('button', { name: /^b4 · Empty/ }).click();
  await expect(board.getByText('I sketch between shifts. Do you draw too?', { exact: true })).toBeVisible();
  const prompts = fake.requests.filter((r: any) => JSON.stringify(r).includes('Do you still paint?'));
  expect(prompts.length).toBeGreaterThan(0);
  await expect(board.getByText(/^Moves ·/)).toContainText('a3–b4');
  await board.getByText(/^Moves ·/).click();
  await expect(board.getByRole('list', { name: 'Move history' })).toContainText('a3–b4');
  const after = await state();
  // A grammar-constrained provider can exhaust the reply field halfway through its next sentence.
  fake.reply = () => JSON.stringify({ say: 'That sounds lovely. I have been meaning to try '.padEnd(160, 'x') });
  await input.fill('Only with pencils.');
  await input.press('Enter');
  await expect
    .poll(() => fake.requests.some((r: any) => JSON.stringify(r).includes('Only with pencils.') && JSON.stringify(r).includes('Do you still paint?')))
    .toBe(true);
  await expect(board.getByText('That sounds lovely.', { exact: true })).toBeVisible();
  await expect(board.getByRole('status').filter({ hasText: 'Thinking…' })).toHaveCount(0);
  await page.evaluate(() => (window as any).lifesim.session.save());
  await page.reload();
  await page.getByRole('button', { name: /^Resume checkers with/ }).click();
  await expect(board.getByText('Only with pencils.', { exact: true })).toBeVisible();
  await board.getByText('Earlier conversation', { exact: true }).click();
  await expect(board.getByText('Do you still paint?', { exact: true })).toBeVisible();
  expect(await state()).toEqual([after[0]! + 2, after[1]]);
  await page.setViewportSize({ width: 640, height: 360 });
  const landscape = (await grid.boundingBox())!;
  expect(landscape.height).toBeLessThan(300);
  expect(await board.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  await board.getByRole('button', { name: 'Same device', exact: true }).click();
  await expect(input).toHaveCount(0);
  await expect(board.getByText('Only with pencils.', { exact: true })).toHaveCount(0);
  await board.getByRole('button', { name: 'Computer', exact: true }).click();
  await expect(input).toBeVisible();
  await expect(board.getByText('Only with pencils.', { exact: true })).toBeVisible();
});
test('a player can send a personal question offline with the phone keyboard open', async ({ page, fake }) => {
  fake.down = true;
  await page.setViewportSize({ width: 320, height: 568 });
  const board = await sitDown(page);
  const field = board.getByRole('textbox', { name: 'Talk to your opponent' });
  await field.focus();
  await page.setViewportSize({ width: 320, height: 320 });
  await field.fill('What do you like painting?');
  await expect(field).toBeInViewport();
  await board.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(board.getByRole('region', { name: 'Table conversation' })).toContainText('Watercolours');
  expect(await board.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
async function ask(page: Page) {
  const board = page.locator('.dialog');
  await board.getByRole('button', { name: /^a3 · Red checker/ }).press('Enter');
  await board.getByRole('button', { name: /^b4 · Empty/ }).press('Enter');
  await expect(board.locator('.lines .said')).toHaveCount(0);
  await board.getByRole('button', { name: 'Ask about that move' }).press('Enter');
  await expect(board.locator('.lines .me')).toContainText('What were you thinking');
}
test('a resident has time to think, uses the real board and remembers the delivered answer', async ({ page, fake }) => {
  fake.reply = (body) =>
    JSON.stringify({
      say: body.messages.at(-1)?.content.includes('just asked') ? 'Well, {fact}. That caught my eye.' : 'Honestly, I needed a minute off my feet.',
    });
  const board = await sitDown(page);
  const line = board.locator('.lines li:not(.me) .said');
  await expect(line).toHaveText('Honestly, I needed a minute off my feet.');
  await ask(page);
  await expect(line).toHaveCount(0);
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return { time: g.world.time, moves: g.world.flags['activities.match'].moves };
    });
  const before = await state();
  await expect(line).toContainText(/Well, .*That caught my eye/);
  expect(await state()).toEqual(before);
  const answer = await line.innerText();
  const requests = () => fake.requests.filter((r: any) => r.response_format?.json_schema?.name === 'table_voice');
  const prompt = JSON.stringify(requests().at(-1));
  expect(prompt).toContain('Mara');
  expect(prompt).toContain('a3–b4');
  expect(prompt).toContain('engine verified this exact fact');
  const count = requests().length;
  await page.evaluate(() => (window as any).lifesim.session.save());
  await page.reload();
  await page.getByRole('button', { name: /^Resume checkers with .*barista/i }).click();
  await expect(line).toHaveText(answer);
  expect(requests()).toHaveLength(count);
});
test('a slow resident falls back while the board stays playable and a changed seat cancels a pending answer', async ({ page, fake }) => {
  fake.delay = 5200;
  fake.reply = () => JSON.stringify({ say: 'I needed a minute off my feet.' });
  const board = await sitDown(page);
  const line = board.locator('.lines li:not(.me) .said');
  await expect(board.getByRole('button', { name: /^a3 · Red checker/ })).toBeEnabled();
  await expect(line).toBeVisible({ timeout: 7000 });
  const opening = await line.innerText();
  expect(opening).not.toBe('I needed a minute off my feet.');
  await ask(page);
  await expect(line).toHaveCount(0);
  await board.getByRole('button', { name: 'Same device', exact: true }).click();
  // Let both the old provider reply and the fallback deadline expire.
  await page.waitForTimeout(5400);
  await expect(board.locator('.lines')).toHaveCount(0);
  const match = await page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.match']);
  expect(match.local).toBe(true);
  expect(match.spoken).toBeUndefined();
});
for (const [problem, say] of [
  ['an invented square', 'I had a queen on h8. Well, {fact}.'],
  ['a repeated verb before a verified clause', 'Well, I liked {fact}.'],
])
  test(problem + ' is replaced by the resident’s authored answer', async ({ page, fake }) => {
    fake.reply = () => JSON.stringify({ say });
    const board = await sitDown(page);
    await ask(page);
    const line = board.locator('.lines li:not(.me) .said');
    await expect(line).toBeVisible();
    await expect(line).not.toContainText(/h8|queen|\{fact\}|well, I liked/i);
    await expect(line).toContainText(/[a-h][1-8]/);
  });
