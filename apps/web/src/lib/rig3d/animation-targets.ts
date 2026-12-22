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

  constructor(
    private readonly root: THREE.Object3D,
    private readonly hasHand: (side: Hand) => boolean,
  ) {}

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
        rigLocalToWorld: (p) => this.root.localToWorld(new THREE.Vector3(p.x, p.y, p.z)),
        setHandIkTarget: (side, p) => {
          if (side === 'left' || side === 'right') this[side] = this.hasHand(side) ? validPoint(p) : null;
        },
        setLookAtTarget: (p) => {
          this.gaze = validPoint(p);
        },
        setPhysiologyOverride: (patch) => {
          this.physiology = patch ? { ...patch } : null;
        },
      });
      this.owner = clip;
    } catch (error) {
      this.reset();
      throw error;
    }
  }
}

function validPoint(p: THREE.Vector3 | null) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) ? new THREE.Vector3(p.x, p.y, p.z) : null;
}

/** Ease only the visible pose of a scoped gesture. Targets and effect
 * ownership still end immediately. Never retain world-space IK requests. */
export class GestureTransition {
  private clip?: Rig3DAnimationHook;
  private source?: Rig3DAnimationHook;
  private start?: THREE.Quaternion[];
  private hips = new THREE.Vector3();
  private elapsed = 0;
  private initialized = false;
  private readonly joints: THREE.Bone[];
  private baseline?: THREE.Quaternion[];
  private restore = false;
  constructor(
    bones: THREE.Bone[],
    private readonly extensions: THREE.Bone[],
  ) {
    this.joints = [...bones.slice(0, 19), ...extensions];
  }

  begin(clip: Rig3DAnimationHook | undefined, dt: number, independent: boolean, available: (clip: Rig3DAnimationHook) => boolean) {
    const changed = this.clip !== clip;
    const previous = this.clip;
    this.clip = clip;
    if (changed) {
      this.source = undefined;
      if (this.initialized && independent && dt > 0 && (clip?.frameScopedTargets || !clip) && (previous?.frameScopedTargets || !previous)) {
        this.source = previous ?? clip;
        this.elapsed = 0;
        // Fingers and equipment remain under their own solvers.
        this.start ??= this.joints.map(() => new THREE.Quaternion());
        this.start.forEach((q, i) => q.copy(this.joints[i]!.quaternion));
        this.hips.copy(this.joints[0]!.position);
      }
    }
    // A frame-scoped offset must never become the next frame's rest pose.
    // Several extension joints have no native animation to reset them.
    if (this.restore) {
      this.baseline!.forEach((q, i) => this.extensions[i]!.quaternion.copy(q));
      this.restore = false;
    }
    this.initialized = true;
    if (!this.source) return;
    if (!independent || !available(this.source)) {
      this.source = undefined;
      return;
    }
    this.elapsed += Math.max(0, dt);
    if (this.elapsed >= 0.46) this.source = undefined;
  }

  beforeSample() {
    if (!this.source && !this.clip?.frameScopedTargets) return;
    this.baseline ??= this.extensions.map(() => new THREE.Quaternion());
    this.baseline.forEach((q, i) => q.copy(this.extensions[i]!.quaternion));
    this.restore = true;
  }

  apply() {
    if (!this.source || !this.start) return;
    const remaining = 1 - THREE.MathUtils.smoothstep(this.elapsed, 0, 0.46);
    this.start.forEach((q, i) => this.joints[i]!.quaternion.slerp(q, remaining));
    this.joints[0]!.position.lerp(this.hips, remaining);
    this.joints[0]!.updateMatrixWorld(true);
  }
}
