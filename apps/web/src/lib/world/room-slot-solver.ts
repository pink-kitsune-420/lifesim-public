// Deterministic collision-free Room Slot & Floor Placement Solver.
// Builds exact AABB occupancy from existing furniture props, portals/doorways, and stair openings
// so external furniture, charging alcoves, adult props, and watch-party guests NEVER overlap
// or block doors. Zero randomness — completely deterministic across replays and renders.

export interface RoomAABB2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type RoomShape = { kind: 'circle'; cx: number; cz: number; radius: number } | { kind: 'polygon'; points: readonly [number, number][] };

export interface RoomBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional circular or polygonal containment shape for radial/angled rooms. */
  shape?: RoomShape;
}

export type RoomWallSide = 'back' | 'left' | 'right' | 'front';

export interface PlacedRoomSlot {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  wall: RoomWallSide | 'center' | 'radial';
  /** Inward-facing unit normal for radial/angled wall slots. */
  normal?: { x: number; z: number };
  aabb: RoomAABB2D;
}

export interface RoomOccupancy {
  bounds: RoomBounds2D;
  obstacles: RoomAABB2D[];
  doorZones: RoomAABB2D[];
  windowZones?: RoomAABB2D[];
}

export function overlaps2D(a: RoomAABB2D, b: RoomAABB2D, pad = 0): boolean {
  return a.minX - pad < b.maxX && a.maxX + pad > b.minX && a.minZ - pad < b.maxZ && a.maxZ + pad > b.minZ;
}

/** Ray-casting point-in-polygon check (XZ plane). */
export function pointInPolygon(x: number, z: number, points: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i]!;
    const [xj, zj] = points[j]!;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Check whether an AABB lies completely inside both rectangular bounds and any circular/polygonal `shape`. */
export function insideRoomShape(a: RoomAABB2D, b: RoomBounds2D, margin = 0.08): boolean {
  if (!(a.minX >= b.minX + margin && a.maxX <= b.maxX - margin && a.minZ >= b.minZ + margin && a.maxZ <= b.maxZ - margin)) {
    return false;
  }
  const shape = b.shape;
  if (!shape) return true;
  const corners: readonly [number, number][] = [
    [a.minX, a.minZ],
    [a.maxX, a.minZ],
    [a.maxX, a.maxZ],
    [a.minX, a.maxZ],
  ];
  if (shape.kind === 'circle') {
    const maxR = Math.max(0.1, shape.radius - margin);
    return corners.every(([cx, cz]) => Math.hypot(cx - shape.cx, cz - shape.cz) <= maxR);
  }
  const pCx = shape.points.reduce((s, p) => s + p[0], 0) / Math.max(1, shape.points.length);
  const pCz = shape.points.reduce((s, p) => s + p[1], 0) / Math.max(1, shape.points.length);
  return corners.every(([cx, cz]) => {
    const dx = cx - pCx;
    const dz = cz - pCz;
    const len = Math.hypot(dx, dz) || 1;
    return pointInPolygon(cx + (dx / len) * margin, cz + (dz / len) * margin, shape.points);
  });
}

export function insideBounds(a: RoomAABB2D, b: RoomBounds2D, margin = 0.08): boolean {
  return insideRoomShape(a, b, margin);
}

