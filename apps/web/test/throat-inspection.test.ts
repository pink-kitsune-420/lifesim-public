import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildProceduralAnimeRig, resolveInteriorCameraPose } from '../src/lib/rig3d';
import { adultPalette } from './port-test-utils';

describe('oral inspection', () => {
  it('joins the live chamber to the throat, follows the bend and restores resting culling', () => {
    const rig = buildProceduralAnimeRig(adultPalette());
    const mesh = (name: string) => rig.root.getObjectByName(name) as THREE.Mesh;
    const throat = mesh('pharynx_throat');
    const cheek = mesh('buccal_chamber');
    const port = rig.getInspectionPort!('mouth')!;
    const v = (mesh: THREE.Mesh, i: number) => mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i));
    const step = () => {
      for (let i = 0; i < 10; i++) rig.update(0.05, i * 0.05);
      rig.root.updateMatrixWorld(true);
    };
    try {
      const physicalLength = port.getMetrics().lengthMm;
      rig.setInspectionVisibility!({ interiorPortId: 'mouth' });
      for (const pitch of [-25, 0, 25]) {
        rig.setAnimationState!({
          bodyLoop: 'idle',
          oral: { mode: 'wide-open', jawOpen: 0.88, throatExpansion: 1 },
          bodyParts: { headPitch: pitch, headYaw: 15 },
        });
        step();
        expect(throat.visible && cheek.visible).toBe(true);
        const radial = 28;
        for (let i = 0; i < radial; i++) {
          const end = cheek.geometry.getAttribute('position').count - radial + i;
          expect(v(cheek, end).distanceTo(v(throat, i))).toBeLessThan(1e-6);
        }
        const length = port.canalLengthMm();
        const center = (i: number) => v(throat, i * radial).lerp(v(throat, i * radial + radial / 2), 0.5);
        const tip = v(throat, throat.geometry.getAttribute('position').count - 1);
        expect(port.centerAt(1).distanceTo(tip)).toBeLessThan(1e-6);
        const pose = resolveInteriorCameraPose(port, { portId: 'mouth', depthMm: length, lookYaw: 0, lookPitch: 0, fovDeg: 78, lightLumens: 18 });
        expect(pose.position.distanceTo(tip) * 1000).toBeCloseTo(1.5, 3);
        let depth = length;
        let prev = tip;
        for (let i = 15; i >= 0; i--) {
          const point = center(i);
          depth -= prev.distanceTo(point) * 1000;
          const frame = port.frameAt(depth / length);
          expect(point.distanceTo(frame.position)).toBeLessThan(1e-5);
          expect(frame.axis.dot(frame.up)).toBeCloseTo(0, 5);
          prev = point;
        }
        expect(port.getMetrics().lengthMm).toBe(physicalLength);
        const idx = throat.geometry.getIndex()!;
        for (let i = 0; i < 15 * radial * 6; i += 3) {
          const ia = idx.getX(i);
          const a = v(throat, ia);
          const normal = v(throat, idx.getX(i + 1))
            .sub(a)
            .cross(v(throat, idx.getX(i + 2)).sub(a));
          expect(normal.dot(center(Math.floor(ia / radial)).sub(a))).toBeGreaterThan(0);
        }
      }
      rig.setInspectionVisibility!({ interiorPortId: null });
      rig.setOralState!({ mode: 'rest', jawOpen: 0, lipOpen: 0, throatExpansion: 0 });
      step();
      expect(throat.parent!.visible).toBe(false);
    } finally {
      rig.dispose();
    }
  });
});
