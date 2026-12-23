import * as THREE from 'three';
import type { Values } from '../studio/registry';

// A raised four-point pose paired with a standing actor shares that actor's
// floor. Keep the solver local so placement, facing and role reversal commute.
export function raisedSupport(v: Readonly<Values>) {
  const lift = Number(v['pair.y'] ?? 0) / 1000;
  if (!Number.isFinite(lift) || Math.abs(lift) < 0.15 || Math.abs(lift) > 0.55) return null;
  const raised = lift > 0 ? 'B' : 'A';
  if (v['pair.motion' + raised] !== 'all-fours' || v['pair.motion' + (raised === 'A' ? 'B' : 'A')] !== 'squat-stand') return null;
  return { index: lift > 0 ? 1 : 0, lift: Math.abs(lift) };
}

export const bench = { top: 0.46, center: 0.57, wrist: 0.47, halfSpan: 0.244, palm: 0.036 };
// Intersect each shoulder's reach sphere with its vertical wrist line.
// Leave a small bend in the elbow, including at the top of a breath.
export function handRestHeight(shoulder: THREE.Vector3, reach: number, side: 1 | -1) {
  const runSq = (shoulder.x - side * bench.halfSpan) ** 2 + (shoulder.z - bench.wrist) ** 2;
  const drop = Math.sqrt(Math.max(0, (reach - 0.027) ** 2 - runSq));
  return Math.max(bench.top, shoulder.y - drop - bench.palm);
}

export function createBench() {
  const group = new THREE.Group();
  group.name = 'Pair support';
  const geometry = new THREE.BoxGeometry();
  const frame = new THREE.MeshStandardMaterial({ color: 0x526579, roughness: 0.65, metalness: 0.22 });
  const pad = new THREE.MeshStandardMaterial({ color: 0x30796f, roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x91dac5 });
  function block(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  }
  const { top, center } = bench;
  // Keep the cushion/bar narrow front-to-back and shifted forward so the rear edge clears curved/aligned knees and thighs.
  const cushion = block(pad, 0, top - 0.027, center, 0.78, 0.054, 0.20);
  const edge = block(trim, 0, top - 0.057, center, 0.77, 0.006, 0.19);
  const bar = block(frame, 0, top - 0.076, center, 0.70, 0.032, 0.14);
  const step = block(pad, 0, 0, 0.114, 0.52, 1, 0.26);
  const legs = [-1, 1].map((sign) => ({
    stem: block(frame, sign * 0.305, 0, center, 0.042, 1, 0.048),
    base: block(frame, sign * 0.305, 0, center, 0.064, 0.025, 0.28),
  }));
  return {
    group,
    place(root: THREE.Object3D, lift: number, soleY: number, top = bench.top) {
      group.position.copy(root.position);
      cushion.position.y = top - 0.027;
      edge.position.y = top - 0.057;
      bar.position.y = top - 0.076;
      const height = soleY - root.position.y + lift;
      step.visible = height > 0.001;
      step.scale.y = Math.max(0.001, height);
      step.position.y = height / 2 - lift;
      group.quaternion.copy(root.quaternion);
      for (const { base, stem } of legs) {
        base.position.y = 0.0125 - lift;
        stem.scale.y = top + lift - 0.11;
        stem.position.y = stem.scale.y / 2 + 0.02 - lift;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const r of [geometry, pad, trim, frame]) r.dispose();
    },
  };
}

// Neutral palm basis from the fitted knuckle spread. The thumb faces in on
// either side. A world-space hand target takes priority over floor contact.
export function palmDown(side: 'l' | 'r', index: THREE.Vector3, middle: THREE.Vector3, pinky: THREE.Vector3) {
  const forward = middle.clone().normalize();
  const across = pinky
    .clone()
    .sub(index)
    .multiplyScalar(side === 'l' ? 1 : -1);
  const up = forward.clone().cross(across).normalize();
  if (up.lengthSq() < 0.5) return null;
  across.crossVectors(up, forward);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, forward)).invert();
}
