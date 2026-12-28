import * as THREE from 'three';
import { GUST_GLSL, speck, type LeafCut } from './plants';
import type { PropPart } from './prop-parts';

// Leaves, grass and flowers in 3D. A clump of leaves is one shape drawn many times over, so a wood costs a few draws;
// blades and flowers are few enough triangles to be written out. All of them share one material that bends them in the
// wind, and opens a window through a crown that hangs between the camera and whoever it follows.

type V3 = [number, number, number];

/** Triangles with soft normals, and how far each corner gives to the wind in metres. */
class LeafWriter {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly give: number[] = [];

  point(p: V3, n: V3, c: readonly [number, number, number], give: number) {
    this.pos.push(...p);
    const len = Math.hypot(...n) || 1;
    this.nor.push(n[0] / len, n[1] / len, n[2] / len);
    this.col.push(...c);
    this.give.push(give);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('give', new THREE.Float32BufferAttribute(this.give, 1));
    return g;
  }
}
const grey = (v: number): V3 => [v, v, v];

/** A lumpy ball with leaves standing off it, a metre across. Darker underneath, where the light does not get. */
function clump(cut: 'broad' | 'small', seed: number, detail: MeshDetailLevel = 'balanced'): THREE.BufferGeometry {
  const out = new LeafWriter();
  const lump = (v: V3): V3 => {
    const a = Math.atan2(v[2], v[0]);
    const k = 0.41 + 0.045 * Math.sin(a * 3 + seed) * (1 - v[1] ** 2) + 0.035 * Math.sin(a * 5 + v[1] * 4 + seed * 2);
    return [v[0] * k, v[1] * k * (v[1] < 0 ? 0.9 : 1.04), v[2] * k];
  };
  const shadeAt = (y: number) => 0.7 + 0.42 * Math.max(0, Math.min(1, y + 0.5));
  const ball = new THREE.IcosahedronGeometry(1, detail === 'high' ? 1 : 0).getAttribute('position');
  for (let i = 0; i < ball.count; i++) {
    const v: V3 = [ball.getX(i), ball.getY(i), ball.getZ(i)];
    const p = lump(v);
    out.point(p, v, grey(shadeAt(p[1]) * 0.93), 0.03);
  }
  const n = detail === 'high' ? (cut === 'small' ? 64 : 48) : detail === 'low' ? (cut === 'small' ? 16 : 12) : cut === 'small' ? 32 : 24;
  const [long, wide] = cut === 'small' ? [0.15, 0.042] : [0.17, 0.066];
  for (let i = 0; i < n; i++) {
    // Evenly spread over the ball.
    const y = 1 - ((i + 0.5) / n) * 1.86;
    const a = i * 2.39996 + seed;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const v: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
    const at = lump(v);
    // Each leaf lies nearly flat on the crown, tipped outward and hanging a little.
    const [s1, s2] = [speck(seed, i), speck(seed, i + 100)];
    const spin = s1 * Math.PI * 2;
    const side: V3 = [-Math.sin(a), 0, Math.cos(a)];
    const up: V3 = [-v[1] * Math.cos(a), r, -v[1] * Math.sin(a)];
    const dir = [0, 1, 2].map((k) => side[k]! * Math.cos(spin) + up[k]! * Math.sin(spin) + v[k]! * (0.55 + s2 * 0.5) - (k === 1 ? 0.35 : 0)) as V3;
    const across = [0, 1, 2].map((k) => -side[k]! * Math.sin(spin) + up[k]! * Math.cos(spin)) as V3;
    const corner = (f: number, w: number): V3 => [0, 1, 2].map((k) => at[k]! + dir[k]! * long * f + across[k]! * wide * w) as V3;
    const tone = shadeAt(at[1]) * (0.94 + s2 * 0.24);
    const [foot, tip, l, q] = [corner(-0.25, 0), corner(1, 0), corner(0.4, 1), corner(0.4, -1)];
    for (const [p, g] of [[foot, 0.03], [l, 0.05], [tip, 0.075], [foot, 0.03], [tip, 0.075], [q, 0.05]] as const) out.point(p, v, grey(tone), g); // prettier-ignore
  }
  return out.geometry();
}

