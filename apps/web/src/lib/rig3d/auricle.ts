import * as THREE from 'three';
import { hidesHumanEarsForHead, type RigPalette } from '@lifesim/bundled';
import type { DecodedHumanAsset, EvaluatedUniversalHuman } from './universal-human-data';

// Tip relative to lobe, vertical offset, half height and posterior sweep in mm.
const shapes: Partial<Record<string, [number, number, number, number]>> = {
  elf: [102, 73, 22, 44],
  sylph: [89, 85, 20, 41],
  orc: [64, 52, 20, 32],
  satyr: [88, 12, 21, 39],
  goblin: [123, 44, 26, 41],
  gnome: [66, 85, 19, 30],
  vampire: [41, 60, 15, 30],
  ghoul: [49, 33, 15, 31],
  dwarf: [30, 32, 15, 25],
  giant: [30, 32, 15, 25],
  pixie: [66, 68, 19, 34],
  dryad: [66, 68, 20, 37],
  'moth-fae': [66, 68, 20, 34],
  bovine: [82, 62, 21, 40],
  kobold: [75, 92, 17, 35],
  demon: [50, 92, 17, 31],
  succubus: [50, 92, 17, 31],
  incubus: [50, 92, 17, 31],
};
// Render indices on the universal head bake. The rim is an ordered,
// closed walk around the upper helix and excludes the free lobe.
const sides = [
  {
    sign: 1,
    rim: [4282, 4256, 4280, 4281, 4248, 4216, 4215, 4277, 4286, 4292, 4293, 4309, 4305, 4306, 4310, 4311],
    inside: [4275, 4276, 4270, 4271, 4278, 4279],
  },
  {
    sign: -1,
    rim: [2085, 2059, 2083, 2082, 2051, 2017, 2018, 2079, 2089, 2095, 2096, 2112, 2109, 2108, 2113, 2114],
    inside: [2078, 2080, 2074, 2073, 2081, 2084],
  },
];
const N = 16,
  steps = 22;