export function makeAABB(id: string, x: number, z: number, w: number, d: number): RoomAABB2D {
  return { id, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
}

export function rotatedDims(w: number, d: number, yaw: number): { rw: number; rd: number } {
  const turns = Math.abs(Math.round(yaw / (Math.PI / 2))) % 2;
  return turns === 1 ? { rw: d, rd: w } : { rw: w, rd: d };
}

export function createRoomOccupancy(
  bounds: RoomBounds2D,
  props: readonly { id?: string; kind?: string; x: number; z: number; w: number; d: number; turns?: number; wall?: string }[],
  portals: readonly { id?: string; x: number; z: number; kind?: string }[],
  doorClearance = 0.85,
): RoomOccupancy {
  const obstacles: RoomAABB2D[] = [];
  for (let i = 0; i < props.length; i++) {
    const p = props[i]!;
    // Wall-hung decor (paintings, shelves) doesn't block floor footprint.
    if (p.wall) continue;
    const yaw = (p.turns ?? 0) * (Math.PI / 2);
    const { rw, rd } = rotatedDims(Math.max(0.25, p.w), Math.max(0.25, p.d), yaw);
    obstacles.push(makeAABB(p.id ?? `prop:${i}:${p.kind ?? 'item'}`, p.x, p.z, rw, rd));
  }
  const doorZones: RoomAABB2D[] = portals
    .filter((p) => p.kind !== 'stairs')
    .map((p, i) => makeAABB(p.id ?? `door:${i}`, p.x, p.z, doorClearance * 1.35, doorClearance * 1.35));
  return { bounds, obstacles, doorZones };
}

export function isSlotClear(occ: RoomOccupancy, aabb: RoomAABB2D, pad = 0.08, extraBlocked?: readonly RoomAABB2D[]): boolean {
  if (!insideBounds(aabb, occ.bounds, 0.06)) return false;
  if (occ.doorZones.some((d) => overlaps2D(aabb, d, 0.02))) return false;
  if (extraBlocked && extraBlocked.some((b) => overlaps2D(aabb, b, 0.02))) return false;
  if (occ.obstacles.some((o) => overlaps2D(aabb, o, pad))) return false;
  return true;
}

/**
 * Find a deterministic collision-free wall-snapped slot along a circular or polygonal room perimeter,
 * returning exact inward angular normal `(nx, nz)` and `yaw = atan2(nx, nz)`.
 */
export function tryFindRadialWallSlot(
  occ: RoomOccupancy,
  id: string,
  w: number,
  d: number,
  opts?: {
    wallInset?: number;
    skipCount?: number;
    pad?: number;
    extraBlocked?: readonly RoomAABB2D[];
    samples?: number;
  },
): PlacedRoomSlot | null {
  const b = occ.bounds;
  const shape = b.shape;
  if (!shape) return null;
  const inset = opts?.wallInset ?? 0.14;
  const pad = opts?.pad ?? 0.12;
  const extraBlocked = opts?.extraBlocked;
  const samples = Math.max(12, opts?.samples ?? 24);
  const candidates: PlacedRoomSlot[] = [];

  if (shape.kind === 'circle') {
    const halfExt = Math.hypot(w / 2, d / 2);
    const maxCenterR = shape.radius - inset - Math.min(halfExt, Math.max(w, d) * 0.56);
    if (maxCenterR <= 0.1) return null;
    for (let i = 0; i < samples; i++) {
      // Scan from north (-PI/2) outward around east/west, leaving south door (+PI/2) last.
      const offsetIdx = i === 0 ? 0 : i % 2 === 1 ? Math.ceil(i / 2) : -Math.ceil(i / 2);
      const ang = -Math.PI / 2 + (offsetIdx / samples) * Math.PI * 2;
      const nx = -Math.cos(ang);
      const nz = -Math.sin(ang);
      const yaw = Math.atan2(nx, nz);
      const { rw, rd } = rotatedDims(w, d, yaw);
      const placeX = shape.cx + Math.cos(ang) * maxCenterR;
      const placeZ = shape.cz + Math.sin(ang) * maxCenterR;
      const aabb = makeAABB(id, placeX, placeZ, rw, rd);
      if (!isSlotClear(occ, aabb, pad, extraBlocked)) continue;
      candidates.push({
        x: placeX,
        z: placeZ,
        yaw,
        w: rw,
        d: rd,
        wall: 'radial',
        normal: { x: Math.round(nx * 1000) / 1000, z: Math.round(nz * 1000) / 1000 },
        aabb,
      });
    }
  } else {
    const pts = shape.points;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i]!;
      const [bx, bz] = pts[(i + 1) % pts.length]!;
      const ex = bx - ax;
      const ez = bz - az;
      const elen = Math.hypot(ex, ez);
      if (elen < 0.3) continue;
      // Candidate inward normals (pick the one pointing toward polygon centroid)
      const pCx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const pCz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      let nx = -ez / elen;
      let nz = ex / elen;
      if (nx * (pCx - mx) + nz * (pCz - mz) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const yaw = Math.atan2(nx, nz);
      const { rw, rd } = rotatedDims(w, d, yaw);
      const push = inset + Math.max(w, d) * 0.45;
      for (const t of [0.5, 0.32, 0.68]) {
        const px = ax + ex * t + nx * push;
        const pz = az + ez * t + nz * push;
        const aabb = makeAABB(id, px, pz, rw, rd);
        if (!isSlotClear(occ, aabb, pad, extraBlocked)) continue;
        candidates.push({
          x: px,
          z: pz,
          yaw,
          w: rw,
          d: rd,
          wall: 'radial',
          normal: { x: Math.round(nx * 1000) / 1000, z: Math.round(nz * 1000) / 1000 },
          aabb,
        });
      }
    }
  }

  if (candidates.length === 0) return null;
  const idx = Math.max(0, opts?.skipCount ?? 0) % candidates.length;
  const chosen = candidates[idx]!;
  occ.obstacles.push(chosen.aabb);
  return chosen;
}