/** One tier of a spruce: two ragged skirts, one under the other, hanging from the trunk. */
function skirt(seed: number): THREE.BufferGeometry {
  const out = new LeafWriter();
  const layer = (top: number, foot: number, r: number, points: number, turn: number, tone: number) => {
    for (let i = 0; i < points; i++) {
      const a = ((i + speck(seed, i) * 0.4) / points) * Math.PI * 2 + turn;
      const half = Math.PI / points;
      const reach = r * (0.88 + speck(seed, i + 50) * 0.24);
      const at = (b: number, q: number, y: number): V3 => [Math.cos(b) * q, y, Math.sin(b) * q];
      const crown = at(a, 0.03, top);
      const [l, m] = [at(a - half, reach * 0.62, foot + (top - foot) * 0.3), at(a + half, reach * 0.62, foot + (top - foot) * 0.3)];
      const tip = at(a, reach, foot - speck(seed, i + 90) * 0.06);
      const n: V3 = [Math.cos(a), 0.75, Math.sin(a)];
      for (const [p, k, g] of [[crown, 0.98, 0.01], [l, 0.74, 0.03], [tip, 1.12, 0.06], [crown, 0.98, 0.01], [tip, 1.12, 0.06], [m, 0.74, 0.03]] as const) out.point(p, n, grey(k * tone), g); // prettier-ignore
    }
  };
  layer(-0.02, -0.5 + 0.05, 0.44, 11, 0.3, 0.8);
  layer(0.5, -0.26, 0.5, 13, 0, 1);
  return out.geometry();
}

/** Blades out of one root: each a strip that bends over, dark at its foot. */
function writeBlades(out: LeafWriter, p: PropPart, x: number, y: number, z: number, foot: V3, tip: V3): void {
  const [n, seed] = [p.n ?? 7, p.seed ?? 1];
  for (let i = 0; i < n; i++) {
    const [s1, s2] = [speck(seed, i), speck(seed, i + 40)];
    const a = ((i + s1 * 0.7) / n) * Math.PI * 2;
    const h = p.h * (0.66 + s2 * 0.34);
    const lean = (p.w / 2) * (p.frond ? 0.8 + s1 * 0.2 : 0.35 + s1 * 0.65);
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const wide = p.frond ? 0.05 + p.h * 0.05 : 0.012 + p.h * 0.02;
    const root = p.w * 0.1;
    // Along the blade: how far out, how high, how wide.
    const spine = p.frond
      ? ([[0, 0, 0.3], [0.4, 0.86, 1], [0.78, 1, 0.8], [1, 0.72, 0]] as const) // prettier-ignore
      : ([[0, 0, 1], [0.3, 0.6, 0.8], [1, 1, 0]] as const); // prettier-ignore
    const at = (k: number, side: number): V3 => {
      const [o, up, w] = spine[k]!;
      const q = root + lean * o;
      return [x + dx * q - dz * wide * w * side, y + h * up, z + dz * q + dx * wide * w * side];
    };
    const hue = (k: number) => [0, 1, 2].map((c) => foot[c]! + (tip[c]! - foot[c]!) * (spine[k]![1] * 0.55 + spine[k]![0] * 0.45)) as V3;
    const nrm: V3 = [dx * 0.4, 1, dz * 0.4];
    const give = (k: number) => 0.34 * p.h * spine[k]![1] ** 2;
    for (let k = 1; k < spine.length; k++) {
      const [a0, a1, b0, b1] = [at(k - 1, -1), at(k - 1, 1), at(k, -1), at(k, 1)];
      const last = k === spine.length - 1;
      for (const [q, j] of [[a0, k - 1], [a1, k - 1], [b1, k], ...(last ? [] : ([[a0, k - 1], [b1, k], [b0, k]] as const))] as const) out.point(q, nrm, hue(j), give(j)); // prettier-ignore
    }
  }
}

