import { MathUtils } from 'three';
import type { DecodedHumanAsset, EvaluatedUniversalHuman } from './universal-human-data';

interface Neighborhood {
  rows: Uint32Array;
  starts: Uint32Array;
  adjacent: Uint32Array;
}
interface Support {
  base: Float32Array;
  normal: Float32Array;
  scratch?: Float32Array;
}

const graphs = new WeakMap<DecodedHumanAsset, Neighborhood>();
const surfaces = new WeakMap<EvaluatedUniversalHuman, Support>();

// Build once on welded body indices. Cutting up the trousers first gives
// an edge two different normals, opening slits at the knee and hip.
function clothingGraph(asset: DecodedHumanAsset): Neighborhood {
  const prior = graphs.get(asset);
  if (prior) return prior;
  const { bodyPos, torsoSrc, torsoTris, garmentMask, allTris, shoulderCuts } = asset;
  const active = new Uint8Array(bodyPos.length / 3);
  for (let i = 0; i < garmentMask.length; i++) {
    if (!garmentMask[i]) continue;
    for (let j = 0; j < 3; j++) active[torsoSrc[torsoTris[3 * i + j]!]!] = 1;
  }
  if (shoulderCuts) for (let i = 0; i < shoulderCuts.length; i += 4) for (let j = 1; j <= 3; j++) active[shoulderCuts[i + j]!] = 1;
  const edges = new Map<number, Set<number>>();
  for (let i = 0; i < allTris.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const v = allTris[i + j]!;
      if (!active[v]) continue;
      let adjacent = edges.get(v);
      if (!adjacent) edges.set(v, (adjacent = new Set()));
      adjacent.add(3 * allTris[i + ((j + 1) % 3)]!);
      adjacent.add(3 * allTris[i + ((j + 2) % 3)]!);
    }
  }
  const rows: number[] = [],
    starts: number[] = [0],
    adjacent: number[] = [];
  for (const [v, row] of edges) {
    rows.push(v * 3);
    adjacent.push(...row);
    starts.push(adjacent.length);
  }
  const graph = { rows: Uint32Array.from(rows), starts: Uint32Array.from(starts), adjacent: Uint32Array.from(adjacent) };
  graphs.set(asset, graph);
  return graph;
}

// A preview changes only the support that can receive a signal from
// the active morphs. Compute the dependency rings on welded topology.
// Keep the order of each neighbourhood, including off-garment neighbours.
const normalPasses = 8,
  pointPasses = 2;