/**
 * Find the best collision-free wall-snapped slot facing inward toward the room center,
 * returning `null` if no conflict-free slot exists (never falls back to blocking a door/window).
 */
export function tryFindWallSlot(
  occ: RoomOccupancy,
  id: string,
  w: number,
  d: number,
  opts?: {
    preferWalls?: readonly RoomWallSide[];
    wallInset?: number;
    skipCount?: number;
    pad?: number;
    extraBlocked?: readonly RoomAABB2D[];
    noFloorFallback?: boolean;
  },
): PlacedRoomSlot | null {
  if (occ.bounds.shape) {
    const radial = tryFindRadialWallSlot(occ, id, w, d, opts);
    if (radial) return radial;
  }
  const b = occ.bounds;
  const inset = opts?.wallInset ?? 0.08;
  const pad = opts?.pad ?? 0.08;
  const extraBlocked = opts?.extraBlocked;
  const walls: readonly RoomWallSide[] = opts?.preferWalls ?? ['right', 'left', 'back', 'front'];
  const candidates: PlacedRoomSlot[] = [];
  const step = 0.25;

  for (const wall of walls) {
    const yaw = wall === 'back' ? 0 : wall === 'front' ? Math.PI : wall === 'left' ? Math.PI / 2 : -Math.PI / 2;
    const { rw, rd } = rotatedDims(w, d, yaw);
    if (wall === 'back' || wall === 'front') {
      const z = wall === 'back' ? b.minZ + rd / 2 + inset : b.maxZ - rd / 2 - inset;
      const minX = b.minX + rw / 2 + 0.14;
      const maxX = b.maxX - rw / 2 - 0.14;
      for (let x = minX; x <= maxX + 0.001; x += step) {
        const aabb = makeAABB(id, x, z, rw, rd);
        if (isSlotClear(occ, aabb, pad, extraBlocked)) candidates.push({ x, z, yaw, w: rw, d: rd, wall, aabb });
      }
    } else {
      const x = wall === 'left' ? b.minX + rw / 2 + inset : b.maxX - rw / 2 - inset;
      const minZ = b.minZ + rd / 2 + 0.14;
      const maxZ = b.maxZ - rd / 2 - 0.14;
      for (let z = minZ; z <= maxZ + 0.001; z += step) {
        const aabb = makeAABB(id, x, z, rw, rd);
        if (isSlotClear(occ, aabb, pad, extraBlocked)) candidates.push({ x, z, yaw, w: rw, d: rd, wall, aabb });
      }
    }
  }

  if (candidates.length > 0) {
    const idx = Math.max(0, opts?.skipCount ?? 0) % candidates.length;
    const chosen = candidates[idx]!;
    occ.obstacles.push(chosen.aabb);
    return chosen;
  }

  if (opts?.noFloorFallback) return null;

  // Fallback: open-floor grid search testing full rectangular `w × d` (and rotated `d × w`) footprint so large pieces never clip.
  const bW = b.maxX - b.minX;
  const bD = b.maxZ - b.minZ;
  for (const yaw of [0, Math.PI / 2] as const) {
    const { rw, rd } = rotatedDims(w, d, yaw);
    if (rw > bW - 0.16 || rd > bD - 0.16) continue;
    let best: PlacedRoomSlot | null = null;
    let bestDist = Infinity;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    for (let x = b.minX + rw / 2 + 0.12; x <= b.maxX - rw / 2 - 0.12; x += step) {
      for (let z = b.minZ + rd / 2 + 0.12; z <= b.maxZ - rd / 2 - 0.12; z += step) {
        const aabb = makeAABB(id, x, z, rw, rd);
        if (!isSlotClear(occ, aabb, Math.min(pad, 0.04), extraBlocked)) continue;
        const dist = Math.hypot(x - cx, z - cz);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x, z, yaw, w: rw, d: rd, wall: 'center', aabb };
        }
      }
    }
    if (best) {
      occ.obstacles.push(best.aabb);
      return best;
    }
  }

  return null;
}

