import { describe, it, expect } from 'vitest';
import { Vector3, type Object3D } from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

const render = resolveArtStyle('soft-anime-cel').render;
function hand(root: Object3D, side: string) {
  const joint = (n: string) => root.getObjectByName(side + n)!.getWorldPosition(new Vector3());
  const dir = (a: string, b: string) => joint(a).sub(joint(b)).normalize();
  const fwd = dir('Middle1', 'Hand');
  const thumb = dir('Thumb2', 'Thumb1');
  return {
    thumb: (thumb.angleTo(fwd) * 180) / Math.PI,
    fan: (dir('Pinky2', 'Pinky1').angleTo(dir('Index2', 'Index1')) * 180) / Math.PI,
    bend: (fwd.angleTo(dir('Hand', 'Forearm')) * 180) / Math.PI,
  };
}
describe('Resting hands', () => {
  it.each([{}, { handPct: '80', frameBlendPct: '100' }, { handPct: '120', forearmLenPct: '114' }])(
    'unloads the wrist and brings the thumb and outer fingers in from a wide gesture %j',
    (look) => {
      const rig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ ...look, topStyle: 'tee', bottomStyle: 'jeans' }, { age: 32, dressState: 'clothed' }),
        render,
      );
      let time = 0;
      function settle(pose: 'open' | 'relaxed', loop: 'pose-static' | 'walk' = 'pose-static') {
        rig.setAnimationState!({ bodyLoop: loop, leftHandPose: pose, rightHandPose: pose });
        for (let i = 0; i < 40; i++) rig.update(1 / 60, (time += 1 / 60));
        rig.root.updateMatrixWorld(true);
        return ['l', 'r'].map((side) => hand(rig.root, side));
      }
      try {
        rig.applyPose(BUILTIN_POSES['squat-stand']!);
        const open = settle('open');
        const rest = settle('relaxed');
        const walk = settle('relaxed', 'walk');
        for (let i = 0; i < 2; i++) {
          for (const v of [rest[i]!, walk[i]!]) {
            expect(v.bend).toBeLessThan(7);
            expect(v.thumb).toBeGreaterThan(24);
            expect(v.thumb).toBeLessThan(47);
            expect(v.fan).toBeLessThan(open[i]!.fan * 0.65);
            expect(v.fan).toBeGreaterThan(3);
          }
          expect(rest[i]!.thumb).toBeCloseTo(walk[i]!.thumb, 0);
        }
        const again = settle('open');
        for (let i = 0; i < 2; i++) {
          expect(again[i]!.thumb).toBeCloseTo(open[i]!.thumb, 0);
          expect(again[i]!.fan).toBeCloseTo(open[i]!.fan, 0);
        }
      } finally {
        rig.dispose();
      }
    },
  );
});

describe('Hand proportions', () => {
  it('keeps the knuckle fan and thumb reach independent of the height and build axes', () => {
    const read = (heightPct: string, buildPct: string, handPct: string) => {
      const rig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ heightPct, buildPct, handPct, topStyle: 'jacket' }, { age: 32, dressState: 'clothed' }),
        render,
      );
      try {
        return ['l', 'r'].map((side) => {
          const joint = (name: string) => rig.root.getObjectByName(side + name)!.position;
          const length = joint('Middle1').length();
          const width = joint('Pinky1').distanceTo(joint('Index1'));
          const thumb = joint('Thumb2').length();
          return { length, width: width / length, thumb: thumb / length };
        });
      } finally {
        rig.dispose();
      }
    };
    const base = read('100', '100', '100');
    for (const [height, build] of [
      ['114', '90'],
      ['87', '110'],
    ] as const) {
      const small = read(height, build, '80'),
        large = read(height, build, '120');
      for (const i of [0, 1]) {
        for (const size of [small[i]!, large[i]!]) {
          expect(size.width).toBeCloseTo(base[i]!.width, 4);
          expect(size.thumb).toBeCloseTo(base[i]!.thumb, 4);
        }
        expect(large[i]!.length / small[i]!.length).toBeCloseTo(1.5, 4);
      }
    }
  });
});
