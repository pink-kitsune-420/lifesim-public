import type { Vector3 } from 'three';
import type { Rig3DInstance } from '../apps/web/src/lib/rig3d/rig3d-types';
export interface JoinReading {
  pairs: number;
  gapMm: number;
  maxDegrees: number;
  split: number;
}
export function neckProbe(rig: Rig3DInstance): {
  vertices: number;
  edges: number;
  missing: number;
  weightErrors: number;
  sample(): { neck: JoinReading; uv: JoinReading; lining: JoinReading };
  lines(onlyMissing?: boolean): Vector3[];
};
