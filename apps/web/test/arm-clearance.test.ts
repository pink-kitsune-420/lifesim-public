import { describe, expect, it } from 'vitest';
import { Vector3, type SkinnedMesh } from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

describe('projected arms through a bend', () => {
  it.each([
    {},
    { heightPct: '82', legLenPct: '84', thighPct: '115' },
    { heightPct: '118', handPct: '120' },
    { shoulderPct: '78', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120', armPct: '132' },
  ])('keeps the hands on opposite sides of a symmetrical forward reach for %j', (look) => {
    const palette = rigPaletteFromVisualSpec(look, { age: 30, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(palette, resolveArtStyle('soft-anime-cel').render);
    try {
      const mesh = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
      const { skinIndex, skinWeight } = mesh.geometry.attributes;
      const hands: { sign: number; vertex: number }[] = [];
      for (let i = 0; i < skinIndex!.count; i++) {
        for (let j = 0; j < 4; j++) {
          if (skinWeight!.getComponent(i, j) < 0.5) continue;
          const bone = mesh.skeleton.bones[skinIndex!.getComponent(i, j)]!.name;
          if (/^[lr](Hand|Index|Middle|Thumb|Ring|Pinky)/.test(bone)) {
            hands.push({ sign: bone[0] === 'l' ? 1 : -1, vertex: i });
            break;
          }
        }
      }
      expect(hands.length).toBeGreaterThan(100);
      let time = 0;
      const v = new Vector3();
      let clearance = Infinity;
      for (const pose of ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand'] as const) {
        rig.applyPose(BUILTIN_POSES[pose]);
        for (let frame = 0; frame < 34; frame++) {
          rig.update(1 / 60, (time += 1 / 60));
          rig.root.updateMatrixWorld(true);
          if (pose !== 'squat-deep') continue;
          // The seated pose is asymmetric. One hand may still be across
          // the centreline, but the two hand surfaces must stay apart.
          let left = Infinity,
            right = Infinity;
          for (const { sign, vertex } of hands) {
            const x = mesh.getVertexPosition(vertex, v).x;
            if (sign === 1) left = Math.min(left, x);
            else right = Math.min(right, -x);
          }
          clearance = Math.min(clearance, left + right);
          if (frame === 33) expect(Math.min(left, right)).toBeGreaterThan(0.001);
        }
        if (pose === 'squat-deep') {
          const j = rig.getJointWorldPositions();
          for (const s of ['l', 'r'] as const) {
            const shoulder = j[`${s}Shoulder`]!,
              elbow = j[`${s}Elbow`]!,
              wrist = j[`${s}Wrist`]!;
            expect(wrist.y).toBeGreaterThan(elbow.y);
            expect(wrist.z).toBeGreaterThan(elbow.z);
            expect(elbow.z).toBeGreaterThan(shoulder.z);
            expect(Math.abs(elbow.x)).toBeGreaterThan(Math.abs(shoulder.x));
          }
        }
      }
      expect(clearance).toBeGreaterThan(0.001);
    } finally {
      rig.dispose();
    }
  });
});
