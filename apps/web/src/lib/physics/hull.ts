// Shapes of our own physics, and where two of them touch. A shape is a box, a prism with many sides (a mug, a bottle) or
// a ball. Nothing here knows what it stands for.

export type Shape =
  | { kind: 'box'; w: number; h: number; d: number; x?: number; y?: number; z?: number }
  /** Stands upright. `top`: how wide it is there, next to its foot. */
  | { kind: 'prism'; r: number; h: number; sides?: number; top?: number; x?: number; y?: number; z?: number }
  | { kind: 'ball'; r: number; x?: number; y?: number; z?: number };

/** What stays the same however a shape is turned. Points are counted from the body's centre of mass. */
export interface Hull {
  /** Ball: no corners, only a middle and this. */
  r: number;
  mid: [number, number, number];
  verts: Float64Array;
  faces: readonly (readonly number[])[];
  normals: Float64Array;
  /** Corner, corner, and which way it runs as an index into `ways`. */
  edges: readonly (readonly [number, number, number])[];
  ways: Float64Array;
  /** Rolls: how far its side is from its axis. */
  rolls: number;
  /** From the centre of mass of the whole body, and from its own middle. */
  reach: number;
  wide: number;
}
/** A hull where it is now. */
export interface Placed {
  hull: Hull;
  mid: Float64Array;
  verts: Float64Array;
  normals: Float64Array;
  ways: Float64Array;
}
/** Where two touch: the normal goes from the first to the second. `n` points of x, y, z and how far apart they are there. */
export interface Meeting {
  n: number;
  nx: number;
  ny: number;
  nz: number;
  at: Float64Array;
}
export const MOST_POINTS = 4;
const SPARE = 64;
export const meeting = (): Meeting => ({ n: 0, nx: 0, ny: 1, nz: 0, at: new Float64Array(SPARE * 4) });

const build = (points: [number, number, number][], faces: number[][], rolls: number, mid: [number, number, number]): Hull => {
  const normals: number[] = [];
  const ways: number[] = [];
  const edges: [number, number, number][] = [];
  const seen = new Set<string>();
  const wayOf = (x: number, y: number, z: number): number => {
    for (let i = 0; i < ways.length; i += 3) if (Math.abs(ways[i]! * x + ways[i + 1]! * y + ways[i + 2]! * z) > 0.99999) return i / 3;
    ways.push(x, y, z);
    return ways.length / 3 - 1;
  };
  for (const f of faces) {
    const [a, b, c] = [points[f[0]!]!, points[f[1]!]!, points[f[2]!]!];
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(nx, ny, nz);
    normals.push(nx / l, ny / l, nz / l);
    f.forEach((i, k) => {
      const j = f[(k + 1) % f.length]!;
      const name = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seen.has(name)) return;
      seen.add(name);
      const [p, q] = [points[i]!, points[j]!];
      const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
      const len = Math.hypot(...e);
      edges.push([i, j, wayOf(e[0] / len, e[1] / len, e[2] / len)]);
    });
  }
  return {
    r: 0,
    mid,
    verts: Float64Array.from(points.flat()),
    faces,
    normals: Float64Array.from(normals),
    edges,
    ways: Float64Array.from(ways),
    rolls,
    reach: Math.max(...points.map((p) => Math.hypot(...p))),
    wide: Math.max(...points.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]))),
  };
};

/** `x`, `y`, `z`: the middle of the shape, from the centre of mass of what it belongs to. */
export function hullOf(s: Shape, x: number, y: number, z: number): Hull {
  if (s.kind === 'ball') {
    const none = new Float64Array(0);
    return {
      r: s.r,
      mid: [x, y, z],
      verts: none,
      faces: [],
      normals: none,
      edges: [],
      ways: none,
      rolls: s.r,
      reach: Math.hypot(x, y, z) + s.r,
      wide: s.r,
    };
  }
  if (s.kind === 'box') {
    const [w, h, d] = [s.w / 2, s.h / 2, s.d / 2];
    const p = ([[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]] as const).map(
      ([a, b, c]): [number, number, number] => [x + a * w, y + b * h, z + c * d],
    ); // prettier-ignore
    return build(p, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], 0, [x, y, z]); // prettier-ignore
  }
  const n = s.sides ?? 12;
  const ring = (r: number, up: number) =>
    Array.from({ length: n }, (_, i): [number, number, number] => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return [x + Math.cos(a) * r, y + up, z + Math.sin(a) * r];
    });
  const all = Array.from({ length: n }, (_, i) => i);
  const sides = all.map((i) => [i, i + n, ((i + 1) % n) + n, (i + 1) % n]);
  return build([...ring(s.r, -s.h / 2), ...ring(s.r * (s.top ?? 1), s.h / 2)], [all, all.map((i) => 2 * n - 1 - i), ...sides], s.r, [x, y, z]);
}