const count = N * (steps - 1) + 1;
const extra = 2 * (count - 6);
const index = (start: number, s: number, j: number) => (j < 6 ? sides[s]!.inside[j]! : start + s * (count - 6) + j - 6);
const boundary = new Set(sides.flatMap((s) => s.rim));
const adjacent = new WeakMap<DecodedHumanAsset, Map<number, Set<number>>>();
const cache = new WeakMap<DecodedHumanAsset, DecodedHumanAsset>();
function topology(a: DecodedHumanAsset) {
  const found = cache.get(a);
  if (found) return found;
  const src = Uint16Array.from([...a.headSrc, ...new Uint16Array(extra)]);
  const uv = Float32Array.from([...a.headUv, ...new Float32Array(2 * extra)]);
  const si = new Uint8Array(a.bodySkinIdx.length + 4 * extra),
    sw = new Uint8Array(si.length);
  si.set(a.bodySkinIdx);
  sw.set(a.bodySkinW);
  const raw = new Int16Array(a.bodyPos.length + 3 * extra);
  raw.set(a.bodyPos);
  const head = Array.from(a.headTris),
    all = Array.from(a.allTris);
  const slots = (tri: number[], ids: Set<number>) => {
    const rows: number[] = [];
    for (let j = 0; j < tri.length; j += 3) if (ids.has(tri[j]!) || ids.has(tri[j + 1]!) || ids.has(tri[j + 2]!)) rows.push(j);
    if (rows.length !== 26) throw Error('Unexpected outer ear topology');
    return rows;
  };
  for (const [s, { sign, rim, inside }] of sides.entries()) {
    const headSlots = slots(head, new Set(inside)),
      bodySlots = slots(all, new Set(inside.map((i) => src[i]!)));
    const at = (j: number) => index(a.headSrc.length, s, j);
    const tri = (x: number, y: number, z: number) => {
      const j = bodySlots.shift() ?? all.length;
      if (sign < 0) [x, y] = [y, x];
      // A saved mark uses the original face number and two barycentric
      // weights. Reuse its slot and corner order on the same root edge.
      let i = head.length;
      if (headSlots.length) {
        const corners = [x, y, z];
        const shared = corners.filter((v) => rim.includes(v));
        const slot = headSlots.findIndex((offset) => {
          const old = head.slice(offset, offset + 3).filter((v) => rim.includes(v));
          return old.length === shared.length && old.every((v) => shared.includes(v));
        });
        if (slot !== -1) {
          i = headSlots.splice(slot, 1)[0]!;
          const first = shared[0]!;
          const shift = (3 + corners.indexOf(first) - head.slice(i, i + 3).indexOf(first)) % 3;
          x = corners[shift]!;
          y = corners[(shift + 1) % 3]!;
          z = corners[(shift + 2) % 3]!;
        }
      }
      head[i] = x;
      head[i + 1] = y;
      head[i + 2] = z;
      all[j] = src[x]!;
      all[j + 1] = src[y]!;
      all[j + 2] = src[z]!;
    };
    for (let j = 0; j < count; j++) {
      const id = at(j),
        parent = rim[j % N]!;
      if (id >= a.headSrc.length) src[id] = a.bodyPos.length / 3 + id - a.headSrc.length;
      const sv = src[id]!;
      raw.set(a.bodyPos.subarray(3 * src[parent]!, 3 * src[parent]! + 3), sv * 3);
      si.fill(0, sv * 4, sv * 4 + 4);
      sw.fill(0, sv * 4, sv * 4 + 4);
      si[sv * 4] = 4;
      sw[sv * 4] = 255;
      for (let c = 0; c < 2; c++)
        uv[id * 2 + c] = THREE.MathUtils.lerp(a.headUv[parent * 2 + c]!, c === 0 ? (sign > 0 ? 0.815 : 0.185) : 0.81, (0.9 * (1 + j / N)) / steps);
    }
    let prev = rim;
    for (let k = 0; k < steps - 1; k++) {
      const next = rim.map((_, i) => at(k * N + i));
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if ((i >= 8 && i < 15) || i === 0) {
          tri(prev[i]!, prev[j]!, next[j]!);
          tri(prev[i]!, next[j]!, next[i]!);
        } else {
          tri(prev[i]!, prev[j]!, next[i]!);
          tri(next[i]!, prev[j]!, next[j]!);
        }
      }
      prev = next;
    }
    for (let i = 0; i < N; i++) tri(prev[i]!, prev[(i + 1) % N]!, at(count - 1));
    if (headSlots.length) throw Error('Unmapped ear faces');
  }
  const asset = {
    ...a,
    headSrc: src,
    headUv: uv,
    headTris: new Uint16Array(head),
    allTris: new Uint16Array(all),
    bodySkinIdx: si,
    bodySkinW: sw,
    bodyPos: raw,
  };
  const links = new Map<number, Set<number>>();
  for (let k = 0; k < head.length; k += 3) {
    for (let c = 0; c < 3; c++) {
      const id = head[k + c]!;
      if (!boundary.has(id)) continue;
      if (!links.has(id)) links.set(id, new Set());
      links
        .get(id)!
        .add(head[k + ((c + 1) % 3)]!)
        .add(head[k + ((c + 2) % 3)]!);
    }
  }
  adjacent.set(asset, links);
  necks.set(asset, collect(asset, a.headSrc.length));
  cache.set(a, asset);
  return asset;
}

/**
 * Smoothly tucks the protruding human outer ears flush onto the scalp for animal-eared
 * and muzzled heads, preserving vertex count, triangle topology, UVs, skin weights, and
 * `oralLandmarks.earLobeL/R` so earrings, saved marks, and ear-pivot raycasts stay intact.
 */
