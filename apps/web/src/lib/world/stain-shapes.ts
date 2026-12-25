import type { Mark, Stain } from '@lifesim/bundled';
import * as THREE from 'three';
import type { WorldAABB } from './world-interfaces';

// What a mark looks like, as flat outlines in world metres. The 2D views fill them and the 3D scene cuts them out of one
// mesh, so a mark has the same shape everywhere, and the same one after loading.

type V3 = { x: number; y: number; z: number };
/** One outline. Heights are above the ground under it; `on` is the way a wall it is on faces. */
export interface Splotch {
  pts: V3[];
  on?: Mark['face'];
}

const noise = (seed: number, i: number): number => {
  const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** High enough to lie on top of a rug. */
export const ON_FLOOR = 0.032;

type UV = [number, number];
/** A round-ish outline, drawn out `long` times along `dir`. */
function blot(u: number, v: number, r: number, seed: number, rough: number, long = 1, dir = 0): UV[] {
  const n = r > 0.12 ? 18 : 9;
  const [c, s] = [Math.cos(dir), Math.sin(dir)];
  return Array.from({ length: n }, (_, i): UV => {
    const a = (i / n) * Math.PI * 2;
    // Two slow waves and a little of its own, so that it bulges and never spikes.
    const q = r * (1 + rough * (0.6 * Math.sin(a * 2 + seed) + 0.4 * Math.sin(a * 3 + seed * 1.7) + 0.35 * (noise(seed, i) - 0.5)));
    const [p, t] = [Math.cos(a) * q * long, Math.sin(a) * q];
    return [u + p * c - t * s, v + p * s + t * c];
  });
}

/** The outlines of a mark, in the plane it lies in: `v` is z on the ground and up on a wall. */
function outlines(m: Stain, wall: boolean): UV[][] {
  const { r, n } = m;
  const dir = m.dir ?? 0;
  if (m.shape === 'pool') {
    const out = [blot(0, 0, r, n, 0.16)];
    for (let i = 0; i < 4; i++) {
      const [a, d] = [noise(n, i) * Math.PI * 2, r * (1.15 + noise(n, i + 9) * 0.5)];
      out.push(blot(Math.cos(a) * d, Math.sin(a) * d, r * (0.05 + noise(n, i + 5) * 0.09), n + i, 0.1));
    }
    return out;
  }
  if (m.shape === 'drops')
    return Array.from({ length: 4 + Math.round(noise(n, 3) * 4) }, (_, i) => {
      const [a, d] = [noise(n, i) * Math.PI * 2, r * Math.sqrt(noise(n, i + 20))];
      return blot(Math.cos(a) * d, Math.sin(a) * d, Math.max(0.012, r * (0.08 + noise(n, i + 40) * 0.2)), n + i, 0.14);
    });
  const out: UV[][] = [];
  if (wall) {
    // It hits, spreads, and runs down.
    out.push(blot(0, 0, r * 0.42, n, 0.24));
    for (let i = 0; i < 15; i++) {
      const [a, d] = [noise(n, i) * Math.PI * 2, r * (0.4 + noise(n, i + 20) * 0.85)];
      out.push(blot(Math.cos(a) * d, Math.sin(a) * d * 0.85, r * (0.03 + 0.1 * noise(n, i + 40) ** 2), n + i, 0.1, 1.5, a));
    }
    for (let i = 0; i < 3; i++) {
      const u = (noise(n, i + 60) - 0.5) * r * 0.6;
      const [w, h] = [r * 0.035, r * (0.6 + noise(n, i + 70) * 1.2)];
      out.push([[u - w, 0], [u + w, 0], [u + w * 1.4, -h], [u, -h - w * 2], [u - w * 1.4, -h]]); // prettier-ignore
    }
    return out;
  }
  // Drawn out the way it was going: small and far, large and near.
  for (let i = 0; i < 14; i++) {
    const t = noise(n, i);
    const [d, off] = [r * (0.1 + t * 2.6), (noise(n, i + 20) - 0.5) * r * (0.35 + t)];
    const [u, v] = [Math.cos(dir) * d - Math.sin(dir) * off, Math.sin(dir) * d + Math.cos(dir) * off];
    out.push(blot(u, v, r * (0.17 - t * 0.12) * (0.5 + noise(n, i + 40)), n + i, 0.12, 1.4 + t, dir));
  }
  return out;
}

export function splotchesOf(m: Stain): Splotch[] {
  const { face } = m;
  if (!face || m.y === undefined) return outlines(m, false).map((o) => ({ pts: o.map(([u, v]) => ({ x: m.x + u, y: ON_FLOOR, z: m.z + v })) }));
  const y = m.y;
  const off = face.startsWith('-') ? -0.012 : 0.012;
  return outlines(m, true).map((o) => ({
    on: face,
    pts: o.map(([u, v]) =>
      face.endsWith('x') ? { x: m.x + off, y: Math.max(0.02, y + v), z: m.z + u } : { x: m.x + u, y: Math.max(0.02, y + v), z: m.z + off },
    ),
  }));
}

/** The first upright side a line from `from` meets within `far` metres, at the height it left at. */
export function sideAhead(
  boxes: readonly WorldAABB[],
  room: WorldAABB | null,
  from: V3,
  dir: number,
  far: number,
): Pick<Mark, 'x' | 'z' | 'y' | 'face'> | null {
  const [dx, dz] = [Math.cos(dir), Math.sin(dir)];
  let best: { t: number; face: Mark['face'] } | null = null;
  const meet = (t: number, face: Mark['face']) => {
    if (t > 0.05 && t <= far && (!best || t < best.t)) best = { t, face };
  };
  for (const b of boxes) {
    if (from.y < (b.baseM ?? 0) || from.y > (b.baseM ?? 0) + (b.heightM ?? 1)) continue;
    const across = (t: number, lo: number, hi: number, at: number, d: number) => at + d * t > lo + 0.08 && at + d * t < hi - 0.08;
    if (Math.abs(dx) > 1e-4) {
      const t = ((dx > 0 ? b.minX : b.maxX) - from.x) / dx;
      if (across(t, b.minZ, b.maxZ, from.z, dz)) meet(t, dx > 0 ? '-x' : 'x');
    }
    if (Math.abs(dz) > 1e-4) {
      const t = ((dz > 0 ? b.minZ : b.maxZ) - from.z) / dz;
      if (across(t, b.minX, b.maxX, from.x, dx)) meet(t, dz > 0 ? '-z' : 'z');
    }
  }
  if (room) {
    // From the inside, the walls of the room itself.
    if (Math.abs(dx) > 1e-4) meet(((dx > 0 ? room.maxX : room.minX) - from.x) / dx, dx > 0 ? '-x' : 'x');
    if (Math.abs(dz) > 1e-4) meet(((dz > 0 ? room.maxZ : room.minZ) - from.z) / dz, dz > 0 ? '-z' : 'z');
  }
  if (!best) return null;
  const { t, face } = best as { t: number; face: Mark['face'] };
  return { x: from.x + dx * t, z: from.z + dz * t, y: from.y - t * 0.06, face };
}

/** A mark with its colour worked out. */
export interface ShownStain {
  n: number;
  x: number;
  z: number;
  r: number;
  on?: Mark['face'];
  c: string;
  a: number;
  list: Splotch[];
}

export function paintStain(ctx: CanvasRenderingContext2D, s: ShownStain, place: (p: V3) => { x: number; y: number }): void {
  ctx.save();
  ctx.globalAlpha = s.a;
  ctx.fillStyle = s.c;
  ctx.beginPath();
  for (const { pts } of s.list) {
    pts.forEach((p, i) => {
      const q = place(p);
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    });
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

/** Which way each side faces. */
export const NORMALS = { x: { x: 1, z: 0 }, '-x': { x: -1, z: 0 }, z: { x: 0, z: 1 }, '-z': { x: 0, z: -1 } } as const;
/** Whether an outline runs anticlockwise for whoever looks at it from `facing`. */
function towards(mid: V3, pts: readonly V3[], facing: V3): boolean {
  let sum = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const [a, b] = [
      { x: p.x - mid.x, y: p.y - mid.y, z: p.z - mid.z },
      { x: q.x - mid.x, y: q.y - mid.y, z: q.z - mid.z },
    ];
    sum += (a.y * b.z - a.z * b.y) * facing.x + (a.z * b.x - a.x * b.z) * facing.y + (a.x * b.y - a.y * b.x) * facing.z;
  });
  return sum > 0;
}
/** Every mark in one mesh, made again only when they change. */
export class Stains3D {
  readonly mesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshLambertMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  private shown: readonly ShownStain[] | null = null;

  constructor() {
    this.mesh.name = 'stains';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  update(stains: readonly ShownStain[], ground: (x: number, z: number) => number): void {
    if (stains === this.shown) return;
    this.shown = stains;
    this.mesh.visible = stains.length > 0;
    const [at, normal, color]: [number[], number[], number[]] = [[], [], []];
    const c = new THREE.Color();
    stains.forEach((s, k) => {
      c.set(s.c);
      for (const { pts, on } of s.list) {
        const lift = on ? 0 : k * 0.00015;
        const mid = pts.reduce((m, p) => ({ x: m.x + p.x / pts.length, y: m.y + p.y / pts.length, z: m.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
        const facing = on ? { x: NORMALS[on].x, y: 0, z: NORMALS[on].z } : { x: 0, y: 1, z: 0 };
        const around = towards(mid, pts, facing) ? pts : [...pts].reverse();
        around.forEach((p, i) => {
          for (const q of [mid, p, around[(i + 1) % around.length]!]) {
            at.push(q.x, ground(on ? s.x : q.x, on ? s.z : q.z) + q.y + lift, q.z);
            normal.push(facing.x, facing.y, facing.z);
            color.push(c.r, c.g, c.b, s.a);
          }
        });
      }
    });
    this.mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    this.mesh.geometry = g;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
