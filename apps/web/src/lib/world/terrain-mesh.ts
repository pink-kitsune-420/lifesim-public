// Sparse 3D terrain delta geometry + automatic 2D Side foreground earth cutaway.
// Zero cost (0 triangles, 0 ms) on untouched worlds where `world.flags.terrainDeltas` is absent.

import * as THREE from 'three';
import {
  parseTerrainCellKey,
  strataAt,
  TERRAIN_CELL_M,
  TERRAIN_CHUNK_METRES,
  TERRAIN_LAYER_HEIGHT_M,
  TERRAIN_MATERIAL_COLORS,
  terrainChunkDeltasOf,
  terrainChunkSignature,
  terrainDeltaAt,
  terrainSurfaceOffsetAt,
  worldToTerrainCell,
  type ShoringMaterialId,
  type TerrainCellDelta,
  type TerrainMaterialId,
} from '@lifesim/bundled';
import type { OpenWorld } from './open-world';
import type { PropPart } from './prop-parts';

export interface Rect2D {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/**
 * Exact axis-aligned strip subtraction: returns non-overlapping rectangles covering `base \ union(holes)`.
 * Deterministic and area-preserving.
 */
export function subtractGroundRects(base: Rect2D, holes: readonly Rect2D[]): Rect2D[] {
  let rects: Rect2D[] = [base];
  for (const h of holes) {
    if (h.x1 <= h.x0 || h.z1 <= h.z0) continue;
    const next: Rect2D[] = [];
    for (const r of rects) {
      if (h.x1 <= r.x0 || h.x0 >= r.x1 || h.z1 <= r.z0 || h.z0 >= r.z1) {
        next.push(r);
        continue;
      }
      const cx0 = Math.max(r.x0, h.x0);
      const cx1 = Math.min(r.x1, h.x1);
      const cz0 = Math.max(r.z0, h.z0);
      const cz1 = Math.min(r.z1, h.z1);
      if (cz0 > r.z0) next.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: cz0 });
      if (cz1 < r.z1) next.push({ x0: r.x0, z0: cz1, x1: r.x1, z1: r.z1 });
      if (cx0 > r.x0) next.push({ x0: r.x0, z0: cz0, x1: cx0, z1: cz1 });
      if (cx1 < r.x1) next.push({ x0: cx1, z0: cz0, x1: r.x1, z1: cz1 });
    }
    rects = next;
    if (!rects.length) break;
  }
  return rects;
}

/**
 * Punch excavated surface cell openings (`layer === 0 && depthMm < -50`) out of flat base ground slabs
 * so pits, trenches, quarries, and mine shafts open cleanly downward in both 3D and 2D Side.
 */
export function punchGroundOpenings(ground: readonly PropPart[], holes: readonly Rect2D[]): PropPart[] {
  if (!holes.length) return [...ground];
  const out: PropPart[] = [];
  for (const part of ground) {
    if (part.yaw || part.h > 0.12 || part.y > 0.08) {
      out.push(part);
      continue;
    }
    const base: Rect2D = {
      x0: part.x - part.w / 2,
      x1: part.x + part.w / 2,
      z0: part.z - part.d / 2,
      z1: part.z + part.d / 2,
    };
    const overlapping = holes.filter((h) => h.x1 > base.x0 && h.x0 < base.x1 && h.z1 > base.z0 && h.z0 < base.z1);
    if (!overlapping.length) {
      out.push(part);
      continue;
    }
    for (const r of subtractGroundRects(base, overlapping)) {
      const w = r.x1 - r.x0;
      const d = r.z1 - r.z0;
      if (w < 0.02 || d < 0.02) continue;
      out.push({
        ...part,
        x: (r.x0 + r.x1) / 2,
        z: (r.z0 + r.z1) / 2,
        w,
        d,
      });
    }
  }
  return out;
}

type Side = 'n' | 's' | 'e' | 'w';

const SIDE_NORMAL: Record<Side, readonly [number, number]> = {
  n: [0, -1],
  s: [0, 1],
  e: [1, 0],
  w: [-1, 0],
};

function colorOf(mat: TerrainMaterialId): THREE.Color {
  return new THREE.Color(TERRAIN_MATERIAL_COLORS[mat] ?? '#595e66');
}

function makeSolidBox(w: number, h: number, d: number, hex: string, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.BoxGeometry(w, h, d);
  const count = g.attributes.position!.count;
  const c = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.castShadow = false;
  return m;
}

