import * as THREE from 'three';
import { solveTwoBone } from './limb-ik';

const ease = THREE.MathUtils.smoothstep;

// All targets are in the actor frame. A prop placement, parent scale or
// facing change must not be baked into the leg lengths.
export function createSeatTransfer(bones: THREE.Bone[]) {
  const hips = bones[0]!;
  const legs = [13, 16].map((i) => ({
    thigh: bones[i]!,
    shin: bones[i + 1]!,
    ankle: bones[i + 2]!,
    toe: bones.find((b) => b.name === (i === 13 ? 'lToe' : 'rToe')),
    side: i === 13 ? 1 : -1,
  }));
  function pose() {
    const feet = legs.map(({ thigh, shin, ankle, toe }) => {
      const hip = thigh.position.clone().applyQuaternion(hips.quaternion).add(hips.position);
      const rotation = hips.quaternion.clone().multiply(thigh.quaternion);
      const knee = shin.position.clone().applyQuaternion(rotation).add(hip);
      rotation.multiply(shin.quaternion);
      const point = ankle.position.clone().applyQuaternion(rotation).add(knee);
      rotation.multiply(ankle.quaternion);
      return { knee, point, rotation, curl: toe?.quaternion.clone() };
    });
    return { pelvis: hips.position.clone(), feet };
  }
  let start: ReturnType<typeof pose>, goal: ReturnType<typeof pose> | undefined;
  let carriedLift = 0,
    lastLift = 0,
    carriedLean = 0,
    lastLean = 0;
  let first = 0,
    moving: number | undefined;
  // Swing without introducing extra twist into the skinned joint.
  function aim(bone: THREE.Bone, parent: THREE.Quaternion, child: THREE.Bone, direction: THREE.Vector3) {
    const current = child.position.clone().normalize().applyQuaternion(bone.quaternion);
    direction.normalize().applyQuaternion(parent.clone().invert());
    bone.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(current, direction));
    return parent.clone().multiply(bone.quaternion);
  }
  return {
    begin(sitting: boolean) {
      start = pose();
      goal = undefined;
      // If interrupted, finish moving the airborne foot first.
      carriedLift = lastLift;
      carriedLean = lastLean;
      first = moving ?? (sitting ? 0 : 1);
    },
    reset() {
      lastLift = lastLean = 0;
      moving = undefined;
      goal = undefined;
    },
    destination() {
      goal = pose();
    },
    apply(progress: number, reseating: boolean, clearance?: (trailingDepth: number) => number) {
      if (!goal) return;
      const live = pose();
      const settle = ease(progress, 0.945, 1);
      const weight = ease(progress, 0, 1);
      // When the seat is low relative to the thighs, plant the second foot
      // earlier and carry the pelvis through its swing. Otherwise the
      // rising ankle and falling hip compress the back of the knee.
      const drop = (start.pelvis.y - goal.pelvis.y) / legs[0]!.shin.position.length();
      const lowSeat = reseating ? 0 : ease(drop, 0.75, 1.1);
      const walking = Math.min(1, progress * (1 + lowSeat * 0.11));
      const path = legs.map(({ shin, ankle, side, toe }, i) => {
        const a = start.feet[i]!,
          b = goal!.feet[i]!,
          c = live.feet[i]!;
        // Unweight the sole before translating it. Land vertically, with
        // both feet bearing weight briefly at the change of support.
        const swing = THREE.MathUtils.clamp((walking - (i === first ? 0 : 0.5)) * 2, 0, 1);
        // A short seated shuffle needs time to unweight the foot
        // before it turns, even when the ankle barely translates.
        const liftOff = reseating ? 0.2 : 0.115;
        const phase = ease(swing, liftOff, 1 - liftOff);
        const span = Math.hypot(a.point.x - b.point.x, a.point.z - b.point.z);
        // A reversed step starts partway through its arc. Do not add
        // another full lift to an already raised foot.
        const height = reseating ? Math.min(0.036, span * 0.65) : Math.min(0.073, span * 0.22);
        // At near-full leg extension a tiny ankle lift can already
        // displace the knee substantially. Ease the vertical acceleration
        // until the end of the stationary part of each step.
        const takeoff = ease(Math.min(swing, 1 - swing), 0, liftOff);
        const lift = Math.max(0, height - (i === first ? carriedLift * (1 - phase) : 0)) * Math.sin(Math.PI * swing) ** 2 * takeoff;
        // Hooves and paw pads are mounted on the toe, not the ankle.
        if (toe && a.curl && b.curl && c.curl)
          toe.quaternion
            .copy(a.curl)
            .slerp(b.curl, phase)
            .slerp(c.curl, settle * phase);
        const target = a.point
          .clone()
          .lerp(b.point, phase)
          .lerp(c.point, settle * phase);
        target.y += lift;
        const rotation = a.rotation
          .clone()
          .slerp(b.rotation, phase)
          .slerp(c.rotation, settle * phase);
        return { target, rotation, lift, side, upper: shin.position.length(), lower: ankle.position.length() };
      });
      lastLift = Math.max(path[0]!.lift, path[1]!.lift) + carriedLift * (1 - ease(walking, 0, 0.5));
      moving = lastLift > 0.001 ? (walking < 0.5 ? first : 1 - first) : undefined;
      hips.position.lerpVectors(start.pelvis, goal.pelvis, weight);
      if (lowSeat) hips.position.y = THREE.MathUtils.lerp(start.pelvis.y, goal.pelvis.y, ease(progress ** (1 + lowSeat * 0.48), 0, 1));
      hips.position.lerp(live.pelvis, settle);
      for (const { side, lift } of path) hips.position.x -= side * lift * 0.46;
      // Transfer the torso toward the leading foot while the trailing
      // foot swings. Keep both planted targets independent of the pelvis.
      const lead = Math.max(path[0]!.target.z, path[1]!.target.z);
      const reach = Math.max(0, lead - hips.position.z);
      // A seated shift has no standing phase. Keep the weight over
      // the seat while the feet turn and step to the new orientation.
      const support = reseating ? 0 : Math.sin(Math.PI * weight) ** 2;
      hips.position.z += reach * 0.42 * support;
      // Limit extension before solving either leg so a planted foot
      // never gets pulled off the floor by the other knee.
      const lean = reseating ? 0 : Math.sin(Math.PI * weight);
      lastLean = THREE.MathUtils.lerp(carriedLean * (1 - weight), 0.25, lean);
      bones[1]!.rotateX(lastLean);
      const margin = 0.008 * Math.sin(Math.PI * weight) ** 2;
      for (const [i, { target, upper, lower }] of path.entries()) {
        const hip = legs[i]!.thigh.position.clone().applyQuaternion(hips.quaternion).add(hips.position);
        const limit = Math.sqrt(Math.max(0, (upper + lower - margin) ** 2 - (hip.x - target.x) ** 2 - (hip.z - target.z) ** 2));
        hips.position.y += Math.min(0, target.y + limit - hip.y);
      }
      function place() {
        for (const [i, { target, rotation, upper, lower, side }] of path.entries()) {
          const { thigh, shin, ankle } = legs[i]!;
          const hip = thigh.position.clone().applyQuaternion(hips.quaternion).add(hips.position);
          const a = start.feet[i]!,
            c = live.feet[i]!;
          const pole = a.knee.clone().lerp(c.knee, weight).sub(hip);
          const axis = target.clone().sub(hip).normalize();
          pole.addScaledVector(axis, -pole.dot(axis)).normalize();
          const bend = reseating ? 0 : ease(progress, 0, 0.15) * (1 - ease(progress, 0.76, 1));
          pole.lerp(new THREE.Vector3(side * 0.12, 0, 1), bend);
          const knee = solveTwoBone(hip, target, upper, lower, pole, undefined, margin);
          const thighQ = aim(thigh, hips.quaternion, shin, knee.clone().sub(hip));
          const shinQ = aim(shin, thighQ, ankle, target.clone().sub(knee));
          ankle.quaternion.copy(shinQ.invert()).multiply(rotation);
        }
        hips.updateMatrixWorld(true);
      }
      place();
      if (clearance) {
        const rise = clearance(Math.min(path[0]!.target.z, path[1]!.target.z));
        if (rise > 0.00005 && Number.isFinite(rise)) {
          hips.position.y += rise;
          place();
        }
      }
    },
  };
}
