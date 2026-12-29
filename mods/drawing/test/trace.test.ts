import { describe, expect, it } from 'vitest';
import { COLORS, MOST_WORDS, packStrokes, pictureFor, strokesFit, TOOLS, traceStrokes, unpackStrokes, wontAsk, type Pixels } from '../src';

type Rgb = readonly [number, number, number];
const picture = (width: number, height: number, at: (x: number, y: number) => Rgb | null): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const c = at(x, y);
      if (c) data.set([...c, 255], (y * width + x) * 4);
    }
  return { data, width, height };
};
const WHITE: Rgb = [255, 255, 255];
const paint = TOOLS.find((t) => t.id === 'paint')!;
const wall = { w: 2.6, h: 1.96 };
const from = (x: number, y: number) => Math.hypot(x - 100, y - 100);
/** A red ball with a dark rim. */
const ball = picture(200, 200, (x, y) => (from(x, y) < 66 ? [214, 58, 52] : from(x, y) < 72 ? [20, 20, 20] : WHITE));

describe('a picture turned into strokes', () => {
  it('has only the colours and widths of what is in the hand, and is small enough to keep', () => {
    // Noise in every colour there is: the worst that can come back.
    let seed = 7;
    const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 24;
    const noise = picture(384, 384, () => [next(), next(), next()]);
    for (const tool of TOOLS)
      for (const p of [ball, noise]) {
        const strokes = traceStrokes(p, { tool, ...wall });
        if (p === ball) expect(strokes.length).toBeGreaterThan(2);
        for (const s of strokes) {
          expect(tool.colors).toContain(s.color);
          expect(tool.widths).toContain(s.width);
          for (const v of s.points.flat()) expect(v >= 0 && v <= 1).toBe(true);
        }
        if (strokes.length) expect(strokesFit(packStrokes(strokes)), tool.id).toBe(true);
      }
  });

  it('leaves what is behind it bare wall, and keeps its shape in the middle', () => {
    const strokes = traceStrokes(ball, { tool: paint, ...wall });
    const points = strokes.flatMap((s) => s.points).map(([x, y]) => [(x - 0.5) * wall.w, (y - 0.5) * wall.h] as const);
    const far = Math.max(...points.map(([x, y]) => Math.hypot(x, y)));
    // 72 of 200 across, on a wall 1.96 m high.
    expect(far).toBeGreaterThan(0.58);
    expect(far).toBeLessThan(0.75);
    expect(new Set(strokes.map((s) => COLORS[s.color]))).toEqual(new Set(['#d63a34', '#1d1b1f']));
  });

  it('keeps a thin dark line as a line', () => {
    const smile = picture(300, 300, (x, y) => (Math.abs(y - 150) < 4 && x > 60 && x < 240 ? [15, 15, 15] : WHITE));
    const strokes = traceStrokes(smile, { tool: paint, ...wall });
    expect(strokes.length).toBeLessThan(4);
    const xs = strokes.flatMap((s) => s.points.map(([x]) => x * wall.w));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.95);
  });

  it('leaves no gaps in the line round something, however thin, slanted or soft that line is', () => {
    for (const thick of [3, 4.5, 6, 8])
      for (const off of [0, 0.7, 1.9]) {
        const soft = (x: number, y: number): Rgb => {
          const d = Math.abs(Math.hypot(x - 150 - off, y - 150 + off) - 100);
          const k = Math.min(1, Math.max(0, thick / 2 + 1 - d) / 2);
          const under = Math.hypot(x - 150 - off, y - 150 + off) < 100 ? [245, 154, 60] : WHITE;
          return [0, 1, 2].map((i) => under[i]! * (1 - k) + 20 * k) as unknown as Rgb;
        };
        const strokes = traceStrokes(picture(300, 300, soft), { tool: paint, ...wall });
        const inks = strokes.filter((s) => ['#1d1b1f', '#4a2c1a'].includes(COLORS[s.color]!));
        // Every way out from the middle crosses a line.
        const size = (wall.h * 0.94) / 300;
        const near = (px: number, py: number) =>
          inks.some((s) =>
            s.points.some(([bx, by], i) => {
              const [ax, ay] = s.points[Math.max(0, i - 1)]!;
              const [x0, y0, x1, y1] = [ax * wall.w, ay * wall.h, bx * wall.w, by * wall.h];
              const [dx, dy] = [x1 - x0, y1 - y0];
              const t = Math.min(1, Math.max(0, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)));
              return Math.hypot(px - x0 - dx * t, py - y0 - dy * t) < 0.045;
            }),
          );
        let gaps = 0;
        for (let k = 0; k < 120; k++) {
          const turn = (k / 120) * Math.PI * 2;
          if (!near(wall.w / 2 + (off + Math.cos(turn) * 100) * size, wall.h / 2 + (-off + Math.sin(turn) * 100) * size)) gaps++;
        }
        expect(gaps, `${thick} thick, ${off} off`).toBe(0);
      }
  });

  it('is nothing when there is nothing on it', () => {
    const options = { tool: paint, ...wall };
    expect(
      traceStrokes(
        picture(64, 64, () => WHITE),
        options,
      ),
    ).toEqual([]);
    expect(
      traceStrokes(
        picture(64, 64, () => null),
        options,
      ),
    ).toEqual([]);
    expect(traceStrokes({ data: [], width: 0, height: 0 }, options)).toEqual([]);
  });

  it('comes out the same when packed for a save', () => {
    const strokes = traceStrokes(ball, { tool: paint, ...wall });
    const text = packStrokes(strokes);
    expect(packStrokes(unpackStrokes(text))).toBe(text);
  });
});

describe('asking for a picture', () => {
  it('takes a few plain words and nothing that does not belong on a street', () => {
    expect(wontAsk('a fox asleep in the snow')).toBeNull();
    expect(wontAsk('the Sussex coast, with a sextant')).toBeNull();
    for (const no of ['', '  ', 'x'.repeat(MOST_WORDS + 1), 'a NAKED man', 'something sexy', 'gore']) expect(wontAsk(no), no).toBeTruthy();
    expect(pictureFor('  a   fox ', 5)).toMatchObject({ seed: 5, prompt: expect.stringMatching(/^a fox, simple flat/) });
    expect(pictureFor('a fox', 5).negative).toContain('nudity');
  });
});