/** Build a stratified vertical wall strip from `bottomY` up to `topY` showing real geological depth bands. */
function makeStratifiedWall(
  open: OpenWorld,
  cx: number,
  cy: number,
  gx: number,
  gz: number,
  wx: number,
  wz: number,
  baseY: number,
  bottomY: number,
  topY: number,
  side: Side,
  mat: THREE.Material,
): THREE.Group {
  const wallGroup = new THREE.Group();
  const hTotal = topY - bottomY;
  const thickness = 0.08;
  const isNS = side === 'n' || side === 's';
  const [nx, nz] = SIDE_NORMAL[side];
  wallGroup.userData = { terrainWall: true, side, nx, nz };

  const bands = [
    { from: 0, to: 0.8 },
    { from: 0.8, to: 2.2 },
    { from: 2.2, to: 4.5 },
    { from: 4.5, to: 14.0 },
  ];

  let placedAny = false;
  for (const band of bands) {
    const bTop = Math.min(topY, baseY - band.from);
    const bBot = Math.max(bottomY, baseY - band.to);
    const bh = bTop - bBot;
    if (bh <= 0.02) continue;
    placedAny = true;
    const sampleDepth = Math.max(0.1, baseY - (bTop + bBot) / 2);
    const sample = strataAt(open.getWorld(), cx, cy, gx, gz, sampleDepth);
    const mesh = makeSolidBox(isNS ? TERRAIN_CELL_M + 0.02 : thickness, bh, isNS ? thickness : TERRAIN_CELL_M + 0.02, sample.colorHex, mat);
    const ox = nx * (TERRAIN_CELL_M / 2 - thickness / 2);
    const oz = nz * (TERRAIN_CELL_M / 2 - thickness / 2);
    mesh.position.set(wx + ox, bBot + bh / 2, wz + oz);
    wallGroup.add(mesh);

    // Subtle mineral seam flecks for iron-ore / coal-seam / crystal-seam bands.
    if (sample.material === 'iron-ore' || sample.material === 'coal-seam' || sample.material === 'crystal-seam') {
      const fleckHex = sample.material === 'crystal-seam' ? '#a5f3fc' : sample.material === 'iron-ore' ? '#c27e63' : '#181a1f';
      const fleck = makeSolidBox(isNS ? 0.34 : thickness + 0.03, Math.min(0.22, bh * 0.45), isNS ? thickness + 0.03 : 0.34, fleckHex, mat);
      fleck.position.set(wx + ox, bBot + bh * 0.55, wz + oz);
      wallGroup.add(fleck);
    }
  }

  if (!placedAny && hTotal > 0.02) {
    const fallback = makeSolidBox(
      isNS ? TERRAIN_CELL_M + 0.02 : thickness,
      hTotal,
      isNS ? thickness : TERRAIN_CELL_M + 0.02,
      TERRAIN_MATERIAL_COLORS.bedrock,
      mat,
    );
    fallback.position.set(wx + nx * (TERRAIN_CELL_M / 2 - thickness / 2), bottomY + hTotal / 2, wz + nz * (TERRAIN_CELL_M / 2 - thickness / 2));
    wallGroup.add(fallback);
  }

  // Thin turf lip at top of surface excavation wall for crisp cutaway readability.
  if (Math.abs(topY - baseY) < 0.15) {
    const lip = makeSolidBox(isNS ? TERRAIN_CELL_M + 0.06 : 0.14, 0.08, isNS ? 0.14 : TERRAIN_CELL_M + 0.06, '#4f7d3a', mat);
    lip.position.set(wx + nx * (TERRAIN_CELL_M / 2 - 0.02), topY - 0.03, wz + nz * (TERRAIN_CELL_M / 2 - 0.02));
    wallGroup.add(lip);
  }

  return wallGroup;
}

