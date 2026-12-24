import { describe, expect, it } from 'vitest';
import { spread } from '../src/lib/world/crowding';

const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('people who stopped at the same spot', () => {
  it('stand beside each other, each on the side the other expects', () => {
    const spot = { x: 3, z: -2 };
    const [seenByAda] = spread({ id: 'ada', ...spot }, [{ id: 'wren', ...spot }]);
    const [seenByWren] = spread({ id: 'wren', ...spot }, [{ id: 'ada', ...spot }]);
    expect(seenByAda!.x).toBeGreaterThan(spot.x);
    expect(seenByWren!.x).toBeLessThan(spot.x);
  });

  it('never stand in each other, and are left alone when they have room', () => {
    const me = { id: 'm', x: 0, z: 0 };
    const all = spread(me, [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 0.1, z: 0.1 },
      { id: 'c', x: 0, z: 0 },
      { id: 'd', x: 4, z: 4 },
    ]);
    expect(all[3]).toEqual({ id: 'd', x: 4, z: 4 });
    const everyone = [me, ...all];
    for (const p of everyone) for (const q of everyone) if (p !== q) expect(far(p, q)).toBeGreaterThan(0.68);
  });
});
