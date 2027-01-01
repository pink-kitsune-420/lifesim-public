import { BUNDLED_MODS, DEFAULT_MODS, landAround, readyPlans } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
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

// A house from a file: its plan, and its furniture where it stood.
test('a building file is opened on the drawing board, and the house is there', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/rooms-${name}-${test.info().project.name}.png` });
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 9,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
    options: { 'building.cost': 'free', 'world.weather': 'clear' },
  });
  // Out of town, looking at land with room for it.
  const rows = Array.from({ length: 30 }, (_, i) => -150 - i * 10).flatMap((x) => Array.from({ length: 16 }, (_, j) => ({ x, z: -160 + j * 20 })));
  const at = rows.find(({ x, z }) => {
    const land = landAround(game.world, x, z + 5);
    return !!land && land.w >= 4 && land.d >= 3;
  })!;
  expect(at, 'there is land near town').toBeDefined();
  game.emit('world.position', { place: game.player.location, room: null, ...at, yaw: 0 });
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'land.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
  const { draft } = readyPlans(game).find((p) => p.ready.id === 'cottage')!;
  const foot = { x: 0, z: 0, w: 1.9, d: 0.9 };
  const file = {
    format: 'lifesim-building-blueprint',
    version: 1,
    id: 'lake-house',
    name: 'Lake house',
    rooms: [],
    furniture: [],
    houseDraft: draft,
    layout: [{ name: 'Sofa', kind: 'sofa', x: -3.5, y: 0.4, z: 1.4, w: 1.9, h: 0.8, d: 0.9, turns: 2, floor: 0, foot: { ...foot, x: -3.5, z: 1.4 } }],
  };

  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Actions', exact: true }).click();
  await page.getByRole('button', { name: 'Menus & Tools' }).click();
  await page
    .getByRole('button', { name: /^Draw a House/ })
    .first()
    .click();
  const board = page.getByTestId('house-board');
  await board.getByTestId('building-file').setInputFiles({
    name: 'lake-house.lifesim-building.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  const opened = page.getByTestId('building-opened');
  await expect(opened).toContainText('Lake house');
  await expect(opened).toContainText('4 rooms, 1 piece of furniture');
  await shot('building-file');
  await opened.getByRole('button', { name: 'Ready now' }).click();
  await expect(board).toHaveCount(0);
  const state = () =>
    page.evaluate(() => {
      const { world } = (globalThis as any).lifesim.session.game; // eslint-disable-line
      const house = Object.values(world.flags.houses ?? {})[0] as any; // eslint-disable-line
      return { left: house && Object.keys(house.draft).length, rooms: house?.place && world.flags.roomLayouts?.[house.place] };
    });
  await expect.poll(async () => (await state()).left, { timeout: 20_000 }).toBe(0);
  const living = Object.values((await state()).rooms as Record<string, { pieces: { of: string; turn: number }[] }>).flatMap((r) => r.pieces);
  expect(living).toEqual([expect.objectContaining({ of: 'sofa', turn: 180 })]);
  await page.waitForTimeout(1500);
  await shot('building-there');
  expect(errors).toEqual([]);
});

test('a chair is pushed across the room, pulled back, and stands where it was left', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/rooms-${name}-${test.info().project.name}.png` });
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 9,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
  });
  // They stand in the middle of the room, a step from a chair.
  const at = { place: 'riverside.flat', room: 'living' };
  const chair = { key: 'chair', of: 'chair', x: 0, z: -0.75, turn: 180, w: 0.46, d: 0.46, h: 0.94 };
  const pieces = [chair, { key: 'sofa', of: 'sofa', x: -2.8, z: 0, turn: 90, w: 1.9, d: 0.9, h: 0.84 }];
  game.emit('home.arrange', { ...at, layout: { w: 8.95, d: 9.94, pieces } });
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto('/');
  const open = () =>
    page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'room.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
  await open();
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  const where = () =>
    page.evaluate(({ place, room }) => {
      const { world } = (globalThis as unknown as { lifesim: { session: { game: Game } } }).lifesim.session.game;
      const rooms = world.flags.roomLayouts as unknown as Record<string, Record<string, { pieces: { key: string; x: number; z: number }[] }>>;
      const { x, z } = rooms[place]![room]!.pieces.find((p) => p.key === 'chair')!;
      return { x, z };
    }, at);
  expect(await where()).toEqual({ x: 0, z: -0.75 });
  await shot('push-before');
  const events = () => page.evaluate(() => (globalThis as unknown as { lifesim: { session: { game: Game } } }).lifesim.session.game.log.length);
  const first = await events();
  // Walking into it only stops them.
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1200);
  await page.keyboard.up('ArrowUp');
  expect(await where()).toEqual({ x: 0, z: -0.75 });
  // Taking hold of it is what moves it.
  await page
    .getByRole('button', { name: /Take hold/ })
    .first()
    .click();
  await expect(page.getByTestId('hold-hud')).toContainText('kg');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1500);
  await shot('push-during');
  // Being at home and walking about there isn't news: it used to be saved at every step.
  expect((await events()) - first).toBeLessThan(12);
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('g');
  await expect(page.getByTestId('hold-hud')).toHaveCount(0);
  await expect.poll(async () => (await where()).z).toBeLessThan(-1.3);
  const pushed = await where();
  await shot('push-after');

  // Up off the floor with it, and back.
  await page.keyboard.press('g');
  await page.keyboard.press('f');
  await expect(page.getByTestId('hold-hud')).toContainText('You carry it');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await shot('carry');
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(1500);
  await page.keyboard.up('ArrowDown');
  await page
    .getByRole('button', { name: /Let go/ })
    .first()
    .click();
  await expect.poll(async () => (await where()).z).toBeGreaterThan(pushed.z + 0.4);
  await expect(page.getByText('You take hold.')).toHaveCount(0);
  await shot('push-back');
  const last = await where();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Continue/ }).first()).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole('button', { name: /^Continue/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  expect(await where()).toEqual(last);
  expect(errors).toEqual([]);
});

