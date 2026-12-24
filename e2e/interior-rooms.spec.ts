import { expect, test } from './fixtures';

test('Interior Room Switcher updates room backdrops live and Pictures & Assets lists Interior Rooms for generation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();

  // 0. Keyboard shortcut 'b' opens Bag & Pockets directly in-world, showing pockets & Budget Smartphone
  await page.keyboard.press('b');
  const bagDialog = page.locator('[role="dialog"]').last();
  await expect(bagDialog).toContainText('Bag & Pockets');
  await expect(bagDialog).toContainText('Pockets');
  await expect(bagDialog).toContainText('Budget Smartphone');
  await page.keyboard.press('Escape');

  // 1. Starts at Bean & Bloom (interior cafe) -> shows Espresso Counter, Window Seating, Back Courtyard + clickable NPC on 2D floorplan
  const roomNav = page.getByRole('navigation', { name: 'Interior rooms' });
  await expect(roomNav).toBeVisible();
  await expect(roomNav.getByRole('button', { name: 'Espresso Counter' })).toBeVisible();

  const mapToggle0 = roomNav.getByRole('button', { name: /2D Map/ });
  if ((await mapToggle0.count()) > 0 && (await mapToggle0.textContent())?.trim() === '2D Map') {
    await mapToggle0.click();
  }
  const cafeFloorplan = page.getByRole('group', { name: 'Interior 2D floorplan' });
  await expect(cafeFloorplan).toBeVisible();
  await expect(page.locator('.fp-posture')).toContainText('Standing');
  await expect(page.locator('.fp-posture')).toContainText('Café Entrance');
  // On desktop sidebar (or when Town Map toggle is shown), switching between Floorplan & Town Map previews chunked city atlas, dragging, zoom & expand
  const townToggle = page.getByRole('button', { name: 'Town Map', exact: true });
  if (await townToggle.isVisible()) {
    await townToggle.click();
    const townMap = page.getByRole('group', { name: 'Town exterior map' });
    await expect(townMap).toBeVisible();
    await expect(townMap).not.toContainText('Homes in');

    // Jump to Riverside chunk via quick-jump pill and select Corner Market
    await page.getByRole('navigation', { name: 'District jump' }).getByRole('button', { name: 'Riverside' }).click();
    await expect(page.locator('.chunk-hud')).toContainText('Riverside');
    await townMap.getByRole('button', { name: /Corner Market/ }).click();
    await expect(page.locator('.ext-footer')).toContainText('Corner Market');

    // Drag camera across chunks -> updates active chunk coordinates in HUD, Recenter brings it back
    const box = (await townMap.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 180, box.y + box.height * 0.5 + 140, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Recenter map' }).click();

    // Expand interactive world atlas & close via Escape
    await page.getByRole('button', { name: 'Expand map' }).click();
    await expect(page.getByRole('dialog', { name: 'Expanded Town Atlas' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Expanded Town Atlas' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Floorplan', exact: true }).click();
    await expect(cafeFloorplan).toBeVisible();
  }
  // Clicking an NPC token directly on the 2D floorplan walks over and opens their inspect dialog
  const npcPin = cafeFloorplan.locator('g.npc-pin').first();
  if (await npcPin.isVisible()) {
    await npcPin.click();
    await expect(page.locator('[role="dialog"]').last()).toBeVisible();
    await page.keyboard.press('Escape');
  }

  await roomNav.getByRole('button', { name: 'Back Courtyard' }).click();
  await expect(page.locator('.room-tag')).toContainText('Back Courtyard');

  // 2. Travel to Your flat (Riverside) -> shows Living Room, Kitchen, Bedroom, Bathroom
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  const goPop = page.locator('[role="dialog"]').last();
  await goPop.getByRole('button', { name: /Riverside\s+From/ }).click();
  await goPop.locator('button.opt', { hasText: 'Your flat' }).first().click();
  await page.waitForTimeout(250);

  await expect(roomNav.getByRole('button', { name: 'Living Room' })).toBeVisible();

  // 2a. Interactive 2D Floorplan: click named spots (Kitchen Table, Shower Stall, Bed) directly on the SVG blueprint!
  const mapToggle = roomNav.getByRole('button', { name: /2D Map/ });
  if ((await mapToggle.count()) > 0 && (await mapToggle.textContent())?.trim() === '2D Map') {
    await mapToggle.click();
  }
  const floorplan = page.getByRole('group', { name: 'Interior 2D floorplan' });
  await expect(floorplan).toBeVisible();
  await floorplan.getByRole('button', { name: /Stand at Stove & Counter in Kitchen/ }).click();
  await expect(page.locator('.room-tag')).toContainText('Kitchen');
  await expect(page.locator('.fp-posture')).toContainText('Standing');
  await expect(page.locator('.fp-posture')).toContainText('Stove & Counter');
  const kitchenSrc = await page.locator('figure.backdrop img').first().getAttribute('src');

  // Click a named seat inside Kitchen ("Kitchen Table") -> updates posture pill to Sitting · Kitchen Table
  await floorplan.getByRole('button', { name: /Sit at Kitchen Table in Kitchen/ }).click();
  await expect(page.locator('.fp-posture')).toContainText('Sitting');
  await expect(page.locator('.fp-posture')).toContainText('Kitchen Table');

  // On desktop, the Room Action Tree strictly focuses on the active room + spot, with "Walk to another room" collapsed
  const roomTree = page.locator('[aria-label="Room actions tree"]');
  if (await roomTree.isVisible()) {
    await expect(roomTree.locator('[aria-label="Actions in Kitchen"]')).toContainText('Open Kitchen');
    await expect(roomTree).toContainText('Walk to another room');
    await floorplan.getByRole('button', { name: /Stand at Shower Stall in Bathroom/ }).click();
    await expect(page.locator('.room-tag')).toContainText('Bathroom');
    await expect(roomTree.locator('[aria-label="Actions in Bathroom"]')).toContainText('Take a shower');
  }

  await floorplan.getByRole('button', { name: /Lie on Bed in Bedroom/ }).click();
  await expect(page.locator('.room-tag')).toContainText('Bedroom');
  await expect(page.locator('.fp-posture')).toContainText('Lying down');
  const bedroomSrc = await page.locator('figure.backdrop img').first().getAttribute('src');
  expect(bedroomSrc).not.toBe(kitchenSrc);

  // 2b. Click Wardrobe spot in Bedroom -> Spot Action Bar immediately exposes "Wardrobe & Outfits…" -> opens StoragePop Closet tab!
  await floorplan.getByRole('button', { name: /Stand at Wardrobe in Bedroom/ }).click();
  const spotBar = page.locator('.spot-action-bar');
  await expect(spotBar).toContainText('Wardrobe & Outfits');
  await spotBar.getByRole('button', { name: /Wardrobe & Outfits/ }).click();
  await expect(page.locator('[role="dialog"]').last()).toContainText('Wardrobe & Closet');
  await page.keyboard.press('Escape');

  // 2c. Click Front Door ("Exit") on 2D floorplan -> opens Travel dialog!
  await floorplan.getByRole('button', { name: /Front door/ }).click();
  await expect(page.locator('[role="dialog"]').last()).toContainText('Go');
  await page.keyboard.press('Escape');

  // 3. Click "Room Art…" from the Actions Tools tab (desktop rail) or All actions… -> Menus & Tools (mobile) -> jumps into Pictures & Assets -> Interior Rooms!
  const railToolsTab = page.locator('.actions-rail').getByRole('tab', { name: 'Tools' });
  if (await railToolsTab.isVisible()) {
    await railToolsTab.click();
    await page.locator('.actions-rail').getByRole('button', { name: 'Room Art…' }).click();
  } else {
    await page.getByRole('button', { name: /All actions/ }).click();
    const dlg = page.locator('[role="dialog"]').last();
    await dlg.getByRole('button', { name: /Menus & Tools/ }).click();
    await dlg.getByRole('button', { name: 'Room Art…' }).click();
  }
  const pause = page.locator('dialog.pause');
  await expect(pause.getByRole('tab', { name: /Interior Rooms/ })).toHaveAttribute('aria-selected', 'true');
  await expect(pause).toContainText('Your flat — Kitchen');
  await expect(pause).toContainText('Bean & Bloom — Back Courtyard');
  await pause.getByRole('tab', { name: /^Maps/ }).click();
  await expect(pause).toContainText('Linden City — Town Map');
  await expect(pause).toContainText('Your flat — Floorplan Map');
});
