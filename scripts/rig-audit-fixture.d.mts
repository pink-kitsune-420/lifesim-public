import type { SkinnedMesh } from 'three';
import type { Rig3DInstance } from '../apps/web/src/lib/rig3d/rig3d-types';
type Profiles = Record<string, Record<string, number | string>>;
export const profiles: Profiles;
export function createAuditRig(name: string, collection?: Profiles): Rig3DInstance;
export function runFixture(
  name: string,
  makeProbe: (rig: Rig3DInstance, skin: SkinnedMesh, name: string) => (pose: string, step: number, bind?: boolean, cycle?: number) => void,
  options?: { cycles?: number; everyFrame?: boolean; collection?: Profiles },
): void;