export const placed = (hull: Hull): Placed => ({
  hull,
  mid: new Float64Array(3),
  verts: new Float64Array(hull.verts.length),
  normals: new Float64Array(hull.normals.length),
  ways: new Float64Array(hull.ways.length),
});

/** Put a hull where its body is: `m` is the turn as nine numbers, row by row. */
export function place(p: Placed, x: number, y: number, z: number, m: Float64Array): void {
  const turn = (from: ArrayLike<number>, to: Float64Array, ox: number, oy: number, oz: number) => {
    for (let i = 0; i < to.length; i += 3) {
      const a = from[i]!;
      const b = from[i + 1]!;
      const c = from[i + 2]!;
      to[i] = ox + m[0]! * a + m[1]! * b + m[2]! * c;
      to[i + 1] = oy + m[3]! * a + m[4]! * b + m[5]! * c;
      to[i + 2] = oz + m[6]! * a + m[7]! * b + m[8]! * c;
    }
  };
  turn(p.hull.mid, p.mid, x, y, z);
  turn(p.hull.verts, p.verts, x, y, z);
  turn(p.hull.normals, p.normals, 0, 0, 0);
  turn(p.hull.ways, p.ways, 0, 0, 0);
}

// ------------------------------------------------------------------------------------------------ where two touch

/** How much better an edge has to be than a face before it counts: a face gives a steadier hold. */
const EDGE_PREFERS = 0.002;
const FACE_PREFERS = 0.0005;

const low = (v: Float64Array, x: number, y: number, z: number): number => {
  let m = Infinity;
  for (let i = 0; i < v.length; i += 3) {
    const k = v[i]! * x + v[i + 1]! * y + v[i + 2]! * z;
    if (k < m) m = k;
  }
  return m;
};

const found = { face: 0, gap: 0 };
/** The face of `a` that `b` is furthest in front of. */
function bestFace(a: Placed, b: Placed, margin: number): boolean {
  found.gap = -Infinity;
  for (let f = 0; f < a.hull.faces.length; f++) {
    const x = a.normals[f * 3]!;
    const y = a.normals[f * 3 + 1]!;
    const z = a.normals[f * 3 + 2]!;
    const v = a.hull.faces[f]![0]! * 3;
    const gap = low(b.verts, x, y, z) - (a.verts[v]! * x + a.verts[v + 1]! * y + a.verts[v + 2]! * z);
    if (gap > found.gap) {
      found.gap = gap;
      found.face = f;
      if (gap > margin) return false;
    }
  }
  return true;
}

let cut = new Float64Array(SPARE * 3);
let kept = new Float64Array(SPARE * 3);

