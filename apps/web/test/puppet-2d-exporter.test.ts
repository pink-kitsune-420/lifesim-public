import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cutoutData } from '../src/lib/export/puppet-2d-exporter';
import { blenderCutout } from '../src/lib/export/blender-cutout';
import { newKey, samplePuppet } from '../src/lib/scene2d/puppet-timeline';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';

it('preserves pivot offsets and skin names in engine coordinates', () => {
  const torso = { name: 'Torso', parent: 'root', left: 295, top: 400, pivot: { x: 384, y: 600 }, width: 180, height: 200, z: 1 };
  const { spine, dragon } = cutoutData([torso, { ...torso, name: 'Head', parent: 'Torso', pivot: { x: 392, y: 410 } }]);
  expect(spine.bones[2]).toEqual({ name: 'Head', parent: 'Torso', x: 8, y: 190 });
  expect(spine.skins.default.Head?.Head).toMatchObject({ type: 'region', x: -7, y: -90 });
  expect(dragon.armature[0]?.bone[2]?.transform.y).toBe(-190);
  execFileSync('python3', ['-c', 'import ast,sys;ast.parse(sys.stdin.read())'], { input: blenderCutout });
});
it('interpolates pose controls and fails closed when wear is unavailable', () => {
  const pal = rigPaletteFromVisualSpec({}, { actorId: 'preview', age: 16, dressState: 'clothed' });
  const a = { ...newKey(), frames: 10, wear: 'uncensored' as const },
    b = { ...newKey(), yaw: 90, pair: true };
  const shot = samplePuppet([a, b], 5, false, pal);
  expect(shot.primary.yawDeg).toBe(45);
  expect(shot.primary.palette.dressState).toBe('clothed');
  expect(samplePuppet([a, b], 10, false, pal).companion).toBeTruthy();
  expect(samplePuppet([a, b], 23, false, pal).primary.yawDeg).toBe(90);
});

import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';
it('raises the wrists for a keyed lift while preserving the active actor and expression', () => {
  const palette = rigPaletteFromVisualSpec({}, { actorId: 'preview', age: 19, dressState: 'clothed' });
  const keys = [newKey(), { ...newKey(), pose: 'lift-lockout', face: 'happy' as const, mouth: 'O' as const }];
  const sample = (frame: number) => samplePuppet(keys, frame, false, palette).primary;
  const joints = (frame: number) => evaluateRig2DFrame({ ...sample(frame), stageWidth: 640, stageHeight: 800, elapsedSeconds: 0 }).joints;
  expect(joints(0).lWrist.y).toBeGreaterThan(joints(0).lShoulder.y);
  expect(joints(15).lWrist.y).toBeLessThan(joints(15).lShoulder.y);
  expect(sample(7).oralState?.lipPurse).toBeGreaterThan(0);
  expect(sample(7).animationState?.face?.smile).toBeLessThan(sample(15).animationState!.face!.smile!);
});
