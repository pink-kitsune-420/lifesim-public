import { expect, test, doOption } from './fixtures';
test('pause the harbour arrival, play its bell, skip to shore and replay with pictures off', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/harbour-arrival.json');
  await expect(page.getByText(/Imported harbour-arrival/)).toBeVisible();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await doOption(page, /^Harbour Arrival$/);
  const dlg = page.locator('.dialog');
  await dlg.getByRole('button', { name: 'Pause presentation' }).click();
  await dlg.getByRole('button', { name: 'Sound off' }).click();
  await expect(dlg.locator('audio')).toHaveAttribute('src', /^data:audio\/wav/);
  await page.waitForTimeout(5200);
  await expect(dlg).toContainText('A sail slips past');
  await dlg.getByRole('button', { name: 'Sound on' }).click();
  await dlg.getByRole('button', { name: 'Resume presentation' }).click();
  await expect(dlg).toContainText('Someone on the quay', { timeout: 8000 });
  await dlg.getByRole('button', { name: 'Skip presentation' }).click();
  await expect(dlg).toContainText('Your shoes touch the quay');
  await dlg.getByRole('button', { name: 'Return to your day' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await doOption(page, /^Harbour Arrival$/);
  await expect(dlg.getByRole('button', { name: 'Resume presentation' })).toBeVisible();
  await dlg.getByRole('button', { name: 'Hide pictures' }).click();
  await expect(dlg.locator('img')).toHaveCount(0);
  await expect(dlg.locator('audio')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Skip presentation' }).click();
  await expect(dlg).toContainText('Your shoes touch the quay');
});
test('the postcard stops at its choice and the puzzle controls its ending after reload', async ({ page, fake }, info) => {
  fake.down = true;
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/postcard.json');
  await expect(page.getByText(/Imported postcard/)).toBeVisible();
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await doOption(page, /^The Café Postcard$/);
  const dlg = page.locator('.dialog');
  await dlg.getByRole('button', { name: 'Skip presentation' }).click();
  await expect(dlg.getByRole('button', { name: 'Inspect the harbour stamp (on picture)' })).toBeVisible();
  await dlg.getByRole('button', { name: 'Hide pictures' }).click();
  const state = await page.evaluate(() => (window as any).lifesim.session.game.world.flags.story.step);
  expect(state).toBe('postcard');
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 640, height: 360 });
  await expect(dlg.locator('img')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Inspect the harbour stamp', exact: true }).press('Enter');
  await dlg.getByRole('button', { name: 'Play the postcard puzzle' }).press('Enter');
  await dlg.getByRole('button', { name: 'a3 · Empty' }).press('Enter');
  await expect(dlg.getByText('Match saved', { exact: true })).toBeVisible();
  await dlg.getByRole('button', { name: 'a2 · Empty' }).press('Enter');
  await dlg.getByRole('button', { name: 'Return to your day' }).press('Enter');
  await dlg.getByRole('button', { name: 'Read the postcard' }).press('Enter');
  await expect(dlg).toContainText('WEST PIER');
  await dlg.getByRole('button', { name: 'Return to your day' }).press('Enter');
  await doOption(page, /^The Café Postcard$/);
  await dlg.getByRole('button', { name: 'Skip presentation' }).click();
  await dlg.getByRole('button', { name: 'Show pictures' }).click();
  await dlg.getByRole('button', { name: 'Inspect the harbour stamp (on picture)' }).click();
  await dlg.getByRole('button', { name: 'Play the postcard puzzle' }).click();
  await dlg.getByRole('button', { name: 'Leave puzzle' }).click();
  await dlg.getByRole('button', { name: 'Read the postcard' }).click();
  await expect(dlg).toContainText('sender keeps their secret');
  await dlg.getByRole('button', { name: 'Return to your day' }).click();
  expect(
    await page.evaluate(
      () =>
        (window as any).lifesim.session.game.log.filter((e: any) => e.type === 'flag.set' && e.data.key === 'scene.reward.postcard.mystery').length,
    ),
  ).toBe(1);
});
