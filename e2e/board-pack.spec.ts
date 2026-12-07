import { readFileSync } from 'node:fs';
import { expect, test, goTo } from './fixtures';

async function openLibrary(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  // A weekday library-hours fixture; venue, residents, game launch and moves use the live world.
  await page.evaluate(() => {
    const s = (window as any).lifesim.session;
    s.game.advance(600 - s.game.world.time);
    s.version++;
  });
  await goTo(page, 'Old Town Library');
  await chooseGame(page);
}
async function chooseGame(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'All actions…', exact: true }).click();
  await page.locator('.pop').getByRole('button', { name: 'Games', exact: true }).click();
  await page
    .locator('.pop')
    .getByRole('button', { name: /^Library Lines…/ })
    .click();
  await page
    .getByRole('dialog', { name: /with whom/ })
    .locator('li button:enabled')
    .first()
    .click();
}
test('an author installs Library Lines, previews and exports two in a row, and recovers a disabled match', async ({ page, browser, fake }) => {
  fake.down = true;
  await page.goto('/');
  await page.getByRole('button', { name: /^Mods \(/ }).click();
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/library-lines.json');
  await expect(page.getByRole('status')).toContainText('Imported library-lines.json');
  await page.getByRole('button', { name: 'Edit, preview or export pack' }).click();
  await page.getByRole('button', { name: 'Preview two local seats' }).click();
  for (const square of ['a3', 'a2', 'b3', 'b2', 'c3']) await page.getByRole('button', { name: square + ' · Empty', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Game board' }).locator('..')).toContainText('You finish the line');
  const field = page.getByLabel('Pack JSON');
  const data = JSON.parse(await field.inputValue());
  data.boards[0].run = 2;
  data.boards[0].version = '1.1.0';
  data.version = '1.1.0';
  await field.fill(JSON.stringify(data, null, 2));
  await page.getByRole('button', { name: 'Install edited pack' }).click();
  await expect(page.getByText('Installed the edited pack.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export pack' }).click();
  const file = await (await download).path();
  const changed = JSON.parse(readFileSync(file!, 'utf8'));
  expect(changed.boards[0].run).toBe(2);
  await test.info().attach('short-lines.json', { body: Buffer.from(JSON.stringify(changed, null, 2)), contentType: 'application/json' });
  // Reinstall the original three-in-a-row file and finish against a library resident.
  await page.getByLabel('Mod pack file').setInputFiles('examples/packs/library-lines.json');
  await openLibrary(page);
  for (const cell of ['a3', 'a2', 'a1']) await page.getByRole('button', { name: cell + ' · Empty', exact: true }).click();
  await expect(page.locator('.dialog')).toContainText('You finish the line');
  const second = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const guest = await second.newPage();
    await guest.goto('/');
    await guest.getByRole('button', { name: /^Mods \(/ }).click();
    await guest
      .getByLabel('Mod pack file')
      .setInputFiles({ name: 'short-lines.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(changed)) });
    await openLibrary(guest);
    const table = guest.getByRole('group', { name: 'Game board' });
    await table.getByRole('button', { name: 'a3 · Empty' }).click();
    await table.getByRole('button', { name: 'a2 · Empty' }).click();
    await expect(guest.locator('.dialog')).toContainText('You finish the line');
    await guest.getByRole('button', { name: 'Return to your day' }).click();
    await chooseGame(guest);
    const board = guest.getByRole('group', { name: 'Game board' });
    await board.getByRole('button', { name: 'a3 · Empty' }).click();
    await expect(guest.getByText('Match saved', { exact: true })).toBeVisible();
    const save = await guest.evaluate(() => (window as any).lifesim.session.game.save());
    await test.info().attach('library-lines.fixture.json', { body: Buffer.from(JSON.stringify(save)), contentType: 'application/json' });
    await guest.reload();
    await guest.getByRole('button', { name: /^Mods \(/ }).click();
    await guest.getByRole('checkbox', { name: /Library Lines/ }).uncheck();
    await guest.getByRole('button', { name: /^Resume Library Lines/i }).click();
    await expect(guest.locator('.dialog')).toContainText('Game unavailable');
    await guest.getByRole('button', { name: 'Return to your day' }).click();
    await expect(guest.locator('.place-name')).toHaveText('Old Town Library');
    await expect(guest.locator('.dialog')).toHaveCount(0);
  } finally {
    await second.close();
  }
});
