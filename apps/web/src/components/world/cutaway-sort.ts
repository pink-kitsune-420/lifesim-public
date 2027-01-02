import { plinthOf } from '../../lib/world/house-parts';
import type { PropPart } from '../../lib/world/prop-parts';

export const WALL_SHELL_T = 0.22;

export type WallSide = 'n' | 's' | 'w' | 'e' | 'radial' | 'other';

export interface SolidBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

/** Smooth exponential cutaway alpha damping with instant snap under reduced motion. */
export function smoothCutawayAlpha(current: number | undefined, target: number, dtSeconds: number, reducedMotion: boolean, rate = 9): number {
  if (current === undefined || reducedMotion) return target;
  const next = current + (target - current) * (1 - Math.exp(-Math.max(0.001, dtSeconds) * rate));
  return Math.abs(next - target) < 0.004 ? target : next;
}

export interface CutawayPartGroup {
  parts: PropPart[];
  solid: SolidBox;
  z: number;
  level?: number;
  isRug?: boolean;
}

export interface CutawayWallGroup extends CutawayPartGroup {
  side: WallSide;
  level: number;
  volumeId?: string;
}

export interface DecomposedCutaway {
  floorParts: PropPart[];
  upperFloorGroups: CutawayPartGroup[];
  wallGroups: CutawayWallGroup[];
  partitionParts: PropPart[];
  stairGroups: CutawayPartGroup[];
  interiorGroups: CutawayPartGroup[];
}

function groupBounds(
  o: { x: number; y: number; z: number },
  group: readonly PropPart[],
  underfoot: number,
): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; solid: SolidBox; z: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of group) {
    const pyaw = p.yaw ?? 0;
    const hw = pyaw ? (p.w * Math.abs(Math.cos(pyaw)) + p.d * Math.abs(Math.sin(pyaw))) * 0.5 : p.w * 0.5;
    const hd = pyaw ? (p.d * Math.abs(Math.cos(pyaw)) + p.w * Math.abs(Math.sin(pyaw))) * 0.5 : p.d * 0.5;
    minX = Math.min(minX, o.x + p.x - hw);
    maxX = Math.max(maxX, o.x + p.x + hw);
    minY = Math.min(minY, o.y + p.y);
    maxY = Math.max(maxY, o.y + p.y + p.h);
    minZ = Math.min(minZ, o.z + p.z - hd);
    maxZ = Math.max(maxZ, o.z + p.z + hd);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    solid: {
      x: (minX + maxX) / 2,
      y: minY - underfoot,
      z: (minZ + maxZ) / 2,
      w: Math.max(0.05, maxX - minX),
      h: Math.max(0.05, maxY - minY),
      d: Math.max(0.05, maxZ - minZ),
    },
    z: maxZ,
  };
}

/**
 * Decompose an active cutaway building into strictly typed, tight-AABB layer groups
 * so `orderFrom` never sorts walls over interior furniture or stairs, and upper-storey
 * floor slabs/rugs always sit cleanly above lower walls and below upper-storey content.
 */
