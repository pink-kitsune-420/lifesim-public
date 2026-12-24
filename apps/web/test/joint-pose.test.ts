import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { fallenJoints } from '../src/lib/world/fallen-pose';
import { fightBody, type Stance } from '../src/lib/world/fight-body';

const stance = (o: Partial<Stance>): Stance => ({
  phase: 'ready',
  k: 0,
  stroke: 'high',
  guard: 'none',
  up: 0,
  stride: 0,
  pace: 0,
  weapon: { look: 'steel', reach: 0.9 },
  shield: true,
  ...o,
});
const build = (look: Record<string, string> = {}) => buildProceduralAnimeRig(rigPaletteFromVisualSpec(look, { actorId: 'joints', age: 30 }));

describe('a 3D body posed from joints', () => {
  const rig = build();
  let clock = 0;
  const hold = (joints: Parameters<NonNullable<typeof rig.applyJoints>>[0], toes = {}) => {
    for (let i = 0; i < 40; i++) {
      expect(rig.applyJoints!(joints, { toes, quick: true })).toBe(true);
      rig.setAnimationState!({ bodyLoop: 'pose-static' });
      rig.update!(1 / 60, (clock += 1 / 60));
    }
    rig.root.updateMatrixWorld(true);
    return rig.getJointWorldPositions();
  };
  type P = { x: number; y: number; z: number };
  const way = (a: P, b: P) => {
    const n = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    return { x: (b.x - a.x) / n, y: (b.y - a.y) / n, z: (b.z - a.z) / n };
  };
  const apart = (a: P, b: P) => Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));

  it('points every limb the way the joints do, on the ground', () => {
    for (const body of [
      fightBody(stance({})),
      fightBody(stance({ phase: 'windup', k: 1, stroke: 'side' })),
      fightBody(stance({ phase: 'swing', k: 1, stroke: 'thrust' })),
      fightBody(stance({ phase: 'reel', k: 0.25 })),
      fightBody(stance({ phase: 'down', k: 1 })),
    ]) {
      const got = hold(body.joints as never, body.toes);
      for (const [a, b, most] of [
        ['lKnee', 'lAnkle', 0.35],
        ['rKnee', 'rAnkle', 0.35],
        ['lHip', 'lKnee', 0.35],
        ['rHip', 'rKnee', 0.35],
        ['rElbow', 'rWrist', 0.5],
        ['lShoulder', 'rShoulder', 0.35],
      ] as const)
        expect(apart(way(got[a]!, got[b]!), way(body.joints[a]!, body.joints[b]!)), `${a} to ${b}`).toBeLessThan(most);
      expect(Math.min(got.lAnkle!.y, got.rAnkle!.y)).toBeGreaterThan(0.02);
      expect(Math.min(got.lAnkle!.y, got.rAnkle!.y)).toBeLessThan(0.16);
    }
  });

  it('lies flat on its back or its face, with nothing in the ground', () => {
    for (const prone of [false, true]) {
      const got = hold(fallenJoints(prone));
      const heights = [got.neck!, got.lShoulder!, got.rShoulder!, got.lHip!, got.rHip!, got.lWrist!, got.rWrist!, got.lAnkle!].map((p) => p.y);
      expect(Math.max(...heights)).toBeLessThan(0.3);
      expect(Math.min(...heights)).toBeGreaterThan(0);
      expect(Math.sign(got.nose!.y - got.head!.y)).toBe(prone ? -1 : 1);
    }
    rig.dispose();
  });

  it('says so when a body has no legs to pose', () => {
    const merfolk = build({ speciesModel: 'merfolk' });
    expect(merfolk.applyJoints!(fallenJoints(false))).toBe(false);
    merfolk.dispose();
  });
});
