import * as THREE from 'three';

export const legDepth = 1.13;
export function upperLegRadius(t: number) {
  return THREE.MathUtils.lerp(0.084, 0.044, t) + 0.024 * Math.sin(Math.PI * t);
}

// Follow the posed segment in its own frame. Its loft sections are normal
// to local Y, with an elliptical cross section and a swept centre line.
export function forelegRest(root: THREE.Object3D, side: 'l' | 'r') {
  const knee = root.getObjectByName(side === 'l' ? 'taurFL_lower' : 'taurFR_lower');
  const leg = knee?.parent;
  if (!leg || !knee) return;
  const delta = knee.position;
  const world = leg.matrixWorld;
  const inverse = world.clone().invert();
  const up = new THREE.Vector3(0, 1, 0).transformDirection(root.matrixWorld).transformDirection(inverse);
  const radial = new THREE.Vector3(up.x, 0, up.z / legDepth).normalize();
  const normal = new THREE.Vector3(radial.x, 0, radial.z / legDepth);
  normal.y = -normal.dot(delta) / delta.y;
  normal.normalize();
  const across = normal.clone().cross(delta).normalize();
  const forward = across.clone().cross(normal);
  const rotation = leg
    .getWorldQuaternion(new THREE.Quaternion())
    .multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, normal, forward)));
  const t = 0.22;
  const wrist = delta
    .clone()
    .multiplyScalar(t)
    .addScaledVector(radial, upperLegRadius(t) + 0.022);
  wrist.z += radial.z * (upperLegRadius(t) + 0.022) * (legDepth - 1);
  const offset = normal.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(world));
  return { wrist: wrist.applyMatrix4(world), rotation, inverse, delta, offset };
}

export function forelegGap(p: THREE.Vector3, delta: THREE.Vector3) {
  const t = p.y / delta.y;
  if (t < 0 || t > 1) return Infinity;
  return Math.hypot(p.x - t * delta.x, (p.z - t * delta.z) / legDepth) - upperLegRadius(t);
}

// If the torso is long relative to the arms, lean from the lumbar pivot
// until the contact is inside both reach spheres. Keep a little elbow flex.
export function restLean(spine: THREE.Bone, shoulder: THREE.Bone, reach: number, target: THREE.Vector3) {
  const pivot = spine.position;
  const frame = spine.parent!.matrixWorld.clone().invert();
  const start = shoulder.getWorldPosition(new THREE.Vector3()).applyMatrix4(frame).sub(pivot);
  const end = target.clone().applyMatrix4(frame).sub(pivot);
  const a = Math.hypot(start.y, start.z);
  const b = Math.hypot(end.y, end.z);
  if (a * b < 1e-7) return 0;
  const d2 = (reach - 0.034) ** 2 - (start.x - end.x) ** 2;
  const angle = Math.acos(THREE.MathUtils.clamp((a * a + b * b - d2) / (2 * a * b), -1, 1));
  return THREE.MathUtils.clamp(Math.atan2(end.z, end.y) - Math.atan2(start.z, start.y) - angle, 0, 0.74);
}
