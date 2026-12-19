import * as THREE from 'three';
import { registerPlate } from './skin-pick';
import type { EvaluatedUniversalHuman } from './universal-human-data';

type Segment = 'upper' | 'lower' | 'distal';
type Mount = (mesh: THREE.SkinnedMesh, parent: THREE.Object3D) => void;
type Corner = { s: number; v: number; other: number; mix: number };
type Panel = ReturnType<typeof panel>;
function panel(name: string, segment: Segment, material: THREE.Material) {
  return {
    name,
    segment,
    material,
    vertices: [] as number[],
    normals: [] as number[],
    boneIds: [] as number[],
    weights: [] as number[],
    indices: [] as number[],
    sources: [] as number[],
    faces: [] as number[],
    lookup: new Map<string, number>(),
  };
}

// One scalar coordinate runs down a limb. Split the evaluated body triangles at
// shared boundaries so collars and illuminated inlays are flush with the shell.
// The fractional source edge is also the attachment address for painted details.
export function fitLimb(
  ev: EvaluatedUniversalHuman,
  skin: THREE.BufferGeometry,
  skeleton: THREE.Skeleton,
  side: 'l' | 'r',
  arm: boolean,
  primary: THREE.Material | undefined,
  distal: THREE.Material,
  light: THREE.Material,
  mount: Mount,
  followers: PlateFollower[],
) {
  const { torsoTris: tri, torsoSrc: src, meta } = ev.asset;
  const ids = skin.getAttribute('skinIndex'),
    weights = skin.getAttribute('skinWeight');
  const names = meta.boneNames;
  const id = (n: string) => names.indexOf(side + n);
  const first = id(arm ? 'UpperArm' : 'Thigh'),
    second = id(arm ? 'Forearm' : 'Shin'),
    last = id(arm ? 'Hand' : 'Foot');
  const joint = (i: number) => new THREE.Vector3().fromArray(ev.joints, 3 * i);
  const start = joint(first),
    center = joint(second),
    end = joint(last);
  const parents = { upper: first, lower: second, distal: last };
  const lines = {
    upper: new THREE.Line3(start, center),
    lower: new THREE.Line3(center, end),
    distal: new THREE.Line3(end, joint(id(arm ? 'Middle1' : 'Toe'))),
  };
  const member = new Uint8Array(names.length);
  member[first] = 1;
  member[second] = 2;
  const fingers = arm ? /^(Hand|Thumb|Index|Middle|Ring|Pinky)/ : /^(Foot|Toe)/;
  names.forEach((n, i) => {
    if (n.startsWith(side) && fingers.test(n.slice(1))) member[i] = 3;
  });
  const coord = new Float64Array(src.length);
  const position = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    tmp = new THREE.Vector3();
  for (let i = 0; i < src.length; i++) {
    let upper = 0,
      lower = 0,
      tip = 0;
    for (let j = 0; j < 4; j++) {
      const group = member[ids.getComponent(i, j)];
      const w = weights.getComponent(i, j);
      if (group === 1) upper += w;
      if (group === 2) lower += w;
      if (group === 3) tip += w;
    }
    if (!upper && !lower && !tip) continue;
    position.fromArray(ev.bodyPos, src[i]! * 3);
    const u = lines.upper.closestPointToPointParameter(position, false);
    const l = lines.lower.closestPointToPointParameter(position, false);
    if (tip > 0.5) {
      // Keep each phalanx on the distal finish even when the hand curls.
      coord[i] = 2 + Math.max(l - 1, (tip - 0.5) * 0.24);
    } else if (lower > 0 || tip > 0 || upper > 0.95) {
      const blend = THREE.MathUtils.smoothstep(lower + tip, 0, 1);
      coord[i] = THREE.MathUtils.lerp(u, 1 + l, blend);
    } else coord[i] = Math.min(u, 0.45 * upper);
  }
  const prefix = 'bionic_' + side + '_';
  const socket = arm ? 'shoulder' : 'hip',
    hinge = arm ? 'elbow' : 'knee';
  const plates: Panel[] = [];
  const make = (label: string, segment: Segment, material: THREE.Material) => {
    const p = panel(prefix + label, segment, material);
    plates.push(p);
    return p;
  };
  const strips: { lo: number; hi: number; start: number; end: number; p: Panel }[] = [];
  let cursor = primary ? 0.14 : 2,
    depth = 0;
  function until(hi: number, mm: number, p: Panel) {
    strips.push({ lo: cursor, hi, start: depth, end: mm / 1000, p });
    cursor = hi;
    depth = mm / 1000;
  }
  if (primary) {
    const collar = make(socket + '_collar', 'upper', primary),
      glow = make(socket + '_glow', 'upper', light);
    const fore = make(arm ? 'forearm' : 'shin', 'lower', primary),
      base = make(arm ? 'upper_arm' : 'thigh', 'upper', primary);
    const flex = make(hinge + '_joint', 'lower', primary),
      cuff = make(hinge + '_cuff', 'lower', light);
    const rim = make(arm ? 'wrist_cuff' : 'ankle_cuff', 'lower', primary);
    until(0.171, 1.6, collar);
    until(0.191, 1.6, glow);
    until(0.21, 0.8, collar);
    until(0.88, 0.8, base);
    until(0.91, 1.5, base);
    until(0.934, 0.8, flex);
    until(1.084, 0.8, flex);
    until(1.106, 1.6, cuff);
    until(1.128, 0.8, fore);
    until(1.868, 0.8, fore);
    until(1.89, 1.7, rim);
    until(1.92, 0.8, rim);
    until(2, 0.8, fore);
  }
  const hand = make(arm ? 'hand_chassis' : 'foot_chassis', 'distal', distal);
  const trim = make(arm ? 'hand_knuckle' : 'ankle_ring', 'distal', light);
  until(2.031, 0.8, hand);
  until(2.05, 1.1, trim);
  until(2.08, 0.28, hand);
  until(10, 0.28, hand);

  // A near miss against a source vertex otherwise creates an arbitrarily
  // short edge. Snap the split to that vertex on every incident face.
  for (let i = 0; i < coord.length; i++) {
    for (const { lo } of strips)
      if (Math.abs(coord[i]! - lo) < 0.0065) {
        coord[i] = lo;
        break;
      }
  }
  // Near the joints the coordinate changes steeply across short edges, so a split can land a fraction of a
  // millimetre from a vertex whose coordinate is still far from the level. Snap by distance as well.
  const NEAR = 0.003;
  const pa = new THREE.Vector3(),
    pb = new THREE.Vector3();
  for (let j = 0; j < tri.length; j++) {
    const v = tri[j]!,
      next = tri[j - (j % 3) + ((j + 1) % 3)]!;
    const s = coord[v]!,
      e = coord[next]!;
    if (s === e) continue;
    for (const { lo } of strips) {
      if (lo <= Math.min(s, e) || lo >= Math.max(s, e)) continue;
      const len = pa.fromArray(ev.bodyPos, src[v]! * 3).distanceTo(pb.fromArray(ev.bodyPos, src[next]! * 3));
      const t = (lo - s) / (e - s);
      if (t * len < NEAR) coord[v] = lo;
      else if ((1 - t) * len < NEAR) coord[next] = lo;
    }
  }

  function vertex(p: Panel, c: Corner, rise: number) {
    const { v, other, mix } = c;
    const key = other === v ? String(v) : v + ':' + other + ':' + c.s;
    const known = p.lookup.get(key);
    if (known !== undefined) return known;
    const index = p.vertices.length / 3;
    p.lookup.set(key, index);
    p.sources.push(v, other, mix);
    const a = src[v]! * 3,
      b = src[other]! * 3;
    normal.fromArray(ev.bodyNormals, a).lerp(tmp.fromArray(ev.bodyNormals, b), mix).normalize();
    position.fromArray(ev.bodyPos, a).lerp(tmp.fromArray(ev.bodyPos, b), mix).addScaledVector(normal, rise);
    p.vertices.push(position.x, position.y, position.z);
    p.normals.push(normal.x, normal.y, normal.z);
    if (v === other) {
      for (let j = 0; j < 4; j++) {
        p.boneIds.push(ids.getComponent(v, j));
        p.weights.push(weights.getComponent(v, j));
      }
    } else {
      const blend = new Map<number, number>();
      for (const [i, w] of [
        [v, 1 - mix],
        [other, mix],
      ] as const)
        for (let k = 0; k < 4; k++) {
          const bone = ids.getComponent(i, k);
          blend.set(bone, (blend.get(bone) ?? 0) + w * weights.getComponent(i, k));
        }
      const ranked = [...blend.entries()].sort((l, r) => r[1] - l[1] || l[0] - r[0]).slice(0, 4);
      const sum = ranked.reduce((s, x) => s + x[1], 0);
      for (let j = 0; j < 4; j++) {
        p.boneIds.push(ranked[j]?.[0] ?? 0);
        p.weights.push((ranked[j]?.[1] ?? 0) / sum);
      }
    }
    return index;
  }
  const min = primary ? 0.14 : 2;
  for (let j = 0; j < tri.length; j += 3) {
    const a = coord[tri[j]!]!,
      b = coord[tri[j + 1]!]!,
      c = coord[tri[j + 2]!]!;
    const high = Math.max(a, b, c),
      low = Math.min(a, b, c);
    if (high < min) continue;
    for (const { lo, hi, start, end, p } of strips) {
      if (high < lo || low >= hi || (high === lo && low < lo)) continue;
      const corners: Corner[] = [];
      for (let k = 0; k < 3; k++) {
        const v = tri[j + k]!,
          next = tri[j + ((k + 1) % 3)]!,
          s = coord[v]!,
          e = coord[next]!;
        if (s >= lo && s <= hi) corners.push({ s, v, other: v, mix: 0 });
        for (const level of e > s ? [lo, hi] : [hi, lo]) {
          if (level <= Math.min(s, e) || level >= Math.max(s, e)) continue;
          const l = Math.min(v, next),
            r = Math.max(v, next);
          corners.push({ s: level, v: l, other: r, mix: (level - coord[l]!) / (coord[r]! - coord[l]!) });
        }
      }
      const vs = corners.map((c) => vertex(p, c, THREE.MathUtils.lerp(start, end, (c.s - lo) / (hi - lo))));
      // Pick the diagonal with the best minimum triangle quality.
      if (vs.length > 3) {
        const points = vs.map((i) => new THREE.Vector3().fromArray(p.vertices, 3 * i));
        let offset = 0,
          best = -1;
        const count = points.length;
        for (let x = 0; x < count; x++) {
          let quality = Infinity;
          const a = points[x]!;
          for (let k = 2; k < count; k++) {
            const b = points[(x + k - 1) % count]!,
              c = points[(x + k) % count]!;
            const longest = Math.max(a.distanceToSquared(b), a.distanceToSquared(c), b.distanceToSquared(c));
            quality = Math.min(quality, position.subVectors(b, a).cross(tmp.subVectors(c, a)).lengthSq() / (longest * longest));
          }
          if (quality > best) {
            best = quality;
            offset = x;
          }
        }
        vs.push(...vs.splice(0, offset));
      }
      for (let k = 2; k < vs.length; k++) {
        p.indices.push(vs[0]!, vs[k - 1]!, vs[k]!);
        p.faces.push(j / 3);
      }
    }
  }
  for (const p of plates) {
    if (!p.indices.length) continue;
    const line = lines[p.segment];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p.vertices, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(p.normals, 3));
    geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(p.boneIds, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(p.weights, 4));
    geo.setIndex(p.indices);
    Object.assign(geo, { parameters: { height: line.distance() } });
    const mesh = new THREE.SkinnedMesh(geo, p.material);
    mesh.name = p.name;
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), line.delta(tmp).normalize());
    mesh.position.copy(line.delta(tmp)).multiplyScalar(0.5);
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new THREE.Matrix4());
    const source = Float32Array.from(p.sources);
    registerPlate(mesh, tri, Uint16Array.from(p.faces), source);
    const rest = geo.getAttribute('position').clone();
    geo.setAttribute('plateRest', rest);
    if (p.segment !== 'distal')
      followers.push({ rest: rest.array as Float32Array, position: geo.getAttribute('position') as THREE.BufferAttribute, source });
    mount(mesh, skeleton.bones[parents[p.segment]]!);
  }
}