function tuckHumanEars(a: DecodedHumanAsset, p: Float32Array, landmarks: EvaluatedUniversalHuman['oralLandmarks']) {
  const { headTris, headSrc } = a;
  const links = new Map<number, number[]>();
  const link = (u: number, v: number) => {
    const l = links.get(u);
    if (l) l.push(v);
    else links.set(u, [v]);
  };
  for (let k = 0; k + 2 < headTris.length; k += 3) {
    const t = [headTris[k]!, headTris[k + 1]!, headTris[k + 2]!];
    for (let j = 0; j < 3; j++) {
      link(t[j]!, t[(j + 1) % 3]!);
      link(t[(j + 1) % 3]!, t[j]!);
    }
  }
  const lobes = [landmarks.earLobeL, landmarks.earLobeR];
  const out = new Float32Array(p);
  const tucked: number[] = [];
  const pt = new THREE.Vector3();
  const q = new THREE.Vector3();
  const readHead = (hid: number, target: THREE.Vector3) => target.fromArray(p, 3 * headSrc[hid]!);
  for (const [s, { sign, rim, inside }] of sides.entries()) {
    const lo = lobes[s]!.clone();
    const hi = lobes[s]!.clone();
    for (const id of [...rim, ...inside]) {
      readHead(id, pt);
      lo.min(pt);
      hi.max(pt);
    }
    const size = lo.distanceTo(hi);
    if (!(size > 1e-4)) continue;
    const margin = size * 0.1;
    const maxEdge = size * 0.082;
    const medialLimit = (sign > 0 ? lo.x : -hi.x) - size * 0.33;
    const inBox = (hid: number) => {
      readHead(hid, pt);
      return sign * pt.x >= medialLimit && pt.y >= lo.y - margin && pt.y <= hi.y + margin && pt.z >= lo.z - margin && pt.z <= hi.z + margin;
    };
    const seen = new Set<number>(inside);
    const stack = [...inside];
    while (stack.length) {
      const u = stack.pop()!;
      readHead(u, q);
      for (const v of links.get(u) ?? []) {
        if (seen.has(v) || !inBox(v) || pt.distanceTo(q) >= maxEdge) continue;
        seen.add(v);
        stack.push(v);
      }
    }
    tucked.push(...seen);
    // Collect scalp anchor points just outside the tucked ear region.
    const anchors: Array<{ x: number; y: number; z: number }> = [];
    for (const u of seen) {
      for (const v of links.get(u) ?? []) {
        if (seen.has(v)) continue;
        readHead(v, pt);
        anchors.push({ x: sign * pt.x, y: pt.y, z: pt.z });
      }
    }
    if (!anchors.length) continue;
    // Tuck each ear vertex smoothly onto the local weighted scalp plane (inward along X only).
    const eps = (size * 0.25) ** 2 + 1e-8;
    const movedSrc = new Set<number>();
    for (const u of seen) {
      const srcIdx = headSrc[u]!;
      if (movedSrc.has(srcIdx)) continue;
      movedSrc.add(srcIdx);
      const oy = p[srcIdx * 3 + 1]!;
      const oz = p[srcIdx * 3 + 2]!;
      let wSum = 0;
      let xSum = 0;
      for (const anc of anchors) {
        const dy = oy - anc.y;
        const dz = oz - anc.z;
        const w = 1 / (dy * dy + dz * dz + eps);
        wSum += w;
        xSum += anc.x * w;
      }
      const scalpX = xSum / wSum;
      const curX = sign * p[srcIdx * 3]!;
      if (curX > scalpX) {
        out[srcIdx * 3] = sign * (scalpX + (curX - scalpX) * 0.08);
      }
    }
  }
  return { bodyPos: out, tuckedEars: tucked };
}

