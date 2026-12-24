// What lies between towns: hills, lakes, woods, fields and footpaths. Each tile is worked out on its own, yet paths
// meet at the borders because both sides ask the same question about the edge they share.

import { distanceTo, METRES_PER_UNIT, samplePath, WORLD_CHUNK_SIZE } from './land';
import type { ChunkLandmark } from './world-map-chunks';

export type Countryside = 'forest' | 'lake' | 'farm' | 'hills';

export interface CountrysideInput {
  cx: number;
  cy: number;
  /** A repeatable number for a name. */
  hash: (name: string) => number;
  /** Tiles paths don't lead into: towns and open sea. */
  closed: (cx: number, cy: number) => boolean;
  /** Water along the south of this tile, which paths don't cross. */
  waterSouth: (cx: number, cy: number) => boolean;
  /** Main roads through the middle of this tile. */
  roadNS: boolean;
  roadEW: boolean;
}

const S = WORLD_CHUNK_SIZE;
type Pt = [number, number];

/** Where a path crosses the east or south edge of a tile, or null when none does. */
function crossing(o: CountrysideInput, side: 'E' | 'S', cx: number, cy: number): number | null {
  const [nx, ny] = side === 'E' ? [cx + 1, cy] : [cx, cy + 1];
  if (o.closed(cx, cy) || o.closed(nx, ny) || (side === 'S' && o.waterSouth(cx, cy))) return null;
  const h = o.hash(`path|${side}|${cx}|${cy}`);
  if (h % 100 >= 64) return null;
  // Clear of the main roads down the middle, and of the water in the south.
  const at = 60 + ((h >>> 8) % 140);
  return side === 'E' && (o.waterSouth(cx, cy) || o.waterSouth(nx, ny)) ? at : (h >>> 20) % 2 ? S - at : at;
}

/** A closed, wobbly outline round a point. */
function blob(x: number, y: number, r: number, rnd: () => number): string {
  const n = 11;
  const pts = Array.from({ length: n }, (_, i): Pt => {
    const a = (i / n) * Math.PI * 2;
    const q = r * (0.78 + rnd() * 0.3);
    return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86];
  });
  const mid = (i: number): Pt => [(pts[i % n]![0] + pts[(i + 1) % n]![0]) / 2, (pts[i % n]![1] + pts[(i + 1) % n]![1]) / 2];
  const f = ([a, b]: Pt) => `${a.toFixed(1)} ${b.toFixed(1)}`;
  return `M ${f(mid(0))} ${Array.from({ length: n }, (_, i) => `Q ${f(pts[(i + 1) % n]!)} ${f(mid(i + 1))}`).join(' ')} Z`;
}

