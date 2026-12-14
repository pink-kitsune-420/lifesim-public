import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { BUILTIN_POSES, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';

describe('retargeted weight-bearing poses', () => {
  it.each([
    {},
    { heightPct: '82', legLenPct: '84', thighPct: '115', footPct: '80' },
    { heightPct: '118', legLenPct: '116', hipPct: '90', footPct: '120' },
  ])('keeps fitted ankle height and levels both soles through repeated bends for %j', (look) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec(look, { age: 34, dressState: 'clothed' }), render);
    try {
      rig.root.position.set(-0.25, 0.3, -0.45);
      rig.root.rotation.y = 0.7;
      rig.root.updateMatrixWorld(true);
      const ankles = ['lFoot', 'rFoot'].map((n) => rig.root.getObjectByName(n)!);
      const point = new Vector3(),
        q = new Quaternion();
      const y = () => Math.min(...ankles.map((b) => rig.root.worldToLocal(b.getWorldPosition(point)).y));
      const fitted = y();
      let clock = 0,
        drift = 0;
      for (const pose of ['squat-stand', 'squat-deep', 'squat-stand', 'squat-deep', 'squat-stand'] as const) {
        rig.applyPose(BUILTIN_POSES[pose]);
        for (let i = 1; i <= 34; i++) {
          rig.update(1 / 60, (clock += 1 / 60));
          rig.root.updateMatrixWorld(true);
          drift = Math.max(drift, Math.abs(y() - fitted));
        }
        for (const ankle of ankles) {
          const up = point.set(0, 1, 0).applyQuaternion(ankle.getWorldQuaternion(q));
          expect(up.y).toBeGreaterThan(0.995);
        }
      }
      expect(drift).toBeLessThan(0.002);
    } finally {
      rig.dispose();
    }
  });
});

describe('standing lean', () => {
  it('hinges more on a short trunk without sliding the feet or losing the requested rib angle', () => {
    const subjects = ['82', '118'].map((heightPct) =>
      buildProceduralAnimeRig(rigPaletteFromVisualSpec({ heightPct }, { age: 32, dressState: 'clothed' }), render),
    );
    try {
      const feet = subjects.map((rig) => ['lFoot', 'rFoot'].map((name) => rig.root.getObjectByName(name)!));
      const start = feet.map((row) => row.map(() => new Vector3()));
      let drift = 0,
        peak = 0,
        direction = 0,
        difference = 0;
      for (const rig of subjects) rig.setAnimationState!({ bodyLoop: 'leaning' });
      for (let frame = 1; frame <= 190; frame++) {
        for (const [i, rig] of subjects.entries()) {
          rig.update(1 / 60, frame / 60);
          rig.root.updateMatrixWorld(true);
          for (const [k, foot] of feet[i]!.entries()) {
            const origin = start[i]![k]!;
            if (frame === 40) foot.getWorldPosition(origin);
            if (frame > 40) drift = Math.max(drift, foot.getWorldPosition(new Vector3()).distanceTo(origin));
          }
        }
        if (frame <= 40) continue;
        const [a, b] = subjects.map((rig) => rig.root.getObjectByName('chest')!.getWorldQuaternion(new Quaternion()));
        peak = Math.max(peak, new Vector3(0, 1, 0).applyQuaternion(a!).z);
        direction = Math.max(direction, a!.angleTo(b!));
        const [short, long] = subjects.map((rig) => rig.root.getObjectByName('hips')!.rotation.x);
        difference = Math.max(difference, short! - long!);
      }
      expect(peak).toBeGreaterThan(0.23);
      expect(direction).toBeLessThan(0.001);
      expect(difference).toBeGreaterThan(0.01);
      expect(drift).toBeLessThan(0.00001);
    } finally {
      for (const rig of subjects) rig.dispose();
    }
  });
});
