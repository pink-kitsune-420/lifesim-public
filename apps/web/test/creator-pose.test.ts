import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';

function creator() {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 28, dressState: 'clothed' }), render);
  rig.applyPose(BUILTIN_POSES['squat-stand']);
  rig.setOralState?.({ mode: 'auto' });
  return rig;
}
describe('character creator pose stability', () => {
  it('keeps breathing bounded over two cycles of a static standing pose', () => {
    const rig = creator();
    try {
      const joints = ['chest', 'lShoulder', 'rShoulder'].map((name) => rig.root.getObjectByName(name)!);
      const start = joints.map((b) => b.quaternion.clone());
      const peaks = [0, 0, 0];
      for (let frame = 1; frame <= 520; frame++) {
        rig.update(1 / 60, frame / 60);
        joints.forEach((b, i) => (peaks[i] = Math.max(peaks[i]!, (b.quaternion.angleTo(start[i]!) * 180) / Math.PI)));
      }
      expect(Math.max(...peaks), 'peak rotation in degrees ' + peaks.join(', ')).toBeLessThan(2);
      expect(Math.min(...peaks)).toBeGreaterThan(0.4);
    } finally {
      rig.dispose();
    }
  });
  it('maps a profile reach into depth with the shoulders on opposite sides of the spine', () => {
    const rig = creator();
    try {
      rig.applyPose(BUILTIN_POSES['pushup-low']);
      const pose = rig.getJointWorldPositions();
      expect(pose.lElbow!.x).toBeGreaterThan(pose.rElbow!.x);
      expect(pose.lElbow!.z).toBeLessThan(pose.lShoulder!.z);
      expect(pose.rElbow!.z).toBeLessThan(pose.rShoulder!.z);
      expect(pose.lShoulder!.z).toBeGreaterThan(pose.lHip!.z);
    } finally {
      rig.dispose();
    }
  });
  it('applies manual offsets once, even while paused, and uses the new pose after switching', () => {
    const rig = creator();
    try {
      rig.setAnimationState?.({ bodyLoop: 'pose-static', bodyParts: { spinePitch: 12, lKneeBend: 10 } });
      rig.setPlayback?.({ paused: true });
      const spine = rig.root.getObjectByName('spine')!;
      const start = spine.quaternion.clone();
      rig.update(1 / 60, 0);
      const first = spine.quaternion.clone();
      expect((first.angleTo(start) * 180) / Math.PI).toBeCloseTo(12, 3);
      for (let frame = 1; frame < 30; frame++) rig.update(1 / 60, frame / 60);
      expect(first.angleTo(spine.quaternion)).toBeLessThan(1e-5);
      const thigh = rig.root.getObjectByName('lThigh')!;
      const stand = thigh.quaternion.clone();
      rig.applyPose(BUILTIN_POSES['sit-couch-relax']);
      const sit = thigh.quaternion.clone();
      expect(sit.angleTo(stand)).toBeGreaterThan(0.1);
      rig.update(1 / 60, 1);
      expect(thigh.quaternion.angleTo(sit)).toBeLessThan(1e-5);
    } finally {
      rig.dispose();
    }
  });
});

describe('creator wardrobe', () => {
  it.each([
    ['tee', 'jeans'],
    ['hoodie', 'joggers'],
    ['tank', 'shorts'],
  ])('joins %s to %s along a shared skinned waistband', (topStyle, bottomStyle) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle, bottomStyle }, { age: 28, dressState: 'clothed' }), render);
    try {
      const boundary = (name: string) => {
        const geo = (rig.root.getObjectByName(name) as import('three').Mesh).geometry;
        const index = geo.getIndex()!;
        const edge = new Set<string>();
        const vertex = (i: number) =>
          ['position', 'skinIndex', 'skinWeight']
            .map((key) => {
              const a = geo.getAttribute(key);
              return Array.from({ length: a.itemSize }, (_, j) => a.getComponent(i, j)).join(',');
            })
            .join('/');
        const keys = Array.from({ length: geo.getAttribute('position').count }, (_, i) => vertex(i));
        for (let i = 0; i < index.count; i += 3)
          for (let k = 0; k < 3; k++) {
            const key = [keys[index.getX(i + k)], keys[index.getX(i + ((k + 1) % 3))]].sort().join('|');
            if (!edge.delete(key)) edge.add(key);
          }
        return edge;
      };
      const waist = boundary('pelvis_bottoms');
      const shared = [...boundary('torso_clothing')].filter((e) => waist.has(e));
      expect(shared.length).toBeGreaterThan(12);
    } finally {
      rig.dispose();
    }
  });
});
