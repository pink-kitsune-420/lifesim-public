import * as THREE from 'three';
import { hairGeometry } from './hair-geometry';
/** Build a watertight sculpted crescent-cross-section 3D hair lock along a CatmullRom curve using a transported frame guided by the scalp. */
export function buildSculptedHairLockGeometry(
  pts: THREE.Vector3[],
  baseWidth: number,
  tipWidth: number,
  thickness: number,
  segments = 18,
  camber = 0.14,
  skullOrigin = new THREE.Vector3(0, 0.065, 0),
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const rings: LockRing[] = [];
  const prevOutward = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();

    const radial = new THREE.Vector3().subVectors(pos, skullOrigin);
    if (radial.lengthSq() < 0.0001) radial.set(0, 0.6, 0.8);
    radial.normalize();

    const projRadial = radial.clone().addScaledVector(tangent, -radial.dot(tangent));
    if (projRadial.lengthSq() < 0.0001) projRadial.set(0, 0, 1);
    projRadial.normalize();

    let outward: THREE.Vector3;
    if (i === 0) {
      outward = projRadial;
    } else {
      // Parallel-transport previous frame and softly guide toward skull outward to hug head cleanly without twisting
      const transported = prevOutward.clone().addScaledVector(tangent, -prevOutward.dot(tangent));
      if (transported.lengthSq() < 0.0001) transported.copy(projRadial);
      else transported.normalize();
      if (transported.dot(projRadial) > -0.2) {
        transported.lerp(projRadial, 0.25).normalize();
      }
      outward = transported;
    }
    prevOutward.copy(outward);

    const across = new THREE.Vector3().crossVectors(outward, tangent);
    if (across.lengthSq() < 0.0001) across.set(1, 0, 0);
    across.normalize();

    const rootEase = 0.27 + 0.73 * THREE.MathUtils.smoothstep(t, -0.042, 0.211);
    const tipTaper = 1 - Math.pow(t, 3.88);
    const w = Math.max(segments > 20 ? 0.00138 : 0.0009, (baseWidth * (1 - t) + tipWidth * t) * rootEase * (0.096 + 0.904 * tipTaper));
    const th = thickness * (0.24 + 0.76 * (1 - t * t * t)) * (0.46 + 0.54 * THREE.MathUtils.smoothstep(t, 0.03, 0.27));

    rings.push({ pos, across, outward, w, th });
  }
  const root = curve.getPoint(0).addScaledVector(curve.getTangent(0), -thickness * 0.98);
  const tip = curve.getPoint(1).addScaledVector(curve.getTangent(1), thickness * 1.03);
  return lockGeometry(rings, camber, root, tip);
}

export type LockRing = { pos: THREE.Vector3; across: THREE.Vector3; outward: THREE.Vector3; w: number; th: number; neighbors?: THREE.Vector3[] };
export function separateLocks(cords: LockRing[][]) {
  if (cords.length < 2) return;
  const count = cords[0]!.length - 1;
  // Cut each section against the separating planes of the two
  // adjacent segments. Spacing the sample points alone allows the
  // diagonals between them to go through a neighboring strand.
  for (const cord of cords) for (const section of cord) section.neighbors = [];
  const mid = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    sep = new THREE.Vector3(),
    next = new THREE.Vector3();
  for (let a = 0; a < cords.length; a++)
    for (let b = a + 1; b < cords.length; b++)
      for (let i = 0; i < count; i++) {
        const p = cords[a]![i]!,
          q = cords[b]![i]!,
          u = cords[a]![i + 1]!,
          v = cords[b]![i + 1]!;
        mid.addVectors(u.pos, v.pos).sub(p.pos).sub(q.pos).normalize();
        sep.subVectors(q.pos, p.pos);
        next.subVectors(v.pos, u.pos);
        normal.addVectors(sep, next).projectOnPlane(mid).normalize();
        const from = normal.dot(sep),
          to = normal.dot(next);
        // There is no separating plane for coincident centres.
        if (Math.abs(from) < 1e-9 || Math.abs(to) < 1e-9) continue;
        const n1 = normal.clone().multiplyScalar(1 / from),
          n2 = normal.clone().multiplyScalar(1 / to);
        p.neighbors!.push(n1);
        q.neighbors!.push(n1.clone().negate());
        u.neighbors!.push(n2);
        v.neighbors!.push(n2.clone().negate());
      }
}
export function lockGeometry(rings: LockRing[], camber: number, rootPos: THREE.Vector3, tipPos: THREE.Vector3) {
  const segments = rings.length - 1;
  const crossPts = rings[0]?.neighbors ? 12 : 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rings.length; i++) {
    const t = i / segments;
    const { pos, across, outward, w, th } = rings[i]!;
    // Concentrate the existing section vertices near the tight turns of a flat lock.
    const edge = rings[i]!.neighbors ? 0 : THREE.MathUtils.smoothstep(w / th, 1.8, 4.6);
    for (let j = 0; j < crossPts; j++) {
      const a = (j / crossPts) * Math.PI * 2;
      const angle = a - 0.162 * edge * Math.sin(2 * a);
      let sx = Math.cos(angle);
      let sy = Math.sin(angle);
      const neighbors = rings[i]!.neighbors;
      if (neighbors) {
        let scale = 1;
        for (const offset of neighbors) {
          const overlap = sx * w * offset.dot(across) + sy * th * offset.dot(outward);
          if (overlap > 0.37) scale = Math.min(scale, (0.465 - 0.095 * Math.exp(-((overlap - 0.37) / 0.095))) / overlap);
        }
        sx *= scale;
        sy *= scale;
      }
      const arch = Math.min(camber * w, 0.67 * th) * (1 - sx * sx);
      const vx = pos.x + across.x * sx * w + outward.x * (sy * th + arch);
      const vy = pos.y + across.y * sx * w + outward.y * (sy * th + arch);
      const vz = pos.z + across.z * sx * w + outward.z * (sy * th + arch);
      positions.push(vx, vy, vz);
      uvs.push(0.5 + 0.5 * Math.cos(angle), 1 - t);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < crossPts; j++) {
      const next = (j + 1) % crossPts;
      const a = i * crossPts + j;
      const aNext = i * crossPts + next;
      const b = (i + 1) * crossPts + j;
      const bNext = (i + 1) * crossPts + next;
      // Right-handed (across, outward, tangent): (aNext-a)=+outward, (b-a)=+tangent -> outward x tangent = +across (outward)
      indices.push(a, aNext, b, aNext, bNext, b);
    }
  }

  // Closed root & tip pole caps (0 boundary edges)
  const rootCapIdx = positions.length / 3;
  positions.push(rootPos.x, rootPos.y, rootPos.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < crossPts; j++) {
    const next = (j + 1) % crossPts;
    indices.push(rootCapIdx, next, j);
  }

  const tipCapIdx = positions.length / 3;
  positions.push(tipPos.x, tipPos.y, tipPos.z);
  uvs.push(0.5, 0);
  const lastRing = segments * crossPts;
  for (let j = 0; j < crossPts; j++) {
    const next = (j + 1) % crossPts;
    indices.push(tipCapIdx, lastRing + j, lastRing + next);
  }

  return hairGeometry(positions, uvs, indices);
}
