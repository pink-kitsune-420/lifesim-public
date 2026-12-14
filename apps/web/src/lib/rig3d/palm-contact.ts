import { Bone, MathUtils, Vector3, type SkinnedMesh } from 'three';

/** Local thenar compression under load. A wrist child only needs one translation.
 * Keep the ordinary skeleton and all extension-owned spring slots in place. */
export function attachHandLoad(side: 'l' | 'r', bones: Record<string, Bone>) {
  const wrist = bones[side + 'Hand'];
  const middle = bones[side + 'Middle1'];
  const index = bones[side + 'Index1'],
    pinky = bones[side + 'Pinky1'];
  if (!wrist || !middle || !index || !pinky) return;
  const mirror = side === 'l' ? 1 : -1;
  const normal = pinky.position.clone().sub(index.position).cross(middle.position).normalize().multiplyScalar(mirror);
  const length = middle.position.length();
  if (length < 1e-5 || normal.lengthSq() < 0.9) return;
  const forward = middle.position.clone().normalize();
  const across = forward.clone().cross(normal).multiplyScalar(mirror);
  const bone = new Bone();
  bone.name = side + 'HandPad';
  wrist.add(bone);
  function bind(mesh: SkinnedMesh) {
    const ids = mesh.skeleton.bones,
      wristId = ids.indexOf(wrist!),
      padId = ids.indexOf(bone);
    if (wristId < 0 || padId < 0) return;
    const origin = new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[wristId]!.clone().invert());
    const p = mesh.geometry.getAttribute('position'),
      si = mesh.geometry.getAttribute('skinIndex'),
      sw = mesh.geometry.getAttribute('skinWeight');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      let parent = -1,
        free = -1;
      for (let k = 0; k < 4; k++) {
        if (!sw.getComponent(i, k)) free = k;
        else if (si.getComponent(i, k) === wristId) parent = k;
      }
      if (parent < 0) continue;
      // A tapered pad on the palmar side, in units of the morphed palm length.
      v.fromBufferAttribute(p, i)
        .sub(origin)
        .multiplyScalar(1 / length);
      const x = v.dot(across),
        y = v.dot(forward),
        z = v.dot(normal);
      const share =
        Math.exp(-(((x + 0.015) / 0.339) ** 2)) *
        MathUtils.smoothstep(y, 0.24, 0.62) *
        MathUtils.smoothstep(-y, -1.22, -0.98) *
        MathUtils.smoothstep(z, -0.224, 0.039);
      if (share < 0.001) continue;
      const w = sw.getComponent(i, parent);
      if (free < 0) {
        // Never discard a neighbouring digit influence at a web.
        if (share > 0.5) si.setComponent(i, parent, padId);
      } else {
        sw.setComponent(i, parent, w * (1 - share));
        si.setComponent(i, free, padId);
        sw.setComponent(i, free, w * share);
      }
    }
  }
  return {
    bone,
    bind,
    load: (weight: number) => {
      bone.position.copy(normal).multiplyScalar(-0.125 * length * MathUtils.clamp(weight, 0, 1));
      bone.updateMatrixWorld(true);
    },
  };
}
