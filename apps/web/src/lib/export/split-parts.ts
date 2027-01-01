import * as THREE from 'three';
import { buildPartsMesh, disposeParts, sourceOf, type MeshSource, type PlacedParts } from '../world/prop-mesh';
import type { PropPart } from '../world/prop-parts';
import { ExportMaterials, leafUv, surfaceUvs } from './export-materials';
import { finishFrom } from '../world/finish-3d';

// The game draws a whole street as one mesh. Here it is taken apart again into the things it was made of, each built anew
// by itself: whole on all sides, standing at its own foot, and called what it is.

/** Where a piece belongs in the file. */
export type PieceSort = 'structure' | 'furniture' | 'vehicle';

export interface Piece {
  name: string;
  sort: PieceSort;
  /** The building or vehicle it is a part of, where there are more parts. */
  of?: { name: string; item: PlacedParts };
  mesh: THREE.Mesh;
}

export interface SplitOptions {
  materials: ExportMaterials;
  /** Only what lies this near to `at`, both as the mesh itself counts. */
  near?: { at: { x: number; z: number }; radius: number };
  /** All of it is this, whatever it is called. */
  sort?: PieceSort;
  /** Keeps what was made, to throw it away later. */
  shapes: THREE.BufferGeometry[];
}

/** What a piece is called that nobody has a word for. */
export const NAMELESS = 'Thing';
/** Said letter by letter. */
const LETTERS = /\b(tv|pc|atm|ac|led)\b/gi;
/** 'coffee-table' as one would write it. */
export const plainName = (kind: string): string => {
  const s = kind
    .replace(/[-_:/.]+/g, ' ')
    .trim()
    .replace(LETTERS, (w) => w.toUpperCase());
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : NAMELESS;
};

const STOREYS = ['Ground floor', 'First floor', 'Second floor', 'Third floor'];
const storey = (level: number) => (level < 0 ? (level === -1 ? 'Basement' : `Basement ${-level}`) : (STOREYS[level] ?? `Floor ${level}`));
const side = (x = 0, z = 0) => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east ' : 'west ') : z ? (z > 0 ? 'south ' : 'north ') : '');

const ROOFING = new Set(['tiles', 'slate', 'thatch', 'seamed']);
const GROUND: Record<string, string> = { asphalt: 'Road', flags: 'Pavement', setts: 'Cobbles', earth: 'Path', brick: 'Brick paving' };
const VEHICLES = new Set(['car', 'scooter', 'bicycle', 'motorbike', 'cart', 'wagon', 'boat', 'ride', 'rover']);
/** What belongs to the room itself. */
const FIXED = new Set(['door', 'door-frame', 'trim', 'window']);
/** Puffs and lights that come and go. */
const PASSING = /^(puff|light|smoke|steam|jet)$/;

/** What the parts of a building are called. `half`: how far its outer walls are from its middle. */
const structure = (p: PropPart, half: { x: number; z: number }): string => {
  const at = p.houseLayer;
  if (at) {
    if (at.role === 'roof') return 'Roof';
    if (at.role === 'base') return 'Foundation';
    if (at.role === 'stair') return `${storey(at.level)} - stairs`;
    if (at.role === 'floor') return `${storey(at.level)} - floor`;
    if (!at.ext) return `${storey(at.level)} - inner walls`;
    const [x, z] = at.outNx || at.outNz ? [at.outNx ?? 0, at.outNz ?? 0] : [p.x / half.x, p.z / half.z];
    return `${storey(at.level)} - ${side(x, z)}wall`;
  }
  if (p.board) return 'Sign';
  if (p.pane || p.glass) return 'Windows';
  return p.s === 'gable' || p.laid || (p.finish && ROOFING.has(p.finish)) ? 'Roof' : 'Walls';
};

