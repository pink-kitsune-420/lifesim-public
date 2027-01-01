import * as THREE from 'three';
import { LAMP_FRAGMENT, LAMP_SHINE, lampUniforms, ROOM_SHINE } from './lamp-light';
import { scatter, type WindowLight } from './window-light';
import { boxJoins } from './box-joins';
import { blockOf, Stretches } from './in-view';
import { finishNumber, finishShader, FURNITURE_FINISH, groundShader } from './finish-3d';
import { buildSoft, leafShader, leafUniforms, type PlacedSoft } from './plants-3d';
import type { MeshDetailLevel } from '../perf-presets';
import { isSoft } from './plants';
import { rockFaces, shade, type PropPart } from './prop-parts';
import { surfaceShader } from './surface-3d';
import { hue, type WorldStyle } from './world-style';

/** How the world is shaded, taken from the active art style. */
export interface WorldLook {
  /** Flat stepped tones, matching cel-shaded characters. */
  cel: boolean;
  /** Ink outline colour, or null for none. */
  ink: string | null;
  /** Colours, steps of light and the surface things are painted on. Without one they keep their own colours. */
  style?: WorldStyle;
}

export interface PlacedParts {
  parts: readonly PropPart[];
  x: number;
  y: number;
  z: number;
  /** What it is, for whoever takes the mesh apart again. */
  kind?: string;
  label?: string;
  design?: { readonly name: string };
}

/** What a mesh was made of. */
export interface MeshSource {
  items: readonly PlacedParts[];
  mats: WorldMaterials;
  bevel: number;
  detail: MeshDetailLevel;
}
const SOURCES = new WeakMap<object, MeshSource>();
/** What `buildPartsMesh` made this of: the group it gave, one of the meshes in it, or a copy of either. */
export function sourceOf(o: THREE.Object3D): MeshSource | null {
  const shape = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
  return SOURCES.get(o) ?? (shape && SOURCES.get(shape)) ?? null;
}
/** Nothing to look at, but taken apart it gives the same things as `group`. */
export function standInFor(group: THREE.Object3D): THREE.Group {
  const it = new THREE.Group();
  const from = sourceOf(group);
  if (from) SOURCES.set(it, from);
  return it;
}

type V3 = [number, number, number];

/** Writes solid parts straight into one buffer, so a whole room or city block is a single draw call. */
class PartWriter {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  lines: number[] = [];
  /** Which window each corner belongs to; empty while there are none. */
  readonly panes: number[] = [];
  pane = 0;
  /** What each corner's surface is made of; empty while everything is plain. */
  readonly finishes: number[] = [];
  finish = 0;
  private r = 1;
  private g = 1;
  private b = 1;

  color(hex: string, cache: Map<string, THREE.Color>) {
    let c = cache.get(hex);
    if (!c) cache.set(hex, (c = new THREE.Color(hex)));
    this.r = c.r;
    this.g = c.g;
    this.b = c.b;
  }

