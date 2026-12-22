import * as THREE from 'three';
import type { JointWorldMap } from './rig3d-types';

// A support is an estimate from the skeleton, not the low point of the skin.
// Scale the contact pads by the adjacent bone, including asymmetric poses.
export function supportPoint(joints: JointWorldMap) {
  let lowest: { point: THREE.Vector3; label: string } | null = null;
  const sites = [
    ['Ankle', 'Knee', 0.155, 'foot'],
    ['Knee', 'Hip', 0.14, 'knee'],
    ['Wrist', 'Elbow', 0.145, 'hand'],
    ['Elbow', 'Shoulder', 0.135, 'elbow'],
    ['Hip', 'Knee', 0.22, 'hip'],
    ['Shoulder', 'Elbow', 0.22, 'shoulder'],
  ] as const;
  for (const side of ['l', 'r'] as const) {
    for (const [joint, other, size, label] of sites) {
      const end = joints[`${side}${joint}`],
        start = joints[`${side}${other}`];
      if (!end || !start) continue;
      const length = end.distanceTo(start);
      if (!Number.isFinite(length) || length < 0.001) continue;
      const point = end.clone();
      point.y -= THREE.MathUtils.clamp(length * size, 0.02, 0.125);
      if (!lowest || point.y < lowest.point.y) lowest = { point, label: (side === 'l' ? 'Left ' : 'Right ') + label };
    }
  }
  return lowest;
}

export interface PairSupport {
  brace?: { restMm: number; stepMm: number; wristMm: number };
  first: string;
  second: string;
  differenceMm: number;
  liftMm: number;
}
export function supportGuide(color: number) {
  const geometry = new THREE.RingGeometry(0.115, 0.132, 40);
  const material = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.raycast = () => {};
  mesh.visible = false;
  return {
    mesh,
    show(p: ReturnType<typeof supportPoint>) {
      mesh.visible = !!p;
      if (p) mesh.position.copy(p.point);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// Intersect the two reachable volumes for a shared hand target, accounting
// for the wrist inset on each side. When the volumes are disjoint, split the
// missing distance between actors and report it rather than stretching bones.
export function fitHandTarget(
  a: JointWorldMap,
  b: JointWorldMap,
  wanted: THREE.Vector3,
  inset: THREE.Vector3,
  hands: readonly ['left' | 'right', 'left' | 'right'] = ['right', 'right'],
) {
  function arm(j: JointWorldMap, sign: number) {
    const [s, e, w] = hands[sign > 0 ? 0 : 1] === 'left' ? [j.lShoulder, j.lElbow, j.lWrist] : [j.rShoulder, j.rElbow, j.rWrist];
    if (!s || !e || !w) return null;
    const upper = s.distanceTo(e),
      lower = e.distanceTo(w);
    if (!Number.isFinite(upper + lower) || Math.min(upper, lower) < 0.001) return null;
    return { center: s.clone().addScaledVector(inset, sign), radius: upper + lower - 0.015 };
  }
  const l = arm(a, 1),
    r = arm(b, -1);
  if (!l || !r || l.radius <= 0 || r.radius <= 0) return null;
  const axis = r.center.clone().sub(l.center);
  const distance = axis.length();
  const gap = distance - l.radius - r.radius;
  if (distance < 1e-8) return { target: wanted.clone().sub(l.center).clampLength(0, Math.min(l.radius, r.radius)).add(l.center), gapMm: 0 };
  axis.divideScalar(distance);
  if (gap > 0) return { target: l.center.clone().addScaledVector(axis, l.radius + gap / 2), gapMm: gap * 1000 };
  const delta = wanted.clone().sub(l.center);
  const along = delta.dot(axis);
  const x = THREE.MathUtils.clamp(along, Math.max(-l.radius, distance - r.radius), Math.min(l.radius, distance + r.radius));
  const radius = Math.sqrt(Math.max(0, Math.min(l.radius ** 2 - x ** 2, r.radius ** 2 - (distance - x) ** 2)));
  const target = delta.addScaledVector(axis, -along).clampLength(0, radius).addScaledVector(axis, x).add(l.center);
  return { target, gapMm: 0 };
}
