// Shared by the surface and fold audits. Sample the same posed positions
// and directions as the skin shader. A direction uses w=0 so translation
// from the joint and its bind matrix cannot rotate the sampled normal.
import { BufferGeometry, Float32BufferAttribute, Vector3, Vector4 } from 'three';

// Anatomical bands stay in bind space. They are approximate diagnostic
// groups, never selectors for fitting, visibility, or runtime simulation.
export function partition(mesh, faces) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const { boneInverses, bones } = mesh.skeleton;
  function joint(name) {
    const index = bones.findIndex((b) => b.name === name);
    if (index < 0) throw Error('Missing joint ' + name);
    return new Vector3().setFromMatrixPosition(boneInverses[index].clone().invert());
  }
  const hip = joint('hips'),
    knee = joint('lShin'),
    thigh = joint('lThigh'),
    ankle = joint('lFoot');
  const arm = joint('lUpperArm'),
    elbow = joint('lForearm'),
    chest = joint('chest'),
    neck = joint('neck');
  const leg = thigh.y - knee.y,
    trunk = neck.y - hip.y;
  const weights = new Float32Array(bones.length);
  const point = new Vector3(),
    tmp = new Vector3();
  function label(bone, x, y, z) {
    if (/Thumb|Index|Middle|Ring|Pinky/.test(bone)) return 'fingers';
    if (bone.endsWith('Hand')) return 'palms';
    if (bone.endsWith('Shoulder') || (bone.endsWith('UpperArm') && y > arm.y - 0.35 * (arm.y - elbow.y))) return 'shoulders';
    if (/UpperArm|Forearm/.test(bone)) return Math.hypot(x - elbow.x, y - elbow.y, z - elbow.z) < 0.25 * arm.distanceTo(elbow) ? 'elbows' : 'arms';
    if (/Foot|Toe/.test(bone) || y < ankle.y + leg * 0.1) return 'feet';
    if (Math.abs(y - knee.y) < leg * 0.18) return 'knees';
    if (y < knee.y) return 'calves';
    if (y < thigh.y + 0.25 * leg) {
      if (z < hip.z - 0.025 && y > thigh.y - 0.28 * leg) return 'seat';
      if (x < thigh.x * 0.67 && y > thigh.y - 0.28 * leg) return 'groin';
      if (y > thigh.y - 0.12 * leg) return x > thigh.x * 1.04 ? 'hips' : 'pelvis';
      if (x < (thigh.x + ((knee.x - thigh.x) * (thigh.y - y)) / leg) * 0.86) return 'inner-thighs';
      return 'thighs';
    }
    if (y > neck.y - 0.025 || /neck|head/.test(bone)) return 'neck';
    if (z < chest.z + 0.022) return 'back';
    if (y < chest.y - trunk * 0.13) return 'abdomen';
    if (x > arm.x * 0.73 && y > arm.y - trunk * 0.11) return 'shoulders';
    return x > arm.x * 0.12 && x < arm.x * 0.78 && y < arm.y && z > chest.z + 0.06 ? 'anterior-chest' : 'ribcage';
  }
  const byRegion = new Map();
  for (let i = 0; i < faces.length; i += 3) {
    weights.fill(0);
    point.set(0, 0, 0);
    let best = 0;
    for (let j = i; j < i + 3; j++) {
      const v = faces[j];
      point.add(tmp.fromBufferAttribute(position, v));
      for (let k = 0; k < 4; k++) {
        const b = skinIndex.getComponent(v, k);
        weights[b] += skinWeight.getComponent(v, k);
        if (weights[b] > weights[best]) best = b;
      }
    }
    const region = label(bones[best].name, Math.abs(point.x) / 3, point.y / 3, point.z / 3);
    if (!byRegion.has(region)) byRegion.set(region, []);
    byRegion.get(region).push(faces[i], faces[i + 1], faces[i + 2]);
  }
  if ([...byRegion.values()].reduce((n, v) => n + v.length, 0) !== faces.length) throw Error('Incomplete region partition');
  return byRegion;
}

export function posedSurface(mesh, indices) {
  const source = mesh.geometry;
  const n = source.attributes.position.count;
  const dest = new BufferGeometry();
  const pos = new Float32BufferAttribute(new Float32Array(3 * n), 3);
  const normal = new Float32BufferAttribute(new Float32Array(3 * n), 3);
  dest.setAttribute('position', pos);
  dest.setAttribute('normal', normal);
  const v = new Vector3(),
    dir = new Vector4(),
    tmp = new Vector3(),
    base = new Vector3();
  const ref = source.attributes.position,
    ns = source.attributes.normal;
  const all = indices ? [...new Set(Array.from(indices))] : Array.from({ length: n }, (_, i) => i);
  function update(bind) {
    for (const i of all) {
      if (bind) v.fromBufferAttribute(ref, i);
      else mesh.getVertexPosition(i, v);
      if (!Number.isFinite(v.lengthSq())) throw Error('Non-finite position');
      pos.setXYZ(i, v.x, v.y, v.z);
      v.fromBufferAttribute(ns, i);
      if (!bind) {
        const targets = source.morphAttributes.normal ?? [];
        for (let t = 0; t < targets.length; t++) {
          const influence = mesh.morphTargetInfluences[t];
          if (!influence) continue;
          tmp.fromBufferAttribute(targets[t], i);
          if (!source.morphTargetsRelative) tmp.sub(base.fromBufferAttribute(ns, i));
          v.addScaledVector(tmp, influence);
        }
        mesh.applyBoneTransform(i, dir.set(v.x, v.y, v.z, 0));
        v.set(dir.x, dir.y, dir.z).normalize();
      }
      if (!Number.isFinite(v.lengthSq())) throw Error('Non-finite normal');
      normal.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return { dest, pos, normal, update, ref };
}
