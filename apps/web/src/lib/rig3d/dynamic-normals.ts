import type { BufferGeometry } from 'three';

// Fast path for our frequently deformed indexed triangle grids. Match the
// renderer's area weighting, triangle order and Float32 accumulation exactly.
// Delegate other layouts and normal allocation to Three.
export function updateDynamicNormals(geometry: BufferGeometry, weighting: 'area' | 'sqrt-area' = 'area') {
  const pos = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    indices = geometry.index;
  if (
    !indices ||
    indices.itemSize !== 1 ||
    indices.normalized ||
    !pos ||
    !normal ||
    !('isBufferAttribute' in pos) ||
    !('isBufferAttribute' in normal) ||
    pos.itemSize !== 3 ||
    normal.itemSize !== 3 ||
    pos.normalized ||
    normal.normalized ||
    pos.count !== normal.count ||
    !(pos.array instanceof Float32Array) ||
    !(normal.array instanceof Float32Array)
  ) {
    geometry.computeVertexNormals();
    return;
  }
  const p = pos.array,
    n = normal.array,
    idx = indices.array;
  n.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]! * 3,
      b = idx[i + 1]! * 3,
      c = idx[i + 2]! * 3;
    const ux = p[c]! - p[b]!,
      uy = p[c + 1]! - p[b + 1]!,
      uz = p[c + 2]! - p[b + 2]!;
    const vx = p[a]! - p[b]!,
      vy = p[a + 1]! - p[b + 1]!,
      vz = p[a + 2]! - p[b + 2]!;
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    // On a taper, a broad face can overwhelm the narrower return.
    // Keep the original relative weight of adjacent faces by default.
    if (weighting === 'sqrt-area') {
      const inv = 1 / (Math.sqrt(Math.sqrt(x * x + y * y + z * z)) || 1);
      x *= inv;
      y *= inv;
      z *= inv;
    }
    n[a] += x;
    n[a + 1] += y;
    n[a + 2] += z;
    n[b] += x;
    n[b + 1] += y;
    n[b + 2] += z;
    n[c] += x;
    n[c + 1] += y;
    n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i]!,
      y = n[i + 1]!,
      z = n[i + 2]!;
    const inv = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[i] = x * inv;
    n[i + 1] = y * inv;
    n[i + 2] = z * inv;
  }
  normal.needsUpdate = true;
}