/** What of the other's nearest face lies over face `f` of `a`. */
function faceMeets(a: Placed, f: number, b: Placed, margin: number, flip: boolean, out: Meeting): void {
  const [nx, ny, nz] = [a.normals[f * 3]!, a.normals[f * 3 + 1]!, a.normals[f * 3 + 2]!];
  let g = 0;
  let most = Infinity;
  for (let i = 0; i < b.hull.faces.length; i++) {
    const k = b.normals[i * 3]! * nx + b.normals[i * 3 + 1]! * ny + b.normals[i * 3 + 2]! * nz;
    if (k < most - 1e-9) [most, g] = [k, i];
  }
  const other = b.hull.faces[g]!;
  let n = other.length;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) cut[i * 3 + k] = b.verts[other[i]! * 3 + k]!;
  const face = a.hull.faces[f]!;
  for (let e = 0; e < face.length && n; e++) {
    const [p, q] = [face[e]! * 3, face[(e + 1) % face.length]! * 3];
    const [px, py, pz] = [a.verts[p]!, a.verts[p + 1]!, a.verts[p + 2]!];
    const [ex, ey, ez] = [a.verts[q]! - px, a.verts[q + 1]! - py, a.verts[q + 2]! - pz];
    // Out of the face, over this edge.
    const [sx, sy, sz] = [ey * nz - ez * ny, ez * nx - ex * nz, ex * ny - ey * nx];
    let m = 0;
    for (let i = 0; i < n; i++) {
      const [c, d] = [i * 3, ((i + 1) % n) * 3];
      const at = (cut[c]! - px) * sx + (cut[c + 1]! - py) * sy + (cut[c + 2]! - pz) * sz;
      const to = (cut[d]! - px) * sx + (cut[d + 1]! - py) * sy + (cut[d + 2]! - pz) * sz;
      if (at <= 0) for (let k = 0; k < 3; k++) kept[m * 3 + k] = cut[c + k]!;
      if (at <= 0) m++;
      if (at < 0 !== to < 0 && at !== to && at !== 0 && to !== 0) {
        const t = at / (at - to);
        for (let k = 0; k < 3; k++) kept[m * 3 + k] = cut[c + k]! + (cut[d + k]! - cut[c + k]!) * t;
        m++;
      }
      if (m > SPARE - 3) break;
    }
    [cut, kept, n] = [kept, cut, m];
  }
  const v = face[0]! * 3;
  const base = a.verts[v]! * nx + a.verts[v + 1]! * ny + a.verts[v + 2]! * nz;
  const s = flip ? -1 : 1;
  [out.nx, out.ny, out.nz] = [nx * s, ny * s, nz * s];
  out.n = 0;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [cut[i * 3]!, cut[i * 3 + 1]!, cut[i * 3 + 2]!];
    const gap = x * nx + y * ny + z * nz - base;
    if (gap > margin) continue;
    add(out, x - nx * gap * 0.5, y - ny * gap * 0.5, z - nz * gap * 0.5, gap);
  }
}
export function add(out: Meeting, x: number, y: number, z: number, gap: number): void {
  if (out.n >= SPARE) return;
  const o = out.n++ * 4;
  out.at[o] = x;
  out.at[o + 1] = y;
  out.at[o + 2] = z;
  out.at[o + 3] = gap;
}

/** As deep as the deepest, give or take this. */
const LIES_ON = 0.001;
/** Keep the four that hold it best: the deepest, and those that span the widest. */
export function fewer(m: Meeting): void {
  if (m.n <= MOST_POINTS) return;
  const { at } = m;
  let n = m.n;
  const swap = (i: number, j: number) => {
    if (i === j) return;
    for (let k = 0; k < 4; k++) [at[i * 4 + k], at[j * 4 + k]] = [at[j * 4 + k]!, at[i * 4 + k]!];
  };
  /** The best of what is left goes to place `i`. */
  const pick = (i: number, score: (o: number) => number) => {
    let [best, top] = [i, -Infinity];
    for (let j = i; j < n; j++) {
      const s = score(j * 4);
      if (s > top + 1e-9) [best, top] = [j, s];
    }
    swap(i, best);
  };
  // What it lies on comes first. What only comes near, like the next side of a cup that lies down, gets what is left.
  let deep = Infinity;
  for (let i = 0; i < n; i++) deep = Math.min(deep, at[i * 4 + 3]!);
  let on = 0;
  for (let i = 0; i < n; i++) if (at[i * 4 + 3]! <= deep + LIES_ON) swap(i, on++);
  if (on <= MOST_POINTS) {
    for (; on < MOST_POINTS; on++) pick(on, (o) => -at[o + 3]!);
    m.n = MOST_POINTS;
    return;
  }
  n = on;
  // One end of it first, whichever is deepest when it stands askew.
  pick(0, (o) => -at[o + 3]! * 50 + (at[o]! * 0.43 + at[o + 1]! * 0.31 + at[o + 2]! * 0.85));
  const far = (o: number, p: number) => (at[o]! - at[p]!) ** 2 + (at[o + 1]! - at[p + 1]!) ** 2 + (at[o + 2]! - at[p + 2]!) ** 2;
  pick(1, (o) => far(o, 0));
  /** Twice the area of a corner, as seen along the normal. */
  const area = (a: number, b: number, c: number): number => {
    const [ux, uy, uz, vx, vy, vz] = [at[b]! - at[a]!, at[b + 1]! - at[a + 1]!, at[b + 2]! - at[a + 2]!, at[c]! - at[a]!, at[c + 1]! - at[a + 1]!, at[c + 2]! - at[a + 2]!]; // prettier-ignore
    return (uy * vz - uz * vy) * m.nx + (uz * vx - ux * vz) * m.ny + (ux * vy - uy * vx) * m.nz;
  };
  pick(2, (o) => Math.abs(area(0, 4, o)));
  const side = Math.sign(area(0, 4, 8)) || 1;
  // Whatever lies furthest outside the three.
  pick(3, (o) => Math.max(-area(0, 4, o) * side, -area(4, 8, o) * side, -area(8, 0, o) * side));
  m.n = MOST_POINTS;
}

