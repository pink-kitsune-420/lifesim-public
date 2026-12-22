import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { computeWalkMoveVector, createWorldCameraController, pullCameraInsideBounds, raycastFloorTarget } from '../src/lib/rig3d/world-camera';
import type { Rig3DInstance } from '../src/lib/rig3d/rig3d-types';

describe('world camera controller', () => {
  it('supports third-person wall pullback, first-person head hide + headBob toggle, and 2.5D ortho', () => {
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 45);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);
    const setHeadVisible = vi.fn();
    const mockRig = {
      setHeadVisible,
      getInteractionSockets: () => ({
        eyesCenter: {
          position: new THREE.Vector3(0.2, 1.56, -0.1),
          quaternion: new THREE.Quaternion(),
          forward: new THREE.Vector3(0, 0, 1),
        },
      }),
    } as unknown as Rig3DInstance;

    const ctrl = createWorldCameraController({ mode: 'third-person', distanceM: 4.5, yawRad: 0, pitchRad: 0.25 });
    const bounds = { minX: -2.2, maxX: 2.2, minZ: -2.0, maxZ: 2.0, ceilingY: 2.8 };
    const r3 = ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 1,
      elapsedSeconds: 1,
      playerRig: mockRig,
      playerPos: { x: 0, y: 0, z: 0.8 },
      playerYawRad: 0,
      locomotion: 'idle',
      roomBounds: bounds,
    });
    expect(r3.activeCamera).toBe(cam);
    expect(r3.isFirstPerson).toBe(false);
    expect(setHeadVisible).toHaveBeenCalledWith(true);
    expect(cam.position.z).toBeLessThanOrEqual(bounds.maxZ - 0.17);

    // Switch to First-Person POV: anchors at eyesCenter and hides head
    ctrl.setMode('first-person');
    ctrl.setOptions({ headBob: false, fovDeg: 82 });
    const fp1 = ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 0.016,
      elapsedSeconds: 0.5,
      playerRig: mockRig,
      playerPos: { x: 0.2, y: 0, z: -0.1 },
      playerYawRad: 0,
      locomotion: 'run',
      roomBounds: bounds,
    });
    expect(fp1.isFirstPerson).toBe(true);
    expect(setHeadVisible).toHaveBeenLastCalledWith(false);
    expect(cam.position.y).toBeCloseTo(1.56, 5);
    expect(cam.fov).toBe(82);

    // Enable headBob during run
    ctrl.setOptions({ headBob: true });
    ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 0.016,
      elapsedSeconds: Math.PI / (2 * 11.5),
      playerRig: mockRig,
      playerPos: { x: 0.2, y: 0, z: -0.1 },
      playerYawRad: 0,
      locomotion: 'run',
      roomBounds: bounds,
    });
    expect(cam.position.y).toBeGreaterThan(1.58);

    // Switch to 2.5D Isometric: restores head visibility and returns orthoCamera
    ctrl.setMode('isometric-25d');
    const iso = ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 0.016,
      elapsedSeconds: 1,
      playerRig: mockRig,
      playerPos: { x: 0, y: 0, z: 0 },
      playerYawRad: 0,
      locomotion: 'walk',
      roomBounds: bounds,
    });
    expect(iso.isOrtho25D).toBe(true);
    expect(iso.activeCamera).toBe(ortho);
    expect(setHeadVisible).toHaveBeenLastCalledWith(true);
  });

  it('computes camera-relative movement, wall pullback, and floor raycast targets', () => {
    const fwd = computeWalkMoveVector({ forward: true, sprint: true }, null, 0);
    expect(fwd.moveZ).toBeCloseTo(-1, 5);
    expect(fwd.sprint).toBe(true);

    const joy = computeWalkMoveVector({}, { x: 0.6, y: 0 }, Math.PI / 2);
    expect(joy.magnitude).toBeCloseTo(0.6, 5);
    expect(Math.hypot(joy.moveX, joy.moveZ)).toBeCloseTo(0.6, 5);

    const pulled = pullCameraInsideBounds(new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 1.5, 5), { minX: -2, maxX: 2, minZ: -2, maxZ: 2 }, 0.2);
    expect(pulled.z).toBeCloseTo(1.8, 5);

    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 20);
    cam.position.set(0, 3, 3);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const hit = raycastFloorTarget(0, 0, cam, 0);
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(0, 4);
    expect(hit!.z).toBeCloseTo(0, 4);
  });
});
