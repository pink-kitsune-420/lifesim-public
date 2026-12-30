import { describe, it, expect } from 'vitest';
import { chibiLook, characterRigPaletteOf, BUILTIN_POSES } from '@lifesim/bundled';
import { chibiPose, chibiRig, fitChibi } from '../src/lib/rig2d/chibi-rig';
import { freshGait, gaitBody } from '../src/lib/world/gait-body';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';

describe('drawn chibi rig', () => {
  it('trades leg length for a rounder head while keeping the feet on the floor', () => {
    const raw = gaitBody(freshGait(0)),
      initial = structuredClone(raw);
    const a = chibiRig(chibiLook('A', {})),
      b = chibiRig(chibiLook('B', { compact: 100 }));
    expect(a.key).not.toBe(b.key);
    expect(b.height).toBeCloseTo(a.height, 1);
    expect(b.radius).toBeGreaterThan(a.radius);
    expect(b.body.leg).toBeLessThan(a.body.leg);
    for (const rig of [a, b]) {
      const joints = chibiPose(raw, rig, true);
      expect(raw).toEqual(initial);
      expect(joints.lAnkle!.y).toBeCloseTo(raw.lAnkle!.y);
      expect(joints.lAnkle!.x).toBeGreaterThan(joints.lHip!.x);
      for (const yawDeg of [-175, -90, 0, 45, 90])
        for (const figureHeightPx of [60, 360]) {
          const frame = fitChibi(
            evaluateRig2DFrame({
              actorId: 'sample',
              stageWidth: 800,
              stageHeight: 600,
              groundY: 480,
              pose: BUILTIN_POSES['studio-stand']!,
              palette: characterRigPaletteOf(null),
              figureHeightPx,
              yawDeg,
              elapsedSeconds: 0,
              liveJoints3D: joints,
              stageMetres: true,
            }),
            rig,
          );
          expect(frame.headRadiusPx / frame.pxPerMetre).toBeCloseTo(rig.radius, 6);
          expect((480 - frame.joints.lAnkle.y) / frame.pxPerMetre).toBeCloseTo(0.07, 5);
        }
    }
  });
});
