import type { Mesh } from 'three';
import type { ShoulderBagProfile } from '@lifesim/bundled';
export interface StrapSample {
  fittedMm: number;
  loopMm: number;
  lengthPct: number;
  shortPct: number;
  longPct: number;
  bandFolds: number;
  bandSlivers: number;
  spans?: number[];
}
export function createStrapProbe(worn: Mesh, profile: ShoulderBagProfile): (active: Mesh, local?: boolean) => StrapSample;