/** What each part of a vehicle is called. Everything that turns with a wheel goes with it. */
function rideNames(parts: readonly PropPart[]): (p: PropPart) => string {
  const thin = (p: PropPart): 'x' | 'z' | null => {
    if ((p.s !== 'ball' && p.s !== 'cyl') || p.h < 0.3 || p.y > 0.35) return null;
    const round = (across: number, thick: number) => thick < p.h * 0.55 && Math.abs(p.h - across) < p.h * 0.06;
    return round(p.d, p.w) ? 'x' : round(p.w, p.d) ? 'z' : null;
  };
  const tyres = parts.filter(thin).sort((a, b) => b.h - a.h);
  // It may stand across: its wheels are thin the way its axles run, and its red lights are behind.
  const axle = tyres[0] ? thin(tyres[0])! : 'x';
  const along = (p: PropPart) => (axle === 'x' ? p.z : p.x);
  const red = parts.filter((p) => p.glow && /^#[c-f].[0-5].[0-5]/i.test(p.c));
  const ahead = red.reduce((n, p) => n + along(p), 0) > 0 ? -1 : 1;
  const on = (p: PropPart) => ahead * along(p);
  const left = (p: PropPart) => (axle === 'x' ? ahead * p.x : -ahead * p.z);
  const thick = (p: PropPart) => (axle === 'x' ? p.w : p.d);
  const wheels: { left: number; up: number; on: number; r: number; name: string }[] = [];
  const holds = (w: (typeof wheels)[number], p: PropPart, aside: number) =>
    Math.abs(w.left - left(p)) < aside && Math.hypot(w.up - p.y - p.h / 2, w.on - on(p));
  for (const p of tyres) {
    if (thin(p) !== axle) continue;
    if (wheels.some((w) => { const off = holds(w, p, 0.3); return off !== false && off < w.r; })) continue; // prettier-ignore
    wheels.push({ left: left(p), up: p.y + p.h / 2, on: on(p), r: p.h / 2, name: '' });
  }
  const rows = [...new Set(wheels.map((w) => Math.round(w.on * 10)))].sort((a, b) => b - a);
  for (const w of wheels) {
    const row = rows.indexOf(Math.round(w.on * 10));
    const end = rows.length === 1 ? '' : row === 0 ? 'front ' : row === rows.length - 1 ? 'back ' : `middle ${rows.length > 3 ? `${row} ` : ''}`;
    w.name = `Wheel ${end}${Math.abs(w.left) < 0.12 ? '' : w.left > 0 ? 'left' : 'right'}`.trim();
  }
  return (p) => {
    const reach = Math.max(p.h, axle === 'x' ? p.d : p.w) / 2;
    const wheel = wheels.find((w) => {
      const off = thick(p) < 0.4 && holds(w, p, 0.25);
      return off !== false && off + reach < w.r * 1.12 + 0.02;
    });
    return wheel?.name ?? (p.glass ? 'Windows' : p.glow ? 'Lights' : 'Body');
  };
}

export interface Plan {
  name: string;
  sort: PieceSort;
  of?: { name: string; item: PlacedParts };
  item: PlacedParts;
  parts: PropPart[];
  ground?: true;
  /** It turns about its middle. */
  centred?: boolean;
}

/**
 * Where two roads cross, both lie at the same height. The game draws one after the other; elsewhere they would flicker, so
 * each lies a millimetre over what it covers.
 */
function layered(parts: readonly PropPart[]): PropPart[] {
  const under: { x0: number; x1: number; z0: number; z1: number; top: number }[] = [];
  return parts.map((p) => {
    const [xs, zs] = p.pts ? [p.pts.map((q) => p.x + q[0]), p.pts.map((q) => p.z + q[1])] : [[p.x - p.w / 2, p.x + p.w / 2], [p.z - p.d / 2, p.z + p.d / 2]]; // prettier-ignore
    const at = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), top: p.y + p.h };
    let lift = 0;
    for (const u of under)
      if (Math.abs(u.top - at.top - lift) < 0.0009 && u.x0 < at.x1 - 0.01 && u.x1 > at.x0 + 0.01 && u.z0 < at.z1 - 0.01 && u.z1 > at.z0 + 0.01)
        lift = u.top - at.top + 0.001;
    at.top += lift;
    under.push(at);
    return lift ? { ...p, y: p.y + lift } : p;
  });
}

const AXES = ['x', 'y', 'z'] as const;
/**
 * Boxes in one thing often share a side: the foot of a sofa and its arm, a frame and its wall. The game draws whichever came
 * first; elsewhere the two fight and show up black. So the later one is half a millimetre further in.
 */
