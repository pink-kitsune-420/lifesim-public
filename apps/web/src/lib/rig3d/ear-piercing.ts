import * as T from 'three';
import type { SkinMark } from '@lifesim/bundled';
import { healing, surfaceResponse } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';

type Source = {
  ids: number[];
  bary: T.Vector3;
  offset: T.Vector3;
  normal: T.Vector3;
  wall: boolean;
  between?: { first: number; last: number; t: number };
};
type Disk = { faces: Set<number>; rim: number[]; triangles: number[] };

// Find a disk around a thin fold on each side. Commit only if both projected
// boundaries are single loops, all samples have a host, and no face is reused.
function plan(g: T.BufferGeometry, center: T.Vector3, z: T.Vector3, r: number, claimed: Set<number>, base: number, phase = 0) {
  // Angular resolution tracks the opening as it contracts.
  const N = Math.round(T.MathUtils.clamp(8 + r * 4000, 8, 20));
  // Support the tiny inner rim with a second loop sampled on the same
  // skin. Keep the channel radius independent of the surrounding patch.
  const support = r < 0.00055;
  const outer = support ? 0.00085 : r;
  const surround: Source[] = [];
  const indices = g.index!.array,
    position = g.getAttribute('position');
  const x = z
      .clone()
      .cross(new T.Vector3(0, 1, 0))
      .normalize(),
    y = z.clone().cross(x);
  const coords = new Map<number, T.Vector3>();
  const project = (i: number) => {
    const prev = coords.get(i);
    if (prev) return prev;
    const p = new T.Vector3().fromBufferAttribute(position, i).sub(center);
    const q = new T.Vector3(p.dot(x), p.dot(y), p.dot(z));
    coords.set(i, q);
    return q;
  };
  const groups: [Set<number>, Set<number>] = [new Set(), new Set()];
  const origin = new T.Vector3(),
    tmp = new T.Vector3();
  const idsAt = (i: number) => [indices[i]!, indices[i + 1]!, indices[i + 2]!];
  const projectFace = (ids: number[]) => new T.Triangle(...ids.map((id) => project(id).clone().setZ(0)));
  for (let k = 0; k < g.groups[0]!.count; k += 3) {
    const v = indices[k]!;
    if (Math.abs(position.getX(v) - center.x) > 0.03 || Math.abs(position.getY(v) - center.y) > 0.03) continue;
    const ids = idsAt(k),
      points = ids.map(project);
    if (points.every((p) => p.z < -0.014) || points.every((p) => p.z > 0.006)) continue;
    const tri = projectFace(ids);
    if (tri.closestPointToPoint(origin, tmp).length() > outer * 1.2) continue;
    if (claimed.has(k)) return;
    groups[tri.getNormal(tmp).z > 0 ? 0 : 1].add(k);
  }
  const added: Source[] = [],
    disks: Disk[] = [];
  for (const [side, faces] of groups.entries()) {
    if (!faces.size) return;
    const edges = new Map<string, [number, number]>();
    for (const k of faces) {
      const ids = idsAt(k);
      for (let i = 0; i < 3; i++) {
        const a = ids[i]!,
          b = ids[(i + 1) % 3]!;
        if (!edges.delete(b + ':' + a)) edges.set(a + ':' + b, [a, b]);
      }
    }
    const next = new Map(edges.values());
    if (next.size !== edges.size || !next.size) return;
    const rim = [...next.keys()].slice(0, 1);
    while (rim.length < next.size) {
      const v = next.get(rim[rim.length - 1]!);
      if (v === undefined || rim.includes(v)) return;
      rim.push(v);
    }
    if (next.get(rim[rim.length - 1]!) !== rim[0]) return;
    if (side && rim.some((id) => disks[0]!.rim.includes(id))) return;
    const loop = rim.map((id) => new T.Vector2(project(id).x, project(id).y));
    const hole: T.Vector2[] = [];
    const refs = [...rim];
    const sign = side ? -1 : 1;
    const triangles: number[] = [];
    for (const radius of support ? [r, outer] : [r])
      for (let i = 0; i < N; i++) {
        const a = ((i + phase) * 2 * Math.PI) / N;
        const sample = new T.Vector3(radius * Math.cos(a), radius * Math.sin(a), 0);
        let source: Source | undefined;
        for (const k of faces) {
          const ids = idsAt(k);
          const bary = projectFace(ids).getBarycoord(sample, new T.Vector3());
          if (!bary || Math.min(bary.x, bary.y, bary.z) < -1e-6) continue;
          const depth = ids.reduce((d, id, j) => d + bary.getComponent(j) * project(id).z, 0);
          if ((side && depth > -0.002) || (!side && Math.abs(depth) > 0.004)) return;
          const normal = new T.Vector3();
          for (let j = 0; j < 3; j++) normal.addScaledVector(tmp.fromBufferAttribute(g.getAttribute('normal'), ids[j]!), bary.getComponent(j));
          source = { ids, bary, offset: z.clone().multiplyScalar(sign * 0.04 * r), normal: normal.normalize(), wall: false };
          break;
        }
        if (!source) return;
        if (radius === r) added.push(source);
        if (radius === outer) {
          if (support) {
            source.offset.setScalar(0);
            const inner = base + side * N,
              ring = inner + 4 * N,
              j = (i + 1) % N;
            if (side) triangles.push(inner + i, ring + j, ring + i, inner + i, inner + j, ring + j);
            else triangles.push(inner + i, ring + i, ring + j, inner + i, ring + j, inner + j);
            refs.push(ring + i);
            surround.push(source);
          } else refs.push(base + added.length - 1);
          hole.push(new T.Vector2(sample.x, sample.y));
        }
      }
    const fill = T.ShapeUtils.triangulateShape(loop, [hole]);
    if (fill.length !== refs.length) return;
    for (const [a, b, c] of fill) {
      const va = refs[a!]!,
        vb = refs[b!]!,
        vc = refs[c!]!;
      if (side) triangles.push(va, vc, vb);
      else triangles.push(va, vb, vc);
    }
    disks.push({ rim, faces, triangles });
  }

  const indicesOut: number[] = [];
  // The mouth of the channel shares vertices with the surrounding surface.
  // Two inset rings round the lips and carry inward facing wall normals.
  for (const [side, sign] of [1, -1].entries())
    for (let i = 0; i < N; i++) {
      const a = ((i + phase) * 2 * Math.PI) / N;
      const radial = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
      const ref = added[side * N + i]!;
      added.push({
        ...ref,
        wall: true,
        normal: radial.clone().negate(),
        offset: radial.multiplyScalar(-0.15 * r).addScaledVector(z, -sign * 0.19 * r),
      });
    }
  added.push(...surround);
  // Divide the depth of a narrow channel into shorter quads. Their
  // centers follow both moving lips during facial deformation.
  const rings = [0, 2];
  const layers = Math.ceil(0.00074 / r);
  for (let row = 1; row < layers; row++) {
    rings.push(added.length / N);
    for (let i = 0; i < N; i++) {
      const first = 2 * N + i,
        last = 3 * N + i,
        t = row / layers;
      added.push({ ...added[first]!, between: { first: base + first, last: base + last, t } });
    }
  }
  rings.push(3, 1);
  for (const [s, t] of rings.slice(1).map((v, i) => [rings[i]!, v] as const))
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const a = base + s * N + i,
        b = base + s * N + j,
        c = base + t * N + i,
        d = base + t * N + j;
      indicesOut.push(a, b, c, b, d, c);
    }
  // Compare oriented boundaries to the removed faces, including the wall.
  const unmatched = new Set<string>();
  function edge(a: number, b: number) {
    if (!unmatched.delete(b + ':' + a)) unmatched.add(a + ':' + b);
  }
  const points = added.map(({ ids, bary, offset }) => {
    const p = offset.clone();
    ids.forEach((id, j) => p.addScaledVector(tmp.fromBufferAttribute(position, id), bary.getComponent(j)));
    return p;
  });
  for (const [i, source] of added.entries())
    if (source.between) {
      const { first, last, t } = source.between;
      points[i]!.lerpVectors(points[first - base]!, points[last - base]!, t);
    }
  const vertex = (i: number) => (i < base ? new T.Vector3().fromBufferAttribute(position, i) : points[i - base]!);
  // Earcut can bridge nearly parallel edges with long slivers. Flip
  // shared diagonals inside a convex quad only when both faces stay
  // outward and the worst of the two triangles improves.
  const n = g.getAttribute('normal');
  const norm = (i: number) => (i < base ? new T.Vector3().fromBufferAttribute(n, i) : added[i - base]!.normal.clone());
  const quality = (a: number, b: number, c: number, sign: number) => {
    const A = vertex(a),
      B = vertex(b),
      C = vertex(c);
    const cross = new T.Vector3().subVectors(B, A).cross(tmp.subVectors(C, A));
    if (sign * cross.dot(z) <= 0) return 0;
    const alignment = norm(a).add(norm(b)).add(norm(c)).normalize().dot(cross) / cross.length();
    if (alignment <= 0) return alignment;
    return (Math.sqrt(alignment) * cross.length()) / Math.max(A.distanceToSquared(B), B.distanceToSquared(C), A.distanceToSquared(C));
  };
  for (const [side, { triangles: t }] of disks.entries()) {
    const sign = side ? -1 : 1;
    for (let pass = 0; pass < t.length; pass++) {
      let changed = false;
      outer: for (let i = 0; i < t.length; i += 3)
        for (let j = i + 3; j < t.length; j += 3) {
          for (let k = 0; k < 3; k++) {
            const a = t[i + k]!,
              b = t[i + ((k + 1) % 3)]!,
              c = t[i + ((k + 2) % 3)]!;
            for (let l = 0; l < 3; l++) {
              if (t[j + l] !== b || t[j + ((l + 1) % 3)] !== a) continue;
              const d = t[j + ((l + 2) % 3)]!;
              const before = Math.min(quality(a, b, c, sign), quality(b, a, d, sign));
              const after = Math.min(quality(c, a, d, sign), quality(c, d, b, sign));
              if (after > before + 1e-7) {
                t.splice(i, 3, c, a, d);
                t.splice(j, 3, c, d, b);
                changed = true;
                break outer;
              }
            }
          }
        }
      if (!changed) break;
    }
  }
  const surface = disks.flatMap((d) => d.triangles);
  for (const list of [surface, indicesOut])
    for (let k = 0; k < list.length; k += 3) {
      const a = list[k]!,
        b = list[k + 1]!,
        c = list[k + 2]!;
      if (unmatched.has(a + ':' + b) || unmatched.has(b + ':' + c) || unmatched.has(c + ':' + a)) return;
      edge(a, b);
      edge(b, c);
      edge(c, a);
      const A = vertex(a),
        B = vertex(b),
        C = vertex(c);
      const area = new T.Triangle(A, B, C).getArea();
      const longest = Math.max(A.distanceToSquared(B), B.distanceToSquared(C), C.distanceToSquared(A));
      const expected = norm(a).add(norm(b)).add(norm(c));
      if (new T.Triangle(A, B, C).getNormal(tmp).dot(expected) <= 0) return;
      if (!(area > 1e-12 && longest < 150 * area)) return;
    }
  for (const d of disks) for (let j = 0; j < d.rim.length; j++) edge(d.rim[(j + 1) % d.rim.length]!, d.rim[j]!);
  if (unmatched.size) return;
  return { added, surface, indicesOut, faces: [...groups[0], ...groups[1]] };
}

