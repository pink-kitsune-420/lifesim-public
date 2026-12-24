import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, interpolatePose, rigPaletteFromVisualSpec, type PoseId } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { groundPose } from '../src/lib/world/ground-pose';
import { render } from './port-test-utils';

describe('exercise poses in 3D', () => {
  it('rest on the floor instead of hanging over it, wherever you stand and face', () => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 25, dressState: 'clothed' }), render);
    const at = { x: 3, y: 0.2, z: -2, yawRad: 1.1 };
    const moves: [PoseId, PoseId][] = [
      ['pushup-high', 'pushup-low'],
      ['flow-exhale', 'flow-inhale'],
      ['squat-stand', 'squat-deep'],
      ['lift-rack', 'lift-lockout'],
    ];
    for (const [from, to] of moves)
      for (const t of [0, 0.5, 1]) {
        const pose = interpolatePose(BUILTIN_POSES[from], BUILTIN_POSES[to], t);
        rig.root.position.set(at.x, at.y, at.z);
        rig.root.rotation.set(0, at.yawRad, 0, 'YXZ');
        rig.applyPose(pose);
        rig.update?.(1 / 30, 1);
        rig.root.updateMatrixWorld(true);
        const { pitch, lift } = groundPose(rig.getJointWorldPositions(), pose, at);
        rig.root.rotation.x = pitch;
        rig.root.position.y += lift;
        rig.root.updateMatrixWorld(true);
        const j = rig.getJointWorldPositions();
        const feet = Math.min(j.lAnkle!.y, j.rAnkle!.y, j.lKnee!.y, j.rKnee!.y) - at.y;
        const hands = Math.min(j.lWrist!.y, j.rWrist!.y) - at.y;
        expect(feet, `${from} ${t}`).toBeGreaterThan(0.03);
        expect(feet, `${from} ${t}`).toBeLessThan(0.16);
        if (from === 'pushup-high') expect(hands, `hands ${t}`).toBeLessThan(0.16);
        if (from === 'squat-stand' || from === 'lift-rack') expect(pitch).toBe(0);
      }
  });
});