const STEM = new THREE.Color('#5f8f4c');
/** One flower: a stem and a head, near enough to its kind to be known by. */
function writeBloom(out: LeafWriter, p: PropPart, x: number, y: number, z: number, petal: V3, eye: V3): void {
  const seed = p.seed ?? 1;
  const a = speck(seed, 1) * Math.PI * 2;
  const give = 0.3 * p.h;
  const [r, form] = [p.w / 2, p.form ?? 'daisy'];
  const lean = p.h * 0.1;
  const top: V3 = [x + Math.cos(a) * lean, y + p.h, z + Math.sin(a) * lean];
  const stem: V3 = [STEM.r, STEM.g, STEM.b];
  const tri = (pts: readonly V3[], n: V3, c: V3) => pts.forEach((v) => out.point(v, n, c, give));
  const dim = (k: number): V3 => [petal[0] * k, petal[1] * k, petal[2] * k];
  if (form === 'berry') {
    const pole = (k: number): V3 => [x, y + r * k, z];
    for (let i = 0; i < 5; i++) {
      const [b, c] = [(i / 5) * Math.PI * 2, ((i + 1) / 5) * Math.PI * 2];
      const [p0, p1]: V3[] = [[x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(c) * r, y, z + Math.sin(c) * r]]; // prettier-ignore
      const n: V3 = [Math.cos((b + c) / 2), 0.4, Math.sin((b + c) / 2)];
      tri([p0!, p1!, pole(1)], n, dim(1.3));
      tri([p0!, p1!, pole(-1.05)], n, dim(0.75));
    }
    return;
  }
  if (form === 'cap') {
    // A stout stem and a dome on it, darker underneath.
    const ringAt = (q: number, up: number, b: number): V3 => [x + Math.cos(b) * q, y + up, z + Math.sin(b) * q];
    const under = p.h - r * 0.75;
    for (let i = 0; i < 8; i++) {
      const [b, c] = [(i / 8) * Math.PI * 2 + a, ((i + 1) / 8) * Math.PI * 2 + a];
      const n: V3 = [Math.cos(b), 0.7, Math.sin(b)];
      tri([ringAt(r * 0.3, 0, b), ringAt(r * 0.3, 0, c), ringAt(r * 0.22, under, c)], n, eye);
      tri([ringAt(r * 0.3, 0, b), ringAt(r * 0.22, under, c), ringAt(r * 0.22, under, b)], n, eye);
      tri([ringAt(r, under, b), ringAt(r, under, c), ringAt(r * 0.1, under + r * 0.12, c)], [0, -1, 0], [eye[0] * 0.6, eye[1] * 0.6, eye[2] * 0.6]);
      const [o0, o1, i0, i1] = [
        ringAt(r, under, b),
        ringAt(r, under, c),
        ringAt(r * 0.66, under + r * 0.55, b),
        ringAt(r * 0.66, under + r * 0.55, c),
      ];
      tri([o0, o1, i1], n, dim(0.86));
      tri([o0, i1, i0], n, dim(0.92));
      tri([i0, i1, [x, y + p.h, z]], [n[0] * 0.3, 1, n[2] * 0.3], dim(1.04));
    }
    return;
  }
  for (const q of [0, Math.PI / 2]) {
    const [sx, sz] = [Math.cos(q) * 0.009, Math.sin(q) * 0.009];
    for (const [v, g] of [[[x - sx, y, z - sz], 0], [[x + sx, y, z + sz], 0], [top, give]] as const) out.point([...v] as V3, [0, 1, 0], stem, g); // prettier-ignore
  }
  if (form === 'leaf') {
    // Pairs of toothed leaves up the stem, each pair across the one below.
    const pairs = Math.max(4, Math.round(p.h * 9));
    for (let i = 0; i < pairs; i++) {
      const t = (i + 0.7) / pairs;
      const [cx, cy, cz] = [x + (top[0] - x) * t, y + p.h * t, z + (top[2] - z) * t];
      const size = r * (1.12 - t * 0.7);
      for (const side of [0, Math.PI]) {
        const b = a + i * (Math.PI / 2) + side;
        const [dx, dz] = [Math.cos(b), Math.sin(b)];
        const at = (q: number, w: number, up: number): V3 => [cx + dx * size * q - dz * size * w, cy + size * up, cz + dz * size * q + dx * size * w];
        const [foot, l, m, tip] = [at(0, 0, 0), at(0.4, 0.3, 0.12), at(0.4, -0.3, 0.12), at(1, 0, -0.2)];
        tri([foot, l, tip], [dx * 0.3, 1, dz * 0.3], dim(0.86 + t * 0.3));
        tri([foot, tip, m], [dx * 0.3, 1, dz * 0.3], dim(0.74 + t * 0.3));
      }
    }
    return;
  }
  if (form === 'head') {
    // Stalks that part near the top, and one flat top of tiny flowers.
    for (let i = 0; i < 11; i++) {
      const [b, q] = [i * 2.4 + a, Math.sqrt(i / 11) * r];
      const c: V3 = [top[0] + Math.cos(b) * q, top[1] - (q * q) / r / 3.2 + speck(seed, i + 5) * r * 0.1, top[2] + Math.sin(b) * q];
      if (i > 5) tri([[top[0], top[1] - r * 0.9, top[2]], [c[0] - 0.004, c[1], c[2]], [c[0] + 0.004, c[1], c[2]]], [0, 1, 0], stem); // prettier-ignore
      const k = r * 0.3;
      for (let j = 0; j < 4; j++) {
        const [e, f] = [(j / 4) * Math.PI * 2 + b, ((j + 1) / 4) * Math.PI * 2 + b];
        tri([[c[0], c[1] + k * 0.45, c[2]], [c[0] + Math.cos(e) * k, c[1], c[2] + Math.sin(e) * k], [c[0] + Math.cos(f) * k, c[1], c[2] + Math.sin(f) * k]], [Math.cos(e) * 0.4, 1, Math.sin(e) * 0.4], dim(j % 2 ? 1 : 0.9)); // prettier-ignore
      }
    }
    return;
  }
  if (form === 'spike' || form === 'bell') {
    // Little bells round the stem, larger toward the foot.
    const rows = form === 'spike' ? Math.max(4, Math.round(p.h * 9)) : 4;
    const from = form === 'spike' ? 0.42 : 0.62;
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < 3; k++) {
        const t = i / rows;
        const b = k * 2.1 + i * 1.1 + a;
        const size = r * (1.15 - t * 0.75);
        const cy = y + p.h * (from + (1 - from) * t);
        const c: V3 = [x + (top[0] - x) * (cy - y) / p.h, cy, z + (top[2] - z) * (cy - y) / p.h]; // prettier-ignore
        const [dx, dz] = [Math.cos(b), Math.sin(b)];
        const w = size * 0.55;
        tri([[c[0], c[1] + size * 0.4, c[2]], [c[0] + dx * size - dz * w, c[1] - size * 0.5, c[2] + dz * size + dx * w], [c[0] + dx * size + dz * w, c[1] - size * 0.5, c[2] + dz * size - dx * w]], [dx, 0.6, dz], dim(0.84 + t * 0.3)); // prettier-ignore
      }
    return;
  }
  if (form === 'puff') {
    const at = (b: number, up: number): V3 => [
      top[0] + Math.cos(b) * r * Math.cos(up),
      top[1] + r * Math.sin(up),
      top[2] + Math.sin(b) * r * Math.cos(up),
    ];
    for (let i = 0; i < 6; i++) {
      const [b, c] = [(i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2];
      const n: V3 = [Math.cos(b), 0.6, Math.sin(b)];
      tri([at(b, 0.1), at(c, 0.1), at(b, 1.57)], n, dim(1.05));
      tri([at(b, 0.1), at(c, 0.1), at(b, -1.2)], n, eye);
    }
    return;
  }
  const n = form === 'cup' ? 5 : form === 'star' ? 7 : 9;
  // A cup stands up round its middle; the others lie open, tipped toward the light.
  const rise = form === 'cup' ? r * 1.15 : r * 0.22;
  const out_ = form === 'cup' ? 0.82 : 1;
  for (let i = 0; i < n; i++) {
    const b = (i / n) * Math.PI * 2 + a;
    const half = (Math.PI / n) * (form === 'cup' ? 1.15 : 0.86);
    const at = (c: number, q: number, up: number): V3 => [
      top[0] + Math.cos(c) * r * q,
      top[1] - (form === 'cup' ? r * 0.7 : 0) + up,
      top[2] + Math.sin(c) * r * q,
    ];
    const [c0, l, t, m] = [at(b, 0.05, 0), at(b - half, 0.62 * out_, rise * 0.62), at(b, out_, rise), at(b + half, 0.62 * out_, rise * 0.62)];
    const nrm: V3 = [Math.cos(b) * 0.4, 1, Math.sin(b) * 0.4];
    tri([c0, l, t], nrm, dim(i % 2 ? 1 : 0.92));
    tri([c0, t, m], nrm, dim(i % 2 ? 0.96 : 0.88));
  }
  const q = r * (form === 'cup' ? 0.4 : 0.3);
  for (let i = 0; i < 5; i++) {
    const [b, c] = [(i / 5) * Math.PI * 2, ((i + 1) / 5) * Math.PI * 2];
    const cy = top[1] + (form === 'cup' ? r * 0.1 : r * 0.12);
    tri([[top[0], cy + r * 0.2, top[2]], [top[0] + Math.cos(b) * q, cy, top[2] + Math.sin(b) * q], [top[0] + Math.cos(c) * q, cy, top[2] + Math.sin(c) * q]], [0, 1, 0], eye); // prettier-ignore
  }
}

