import { describe, expect, it } from 'vitest';
import { scuffleStance, squaredUp } from '../src/lib/world/scuffle';

describe('two residents fighting', () => {
  const at = (t: number) => [scuffleStance(0, t), scuffleStance(1, t)] as const;
  const swinging = (s: { phase: string }) => s.phase === 'windup' || s.phase === 'swing';
  it('take it in turns, and both get their share', () => {
    const swings = [0, 0];
    let reels = 0;
    for (let t = 0; t < 60; t += 0.05) {
      const both = at(t);
      expect(both.filter(swinging).length).toBeLessThanOrEqual(1);
      both.forEach((s, i) => {
        expect(s.k).toBeGreaterThanOrEqual(0);
        expect(s.k).toBeLessThanOrEqual(1);
        if (s.phase === 'swing') swings[i]!++;
        if (s.phase === 'reel') reels++;
      });
    }
    expect(Math.min(...swings)).toBeGreaterThan(5);
    expect(reels).toBeGreaterThan(20);
  });
  it('look the same whenever the same moment is drawn', () => {
    expect(at(12.34)).toEqual(at(12.34));
  });
  it('nobody has thrown anything while they are only squared up', () => {
    for (let t = 0; t < 10; t += 0.3) expect(squaredUp(t, true).phase).toBe('ready');
  });
});
