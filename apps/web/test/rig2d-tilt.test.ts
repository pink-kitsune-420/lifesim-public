import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';

const palette = rigPaletteFromVisualSpec(
  { speciesModel: 'human', hairStyle: 'short', skin: 'warm' } as Parameters<typeof rigPaletteFromVisualSpec>[0],
  { actorId: 'tilt', age: 26, dressState: 'clothed', bodyFrame: 'neutral' } as Parameters<typeof rigPaletteFromVisualSpec>[1],
);
const rig = buildProceduralAnimeRig(palette, resolveArtStyle('soft-anime-cel').render, {});
rig.update(1 / 30, 1);
rig.root.updateMatrixWorld(true);
const joints = rig.getJointWorldPositions();
rig.dispose?.();

describe.each([false, true])('illustrated camera with live joints = %s', (live) => {
  const frame = (pitchDeg: number, yawDeg = 0) =>
    evaluateRig2DFrame({
      pose: BUILTIN_POSES['studio-stand']!,
      palette,
      stageWidth: 800,
      stageHeight: 800,
      liveJoints3D: live ? joints : undefined,
      pitchDeg,
      yawDeg,
    });

  it('projects the mouth up from below and down from above relative to the skull', () => {
    const mouth = (pitch: number) => {
      const f = frame(pitch);
      return (f.anchors.mouth.y - f.joints.head.y) / f.headRadiusPx;
    };
    expect(mouth(4)).toBeCloseTo(0.46, 8);
    expect(mouth(-20)).toBeLessThan(0.22);
    expect(mouth(35)).toBeGreaterThan(0.72);
  });

  it('foreshortens the trunk while preserving the turn and the attachment to the neck', () => {
    const length = (pitch: number) => {
      const f = frame(pitch, -28);
      expect((f.viewYawRad * 180) / Math.PI).toBeCloseTo(-39.9, 1);
      expect((f.headYawRad! * 180) / Math.PI).toBeCloseTo(-28, 8);
      return f.joints.hips.y - f.joints.neck.y;
    };
    expect(length(35)).toBeLessThan(length(4) * 0.91);
    expect(length(-20)).toBeLessThan(length(4) * 0.975);
    for (let p = -20; p < 35; p++) expect(Math.abs(length(p + 1) - length(p))).toBeLessThan(length(4) * 0.02);
  });
});
