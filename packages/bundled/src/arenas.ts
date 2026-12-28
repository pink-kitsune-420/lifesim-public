// Arenas. One is far larger than a block between streets, so it stands on level ground of its own beside the town, the way
// airfields do, with room for the cars of those who come. A setting gets one by naming the district it belongs to.

import type { Id } from '@lifesim/engine';
import { METRES_PER_UNIT } from './land';
import { ROAD_KINDS, roadWidth } from './roads';
import type { ChunkHall, ChunkLandmark, ChunkRoadSegment } from './world-map-chunks';

export interface ArenaSite {
  id: Id;
  name: string;
  /** The district it lies beside. */
  beside: Id;
}
export const ARENAS: readonly ArenaSite[] = [{ id: 'northgate.arena', name: 'Northgate Arena', beside: 'northgate' }];

const units = (m: number) => Math.round(m / METRES_PER_UNIT);

/** On the larger side of the one road that goes by, its gate to the south, with a car park and a paved way up to it. */
export function arenaLayout(site: ArenaSite, road: ChunkRoadSegment): { hall: ChunkHall; landmarks: ChunkLandmark[] } {
  const half = roadWidth(ROAD_KINDS[road.road]) / 2 / METRES_PER_UNIT;
  const upright = Math.abs(road.x2 - road.x1) < Math.abs(road.y2 - road.y1);
  const paving = (id: string, what: string | undefined, x: number, y: number, w: number, h: number): ChunkLandmark => ({
    id,
    kind: 'paving',
    ...(what ? { what } : {}),
    x,
    y,
    w,
    h,
  });
  const hall = (x: number, y: number, w: number, h: number): ChunkHall => ({
    id: site.id,
    name: site.name,
    kind: 'stadium',
    archetype: 'stadium-arena',
    x,
    y,
    w,
    h,
    storeys: 4,
  });
  if (upright) {
    // Beside the road: the arena at the back, its car park in front of the gate.
    const edge = (road.x1 + road.x2) / 2 + half + 10;
    const x = Math.round((edge + 504) / 2);
    const [w, h] = [units(80), units(90)];
    const front = 16 + h;
    return {
      hall: hall(x, 16 + h / 2, w, h),
      landmarks: [
        paving('forecourt', undefined, x, front + 17, w, 34),
        paving('car-park', 'car-park', x, front + 34 + 72, w, 144),
        paving('drive', 'tarmac', (edge - 10 + x - w / 2) / 2, front + 106, x - w / 2 - edge + 12, 18),
      ],
    };
  }
  // The road passes south of it: the car park lies beside the arena.
  const edge = (road.y1 + road.y2) / 2 - half - 6;
  const [w, h] = [units(90), units(76)];
  const y = edge - 26 - h / 2;
  return {
    hall: hall(16 + w / 2, y, w, h),
    landmarks: [
      paving('forecourt', undefined, 16 + w / 2, edge - 12, w, 24),
      paving('car-park', 'car-park', 390, edge - 90, 216, 144),
      paving('drive', 'tarmac', 390, edge - 6, 18, 26),
    ],
  };
}
