// T-2521: anatomy-neutral macro cameras, cutaway/x-ray materials and measurement overlays.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createInspectionController,
  positionCameraForRig,
  positionInspectionCamera,
  resetAnatomyDetailForTests,
  setAnatomyDetailSetting,
} from '../src/lib/rig3d';
import { adultPalette, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

useAdultEdition('test.inspection.adult');

beforeEach(() => {
  resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
  setAnatomyDetailSetting('high');
});
afterEach(() => resetAnatomyDetailForTests());

const torsoOf = (rig: { root: THREE.Object3D }) => rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;

describe('port inspection', () => {
  it('derives all three macro cameras from the live port frame', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig) => {
      const port = rig.getInspectionPort?.('example.port')!;
      expect(port).toBeTruthy();
      for (const preset of ['port-front', 'port-oblique', 'port-macro'] as const) {
        const actual = new THREE.PerspectiveCamera(34, 1, 0.001, 1);
        const expected = new THREE.PerspectiveCamera(34, 1, 0.001, 1);
        const actualTarget = positionCameraForRig(actual, rig, preset, 0, 0.06, 1, 0, 'example.port');
        const expectedTarget = positionInspectionCamera(expected, port, preset);
        expect(actualTarget.distanceTo(expectedTarget)).toBeLessThan(1e-9);
        expect(actual.position.distanceTo(expected.position)).toBeLessThan(1e-9);
        expect(actual.position.distanceTo(actualTarget)).toBeGreaterThan(0.01);
      }
      const mouth = rig.getInspectionPort?.('mouth')!;
      expect(mouth.frameAt(1).position.distanceTo(mouth.frameAt(0).position)).toBeGreaterThan(0.08);
      expect(rig.getInspectionPort?.('missing')).toBeNull();
    });
  });

  it('cuts with stencil caps, fades only skin in x-ray, and restores materials on disposal', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig) => {
      const torso = torsoOf(rig);
      const [skin, canal] = torso.material as THREE.Material[];
      const original = [skin, canal].map((material) => ({
        clipping: material.clippingPlanes,
        transparent: material.transparent,
        opacity: material.opacity,
        depthWrite: material.depthWrite,
        side: material.side,
      }));
      const inspection = createInspectionController(rig.root);
      inspection.setSettings({ cutaway: true, cutawayAngleDeg: 25, xray: true, xrayOpacity: 0.2 });
      expect(skin.clippingPlanes).toEqual([inspection.clippingPlane]);
      expect(canal.clippingPlanes).toEqual([inspection.clippingPlane]);
      expect(skin.transparent).toBe(true);
      expect(skin.opacity).toBeCloseTo(0.2);
      expect(skin.depthWrite).toBe(false);
      expect(canal.opacity).toBe(original[1]!.opacity);
      expect(canal.depthWrite).toBe(original[1]!.depthWrite);
      const cap = inspection.group.getObjectByName('inspection_section_cap') as THREE.Mesh;
      expect(cap).toBeTruthy();
      expect(cap.renderOrder).toBe(50);
      expect((cap.material as THREE.Material).stencilWrite).toBe(true);
      const oralMesh = rig.root.getObjectByName('oral_anatomy')?.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh);
      if (oralMesh) expect(oralMesh.renderOrder).toBe(120);
      let stencilMeshes = 0;
      rig.root.traverse((object) => {
        if (object instanceof THREE.Mesh && object.userData.isInspectionHelper && object !== cap) stencilMeshes++;
      });
      expect(stencilMeshes).toBeGreaterThan(0);
      expect(inspection.clippingPlane.normal.x).toBeCloseTo(Math.cos(THREE.MathUtils.degToRad(25)));

      inspection.setSettings({ cutaway: false, xray: false });
      expect(inspection.group.getObjectByName('inspection_section_cap')).toBeUndefined();
      if (oralMesh) expect(oralMesh.renderOrder).toBe(0);
      inspection.dispose();
      [skin, canal].forEach((material, i) => {
        expect(material.clippingPlanes).toBe(original[i]!.clipping);
        expect(material.transparent).toBe(original[i]!.transparent);
        expect(material.opacity).toBe(original[i]!.opacity);
        expect(material.depthWrite).toBe(original[i]!.depthWrite);
        expect(material.side).toBe(original[i]!.side);
      });
      expect(rig.root.getObjectByName('inspection_tools')).toBeUndefined();
    });
  });

  it('draws live aperture, depth ruler, tension and contact measurements', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_ctx, rig, [handle]) => {
      rig.root.position.set(0.37, 0.12, -0.2);
      rig.root.scale.setScalar(1.08);
      rig.root.updateMatrixWorld(true);
      const port = rig.getInspectionPort?.('example.port')!;
      const inspection = createInspectionController(rig.root);
      inspection.setSettings({ measurementOverlay: true });
      handle!.setContacts([{ id: 'finger-a', kind: 'finger', depthMm: 30, angle: 0.4, pullMm: 6 }]);
      for (let i = 0; i < 30; i++) rig.update(1 / 60, i / 60);
      inspection.update(port);
      const overlay = inspection.group.getObjectByName('inspection_measurements')!;
      expect(overlay.visible).toBe(true);
      const aperture = overlay.getObjectByName('inspection_aperture') as THREE.LineLoop;
      const ruler = overlay.getObjectByName('inspection_depth_ruler') as THREE.LineSegments;
      expect(aperture.geometry.getAttribute('position').count).toBe(64);
      const worldPoint = new THREE.Vector3().fromBufferAttribute(aperture.geometry.getAttribute('position'), 0);
      aperture.localToWorld(worldPoint);
      const expectedPoint = port
        .frameAt(0)
        .position.clone()
        .addScaledVector(port.frameAt(0).right, port.radiusAtMm(0, 0) * 0.001);
      expect(worldPoint.distanceTo(expectedPoint)).toBeLessThan(1e-6);
      expect(ruler.geometry.getAttribute('position').count).toBeGreaterThan(48);
      expect(overlay.userData.measurements.apertureMm.w).toBeCloseTo(port.getMetrics().apertureMm.w, 5);
      expect(overlay.userData.measurements.tensionPct).toBeCloseTo(port.getMetrics().tensionPct, 5);
      expect(overlay.getObjectByName('inspection_contact_0')!.visible).toBe(true);
      expect(overlay.getObjectByName('inspection_contact_1')!.visible).toBe(false);
      inspection.dispose();
    });
  });

  it('does not expose adult-only ports to minors, while mouth inspection remains available', () => {
    withPortRig(adultPalette(16), [examplePortSpec({ adultOnly: true })], (_ctx, rig, [handle]) => {
      expect(handle).toBeNull();
      expect(rig.getInspectionPort?.('example.port')).toBeNull();
      expect(rig.getInspectionPort?.('mouth')).toBeTruthy();
    });
  });
});
