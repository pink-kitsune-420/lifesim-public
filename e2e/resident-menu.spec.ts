import { test, expect } from './fixtures';

for (const route of ['scene', 'People'])
  test(route + ' inspection includes shared activities for the chosen resident', async ({ page, fake }) => {
    fake.down = true;
    await page.goto('/');
    await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
    const start = await page.evaluate(() => (window as any).lifesim.session.game.world.time);
    if (route === 'People') {
      await page.getByRole('button', { name: 'All actions…', exact: true }).click();
      await page.locator('.pop').getByRole('button', { name: 'People here' }).click();
    }
    await page
      .locator(route === 'scene' ? '[aria-label="People here"]' : '.pop')
      .getByRole('button', { name: /^Inspect (?!or talk).*barista/i })
      .click();
    const menu = page.locator('.pop');
    // Expand any collapsed category disclosures so every resident action is rendered.
    for (const summary of await menu.locator('details.group summary').all()) await summary.click();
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
    const rendered = await rows.evaluateAll((els) => [...new Set(els.map((el) => (el as HTMLElement).dataset.optionKey!))].sort());
    expect(rendered).toEqual(keys);
    const chess = menu.getByRole('button', { name: /^Chess/ });
    await expect(chess).toContainText('2 min to start + 2 min/round');
    await expect(menu.getByRole('button', { name: /^Checkers/ })).toContainText('2 min to start + 1 min/round');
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

for (const game of ['Chess', 'Checkers']) {
  test(game + ' opens from Inspect and can change hands during the opponent turn', async ({ page, fake }) => {
    fake.down = true;
    await page.goto('/');
    await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
    await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
    const games = page.getByRole('region', { name: 'Play a table game' });
    await games.getByRole('button', { name: new RegExp('^' + game) }).click();
    const board = page.locator('.dialog');
    await expect(board.getByRole('group', { name: 'Game board' })).toBeVisible();
    const mode = board.getByRole('group', { name: 'Black seat control' });
    const state = () =>
      page.evaluate(() => {
        const g = (window as any).lifesim.session.game,
          m = g.world.flags['activities.match'];
        return { id: m.id, resident: m.resident, moves: m.moves, time: g.world.time };
      });
    const chess = game === 'Chess';
    await board.getByRole('button', { name: chess ? /^e2 ·/ : /^a3 ·/ }).click();
    await board.getByRole('button', { name: chess ? /^e4 ·/ : /^b4 ·/ }).click();
    await mode.getByRole('button', { name: 'Same device' }).click();
    await expect(mode.getByRole('button', { name: 'Same device' })).toHaveAttribute('aria-pressed', 'true');
    const held = await state();
    expect(held.resident).toBe('mara');
    expect(held.moves).toHaveLength(1);
    await expect(board.getByRole('group', { name: 'Game board' }).locator('button:enabled').first()).toBeVisible();
    // Wait through the former computer timer, then reload from the persisted manual seat.
    await page.waitForTimeout(1250);
    expect(await state()).toEqual(held);
    await page.reload();
    await page.getByRole('button', { name: 'Resume same-device ' + game.toLowerCase() }).click();
    await expect(mode.getByRole('button', { name: 'Same device' })).toHaveAttribute('aria-pressed', 'true');
    const grid = board.getByRole('group', { name: 'Game board' });
    await grid.locator('button:enabled').first().click();
    await expect(grid.locator('button[aria-pressed=true]')).toHaveCount(1);
    await mode.getByRole('button', { name: 'Computer' }).click();
    await expect(grid.locator('button[aria-pressed=true]')).toHaveCount(0);
    await expect.poll(async () => (await state()).moves.length).toBe(2);
    expect(await state()).toMatchObject({ id: held.id, resident: held.resident, time: held.time });
    await expect(mode.getByRole('button', { name: 'Computer' })).toHaveAttribute('aria-pressed', 'true');
  });
}