// A normal changes through normalPasses hops. Positions are pushed
// by that normal on pass one and can affect neighbours thereafter.
const pointExtent = normalPasses + pointPasses - 1;
const normalExtent = pointExtent + pointPasses - 1;
export interface FitRegion {
  skinFaces: Uint16Array;
  skinRows: Uint32Array;
  graph: Neighborhood;
  lengths: number[];
  outside: Uint32Array;
}
const regions = new WeakMap<DecodedHumanAsset, Map<string, FitRegion>>();
export function fitRegion(asset: DecodedHumanAsset, targets: readonly string[]): FitRegion {
  let cached = regions.get(asset);
  if (!cached) regions.set(asset, (cached = new Map()));
  const key = targets.join(',');
  const prior = cached.get(key);
  if (prior) return prior;
  const { allTris, bodyPos } = asset;
  const changed = new Uint8Array(bodyPos.length / 3);
  for (const name of targets) for (const v of asset.targets[name]?.idx ?? []) changed[v] = 1;
  // Moving a corner changes the normals of all corners of incident
  // faces. Recompute each of those normals from all of its incident faces.
  const dist = new Uint8Array(changed.length).fill(255);
  for (let i = 0; i < allTris.length; i += 3) {
    const a = allTris[i]!,
      b = allTris[i + 1]!,
      c = allTris[i + 2]!;
    if (changed[a] || changed[b] || changed[c]) dist[a] = dist[b] = dist[c] = 0;
  }
  const faces: number[] = [],
    dirty: number[] = [];
  for (let i = 0; i < allTris.length; i += 3) {
    const a = allTris[i]!,
      b = allTris[i + 1]!,
      c = allTris[i + 2]!;
    if (!dist[a] || !dist[b] || !dist[c]) faces.push(a, b, c);
  }
  for (let i = 0; i < dist.length; i++) if (!dist[i]) dirty.push(3 * i);
  const full = clothingGraph(asset);
  // The first position pass reads local normals. Each subsequent
  // pass moves this influence at most one hop further. Work backwards
  // through the stencil so even the outermost changed row is exact.
  const furthest = normalExtent + normalPasses - 1;
  const rows: number[] = [],
    starts = [0],
    adjacent: number[] = [],
    lengths: number[] = [],
    outside: number[] = [];
  for (let depth = 0; depth <= furthest; depth++) {
    for (let i = 0; i < full.rows.length; i++) {
      const v = full.rows[i]!,
        idx = v / 3;
      if (depth && dist[idx] === 255) {
        for (let k = full.starts[i]!; k < full.starts[i + 1]!; k++)
          if (dist[full.adjacent[k]! / 3] === depth - 1) {
            dist[idx] = depth;
            break;
          }
      }
      if (dist[idx] !== depth) continue;
      rows.push(v);
      for (let k = full.starts[i]!; k < full.starts[i + 1]!; k++) adjacent.push(full.adjacent[k]!);
      starts.push(adjacent.length);
    }
    lengths.push(rows.length);
  }
  for (const v of full.rows) if (dist[v / 3]! > pointExtent) outside.push(v);
  const graph = { rows: Uint32Array.from(rows), starts: Uint32Array.from(starts), adjacent: Uint32Array.from(adjacent) };
  const plan = { skinFaces: Uint16Array.from(faces), skinRows: Uint32Array.from(dirty), graph, lengths, outside: Uint32Array.from(outside) };
  cached.set(key, plan);
  return plan;
}

/** Bind-space fabric support for all fitted layers. The cloth bridges
 * short creases in the skin. Keep ease and front drape independent, so a
 * slider refit only needs the saved support points and directions. */
export function garmentSupport(ev: EvaluatedUniversalHuman, preview?: { region: FitRegion; rest: EvaluatedUniversalHuman }): Support {
  const region = preview?.region;
  const prior = surfaces.get(ev);
  if (prior && !region) return prior;
  const { bodyPos, bodyNormals } = ev;
  const { rows, starts, adjacent } = region?.graph ?? clothingGraph(ev.asset);
  const normal = prior?.normal ?? bodyNormals.slice(),
    base = prior?.base ?? bodyPos.slice(),
    tmp = prior?.scratch ?? new Float32Array(base.length);
  if (prior) {
    normal.set(bodyNormals);
    base.set(bodyPos);
  }
  function relax(field: Float32Array, passes: number, strength: number, position: boolean) {
    for (let pass = 0; pass < passes; pass++) {
      tmp.set(field);
      const index = (position ? pointExtent : normalExtent) + passes - 1 - pass;
      const count = region?.lengths[index] ?? rows.length;
      for (let i = 0; i < count; i++) {
        const v = rows[i]!,
          first = starts[i]!,
          last = starts[i + 1]!;
        let x = 0,
          y = 0,
          z = 0;
        for (let k = first; k < last; k++) {
          const u = adjacent[k]!;
          x += tmp[u]!;
          y += tmp[u + 1]!;
          z += tmp[u + 2]!;
        }
        const t = strength / (last - first);
        x = tmp[v]! * (1 - strength) + x * t;
        y = tmp[v + 1]! * (1 - strength) + y * t;
        z = tmp[v + 2]! * (1 - strength) + z * t;
        if (position) {
          // Respect both the broad support surface and the actual skin
          // normal at this vertex. They may point in different directions
          // in the deepest part of a crease.
          const nx = normal[v]!,
            ny = normal[v + 1]!,
            nz = normal[v + 2]!;
          const depth = (x - bodyPos[v]!) * nx + (y - bodyPos[v + 1]!) * ny + (z - bodyPos[v + 2]!) * nz;
          const restore = Math.max(0, -depth);
          x += nx * restore;
          y += ny * restore;
          z += nz * restore;
          const a = bodyNormals[v]!,
            b = bodyNormals[v + 1]!,
            c = bodyNormals[v + 2]!;
          const gap = (x - bodyPos[v]!) * a + (y - bodyPos[v + 1]!) * b + (z - bodyPos[v + 2]!) * c;
          const push = Math.max(0, -gap);
          x += a * push;
          y += b * push;
          z += c * push;
        } else if (pass === passes - 1) {
          const length = Math.hypot(x, y, z) || 1;
          x /= length;
          y /= length;
          z /= length;
        }
        field[v] = x;
        field[v + 1] = y;
        field[v + 2] = z;
      }
    }
  }
  relax(normal, normalPasses, 0.8, false);
  relax(base, pointPasses, 0.55, true);
  if (region && preview) {
    const fixed = garmentSupport(preview.rest);
    for (let k = 0; k < region.outside.length; k++) {
      const i = region.outside[k]!;
      for (let j = i; j < i + 3; j++) {
        normal[j] = fixed.normal[j]!;
        base[j] = fixed.base[j]!;
      }
    }
  }
  const result = prior ?? { base, normal, scratch: region ? tmp : undefined };
  surfaces.set(ev, result);
  return result;
}

