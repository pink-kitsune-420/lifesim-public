import * as THREE from 'three';
import type { LowerBodyPlanId } from './body-plan';

// Follow the directed boundary of the fitted panel so the shirt join keeps
// its original spacing, winding and skinning, even when garment ease changes.
function waistRing(source: THREE.BufferGeometry) {
  const index = source.getIndex()!;
  const position = source.getAttribute('position');
  const edges = new Map<number, [number, number]>();
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j);
      const b = index.getX(i + ((j + 1) % 3));
      if (!edges.delete(b * position.count + a)) edges.set(a * position.count + b, [a, b]);
    }
  }
  const next = new Map(edges.values());
  let start = -1;
  for (const i of next.keys()) if (start < 0 || position.getY(i) > position.getY(start)) start = i;
  const ring: number[] = [];
  let i = start;
  while (next.has(i)) {
    ring.push(i);
    const j = next.get(i)!;
    next.delete(i);
    i = j;
  }
  if (ring.length < 3 || i !== start) throw new Error('Missing fitted waist boundary');
  return ring;
}

// One continuous hem around the replacement trunk. Its underside turns
// in toward the first cross-section of the mounted coil, fin or shell.
export function trunkWaist(source: THREE.BufferGeometry, hips: THREE.Vector3, scale: number, lower: LowerBodyPlanId) {
  const equine = lower === 'quadruped';
  const shell = lower === 'arachnid' || lower === 'cecaelia-tentacles';
  const drop = equine ? 0.066 : shell ? 0.094 : 0.119;
  const offset = equine ? 0.01 : lower === 'aquatic-fin' ? 0 : -0.015;
  const top = waistRing(source);
  // Reuse the first strip of the actual garment. The upper hip bends
  // outward before it tapers into the replacement lower body. Starting a
  // straight loft at the shirt edge cuts across that bend.
  const upper = new Set(top);
  const index = source.getIndex()!;
  const strip: number[] = [];
  const inner = new Map<number, number>();
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!face.some((v) => upper.has(v))) continue;
    strip.push(...face);
    for (let j = 0; j < 3; j++) {
      const a = face[j]!;
      const b = face[(j + 1) % 3]!;
      if (!upper.has(a) && !upper.has(b)) inner.set(b, a);
    }
  }
  const lowerRing: number[] = [];
  let cursor = inner.keys().next().value!;
  while (inner.has(cursor)) {
    lowerRing.push(cursor);
    const next = inner.get(cursor)!;
    inner.delete(cursor);
    cursor = next;
  }
  if (inner.size || cursor !== lowerRing[0] || lowerRing.length < 3) throw new Error('Missing inner waist boundary');
  const ring = [...top, ...lowerRing];
  const remap = new Map(ring.map((v, i) => [v, i]));
  const start = top.length;
  const n = lowerRing.length;
  const rows = 10;
  const count = start + n * (rows + 1);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
  const bones = new THREE.BufferAttribute(new Uint8Array(count * 4), 4);
  const weights = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
  const indices = strip.map((v) => remap.get(v)!);
  ring.forEach((src, k) => {
    for (let c = 0; c < 4; c++) {
      bones.setComponent(k, c, source.getAttribute('skinIndex').getComponent(src, c));
      weights.setComponent(k, c, source.getAttribute('skinWeight').getComponent(src, c));
    }
  });
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < n; k++) {
      const a = start + j * n + k;
      const b = start + j * n + ((k + 1) % n);
      indices.push(a, b, b + n, a, b + n, a + n);
      weights.setX(a + n, 1);
    }
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('skinIndex', bones);
  geometry.setAttribute('skinWeight', weights);
  geometry.setIndex(indices);
  function refit() {
    const p = source.getAttribute('position');
    ring.forEach((src, k) => {
      position.setXYZ(k, p.getX(src), p.getY(src), p.getZ(src));
      uv.setXY(k, 0.5 + ((p.getX(src) - hips.x) / scale) * 2, k < start ? 1 : 0.88);
    });
    lowerRing.forEach((src, k) => {
      const x = p.getX(src) - hips.x;
      const y = p.getY(src) - hips.y;
      const z = p.getZ(src) - hips.z;
      const angle = Math.atan2((z / scale - 0.026) / 0.106, x / scale / 0.148);
      const dx = Math.cos(angle) * scale;
      const dz = Math.sin(angle) * scale;
      for (let j = 1; j <= rows; j++) {
        const t = Math.min(1, j / 8);
        const fold = Math.max(0, (j - 8) / 2);
        const radius = THREE.MathUtils.lerp(shell ? 0.178 : 0.17, 0.105, fold);
        const depth = THREE.MathUtils.lerp(equine ? 0.113 : 0.126, 0.052, fold);
        position.setXYZ(
          start + j * n + k,
          hips.x + THREE.MathUtils.lerp(x, radius * dx, t),
          hips.y + THREE.MathUtils.lerp(y, -drop + 0.009 * fold * fold, t),
          hips.z + THREE.MathUtils.lerp(z, depth * dz + offset * scale * (equine ? 1 - fold : 1), t),
        );
      }
      for (let j = 1; j <= rows; j++) {
        const i = start + j * n + k;
        uv.setXY(i, 0.5 + ((position.getX(i) - hips.x) / scale) * 2, 0.88 * (1 - j / rows));
      }
    });
    position.needsUpdate = uv.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  refit();
  geometry.addEventListener('dispose', () => source.dispose());
  return { geometry, refit, ring };
}
