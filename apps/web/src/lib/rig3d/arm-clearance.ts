import { MathUtils, Quaternion, Vector3, type Bone, type BufferGeometry } from 'three';
import { visitFittedSurface, type EvaluatedUniversalHuman } from './universal-human-data';

type Point = { angle: number; radius: number; depth: number };

/** Work in a polar section around the shoulder. In a lowered arm the inner
 * sleeve sweeps towards the side seam. Pairs at like radii and depths reach
 * one another first. Skip their connected hinge, which bends continuously. */
function fittedOpening(ev: EvaluatedUniversalHuman, joints: readonly Vector3[], panels: readonly BufferGeometry[], i: number, sign: number) {
  const { bodySkinIdx: idx, bodySkinW: w } = ev.asset;
  const socket = joints[i]!,
    elbow = joints[i + 1]!;
  const length = socket.distanceTo(elbow);
  const bind = Math.atan2(sign * (elbow.x - socket.x), socket.y - elbow.y);
  const sleeves: Point[] = [],
    sides: Point[] = [];
  function add(id: number, x: number, y: number, z: number) {
    const dx = sign * (x - socket.x),
      dy = socket.y - y,
      depth = z - socket.z;
    if (dx < -0.45 * sign * socket.x || dy <= 0 || Math.abs(depth) > 0.1) return;
    const r2 = dx * dx + dy * dy;
    if (r2 < (0.22 * length) ** 2 || r2 > (0.77 * length) ** 2) return;
    const k = id * 4;
    let a = 0;
    for (let c = 0; c < 4; c++) if (idx[k + c] === i) a += w[k + c]!;
    const pool = a > 219 ? sleeves : a < 36 && (idx[k] === 1 || idx[k] === 2) ? sides : null;
    if (!pool) return;
    pool.push({ angle: Math.atan2(dx, dy), radius: Math.sqrt(r2), depth });
  }
  visitFittedSurface(ev, panels, add);
  let opening = 0;
  for (const a of sleeves)
    for (const b of sides) {
      const d = bind - a.angle + b.angle;
      if (d <= opening) continue;
      const r = a.radius - b.radius,
        z = a.depth - b.depth;
      if (Math.abs(r) > 0.03 || Math.abs(z) > 0.045) continue;
      opening = Math.max(opening, d - 2 * Math.sqrt(r * r + z * z));
    }
  return opening;
}

export function createArmClearance(
  ev: EvaluatedUniversalHuman,
  joints: readonly Vector3[],
  panels: readonly BufferGeometry[],
  bones: readonly Bone[],
) {
  const axis = new Vector3(),
    rot = new Quaternion(),
    q = new Quaternion(),
    u = new Vector3();
  const rad = Math.PI / 180;
  const line = new Vector3(),
    outward = new Vector3(),
    palm = new Quaternion();
  const arm = (i: number, sign: number) => {
    const collar = bones[i - 1]!,
      upper = bones[i]!,
      elbow = bones[i + 1]!,
      wrist = bones[i + 2]!;
    let opening = fittedOpening(ev, joints, panels, i, sign);
    const span = () => elbow.position.length() * Math.sin(Math.min(Math.PI / 2, opening));
    return {
      span,
      // An anchored wrist leaves one free rotation about the line
      // between socket and wrist. Use it to clear a loaded sleeve
      // without sliding the grip or stretching either arm segment.
      aroundWrist(weight: number) {
        if (weight <= 0 || opening <= 0) return;
        u.copy(elbow.position).applyQuaternion(upper.quaternion);
        outward.set(sign, 0, 0).applyQuaternion(q.copy(collar.quaternion).invert());
        const space = span();
        const missing = space * 1.09 - u.dot(outward);
        if (missing <= 0) return;
        q.multiplyQuaternions(upper.quaternion, elbow.quaternion);
        line.copy(wrist.position).applyQuaternion(q).add(u).normalize();
        // The lateral derivative vanishes on a straight or fully
        // outstretched arm. Fade out instead of choosing a new pole.
        const slope = axis.crossVectors(line, u).dot(outward);
        const lowered = MathUtils.smoothstep(-u.y / Math.max(0.001, u.length()), 0.14, 0.38);
        const gain = lowered * MathUtils.smoothstep(Math.abs(slope), 0.012, 0.055);
        if (!gain) return;
        const angle = Math.sign(slope) * gain * weight * Math.min(0.46, missing / Math.max(0.03, Math.abs(slope)));
        palm.multiplyQuaternions(q, wrist.quaternion);
        upper.quaternion.premultiply(rot.setFromAxisAngle(line, angle));
        wrist.quaternion.multiplyQuaternions(upper.quaternion, elbow.quaternion).invert().multiply(palm);
        upper.updateMatrixWorld(true);
      },
      refit() {
        opening = fittedOpening(ev, joints, panels, i, sign);
      },
      apply(weight: number) {
        if (weight <= 0 || opening === 0) return;
        q.copy(collar.quaternion).multiply(upper.quaternion);
        u.copy(elbow.position).normalize().applyQuaternion(q);
        const lowered = MathUtils.smoothstep(-u.y, 0.22, 0.52);
        if (lowered === 0) return;
        const alpha = Math.atan2(u.x * sign, -u.y);
        const theta = Math.asin(MathUtils.clamp(u.z, -1, 1));
        // A low clavicle and a swinging humerus use more of the available
        // gap. Near rest let the underarm compress a little. Fade as the arm
        // comes up, to preserve an overhead reach.
        const shoulderDrop = upper.position.y - axis.copy(upper.position).applyQuaternion(collar.quaternion).y;
        const travel = 1 - MathUtils.smoothstep(Math.abs(theta), 0.42, 0.83);
        const relief = MathUtils.smoothstep(opening, 19 * rad, 32 * rad);
        const neutral = 1 - MathUtils.smoothstep(Math.abs(theta), 0.12, 0.36);
        // Deep shells need more of the clearance measured at fitting.
        // Keep the full resting compression for a close-fitting sleeve.
        const restCompression = 5 - 1.35 * MathUtils.smoothstep(opening, 26 * rad, 33 * rad);
        const desired =
          opening + 2 * rad + travel * (Math.max(0, shoulderDrop) * 11 + Math.abs(theta) * 0.4) - relief * neutral * restCompression * rad;
        const turn = MathUtils.clamp(desired - alpha, 0, 24 * rad) * weight * lowered;
        // Split abduction across the collar and upper arm. Counter-rotate
        // at the elbow so a small clearance change cannot swing the entire
        // forearm outward by the same angle.
        const lift = Math.min(0.65 * turn, 9 * rad);
        if (turn > 0) {
          collar.quaternion.premultiply(rot.setFromAxisAngle(axis.set(0, 0, sign), lift));
          axis.set(0, 0, sign).applyQuaternion(q.copy(collar.quaternion).invert());
          upper.quaternion.premultiply(rot.setFromAxisAngle(axis, turn - lift));
          axis.applyQuaternion(q.copy(upper.quaternion).invert());
          elbow.quaternion.premultiply(rot.setFromAxisAngle(axis, -1.12 * turn));
        }
      },
    };
  };
  const left = arm(6, 1),
    right = arm(10, -1);
  return {
    sleeveSpan(leftHand: boolean) {
      return (leftHand ? left : right).span();
    },
    aroundWrist(leftHand: boolean, weight: number) {
      (leftHand ? left : right).aroundWrist(MathUtils.clamp(weight, 0, 1));
    },
    refit() {
      left.refit();
      right.refit();
    },
    apply(wL: number, wR: number) {
      left.apply(wL);
      right.apply(wR);
    },
  };
}
