import { expect, test } from './fixtures';

test('play a Solitaire run with tap or drag, recover mistakes, and protect the deal', async ({ page, fake }, info) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.evaluate(() => {
    const s = (window as any).lifesim.session;
    s.game.setFlag(undefined, 'activities.solitaire', {
      id: 'controls',
      revision: 0,
      plays: 0,
      open: true,
      board: {
        stock: ['2c'],
        waste: ['Ac'],
        foundations: [[], [], [], []],
        hidden: [1, 0, 0, 0, 0, 1, 0],
        columns: [['9s', 'Qh', 'Jc'], ['Ks'], ['Kc'], [], [], ['8d', 'Ts', '9d'], ['Jh']],
      },
    });
    s.version++;
  });
  const d = page.getByRole('dialog', { name: 'Solitaire' });
  const btn = (name: string) => d.getByRole('button', { name, exact: true });
  const queen = btn('Column 1, Queen of hearts'),
    ace = btn('Waste: Ace of clubs');
  const status = d.getByRole('status');
  const ten = btn('Column 6, 10 of spades');
  const layout = () => page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.solitaire']);
  const firstColumn = d.getByRole('region', { name: 'Column 1', exact: true });
  const back = firstColumn.getByRole('img', { name: '1 face-down card', exact: true });
  await expect(back).toBeVisible();
  const backPosition = await back.boundingBox();
  expect((await queen.boundingBox())!.y).toBeGreaterThan(backPosition!.y);
  const before = await layout();
  await ten.click({ position: { x: 8, y: 8 } });
  await expect(d.locator('.target')).toHaveCount(1);
  await expect(d.locator('.run')).toHaveCount(1);
  await expect(status).toContainText('Tap the Jack of hearts in column 7');
  expect(await layout()).toEqual(before);
  await ten.click({ position: { x: 8, y: 8 } });
  await expect(d.locator('.target')).toHaveCount(0);
  expect(await layout()).toEqual(before);
  await btn('Hint').click();
  await expect(status).toHaveText(/Ace of clubs to the clubs foundation/);
  await page.keyboard.press('h');
  await expect(status).toHaveText(/Queen of hearts and its run/);
  await ace.click();
  await expect(ace).toHaveAttribute('aria-pressed', 'true');
  await expect(d.getByText('Cards skill · level 0 · 0/100.', { exact: true })).toBeVisible();
  await expect(btn('Undo move')).toBeDisabled();
  await btn('Foundation clubs, empty').click();
  await expect(btn('Foundation clubs, Ace of clubs')).toBeVisible();
  await expect(d.getByText('Cards skill · level 0 · 0.03/100.', { exact: true })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(ace).toBeVisible();
  await expect(d.getByText('Cards skill · level 0 · 0.03/100.', { exact: true })).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await expect(btn('Empty waste')).toBeVisible();
  await queen.click({ position: { x: 8, y: 8 } });
  await expect(d.locator('.target')).toHaveCount(2);
  await expect(status).toContainText('Selected 2 cards');
  await expect(btn('Column 1, 9 of spades')).toHaveCount(0);
  await btn('Column 2, King of spades').click();
  await expect(btn('Column 2, Jack of clubs')).toBeVisible();
  await expect(status).toContainText('Turned up the 9 of spades in column 1');
  await expect(back).toHaveCount(0);
  await expect(firstColumn.locator('button.revealed')).toHaveAccessibleName('Column 1, 9 of spades');
  await btn('Undo move').click();
  await expect(back).toBeVisible();
  await expect(btn('Column 1, 9 of spades')).toHaveCount(0);

  async function dragTo(dest: string) {
    const a = await queen.boundingBox(),
      b = await btn(dest).boundingBox();
    const x = a!.x + 8,
      y = a!.y + 8,
      endX = b!.x + b!.width / 2,
      endY = b!.y + b!.height / 2;
    if (info.project.name === 'mobile') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 6; i++)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + ((endX - x) * i) / 6, y: y + ((endY - y) * i) / 6 }],
        });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(endX, endY, { steps: 6 });
      await page.mouse.up();
    }
  }
  await dragTo('Empty column 4');
  await expect(queen).toBeVisible();
  await expect(btn('Redo move')).toBeEnabled();
  await dragTo('Column 3, King of clubs');
  await expect(btn('Column 3, Jack of clubs')).toBeVisible();
  await expect(btn('Column 1, 9 of spades')).toBeVisible();
  await expect(btn('Redo move')).toBeDisabled();
  await btn('Deal options').click();
  await btn('New deal').click();
  await btn('Keep playing').click();
  await expect(btn('Column 3, Jack of clubs')).toBeVisible();
  await btn('Restart deal').click();
  await btn('Restart deal').click();
  await expect(queen).toBeVisible();
  await expect(ace).toBeVisible();
  await expect(btn('Undo move')).toBeDisabled();
  await page.keyboard.press('d');
  await expect(btn('Waste: 2 of clubs')).toBeVisible();
  await btn('Deal options').click();
  await btn('New deal').click();
  await btn('Deal new cards').click();
  await expect(d.locator('.card-back')).toHaveCount(21);
  await expect(d.getByRole('img', { name: '6 face-down cards' })).toBeVisible();
  await expect(btn('Empty waste')).toBeVisible();
  await expect(btn('Undo move')).toBeDisabled();
  expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