/** Find open loops and reconnect one-face corners to the interior.
 * On a stair-stepped sleeve or collar an ear's three vertices are all
 * on the edge. Smoothing the edge can turn it inside out. Flipping its
 * shared diagonal changes neither the rim nor the number of triangles. */
export function garmentBoundary(outTris: number[], count: number, pinned: (index: number) => boolean) {
  // One short list of outgoing edges per source vertex. Read the original
  // destinations even as an ear flip rewrites two triangles in place.
  const first = new Int32Array(count).fill(-1);
  const next = new Int32Array(outTris.length);
  const source = new Uint32Array(outTris.length);
  const end = new Uint32Array(outTris.length);
  const face = new Uint32Array(outTris.length);
  const frequency = new Uint16Array(count);
  const boundaryAdj = new Map<number, number[]>();
  function edge(a: number, b: number) {
    for (let i = first[a]!; i >= 0; i = next[i]!) if (end[i] === b) return i;
    return -1;
  }
  let size = 0;
  for (let i = 0; i < outTris.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = outTris[i + j]!,
        b = outTris[i + ((j + 1) % 3)]!;
      frequency[a]!++;
      let slot = edge(a, b);
      if (slot < 0) {
        slot = size++;
        next[slot] = first[a]!;
        first[a] = slot;
        source[slot] = a;
        end[slot] = b;
      }
      face[slot] = i;
    }
  }
  function link(v: number, u: number) {
    let row = boundaryAdj.get(v);
    if (!row) boundaryAdj.set(v, (row = []));
    row.push(u);
  }
  // Keep the original edge order, including the order at a seam.
  for (let k = 0; k < size; k++) {
    const a = source[k]!,
      b = end[k]!;
    if (edge(b, a) >= 0) continue;
    link(a, b);
    link(b, a);
  }
  for (let i = 0; i < outTris.length; i += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const tip = outTris[i + corner]!;
      if (frequency[tip] !== 1 || pinned(tip)) continue;
      const a = outTris[i + ((corner + 1) % 3)]!,
        b = outTris[i + ((corner + 2) % 3)]!;
      const twin = edge(b, a);
      if (twin < 0) continue;
      const across = face[twin]!;
      const c = outTris[across]!,
        d = outTris[across + 1]!,
        e = outTris[across + 2]!;
      const inner = c === b && d === a ? e : d === b && e === a ? c : e === b && c === a ? d : -1;
      if (inner < 0 || edge(inner, tip) >= 0 || boundaryAdj.has(inner)) continue;
      outTris[i] = tip;
      outTris[i + 1] = a;
      outTris[i + 2] = inner;
      outTris[across] = tip;
      outTris[across + 1] = inner;
      outTris[across + 2] = b;
      break;
    }
  }

  return boundaryAdj;
}