export function countryside(o: CountrysideInput, rnd: () => number): { nature: Countryside; landmarks: ChunkLandmark[] } {
  const { cx, cy } = o;
  const id = (what: string, i = 0) => `${what}-${cx}-${cy}-${i}`;
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const nature = (['forest', 'lake', 'farm', 'hills', 'forest', 'hills'] as const)[o.hash(`nature|${cx}|${cy}`) % 6]!;
  const wet = o.waterSouth(cx, cy);
  const floor = wet ? 330 : S - 70;
  const landmarks: ChunkLandmark[] = [];

  // Footpaths, from each edge they cross to a meeting point or the main road.
  const ends: { at: Pt; into: Pt }[] = [];
  const [w, e] = [crossing(o, 'E', cx - 1, cy), crossing(o, 'E', cx, cy)];
  const [n, s] = [crossing(o, 'S', cx, cy - 1), crossing(o, 'S', cx, cy)];
  if (w !== null) ends.push({ at: [0, w], into: [1, 0] });
  if (e !== null) ends.push({ at: [S, e], into: [-1, 0] });
  if (n !== null) ends.push({ at: [n, 0], into: [0, 1] });
  if (s !== null) ends.push({ at: [s, S], into: [0, -1] });
  const hub: Pt = [o.roadNS ? S / 2 : between(180, 332), o.roadEW ? S / 2 : between(150, wet ? 260 : 340)];
  const paths = ends.map(({ at, into }, i) => {
    // Leaving straight across the border keeps the bend smooth on both sides.
    const reach = between(90, 150);
    const near: Pt = [at[0] + into[0] * reach, at[1] + into[1] * reach];
    const bend: Pt = [hub[0] + (near[0] - hub[0]) * 0.45 + between(-46, 46), hub[1] + (near[1] - hub[1]) * 0.45 + between(-46, 46)];
    const f = (p: Pt) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    return { id: id('path', i), path: `M ${f(at)} C ${f(near)}, ${f(bend)}, ${f(hub)}` };
  });
  const lines = paths.map((p) => samplePath(p.path, 14));
  const clear = (x: number, y: number) =>
    Math.min(
      ...lines.map((l) => distanceTo(l, x, y)),
      o.roadNS ? Math.abs(x - S / 2) - 16 : Infinity,
      o.roadEW ? Math.abs(y - S / 2) - 16 : Infinity,
      x,
      S - x,
      y,
      floor + 60 - y,
    );

  // Broad, gentle hills. How high follows from how wide, so none is too steep to walk or see over.
  const hills = nature === 'hills' ? 3 : nature === 'farm' ? 1 : 2;
  for (let i = 0; i < hills; i++) {
    const [wide, deep] = [between(260, nature === 'hills' ? 640 : 460), between(260, nature === 'hills' ? 560 : 420)];
    landmarks.push({
      id: id('hill', i),
      kind: 'hill',
      x: Math.round(between(60, S - 60)),
      y: Math.round(between(40, floor)),
      w: Math.round(wide),
      h: Math.round(deep),
      rise: Math.round((Math.min(wide, deep) / 2) * METRES_PER_UNIT * between(0.1, 0.13) * 10) / 10,
    });
  }

  let lake: { x: number; y: number; r: number } | null = null;
  for (let r = nature === 'lake' ? 150 : 52; nature !== 'farm' && !lake && r > 40; r *= 0.93)
    for (let k = 0; k < 6 && !lake; k++) {
      const [x, y] = [between(40, S - 40), between(40, floor)];
      if (clear(x, y) > r * 1.12 + 12) lake = { x, y, r };
    }
  if (lake && nature !== 'lake' && rnd() > 0.4) lake = null;

  if (nature === 'farm')
    for (let i = 0; i < 4; i++) {
      const [x, y, fw, fh] = [between(80, S - 80), between(60, floor - 30), between(90, 150), between(60, 100)];
      if (clear(x, y) > Math.max(fw, fh) / 2) landmarks.push({ id: id('field', i), kind: 'field', x: ~~x, y: ~~y, w: ~~fw, h: ~~fh });
    }

  const woods = nature === 'forest' ? 1 : nature === 'farm' ? 0 : 1;
  for (let i = 0; i < woods; i++) {
    const big = nature === 'forest';
    landmarks.push({
      id: id('wood', i),
      kind: 'forest',
      x: Math.round(between(big ? 210 : 100, big ? 300 : S - 100)),
      y: Math.round(between(big ? 190 : 90, wet ? 220 : big ? 320 : S - 90)),
      w: Math.round(big ? between(400, 500) : between(150, 250)),
      h: Math.round(big ? between(wet ? 280 : 380, wet ? 330 : 480) : between(130, 210)),
    });
  }
  if (lake)
    landmarks.push({
      id: id('lake'),
      kind: 'lake',
      x: Math.round(lake.x),
      y: Math.round(lake.y),
      r: Math.round(lake.r),
      path: blob(lake.x, lake.y, lake.r, rnd),
    });
  for (const p of paths)
    landmarks.push({ id: p.id, kind: 'path', x: hub[0], y: hub[1], path: p.path, road: nature === 'farm' ? 'cart-track' : 'trail' });
  return { nature, landmarks };
}
