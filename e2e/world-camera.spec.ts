import { expect, test, watchErrors } from './fixtures';

test('the 2D camera turns, tilts and looks around without moving you', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  const stage = page.getByTestId('world-stage-top-down');
  await stage.getByRole('button', { name: 'Go outside', exact: true }).click();
  await expect(page.getByTestId('world-door-prompt')).toContainText('Go back inside');

  await stage.getByTestId('world-2d-controls-toggle').click();
  const camera = stage.getByRole('group', { name: 'Camera' });
  await camera.getByRole('button', { name: 'Turn right' }).click();
  await expect(stage).toHaveAttribute('data-heading', '45');
  await camera.getByRole('button', { name: 'Turn right' }).click();
  await expect(stage).toHaveAttribute('data-heading', '90');
  await camera.getByRole('button', { name: /Face north/ }).click();
  await expect(stage).toHaveAttribute('data-heading', '0');
  await camera.getByRole('slider', { name: 'Tilt' }).fill('0.3');
  await page.keyboard.press('Escape');

  // Dragging looks around; you stay at the door.
  const box = (await stage.locator('canvas.topdown-canvas').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 120, y - 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  await expect(page.getByTestId('world-door-prompt')).toContainText('Go back inside');

  // The right button looks round to any angle.
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + 100, y, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  const heading = Number(await stage.getAttribute('data-heading'));
  expect(heading).toBeGreaterThan(15);
  expect(heading).toBeLessThan(100);
  await expect(page.getByTestId('world-door-prompt')).toContainText('Go back inside');

  // Indoors, rooms are seen from the front again.
  await page.getByTestId('world-door-prompt').getByRole('button').click();
  await expect(stage).toHaveAttribute('data-heading', '0');
  expect(errors).toEqual([]);
});
