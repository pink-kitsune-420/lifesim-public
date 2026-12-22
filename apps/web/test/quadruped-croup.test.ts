import { describe, expect, it } from 'vitest';
import { croupProjection, tailCurve } from '../src/lib/rig2d/quadruped-croup';

describe('illustrated quadruped rear projection', () => {
  it('keeps both ends on the same surface and foreshortens the rear on the way into profile', () => {
    for (const depth of [48, 85, 103]) {
      for (let i = -180; i <= 180; i += 2) {
        const a = (i * Math.PI) / 180;
        const p = croupProjection(Math.sin(a), -Math.cos(a), depth);
        const opposite = croupProjection(-Math.sin(a), -Math.cos(a), depth);
        expect(p.dock.x).toBeCloseTo(p.midline(p.dock.y));
        expect(p.posterior.x).toBeCloseTo(p.midline(p.posterior.y));
        expect(p.dock.x + (p.posterior.y - p.dock.y) * p.slope).toBeCloseTo(p.posterior.x);
        expect(p.posterior.x).toBeCloseTo(-opposite.posterior.x);
        expect(p.dock.y).toBeLessThan(p.posterior.y);
        expect(Math.abs(p.posterior.x - p.center)).toBeLessThan(p.radius);
        if (Math.abs(i) <= 90) expect(p.visibility).toBe(0);
      }
    }
  });
  it('anchors both poses at the dock and keeps the sweep continuous through the rear view', () => {
    for (const aside of [false, true]) {
      for (const t of [0, 0.1, 0.5, 1]) {
        const l = tailCurve(0.00001, 1, 89, 2, aside)(t);
        const r = tailCurve(-0.00001, 1, 89, 2, aside)(t);
        expect(Math.hypot(l.x - r.x, l.y - r.y)).toBeLessThan(0.002);
        if (!t) expect(Math.hypot(l.x, l.y)).toBe(0);
      }
    }
    expect(Math.abs(tailCurve(0, 1, 89, 2, false)(0.2).x)).toBeLessThan(1);
    expect(Math.abs(tailCurve(0, 1, 89, 2, true)(0.2).x)).toBeGreaterThan(10);
  });
});
