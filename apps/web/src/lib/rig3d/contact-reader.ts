import * as THREE from 'three';
import {
  DQS_STRIDE,
  effectiveVertexDqsWeight,
  evalPackedDqsVertex,
  getMeshDqsLegOnly,
  getMeshDqsWeight,
  writeMatrixToDualQuat,
} from './dqs-skinning';

// Start one query after updating the skeleton. A solver can change a joint
// between passes, so the returned reader is valid only for that one pass.
// Match SkinnedMesh.getVertexPosition (including DQS when uDqsWeight > 0),
// sharing each bone transform across the sampled vertices and leaving custom
// mesh implementations in control.
export function createContactReader() {
  const transforms: THREE.Matrix4[] = [];
  let dqBuf = new Float64Array(0);
  let ready = new Uint8Array(0);
  const bind = new THREE.Vector4(),
    weighted = new THREE.Vector4();
  const dqsOut = new Float64Array(3);
  return (skin: THREE.Mesh) => {
    if (!(skin instanceof THREE.SkinnedMesh)) return (i: number, point: THREE.Vector3) => skin.getVertexPosition(i, point);
    const indices = skin.geometry.getAttribute('skinIndex');
    const weights = skin.geometry.getAttribute('skinWeight');
    const dqsWeight = getMeshDqsWeight(skin);
    const dqsLegOnly = getMeshDqsLegOnly(skin);
    const isDefaultProto = skin.applyBoneTransform === THREE.SkinnedMesh.prototype.applyBoneTransform;
    if (
      !(indices instanceof THREE.BufferAttribute && weights instanceof THREE.BufferAttribute) ||
      !(weights.array instanceof Float32Array) ||
      !(indices.array instanceof Uint8Array || indices.array instanceof Uint16Array) ||
      indices.normalized ||
      weights.normalized ||
      indices.itemSize !== 4 ||
      weights.itemSize !== 4 ||
      skin.getVertexPosition !== THREE.SkinnedMesh.prototype.getVertexPosition ||
      (!isDefaultProto && dqsWeight <= 1e-6)
    ) {
      return (i: number, point: THREE.Vector3) => skin.getVertexPosition(i, point);
    }
    const boneCount = skin.skeleton.bones.length;
    if (ready.length < boneCount) ready = new Uint8Array(boneCount);
    else ready.fill(0);
    if (dqsWeight > 1e-6 && dqBuf.length < boneCount * DQS_STRIDE) dqBuf = new Float64Array(boneCount * DQS_STRIDE);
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
      const base = 4 * i;
      const i0 = joints[base]!,
        i1 = joints[base + 1]!,
        i2 = joints[base + 2]!,
        i3 = joints[base + 3]!;
      const w0 = paint[base]!,
        w1 = paint[base + 1]!,
        w2 = paint[base + 2]!,
        w3 = paint[base + 3]!;
      const ensureBone = (k: number) => {
        if (!ready[k]) {
          const transform = (transforms[k] ??= new THREE.Matrix4());
          transform.multiplyMatrices(bones[k]!.matrixWorld, boneInverses[k]!);
          if (dqsWeight > 1e-6) writeMatrixToDualQuat(transform.elements, 0, dqBuf, k * DQS_STRIDE);
          ready[k] = 1;
        }
      };
      if (w0) ensureBone(i0);
      if (w1) ensureBone(i1);
      if (w2) ensureBone(i2);
      if (w3) ensureBone(i3);

      const effW = effectiveVertexDqsWeight(dqsWeight, dqsLegOnly, i0, i1, i2, i3, w0, w1, w2, w3);
      if (effW > 1e-6) {
        evalPackedDqsVertex(dqBuf, i0, i1, i2, i3, w0, w1, w2, w3, bind.x, bind.y, bind.z, false, dqsOut);
        if (effW >= 1 - 1e-6) {
          point.set(dqsOut[0]!, dqsOut[1]!, dqsOut[2]!);
          return point.applyMatrix4(skin.bindMatrixInverse);
        }
      }
      point.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        const weight = paint[base + j]!;
        if (!weight) continue;
        const k = joints[base + j]!;
        weighted.copy(bind).applyMatrix4(transforms[k]!);
        point.x += weighted.x * weight;
        point.y += weighted.y * weight;
        point.z += weighted.z * weight;
      }
      if (effW > 1e-6) {
        point.x += (dqsOut[0]! - point.x) * effW;
        point.y += (dqsOut[1]! - point.y) * effW;
        point.z += (dqsOut[2]! - point.z) * effW;
      }
      return point.applyMatrix4(skin.bindMatrixInverse);
    };
  };
}