export function decomposeCutawayLayers(
  o: { x: number; y: number; z: number; w: number; d: number; houseFall?: number; blueprint?: { storeyH: number } },
  cut: { behind: readonly PropPart[]; front: readonly PropPart[]; level: number },
  underfoot: number,
): DecomposedCutaway {
  const storeyH = o.blueprint?.storeyH ?? 2.8;
  const baseH = plinthOf(o.houseFall ?? 0);
  const allParts = [...cut.behind, ...cut.front];
  const floorParts: PropPart[] = [];
  const upperFloorGroups: CutawayPartGroup[] = [];
  const wallBuckets = new Map<string, { level: number; side: WallSide; volumeId?: string; octant?: number; parts: PropPart[] }>();
  const partitionParts: PropPart[] = [];
  const stairParts: PropPart[] = [];
  const interiorParts: PropPart[] = [];

  const pushWall = (level: number, side: WallSide, p: PropPart, volumeId?: string, octant?: number) => {
    const key =
      octant !== undefined
        ? `${level}:rad:${octant}:${volumeId ?? 'main'}`
        : volumeId && volumeId !== 'main'
          ? `${level}:${side}:${volumeId}`
          : `${level}:${side}`;
    let entry = wallBuckets.get(key);
    if (!entry) {
      entry = {
        level,
        side,
        ...(volumeId ? { volumeId } : {}),
        ...(octant !== undefined ? { octant } : {}),
        parts: [],
      };
      wallBuckets.set(key, entry);
    }
    entry.parts.push(p);
  };

  for (const p of allParts) {
    const hl = p.houseLayer;
    const lv = hl?.level ?? 0;
    const floorTopY = baseH + lv * storeyH;

    if (hl?.role === 'base') {
      floorParts.push(p);
    } else if (hl?.role === 'floor' && lv >= 1 && lv <= cut.level && p.h <= 0.03 && p.y <= floorTopY + 0.03) {
      // Upper-storey flat area rug: sit strictly above upper-storey slab and below upper-storey furniture/player.
      const cx = o.x + p.x;
      const cz = o.z + p.z;
      upperFloorGroups.push({
        parts: [p],
        solid: {
          x: cx,
          y: o.y + floorTopY - 0.02 - underfoot,
          z: cz,
          w: Math.max(0.05, p.w),
          h: 0.02,
          d: Math.max(0.05, p.d),
        },
        z: -1e4 + lv * 100 + 50,
        level: lv,
        isRug: true,
      });
    } else if (hl?.role === 'floor' && lv >= 1 && lv <= cut.level && p.h <= 0.16 && Math.max(p.w, p.d) > 1.0 && p.y <= floorTopY + 0.03) {
      // Upper-storey floor slab rectangle: sit strictly above lower-storey walls and below upper-storey rug/content.
      const cx = o.x + p.x;
      const cz = o.z + p.z;
      upperFloorGroups.push({
        parts: [p],
        solid: {
          x: cx,
          y: o.y + floorTopY - 0.1 - underfoot,
          z: cz,
          w: Math.max(0.05, p.w),
          h: 0.08,
          d: Math.max(0.05, p.d),
        },
        z: -1e4 + lv * 100,
        level: lv,
        isRug: false,
      });
    } else if (hl?.role === 'floor' && lv === 0 && p.h <= 0.03 && p.y <= floorTopY + 0.03) {
      floorParts.push(p);
    } else if (hl?.role === 'wall' && hl.ext) {
      if (hl.outNx !== undefined || hl.outNz !== undefined) {
        const ang = Math.atan2(hl.outNz ?? 0, hl.outNx ?? 0);
        const oct = ((Math.round((ang / (Math.PI * 2)) * 8) % 8) + 8) % 8;
        pushWall(lv, 'radial', p, hl.volumeId, oct);
      } else {
        let side: WallSide = 'other';
        // A piece at a corner belongs to the wall it runs along: otherwise that wall seems to end before the corner.
        if (p.d > p.w && p.x < -o.w / 2 + 0.65) side = 'w';
        else if (p.d > p.w && p.x > o.w / 2 - 0.65) side = 'e';
        else if (p.z < -o.d / 2 + 0.65) side = 'n';
        else if (p.z > o.d / 2 - 0.65) side = 's';
        else if (p.x < -o.w / 2 + 0.65) side = 'w';
        else if (p.x > o.w / 2 - 0.65) side = 'e';
        pushWall(lv, side, p, hl.volumeId);
      }
    } else if (hl?.role === 'wall' && !hl.ext) {
      partitionParts.push(p);
    } else if (hl?.role === 'stair') {
      stairParts.push(p);
    } else {
      // Skip downstairs furniture on upper-storey cutaways so it never bleeds through the upper floor slab.
      if (hl && hl.role === 'floor' && hl.level < cut.level) continue;
      interiorParts.push(p);
    }
  }

  // Clamp legacy single-box cardinal exterior wall buckets strictly to their storey band and outer shell.
  // Radial/per-wing buckets keep their tight `groupBounds` so courtyard & curved walls sort accurately.
  const wallGroups: CutawayWallGroup[] = [];
  for (const entry of wallBuckets.values()) {
    if (!entry.parts.length) continue;
    const { level: lv, side, volumeId } = entry;
    const isPerWing = side === 'radial' || (volumeId !== undefined && volumeId !== 'main');
    let { minX, maxX, minY, maxY, minZ, maxZ } = groupBounds(o, entry.parts, underfoot);
    if (!isPerWing) {
      if (side === 'n') {
        minZ = o.z - o.d / 2;
        maxZ = o.z - o.d / 2 + WALL_SHELL_T;
      } else if (side === 's') {
        minZ = o.z + o.d / 2 - WALL_SHELL_T;
        maxZ = o.z + o.d / 2;
      } else if (side === 'w') {
        minX = o.x - o.w / 2;
        maxX = o.x - o.w / 2 + WALL_SHELL_T;
        minZ = Math.min(maxZ - 0.05, minZ + 0.04);
        maxZ = Math.max(minZ + 0.05, maxZ - 0.04);
      } else if (side === 'e') {
        minX = o.x + o.w / 2 - WALL_SHELL_T;
        maxX = o.x + o.w / 2;
        minZ = Math.min(maxZ - 0.05, minZ + 0.04);
        maxZ = Math.max(minZ + 0.05, maxZ - 0.04);
      }
    }
    if (o.blueprint) {
      minY = Math.max(minY, o.y + baseH + lv * storeyH);
      if (lv < cut.level) {
        maxY = Math.min(maxY, o.y + baseH + (lv + 1) * storeyH - 0.1);
      }
    }
    wallGroups.push({
      side,
      level: lv,
      ...(volumeId ? { volumeId } : {}),
      parts: entry.parts,
      solid: {
        x: (minX + maxX) / 2,
        y: minY - underfoot,
        z: (minZ + maxZ) / 2,
        w: Math.max(0.05, maxX - minX),
        h: Math.max(0.05, maxY - minY),
        d: Math.max(0.05, maxZ - minZ),
      },
      z: lv < cut.level ? -5e4 + lv * 1000 + maxZ : maxZ,
    });
  }

  // Group each stair tread with its matching support pillar by footprint center (without chaining adjacent steps).
  const stairGroups: CutawayPartGroup[] = [];
  const stairBuckets: { x: number; z: number; level: number; parts: PropPart[] }[] = [];
  for (const p of stairParts) {
    const lv = p.houseLayer?.level ?? 0;
    let bucket = stairBuckets.find((b) => b.level === lv && Math.hypot(b.x - p.x, b.z - p.z) < 0.08);
    if (!bucket) {
      bucket = { x: p.x, z: p.z, level: lv, parts: [] };
      stairBuckets.push(bucket);
    }
    bucket.parts.push(p);
  }
  for (const b of stairBuckets) {
    const gb = groupBounds(o, b.parts, underfoot);
    stairGroups.push({ parts: b.parts, solid: gb.solid, z: gb.z, level: b.level });
  }

  // Cluster touching furniture sub-parts by 3D AABB overlap so bookcases, sofas, TV stands, stoves stay whole.
  const interiorGroups: CutawayPartGroup[] = [];
  if (interiorParts.length) {
    const n = interiorParts.length;
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]!]!;
        i = parent[i]!;
      }
      return i;
    };
    const tol = 0.04;
    const boxes = interiorParts.map((p) => ({
      x0: p.x - p.w / 2 - tol,
      x1: p.x + p.w / 2 + tol,
      y0: p.y - tol,
      y1: p.y + p.h + tol,
      z0: p.z - p.d / 2 - tol,
      z1: p.z + p.d / 2 + tol,
    }));
    for (let i = 0; i < n; i++) {
      const a = boxes[i]!;
      for (let j = i + 1; j < n; j++) {
        const bb = boxes[j]!;
        if (a.x0 <= bb.x1 && a.x1 >= bb.x0 && a.y0 <= bb.y1 && a.y1 >= bb.y0 && a.z0 <= bb.z1 && a.z1 >= bb.z0) {
          const ri = find(i);
          const rj = find(j);
          if (ri !== rj) parent[ri] = rj;
        }
      }
    }
    const clusters = new Map<number, PropPart[]>();
    for (let i = 0; i < n; i++) {
      const r = find(i);
      let list = clusters.get(r);
      if (!list) clusters.set(r, (list = []));
      list.push(interiorParts[i]!);
    }
    for (const cl of clusters.values()) {
      const gb = groupBounds(o, cl, underfoot);
      const lv = cl[0]?.houseLayer?.level;
      interiorGroups.push({ parts: cl, solid: gb.solid, z: gb.z, ...(lv !== undefined ? { level: lv } : {}) });
    }
  }

  return { floorParts, upperFloorGroups, wallGroups, partitionParts, stairGroups, interiorGroups };
}
