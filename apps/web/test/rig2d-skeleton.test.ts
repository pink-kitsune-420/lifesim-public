import { describe, expect, it, afterEach } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, type RigPalette } from '@lifesim/bundled';
import { BODY_ANIMATION_CATALOG } from '../src/lib/rig3d/animation-catalog';
import type { Rig3DAnimationHook } from '../src/lib/rig3d/mod-hooks';
import {
  evaluateRig2DFrame,
  registerRig2DAttachmentHook,
  resolveRig2DVitals,
  rig2DAttachmentHooksOf,
  unregisterRig2DAttachmentHook,
  viewAngleToYawDeg,
  yawDegToViewAngle,
  type Rig2DViewAngle,
} from '../src/lib/rig2d';

const SAMPLE_PALETTE: RigPalette = {
  skin: '#e8c1a0',
  skinShade: '#c69370',
  hair: '#3d2820',
  top: '#38598b',
  topAccent: '#223859',
  bottom: '#2b3240',
  shoes: '#1d1e24',
  aura: '#4ade80',
  outfitKind: 'casual',
  expression: 'calm',
  frameBlendPct: 50,
  heightScale: 1.02,
  buildScale: 1,
};

afterEach(() => {
  unregisterRig2DAttachmentHook('test.adult.2d');
  unregisterRig2DAttachmentHook('test.sfw.2d');
});

