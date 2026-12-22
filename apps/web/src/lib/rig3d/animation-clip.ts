import type { MotionStyle } from './motion-style';
import type { BodyAnimationId } from './rig3d-types';

export type EasingKind = 'linear' | 'smoothstep' | 'easeInOutCubic' | 'easeOutBack' | 'hermite' | 'quintic';

export interface BoneTrackKeyframe {
  /** Time in seconds within [0, clip.durationSec]. */
  t: number;
  /** Local Euler XYZ rotation offset in radians. */
  rot?: readonly [number, number, number];
  /** Local hip/bone position offset in metres. */
  pos?: readonly [number, number, number];
  /** Easing curve from this keyframe to the next. Defaults to 'smoothstep'. */
  ease?: EasingKind;
  /** Optional incoming tangent for cubic Hermite rotation interpolation (rad/s). */
  inTangent?: readonly [number, number, number];
  /** Optional outgoing tangent for cubic Hermite rotation interpolation (rad/s). */
  outTangent?: readonly [number, number, number];
}

export type LayerMaskId = 'full' | 'upper' | 'lower' | 'arms' | 'spine-head';

export interface AnimationClip {
  id: BodyAnimationId;
  durationSec: number;
  loop: boolean;
  layer: LayerMaskId;
  /** Enables gentle biped floor grounding after pose blending. */
  grounded?: boolean;
  /** True when the clip places the body supine/horizontal (suppresses standing floor clamp). */
  supine?: boolean;
  /** Optional whole-body recline pitch passed to `recline()` when supported. */
  reclinePitch?: number;
  /** Optional baseline hip Y override in metres (used by supine/lying/floor poses). */
  hipBaseY?: number;
  /** Optional hip drop multiplier relative to biped track pos[1] (defaults to 1). */
  hipDropM?: number;
  /** Recommended cross-fade duration when entering this clip (seconds). */
  crossFadeSec?: number;
  /** Whether the clip drives expressive hips/legs; false disables lower tracks on non-bipeds automatically. */
  usesBipedalLegs?: boolean;
  /** Relative wag/bounce energy for secondary-motion tails (0..1.5). */
  tailEnergy?: number;
  /** Relative flap/settle energy for secondary-motion wings (0..1.5). */
  wingEnergy?: number;
  /** Declarative bone tracks keyed by skeleton bone name. */
  tracks: Readonly<Record<string, readonly BoneTrackKeyframe[]>>;
}

const UPPER_BONES: ReadonlySet<string> = new Set([
  'spine',
  'chest',
  'neck',
  'head',
  'lShoulder',
  'rShoulder',
  'lUpperArm',
  'rUpperArm',
  'lForearm',
  'rForearm',
  'lHand',
  'rHand',
]);

const LOWER_BONES: ReadonlySet<string> = new Set(['hips', 'lThigh', 'rThigh', 'lShin', 'rShin', 'lFoot', 'rFoot', 'lToe', 'rToe']);

const ARM_BONES: ReadonlySet<string> = new Set(['lShoulder', 'rShoulder', 'lUpperArm', 'rUpperArm', 'lForearm', 'rForearm', 'lHand', 'rHand']);

const SPINE_HEAD_BONES: ReadonlySet<string> = new Set(['spine', 'chest', 'neck', 'head']);

const LEG_ONLY_BONES: ReadonlySet<string> = new Set(['lThigh', 'rThigh', 'lShin', 'rShin', 'lFoot', 'rFoot', 'lToe', 'rToe']);

export const LAYER_MASK_BONES: Readonly<Record<LayerMaskId, ReadonlySet<string> | null>> = {
  full: null,
  upper: UPPER_BONES,
  lower: LOWER_BONES,
  arms: ARM_BONES,
  'spine-head': SPINE_HEAD_BONES,
};

export function boneAllowedInLayer(boneName: string, layer: LayerMaskId, bipedalLegs: boolean): boolean {
  if (!bipedalLegs && LEG_ONLY_BONES.has(boneName)) return false;
  const mask = LAYER_MASK_BONES[layer];
  return mask === null || mask.has(boneName);
}

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

