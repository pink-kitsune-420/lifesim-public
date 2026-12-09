import { expect, goTo, test } from './fixtures';

// T-701: pick a world, its scenario and world options on the title screen; the options shape the new game.
test('the world picker: Linden City on hard starts with half the money', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'What world would you like to live in?' })).toBeVisible();
  const world = page.getByRole('radiogroup', { name: 'World' });
  await expect(world.getByRole('radio', { name: /Linden City/ })).toBeChecked();
  await page.getByRole('button', { name: 'Quick edit' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Scenario' }).getByRole('radio')).not.toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'World options' })).toBeVisible();
  await page.getByLabel('Difficulty').selectOption('hard');
  await expect(page.getByRole('checkbox', { name: /Life events/ })).toBeChecked();
  await page.getByRole('checkbox', { name: /Romance/ }).uncheck();
  await page.screenshot({ path: `test-results/screens/world-picker-${test.info().project.name}.png`, fullPage: true });
  await page.getByLabel('Name').fill('Robin');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await expect(page.getByText('€320.00').first()).toBeVisible();
});

test('the world picker: a life in Harrow Bay instead', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await page.getByRole('button', { name: 'Quick edit' }).click();
  const world = page.getByRole('radiogroup', { name: 'World' });
  await expect(world.getByRole('radio', { name: /Harrow Bay/ })).toBeVisible();
  await world.getByRole('radio', { name: /Harrow Bay/ }).check();
  await expect(page.getByRole('heading', { level: 1, name: 'Harrow Bay' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Scenario' }).getByRole('radio', { name: /A cottage by the harbour/ })).toBeChecked();
  await expect(page.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: /Harbour born/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/town-title-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your cottage' })).toBeVisible();
  await expect(page.getByText(/Your first morning in Harrow Bay/)).toBeVisible();
  await goTo(page, "Pryce's Stores");
  await expect(page.getByRole('heading', { name: "Pryce's Stores" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/town-play-${test.info().project.name}.png` });
});