import type { MeshDetailLevel } from '../perf-presets';

const shapes = new Map<string, THREE.BufferGeometry>();
/** The shape a clump is drawn from. There are few, each turned a different way every time. */
function shapeOf(cut: LeafCut, seed: number, detail: MeshDetailLevel): { key: string; make: () => THREE.BufferGeometry } {
  const k = cut === 'broad' ? seed % 2 : 0;
  return { key: `${cut}${k}:${detail}`, make: () => (cut === 'needle' ? skirt(3) : clump(cut, 1.7 + k * 2.3, detail)) };
}

/** Clumps are drawn by the patch this wide (m), to leave out what is outside the picture. */
const PATCH_M = 32;

export interface PlacedSoft {
  p: PropPart;
  x: number;
  y: number;
  z: number;
}
/** Everything soft among some placed parts, as few meshes. */
export function buildSoft(
  list: readonly PlacedSoft[],
  material: THREE.Material,
  hue: (hex: string) => string,
  shadows = true,
  detail: MeshDetailLevel = 'balanced',
): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const known = new Map<string, THREE.Color>();
  const colour = (hex: string) => {
    let c = known.get(hex);
    if (!c) known.set(hex, (c = new THREE.Color(hue(hex))));
    return c;
  };
  const rgb = (hex: string): V3 => {
    const c = colour(hex);
    return [c.r, c.g, c.b];
  };
  const clumps = new Map<string, { shape: THREE.BufferGeometry; at: PlacedSoft[] }>();
  const loose = new LeafWriter();
  for (const it of list) {
    const { p } = it;
    if (p.s === 'blades') writeBlades(loose, p, it.x + p.x, it.y + p.y, it.z + p.z, rgb(p.c), rgb(p.cap ?? p.c));
    else if (p.s === 'bloom') writeBloom(loose, p, it.x + p.x, it.y + p.y, it.z + p.z, rgb(p.c), rgb(p.cap ?? p.c));
    else {
      const { key, make } = shapeOf(p.cut ?? 'broad', p.seed ?? 0, detail);
      const patch = `${key}:${Math.floor(it.x / PATCH_M)}:${Math.floor(it.z / PATCH_M)}`;
      let group = clumps.get(patch);
      if (!group) {
        let shape = shapes.get(key);
        if (!shape) shapes.set(key, (shape = make()));
        clumps.set(patch, (group = { shape, at: [] }));
      }
      group.at.push(it);
    }
  }
  const [m, q, s, v, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
  for (const { shape, at } of clumps.values()) {
    const mesh = new THREE.InstancedMesh(shape, material, at.length);
    at.forEach(({ p, x, y, z }, i) => {
      q.setFromAxisAngle(up, speck(p.seed ?? 0, 3) * Math.PI * 2);
      m.compose(v.set(x + p.x, y + p.y + p.h / 2, z + p.z), q, s.set(p.w, p.h, p.d));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colour(p.c));
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    // The shape belongs to every clump there is.
    mesh.userData.sharedShape = true;
    out.push(mesh);
  }
  if (loose.pos.length) {
    const mesh = new THREE.Mesh(loose.geometry(), material);
    mesh.receiveShadow = true;
    out.push(mesh);
  }
  return out;
}

export interface LeafUniforms {
  /** Seconds, and how hard it blows. */
  uWind: { value: THREE.Vector2 };
  /** Whoever the camera follows, as it sees them; w is how wide a window to open, in metres, or 0 for none. */
  uSee: { value: THREE.Vector4 };
}
export const leafUniforms = (): LeafUniforms => ({ uWind: { value: new THREE.Vector2() }, uSee: { value: new THREE.Vector4() } });

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
/** Bends leaves in the wind, lights both their sides alike, and clears the view to whoever is behind them. */
export function leafShader(shader: Shader, uniforms: LeafUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = `attribute float give;\n${GUST_GLSL}\n${shader.vertexShader}`.replace(
    '#include <project_vertex>',
    /* glsl */ `
    vec4 mvPosition = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      mvPosition = instanceMatrix * mvPosition;
    #endif
    mvPosition = modelMatrix * mvPosition;
    float leafGust = gustAt(mvPosition.xyz);
    mvPosition.xz += vec2(0.9, 0.35) * leafGust * give;
    mvPosition.y -= abs(leafGust) * give * 0.25;
    mvPosition = viewMatrix * mvPosition;
    gl_Position = projectionMatrix * mvPosition;`,
  );
  shader.fragmentShader = `uniform vec4 uSee;\n${shader.fragmentShader}`
    .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
    .replace(
      '#include <clipping_planes_fragment>',
      /* glsl */ `#include <clipping_planes_fragment>
    if (uSee.w > 0.0) {
      vec3 leafAt = -vViewPosition;
      vec2 off = isOrthographic ? leafAt.xy - uSee.xy : leafAt.xy * (uSee.z / leafAt.z) - uSee.xy;
      if (leafAt.z > uSee.z + 0.7) {
        vec2 dot_ = floor(mod(gl_FragCoord.xy, 4.0));
        float grain = fract((dot_.x * 5.0 + dot_.y * 11.0 + dot_.x * dot_.y * 3.0) / 16.0);
        if (smoothstep(uSee.w, uSee.w * 1.5, length(off * vec2(1.0, 0.8))) <= grain * 0.98) discard;
      }
    }`,
    );
}