/** Build post-and-lintel shoring props for stabilized underground tunnel cells. */
function makeShoringFrame(wx: number, floorY: number, wz: number, shoringMat: ShoringMaterialId, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hex = TERRAIN_MATERIAL_COLORS[shoringMat] ?? TERRAIN_MATERIAL_COLORS['timber-shoring'];
  const postW = 0.16;
  const h = 2.55;
  const inset = TERRAIN_CELL_M / 2 - 0.18;

  for (const [px, pz] of [
    [-inset, -inset],
    [inset, -inset],
    [-inset, inset],
    [inset, inset],
  ] as const) {
    const post = makeSolidBox(postW, h, postW, hex, mat);
    post.position.set(wx + px, floorY + h / 2, wz + pz);
    g.add(post);
  }
  const lintelN = makeSolidBox(TERRAIN_CELL_M - 0.2, 0.16, 0.18, hex, mat);
  lintelN.position.set(wx, floorY + h, wz - inset);
  const lintelS = makeSolidBox(TERRAIN_CELL_M - 0.2, 0.16, 0.18, hex, mat);
  lintelS.position.set(wx, floorY + h, wz + inset);
  const beamL = makeSolidBox(0.16, 0.16, TERRAIN_CELL_M - 0.2, hex, mat);
  beamL.position.set(wx - inset, floorY + h, wz);
  const beamR = makeSolidBox(0.16, 0.16, TERRAIN_CELL_M - 0.2, hex, mat);
  beamR.position.set(wx + inset, floorY + h, wz);
  g.add(lintelN, lintelS, beamL, beamR);
  return g;
}

/** Build a simple shaft ladder descending between a deep pit opening and layer -1. */
function makeShaftLadder(wx: number, floorY: number, topY: number, wz: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const h = Math.max(1.2, topY - floorY);
  const railHex = '#7c5532';
  const zSide = wz - TERRAIN_CELL_M / 2 + 0.18;
  for (const dx of [-0.22, 0.22]) {
    const rail = makeSolidBox(0.06, h, 0.06, railHex, mat);
    rail.position.set(wx + dx, floorY + h / 2, zSide);
    g.add(rail);
  }
  const rungs = Math.max(3, Math.floor(h / 0.35));
  for (let i = 1; i <= rungs; i++) {
    const rung = makeSolidBox(0.46, 0.04, 0.05, '#a07244', mat);
    rung.position.set(wx, floorY + (i * h) / (rungs + 1), zSide);
    g.add(rung);
  }
  return g;
}

interface BuiltTerrainChunk {
  sig: string;
  group: THREE.Group;
  walls: THREE.Group[];
  ceilings: THREE.Object3D[];
}

/**
 * Sparse 3D terrain delta layer mounted on `StreetScene`.
 * Completely inert (0 meshes, 0 triangles) when `world.flags.terrainDeltas` is absent.
 */
export class TerrainDeltaLayer {
  readonly group = new THREE.Group();
  private readonly mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  private readonly chunks = new Map<string, BuiltTerrainChunk>();
  private cutawayBackdrop: THREE.Group | null = null;

  constructor() {
    this.group.name = 'terrain_deltas';
  }

  private ensureCutawayBackdrop(): THREE.Group {
    if (this.cutawayBackdrop) return this.cutawayBackdrop;
    const g = new THREE.Group();
    g.name = 'terrain_cutaway_backdrop';
    // Rear ground shelf behind the cut plane so surface buildings, trees, and vehicles stay grounded.
    const shelf = makeSolidBox(120, 0.08, 42, '#8b8d84', this.mat);
    shelf.position.set(0, -0.04, -21);
    g.add(shelf);
    // Stratified vertical earth cross-section strips below y = 0 behind excavated chambers.
    const bands: readonly [number, number, string][] = [
      [0, -0.7, '#5c452d'],
      [-0.7, -1.9, '#724730'],
      [-1.9, -4.6, '#5f5d55'],
      [-4.6, -14.0, '#32353d'],
    ];
    for (const [yTop, yBot, hex] of bands) {
      const h = yTop - yBot;
      const strip = makeSolidBox(120, h, 0.18, hex, this.mat);
      strip.position.set(0, (yTop + yBot) / 2, 0);
      g.add(strip);
    }
    g.visible = false;
    this.group.add(g);
    this.cutawayBackdrop = g;
    return g;
  }

