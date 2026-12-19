import { describe, expect, it } from 'vitest';
import { angleSet } from '../src/lib/presentation/modes';
import { sampleViewTurn, settleTarget, startViewTurn, stepView, viewTurnDuration } from '../src/lib/presentation/view-turn';

describe('turning between set views', () => {
  it('takes the short way round and eases in and out', () => {
    const turn = startViewTurn(350, 4, 10, 4, 1000);
    expect(turn.dYaw).toBe(20);
    const steps = [0, 0.25, 0.5, 0.75, 1].map((f) => sampleViewTurn(turn, 1000 + f * turn.durationMs));
    expect(steps[0]!.yawDeg).toBeCloseTo(350);
    expect(steps[2]!.yawDeg).toBeCloseTo(0);
    expect(steps[4]!.yawDeg).toBeCloseTo(10);
    expect(steps[4]!.done).toBe(true);
    expect(steps[3]!.done).toBe(false);
    // Eased: the first quarter covers less than a quarter of the way.
    const travelled = (s: { yawDeg: number }) => (s.yawDeg - 350 + 360) % 360;
    expect(travelled(steps[1]!)).toBeLessThan(5);
    // Never overshoots.
    for (let ms = 0; ms <= turn.durationMs; ms += 10) expect(travelled(sampleViewTurn(turn, 1000 + ms))).toBeLessThanOrEqual(20.0001);
  });

  it('is quick for a nudge and short for a half turn', () => {
    expect(viewTurnDuration(10, 0)).toBeLessThan(200);
    expect(viewTurnDuration(180, 0)).toBeLessThanOrEqual(420);
  });

  it('settles on the nearest eye-level view with the tilt locked', () => {
    const cutscene = angleSet('cutscene')!;
    expect(settleTarget(cutscene, 70, 4, false)).toEqual({ yawDeg: 90, pitchDeg: 4 });
    expect(settleTarget(cutscene, 330, 4, false)).toEqual({ yawDeg: -28, pitchDeg: 4 });
    expect(settleTarget(cutscene, 200, 4, false)).toEqual({ yawDeg: 180, pitchDeg: 4 });
    // Already at a view: nothing to do.
    expect(settleTarget(cutscene, 90.2, 4, false)).toBeNull();
  });

  it('settles on low and high shots when the tilt is free', () => {
    const cutscene = angleSet('cutscene')!;
    expect(settleTarget(cutscene, 5, -16, true)).toEqual({ yawDeg: 0, pitchDeg: -20 });
    expect(settleTarget(cutscene, 3, 30, true)).toEqual({ yawDeg: 0, pitchDeg: 35 });
    // A tilt-only studio view keeps the yaw.
    expect(settleTarget(angleSet('studio')!, 60, 58, true)).toEqual({ yawDeg: 60, pitchDeg: 60 });
  });

  it('steps to the next view left or right', () => {
    const cutscene = angleSet('cutscene')!;
    expect(stepView(cutscene, 0, 1)).toBe(90);
    expect(stepView(cutscene, 0, -1)).toBe(-28);
    expect(stepView(cutscene, 180, 1)).toBe(-28);
    expect(stepView(angleSet('side-scroller')!, 90, 1)).toBe(-90);
  });
});
