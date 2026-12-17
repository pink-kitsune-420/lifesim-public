import * as THREE from 'three';
import type { Rig3DAnimationHook, Rig3DModFrameContext } from './mod-hooks';

type Hand = 'left' | 'right';
type Frame = Rig3DModFrameContext;
type Physiology = Parameters<NonNullable<Frame['setPhysiologyOverride']>>[0];

// A clip samples after the body's pose. The next IK pass may consume its
// targets only while the same registered provider is still eligible.
export class AnimationTargets {
  private owner?: Rig3DAnimationHook;
  left: THREE.Vector3 | null = null;
  right: THREE.Vector3 | null = null;
  gaze: THREE.Vector3 | null = null;
  physiology: Physiology = null;

  constructor(private readonly root: THREE.Object3D, private readonly hasHand: (side: Hand) => boolean) {}

  reset() {
    this.owner = undefined;
    this.left = this.right = this.gaze = null;
    this.physiology = null;
  }

  select(clip: Rig3DAnimationHook | undefined, palette: Frame['palette'], custom: Frame['customAnatomy']) {
    try {
      if (clip?.available && clip.available(palette, custom) !== true) clip = undefined;
    } catch {
      clip = undefined;
    }
    if (this.owner !== clip) this.reset();
    return clip;
  }

  sample(clip: Rig3DAnimationHook, frame: Frame) {
    this.reset();
    try {
      clip.apply?.({
        ...frame,
        rigLocalToWorld: p => this.root.localToWorld(new THREE.Vector3(p.x, p.y, p.z)),
        setHandIkTarget: (side, p) => {
          if (side === 'left' || side === 'right') this[side] = this.hasHand(side) ? validPoint(p) : null;
        },
        setLookAtTarget: p => { this.gaze = validPoint(p); },
        setPhysiologyOverride: patch => { this.physiology = patch ? { ...patch } : null; },
      });
      this.owner = clip;
    } catch (error) {
      this.reset();
      throw error;
    }
  }
}

function validPoint(p: THREE.Vector3 | null) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
    ? new THREE.Vector3(p.x, p.y, p.z) : null;
}
