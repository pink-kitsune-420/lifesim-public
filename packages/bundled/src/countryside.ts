// What lies between towns: mountains, hills, lakes, woods, moor, marsh, fields and footpaths. Each tile is worked out on its own, yet paths
// meet at the borders because both sides ask the same question about the edge they share.

import { distanceTo, METRES_PER_UNIT, samplePath, WORLD_CHUNK_SIZE } from './land';
import type { ChunkLandmark } from './world-map-chunks';

export type Countryside = 'forest' | 'lake' | 'farm' | 'hills' | 'mountains' | 'moor' | 'marsh' | 'meadow';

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

/** Mountains come in ranges a few tiles across, never right beside a town or the water. */
export function inMountains(o: Pick<CountrysideInput, 'hash' | 'closed' | 'waterSouth'>, cx: number, cy: number): boolean {
  if (o.hash(`range|${Math.floor(cx / 3)}|${Math.floor(cy / 3)}`) % 100 >= 42 || o.waterSouth(cx, cy)) return false;
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) if (o.closed(x, y)) return false;
  return true;
}
const NATURES = ['forest', 'lake', 'farm', 'hills', 'meadow', 'forest', 'moor', 'marsh', 'hills', 'farm', 'forest'] as const;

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
  const nature: Countryside = inMountains(o, cx, cy) ? 'mountains' : NATURES[o.hash(`nature|${cx}|${cy}`) % NATURES.length]!;
  const mountains = nature === 'mountains';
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

  // A cave opens to the south, a little above the middle of the tile, with a path up to it.
  const caves = mountains ? 75 : nature === 'hills' ? 40 : nature === 'forest' || nature === 'moor' ? 15 : 0;
  let cave: Pt | null = null;
  for (let k = 0; k < 12 && !cave && o.hash(`cave|${cx}|${cy}`) % 100 < caves; k++) {
    const side = k % 2 ? 1 : -1;
    const at: Pt = [Math.round(hub[0] + side * between(60, 120)), Math.round(hub[1] + between(-90, 60))];
    if (clear(...at) < 20) continue;
    cave = at;
    const front: Pt = [at[0], at[1] + 14];
    const f = (p: Pt) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    paths.push({
      id: id('path', 9),
      path: `M ${f(hub)} C ${f([hub[0] + side * 34, Math.max(hub[1], front[1]) + 10])}, ${f([front[0], front[1] + 40])}, ${f(front)}`,
    });
    lines.push(samplePath(paths.at(-1)!.path, 14));
  }

  // One great shoulder of rock to a tile, which runs into its neighbours'. The crags on top make it a mountain.
  const peak: Pt = [between(196, 316), between(190, 300)];
  if (mountains) {
    const r = between(530, 620);
    landmarks.push({
      id: id('mountain'),
      kind: 'hill',
      x: Math.round(peak[0]),
      y: Math.round(peak[1]),
      w: Math.round(r * 2),
      h: Math.round(r * 2 * between(0.93, 1)),
      rise: Math.round(r * METRES_PER_UNIT * between(0.108, 0.122) * 10) / 10,
      rocky: true,
    });
  }

  // Broad, gentle hills. How high follows from how wide, so none is too steep to walk or see over.
  const hills = mountains || nature === 'marsh' ? 0 : nature === 'hills' ? 3 : nature === 'farm' || nature === 'meadow' ? 1 : 2;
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
  for (let r = nature === 'lake' ? 150 : 52; nature !== 'farm' && !mountains && !lake && r > 40; r *= 0.93)
    for (let k = 0; k < 6 && !lake; k++) {
      const [x, y] = [between(40, S - 40), between(40, floor)];
      if (clear(x, y) > r * 1.12 + 12) lake = { x, y, r };
    }
  if (lake && nature !== 'lake' && nature !== 'marsh' && rnd() > 0.4) lake = null;

  if (nature === 'farm')
    for (let i = 0; i < 4; i++) {
      const [x, y, fw, fh] = [between(80, S - 80), between(60, floor - 30), between(90, 150), between(60, 100)];
      if (clear(x, y) > Math.max(fw, fh) / 2) landmarks.push({ id: id('field', i), kind: 'field', x: ~~x, y: ~~y, w: ~~fw, h: ~~fh });
    }

  /** What already stands here, as circles. */
  const taken: [number, number, number][] = [
    ...(lake ? [[lake.x, lake.y, lake.r * 1.15] as [number, number, number]] : []),
    ...(cave ? [[...cave, 34] as [number, number, number]] : []),
  ];
  const room = (x: number, y: number, r: number) =>
    x > r && y > r && x < S - r && y < floor + 60 - r && clear(x, y) > r + 5 && taken.every(([a, b, q]) => Math.hypot(a - x, b - y) > q + r);
  if (cave) landmarks.push({ id: id('cave'), kind: 'cave', x: cave[0], y: cave[1] });
  const crag = (i: number, x: number, y: number, size: number, tall: number) => {
    if (!room(x, y, size / 2)) return;
    taken.push([x, y, size * 0.32]);
    landmarks.push({
      id: id('crag', i),
      kind: 'crag',
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(size),
      h: Math.round(size * between(0.62, 0.85)),
      rise: Math.round(tall * 10) / 10,
    });
  };
  if (mountains) {
    // Tallest round the summit, then broken bands of cliff further down.
    for (let i = 0; i < 9; i++) {
      const [a, q] = [between(0, Math.PI * 2), between(0, 46)];
      crag(i, peak[0] + Math.cos(a) * q, peak[1] + Math.sin(a) * q * 0.7, between(26, 40), between(10, 17));
    }
    for (let band = 0; band < 5; band++) {
      const [from, r, run] = [between(0, Math.PI * 2), between(85, 215), 4 + Math.floor(rnd() * 5)];
      for (let k = 0; k < run; k++) {
        const a = from + (k * 17) / r;
        crag(
          10 + band * 10 + k,
          peak[0] + Math.cos(a) * r,
          peak[1] + Math.sin(a) * r * 0.86,
          between(19, 30),
          between(4, 9) * (1 - Math.abs(k / run - 0.5) * 0.7),
        );
      }
    }
  } else if (nature === 'hills' || nature === 'moor')
    for (let i = 0; i < 9; i++) crag(i, between(40, S - 40), between(40, floor), between(9, 18), between(1.4, 3.6));

  // Something people left behind long ago.
  const relic =
    nature === 'moor' ? 'stones' : nature === 'farm' || nature === 'marsh' ? null : o.hash(`relic|${cx}|${cy}`) % 100 < 28 ? 'ruin' : null;
  if (relic)
    for (let k = 0; k < 24; k++) {
      const [x, y, r] = [between(70, S - 70), between(70, floor - 20), relic === 'stones' ? 30 : 26];
      if (!room(x, y, r)) continue;
      taken.push([x, y, r]);
      landmarks.push({ id: id(relic), kind: relic, x: Math.round(x), y: Math.round(y), w: r * 2, h: Math.round(r * 1.5) });
      break;
    }

  const woods = nature === 'farm' || mountains || nature === 'moor' || nature === 'marsh' ? 0 : 1;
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
