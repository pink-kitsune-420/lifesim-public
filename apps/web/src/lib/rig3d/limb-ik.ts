import * as THREE from 'three';

// The reach planner and the final arm solve need the same bend plane.
export function armPole(side: 'l' | 'r') {
  return new THREE.Vector3(side === 'l' ? 0.48 : -0.48, -0.78, -0.35).normalize();
}

/**
 * Analytical 2-bone limb IK solver (Law of Cosines + pole vector).
 * Returns the elbow or knee in the same coordinate frame as the inputs.
 */
export function solveTwoBone(
  origin: THREE.Vector3,
  target: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  poleDir: THREE.Vector3,
  joint = new THREE.Vector3(),
  margin = 0.012,
): THREE.Vector3 {
  const toTarget = target.clone().sub(origin);
  const rawDist = toTarget.length();
  const minReach = Math.abs(upperLen - lowerLen) + margin;
  const maxReach = Math.max(minReach + 0.01, upperLen + lowerLen - margin);
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
  const dir = rawDist > 1e-5 ? toTarget.divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  const orthoPole = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (orthoPole.lengthSq() < 1e-6) orthoPole.set(0, -1, 0);
  orthoPole.normalize();

  const cosAlpha = THREE.MathUtils.clamp((upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  joint
    .copy(origin)
    .addScaledVector(dir, upperLen * cosAlpha)
    .addScaledVector(orthoPole, upperLen * sinAlpha);
  return joint;
}
