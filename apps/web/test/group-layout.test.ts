import { expect, it } from 'vitest';
import * as THREE from 'three';
import { buildProceduralAnimeRig, type Rig3DInstance } from '../src/lib/rig3d';
import { createPairPreview, pairPalettes } from '../src/lib/rig3d/pair-preview';
import { bodyCapsules, capsuleClearance } from '../src/lib/rig3d/body-clearance';
import { createPairDocument, groupLayouts, slotForIndex } from '../src/lib/studio/pair';

function height(actor: Rig3DInstance, names: string[]) {
  let low = Infinity;
  const v = new THREE.Vector3();
  actor.root.updateMatrixWorld(true);
  actor.root.traverseVisible((m) => {
    if (!(m instanceof THREE.SkinnedMesh) || !names.includes(m.name)) return;
    for (const i of new Set<number>(m.geometry.index!.array)) low = Math.min(low, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
  });
  return low;
}
for (const preset of groupLayouts.filter((l) => l.actorCount >= 3))
  it(
    'stages ' + preset.id + ' with support and clearance on the first paused frame',
    () => {
      const rigs: Rig3DInstance[] = [];
      const pair = createPairPreview(pairPalettes({}, 24, 'neutral', 'Rowan'), (p) => {
        const r = buildProceduralAnimeRig(p);
        rigs.push(r);
        return r;
      });
      try {
        const doc = createPairDocument();
        doc.setMany(preset.values);
        const input = {
          values: doc.current,
          paused: true,
          speed: 1,
          overlay: true,
          allowA: false,
          allowB: false,
          gesture: 'custom' as const,
          actorCount: preset.actorCount,
          extraActors: preset.extras,
        };
        const reading = pair.step(input, 0).reading!;
        expect(rigs).toHaveLength(preset.actorCount);
        let gap = Infinity,
          slots: string[] = [];
        for (let i = 0; i < rigs.length; i++) {
          const a = rigs[i]!;
          for (let j = 0; j < i; j++) {
            const c = capsuleClearance(bodyCapsules(rigs[j]!.getJointWorldPositions()), bodyCapsules(a.getJointWorldPositions()))!;
            expect(c.overlaps).toEqual(0);
            if (c.gapMm < gap) {
              gap = c.gapMm;
              slots = [slotForIndex(j), slotForIndex(i)];
            }
          }
          const motion = i < 2 ? preset.values[i === 0 ? 'pair.motionA' : 'pair.motionB'] : preset.extras?.[i - 2]?.motion;
          if (motion === 'kneeling' || motion === 'kneeling-spread' || motion === 'all-fours')
            expect(Math.abs(height(a, ['thigh', 'shin']))).toBeLessThan(0.002);
          expect(Math.abs(height(a, ['shoes']))).toBeLessThan(0.002);
        }
        expect(reading.gapMm).toBeCloseTo(gap, 5);
        expect(reading.slots ?? ['A', 'B']).toEqual(slots);
        if (preset.actorCount === 4) {
          const [c, d] = preset.extras!;
          const collision = pair.step({ ...input, extraActors: [c!, { ...d!, x: c!.x, z: c!.z, motion: c!.motion, turn: c!.turn }] }, 0);
          expect(collision.reading?.slots).toEqual(['C', 'D']);
          expect(collision.reading!.gapMm).toBeLessThan(0);
          expect(collision.contact).toBe(false);
        }
      } finally {
        pair.dispose();
      }
    },
    20000,
  );
