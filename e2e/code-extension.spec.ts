import { expect, test, doOption } from './fixtures';
import { readFileSync } from 'node:fs';
const source = JSON.parse(readFileSync('examples/extensions/harbour-repair.json', 'utf8'));
test('a locally approved repair program resumes with the next operator and survives a removed program', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel('Mod pack file').setInputFiles('examples/extensions/harbour-repair.json');
  await expect(page.getByRole('alert')).toContainText('format');
  await page.getByText('Install a code extension', { exact: true }).click();
  await page.getByLabel('Extension file').setInputFiles('examples/extensions/harbour-repair.json');
  await expect(page.getByText(/Permissions requested/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Repair the harbour radio/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Install and enable this extension' }).click();
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await doOption(page, /^Repair the harbour radio$/);
  const dlg = page.locator('.dialog');
  await dlg.getByRole('button', { name: 'Turn your spindle' }).press('Enter');
  await expect(dlg).toContainText('Signal tester');
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 640, height: 360 });
  await expect(dlg).toContainText('Signal tester');
  for (let i = 0; i < 3; i++) await dlg.getByRole('button', { name: 'Turn your spindle' }).press('Enter');
  await dlg.getByRole('button', { name: 'Test the circuit' }).press('Enter');
  await expect(dlg).toContainText('radio crackles back to life');
  await dlg.getByRole('button', { name: 'Return to your day' }).click();
  await doOption(page, /^Repair the harbour radio$/);
  await page.reload();
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByRole('button', { name: 'Remove extension' }).click();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  await expect(dlg).toContainText('Extension unavailable');
  await dlg.getByRole('button', { name: 'Return to your day' }).click();
  await expect(dlg).toHaveCount(0);
});
test('broken and looping programs return safely to the café', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByText('Install a code extension', { exact: true }).click();
  for (const [name, program] of [
    ['Faulty set', [['add']]],
    ['Slow set', [['jump', 0]]],
  ] as const) {
    const d = { ...source, id: 'ext-' + name.split(' ')[0].toLowerCase(), name, program };
    await page
      .getByLabel('Extension file')
      .setInputFiles({ name: d.id + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) });
    await page.getByRole('button', { name: 'Install and enable this extension' }).click();
  }
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  for (const title of ['Faulty set', 'Slow set']) {
    await doOption(page, new RegExp('^' + title + '$'));
    await page.locator('.dialog').getByRole('button', { name: 'Turn your spindle' }).click();
    await expect(page.locator('.dialog')).toHaveCount(0);
    await expect(page.locator('.story')).toContainText(title + ' stopped.');
    await expect(page.locator('.place-name')).toHaveText('Bean & Bloom');
  }
});
