import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { createGaitTracker, evaluateLegCycle, stepGaitAndEvaluate } from '../src/lib/rig3d/locomotion-gait';
import { WorldController, stepShortestAngleYaw } from '../src/lib/world/world-controller';

describe('biomechanical locomotion gait & turning', () => {
  it('evaluates 4-phase walk cycle with anatomical signs (heel-strike, stance shift, toe-off dorsiflexion, swing)', () => {
    const heelStrike = evaluateLegCycle(0.03, 0, 0.8, 1);
    expect(heelStrike.thighPitch).toBeLessThan(-0.2);
    expect(heelStrike.anklePitch).toBeLessThan(-0.05); // dorsiflexed at heel strike

    const midStance = evaluateLegCycle(0.28, 0, 0.8, 1);
    expect(midStance.stanceWeight).toBeGreaterThan(0.7);
    expect(midStance.kneeFlex).toBeGreaterThan(0.04);

    const pushOff = evaluateLegCycle(0.55, 0, 0.8, 1);
    expect(pushOff.thighPitch).toBeGreaterThan(0.1); // extended backward
    expect(pushOff.anklePitch).toBeGreaterThan(0.15); // plantarflexed push-off
    expect(pushOff.toePitch).toBeLessThan(-0.25); // MTP toes bend UP over ball of foot

    const swing = evaluateLegCycle(0.76, 0, 0.8, 1);
    expect(swing.stanceWeight).toBe(0);
    expect(swing.kneeFlex).toBeGreaterThan(0.6); // swing clearance
    expect(swing.anklePitch).toBeLessThan(-0.05); // dorsiflexed to clear floor
  });

  it('locks stride phase to distance moved and transitions walk <-> run without phase teleportation', () => {
    const tracker = createGaitTracker();
    stepGaitAndEvaluate(tracker, 0.1, 'walk', { speedMps: 1.6, distanceDeltaM: 0.16 }, 0, 0.3, 0.3);
    const walkPhase = tracker.phaseRad;
    expect(walkPhase).toBeGreaterThan(0.4);

    // Zero distance moved -> phase stays locked (zero foot skate)
    stepGaitAndEvaluate(tracker, 0.1, 'walk', { speedMps: 0, distanceDeltaM: 0 }, 0, 0.3, 0.3);
    expect(tracker.phaseRad).toBeCloseTo(walkPhase, 5);

    // Switching to run advances smoothly from walkPhase rather than jumping to elapsedSeconds * 6.8
    stepGaitAndEvaluate(tracker, 0.05, 'run', { speedMps: 3.2, distanceDeltaM: 0.16 }, 0, 0.3, 0.3);
    expect(tracker.phaseRad - walkPhase).toBeGreaterThan(0.2);
    expect(tracker.phaseRad - walkPhase).toBeLessThan(1.0);
  });

  it('modulates posture and arm energy from mood & energy and supports POV strafe / turn-in-place', () => {
    const rested = createGaitTracker();
    const tired = createGaitTracker();
    const rPose = stepGaitAndEvaluate(rested, 0.25, 'walk', { speedMps: 1.7, distanceDeltaM: 0.3, energy01: 0.95, mood01: 0.9 }, 0, 0.3, 0.3);
    const tPose = stepGaitAndEvaluate(tired, 0.25, 'walk', { speedMps: 1.7, distanceDeltaM: 0.3, energy01: 0.1, mood01: 0.15 }, 0, 0.3, 0.3);
    expect(tPose.bones.spine![0]).toBeGreaterThan(rPose.bones.spine![0]); // tired has more slouch

    // Turn-in-place activates stepping even at 0 linear speed
    const turnTracker = createGaitTracker();
    const turnOut = stepGaitAndEvaluate(turnTracker, 0.2, 'idle', { speedMps: 0, angularVelRadPerSec: 2.2 }, 0, 0.3, 0.3);
    expect(Math.max(turnOut.bones.lShin![0], turnOut.bones.rShin![0])).toBeGreaterThan(0.05);
  });

  it('smooths shortest-angle yaw turning and computes POV strafe velocities in WorldController', () => {
    const turned = stepShortestAngleYaw(Math.PI - 0.1, -Math.PI + 0.1, 0.15);
    expect(turned.deltaRad).toBeGreaterThan(0); // wraps across +-PI instead of spinning 350 degrees

    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    const game = Game.create(content, 'city.new-in-town', {
      seed: 2,
      player: { name: 'Sam', pronouns: 'they', age: 24 },
    });
    const ctrl = new WorldController(game);
    // Facing -Z (yaw = PI), moving +X (camera right strafe)
    let res = { moved: false };
    for (let i = 0; i < 6; i++) {
      res = ctrl.step(0.05, { moveX: 1, moveZ: 0, facingYawRad: Math.PI, strafeMode: true });
    }
    expect(res.moved).toBe(true);
    const p = ctrl.getPlayer();
    expect(p.strafeSpeedMps ?? 0).toBeGreaterThan(0.4);
    expect(Math.abs(p.forwardSpeedMps ?? 0)).toBeLessThan(0.4);
  });

  it('drives run physiology & finite bone transforms on a full 3D rig', () => {
    const pal = rigPaletteFromVisualSpec({});
    const rig = buildProceduralAnimeRig(pal);
    try {
      rig.setAnimationState?.({
        bodyLoop: 'run',
        locomotion: { speedMps: 3.3, distanceDeltaM: 0.11, angularVelRadPerSec: 0.5, energy01: 0.85, mood01: 0.8 },
      });
      for (let i = 0; i < 15; i++) rig.update(1 / 30, i / 30);
      const phys = rig.getAnatomyTelemetry?.();
      expect(phys).toBeTruthy();
      expect(phys!.circulatory.heartRateBpm).toBeGreaterThan(80);
      expect(phys!.muscles.quadricepsL).toBeGreaterThan(0.5);
      expect(rig.root.position.y).toBeGreaterThanOrEqual(0);
    } finally {
      rig.dispose();
    }
  });
});