/** Pure easing curve evaluator with optional motionStyle sharpening. */
export function evaluateEasing(rawU: number, kind: EasingKind = 'smoothstep', motionStyle?: MotionStyle): number {
  const u = clamp01(rawU);
  let e: number;
  switch (kind) {
    case 'linear':
      e = u;
      break;
    case 'easeInOutCubic':
      e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      break;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      e = 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
      break;
    }
    case 'quintic':
    case 'hermite':
      e = u * u * u * (u * (u * 6 - 15) + 10);
      break;
    case 'smoothstep':
    default:
      e = u * u * (3 - 2 * u);
      break;
  }
  if (motionStyle === 'exaggerated' && kind !== 'linear' && kind !== 'easeOutBack') {
    const ec = clamp01(e);
    return ec * ec * (3 - 2 * ec);
  }
  if (motionStyle === 'natural' && kind === 'easeOutBack') {
    return u * u * (3 - 2 * u);
  }
  return e;
}

export interface ClipSampleOut {
  hasRot: boolean;
  hasPos: boolean;
  rot: [number, number, number];
  pos: [number, number, number];
}

export function createClipSampleOut(): ClipSampleOut {
  return { hasRot: false, hasPos: false, rot: [0, 0, 0], pos: [0, 0, 0] };
}

/**
 * Sample a bone track into a pre-allocated output struct (zero heap allocations).
 * Supports cyclic looping with smooth seam wrap and optional cubic Hermite tangents.
 */
export function evaluateTrackSample(
  keys: readonly BoneTrackKeyframe[],
  timeSec: number,
  durationSec: number,
  loop: boolean,
  motionStyle: MotionStyle | undefined,
  out: ClipSampleOut,
): ClipSampleOut {
  out.hasRot = false;
  out.hasPos = false;
  const n = keys.length;
  if (n === 0) return out;
  const dur = Math.max(1e-4, durationSec);
  const t = loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));

  if (n === 1) {
    const k = keys[0]!;
    if (k.rot) {
      out.hasRot = true;
      out.rot[0] = k.rot[0];
      out.rot[1] = k.rot[1];
      out.rot[2] = k.rot[2];
    }
    if (k.pos) {
      out.hasPos = true;
      out.pos[0] = k.pos[0];
      out.pos[1] = k.pos[1];
      out.pos[2] = k.pos[2];
    }
    return out;
  }

  // Locate surrounding keyframes [k0, k1]
  let idx0 = n - 1;
  let idx1 = 0;
  let dtSeg = dur;
  let localT = 0;

  if (t < keys[0]!.t) {
    if (loop) {
      idx0 = n - 1;
      idx1 = 0;
      dtSeg = Math.max(1e-4, dur - keys[idx0]!.t + keys[0]!.t);
      localT = t + dur - keys[idx0]!.t;
    } else {
      idx0 = 0;
      idx1 = 0;
      dtSeg = 1;
      localT = 0;
    }
  } else if (t >= keys[n - 1]!.t) {
    if (loop) {
      idx0 = n - 1;
      idx1 = 0;
      dtSeg = Math.max(1e-4, dur - keys[idx0]!.t + keys[0]!.t);
      localT = t - keys[idx0]!.t;
    } else {
      idx0 = n - 1;
      idx1 = n - 1;
      dtSeg = 1;
      localT = 0;
    }
  } else {
    for (let i = 0; i < n - 1; i++) {
      if (t >= keys[i]!.t && t <= keys[i + 1]!.t) {
        idx0 = i;
        idx1 = i + 1;
        dtSeg = Math.max(1e-4, keys[idx1]!.t - keys[idx0]!.t);
        localT = t - keys[idx0]!.t;
        break;
      }
    }
  }

  const k0 = keys[idx0]!;
  const k1 = keys[idx1]!;
  const rawU = clamp01(localT / dtSeg);
  const easeKind = k0.ease ?? 'smoothstep';

  if (k0.rot || k1.rot) {
    const r0x = k0.rot ? k0.rot[0] : 0;
    const r0y = k0.rot ? k0.rot[1] : 0;
    const r0z = k0.rot ? k0.rot[2] : 0;
    const r1x = k1.rot ? k1.rot[0] : 0;
    const r1y = k1.rot ? k1.rot[1] : 0;
    const r1z = k1.rot ? k1.rot[2] : 0;
    out.hasRot = true;
    if (easeKind === 'hermite' && (k0.outTangent || k1.inTangent)) {
      const u2 = rawU * rawU;
      const u3 = u2 * rawU;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + rawU;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      const m0x = (k0.outTangent?.[0] ?? 0) * dtSeg;
      const m0y = (k0.outTangent?.[1] ?? 0) * dtSeg;
      const m0z = (k0.outTangent?.[2] ?? 0) * dtSeg;
      const m1x = (k1.inTangent?.[0] ?? 0) * dtSeg;
      const m1y = (k1.inTangent?.[1] ?? 0) * dtSeg;
      const m1z = (k1.inTangent?.[2] ?? 0) * dtSeg;
      out.rot[0] = h00 * r0x + h10 * m0x + h01 * r1x + h11 * m1x;
      out.rot[1] = h00 * r0y + h10 * m0y + h01 * r1y + h11 * m1y;
      out.rot[2] = h00 * r0z + h10 * m0z + h01 * r1z + h11 * m1z;
    } else {
      const w = evaluateEasing(rawU, easeKind, motionStyle);
      out.rot[0] = r0x + (r1x - r0x) * w;
      out.rot[1] = r0y + (r1y - r0y) * w;
      out.rot[2] = r0z + (r1z - r0z) * w;
    }
  }

  if (k0.pos || k1.pos) {
    const p0x = k0.pos ? k0.pos[0] : 0;
    const p0y = k0.pos ? k0.pos[1] : 0;
    const p0z = k0.pos ? k0.pos[2] : 0;
    const p1x = k1.pos ? k1.pos[0] : 0;
    const p1y = k1.pos ? k1.pos[1] : 0;
    const p1z = k1.pos ? k1.pos[2] : 0;
    const w = evaluateEasing(rawU, easeKind === 'hermite' ? 'quintic' : easeKind, motionStyle);
    out.hasPos = true;
    out.pos[0] = p0x + (p1x - p0x) * w;
    out.pos[1] = p0y + (p1y - p0y) * w;
    out.pos[2] = p0z + (p1z - p0z) * w;
  }

  return out;
}

