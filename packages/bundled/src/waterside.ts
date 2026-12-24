// Jetties and the boats tied up at them, worked out from where the water is. Part of the map data, so the town map
// and the streets always agree.

import { distanceTo, lineAt, METRES_PER_UNIT, RIVER_HALF_WIDTH, samplePath } from './land';
import type { ChunkLandmark, WorldMapChunk } from './world-map-chunks';

const M = 1 / METRES_PER_UNIT;
/** A public boat's size in metres. */
export const ROWING_BOAT = { w: 1.35, d: 3.3 };
const WIDTH = 2;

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

  for (const lm of chunk.landmarks) {
    if (lm.kind === 'lake' && lm.path && (lm.r ?? 0) * METRES_PER_UNIT > 8) {
      // From the near shore, straight below the middle.
      const pts = samplePath(lm.path, 6);
      let y = lm.y;
      while (y < 512 && distanceTo(pts, lm.x, y, true) < 0) y += 0.5;
      if (y < 490) jetty(lm.id, lm.x, y, -1, 5);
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
        if (shore !== null && jetty(lm.id, x, shore, 1, 9)) break;
      }
    }
  }
  return out.length ? { ...chunk, landmarks: [...chunk.landmarks, ...out] } : chunk;
}