  /** A triangle facing away from `inside`; normals default to flat. */
  tri(a: V3, b: V3, c: V3, inside: V3, normals?: [V3, V3, V3]) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) return;
    const flip = nx * (a[0] - inside[0]) + ny * (a[1] - inside[1]) + nz * (a[2] - inside[2]) < 0;
    const s = (flip ? -1 : 1) / len;
    nx *= s;
    ny *= s;
    nz *= s;
    const order: [V3, V3 | undefined][] = flip
      ? [
          [a, normals?.[0]],
          [c, normals?.[2]],
          [b, normals?.[1]],
        ]
      : [
          [a, normals?.[0]],
          [b, normals?.[1]],
          [c, normals?.[2]],
        ];
    for (const [p, n] of order) {
      this.pos.push(p[0], p[1], p[2]);
      if (n) this.nor.push(n[0], n[1], n[2]);
      else this.nor.push(nx, ny, nz);
      this.col.push(this.r, this.g, this.b);
      if (this.tint < 1) this.tints.push(this.tint);
      if (this.pane) this.panes[this.pos.length / 3 - 1] = this.pane;
      if (this.finish) this.finishes[this.pos.length / 3 - 1] = this.finish;
    }
  }

  /** Turn what was written since then about (x, z). */
  turn(pos: number, lines: number, x: number, z: number, a: number) {
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const about = (list: number[], from: number, ox: number, oz: number) => {
      for (let i = from; i < list.length; i += 3) {
        const [dx, dz] = [list[i]! - ox, list[i + 2]! - oz];
        list[i] = ox + dx * cos + dz * sin;
        list[i + 2] = oz + dz * cos - dx * sin;
      }
    };
    about(this.pos, pos, x, z);
    about(this.nor, pos, 0, 0);
    about(this.lines, lines, x, z);
  }

  quad(a: V3, b: V3, c: V3, d: V3, inside: V3) {
    this.tri(a, b, c, inside);
    this.tri(a, c, d, inside);
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bevel: number,
    ink: boolean,
    yaw = 0,
    slant?: Pick<PropPart, 'top' | 'lean'>,
    /** Faces to leave out, see `boxJoins`. */
    buried = 0,
  ) {
    const e = Math.min(bevel, Math.min(w, h, d) * 0.3);
    const cy = yaw ? Math.cos(yaw) : 1;
    const sy = yaw ? Math.sin(yaw) : 0;
    const [tw, td] = slant?.top ?? [w, d];
    const [ox, oz] = slant?.lean ?? [0, 0];
    const at = (sx: number, sySign: number, sz: number, ix: number, iy: number, iz: number): V3 => {
      const up = h / 2 + sySign * (h / 2 - iy * e);
      const t = slant ? up / h : 0;
      const lx = sx * ((w + (tw - w) * t) / 2 - ix * e) + ox * t;
      const lz = sz * ((d + (td - d) * t) / 2 - iz * e) + oz * t;
      return [x + lx * cy + lz * sy, y + up, z + lz * cy - lx * sy];
    };
    const mid: V3 = slant ? at(0, 0, 0, 0, 0, 0) : [x, y + h / 2, z];
    const S = [-1, 1];
    for (const s of S) {
      const side = s > 0 ? 3 : 0;
      if (!(buried & (1 << side))) this.quad(at(s, -1, -1, 0, 1, 1), at(s, 1, -1, 0, 1, 1), at(s, 1, 1, 0, 1, 1), at(s, -1, 1, 0, 1, 1), mid);
      if (!(buried & (2 << side))) this.quad(at(-1, s, -1, 1, 0, 1), at(1, s, -1, 1, 0, 1), at(1, s, 1, 1, 0, 1), at(-1, s, 1, 1, 0, 1), mid);
      if (!(buried & (4 << side))) this.quad(at(-1, -1, s, 1, 1, 0), at(1, -1, s, 1, 1, 0), at(1, 1, s, 1, 1, 0), at(-1, 1, s, 1, 1, 0), mid);
    }
    if (e > 0.004)
      for (const a of S)
        for (const b of S) {
          this.quad(at(-1, a, b, 1, 0, 1), at(1, a, b, 1, 0, 1), at(1, a, b, 1, 1, 0), at(-1, a, b, 1, 1, 0), mid);
          this.quad(at(a, -1, b, 0, 1, 1), at(a, 1, b, 0, 1, 1), at(a, 1, b, 1, 1, 0), at(a, -1, b, 1, 1, 0), mid);
          this.quad(at(a, b, -1, 0, 1, 1), at(a, b, 1, 0, 1, 1), at(a, b, 1, 1, 0, 1), at(a, b, -1, 1, 0, 1), mid);
          for (const c of S) this.tri(at(a, b, c, 0, 1, 1), at(a, b, c, 1, 0, 1), at(a, b, c, 1, 1, 0), mid);
        }
    if (ink && Math.max(w, h, d) > 0.16 && Math.min(w, h, d) > 0.018) {
      const p = (sx: number, sy: number, sz: number): V3 => at(sx, sy, sz, 0.3, 0.3, 0.3);
      for (const a of S)
        for (const b of S) {
          this.lines.push(...p(-1, a, b), ...p(1, a, b), ...p(a, -1, b), ...p(a, 1, b), ...p(a, b, -1), ...p(a, b, 1));
        }
    }
  }

  cylinder(x: number, y: number, z: number, w: number, h: number, d: number, taper: number, ink: boolean, detail: MeshDetailLevel = 'balanced') {
    // Furniture is looked at from close by, and from under its top: rounder, and closed below when it is off the floor.
    const close = this.finish >= FURNITURE_FINISH;
    const n =
      close && detail !== 'low'
        ? Math.max(w, d) > 0.3
          ? 24
          : 12
        : detail === 'high'
          ? Math.max(w, d) > 0.5
            ? 18
            : 10
          : detail === 'low'
            ? Math.max(w, d) > 0.5
              ? 10
              : 6
            : Math.max(w, d) > 0.5
              ? 14
              : 8;
    const mid: V3 = [x, y + h / 2, z];
    const slope = ((1 - taper) * w) / 2 / Math.max(0.01, h);
    const ring = (i: number, top: boolean): V3 => {
      const a = (i / n) * Math.PI * 2;
      const k = top ? taper : 1;
      return [x + (Math.cos(a) * w * k) / 2, y + (top ? h : 0), z + (Math.sin(a) * d * k) / 2];
    };
    const normal = (i: number): V3 => {
      const a = (i / n) * Math.PI * 2;
      const l = Math.hypot(1, slope);
      return [Math.cos(a) / l, slope / l, Math.sin(a) / l];
    };
    for (let i = 0; i < n; i++) {
      const [a, b, c, e] = [ring(i, false), ring(i + 1, false), ring(i + 1, true), ring(i, true)];
      this.tri(a, b, c, mid, [normal(i), normal(i + 1), normal(i + 1)]);
      this.tri(a, c, e, mid, [normal(i), normal(i + 1), normal(i)]);
      this.tri([x, y + h, z], e, c, mid);
      if (close && y > 0.02 && w > 0.09) this.tri([x, y, z], a, b, mid);
      if (ink && w > 0.09) this.lines.push(...e, ...c);
    }
  }

  /** An upright disc, `thick` through its axle, which runs along x or z. */
  private disc(mid: V3, r: number, thick: number, axleX: boolean, detail: MeshDetailLevel, plate = 0) {
    const n = detail === 'high' ? 20 : detail === 'low' ? 9 : 14;
    const spoke = (i: number): V3 => {
      const a = (i / n) * Math.PI * 2;
      return axleX ? [0, Math.sin(a), Math.cos(a)] : [Math.cos(a), Math.sin(a), 0];
    };
    const at = (i: number, side: number): V3 => {
      const [x, y, z] = spoke(i);
      const o = (side * thick) / 2;
      return [mid[0] + x * r + (axleX ? o : 0), mid[1] + y * r, mid[2] + z * r + (axleX ? 0 : o)];
    };
    if (plate) {
      for (let i = 1; i < n - 1; i++) this.tri(at(0, plate), at(i, plate), at(i + 1, plate), mid);
      return;
    }
    for (let i = 0; i < n; i++) {
      const [a, b] = [spoke(i), spoke(i + 1)];
      this.tri(at(i, -1), at(i + 1, -1), at(i + 1, 1), mid, [a, b, b]);
      this.tri(at(i, -1), at(i + 1, 1), at(i, 1), mid, [a, b, a]);
      if (i > 0 && i < n - 1) for (const s of [-1, 1]) this.tri(at(0, s), at(i, s), at(i + 1, s), mid);
    }
  }

  /** `plate` leaves only the face of a wheel that looks that way along its axle. */
  ball(x: number, y: number, z: number, w: number, h: number, d: number, detail: MeshDetailLevel = 'balanced', plate = 0) {
    const mid: V3 = [x, y + h / 2, z];
    // A wheel: a ball flattened sideways. As a disc it gets a rounder rim for no more triangles.
    const across = Math.max(w, d);
    if (h > 0.12 && Math.min(w, d) < h * 0.4 && Math.abs(across - h) < h * 0.05) return this.disc(mid, h / 2, Math.min(w, d), w < d, detail, plate);
    const rows = detail === 'high' ? (w > 0.8 ? 8 : 6) : detail === 'low' ? (w > 0.8 ? 5 : 3) : w > 0.8 ? 6 : 4;
    const cols = detail === 'high' ? (w > 0.8 ? 12 : 9) : detail === 'low' ? (w > 0.8 ? 8 : 5) : w > 0.8 ? 10 : 6;
    const n = (r: number, c: number): V3 => {
      const v = (r / rows) * Math.PI;
      const u = (c / cols) * Math.PI * 2;
      return [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
    };
    const p = (q: V3): V3 => [mid[0] + (q[0] * w) / 2, mid[1] + (q[1] * h) / 2, mid[2] + (q[2] * d) / 2];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const [a, b, e, f] = [n(r, c), n(r, c + 1), n(r + 1, c + 1), n(r + 1, c)];
        this.tri(p(a), p(b), p(e), mid, [a, b, e]);
        this.tri(p(a), p(e), p(f), mid, [a, e, f]);
      }
  }

  /** A tapering bough, set over toward its tip. */
  limb(x: number, y: number, z: number, p: PropPart, detail: MeshDetailLevel = 'balanced') {
    const [dx, dz] = p.lean ?? [0, 0];
    const n = detail === 'high' ? (p.w > 0.12 ? 7 : 4) : detail === 'low' ? (p.w > 0.12 ? 4 : 3) : p.w > 0.12 ? 5 : 4;
    const [r0, r1] = [p.w / 2, (p.w * (p.taper ?? 1)) / 2];
    // Rings square to the way it grows.
    const len = Math.hypot(dx, p.h, dz) || 1;
    // Across it: sideways, but where it lies flat along z.
    const up = Math.hypot(dx, p.h);
    const u: V3 = up < 1e-6 ? [1, 0, 0] : [p.h / up, -dx / up, 0];
    const w: V3 = [(u[1] * dz - u[2] * p.h) / len, (u[2] * dx - u[0] * dz) / len, (u[0] * p.h - u[1] * dx) / len];
    const out = (i: number): V3 => {
      const a = (i / n) * Math.PI * 2;
      return [u[0] * Math.cos(a) + w[0] * Math.sin(a), u[1] * Math.cos(a) + w[1] * Math.sin(a), u[2] * Math.cos(a) + w[2] * Math.sin(a)];
    };
    const at = (o: V3, r: number, t: number): V3 => [x + dx * t + o[0] * r, y + p.h * t + o[1] * r, z + dz * t + o[2] * r];
    const mid: V3 = [x + dx / 2, y + p.h / 2, z + dz / 2];
    for (let i = 0; i < n; i++) {
      const [a, b] = [out(i), out(i + 1)];
      this.tri(at(a, r0, 0), at(b, r0, 0), at(b, r1, 1), mid, [a, b, b]);
      this.tri(at(a, r0, 0), at(b, r1, 1), at(a, r1, 1), mid, [a, b, a]);
      if (r1 > 0.02) this.tri(at(a, r1, 1), at(b, r1, 1), [x + dx, y + p.h, z + dz], mid);
      // What grows stands on its foot. What lies on its side shows it.
      if (p.w > 0.12 && p.h < len * 0.3) this.tri(at(a, r0, 0), at(b, r0, 0), [x, y, z], mid);
    }
  }

  rock(p: PropPart, x: number, y: number, z: number, ink: boolean, colour: (hex: string) => void) {
    const mid: V3 = [x + (p.lean?.[0] ?? 0) * 0.4, y + p.h * 0.4, z + (p.lean?.[1] ?? 0) * 0.4];
    for (const f of rockFaces(p)) {
      colour(f.up && p.cap ? p.cap : shade(p.c, Math.round((f.tone + (f.up ? 0.08 : 0)) * 25) / 25));
      const [a, b, c] = f.pts.map((q): V3 => [x + q[0], y + q[1], z + q[2]]) as [V3, V3, V3];
      this.tri(a, b, c, mid);
      // The outline follows the edges between one face and the next going up, not every crack.
      if (ink && f.up) this.lines.push(...a, ...b);
    }
  }

  gable(x: number, y: number, z: number, w: number, h: number, d: number, ink: boolean, across = false) {
    const mid: V3 = [x, y + h * 0.3, z];
    // Along the ridge, up, and across it.
    const [long, deep] = across ? [d / 2, w / 2] : [w / 2, d / 2];
    const at = (l: number, up: number, o: number): V3 => (across ? [x + o * deep, y + up, z + l * long] : [x + l * long, y + up, z + o * deep]);
    const [a, b, c, e] = [at(-1, 0, 1), at(1, 0, 1), at(1, 0, -1), at(-1, 0, -1)];
    const [t0, t1] = [at(-1, h, 0), at(1, h, 0)];
    this.quad(a, b, t1, t0, mid);
    this.quad(e, c, t1, t0, mid);
    this.quad(a, b, c, e, mid);
    this.tri(a, e, t0, mid);
    this.tri(b, c, t1, mid);
    if (ink) this.lines.push(...a, ...b, ...t0, ...t1, ...a, ...t0, ...b, ...t1, ...e, ...t0, ...c, ...t1);
  }

  patch(points: readonly [number, number][], ox: number, y: number, oz: number) {
    const contour = points.map(([a, b]) => new THREE.Vector2(a, b));
    const below: V3 = [ox + (points[0]?.[0] ?? 0), y - 1, oz + (points[0]?.[1] ?? 0)];
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const v = (q: number): V3 => [ox + points[q]![0], y, oz + points[q]![1]];
      this.tri(v(i!), v(j!), v(k!), below);
    }
  }

  /** How much of each glass corner one sees. */
  tint = 1;
  private readonly tints: number[] = [];

  /** `clear`: see-through, each part as much as it says. */
  geometry(clear = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (clear) {
      const rgba = new Float32Array((this.col.length / 3) * 4);
      for (let i = 0; i < this.tints.length; i++) rgba.set([this.col[i * 3]!, this.col[i * 3 + 1]!, this.col[i * 3 + 2]!, this.tints[i]!], i * 4);
      g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    } else g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    // Without it the shader reads 0: no window.
    if (this.panes.length) {
      const panes = new Float32Array(this.pos.length / 3);
      this.panes.forEach((v, i) => (panes[i] = v));
      g.setAttribute('aPane', new THREE.BufferAttribute(panes, 1));
    }
    if (this.finishes.length) {
      const finishes = new Float32Array(this.pos.length / 3);
      this.finishes.forEach((v, i) => (finishes[i] = v));
      g.setAttribute('aFinish', new THREE.BufferAttribute(finishes, 1));
    }
    return g;
  }
}

