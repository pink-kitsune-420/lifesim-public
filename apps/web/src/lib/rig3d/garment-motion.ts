import type { FabricMotion, FabricPanel } from './fabric-motion';
import * as THREE from 'three';

/** Only registered outer meshes can be manipulated. An optional grip in
 * geometry-local coordinates also enables a one-shot character reach. */
export interface ClothOptions {
  /** Optional body-linked surface for a fitted, flexible panel. */
  contact?: import('./fitted-pressure').FittedContact;
  secondary?: FabricPanel;
  radius?: number;
  travel?: number;
  grip?: THREE.Vector3;
  rigid?: boolean;
}
type Surface = { id: string; mesh: THREE.Mesh; options: ClothOptions };
type Patch = {
  surface: Surface;
  center: number;
  indices: number[];
  weights: number[];
  rest: Float32Array;
  normals: Float32Array;
  target: number;
  distance: number;
  speed: number;
  lift: number;
  slide: number;
  lastSlide: number;
  hand?: 'left' | 'right';
  lastLift: number;
  actionTime: number | null;
  released: boolean;
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Follow connected fabric only. Cut edges and trouser panel joins stay
 * fixed. Nearby folds or an adjoining sleeve must not move through space
 * just because they are close to the same pointer. */
function patchFor(surface: Surface, vertex?: number, mirror = false): Patch | undefined {
  const { geometry: g } = surface.mesh;
  const pos = g.getAttribute('position'),
    normal = g.getAttribute('normal');
  if (!g.index || !pos || !normal || surface.options.rigid) return;
  // Interleaved, packed or shared streams cannot be overwritten safely.
  if (!(
    pos instanceof THREE.BufferAttribute &&
    normal instanceof THREE.BufferAttribute &&
    pos.array instanceof Float32Array &&
    normal.array instanceof Float32Array &&
    pos.itemSize === 3 &&
    normal.itemSize === 3 &&
    pos.count === normal.count
  ))
    return;
  if (vertex !== undefined && (!Number.isInteger(vertex) || vertex < 0 || vertex >= pos.count)) return;
  const radius = surface.options.radius ?? 0.14;
  // Bounds can include the full range of knee correctives. An automatic
  // grip belongs near the rest cloth, before any of those deltas.
  const bounds =
    g.morphAttributes.position && vertex === undefined && !surface.options.grip ? new THREE.Box3().setFromBufferAttribute(pos) : g.boundingBox;
  const anchor =
    vertex !== undefined
      ? new THREE.Vector3().fromBufferAttribute(pos, vertex)
      : (surface.options.grip?.clone() ?? bounds?.getCenter(new THREE.Vector3()));
  if (!anchor) return;
  if (mirror && surface.options.grip && vertex === undefined) anchor.x = -anchor.x;
  const edges = new Map<number, number>();
  const count = pos.count;
  const link = (a: number, b: number) => {
    const key = Math.min(a, b) * count + Math.max(a, b);
    edges.set(key, (edges.get(key) ?? 0) + 1);
  };
  for (let i = 0; i < g.index.count; i += 3) {
    const a = g.index.getX(i),
      b = g.index.getX(i + 1),
      c = g.index.getX(i + 2);
    link(a, b);
    link(b, c);
    link(c, a);
  }
  const boundary = new Set<number>();
  const adjacent = Array.from({ length: count }, () => [] as number[]);
  for (const [code, uses] of edges) {
    const a = Math.floor(code / count),
      b = code % count;
    if (uses === 1) {
      boundary.add(a);
      boundary.add(b);
    }
    adjacent[a]!.push(b);
    adjacent[b]!.push(a);
  }
  const point = new THREE.Vector3();
  // When picking a seam, look inward on that same panel. A global
  // nearest-vertex search could jump to an overlapping fold.
  const candidates = vertex === undefined ? adjacent.keys() : new Set([vertex, ...adjacent[vertex]!]);
  let center = -1,
    best = Infinity;
  for (const i of candidates) {
    if (boundary.has(i) || !adjacent[i]!.length) continue;
    const d = point.fromBufferAttribute(pos, i).distanceToSquared(anchor);
    if (d < best) {
      center = i;
      best = d;
    }
  }
  if (center < 0 || (vertex !== undefined && best > radius * radius)) return;
  const origin = new THREE.Vector3().fromBufferAttribute(pos, center);
  const indices: number[] = [center],
    weights: number[] = [];
  const seen = new Set(indices);
  for (let i = 0; i < indices.length; i++) {
    const j = indices[i]!;
    const d = point.fromBufferAttribute(pos, j).distanceTo(origin) / radius;
    const edge = adjacent[j]!.some((k) => boundary.has(k));
    weights.push((1 - d * d) ** 2 * (edge ? 0.28 : 1));
    for (const k of adjacent[j]!) {
      if (seen.has(k) || boundary.has(k)) continue;
      seen.add(k);
      if (point.fromBufferAttribute(pos, k).distanceToSquared(origin) < radius * radius) indices.push(k);
    }
  }
  return {
    surface,
    center,
    indices,
    weights,
    rest: new Float32Array(pos.array),
    normals: new Float32Array(normal.array),
    target: 0,
    distance: 0,
    speed: 0,
    lift: 0,
    slide: 0,
    lastSlide: 0,
    lastLift: 0,
    actionTime: null,
    released: false,
  };
}

function write(p: Patch, restore = false) {
  const geo = p.surface.mesh.geometry;
  const pos = geo.getAttribute('position'),
    normal = geo.getAttribute('normal');
  if (restore) {
    pos.array.set(p.rest);
    normal.array.set(p.normals);
    normal.needsUpdate = true;
  } else {
    for (let i = 0; i < p.indices.length; i++) {
      const j = p.indices[i]!,
        k = j * 3;
      const delta = p.weights[i]! * p.distance;
      // Project the shear onto the cloth tangent plane so lateral input
      // cannot push inward at a side seam. The normal pull remains bounded.
      const nx = p.normals[k]!,
        ny = p.normals[k + 1]!,
        nz = p.normals[k + 2]!;
      const outward = 1 - nx * p.slide - ny * p.lift;
      pos.setXYZ(
        j,
        p.rest[k]! + delta * (nx * outward + p.slide),
        p.rest[k + 1]! + delta * (ny * outward + p.lift),
        p.rest[k + 2]! + delta * nz * outward,
      );
    }
    geo.computeVertexNormals();
  }
  pos.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

export function createGarmentMotion(
  fabric?: FabricMotion,
  pressure?: ReturnType<typeof import('./fitted-pressure').createFittedPressure>,
  restorePose?: () => void,
) {
  const surfaces = new Map<THREE.Object3D, Surface>();
  let active: Patch | undefined;
  let disposed = false;
  function cancel() {
    restorePose?.();
    pressure?.restore();
    if (active) write(active, true);
    active = undefined;
  }
  function register(mesh: THREE.Mesh, id: string, options: ClothOptions = {}) {
    if (disposed || surfaces.has(mesh) || !mesh.isMesh || !mesh.geometry) throw Error('Expected a new garment mesh');
    const radius = options.radius ?? 0.14,
      travel = options.travel ?? 0.055;
    if (!(radius >= 0.025 && radius <= 0.3 && travel > 0 && travel <= 0.09)) throw Error('Invalid garment response');
    mesh.geometry.computeBoundingBox();
    const item = { mesh, id, options: { ...options, radius, travel, grip: options.grip?.clone() } };
    if (options.contact && (options.rigid || options.secondary || !pressure)) throw Error('Expected a flexible fitted mesh with its own skin links');
    const unlink = options.contact ? pressure!.register(mesh, options.contact) : undefined;
    const detach = options.secondary && !options.rigid ? fabric?.register(mesh, options.secondary) : undefined;
    surfaces.set(mesh, item);
    return () => {
      if (active?.surface === item) cancel();
      if (surfaces.get(mesh) === item) {
        unlink?.();
        detach?.();
        surfaces.delete(mesh);
      }
    };
  }
  function begin(surface: Surface | undefined, vertex?: number, mirror = false) {
    cancel();
    if (!surface?.mesh.visible) return false;
    active = patchFor(surface, vertex, mirror);
    return !!active;
  }
  function pull(fraction: number, lift: number, slide = 0) {
    if (!active || active.released || ![fraction, lift, slide].every(Number.isFinite)) return false;
    active.target = clamp(fraction, 0, 1) * active.surface.options.travel!;
    active.slide = clamp(slide, -1, 1) * 0.35;
    active.lift = clamp(lift, -1, 1) * 0.28;
    return true;
  }
  const grip = new THREE.Vector3();
  function update(dt: number) {
    const p = active;
    if (p && !p.surface.mesh.visible) {
      cancel();
      return;
    }
    if (!p || !Number.isFinite(dt) || dt <= 0) return;
    let remaining = Math.min(0.08, dt);
    if (p.actionTime !== null) {
      p.actionTime += remaining;
      if (p.actionTime >= 0.85) release();
      else if (p.actionTime > 0.32) pull(Math.min(1, (p.actionTime - 0.32) * 4), -0.6);
    }
    // Small bounded steps keep the damped response stable after a slow frame.
    const before = p.distance;
    while (remaining > 0) {
      const h = Math.min(1 / 120, remaining);
      p.speed += ((p.target - p.distance) * 600 - 35 * p.speed) * h;
      p.distance = clamp(p.distance + p.speed * h, 0, p.surface.options.travel!);
      remaining -= h;
    }
    if (p.released && p.distance < 0.00005 && Math.abs(p.speed) < 0.002) {
      cancel();
      return;
    }
    if (Math.abs(p.distance - before) > 1e-8 || p.lift !== p.lastLift || p.slide !== p.lastSlide) {
      write(p);
      p.lastLift = p.lift;
      p.lastSlide = p.slide;
    }
    if (p.hand && !p.released) {
      const mesh = p.surface.mesh;
      mesh.getVertexPosition(p.center, grip);
      mesh.localToWorld(grip);
      return grip;
    }
  }
  function release() {
    if (!active) return;
    active.target = 0;
    active.actionTime = null;
    active.released = true;
  }
  return {
    register,
    update,
    release,
    cancel,
    property(object: THREE.Object3D) {
      return object.visible ? surfaces.get(object)?.id : undefined;
    },
    start(object: THREE.Object3D, vertex: number) {
      return begin(surfaces.get(object), vertex);
    },
    pull,
    // A hold owns a single surface. Stale handles cannot release a later grip.
    hold(id: string, hand: 'left' | 'right' = 'right') {
      const item = [...surfaces.values()].find((s) => s.id === id && s.mesh.visible && !s.options.rigid);
      if (!item || !begin(item, undefined, hand === 'left') || !active) return;
      const patch = active;
      if (item.options.grip) patch.hand = hand;
      const owns = () => active === patch && !patch.released;
      return {
        hand: patch.hand,
        owns,
        move: (amount: number, lift: number, slide: number) => owns() && pull(amount, lift, slide),
        release: () => {
          if (owns()) release();
        },
        cancel: () => {
          if (owns()) cancel();
        },
      };
    },
    get hand() {
      return active?.released ? undefined : active?.hand;
    },
    tug(id: string) {
      const item = [...surfaces.values()].find((s) => s.id === id && s.mesh.visible && !s.options.rigid);
      if (!begin(item) || !active) return false;
      if (item?.options.grip) active.hand = 'right';
      active.actionTime = 0;
      return true;
    },
    get heldPanel() {
      return active?.surface.options.secondary ? active.surface.mesh : undefined;
    },
    get distance() {
      return active?.distance ?? 0;
    },
    get active() {
      return !!active;
    },
    dispose() {
      cancel();
      surfaces.clear();
      disposed = true;
    },
  };
}
export type GarmentMotion = ReturnType<typeof createGarmentMotion>;
