import { repairFoldedFaces } from './fold-repair';
import { updateDynamicNormals } from './dynamic-normals';
// Skin-welded appendages (T-2525): skinned meshes that grow out of torso_skin without a visible seam.
//
// An attachment hands over a geometry in torso bind (model) space plus its root row(s). Base then:
// - snaps the first root row onto the nearest torso triangles and keeps it there (barycentric weld);
// - copies the torso's normal, UV and pre-spring skin weights at the weld, blending the weights to a drive bone with
//   distance from the root, and registers the mesh with soft tissue so spring bones paint it exactly like the skin;
// - maps the rest of the mesh into the torso texture around the root (mirrored, at the torso's texel density);
// - renders it with the torso's own skin material (texture pack, art-style shader, perfusion) and the torso's outline.
// Colour (mucosa, pigment) goes in the `regionTint` attribute the skin shader already reads. Anatomy-neutral.
import * as THREE from 'three';
import { placedSignedDistanceMm, type PlacedCollider } from './collider-shapes';

const MM = 0.001;
/** Half-width (mm) of the torso texture window mapped onto an appendage before it mirrors. */
const UV_WINDOW_MM = 25;

export interface Rig3DSkinAppendageSpec {
  id: string;
  adultOnly?: boolean;
  /** Weld only to this surface region's vertices (faster, and never to the wrong side of the body). */
  regionId?: string;
  /**
   * Indexed geometry in torso bind (model) space. Base adds skinIndex/skinWeight/uv/regionTint if missing. The caller
   * keeps ownership: dispose it after the handle.
   */
  geometry: THREE.BufferGeometry;
  /** Vertex indices of the root. Row 0 is welded onto the skin; later rows take a share of the skin normal. */
  rootRows: ArrayLike<number>[];
  /** Distance (mm) over which skin weights blend into the drive bone. Default 12. */
  blendMm?: number;
  /** Bone the free part follows. Default 'hips'. */
  driveBone?: string;
  /** 'skin' shares torso material; 'mucosa' shares port canal material; or pass a dedicated matching material. */
  material?: 'skin' | 'mucosa' | THREE.Material;
  /** Draw the torso's ink outline around it when the art style has one. Default true. */
  outline?: boolean;
  /**
   * How the free part follows when the skin under the root moves (static deformers, sculpts, region rebuilds):
   * 'rigid' (default) moves and turns the whole mesh with the welded root and the skin normal there; 'translate'
   * only moves it; 'none' leaves everything but the root where the attachment put it (roots along a line, like a
   * fold welded to a rim, usually want 'none').
   */
  follow?: 'rigid' | 'translate' | 'none';
  /**
   * Snap row 0 onto the static skin (default true). Set false when the attachment already places the root on live
   * skin (e.g. a fold on a port rim the solver stretches): weights, texture and normals still come from the weld.
   */
  snap?: boolean;
  /** Give the root rows the skin's normal (default true). Turn off for closed shapes whose root is not a flat ring. */
  skinNormals?: boolean;
  /** Optional per-vertex index into rootRows[0]. Follow that weld under pressure instead of the root centroid. */
  contactRoots?: ArrayLike<number>;
  /** Weld group per vertex for local face repair. All groups touching a seam root stay pinned. */
  repairWelds?: Uint32Array;
  /** Lower bound for triangle quality during welded repairs. Optional, clamped to [0,0.15]. */
  minimumFaceQuality?: number;
  /** Use square-root area weights to limit large-face dominance on tapered grids. */
  normalWeighting?: 'area' | 'sqrt-area';
  /** Optional sliding seam. Map each root index to an edge on the final torso and a fraction along it.
   * Give every free vertex a contactRoots index. A row shares the edge's live skinning and displacement.
   */
  liveEdge?: (root: number) => { a: number; b: number; t: number } | null;
  /** Width of a soft transition into a solid contact, in millimetres. Zero uses a hard clamp. */
  compressionMm?: number;
  /** Reconcile split shading vertices after host normal generation. Only change the normal buffer. */
  finalizeNormals?: (geometry: THREE.BufferGeometry) => void;
  /**
   * Smooth the region's skin under the root (T-2546): a small pit or knob there can only show as a fold or an ink
   * fleck at the seam. Default false; leave it off where the skin under the root is shaped on purpose.
   */
  smoothUnderRoot?: boolean;
}

/**
 * `pending`: registered while the rig mounts its attachments (T-2554). The bind waits for the rig's one torso rebuild
 * after every attachment has mounted, so a mount never forces extra rebuilds; it is ready before the first frame.
 */
export type Rig3DSkinAppendageStatus = 'ready' | 'pending' | 'failed' | 'disposed';

export interface Rig3DSkinAppendageHandle {
  readonly id: string;
  readonly status: Rig3DSkinAppendageStatus;
  readonly mesh: THREE.SkinnedMesh | null;
  /** Positions changed (same topology): re-snap the root, refresh normals and texture mapping. Weights are kept. */
  update(): void;
  /** Re-derive weld, weights and texture mapping from scratch (e.g. after a large shape change). */
  rebind(): void;
  /** Largest distance (mm) between a welded root vertex and the skin point it is welded to. */
  seamGapMm(): number;
  dispose(): void;
}

export interface SkinAppendageSystemOptions {
  torsoMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bonesByName: Record<string, THREE.Bone>;
  /** Parent for appendage meshes (the torso's parent). */
  parent: THREE.Object3D;
  skinMaterial: THREE.Material;
  mucosaMaterial: THREE.Material;
  /** Torso rest shape after static deformers (what the skin looks like before contacts), and its normals. */
  staticPositions: () => Float32Array;
  staticNormals: () => Float32Array;
  /**
   * Torso rest shape before static deformers: the space appendages are authored in (region frames and anchors live
   * there). Welds are found here and then follow the deformed skin, so a sculpt that moves the skin a long way (a chest
   * mound dropping 15 mm) never welds the root to whatever deformed skin happens to lie nearest. Defaults to staticPositions.
   */
  basePositions?: () => Float32Array;
  regionVerts: (id: string) => Uint32Array | null;
  softTissue?: {
    repaint(geometry: THREE.BufferGeometry): void;
    removePaintTarget(geometry: THREE.BufferGeometry): void;
    baseSkinOf(geometry: THREE.BufferGeometry): { index: ArrayLike<number>; weight: ArrayLike<number> } | null;
  } | null;
  /** Inverted-hull outline for an appendage; the geometry carries `aOutlineMask` (0..1 thickness per vertex). */
  attachOutline?: (name: string, geometry: THREE.BufferGeometry) => THREE.SkinnedMesh | null;
  allowAdult?: boolean;
  /**
   * True while binds should wait (the rig is mounting or updating its attachments, T-2554): a new appendage is
   * `pending` until the next rebindAll() or bindPending(). It already counts in cost() and refineHints(), so the one
   * rebuild that follows plans for it.
   */
  deferBind?: () => boolean;
}

