import { armPole, solveTwoBone } from './limb-ik';
import { fingertip } from './finger-pad';
// A contact starts at the visible end of the chain. No species, pose id or
// detached prop is required. Distances in a rig are metres, solver units mm.
import { SkinnedMesh, Bone, Matrix4, Quaternion, Vector3, MathUtils } from 'three';
import { distributeWristRoll } from './body-animation';
import type { Rig3DPortBinding } from './body-ports';
import type { Rig3DOrificeSocket } from './orifice-system';
import type { Rig3DFingerEffectorSpec, Rig3DFingerLayout } from './finger-effectors';
import type { Rig3DObjectProfile } from './object-profiles';
import { FINGER_CAPSULE_RADIUS_MM } from './object-profiles';
import { limitProfileDepth } from './contact-solver';

const v = () => new Vector3();
const basis = (forward: Vector3, across: Vector3) => {
  const normal = v().crossVectors(forward, across).normalize();
  const x = v().crossVectors(normal, forward);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, normal, forward));
};

// Keep the same profile object while dimensions stay fixed. The solver
// uses identity for both its cross-section cache and its depth history.
const shapes = new WeakMap<Bone, { key: string; profile: Rig3DObjectProfile }>();
function closedHand(hand: Bone, spec: Rig3DFingerEffectorSpec, span: number, palm: number, forearm: number, pad: number): Rig3DObjectProfile {
  const key = [span, palm, forearm, pad, spec.limb, spec.adultOnly].join('|');
  const cached = shapes.get(hand);
  if (cached?.key === key) return cached.profile;
  const knuckles = span * 0.5 + pad;
  const wrist = Math.max(pad, span * 0.31);
  const reach = spec.limb === 'forearm' ? palm + forearm : palm;
  const profile: Rig3DObjectProfile = {
    id: spec.source + ':' + spec.limb,
    label: spec.limb === 'forearm' ? 'Forearm' : 'Fist',
    lengthMm: reach,
    section(d) {
      if (d < 0 || d > reach) return { a: 0, b: 0 };
      const round = Math.sqrt(1 - Math.max(0, 1 - d / (pad * 1.5)) ** 2);
      const taper = MathUtils.smoothstep(d, palm * 0.38, palm);
      const growth = MathUtils.smoothstep(d, palm, palm + forearm * 0.74);
      const a = MathUtils.lerp(knuckles, wrist, taper) * round + growth * span * 0.19;
      return { a, b: a * MathUtils.lerp(0.81, 0.94, taper) };
    },
    adultOnly: spec.adultOnly,
  };
  shapes.set(hand, { key, profile });
  return profile;
}

const digits = new WeakMap<Bone, number[]>();
// The centre of the four knuckles is behind the folded fingers. Resolve
// the leading surface in the incoming orientation, using the last posed
// skin in wrist space. Only the active hand is sampled.
function frontSurface(hand: Bone, skin: SkinnedMesh, axis: Vector3, rotation: Quaternion) {
  let ids = digits.get(hand);
  if (!ids) {
    const joints = skin.geometry.getAttribute('skinIndex');
    const owners = new Set<number>();
    hand.traverse((obj) => {
      if (obj instanceof Bone) owners.add(skin.skeleton.bones.indexOf(obj));
    });
    ids = [];
    for (let i = 0; i < joints.count; i++) if (owners.has(joints.getX(i))) ids.push(i);
    digits.set(hand, ids);
  }
  hand.updateWorldMatrix(true, true);
  skin.updateWorldMatrix(true, false);
  const inverse = new Matrix4().copy(hand.matrixWorld).invert().multiply(skin.matrixWorld);
  const direction = axis.clone().applyQuaternion(rotation.clone().invert());
  const pos = v();
  let far = -Infinity;
  for (const i of ids) far = Math.max(far, skin.getVertexPosition(i, pos).applyMatrix4(inverse).dot(direction));
  return far;
}