export function growEars(a: DecodedHumanAsset, p: Float32Array, head: string, landmarks: EvaluatedUniversalHuman['oralLandmarks'], scale: number) {
  const shape = shapes[head];
  if (!shape) {
    if (hidesHumanEarsForHead(head)) return { asset: a, ...tuckHumanEars(a, p, landmarks) };
    return { asset: a, bodyPos: p };
  }
  const [span, lift, height, sweep] = shape;
  const round = head === 'giant' || head === 'dwarf' || head === 'bovine';
  const asset = topology(a);
  const bodyPos = new Float32Array(p.length + 3 * extra);
  bodyPos.set(p);
  const unit = scale * 0.001;
  for (const [s, { sign, rim }] of sides.entries()) {
    const origin = sign > 0 ? landmarks.earLobeL : landmarks.earLobeR;
    const pt = new THREE.Vector3();
    const bow = Math.min(6, (sweep - 15) * 0.24);
    const tangent = new THREE.Vector3(span - 12, 1.85 * (lift - 38), 15 - sweep + bow * Math.PI).normalize();
    const axisY = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const axisZ = new THREE.Vector3().crossVectors(tangent, axisY);
    for (let j = 0; j < count; j++) {
      const id = index(a.headSrc.length, s, j),
        i = j % N,
        t = (1 + Math.floor(j / N)) / steps;
      const theta = ((i - 0.46) * Math.PI * 2) / N;
      const y = -Math.cos(theta),
        z = -Math.sin(theta);
      const root = pt
        .fromArray(p, 3 * a.headSrc[rim[i]!]!)
        .sub(origin)
        .divideScalar(unit);
      const f = 1 - (1 - t) ** 1.24;
      const w = 1 - (1 - t) ** 3;
      const r = round ? Math.sqrt(1 - f * f) : Math.pow(1 - f, 0.66) * (1 + 0.38 * f);
      const fold = Math.max(0, z) ** 4;
      const cup =
        8 * z +
        3 * y * y * (1 - t) -
        8 * fold * (1 - t) +
        2.6 * Math.max(0, z) * Math.exp(-(((y - 0.43 + 0.19 * t) / 0.22) ** 2)) * Math.sin(Math.PI * t);
      const x = 12 + (span - 12) * f;
      const yy = 38 + (lift - 38) * f * (0.15 + 0.85 * f);
      const zz = -15 - (sweep - 15) * f - bow * Math.sin(f * Math.PI);
      const dx = (root.x * sign - 12) * (1 - w) + (z * 0.28 - (y * (lift - 38)) / span) * r * w * 10;
      const dy = (root.y - 38) * (1 - w) + height * y * r * w;
      const dz = (root.z + 15) * (1 - w) + r * w * (cup + y * 6 * (1 - t));
      const bend = THREE.MathUtils.smoothstep(f, 0.3, 0.91);
      const yOff = height * y * r,
        zOff = r * cup;
      pt.set(x, yy, zz)
        .addScaledVector(axisY, bend * yOff)
        .addScaledVector(axisZ, bend * zOff);
      pt.x = sign * (pt.x + (1 - bend) * dx);
      pt.y += (1 - bend) * dy;
      pt.z += (1 - bend) * dz;
      pt.multiplyScalar(unit)
        .add(origin)
        .toArray(bodyPos, 3 * asset.headSrc[id]!);
    }
    const ids = [...rim, ...Array.from({ length: count }, (_, j) => index(a.headSrc.length, s, j))].map((i) => asset.headSrc[i]! * 3);
    const points = ids.map((id) => new THREE.Vector3().fromArray(bodyPos, id));
    const prev = points.map((v) => v.clone());
    const iters = 12;
    for (let pass = 0; pass < iters; pass++) {
      for (let j = N; j < steps * N; j++) {
        const i = j % N,
          k = Math.floor(j / N);
        const l = i ? j - 1 : j + N - 1,
          h = i === N - 1 ? j - N + 1 : j + 1;
        const up = k === steps - 1 ? N * steps : j + N;
        const weight = k < 6 ? 0.54 : 0.21;
        points[j]!.copy(prev[j]!)
          .multiplyScalar(1 - weight)
          .addScaledVector(prev[j - N]!, weight * 0.32)
          .addScaledVector(prev[up]!, weight * 0.32)
          .addScaledVector(prev[l]!, weight * 0.18)
          .addScaledVector(prev[h]!, weight * 0.18);
      }
      for (let i = N; i < points.length; i++) prev[i]!.copy(points[i]!);
    }
    for (let j = N; j < ids.length; j++) points[j]!.toArray(bodyPos, ids[j]!);
  }
  // Fit both sides from the same snapshot to avoid order-dependent bias.
  const mean = new THREE.Vector3(),
    q = new THREE.Vector3();
  const fitted = new Map<number, THREE.Vector3>();
  for (let pass = 0; pass < 3; pass++) {
    for (const [id, links] of adjacent.get(asset)!) {
      mean.setScalar(0);
      for (const k of links) mean.add(q.fromArray(bodyPos, asset.headSrc[k]! * 3));
      const i = asset.headSrc[id]! * 3;
      const target = fitted.get(i) ?? new THREE.Vector3();
      fitted.set(i, target.fromArray(bodyPos, i).lerp(mean.divideScalar(links.size), 0.27));
    }
    for (const [i, v] of fitted) v.toArray(bodyPos, i);
  }
  relax(asset, bodyPos);
  return { asset, bodyPos, cranium: p };
}

