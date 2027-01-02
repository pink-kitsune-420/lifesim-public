// Pure helper functions extracted from procedural-anime-rig.ts (safe-refactor slice).
import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import { isAdultHooksAllowed } from '@lifesim/bundled';
import type { RigStyleProfile } from './style-profile';
import { inkHullPx, lineArtAmount } from './ink-lines';

export interface RigOutlineMetrics {
  outlineWeight: number;
  outlineColor: string;
  outlineThick: number;
  rigidOutlineThick: number;
  inkAmount: number;
  inkFull: boolean;
  inkPx: number;
}

/** Compute outline thickness and ink line parameters from art-style profile and render spec. */
export function resolveRigOutlineMetrics(profile: RigStyleProfile, lineColor?: string): RigOutlineMetrics {
  const outlineWeight = profile.outlineWeight;
  const outlineColor = lineColor || '#231928';
  const outlineThick = 0.0012 + Math.max(0.35, outlineWeight) * 0.0014;
  const rigidOutlineThick = 0.0011 + Math.max(0.35, outlineWeight) * 0.0012;
  const inkAmount = lineArtAmount(profile);
  return {
    outlineWeight,
    outlineColor,
    outlineThick,
    rigidOutlineThick,
    inkAmount,
    inkFull: inkAmount >= 0.5,
    inkPx: inkHullPx(profile),
  };
}

/** Soft-body slot count strictly gated on adult (18+) uncensored mode. */
export function computeSoftBodySlotCount(pal: Pick<RigPalette, 'dressState' | 'age'>): number {
  return pal.dressState === 'uncensored' && isAdultHooksAllowed(pal.age ?? 0) ? 14 : 12;
}

/** Apply chest breathing expansion scale and shoulder bone lift identically to rig rest pose. */
export function applyChestBreathScale(
  bones: readonly THREE.Bone[],
  restWorldPositions: readonly THREE.Vector3[],
  baseChestScaleY: number,
  wave: number,
): void {
  const chestExp = wave * 0.015;
  bones[2]!.scale.set(1 + chestExp * 0.45, baseChestScaleY, 1 + chestExp * 0.58);
  bones[5]!.position.y = restWorldPositions[5]!.y - restWorldPositions[2]!.y + chestExp * 0.25;
  bones[9]!.position.y = restWorldPositions[9]!.y - restWorldPositions[2]!.y + chestExp * 0.25;
}

/** Append a residual limb contact core capsule descriptor for omitted limb segments. */
export function createResidualContactCore(
  segment: string,
  bones: readonly THREE.Bone[],
  parent: number,
  radius: number,
  scaleXZ: number,
  residualFraction: number,
): { id: string; bone: THREE.Bone; end: THREE.Vector3; radius: number } {
  return {
    id: segment,
    bone: bones[parent]!,
    end: bones[parent + 1]!.position.clone().multiplyScalar(residualFraction),
    radius: radius * scaleXZ,
  };
}
