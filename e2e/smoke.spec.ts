import { closeView, doOption, expect, openView, person, test } from './fixtures';
import type { Page } from '@playwright/test';

// Start a game, travel, order, talk, save, reload, continue. Fails on any console error.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, fullPage: true });

// B-013: a new game from the title screen gets a random seed. Pin it (to 28: Mara comes over during the first
// coffee and introduces herself) so the spec covers that path every run, not one run in ten.
const SEED_28 = (28 + 0.5) / 2 ** 32;
for (const pinned of [false, true])
  test(pinned ? 'a first morning in Linden City, when Mara comes over first (B-013)' : 'a first morning in Linden City', async ({ page }) => {
    if (pinned) await page.addInitScript((r) => (Math.random = () => r), SEED_28);
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/');
    await page.evaluate(async () => {
      localStorage.clear();
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('lifesim');
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      });
    });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
    await shot(page, '01-title');

    await page.getByRole('button', { name: 'Quick edit' }).click();
    await page.getByLabel('Name').fill('Robin');
    await page.getByRole('button', { name: 'Start a new life' }).click();
    await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
    await shot(page, '02-home');
    // Your stats are on the pause screen (M14).
    const pause = await openView(page, 'me');
    await expect(pause.getByRole('region', { name: 'You', exact: true })).toContainText('Robin');
    await openView(page, 'jobs');
    await expect(pause.getByText('No job.')).toBeVisible();
    await shot(page, '02-you');
    await closeView(page);

    // Travel: walk to the café.
    await doOption(page, /^Walk to Bean & Bloom/);
    await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();

    // Order a coffee.
    await doOption(page, /Order coffee/);
    // Let follow-ups finish (someone may come over: T-902), then leave any conversation they opened (B-013).
    await page.waitForFunction(() => {
      const g = (globalThis as unknown as { lifesim: { session: { game: { pending: unknown; options(): { auto?: boolean; enabled: boolean }[] } } } })
        .lifesim.session.game;
      return !g.pending && !g.options().some((o) => o.auto && o.enabled);
    });
    const came = page.getByRole('dialog', { name: /^Talking with/ });
    if (pinned) await expect(came).toBeVisible();
    if (await came.count()) {
      await came.getByRole('button', { name: 'Leave' }).click();
      await expect(came).toHaveCount(0);
    }
    const meStats = await openView(page, 'me');
    await expect(meStats.getByText('Caffeinated')).toBeVisible();
    await closeView(page);

    // Talk: pick the barista and introduce yourself, unless she came over first and did it herself (T-902, B-013).
    const faces = page.getByRole('region', { name: 'People here' });
    const stranger = faces.getByRole('group', { name: /barista with paint/i });
    const mara = faces.getByRole('group', { name: /^Mara Kovač/ });
    await expect(stranger.or(mara).first()).toBeVisible();
    if (await stranger.count()) {
      const pop = await person(page, /barista with paint/i);
      await pop.getByRole('button', { name: /^Introduce yourself/ }).click();
      const stage = page.getByRole('dialog', { name: 'Interactive activity stage' });
      await stage.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
      if (await stage.isVisible()) {
        await stage.getByRole('button', { name: 'Auto-Complete', exact: true }).click();
        await expect(stage).toHaveCount(0);
      }
      await page.waitForFunction(() => !(globalThis as any).lifesim.session.game.pending);
      if (await came.count()) {
        await came.getByRole('button', { name: 'Leave' }).click();
        await expect(came).toHaveCount(0);
      }
    }
    const pop = await person(page, /^Mara Kovač/);
    await pop.getByRole('button', { name: /^Make small talk/ }).click();
    await shot(page, '03-cafe');

    await openView(page, 'people');
    await expect(page.getByRole('heading', { name: /^Mara Kovač \d+/ })).toBeVisible();
    // How things stand (T-305), from the records.
    const maraContact = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /^Mara Kovač \d+/ }) });
    await expect(maraContact.getByText(/You have talked (once|twice|\d+ times)\..*Last talked just now\./)).toBeVisible();
    await shot(page, '04-people');

    await openView(page, 'journal');
    await shot(page, '05-journal');

    const settings = await openView(page, 'settings');
    await expect(settings.getByRole('heading', { name: 'General & Display' })).toBeVisible();
    const aiMods = await openView(page, 'ai');
    await aiMods.locator('details.mods-fold > summary').click();
    await expect(aiMods.getByLabel('Climate')).toBeVisible();
    await shot(page, '06-game');

    // Saved automatically: reload, continue, and we're still at the café with Mara known.
    await page.reload();
    await page.getByRole('button', { name: 'Continue your life' }).click();
    // Where things stand, above the scene.
    await expect(page.getByRole('region', { name: 'Previously' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
    await openView(page, 'people');
    await expect(page.getByRole('heading', { name: /^Mara Kovač \d+/ })).toBeVisible();

    expect(errors).toEqual([]);
  });
