import * as THREE from 'three';

export type V3 = [number, number, number];
/** Which bones move a ring of points, and by how much. */
export type Hold = readonly (readonly [bone: number, weight: number])[];

const hueCache = new Map<string, THREE.Color>();
const hue = (hex: string) => {
  let c = hueCache.get(hex);
  if (!c) hueCache.set(hex, (c = new THREE.Color(hex)));
  return c;
};

export interface TubePoint {
  at: V3;
  w: number;
  d?: number;
  hold?: Hold;
  color?: string;
}

/** Two holds mixed, keeping the four strongest bones. */
function mixHold(a: Hold, b: Hold, t: number): Hold {
  const sum = new Map<number, number>();
  for (const [h, k] of [
    [a, 1 - t],
    [b, t],
  ] as const)
    for (const [bone, w] of h) sum.set(bone, (sum.get(bone) ?? 0) + w * k);
  const top = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 4);
  const all = top.reduce((n, [, w]) => n + w, 0) || 1;
  return top.map(([bone, w]) => [bone, w / all] as const);
}

/** Extra points along a curve through the ones given. A repeated spot or a new colour is a hard edge. */
function smoothPath(p: readonly TubePoint[], steps: number): TubePoint[] {
  if (steps < 2) return [...p];
  const out: TubePoint[] = [];
  const edge = (i: number) =>
    i < 0 || i + 1 >= p.length || p[i]!.color !== p[i + 1]!.color || Math.hypot(...p[i]!.at.map((v, k) => v - p[i + 1]!.at[k]!)) < 1e-6;
  for (let i = 0; i + 1 < p.length; i++) {
    const [b, c] = [p[i]!, p[i + 1]!];
    out.push(b);
    if (edge(i)) continue;
    const a = edge(i - 1) ? b : p[i - 1]!;
    const d = edge(i + 1) ? c : p[i + 2]!;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const curve = (q0: number, q1: number, q2: number, q3: number) =>
        0.5 * (2 * q1 + (q2 - q0) * t + (2 * q0 - 5 * q1 + 4 * q2 - q3) * t * t + (3 * q1 - q0 - 3 * q2 + q3) * t * t * t);
      const size = (f: (x: TubePoint) => number) => Math.max(Math.min(f(b), f(c)) * 0.8, curve(f(a), f(b), f(c), f(d)));
      out.push({
        at: [0, 1, 2].map((k) => curve(a.at[k]!, b.at[k]!, c.at[k]!, d.at[k]!)) as V3,
        w: size((x) => x.w),
        d: size((x) => x.d ?? x.w),
        hold: b.hold && c.hold && mixHold(b.hold, c.hold, t),
        color: b.color,
      });
    }
  }
  out.push(p[p.length - 1]!);
  return out;
}

/** Smooth, closed shapes pressed together into one mesh with painted colours: a figure is a single draw call. */
export class Clay {
  private pos: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private bone: number[] = [];
  private weight: number[] = [];
  /** While true, what is added is hair, which shines in a ring. */
  hair = false;

  private point(p: V3, color: string, hold?: Hold): number {
    const c = hue(color);
    this.pos.push(...p);
    this.col.push(c.r, c.g, c.b, this.hair ? 0 : 1);
    for (let i = 0; i < 4; i++) {
      this.bone.push(hold?.[i]?.[0] ?? 0);
      this.weight.push(hold?.[i]?.[1] ?? 0);
    }
    return this.pos.length / 3 - 1;
  }

  /** A closed skin over rings of points. `color` and `hold` go by ring; a colour change gives a crisp edge. */
  skin(rings: readonly V3[][], color: (row: number) => string, hold?: (row: number) => Hold) {
    const n = rings[0]!.length;
    const lay = (r: number, c: string) => rings[r]!.map((p) => this.point(p, c, hold?.(r)));
    for (let r = 0; r + 1 < rings.length; r++) {
      const c = color(r);
      const [a, b] = [lay(r, c), lay(r + 1, c)];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.idx.push(a[i]!, a[j]!, b[j]!, a[i]!, b[j]!, b[i]!);
      }
    }
  }

  /** A rounded tube along a path, smoothed between the points given. Sizes are half-widths across `side` and the other way. */
  tube(given: readonly TubePoint[], opts: { color: string; side?: V3; round?: number; fine?: number }) {
    const path = smoothPath(given, opts.fine ?? 3);
    const pts = path.map((p) => new THREE.Vector3(...p.at));
    const n = opts.round ?? 14;
    const side = new THREE.Vector3(...(opts.side ?? [1, 0, 0]));
    const along = new THREE.Vector3(0, 1, 0);
    const rings = path.map((p, i) => {
      const next = pts[Math.min(i + 1, pts.length - 1)]!.clone().sub(pts[Math.max(i - 1, 0)]!);
      if (next.lengthSq() > 1e-10) along.copy(next).normalize();
      const u = side.clone().addScaledVector(along, -side.dot(along));
      if (u.lengthSq() < 1e-6) u.set(0, 0, 1).addScaledVector(along, -along.z);
      u.normalize();
      const v = along.clone().cross(u);
      return Array.from({ length: n }, (_, k): V3 => {
        const a = (k / n) * Math.PI * 2;
        const q = pts[i]!.clone()
          .addScaledVector(u, Math.cos(a) * p.w)
          .addScaledVector(v, Math.sin(a) * (p.d ?? p.w));
        return [q.x, q.y, q.z];
      });
    });
    this.skin(rings, (r) => path[r]!.color ?? opts.color, path[0]!.hold ? (r) => path[r]!.hold! : undefined);
  }

  ball(at: V3, r: V3, color: string, hold?: Hold, turn?: THREE.Euler, round = 14) {
    const rows = Math.max(6, Math.round(round * 0.7));
    const q = new THREE.Vector3();
    const rings = Array.from({ length: rows + 1 }, (_, i) =>
      Array.from({ length: round }, (_, k): V3 => {
        const t = (i / rows) * Math.PI;
        const a = (k / round) * Math.PI * 2;
        q.set(Math.sin(t) * Math.cos(a) * r[0], Math.cos(t) * r[1], Math.sin(t) * Math.sin(a) * r[2]);
        if (turn) q.applyEuler(turn);
        return [at[0] + q.x, at[1] + q.y, at[2] + q.z];
      }),
    );
    this.skin(rings, () => color, hold && (() => hold));
  }

  geometry(skinned: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bone, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weight, 4));
    }
    g.setIndex(this.idx);
    this.smooth(g);
    return g;
  }

  /** Normals shared by every point in the same spot, so painted edges and seams stay smooth under light. */
  private smooth(g: THREE.BufferGeometry) {
    g.computeVertexNormals();
    const { pos } = this;
    const nor = g.attributes.normal!.array as Float32Array;
    const at = new Map<string, number[]>();
    for (let i = 0; i < pos.length; i += 3) {
      const key = `${Math.round(pos[i]! * 2e4)},${Math.round(pos[i + 1]! * 2e4)},${Math.round(pos[i + 2]! * 2e4)}`;
      const same = at.get(key);
      if (same) same.push(i);
      else at.set(key, [i]);
    }
    for (const same of at.values()) {
      const n = new THREE.Vector3();
      for (const i of same) n.add(new THREE.Vector3(nor[i], nor[i + 1], nor[i + 2]));
      n.normalize();
      for (const i of same) n.toArray(nor, i);
    }
  }
}
