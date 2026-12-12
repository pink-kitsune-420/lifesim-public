// Bounding box and sphere of a geometry with morph targets, exactly as BufferGeometry.computeBoundingBox() and
// computeBoundingSphere() give them, in flat loops over the arrays (T-2554). Three walks every morph target vertex by
// vertex through Vector3 calls and builds the box twice; on the torso, with its correctives, that is ~15 ms per sculpt
// change. Each morph target's own box depends only on its deltas, so it is cached by attribute version.
import * as THREE from 'three';

const morphBoxCache = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, { version: number; min: number[]; max: number[] }>();

function attrBox(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  if (attr instanceof THREE.BufferAttribute && attr.itemSize === 3 && !attr.normalized) {
    const a = attr.array as ArrayLike<number>;
    for (let i = 0; i < attr.count * 3; i += 3) {
      const x = a[i]!;
      const y = a[i + 1]!;
      const z = a[i + 2]!;
      if (x < min[0]!) min[0] = x;
      if (y < min[1]!) min[1] = y;
      if (z < min[2]!) min[2] = z;
      if (x > max[0]!) max[0] = x;
      if (y > max[1]!) max[1] = y;
      if (z > max[2]!) max[2] = z;
    }
  } else {
    const b = new THREE.Box3().setFromBufferAttribute(attr as THREE.BufferAttribute);
    return { min: b.min.toArray(), max: b.max.toArray() };
  }
  return { min, max };
}

function morphBox(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const version = attr instanceof THREE.BufferAttribute ? attr.version : -1;
  const hit = morphBoxCache.get(attr);
  if (hit && version >= 0 && hit.version === version) return hit;
  const box = { version, ...attrBox(attr) };
  morphBoxCache.set(attr, box);
  return box;
}

/** The box BufferGeometry.computeBoundingBox() gives (morph targets included), into `out`. */
function boxOf(geo: THREE.BufferGeometry, out: THREE.Box3): THREE.Box3 {
  const position = geo.getAttribute('position') as THREE.BufferAttribute;
  const b = attrBox(position);
  out.min.fromArray(b.min);
  out.max.fromArray(b.max);
  const morphs = geo.morphAttributes.position;
  if (morphs) {
    const v = new THREE.Vector3();
    for (const m of morphs) {
      const mb = morphBox(m);
      if (geo.morphTargetsRelative) {
        v.set(out.min.x + mb.min[0]!, out.min.y + mb.min[1]!, out.min.z + mb.min[2]!);
        out.expandByPoint(v);
        v.set(out.max.x + mb.max[0]!, out.max.y + mb.max[1]!, out.max.z + mb.max[2]!);
        out.expandByPoint(v);
      } else {
        out.expandByPoint(v.fromArray(mb.min));
        out.expandByPoint(v.fromArray(mb.max));
      }
    }
  }
  return out;
}

/**
 * Set geo.boundingBox and geo.boundingSphere to what computeBoundingBox() and computeBoundingSphere() would. Falls back
 * to Three for anything but plain xyz float positions.
 */
export function computeGeometryBounds(geo: THREE.BufferGeometry): void {
  const position = geo.getAttribute('position');
  const morphs = geo.morphAttributes.position ?? [];
  const plain = (a: unknown) => a instanceof THREE.BufferAttribute && a.itemSize === 3 && !a.normalized;
  if (!position || !plain(position) || !morphs.every(plain)) {
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return;
  }
  geo.boundingBox ??= new THREE.Box3();
  boxOf(geo, geo.boundingBox);
  geo.boundingSphere ??= new THREE.Sphere();
  const center = geo.boundingBox.getCenter(geo.boundingSphere.center);
  const cx = center.x;
  const cy = center.y;
  const cz = center.z;
  const P = position.array as ArrayLike<number>;
  const n = position.count * 3;
  let maxSq = 0;
  for (let i = 0; i < n; i += 3) {
    const dx = P[i]! - cx;
    const dy = P[i + 1]! - cy;
    const dz = P[i + 2]! - cz;
    const d = dx * dx + dy * dy + dz * dz;
    if (d > maxSq) maxSq = d;
  }
  const relative = geo.morphTargetsRelative;
  for (const m of morphs) {
    const M = m.array as ArrayLike<number>;
    const mn = m.count * 3;
    for (let i = 0; i < mn; i += 3) {
      let x = M[i]!;
      let y = M[i + 1]!;
      let z = M[i + 2]!;
      if (relative) {
        // Zero deltas (most of a localized corrective) land on the base vertex, already counted.
        if (x === 0 && y === 0 && z === 0) continue;
        x += P[i]!;
        y += P[i + 1]!;
        z += P[i + 2]!;
      }
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d > maxSq) maxSq = d;
    }
  }
  geo.boundingSphere.radius = Math.sqrt(maxSq);
}
