import type * as THREE from 'three';
import type { SkeletonPose } from '@lifesim/bundled';
import type { OralAnimationInput, OralDebugMetrics } from './oral-anatomy';

export type RenderPassMode = 'color' | 'depth' | 'normal' | 'openpose' | 'lineart';
export type Rig3DCameraPreset = 'full' | 'upper' | 'lower' | 'bust' | 'face' | 'mouth';

export type HumanoidJointKey =
  | 'nose'
  | 'neck'
  | 'head'
  | 'rShoulder'
  | 'rElbow'
  | 'rWrist'
  | 'lShoulder'
  | 'lElbow'
  | 'lWrist'
  | 'rHip'
  | 'rKnee'
  | 'rAnkle'
  | 'lHip'
  | 'lKnee'
  | 'lAnkle'
  | 'rEye'
  | 'lEye'
  | 'rEar'
  | 'lEar';

export type JointWorldMap = Partial<Record<HumanoidJointKey, THREE.Vector3>>;

export interface Rig3DInstance {
  kind: 'procedural' | 'vrm';
  root: THREE.Group;
  applyPose: (pose: SkeletonPose) => void;
  setExpression?: (expr: string) => void;
  setOralState?: (state: Partial<OralAnimationInput>) => void;
  getOralDebugMetrics?: () => OralDebugMetrics | null;
  update: (dtSeconds: number, elapsedSeconds: number) => void;
  updateVisibility?: (camera?: THREE.Camera) => void;
  getJointWorldPositions: () => JointWorldMap;
  getBoundingMetrics: () => { minY: number; maxY: number; centerY: number; height: number };
  dispose: () => void;
}