export function pigmentEars(g: THREE.BufferGeometry, head: string, pal: RigPalette, flat = false) {
  if (!shapes[head]) return;
  const n = g.getAttribute('position').count;
  g.userData.earStart = n - extra;
  const tint = g.getAttribute('regionTint') ?? new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(1), 4);
  const skin = new THREE.Color(pal.skin || '#efc0a1');
  const shade = new THREE.Color(pal.skinShade || '#c99375');
  const hair = new THREE.Color(pal.hair || '#3a2a30');
  const dry = head === 'dryad',
    fur = head === 'bovine',
    satyr = head === 'satyr';
  const outer = dry ? new THREE.Color('#407353') : satyr ? new THREE.Color('#754836').lerp(hair, 0.31) : fur ? hair : skin;
  const inner = dry ? new THREE.Color('#bdd86c') : satyr ? shade : new THREE.Color('#d88c99').lerp(skin, 0.28).lerp(shade, 0.38).multiplyScalar(0.61);
  // Drawn flat (a painted anime face): the inner bowl is one tone with a hard edge, no ridge or crease shading. Its
  // tone sits between the skin and the full inner pigment, so the bowl reads as a drawn shape, not a dark hole.
  const flatInner = flat && !dry && !satyr && !fur ? skin.clone().lerp(inner, 0.45) : inner;
  const c = new THREE.Color();
  for (const [s] of sides.entries())
    for (let j = 0; j < count; j++) {
      const t = Math.min(1, (1 + Math.floor(j / N)) / steps);
      const z = -Math.sin((((j % N) - 0.46) * Math.PI * 2) / N);
      // Pigment rolls from the inner bowl into a raised outer rim.
      const turn = (((j % N) - 0.46) * Math.PI * 2) / N;
      const y = -Math.cos(turn);
      const ridge = Math.exp(-(((y - 0.43 + 0.19 * t) / 0.19) ** 2));
      const bowl = THREE.MathUtils.smoothstep(z, 0.13, 0.81) * Math.sin(Math.PI * t) ** 0.55;
      const id = index(n - extra, s, j);
      if (flat) {
        // The bowl's middle (away from the root and the tip) is the inner tone; the root ring blends into the head.
        const inside = bowl * (1 - 0.62 * ridge) > 0.3 && t > 0.14 ? 1 : 0;
        c.copy(outer).lerp(flatInner, inside);
        const strength = dry || satyr || fur ? THREE.MathUtils.smoothstep(t, 0, 0.21) : inside * THREE.MathUtils.smoothstep(t, 0, 0.21);
        tint.setXYZW(id, c.r, c.g, c.b, 1 - strength);
        continue;
      }
      c.copy(outer).lerp(inner, bowl * (1 - 0.62 * ridge));
      const crease = Math.exp(-(((y - 0.72 + 0.2 * t) / 0.16) ** 2));
      c.multiplyScalar(1 + bowl * (0.13 * ridge - 0.36 * crease - 0.16));
      const strength = THREE.MathUtils.smoothstep(t, 0, 0.21) * (dry || satyr || fur ? 1 : Math.sqrt(bowl));
      tint.setXYZW(id, c.r, c.g, c.b, 1 - strength);
    }
  g.setAttribute('regionTint', tint);
}
// Constrain the first rows after fitting. At an acute turn, a corner
// can otherwise end up on the wrong side of its smooth normal.
function relax(asset: DecodedHumanAsset, body: Float32Array) {
  const patch = necks.get(asset)!;
  const p = patch.ids.map((i) => new THREE.Vector3().fromArray(body, 3 * i));
  const avg = p.map(() => new THREE.Vector3()),
    face = patch.tris.map(() => new THREE.Vector3());
  const move = p.map(() => new THREE.Vector3());
  const ab = new THREE.Vector3(),
    ac = new THREE.Vector3();
  const grad = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let iter = 0; iter < 12; iter++) {
    let corrected = 0;
    for (let k = 0; k < p.length; k++) {
      avg[k]!.setScalar(0);
      move[k]!.setScalar(0);
    }
    for (const [k, row] of patch.tris.entries()) {
      const [a, b, c] = row;
      const area = face[k]!.crossVectors(ab.subVectors(p[b]!, p[a]!), ac.subVectors(p[c]!, p[a]!));
      for (const i of row) avg[i]!.add(area);
    }
    for (const v of avg) v.normalize();
    for (const [k, row] of patch.tris.entries()) {
      const area = face[k]!,
        size = area.length();
      let limit = 0,
        axis = avg[row[0]]!;
      for (const i of row) {
        if (i >= patch.fixed) continue;
        const diff = 0.16 * size - avg[i]!.dot(area);
        if (diff > limit) {
          limit = diff;
          axis = avg[i]!;
        }
      }
      for (const j of patch.adj[k]!) {
        const n = face[j]!;
        const diff = (-0.05 * size - n.dot(area) / n.length()) * 0.5;
        if (diff > limit) {
          limit = diff;
          axis = n;
        }
      }
      if (limit < 1e-10) continue;
      const [a, b, c] = row;
      grad[0]!.crossVectors(ab.subVectors(p[b]!, p[c]!), axis);
      grad[1]!.crossVectors(ab.subVectors(p[c]!, p[a]!), axis);
      grad[2]!.crossVectors(ab.subVectors(p[a]!, p[b]!), axis);
      let weight = 0;
      for (let l = 0; l < 3; l++) if (row[l]! < patch.fixed) weight += grad[l]!.lengthSq();
      if (!weight) continue;
      const step = (limit * 0.55 * axis.length()) / weight;
      for (let l = 0; l < 3; l++) move[row[l]!]!.addScaledVector(grad[l]!, step);
      corrected++;
    }
    if (!corrected) break;
    for (let k = 0; k < patch.fixed; k++) p[k]!.add(move[k]!);
  }
  for (let k = 0; k < patch.fixed; k++) p[k]!.toArray(body, patch.ids[k]! * 3);
}
function collect(asset: DecodedHumanAsset, start: number) {
  const verts = new Set(boundary);
  for (let s = 0; s < 2; s++) for (let j = 0; j < 4 * N; j++) verts.add(index(start, s, j));
  const ids = [...verts];
  const fixed = ids.length;
  const tris: Array<[number, number, number]> = [],
    adj: number[][] = [];
  const edges = new Map<number, number>();
  const id = (i: number) => {
    const j = ids.indexOf(i);
    if (j !== -1) return j;
    ids.push(i);
    return ids.length - 1;
  };
  const f = asset.headTris;
  for (let i = 0; i < f.length; i += 3) {
    if (!verts.has(f[i]!) && !verts.has(f[i + 1]!) && !verts.has(f[i + 2]!)) continue;
    const k = tris.length;
    const row: [number, number, number] = [id(f[i]!), id(f[i + 1]!), id(f[i + 2]!)];
    tris.push(row);
    adj.push([]);
    for (let j = 0; j < 3; j++) {
      const a = row[j]!,
        b = row[(j + 1) % 3]!,
        rev = edges.get(b * 65536 + a);
      if (rev !== undefined) {
        adj[k]!.push(rev);
        adj[rev]!.push(k);
      }
      edges.set(a * 65536 + b, k);
    }
  }
  return { ids: ids.map((i) => asset.headSrc[i]!), fixed, tris, adj };
}
const necks = new WeakMap<DecodedHumanAsset, ReturnType<typeof collect>>();
// Keep the native skin and the extension continuous through the first
// ring. Split the remaining triangles into the two named render meshes
// so portrait framing and species inspection use their actual extent.
export function mountPinnae(
  head: THREE.SkinnedMesh,
  container: THREE.Object3D,
  headJoint: THREE.Vector3,
  skeleton: THREE.Skeleton,
  track: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
  register: (o: THREE.SkinnedMesh, ids: number[]) => void,
) {
  const source = head.geometry;
  const material = (head.material as THREE.Material[])[0]!;
  const base = Number(source.userData.earStart);
  const first = source.groups[0]!.count;
  const indexBuffer = source.index!.array;
  const rest: number[] = [];
  const sidesById = new Map<number, number>();
  const parts = sides.map(({ sign }, s) => {
    const ids = Array.from({ length: count }, (_, j) => index(base, s, j));
    ids.forEach((id) => sidesById.set(id, s));
    return { sign, ids, tri: [] as number[], local: new Map(ids.map((id, j) => [id, j])) };
  });
  for (let k = 0; k < first; k += 3) {
    const a = indexBuffer[k]!,
      b = indexBuffer[k + 1]!,
      c = indexBuffer[k + 2]!;
    const side = sidesById.get(a);
    if (side !== undefined && side === sidesById.get(b) && side === sidesById.get(c)) {
      const { tri, local } = parts[side]!;
      tri.push(local.get(a)!, local.get(b)!, local.get(c)!);
    } else rest.push(a, b, c);
  }
  // All attributes stay shared with the full outline and expression mesh.
  const skin = track(new THREE.BufferGeometry());
  for (const [name, attr] of Object.entries(source.attributes)) skin.setAttribute(name, attr);
  // The painted face's corrective shapes and the head's shading volume (userData.shadeHead) stay with the head.
  skin.morphAttributes = source.morphAttributes;
  skin.morphTargetsRelative = source.morphTargetsRelative;
  skin.userData = { ...source.userData };
  skin.addGroup(0, rest.length, 0);
  for (const group of source.groups.slice(1)) {
    skin.addGroup(rest.length, group.count, group.materialIndex);
    for (let k = group.start; k < group.start + group.count; k++) rest.push(indexBuffer[k]!);
  }
  skin.setIndex(rest);
  head.geometry = skin;
  for (const { sign, ids, tri } of parts) {
    const geometry = track(new THREE.BufferGeometry());
    for (const [name, attr] of Object.entries(source.attributes)) {
      const width = attr.itemSize;
      const array = new (attr.array.constructor as { new (size: number): typeof attr.array })(ids.length * width);
      for (const [j, id] of ids.entries()) array.set(attr.array.subarray(id * width, id * width + width), j * width);
      geometry.setAttribute(name, new THREE.BufferAttribute(array, width, attr.normalized));
    }
    geometry.setIndex(tri);
    const pinna = new THREE.SkinnedMesh(geometry, material);
    pinna.name = 'species_pinna_' + sign;
    pinna.position.copy(headJoint).negate();
    pinna.frustumCulled = false;
    pinna.renderOrder = head.renderOrder;
    pinna.bind(skeleton, new THREE.Matrix4());
    register(pinna, ids);
    container.add(pinna);
  }
}

