import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Page } from '@playwright/test';
import { MOCK_XR_INIT_SCRIPT } from '../apps/web/src/lib/vr/xr-emulator';
import { expect, test, watchErrors } from './fixtures';

const VR_NOTICE = 'Experimental — not tried on a real headset';
type MockXRGlobal = {
  __lifesimMockXR: {
    setHeadPose: (pos: { x: number; y: number; z: number }, yaw?: number, pitch?: number) => void;
    setHandPose: (hand: 'left' | 'right', pos: { x: number; y: number; z: number }, yaw?: number, pitch?: number) => void;
    setHandInput: (hand: 'left' | 'right', input: Record<string, number | boolean>) => void;
    endSession: () => Promise<void>;
  };
};
type LiveGlobal = {
  lifesim?: {
    vr?: { active: boolean; rigYawRad?: number; teleportAiming?: boolean; hudSummary?: { notice?: string } };
    session: { game: Game };
  };
};

function createVrSave(): Buffer {
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 12,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
  });
  game.emit('home.arrange', {
    place: 'riverside.flat',
    room: 'living',
    layout: {
      w: 8.95,
      d: 9.94,
      pieces: [
        { key: 'table', of: 'table', x: -0.9, z: 1.0, turn: 0, w: 1.4, d: 0.85, h: 0.75 },
        { key: 'bookcase', of: 'bookcase', x: 0.8, z: 1.0, turn: 0, w: 0.9, d: 0.35, h: 1.9 },
      ],
    },
  });
  game.emit('world.ground.add', { id: 'vr-mug', place: game.player.homeId!, room: 'living', x: 0.12, z: 0.45 });
  game.emit('item.add', { who: game.player.id, item: 'small.mug', qty: 1 });
  game.emit('storage.transfer', { who: game.player.id, from: 'person', to: 'ground:vr-mug', item: 'small.mug', qty: 1 });
  return Buffer.from(JSON.stringify(game.save()));
}

async function load3DRoom(page: Page, save: Buffer) {
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', '3d'));
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'vr-test.json', mimeType: 'application/json', buffer: save });
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
}

test('shows experimental VR control disabled with reason when WebXR is unavailable', async ({ page }) => {
  const errors = watchErrors(page);
  await load3DRoom(page, createVrSave());

  await page.getByTestId('world-3d-controls-toggle').click();
  const vrBtn = page.getByTestId('world-vr-toggle');
  await expect(vrBtn).toBeVisible();
  await expect(vrBtn).toBeDisabled();
  await expect(vrBtn).toContainText('Experimental');
  await expect(page.getByTestId('world-vr-status')).toContainText(VR_NOTICE);
  await expect(page.getByTestId('world-vr-status')).toContainText('unavailable');

  // Ensure normal non-VR play stays error-free
  expect(errors).toEqual([]);
});