describe('rig2d-skeleton shared 3D->2D pose & animation driver (Phase 3A)', () => {
  it('evaluates every BODY_ANIMATION_CATALOG loop into finite 21-joint frames with distinct poses', () => {
    const idleFrame = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      elapsedSeconds: 0.75,
      animationState: { bodyLoop: 'idle' },
    });

    for (const entry of BODY_ANIMATION_CATALOG) {
      if (!entry.bodyLoop) continue;
      const frame = evaluateRig2DFrame({
        pose: BUILTIN_POSES['lift-rack'],
        palette: SAMPLE_PALETTE,
        stageWidth: 420,
        stageHeight: 260,
        elapsedSeconds: 0.75,
        animationState: { bodyLoop: entry.bodyLoop },
      });

      expect(Object.keys(frame.joints).length).toBe(22);
      for (const pt of Object.values(frame.joints)) {
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
        expect(Number.isFinite(pt.z)).toBe(true);
      }
      for (const bone of Object.values(frame.bones)) {
        expect(bone.lengthPx).toBeGreaterThan(0);
        expect(Number.isFinite(bone.angleRad)).toBe(true);
      }
      expect(frame.bodyLoop).toBe(entry.bodyLoop);
    }

    const seatedFrame = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      elapsedSeconds: 0.75,
      animationState: { bodyLoop: 'seated' },
    });
    expect(Math.abs(seatedFrame.joints.lKnee.y - idleFrame.joints.lKnee.y)).toBeGreaterThan(2);

    const walkA = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      elapsedSeconds: 0.2,
      animationState: { bodyLoop: 'walk' },
    });
    const walkB = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      elapsedSeconds: 0.9,
      animationState: { bodyLoop: 'walk' },
    });
    expect(Math.hypot(walkA.joints.lAnkle.x - walkB.joints.lAnkle.x, walkA.joints.lAnkle.y - walkB.joints.lAnkle.y)).toBeGreaterThan(1);
  });

  it('supports front, three-quarter, side, three-quarter-back, and back views with proper drawOrder', () => {
    const angles: Rig2DViewAngle[] = ['front', 'three-quarter', 'side', 'three-quarter-back', 'back'];
    for (const viewAngle of angles) {
      const yaw = viewAngleToYawDeg(viewAngle);
      expect(yawDegToViewAngle(yaw)).toBe(viewAngle);
      const frame = evaluateRig2DFrame({
        pose: BUILTIN_POSES['lift-rack'],
        palette: SAMPLE_PALETTE,
        stageWidth: 420,
        stageHeight: 260,
        viewAngle,
      });
      expect(frame.isBackView).toBe(viewAngle === 'back' || viewAngle === 'three-quarter-back');
      expect(frame.isSideView).toBe(viewAngle === 'side');
      if (viewAngle === 'back' || viewAngle === 'three-quarter-back') {
        expect(frame.drawOrder[frame.drawOrder.length - 1]).toBe('back-hair');
      } else {
        expect(frame.drawOrder[0]).toBe('back-hair');
      }
    }

    const lookBack = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      viewAngle: 'three-quarter-back',
      posePreset: 'look-back',
    });
    expect(lookBack.lookBackActive).toBe(true);
  });

  it('resolves live game health, vitals, and physique metrics into Rig2DVitalsState and Chibi proportions', () => {
    const vitals = resolveRig2DVitals({
      ...SAMPLE_PALETTE,
      energyPct: 18,
      exertionPct: 85,
      sweat: true,
      stressPct: 80,
      hygienePct: 22,
      hydrationPct: 90,
      flushPct: 0.72,
      arousalDilate: 0.85,
      bodyFatPct: 15,
      muscleTonePct: 82,
      bandage: true,
      flowAura: true,
    });
    expect(vitals.tiredness).toBeGreaterThan(0.5);
    expect(vitals.sweatStrength).toBeGreaterThan(0.65);
    expect(vitals.stressCue).toBeGreaterThan(0.5);
    expect(vitals.unkempt).toBeGreaterThan(0.4);
    expect(vitals.flushStrength).toBeGreaterThan(0.65);
    expect(vitals.pupilDilation).toBeGreaterThan(0.75);
    expect(vitals.absDef).toBeGreaterThan(0.5);
    expect(vitals.bandage).toBe(true);
    expect(vitals.flowAura).toBe(true);

    const anime = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      representationMode: 'anime',
    });
    const chibi = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      representationMode: 'chibi',
    });
    expect(chibi.headRadiusPx).toBeGreaterThan(anime.headRadiusPx * 1.3);
  });

  it('projects live 3D JointWorldMap snapshots directly into 2D frames', () => {
    const liveJoints3D = {
      neck: new THREE.Vector3(0, 1.42, 0),
      head: new THREE.Vector3(0, 1.58, 0.02),
      nose: new THREE.Vector3(0, 1.56, 0.11),
      lShoulder: new THREE.Vector3(0.19, 1.38, 0),
      lElbow: new THREE.Vector3(0.28, 1.12, 0.05),
      lWrist: new THREE.Vector3(0.32, 0.88, 0.12),
      rShoulder: new THREE.Vector3(-0.19, 1.38, 0),
      rElbow: new THREE.Vector3(-0.28, 1.12, 0.05),
      rWrist: new THREE.Vector3(-0.32, 0.88, 0.12),
      lHip: new THREE.Vector3(0.11, 0.92, 0),
      lKnee: new THREE.Vector3(0.12, 0.5, 0.04),
      lAnkle: new THREE.Vector3(0.12, 0.08, 0),
      rHip: new THREE.Vector3(-0.11, 0.92, 0),
      rKnee: new THREE.Vector3(-0.12, 0.5, 0.04),
      rAnkle: new THREE.Vector3(-0.12, 0.08, 0),
    };

    const front = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      yawDeg: 0,
      liveJoints3D,
    });
    const side = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      yawDeg: 90,
      liveJoints3D,
    });

    expect(front.joints.head.y).toBeLessThan(front.joints.hips.y);
    expect(front.joints.hips.y).toBeLessThan(front.joints.lAnkle.y);
    // In front view shoulders are widely separated horizontally; in side view they overlap closely.
    const frontShSpan = Math.abs(front.joints.lShoulder.x - front.joints.rShoulder.x);
    const sideShSpan = Math.abs(side.joints.lShoulder.x - side.joints.rShoulder.x);
    expect(frontShSpan).toBeGreaterThan(sideShSpan * 3);
  });

  it('syncs external Rig3DAnimationHook clips and oral/facial states into 2D dynamics', () => {
    const modHook: Rig3DAnimationHook = {
      id: 'mod.test.rhythm',
      label: 'Test Rhythm',
      category: 'contact',
      bodyLoop: 'kneeling-spread',
      oralAction: 'kiss',
      contactSite: 'pelvis',
    };
    const frame = evaluateRig2DFrame({
      pose: BUILTIN_POSES['lift-rack'],
      palette: SAMPLE_PALETTE,
      stageWidth: 420,
      stageHeight: 260,
      elapsedSeconds: 0.4,
      animationState: { activeModAnimationId: 'mod.test.rhythm' },
      oralState: { action: 'lick', lipPurse: 0.68 },
      modAnimations: [modHook],
    });
    expect(frame.bodyLoop).toBe('kneeling-spread');
    expect(frame.face.pout).toBeGreaterThan(0.5);
    expect(frame.face.tongueOut).toBeGreaterThan(0.4);
    expect(Math.abs(frame.dynamics.swingAngleRad)).toBeGreaterThan(0.05);
  });

  it('enforces fail-closed 18+ gating on registerRig2DAttachmentHook', () => {
    registerRig2DAttachmentHook({
      id: 'test.sfw.2d',
      adultOnly: false,
      draw: () => {},
    });
    registerRig2DAttachmentHook({
      id: 'test.adult.2d',
      adultOnly: true,
      draw: () => {},
    });

    const minorHooks = rig2DAttachmentHooksOf({ includeAdult: true, actorAge: 17 });
    expect(minorHooks.some((h) => h.id === 'test.sfw.2d')).toBe(true);
    expect(minorHooks.some((h) => h.id === 'test.adult.2d')).toBe(false);

    const safeDefault = rig2DAttachmentHooksOf({ includeAdult: false, actorAge: 24 });
    expect(safeDefault.some((h) => h.id === 'test.adult.2d')).toBe(false);
  });
});

it('keeps torso depth in profile without moving the projected pins', () => {
  const at = (yawDeg: number) =>
    evaluateRig2DFrame({
      pose: BUILTIN_POSES['studio-stand']!,
      palette: SAMPLE_PALETTE,
      stageWidth: 640,
      stageHeight: 480,
      figureHeightPx: 336,
      groundY: 420,
      centerX: 300,
      yawDeg,
      elapsedSeconds: 0,
    });
  const front = at(0),
    side = at(90);
  expect(side.shoulderWidthPx).toBeGreaterThan(front.shoulderWidthPx * 0.55);
  expect(side.hipWidthPx).toBeGreaterThan(front.hipWidthPx * 0.6);
  expect(side.waistWidthPx).toBeGreaterThan(30);
  expect(Math.abs(side.joints.lShoulder.x - side.joints.rShoulder.x)).toBeLessThan(side.shoulderWidthPx / 2);
});
