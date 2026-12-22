import * as THREE from 'three';
import type { OrganFillState } from './internal-organs-builder';
import type { Rig3DInspectionPort } from './inspection';
import type { Rig3DPortHandle } from './body-ports';
import type { OralAnatomyRig } from './oral-anatomy';

// Guide points are millimetres relative to the pelvis in the standing rig.
// The three spans follow separate regions of the spine. Values describe
// the inspection lumen, not the travel or size allowed by any contact.
const guide = [
  [0, 404, -10, 9],
  [0, 367, -17, 9],
  [2, 315, -13, 9],
  [12, 285, 2, 10],
  [32, 263, 16, 16],
  [49, 238, 23, 27],
  [41, 212, 27, 24],
  [10, 203, 34, 15],
  [-15, 203, 37, 8],
  [-39, 184, 45, 9],
  [-35, 159, 50, 9],
  [12, 148, 54, 8],
  [43, 143, 48, 8],
  [54, 123, 44, 8],
  [36, 105, 46, 8],
  [-29, 110, 47, 8],
  [-52, 96, 45, 8],
  [-43, 75, 43, 8],
  [4, 70, 39, 8],
  [45, 69, 41, 8],
  [52, 48, 40, 8],
  [33, 33, 44, 8],
  [-14, 36, 46, 8],
  [-54, 28, 50, 8],
  [-83, 35, 52, 13],
  [-88, 82, 58, 14],
  [-89, 145, 66, 14],
  [-78, 178, 79, 14],
  [-48, 180, 86, 13],
  [4, 166, 89, 14],
  [51, 175, 89, 13],
  [78, 183, 77, 14],
  [90, 156, 57, 14],
  [90, 96, 48, 14],
  [86, 42, 37, 13],
  [65, 12, 16, 12],
  [29, 15, -6, 12],
  [5, -5, -22, 13],
  [0, -38, -26, 12],
  [0, -62, -25, 9],
] as const;

