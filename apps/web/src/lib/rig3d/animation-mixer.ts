import * as THREE from 'three';

export interface SkeletonCrossFader {
  readonly active: boolean;
  readonly progress: number;
  begin: (currentBonesOrQuats: readonly (THREE.Bone | THREE.Quaternion)[], currentHipPos: THREE.Vector3, durationSec?: number) => void;
  step: (
    dt: number,
    targetBones: THREE.Bone[],
    targetHipPos: THREE.Vector3,
    outSmoothQuats: THREE.Quaternion[],
    outSmoothHipPos: THREE.Vector3,
  ) => boolean;
  cancel: () => void;
  rebase: (frame: THREE.Matrix4) => void;
}

const _rotExtract = new THREE.Matrix4();
const _rebaseQuat = new THREE.Quaternion();

/**
 * Dual-clip full-skeleton shortest-arc quaternion cross-fader.
 * Pre-allocates snapshot storage for zero per-frame GC allocations.
 */
export function createSkeletonCrossFader(boneCount: number): SkeletonCrossFader {
  const fromQuats = Array.from({ length: boneCount }, () => new THREE.Quaternion());
  const fromHipPos = new THREE.Vector3();
  let elapsed = 0;
  let duration = 0.28;
  let active = false;

  return {
    get active() {
      return active;
    },
    get progress() {
      return active ? Math.min(1, elapsed / Math.max(1e-4, duration)) : 1;
    },
    begin(currentBonesOrQuats, currentHipPos, durationSec = 0.28) {
      for (let i = 0; i < currentBonesOrQuats.length && i < fromQuats.length; i++) {
        const entry = currentBonesOrQuats[i]!;
        fromQuats[i]!.copy('quaternion' in entry ? entry.quaternion : entry);
      }
      fromHipPos.copy(currentHipPos);
      elapsed = 0;
      duration = Math.max(0.08, durationSec);
      active = true;
    },
    step(dt, targetBones, targetHipPos, outSmoothQuats, outSmoothHipPos) {
      if (!active) return false;
      if (dt > 0) elapsed += dt;
      const u = Math.min(1, elapsed / Math.max(1e-4, duration));
      // Smooth Hermite S-curve for C1-continuous starts and landings.
      const w = u * u * (3 - 2 * u);

      outSmoothHipPos.copy(fromHipPos).lerp(targetHipPos, w);
      targetHipPos.copy(outSmoothHipPos);

      for (let i = 0; i < targetBones.length && i < fromQuats.length; i++) {
        // THREE.Quaternion.slerp already chooses the shortest hemisphere arc.
        outSmoothQuats[i]!.copy(fromQuats[i]!).slerp(targetBones[i]!.quaternion, w);
        targetBones[i]!.quaternion.copy(outSmoothQuats[i]!);
      }

      if (u >= 1) active = false;
      return true;
    },
    cancel() {
      active = false;
      elapsed = 0;
    },
    rebase(frame) {
      if (!active) return;
      _rebaseQuat.setFromRotationMatrix(_rotExtract.extractRotation(frame)).normalize();
      fromHipPos.applyMatrix4(frame);
      fromQuats[0]?.premultiply(_rebaseQuat);
    },
  };
}
