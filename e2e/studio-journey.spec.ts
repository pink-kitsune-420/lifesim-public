import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, garmentMoves, roomsOfPlace, placeFurnitureInRoom, currentRoomOf } from '@lifesim/bundled';
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

async function openRoom(page: Page, extended = false) {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.give(g.player.id, 'wool-coat', 2);
  const move = garmentMoves(g).find((m) => m.move.mode === 'place' && m.move.serial === 1 && m.move.surface === 'console')!;
  expect(g.perform(move.key).ok).toBe(true);
  if (extended) {
    const place = g.place(g.player.location);
    const rooms = roomsOfPlace(place);
    place.rooms = [
      ...rooms.map((r) => (r.id === 'bathroom' ? { ...r, tags: [...(r.tags ?? []), 'garment-door-closed'] } : r)),
      { ...rooms[0]!, id: 'reading', name: 'Reading Room' },
      { ...rooms[1]!, id: 'pantry', name: 'Pantry' },
    ];
    const kitchen = garmentMoves(g).find((m) => m.move.serial === 1 && m.move.destination === 'kitchen' && m.move.surface === 'counter')!;
    expect(g.perform(kitchen.key).ok).toBe(true);
  } else {
    g.give(g.player.id, 'study-desk', 1);
    expect(placeFurnitureInRoom(g, g.player.id, g.player.homeId!, 'study-desk', currentRoomOf(g)!.id).ok).toBe(true);
  }
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'coat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(g.save())) });
  await page.getByRole('button', { name: /^Room garments/ }).press('Enter');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('3D room').press('Enter');
  return button;
}

test('Preview a doorway transfer, cancel, then confirm with the original copy selected', async ({ page }) => {
  test.slow();
  const button = await openRoom(page);
  const viewer = page.locator('dialog[aria-labelledby=handoffTitle]');
  const item = page.getByLabel('Individual garment', { exact: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const cancel of [true, false]) {
    await button('Pick up in 3D').press('Enter');
    await viewer.getByLabel('Destination').selectOption({ label: cancel ? 'Bathroom · Floor' : 'Bedroom · Dresser' });
    await expect(viewer.getByRole('img', { name: cancel ? /Route to Bathroom/ : /Route to Bedroom/ })).toBeVisible();
    await button('Walk there').press('Enter');
    await button('Set down').press('Enter');
    await expect(button('Confirm move')).toBeVisible({ timeout: 30000 });
    if (cancel) {
      await page.keyboard.press('Escape');
      await expect(button('Select Console table · 1 placed')).toHaveAttribute('aria-pressed', 'true');
    } else {
      await button('Confirm move').press('Enter');
      await expect(button('Select Dresser · 1 placed')).toHaveAttribute('aria-pressed', 'true');
      await expect(item).toBeFocused();
    }
    await expect(item).toHaveValue('1');
  }
  await page.getByText('Move without animation').click();
  await button('Move to Living Room · Console table').click();
  await expect(button('Select Console table · 1 placed')).toHaveAttribute('aria-pressed', 'true');
  await expect(item).toHaveValue('1');
});

test('Explain a closed passage and take an alternate route through the reading room', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const button = await openRoom(page, true);
  const viewer = page.locator('dialog[aria-labelledby=handoffTitle]');
  await button('Pick up in 3D').press('Enter');
  const select = viewer.getByLabel('Destination');
  await select.selectOption({ label: 'Bathroom · Floor · Unavailable' });
  await expect(viewer.getByRole('status')).toContainText('No open doorway');
  await expect(button('Walk there')).toBeDisabled();
  await expect(viewer.getByRole('img', { name: /Route to/ })).toHaveCount(0);
  await select.selectOption({ label: 'Pantry · Counter' });
  await expect(viewer.getByRole('status')).toContainText('Alternate route via Reading Room');
  await expect(viewer.getByRole('img', { name: /Route to Pantry · Counter via Reading Room/ })).toBeVisible();
  await button('Walk there').press('Enter');
  await button('Set down').press('Enter');
  await button('Confirm move').press('Enter');
  const sheet = page.locator('dialog[aria-labelledby=roomGarmentsTitle]');
  await expect(sheet.getByRole('heading', { name: 'Pantry', exact: true })).toBeVisible();
  await expect(sheet.getByLabel('Individual garment', { exact: true })).toHaveValue('1');
});
