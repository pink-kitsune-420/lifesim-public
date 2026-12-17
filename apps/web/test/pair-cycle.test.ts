import { describe, expect, it } from 'vitest';
import { PairCycle } from '../src/lib/studio/pair-cycle';

describe('pair motion preview', () => {
  it('agrees across frame rates and direction, including pause and changes in speed', () => {
    for (const hz of [24, 30, 60, 120]) {
      for (const direction of [-1, 1] as const) {
        const cycle = new PairCycle('custom', direction);
        const at = (speed: number) => {
          let depth = 0;
          for (let frame = 0; frame < hz; ++frame) depth = cycle.sample(50, 1 / hz, speed, 34);
          return depth;
        };
        expect(at(1)).toBe(50 + direction * 33);
        expect(at(0)).toBe(50 + direction * 33);
        expect(cycle.sample(90, 0, 2, 34)).toBe(90 + direction * 33);
        expect(at(0.5)).toBe(50 + direction * 25);
        expect(at(1.5)).toBe(50 + direction * 27);
      }
    }
  });

  it('clamps at the editor bounds without moving the resting mark', () => {
    const cycle = new PairCycle('custom', -1);
    expect(cycle.sample(-1497, 1, 1, 70)).toBe(-1500);
    expect(cycle.sample(-1497, 1 / 0.45 - 1, 1, 70)).toBe(-1497);
  });
});
