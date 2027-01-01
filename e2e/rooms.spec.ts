import { expect, startLife, test, watchErrors } from './fixtures';

// A room somebody arranges: on the floor plan and in the world itself, called off, saved, and still like that after a reload.
test('a room is arranged on the plan and in the world, and stays that way', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const phone = (page.viewportSize()?.width ?? 1280) < 700;
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/rooms-${name}-${test.info().project.name}.png` });
  await page.addInitScript(() => {
    if (!localStorage.getItem('lifesim.worldViewMode.v1')) localStorage.setItem('lifesim.worldViewMode.v1', 'top-down');
  });
  await page.goto('/');
  await startLife(page);

  const hud = page.getByTestId('arrange-hud');
  const plan = page.getByTestId('room-plan');
  const sofa = plan.getByRole('button', { name: 'Sofa', exact: true }).first();
  const left = plan.getByLabel('From the left');
  const back = plan.getByLabel('From the back');
  const turned = plan.getByLabel('Turned');
  const arrange = async () => {
    await page.getByRole('button', { name: 'Your flat' }).first().click();
    await page.getByTestId('place-arrange').click();
    await expect(hud).toBeVisible();
  };
  const openPlan = () => hud.getByRole('button', { name: 'Floor plan' }).click();
  const where = async () => [await left.inputValue(), await back.inputValue(), await turned.inputValue()].map(Number);

  await expect(page.getByRole('button', { name: 'Your flat' }).first()).toBeVisible({ timeout: 30_000 });
  await arrange();
  await openPlan();
  await sofa.click();
  const before = await where();

  // Called off: nothing of it is left.
  await hud.getByRole('button', { name: 'Turn', exact: false }).filter({ hasText: /^Turn/ }).click();
  expect((await where())[2]).not.toBe(before[2]);
  await hud.getByRole('button', { name: 'Cancel' }).click();
  await expect(hud).toHaveCount(0);
  await arrange();
  await openPlan();
  await sofa.click();
  expect(await where()).toEqual(before);

  // Dragged on the plan, set to an exact angle, undone and done again.
  const box = (await sofa.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 + 50, { steps: 6 });
  await page.mouse.up();
  expect((await where())[1]).toBeGreaterThan(before[1]! + 50);
  await turned.fill('315');
  await turned.press('Enter');
  const after = await where();
  expect(after[2]).toBe(315);
  await hud.getByRole('button', { name: 'Undo' }).click();
  expect((await where())[2]).toBe(before[2]);
  await hud.getByRole('button', { name: 'Redo' }).click();
  expect(await where()).toEqual(after);
  await shot('plan');

  // And by hand in the world: whatever is under the middle of the sofa there comes along.
  if (!phone) {
    await openPlan();
    const canvas = page.locator('canvas.topdown-canvas');
    const c = (await canvas.boundingBox())!;
    await page.keyboard.press('Escape');
    // The dining table stands to the right of where they begin.
    const [x, y] = [c.x + c.width * 0.645, c.y + c.height * 0.55];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 20, y + 90, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByTestId('arrange-chosen')).toContainText('Dining table');
    await shot('dragged');
    await openPlan();
    const here = await where();
    await hud.getByRole('button', { name: 'Undo' }).click();
    const was = await where();
    expect(here[1]! - was[1]!, 'it came along with the pointer').toBeGreaterThan(30);
  }
  await hud.getByRole('button', { name: /^Done/ }).click();
  await expect(hud).toHaveCount(0);
  await shot('done');

  await page.waitForTimeout(1500);
  await page.reload();
  await page
    .getByRole('button', { name: /^Continue/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Your flat' }).first()).toBeVisible({ timeout: 30_000 });
  await arrange();
  await openPlan();
  await sofa.click();
  expect(await where()).toEqual(after);
  // Somebody who would rather have the usual room back.
  await hud.getByRole('button', { name: 'Start over' }).click();
  await hud.getByRole('button', { name: 'Yes, start over' }).click();
  await expect(hud).toHaveCount(0);
  await arrange();
  await openPlan();
  await sofa.click();
  expect(await where()).toEqual(before);
  expect(errors).toEqual([]);
});

// A whole room at once: one's own kept in My Library, a ready one put in its place, and one from a file.
test('a room is kept, and another one set up in its place', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/rooms-${name}-${test.info().project.name}.png` });
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto('/');
  await startLife(page);
  await expect(page.getByRole('button', { name: 'Your flat' }).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Your flat' }).first().click();
  await page.getByTestId('place-arrange').click();
  const hud = page.getByTestId('arrange-hud');
  const rooms = page.getByTestId('arrange-rooms');
  await hud.getByRole('button', { name: 'Rooms', exact: true }).click();
  await rooms.getByLabel('Name for this room').fill('My first flat');
  await rooms.getByRole('button', { name: 'Save this room' }).click();
  await expect(rooms.getByRole('status')).toHaveText('My first flat is in My Library.');
  await expect(rooms.getByRole('button', { name: /^My first flat/ })).toBeVisible();
  await shot('choose');

  const down = page.waitForEvent('download');
  await rooms.getByRole('button', { name: 'Download My first flat' }).click();
  const file = await down;
  expect(file.suggestedFilename()).toBe('my-first-flat.lifesim-room.json');
  const path = await file.path();

  await rooms.getByRole('button', { name: /^Quiet bedroom/ }).click();
  await expect(hud).toContainText('Quiet bedroom is set up.');
  const bill = page.getByTestId('arrange-bill');
  await expect(bill).toContainText('Together');
  await shot('template');
  await bill.getByRole('button', { name: 'Leave these out' }).click();
  await expect(bill).toHaveCount(0);

  // The file brings the first room back, for nothing.
  await rooms.getByRole('button', { name: 'Remove My first flat from My Library' }).click();
  await expect(rooms.getByRole('button', { name: /^My first flat/ })).toHaveCount(0);
  await page.getByTestId('room-file').setInputFiles({
    name: 'my-first-flat.lifesim-room.json',
    mimeType: 'application/json',
    buffer: (await import('node:fs')).readFileSync(path),
  });
  await expect(rooms.getByRole('status')).toContainText('Imported room: My first flat');
  await rooms.getByRole('button', { name: /^My first flat/ }).click();
  await expect(bill).toHaveCount(0);
  await hud.getByRole('button', { name: /^Done/ }).click();
  await expect(hud).toHaveCount(0);
  expect(errors).toEqual([]);
});