/** Materials shared by everything in the world scene. */
export interface WorldMaterials {
  solid: THREE.Material;
  /** Lit solid material with object-local surface noise (for moving vehicles, animals, and dynamic props). */
  solidLocal: THREE.Material;
  /** What lies flat underfoot. */
  ground: THREE.Material;
  glow: THREE.MeshBasicMaterial;
  /** Translucent see-through window glass. */
  glass: THREE.MeshStandardMaterial;
  /** Leaves, blades and flowers. */
  leaf: THREE.Material;
  /** Smoke and steam, see `PropPart.smoke`. */
  smoke: THREE.MeshBasicMaterial;
  smokeShade: THREE.MeshDepthMaterial;
  ink: THREE.LineBasicMaterial | null;
  /** Let any other world material (floors, walls) share the same ambient lift. */
  lift<T extends THREE.Material>(material: T, painted?: boolean): T;
  /** What the art style makes of a colour, for whatever writes its own. */
  hue(hex: string): string;
  readonly style: WorldStyle | undefined;
  /** Floors, walls and trim, made once and kept: rebuilding them at every doorway makes the browser recompile shaders. */
  surface(key: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial;
  /** 0 = deep night, 1 = midday. Indoors the lamps keep things readable. */
  setLight(daylight01: number, indoors: boolean): void;
  /** Which windows have a light on. */
  setWindows(light: WindowLight): void;
  /** What the wind is doing to leaves and grass: seconds, and 0 for still to 2 for a storm. */
  setWind(seconds: number, force: number): void;
  /** Open leaves up in front of whoever the camera follows; `radius` 0 leaves them be. Call it once the camera is in place. */
  seeThrough(camera: THREE.Camera, at: { x: number; y: number; z: number }, radius: number): void;
  dispose(): void;
}

/**
 * The steps of light of a style, 0 to 255 from the shade up, written out. It gives what looking them up in a picture
 * would, without the looking up, which costs a slow graphics card more than all the rest of the light.
 */
const stepsOfLight = (steps: readonly number[]) => /* glsl */ `
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
  float lit = ( dot( normal, lightDirection ) * 0.5 + 0.5 ) * ${steps.length.toFixed(1)};
  float tone = ${(steps[0]! / 255).toFixed(6)};
${steps
  .slice(1)
  .map((v, i) => `  tone = lit >= ${(i + 1).toFixed(1)} ? ${(v / 255).toFixed(6)} : tone;`)
  .join('\n')}
  return vec3( tone );
}`;

/** What a tinted window mirrors of the sky: two soft slanting stripes, that slide over it as either goes by. */
const GLINT = /* glsl */ `
  if ( vColor.a > 0.3 ) {
    vec3 glassAt = ( -vViewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
    float stripe = fract( ( glassAt.x + glassAt.z * 0.8 + glassAt.y * 1.1 ) / 1.9 );
    float glint = smoothstep( 0.2, 0.24, stripe ) * ( 1.0 - smoothstep( 0.42, 0.46, stripe ) );
    glint = max( glint, smoothstep( 0.5, 0.53, stripe ) * ( 1.0 - smoothstep( 0.56, 0.59, stripe ) ) );
    outgoingLight += vec3( 0.32, 0.36, 0.4 ) * glint * uUnlit;
    diffuseColor.a += glint * 0.14;
  }`;

/**
 * Every lump of smoke is a disc that faces whoever looks: thick in the middle, gone at the edge, a little darker below.
 * Drawn many at once, each puff says how much of it is left. As a shadow (`cast`) it faces the light instead.
 */
const smokeShader =
  (cast: boolean) =>
  (shader: { vertexShader: string; fragmentShader: string }): void => {
    shader.vertexShader = `attribute vec3 aPuff;\nvarying vec2 vPuff;\nvarying float vLeft;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      /* glsl */ `vPuff = aPuff.xy;
  vLeft = 1.0;
  vec4 mvPosition = vec4( transformed, 1.0 );
  float puffSize = aPuff.z;
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
    puffSize *= length( instanceMatrix[ 0 ].xyz );
  #endif
  #ifdef USE_INSTANCING_COLOR
    vColor.rgb = color.rgb;
    vLeft = instanceColor.r;
  #endif
  mvPosition = modelViewMatrix * mvPosition;
  mvPosition.xy += aPuff.xy * puffSize;
  gl_Position = projectionMatrix * mvPosition;`,
    );
    shader.fragmentShader = `varying vec2 vPuff;\nvarying float vLeft;\n${shader.fragmentShader}`.replace(
      cast ? '#include <map_fragment>' : '#include <opaque_fragment>',
      cast
        ? 'if ( length( vPuff ) > 0.8 ) discard;'
        : /* glsl */ `outgoingLight *= 0.93 + 0.07 * vPuff.y;
  diffuseColor.a = ( 1.0 - smoothstep( 0.3, 1.0, length( vPuff ) ) ) * 0.62 * vLeft;
  #include <opaque_fragment>`,
    );
  };
