import { closeView, doOption, expect, goTo, openAct, openView, person, test } from './fixtures';
import type { Page } from '@playwright/test';

// M14's walkthrough: a whole first day played only through the new screen, from the title to the next morning. Now,
// Act (Go, Do, People, search), a face, a need chip, the pause screen (notes, Goals, Jobs, Money), a pin and sleep.
// A fixed seed (B-013), so the day goes the same way every run; fails on any console error or runtime problem.
const SEED = (5 + 0.5) / 2 ** 32;
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/m14-day-${name}-${test.info().project.name}.png`, animations: 'disabled' });
type G = { world: { time: number }; pending: unknown; runtimeProblems: unknown[]; options(): { auto?: boolean; enabled: boolean }[] };
const game = (page: Page) =>
  page.evaluate(() => {
    const g = (globalThis as unknown as { lifesim: { session: { game: G } } }).lifesim.session.game;
    return { time: g.world.time, problems: g.runtimeProblems.length };
  });

/** Let follow-ups finish; leave a conversation someone started; answer a scene card with its first choice that works. */
async function settle(page: Page) {
  for (let i = 0; i < 6; i++) {
    await page.waitForFunction(() => {
      const g = (globalThis as unknown as { lifesim: { session: { game: G } } }).lifesim.session.game;
      return !g.pending && !g.options().some((o) => o.auto && o.enabled);
    });
    const cutscene = page.getByRole('dialog', { name: 'Cutscene Player' });
    if (await cutscene.isVisible()) {
      await cutscene.press('Escape');
      await expect(cutscene).toHaveCount(0);
      continue;
    }
    const stage = page.getByRole('dialog', { name: 'Interactive activity stage' });
    if (await stage.isVisible()) {
      await stage.getByRole('button', { name: 'Auto-Complete', exact: true }).click();
      await expect(stage).toHaveCount(0);
      continue;
    }
    const talk = page.getByRole('dialog', { name: /^Talking with/ });
    if (await talk.count()) {
      await talk.getByRole('button', { name: 'Leave' }).click();
      continue;
    }
    const card = page.locator('.dialog.card');
    if (await card.count()) {
      await card.getByRole('button').and(page.locator(':enabled')).first().click();
      continue;
    }
    return;
  }
}

test('a first day, title to the next morning, through the new screen only (M14)', async ({ page, fake }) => {
  fake.down = true;
  await page.addInitScript((r) => (Math.random = () => r), SEED);
  const errors: string[] = [];
  page.on('console', (m) => {
    // The model server is down on purpose (AI off): its refused connections are expected.
    if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Quick edit' }).click();
  await page.getByLabel('Name').fill('Robin');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await shot(page, '1-morning');

  // Morning: what matters is under Now.
  const now = page.getByRole('list', { name: 'Now' });
  await expect(now.getByRole('button').first()).toBeVisible();
  await doOption(page, /^Take a shower/);
  await settle(page);
  await doOption(page, /^Eat /);
  await settle(page);

  // Goals and Work in Me hub.
  const pause = await openView(page, 'goals');
  await pause.getByRole('button', { name: /^Get a promotion/ }).click();
  await expect(pause.getByText(/Get a promotion/).first()).toBeVisible();
  await openView(page, 'jobs');
  await expect(pause.getByText('Work you could get')).toBeVisible();
  await expect(pause.getByText(/Barista · Bean & Bloom/)).toBeVisible();
  await closeView(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Pin home before leaving it.
  const act = await openAct(page);
  await act.getByRole('searchbox', { name: 'What do you do?' }).fill('sleep');
  await act.getByRole('button', { name: /^Pin Sleep until rested/ }).click();
  await page.keyboard.press('Escape');

  // Out: Act › Go to the café; a face; apply for the job there by searching.
  await goTo(page, 'Bean & Bloom');
  await settle(page);
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
  const barista = page.getByRole('region', { name: 'People here' }).getByRole('group', { name: /barista with paint|^Mara Kovač/ });
  if (await barista.count()) {
    const pop = await person(page, /barista with paint|^Mara Kovač/);
    const hello = pop.getByRole('button', { name: /^(Introduce yourself|Make small talk)/ });
    await hello.first().click();
    await settle(page);
  }
  await shot(page, '2-cafe');
  const search = await openAct(page);
  await search.getByRole('searchbox', { name: 'What do you do?' }).fill('apply for a job');
  await search.getByRole('button', { name: /^Apply: Barista/ }).click();
  await settle(page);

  // The afternoon: wait it out at home until tired, answering whatever comes up.
  await goTo(page, 'Your flat');
  await settle(page);
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  const pin = page.getByRole('navigation', { name: 'What you do' }).getByRole('button', { name: /Sleep until rested/ });
  for (let i = 0; i < 60 && (await game(page)).time % 1440 < 21 * 60; i++) {
    const hungry = await page
      .getByRole('banner')
      .getByRole('button', { name: /^Food: / })
      .count();
    if (hungry) await doOption(page, /^Eat /);
    else await doOption(page, /^Wait (a while|until something happens)/);
    await settle(page);
  }
  await shot(page, '3-evening');
  expect((await game(page)).time % 1440).toBeGreaterThanOrEqual(21 * 60);
  // To bed with the pin; morning of day 2.
  await pin.click();
  await settle(page);
  await expect(page.getByRole('banner')).toContainText(/Tuesday, day 2/);
  await shot(page, '4-next-morning');
  const end = await game(page);
  expect(end.problems).toBe(0);
  expect(errors).toEqual([]);
});
