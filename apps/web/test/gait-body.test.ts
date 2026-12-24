import { describe, expect, it } from 'vitest';
import { freshGait, gaitBody, stepGait, stepLength, type Gait } from '../src/lib/world/gait-body';

type V = { x: number; y: number; z: number };
const DT = 1 / 60;
const walkFor = (g: Gait, seconds: number, speed: number, each?: (z: number, j: Record<string, V>) => void) => {
  let z = 0;
  for (let t = 0; t < seconds; t += DT) {
    stepGait(g, DT, speed * DT, 0, 0);
    z += speed * DT;
    each?.(z, gaitBody(g) as unknown as Record<string, V>);
  }
};

describe('walking and running', () => {
  it('keeps a planted foot where it is', () => {
    for (const speed of [0.9, 1.5, 2]) {
      const g = freshGait();
      walkFor(g, 2, speed);
      let [slid, flat, frames] = [0, 0, 0];
      const was: Record<string, number | null> = { l: null, r: null };
      walkFor(g, 3, speed, (z, j) => {
        for (const side of ['l', 'r']) {
          const a = j[`${side}Ankle`]!;
          const at = a.y < 0.0715 ? z + a.z : null;
          if (at !== null && was[side] !== null) {
            slid += Math.abs(at - was[side]!);
            flat += DT;
          }
          was[side] = at;
        }
        frames++;
      });
      // Flat on the ground a good part of the time, and hardly moving while it is.
      expect(flat / (frames * DT)).toBeGreaterThan(0.5);
      expect(slid / flat / speed).toBeLessThan(0.05);
    }
  });

  it('takes longer steps, not just quicker ones, at a faster pace', () => {
    expect(stepLength(1.4, 0)).toBeGreaterThan(0.68);
    expect(stepLength(1.4, 0)).toBeLessThan(0.8);
    expect(stepLength(5.2, 1)).toBeGreaterThan(1.6);
    // Steps a minute stay within what people do.
    for (const [s, r] of [
      [1, 0],
      [1.4, 0],
      [2, 0],
      [3.4, 1],
      [5.2, 1],
    ] as const) {
      const pace = (s / stepLength(s, r)) * 60;
      expect(pace).toBeGreaterThan(90);
      expect(pace).toBeLessThan(185);
    }
  });

  it('never bends a body out of shape, whatever way it goes', () => {
    const far = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    for (const [ahead, aside] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0.7, -0.7],
    ] as const)
      for (const speed of [0.4, 1.6, 3, 5.2]) {
        const g = freshGait(2);
        for (let i = 0; i < 150; i++) {
          stepGait(g, DT, ahead * speed * DT, aside * speed * DT, 0.02);
          const j = gaitBody(g) as unknown as Record<string, V>;
          expect(far(j.lHip!, j.lKnee!)).toBeCloseTo(0.43, 2);
          expect(far(j.rKnee!, j.rAnkle!)).toBeCloseTo(0.42, 2);
          expect(Math.min(j.lAnkle!.y, j.rAnkle!.y)).toBeGreaterThan(0.05);
          expect(j.neck!.y).toBeGreaterThan(1.2);
        }
      }
  });

  it('comes to rest standing up straight', () => {
    const g = freshGait();
    walkFor(g, 2, 2);
    walkFor(g, 1.2, 0);
    const j = gaitBody(g) as unknown as Record<string, V>;
    expect(g.move).toBeLessThan(0.01);
    expect(Math.abs(j.lAnkle!.z - j.rAnkle!.z)).toBeLessThan(0.05);
    expect(j.lAnkle!.y).toBeCloseTo(0.07, 1);
  });
});
