import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  clampPitchDeg,
  clampZoom,
  metresPerPixel,
  nearPlaneFor,
  pickFocusPoint,
  positionCameraForRig,
  STUDIO_ZOOM_MAX,
  wheelZoomFactor,
  zoomTowardCursor,
} from '../src/lib/rig3d';

const project = (camera: THREE.PerspectiveCamera, p: THREE.Vector3) => p.clone().project(camera);

function withRig<T>(fn: (rig: ReturnType<typeof buildProceduralAnimeRig>) => T): T {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { actorId: 'cam', age: 30 }));
  rig.root.updateMatrixWorld(true);
  try {
    return fn(rig);
  } finally {
    rig.dispose();
  }
}

describe('studio camera', () => {
  it('reaches macro zoom and looks from below and above', () => {
    expect(clampZoom(100)).toBe(STUDIO_ZOOM_MAX);
    expect(STUDIO_ZOOM_MAX).toBeGreaterThanOrEqual(10);
    expect(clampPitchDeg(-200)).toBeLessThanOrEqual(-80);
    expect(clampPitchDeg(200)).toBeGreaterThanOrEqual(80);
    expect(nearPlaneFor(0.05)).toBeLessThanOrEqual(0.001);
    expect(nearPlaneFor(5)).toBe(0.04);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(-1e6)).toBeLessThanOrEqual(1.33);
  });

  it('keeps the point under the cursor fixed while zooming', () =>
    withRig((rig) => {
      const camera = new THREE.PerspectiveCamera(34, 1.5, 0.01, 30);
      const target = positionCameraForRig(camera, rig, 'lower', 0.3, 0.1, 1.5, 0, 'mouth', { panX: 0 });
      camera.updateProjectionMatrix();
      const dist = camera.position.distanceTo(target);
      // A point on the plane through the target, two-fifths right and a quarter up the screen.
      const ndc = new THREE.Vector3(0.4, 0.25, 0);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), target);
      const point = ray.ray.intersectPlane(plane, new THREE.Vector3())!;
      const z = zoomTowardCursor({ zoom: 1.5, factor: 1.3, dist, fovDeg: 34, aspect: 1.5, ndcX: ndc.x, ndcY: ndc.y });
      positionCameraForRig(camera, rig, 'lower', 0.3, 0.1, z.zoom, z.dPanY, 'mouth', { panX: z.dPanX });
      camera.updateMatrixWorld(true);
      const after = project(camera, point);
      // Pan Y is along world up, not camera up, so a small pitch leaves a tiny residual.
      expect(Math.abs(after.x - ndc.x)).toBeLessThan(0.01);
      expect(Math.abs(after.y - ndc.y)).toBeLessThan(0.03);
    }));

  it('pans sideways along the camera right and orbits a focused point', () =>
    withRig((rig) => {
      const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 30);
      const base = positionCameraForRig(camera, rig, 'full', 0.7, 0.06, 1);
      const panned = positionCameraForRig(camera, rig, 'full', 0.7, 0.06, 1, 0, 'mouth', { panX: 0.2 });
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      expect(panned.clone().sub(base).dot(right)).toBeCloseTo(0.2, 5);
      const focus = new THREE.Vector3(0.05, 1.1, 0.12);
      const t = positionCameraForRig(camera, rig, 'full', 2.1, -1.2, 6, 0, 'mouth', { focus });
      expect(t.distanceTo(focus)).toBeLessThan(1e-9);
      const onScreen = project(camera, focus);
      expect(Math.hypot(onScreen.x, onScreen.y)).toBeLessThan(1e-6); // centred
      expect(camera.position.y).toBeLessThan(focus.y); // pitched to look up from below
    }));

  it('picks the body surface under a ray, and nothing off the body', () =>
    withRig((rig) => {
      const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 30);
      positionCameraForRig(camera, rig, 'full', 0, 0.06, 1);
      camera.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(0, 0), camera);
      const hit = pickFocusPoint(ray, rig.root);
      expect(hit).not.toBeNull();
      expect(hit!.z).toBeGreaterThan(0); // the front of the body, not the back
      ray.setFromCamera(new THREE.Vector2(0.98, 0.98), camera);
      expect(pickFocusPoint(ray, rig.root)).toBeNull();
      expect(metresPerPixel(1, 34, 600)).toBeCloseTo((2 * Math.tan((17 * Math.PI) / 180)) / 600, 9);
    }));
});

it('frames both posed hands at neutral zoom across orbit angles and aspect ratios', () => {
  withRig((rig) => {
    for (const bodyLoop of ['pose-static', 'walk'] as const) {
      rig.setAnimationState?.({ bodyLoop });
      for (const time of [0, 0.3, 0.75]) {
        rig.update(1 / 30, time);
        const sockets = rig.getInteractionSockets!();
        for (const aspect of [0.65, 1, 1.65]) {
          const camera = new THREE.PerspectiveCamera(34, aspect, 0.01, 30);
          for (const yaw of [0, -28, 90, 180]) {
            positionCameraForRig(camera, rig, 'hands', THREE.MathUtils.degToRad(yaw), 0.07);
            for (const key of ['lHandGrip', 'rHandGrip', 'lFingerTipIndex', 'rFingerTipIndex'] as const) {
              const point = project(camera, sockets[key].position);
              expect(Math.max(Math.abs(point.x), Math.abs(point.y))).toBeLessThan(0.97);
              expect(Math.abs(point.z)).toBeLessThan(1);
            }
          }
        }
      }
    }
  });
});

it.each(['lying', 'sleeping'] as const)('keeps %s extremities visible in full view without changing the pose', (bodyLoop) => {
  withRig((rig) => {
    rig.setAnimationState!({ bodyLoop });
    for (let i = 0; i < 40; i++) rig.update(1 / 30, i / 30);
    const sockets = rig.getInteractionSockets!();
    const head = rig.getJointWorldPositions().head!.clone();
    expect(head.y).toBeLessThan(0.45);
    for (const aspect of [0.65, 1, 1.65]) {
      const camera = new THREE.PerspectiveCamera(34, aspect, 0.01, 30);
      for (const yaw of [0, -0.38, Math.PI / 2, Math.PI]) {
        const center = positionCameraForRig(camera, rig, 'full', yaw, 0.07);
        for (const point of [head, sockets.lFootSole.position, sockets.rFootSole.position, sockets.lHandGrip.position, sockets.rHandGrip.position]) {
          const pos = project(camera, point);
          expect(Math.max(Math.abs(pos.x), Math.abs(pos.y))).toBeLessThan(0.96);
        }
        const distance = camera.position.distanceTo(center);
        const closer = positionCameraForRig(camera, rig, 'full', yaw, 0.07, 2);
        expect(camera.position.distanceTo(closer)).toBeCloseTo(distance / 2, 6);
        expect(rig.getJointWorldPositions().head!.distanceTo(head)).toBeLessThan(1e-8);
      }
    }
  });
});
