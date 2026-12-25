import { describe, expect, it } from 'vitest';
import { rainAround, Rain3D } from '../src/lib/world/rain';

const patch = { wide: 18, deep: 12, high: 8 };
describe('rain', () => {
  it('falls all round whoever is watched, and stays where it is as they walk through it', () => {
    const here = rainAround({ x: 100, z: -40 }, 7.3, patch, 300);
    for (const { a, b } of here.drops) {
      expect(Math.abs(a.x - 100)).toBeLessThan(10);
      expect(Math.abs(a.z + 40)).toBeLessThanOrEqual(6);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeLessThanOrEqual(8);
      expect(b.y).toBeGreaterThan(a.y);
    }
    // A step along, most drops are the very same ones; the rest come in at the edge.
    const next = rainAround({ x: 101, z: -40 }, 7.3, patch, 300);
    const same = next.drops.filter((d, i) => Math.abs(d.a.x - here.drops[i]!.a.x) < 1e-6).length;
    expect(same).toBeGreaterThan(270);
    // And a moment later they are lower down.
    const later = rainAround({ x: 100, z: -40 }, 7.32, patch, 300);
    expect(later.drops.filter((d, i) => d.a.y < here.drops[i]!.a.y).length).toBeGreaterThan(280);
  });

  it('shows in 3D only where it is raining, and never writes past its room', () => {
    const rain = new Rain3D();
    rain.update({ x: 3, y: 2, z: 5 }, 12.1, 1, () => 2);
    expect(rain.lines.visible).toBe(true);
    const { count } = rain.lines.geometry.drawRange;
    expect(count).toBeGreaterThan(1400);
    expect(count).toBeLessThanOrEqual(rain.lines.geometry.getAttribute('position').count);
    rain.update(null, 12.2, 1, () => 0);
    expect(rain.lines.visible).toBe(false);
    rain.dispose();
  });
});
