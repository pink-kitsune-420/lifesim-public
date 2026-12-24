import { test, expect, openView, cancelLook } from './fixtures';

test('Clothing gestures are temporary and wardrobe changes share timeline history', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  await button('Clothing').click();
  await button('Grab').press('Enter');
  const grip = page.getByRole('group', { name: 'Fabric grip' });
  await grip.getByLabel('Gripping hand').selectOption('left');
  const slide = grip.getByRole('slider', { name: /Slide/ });
  await slide.press('End');
  await expect(slide).toHaveValue('100');
  await button('Release').press('Enter');
  await expect(grip).toBeHidden();
  await button('Grab').press('Enter');
  await page.keyboard.press('Escape');
  await expect(grip).toBeHidden();
  await button('Tug').press('Enter');
  await expect(button('Undo')).toBeDisabled();
  await button('Take off').click();
  await expect(button('Put on')).toBeVisible();
  await button('Undo').click();
  await expect(button('Take off')).toBeVisible();
  await button('Redo').click();
  await expect(button('Put on')).toBeVisible();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.locator('[data-section=timeline] input[type=file]').setInputFiles('examples/body-mods/wardrobe.timeline.json');
  await button('3 · Base layers').click();
  await expect(button('Put on')).toBeVisible();
  await button('4 · Ready').click();
  await expect(button('Take off')).toBeVisible();
});

test('Wizard and Look Studio persist layer changes through creation, cancellation and save', async ({ page }) => {
  test.slow();
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  async function selectShoes() {
    const expand = page.getByRole('button', { name: /Expand Preview/ });
    if (await expand.isVisible()) await expand.click();
    if ((await button('Clothing').getAttribute('aria-pressed')) !== 'true') await button('Clothing').click();
    await page.getByLabel('Clothing piece').selectOption('lifesim.look.shoeLayer');
    await expect(button('Tug')).toBeDisabled();
  }
  await page.getByTestId('title-customize-character').click();
  await button('2. Body, Face & Outfit').click();
  await selectShoes();
  await button('Take off').click();
  await button('4. Review & Start').click();
  await button('Start life').click();
  const hub = await openView(page, 'me');
  const edit = hub.getByRole('button', { name: 'Edit Body & Outfit' });
  await edit.click();
  await selectShoes();
  await button('Put on').click();
  await cancelLook(page);
  await edit.click();
  await selectShoes();
  await button('Put on').click();
  await button('Save Look').click();
  await edit.click();
  await selectShoes();
  await expect(button('Take off')).toBeVisible();
});
