import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  CADENCE_12FPS_POLICY,
  CADENCE_24FPS_POLICY,
  SMOOTH_CADENCE_POLICY,
  cadenceIntervalSec,
  createMotionCadenceStepper,
  quantizePresentationMs,
  quantizePresentationTime,
  resolveEffectiveCadencePolicy,
} from '../src/lib/presentation/motion-cadence';
import { sampleViewTurn, startViewTurn } from '../src/lib/presentation/view-turn';
import { renderStyleToArtSetting } from '../src/lib/rig3d/render-styles';
import { spriteKey, spriteLayout } from '../src/lib/rig2d/sprite-loop';

describe('presentation motion cadence (Phase 5)', () => {
  it('passes through smooth cadence without altering frame deltas or timestamps', () => {
    const stepper = createMotionCadenceStepper();
    for (let i = 1; i <= 10; i++) {
      const res = stepper.step(1 / 60, i / 60, SMOOTH_CADENCE_POLICY);
      expect(res.advanced).toBe(true);
      expect(res.stepDt).toBeCloseTo(1 / 60, 7);
      expect(res.animElapsed).toBeCloseTo(i / 60, 7);
      expect(res.intervalSec).toBe(0);
    }
    expect(quantizePresentationTime(0.12345, SMOOTH_CADENCE_POLICY)).toBeCloseTo(0.12345, 7);
    expect(quantizePresentationMs(123, 300, SMOOTH_CADENCE_POLICY)).toBe(123);
  });

  it('steps deterministically at 24fps and 12fps and emits the initial beat immediately', () => {
    const stepper24 = createMotionCadenceStepper();
    const first = stepper24.step(1 / 60, 0, CADENCE_24FPS_POLICY);
    expect(first.advanced).toBe(true);
    let advances24 = 1;
    let totalDt24 = first.stepDt;
    for (let i = 1; i <= 60; i++) {
      const res = stepper24.step(1 / 60, i / 60, CADENCE_24FPS_POLICY);
      if (res.advanced) {
        advances24++;
        totalDt24 += res.stepDt;
      }
    }
    expect(advances24).toBeGreaterThanOrEqual(23);
    expect(advances24).toBeLessThanOrEqual(25);
    expect(totalDt24).toBeCloseTo(1.0, 1);

    const stepper12 = createMotionCadenceStepper();
    const f12 = stepper12.step(1 / 60, 0, CADENCE_12FPS_POLICY);
    expect(f12.advanced).toBe(true);
    let advances12 = 1;
    for (let i = 1; i <= 60; i++) {
      if (stepper12.step(1 / 60, i / 60, CADENCE_12FPS_POLICY).advanced) advances12++;
    }
    expect(advances12).toBeGreaterThanOrEqual(12);
    expect(advances12).toBeLessThanOrEqual(13);

    expect(cadenceIntervalSec('12fps', 2)).toBeCloseTo(2 / 12, 6);
    expect(quantizePresentationTime(0.15, { cadence: '12fps', holdFrames: 1 })).toBeCloseTo(1 / 12, 5);
  });

  it('honors pose holds without drifting wall-clock elapsed time on release', () => {
    const stepper = createMotionCadenceStepper();
    const policy = { cadence: '12fps' as const, holdFrames: 1, poseHoldFrames: 2, stepCameraTurn: true };
    stepper.step(1 / 60, 0, policy);
    stepper.triggerPoseHold(2);

    const heldResults = [];
    let released = null;
    for (let i = 1; i <= 30; i++) {
      const res = stepper.step(1 / 60, i / 60, policy);
      if (!res.advanced) heldResults.push(res);
      else if (!released) released = res;
    }
    expect(heldResults.length).toBeGreaterThan(10);
    expect(released).not.toBeNull();
    // Released step carries accumulated held duration (~3 beats = 0.25s) so animation stays synced.
    expect(released!.stepDt).toBeCloseTo(3 / 12, 5);
    expect(released!.animElapsed).toBeCloseTo(3 / 12, 5);
  });

  it('quantizes stepped camera turns deterministically and settles cleanly at exact destination', () => {
    const turnSmooth = startViewTurn(0, 4, 90, 4, 1000, SMOOTH_CADENCE_POLICY);
    const turn12 = startViewTurn(0, 4, 90, 4, 1000, CADENCE_12FPS_POLICY);

    const samplesSmooth = [];
    const samples12 = [];
    for (let t = 0; t <= turn12.durationMs; t += 16) {
      samplesSmooth.push(sampleViewTurn(turnSmooth, 1000 + t).yawDeg);
      samples12.push(sampleViewTurn(turn12, 1000 + t).yawDeg);
    }
    const uniqueSmooth = new Set(samplesSmooth.map((y) => y.toFixed(2))).size;
    const unique12 = new Set(samples12.map((y) => y.toFixed(2))).size;
    expect(unique12).toBeLessThan(uniqueSmooth);
    expect(unique12).toBeGreaterThanOrEqual(2);

    const done = sampleViewTurn(turn12, 1000 + turn12.durationMs);
    expect(done.done).toBe(true);
    expect(done.yawDeg).toBeCloseTo(90, 5);
    expect(done.pitchDeg).toBeCloseTo(4, 5);

    expect(resolveEffectiveCadencePolicy(CADENCE_12FPS_POLICY, 'smooth').cadence).toBe('smooth');
    expect(resolveEffectiveCadencePolicy(SMOOTH_CADENCE_POLICY, '12fps').stepCameraTurn).toBe(true);
    expect(resolveEffectiveCadencePolicy(CADENCE_12FPS_POLICY, 'auto')).toEqual(CADENCE_12FPS_POLICY);
  });

  it('aligns sprite loop manifest cadence metadata with active RenderStyle without breaking approved frame timing', () => {
    const pal = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans' }, { actorId: 'cad-sprite', age: 25, dressState: 'clothed' });
    const hardCelStyle = resolveArtStyle(renderStyleToArtSetting('hard-cel'));
    const edStyle = resolveArtStyle(renderStyleToArtSetting('editorial-realism'));

    const hardCelManifest = spriteLayout({
      name: 'Hero',
      palette: pal,
      style: hardCelStyle,
      angleSet: 'side-scroller',
      clip: 'walk',
      treatment: 'standard',
    });
    expect(hardCelManifest.frameCount).toBe(8);
    expect(hardCelManifest.frameMs).toBe(100);
    expect(hardCelManifest.durationMs).toBe(800);
    expect(hardCelManifest.renderStyleId).toBe('hard-cel');
    expect(hardCelManifest.cadence).toMatchObject({ id: '12fps', fps: 12, stepCameraTurn: true, source: 'style' });

    const edOverride = spriteLayout({
      name: 'Hero',
      palette: pal,
      style: edStyle,
      angleSet: 'side-scroller',
      clip: 'walk',
      treatment: 'standard',
      cadenceOverride: '24fps',
    });
    expect(edOverride.renderStyleId).toBe('editorial-realism');
    expect(edOverride.cadence).toMatchObject({ id: '24fps', fps: 24, source: 'override' });

    const kAuto = spriteKey({ name: 'Hero', palette: pal, style: edStyle, angleSet: 'side-scroller', clip: 'walk', treatment: 'standard' });
    const k24 = spriteKey({
      name: 'Hero',
      palette: pal,
      style: edStyle,
      angleSet: 'side-scroller',
      clip: 'walk',
      treatment: 'standard',
      cadenceOverride: '24fps',
    });
    expect(k24).not.toBe(kAuto);
  });
});
