import * as THREE from 'three';
import { BUILTIN_POSES } from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import { createStageShadow, placeShadow } from '../src/lib/rig3d/stage-shadow';
import { positionInspectionCamera } from '../src/lib/rig3d/inspection';
import { adultPalette, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

describe('Lab preview presentation', () => {
  useAdultEdition('test.preview-stage.adult');
  it('follows moving frames without leaking a different up direction into normal views', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_, rig) => {
      const port = rig.getInspectionPort!('example.port')!;
      const camera = new THREE.PerspectiveCamera(34, 1, 0.001, 10);
      const up = camera.up.clone();
      const frame = port.frameAt(0);
      frame.axis.set(0, -1, 0);
      frame.up.set(0, 0, 1);
      frame.right.set(1, 0, 0);
      const testPort = { ...port, frameAt: () => frame };
      for (const yaw of [0, 0.1, -0.35]) {
        frame.position.x += 0.03;
        const target = positionInspectionCamera(camera, testPort, 'port-front', 1, { yaw, pitch: 0, panX: 0, panY: 0 });
        const projected = target.clone().project(camera);
        expect(Math.hypot(projected.x, projected.y)).toBeLessThan(1e-6);
        expect(camera.up).toEqual(up);
        expect(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).dot(frame.up)).toBeGreaterThan(0.95);
      }
    });
  });
  it('provides a normalized depth field without tinting the surrounding surface', () => {
    const spec = examplePortSpec();
    spec.canal.closedEnd = true;
    spec.skirtRadiusMm = 12;
    withPortRig(adultPalette(), [spec], (_, rig, [port]) => {
      const geo = (rig.root.getObjectByName('torso_skin') as THREE.Mesh).geometry;
      const depth = geo.getAttribute('portDepth');
      expect(depth.count).toBe(geo.getAttribute('position').count);
      const { start, rings, radial, count } = port!.vertexRange();
      expect(depth.getX(start - 1)).toBe(0);
      for (let i = 0; i < rings; i++) expect(depth.getX(start + i * radial)).toBeCloseTo(i / (rings - 1), 2);
      expect(depth.getX(start + rings * radial)).toBe(1);
      if (count > rings * radial + 1) expect(depth.getX(start + count - 1)).toBe(0);
    });
  });
  it.each(['sit-couch-relax', 'squat-deep'] as const)('keeps the shadow below pitched toes in %s', (pose) => {
    withPortRig(adultPalette(), [], (_, rig) => {
      rig.applyPose(BUILTIN_POSES[pose]!);
      const helper = createStageShadow();
      try {
        for (let i = 1; i <= 60; i++) rig.update(1 / 60, i / 60);
        rig.root.updateMatrixWorld(true);
        const mesh = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
        const point = new THREE.Vector3();
        let lowest = Infinity;
        for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++)
          lowest = Math.min(lowest, mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y);
        const sole = rig.getPosedSoleY!();
        expect(sole).toBeCloseTo(lowest, 5);
        helper.update(rig.getInteractionSockets!(), true, sole);
        expect(helper.mesh.position.y).toBeLessThanOrEqual(lowest - 0.011);
      } finally {
        helper.dispose();
      }
    });
  });

  it('places the static shadow below the lowest contact and leaves the original sockets alone', () => {
    withPortRig(adultPalette(), [], (_, rig) => {
      const sockets = rig.getInteractionSockets!();
      sockets.lHandGrip.position.y = -0.32;
      const points = Array.from({ length: 4 }, () => new THREE.Vector3());
      expect(placeShadow(points, sockets, true)).toBeCloseTo(-0.372);
      expect(points[2]!.z).toBe(0);
      expect(sockets.lHandGrip.position.y).toBe(-0.32);
      const helper = createStageShadow();
      helper.update(sockets, true);
      expect(helper.mesh.position.y).toBeCloseTo(-0.372);
      helper.update(undefined, false);
      expect(helper.mesh.visible).toBe(false);
      rig.root.add(helper.mesh);
      helper.dispose();
      expect(helper.mesh.parent).toBeNull();
    });
  });
});