  private disposeChunk(built: BuiltTerrainChunk): void {
    built.group.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.isMesh && m.geometry) m.geometry.dispose();
    });
    this.group.remove(built.group);
  }

  private buildChunk(open: OpenWorld, cx: number, cy: number, sig: string): BuiltTerrainChunk {
    const chGroup = new THREE.Group();
    chGroup.name = `terrain_chunk_${cx}_${cy}`;
    const walls: THREE.Group[] = [];
    const ceilings: THREE.Object3D[] = [];
    const chDeltas = terrainChunkDeltasOf(open.getWorld(), cx, cy);
    if (!chDeltas) return { sig, group: chGroup, walls, ceilings };

    const ox = cx * TERRAIN_CHUNK_METRES;
    const oz = cy * TERRAIN_CHUNK_METRES;

    const addCell = (gx: number, gz: number, layer: number, delta: TerrainCellDelta) => {
      const wx = ox + (gx + 0.5) * TERRAIN_CELL_M;
      const wz = oz + (gz + 0.5) * TERRAIN_CELL_M;
      const baseY = open.baseGroundAt(wx, wz);

      if (layer === 0) {
        const depthM = delta.depthMm / 1000;
        const floorY = baseY + depthM;

        if (depthM > 0.04) {
          // Raised mound / graded earth terrace
          const mound = makeSolidBox(TERRAIN_CELL_M + 0.02, depthM, TERRAIN_CELL_M + 0.02, TERRAIN_MATERIAL_COLORS[delta.material], this.mat);
          mound.position.set(wx, baseY + depthM / 2, wz);
          chGroup.add(mound);
        } else if (depthM < -0.04) {
          // Excavated surface pit / trench / quarry / shaft floor
          const floor = makeSolidBox(TERRAIN_CELL_M + 0.02, 0.14, TERRAIN_CELL_M + 0.02, TERRAIN_MATERIAL_COLORS[delta.material], this.mat);
          floor.position.set(wx, floorY - 0.07, wz);
          chGroup.add(floor);

          // Perimeter stratified walls where neighbor surface elevation is higher
          for (const side of ['n', 's', 'e', 'w'] as const) {
            const [nx, nz] = SIDE_NORMAL[side];
            const nwx = wx + nx * TERRAIN_CELL_M;
            const nwz = wz + nz * TERRAIN_CELL_M;
            const nTop = open.baseGroundAt(nwx, nwz) + terrainSurfaceOffsetAt(open.getWorld(), nwx, nwz);
            if (nTop > floorY + 0.06) {
              const wall = makeStratifiedWall(open, cx, cy, gx, gz, wx, wz, baseY, floorY, nTop, side, this.mat);
              chGroup.add(wall);
              walls.push(wall);
            }
          }
        }

        if (delta.paved) {
          const cap = makeSolidBox(TERRAIN_CELL_M + 0.02, 0.08, TERRAIN_CELL_M + 0.02, TERRAIN_MATERIAL_COLORS[delta.material], this.mat);
          cap.position.set(wx, Math.max(baseY, floorY) + 0.04, wz);
          chGroup.add(cap);
        }
        return;
      }

      // Underground layer (-1 .. -3)
      const floorY = baseY + layer * TERRAIN_LAYER_HEIGHT_M;
      const roomH = 2.65;
      const floorColor = colorOf(delta.material).multiplyScalar(0.85).getStyle();
      const floor = makeSolidBox(TERRAIN_CELL_M + 0.04, 0.16, TERRAIN_CELL_M + 0.04, floorColor, this.mat);
      floor.position.set(wx, floorY - 0.08, wz);
      chGroup.add(floor);

      // Perimeter stratified tunnel walls where adjacent cell on this layer is unexcavated
      for (const side of ['n', 's', 'e', 'w'] as const) {
        const [nx, nz] = SIDE_NORMAL[side];
        const nc = worldToTerrainCell(wx + nx * TERRAIN_CELL_M, wz + nz * TERRAIN_CELL_M);
        const neighbor = terrainDeltaAt(open.getWorld(), nc.cx, nc.cy, nc.gx, nc.gz, layer);
        if (!neighbor) {
          const wall = makeStratifiedWall(open, cx, cy, gx, gz, wx, wz, baseY, floorY, floorY + roomH, side, this.mat);
          chGroup.add(wall);
          walls.push(wall);
        }
      }

      // Ceiling cap when layer above is solid earth
      const surfAbove = terrainDeltaAt(open.getWorld(), cx, cy, gx, gz, 0);
      const openAbove = layer === -1 ? (surfAbove?.depthMm ?? 0) <= -2200 : !!terrainDeltaAt(open.getWorld(), cx, cy, gx, gz, layer + 1);
      if (!openAbove) {
        const ceil = makeSolidBox(TERRAIN_CELL_M + 0.06, 0.22, TERRAIN_CELL_M + 0.06, TERRAIN_MATERIAL_COLORS.bedrock, this.mat);
        ceil.position.set(wx, floorY + roomH + 0.11, wz);
        ceil.userData = { isCeiling: true, layer };
        chGroup.add(ceil);
        ceilings.push(ceil);
      } else if (layer === -1) {
        const ladder = makeShaftLadder(wx, floorY, baseY, wz, this.mat);
        chGroup.add(ladder);
      }

      if (delta.shored) {
        const shoring = makeShoringFrame(wx, floorY, wz, delta.shoringMaterial ?? 'timber-shoring', this.mat);
        chGroup.add(shoring);
      }
    };

    for (const [key, delta] of Object.entries(chDeltas)) {
      const parsed = parseTerrainCellKey(key);
      if (!parsed) continue;
      addCell(parsed.gx, parsed.gz, parsed.layer, delta);
    }

    this.group.add(chGroup);
    return { sig, group: chGroup, walls, ceilings };
  }

  /** Sync terrain delta meshes near `(x, z)`. Returns true when geometry changed. */
  update(open: OpenWorld, x: number, z: number): boolean {
    if (!open.getWorld().flags.terrainDeltas) {
      if (this.chunks.size > 0) {
        for (const built of this.chunks.values()) this.disposeChunk(built);
        this.chunks.clear();
        return true;
      }
      this.group.visible = false;
      if (this.cutawayBackdrop) this.cutawayBackdrop.visible = false;
      return false;
    }

    this.group.visible = true;
    const near = open.near(x, z, 96);
    const keep = new Set<string>();
    let changed = false;

    for (const c of near) {
      const sig = terrainChunkSignature(open.getWorld(), c.cx, c.cy);
      if (!sig) continue;
      keep.add(c.key);
      const existing = this.chunks.get(c.key);
      if (existing?.sig === sig) continue;
      if (existing) this.disposeChunk(existing);
      this.chunks.set(c.key, this.buildChunk(open, c.cx, c.cy, sig));
      changed = true;
    }

    for (const [key, built] of this.chunks) {
      if (keep.has(key)) continue;
      this.disposeChunk(built);
      this.chunks.delete(key);
      changed = true;
    }

    return changed;
  }

  /**
   * Automatic 2D Side / cutaway earth slicing:
   * hides camera-facing pit/tunnel walls and tunnel ceiling slabs when the player is inside or right beside an excavation.
   * Returns `true` when surface ground cap should be temporarily hidden to reveal an underground space.
   */
  updateCutaway(open: OpenWorld, camPos: THREE.Vector3, target: THREE.Vector3, cutawayEnabled: boolean): boolean {
    if (!this.chunks.size || !open.getWorld().flags.terrainDeltas) return false;
    const feetY = target.y - 1.0;
    const baseY = open.baseGroundAt(target.x, target.z);
    const inUnderground = feetY < baseY - 1.1;
    const inPit = feetY < baseY - 0.35;
    const nearEdit = inUnderground || inPit;
    const slice = cutawayEnabled && nearEdit;

    let dx = camPos.x - target.x;
    let dz = camPos.z - target.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    for (const built of this.chunks.values()) {
      for (const wall of built.walls) {
        if (!slice) {
          wall.visible = true;
          continue;
        }
        const dot = (wall.userData.nx as number) * dx + (wall.userData.nz as number) * dz;
        wall.visible = dot <= 0.32;
      }
      for (const ceil of built.ceilings) {
        ceil.visible = !slice;
      }
    }

    const showBackdrop = slice && inUnderground;
    if (showBackdrop) {
      const backdrop = this.ensureCutawayBackdrop();
      backdrop.position.set(target.x - dx * 1.45, baseY, target.z - dz * 1.45);
      backdrop.rotation.y = Math.atan2(dx, dz);
      backdrop.visible = true;
    } else if (this.cutawayBackdrop) {
      this.cutawayBackdrop.visible = false;
    }

    return showBackdrop;
  }

  dispose(): void {
    for (const built of this.chunks.values()) this.disposeChunk(built);
    this.chunks.clear();
    if (this.cutawayBackdrop) {
      this.cutawayBackdrop.traverse((n) => {
        const m = n as THREE.Mesh;
        if (m.isMesh && m.geometry) m.geometry.dispose();
      });
      this.group.remove(this.cutawayBackdrop);
      this.cutawayBackdrop = null;
    }
    this.mat.dispose();
  }
}