/** What skin contacts did this frame (see SkinContactSystem.addDisplacement and solids). */
export interface AppendageContactSource {
  addDisplacement(i: number, out: THREE.Vector3): boolean;
  solids(): ReadonlyArray<{ placed: PlacedCollider; envelope: number }>;
}

export interface SkinAppendageSystem {
  register(spec: Rig3DSkinAppendageSpec): Rig3DSkinAppendageHandle | null;
  /** The torso was rebuilt (new topology or weights): weld everything again. */
  rebindAll(): void;
  /** The torso's static shape changed (deformers): re-snap every root. */
  resnapAll(): void;
  /** Bind the appendages still pending (no torso rebuild bound them); true when there were any. */
  bindPending(): boolean;
  /**
   * Ride the skin contacts of this frame (T-2549): each appendage takes the displacement of the skin under its root
   * and turns with it, and nothing of it stays inside a solid. Pass null (or no displacement) to settle back.
   */
  followContacts(contacts: AppendageContactSource | null): void;
  /** Welded roots of the shown appendages as discs on the static skin (model space), for skin contacts (T-2549). */
  rootDiscs(): Array<{ point: THREE.Vector3; radiusMm: number }>;
  list(): Rig3DSkinAppendageHandle[];
  /** What the shown appendages cost (T-2531): hidden, failed and disposed ones cost nothing. */
  cost(): { meshes: number; triangles: number; vertices: number; morphVertices: number };
  /** Bind-space refinement discs. Request live positions for outline masks and coverage checks. */
  refineHints(live?: boolean): RootHint[];
  dispose(): void;
}

interface Weld {
  /** Torso triangle corners and barycentrics for each row-0 vertex. */
  tri: Uint32Array;
  bary: Float32Array;
}

interface RootHint {
  point: THREE.Vector3;
  radiusMm: number;
  flattenMm?: number;
}

interface Entry {
  planHint?: RootHint;
  spec: Rig3DSkinAppendageSpec;
  mesh: THREE.SkinnedMesh;
  outline: THREE.SkinnedMesh | null;
  status: Rig3DSkinAppendageStatus;
  row0: Uint32Array;
  weld: Weld;
  /** Per vertex: index into row0 of the nearest welded root vertex, and its distance (mm) at bind time. */
  nearestRoot: Int32Array;
  rootDistMm: Float32Array;
  /** Torso vertex count the weld was made against; a different count means the weld is stale until rebind. */
  torsoCount: number;
  /** Positions as the attachment last wrote them; every snap starts from these, so repeated snaps never drift. */
  source: Float32Array;
  handle: Rig3DSkinAppendageHandle;
  /** Positions and normals as the last snap left them (what contacts displace from), and whether a contact moved it. */
  snapped?: Float32Array;
  snappedN?: Float32Array;
  contactMoved?: boolean;
  repairedVersion?: number;
  lastSkinVersion?: number;
  /** The welded root as a disc on the static skin (centre, radius in mm), for skin contacts. */
  disc?: { point: THREE.Vector3; radiusMm: number };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Mirror x into [-w, w] (triangle wave), so a texture window never runs off its patch. */
function mirror(x: number, w: number): number {
  const p = 4 * w;
  const y = (((x + w) % p) + p) % p;
  return (y < 2 * w ? y : p - y) - w;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();

function rootHint(e: Entry): RootHint {
  const c = new THREE.Vector3();
  for (const v of e.row0) c.add(_p.set(e.source[v * 3]!, e.source[v * 3 + 1]!, e.source[v * 3 + 2]!));
  c.divideScalar(e.row0.length);
  let r = 0;
  for (const v of e.row0) r = Math.max(r, c.distanceTo(_p.set(e.source[v * 3]!, e.source[v * 3 + 1]!, e.source[v * 3 + 2]!)));
  return { point: c, radiusMm: r / MM + 3, ...(e.spec.smoothUnderRoot ? { flattenMm: r / MM } : {}) };
}

/** Closest point on triangle abc to p, as barycentrics (Ericson, Real-Time Collision Detection 5.1.5). */
export function closestBarycentric(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, out: [number, number, number]) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z; // prettier-ignore
  const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z; // prettier-ignore
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z; // prettier-ignore
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return void ((out[0] = 1), (out[1] = 0), (out[2] = 0));
  const bpx = p.x - b.x, bpy = p.y - b.y, bpz = p.z - b.z; // prettier-ignore
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return void ((out[0] = 0), (out[1] = 1), (out[2] = 0));
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return void ((out[0] = 1 - v), (out[1] = v), (out[2] = 0));
  }
  const cpx = p.x - c.x, cpy = p.y - c.y, cpz = p.z - c.z; // prettier-ignore
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return void ((out[0] = 0), (out[1] = 0), (out[2] = 1));
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return void ((out[0] = 1 - w), (out[1] = 0), (out[2] = w));
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return void ((out[0] = 0), (out[1] = 1 - w), (out[2] = w));
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out[0] = 1 - v - w;
  out[1] = v;
  out[2] = w;
}

// Edge interpolation can mix two different soft tissue slots on top of
// three shared skeletal influences. A tiny joint weight can move much
// farther than a spring. Return the weaker spring to its own parent.
export function fitEdgeInfluences(mix: Map<number, number>, skeleton: THREE.Skeleton) {
  if (mix.size <= 4) return;
  let active = 0;
  let springs = 0;
  let weakest = -1;
  let parent = -1;
  let amount = Infinity;
  for (const [index, weight] of mix) {
    if (weight <= 1e-5) continue;
    active++;
    const bone = skeleton.bones[index];
    if (!bone?.name.startsWith('soft_')) continue;
    springs++;
    if (weight >= amount) continue;
    const target = skeleton.bones.indexOf(bone.parent as THREE.Bone);
    if ((mix.get(target) ?? 0) <= 1e-5) continue;
    weakest = index;
    parent = target;
    amount = weight;
  }
  if (active === 5 && springs === 2 && parent >= 0) {
    mix.set(parent, mix.get(parent)! + amount);
    mix.delete(weakest);
  }
}

