import { BufferAttribute, Matrix3, Matrix4, Mesh, SkinnedMesh, Vector3 as V } from 'three';

// A posed patch is a temporary correction on an existing skinned mesh.
// Apply it after contact and morph evaluation. Restore before reading bind
// geometry on the next tick or changing the topology. No secondary mesh.
type Entry = { id: number; rest: V; normal: V; weights: number[]; matrix: Matrix3; posed: V; blend: number; fallback: boolean; fan: number[] };
type Project = (bind: V, posed: V) => number;

function patch(mesh: SkinnedMesh, indices: Uint16Array | undefined, primary: number, secondary: number) {
  const g = mesh.geometry;
  const pos = g.getAttribute('position') as BufferAttribute,
    nrm = g.getAttribute('normal') as BufferAttribute,
    sw = g.getAttribute('skinWeight') as BufferAttribute,
    si = g.getAttribute('skinIndex') as BufferAttribute;
  const entries: Entry[] = [];
  const lookup = new Map<number, Entry>();
  const fans = new Map<number, number[]>();
  // Weld normal sums across UV splits where the source is known.
  const key = (v: number) => (indices && v < indices.length ? indices[v]! : -1 - v);
  for (let j = 0; j < pos.count; j++) {
    const k = si.getX(j);
    if (k !== primary && k !== secondary) continue;
    const id = key(j);
    let fan = fans.get(id);
    if (!fan) {
      fan = [];
      fans.set(id, fan);
    }
    const entry = {
      id: j,
      rest: new V(),
      normal: new V(),
      weights: [0, 0, 0, 0],
      matrix: new Matrix3(),
      posed: new V(),
      blend: 0,
      fallback: false,
      fan,
    };
    entries.push(entry);
    lookup.set(j, entry);
  }
  const index = g.index;
  if (index)
    for (let i = 0; i + 2 < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      fans.get(key(a))?.push(b, c);
      fans.get(key(b))?.push(c, a);
      fans.get(key(c))?.push(a, b);
    }
  const changed: Entry[] = [];
  const p = new V(),
    original = new V(),
    corrected = new V(),
    base = new V(),
    cross = new V(),
    other = new V(),
    sum = new V(),
    delta = new V();
  const mix = new Matrix4(),
    first = new Matrix4();
  const skin = mesh.skeleton;
  const transforms = skin.bones.map(() => new Matrix4());
  const seen = new Uint32Array(skin.bones.length);
  let tick = 0;
  function bone(i: number) {
    if (seen[i] !== tick) {
      transforms[i]!.multiplyMatrices(mesh.bindMatrixInverse, skin.bones[i]!.matrixWorld).multiply(skin.boneInverses[i]!).multiply(mesh.bindMatrix);
      seen[i] = tick;
    }
    return transforms[i]!;
  }
  function weighted(i: number) {
    first.copy(bone(si.getX(i)));
    mix.copy(first).multiplyScalar(sw.getX(i));
    for (let k = 1; k <= 3; k++) {
      const weight = sw.getComponent(i, k);
      if (!weight) continue;
      const next = bone(si.getComponent(i, k)).elements;
      for (let j = 0; j < 16; j++) mix.elements[j]! += weight * next[j]!;
    }
    return mix;
  }
  let low = Infinity,
    high = -1,
    usedFallback = false;
  function upload() {
    if (high < 0) return;
    // Preserve other writers' pending ranges, including a full refresh.
    for (const attribute of usedFallback ? [pos, nrm, sw] : [pos, nrm]) {
      if (attribute.updateRanges.length > 64) attribute.clearUpdateRanges();
      if (attribute.updateRanges.length) attribute.addUpdateRange(low * attribute.itemSize, (high - low + 1) * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
  function restore() {
    for (const item of changed) {
      const { id, rest, normal, weights } = item;
      pos.setXYZ(id, rest.x, rest.y, rest.z);
      nrm.setXYZ(id, normal.x, normal.y, normal.z);
      if (item.fallback) sw.setXYZW(id, weights[0]!, weights[1]!, weights[2]!, weights[3]!);
      item.blend = 0;
      item.fallback = false;
    }
    upload();
    changed.length = 0;
    low = Infinity;
    high = -1;
    usedFallback = false;
  }
  function at(index: number, out: V) {
    const point = lookup.get(index);
    return point?.blend ? out.copy(point.posed) : mesh.getVertexPosition(index, out);
  }
  function apply(project: Project) {
    if (!mesh.visible || entries.length === 0) return;
    tick++;
    for (const item of entries) {
      const { id, rest, normal, posed, matrix, weights } = item;
      rest.fromBufferAttribute(pos, id);
      const blend = project(rest, corrected);
      if (!(blend > 0)) continue;
      normal.fromBufferAttribute(nrm, id);
      // Read the pre-skin shape, including active morph targets. The
      // renderer applies those same targets after this buffer write.
      Mesh.prototype.getVertexPosition.call(mesh, id, base);
      original.copy(base).applyMatrix4(weighted(id));
      posed.copy(original).lerp(corrected, blend);
      matrix.setFromMatrix4(mix);
      const unstable = matrix.determinant() < 0.06;
      if (!unstable) p.subVectors(posed, original).applyMatrix3(matrix.invert());
      if (unstable || p.lengthSq() > 0.1 ** 2) {
        // Opposed bones at near-equal weights can flatten a cross section.
        // Use the primary bone as a local coordinate frame for this point
        // only. Its final posed location is identical. Never invert a
        // nearly singular blend or change the source paint.
        for (let k = 0; k < 4; k++) weights[k] = sw.getComponent(id, k);
        sw.setXYZW(id, 1, 0, 0, 0);
        matrix.setFromMatrix4(first).invert();
        p.copy(posed).sub(original.copy(base).applyMatrix4(first)).applyMatrix3(matrix);
        item.fallback = usedFallback = true;
      }
      p.add(rest);
      pos.setXYZ(id, p.x, p.y, p.z);
      item.blend = blend;
      changed.push(item);
      low = Math.min(low, id);
      high = Math.max(high, id);
    }
    // Sum actual posed triangles, then take their normals back through
    // the same map as their vertices. Preserve custom normals at the edge.
    const morph = g.morphAttributes.normal;
    const infl = mesh.morphTargetInfluences;
    for (const { id, fan, posed, normal, matrix, blend, fallback } of changed) {
      sum.set(0, 0, 0);
      for (let i = 0; i < fan.length; i += 2) {
        at(fan[i]!, cross).sub(posed);
        at(fan[i + 1]!, other).sub(posed);
        sum.add(cross.cross(other));
      }
      if (sum.lengthSq() < 1e-20) continue;
      delta.set(0, 0, 0);
      if (morph && infl)
        for (let i = 0; i < morph.length; i++) {
          const influence = infl[i] ?? 0;
          if (!influence) continue;
          cross.fromBufferAttribute(morph[i]!, id);
          if (!g.morphTargetsRelative) cross.sub(normal);
          delta.addScaledVector(cross, influence);
        }
      sum.applyMatrix3(matrix).normalize().sub(delta);
      if (!fallback && blend < 0.5) sum.lerp(normal, 1 - blend * 2).normalize();
      nrm.setXYZ(id, sum.x, sum.y, sum.z);
    }
    upload();
  }
  const valid = () =>
    mesh.geometry === g &&
    g.index === index &&
    g.getAttribute('position') === pos &&
    g.getAttribute('normal') === nrm &&
    g.getAttribute('skinIndex') === si &&
    g.getAttribute('skinWeight') === sw;
  return { apply, restore, valid };
}

export function createPosedPatch(mesh: SkinnedMesh, source: () => Uint16Array | undefined, primary: number, secondary: number) {
  let active: ReturnType<typeof patch> | undefined;
  return {
    apply(project: Project) {
      if (!mesh.visible) return;
      if (!active?.valid()) active = patch(mesh, source(), primary, secondary);
      active.apply(project);
    },
    restore() {
      active?.restore();
    },
  };
}
