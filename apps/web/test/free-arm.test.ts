import { describe, expect, it } from 'vitest';
import { Vector3, type SkinnedMesh } from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { inspectCrossings } from '../src/lib/rig3d/mesh-quality';
const render = resolveArtStyle('soft-anime-cel').render;
const fixtures: Record<string, string>[] = [
  { shoulderPct: '78', armPct: '132', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120', topStyle: 'tee' },
  { shoulderPct: '88', chestPct: '135', chestContourPct: '92', chestStyle: 'developed', bodyFatPct: '60', topStyle: 'hoodie' },
  { shoulderPct: '120', hipPct: '132', legLenPct: '92', calfPct: '120', topStyle: 'tank' },
];
function make(look: Record<string, string>) {
  return buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ shoeStyle: 'sneakers', bottomStyle: 'jeans', ...look }, { actorId: 'hip-motion', age: 32, dressState: 'clothed' }),
    render,
  );
}
describe('fitted sleeves and free arms', () => {
  it.each(fixtures)('clears the side seam and elbow through the bend, reach and swing in $topStyle', (look) => {
    const rig = make(look);
    try {
      const panel = rig.root.getObjectByName('torso_clothing') as SkinnedMesh;
      let t = 0;
      function step(n: number, checks: number[] = []) {
        for (let k = 1; k <= n; k++) {
          rig.update(1 / 60, (t += 1 / 60));
          if (checks.includes(k)) {
            rig.root.updateMatrixWorld(true);
            expect(inspectCrossings(panel, Infinity).count, 'time ' + t).toBe(0);
          }
        }
      }
      rig.setDetailViewDistance!(0.35);
      step(4);
      for (const pose of ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand'] as const) {
        rig.applyPose(BUILTIN_POSES[pose]);
        rig.setAnimationState!({ bodyLoop: 'pose-static' });
        step(34, [34]);
      }
      rig.setAnimationState!({ bodyLoop: 'reaching' });
      step(34, [8]);
      rig.setAnimationState!({ bodyLoop: 'walk' });
      step(45, [5, 15]);
    } finally {
      rig.dispose();
    }
  });
  it('uses the fitted bend during a walk and keeps the wrist moving smoothly through the backward swing', () => {
    const rig = make({ topStyle: 'tee' });
    try {
      rig.setAnimationState!({ bodyLoop: 'walk' });
      const prev = new Vector3();
      let low = Infinity,
        high = -Infinity,
        bend = 0,
        travel = 0;
      for (let k = 1; k <= 180; k++) {
        rig.update(1 / 60, k / 60);
        const j = rig.getJointWorldPositions(),
          wrist = j.lWrist!,
          elbow = j.lElbow!,
          shoulder = j.lShoulder!;
        if (k > 50) {
          const z = wrist.z - shoulder.z;
          low = Math.min(low, z);
          high = Math.max(high, z);
          bend = Math.max(bend, elbow.clone().sub(shoulder).angleTo(wrist.clone().sub(elbow)));
          travel = Math.max(travel, prev.distanceTo(wrist));
        }
        prev.copy(wrist);
      }
      expect(low).toBeLessThan(-0.08);
      expect(high).toBeGreaterThan(0.12);
      expect(bend).toBeLessThan(0.95);
      expect(travel).toBeLessThan(0.025);
    } finally {
      rig.dispose();
    }
  });
});
