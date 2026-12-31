import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cutoutData, type CutoutAnimation } from '../src/lib/export/puppet-2d-exporter';
import { blenderCutout } from '../src/lib/export/blender-cutout';
import { PUPPET_PRESETS, applyEasing, defaultPuppetKeys, newKey, resolvePuppetAppearance, samplePuppet } from '../src/lib/scene2d/puppet-timeline';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';

it('preserves pivot offsets, skin names and baked motion tracks in engine coordinates', () => {
  const torso = { name: 'Torso', parent: 'root', left: 295, top: 400, pivot: { x: 384, y: 600 }, width: 180, height: 200, z: 1 };
  const anim: CutoutAnimation = {
    fps: 30,
    frames: 15,
    duration: 0.5,
    loop: true,
    tracks: {
      root: [
        { frame: 0, time: 0, rotateDeg: 0, dx: 0, dy: 0 },
        { frame: 14, time: 0.467, rotateDeg: 0, dx: 12, dy: -4 },
      ],
      Torso: [
        { frame: 0, time: 0, rotateDeg: 0, dx: 0, dy: 0 },
        { frame: 14, time: 0.467, rotateDeg: 10, dx: 0, dy: 0 },
      ],
    },
  };
  const { spine, dragon, skeleton } = cutoutData([torso, { ...torso, name: 'Head', parent: 'Torso', pivot: { x: 392, y: 410 } }], undefined, anim);
  expect(spine.bones[2]).toEqual({ name: 'Head', parent: 'Torso', x: 8, y: 190 });
  expect(spine.skins.default.Head?.Head).toMatchObject({ type: 'region', x: -7, y: -90 });
  expect(dragon.armature[0]?.bone[2]?.transform.y).toBe(-190);
  expect((spine.animations as Record<string, unknown>).clip).toBeTruthy();
  expect(dragon.armature[0]?.animation).toHaveLength(1);
  expect(skeleton.animation?.frames).toBe(15);
  expect(blenderCutout).toContain('bpy.app.version < (5, 0, 0)');
  execFileSync('python3', ['-c', 'import ast,sys;ast.parse(sys.stdin.read())'], { input: blenderCutout });
});

it('interpolates pose controls and fails closed when wear is unavailable', () => {
  const pal = rigPaletteFromVisualSpec({}, { actorId: 'preview', age: 16, dressState: 'clothed' });
  const a = { ...newKey(), frames: 10, wear: 'uncensored' as const },
    b = { ...newKey(), yaw: 90, pair: true };
  const shot = samplePuppet([a, b], 5, false, pal);
  expect(shot.primary.yawDeg).toBe(45);
  expect(shot.primary.palette.dressState).toBe('clothed');
  expect(shot.primary.illustration).toBeTruthy();
  expect(samplePuppet([a, b], 10, false, pal).companion).toBeTruthy();
  expect(samplePuppet([a, b], 23, false, pal).primary.yawDeg).toBe(90);
});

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

it('resolves illustrated and chibi looks while yielding chibi when undressed', () => {
  const style = resolveArtStyle('modern-anime');
  const clothed = rigPaletteFromVisualSpec({}, { actorId: 'preview', age: 22, dressState: 'clothed' });
  const undressed = rigPaletteFromVisualSpec({}, { actorId: 'preview', age: 22, dressState: 'basewear' });

  const autoLook = resolvePuppetAppearance(clothed, style, { lookMode: 'auto' });
  expect(['ink', 'cel', 'paint', 'paper', 'pixel']).toContain(autoLook.illustration);
  expect(autoLook.chibiRig).toBeNull();

  const inkLook = resolvePuppetAppearance(clothed, style, { lookMode: 'ink' });
  expect(inkLook.illustration).toBe('ink');

  const chibiRounded = resolvePuppetAppearance(clothed, style, { lookMode: 'chibi-rounded' });
  expect(chibiRounded.chibiRig).toBeTruthy();

  const chibiCompact = resolvePuppetAppearance(clothed, style, { lookMode: 'chibi-compact' });
  expect(chibiCompact.chibiRig).toBeTruthy();
  expect(chibiCompact.chibiRig?.key).not.toBe(chibiRounded.chibiRig?.key);

  const chibiUndressed = resolvePuppetAppearance(undressed, style, { lookMode: 'chibi-rounded' });
  expect(chibiUndressed.chibiRig).toBeNull();
  expect(chibiUndressed.illustration).toBeTruthy();
});

it('applies easing modes and provides valid motion presets', () => {
  expect(applyEasing('hold', 0.5)).toBe(0);
  expect(applyEasing('hold', 1)).toBe(1);
  expect(applyEasing('linear', 0.5)).toBe(0.5);
  expect(applyEasing('ease-in', 0.5)).toBe(0.25);
  expect(applyEasing('ease-out', 0.5)).toBe(0.75);

  const keys = defaultPuppetKeys();
  expect(keys.length).toBeGreaterThanOrEqual(2);
  for (const preset of PUPPET_PRESETS) {
    const pKeys = preset.keys();
    expect(pKeys.length).toBeGreaterThanOrEqual(2);
    for (const k of pKeys) {
      expect(Object.hasOwn(BUILTIN_POSES, k.pose)).toBe(true);
      expect(k.frames).toBeGreaterThan(0);
    }
  }

  const pal = rigPaletteFromVisualSpec({}, { actorId: 'preview', age: 22, dressState: 'clothed' });
  const holdShot = samplePuppet(
    [
      { ...newKey(), frames: 10, yaw: 0, easing: 'hold' },
      { ...newKey(), frames: 10, yaw: 90 },
    ],
    5,
    false,
    pal,
  );
  expect(holdShot.primary.yawDeg).toBe(0);
});