/** Merge weighted influences into the four strongest, normalised. */
function topFour(map: Map<number, number>, outIdx: number[], outW: number[]): void {
  const sorted = [...map.entries()]
    .filter(([, w]) => w > 1e-5)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 4);
  let sum = 0;
  for (const [, w] of sorted) sum += w;
  for (let k = 0; k < 4; k++) {
    outIdx[k] = sorted[k]?.[0] ?? 0;
    outW[k] = sorted[k] && sum > 0 ? sorted[k]![1] / sum : 0;
  }
  if (sum <= 0) outW[0] = 1;
}

export function createSkinAppendageSystem(opts: SkinAppendageSystemOptions): SkinAppendageSystem {
  const torsoGeo = opts.torsoMesh.geometry;
  const entries = new Map<string, Entry>();
  // Vertex → triangles adjacency for the current torso topology (rebuilt lazily when the index changes).
  let adjFor: THREE.BufferAttribute | null = null;
  let adjStart = new Uint32Array(0);
  let adjTris = new Uint32Array(0);

  const adjacency = () => {
    const index = torsoGeo.index;
    if (!index) return null;
    if (adjFor === index && adjStart.length === torsoGeo.getAttribute('position').count + 1) return index;
    const n = torsoGeo.getAttribute('position').count;
    const I = index.array;
    const counts = new Uint32Array(n + 1);
    for (let i = 0; i < I.length; i++) counts[I[i]! + 1]!++;
    for (let i = 0; i < n; i++) counts[i + 1]! += counts[i]!;
    const fill = counts.slice(0, n);
    const tris = new Uint32Array(I.length);
    for (let i = 0; i < I.length; i++) tris[fill[I[i]!]!++] = (i / 3) | 0;
    adjStart = counts;
    adjTris = tris;
    adjFor = index;
    return index;
  };

  const torsoPoint = (P: Float32Array, i: number, out: THREE.Vector3) => out.set(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);

  /** Weld row-0 vertices to their closest torso triangles (search via nearest candidate vertex and its fan). */
  const computeWeld = (e: Entry): Weld | null => {
    // First: asking for the region's vertices may flush a pending torso rebuild, which changes positions and topology.
    const candidates = e.spec.regionId ? opts.regionVerts(e.spec.regionId) : null;
    const index = adjacency();
    if (!index) return null;
    const I = index.array;
    const S = opts.staticPositions();
    const B = opts.basePositions?.();
    // Search in the authoring space (before deformers); fall back to the static shape when the base is stale.
    const P = B && B.length === S.length ? B : S;
    const count = Math.min(P.length / 3, torsoGeo.getAttribute('position').count);
    const pos = e.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tri = new Uint32Array(e.row0.length * 3);
    const bary = new Float32Array(e.row0.length * 3);
    const b: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < e.row0.length; k++) {
      _p.fromBufferAttribute(pos, e.row0[k]!);
      let best = -1;
      let bestD = Infinity;
      const consider = (i: number) => {
        // Port openings leave vertices with no triangles behind: a weld can only land on a vertex with a fan.
        if (adjStart[i + 1] === adjStart[i]) return;
        const d = (P[i * 3]! - _p.x) ** 2 + (P[i * 3 + 1]! - _p.y) ** 2 + (P[i * 3 + 2]! - _p.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      };
      if (candidates?.length) for (const i of candidates) consider(i);
      else for (let i = 0; i < count; i++) consider(i);
      if (best < 0) return null;
      // Closest point over the fans of the nearest vertex and its one-ring.
      let bestTri = -1;
      let bestTriD = Infinity;
      const fan = new Set<number>();
      for (let q = adjStart[best]!; q < adjStart[best + 1]!; q++) {
        const t = adjTris[q]!;
        for (let c = 0; c < 3; c++) {
          const v = I[t * 3 + c]!;
          for (let r = adjStart[v]!; r < adjStart[v + 1]!; r++) fan.add(adjTris[r]!);
        }
      }
      for (const t of fan) {
        torsoPoint(P, I[t * 3]!, _a);
        torsoPoint(P, I[t * 3 + 1]!, _b);
        torsoPoint(P, I[t * 3 + 2]!, _c);
        closestBarycentric(_p, _a, _b, _c, b);
        _q.set(0, 0, 0).addScaledVector(_a, b[0]).addScaledVector(_b, b[1]).addScaledVector(_c, b[2]);
        const d = _q.distanceToSquared(_p);
        if (d < bestTriD) {
          bestTriD = d;
          bestTri = t;
          bary[k * 3] = b[0];
          bary[k * 3 + 1] = b[1];
          bary[k * 3 + 2] = b[2];
        }
      }
      if (bestTri < 0) return null;
      tri[k * 3] = I[bestTri * 3]!;
      tri[k * 3 + 1] = I[bestTri * 3 + 1]!;
      tri[k * 3 + 2] = I[bestTri * 3 + 2]!;
    }
    return { tri, bary };
  };

  const interp = (src: ArrayLike<number>, stride: number, w: Weld, k: number, out: number[]) => {
    for (let c = 0; c < stride; c++) {
      out[c] =
        src[w.tri[k * 3]! * stride + c]! * w.bary[k * 3]! +
        src[w.tri[k * 3 + 1]! * stride + c]! * w.bary[k * 3 + 1]! +
        src[w.tri[k * 3 + 2]! * stride + c]! * w.bary[k * 3 + 2]!;
    }
  };

  /** Snap row 0 onto the skin, refresh normals (skin normal at the root), and map the texture window. */
  const weldValid = (e: Entry) => e.status === 'ready' && opts.staticPositions().length / 3 === e.torsoCount;

  const snapAndMap = (e: Entry) => {
    if (!weldValid(e)) return;
    const g = e.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    if (e.source.length === pos.array.length) (pos.array as Float32Array).set(e.source);
    const P = opts.staticPositions();
    const N = opts.staticNormals();
    const tmp = [0, 0, 0];
    const snap = e.spec.snap !== false;
    const follow = snap ? (e.spec.follow ?? 'rigid') : 'none';
    if (follow !== 'none' && e.row0.length) {
      // Where the attachment put the root, and where the skin is now.
      const c0 = new THREE.Vector3();
      const c1 = new THREE.Vector3();
      const n1 = new THREE.Vector3();
      for (let k = 0; k < e.row0.length; k++) {
        c0.add(_p.fromBufferAttribute(pos, e.row0[k]!));
        interp(P, 3, e.weld, k, tmp);
        c1.add(_p.set(tmp[0]!, tmp[1]!, tmp[2]!));
        interp(N, 3, e.weld, k, tmp);
        n1.add(_p.set(tmp[0]!, tmp[1]!, tmp[2]!));
      }
      c0.divideScalar(e.row0.length);
      c1.divideScalar(e.row0.length);
      const rot = new THREE.Quaternion();
      if (follow === 'rigid' && n1.lengthSq() > 1e-12) {
        // Root plane normal (Newell), turned toward the body of the appendage.
        const n0 = new THREE.Vector3();
        for (let k = 0; k < e.row0.length; k++) {
          _a.fromBufferAttribute(pos, e.row0[k]!);
          _b.fromBufferAttribute(pos, e.row0[(k + 1) % e.row0.length]!);
          n0.x += (_a.y - _b.y) * (_a.z + _b.z);
          n0.y += (_a.z - _b.z) * (_a.x + _b.x);
          n0.z += (_a.x - _b.x) * (_a.y + _b.y);
        }
        if (n0.lengthSq() > 1e-14) {
          const body = new THREE.Vector3();
          for (let i = 0; i < pos.count; i++) body.add(_p.fromBufferAttribute(pos, i));
          body.divideScalar(pos.count).sub(c0);
          n0.normalize();
          if (n0.dot(body) < 0) n0.negate();
          rot.setFromUnitVectors(n0, n1.normalize());
        }
      }
      if (c0.distanceToSquared(c1) > 1e-14 || Math.abs(rot.w) < 1 - 1e-9) {
        for (let i = 0; i < pos.count; i++) {
          _p.fromBufferAttribute(pos, i).sub(c0).applyQuaternion(rot).add(c1);
          pos.setXYZ(i, _p.x, _p.y, _p.z);
        }
      }
    }
    if (snap) {
      for (let k = 0; k < e.row0.length; k++) {
        interp(P, 3, e.weld, k, tmp);
        pos.setXYZ(e.row0[k]!, tmp[0]!, tmp[1]!, tmp[2]!);
      }
    }
    pos.needsUpdate = true;
    updateDynamicNormals(g, e.spec.normalWeighting);
    const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
    const rowNormal = (k: number) => {
      interp(N, 3, e.weld, k, tmp);
      return _q.set(tmp[0]!, tmp[1]!, tmp[2]!).normalize();
    };
    const skinNormals = e.spec.skinNormals !== false;
    for (let k = 0; skinNormals && k < e.row0.length; k++) {
      const rn = rowNormal(k);
      nrm.setXYZ(e.row0[k]!, rn.x, rn.y, rn.z);
    }
    // Later root rows: half the skin normal, so shading turns smoothly from the skin into the appendage.
    for (let r = 1; skinNormals && r < e.spec.rootRows.length; r++) {
      const share = 0.5 / r;
      for (const v of Array.from(e.spec.rootRows[r]!)) {
        const k = e.nearestRoot[v]!;
        if (k < 0) continue;
        rowNormal(k);
        _p.fromBufferAttribute(nrm, v).lerp(_q, share).normalize();
        nrm.setXYZ(v, _p.x, _p.y, _p.z);
      }
    }
    e.spec.finalizeNormals?.(g);
    nrm.needsUpdate = true;
    if (e.snapped?.length !== pos.array.length) e.snapped = new Float32Array(pos.array.length);
    e.snapped.set(pos.array);
    if (e.row0.length) {
      const c = new THREE.Vector3();
      for (const v of e.row0) c.add(_p.fromBufferAttribute(pos, v));
      c.divideScalar(e.row0.length);
      let r = 0;
      for (const v of e.row0) r = Math.max(r, c.distanceTo(_p.fromBufferAttribute(pos, v)));
      e.disc = { point: c, radiusMm: r / MM };
    } else e.disc = undefined;
    if (e.snappedN?.length !== nrm.array.length) e.snappedN = new Float32Array(nrm.array.length);
    e.snappedN.set(nrm.array);
    e.contactMoved = false;

    // Texture: exact torso UV on the weld; elsewhere the torso texture around the root at its own density.
    const uvTorso = torsoGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    let uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (!uv || uv.count !== pos.count) {
      uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      g.setAttribute('uv', uv);
    }
    if (uvTorso) {
      const UVt = uvTorso.array as Float32Array;
      const tangents = e.row0.length ? new Float32Array(e.row0.length * 8) : new Float32Array(0);
      const U = [0, 0];
      for (let k = 0; k < e.row0.length; k++) {
        interp(UVt, 2, e.weld, k, U);
        tangents[k * 8] = U[0]!;
        tangents[k * 8 + 1] = U[1]!;
        // dP/du and dP/dv of the weld triangle (metres per UV unit), for offsets around the root.
        const [a, b, c] = [e.weld.tri[k * 3]!, e.weld.tri[k * 3 + 1]!, e.weld.tri[k * 3 + 2]!];
        torsoPoint(P, a, _a);
        torsoPoint(P, b, _b).sub(_a);
        torsoPoint(P, c, _c).sub(_a);
        const du1 = UVt[b * 2]! - UVt[a * 2]!;
        const dv1 = UVt[b * 2 + 1]! - UVt[a * 2 + 1]!;
        const du2 = UVt[c * 2]! - UVt[a * 2]!;
        const dv2 = UVt[c * 2 + 1]! - UVt[a * 2 + 1]!;
        const det = du1 * dv2 - du2 * dv1;
        if (Math.abs(det) > 1e-12) {
          const r = 1 / det;
          tangents[k * 8 + 2] = (_b.x * dv2 - _c.x * dv1) * r;
          tangents[k * 8 + 3] = (_b.y * dv2 - _c.y * dv1) * r;
          tangents[k * 8 + 4] = (_b.z * dv2 - _c.z * dv1) * r;
          tangents[k * 8 + 5] = (_c.x * du1 - _b.x * du2) * r;
          tangents[k * 8 + 6] = (_c.y * du1 - _b.y * du2) * r;
          tangents[k * 8 + 7] = (_c.z * du1 - _b.z * du2) * r;
        }
      }
      const T = new THREE.Vector3();
      const B = new THREE.Vector3();
      const root = new THREE.Vector3();
      const n = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        const k = e.nearestRoot[i]!;
        if (k < 0) continue;
        const u0 = tangents[k * 8]!;
        const v0 = tangents[k * 8 + 1]!;
        T.set(tangents[k * 8 + 2]!, tangents[k * 8 + 3]!, tangents[k * 8 + 4]!);
        B.set(tangents[k * 8 + 5]!, tangents[k * 8 + 6]!, tangents[k * 8 + 7]!);
        const tl = T.length();
        const bl = B.length();
        if (tl < 1e-9 || bl < 1e-9) {
          uv.setXY(i, u0, v0);
          continue;
        }
        root.fromBufferAttribute(pos, e.row0[k]!);
        _p.fromBufferAttribute(pos, i).sub(root);
        n.crossVectors(T, B).normalize();
        // Offsets in mm along the texture axes; the part along the skin normal continues along v.
        const oT = mirror(_p.dot(T) / tl / MM, UV_WINDOW_MM);
        const oB = mirror((_p.dot(B) / bl + Math.abs(_p.dot(n))) / MM, UV_WINDOW_MM);
        uv.setXY(i, u0 + (oT * MM) / tl, v0 + (oB * MM) / bl);
      }
      uv.needsUpdate = true;
    }
  };

  const fD = new THREE.Vector3();
  const fC = new THREE.Vector3();
  const fN0 = new THREE.Vector3();
  const fN1 = new THREE.Vector3();
  const fQ = new THREE.Quaternion();
  const fG = new THREE.Vector3();
  const fRootD: THREE.Vector3[] = [];
  // A moving seam cannot inherit the weights of the nearest triangle at mount time.
  // Sample the post-contact torso instead. Never add the static weld displacement twice.
  const followLiveEdges = (e: Entry) => {
    const { liveEdge, contactRoots } = e.spec;
    if (!liveEdge || !contactRoots || !e.snapped) return null;
    const g = e.mesh.geometry;
    const si = g.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sw = g.getAttribute('skinWeight') as THREE.BufferAttribute;
    const ti = torsoGeo.getAttribute('skinIndex');
    const tw = torsoGeo.getAttribute('skinWeight');
    const mix = new Map<number, number>();
    const indices: number[] = [];
    const weights: number[] = [];
    const add = (v: number, amount: number) => {
      for (let j = 0; j < 4; j++) {
        const bone = ti.getComponent(v, j);
        mix.set(bone, (mix.get(bone) ?? 0) + tw.getComponent(v, j) * amount);
      }
    };
    const edges = Array.from(e.row0, (_, k) => liveEdge(k));
    if (!edges.length || !edges.some(Boolean)) return null;
    const isEdgeValid = (x: { a: number; b: number; t: number } | null | undefined): x is { a: number; b: number; t: number } =>
      !!x && Number.isInteger(x.a) && Number.isInteger(x.b) && x.a >= 0 && x.b >= 0 && x.a < ti.count && x.b < ti.count && x.t >= 0 && x.t <= 1;
    let moved = false;
    let changed = false;
    for (let k = 0; k < edges.length; k++) {
      const v = e.row0[k]!;
      const edge = edges[k];
      const delta = (fRootD[k] ??= new THREE.Vector3());
      mix.clear();
      if (isEdgeValid(edge)) {
        const { a, b, t } = edge;
        // Include the current morph, but leave bone transforms to the shared GPU skinning path.
        THREE.Mesh.prototype.getVertexPosition.call(opts.torsoMesh, a, _p);
        THREE.Mesh.prototype.getVertexPosition.call(opts.torsoMesh, b, _q);
        delta
          .copy(_p)
          .lerp(_q, t)
          .sub(_q.fromArray(e.snapped, v * 3));
        if (delta.lengthSq() > 1e-16) moved = true;
        add(a, 1 - t);
        add(b, t);
        fitEdgeInfluences(mix, opts.skeleton);
      } else {
        // Roots that return null fall back cleanly to their static skin weld instead of aborting live tracking.
        delta.set(0, 0, 0);
        for (let c = 0; c < 3; c++) {
          const wv = e.weld.tri[k * 3 + c]!;
          const bw = e.weld.bary[k * 3 + c]!;
          if (bw > 0) add(wv, bw);
        }
      }
      topFour(mix, indices, weights);
      for (let j = 0; j < 4 && !changed; j++) {
        changed = si.getComponent(v, j) !== indices[j] || sw.getComponent(v, j) !== Math.fround(weights[j]!);
      }
      si.setXYZW(v, indices[0]!, indices[1]!, indices[2]!, indices[3]!);
      sw.setXYZW(v, weights[0]!, weights[1]!, weights[2]!, weights[3]!);
    }
    // A rebind repaints the entire grid, even when all root weights happen to agree.
    if (!changed && e.lastSkinVersion === sw.version) return moved;
    for (let i = 0; i < si.count; i++) {
      const v = e.row0[contactRoots[i] ?? -1];
      if (v === undefined || v === i) continue;
      si.copyAt(i, si, v);
      sw.copyAt(i, sw, v);
    }
    si.needsUpdate = sw.needsUpdate = true;
    e.lastSkinVersion = sw.version;
    return moved;
  };
  const followContactsOf = (e: Entry, contacts: AppendageContactSource | null) => {
    if (e.status !== 'ready' || !e.snapped || !e.snappedN || !weldValid(e)) return;
    const g = e.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
    if (pos.array.length !== e.snapped.length || nrm.array.length !== e.snappedN.length) return;
    const n0 = e.row0.length;
    let any = false;
    const live = e.spec.liveEdge ? followLiveEdges(e) : null;
    if (live !== null) {
      fN0.set(0, 0, 0);
      fN1.set(0, 0, 0);
      fD.set(0, 0, 0);
      any = live || !!contacts?.solids().length;
    } else if (contacts && n0) {
      // The skin's displacement at each welded root vertex, and the tilt of the welded triangles.
      const S = opts.staticPositions();
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const da = new THREE.Vector3();
      const db = new THREE.Vector3();
      const dc = new THREE.Vector3();
      fD.set(0, 0, 0);
      fN0.set(0, 0, 0);
      fN1.set(0, 0, 0);
      for (let k = 0; k < n0; k++) {
        const [ia, ib, ic] = [e.weld.tri[k * 3]!, e.weld.tri[k * 3 + 1]!, e.weld.tri[k * 3 + 2]!];
        const ha = contacts.addDisplacement(ia, da.set(0, 0, 0));
        const hb = contacts.addDisplacement(ib, db.set(0, 0, 0));
        const hc = contacts.addDisplacement(ic, dc.set(0, 0, 0));
        if (ha || hb || hc) any = true;
        const rd = (fRootD[k] ??= new THREE.Vector3());
        rd.set(0, 0, 0)
          .addScaledVector(da, e.weld.bary[k * 3]!)
          .addScaledVector(db, e.weld.bary[k * 3 + 1]!)
          .addScaledVector(dc, e.weld.bary[k * 3 + 2]!);
        fD.add(rd);
        torsoPoint(S, ia, a);
        torsoPoint(S, ib, b);
        torsoPoint(S, ic, c);
        fN0.add(_p.subVectors(b, a).cross(_q.subVectors(c, a)));
        a.add(da);
        b.add(db);
        c.add(dc);
        fN1.add(_p.subVectors(b, a).cross(_q.subVectors(c, a)));
      }
      fD.divideScalar(n0);
    }
    const solids = any && contacts ? contacts.solids() : [];
    if (!any) {
      if (!e.contactMoved) return;
      // Settled: back to the snapped shape.
      (pos.array as Float32Array).set(e.snapped);
      (nrm.array as Float32Array).set(e.snappedN);
      pos.needsUpdate = true;
      nrm.needsUpdate = true;
      e.contactMoved = false;
      return;
    }
    fQ.identity();
    if (fN0.lengthSq() > 1e-20 && fN1.lengthSq() > 1e-20) {
      fN0.normalize();
      fN1.normalize();
      // The weld triangles' winding may face either way; only their change in tilt matters.
      fQ.setFromUnitVectors(fN0, fN1);
    }
    fC.set(0, 0, 0);
    for (let k = 0; k < n0; k++) fC.add(_p.fromArray(e.snapped, e.row0[k]! * 3));
    fC.divideScalar(n0);
    const P = pos.array as Float32Array;
    const N = nrm.array as Float32Array;
    const isRoot = new Uint8Array(pos.count);
    for (let k = 0; k < n0; k++) isRoot[e.row0[k]!] = 1;
    // How deep the displaced root sits in each solid: in bind space the spring bones take part of a press, so the skin
    // there can still be inside; the appendage may go as deep as its root and no deeper.
    const floorMm = solids.map((s) => {
      let worst = 0;
      for (let k = 0; k < n0; k++)
        worst = Math.min(worst, placedSignedDistanceMm(s.placed, _p.fromArray(e.snapped!, e.row0[k]! * 3).add(fRootD[k]!)));
      return worst;
    });
    const roots = e.spec.contactRoots;
    const softness = Math.min(5, Math.max(0, e.spec.compressionMm ?? 0));
    let clamped = false;
    for (let i = 0; i < pos.count; i++) {
      if (isRoot[i]) continue;
      _p.fromArray(e.snapped, i * 3);
      const k = roots?.[i] ?? -1;
      // Cap transition width at 40% of the distance from the welded centre.
      const transition = softness ? Math.min(softness, (_p.distanceTo(fC) / MM) * 0.4) : 0;
      if (Number.isInteger(k) && k >= 0 && k < n0) {
        _q.fromArray(e.snapped, e.row0[k]! * 3);
        _p.sub(_q).applyQuaternion(fQ).add(_q).add(fRootD[k]!);
        clamped = true;
      } else _p.sub(fC).applyQuaternion(fQ).add(fC).add(fD);
      // Nothing of the appendage goes deeper into a solid than the skin it stands on: push it out along the normal.
      for (let si = 0; si < solids.length; si++) {
        const sd = placedSignedDistanceMm(solids[si]!.placed, _p, fG);
        const gap = sd - floorMm[si]!;
        if (gap < transition * 3) {
          // Smooth maximum of the signed distance and the weld floor.
          // Keep a positive slope inside the solid, preserving layer order.
          const hard = Math.max(0, -gap);
          const extra = transition ? (Math.hypot(gap, transition) - Math.abs(gap)) * 0.5 * (1 - smoothstep(transition, transition * 3, gap)) : 0;
          _p.addScaledVector(fG, (hard + extra) * MM * solids[si]!.envelope);
          clamped = true;
        }
      }
      const offset = i * 3;
      P[offset] = _p.x;
      P[offset + 1] = _p.y;
      P[offset + 2] = _p.z;
      _q.fromArray(e.snappedN, offset).applyQuaternion(fQ);
      N[offset] = _q.x;
      N[offset + 1] = _q.y;
      N[offset + 2] = _q.z;
    }
    for (let k = 0; k < n0; k++) {
      const v = e.row0[k]!;
      _p.fromArray(e.snapped, v * 3)
        .add(fRootD[k]!)
        .toArray(P, v * 3);
      _q.fromArray(e.snappedN, v * 3)
        .applyQuaternion(fQ)
        .toArray(N, v * 3);
    }
    if (clamped) {
      // A tip flattened against a solid needs its own normals; the root keeps the skin's.
      const keep = new Float32Array(n0 * 3);
      for (let k = 0; k < n0; k++) keep.set(N.subarray(e.row0[k]! * 3, e.row0[k]! * 3 + 3), k * 3);
      updateDynamicNormals(g, e.spec.normalWeighting);
      for (let k = 0; k < n0; k++) N.set(keep.subarray(k * 3, k * 3 + 3), e.row0[k]! * 3);
      e.spec.finalizeNormals?.(g);
    }
    pos.needsUpdate = true;
    nrm.needsUpdate = true;
    e.contactMoved = true;
  };

  /**
   * Carry the torso's GPU morph targets (pose and arousal correctives) onto the appendage: every vertex takes the
   * delta of the skin at its welded root, so the appendage rides a corrective puff with the seam closed. Influences
   * are read live from the torso mesh (see `shareMorphInfluences`), so no per-frame work is needed.
   */
  const transferMorphs = (e: Entry) => {
    const g = e.mesh.geometry;
    const src = torsoGeo.morphAttributes.position as THREE.BufferAttribute[] | undefined;
    const n = g.getAttribute('position').count;
    if (!src?.length || src[0]!.count !== e.torsoCount) {
      if (g.morphAttributes.position) {
        g.morphAttributes = {};
        g.dispose();
      }
      return;
    }
    const tmp = [0, 0, 0];
    g.morphAttributes = {
      position: src.map((attr) => {
        const out = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const k = e.nearestRoot[i]!;
          if (k < 0) continue;
          interp(attr.array, 3, e.weld, k, tmp);
          out[i * 3] = tmp[0]!;
          out[i * 3 + 1] = tmp[1]!;
          out[i * 3 + 2] = tmp[2]!;
        }
        return new THREE.BufferAttribute(out, 3);
      }),
    };
    g.morphTargetsRelative = true;
    // The renderer caches morph textures per geometry by target count only: drop it so new deltas upload.
    g.dispose();
  };

  /** Full bind: weld, nearest-root table, blended weights, soft-tissue paint, texture mapping. */
  /**
   * Ink-outline thickness per vertex (0..1): 0 where the appendage lies on the skin, full from 2.5 mm above it. Height
   * is taken from the nearest welded root vertex along the skin normal under the root (the area-weighted mean of the
   * weld triangles' normals, so a sliver triangle cannot tip it), in authoring space. An inverted hull around a root
   * that lies flat on the skin turns back-facing at grazing views and shows as black flecks on the torso.
   */
  function outlineMask(e: Entry, pos: THREE.BufferAttribute): Float32Array {
    const S = opts.staticPositions();
    const B = opts.basePositions?.();
    const P = B && B.length === S.length ? B : S;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (let k = 0; k < e.row0.length; k++) {
      a.fromArray(P, e.weld.tri[k * 3]! * 3);
      b.fromArray(P, e.weld.tri[k * 3 + 1]! * 3).sub(a);
      c.fromArray(P, e.weld.tri[k * 3 + 2]! * 3).sub(a);
      normal.add(b.cross(c));
    }
    // Point it toward the appendage's bulk (it stands out of the skin), whatever the weld triangles' winding.
    const centroid = new THREE.Vector3();
    const root = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) centroid.add(a.fromBufferAttribute(pos, i));
    centroid.multiplyScalar(1 / Math.max(1, pos.count));
    for (let k = 0; k < e.row0.length; k++) root.add(a.fromBufferAttribute(pos, e.row0[k]!));
    root.multiplyScalar(1 / Math.max(1, e.row0.length));
    if (normal.lengthSq() < 1e-20) normal.copy(centroid).sub(root);
    if (normal.lengthSq() < 1e-20) normal.set(0, 0, 1);
    normal.normalize();
    if (normal.dot(a.copy(centroid).sub(root)) < 0) normal.negate();
    const mask = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = e.nearestRoot[i]!;
      if (k < 0) {
        mask[i] = 1;
        continue;
      }
      const h = a.fromBufferAttribute(pos, i).sub(b.fromBufferAttribute(pos, e.row0[k]!)).dot(normal) / MM;
      mask[i] = smoothstep(0.4, 2.5, h);
    }
    return mask;
  }

  const bind = (e: Entry) => {
    const wasReady = e.status === 'ready';
    const srcPos = e.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    if (e.source.length === srcPos.array.length) (srcPos.array as Float32Array).set(e.source);
    else e.source = new Float32Array(srcPos.array as Float32Array);
    const weld = computeWeld(e);
    if (!weld) {
      e.status = 'failed';
      e.mesh.visible = false;
      return;
    }
    e.weld = weld;
    e.torsoCount = opts.staticPositions().length / 3;
    e.status = 'ready';
    if (!wasReady) e.mesh.visible = true;
    const g = e.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const n = pos.count;
    // Nearest welded root vertex per vertex, at bind time (before snapping, distances are what the attachment built).
    e.nearestRoot = new Int32Array(n).fill(-1);
    e.rootDistMm = new Float32Array(n);
    const roots = Array.from(e.row0, (v) => new THREE.Vector3().fromBufferAttribute(pos, v));
    for (let i = 0; i < n; i++) {
      _p.fromBufferAttribute(pos, i);
      let best = -1;
      let bestD = Infinity;
      for (let k = 0; k < roots.length; k++) {
        const d = roots[k]!.distanceToSquared(_p);
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      e.nearestRoot[i] = best;
      e.rootDistMm[i] = Math.sqrt(bestD) / MM;
    }
    for (let k = 0; k < e.row0.length; k++) {
      e.nearestRoot[e.row0[k]!] = k;
      e.rootDistMm[e.row0[k]!] = 0;
    }
    g.setAttribute('aOutlineMask', new THREE.BufferAttribute(outlineMask(e, pos), 1));
    snapAndMap(e);
    e.repairedVersion = undefined;
    e.lastSkinVersion = undefined;
    if (!e.spec.liveEdge) transferMorphs(e);

    // Weights: the skin's pre-spring weights at the weld, blending into the drive bone with distance from the root.
    const base = opts.softTissue?.baseSkinOf(torsoGeo) ?? {
      index: (torsoGeo.getAttribute('skinIndex') as THREE.BufferAttribute).array,
      weight: (torsoGeo.getAttribute('skinWeight') as THREE.BufferAttribute).array,
    };
    const drive = opts.skeleton.bones.indexOf(opts.bonesByName[e.spec.driveBone ?? 'hips'] ?? opts.bonesByName.hips!);
    const blendMm = Math.max(0.5, e.spec.blendMm ?? 12);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const rootSkin = e.row0.length ? new Array<Map<number, number>>(e.row0.length) : [];
    for (let k = 0; k < e.row0.length; k++) {
      const m = new Map<number, number>();
      for (let c = 0; c < 3; c++) {
        const v = e.weld.tri[k * 3 + c]!;
        const bw = e.weld.bary[k * 3 + c]!;
        for (let j = 0; j < 4; j++) {
          const w = base.weight[v * 4 + j]! * bw;
          if (w <= 0) continue;
          const bi = base.index[v * 4 + j]!;
          m.set(bi, (m.get(bi) ?? 0) + w);
        }
      }
      rootSkin[k] = m;
    }
    const idx = [0, 0, 0, 0];
    const wts = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const k = e.nearestRoot[i]!;
      const a = drive >= 0 ? smoothstep(0, blendMm, e.rootDistMm[i]!) : 0;
      const m = new Map<number, number>();
      for (const [bi, w] of rootSkin[k] ?? []) m.set(bi, w * (1 - a));
      if (drive >= 0 && a > 0) m.set(drive, (m.get(drive) ?? 0) + a);
      topFour(m, idx, wts);
      for (let j = 0; j < 4; j++) {
        si[i * 4 + j] = idx[j]!;
        sw[i * 4 + j] = wts[j]!;
      }
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    if (!g.getAttribute('regionTint')) {
      const tint = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) tint[i * 4 + 3] = 1;
      g.setAttribute('regionTint', new THREE.BufferAttribute(tint, 4));
    }
    // Spring bones paint the appendage from the same field as the skin, so the weld jiggles with it.
    if (!e.spec.liveEdge) opts.softTissue?.repaint(g);
    g.computeBoundingSphere();
  };

  const seamGapMm = (e: Entry): number => {
    if (!weldValid(e)) return Infinity;
    const pos = e.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const P = opts.staticPositions();
    const tmp = [0, 0, 0];
    let worst = 0;
    for (let k = 0; k < e.row0.length; k++) {
      interp(P, 3, e.weld, k, tmp);
      _p.fromBufferAttribute(pos, e.row0[k]!);
      worst = Math.max(worst, _p.distanceTo(_q.set(tmp[0]!, tmp[1]!, tmp[2]!)) / MM);
    }
    return worst;
  };

  /** The appendage (and its outline) use the torso's live morph influences and dictionary. */
  const shareMorphInfluences = (m: THREE.Mesh) => {
    Object.defineProperty(m, 'morphTargetInfluences', {
      configurable: true,
      get: () => opts.torsoMesh.morphTargetInfluences,
      set: () => {},
    });
    Object.defineProperty(m, 'morphTargetDictionary', {
      configurable: true,
      get: () => opts.torsoMesh.morphTargetDictionary,
      set: () => {},
    });
  };

  const unregister = (e: Entry) => {
    if (entries.get(e.spec.id) === e) entries.delete(e.spec.id);
    if (e.status === 'disposed') return;
    e.status = 'disposed';
    opts.softTissue?.removePaintTarget(e.mesh.geometry);
    e.mesh.removeFromParent();
    e.outline?.removeFromParent();
  };

  const system: SkinAppendageSystem = {
    register(spec) {
      if (!spec?.id || !spec.geometry?.getAttribute('position') || !spec.geometry.index || !spec.rootRows?.[0]?.length) return null;
      if (spec.adultOnly && !opts.allowAdult) return null;
      const prior = entries.get(spec.id);
      if (prior) unregister(prior);
      const resolvedMat =
        spec.material === 'mucosa' ? opts.mucosaMaterial : spec.material && typeof spec.material !== 'string' ? spec.material : opts.skinMaterial;
      const mesh = new THREE.SkinnedMesh(spec.geometry, resolvedMat);
      mesh.name = `appendage_${spec.id}`;
      mesh.frustumCulled = false;
      mesh.userData.skinAppendage = spec.id;
      mesh.userData.adultOnly = !!spec.adultOnly;
      opts.parent.add(mesh);
      mesh.bind(opts.skeleton, opts.torsoMesh.bindMatrix.clone());
      shareMorphInfluences(mesh);
      const e = {
        spec,
        mesh,
        outline: null,
        status: 'failed',
        row0: Uint32Array.from(spec.rootRows[0]),
        weld: { tri: new Uint32Array(0), bary: new Float32Array(0) },
        nearestRoot: new Int32Array(0),
        rootDistMm: new Float32Array(0),
        source: new Float32Array((spec.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array),
      } as unknown as Entry;
      e.handle = {
        id: spec.id,
        get status() {
          return e.status;
        },
        get mesh() {
          return e.status === 'disposed' ? null : e.mesh;
        },
        update: () => {
          if (e.status === 'disposed') return;
          const source = e.mesh.geometry.getAttribute('position').array;
          if (e.source.length !== source.length) e.source = new Float32Array(source.length);
          e.source.set(source);
          if (e.status === 'ready') snapAndMap(e);
        },
        rebind: () => {
          if (e.status !== 'disposed') bind(e);
        },
        seamGapMm: () => seamGapMm(e),
        dispose: () => unregister(e),
      };
      entries.set(spec.id, e);
      if (opts.deferBind?.()) {
        e.status = 'pending';
        mesh.visible = false;
      } else bind(e);
      if (spec.outline !== false && opts.attachOutline) {
        e.outline = opts.attachOutline(mesh.name, spec.geometry);
        if (e.outline) {
          e.outline.userData.sourceMesh = mesh;
          e.outline.bind(opts.skeleton, opts.torsoMesh.bindMatrix.clone());
          shareMorphInfluences(e.outline);
          e.outline.visible = mesh.visible && e.outline.userData.visibleIn3D !== false;
        }
      }
      return e.handle;
    },
    rebindAll() {
      for (const e of entries.values()) {
        bind(e);
        if (e.outline) e.outline.visible = e.mesh.visible && e.outline.userData.visibleIn3D !== false;
      }
    },
    resnapAll() {
      for (const e of entries.values()) if (e.status === 'ready') snapAndMap(e);
    },
    bindPending() {
      let any = false;
      for (const e of entries.values()) {
        if (e.status !== 'pending') continue;
        any = true;
        bind(e);
        if (e.outline) e.outline.visible = e.mesh.visible && e.outline.userData.visibleIn3D !== false;
      }
      return any;
    },
    rootDiscs() {
      const out: Array<{ point: THREE.Vector3; radiusMm: number }> = [];
      for (const e of entries.values()) if (e.status === 'ready' && e.mesh.visible && e.disc && weldValid(e)) out.push(e.disc);
      return out;
    },
    followContacts(contacts) {
      for (const e of entries.values()) {
        followContactsOf(e, contacts);
        const weld = e.spec.repairWelds;
        if (!weld || e.status !== 'ready') continue;
        const g = e.mesh.geometry;
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        const n = g.getAttribute('normal');
        if (e.repairedVersion === p.version) continue;
        if (!g.index || p.count !== weld.length) continue;
        const pinned = new Uint8Array(p.count);
        for (const v of e.row0) pinned[weld[v]!] = 1;
        repairFoldedFaces(
          p.array as Float32Array,
          g.index.array,
          n.array as Float32Array,
          () => {
            updateDynamicNormals(g, e.spec.normalWeighting);
            e.spec.finalizeNormals?.(g);
            p.needsUpdate = n.needsUpdate = true;
          },
          weld,
          (i, d) => {
            if (pinned[weld[i]!]) d.set(0, 0, 0);
          },
          undefined,
          e.spec.minimumFaceQuality,
        );
        e.repairedVersion = p.version;
      }
    },
    list: () => [...entries.values()].map((e) => e.handle),
    cost() {
      const out = { meshes: 0, triangles: 0, vertices: 0, morphVertices: 0 };
      for (const e of entries.values()) {
        if (e.status !== 'pending' && (e.status !== 'ready' || !e.mesh.visible)) continue;
        const g = e.mesh.geometry;
        const n = g.getAttribute('position').count;
        out.meshes++;
        out.triangles += (g.index?.count ?? n) / 3;
        out.vertices += n;
        if (g.morphAttributes.position?.length) out.morphVertices += n;
      }
      return out;
    },
    refineHints(live = false) {
      const out: RootHint[] = [];
      for (const e of entries.values()) {
        if (e.status !== 'pending' && (e.status !== 'ready' || !e.mesh.visible)) continue;
        if (!e.row0.length || e.source.length < 3) continue;
        const h = rootHint(e);
        if (!live && e.spec.liveEdge) {
          // A live weld takes its placement from the previous skin. Do
          // not feed submillimeter solver motion back into subdivision.
          // The planning disc includes 3 mm of padding, so the live root
          // still fits. Contacts and silhouettes always use rootHint(e).
          const hint = e.planHint;
          if (hint && hint.point.distanceTo(h.point) / MM + Math.abs(hint.radiusMm - h.radiusMm) <= 1) {
            out.push({ ...hint, point: hint.point.clone() });
            continue;
          }
          const stepMm = 0.2;
          h.point
            .divideScalar(stepMm * MM)
            .round()
            .multiplyScalar(stepMm * MM);
          h.radiusMm = Math.round(h.radiusMm / stepMm) * stepMm;
          e.planHint = { ...h, point: h.point.clone() };
        }
        out.push(h);
      }
      return out;
    },
    dispose() {
      for (const e of [...entries.values()]) unregister(e);
    },
  };
  return system;
}
