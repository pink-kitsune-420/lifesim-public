import * as THREE from 'three';
import type { EvaluatedUniversalHuman } from './universal-human-data';

// The bake orders each loop from upper center, past the right corner (12),
// lower center (19) and left corner (26). Deformation falls off on both sides
// of the contact edge, into the surrounding face and the inner lining.
const ringInfluence = [1, 1, 0.98, 0.94, 0.86, 0.72, 0.52, 0.32, 0.14, 0.92, 0.65, 0.4, 0.18];

export function createLipPose(ev: EvaluatedUniversalHuman, geometry: THREE.BufferGeometry) {
  const bySource = new Map<number, number[]>();
  ev.asset.headSrc.forEach((source, local) => {
    const indices = bySource.get(source);
    if (indices) indices.push(local);
    else bySource.set(source, [local]);
  });
  const loops = ev.asset.lipRings.map((ring) => ring.map((source) => bySource.get(source)!));
  const rim = loops[0]!;
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  const edge = rim.map(() => new THREE.Vector3());
  const center = new THREE.Vector3();
  const target = new THREE.Vector3();
  const delta = new THREE.Vector3();

  return (lipOpen: number, jawOpen: number, lipPurse: number, radius: number, contactCenter: THREE.Vector3) => {
    for (let i = 0; i < rim.length; i++) edge[i]!.fromBufferAttribute(p, rim[i]![0]!);
    center.copy(edge[0]!).lerp(edge[19]!, 0.5);
    center.z = Math.max(edge[0]!.z, edge[19]!.z);
    contactCenter.copy(center);
    const projection = (lipPurse * 0.0035 + (radius > 0 ? 0.003 + radius * 0.65 : 0)) * ev.scaleXZ;

    for (let i = 0; i < rim.length; i++) {
      const side = i <= 19 ? 1 : -1;
      const corner = edge[side === 1 ? 12 : 26]!;
      const upper = i <= 12 || i >= 26;
      const steps = upper ? Math.min(i, 38 - i) : Math.abs(i - 19);
      const width = Math.abs(corner.x - center.x);
      const t = THREE.MathUtils.clamp(Math.abs(edge[i]!.x - center.x) / Math.max(0.001, width), 0, 1);
      let distance = t * width;
      let height = lipOpen * (0.006 + jawOpen * 0.012) * ev.scaleY * (1 - t * t);
      if (radius > 0) {
        // Sample a semicircle on each lip. Both arcs meet at the same points
        // on the straw and continue as a closed seam out to the corners.
        const arcSteps = 3;
        const theta = (Math.min(1, steps / arcSteps) * Math.PI) / 2;
        const alongSeam = Math.max(0, steps - arcSteps) / ((upper ? 12 : 7) - arcSteps);
        distance = radius * Math.sin(theta) + (width - radius) * alongSeam;
        height = radius * Math.cos(theta);
      }
      target.copy(center).lerp(corner, Math.min(1, distance / Math.max(0.001, width)));
      target.x = center.x + side * distance;
      if (radius > 0) target.y = THREE.MathUtils.lerp(center.y, corner.y, Math.max(0, distance - radius) / Math.max(0.001, width - radius));
      if (radius === 0) {
        // Both halves sample this knot, keeping a curved line of contact
        // watertight despite the different upper and lower vertex counts.
        const knotStep = upper ? 3 : 2;
        const knot = width * 0.37;
        if (steps === knotStep) target.copy(center).lerp(corner, 0.37);
        const x = Math.abs(target.x - center.x);
        const arch = Math.max(0, Math.min(x / Math.max(0.001, knot), (width - x) / Math.max(0.001, width - knot)));
        target.y += arch * 0.0011 * ev.scaleY;
        target.z += arch * 0.0014;
      }
      target.y += (upper ? 1 : -1) * height;
      target.z += projection * (1 - t * t);
      delta.subVectors(target, edge[i]!);
      for (let r = 0; r < loops.length; r++) {
        const w = ringInfluence[r]!;
        for (const j of loops[r]![i]!) p.setXYZ(j, p.getX(j) + delta.x * w, p.getY(j) + delta.y * w, p.getZ(j) + delta.z * w);
      }
    }
    contactCenter.z += projection;
    p.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
