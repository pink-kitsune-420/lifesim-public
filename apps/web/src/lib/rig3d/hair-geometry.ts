import * as THREE from 'three';
import { computeSmoothNormals } from './universal-human-data';

/** Locks and the cap share the body's indexed, area-weighted normal pass. */
export function hairGeometry(positions: number[], uvs: number[], indices: number[]) {
  const g = new THREE.BufferGeometry();
  const p = new THREE.Float32BufferAttribute(positions, 3);
  g.setAttribute('position', p);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  const faces = g.index!.array;
  if (faces instanceof Uint16Array) {
    const normal = new Float32Array(positions.length);
    computeSmoothNormals(p.array as Float32Array, faces, normal);
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  } else g.computeVertexNormals();
  return g;
}

/** The attribute that says which way the strands run at each point (towards the root), for hair with real shine. */
export const STRAND_ATTR = 'aStrand';

/** Adds `STRAND_ATTR` from the way the picture lies on the surface: strands follow its v axis. */
export function addStrandDirections(g: THREE.BufferGeometry) {
  if (g.getAttribute(STRAND_ATTR)) return;
  const pos = g.getAttribute('position'),
    uv = g.getAttribute('uv'),
    normal = g.getAttribute('normal'),
    index = g.index;
  if (!uv || !normal || !index) return;
  const out = new Float32Array(pos.count * 3);
  const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    const [i0, i1, i2] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1).sub(a);
    c.fromBufferAttribute(pos, i2).sub(a);
    // Round a closed lock the picture jumps from its right edge back to its left.
    const wrap = (d: number) => d - Math.round(d);
    const [u1, u2] = [wrap(uv.getX(i1) - uv.getX(i0)), wrap(uv.getX(i2) - uv.getX(i0))];
    const [v1, v2] = [uv.getY(i1) - uv.getY(i0), uv.getY(i2) - uv.getY(i0)];
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-12) continue;
    // Larger triangles count for more, as they do in the smooth normals.
    const size = n.crossVectors(b, c).length();
    c.multiplyScalar(u1).addScaledVector(b, -u2).multiplyScalar(Math.sign(det)).normalize().multiplyScalar(size);
    for (const k of [i0, i1, i2]) {
      out[k * 3]! += c.x;
      out[k * 3 + 1]! += c.y;
      out[k * 3 + 2]! += c.z;
    }
  }
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(normal, i);
    a.fromArray(out, i * 3);
    a.addScaledVector(n, -a.dot(n))
      .normalize()
      .toArray(out, i * 3);
  }
  g.setAttribute(STRAND_ATTR, new THREE.BufferAttribute(out, 3));
}
