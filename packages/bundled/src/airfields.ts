// Airfields. A place of the kind `airfield` doesn't fit into a street, so it gets a tile of its own beside the town: level
// ground, a runway, and somewhere for aircraft to stand. Any setting can have one by having such a place.

import type { Id } from '@lifesim/engine';
import { AIRFIELD_KIND } from '@lifesim/mod-core-life';
import { METRES_PER_UNIT } from './land';
import { ROAD_KINDS, roadWidth, type RoadKindId } from './roads';
import type { ChunkBuildingPlot, ChunkLandmark } from './world-map-chunks';

export { AIRFIELD_KIND };

export interface Tile {
  cx: number;
  cy: number;
}
const AROUND: readonly (readonly [number, number])[] = [
  [1, 0], [0, -1], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1], [2, 0], [0, -2], [-2, 0], [2, -1], [2, -2], [-2, -1],
]; // prettier-ignore

/** The nearest tile to a district that is free; `fit` says how good one is, or null when it is no use at all. */
export function airfieldTile(home: Tile, fit: (cx: number, cy: number) => number | null): Tile | null {
  let best: { at: Tile; cost: number } | null = null;
  AROUND.forEach(([dx, dy], i) => {
    const at = { cx: home.cx + dx, cy: home.cy + dy };
    const worse = fit(at.cx, at.cy);
    if (worse !== null && (!best || worse * 100 + i < best.cost)) best = { at, cost: worse * 100 + i };
  });
  return best && (best as { at: Tile }).at;
}

/** The road goes by south of it, the clubhouse stands beside that, and the runway lies beyond. */
export function airfieldLayout(
  place: { id: Id; name: string; district: Id },
  road: RoadKindId,
): { plot: ChunkBuildingPlot; landmarks: ChunkLandmark[] } {
  const edge = 256 - roadWidth(ROAD_KINDS[road]) / 2 / METRES_PER_UNIT;
  const paving = (id: string, what: string, x: number, y: number, w: number, h: number): ChunkLandmark => ({ id, kind: 'paving', what, x, y, w, h });
  const stands = (id: string, what: string, y: number): ChunkLandmark[] =>
    [222, 288, 366, 444].map((x, i) => ({ id: `${id}-${i}`, kind: 'mooring', what: what || (i < 2 ? 'helicopter' : 'plane'), x, y, turns: 1 }));
  return {
    plot: {
      placeId: place.id,
      name: place.name,
      shortName: place.name.length > 22 ? place.name.slice(0, 20).trimEnd() + '…' : place.name,
      kind: AIRFIELD_KIND,
      districtId: place.district,
      x: 128,
      y: edge - 4 - 15,
      w: 46,
      h: 30,
      front: 'south',
    },
    landmarks: [
      paving('runway', 'runway', 256, 82, 484, 36),
      paving('taxiway', 'apron', 180, 121, 34, 42),
      paving('apron', 'apron', 330, 184, 334, 84),
      ...[222, 288].map((x, i) => paving(`helipad-${i}`, 'helipad', x, 164, 34, 34)),
      { id: 'hangar', kind: 'prop', what: 'hangar', x: 62, y: 180, turns: 1 },
      { id: 'windsock', kind: 'prop', what: 'windsock', x: 146, y: 118 },
      ...stands('stand', '', 164),
      // Kept free for whoever has one of their own.
      ...stands('bay', 'bay', 208),
    ],
  };
}
