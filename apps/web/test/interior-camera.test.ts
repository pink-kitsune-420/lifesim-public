// T-2521: interior scope path, live lumen collision, lighting and camera-state restoration.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createInteriorCameraController,
  getRig3DObjectProfile,
  resetAnatomyDetailForTests,
  resolveInteriorCameraPose,
  setAnatomyDetailSetting,
  type InteriorCameraState,
} from '../src/lib/rig3d';
import { adultPalette, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

useAdultEdition('test.interior-camera.adult');

beforeEach(() => {
  resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
  setAnatomyDetailSetting('high');
});
afterEach(() => resetAnatomyDetailForTests());

const stateFor = (portId: string, depthMm: number): InteriorCameraState => ({
  portId,
  depthMm,
  lookYaw: 0.12,
  lookPitch: -0.08,
  fovDeg: 90,
  lightLumens: 18,
  offsetMm: { u: 1000, v: -800 },
});

describe('interior camera', () => {
  it('stays inside the live lumen every 2 mm for mouth and body ports, at rest and under contacts', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig, [handle]) => {
      for (const mode of ['rest', 'fingers', 'object'] as const) {
        if (mode === 'fingers') {
          handle!.setContacts([
            { id: 'left', kind: 'finger', depthMm: 35, angle: 0, pullMm: 8, hook: true },
            { id: 'right', kind: 'finger', depthMm: 35, angle: Math.PI, pullMm: 8, hook: true },
          ]);
        } else if (mode === 'object') {
          handle!.setContacts([{ id: 'probe', kind: 'object', depthMm: 50, profile: getRig3DObjectProfile('cylinder')! }]);
        }
        for (let i = 0; i < 40; i++) rig.update(1 / 60, 1 + i / 60);
        for (const portId of ['mouth', 'example.port']) {
          const port = rig.getInspectionPort?.(portId)!;
          for (let depth = 0; depth <= port.canalLengthMm(); depth += 2) {
            const pose = resolveInteriorCameraPose(port, stateFor(portId, depth));
            expect(pose.clearanceMm, `${mode} ${portId} at ${depth} mm`).toBeGreaterThanOrEqual(0);
            expect(pose.depthMm).toBeLessThanOrEqual(pose.maxDepthMm);
            expect(Number.isFinite(pose.position.x + pose.position.y + pose.position.z)).toBe(true);
            expect(pose.target.distanceTo(pose.position)).toBeCloseTo(0.01, 6);
          }
        }
      }
    });
  });

  it('parts a closed canal with a virtual scope and clamps lateral travel against the wall', () => {
    const closed = examplePortSpec({
      rim: { restWidthMm: 1, restHeightMm: 1, shape: 'ellipse' },
      canal: {
        lengthMm: 50,
        restRadiusMm: () => ({ a: 0.4, b: 0.4 }),
        maxRadiusMm: () => 15,
      },
    });
    withPortRig(adultPalette(), [closed], (_ctx, rig) => {
      const port = rig.getInspectionPort?.('example.port')!;
      const camera = new THREE.PerspectiveCamera(34, 1, 0.04, 30);
      const scene = new THREE.Scene();
      scene.add(rig.root, camera);
      const controller = createInteriorCameraController({ camera, scene, getPort: (id) => rig.getInspectionPort?.(id) });
      controller.enter(stateFor('example.port', 25));
      expect(controller.update(1)).toBe(true);
      for (let i = 0; i < 20; i++) controller.update(1 / 60);
      const pose = resolveInteriorCameraPose(port, stateFor('example.port', 25));
      expect(pose.clearanceMm).toBeGreaterThanOrEqual(0);
      expect(pose.position.distanceTo(camera.position)).toBeLessThan(1e-6);
      const frame = port.frameAt(25 / port.canalLengthMm());
      const radialMm =
        Math.hypot(pose.position.clone().sub(frame.position).dot(frame.right), pose.position.clone().sub(frame.position).dot(frame.up)) * 1000;
      const angle = Math.atan2(-800, 1000);
      expect(radialMm).toBeLessThanOrEqual(port.radiusAtMm(0.5, angle) - 1.5 + 1e-5);
      controller.dispose();
    });
  });

  it('opens the last rings without displacing the end or suppressing independent contact', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig) => {
      const port = rig.getInspectionPort?.('example.port')!;
      const camera = new THREE.PerspectiveCamera(34, 1, 0.04, 30);
      const scene = new THREE.Scene();
      scene.add(rig.root, camera);
      const controller = createInteriorCameraController({ camera, scene, getPort: () => port });
      const length = port.canalLengthMm();
      controller.enter(stateFor(port.id, length));
      for (let i = 0; i < 24; i++) controller.update(1 / 60);
      expect(port.getMetrics().endContact).toBe(false);
      expect(port.getMetrics().endForce01).toBe(0);
      expect(port.canalLengthMm()).toBeCloseTo(length, 5);
      expect(port.getMetrics().contacts.some((c) => c.depthMm >= length - 0.01)).toBe(true);
      port.setContacts([{ id: 'independent', kind: 'finger', depthMm: length, radiusMm: 3 }], 'test');
      controller.update(1 / 60);
      expect(port.getMetrics().endContact).toBe(true);
      expect(port.getMetrics().endForce01).toBeGreaterThan(0);
      controller.dispose();
      expect(port.getMetrics().contacts.some((c) => c.id === 'independent')).toBe(true);
    });
  });

  it('uses the scope light and near/far planes, follows a contact, and restores the outside camera', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig, [handle]) => {
      handle!.setContacts([{ id: 'tracked', kind: 'finger', depthMm: 30, angle: 0 }]);
      for (let i = 0; i < 30; i++) rig.update(1 / 60, i / 60);
      const camera = new THREE.PerspectiveCamera(34, 1, 0.04, 30);
      camera.position.set(0.2, 1.1, 0.4);
      camera.lookAt(0, 0.9, 0);
      const originalPosition = camera.position.clone();
      const originalQuaternion = camera.quaternion.clone();
      const originalUp = camera.up.clone();
      const scene = new THREE.Scene();
      scene.add(rig.root, camera);
      const controller = createInteriorCameraController({ camera, scene, getPort: (id) => rig.getInspectionPort?.(id) });
      controller.enter({ ...stateFor('example.port', 5), followContact: 'tracked' });
      // At t=0 entry, camera anchors at aperture (-4 mm along -frame.axis) rather than outside orbit position
      expect(controller.update(0)).toBe(true);
      const portAtEntry = rig.getInspectionPort?.('example.port')!;
      const apertureFrame = portAtEntry.frameAt(0);
      const expectedApertureEntry = apertureFrame.position.clone().addScaledVector(apertureFrame.axis, 0.004);
      expect(camera.position.distanceTo(expectedApertureEntry)).toBeLessThan(1e-5);
      expect(controller.update(1)).toBe(true);
      expect(camera.near).toBeCloseTo(0.0005, 8);
      expect(camera.far).toBeCloseTo(0.5, 8);
      expect(camera.fov).toBe(90);
      expect((camera.getObjectByName('interior_scope_spot') as THREE.SpotLight).power).toBeCloseTo(18);
      expect((camera.getObjectByName('interior_scope_fill') as THREE.PointLight).power).toBeCloseTo(18 * 0.16);
      const pose = resolveInteriorCameraPose(rig.getInspectionPort?.('example.port')!, {
        ...stateFor('example.port', 5),
        followContact: 'tracked',
      });
      expect(pose.following).toBe('tracked');
      expect(pose.depthMm).toBeCloseTo(26, 5);
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const canal = (torso.material as THREE.Material[])[1]!;
      const oldSide = THREE.FrontSide;
      expect(canal.side).toBe(THREE.DoubleSide);

      controller.exit();
      expect(camera.near).toBeCloseTo(0.04, 8);
      expect(camera.far).toBeCloseTo(30, 8);
      expect(camera.fov).toBeCloseTo(34, 8);
      expect(camera.position.distanceTo(originalPosition)).toBeLessThan(1e-9);
      expect(camera.quaternion.angleTo(originalQuaternion)).toBeLessThan(1e-6);
      expect(camera.up.distanceTo(originalUp)).toBeLessThan(1e-9);
      expect(canal.side).toBe(oldSide);
      expect(controller.active).toBe(false);
      controller.dispose();
    });
  });

  it('dithers an object only while it would occlude the interior camera', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig) => {
      const camera = new THREE.PerspectiveCamera(34, 1, 0.04, 30);
      const scene = new THREE.Scene();
      scene.add(rig.root, camera);
      const controller = createInteriorCameraController({ camera, scene, getPort: (id) => rig.getInspectionPort?.(id) });
      controller.enter(stateFor('example.port', 20));
      controller.update(1);
      const material = new THREE.MeshStandardMaterial({ color: '#ffffff', opacity: 0.9 });
      const prop = new THREE.Group();
      prop.name = 'universal_orifice_prop';
      prop.add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), material));
      prop.position.copy(camera.position);
      scene.add(prop);
      controller.update(1 / 60);
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBeLessThanOrEqual(0.18);
      expect(material.depthWrite).toBe(false);
      prop.position.x += 2;
      controller.update(1 / 60);
      expect(material.transparent).toBe(false);
      expect(material.opacity).toBeCloseTo(0.9);
      expect(material.depthWrite).toBe(true);
      controller.dispose();
      material.dispose();
      prop.children.forEach((child) => (child as THREE.Mesh).geometry.dispose());
    });
  });
});
