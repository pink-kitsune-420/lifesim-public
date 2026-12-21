import * as THREE from 'three';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import { createLipPose } from './lip-pose';

const { smoothstep, lerp } = THREE.MathUtils;

// Units are eye separations, with positive y below the eyes. One continuous
// section from the brow to the cheek replaces the steep rim of the spherical
// fill. Keep curvature across the temples and a shallow convex lid over each eye.
function section(x: number, y: number, tip: number) {
  const cheek = smoothstep(y, -0.28, 0.42);
  const brow = 1 - smoothstep(y, -0.32, 0.04);
  const lid = Math.exp(-(((x - 0.5) / 0.28) ** 2 + (y / 0.24) ** 2));
  const base = 0.355 + 0.055 * brow - 0.025 * cheek - 0.171 * x * x - 0.14 * x ** 4;
  const bridge = smoothstep(y, 0, tip + 0.075) * (1 - smoothstep(y, tip - 0.04, tip + 0.23));
  const width = 0.165 + 0.05 * bridge;
  return base + 0.034 * lid + 0.253 * bridge * Math.exp(-((x / width) ** 2));
}

/** Bind-space corrections for a perspective view. Keep the original index,
 * UVs, skin weights, expression deltas and atlas-to-landmark correspondence.
 * The orthographic drawing and inspection retain their own morphs. */
export function animeFaceSurface(
  geo: THREE.BufferGeometry,
  toFace: THREE.Matrix4,
  spacing: number,
  tip: number,
  seam: number,
  ev: EvaluatedUniversalHuman,
  jaw: Float32Array,
) {
  const pos = geo.getAttribute('position');
  const normal = geo.getAttribute('normal');
  const position = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  position.name = 'paint_perspective';
  const normals = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const inverse = new THREE.Matrix3().setFromMatrix4(toFace).invert();
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const { headSrc, lipRings } = ev.asset;
  const rim = new Set(lipRings[0]);
  const panel = geo.groups.find((group) => group.materialIndex === 1);
  const lining = new Set<number>();
  if (panel && geo.index) {
    for (let j = panel.start; j < panel.start + panel.count; j++) lining.add(geo.index.getX(j));
  }
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(toFace).divideScalar(spacing);
    // All UV copies of the slit receive precisely the same translation.
    // Draw the lining behind the band even as the upper lip rolls out.
    const onEdge = rim.has(headSrc[i]!);
    if (onEdge || lining.has(i)) {
      const recess = onEdge ? 0.079 : 0.19 * smoothstep(p.z, -0.05, 0.36);
      v.set(0, onEdge ? 0.17 * spacing : 0, -recess * spacing).applyMatrix3(inverse);
      // Cancel the jaw taper at the contact edge so corresponding upper
      // and lower knots still coincide after the solver seals them.
      if (onEdge) v.sub(n.fromArray(jaw, i * 3));
      position.setXYZ(i, v.x, v.y, v.z);
      continue;
    }
    const x = Math.abs(p.x);
    const y = -p.y;
    if (p.z < -0.52 || x > 1 || y < -0.36 || y > seam + 0.48) continue;

    // Compress the tucked-away lid folds in depth, keeping the layers in
    // their original order. The hidden socket back also spans the aperture.
    const socket = (1 - smoothstep(x, 0.74, 0.98)) * smoothstep(y, -0.36, -0.15) * (1 - smoothstep(y, 0.21, 0.52));
    const nose = (1 - smoothstep(x, 0.13, 0.36)) * smoothstep(y, 0, 0.2) * (1 - smoothstep(y, tip + 0.06, tip + 0.21));
    // Never pull the palate forward with the nose base.
    const blend = Math.max(socket * smoothstep(p.z, -0.52, -0.31), nose * smoothstep(p.z, 0.28, 0.44));
    let dz = 0;
    if (blend > 0) {
      const t = section(x, y, tip);
      const w = blend * lerp(0.992, 0.87, nose);
      dz = (t - p.z) * w;
      if (normal) {
        // Differentiate the same surface used for positions. The folded
        // anatomy's normals would otherwise draw a second lid under the iris.
        const h = 0.001;
        const dx = (section(x + h, y, tip) - section(x - h, y, tip)) * Math.sign(p.x);
        const dy = section(x, y + h, tip) - section(x, y - h, tip);
        n.fromBufferAttribute(normal, i);
        v.set(-dx, dy, 2 * h)
          .normalize()
          .applyMatrix3(inverse)
          .sub(n)
          .multiplyScalar(blend);
        normals.setXYZ(i, v.x, v.y, v.z);
      }
    }

    // Translate the sealed edge and lining together. Soften the upper
    // roll and leave a little more volume below the contact line.
    const d = Math.abs(y - seam);
    const lips = (1 - smoothstep(x, 0.37, 0.61)) * (1 - smoothstep(d, 0.13, 0.37)) * smoothstep(p.z, -0.55, 0.08);
    const roll = smoothstep(d, 0.03, 0.1) * smoothstep(p.z, 0.44, 0.59) * (1 - smoothstep(d, 0.14, 0.23));
    dz -= lips * (0.079 + 0.045 * roll);
    dz += 0.025 * smoothstep(y, seam + 0.03, seam + 0.12) * (1 - smoothstep(y, seam + 0.12, seam + 0.31)) * lips;
    // Calm the grazing rim on the lip roll without changing the cheek,
    // jaw lighting or the shared skin program.
    if (normal && lips > 0) {
      n.fromBufferAttribute(normal, i);
      v.set(0, 0, 1)
        .applyMatrix3(inverse)
        .sub(n)
        .multiplyScalar(lips * 0.82);
      normals.setXYZ(i, v.x, v.y, v.z);
    }
    v.set(0, 0, dz * spacing).applyMatrix3(inverse);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  // Automatic speech release falls back to the slightly open bind pose
  // before the jaw settles. Bake the existing lip solver's seal once on a
  // scratch position buffer. Explicit lip motion already uses that solver.
  const scratch = new THREE.BufferGeometry();
  const seal = new THREE.BufferAttribute(Float32Array.from(pos.array), 3);
  seal.name = 'paint_lip_seal';
  scratch.setAttribute('position', seal);
  scratch.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  createLipPose(ev, scratch)(0);
  for (let i = 0; i < seal.array.length; i++) seal.array[i] -= pos.array[i]!;
  scratch.dispose();
  return { position, normals, seal };
}