export function planHand(
  spec: Rig3DFingerEffectorSpec,
  bones: Record<string, Bone>,
  side: 'l' | 'r',
  port: Rig3DPortBinding,
  socket: Rig3DOrificeSocket,
  layout: Rig3DFingerLayout[],
  actorWorld: Matrix4,
  skin?: SkinnedMesh,
  handSurface?: (hand: Bone, normal: Vector3) => number,
) {
  const at = (joint: string) => bones[side + joint]!;
  const hand = at('Hand'),
    fore = at('Forearm');
  const axis = socket.axis.clone().normalize().negate();
  const across = v()
    .crossVectors(socket.up, socket.axis)
    .normalize()
    .applyAxisAngle(socket.axis, ((spec.rollDeg ?? 0) * Math.PI) / 180);
  const index = at('Index1').position,
    pinky = at('Pinky1').position,
    middle = at('Middle1').position;
  const palmAcross = pinky.clone().sub(index);
  const scale = hand.getWorldScale(v()).length() / Math.sqrt(3);
  const pad = spec.fingerRadiusMm ?? FINGER_CAPSULE_RADIUS_MM;
  const fist = spec.limb === 'fist' || spec.limb === 'forearm';
  const point = v();
  let offset = 0;
  const rings = port.getRings();
  const length = port.getMetrics().lengthMm;
  let depth = Math.min(length, spec.depthMm);
  let profile: Rig3DObjectProfile | undefined;
  if (fist) {
    // The palm leads with the knuckles. The same hand remains in place
    // through the wrist and the wider part of the lower arm.
    point.copy(index).add(middle).add(at('Ring1').position).add(pinky).multiplyScalar(0.25);
    point.setLength(point.length() + pad * 0.001);
    profile = closedHand(hand, spec, palmAcross.length() * 1000, point.length() * 1000, hand.position.length() * 1000, pad);
    const fit = limitProfileDepth(profile, rings, length, Math.min(depth, profile.lengthMm));
    depth = fit.stop === 'entrance' ? -pad : fit.depth;
  } else {
    let count = 0;
    for (const f of layout) {
      if (f.finger === 'thumb') continue;
      const name = f.finger[0]!.toUpperCase() + f.finger.slice(1);
      const base = at(name + '1'),
        end = at(name + '2');
      const tip = fingertip(end, skin).applyQuaternion(end.quaternion).add(end.position).applyQuaternion(base.quaternion).add(base.position);
      point.add(tip);
      count++;
      offset = Math.max(offset, f.pullMm);
    }
    point.multiplyScalar(1 / count);
    const clearance = pad + offset;
    for (const ring of rings) {
      if (ring.s * length > depth) break;
      if (ring.maxMm < clearance) {
        depth = ring.s === 0 ? -pad : ring.s * length - 0.001;
        break;
      }
    }
  }
  const rotation = basis(axis, across).multiply(basis(point.clone().normalize(), palmAcross).invert());
  const worldPoint = point.clone().multiplyScalar(scale).applyQuaternion(rotation);
  const target = socket.position.clone().addScaledVector(axis, depth * scale * 0.001);
  const wrist = target.clone().sub(worldPoint);
  // Intersect the approach ray with the arm's reach sphere. Stop at
  // the last achievable depth even when the request is much deeper.
  const shoulder = at('UpperArm').getWorldPosition(v());
  const reach = (fore.position.length() + hand.position.length()) * scale - 0.012;
  const surface = wrist
    .clone()
    .addScaledVector(axis, -depth * scale * 0.001)
    .sub(shoulder);
  if (depth > 0 && surface.lengthSq() <= reach * reach) {
    const b = surface.dot(axis);
    const max = ((Math.sqrt(Math.max(0, b * b + reach * reach - surface.lengthSq())) - b) * 1000) / scale;
    if (depth > max) {
      wrist.addScaledVector(axis, (max - depth) * scale * 0.001);
      depth = max;
    }
  }
  // If the socket faces back toward the shoulder, aiming straight
  // down its axis can require an impossible wrist. Work back from
  // the contact point and approach obliquely within the bend limit.
  const pole = armPole(side).transformDirection(actorWorld);
  const goal = wrist.clone().add(worldPoint);
  for (let i = 0; i < 7; ++i) {
    const elbow = solveTwoBone(shoulder, wrist, fore.position.length() * scale, hand.position.length() * scale, pole);
    const along = wrist.clone().sub(elbow).normalize();
    const forward = worldPoint.clone().normalize();
    const bend = forward.angleTo(along);
    if (bend <= 1.2) break;
    const q = new Quaternion().slerp(new Quaternion().setFromUnitVectors(forward, along), 1 - 1.16 / bend);
    worldPoint.applyQuaternion(q);
    rotation.premultiply(q);
    wrist.copy(goal).sub(worldPoint);
  }
  if (fist && skin) {
    const front = handSurface ? handSurface(hand, axis.clone().applyQuaternion(rotation.clone().invert())) : frontSurface(hand, skin, axis, rotation);
    if (Number.isFinite(front)) wrist.addScaledVector(axis, worldPoint.dot(axis) - front * scale);
  }
  return { profile, hand, fore, wrist, worldPoint, rotation, axis, scale, depth, requested: spec.depthMm, pad };
}
export type HandPlan = ReturnType<typeof planHand>;

export function fitHand(plan: HandPlan) {
  const { hand, fore, wrist, worldPoint, rotation, axis, scale, depth, pad } = plan;
  // Use the solved wrist. A clipped reach or an unavailable limb must
  // never move the contact surface independently of the actor.
  const actual = hand.getWorldPosition(v());
  const foreDir = actual.clone().sub(fore.getWorldPosition(v())).normalize();
  const forward = worldPoint.clone().normalize();
  const bend = foreDir.angleTo(forward);
  const pose = rotation.clone();
  if (bend > 1.25) {
    const correction = new Quaternion().setFromUnitVectors(forward, foreDir);
    pose.premultiply(new Quaternion().slerp(correction, 1 - 1.25 / bend));
  }
  hand.quaternion.copy(fore.getWorldQuaternion(new Quaternion()).invert()).multiply(pose);
  distributeWristRoll(fore, hand);
  const delta = actual
    .sub(wrist)
    .add(worldPoint.clone().applyQuaternion(rotation.clone().invert()).applyQuaternion(pose))
    .sub(worldPoint)
    .multiplyScalar(1000 / scale);
  const along = delta.dot(axis);
  const lateral = delta.addScaledVector(axis, -along).length();
  const touching = lateral <= pad && Math.abs(along) <= pad && depth >= -20;
  return { touching, reachable: touching && depth >= plan.requested - 0.01, depth: Math.min(depth, depth + along) };
}
