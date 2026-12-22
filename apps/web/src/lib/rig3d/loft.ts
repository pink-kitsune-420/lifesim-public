import * as THREE from 'three';

export function buildLoft(
  rings: number,
  radial: number,
  sample: (t: number, u: number) => [number, number, number],
  colorAt?: (t: number, u: number, out: THREE.Color) => THREE.Color,
  caps: { start?: boolean; end?: boolean } = { start: true, end: true },
): THREE.BufferGeometry {
  const stride = radial + 1;
  const ringVerts = (rings + 1) * stride;
  const extraStart = caps.start ? 1 : 0;
  const extraEnd = caps.end ? 1 : 0;
  const totalVerts = ringVerts + extraStart + extraEnd;
  const pos = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = colorAt ? new Float32Array(totalVerts * 3) : null;
  const cTmp = new THREE.Color('#ffffff');

  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const idx = r * stride + j;
      const [x, y, z] = sample(t, u);
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;
      uv[idx * 2] = u;
      uv[idx * 2 + 1] = t;
      if (col && colorAt) {
        colorAt(t, u, cTmp);
        col[idx * 3] = cTmp.r;
        col[idx * 3 + 1] = cTmp.g;
        col[idx * 3 + 2] = cTmp.b;
      }
    }
  }

  // A mantle or cheek frill is an open sheet. Only close periodic sections.
  // Collapse polar rings into a single fan vertex, including round-off at sin(pi).
  const periodic = Array.from({ length: rings + 1 }, (_, r) => {
    const start = r * stride * 3;
    return Math.hypot(...[0, 1, 2].map((k) => pos[start + k]! - pos[start + radial * 3 + k]!)) < 1e-6;
  }).every(Boolean);
  const poles = new Set<number>();
  if (periodic) {
    for (const r of [0, rings]) {
      const start = r * stride * 3;
      if (pos.subarray(start, start + stride * 3).every((v, i) => Math.abs(v - pos[start + (i % 3)]!) < 1e-6)) poles.add(r);
    }
  }
  const vertex = (r: number, j: number) => r * stride + (poles.has(r) || (periodic && j === radial) ? 0 : j);
  const indices: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let j = 0; j < radial; j++) {
      const a = vertex(r, j);
      const b = vertex(r, j + 1);
      const c = vertex(r + 1, j);
      const d = vertex(r + 1, j + 1);
      if (a !== b) indices.push(a, c, b);
      if (c !== d) indices.push(b, c, d);
    }
  }

  let nextVert = ringVerts;
  if (periodic && caps.start && !poles.has(0)) {
    const capIdx = nextVert++;
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let j = 0; j < radial; j++) {
      sx += pos[j * 3]!;
      sy += pos[j * 3 + 1]!;
      sz += pos[j * 3 + 2]!;
    }
    pos[capIdx * 3] = sx / radial;
    pos[capIdx * 3 + 1] = sy / radial;
    pos[capIdx * 3 + 2] = sz / radial;
    uv[capIdx * 2] = 0.5;
    uv[capIdx * 2 + 1] = 0;
    if (col && colorAt) {
      colorAt(0, 0.5, cTmp);
      col[capIdx * 3] = cTmp.r;
      col[capIdx * 3 + 1] = cTmp.g;
      col[capIdx * 3 + 2] = cTmp.b;
    }
    for (let j = 0; j < radial; j++) indices.push(capIdx, vertex(0, j), vertex(0, j + 1));
  }
  if (periodic && caps.end && !poles.has(rings)) {
    const capIdx = nextVert;
    const base = rings * stride;
    let ex = 0,
      ey = 0,
      ez = 0;
    for (let j = 0; j < radial; j++) {
      ex += pos[(base + j) * 3]!;
      ey += pos[(base + j) * 3 + 1]!;
      ez += pos[(base + j) * 3 + 2]!;
    }
    pos[capIdx * 3] = ex / radial;
    pos[capIdx * 3 + 1] = ey / radial;
    pos[capIdx * 3 + 2] = ez / radial;
    uv[capIdx * 2] = 0.5;
    uv[capIdx * 2 + 1] = 1;
    if (col && colorAt) {
      colorAt(1, 0.5, cTmp);
      col[capIdx * 3] = cTmp.r;
      col[capIdx * 3 + 1] = cTmp.g;
      col[capIdx * 3 + 2] = cTmp.b;
    }
    for (let j = 0; j < radial; j++) indices.push(capIdx, vertex(rings, j + 1), vertex(rings, j));
  }

  // Mirroring a limb or lofting along the opposite axis reverses winding.
  // Signed volume is meaningful here only for closed, consistently indexed skins.
  if (periodic && caps.start && caps.end) {
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    let volume6 = 0;
    for (let i = 0; i < indices.length; i += 3) {
      a.fromArray(pos, indices[i]! * 3);
      b.fromArray(pos, indices[i + 1]! * 3);
      c.fromArray(pos, indices[i + 2]! * 3);
      volume6 += a.dot(b.cross(c));
    }
    if (volume6 < 0) indices.reverse();
  }
  // Remove unused pole, seam and cap samples before skinning. Preserve ring order.
  const remap = new Int32Array(totalVerts).fill(-1);
  for (const i of indices) remap[i] = 0;
  let count = 0;
  for (let i = 0; i < totalVerts; i++) {
    if (remap[i] === -1) continue;
    remap[i] = count;
    if (count !== i) {
      pos.copyWithin(count * 3, i * 3, i * 3 + 3);
      uv.copyWithin(count * 2, i * 2, i * 2 + 2);
      col?.copyWithin(count * 3, i * 3, i * 3 + 3);
    }
    count++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, count * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv.subarray(0, count * 2), 2));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, count * 3), 3));
  geo.setIndex(indices.map((i) => remap[i]!));
  geo.computeVertexNormals();
  return geo;
}

