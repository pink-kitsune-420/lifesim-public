import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

// T-1801: a first day played by keyboard alone: no clicks from the title screen to the next morning. Shortcuts for
// Now, Act (search, arrows, Enter), scene cards and the pause screen; never while typing.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });
const focusedText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText?.trim() ?? '');
/** Tab until the focused control's text matches. */
async function tabTo(page: Page, re: RegExp, max = 40) {
  for (let i = 0; i < max; i++) {
    if (re.test(await focusedText(page))) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`never reached ${re}`);
}

test('a first day by keyboard alone (T-1801)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  // Replay the same first day so the next keyboard command has a predictable destination.
  await page.addInitScript(() => (Math.random = () => 5.5 / 2 ** 32));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await tabTo(page, /^Start a new life$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();

  // ? lists the keys; Esc closes it.
  await page.keyboard.press('?');
  const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(keys).toContainText('Never while you');
  await shot(page, 'm18-keys');
  await page.keyboard.press('Escape');
  await expect(keys).toBeHidden();

  // P (or Esc) pauses; Esc goes back.
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: /paused$/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /paused$/ })).toBeHidden();

  // A: Act. Type where to go (the box, or ↑ to it on a phone), Enter focuses the quoted route, a second Enter travels.
  await page.keyboard.press('a');
  const act = page.getByRole('dialog', { name: 'What do you do?' });
  await expect(act).toBeVisible();
  const box = act.getByRole('searchbox');
  if (!(await box.evaluate((el) => el === document.activeElement))) await page.keyboard.press('ArrowUp');
  await expect(box).toBeFocused();
  // Typing in it never fires a shortcut ("a" and "p" are in the words).
  await page.keyboard.type('Bean & Bloom');
  await expect(page.getByRole('dialog', { name: /paused$/ })).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(act.locator('.rows button.opt').first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(box).toBeFocused();
  const beforeSearch = await page.evaluate(() => {
    const g = (window as any).lifesim.session.game;
    return [g.world.time, g.stat('player', 'money'), g.log.length];
  });
  await page.keyboard.press('Enter');
  await expect(act.locator('.rows button.opt').first()).toBeFocused();
  expect(
    await page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return [g.world.time, g.stat('player', 'money'), g.log.length];
    }),
  ).toEqual(beforeSearch);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();

  // The rest of the day: Now (1), scene cards (their numbers), a conversation by Tab and Enter, until morning.
  const card = page.locator('.dialog.card');
  const talk = page.getByRole('dialog', { name: /^Talking with/ });
  let cards = 0;
  let finishedGame = false;
  let wentHome = false;
  for (
    let i = 0;
    i < 400 &&
    !(await page
      .locator('[data-testid="topbar-day"]:visible, [data-testid="topbar-day-mobile"]:visible')
      .filter({ hasText: /Tuesday, day 2/ })
      .count());
    i++
  ) {
    const picker = page.getByRole('dialog', { name: /Who’s up for/ });
    if (await picker.isVisible()) {
      await picker.locator('li button:enabled').first().press('Enter');
      continue;
    }
    if (await card.isVisible()) {
      const before = await card.innerText();
      for (const k of ['1', '2', '3']) {
        await page.keyboard.press(k);
        if ((await card.isHidden()) || (await card.innerText()) !== before) break;
      }
      cards++;
      continue;
    }
    if (await page.getByRole('group', { name: 'Game board' }).isVisible()) {
      await tabTo(page, /^(Resign and leave|Leave puzzle|End practice|Return to)/);
      await page.keyboard.press('Enter');
      finishedGame = true;
      continue;
    }
    if (await page.getByRole('status').filter({ hasText: 'Saving your turn…' }).isVisible()) {
      await expect(page.getByText('Saving your turn…', { exact: true })).toBeHidden();
      continue;
    }
    if (await talk.isVisible()) {
      await tabTo(talk.page(), /^Leave(?:\s+1 min)?$/);
      await page.keyboard.press('Enter');
      await expect(talk).toBeHidden();
      continue;
    }
    // After leaving a table, choose how to spend the rest of the day from the keyboard.
    if (finishedGame) {
      await page.keyboard.press('a');
      await expect(act).toBeVisible();
      if (!(await box.evaluate((el) => el === document.activeElement))) await page.keyboard.press('ArrowUp');
      await expect(box).toBeFocused();
      if (!wentHome) {
        await page.keyboard.type('Your flat');
        await page.keyboard.press('Enter');
        await tabTo(page, /Walk to Your flat/i);
        await page.keyboard.press('Enter');
        await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
        wentHome = true;
      } else {
        await page.keyboard.type('Wait until something happens');
        await page.keyboard.press('ArrowDown');
        await expect(act.locator('.rows button.opt').first()).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(act).toBeHidden();
      }
      continue;
    }
    if (await act.isVisible()) {
      await box.focus();
      await page.keyboard.type('Practice chess solo');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      continue;
    }
    // Make sure no control holds focus that eats the key (a button would just be pressed by Enter, not by "1").
    await page.keyboard.press('1');
    await page.waitForTimeout(20);
  }
  await expect(
    page.locator('[data-testid="topbar-day"]:visible, [data-testid="topbar-day-mobile"]:visible').filter({ hasText: /Tuesday, day 2/ }),
  ).toHaveCount(1);
  await shot(page, 'm18-keyboard-day2');
  test.info().annotations.push({ type: 'cards answered by key', description: String(cards) });
  expect(errors).toEqual([]);
});
