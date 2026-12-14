import type { SkinnedMesh, Vector3 } from 'three';
import type { Rig3DInstance } from '../apps/web/src/lib/rig3d/rig3d-types';

export interface BandSample {
  skin: number;
  cloth: number;
  visible: number;
  counts: { skin: number; cloth: number; mixed: number; visible: number; kneeSkin?: number; kneeCloth?: number; kneeMixed?: number };
  parts: Record<string, number>;
  examples?: [string, number, string, number][];
}

export interface CollarSample extends BandSample {
  quality: { folded: number; slivers: number; degenerate: number; normalMismatch: number; worstQuality: number; minFacing: number };
  flagged: [string, number, string, boolean][];
}
export function bandProbe(
  rig: Rig3DInstance,
  skin: SkinnedMesh,
  band: 'collar' | 'coat',
): (bind: boolean, markers?: Vector3[], highlight?: (name: string, triangle: number, why: string, visible: boolean) => void) => CollarSample;
export function bandProbe(rig: Rig3DInstance, skin: SkinnedMesh, band?: boolean | 'feet'): (bind: boolean, markers?: Vector3[]) => BandSample;