/** The nearest points of two edges. */
function edgeMeets(a: Placed, b: Placed, way: number, other: number, nx: number, ny: number, nz: number, gap: number, out: Meeting): void {
  const pick = (p: Placed, w: number, s: number): readonly [number, number, number] => {
    let best = p.hull.edges[0]!;
    let top = -Infinity;
    for (const e of p.hull.edges) {
      if (e[2] !== w) continue;
      const i = e[0] * 3;
      const k = (p.verts[i]! * nx + p.verts[i + 1]! * ny + p.verts[i + 2]! * nz) * s;
      if (k > top + 1e-9) [top, best] = [k, e];
    }
    return best;
  };
  const [e, f] = [pick(a, way, 1), pick(b, other, -1)];
  const [p, q, r, s] = [e[0] * 3, e[1] * 3, f[0] * 3, f[1] * 3];
  const A = a.verts;
  const B = b.verts;
  const [ux, uy, uz] = [A[q]! - A[p]!, A[q + 1]! - A[p + 1]!, A[q + 2]! - A[p + 2]!];
  const [vx, vy, vz] = [B[s]! - B[r]!, B[s + 1]! - B[r + 1]!, B[s + 2]! - B[r + 2]!];
  const [wx, wy, wz] = [A[p]! - B[r]!, A[p + 1]! - B[r + 1]!, A[p + 2]! - B[r + 2]!];
  const [uu, uv, vv] = [ux * ux + uy * uy + uz * uz, ux * vx + uy * vy + uz * vz, vx * vx + vy * vy + vz * vz];
  const [uw, vw] = [ux * wx + uy * wy + uz * wz, vx * wx + vy * wy + vz * wz];
  const det = uu * vv - uv * uv;
  const t = det > 1e-12 ? Math.max(0, Math.min(1, (uv * vw - vv * uw) / det)) : 0.5;
  const k = Math.max(0, Math.min(1, (uv * t + vw) / vv));
  [out.nx, out.ny, out.nz, out.n] = [nx, ny, nz, 0];
  add(out, (A[p]! + ux * t + B[r]! + vx * k) / 2, (A[p + 1]! + uy * t + B[r + 1]! + vy * k) / 2, (A[p + 2]! + uz * t + B[r + 2]! + vz * k) / 2, gap);
}

const near = new Float64Array(3);
/** How far a point is from a hull, and where that is: `near`. Inside it is less than nothing. */
function ballMeets(h: Placed, c: Float64Array, r: number, margin: number, flip: boolean, out: Meeting): void {
  out.n = 0;
  const [cx, cy, cz] = [c[0]!, c[1]!, c[2]!];
  let [inside, deep, df] = [true, -Infinity, 0];
  let best = Infinity;
  for (let f = 0; f < h.hull.faces.length; f++) {
    const [nx, ny, nz] = [h.normals[f * 3]!, h.normals[f * 3 + 1]!, h.normals[f * 3 + 2]!];
    const face = h.hull.faces[f]!;
    const v = face[0]! * 3;
    const gap = (cx - h.verts[v]!) * nx + (cy - h.verts[v + 1]!) * ny + (cz - h.verts[v + 2]!) * nz;
    if (gap > r + margin) return;
    if (gap > deep) [deep, df] = [gap, f];
    if (gap <= 0) continue;
    inside = false;
    // The nearest point of this face.
    let over = true;
    for (let e = 0; e < face.length; e++) {
      const [p, q] = [face[e]! * 3, face[(e + 1) % face.length]! * 3];
      const [px, py, pz] = [h.verts[p]!, h.verts[p + 1]!, h.verts[p + 2]!];
      const [ex, ey, ez] = [h.verts[q]! - px, h.verts[q + 1]! - py, h.verts[q + 2]! - pz];
      if ((cx - px) * (ey * nz - ez * ny) + (cy - py) * (ez * nx - ex * nz) + (cz - pz) * (ex * ny - ey * nx) <= 0) continue;
      over = false;
      const t = Math.max(0, Math.min(1, ((cx - px) * ex + (cy - py) * ey + (cz - pz) * ez) / (ex * ex + ey * ey + ez * ez)));
      const [x, y, z] = [px + ex * t, py + ey * t, pz + ez * t];
      const far = Math.hypot(cx - x, cy - y, cz - z);
      if (far < best) {
        best = far;
        near.set([x, y, z]);
      }
    }
    if (over && gap < best) {
      best = gap;
      near.set([cx - nx * gap, cy - ny * gap, cz - nz * gap]);
    }
  }
  const s = flip ? -1 : 1;
  if (inside) {
    const [nx, ny, nz] = [h.normals[df * 3]!, h.normals[df * 3 + 1]!, h.normals[df * 3 + 2]!];
    [out.nx, out.ny, out.nz] = [nx * s, ny * s, nz * s];
    add(out, cx, cy, cz, deep - r);
    return;
  }
  if (best - r > margin || best < 1e-9) return;
  const k = 1 / best;
  [out.nx, out.ny, out.nz] = [(cx - near[0]!) * k * s, (cy - near[1]!) * k * s, (cz - near[2]!) * k * s];
  add(out, near[0]!, near[1]!, near[2]!, best - r);
}