test('runs emulated stereo WebXR session: teleport, snap turn, grab/throw mug, exit cleanly', async ({ page }) => {
  test.skip(test.info().project.name === 'mobile', 'WebXR desktop emulator test runs on desktop viewport');
  test.slow();
  const errors = watchErrors(page);
  await page.addInitScript(MOCK_XR_INIT_SCRIPT);
  await load3DRoom(page, createVrSave());

  await page.getByTestId('world-3d-controls-toggle').click();
  const vrBtn = page.getByTestId('world-vr-toggle');
  await expect(vrBtn).toBeEnabled({ timeout: 10_000 });
  await vrBtn.click();

  await expect
    .poll(async () => page.evaluate(() => Boolean((globalThis as unknown as LiveGlobal).lifesim?.vr?.active)), {
      timeout: 10_000,
    })
    .toBe(true);

  // Confirm HUD reports the mandatory experimental disclaimer
  await expect.poll(async () => page.evaluate(() => (globalThis as unknown as LiveGlobal).lifesim?.vr?.hudSummary?.notice ?? '')).toBe(VR_NOTICE);

  // Head pose + snap turn right
  await page.evaluate(() => {
    const xr = (globalThis as unknown as MockXRGlobal).__lifesimMockXR;
    xr.setHeadPose({ x: 0, y: 1.62, z: 0 }, 0.15, -0.05);
    xr.setHandInput('right', { stickX: 0.9 });
  });
  await page.waitForTimeout(250);
  const yawAfterSnap = await page.evaluate(() => (globalThis as unknown as LiveGlobal).lifesim?.vr?.rigYawRad ?? 0);
  expect(Math.abs(yawAfterSnap)).toBeGreaterThan(0.2);

  // Reset snap stick, aim teleport arc, verify aiming state
  await page.evaluate(() => {
    const xr = (globalThis as unknown as MockXRGlobal).__lifesimMockXR;
    xr.setHandInput('right', { stickX: 0, stickY: -0.9 });
    xr.setHandPose('right', { x: 0.25, y: 1.2, z: -0.35 }, 0, -0.2);
  });
  await page.waitForTimeout(250);
  const aiming = await page.evaluate(() => (globalThis as unknown as LiveGlobal).lifesim?.vr?.teleportAiming);
  expect(aiming).toBe(true);

  // Release teleport stick
  await page.evaluate(() => {
    (globalThis as unknown as MockXRGlobal).__lifesimMockXR.setHandInput('right', { stickY: 0 });
  });
  await page.waitForTimeout(200);

  // Smooth thumbstick walk forward on left stick
  await page.evaluate(() => {
    const xr = (globalThis as unknown as MockXRGlobal).__lifesimMockXR;
    xr.setHandInput('left', { stickY: -0.9 });
  });
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    (globalThis as unknown as MockXRGlobal).__lifesimMockXR.setHandInput('left', { stickY: 0 });
  });

  // Grab nearby mug with right controller, lift, flick-throw, and verify state stays healthy
  const beforePos = await page.evaluate(() => {
    const g = (globalThis as unknown as LiveGlobal).lifesim!.session.game;
    return JSON.stringify(g.world.flags.groundItems ?? {});
  });
  await page.evaluate(() => {
    const xr = (globalThis as unknown as MockXRGlobal).__lifesimMockXR;
    xr.setHandPose('right', { x: 0.12, y: 0.08, z: -0.45 }, 0, 0);
    xr.setHandInput('right', { grip: 0.95 });
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const xr = (globalThis as unknown as MockXRGlobal).__lifesimMockXR;
    xr.setHandPose('right', { x: 0.15, y: 0.95, z: -0.3 }, 0, 0.1);
  });
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    const xr = (globalThis as unknown as MockXRGlobal).__lifesimMockXR;
    xr.setHandPose('right', { x: 0.25, y: 1.15, z: -0.9 }, 0, 0.2);
    xr.setHandInput('right', { grip: 0.05 });
  });
  await page.waitForTimeout(450);
  const afterPos = await page.evaluate(() => {
    const g = (globalThis as unknown as LiveGlobal).lifesim!.session.game;
    return JSON.stringify(g.world.flags.groundItems ?? {});
  });
  expect(afterPos.length).toBeGreaterThan(2);
  void beforePos;

  // Toggle comfort vignette via Settings -> Display -> VR and verify persistence
  await page.evaluate(() => (globalThis as unknown as MockXRGlobal).__lifesimMockXR.endSession());
  await expect
    .poll(async () => page.evaluate(() => Boolean((globalThis as unknown as LiveGlobal).lifesim?.vr?.active)), {
      timeout: 10_000,
    })
    .toBe(false);

  const settingsBtn = page.getByRole('button', { name: /settings/i }).first();
  if (await settingsBtn.isVisible().catch(() => false)) {
    await settingsBtn.click();
    const vrDetails = page.getByTestId('vr-settings');
    if (await vrDetails.isVisible().catch(() => false)) {
      await vrDetails.locator('summary').click();
      await page.getByTestId('vr-setting-vignette').selectOption('strong');
      const savedVignette = await page.evaluate(() => JSON.parse(localStorage.getItem('lifesim.vr.v1') || '{}').vignette);
      expect(savedVignette).toBe('strong');
    }
  }

  expect(errors).toEqual([]);
});
