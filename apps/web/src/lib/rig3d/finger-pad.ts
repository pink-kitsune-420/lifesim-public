import { Bone, SkinnedMesh, Vector3 } from 'three';

// Reuse each distal bone's bind-space pad for the skeleton overlay and
// the arm controller. The second phalanx need not equal the first.
const pads = new WeakMap<Bone, Vector3>();
export function fingertip(bone: Bone, skin?: SkinnedMesh) {
  const known = pads.get(bone);
  if (known) return known.clone();
  if (!skin) return bone.position.clone();
  const { position, skinIndex } = skin.geometry.attributes;
  const index = skin.skeleton.bones.indexOf(bone);
  const inverse = skin.skeleton.boneInverses[index];
  if (!position || !skinIndex || !inverse) return bone.position.clone();
  const candidates: Vector3[] = [];
  for (let i = 0; i < skinIndex.count; i++)
    if (skinIndex.getX(i) === index) {
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).applyMatrix4(inverse);
      if (p.dot(bone.position) > 0) candidates.push(p);
    }
  candidates.sort((a, b) => b.lengthSq() - a.lengthSq());
  const n = Math.min(5, candidates.length);
  if (!n) return bone.position.clone();
  const local = new Vector3();
  for (let i = 0; i < n; i++) local.add(candidates[i]!);
  local.divideScalar(n);
  pads.set(bone, local);
  return local.clone();
}
