import { describe, expect, it } from 'vitest';
import { paintOrder } from '../src/components/world/prop-paint-2d';
import { figureYawDeg, frameScale, rideLead } from '../src/components/world/view-2d';
import { buildFacade } from '../src/lib/world/open-world';
import { RIDES } from '../src/lib/world/vehicles';

describe('2D framing', () => {
  it('keeps every ride on screen at top speed, on a desktop and a phone, in every direction', () => {
    for (const [w, h] of [
      [1280, 740],
      [390, 746],
    ] as const)
      for (const spec of Object.values(RIDES))
        for (let a = 0; a < 8; a++)
          for (const kz of [0.3, 1]) {
            const ride = { yawRad: (a * Math.PI) / 4, speed: spec.topSpeed };
            const s = frameScale(w, h, 8, 8, 1, ride.speed);
            const lead = rideLead(ride, w / s, h / (s * kz));
            expect(Math.abs(lead.x) * s).toBeLessThanOrEqual(w * 0.25 + 0.01);
            expect(Math.abs(lead.z) * s * kz).toBeLessThanOrEqual(h * 0.25 + 0.01);
          }
  });

  it('shows at least the promised width on a phone, and more of the street at speed', () => {
    expect(390 / frameScale(390, 746, 6.4, 8, 1)).toBeCloseTo(8);
    expect(frameScale(1280, 740, 8, 8, 1, 15)).toBeLessThan(frameScale(1280, 740, 8, 8, 1, 0));
  });

  it.each(['side-2d', 'top-down'] as const)('%s: walking away shows a back and walking closer shows a face', (view) => {
    expect(Math.abs(figureYawDeg(view, Math.PI))).toBeGreaterThan(150);
    expect(Math.abs(figureYawDeg(view, 0))).toBeLessThan(30);
    expect(figureYawDeg(view, Math.PI / 2)).toBeGreaterThan(60);
    expect(figureYawDeg(view, -Math.PI / 2)).toBeLessThan(-60);
  });
});

describe('painting a shopfront', () => {
  it('puts glass over its frame, and nothing from the walls over the sign', () => {
    const style = { wall: '#e9d3b2', roof: '#7b523b', trim: '#6b4730', awning: '#c96f4a', floors: 2, shopfront: true };
    const order = paintOrder(buildFacade(12, 9, style, 7, true));
    const at = (test: (p: (typeof order)[number]) => boolean) => order.flatMap((p, i) => (test(p) ? [i] : []));
    const glass = at((p) => p.c === '#ffe2a6' && p.h === 1.7);
    const frames = at((p) => p.c === style.trim && p.h === 1.95);
    expect(glass).toHaveLength(2);
    expect(Math.max(...frames)).toBeLessThan(Math.min(...glass));
    const sign = at((p) => p.y === 2.78 && p.h === 0.62)[0]!;
    const { x, w } = order[sign]!;
    // Anything later that overlaps the sign on screen must stand further out than it does.
    for (const p of order.slice(sign + 1))
      if (Math.abs(p.x - x) < (p.w + w) / 2 && p.y < 3.4 && p.y + p.h > 2.78) expect(p.z + p.d / 2).toBeGreaterThan(order[sign]!.z);
  });
});
