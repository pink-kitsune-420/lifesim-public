import { test, expect } from './fixtures';

for (const route of ['scene', 'People'])
  test(route + ' inspection includes shared activities for the chosen resident', async ({ page, fake }) => {
    fake.down = true;
    await page.goto('/');
    await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
    const start = await page.evaluate(() => (window as any).lifesim.session.game.world.time);
    if (route === 'People') {
      await page.getByRole('button', { name: 'All actions…', exact: true }).click();
      await page.getByRole('button', { name: 'People here' }).click();
    }
    await page
      .locator(route === 'scene' ? '[aria-label="People here"]' : '.pop')
      .getByRole('button', { name: /^Inspect .*barista/i })
      .click();
    const menu = page.locator('.pop');
    await menu.getByText('All actions with this person', { exact: true }).click();
    const keys = await page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      const options = g
        .options()
        .filter((o: any) => o.target === 'mara' && o.listed)
        .map((o: any) => o.key);
      const shared = g
        .panels('scene-activities', { viewer: g.player.id })
        .flatMap((p: any) => p.blocks)
        .flatMap((b: any) => (b.type === 'activities' ? b.choices : []))
        .flatMap((a: any) => a.companions)
        .filter((c: any) => c.who === 'mara')
        .map((c: any) => c.key);
      return [...new Set([...options, ...shared])].sort();
    });
    const rows = menu.locator('[data-option-key]');
    await expect(rows).toHaveCount(keys.length);
    const rendered = await rows.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.optionKey!).sort());
    expect(rendered).toEqual(keys);
    await menu.getByText('Shared activities', { exact: true }).click();
    const chess = menu.getByRole('button', { name: /^Play chess/ });
    await expect(chess).toContainText('2 min to start + 2 min/round');
    await expect(menu.getByRole('button', { name: /^Play checkers/ })).toContainText('5 min quick · board from 2 min');
    expect(await page.evaluate(() => (window as any).lifesim.session.game.world.time)).toBe(start);
    await chess.click();
    const board = page.getByRole('dialog', { name: /Chess with .*barista/i });
    await board.getByRole('button', { name: /^e2 · White pawn/ }).click();
    await board.getByRole('button', { name: /^e4 · Empty/ }).click();
    await expect(board.getByRole('status').filter({ hasText: /thinking/i })).toBeVisible();
    const match = () => page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.match']);
    expect((await match()).moves.length).toBe(1);
    await expect(board.getByRole('group', { name: 'Game board' }).locator('button:enabled')).toHaveCount(0);
    if (route === 'People') {
      await board.getByRole('button', { name: 'Resign and leave' }).click();
    } else {
      await page.evaluate(() => (window as any).lifesim.session.save());
      await page.reload();
      await page.getByRole('button', { name: /Resume chess/ }).click();
      await expect(board).toBeVisible();
      await expect.poll(async () => (await match()).moves.length).toBe(2);
      await board.getByRole('button', { name: 'Resign and leave' }).click();
    }
    await expect(board).toHaveCount(0);
    expect(await match()).toBeUndefined();
  });
