import { expect, goTo, test } from './fixtures';
import type { Page } from '@playwright/test';

// T-703: with the Portraits mod on (placeholders, no server), people get pictures; off, they keep their initials.
async function fresh(page: Page, mods?: string[]) {
  await page.goto('/');
  await page.evaluate(async (mods) => {
    localStorage.clear();
    if (mods) {
      localStorage.setItem('lifesim.mods.v1', JSON.stringify(mods));
      localStorage.setItem('lifesim.settings.v1', JSON.stringify({ portraits: { source: 'placeholder' } }));
    }
    for (const db of ['lifesim', 'lifesim-portraits'])
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(db);
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      });
  }, mods);
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await goTo(page, 'Bean & Bloom');
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
}

test('portraits on: people in the scene get pictures', async ({ page }) => {
  const defaults = ['city', 'weather', 'transport', 'drama', 'health', 'style', 'bank', 'learning', 'aspirations', 'phone', 'ai', 'ai-dialogue'];
  await fresh(page, [...defaults, 'portraits']);
  await expect(page.locator('img.avatar').first()).toBeVisible();
  await page.screenshot({ path: `test-results/screens/portraits-${test.info().project.name}.png` });
});

test('portraits off: procedural SVG fallback avatars', async ({ page }) => {
  await fresh(page);
  await expect(page.locator('.face .avatar').first()).toBeVisible();
  if (process.env.LIFESIM_HOSTED) {
    await expect(page.locator('[data-character="mara"] img.avatar')).toHaveAttribute('src', /world-art\/[^/]+\.webp$/);
  } else {
    await expect(page.locator('img.avatar').first()).toHaveAttribute('src', /^data:image\/svg/);
  }
});