const _sampleScratch = createClipSampleOut();

export interface EvaluateClipCallbacks {
  addEuler: (boneName: string, rx: number, ry: number, rz: number) => void;
  addHipPos: (dx: number, dy: number, dz: number) => void;
  breathWave: number;
  motionAmp: number;
  bipedalLegs: boolean;
  hipDropScale: number;
  motionStyle?: MotionStyle;
  overrideLayer?: LayerMaskId;
  skipBones?: ReadonlySet<string>;
}

/**
 * Evaluate a declarative AnimationClip onto a rig via callbacks.
 * Zero heap allocations per frame.
 */
export function evaluateAnimationClip(clip: AnimationClip, timeSec: number, cb: EvaluateClipCallbacks): void {
  const layer = cb.overrideLayer ?? clip.layer;
  const amp = cb.motionAmp;
  const dropScale = cb.hipDropScale;
  for (const boneName in clip.tracks) {
    if (!Object.prototype.hasOwnProperty.call(clip.tracks, boneName)) continue;
    if (cb.skipBones?.has(boneName)) continue;
    if (!boneAllowedInLayer(boneName, layer, cb.bipedalLegs)) continue;
    const keys = clip.tracks[boneName];
    if (!keys?.length) continue;
    const s = evaluateTrackSample(keys, timeSec, clip.durationSec, clip.loop, cb.motionStyle, _sampleScratch);
    if (s.hasRot) {
      cb.addEuler(boneName, s.rot[0] * amp, s.rot[1] * amp, s.rot[2] * amp);
    }
    if (s.hasPos && boneName === 'hips') {
      cb.addHipPos(s.pos[0] * amp, s.pos[1] * dropScale * amp, s.pos[2] * amp);
    }
  }
}

const builtinClips = new Map<string, AnimationClip>();
const customClips = new Map<string, AnimationClip>();

export function registerBuiltinClip(clip: AnimationClip): void {
  builtinClips.set(clip.id, clip);
}

export function getBuiltinClip(id: BodyAnimationId): AnimationClip | undefined {
  return customClips.get(id) ?? builtinClips.get(id);
}

export function registerAnimationClip(clip: AnimationClip): () => void {
  customClips.set(clip.id, clip);
  return () => {
    if (customClips.get(clip.id) === clip) customClips.delete(clip.id);
  };
}

export function unregisterAnimationClip(id: string): boolean {
  return customClips.delete(id);
}

export function listAnimationClips(): AnimationClip[] {
  const merged = new Map<string, AnimationClip>(builtinClips);
  for (const [k, v] of customClips) merged.set(k, v);
  return [...merged.values()];
}
