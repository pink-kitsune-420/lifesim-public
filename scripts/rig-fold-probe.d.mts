import type { SkinnedMesh, Vector3 } from 'three';
import type { Rig3DInstance } from '../apps/web/src/lib/rig3d/rig3d-types';

export interface FoldReading {
  triangles: number;
  folded: number;
  slivers: number;
  normalMismatch: number;
  degenerate: number;
  minAreaMm2: number;
  minAlignment: number;
  worstQuality: number;
  flagged: number[];
}
export interface FoldMarker {
  name: string;
  face: number;
  thin: boolean;
  fold: boolean;
  points: [Vector3, Vector3, Vector3];
}
export const panelNames: string[];
export function foldProbe(rig: Rig3DInstance, torso: SkinnedMesh): (bind?: boolean, markers?: FoldMarker[]) => Record<string, FoldReading>;