/** The discs of some lumps of smoke: at each corner the middle of its lump, and which corner of how large a square it is. */
function smokeShape(lumps: readonly { x: number; y: number; z: number; r: number; c: THREE.Color }[]): THREE.BufferGeometry {
  const [pos, puff, col]: [number[], number[], number[]] = [[], [], []];
  for (const { x, y, z, r, c } of lumps)
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      pos.push(x, y, z);
      puff.push(u, v, r);
      col.push(c.r, c.g, c.b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPuff', new THREE.Float32BufferAttribute(puff, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Round its lumps and not just their middles.
  g.computeBoundingSphere();
  g.boundingSphere!.radius += Math.max(...lumps.map((l) => l.r));
  return g;
}

/** A lit window: seen through, but with the room behind it glowing. */
const PANE_SHINE = /* glsl */ `
  float paneLit = vPane > 0.0 ? smoothstep( vPane - 0.015, vPane + 0.015, uPane.a ) : 0.0;
  if ( vPane > 0.0 ) outgoingLight *= uUnlit;
  outgoingLight = mix( outgoingLight, uPane.rgb * ( 0.8 + 0.2 * fract( vPane * 7.3 ) ), paneLit * 0.94 );
  diffuseColor.a = mix( diffuseColor.a, max( diffuseColor.a, 0.7 ), paneLit );`;

export function createWorldMaterials(look: WorldLook): WorldMaterials {
  const ambient = { value: new THREE.Color(0.4, 0.4, 0.4) };
  let ramp: THREE.DataTexture | null = null;
  const { style } = look;
  const steps = style?.ramp.length ? style.ramp : [118, 190, 255];
  const surface = surfaceShader(style);
  const surfaceLocal = surfaceShader(style, { localSpace: true });
  const wind = leafUniforms();
  const unlit = { value: 1 };
  const pane = { value: new THREE.Vector4(1, 0.8, 0.5, 0) };
  const lift = <T extends THREE.Material>(
    material: T,
    painted = false,
    leafy = false,
    localSpace = false,
    paned = false,
    flat = false,
    tinted = false,
  ): T => {
    // Rooms need more bounce light than the character rig's studio lighting gives them.
    const activeSurface = localSpace ? surfaceLocal : surface;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uWorldAmbient = ambient;
      Object.assign(shader.uniforms, lampUniforms);
      shader.fragmentShader = `uniform vec3 uWorldAmbient;\n${LAMP_FRAGMENT}\n${shader.fragmentShader}`.replace(
        '#include <opaque_fragment>',
        `outgoingLight += diffuseColor.rgb * uWorldAmbient;\n${flat ? ROOM_SHINE : LAMP_SHINE}\n${paned ? PANE_SHINE : ''}\n${tinted ? GLINT : ''}\n#include <opaque_fragment>`,
      );
      if ((material as THREE.Material as THREE.MeshToonMaterial).isMeshToonMaterial)
        shader.fragmentShader = shader.fragmentShader.replace('#include <gradientmap_pars_fragment>', stepsOfLight(steps));
      if (paned) {
        shader.uniforms.uPane = pane;
        shader.uniforms.uUnlit = unlit;
        shader.vertexShader = `attribute float aPane;\nvarying float vPane;\n${shader.vertexShader}`.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvPane = aPane;',
        );
        shader.fragmentShader = `uniform vec4 uPane;\nuniform float uUnlit;\nvarying float vPane;\n${shader.fragmentShader}`;
      }
      // Only what stands still: on something moving the courses would slide.
      if (paned && painted) finishShader(shader);
      if (flat) groundShader(shader);
      if (painted) activeSurface?.apply(shader);
      if (leafy) leafShader(shader, wind);
    };
    material.userData.lampLit = true;
    material.customProgramCacheKey = () =>
      `world-ambient:${steps.join()}${paned ? ':pane' : ''}${tinted ? ':tint' : ''}${paned && painted ? ':finish' : ''}${flat ? ':ground' : ''}${painted && activeSurface ? `:${activeSurface.key}` : ''}${leafy ? ':leaf' : ''}`;
    return material;
  };
  let solid: THREE.Material;
  let solidLocal: THREE.Material;
  let ground: THREE.Material;
  let leaf: THREE.Material;
  if (look.cel) {
    ramp = new THREE.DataTexture(new Uint8Array(steps), steps.length, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
    solid = lift(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }), true, false, false, true);
    solidLocal = lift(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }), true, false, true);
    ground = lift(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }), true, false, false, false, true);
    leaf = lift(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, side: THREE.DoubleSide }), true, true);
  } else {
    solid = lift(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), true, false, false, true);
    solidLocal = lift(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), true, false, true);
    ground = lift(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), true, false, false, false, true);
    leaf = lift(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }), true, true);
  }
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glass = lift(
    new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.06, metalness: 0.05, depthWrite: false }),
    false,
    false,
    false,
    true,
    false,
    true,
  );
  const smoke = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  smoke.onBeforeCompile = smokeShader(false);
  smoke.customProgramCacheKey = () => 'world-smoke';
  const smokeShade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  smokeShade.onBeforeCompile = smokeShader(true);
  smokeShade.customProgramCacheKey = () => 'world-smoke-shade';
  // Lines are always one pixel wide here, so a heavy pen is a dark one.
  const press = Math.max(0.55, Math.min(1.7, style?.pen ? 0.4 + style.pen.width * 0.6 : 1));
  const ink = look.ink ? new THREE.LineBasicMaterial({ color: look.ink, transparent: true, opacity: 0.55 }) : null;
  const seen = new THREE.Vector3();
  const surfaces = new Map<string, THREE.MeshStandardMaterial>();
  return {
    solid,
    solidLocal,
    ground,
    leaf,
    glow,
    glass,
    smoke,
    smokeShade,
    ink,
    lift,
    style,
    hue: (hex) => hue(style, hex),
    surface(key, make) {
      let m = surfaces.get(key);
      if (!m) surfaces.set(key, (m = lift(make(), true)));
      return m;
    },
    setLight(daylight01, indoors) {
      const k = indoors ? 0.3 + daylight01 * 0.16 : 0.1 + daylight01 * 0.5;
      const cool = indoors ? 0.02 : (1 - daylight01) * 0.2;
      ambient.value.setRGB(k * (indoors ? 1.06 : 1 - cool), k, k * (indoors ? 0.92 : 1 + cool * 2.4));
      unlit.value = indoors ? 1 : 0.4 + 0.6 * Math.min(1, daylight01 / 0.6);
      smoke.color.setScalar(0.3 + 0.7 * Math.min(1, daylight01 / 0.6));
      glow.color.setScalar(0.82 + (1 - daylight01) * 0.5);
      if (ink) ink.opacity = Math.min(1, (0.34 + daylight01 * 0.24) * press);
    },
    setWindows({ share, colour }) {
      const { r, g, b } = new THREE.Color(colour);
      pane.value.set(r, g, b, share);
    },
    setWind(seconds, force) {
      wind.uWind.value.set(seconds, force);
    },
    seeThrough(camera, at, radius) {
      if (radius > 0) {
        camera.updateMatrixWorld();
        seen.set(at.x, at.y, at.z).applyMatrix4(camera.matrixWorldInverse);
      }
      wind.uSee.value.set(seen.x, seen.y, seen.z, radius);
    },
    dispose() {
      solid.dispose();
      solidLocal.dispose();
      ground.dispose();
      leaf.dispose();
      glow.dispose();
      glass.dispose();
      smoke.dispose();
      smokeShade.dispose();
      ink?.dispose();
      ramp?.dispose();
      for (const m of surfaces.values()) {
        m.map?.dispose();
        m.dispose();
      }
      surfaces.clear();
    },
  };
}

