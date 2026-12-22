import * as THREE from 'three';
import type { JointWorldMap, Rig3DInstance } from './rig3d-types';

const segments = [
  ['lWrist', 'lElbow', 0.135],
  ['rWrist', 'rElbow', 0.135],
  ['lElbow', 'lShoulder', 0.17],
  ['rElbow', 'rShoulder', 0.17],
  ['lHip', 'lKnee', 0.2],
  ['rHip', 'rKnee', 0.2],
  ['lKnee', 'lAnkle', 0.135],
  ['rKnee', 'rAnkle', 0.135],
  ['lHip', 'rHip', 0.42],
  ['lShoulder', 'rShoulder', 0.26],
  ['neck', 'head', 0.67],
] as const;

export interface BodyCapsule {
  id: string;
  start: THREE.Vector3;
  end: THREE.Vector3;
  radiusMm: number;
}

// A profile belongs to one constructed rig. Offsets are in the same local
// coordinates as the rendered sections. These are collision cores, never
// interaction sockets or evidence of permission.
export interface LocalCore {
  id: string;
  bone: THREE.Bone;
  start?: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
}

export interface ContactLayout {
  omitted: ReadonlySet<string>;
  cores: readonly LocalCore[];
}

// A raw joint map retains the original complete humanoid contract. A configured
// rig must supply every remaining segment and every registered core.
type CapsuleSet = BodyCapsule[] & { expectedCount?: number };
function complete(set: CapsuleSet) {
  if (!set.length || set.length !== (set.expectedCount ?? segments.length + 1)) return false;
  return set.every((c) => {
    const lengthSq = c.start.distanceToSquared(c.end);
    return Number.isFinite(c.radiusMm) && c.radiusMm > 0 && Number.isFinite(lengthSq) && lengthSq > 1e-14;
  });
}

export function actorCapsules(actor: Rig3DInstance, joints: JointWorldMap) {
  return bodyCapsules(joints, actor.contactLayout);
}

/** The same shortened cores feed both the collision group and the pair inspector. */
export function bodyCapsules(joints: JointWorldMap, layout?: ContactLayout) {
  const capsules: CapsuleSet = [];
  function add(id: string, p: THREE.Vector3, q: THREE.Vector3, ratio: number) {
    const axis = q.clone().sub(p);
    const length = axis.length();
    if (!Number.isFinite(length) || length < 1e-6) return;
    const radiusMm = THREE.MathUtils.clamp(length * ratio * 1000, 12, 125);
    const half = Math.max(0.001, length * 0.5 - radiusMm * 0.0006);
    const mid = p.clone().lerp(q, 0.5);
    axis.multiplyScalar(half / length);
    capsules.push({ id, start: mid.clone().sub(axis), end: mid.add(axis), radiusMm });
  }
  for (const [a, b, ratio] of segments) {
    if (layout?.omitted.has(a + '-' + b)) continue;
    const p = joints[a],
      q = joints[b];
    if (p && q) add(a + '-' + b, p, q, ratio);
  }
  const { lHip, rHip, lShoulder, rShoulder } = joints;
  if (lHip && rHip && lShoulder && rShoulder) {
    add('trunk', lHip.clone().lerp(rHip, 0.5), lShoulder.clone().lerp(rShoulder, 0.5), 0.23);
  }
  if (layout) {
    capsules.expectedCount = segments.length + 1 - layout.omitted.size + layout.cores.length;
    for (const core of layout.cores) {
      const matrix = core.bone.matrixWorld;
      const start = core.start ? core.start.clone().applyMatrix4(matrix) : new THREE.Vector3().setFromMatrixPosition(matrix);
      const end = core.end.clone().applyMatrix4(matrix);
      const radiusMm = core.radius * matrix.getMaxScaleOnAxis() * 1000;
      capsules.push({ id: core.id, start, end, radiusMm });
    }
  }
  return capsules;
}

export interface BodyClearance {
  /** Negative when the two collision envelopes overlap. */
  gapMm: number;
  first: string;
  second: string;
  overlaps: number;
}

/** Closest points on finite centre lines. Clamp again along the first
 * segment if the optimum on the second lies beyond either endpoint. */
function coreDistance(a: BodyCapsule, b: BodyCapsule, u: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3) {
  u.subVectors(a.end, a.start);
  v.subVectors(b.end, b.start);
  w.subVectors(a.start, b.start);
  const uu = u.lengthSq(),
    vv = v.lengthSq(),
    uv = u.dot(v),
    uw = u.dot(w),
    vw = v.dot(w);
  const det = uu * vv - uv * uv;
  let s = det > 1e-12 * uu * vv ? THREE.MathUtils.clamp((uv * vw - vv * uw) / det, 0, 1) : 0;
  const t = THREE.MathUtils.clamp((uv * s + vw) / vv, 0, 1);
  s = THREE.MathUtils.clamp((uv * t - uw) / uu, 0, 1);
  return w.addScaledVector(u, s).addScaledVector(v, -t).length();
}

