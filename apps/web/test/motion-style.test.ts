import { expect, it } from 'vitest';
import { gestureProgress, motionProfile } from '../src/lib/rig3d/motion-style';

it('retains the original sample and expression settings for older looks', () => {
  expect(motionProfile()).toEqual(motionProfile('authored'));
  for (const value of [0, 0.11, 0.41, 0.75, 1]) {
    expect(gestureProgress(value)).toBe(value);
    expect(gestureProgress(value, 'authored')).toBe(value);
  }
});

it.each(['natural', 'exaggerated'] as const)('preserves endpoints and reverses symmetrically in %s', (style) => {
  let previous = 0;
  for (let i = 0; i <= 120; i++) {
    const value = (1 - Math.cos((i * Math.PI) / 120)) / 2;
    const sample = gestureProgress(value, style);
    expect(sample).toBeGreaterThanOrEqual(previous);
    expect(sample).toBeCloseTo(1 - gestureProgress(1 - value, style), 10);
    if (i % 60 === 0) expect(sample).toBeCloseTo(i / 120, 10);
    previous = sample;
  }
  expect(gestureProgress(0.25, 'exaggerated')).toBeLessThan(gestureProgress(0.25, 'natural'));
});
