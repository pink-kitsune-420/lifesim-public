import { describe, expect, it } from 'vitest';
import { Vector3, type SkinnedMesh } from 'three';
import { BUILTIN_POSES, handlingProfile, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { garmentSourceIndices } from '../src/lib/rig3d/universal-human-data';
import { bandProbe } from '../../../scripts/rig-band-probe.mjs';

const render = resolveArtStyle('soft-anime-cel').render;
const full = { shoulderPct: '88', chestPct: '135', chestContourPct: '92', chestStyle: 'developed', bodyFatPct: '60' };
const reach = {
  heightPct: '82',
  shoulderPct: '78',
  armPct: '132',
  upperArmLenPct: '85',
  forearmLenPct: '115',
  handPct: '80',
  chestPct: '132',
  chestContourPct: '92',
};
const ample = { ...full, heightPct: '82', bodyFatPct: '75', shoulderPct: '78', chestContourPct: '100' };
const fit = { muscleTonePct: '92', bodyFatPct: '12', armPct: '120', chestStyle: 'bound' };
function outfit(topStyle: string, look: Record<string, string> = {}) {
  return rigPaletteFromVisualSpec(
    { topStyle, bottomStyle: 'jeans', shoeStyle: 'sneakers', skin: 'caramel', outfitColor: 'cobalt', ...look },
    { actorId: 'hip-motion', age: 32, dressState: 'clothed' },
  );
}
type Rig = ReturnType<typeof buildProceduralAnimeRig>;
function check(rig: Rig) {
  const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
  const inspect = bandProbe(rig, skin, 'coat');
  return (bind = false) => {
    rig.root.updateMatrixWorld(true);
    const r = inspect(bind);
    // Include the hidden torso and both physical layers on every run.
    expect([r.skin, r.cloth, r.visible]).toEqual([8230, 7096, 5410]);
    expect(
      [r.counts.skin, r.counts.cloth, r.counts.mixed, r.quality.folded, r.quality.slivers, r.quality.degenerate],
      JSON.stringify(r.flagged),
    ).toEqual([0, 0, 0, 0, 0, 0]);
  };
}
describe('Overlapping sleeves and fronts', () => {
  it('keeps the turned blazer lapels facing out', () => {
    const rig = buildProceduralAnimeRig(outfit('blazer'), render);
    try {
      check(rig)(true);
    } finally {
      rig.dispose();
    }
  });
  it('shares each closed edge exactly after repeated opening and closing', () => {
    const rig = buildProceduralAnimeRig(outfit('jacket', ample), render);
    try {
      const g = (rig.root.getObjectByName('torso_clothing') as SkinnedMesh).geometry;
      const ids = garmentSourceIndices(g)!;
      const seam = g.userData.frontSeam as number[];
      const pos = g.getAttribute('position');
      const other = new Map(seam.filter((i) => i < 0).map((i) => [ids[-i - 1]!, -i - 1]));
      const pairs = seam.filter((i) => i > 0 && other.has(ids[i - 1]!));
      expect(pairs.length).toBeGreaterThan(8);
      for (const jacketOpenPct of [0, 55, 100, 0]) {
        rig.adjustments!.set({ jacketOpenPct });
        const gap = Math.max(
          ...pairs.map((i) =>
            new Vector3().fromBufferAttribute(pos, i - 1).distanceTo(new Vector3().fromBufferAttribute(pos, other.get(ids[i - 1]!)!)),
          ),
        );
        if (jacketOpenPct === 0) expect(gap).toBe(0);
        else expect(gap).toBeGreaterThan(0.04);
      }
    } finally {
      rig.dispose();
    }
  });
  it.each([
    ['parka', full, 'sit-couch-relax', 34, 100, 1],
    ['jacket', ample, 'sit-couch-relax', 12, -1, 1],
    ['jacket', reach, 'reaching', 15, 55, 1],
    ['blazer', { shoulderPct: '78', armPct: '132', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120' }, 'walk', 15, 100, 1],
    ['jacket', { ...full, heightPct: '118' }, 'walk', 29, -1, 1],
    ['parka', fit, 'walk', 27, -1, 1],
    ['jacket', ample, 'walk', 35, -1, 1],
    ['jacket', reach, 'squat-deep', 7, 100, 1],
    ['jacket', reach, 'walk', 32, 100, 1],
    ['parka', reach, 'reaching', 8, 100, 2],
    ['blazer', { shoulderPct: '78', armPct: '132', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120' }, 'reaching', 5, 100, 2],
    ['blazer', { shoulderPct: '88', chestPct: '135', chestContourPct: '92', bodyFatPct: '60' }, 'reaching', 16, 100, 2],
    ['jacket', { shoulderPct: '78', armPct: '132', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120' }, 'reaching', 5, 0, 2],
    [
      'jacket',
      { shoulderSlopePct: '-40', armBalancePct: '45', thighBalancePct: '-35', hipDepthPct: '55', chestPct: '90', torsoLenPct: '112' },
      'walk',
      45,
      0,
      1,
    ],
    ['jacket', reach, 'squat-deep', 5, 55, 1, 35, 0],
    ['jacket', { shoulderPct: '120', chestPct: '130', handPct: '110' }, 'sit-couch-relax', 34, 55, 1, 0, 70],
    ['jacket', { shoulderPct: '120', chestPct: '130', handPct: '110' }, 'squat-deep', 12, 55, 1, 100, 100],
  ] as const)(
    'fits the %s over a %o at %s frame %i, opening %i, cycle %i',
    (style, look, goal, frame, opening, cycle, leftCuffPct = 0, rightCuffPct = 0) => {
      const rig = buildProceduralAnimeRig(outfit(style, look), render);
      try {
        rig.setDetailViewDistance!(0.35);
        rig.adjustments!.set({ jacketOpenPct: Math.max(0, opening), leftCuffPct, rightCuffPct });
        const inspect = check(rig);
        let clock = 0,
          n = 0;
        const tick = () => rig.update(1 / 60, (clock += 1 / 60));
        for (let i = 0; i < 4; i++) tick();
        const routine = ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand', 'reaching', 'walk', 'squat-stand'] as const;
        for (let pass = 1; pass <= cycle; pass++)
          for (const pose of routine) {
            if (pose === 'walk' || pose === 'reaching') rig.setAnimationState!({ bodyLoop: pose });
            else {
              rig.applyPose(BUILTIN_POSES[pose]);
              rig.setAnimationState!({ bodyLoop: 'pose-static' });
            }
            const last = pose === 'walk' ? 45 : 34;
            for (let f = 1; f <= last; f++) {
              tick();
              n++;
              rig.root.updateMatrixWorld(true);
              if (opening < 0) rig.adjustments!.set({ jacketOpenPct: Math.abs(((n + 50) % 100) - 50) * 2 });
              if (pass === cycle && pose === goal && f === frame) {
                inspect();
                return;
              }
            }
          }
        throw Error('Target pose was skipped');
      } finally {
        rig.dispose();
      }
    },
    30000,
  );
  const compactHand = {
    heightPct: '82',
    shoulderPct: '78',
    armPct: '132',
    upperArmLenPct: '85',
    forearmLenPct: '115',
    handPct: '80',
    chestPct: '132',
    chestContourPct: '92',
  };
  it.each([
    [{ ...full, heightPct: '118' }, 60, 'right'],
    [compactHand, 16, 'left', 'jacket'],
    [compactHand, 17, 'left', 'parka'],
    [{ heightPct: '114', shoulderPct: '114', upperArmLenPct: '115', forearmLenPct: '85', handPct: '120' }, 11],
    [{ shoulderPct: '78', armPct: '132', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120' }, 9],
    [{ heightPct: '87', shoulderPct: '90', upperArmLenPct: '85', forearmLenPct: '115', handPct: '80' }, 4],
    [{ heightPct: '118', legLenPct: '116', hipPct: '90', footPct: '120' }, 17],
    [full, 24],
    [reach, 17],
    [reach, 78, 'right'],
    [{ shoulderPct: '78', armPct: '132', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120' }, 76, 'right'],
    [ample, 68],
  ] as const)(
    'clears the fitted shoulder on %o during bag motion at frame %d',
    (look, step, hand: 'left' | 'right' = 'left', style: string = 'blazer') => {
      const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
      const pal = outfit(style, look);
      const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, render);
      try {
        if (style !== 'blazer') rig.adjustments!.set({ jacketOpenPct: 55 });
        const dt = profile.seconds / 44;
        let t = 0;
        const tick = () => {
          rig.update(dt, (t += dt));
          rig.root.updateMatrixWorld(true);
        };
        const inspect = check(rig);
        for (let i = 0; i < 4; i++) tick();
        rig.dressing!.handle!('worn', 0.8, () => {});
        for (let i = 1; i <= step; i++) {
          if (i === 51) {
            expect(rig.dressing!.held).toBe(true);
            rig.dressing!.decide!('return');
          }
          tick();
        }
        inspect();
      } finally {
        rig.dispose();
      }
    },
    30000,
  );
  it.each(['left', 'right'] as const)('keeps the loaded %s sleeve off the torso through the carry and turn back', (hand) => {
    const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
    const pal = outfit('blazer', ample);
    const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, render);
    try {
      const dt = profile.seconds / 44;
      let t = 0;
      const tick = () => {
        rig.update(dt, (t += dt));
        rig.root.updateMatrixWorld(true);
      };
      const inspect = check(rig);
      for (let i = 0; i < 4; i++) tick();
      rig.dressing!.handle!('worn', 0.8, () => {});
      for (let step = 1; step <= 53; step++) {
        if (step === 51) {
          expect(rig.dressing!.held).toBe(true);
          rig.dressing!.decide!('return');
        }
        tick();
        if (step === 43 || step === 49 || step === 53) inspect();
      }
    } finally {
      rig.dispose();
    }
  });
  it('lifts the left thumb clear of the bent sleeve as the handle seats', () => {
    const profile = { ...handlingProfile('canvas-tote'), hand: 'left' as const, width: 0.23, height: 0.17, strap: 0.22 };
    const pal = rigPaletteFromVisualSpec({ topStyle: 'blazer', bottomStyle: 'jeans' }, { age: 32, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, render);
    try {
      const dt = profile.seconds / 44;
      let t = 0;
      const tick = () => {
        rig.update(dt, (t += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick();
      rig.dressing!.handle!('worn', 0.8, () => {});
      for (let i = 0; i < 10; i++) tick();
      check(rig)();
    } finally {
      rig.dispose();
    }
  });
  it.each(['jacket', 'parka'])('recreates the exact %s opening from a saved look after spring binding', (topStyle) => {
    const settings = { jacketOpenPct: 22, leftCuffPct: 63 };
    const rig = buildProceduralAnimeRig({ ...outfit(topStyle, full), garmentAdjustments: settings }, render);
    try {
      const g = (rig.root.getObjectByName('torso_clothing') as SkinnedMesh).geometry;
      const p = g.getAttribute('position'),
        n = g.getAttribute('normal');
      const points = p.array.slice(),
        normals = n.array.slice();
      expect(rig.adjustments!.current.jacketOpenPct).toBe(22);
      for (const other of [0, 100, 41]) {
        rig.adjustments!.set({ jacketOpenPct: other });
        expect(points.some((v, i) => v !== p.array[i])).toBe(true);
        rig.adjustments!.set(settings);
        expect(points.filter((v, i) => v !== p.array[i]).length).toBe(0);
        expect(normals.filter((v, i) => v !== n.array[i]).length).toBe(0);
      }
    } finally {
      rig.dispose();
    }
  });
  it('retains the bent sleeve and its normals when a paused zipper is set repeatedly', () => {
    const profile = { ...handlingProfile('canvas-tote'), hand: 'left' as const, width: 0.23, height: 0.17, strap: 0.22 };
    const rig = buildProceduralAnimeRig({ ...outfit('jacket', reach), handlingBag: { profile, stowed: false } }, render);
    try {
      const set = () => rig.adjustments!.set({ jacketOpenPct: 55 });
      set();
      const dt = profile.seconds / 44;
      let t = 0;
      const tick = () => {
        rig.update(dt, (t += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick();
      rig.dressing!.handle('worn', 0.8, () => {});
      for (let i = 0; i < 24; i++) tick();
      const g = (rig.root.getObjectByName('torso_clothing') as SkinnedMesh).geometry;
      const p = g.getAttribute('position'),
        normal = g.getAttribute('normal');
      const prev = p.array.slice(),
        n = normal.array.slice();
      for (let i = 0; i < 4; i++) set();
      let delta = 0;
      for (let i = 0; i < prev.length; i++) delta = Math.max(delta, Math.abs(p.array[i]! - prev[i]!), Math.abs(normal.array[i]! - n[i]!));
      expect(delta).toBeLessThan(1e-6);
    } finally {
      rig.dispose();
    }
  }, 30000);
});
