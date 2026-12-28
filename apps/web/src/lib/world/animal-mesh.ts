import * as THREE from 'three';
import type { AnimalShape } from './animal-body';
import type { WorldMaterials } from './prop-mesh';

const ROUND = 9;
const COS = Array.from({ length: ROUND }, (_, n) => Math.cos((n / ROUND) * Math.PI * 2));
const SIN = Array.from({ length: ROUND }, (_, n) => Math.sin((n / ROUND) * Math.PI * 2));
/** How much brighter a light of its own is than the same colour lit by the sky, so that it still shows at night. */
const GLOW = 2.6;
const hues = new Map<string, THREE.Color>();
const hue = (hex: string) => {
  let c = hues.get(hex);
  if (!c) hues.set(hex, (c = new THREE.Color(hex)));
  return c;
};

/** One animal as a single soft mesh whose points move with its pose. */
export class AnimalMesh {
  readonly group = new THREE.Group();
  private readonly geo = new THREE.BufferGeometry();
  private readonly mesh: THREE.Mesh;
  private readonly hull: THREE.Mesh | null = null;
  private size = 0;

  constructor(
    private readonly mats: WorldMaterials,
    inkMat: THREE.Material | null,
  ) {
    this.mesh = new THREE.Mesh(this.geo, mats.solidLocal);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    if (inkMat) {
      this.hull = new THREE.Mesh(this.geo, inkMat);
      this.hull.frustumCulled = false;
      this.group.add(this.hull);
    }
    this.group.traverse((n) => (n.userData.skipFlat2D = true));
  }

  /** The line round it, which is too thin to see from far off. */
  set inked(on: boolean) {
    if (this.hull) this.hull.visible = on;
  }

  set(shape: AnimalShape): void {
    const rows = shape.tubes.map((t) => (t.pts.length - 1) * 2 + 1 + 4);
    const points = rows.reduce((n, r) => n + r * ROUND, 0) + shape.marks.length * (ROUND + 1);
    if (points !== this.size) this.lay(shape, rows, points);
    const pos = this.geo.attributes.position!.array as Float32Array;
    const nor = this.geo.attributes.normal!.array as Float32Array;
    let i = 0;
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      pos[i] = x;
      pos[i + 1] = y;
      pos[i + 2] = z;
      nor[i] = nx;
      nor[i + 1] = ny;
      nor[i + 2] = nz;
      i += 3;
    };
    const [d, u, v] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const side = new THREE.Vector3(1, 0, 0);
    for (const { pts } of shape.tubes) {
      // Half-way points along a curve, then a rounded cap at each end.
      const path: [number, number, number, number][] = [];
      for (let k = 0; k < pts.length; k++) {
        const b = pts[k]!;
        path.push([b[0], b[1], b[2], b[3]]);
        const e = pts[k + 1];
        if (!e) break;
        const [a, f] = [pts[k - 1] ?? b, pts[k + 2] ?? e];
        const at = (q: 0 | 1 | 2 | 3) => (9 * (b[q] + e[q]) - a[q] - f[q]) / 16;
        path.push([at(0), at(1), at(2), Math.max(Math.min(b[3], e[3]) * 0.85, at(3))]);
      }
      const last = path.length - 1;
      const ring = (k: number, out: number, wide: number) => {
        const [p, q] = [path[Math.max(0, k - 1)]!, path[Math.min(last, k + 1)]!];
        d.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        if (d.lengthSq() < 1e-10) d.set(0, 0, 1);
        d.normalize();
        u.copy(side).addScaledVector(d, -side.dot(d));
        if (u.lengthSq() < 0.01) u.set(0, 0, 1).addScaledVector(d, -d.z);
        u.normalize();
        v.crossVectors(d, u);
        const [x, y, z, r] = path[k]!;
        for (let n = 0; n < ROUND; n++) {
          const [cu, cv] = [COS[n]! * wide, SIN[n]! * wide];
          const cx = u.x * cu + v.x * cv + d.x * out;
          const cy = u.y * cu + v.y * cv + d.y * out;
          const cz = u.z * cu + v.z * cv + d.z * out;
          put(x + cx * r, y + cy * r, z + cz * r, cx, cy, cz);
        }
      };
      ring(0, -1, 0.04);
      ring(0, -0.7, 0.714);
      for (let k = 0; k <= last; k++) ring(k, 0, 1);
      ring(last, 0.7, 0.714);
      ring(last, 1, 0.04);
    }
    for (const m of shape.marks) {
      // A shallow dome standing just proud of the skin.
      d.set(...m.n).normalize();
      u.set(0, 0, 1).addScaledVector(d, -d.z);
      if (u.lengthSq() < 0.01) u.set(1, 0, 0).addScaledVector(d, -d.x);
      u.normalize();
      v.crossVectors(d, u);
      const rise = m.eye ? 0.45 : 0.16;
      for (let n = 0; n < ROUND; n++) {
        const a = (n / ROUND) * Math.PI * 2;
        const [p, q] = [Math.cos(a) * m.r * (m.long ?? 1), Math.sin(a) * m.r];
        // Big patches bend back round the body.
        const back = m.eye ? -0.1 * m.r : -0.62 * m.r * Math.abs(Math.sin(a)) - 0.12 * m.r;
        put(
          m.at[0] + u.x * p + v.x * q + d.x * back,
          m.at[1] + u.y * p + v.y * q + d.y * back,
          m.at[2] + u.z * p + v.z * q + d.z * back,
          d.x + v.x * Math.sin(a) * 0.5,
          d.y + v.y * Math.sin(a) * 0.5,
          d.z + v.z * Math.sin(a) * 0.5,
        );
      }
      const h = m.eye ? m.r * rise : m.r * rise * 0.6;
      put(m.at[0] + d.x * h, m.at[1] + d.y * h, m.at[2] + d.z * h, d.x, d.y, d.z);
    }
    this.geo.attributes.position!.needsUpdate = true;
    this.geo.attributes.normal!.needsUpdate = true;
  }

  /** Room for the points, and how they join up. Only done again when the animal grows or loses a part. */
  private lay(shape: AnimalShape, rows: readonly number[], points: number): void {
    this.size = points;
    const col = new Float32Array(points * 3);
    const idx: number[] = [];
    let at = 0;
    shape.tubes.forEach((t, k) => {
      const c = t.glow ? hue(this.mats.hue(t.c)).clone().multiplyScalar(GLOW) : hue(this.mats.hue(t.c));
      for (let p = 0; p < rows[k]! * ROUND; p++) c.toArray(col, (at + p) * 3);
      for (let r = 0; r + 1 < rows[k]!; r++)
        for (let n = 0; n < ROUND; n++) {
          const [a, b] = [at + r * ROUND + n, at + r * ROUND + ((n + 1) % ROUND)];
          idx.push(a, b, b + ROUND, a, b + ROUND, a + ROUND);
        }
      at += rows[k]! * ROUND;
    });
    for (const m of shape.marks) {
      const c = hue(this.mats.hue(m.c));
      for (let p = 0; p <= ROUND; p++) c.toArray(col, (at + p) * 3);
      for (let n = 0; n < ROUND; n++) idx.push(at + n, at + ((n + 1) % ROUND), at + ROUND);
      at += ROUND + 1;
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geo.setIndex(idx);
  }

  dispose(): void {
    this.geo.dispose();
  }
}

/** The dark line round an animal: its own shape a little larger, seen from behind. */
export function animalInk(color: string): THREE.Material {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * 0.008;');
  };
  m.customProgramCacheKey = () => 'animal-ink';
  return m;
}
