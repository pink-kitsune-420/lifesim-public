import { expect, person, test, watchErrors } from './fixtures';

// T-203: a conversation in the browser. With LIVE_AI=1 the fixture leaves the real local model server alone and this
// same test runs against it (one request at a time).
const live = !!process.env.LIVE_AI;

test('a 10-turn conversation: suggestions, typed lines, buttons; saved and still there after a reload', async ({ page, fake }) => {
  test.setTimeout(live ? 600_000 : 60_000);
  const errors = watchErrors(page);
  let n = 0;
  // Line requests count; the suggestions request after each line (T-207) names its lines after that line.
  const suggesting = (body: { response_format?: unknown }) =>
    (body.response_format as { json_schema?: { name?: string } } | undefined)?.json_schema?.name === 'suggest';
  fake.reply = (body) =>
    JSON.stringify({
      say: `Fake line ${suggesting(body) ? n - 1 : n++}.`,
      tone: 'friendly',
      intent: 'chat',
      do: 'none',
      wish: '',
      heard: 'chat',
      suggest: [`Ask about the plants ${n}`, `Tell a joke ${n}`, `Say something nice ${n}`],
      suggest_as: ['ask', 'joke', 'chat'],
    });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  // Walk to the café, where Mara works.
  await page.evaluate(() => {
    const s = (globalThis as unknown as { lifesim: { session: { perform(k: string): Promise<unknown> } } }).lifesim.session;
    return s.perform('core-life.travel||walk:oldtown.cafe');
  });
  await (await person(page, /barista with paint/i)).getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const said = dialog.locator('.lines li:not(.waiting)');
  await expect(said).toHaveCount(1, { timeout: live ? 60_000 : 5_000 });

  const typed = ['Hi! I just moved here. Do you work here every day?', 'What do you like to paint?', 'Any tips for someone new in town?'];
  for (let turn = 0; turn < 10; turn++) {
    await expect(dialog.getByRole('button', { name: 'Leave' })).toBeEnabled({ timeout: live ? 60_000 : 5_000 });
    if (turn % 3 === 1) {
      await dialog.getByLabel('Say something').fill(typed[(turn - 1) / 3]!);
      await dialog.getByRole('button', { name: 'Say', exact: true }).click();
    } else if (turn === 4) {
      await dialog.getByRole('button', { name: /^Ask 2 min$/ }).click();
    } else {
      // The first suggested line, once the suggestions have arrived (they follow the line in a second request).
      await expect(dialog.getByText('Thinking of what you might say')).toHaveCount(0, { timeout: live ? 60_000 : 5_000 });
      if (!live) await expect(dialog.getByRole('button', { name: `Ask about the plants ${n}` })).toBeVisible();
      await dialog.locator('.actions').first().getByRole('button').first().click();
    }
    await expect(said).toHaveCount(1 + 2 * (turn + 1), { timeout: live ? 60_000 : 5_000 });
  }
  if (!live) await expect(said.last()).toContainText('Fake line 10.');
  await expect(said.nth(3)).toContainText('Do you work here every day?');
  await page.screenshot({ path: `test-results/screens/09-talk-${test.info().project.name}.png` });

  // Saved: reload and continue the same game; the open conversation comes back.
  await page.waitForTimeout(300);
  await page.reload();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.getByRole('dialog').locator('.lines li')).toHaveCount(21);
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: live ? 60_000 : 5_000 });
  if (live) {
    const transcript = await page.evaluate(() => {
      const g = (globalThis as unknown as { lifesim: { session: { game: { world: { flags: Record<string, unknown> } } } } }).lifesim.session.game;
      return g.world.flags['talk.past'];
    });
    test.info().attach('transcript', { body: JSON.stringify(transcript, null, 2), contentType: 'application/json' });
    console.log(JSON.stringify(transcript, null, 1));
  }
  expect(errors).toEqual([]);
});

test('with the AI server down, the conversation still works with written lines and says why', async ({ page, fake }) => {
  test.skip(live, 'fake-model test');
  fake.down = true;
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await page.evaluate(() => {
    const s = (globalThis as unknown as { lifesim: { session: { perform(k: string): Promise<unknown> } } }).lifesim.session;
    return s.perform('core-life.travel||walk:oldtown.cafe');
  });
  await (await person(page, /barista with paint/i)).getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.lines li')).toHaveCount(1);
  await expect(dialog.locator('.lines li').first()).toHaveAttribute('title', 'Written dialogue');
  await expect(dialog).not.toContainText("Can't reach the AI server");
  await dialog.getByLabel('Say something').fill('Sorry, I think I was rude earlier.');
  await dialog.getByLabel('Say something').press('Enter');
  await expect(dialog.locator('.lines li')).toHaveCount(3);
  await page.screenshot({ path: `test-results/screens/10-talk-offline-${test.info().project.name}.png` });
});