/**
 * The head's own outer ears: render indices of the ear's vertices, for drawing the ears simply in the anime styles
 * (ink-lines.ts `INK_PART_EAR`; the shape is not changed). The ear's mesh is about three times denser than the scalp
 * around it, so it is grown from the ear's inside vertices across short edges only (under 8 % of the ear's size),
 * within a box from its upper helix walk (`rim`) down to the lobe landmark.
 */
export function outerEarVertices(g: THREE.BufferGeometry, lobes: [THREE.Vector3, THREE.Vector3]): Uint32Array {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const index = g.index;
  if (!index) return new Uint32Array(0);
  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    const l = links.get(a);
    if (l) l.push(b);
    else links.set(a, [b]);
  };
  for (let k = 0; k + 2 < index.count; k += 3) {
    const t = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
    for (let j = 0; j < 3; j++) {
      link(t[j]!, t[(j + 1) % 3]!);
      link(t[(j + 1) % 3]!, t[j]!);
    }
  }
  const out: number[] = [];
  const p = new THREE.Vector3(),
    q = new THREE.Vector3();
  for (const [s, { sign, rim, inside }] of sides.entries()) {
    const lo = lobes[s]!.clone(),
      hi = lobes[s]!.clone();
    for (const i of [...rim, ...inside]) {
      if (i >= pos.count) return new Uint32Array(0);
      p.fromBufferAttribute(pos, i);
      lo.min(p);
      hi.max(p);
    }
    const size = lo.distanceTo(hi);
    const margin = size * 0.1,
      maxEdge = size * 0.082;
    const medial = (sign > 0 ? lo.x : -hi.x) - size * 0.33;
    const inBox = (i: number) => {
      p.fromBufferAttribute(pos, i);
      return sign * p.x >= medial && p.y >= lo.y - margin && p.y <= hi.y + margin && p.z >= lo.z - margin && p.z <= hi.z + margin;
    };
    const seen = new Set<number>(inside);
    const stack = [...inside];
    while (stack.length) {
      const a = stack.pop()!;
      q.fromBufferAttribute(pos, a);
      for (const b of links.get(a) ?? []) {
        if (seen.has(b) || !inBox(b) || p.distanceTo(q) >= maxEdge) continue;
        seen.add(b);
        stack.push(b);
      }
    }
    out.push(...seen);
  }
  return Uint32Array.from(out.sort((a, b) => a - b));
}
