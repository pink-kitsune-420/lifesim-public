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
