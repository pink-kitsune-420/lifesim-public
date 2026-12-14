import type { Mesh } from 'three';
import type { Rig3DInstance } from '../apps/web/src/lib/rig3d/rig3d-types';
interface Surface {
  vertices: number;
  faces: number;
  folded: number;
  slivers: number;
  shortEdges: number;
  normalMismatch: number;
  extension: number;
  compression: number;
}
interface HairPiece extends Surface {
  group: 'bangs' | 'sides' | 'cap' | 'tie';
  firstFace: number;
  self: number;
  attachments: number;
  open?: number;
  rings?: number;
  flat?: number;
  thicknessMm?: number;
  worstQuality: number;
  areaMm2: number;
}
interface HairReading extends Surface {
  self: number;
  roots: number;
  cords: number;
  head: number;
  body: number;
  fabric: number;
  detached: number;
  loose: number;
  looseTies: number;
  open: number;
  rings: number;
  flat: number;
}
export function hairProbe(
  rig: Rig3DInstance,
  onCrossing?: (mesh: Mesh, a: number, b: number, groupA: string, groupB: string) => void,
): {
  metrics: HairReading;
  parts: HairPiece[];
  between: Record<string, number>;
};
