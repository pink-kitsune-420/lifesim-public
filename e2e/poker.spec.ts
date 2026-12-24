import { expect, test } from './fixtures';

for (const [variant, name] of [
  ['draw', 'Five-card draw'],
  ['holdem', 'Texas Hold’em'],
] as const) {
  test(name + ' deals a private hand with a resident, resumes, and pays out at showdown', async ({ page, fake }) => {
    fake.down = true;
    // Keep the resident's cards and decisions reproducible through the reload.
    await page.addInitScript(() => {
      Math.random = () => 5.5 / 2 ** 32;
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
    await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
    await page
      .getByRole('region', { name: 'Play a table game' })
      .getByRole('button', { name: new RegExp('^' + name) })
      .click();
    const dialog = page.locator('.dialog');
    const clock = () => page.evaluate(() => (window as any).lifesim.session.game.world.time);
    const beforeDeal = await clock();
    await dialog.getByRole('button', { name: 'Deal hand', exact: true }).click();
    expect(await clock()).toBe(beforeDeal);
    const hand = dialog.getByRole('region', { name: 'Your hand' });
    const opponent = dialog.getByRole('region', { name: 'Opponent hand' });
    const first = await hand.getByRole('img').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(first).toHaveLength(variant === 'draw' ? 5 : 2);
    await expect(opponent.getByRole('img', { name: /face-down/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Call 1', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Pause hand', exact: true }).click();
    await expect(dialog.getByRole('status')).toHaveText('Hand paused.');
    await page.evaluate(() => (window as any).lifesim.session.save());
    await page.reload();
    await page.getByRole('button', { name: 'Resume ' + name, exact: true }).click();
    await expect(dialog.getByRole('status')).toHaveText('Hand paused.');
    await dialog.getByRole('button', { name: 'Resume hand', exact: true }).click();
    expect(await clock()).toBe(beforeDeal);
    expect(await hand.getByRole('img').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(first);
    await dialog.getByRole('button', { name: 'Call 1', exact: true }).click();
    await dialog.getByRole('button', { name: 'Pause hand', exact: true }).click();
    await page.clock.install();
    await page.clock.fastForward(3000);
    await expect(dialog.getByRole('status')).toHaveText('Hand paused.');
    expect(await clock()).toBe(beforeDeal + 1);
    await dialog.getByRole('button', { name: 'Resume hand', exact: true }).click();
    let exchanged = false;
    const next = dialog.getByRole('button', { name: /^(Check$|Call \d+$|Stand pat$|Deal another hand)/ });
    for (let i = 0; i < 12; i++) {
      await expect(next.first()).toBeVisible();
      if (await dialog.getByRole('button', { name: /Deal another hand/ }).isVisible()) break;
      if (await dialog.getByRole('button', { name: 'Stand pat', exact: true }).isVisible()) {
        await hand.getByRole('button').first().click();
        await expect(hand.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
        await dialog.getByRole('button', { name: 'Draw 1 card', exact: true }).click();
        exchanged = true;
      } else await next.first().click();
    }
    expect(exchanged).toBe(variant === 'draw');
    expect(await clock()).toBe(beforeDeal + (variant === 'draw' ? 3 : 4));
    await expect(opponent.getByRole('img')).toHaveCount(variant === 'draw' ? 5 : 2);
    if (variant === 'holdem') await expect(dialog.getByRole('region', { name: 'Community cards' }).getByRole('img')).toHaveCount(5);
    await expect(dialog.getByRole('status')).toContainText(/chip pot|Split pot/);
    await dialog.getByRole('button', { name: /Deal another hand/ }).click();
    await expect(opponent.getByRole('img', { name: /face-down/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'Leave table', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
}

test('a four-seat table hands off private cards and lets a friend talk to a chosen resident', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
  await page.getByRole('button', { name: /^Texas Hold’em/ }).click();
  const dialog = page.locator('.dialog');
  const name = await page.evaluate(() => (window as any).lifesim.session.game.displayName('player', 'jonas'));
  await dialog.getByRole('button', { name, exact: true }).click();
  await dialog.getByRole('button', { name: 'Friend on this device' }).click();
  await dialog.getByRole('button', { name: 'Deal hand', exact: true }).click();
  const hand = dialog.getByRole('region', { name: 'Your hand' });
  const reveal = dialog.getByRole('button', { name: 'Reveal my hand' });
  await expect(dialog.getByText('Pass the device to Friend 1.')).toBeVisible();
  await expect(hand).toHaveCount(0);
  await reveal.click();
  await expect(hand.getByRole('img')).toHaveCount(2);
  const cards = await hand.getByRole('img').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!));
  await dialog.getByText('Table talk', { exact: true }).click();
  await dialog.getByRole('combobox', { name: /Talk to/ }).selectOption('jonas');
  await dialog.getByRole('textbox', { name: 'Poker message' }).fill('How many chips are in the pot?');
  const clock = () => page.evaluate(() => (window as any).lifesim.session.game.world.time);
  const timeBeforeChat = await clock();
  await dialog.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(dialog.locator('.exchange')).toContainText('There are 3 chips in the middle.');
  await expect(dialog.locator('.exchange b').last()).toHaveText(name);
  expect(await clock()).toBe(timeBeforeChat);
  await dialog.getByRole('button', { name: 'Call 2', exact: true }).click();
  const mainPlayer = await page.evaluate(() => (window as any).lifesim.session.game.player.name);
  await expect(dialog.getByText('Pass the device to ' + mainPlayer + '.')).toBeVisible();
  for (const card of cards) await expect(dialog.getByRole('img', { name: card, exact: true })).toHaveCount(0);
  await page.evaluate(() => (window as any).lifesim.session.save());
  await page.reload();
  await page.getByRole('button', { name: 'Resume Texas Hold’em', exact: true }).click();
  await expect(hand).toHaveCount(0);
  await reveal.click();
  await expect(hand.getByRole('img')).toHaveCount(2);
  await expect(dialog.getByText('How many chips are in the pot?')).toHaveCount(0);
  for (const card of cards) await expect(dialog.getByRole('img', { name: card, exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Fold', exact: true }).click();
  await expect(dialog.getByText('Folded', { exact: true }).first()).toBeVisible();
});

test('a cash table shows each wager, lets a player answer a resident, and recalls the hand after cashing out', async ({ page, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i }).click();
  await page.getByRole('button', { name: /^Texas Hold’em/ }).click();
  const d = page.locator('.dialog');
  const state = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return { money: g.stat('player', 'money'), jonas: g.displayName('player', 'jonas') };
    });
  const before = await state();
  await d.getByRole('button', { name: before.jonas, exact: true }).click();
  await d.getByRole('button', { name: 'Friend on this device' }).click();
  await d.getByRole('button', { name: 'Play for cash' }).click();
  await expect(d).toContainText('Your wallet funds all 2 local seats');
  await d.getByRole('button', { name: 'Deal hand · €10.00' }).click();
  expect((await state()).money).toBe(before.money - 10);
  await d.getByRole('button', { name: 'Reveal my hand' }).click();
  const slider = d.getByRole('slider', { name: 'Adjust wager' });
  const amount = d.getByRole('spinbutton', { name: /Wager total/ });
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(Number(await amount.inputValue())).toBeGreaterThan(4);
  expect(await slider.inputValue()).toBe(await amount.inputValue());
  await amount.fill('51');
  await expect(d.getByRole('button', { name: 'Raise to', exact: true })).toBeDisabled();
  await amount.fill('');
  await expect(d.getByRole('button', { name: 'Raise to', exact: true })).toBeDisabled();
  await amount.fill('50');
  await expect(d.getByRole('button', { name: 'Raise to 50', exact: true })).toBeEnabled();
  await amount.fill('12');
  await expect(slider).toHaveValue('12');
  await d.getByRole('button', { name: 'Raise to 12', exact: true }).click();
  await d.getByRole('button', { name: 'Reveal my hand' }).click();
  await d.locator('.pots summary').click();
  const pot = d.getByRole('table', { name: 'Pot by round' });
  await expect(pot.getByRole('row').last().getByRole('cell')).toHaveText(['Opening bets', '15', '15']);
  await d.getByRole('button', { name: 'Reply', exact: true }).click();
  const message = d.getByRole('textbox', { name: 'Poker message' });
  await expect(message).toBeFocused();
  await message.fill('What stood out this hand?');
  await d.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(d.locator('.exchange')).toContainText(/wager went up to 12/i);
  await d.getByRole('button', { name: /^All in/ }).click();
  await d.getByRole('button', { name: 'Finish hand & cash out' }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole('button', { name: 'Talk to ' + before.jonas, exact: true }).click();
  await expect(d).toContainText(/chip pot at Texas Hold’em/);
});
