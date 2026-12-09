import type { Page } from '@playwright/test';
import { fakeComfy, fresh, PNG } from './comfy';
import { expect, goTo, openView, test } from './fixtures';

// T-806: scene pictures from a (fake) ComfyUI in the world's art style, kept with the saves, and the picture menu.
const picture = (page: Page) => page.getByRole('img', { name: /^Picture of / });
const menu = async (page: Page, item: string | RegExp) => {
  await page.getByRole('button', { name: /^(Picture ⋯|Scene art & picture menu)$/ }).click();
  await page.getByRole('menuitem', { name: item }).click();
};

test('a picture of each place in the art bible style, kept with the saves; draw another, or use your own', async ({ page }) => {
  const comfy = await fakeComfy(page);
  await fresh(page);
  await page.getByRole('button', { name: 'Start a new life' }).click();

  // Drawn in the background: a painted stand-in first, then the picture (made smaller, as a JPEG).
  await expect(picture(page)).toHaveAttribute('src', /^data:image\/jpeg/);
  const first = comfy.jobs[0]!.graph;
  expect(first.ckpt!.inputs.ckpt_name).toBe('fake-xl.safetensors');
  expect(String(first.pos!.inputs.text)).toMatch(/modern European city.*a home in Riverside, Linden Street 12/);
  expect(String(first.neg!.inputs.text)).toMatch(/\bchild\b.*people in focus.*skyscrapers/);
  expect(first.sample!.inputs).toMatchObject({ steps: 8, cfg: 2, sampler_name: 'dpmpp_sde', scheduler: 'karras' });
  expect(first.size!.inputs).toMatchObject({ width: 896, height: 576 });
  await page.screenshot({ path: `test-results/screens/scene-picture-${test.info().project.name}.png` });

  // Draw another: a new seed for the same place; the previous one comes back without being drawn again.
  const shown = await picture(page).getAttribute('src');
  await menu(page, 'Draw another');
  await expect(picture(page)).not.toHaveAttribute('src', shown!);
  await expect(picture(page)).toHaveAttribute('src', /^data:image\/jpeg/);
  expect(comfy.jobs).toHaveLength(2);
  expect(comfy.jobs[1]!.graph.sample!.inputs.seed).not.toBe(first.sample!.inputs.seed);
  await menu(page, 'Previous picture');
  await expect(picture(page)).toHaveAttribute('src', shown!);
  expect(comfy.jobs).toHaveLength(2);

  // Your own picture, for every time of day, until you go back.
  await page.getByRole('button', { name: /^(Picture ⋯|Scene art & picture menu)$/ }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Use my own picture…' }).click();
  await (await chooser).setFiles({ name: 'my-flat.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('Your own picture')).toBeVisible();

  // Kept with the saves: after a reload nothing is drawn again.
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  await expect(page.getByText('Your own picture')).toBeVisible();
  await menu(page, 'Back to drawn pictures');
  await expect(picture(page)).toHaveAttribute('src', shown!);
  expect(comfy.jobs).toHaveLength(2);

  // The AI & Mods tab says where pictures come from and which art bible is used.
  await openView(page, 'ai');
  await page.locator('details.mods-fold > summary').click();
  await expect(page.getByText('Art bible: Linden City’s.')).toBeVisible();
  await expect(page.getByText(/From ComfyUI at http:\/\/127\.0\.0\.1:8188, with fake-xl\.safetensors\./)).toBeVisible();
});

test("copying a picture's style, and preparing every place in the background", async ({ page }) => {
  const comfy = await fakeComfy(page);
  await fresh(page);
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(picture(page)).toHaveAttribute('src', /^data:image\/jpeg/);

  await menu(page, 'Draw every place in this picture’s style');
  await goTo(page, 'Bean & Bloom');
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
  await expect(picture(page)).toHaveAttribute('src', /^data:image\/jpeg/);
  const styled = comfy.jobs.at(-1)!.graph;
  expect(String(styled.pos!.inputs.text)).toMatch(/a cafe in Old Town/);
  expect(styled.ipa!.inputs).toMatchObject({ weight: 0.6, weight_type: 'style transfer' });
  expect(styled.styleImage!.inputs.image).toBe('lifesim-style-ref.png');
  expect(comfy.uploads).toHaveLength(1);
  expect(comfy.uploads[0]).toMatch(/^multipart\/form-data; boundary=/);

  // Prepare: the other places get drawn in the background.
  const before = comfy.jobs.length;
  await menu(page, 'Prepare pictures of every place');
  await expect.poll(() => comfy.jobs.length).toBeGreaterThan(before + 5);
  await page.getByRole('button', { name: /^(Picture ⋯|Scene art & picture menu)$/ }).click();
  const stop = page.getByRole('menuitem', { name: /Stop preparing/ });
  if (await stop.isVisible()) await stop.click();
  else await page.keyboard.press('Escape');
  await page.screenshot({ path: `test-results/screens/scene-cafe-${test.info().project.name}.png` });
});