function apart(parts: readonly PropPart[]): readonly PropPart[] {
  type Box = Record<(typeof AXES)[number], [number, number]>;
  const STEP = 0.0005;
  // By where a side lies: which way it faces, and how far along, in steps.
  const sides = new Map<string, Box[]>();
  return parts.map((p) => {
    if (p.s !== 'box' || p.yaw || p.lean || p.top || p.smoke) return p;
    const box: Box = { x: [p.x - p.w / 2, p.x + p.w / 2], y: [p.y, p.y + p.h], z: [p.z - p.d / 2, p.z + p.d / 2] };
    let moved = false;
    AXES.forEach((axis, i) => {
      const [u, v] = [AXES[(i + 1) % 3]!, AXES[(i + 2) % 3]!];
      for (const end of [0, 1] as const) {
        const at = (cell: number) => sides.get(`${axis}${end}${cell}`) ?? [];
        const taken = () => {
          const cell = Math.round(box[axis][end] / STEP);
          return [cell - 1, cell, cell + 1].some((c) =>
            at(c).some(
              (o) =>
                Math.abs(o[axis][end] - box[axis][end]) < STEP * 0.6 &&
                [u, v].every((k) => Math.min(o[k][1], box[k][1]) - Math.max(o[k][0], box[k][0]) > 0.001),
            ),
          );
        };
        // Thin things stay as thick as they are.
        for (let n = 0; n < 8 && box[axis][1] - box[axis][0] > 0.004 && taken(); n++) {
          box[axis][end] += end ? -STEP : STEP;
          moved = true;
        }
      }
    });
    for (const axis of AXES)
      for (const end of [0, 1] as const) {
        const key = `${axis}${end}${Math.round(box[axis][end] / STEP)}`;
        const there = sides.get(key);
        if (there) there.push(box);
        else sides.set(key, [box]);
      }
    if (!moved) return p;
    const [w, h, d] = AXES.map((k) => box[k][1] - box[k][0]) as [number, number, number];
    return { ...p, x: box.x[0] + w / 2, y: box.y[0], z: box.z[0] + d / 2, w, h, d };
  });
}

/** Which pieces one placed thing is made of, and what they are called. */
export function piecesOf(item: PlacedParts, sort?: PieceSort): Plan[] {
  const kind = item.kind ?? '';
  if (PASSING.test(kind) || PASSING.test(item.label ?? '')) return [];
  const own =
    item.design?.name ||
    (kind && kind !== 'building' && kind !== 'ride' && kind !== 'mover' ? plainName(kind) : item.label ? plainName(item.label) : '');
  const ride = sort === 'vehicle' || VEHICLES.has(kind);
  const ground = kind === 'ground';
  const built = kind === 'building' || item.parts.some((p) => p.houseLayer);
  const name = own || (built ? 'House' : ride ? 'Vehicle' : NAMELESS);
  const pieces = new Map<unknown, Plan>();
  const nameOf = ride ? rideNames(item.parts) : null;
  const half = { x: 1, z: 1 };
  if (built)
    for (const p of item.parts) {
      if (p.houseLayer?.role !== 'wall' || !p.houseLayer.ext) continue;
      half.x = Math.max(half.x, Math.abs(p.x));
      half.z = Math.max(half.z, Math.abs(p.z));
    }
  for (const p of ground ? layered(item.parts) : apart(item.parts)) {
    if (p.smoke) continue;
    const called = p.of
      ? plainName(p.of.name)
      : ground
        ? (GROUND[p.finish ?? ''] ?? (p.turf ? 'Grass' : 'Ground'))
        : nameOf
          ? nameOf(p)
          : built
            ? structure(p, half)
            : name;
    const key = p.of ?? called;
    let piece = pieces.get(key);
    if (!piece)
      pieces.set(
        key,
        (piece = {
          name: called,
          sort: sort ?? (p.of ? 'furniture' : ground || built || FIXED.has(kind) ? 'structure' : ride ? 'vehicle' : 'furniture'),
          item,
          parts: [],
          ...(ground ? { ground: true as const } : {}),
          ...(built || nameOf ? { of: { name, item } } : {}),
          centred: called.startsWith('Wheel'),
        }),
      );
    piece.parts.push(p);
  }
  const out = [...pieces.values()];
  // In one piece after all.
  if (out.length === 1 && out[0]!.of) {
    out[0]!.name = name;
    delete out[0]!.of;
  }
  return out;
}

/** The corners of one piece, by material. */
class Shape {
  private readonly by = new Map<THREE.Material, { pos: number[]; nor: number[]; uv: number[] }>();

  tri(m: THREE.Material, pos: ArrayLike<number>, nor: ArrayLike<number>, uv: ArrayLike<number>): void {
    let to = this.by.get(m);
    if (!to) this.by.set(m, (to = { pos: [], nor: [], uv: [] }));
    for (let i = 0; i < 9; i++) {
      to.pos.push(pos[i]!);
      to.nor.push(nor[i]!);
    }
    for (let i = 0; i < 6; i++) to.uv.push(uv[i]!);
  }

