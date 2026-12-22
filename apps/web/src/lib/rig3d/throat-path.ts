import * as THREE from 'three';

// Express all control points in the oral rig's head-local space. The
// entrance follows the palate. The neck and upper chest carry the descent,
// so a turn of the skull cannot swing the lower lumen out through the skin.
export function createThroatPath(
  head: THREE.Bone,
  neck: THREE.Bone,
  chest: THREE.Bone,
  roofY: number,
  rearZ: number,
  scale: number,
  count: number,
  radial: number,
) {
  const curve = new THREE.CubicBezierCurve3();
  const inv = new THREE.Matrix4();
  const centers = Array.from({ length: count }, () => new THREE.Vector3());
  const lateral = centers.map(() => new THREE.Vector3());
  const forward = centers.map(() => new THREE.Vector3());
  const tangent = centers.map(() => new THREE.Vector3());
  const lower = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const bend = new THREE.CubicBezierCurve3();
  const join = 4;
  const radius = new Float32Array(count).fill(0.01);
  const tip = new THREE.Vector3();
  const lip = new THREE.Vector3();
  const guide = new THREE.Vector3();
  const bite = new THREE.Vector3();
  const nodes = [lip, bite, guide, ...centers, tip];
  const distances = new Float64Array(nodes.length);
  const axes = nodes.map(() => new THREE.Vector3());
  const linear = new THREE.Matrix3();
  const previous = new THREE.Matrix4();
  let dirty = true;
  function update(lift: number) {
    dirty = true;
    head.updateWorldMatrix(true, false);
    inv.copy(head.matrixWorld).invert();
    // The turn belongs to the skull. If its radius follows neck flexion,
    // chin-down poses can turn the inner wall inside out. Approximate a
    // quarter circle and continue along its exit tangent into the neck.
    const turn = 0.036 * scale;
    const handle = turn * (4 / 3) * Math.tan(Math.PI / 8);
    bend.v0.set(0, roofY - 0.026 * scale + lift, rearZ + 0.024 * scale);
    bend.v1.copy(bend.v0);
    bend.v1.z -= handle;
    bend.v3.set(0, bend.v0.y - turn, bend.v0.z - turn);
    bend.v2.copy(bend.v3);
    bend.v2.y += handle;
    for (let r = 0; r < join; r++) bend.getPoint(r / join, centers[r]!);
    curve.v0.copy(bend.v3);
    curve.v1
      .set(0, -0.044 * scale, 0.012 * scale)
      .applyMatrix4(neck.matrixWorld)
      .applyMatrix4(inv);
    curve.v1.lerp(bend.v3, 0.24);
    curve.v2
      .set(0, 0, 0.023 * scale)
      .applyMatrix4(neck.matrixWorld)
      .applyMatrix4(inv);
    lower
      .set(0, 0, 0.026 * scale)
      .applyMatrix4(chest.matrixWorld)
      .applyMatrix4(inv);
    curve.v3.lerpVectors(curve.v2, lower, 0.74);
    curve.v2.lerp(lower, 0.47);
    for (let r = join; r < count; r++) curve.getPoint((r - join) / (count - join - 1), centers[r]!);
    // Parallel transport the cross section instead of shearing a fixed XY
    // frame. The same tangent also determines the two cap vertices.
    for (let r = 0; r < count; r++) {
      const axis = tangent[r]!.subVectors(centers[Math.min(count - 1, r + 1)]!, centers[Math.max(0, r - 1)]!).normalize();
      const x = lateral[r]!;
      if (r === 0) {
        axis.set(0, 0, -1);
        x.set(1, 0, 0);
      } else x.copy(lateral[r - 1]!);
      x.addScaledVector(axis, -x.dot(axis)).normalize();
      forward[r]!.crossVectors(axis, x).normalize();
    }
    tip.copy(centers[count - 1]!).addScaledVector(tangent[count - 1]!, 0.004);
  }
  function point(r: number, x: number, z: number, depth = 0) {
    return delta.copy(centers[r]!).addScaledVector(lateral[r]!, x).addScaledVector(forward[r]!, z).addScaledVector(tangent[r]!, depth);
  }
  update(0);
  // The physical contact solver has its own insertion limits. Measure
  // the inspection route along the actual posed ring centers in world mm.
  function prepare(origin: THREE.Vector3) {
    head.updateWorldMatrix(true, false);
    if (dirty || !lip.equals(origin) || !previous.equals(head.matrixWorld)) {
      previous.copy(head.matrixWorld);
      linear.setFromMatrix4(previous);
      lip.copy(origin);
      bite.lerpVectors(lip, centers[0]!, Math.min(0.38, 0.0215 / Math.max(0.001, lip.z - centers[0]!.z)));
      bite.y = THREE.MathUtils.lerp(lip.y, roofY - 0.016 * scale, 0.43);
      guide.lerpVectors(lip, centers[0]!, 0.41);
      guide.y = roofY - 0.013 * scale;
      axes[0]!.set(0, 0, 1);
      for (let i = 1; i < nodes.length; i++) {
        distances[i] =
          distances[i - 1]! +
          delta
            .subVectors(nodes[i]!, nodes[i - 1]!)
            .applyMatrix3(linear)
            .length();
        axes[i]!.subVectors(nodes[i - 1]!, nodes[Math.min(nodes.length - 1, i + 1)]!).normalize();
      }
      dirty = false;
    }
    return distances[distances.length - 1]!;
  }
  function sample(origin: THREE.Vector3, s: number) {
    const d = THREE.MathUtils.clamp(s, 0, 1) * prepare(origin);
    let i = 1;
    while (i < nodes.length - 1 && distances[i]! < d) i++;
    const t = (d - distances[i - 1]!) / Math.max(1e-9, distances[i]! - distances[i - 1]!);
    const matrix = head.matrixWorld;
    const position = new THREE.Vector3().lerpVectors(nodes[i - 1]!, nodes[i]!, t).applyMatrix4(matrix);
    const axis = new THREE.Vector3().lerpVectors(axes[i - 1]!, axes[i]!, t).transformDirection(matrix);
    const right = lateral[Math.max(0, i - 4)]!.clone().transformDirection(matrix);
    const up = new THREE.Vector3().crossVectors(axis, right).normalize();
    right.crossVectors(up, axis).normalize();
    // Inradius of the polygon, tapering to zero at the terminal fan.
    const inner = (k: number) => (k < 3 ? 0.006 : (radius[k - 3] ?? 0));
    const clearance = THREE.MathUtils.lerp(inner(i - 1), inner(i), t) * Math.cos(Math.PI / radial);
    return { position, axis, right, up, clearance };
  }
  function joinDistance(origin: THREE.Vector3) {
    prepare(origin);
    return distances[distances.length - 2]!;
  }
  return { point, update, prepare, sample, radius, radial, joinDistance };
}