export function createDigestiveStudy(
  oral: OralAnatomyRig,
  hips: THREE.Bone,
  spine: THREE.Bone,
  chest: THREE.Bone,
  xz: number,
  sy: number,
  synthetic: boolean,
  posteriorDrop: number,
  outlet?: { handle: Rig3DPortHandle; port: Rig3DInspectionPort; skin: THREE.SkinnedMesh },
) {
  const source = oral.group.getObjectByName('pharynx_throat') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const radial = oral.path.radial;
  const last = (oral.path.radius.length - 1) * radial;
  const start = source.geometry.getAttribute('position');
  // Fit the sealed end to the measured posterior midline. A connected
  // outlet instead supplies its own posed terminal ring below.
  const capDrop = Math.min(62, (posteriorDrop * 1000 - 11 * xz) / sy);
  const steps = 7;
  const count = (guide.length - 1) * steps + 1;
  const knots = guide.map(() => new THREE.Vector3());
  const curve = new THREE.CatmullRomCurve3(knots, false, 'centripetal');
  const vectors = () => Array.from({ length: count }, () => new THREE.Vector3());
  const centers = vectors(),
    right = vectors(),
    tangent = vectors();
  const distances = new Float64Array(count);
  const radii = new Float64Array(count);
  const widths = new Float64Array(count);
  const extra = outlet?.handle.vertexRange().radial ?? 1;
  const total = count * radial;
  const pos = new THREE.BufferAttribute(new Float32Array((total + extra) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  const indices: number[] = [];
  const pigment = new THREE.Color();
  const gastric = new THREE.Color(0xd57765);
  const distal = new THREE.Color(0xc07083);
  const waves = new Float32Array(count * radial);
  for (let j = 0; j < count; j++) {
    const t = j / steps;
    const stomach = THREE.MathUtils.smoothstep(t, 3, 4.8) * (1 - THREE.MathUtils.smoothstep(t, 6, 8));
    const colon = THREE.MathUtils.smoothstep(t, 23, 25);
    for (let i = 0; i < radial; i++) {
      const k = j * radial + i,
        next = j * radial + ((i + 1) % radial);
      if (j + 1 < count) indices.push(k, k + radial, next, next, k + radial, next + radial);
      else if (!outlet) indices.push(total, next, k);
      const u = i / radial,
        a = u * Math.PI * 2;
      const fold = synthetic ? Math.pow(Math.cos(j * 0.55), 12) : 0.5 + 0.5 * Math.sin(a * (colon > 0.5 ? 3 : 7) + 0.63 * Math.sin(t * 4));
      const groove = synthetic ? fold : THREE.MathUtils.lerp(0.5 + 0.5 * Math.sin(j * 1.34 + 0.6 * Math.cos(3 * a)), fold, stomach);
      waves[k] = 1 - (0.07 + 0.07 * stomach) * groove - 0.035 * fold;
      pigment.setHex(synthetic ? 0x59bfc6 : 0xa94559);
      if (!synthetic) pigment.lerp(gastric, stomach).lerp(distal, colon);
      pigment.multiplyScalar(0.84 + 0.22 * groove);
      colors.setXYZ(k, pigment.r, pigment.g, pigment.b);
      uv.setXY(k, u, 1 - j / (count - 1));
    }
  }
  for (let i = 0; i < extra; i++) colors.setXYZ(total + i, pigment.r, pigment.g, pigment.b);
  if (outlet) {
    // Zipper both edge loops without duplicating or dropping a vertex.
    let i = 0,
      j = 0;
    while (i < radial || j < extra) {
      const a = total - radial + (i % radial),
        b = total + (j % extra);
      if ((i + 1) * extra <= (j + 1) * radial) indices.push(a, b, total - radial + (++i % radial));
      else indices.push(a, b, total + (++j % extra));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', pos);
  geo.setAttribute('color', colors);
  geo.setAttribute('uv', uv);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: synthetic ? 0.36 : 0.66,
    metalness: synthetic ? 0.34 : 0,
  });
  material.userData.inspectionRole = 'canal';
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'digestive_study';
  mesh.frustumCulled = false;
  oral.group.add(mesh);
  const inv = new THREE.Matrix4(),
    temp = new THREE.Vector3(),
    v = new THREE.Vector3(),
    up = new THREE.Vector3();
  const units = new THREE.Matrix3();
  let prefix = 0,
    bridge = 0;
  const terminal = new THREE.Vector3(),
    exitAxis = new THREE.Vector3();
  const ring = Array.from({ length: extra }, () => new THREE.Vector3());
  function update(origin: THREE.Vector3, fill?: OrganFillState) {
    oral.group.updateWorldMatrix(true, false);
    const world = oral.group.matrixWorld;
    inv.copy(world).invert();
    units.setFromMatrix4(world);
    prefix = oral.path.joinDistance(origin);
    knots[0]!.copy(oral.path.point(oral.path.radius.length - 1, 0, 0));
    // Let the mobile bowel rise with the bladder dome. Direct part of the
    // gastric expansion anteriorly so the posterior wall clears the filters.
    // Recompute both from the resting guide so emptying leaves no offset.
    const load = fill ? THREE.MathUtils.smoothstep(fill.bladderFill01, 0.22, 1) : 0;
    const rise = 8 * xz * load;
    const advance = fill ? 6 * THREE.MathUtils.smoothstep(fill.stomachFill01, 0.25, 1) : 0;
    for (let j = 1; j < guide.length; j++) {
      const [x, height, depth] = guide[j]!;
      const mobile = THREE.MathUtils.smoothstep(j, 13, 21) * (1 - THREE.MathUtils.smoothstep(j, 22, 26));
      const gastric = THREE.MathUtils.smoothstep(j, 2, 4) * (1 - THREE.MathUtils.smoothstep(j, 6, 8));
      const y = !outlet && j >= 38 ? height * (capDrop / 62) : height + (rise * mobile) / sy;
      // The turn immediately above the dome needs depth as well as lift,
      // otherwise it cuts through the previous loop in a short torso.
      const turn = THREE.MathUtils.smoothstep(j, 15, 17) * (1 - THREE.MathUtils.smoothstep(j, 19, 21));
      const z = depth + advance * gastric - 6 * load * turn;
      // Carry the coiled segment as one bundle. Interpolating each row
      // independently compresses adjacent turns when the spine flexes.
      const bundle = j >= 7 && j <= 35;
      const high = !bundle && y > 155;
      const a = high ? spine : hips,
        b = high ? chest : spine;
      const base = high ? 155 : 0,
        end = high ? 355 : 155;
      const k = THREE.MathUtils.smoothstep(bundle ? (j === 7 ? 141 : j === 8 ? 116 : j === 9 ? 95 : 78) : y, base, end);
      temp
        .set(x * xz, (y - base) * sy, (z + (high ? 23 : 0)) * xz)
        .multiplyScalar(0.001)
        .applyMatrix4(a.matrixWorld);
      v.set(x * xz, (y - end) * sy, (z + (high ? 48 : 23)) * xz)
        .multiplyScalar(0.001)
        .applyMatrix4(b.matrixWorld);
      knots[j]!.lerpVectors(temp, v, k).applyMatrix4(inv);
    }
    if (outlet) {
      // Follow the live deep end, including its current bend and skin weights.
      const f = outlet.port.frameAt(1);
      terminal.copy(f.position).applyMatrix4(inv);
      exitAxis.copy(f.axis).transformDirection(inv);
      const side = v.set(1, 0, 0).transformDirection(hips.matrixWorld).transformDirection(inv);
      knots[39]!.copy(terminal).addScaledVector(exitAxis, -0.005 * xz);
      knots[38]!.copy(terminal).addScaledVector(exitAxis, -0.024 * xz);
      knots[37]!
        .copy(knots[38]!)
        .addScaledVector(side, 0.023 * xz)
        .addScaledVector(exitAxis, -0.012 * xz);
      knots[36]!.lerpVectors(knots[35]!, knots[37]!, 0.55);
      knots[36]!.addScaledVector(side, 0.011 * xz);
      bridge = temp.subVectors(terminal, knots[39]!).applyMatrix3(units).length();
    }
    for (let j = 0; j < count; j++) curve.getPoint(j / (count - 1), centers[j]!);
    for (let j = 0; j < count; j++) {
      const point = centers[j]!,
        prev = centers[Math.max(0, j - 1)]!,
        next = centers[Math.min(count - 1, j + 1)]!;
      const f = j / steps,
        k = Math.min(guide.length - 2, Math.floor(f));
      let radius = THREE.MathUtils.lerp(guide[k]![3], guide[k + 1]![3], f - k) * xz * 0.001;
      if (fill) {
        const gastric = THREE.MathUtils.smoothstep(f, 3, 5) * (1 - THREE.MathUtils.smoothstep(f, 6, 8));
        const colon = THREE.MathUtils.smoothstep(f, 23, 25) * (1 - THREE.MathUtils.smoothstep(f, 34, 38));
        radius *= 1 + gastric * (fill.stomachFill01 - 0.25) * 0.56 + colon * (fill.bowelFill01 - 0.2) * 0.32;
      }
      // A swept cross section must fit inside the bend's radius of curvature.
      if (j && j < count - 1) {
        const turn = temp.subVectors(point, prev).normalize().distanceTo(v.subVectors(next, point).normalize());
        if (turn > 1e-5) radius = Math.min(radius, (0.67 * Math.min(point.distanceTo(prev), point.distanceTo(next))) / turn);
      }
      widths[j] = radius;
    }
    // Limit the wall slope on both approaches to a tight bend.
    for (let j = 1; j < count; j++) widths[j] = Math.min(widths[j]!, widths[j - 1]! + 0.45 * centers[j]!.distanceTo(centers[j - 1]!));
    for (let j = count - 2; j >= 0; j--) widths[j] = Math.min(widths[j]!, widths[j + 1]! + 0.45 * centers[j]!.distanceTo(centers[j + 1]!));
    for (let j = 0; j < count; j++) {
      const point = centers[j]!,
        axis = tangent[j]!,
        side = right[j]!;
      const prev = centers[Math.max(0, j - 1)]!,
        next = centers[Math.min(count - 1, j + 1)]!;
      axis.subVectors(point, prev).normalize().add(v.subVectors(next, point).normalize()).normalize();
      if (j) {
        distances[j] = distances[j - 1]! + temp.subVectors(point, prev).applyMatrix3(units).length();
        side.copy(right[j - 1]!);
      } else side.fromBufferAttribute(start, last).sub(point);
      side.addScaledVector(axis, -side.dot(axis)).normalize();
      up.crossVectors(axis, side).normalize();
      const radius = widths[j]!;
      let clearance = Infinity;
      for (let i = 0; i < radial; i++) {
        const ix = j * radial + i,
          a = (i / radial) * Math.PI * 2;
        const r = radius * waves[ix]!;
        if (j === 0) v.fromBufferAttribute(start, last + i);
        else
          v.copy(point)
            .addScaledVector(side, Math.cos(a) * r)
            .addScaledVector(up, Math.sin(a) * r);
        pos.setXYZ(ix, v.x, v.y, v.z);
        clearance = Math.min(clearance, temp.subVectors(v, point).applyMatrix3(units).length());
      }
      radii[j] = clearance * Math.cos(Math.PI / radial);
    }
    const end = centers[count - 1]!;
    if (outlet) {
      const { skin, handle } = outlet;
      const range = handle.vertexRange();
      const base = range.start + (range.rings - 1) * range.radial;
      let best = -Infinity,
        offset = 0;
      for (let i = 0; i < extra; i++) {
        const p = skin
          .getVertexPosition(base + i, ring[i]!)
          .applyMatrix4(skin.matrixWorld)
          .applyMatrix4(inv);
        const alignment = temp
          .subVectors(p, terminal)
          .normalize()
          .dot(right[count - 1]!);
        if (alignment > best) {
          best = alignment;
          offset = i;
        }
      }
      const direction = temp.subVectors(ring[(offset + 1) % extra]!, ring[(offset + extra - 1) % extra]!).dot(up) > 0 ? 1 : -1;
      for (let i = 0; i < extra; i++) {
        const p = ring[(offset + extra + direction * i) % extra]!;
        pos.setXYZ(total + i, p.x, p.y, p.z);
      }
    } else pos.setXYZ(total, end.x, end.y, end.z);
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    source.geometry.setDrawRange(0, last * 6);
    mesh.userData.landmarksMm = [0, 3, 8, 24, 37, 39].map((k) => (prefix + distances[k * steps]!) * 1000);
  }
  function port(base: Rig3DInspectionPort): Rig3DInspectionPort {
    const tail = () => (outlet ? outlet.port.canalLengthMm() * 0.001 : 0);
    // Continue far enough for the lens and its clearance margin to cross the rim.
    const extension = outlet ? 0.006 : 0;
    const length = () => prefix + distances[count - 1]! + bridge + tail() + extension;
    function sample(s: number) {
      const d = THREE.MathUtils.clamp(s, 0, 1) * length() - prefix;
      if (d <= 0) {
        const t = ((prefix + d) * 1000) / base.canalLengthMm();
        return { ...base.frameAt(t), radius: base.radiusAtMm(t, 0) };
      }
      if (outlet && d >= distances[count - 1]!) {
        const along = d - distances[count - 1]!;
        const at = 1 - THREE.MathUtils.clamp((along - bridge) / Math.max(1e-6, tail()), 0, 1);
        const frame = outlet.port.frameAt(at);
        const position = frame.position;
        if (along > bridge + tail()) position.addScaledVector(frame.axis, along - bridge - tail());
        if (along < bridge) position.lerp(centers[count - 1]!.clone().applyMatrix4(oral.group.matrixWorld), 1 - along / bridge);
        const axis = frame.axis.clone().negate();
        const x = right[count - 1]!.clone().transformDirection(oral.group.matrixWorld);
        const y = new THREE.Vector3().crossVectors(axis, x).normalize();
        x.crossVectors(y, axis).normalize();
        return { position, axis, right: x, up: y, radius: outlet.port.radiusAtMm(at, 0) };
      }
      let lo = 0,
        hi = count - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1;
        if (distances[mid]! < d) lo = mid;
        else hi = mid;
      }
      const k = (d - distances[lo]!) / Math.max(1e-9, distances[hi]! - distances[lo]!);
      const w = oral.group.matrixWorld;
      const lerp = (v: THREE.Vector3[]) => new THREE.Vector3().lerpVectors(v[lo]!, v[hi]!, k);
      const position = lerp(centers).applyMatrix4(w);
      const axis = lerp(tangent).negate().transformDirection(w);
      const x = lerp(right).transformDirection(w);
      const y = new THREE.Vector3().crossVectors(axis, x).normalize();
      x.crossVectors(y, axis).normalize();
      return { position, axis, right: x, up: y, radius: 1000 * THREE.MathUtils.lerp(radii[lo]!, radii[hi]!, k) };
    }
    return {
      ...base,
      id: outlet ? 'digestive-outlet-study' : 'digestive-study',
      adultOnly: !!outlet,
      passive: true,
      frameAt: sample,
      centerAt: (s, out = new THREE.Vector3()) => out.copy(sample(s).position),
      canalLengthMm: () => length() * 1000,
      radiusAtMm: (s) => sample(s).radius,
      getContacts: () => [],
      setContacts: () => {},
      solve: () => base.getMetrics(),
    };
  }
  return {
    update,
    mesh,
    outlet,
    extra,
    port,
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      material.dispose();
    },
  };
}
