// Jetties, the boats tied up at them, and what lies on the bottom, worked out from where the water is. Part of the map data, so the town map
// and the streets always agree.

import { distanceTo, lineAt, METRES_PER_UNIT, RIVER_HALF_WIDTH, samplePath } from './land';
import type { ChunkLandmark, WorldMapChunk } from './world-map-chunks';

const M = 1 / METRES_PER_UNIT;
/** A public boat's size in metres. */
export const ROWING_BOAT = { w: 1.35, d: 3.3 };
/** The biggest of those with a deck, for the room it needs at a jetty. */
const BIG_BOAT = { w: 3.8, d: 11 };
const WIDTH = 2;
/** Half the metres across a lake needs before a big boat is any use on it. */
const ROOMY = 30;

/** Add jetties with their boats to a chunk with water in it. */
export function addMoorings(chunk: WorldMapChunk): WorldMapChunk {
  const out: ChunkLandmark[] = [];
  const free = (x: number, y: number, w: number, h: number) =>
    [...chunk.plots, ...chunk.infill, ...chunk.landmarks.filter((l) => l.kind === 'bridge' || l.kind === 'prop')].every(
      (p) => Math.abs(p.x - x) > ((p.w ?? 8) + w) / 2 + 2 || Math.abs(p.y - y) > ((p.h ?? 8) + h) / 2 + 2,
    ) &&
    chunk.roads.every((r) => {
      const [x0, x1, y0, y1] = [Math.min(r.x1, r.x2), Math.max(r.x1, r.x2), Math.min(r.y1, r.y2), Math.max(r.y1, r.y2)];
      return x + w / 2 < x0 - 26 || x - w / 2 > x1 + 26 || y + h / 2 < y0 - 26 || y - h / 2 > y1 + 26;
    });
  /** From the land at `shore` out over the water, `dir` -1 up the map or 1 down it, with a boat beside its far end. */
  const jetty = (id: string, x: number, shore: number, dir: 1 | -1, reach: number, what = 'rowing-boat') => {
    const [w, h] = [WIDTH * M, (reach + 1.4) * M];
    const y = shore + (dir * (reach - 1.4) * M) / 2;
    if (!free(x, y, w, h)) return false;
    out.push({ id: `${id}-jetty`, kind: 'pier', x, y, w, h });
    out.push({
      id: `${id}-boat`,
      kind: 'mooring',
      x: x + (WIDTH / 2 + ROWING_BOAT.w / 2 + 0.25) * M,
      y: shore + dir * (reach - 1.5) * M,
      what,
      turns: dir > 0 ? 0 : 2,
    });
    return true;
  };

  /** On the other side of a jetty, one with a deck to walk about on, far enough out to float. */
  const bigBoat = (id: string, x: number, shore: number, dir: 1 | -1) =>
    out.push({
      id: `${id}-big-boat`,
      kind: 'mooring',
      x: x - (WIDTH / 2 + BIG_BOAT.w / 2 + 0.3) * M,
      y: shore + dir * 11.5 * M,
      what: 'big-boat',
      turns: dir > 0 ? 0 : 2,
    });

  for (const lm of chunk.landmarks) {
    if (lm.kind === 'lake' && lm.path && (lm.r ?? 0) * METRES_PER_UNIT > 8) {
      // From the near shore, straight below the middle.
      const pts = samplePath(lm.path, 6);
      let y = lm.y;
      while (y < 512 && distanceTo(pts, lm.x, y, true) < 0) y += 0.5;
      const room = (lm.r ?? 0) * METRES_PER_UNIT > ROOMY;
      if (y < 490 && jetty(lm.id, lm.x, y, -1, room ? 9 : 5) && room) bigBoat(lm.id, lm.x, y, -1);
    } else if (lm.kind === 'water-body' && lm.path && chunk.biome === 'river-city') {
      const line = samplePath(lm.path);
      for (const x of [330, 180, 420, 90]) {
        const mid = lineAt(line, x);
        if (mid !== null && jetty(lm.id, x, mid + RIVER_HALF_WIDTH * M, -1, 2.7)) break;
      }
    } else if (lm.kind === 'water-body' && lm.path) {
      // Every so often along a wild coast, and always by a town.
      if (!chunk.curated && chunk.seed % 2) continue;
      const line = samplePath(lm.path).filter(([, y]) => y < 440);
      for (const x of [300, 340, 120, 420, 60]) {
        const shore = lineAt(line, x);
        if (shore === null || !jetty(lm.id, x, shore, 1, 9)) continue;
        bigBoat(lm.id, x, shore, 1);
        break;
      }
    }
  }
  return out.length ? { ...chunk, landmarks: [...chunk.landmarks, ...out] } : chunk;
}

/** Put wrecks and ruins on the bottom of the sea and of larger lakes. Which tile has what never changes. */
export function addSunken(chunk: WorldMapChunk): WorldMapChunk {
  const out: ChunkLandmark[] = [];
  const old = chunk.kit === 'medieval';
  if (chunk.kind === 'water') {
    // A wreck lies within a good swim of the town; elsewhere they are few and far between.
    const home = chunk.cx === 0 && chunk.cy === 1;
    const n = ((chunk.seed % 7) + 7) % 7;
    if (home || n === 1)
      out.push({ id: 'wreck', kind: 'sunken', what: 'wreck', x: home ? 250 : 90 + n * 48, y: home ? 118 : 260, turns: chunk.seed % 2 ? 1 : 0 });
    if (home || n === 4) out.push({ id: 'ruin', kind: 'sunken', what: 'ruin', x: home ? 400 : 200, y: home ? 330 : 190 });
  }
  for (const lm of chunk.landmarks)
    if (lm.kind === 'lake' && (lm.r ?? 0) * METRES_PER_UNIT > 13)
      out.push({ id: `${lm.id}-below`, kind: 'sunken', what: old && (lm.r ?? 0) * METRES_PER_UNIT > 20 ? 'ruin' : 'boat', x: lm.x, y: lm.y });
  return out.length ? { ...chunk, landmarks: [...chunk.landmarks, ...out] } : chunk;
}