test('a friend walks over, takes the other end of the sofa, and it is carried across the room', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/rooms-${name}-${test.info().project.name}.png` });
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 9,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
  });
  const at = { place: 'riverside.flat', room: 'living' };
  const pieces = [{ key: 'sofa', of: 'sofa', x: 0, z: -1, turn: 0, w: 1.9, d: 0.9, h: 0.84 }];
  game.emit('home.arrange', { ...at, layout: { w: 8.95, d: 9.94, pieces } });
  game.emit('move', { who: 'mara', to: at.place });
  game.emit('relation.add', { from: 'mara', to: game.player.id, deltas: { affection: 60 } });
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', 'top-down'));
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'sofa.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  const where = () =>
    page.evaluate(({ place, room }) => {
      const { world } = (globalThis as unknown as { lifesim: { session: { game: Game } } }).lifesim.session.game;
      const rooms = world.flags.roomLayouts as unknown as Record<string, Record<string, { pieces: { key: string; z: number }[] }>>;
      return rooms[place]![room]!.pieces.find((p) => p.key === 'sofa')!.z;
    }, at);
  await page.keyboard.down('ArrowUp');
  await expect(page.getByRole('button', { name: /Take hold/ }).first()).toBeVisible();
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('g');
  const hud = page.getByTestId('hold-hud');
  await expect(hud).toContainText(/Too (long|heavy) to carry/);
  await shot('sofa-alone');
  await hud.getByRole('button', { name: /^Ask/ }).click();
  await expect(hud).toContainText('You both have hold of it', { timeout: 20_000 });
  await page.keyboard.press('f');
  await expect(hud).toContainText('You carry it together');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1500);
  await shot('sofa-together');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('Escape');
  await expect(hud).toHaveCount(0);
  await expect.poll(where).toBeLessThan(-1.3);
  expect(errors).toEqual([]);
});