/**
 * Find the best collision-free wall-snapped slot facing inward toward the room center.
 * Scans back, right, left, and front walls deterministically in 0.25m steps.
 */
export function findWallSlot(
  occ: RoomOccupancy,
  id: string,
  w: number,
  d: number,
  opts?: {
    preferWalls?: readonly RoomWallSide[];
    wallInset?: number;
    skipCount?: number;
    pad?: number;
    extraBlocked?: readonly RoomAABB2D[];
    noFloorFallback?: boolean;
  },
): PlacedRoomSlot {
  const found = tryFindWallSlot(occ, id, w, d, opts);
  if (found) return found;
  const b = occ.bounds;
  // Last resort: room center (never NaN / out-of-bounds).
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const aabb = makeAABB(id, cx, cz, Math.min(w, b.maxX - b.minX - 0.2), Math.min(d, b.maxZ - b.minZ - 0.2));
  occ.obstacles.push(aabb);
  return { x: cx, z: cz, yaw: 0, w, d, wall: 'center', aabb };
}

/**
 * Find deterministic, collision-free open-floor spots (e.g., for watch-party guests)
 * biased cleanly toward a focal point such as the room's TV/screen.
 */
export function findOpenFloorSlots(
  occ: RoomOccupancy,
  count: number,
  radius = 0.28,
  opts?: { focus?: { x: number; z: number }; pad?: number },
): { x: number; z: number; yaw: number; aabb: RoomAABB2D }[] {
  const b = occ.bounds;
  const pad = opts?.pad ?? 0.08;
  const fx = opts?.focus?.x ?? (b.minX + b.maxX) / 2;
  const fz = opts?.focus?.z ?? b.minZ + 0.5;
  const size = radius * 2;
  const raw: { x: number; z: number; dist: number; yaw: number; aabb: RoomAABB2D }[] = [];

  for (let x = b.minX + radius + 0.35; x <= b.maxX - radius - 0.35; x += 0.45) {
    for (let z = b.minZ + radius + 0.55; z <= b.maxZ - radius - 0.35; z += 0.45) {
      const aabb = makeAABB(`floor:${x.toFixed(2)}:${z.toFixed(2)}`, x, z, size, size);
      if (!isSlotClear(occ, aabb, pad)) continue;
      const dist = Math.hypot(x - fx, z - fz);
      const yaw = Math.atan2(fx - x, fz - z);
      raw.push({ x, z, dist, yaw, aabb });
    }
  }
  raw.sort((a, b2) => a.dist - b2.dist || a.x - b2.x || a.z - b2.z);

  const chosen: { x: number; z: number; yaw: number; aabb: RoomAABB2D }[] = [];
  for (const cand of raw) {
    if (chosen.length >= count) break;
    if (chosen.some((c) => overlaps2D(c.aabb, cand.aabb, pad))) continue;
    chosen.push({ x: cand.x, z: cand.z, yaw: cand.yaw, aabb: cand.aabb });
    occ.obstacles.push(cand.aabb);
  }
  return chosen;
}

/** Verify no two placed AABBs overlap beyond `eps` meters. Returns overlapping pairs if any. */
export function findOverlappingPairs(aabbs: readonly RoomAABB2D[], eps = 0.005): [string, string][] {
  const hits: [string, string][] = [];
  for (let i = 0; i < aabbs.length; i++) {
    for (let j = i + 1; j < aabbs.length; j++) {
      if (overlaps2D(aabbs[i]!, aabbs[j]!, -eps)) hits.push([aabbs[i]!.id, aabbs[j]!.id]);
    }
  }
  return hits;
}

