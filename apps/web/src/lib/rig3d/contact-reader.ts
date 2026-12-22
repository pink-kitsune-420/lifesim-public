import * as THREE from 'three';

// Start one query after updating the skeleton. A solver can change a joint
// between passes, so the returned reader is valid only for that one pass.
// Match SkinnedMesh.getVertexPosition, sharing each bone transform across
// the sampled vertices and leaving custom mesh implementations in control.
export function createContactReader() {
  const transforms: THREE.Matrix4[] = [];
  let ready = new Uint8Array(0);
  const bind = new THREE.Vector4(),
    weighted = new THREE.Vector4();
  return (skin: THREE.Mesh) => {
    if (!(skin instanceof THREE.SkinnedMesh)) return (i: number, point: THREE.Vector3) => skin.getVertexPosition(i, point);
    const indices = skin.geometry.getAttribute('skinIndex');
    const weights = skin.geometry.getAttribute('skinWeight');
    if (
      !(indices instanceof THREE.BufferAttribute && weights instanceof THREE.BufferAttribute) ||
      !(weights.array instanceof Float32Array) ||
      !(indices.array instanceof Uint8Array || indices.array instanceof Uint16Array) ||
      indices.normalized ||
      weights.normalized ||
      indices.itemSize !== 4 ||
      weights.itemSize !== 4 ||
      skin.getVertexPosition !== THREE.SkinnedMesh.prototype.getVertexPosition ||
      skin.applyBoneTransform !== THREE.SkinnedMesh.prototype.applyBoneTransform
    ) {
      return (i: number, point: THREE.Vector3) => skin.getVertexPosition(i, point);
    }
    if (ready.length < skin.skeleton.bones.length) ready = new Uint8Array(skin.skeleton.bones.length);
    else ready.fill(0);
    const { bones, boneInverses } = skin.skeleton;
    const pos = skin.geometry.getAttribute('position');
    const morph = skin.morphTargetInfluences?.some((x) => x !== 0);
    const joints = indices.array,
      paint = weights.array;
    return (i: number, point: THREE.Vector3) => {
      // Preserve live morphs and all four influences in the same order
      // as the skinned mesh, including the bind-space transforms.
      if (morph) THREE.Mesh.prototype.getVertexPosition.call(skin, i, point);
      else point.fromBufferAttribute(pos, i);
      bind.set(point.x, point.y, point.z, 1).applyMatrix4(skin.bindMatrix);
      point.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        const weight = paint[4 * i + j]!;
        if (!weight) continue;
        const k = joints[4 * i + j]!;
        const transform = (transforms[k] ??= new THREE.Matrix4());
        if (!ready[k]) {
          transform.multiplyMatrices(bones[k]!.matrixWorld, boneInverses[k]!);
          ready[k] = 1;
        }
        weighted.copy(bind).applyMatrix4(transform);
        point.x += weighted.x * weight;
        point.y += weighted.y * weight;
        point.z += weighted.z * weight;
      }
      return point.applyMatrix4(skin.bindMatrixInverse);
    };
  };
}