  /** One mesh, standing at its own foot, with corners that are the same counted once. */
  mesh(name: string, foot: { centred?: boolean; at?: THREE.Vector3 }, shapes: THREE.BufferGeometry[]): THREE.Mesh | null {
    if (!this.by.size) return null;
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const { pos } of this.by.values()) for (let i = 0; i < pos.length; i += 3) box.expandByPoint(v.set(pos[i]!, pos[i + 1]!, pos[i + 2]!));
    const at = foot.at ?? box.getCenter(new THREE.Vector3());
    if (!foot.at && !foot.centred) at.y = box.min.y;
    const [outPos, outNor, outUv, index]: number[][] = [[], [], [], []];
    const g = new THREE.BufferGeometry();
    let m = 0;
    for (const { pos, nor, uv } of this.by.values()) {
      const seen = new Map<string, number>();
      const from = index!.length;
      for (let i = 0; i < pos.length / 3; i++) {
        const [x, y, z] = [pos[i * 3]! - at.x, pos[i * 3 + 1]! - at.y, pos[i * 3 + 2]! - at.z];
        const [nx, ny, nz] = [nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!];
        const [s, t] = [uv[i * 2]!, uv[i * 2 + 1]!];
        const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)},${Math.round(nx * 100)},${Math.round(ny * 100)},${Math.round(nz * 100)},${Math.round(s * 1e3)},${Math.round(t * 1e3)}`;
        let k = seen.get(key);
        if (k === undefined) {
          seen.set(key, (k = outPos!.length / 3));
          outPos!.push(x, y, z);
          outNor!.push(nx, ny, nz);
          outUv!.push(s, t);
        }
        index!.push(k);
      }
      g.addGroup(from, index!.length - from, m++);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(outPos!, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(outNor!, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(outUv!, 2));
    g.setIndex(index!);
    const mats = [...this.by.keys()];
    if (mats.length === 1) g.clearGroups();
    shapes.push(g);
    const mesh = new THREE.Mesh(g, mats.length === 1 ? mats[0]! : mats);
    mesh.name = name;
    mesh.position.copy(at);
    return mesh;
  }
}

/** Colours close to each other count as one: a meadow would need thousands. */
const near16 = (c: THREE.Color): THREE.Color => {
  const hex = c.getHex();
  const step = (v: number) => Math.min(255, Math.round(v / 12) * 12);
  return new THREE.Color().setHex((step(hex >> 16) << 16) | (step((hex >> 8) & 255) << 8) | step(hex & 255));
};
const light = (c: THREE.Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;

/** Adds what one part looks like by itself to the shape. `keep` leaves out triangles. */
function draw(
  shape: Shape,
  p: PropPart,
  item: PlacedParts,
  src: MeshSource,
  mats: ExportMaterials,
  keep?: (pos: ArrayLike<number>) => boolean,
): void {
  const built = buildPartsMesh([{ x: item.x, y: item.y, z: item.z, parts: [p.flush ? { ...p, flush: undefined } : p] }], src.mats, {
    bevel: src.bevel,
    detail: src.detail,
    ink: false,
    shadows: false,
  });
  const axis = p.s === 'cyl' ? { x: item.x + p.x, z: item.z + p.z, r: (p.w + p.d) / 4 } : undefined;
  const plain = new THREE.Color();
  const [pos, nor] = [new Float32Array(9), new Float32Array(9)];
  const v = new THREE.Vector3();
  const spot = new THREE.Matrix4();
  for (const o of built.children) {
    if (!(o instanceof THREE.Mesh) || o.userData.smoke) continue;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry) as THREE.BufferGeometry;
    const [ps, ns, cs, fs] = ['position', 'normal', 'color', 'aFinish'].map((k) => g.getAttribute(k) as THREE.BufferAttribute | undefined);
    if (!ps || !ns || !cs) continue;
    const leafy = o.material === src.mats.leaf;
    const tint = o instanceof THREE.InstancedMesh ? new THREE.Color() : null;
    if (tint) {
      (o as THREE.InstancedMesh).getMatrixAt(0, spot);
      (o as THREE.InstancedMesh).getColorAt(0, tint);
    }
    let m: THREE.Material | null = null;
    const [was, now] = [new THREE.Color(-1, 0, 0), new THREE.Color()];
    for (let i = 0; i < ps.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(ps, i + k);
        if (tint) v.applyMatrix4(spot);
        v.toArray(pos, k * 3);
        v.fromBufferAttribute(ns, i + k);
        if (tint) v.transformDirection(spot);
        v.toArray(nor, k * 3);
      }
      if (keep && !keep(pos)) continue;
      if (leafy) {
        const tones = [0, 1, 2].map((k) => now.fromBufferAttribute(cs, i + k).clone());
        // A clump is one colour, lighter and darker. Loose leaves have a colour at each corner.
        const own = tint ?? tones.reduce((a, b) => (light(b) > light(a) ? b : a));
        plain.copy(near16(own));
        const whole = Math.max(1e-4, light(plain));
        const uv = tones.flatMap((t) => leafUv(tint ? t.r : light(t) / whole));
        shape.tri(mats.leaf(plain), pos, nor, uv);
        continue;
      }
      now.fromBufferAttribute(cs, i);
      if (!m || !now.equals(was)) {
        was.copy(now);
        m =
          o.material === src.mats.glow
            ? mats.glow(now)
            : o.material === src.mats.glass
              ? mats.glass(now, cs.itemSize > 3 ? cs.getW(i) : 0.2)
              : p.pane
                ? mats.window(now)
                : mats.solid(finishFrom(fs ? fs.getX(i) : 0).finish, now);
      }
      const n = [0, 1, 2].map((k) => nor[k]! + nor[3 + k]! + nor[6 + k]!) as [number, number, number];
      const len = Math.hypot(...n) || 1;
      shape.tri(m, pos, nor, surfaceUvs(pos, [n[0] / len, n[1] / len, n[2] / len], fs ? fs.getX(i) : 0, axis));
    }
  }
  disposeParts(built);
}

/** Whether a triangle, seen from above, comes this near: a street is two of them, with its corners far away. */
function reaches(t: ArrayLike<number>, at: { x: number; z: number }, radius: number): boolean {
  let side = 0;
  let inside = true;
  for (const [i, j] of [
    [0, 3],
    [3, 6],
    [6, 0],
  ] as const) {
    const [ax, az, bx, bz] = [t[i]! - at.x, t[i + 2]! - at.z, t[j]! - at.x, t[j + 2]! - at.z];
    const [dx, dz] = [bx - ax, bz - az];
    const k = Math.min(1, Math.max(0, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(ax + dx * k, az + dz * k) <= radius) return true;
    const turn = Math.sign(ax * bz - az * bx);
    if (side && turn && turn !== side) inside = false;
    side ||= turn;
  }
  return inside && side !== 0;
}

/** Takes what `buildPartsMesh` made apart. Null where that isn't what this is. */
export function splitParts(group: THREE.Object3D, opts: SplitOptions): Piece[] | null {
  const src = sourceOf(group);
  return src && splitSource(src, opts);
}

export function splitSource(src: MeshSource, opts: SplitOptions): Piece[] {
  const { near } = opts;
  const within = (x: number, z: number, more = 0) => !near || Math.hypot(x - near.at.x, z - near.at.z) <= near.radius + more;
  const out: Piece[] = [];
  for (const item of src.items) {
    // Something large comes along whole, or not at all. What is built round its own middle stands wherever its mesh does.
    const own = item.x === 0 && item.z === 0;
    if (near && item.kind !== 'ground' && !own && !within(item.x, item.z)) continue;
    for (const piece of piecesOf(item, opts.sort)) {
      const shape = new Shape();
      const keep = piece.ground && near ? (t: ArrayLike<number>) => reaches(t, near.at, near.radius) : undefined;
      for (const p of piece.parts) draw(shape, p, item, src, opts.materials, keep);
      // A door turns about its hinge, and that is where it was built round.
      const at = /-?door$/.test(item.kind ?? '') ? new THREE.Vector3(item.x, item.y, item.z) : undefined;
      const mesh = shape.mesh(piece.name, { centred: piece.centred, at }, opts.shapes);
      if (!mesh) continue;
      if (near && own && !piece.ground) {
        mesh.geometry.computeBoundingSphere();
        if (!within(mesh.position.x, mesh.position.z, mesh.geometry.boundingSphere!.radius)) continue;
      }
      out.push({ name: piece.name, sort: piece.sort, mesh, ...(piece.of ? { of: piece.of } : {}) });
    }
  }
  return out;
}

/** Land, and whatever else has its colours written at its corners: a material for each of them. */
export function splitColours(mesh: THREE.Mesh, name: string, opts: SplitOptions): THREE.Mesh | null {
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const [ps, ns, cs] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k) as THREE.BufferAttribute | undefined);
  if (!ps || !ns || !cs) return null;
  const shape = new Shape();
  const c = new THREE.Color();
  const { near } = opts;
  const [pos, nor] = [new Float32Array(9), new Float32Array(9)];
  for (let i = 0; i < ps.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      pos.set([ps.getX(i + k), ps.getY(i + k), ps.getZ(i + k)], k * 3);
      nor.set([ns.getX(i + k), ns.getY(i + k), ns.getZ(i + k)], k * 3);
    }
    if (!near || reaches(pos, near.at, near.radius))
      shape.tri(opts.materials.solid(null, near16(c.fromBufferAttribute(cs, i))), pos, nor, [0, 0, 1, 0, 0, 1]);
  }
  return shape.mesh(name, {}, opts.shapes);
}