/** Snapshot in world space. An incomplete skeleton cannot certify clearance. */
export function measureBodyClearance(first: JointWorldMap, second: JointWorldMap): BodyClearance | null {
  return capsuleClearance(bodyCapsules(first), bodyCapsules(second));
}

export function capsuleClearance(a: BodyCapsule[], b: BodyCapsule[]): BodyClearance | null {
  if (!complete(a) || !complete(b)) return null;
  const u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  const result = { gapMm: Infinity, first: '', second: '', overlaps: 0 };
  for (const left of a)
    for (const right of b) {
      const gap = coreDistance(left, right, u, v, w) * 1000 - left.radiusMm - right.radiusMm;
      if (!Number.isFinite(gap)) return null;
      if (gap < 0) result.overlaps++;
      if (gap < result.gapMm) {
        result.gapMm = gap;
        result.first = left.id;
        result.second = right.id;
      }
    }
  return result;
}

/** Extra spacing along the horizontal unit axis from A to B, in metres.
 * The intersection interval of a single translated capsule pair is convex.
 * Find its far edge, then check all the pairs again. The union of their
 * intervals can have gaps, so a single whole-body binary search is unsafe.
 * The lower bound permits a slow return after a wide pose. */
export function fitCapsules(a: BodyCapsule[], b: BodyCapsule[], axis: THREE.Vector3, minimum = 0): number | null {
  if (
    !complete(a) ||
    !complete(b) ||
    !Number.isFinite(minimum) ||
    minimum < 0 ||
    minimum > 2 ||
    !Number.isFinite(axis.lengthSq()) ||
    Math.abs(axis.lengthSq() - 1) > 1e-6 ||
    axis.y !== 0
  )
    return null;
  const u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  const shifted = { start: new THREE.Vector3(), end: new THREE.Vector3(), id: '', radiusMm: 0 };
  function gap(left: BodyCapsule, right: BodyCapsule, d: number) {
    shifted.start.copy(right.start).addScaledVector(axis, d);
    shifted.end.copy(right.end).addScaledVector(axis, d);
    return coreDistance(left, shifted, u, v, w) - (left.radiusMm + right.radiusMm) / 1000;
  }
  let d = minimum;
  const margin = 0.002;
  for (let pass = 0; pass <= a.length * b.length; pass++) {
    const previous = d;
    for (const left of a)
      for (const right of b) {
        const g = gap(left, right, d);
        if (!Number.isFinite(g)) return null;
        if (g >= margin) continue;
        let lo = d,
          hi = 2;
        if (gap(left, right, hi) < margin) return null;
        for (let j = 0; j < 16; j++) {
          const mid = (lo + hi) * 0.5;
          if (gap(left, right, mid) < margin) lo = mid;
          else hi = mid;
        }
        d = hi;
      }
    if (previous === d) return d;
  }
  return null;
}

/** Continuous screening of linearly moving capsule endpoints. A pair's
 * distance can decrease by at most their combined endpoint travel plus
 * radius change. Split only intervals that cannot be certified clear.
 * An unresolved interval at the depth limit is conservatively flagged. */
export function sweptObstruction(oldA: BodyCapsule[], oldB: BodyCapsule[], a: BodyCapsule[], b: BodyCapsule[]) {
  if (oldA.length !== a.length || oldB.length !== b.length || !a.length || !b.length) return true;
  const travel = (x: BodyCapsule, y: BodyCapsule) =>
    Math.max(x.start.distanceTo(y.start), x.end.distanceTo(y.end)) * 1000 + Math.abs(x.radiusMm - y.radiusMm);
  const u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  const tmp = () => ({ start: new THREE.Vector3(), end: new THREE.Vector3(), radiusMm: 0, id: '' });
  const l = tmp(),
    r = tmp();
  function mix(out: BodyCapsule, x: BodyCapsule, y: BodyCapsule, t: number) {
    out.start.lerpVectors(x.start, y.start, t);
    out.end.lerpVectors(x.end, y.end, t);
    out.radiusMm = x.radiusMm + (y.radiusMm - x.radiusMm) * t;
  }
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) {
      const a0 = oldA[i]!,
        b0 = oldB[j]!,
        a1 = a[i]!,
        b1 = b[j]!;
      if (a0.id !== a1.id || b0.id !== b1.id) return true;
      const speed = travel(a0, a1) + travel(b0, b1);
      const check = (t: number, h: number): boolean => {
        mix(l, a0, a1, t);
        mix(r, b0, b1, t);
        const gap = coreDistance(l, r, u, v, w) * 1000 - l.radiusMm - r.radiusMm;
        if (gap > speed * h) return false;
        if (!(gap > 0) || h <= 1 / 256) return true;
        return check(t - h / 2, h / 2) || check(t + h / 2, h / 2);
      };
      if (check(0.5, 0.5)) return true;
    }
  return false;
}
