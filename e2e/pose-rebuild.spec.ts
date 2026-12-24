import { expect, test } from '@playwright/test';
import type { SkinnedMesh, WebGLRenderer } from 'three';

test('changing hair and clothes keeps the paused floor pose, on the same body and on a rebuilt one', async ({ page }) => {
  test.slow();
  // Read rendered joint positions. The pose selector alone stays correct
  // even if a furniture default replaces the body animation on the new rig.
  await page.addInitScript(() => {
    const events = new EventTarget();
    Object.assign(window, { __THREE_DEVTOOLS__: events });
    events.addEventListener('observe', (event) => {
      const renderer = (event as CustomEvent<WebGLRenderer>).detail;
      if (!renderer || !('isWebGLRenderer' in renderer) || !renderer.isWebGLRenderer) return;
      const render = renderer.render;
      renderer.render = function (scene, camera) {
        render.call(this, scene, camera);
        if (this.getRenderTarget() || !this.domElement.isConnected) return;
        const mesh = scene.getObjectByName('torso_skin') as SkinnedMesh | undefined;
        if (!mesh?.skeleton) return;
        const hip = mesh.skeleton.getBoneByName('hips');
        if (hip)
          this.domElement.dataset.testPose = JSON.stringify({ id: mesh.uuid, y: hip.matrixWorld.elements[13], drawn: this.info.render.triangles });
      };
    });
  });
  await page.goto('/#animation-lab');
  const canvas = page.locator('.rig3d-viewport canvas').first();
  const frame = async (): Promise<{ id: string; y: number; drawn: number }> => JSON.parse((await canvas.getAttribute('data-test-pose'))!);
  await expect(canvas).toHaveAttribute('data-test-pose', /"y":/, { timeout: 30000 });
  const transport = page.locator('.transport-play');
  if ((await transport.innerText()) === 'Pause') await transport.click();
  await page.locator('#lab-group-poses').click();
  await page.getByTestId('lab-adv-body').locator('> summary').click();
  const pose = page.getByLabel('Static pose preset', { exact: true });
  const standing = await frame();
  await pose.selectOption('squat-deep');
  await expect.poll(async () => (await frame()).y).toBeLessThan(standing.y - 0.2);
  await page.locator('#lab-group-character').click();
  await page.getByRole('button', { name: 'Browse Hair', exact: true }).click();
  const hair = page.getByLabel('Hair style', { exact: true });
  const before = await frame();
  await hair.selectOption((await hair.inputValue()) === 'buzz' ? 'wavy' : 'buzz');
  // New hair goes onto the body that is there.
  await expect.poll(async () => (await frame()).drawn).not.toBe(before.drawn);
  expect(await frame()).toMatchObject({ id: before.id, y: expect.closeTo(before.y, 3) });
  // A different top needs a new one.
  await page.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  const top = page.getByLabel('Top style', { exact: true });
  await top.selectOption({ index: (await top.evaluate((e) => (e as HTMLSelectElement).selectedIndex)) === 1 ? 2 : 1 });
  await expect.poll(async () => (await frame()).id).not.toBe(before.id);
  expect((await frame()).y).toBeCloseTo(before.y, 3);
});