// The bundled welded body has a quad on the back of each sleeve that
// folds along the short, transverse diagonal during a reach. Run that
// diagonal along the sleeve instead. Only exchange the two interior
// triangles if all four source corners and their winding still match.
// A sleeveless cut or a different topology can omit either face.
export function alignSleeveQuads(source: readonly number[], triangles: number[], shell = false) {
  for (const [a, b, c, d] of [
    [1666, 1632, 1631, 1668],
    [8338, 8304, 8340, 8303],
    // The heavier outer sleeve spans two directions at the front
    // shoulder. Connect across the fold as the arm turns forward.
    ...(shell
      ? ([
          [8051, 8123, 8122, 8052],
          [1435, 1359, 1434, 1360],
          // Follow the lower edge of the opening on the way back.
          // The transverse diagonal narrows under a raised elbow.
          [1446, 1421, 1447, 1420],
          [8134, 8109, 8108, 8135],
        ] as const)
      : []),
  ] as const) {
    let first = -1,
      second = -1,
      ia = -1,
      ib = -1,
      ic = -1,
      id = -1;
    for (let i = 0; i < triangles.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const u = triangles[i + j]!;
        if (source[u] !== a && source[u] !== b) continue;
        const v = triangles[i + ((j + 1) % 3)]!,
          w = triangles[i + ((j + 2) % 3)]!;
        if (source[u] === a && source[v] === b && source[w] === c) {
          first = i;
          ia = u;
          ib = v;
          ic = w;
        } else if (source[u] === b && source[v] === a && source[w] === d) {
          second = i;
          id = w;
        }
      }
    }
    if (first < 0 || second < 0) continue;
    // Leave split edges and any independently cut panels alone.
    if (!triangles.slice(second, second + 3).includes(ia) || !triangles.slice(second, second + 3).includes(ib)) continue;
    triangles[first] = ic;
    triangles[first + 1] = id;
    triangles[first + 2] = ib;
    triangles[second] = id;
    triangles[second + 1] = ic;
    triangles[second + 2] = ia;
  }
}

/** Spread the fitted collar and armhole over adjacent joints. Fabric
 * bridges the shoulder, so distances on the shell can differ from the
 * welded body. Bind once at neutral ease, before painting spring weights.
 * Only redistribute weights among already occupied slots. */
export function bindGarmentOpenings(
  ev: EvaluatedUniversalHuman,
  triangles: readonly number[],
  boundary: ReadonlyMap<number, number[]>,
  pos: Float32Array,
  ids: Uint8Array,
  weights: Float32Array,
) {
  const names = ev.asset.meta.boneNames;
  const left = names.indexOf('lUpperArm'),
    right = names.indexOf('rUpperArm');
  const shoulderL = names.indexOf('lShoulder'),
    shoulderR = names.indexOf('rShoulder');
  const neck = names.indexOf('neck'),
    chest = names.indexOf('chest');
  if (Math.min(left, right, neck, chest, shoulderL, shoulderR) < 0 || !(ev.scaleXZ > 0)) return;
  const count = pos.length / 3;
  const rim = new Uint8Array(count);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i]!,
      b = triangles[i + 1]!,
      c = triangles[i + 2]!;
    if (boundary.has(a) || boundary.has(b) || boundary.has(c)) rim[a] = rim[b] = rim[c] = 1;
  }
  const rows = new Map<number, Set<number>>();
  const strength = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const slots = ids.subarray(4 * v, 4 * v + 4);
    if (!slots.includes(chest)) continue;
    const collar = slots.includes(neck);
    if (!collar && !rim[v]) continue;
    if (!slots.includes(left) && !slots.includes(right) && !(collar && (slots.includes(shoulderL) || slots.includes(shoulderR)))) continue;
    // The front edge follows the arm more closely. Open the rear over
    // the shoulder blade and blend around to the front without a step.
    const depth = pos[3 * v + 2]! / ev.scaleXZ;
    strength[v] = collar ? 0.62 : 0.2 + 0.7 * (1 - MathUtils.smoothstep(depth, -0.028, 0.028));
    rows.set(v, new Set());
  }
  if (!rows.size) return;
  for (let i = 0; i < triangles.length; i += 3) {
    for (let j = 0; j < 3; j++)
      rows
        .get(triangles[i + j]!)
        ?.add(triangles[i + ((j + 1) % 3)]!)
        .add(triangles[i + ((j + 2) % 3)]!);
  }
  const target = new Float32Array(4),
    before = weights.slice();
  for (const [v, row] of rows) {
    const i = 4 * v,
      at = 3 * v;
    let total = 0;
    target.fill(0);
    for (const j of row) {
      const u = 3 * j;
      const distance2 = (pos[u]! - pos[at]!) ** 2 + (pos[u + 1]! - pos[at + 1]!) ** 2 + (pos[u + 2]! - pos[at + 2]!) ** 2;
      const factor = 1 / Math.max(0.000001, distance2);
      for (let k = 0; k < 4; k++) {
        if (!before[i + k]) continue;
        for (let t = 4 * j; t < 4 * j + 4; t++) {
          if (ids[t] !== ids[i + k]) continue;
          const share = factor * before[t]!;
          target[k]! += share;
          total += share;
        }
      }
    }
    if (total > 0) for (let k = 0; k < 4; k++) weights[i + k] = before[i + k]! + strength[v]! * (target[k]! / total - before[i + k]!);
  }
}

