import { type Object3D, Bone, Matrix4, MathUtils, Quaternion, Vector3 as V } from 'three';
import type { ShoulderBagProfile } from '@lifesim/bundled';

// Position the actual grip between wrist and knuckle. All distances
// are measured in the actor's chest frame, so the room has no influence.
export const palmFraction = 0.82;
export function createBagReach(bones: Bone[], profile: ShoulderBagProfile, room = 0) {
  const sign = profile.hand === 'left' ? 1 : -1,
    first = sign === 1 ? 6 : 10;
  const chest = bones[2]!,
    upper = bones[first]!,
    forearm = bones[first + 1]!,
    hand = bones[first + 2]!;
  const knuckle = bones.find((b) => b.name === (sign === 1 ? 'lMiddle1' : 'rMiddle1'));
  const shoulder = new V(),
    elbow = new V(),
    wrist = new V(),
    delta = new V(),
    bend = new V(),
    dir = new V(),
    current = new V(),
    goal = new V();
  const turn = new Quaternion(),
    initial = new Quaternion();
  function aim(bone: Bone, child: Bone, target: V, weight: number) {
    const parent = bone.parent!;
    parent
      .worldToLocal(chest.localToWorld(goal.copy(target)))
      .sub(bone.position)
      .normalize();
    current.copy(child.position).applyQuaternion(bone.quaternion).normalize();
    initial.copy(bone.quaternion);
    turn.setFromUnitVectors(current, goal);
    bone.quaternion.premultiply(turn).slerp(initial, 1 - weight);
    bone.updateMatrixWorld(true);
  }
  const u = forearm.position.length(),
    f = hand.position.length(),
    palm = (knuckle?.position.length() ?? 0) * palmFraction;
  // A longer upper arm needs the front of the loop to keep the
  // elbow below the shoulder. Return to the centre as the loop clears.
  const slack = f + palm * 0.74 - u;
  const half = profile.width * 0.44;
  // Leave a wider transition between a front and a centre grip.
  // Intermediate combinations of reach and palm length otherwise
  // send the elbow through the webbing long before the case lifts.
  const tight = 1 - MathUtils.smoothstep(half / Math.max(0.001, u), 0.445, 0.54);
  const front = 1 - MathUtils.smoothstep(slack, 0.002, 0.014 + 0.029 * tight);
  const ratio = f / Math.max(0.001, u);
  const over = MathUtils.smoothstep(ratio, 1.16, 1.36);
  const offset = half * 0.72 * front;
  function locate(point: V, out: number) {
    const along = offset * (1 - MathUtils.smoothstep(out, 0, 0.65));
    const rise = 1 - Math.sqrt(1 - (along / half) ** 2);
    point.z += along;
    point.y -= (profile.strap + 0.008) * rise * rise;
    return point;
  }
  // Orient the palm by the measured finger fan. The local basis
  // already includes the actor's handedness and fitted hand shape.
  const index = bones.find((b) => b.name === (sign === 1 ? 'lIndex1' : 'rIndex1'));
  const pinky = bones.find((b) => b.name === (sign === 1 ? 'lPinky1' : 'rPinky1'));
  const forward = new V(),
    across = new V(),
    perp = new V();
  const local = new Quaternion(),
    final = new Quaternion(),
    parent = new Quaternion(),
    shape = new Matrix4();
  if (knuckle && index && pinky) {
    forward.copy(knuckle.position).normalize();
    across.subVectors(pinky.position, index.position).projectOnPlane(forward).normalize();
    local.setFromRotationMatrix(shape.makeBasis(across, forward, perp.crossVectors(across, forward))).invert();
  }
  // The case initially anchors the shoulder. Once it lifts, let the
  // clavicle turn forward and the elbow swing out past the near buckle.
  // A second pass to correct the grip must not turn the clavicle twice.
  const up = new V(0, 1, 0);
  function pose(grip: V, weight: number, lift = 0, out = 0) {
    if (!knuckle || !index || !pinky || weight <= 0) return;

    if (lift > 0) {
      const collar = upper.parent!;
      // Ease back as the handle slides outward. Keeping the clavicle
      // forward after it clears the buckle can overstretch the loop.
      const follow = MathUtils.smoothstep(lift, 0, 0.86) * (1 - MathUtils.smoothstep(out, 0, 0.5));
      const angle = -sign * 0.175 * weight * follow;
      collar.quaternion.premultiply(turn.setFromAxisAngle(up, angle));
      collar.updateMatrixWorld(true);
    }
    chest.worldToLocal(upper.getWorldPosition(shoulder));
    delta.subVectors(grip, shoulder);
    // Reserve room for a sleeve between the two buckles. A shorter,
    // narrower loop leaves less space for the elbow to flare.
    const space = Math.min(profile.width * 0.44, profile.strap * 0.5);
    // Bring a relatively long forearm round the outside of the upper
    // arm. A long humerus instead needs to stay inside the near buckle.
    const flare = Math.min(space, 0.11) * (0.25 * MathUtils.smoothstep(slack, 0.009, 0.055) + 0.35 * MathUtils.smoothstep(slack, 0.082, 0.128));
    // A folded sleeve needs more room before the shoulder releases.
    const ease = room * 0.25 * Math.max(front, over) * (1 - MathUtils.smoothstep(slack, 0.146, 0.168)) * (1 - MathUtils.smoothstep(lift, 0.18, 0.74));
    // Continue the outward turn as the shoulder releases a narrow
    // loop. Keep the hand target fixed and stay inside the buckles.
    const turnRoom = 1 - MathUtils.smoothstep(half / Math.max(0.001, u + f), 0.245, 0.275);
    // With a long forearm, split the swivel over the lift and
    // the outward swing. Moving it all at once twists the inside
    // seam into the elbow while the forearm is still folded back.
    const timing = 1 - 0.23 * MathUtils.smoothstep(ratio, 1.42, 1.5) * (1 - MathUtils.smoothstep(out, 0.1, 0.48));
    const swivel =
      Math.min(0.042, room * 1.17) *
      turnRoom *
      (1 - 0.35 * over) *
      timing *
      MathUtils.smoothstep(lift, 0.08, 0.88) *
      (1 - MathUtils.smoothstep(out, 0.9, 1.1));
    const side = sign * (swivel + ease + MathUtils.clamp(space - 0.07, 0.018, u * 0.17) + flare + room * (1 - MathUtils.smoothstep(out, 0.15, 0.7)));
    const radius = Math.sqrt(Math.max(0, u * u - side * side));
    // Leave some reach for the wrist. Aiming the forearm straight at
    // the strap would put the bridge lengthwise through the palm.
    const target = f + palm * 0.58;
    const dist = Math.max(0.001, Math.hypot(delta.y, delta.z));
    const cosine = MathUtils.clamp((radius * radius + dist * dist + (delta.x - side) ** 2 - target * target) / (2 * radius * dist), -1, 1);
    // Continue the tangent near full flexion. acos alone has an
    // unbounded derivative there, which makes the elbow pop on lift.
    const arc = cosine < -0.74 ? Math.acos(-0.74) + (-0.74 - cosine) / Math.sqrt(1 - 0.74 ** 2) : Math.acos(cosine);
    const angle = Math.PI / 2 + Math.atan2(delta.y, delta.z) - arc;
    const a = MathUtils.clamp(angle, 0.18, 1.55 + 0.21 * MathUtils.smoothstep(slack, 0.002, 0.018));
    elbow.set(side, -radius * Math.cos(a), radius * Math.sin(a)).add(shoulder);
    dir.subVectors(grip, elbow);
    // For a very long forearm the loop can be inside the reachable
    // envelope. Limit wrist flexion to a right angle, allowing a gap.
    const d = Math.max(Math.hypot(f, palm) + 0.002, dir.length());
    dir.normalize();
    const along = MathUtils.clamp((f * f + d * d - palm * palm) / (2 * d), -f, f);
    // The intersection of two spheres about elbow and grip is a
    // circle of valid wrists. Choose its outward, slightly lower pole.
    bend
      .set(sign * 0.88, -0.5, 0)
      .projectOnPlane(dir)
      .normalize();
    const h = Math.sqrt(Math.max(0, f * f - along * along));
    const arm = delta.subVectors(elbow, shoulder).normalize();
    const dot = arm.dot(dir),
      cosineBend = (dot * along + h * arm.dot(bend)) / f;
    // Ease the pole towards extension as the elbow closes. This only
    // changes the choice of wrist on the same intersection circle.
    const pole = arm.projectOnPlane(dir);
    if (pole.lengthSq() > 0.0001) {
      const weight = 1 - MathUtils.smoothstep(cosineBend, -0.958, -0.77);
      const angle = Math.atan2(dir.dot(perp.crossVectors(bend, pole)), bend.dot(pole));
      bend.applyAxisAngle(dir, angle * weight * 0.43);
    }
    wrist.copy(elbow).addScaledVector(dir, along).addScaledVector(bend, h);
    forward.copy(elbow).addScaledVector(dir, d).sub(wrist).normalize();
    aim(upper, forearm, elbow, weight);
    aim(forearm, hand, wrist, weight);
    across.set(0, 0, 1).projectOnPlane(forward);
    if (across.lengthSq() < 1e-8) across.set(0, 1, 0).projectOnPlane(forward);
    across.normalize();
    final.setFromRotationMatrix(shape.makeBasis(across, forward, perp.crossVectors(across, forward))).multiply(local);
    final.premultiply(chest.getWorldQuaternion(parent)).premultiply(forearm.getWorldQuaternion(parent).invert());
    hand.quaternion.slerp(final, weight);

    // Aiming from a previous pose can leave too much twist in the
    // deltoid on return. Take the twist about the actual upper arm
    // axis and ease into a 0.48 radian limit on this loaded reach.
    // Counter-rotate at the elbow. Both joint centres and the world
    // orientation of the gripping hand stay fixed.
    const axis = current.copy(forearm.position).normalize();
    const q = upper.quaternion;
    const axial = q.x * axis.x + q.y * axis.y + q.z * axis.z;
    const twist = 2 * Math.atan2(q.w < 0 ? -axial : axial, Math.abs(q.w));
    const excess = Math.abs(twist) - 0.48;
    const transition = 0.1;
    if (excess > -transition) {
      const release = excess >= transition ? excess : (excess + transition) ** 2 / (4 * transition);
      turn.setFromAxisAngle(axis, -Math.sign(twist) * release * weight);
      upper.quaternion.multiply(turn);
      forearm.quaternion.premultiply(turn.invert());
      upper.updateMatrixWorld(true);
    } else hand.updateMatrixWorld(true);
  }
  function level(root: Object3D, influence: number) {
    if (!knuckle || !index || !pinky || influence <= 0) return;
    // Keep the palm near level on the way to a high shelf. If the hand
    // just followed a rising forearm it would turn the band on its edge.
    forward.set(-sign * 0.44, 0.08, 0.9).normalize();
    across.set(-sign * 0.9, 0, -0.44).normalize();
    final.setFromRotationMatrix(shape.makeBasis(across, forward, perp.crossVectors(across, forward))).multiply(local);
    final.premultiply(root.getWorldQuaternion(parent)).premultiply(forearm.getWorldQuaternion(parent).invert());
    hand.quaternion.slerp(final, influence);
    hand.updateMatrixWorld(true);
  }
  // Lead a long upper arm further forward to clear the buckle.
  return { pose, locate, level, front, over, lead: MathUtils.lerp(0.2, 0.14, MathUtils.smoothstep(slack, 0.044, 0.14)) };
}
