import { MathUtils, Matrix4, Quaternion, Vector3, type Bone, type BufferGeometry, type SkinnedMesh } from 'three';
import { visitFittedSurface, type EvaluatedUniversalHuman } from './universal-human-data';

/** Sample extremal points of the palm and each phalanx in bind space.
 * The original slots stay stable across adaptive torso rebuilds. */
function handSamples(ev: EvaluatedUniversalHuman, side: string) {
  const { bodyPos: p, asset } = ev;
  const extrema = asset.meta.boneNames.map((name) =>
    name.startsWith(side) && /^(Hand|Index|Middle|Thumb|Ring|Pinky)/.test(name.slice(1)) ? new Int32Array(6).fill(-1) : null,
  );
  for (let i = 0; i < asset.torsoSrc.length; i++) {
    const v = asset.torsoSrc[i]!;
    const sample = extrema[asset.bodySkinIdx[v * 4]!];
    if (!sample) continue;
    for (let k = 0; k < 6; k++) {
      const a = k % 3,
        j = sample[k]!;
      if (j < 0 || (k < 3 ? 1 : -1) * (p[3 * v + a]! - p[3 * asset.torsoSrc[j]! + a]!) > 0) sample[k] = i;
    }
  }
  const ids = new Set<number>();
  for (const group of extrema) if (group) for (const id of group) if (id >= 0) ids.add(id);
  return new Uint32Array(ids);
}

/** A conservative lateral limit in the pelvis frame. Follow the flexing
 * thigh and taper the guide in front and behind the body. The measured
 * finger samples move with every grip, hand scale and wrist rotation.
 * Only rotate the free forearm, without feeding back into the next tick. */
export function createSwingClearance(
  ev: EvaluatedUniversalHuman,
  joints: readonly Vector3[],
  panels: readonly BufferGeometry[],
  bones: readonly Bone[],
  skin: SkinnedMesh,
  skirt?: SkinnedMesh,
) {
  const hip = joints[0]!;
  // Only vertices used by this cut contribute. The source also contains
  // spare rows below a trimmed hem. Allow space for the moving fabric.
  const skirtIndices = skirt?.geometry.index ? Uint32Array.from(new Set(skirt.geometry.index.array)) : null;
  const pos = new Vector3(),
    origin = new Vector3(),
    leg = new Vector3(),
    axis = new Vector3();
  const facing = new Quaternion(),
    q = new Quaternion(),
    delta = new Quaternion(),
    local = new Matrix4(),
    matrix = new Matrix4();
  function arm(i: number, sign: number, thigh: number) {
    const samples = handSamples(ev, sign > 0 ? 'l' : 'r');
    const elbow = bones[i + 1]!,
      wrist = bones[i + 2]!,
      shoulder = bones[i]!;
    const length = joints[thigh]!.distanceTo(joints[thigh + 1]!);
    const forearm = joints[i + 1]!.distanceTo(joints[i + 2]!);
    let flare = 0,
      width = 0,
      front = 0,
      back = 0;
    function fit() {
      width = front = back = flare = 0;
      function test(id: number, x: number, y: number, z: number) {
        const primary = ev.asset.bodySkinIdx[4 * id]!;
        if (primary !== 0 && primary !== 1 && primary !== thigh) return;
        if (y < hip.y - length * 0.62 || y > hip.y + length * 0.23 || sign * (x - hip.x) <= 0) return;
        width = Math.max(width, sign * (x - hip.x));
        front = Math.max(front, z - hip.z);
        back = Math.max(back, hip.z - z);
      }
      visitFittedSurface(ev, panels, test);
      if (skirt && skirtIndices) {
        const p = skirt.geometry.getAttribute('position');
        for (const j of skirtIndices) {
          if (p.getY(j) < hip.y - length * 0.65 || p.getY(j) > hip.y + 0.12 || sign * (p.getX(j) - hip.x) < 0) continue;
          flare = Math.max(flare, sign * (p.getX(j) - hip.x));
          front = Math.max(front, p.getZ(j) - hip.z);
          back = Math.max(back, hip.z - p.getZ(j));
        }
      }
    }
    fit();
    return {
      fit,
      apply(weight: number) {
        if (!weight || width === 0) return;
        origin.setFromMatrixPosition(elbow.matrixWorld).applyMatrix4(local);
        pos.setFromMatrixPosition(wrist.matrixWorld).applyMatrix4(local);
        const hang =
          MathUtils.smoothstep((origin.y - pos.y) / forearm, 0.39, 0.68) *
          MathUtils.smoothstep(sign * pos.x, 0.06, 0.135) *
          (1 - MathUtils.smoothstep(pos.y, 0.12, 0.24));
        if (!hang) return;
        leg.setFromMatrixPosition(bones[thigh + 1]!.matrixWorld).applyMatrix4(local);
        const lean = sign * (leg.x - joints[thigh + 1]!.x + hip.x),
          travel = leg.z - joints[thigh + 1]!.z + hip.z;
        // The skirt is a moving panel. Leave its outer seam room to
        // swing even with a relaxed wrist and the thumb nearest the hem.
        const margin = Math.max(0.025 * ev.scaleXZ, 0.12 * flare);
        const side = Math.max(width + 0.006, skirt?.visible && flare > 0 ? flare + margin : 0);
        let angle = 0;
        for (const id of samples) {
          skin.getVertexPosition(id, pos).applyMatrix4(matrix);
          const h = origin.y - pos.y;
          if (h < 0.1) continue;
          const along = MathUtils.clamp((joints[thigh]!.y - hip.y - pos.y) / length, 0, 1);
          const dz = pos.z - travel * along;
          const out = Math.max(dz - front, -dz - back);
          const gain = 1 - MathUtils.smoothstep(out, 0, 0.19);
          const limit = side + Math.max(0, lean * along);
          angle = Math.max(angle, (gain * (limit - sign * pos.x)) / h);
        }
        if (angle <= 0) return;
        const correction = Math.min(angle * 1.04, 0.47) * weight * hang;
        shoulder.getWorldQuaternion(q).invert().multiply(facing);
        axis.set(0, 0, sign).applyQuaternion(q);
        elbow.quaternion.premultiply(delta.setFromAxisAngle(axis, correction));
        elbow.updateMatrixWorld(true);
      },
    };
  }
  const left = arm(6, 1, 13),
    right = arm(10, -1, 16);
  return {
    refit() {
      left.fit();
      right.fit();
    },
    guide(wL: number, wR: number) {
      if (!wL && !wR) return;
      local.copy(bones[0]!.matrixWorld).invert();
      matrix.multiplyMatrices(local, skin.matrixWorld);
      bones[0]!.getWorldQuaternion(facing);
      left.apply(wL);
      right.apply(wR);
    },
  };
}