test('an offer from the model shows as a button; accepting runs the action (T-206)', async ({ page, fake }) => {
  test.skip(live, 'fake-model test');
  fake.reply = (body) => {
    const last = body.messages.at(-1)!.content;
    const n = last.includes('- swap phone numbers') ? 'swap phone numbers' : 'none';
    return JSON.stringify({
      say: n === 'none' ? 'Hi there.' : 'Here, take my number.',
      tone: 'warm',
      intent: 'chat',
      heard: 'chat',
      do: n,
      wish: n === 'none' ? 'show you my paintings one day' : '',
      suggest: ['Hello!', 'How are you?', 'Nice place.'],
      suggest_as: ['chat', 'ask', 'chat'],
    });
  };
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await page.evaluate(() => {
    const ls = (globalThis as unknown as { lifesim: { session: { game: any; perform(k: string): Promise<unknown> } } }).lifesim.session;
    const g = ls.game;
    g.setRelFlag('player', 'mara', 'knowsName', true);
    g.setRelFlag('mara', 'player', 'knowsName', true);
    g.relate('mara', 'player', { 'rel.familiarity': 40, 'rel.affection': 30 });
    return ls.perform('core-life.travel||walk:oldtown.cafe');
  });
  await (await person(page, /^Mara Kovač/)).getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.lines li').first()).toContainText('Here, take my number.');
  const accept = dialog.getByRole('button', { name: "Ask for Mara Kovač's number" });
  await expect(accept).toBeVisible();
  await page.screenshot({ path: `test-results/screens/11-talk-offer-${test.info().project.name}.png` });
  await accept.click();
  await expect(accept).toHaveCount(0);
  const hasNumber = await page.evaluate(
    () => (globalThis as unknown as { lifesim: { session: { game: any } } }).lifesim.session.game.rel('player', 'mara').flags.hasNumber,
  );
  expect(hasNumber).toBe(true);
});

// T-1701: a model that takes 10 s. Each line still comes within 4 s (the written one), and the model's answer, when it
// finally comes, is never swapped in.
test('no silent waits: with a 10 s model, a line within 4 s, never swapped after it is shown (T-1701)', async ({ page, fake }) => {
  test.skip(live, 'fake-model test');
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  fake.delay = 10_000;
  fake.reply = () =>
    JSON.stringify({
      say: 'A very slow line.',
      tone: 'friendly',
      intent: 'chat',
      do: 'none',
      wish: '',
      heard: 'chat',
      suggest: ['Slow one', 'Slow two', 'Slow three'],
      suggest_as: ['chat', 'ask', 'chat'],
    });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('lifesim.settings.v1', JSON.stringify({ ai: { timeout: 3 } }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await page.evaluate(() => {
    const s = (globalThis as unknown as { lifesim: { session: { perform(k: string): Promise<unknown> } } }).lifesim.session;
    return s.perform('core-life.travel||walk:oldtown.cafe');
  });
  const dialog = page.getByRole('dialog');
  const said = dialog.locator('.lines li:not(.waiting)');
  const talk = (await person(page, /barista with paint/i)).getByRole('button', { name: /^Talk(?: \d|$)/ });
  await talk.waitFor();
  let t0 = Date.now();
  await talk.click();
  await expect(said).toHaveCount(1, { timeout: 4_000 });
  expect(Date.now() - t0).toBeLessThan(4_000);
  await expect(said.first()).toHaveAttribute('title', 'Written dialogue');
  // The player's turn, as soon as the dialog takes one.
  await expect(dialog.getByRole('button', { name: 'Leave' })).toBeEnabled({ timeout: 4_000 });
  await dialog.getByLabel('Say something').fill('Is it always this busy?');
  t0 = Date.now();
  await dialog.getByLabel('Say something').press('Enter');
  await expect(said).toHaveCount(3, { timeout: 4_000 });
  expect(Date.now() - t0).toBeLessThan(4_000);
  const shown = await said.allTextContents();
  await page.screenshot({ path: `test-results/screens/m17-slow-talk-${test.info().project.name}.png` });
  // The model's answers arrive (10 s after each request): nothing changes.
  await page.waitForTimeout(11_000);
  expect(await said.allTextContents()).toEqual(shown);
  await expect(dialog).not.toContainText('A very slow line');
  await expect(dialog).not.toContainText('Slow one');
  expect(errors).toEqual([]);
});