/** Where two shapes touch, or would within `margin`. `out.n` is 0 when they don't. */
export function meet(a: Placed, b: Placed, margin: number, out: Meeting): void {
  out.n = 0;
  if (a.hull.r && b.hull.r) {
    const [x, y, z] = [b.mid[0]! - a.mid[0]!, b.mid[1]! - a.mid[1]!, b.mid[2]! - a.mid[2]!];
    const far = Math.hypot(x, y, z);
    const gap = far - a.hull.r - b.hull.r;
    if (gap > margin) return;
    const k = far > 1e-9 ? 1 / far : 0;
    [out.nx, out.ny, out.nz] = k ? [x * k, y * k, z * k] : [0, 1, 0];
    const to = a.hull.r + gap / 2;
    return add(out, a.mid[0]! + out.nx * to, a.mid[1]! + out.ny * to, a.mid[2]! + out.nz * to, gap);
  }
  if (b.hull.r) return ballMeets(a, b.mid, b.hull.r, margin, false, out);
  if (a.hull.r) return ballMeets(b, a.mid, a.hull.r, margin, true, out);

  // Far enough apart to need no closer look.
  const ox = b.mid[0]! - a.mid[0]!;
  const oy = b.mid[1]! - a.mid[1]!;
  const oz = b.mid[2]! - a.mid[2]!;
  const both = a.hull.wide + b.hull.wide + margin;
  if (ox * ox + oy * oy + oz * oz > both * both) return;
  if (!bestFace(a, b, margin)) return;
  const [fa, ga] = [found.face, found.gap];
  if (!bestFace(b, a, margin)) return;
  const [fb, gb] = [found.face, found.gap];
  const top = Math.max(ga, gb);
  let [edge, wa, wb, ex, ey, ez] = [-Infinity, 0, 0, 0, 0, 0];
  for (let i = 0; i < a.ways.length; i += 3) {
    const ux = a.ways[i]!;
    const uy = a.ways[i + 1]!;
    const uz = a.ways[i + 2]!;
    for (let j = 0; j < b.ways.length; j += 3) {
      const vx = b.ways[j]!;
      const vy = b.ways[j + 1]!;
      const vz = b.ways[j + 2]!;
      let x = uy * vz - uz * vy;
      let y = uz * vx - ux * vz;
      let z = ux * vy - uy * vx;
      const l = Math.sqrt(x * x + y * y + z * z);
      // As good as the same way: the faces have that covered.
      if (l < 0.05) continue;
      const k = (x * ox + y * oy + z * oz < 0 ? -1 : 1) / l;
      x *= k;
      y *= k;
      z *= k;
      const gap = low(b.verts, x, y, z) + low(a.verts, -x, -y, -z);
      if (gap > margin) return;
      if (gap <= edge) continue;
      edge = gap;
      wa = i / 3;
      wb = j / 3;
      ex = x;
      ey = y;
      ez = z;
    }
  }
  if (edge > top + EDGE_PREFERS) return edgeMeets(a, b, wa, wb, ex, ey, ez, edge, out);
  if (gb > ga + FACE_PREFERS) faceMeets(b, fb, a, margin, true, out);
  else faceMeets(a, fa, b, margin, false, out);
  fewer(out);
}
