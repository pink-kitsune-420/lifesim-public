import { expect, test } from './fixtures';

test('compact scene and quick start on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start with defaults' });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.click();
  await expect(page.locator('.dock .now button')).toHaveCount(1);
  expect((await page.locator('.story').boundingBox())!.height).toBeGreaterThanOrEqual(180);
  await page.locator('.dock .act').click();
  await expect(page.getByRole('button', { name: 'Go somewhere' })).toBeInViewport({ ratio: 1 });
});

test('travel restores its parent row and settings follows browser history', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await page.locator('button.act').click();
  const sheet = page.locator('.pop');
  for (const name of [/^Go/, /^Old Town/]) await sheet.locator('.branch').filter({ hasText: name }).click();
  const alternate = sheet.locator('.branch').filter({ hasText: 'Other ways to get there' });
  await alternate.scrollIntoViewIfNeeded();
  const parentTop = await sheet.locator('.panel-body').evaluate((e) => e.scrollTop);
  expect(parentTop).toBeGreaterThan(0);
  await alternate.click();
  const back = sheet.getByRole('button', { name: 'Back', exact: true });
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(sheet.locator('.rows button.opt').first()).toBeInViewport({ ratio: 1 });
  await back.click();
  await expect(alternate).toBeInViewport({ ratio: 0.98 });
  expect(await sheet.locator('.panel-body').evaluate((e) => e.scrollTop)).toBeCloseTo(parentTop, 0);
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('button.pause').click();
  await page.locator('.mobile-tabs [data-section="director"]').click();
  await page.locator('.screen').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(page.locator('.pause .head .back')).toBeInViewport({ ratio: 1 });
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'General & Display' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: /paused$/ })).toHaveCount(0);
  await expect(page.locator('.place-name')).toHaveText('Your flat');
});

test('a resident can be selected above the landscape dock without advancing time', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await page.locator('button.act').click();
  await page.getByRole('searchbox').fill('Bean & Bloom');
  await page.locator('.rows .opt:enabled').first().click();
  await expect(page.locator('.place-name')).toHaveText('Bean & Bloom');
  const time = await page.locator('.clock').innerText();
  await page.getByRole('button', { name: /^Inspect .*barista with paint/i }).click();
  await expect(page.locator('.pop h2')).toContainText(/barista/i);
  await expect(page.locator('.clock')).toHaveText(time);
});
