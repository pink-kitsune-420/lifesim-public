import { readFileSync } from 'node:fs';
import { expect, openAct, test } from './fixtures';

// T-801: import a data-only JSON pack in the browser; a new game has its café and people. No build step.
test('importing a mod pack adds a tea room to the next new game', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  // A broken pack first: the problems are listed, nothing is added.
  await page.getByLabel('Mod pack file').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'lifesim-pack', id: 'Bad Id', name: 'x', version: '1' })),
  });
  await expect(page.getByRole('alert')).toContainText('id: must be lowercase');
  await expect(page.getByRole('alert')).toContainText('version: must look like 0.1.0');
  // The example pack.
  await page.getByLabel('Mod pack file').setInputFiles({
    name: 'tea-room.json',
    mimeType: 'application/json',
    buffer: readFileSync('examples/packs/tea-room.json'),
  });
  await expect(page.getByRole('status')).toContainText('Imported tea-room.json');
  await expect(page.getByText('The Copper Kettle Tea Room')).toBeVisible();
  await page.screenshot({ path: `test-results/screens/packs-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  const act = await openAct(page);
  await act.getByRole('searchbox', { name: 'What do you do?' }).fill('Copper Kettle');
  await expect(act.getByRole('button', { name: /The Copper Kettle/ }).first()).toBeVisible();
  await act.getByRole('searchbox').fill('Bean & Bloom');
  await act.locator('.rows .opt:enabled').first().click();
  await expect(page.locator('.place-name')).toHaveText('Bean & Bloom');
  const atCafe = await openAct(page);
  await atCafe.getByRole('searchbox').fill('dance');
  await atCafe
    .getByRole('button', { name: /Ask .* to dance/i })
    .first()
    .click();
  const danceStage = page.getByRole('dialog', { name: 'Interactive activity stage' });
  await danceStage.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
  if (await danceStage.isVisible()) {
    await danceStage.getByRole('button', { name: 'Auto-Complete', exact: true }).click();
    await expect(danceStage).toHaveCount(0);
  }
  await expect(page.locator('.story')).toContainText('share a slow dance.');
  // It survives a reload (the pack is kept in the browser).
  await page.reload();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await expect(page.getByText('Imported pack.')).toBeVisible();
});
