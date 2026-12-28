import { describe, expect, it } from 'vitest';
import { PicturePace, type PictureFence } from '../src/lib/world/picture-pace';

/**
 * A graphics card that takes `ms` over each picture, one after the other, and a page that looks in 60 times a second.
 * Like a browser, it holds the page up once two pictures are waiting.
 */
function card(ms: number) {
  let now = 0;
  let free = 0;
  let drawn = 0;
  let waiting = 0;
  const card = { ms };
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    SYNC_STATUS: 2,
    SIGNALED: 3,
    fenceSync: () => ({ at: free }) as unknown as WebGLSync,
    getSyncParameter: (f: unknown) => (now >= (f as { at: number }).at ? 3 : 4),
    deleteSync: () => {},
  } as unknown as PictureFence;
  const pace = new PicturePace(gl);
  const changes: number[] = [];
  const run = (seconds: number) => {
    drawn = waiting = 0;
    for (const end = now + seconds * 1000; now < end; now += 1000 / 60) {
      if (pace.look(now)) changes.push(pace.strain);
      if (!pace.ready(now)) continue;
      free = Math.max(free, now) + card.ms;
      waiting = Math.max(waiting, free - now);
      pace.drawn(now);
      now = Math.max(now, free - 2 * card.ms);
      drawn++;
    }
    return { drawn, waiting };
  };
  return { card, pace, changes, run };
}

describe('keeping up with the graphics card', () => {
  it('leaves a card that keeps up alone, and draws every time', () => {
    const { pace, changes, run } = card(9);
    expect(run(10).drawn).toBeGreaterThan(590);
    expect(pace.strain).toBe(0);
    expect(changes).toEqual([]);
  });

  it('is not put off by a wait or two while something loads', () => {
    const { card: c, changes, run } = card(9);
    run(2);
    c.ms = 900;
    run(0.02);
    c.ms = 9;
    run(5);
    expect(changes).toEqual([]);
  });

  it('never piles pictures up on a very slow card, and leaves the page time in between', () => {
    const { pace, run } = card(700);
    run(60);
    expect(pace.strain).toBe(2);
    const { drawn, waiting } = run(20);
    expect(waiting).toBeLessThanOrEqual(700);
    expect(drawn).toBeGreaterThan(15);
    // 700 ms to draw and 250 of its own.
    expect(drawn).toBeLessThan(23);
  });

  it('goes back up when it gets easy, but not again and again', () => {
    const { card: c, pace, changes, run } = card(90);
    for (let i = 0; i < 6; i++) {
      c.ms = 90;
      run(20);
      expect(pace.strain).toBeGreaterThan(0);
      c.ms = 5;
      run(20);
    }
    // At worst: slow, very slow, back in two steps, slow once more, and there it stays.
    expect(changes.length).toBeLessThanOrEqual(7);
    expect(pace.strain).toBeGreaterThan(0);
  });

  it('does not wait for ever for a card that has gone away', () => {
    const { card: c, pace, run } = card(700);
    run(30);
    expect(pace.strain).toBe(2);
    c.ms = 1e9;
    run(1);
    c.ms = 5;
    expect(run(15).drawn).toBeGreaterThan(0);
  });
});