/** The faces to leave out of something flat on a wall of a building that stands round its own middle. */
const allButOuter = (p: PropPart): number => 63 & ~(p.w < p.d ? (p.x > 0 ? 8 : 1) : p.z > 0 ? 32 : 4);

/** The same things with neighbours after each other. */
function byBlock<T extends { x: number; z: number }>(list: readonly T[], x = 0, z = 0): readonly T[] {
  if (list.length < 2) return list;
  const at = new Map(list.map((it) => [it, blockOf(it.x + x, it.z + z)]));
  return [...list].sort((a, b) => at.get(a)! - at.get(b)!);
}
/** Something of this many parts is large enough to be seen only in part: the ground, or a building one stands in. */
const LARGE = 60;

/** How much one sees of a window pane that doesn't say. */
const CLEAR = 0.18;
/** A shell of glass has sides only, see `boxJoins`. */
const TOP_AND_FOOT = 18;

/** Merge placed parts into at most three meshes: lit solids, glowing surfaces and ink lines. */
export function buildPartsMesh(
  items: readonly PlacedParts[],
  mats: WorldMaterials,
  opts: { bevel?: number; shadows?: boolean; ink?: boolean; localSpace?: boolean; detail?: MeshDetailLevel; ground?: boolean } = {},
): THREE.Group {
  const { bevel = 0, shadows = true, ink = true, localSpace = false, detail = 'balanced' } = opts;
  const solid = new PartWriter();
  const glow = new PartWriter();
  const glass = new PartWriter();
  const smoke: Parameters<typeof smokeShape>[0][number][] = [];
  // One pen for all of it.
  glow.lines = solid.lines;
  const colors = new Map<string, THREE.Color>();
  const lines = ink && !!mats.ink;
  const soft: PlacedSoft[] = [];
  // What stands still is written block by block, to draw only what is in view.
  const still = !localSpace && !bevel;
  const spans = still ? { solid: new Stretches(), ink: new Stretches(), glow: new Stretches(), glass: new Stretches() } : null;
  for (const item of still ? byBlock(items) : items) {
    const large = !!spans && items.length === 1 && item.parts.length > LARGE;
    const parts = large ? byBlock(item.parts, item.x, item.z) : item.parts;
    const joins = localSpace || bevel || !ink ? null : boxJoins(parts);
    const note = (at: { x: number; z: number }) => {
      const block = blockOf(at.x, at.z);
      spans!.solid.note(block, solid.pos);
      spans!.ink.note(block, solid.lines);
      spans!.glow.note(block, glow.pos);
      spans!.glass.note(block, glass.pos);
    };
    for (const [i, p] of parts.entries()) {
      if (large && i) note({ x: item.x + parts[i - 1]!.x, z: item.z + parts[i - 1]!.z });
      if (isSoft(p)) {
        soft.push({ p, x: item.x, y: item.y, z: item.z });
        continue;
      }
      if (p.smoke) {
        smoke.push({ x: item.x + p.x, y: item.y + p.y + p.h / 2, z: item.z + p.z, r: p.w / 2, c: new THREE.Color(mats.hue(p.c)) });
        continue;
      }
      const out = p.glass ? glass : p.glow ? glow : solid;
      out.color(mats.hue(p.c), colors);
      if (p.glass) glass.tint = p.glass === true ? CLEAR : p.glass;
      // The same kind of house up the road keeps other hours.
      out.pane = p.pane ? scatter(p.pane * 97 + Math.round(item.x) * 3 + Math.round(item.z) * 7) : 0;
      out.finish = finishNumber(p.finish, p);
      const x = item.x + p.x;
      const y = item.y + p.y;
      const z = item.z + p.z;
      const from = p.yaw && p.s !== 'box' ? [out.pos.length, out.lines.length] : null;
      if (p.s === 'box') {
        const join = joins?.[i];
        const outline = p.flush ? [] : join?.outline;
        out.box(
          x,
          y,
          z,
          p.w,
          p.h,
          p.d,
          p.sharp ? 0 : bevel,
          lines && !outline,
          p.yaw ?? 0,
          p.top || p.lean ? p : undefined,
          p.flush ? allButOuter(p) : p.glass && p.top ? TOP_AND_FOOT : join?.buried,
        );
        if (lines && outline && Math.max(p.w, p.h, p.d) > 0.16 && Math.min(p.w, p.h, p.d) > 0.018)
          for (let k = 0; k < outline.length; k += 3) out.lines.push(item.x + outline[k]!, item.y + outline[k + 1]!, item.z + outline[k + 2]!);
      } else if (p.s === 'cyl') out.cylinder(x, y, z, p.w, p.h, p.d, p.taper ?? 1, lines, detail);
      else if (p.s === 'ball') out.ball(x, y, z, p.w, p.h, p.d, detail, p.sharp ? Math.sign(p.w < p.d ? p.x : p.z) : 0);
      else if (p.s === 'limb') out.limb(x, y, z, p, detail);
      else if (p.s === 'gable') out.gable(x, y, z, p.w, p.h, p.d, lines, p.across);
      else if (p.s === 'rock') out.rock(p, x, y, z, lines, (hex) => out.color(mats.hue(hex), colors));
      else if (p.pts) out.patch(p.pts, x, y, z);
      if (from) out.turn(from[0]!, from[1]!, x, z, p.yaw!);
    }
    const last = parts[parts.length - 1];
    if (spans && last) note(large ? { x: item.x + last.x, z: item.z + last.z } : item);
  }
  const group = new THREE.Group();
  if (solid.pos.length) {
    const mesh = new THREE.Mesh(solid.geometry(), localSpace ? mats.solidLocal : opts.ground ? mats.ground : mats.solid);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    spans?.solid.watch(mesh);
    group.add(mesh);
  }
  if (soft.length) for (const m of buildSoft(soft, mats.leaf, mats.hue, shadows, detail)) group.add(m);
  if (glow.pos.length) {
    const lit = new THREE.Mesh(glow.geometry(), mats.glow);
    spans?.glow.watch(lit);
    group.add(lit);
  }
  if (glass.pos.length) {
    const gm = new THREE.Mesh(glass.geometry(true), mats.glass);
    // Whoever sits behind tinted glass is drawn first.
    if (glass.tint > CLEAR) gm.renderOrder = 3;
    spans?.glass.watch(gm);
    gm.castShadow = false;
    gm.receiveShadow = false;
    group.add(gm);
  }
  if (smoke.length) {
    const puffs = new THREE.Mesh(smokeShape(smoke), mats.smoke);
    puffs.renderOrder = 4;
    puffs.userData.smoke = true;
    puffs.castShadow = shadows;
    puffs.customDepthMaterial = mats.smokeShade;
    group.add(puffs);
  }
  const strokes = solid.lines;
  if (lines && strokes.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(strokes, 3));
    const drawn = new THREE.LineSegments(g, mats.ink!);
    spans?.ink.watch(drawn);
    group.add(drawn);
  }
  // Only what is its own: one clump of leaves is the shape of every other.
  const source: MeshSource = { items, mats, bevel, detail };
  SOURCES.set(group, source);
  for (const o of group.children) if (!o.userData.sharedShape) SOURCES.set((o as THREE.Mesh).geometry, source);
  return group;
}

/** Free a group's geometry. Materials belong to `WorldMaterials`. */
export function disposeParts(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o.userData.sharedShape) (o as THREE.InstancedMesh).dispose();
    else (o as THREE.Mesh).geometry?.dispose?.();
  });
}
