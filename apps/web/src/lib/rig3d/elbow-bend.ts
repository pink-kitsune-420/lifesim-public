import { Matrix4, MathUtils as M, type SkinnedMesh, Vector3 as V } from 'three';
import { createPosedPatch } from './posed-patch';
import { garmentSourceIndices } from './universal-human-data';

/** Carry a fitted cross section around the elbow. The upper arm and
 * forearm can approach one another from either side. Preserve twist about
 * their axes and blend back to the skinned result before shoulder and cuff. */
export function createElbowBend(skin: SkinnedMesh, source: Uint16Array, panels: SkinnedMesh[], layered = false) {
  const { bones, boneInverses } = skin.skeleton;
  const meshes = [skin, ...panels];
  const rest = (i: number) => new V().setFromMatrixPosition(boneInverses[i]!.clone().invert());
  function bind(i: number) {
    const s = rest(i),
      e = rest(i + 1),
      p = rest(i + 2);
    const upper = e.clone().sub(s).normalize(),
      fore = p.clone().sub(e).normalize();
    const u = e.distanceTo(s),
      f = e.distanceTo(p);
    const side = upper.clone().cross(fore).normalize();
    const up = upper.clone().add(fore).normalize(),
      inward = fore.clone().sub(upper).normalize();
    const c0 = upper.dot(up),
      t0 = fore.dot(inward) / c0;
    const layers = meshes.map((mesh) => createPosedPatch(mesh, () => (mesh === skin ? source : garmentSourceIndices(mesh.geometry)), i, i + 1));
    const E = new V(),
      U = new V(),
      F = new V(),
      D = new V(),
      I = new V(),
      Z = new V();
    const tmp = new V(),
      normal = new V(),
      matrix = new Matrix4();
    const at = (k: number, out: V) => out.setFromMatrixPosition(bones[k]!.matrixWorld).applyMatrix4(skin.bindMatrixInverse);
    function roll(k: number, axis: V) {
      matrix.multiplyMatrices(skin.bindMatrixInverse, bones[k]!.matrixWorld).multiply(boneInverses[k]!).multiply(skin.bindMatrix);
      normal.copy(side).transformDirection(matrix);
      return Math.atan2(tmp.crossVectors(Z, normal).dot(axis), Z.dot(normal));
    }
    // Centreline radius of the rounding arc, in model metres. Keep
    // the contour local, with the original weighting on moderate bends.
    const radius = 0.049;
    let gain = 0,
      nearGain = 0,
      angle = 0,
      halfCos = 0,
      halfSin = 0,
      extent = 0,
      upperRoll = 0,
      turn = 0;
    function project(point: V, out: V) {
      // Signed longitudinal coordinate on the fitted arm, continuous
      // through the crease. Radial coordinates follow the rest hinge.
      tmp.subVectors(point, e);
      const along = up.dot(tmp),
        distance = Math.abs(along),
        sign = along < 0 ? -1 : 1;
      const depth = (tmp.dot(inward) - distance * t0) * c0,
        z = tmp.dot(side);
      // Start rounding the hinge before the two sleeve halves meet.
      // Blend back to the original timing towards the cuff and shoulder.
      const near = 1 - M.smoothstep(distance, 0.038, 0.082);
      const weight =
        (gain + (nearGain - gain) * near) *
        (1 - M.smoothstep(distance, 0.07, (along < 0 ? u : f) * 0.76)) *
        (1 - M.smoothstep(Math.hypot(depth, z), 0.072, 0.105));
      if (weight <= 0) return 0;
      const length = distance / c0 + depth * t0 * M.smoothstep(distance, 0, 0.06);
      const twist = upperRoll + turn * M.smoothstep(along, -0.095, 0.095);
      const cs = Math.cos(twist),
        sn = Math.sin(twist);
      const n = depth * cs - z * sn,
        lateral = depth * sn + z * cs;
      // Compress the facing pads before an inside ring can overtake its
      // neighbour. The outside of the joint follows the longer arc.
      const thickness = n > 0 ? n * (1 - 0.4 * (1 - M.smoothstep(distance, 0.045, 0.13))) : n;
      const h = Math.min(angle, length / radius),
        rest = Math.max(0, length - extent);
      const x = (radius - thickness) * Math.sin(h) + rest * halfCos;
      const y =
        radius +
        0.003 -
        (radius - thickness) * Math.cos(h) +
        rest * halfSin +
        (halfSin * extent - radius * (1 - halfCos) - 0.003) * M.smoothstep(length, 0, extent);
      out
        .copy(E)
        .addScaledVector(D, sign * x)
        .addScaledVector(I, y)
        .addScaledVector(Z, lateral);
      return weight;
    }
    function step() {
      at(i + 1, E);
      U.subVectors(E, at(i, tmp)).normalize();
      at(i + 2, F)
        .sub(E)
        .normalize();
      const flex = U.angleTo(F);
      if (flex <= (layered ? 1.05 : 1.31) || c0 < 1e-5) return;
      D.addVectors(U, F).normalize();
      I.subVectors(F, U).normalize();
      Z.crossVectors(D, I).normalize();
      if (Z.lengthSq() < 0.99) return;
      gain = M.smoothstep(flex, 1.31, 1.91);
      // The outer sleeve needs room to turn over a second layer.
      // A single layer can keep its full section until a deeper bend.
      nearGain = layered ? M.smoothstep(flex, 1.05, 1.53) : gain;
      angle = flex * 0.5;
      halfSin = Math.sin(angle);
      halfCos = Math.cos(angle);
      extent = radius * angle;
      upperRoll = roll(i, U);
      // Both rolls already use the same hinge normal. Wrapping their
      // difference at pi changes which way every intermediate ring winds
      // halfway through a continuous reach.
      turn = roll(i + 1, F) - upperRoll;
      for (const layer of layers) layer.apply(project);
    }
    return {
      step,
      restore() {
        for (const layer of layers) layer.restore();
      },
    };
  }
  const left = bind(6),
    right = bind(10);
  return {
    step() {
      left.step();
      right.step();
    },
    restore() {
      left.restore();
      right.restore();
    },
  };
}