export function fitPiercings(g: T.BufferGeometry, ev: EvaluatedUniversalHuman, marks: SkinMark[], medium: string) {
  const position = g.getAttribute('position'),
    base = position.count;
  const added: Source[] = [],
    claimed = new Set<number>(),
    extra: number[] = [],
    walls: number[] = [];
  for (const mark of marks) {
    if (mark.anchor?.part !== 'head' || (mark.kind !== 'piercing' && mark.kind !== 'puncture')) continue;
    const center = new T.Vector3(...mark.point);
    const lobe = center.x > 0 ? ev.oralLandmarks.earLobeL : ev.oralLandmarks.earLobeR;
    if (center.distanceTo(lobe) > 0.021 * ev.headSize) continue;
    const phase = healing(mark, surfaceResponse(medium, mark.repair));
    // Mark size includes the surrounding bevel and tint. The inner
    // diameter is 44 percent of the painted footprint at full opening.
    const r = 0.00022 * mark.size * phase.opening;
    if (r < 0.0001) continue;
    const normal = new T.Vector3(...mark.normal);
    // The outer lobe normal points across the head. Bias the channel
    // toward the rear of the fold so its exit lies on the exposed back.
    let cut: ReturnType<typeof plan>;
    for (const bias of [0.62, 0.59, 0.65, 0.56, 0.68]) {
      const z = normal
        .clone()
        .lerp(new T.Vector3(0, 0, 1), bias)
        .normalize();
      // A radial spoke can line up with the outer boundary as the
      // channel contracts. Try staggering the loops before moving the exit.
      for (const phase of [0, 0.25, 0.5, 0.75]) {
        cut = plan(g, center, z, r, claimed, base + added.length, phase);
        if (cut) break;
      }
      if (cut) break;
    }
    if (!cut) continue;
    added.push(...cut.added);
    extra.push(...cut.surface);
    walls.push(...cut.indicesOut);
    cut.faces.forEach((k) => claimed.add(k));
  }
  if (!added.length) return;
  const original = g.index!.array,
    first = g.groups[0]!.count,
    tri: number[] = [];
  for (let k = 0; k < first; k += 3) if (!claimed.has(k)) tri.push(original[k]!, original[k + 1]!, original[k + 2]!);
  tri.push(...extra);
  const split = tri.length;
  tri.push(...walls);
  const lining = tri.length;
  for (let k = first; k < original.length; k++) tri.push(original[k]!);
  for (const [name, attr] of Object.entries(g.attributes)) {
    const size = attr.itemSize;
    const raw = attr.array;
    const array = new (raw.constructor as { new (n: number): typeof raw })((base + added.length) * size);
    array.set(raw);
    for (const [k, source] of added.entries()) {
      const { ids, bary, wall } = source;
      for (let j = 0; j < size; j++) {
        if (source.between && name !== 'skinIndex' && name !== 'skinWeight') {
          const { first, last, t } = source.between;
          array[(base + k) * size + j] = T.MathUtils.lerp(array[first * size + j]!, array[last * size + j]!, t);
          continue;
        }
        const interp = ids.reduce((d, id, l) => d + bary.getComponent(l) * raw[id * size + j]!, 0);
        array[(base + k) * size + j] =
          name === 'skinIndex' || name === 'skinWeight'
            ? raw[ids[0]! * size + j]!
            : name === 'aOutlineMask'
              ? 0
              : name === 'color' && wall
                ? interp * 0.32
                : interp;
      }
    }
    g.setAttribute(name, new T.BufferAttribute(array, size, attr.normalized));
  }
  // Suppress the inverted hull only on the new cut edge and its boundary.
  for (const k of claimed) for (let j = 0; j < 3; j++) g.getAttribute('aOutlineMask').setX(original[k + j]!, 0);
  g.setIndex(tri);
  g.clearGroups();
  g.addGroup(0, split, 0);
  g.addGroup(split, walls.length, 2);
  g.addGroup(lining, tri.length - lining, 1);
  const p = g.getAttribute('position') as T.BufferAttribute,
    n = g.getAttribute('normal') as T.BufferAttribute,
    tmp = new T.Vector3(),
    pt = new T.Vector3();
  // Face expression and throat updates mark these buffers dirty. A
  // stationary head needs no extra vertex transfer on subsequent ticks.
  let lastP = -1,
    lastN = -1;
  const sync = () => {
    if (lastP === p.version && lastN === n.version) return;
    for (const [k, { ids, bary, offset, normal, between }] of added.entries()) {
      if (between) {
        pt.fromBufferAttribute(p, between.first).lerp(tmp.fromBufferAttribute(p, between.last), between.t);
        p.setXYZ(base + k, pt.x, pt.y, pt.z);
        n.setXYZ(base + k, normal.x, normal.y, normal.z);
        continue;
      }
      pt.copy(offset);
      for (let j = 0; j < 3; j++) pt.addScaledVector(tmp.fromBufferAttribute(p, ids[j]!), bary.getComponent(j));
      p.setXYZ(base + k, pt.x, pt.y, pt.z);
      n.setXYZ(base + k, normal.x, normal.y, normal.z);
    }
    p.needsUpdate = true;
    n.needsUpdate = true;
    lastP = p.version;
    lastN = n.version;
  };
  sync();
  return sync;
}
