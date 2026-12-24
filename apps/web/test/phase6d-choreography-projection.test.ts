import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, registerEditionAddon, rigPaletteFromVisualSpec, setEditionAddonEnabled, unregisterEditionAddon } from '@lifesim/bundled';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';
import { wrapArmPole } from '../src/lib/rig3d/limb-ik';
import {
  applyProjectedHandTargetsToRig2DFrame,
  ChoreographyRegistry,
  ChoreographySession,
  defaultChoreographyRegistry,
  projectChoreographyTo2D,
  registerPlatonicActivityGraphs,
  solveChoreographyTick,
  type ActivityGraph,
} from '../src/lib/rig3d/choreography';

describe('Phase 6D — 3D-to-Rig2D projection & shared ChoreographySession runtime', () => {
  it('projects solved 3D actors deterministically with back-to-front depth sorting across N=2,4,6', () => {
    for (const n of [2, 4, 6]) {
      const actors = Array.from({ length: n }, (_, i) => {
        const ang = (i * Math.PI * 2) / n;
        return {
          slotId: String.fromCharCode(65 + i),
          position: [Math.cos(ang) * 0.9, 0, Math.sin(ang) * 0.9] as [number, number, number],
          yawRad: Math.atan2(-Math.cos(ang), -Math.sin(ang)),
          allowContact: true,
          age: 26,
        };
      });
      const solved = solveChoreographyTick({ actors, timeSeconds: 0.25 });
      const front = projectChoreographyTo2D(solved, { stageWidth: 1280, stageHeight: 720, cameraYawRad: 0 });
      expect(front.actors).toHaveLength(n);
      for (let i = 1; i < front.actors.length; i++) {
        expect(front.actors[i]!.depthZ).toBeGreaterThanOrEqual(front.actors[i - 1]!.depthZ - 1e-4);
      }
      for (const a of front.actors) {
        expect(Number.isFinite(a.screenX)).toBe(true);
        expect(Number.isFinite(a.groundY)).toBe(true);
        expect(Number.isFinite(a.yawDeg)).toBe(true);
        expect(a.scaleFactor).toBeGreaterThanOrEqual(0.72);
        expect(a.scaleFactor).toBeLessThanOrEqual(1.28);
      }
      // Rotating camera by 90° shifts yawDeg relative to camera & produces a valid distinct ordering.
      const side = projectChoreographyTo2D(solved, { stageWidth: 1280, stageHeight: 720, cameraYawRad: Math.PI / 2 });
      expect(side.actors).toHaveLength(n);
      expect(side.actorMap.A?.yawDeg).not.toBeCloseTo(front.actorMap.A?.yawDeg ?? 0, 1);
    }
  });

  it('applies projected 2D hand targets via 2-bone IK preserving exact bone lengths and zero NaN', () => {
    const palette = rigPaletteFromVisualSpec(
      { speciesModel: 'human', topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
      { actorId: 'p6d-ik', age: 26, bodyFrame: 'neutral', dressState: 'clothed' },
    );
    const frame = evaluateRig2DFrame({
      actorId: 'p6d-ik',
      pose: BUILTIN_POSES['squat-stand'],
      palette,
      stageWidth: 800,
      stageHeight: 600,
      centerX: 400,
      groundY: 540,
      figureHeightPx: 320,
      yawDeg: 18,
      representationMode: 'anime',
      showVitalsFx: false,
      elapsedSeconds: 0,
    });
    const l1Orig = Math.hypot(frame.joints.lElbow.x - frame.joints.lShoulder.x, frame.joints.lElbow.y - frame.joints.lShoulder.y);
    const l2Orig = Math.hypot(frame.joints.lWrist.x - frame.joints.lElbow.x, frame.joints.lWrist.y - frame.joints.lElbow.y);

    const session = new ChoreographySession();
    expect(
      session.startGraph('base.hug', [
        { actorId: 'a', age: 26, allowContact: true, position: [-0.3, 0, 0], yawRad: Math.PI / 2 },
        { actorId: 'b', age: 26, allowContact: true, position: [0.3, 0, 0], yawRad: -Math.PI / 2 },
      ]),
    ).toBe(true);
    const proj = session.project2D({ stageWidth: 800, stageHeight: 600, originX: 400, groundY: 540, baseFigureHeightPx: 320 })!;
    const aProj = proj.actors.find((a) => a.actorId === 'a')!;
    expect(aProj.leftHandTarget2D).not.toBeNull();

    // Test both reachable target and far out-of-reach target.
    const solvedFrame = applyProjectedHandTargetsToRig2DFrame(frame, {
      ...aProj,
      leftHandTarget2D: { x: frame.joints.lShoulder.x + 999, y: frame.joints.lShoulder.y - 999, pose: 'palm-rest' },
      rightHandTarget2D: { x: frame.joints.rShoulder.x + 15, y: frame.joints.rShoulder.y + 15, pose: 'open' },
    });

    const l1New = Math.hypot(
      solvedFrame.joints.lElbow.x - solvedFrame.joints.lShoulder.x,
      solvedFrame.joints.lElbow.y - solvedFrame.joints.lShoulder.y,
    );
    const l2New = Math.hypot(solvedFrame.joints.lWrist.x - solvedFrame.joints.lElbow.x, solvedFrame.joints.lWrist.y - solvedFrame.joints.lElbow.y);
    expect(l1New).toBeCloseTo(l1Orig, 1);
    expect(l2New).toBeCloseTo(l2Orig, 1);
    expect(Number.isFinite(solvedFrame.joints.lWrist.x)).toBe(true);
    expect(Number.isFinite(solvedFrame.joints.rWrist.y)).toBe(true);
  });

  it('supports dynamic N-actor add/remove, instant consent withdrawal, and multi-actor minor blocking', () => {
    const reg = new ChoreographyRegistry();
    registerPlatonicActivityGraphs(reg);
    const session = new ChoreographySession();

    expect(
      session.startGraph(
        'base.crowd-mingle',
        [
          { actorId: 'p1', age: 25, allowContact: true, position: [0, 0, 0], yawRad: 0 },
          { actorId: 'p2', age: 25, allowContact: true, position: [1, 0, 0], yawRad: 0 },
          { actorId: 'p3', age: 25, allowContact: true, position: [-1, 0, 0], yawRad: 0 },
        ],
        { registry: reg, roomId: 'living-room' },
      ),
    ).toBe(true);
    expect(session.participants).toHaveLength(3);
    expect(session.addParticipant({ actorId: 'p4', age: 25, allowContact: false, position: [0, 0, 0], yawRad: 0 })).toBe(true);
    expect(session.addParticipant({ actorId: 'p5', age: 25, allowContact: false, position: [0, 0, 0], yawRad: 0 })).toBe(true);
    expect(session.addParticipant({ actorId: 'p6', age: 25, allowContact: false, position: [0, 0, 0], yawRad: 0 })).toBe(true);
    expect(session.participants).toHaveLength(6);
    expect(session.removeParticipant('p6')).toBe(true);
    expect(session.participants).toHaveLength(5);

    // Instant consent withdrawal drops active contact constraints synchronously.
    expect(
      session.startGraph('base.hug', [
        { actorId: 'a', age: 25, allowContact: true, position: [-0.3, 0, 0], yawRad: Math.PI / 2 },
        { actorId: 'b', age: 25, allowContact: true, position: [0.3, 0, 0], yawRad: -Math.PI / 2 },
      ]),
    ).toBe(true);
    expect(session.lastResult!.activeConstraintCount).toBe(1);
    session.setConsent('a', false);
    expect(session.lastResult!.activeConstraintCount).toBe(0);
    expect(session.lastResult!.droppedConstraintCount).toBeGreaterThanOrEqual(1);

    // Adult graph blocked if ANY participant is under 18.
    const adultGraph: ActivityGraph = {
      id: 'test.adult-trio',
      version: 1,
      label: 'Adult Trio',
      category: 'intimate-18+',
      adultOnly: true,
      minActors: 3,
      maxActors: 3,
      roles: [
        { roleId: 'a', label: 'A', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false, adultOnly: true },
        { roleId: 'b', label: 'B', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false, adultOnly: true },
        { roleId: 'c', label: 'C', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false, adultOnly: true },
      ],
      constraints: [],
      handGrips: [],
      gaze: [],
    };
    defaultChoreographyRegistry.register(adultGraph, 'test-6d');
    const addonId = 'test.phase6d.addon';
    registerEditionAddon({ id: addonId, label: 'Test Addon', description: 'Test', ageGate: 18 });
    setEditionAddonEnabled(addonId, true);
    try {
      expect(
        session.startGraph(
          'test.adult-trio',
          [
            { actorId: 'a', age: 25, allowContact: false, position: [0, 0, 0], yawRad: 0 },
            { actorId: 'b', age: 25, allowContact: false, position: [1, 0, 0], yawRad: 0 },
            { actorId: 'c', age: 17, allowContact: false, position: [-1, 0, 0], yawRad: 0 },
          ],
          { includeAdult: true },
        ),
      ).toBe(false);
      expect(
        session.startGraph(
          'test.adult-trio',
          [
            { actorId: 'a', age: 25, allowContact: false, position: [0, 0, 0], yawRad: 0 },
            { actorId: 'b', age: 25, allowContact: false, position: [1, 0, 0], yawRad: 0 },
            { actorId: 'c', age: 22, allowContact: false, position: [-1, 0, 0], yawRad: 0 },
          ],
          { includeAdult: true },
        ),
      ).toBe(true);
    } finally {
      defaultChoreographyRegistry.unregister('test.adult-trio');
      unregisterEditionAddon(addonId);
    }
  });

  it('separates over-under base.hug grips vertically, flares wrapArmPole outward, and bends both 2D elbows downward', () => {
    const session = new ChoreographySession();
    expect(
      session.startGraph('base.hug', [
        { actorId: 'lead', age: 26, allowContact: true, position: [-0.24, 0, 0], yawRad: Math.PI / 2 },
        { actorId: 'partner', age: 26, allowContact: true, position: [0.24, 0, 0], yawRad: -Math.PI / 2 },
      ]),
    ).toBe(true);
    const a = session.lastResult!.actorMap.A!;
    const b = session.lastResult!.actorMap.B!;
    expect(a.leftHandTarget).not.toBeNull();
    expect(b.leftHandTarget).not.toBeNull();
    // Over-under separation: partner's upper-back grips sit >= 0.16 m higher than lead's lower-back grips.
    expect(b.leftHandTarget!.position[1] - a.leftHandTarget!.position[1]).toBeGreaterThanOrEqual(0.16);
    expect(b.rightHandTarget!.position[1] - a.rightHandTarget!.position[1]).toBeGreaterThanOrEqual(0.16);
    // Lateral non-crossing separation: left & right hands sit on opposite Z flanks of partner's back.
    expect(Math.abs(a.leftHandTarget!.position[2] - a.rightHandTarget!.position[2])).toBeGreaterThanOrEqual(0.18);
    expect(Math.abs(b.leftHandTarget!.position[2] - b.rightHandTarget!.position[2])).toBeGreaterThanOrEqual(0.18);

    // wrapArmPole flares elbows outward laterally and separates high vs low reach Y poles.
    const shL = new THREE.Vector3(0.18, 1.38, 0);
    const lowPoleL = wrapArmPole('l', shL, new THREE.Vector3(0.12, 1.1, 0.56));
    const highPoleL = wrapArmPole('l', shL, new THREE.Vector3(0.12, 1.4, 0.56));
    expect(lowPoleL.x).toBeGreaterThan(0.75);
    expect(highPoleL.x).toBeGreaterThan(0.75);
    expect(highPoleL.y).toBeGreaterThan(lowPoleL.y);

    // 2D IK bends BOTH left and right elbows downward for horizontal reaches in both facing directions.
    const palette = rigPaletteFromVisualSpec(
      { speciesModel: 'human', topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
      { actorId: 'p6d-bend', age: 26, bodyFrame: 'neutral', dressState: 'clothed' },
    );
    const baseFrame = evaluateRig2DFrame({
      actorId: 'p6d-bend',
      pose: BUILTIN_POSES['squat-stand'],
      palette,
      stageWidth: 800,
      stageHeight: 600,
      centerX: 400,
      groundY: 540,
      figureHeightPx: 320,
      yawDeg: 75,
      representationMode: 'anime',
      showVitalsFx: false,
      elapsedSeconds: 0,
    });
    const proj = session.project2D({ stageWidth: 800, stageHeight: 600, originX: 400, groundY: 540, baseFigureHeightPx: 320 })!;
    for (const dir of [1, -1] as const) {
      const targetL = { x: baseFrame.joints.lShoulder.x + dir * 70, y: baseFrame.joints.lShoulder.y + 4, pose: 'palm-rest' as const };
      const targetR = { x: baseFrame.joints.rShoulder.x + dir * 70, y: baseFrame.joints.rShoulder.y + 4, pose: 'palm-rest' as const };
      const out = applyProjectedHandTargetsToRig2DFrame(baseFrame, {
        ...proj.actors[0]!,
        facing: dir,
        leftHandTarget2D: targetL,
        rightHandTarget2D: targetR,
      });
      expect(out.joints.lElbow.y).toBeGreaterThanOrEqual(Math.min(out.joints.lShoulder.y, out.joints.lWrist.y) - 1);
      expect(out.joints.rElbow.y).toBeGreaterThanOrEqual(Math.min(out.joints.rShoulder.y, out.joints.rWrist.y) - 1);
    }
  });
});