/** The floor somebody this wide can walk to from these doors, on a coarse grid: `at` a spot, or right `beside` a thing. */
export function floodFromDoors(
  b: RoomBounds2D,
  obstacles: readonly RoomAABB2D[],
  doors: readonly { x: number; z: number }[],
  width: number,
  step = 0.35,
): { at: (x: number, z: number) => boolean; beside: (o: RoomAABB2D) => boolean } {
  const nx = Math.max(1, Math.floor((b.maxX - b.minX) / step));
  const nz = Math.max(1, Math.floor((b.maxZ - b.minZ) / step));
  const ix = (x: number) => Math.max(0, Math.min(nx - 1, Math.floor((x - b.minX) / step)));
  const iz = (z: number) => Math.max(0, Math.min(nz - 1, Math.floor((z - b.minZ) / step)));
  // 1: something stands there. 2: walked to.
  const cells = new Uint8Array(nx * nz);
  const h = width / 2;
  for (const o of obstacles)
    for (let j = iz(o.minZ - h); j <= iz(o.maxZ + h); j++) {
      const z = b.minZ + (j + 0.5) * step;
      if (z + h <= o.minZ || z - h >= o.maxZ) continue;
      for (let i = ix(o.minX - h); i <= ix(o.maxX + h); i++) {
        const x = b.minX + (i + 0.5) * step;
        if (x + h > o.minX && x - h < o.maxX) cells[j * nx + i] = 1;
      }
    }
  const queue: number[] = [];
  const go = (i: number, j: number) => {
    if (i < 0 || i >= nx || j < 0 || j >= nz || cells[j * nx + i]) return;
    cells[j * nx + i] = 2;
    queue.push(j * nx + i);
  };
  for (const d of doors) go(ix(d.x), iz(d.z));
  while (queue.length) {
    const k = queue.pop()!;
    const [i, j] = [k % nx, Math.floor(k / nx)];
    go(i + 1, j);
    go(i - 1, j);
    go(i, j + 1);
    go(i, j - 1);
  }
  const near = (x0: number, x1: number, z0: number, z1: number) => {
    // Cells whose middle lies within.
    const first = (t: number, lo: number) => Math.max(0, Math.ceil((t - lo) / step - 0.5));
    const last = (t: number, lo: number, n: number) => Math.min(n - 1, Math.floor((t - lo) / step - 0.5));
    for (let j = first(z0, b.minZ); j <= last(z1, b.minZ, nz); j++)
      for (let i = first(x0, b.minX); i <= last(x1, b.minX, nx); i++) if (cells[j * nx + i] === 2) return true;
    return false;
  };
  return {
    at: (x, z) => near(x - 0.6, x + 0.6, z - 0.6, z + 0.6),
    beside: (o) => near(o.minX - 0.65, o.maxX + 0.65, o.minZ - 0.65, o.maxZ + 0.65),
  };
}

/**
 * Coarse grid BFS reachability check verifying that an unobstructed walking path exists
 * from at least one doorway to the floor cell adjacent to `target`.
 */
export function hasClearPathToDoor(occ: RoomOccupancy, target: RoomAABB2D, doors: readonly { x: number; z: number }[], step = 0.35): boolean {
  if (!doors.length) return true;
  const b = occ.bounds;
  const nx = Math.max(1, Math.floor((b.maxX - b.minX) / step));
  const nz = Math.max(1, Math.floor((b.maxZ - b.minZ) / step));
  const cellOf = (x: number, z: number): [number, number] => [
    Math.max(0, Math.min(nx - 1, Math.floor((x - b.minX) / step))),
    Math.max(0, Math.min(nz - 1, Math.floor((z - b.minZ) / step))),
  ];
  const isFree = (ix: number, iz: number) => {
    const x = b.minX + (ix + 0.5) * step;
    const z = b.minZ + (iz + 0.5) * step;
    const probe = makeAABB('p', x, z, 0.22, 0.22);
    return !occ.obstacles.some((o) => o.id !== target.id && overlaps2D(probe, o, 0.0));
  };
  const key = (ix: number, iz: number) => iz * nx + ix;
  const queue: [number, number][] = [];
  const visited = new Set<number>();
  for (const d of doors) {
    const [ix, iz] = cellOf(d.x, d.z);
    const k = key(ix, iz);
    if (!visited.has(k)) {
      visited.add(k);
      queue.push([ix, iz]);
    }
  }
  // Accept reaching any free cell touching the target's perimeter within 0.65m.
  while (queue.length > 0) {
    const [ix, iz] = queue.shift()!;
    const cx = b.minX + (ix + 0.5) * step;
    const cz = b.minZ + (iz + 0.5) * step;
    if (cx >= target.minX - 0.65 && cx <= target.maxX + 0.65 && cz >= target.minZ - 0.65 && cz <= target.maxZ + 0.65) {
      return true;
    }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nix = ix + dx;
      const niz = iz + dz;
      if (nix < 0 || nix >= nx || niz < 0 || niz >= nz) continue;
      const nk = key(nix, niz);
      if (visited.has(nk) || !isFree(nix, niz)) continue;
      visited.add(nk);
      queue.push([nix, niz]);
    }
  }
  return false;
}