export type PlateFollower = { rest: Float32Array; position: THREE.BufferAttribute; source: Float32Array };
// Transport CPU contour adjustments and relative GPU pose correctives
// from the current torso. Never integrate from the previous frame.
export function followSkin(body: THREE.SkinnedMesh, ev: EvaluatedUniversalHuman, followers: PlateFollower[]) {
  if (!followers.length) return;
  const src = ev.asset.torsoSrc;
  const delta = new Float32Array(src.length * 3);
  return () => {
    const pos = body.geometry.getAttribute('position').array;
    for (let i = 0; i < src.length; i++) {
      const j = 3 * src[i]!,
        k = 3 * i;
      for (let l = 0; l < 3; l++) delta[k + l] = pos[k + l]! - ev.bodyPos[j + l]!;
    }
    const shapes = body.geometry.morphAttributes.position;
    if (shapes)
      for (let i = 0; i < shapes.length; i++) {
        const w = body.morphTargetInfluences?.[i];
        if (!w) continue;
        const offsets = shapes[i]!.array;
        for (let j = 0; j < delta.length; j++) delta[j] = delta[j]! + w * offsets[j]!;
      }
    for (const { position, rest, source } of followers) {
      const out = position.array;
      let changed = false;
      for (let i = 0; i < source.length; i += 3) {
        const a = source[i]! * 3,
          b = source[i + 1]! * 3,
          t = source[i + 2]!;
        for (let j = 0; j < 3; j++) {
          const value = Math.fround(rest[i + j]! + delta[a + j]! * (1 - t) + delta[b + j]! * t);
          if (out[i + j] !== value) {
            out[i + j] = value;
            changed = true;
          }
        }
      }
      if (changed) position.needsUpdate = true;
    }
  };
}