/** An outer panel bridges small surface details. Keep the seam and
 * armhole where the pattern put them. Precompute just the affected rows
 * on the actual cut, then reuse them on every refit. */
export function createShellDrape(asset: DecodedHumanAsset, source: readonly number[], triangles: readonly number[]) {
  const smooth = MathUtils.smoothstep;
  const coords = asset.bodyPos,
    k = asset.meta.posQuant;
  const rows = new Map<number, Set<number>>();
  const strength = new Float32Array(source.length);
  for (let i = 0; i < source.length; i++) {
    const v = source[i]! * 3;
    const y = coords[v + 1]! / k;
    if (y <= 1.115 || y >= 1.312) continue;
    const x = Math.abs(coords[v]! / k),
      z = coords[v + 2]! / k;
    const front = smooth(y, 1.115, 1.179) * (1 - smooth(y, 1.259, 1.312)) * smooth(z, 0.065, 0.104);
    const w = front * (1 - smooth(x, 0.103, 0.154)) * smooth(x, 0.023, 0.051);
    if (w) {
      rows.set(i, new Set());
      strength[i] = w;
    }
  }
  for (let t = 0; t < triangles.length; t += 3)
    for (let j = 0; j < 3; j++)
      rows
        .get(triangles[t + j]!)
        ?.add(3 * triangles[t + ((j + 1) % 3)]!)
        .add(3 * triangles[t + ((j + 2) % 3)]!);
  return (pos: Float32Array, tmp: Float32Array, dir: Float32Array) => {
    if (!rows.size) return;
    // Use simultaneous steps. In-place updates would favour one side.
    for (let pass = 0; pass < 3; pass++) {
      for (const [i, neighbours] of rows) {
        let x = 0,
          y = 0,
          z = 0;
        for (const v of neighbours) {
          x += pos[v]!;
          y += pos[v + 1]!;
          z += pos[v + 2]!;
        }
        const j = 3 * i,
          w = strength[i]! * 0.58;
        tmp[j] = pos[j]! + w * (x / neighbours.size - pos[j]!);
        tmp[j + 1] = pos[j + 1]! + w * (y / neighbours.size - pos[j + 1]!);
        tmp[j + 2] = pos[j + 2]! + w * (z / neighbours.size - pos[j + 2]!);
      }
      for (const i of rows.keys()) {
        const j = 3 * i;
        pos[j] = tmp[j]!;
        pos[j + 1] = tmp[j + 1]!;
        pos[j + 2] = tmp[j + 2]!;
      }
    }
    // The averaging draws the panel inwards. Restore an allowance for
    // the lining, measured along the smoothed body support.
    for (const i of rows.keys()) {
      const v = source[i]! * 3,
        w = strength[i]! * 0.008,
        j = 3 * i;
      pos[j]! += w * dir[v]!;
      pos[j + 1]! += w * dir[v + 1]!;
      pos[j + 2]! += w * dir[v + 2]!;
    }
  };
}

