import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { ComfySource } from '@lifesim/images';
import {
  BUILTIN_POSES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  OPENPOSE_BONES,
  POSE_CATALOG,
  assetStore,
  buildAssetCatalog,
  characterRigPaletteOf,
  interpolatePose,
  openPoseSvgDataUrl,
  openPoseSvgString,
  poseSubjectKey,
  resolvePoseAsset,
} from '../src';

function createCity(seed = 61) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  return Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Sam', pronouns: 'they', age: 25 },
  });
}

describe('2D Articulated Skeleton Rig, OpenPose Templates & ControlNet Pose Hook', () => {
  it('defines canonical 18-keypoint normalized skeletons and smooth interpolation across all poses', () => {
    const poseEntries = Object.entries(BUILTIN_POSES);
    expect(poseEntries.length).toBeGreaterThanOrEqual(16);

    for (const [, pose] of poseEntries) {
      const keys = Object.keys(pose);
      expect(keys.length).toBe(18);
      for (const pt of Object.values(pose)) {
        expect(pt.x).toBeGreaterThanOrEqual(0);
        expect(pt.x).toBeLessThanOrEqual(1);
        expect(pt.y).toBeGreaterThanOrEqual(0);
        expect(pt.y).toBeLessThanOrEqual(1);
      }
    }

    const mid = interpolatePose(BUILTIN_POSES['lift-rack'], BUILTIN_POSES['lift-lockout'], 0.5);
    expect(mid.lWrist.y).toBeLessThan(BUILTIN_POSES['lift-rack'].lWrist.y);
    expect(mid.lWrist.y).toBeGreaterThan(BUILTIN_POSES['lift-lockout'].lWrist.y);

    // Clamps cleanly outside 0..1
    const clampedLo = interpolatePose(BUILTIN_POSES['pushup-high'], BUILTIN_POSES['pushup-low'], -1);
    expect(clampedLo.nose).toEqual(BUILTIN_POSES['pushup-high'].nose);
    const clampedHi = interpolatePose(BUILTIN_POSES['pushup-high'], BUILTIN_POSES['pushup-low'], 2);
    expect(clampedHi.nose).toEqual(BUILTIN_POSES['pushup-low'].nose);

    const svg = openPoseSvgString(BUILTIN_POSES['combat-cross'], 512, 512);
    expect(svg).toContain('fill="#000000"');
    expect(svg.match(/<line /g)?.length).toBe(OPENPOSE_BONES.length);
    expect(openPoseSvgDataUrl(BUILTIN_POSES['combat-cross']).startsWith('data:image/svg+xml')).toBe(true);
  });

  it('registers all POSE_CATALOG templates in buildAssetCatalog, resolves offline fallbacks & upgrades seamlessly with AI art', async () => {
    const g = createCity();
    assetStore.reset();

    const catalog = buildAssetCatalog(g);
    const poses = catalog.filter((e) => e.kind === 'pose');
    expect(poses.length).toBe(POSE_CATALOG.length);

    const offline = resolvePoseAsset('pose.lift-lockout');
    expect(offline.generated).toBe(false);
    expect(offline.templateUrl.startsWith('data:image/svg+xml')).toBe(true);

    const fakePng = 'data:image/png;base64,iVBORw0KGgo=';
    await assetStore.put(poseSubjectKey('pose.lift-lockout'), fakePng);
    const online = resolvePoseAsset('pose.lift-lockout');
    expect(online.generated).toBe(true);
    expect(online.url).toBe(fakePng);

    const gymPal = characterRigPaletteOf(g, g.player.id, 'workout');
    const dojoPal = characterRigPaletteOf(g, g.player.id, 'dojo');
    const kitPal = characterRigPaletteOf(g, g.player.id, 'kitchen');
    const barPal = characterRigPaletteOf(g, g.player.id, 'barista');
    expect(gymPal.outfitKind).toBe('athletic');
    expect(dojoPal.outfitKind).toBe('dojo');
    expect(kitPal.outfitKind).toBe('kitchen');
    expect(barPal.outfitKind).toBe('barista');
    expect(gymPal.hairStyle).toBeTruthy();
    expect(gymPal.expression).toBeTruthy();

    // Verify new everyday-life poses exist in BUILTIN_POSES
    for (const k of [
      'sit-cafe-idle',
      'sit-cafe-sip',
      'sit-desk-type',
      'sit-couch-relax',
      'sit-meditate-in',
      'stand-shower-wash',
      'stand-barista-pour',
      'stand-fold-laundry',
      'stand-paint-stroke',
    ] as const) {
      expect(BUILTIN_POSES[k].nose.x).toBeGreaterThan(0);
    }

    // Unified Character Actor Model works identically for NPCs as for the Player
    const npc = g.presentAt(g.player.location, g.player.id)[0];
    if (npc) {
      const npcPal = characterRigPaletteOf(g, npc.id, 'casual');
      expect(npcPal.actorId).toBe(npc.id);
      expect(npcPal.displayName).toBeTruthy();
      expect(npcPal.skin).toMatch(/^#/);
      expect(npcPal.hairStyle).toBeTruthy();
    }

    assetStore.reset();
  });

  it('wires ControlNet OpenPose nodes in ComfySource.workflow when configured and omits them cleanly when unset', () => {
    const req = {
      key: 'pose-test',
      prompt: 'athletic character locking out barbell',
      negative: 'blurry',
      seed: 42,
      width: 512,
      height: 512,
      pose: { image: 'data:image/png;base64,iVBORw0KGgo=', strength: 0.9 },
    };

    const plain = new ComfySource({ endpoint: 'http://127.0.0.1:8188', checkpoint: 'test.safetensors', steps: 8 });
    const gPlain = plain.workflow(req, undefined, 'lifesim-pose-abc.png');
    expect(gPlain.poseControlNet).toBeUndefined();
    expect(gPlain.sample?.inputs.positive).toEqual(['pos', 0]);

    const withCn = new ComfySource({
      endpoint: 'http://127.0.0.1:8188',
      checkpoint: 'test.safetensors',
      steps: 8,
      controlNetPoseModel: 'control_v11p_sd15_openpose.pth',
    });
    const gCn = withCn.workflow(req, undefined, 'lifesim-pose-abc.png');
    expect(gCn.poseControlNet?.class_type).toBe('ControlNetLoader');
    expect(gCn.poseApply?.class_type).toBe('ControlNetApplyAdvanced');
    expect(gCn.poseApply?.inputs.strength).toBe(0.9);
    expect(gCn.sample?.inputs.positive).toEqual(['poseApply', 0]);
    expect(gCn.sample?.inputs.negative).toEqual(['poseApply', 1]);
  });
});
