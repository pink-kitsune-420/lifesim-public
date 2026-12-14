import { Bone, MathUtils, Quaternion, Vector3 } from 'three';
import type { ShoulderBagProfile } from '@lifesim/bundled';

// Work on the final procedural pose, before skinning. Never feed these
// changes back to the animation filter or alter a caller's hand target.
export function createBagArmGuide(bones: Bone[], profile: ShoulderBagProfile) {
  const sign = profile.hand === 'left' ? 1 : -1,
    index = sign === 1 ? 6 : 10;
  const chest = bones[2]!,
    upper = bones[index]!,
    forearm = bones[index + 1]!,
    hand = bones[index + 2]!;
  const side = new Vector3(),
    down = new Vector3(),
    from = new Vector3(),
    to = new Vector3(),
    origin = new Vector3();
  const rotation = new Quaternion(),
    parent = new Quaternion();
  const maxAngle = 0.58;
  function tuck(bone: Bone, child: Bone, limit: number, strength: number, scale: number) {
    origin.setFromMatrixPosition(bone.matrixWorld);
    from.setFromMatrixPosition(child.matrixWorld).sub(origin);
    const excess = from.dot(side) - limit;
    if (excess <= 0) return;
    // Preserve limb lengths and local twist. Ease the correction in and
    // leave raised arms free once the elbow clears the upper rim.
    const delta = excess * MathUtils.smoothstep(excess, 0, 0.032 * scale) * strength;
    to.copy(from).addScaledVector(side, -delta);
    bone.parent!.getWorldQuaternion(parent).invert();
    from.normalize().applyQuaternion(parent);
    to.normalize().applyQuaternion(parent);
    rotation.setFromUnitVectors(from, to);
    if (rotation.w < Math.cos(maxAngle / 2)) rotation.rotateTowards(identity, rotation.angleTo(identity) - maxAngle);
    bone.quaternion.premultiply(rotation);
    bone.updateMatrixWorld(true);
  }
  // A long upper arm puts the returning elbow closer to the near buckle.
  // Use the rig's actual segment lengths in the same units as the strap.
  const limit = 0.078 - 0.03 * MathUtils.smoothstep(forearm.position.length() - hand.position.length(), 0.018, 0.067);
  const identity = new Quaternion();
  return (grip: number, scale: number, span = 0) => {
    scale = Math.max(0.001, scale);
    side.set(sign, 0, 0).transformDirection(chest.matrixWorld);
    down.set(0, -1, 0).transformDirection(chest.matrixWorld);
    const drop = from.setFromMatrixPosition(forearm.matrixWorld).sub(origin.setFromMatrixPosition(upper.matrixWorld)).dot(down);
    const influence = MathUtils.smoothstep(drop, 0.01 * scale, 0.155 * scale) * (1 - MathUtils.smoothstep(grip, 0.8, 1));
    if (influence <= 0) return;
    // The elbow guide shares the fitted arm opening. A fixed tuck
    // can force a wide sleeve straight back through the side panel.
    // Limit the space it can claim on the way past the buckle.
    const free = MathUtils.clamp(span, 0.04, 0.115);
    // Once the reach takes over, guide the elbow inside the moving
    // rim. Ease into the smaller span before the hand crosses the loop.
    const gap = free - MathUtils.smoothstep(grip, 0.32, 0.59) * Math.max(0, free - limit);
    tuck(upper, forearm, gap * scale, influence, scale);
    tuck(forearm, hand, -0.012 * scale, influence, scale);
  };
}
