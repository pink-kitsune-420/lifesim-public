import { oars, rowingPull } from './boat-parts';
import type { World } from '@lifesim/engine';
import { CHUNK_METRES } from '@lifesim/bundled';
import { mountBuildingOverride } from '../export/asset-importer';
import * as THREE from 'three';
import { GroundCover3D } from './ground-cover-3d';
import type { WindowLight } from './window-light';
import { LampLight } from './lamp-light';
import { Heavens, type HeavenlySky } from './heavens';
import { FarMountains } from './skyline';
import { splitHouseCut } from './house-parts';
import { UnderWater } from './under-water-3d';
import { punchGroundOpenings, TerrainDeltaLayer } from './terrain-mesh';
import { CraftMesh } from './craft-3d';
import type { Deck } from './decks';
import { buildLandMesh } from './land-mesh';
import { modularDoorSpecs, type ModularDoorSpec, type ModularInteriorResult } from './modular-building';
import { isTree, type OpenWorld, type OutdoorChunk, type OutdoorObject } from './open-world';
import { buildPartsMesh, standInFor, disposeParts, type WorldMaterials } from './prop-mesh';
import { fromAfar } from './car-parts';
import {
  boardOf,
  buildApplianceDoorParts,
  buildDoorLeafParts,
  computeThrowPillowPos,
  hashText,
  type ApplianceDoorSpec,
  type PropPart,
  type ThrowPillowSpec,
} from './prop-parts';
import { paintDrawing, houseOf, type ShownDrawing } from './drawn-walls';
import { DrawnWalls } from './drawn-walls-3d';
import { emblemOf, paintHanging, paintName, paintPlate, signLook } from './sign-painting';
import type { GroundCoverDensity, MeshDetailLevel } from '../perf-presets';
import { rideLook, type RideSpec, type RideState } from './vehicles';

/** Small outdoor prop kinds that don't need to cast real-time directional shadows. */
const NO_SHADOW_KINDS = new Set(['street-lamp', 'gas-meter', 'gas-valve', 'hydrant', 'bin', 'water-stopcock', 'wire', 'flowers', 'grass']);

/** How far around the player the street is built. */
const DRAW_RANGE_M = 78;

/** How far around the player building name signs stay visible. */
const SIGN_RANGE_M = 55;

/** Distance LOD thresholds for modular buildings (metres). */
/** How far away a building is for how it is drawn: a large one is near as soon as its nearest corner is, not its middle. */
export const detailDistance = (o: { w: number; d: number }, dx: number, dz: number): number =>
  Math.max(0, Math.hypot(dx, dz) - Math.max(0, Math.max(o.w, o.d) / 2 - 8));

export const LOD_NEAR_M = 36;
export const LOD_DISPOSE_M = 42;
export const LOD_FAR_M = 55;

interface QuadBatch {
  items: OutdoorObject[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  batch: THREE.Group;
  farBatch: THREE.Group | null;
  individuals: { o: OutdoorObject; mesh: THREE.Group }[] | null;
  individualsGroup: THREE.Group | null;
  split: boolean;
  isFar: boolean;
}

interface DoorLeafEntry {
  spec: ModularDoorSpec;
  pivot: THREE.Group;
  angle: number;
}

interface ApplianceDoorEntry {
  spec: ApplianceDoorSpec;
  root: THREE.Group;
  pivot: THREE.Group;
  angle: number;
}

interface ThrowPillowEntry {
  spec: ThrowPillowSpec;
  root: THREE.Group;
}

interface NearEntry {
  releaseOverride?: () => void;
  o: OutdoorObject;
  /** What stands inside, as it was when this was made. */
  interior: ModularInteriorResult | null;
  parts: PropPart[];
  group: THREE.Group;
  doors: DoorLeafEntry[];
  applianceDoors: ApplianceDoorEntry[];
  throwPillows: ThrowPillowEntry[];
  visible: boolean;
  culledSides: { n: boolean; s: boolean; e: boolean; w: boolean };
}

interface SignEntry {
  o: OutdoorObject;
  label: string;
  mesh: THREE.Object3D;
  visibleByDist: boolean;
  /** The parts whose board it is written on now: the house close by may hang it elsewhere than the one far off. */
  on: readonly PropPart[];
  side: 1 | -1;
  /** What its pictures are kept under. */
  keys: string[];
  /** Somebody painted it themselves: what that picture is kept under. */
  own?: string;
}

/** Houses, and the walls and towers round a town: what somebody can stand behind and not be seen, so that it makes way for them. */
export const canHidePeople = (o: Pick<OutdoorObject, 'kind' | 'w' | 'd' | 'h'>): boolean =>
  o.kind === 'building' || (o.kind === 'old-stone' && o.h > 2.2 && Math.max(o.w, o.d) > 3);

/** Loose props of one 64 m cell, drawn as one mesh; its trees come apart from the rest while a house near them is cut open. */
interface PlantCell {
  items: OutdoorObject[];
  mesh: THREE.Group;
  apart: { rest: THREE.Group; trees: { o: OutdoorObject; mesh: THREE.Group }[] } | null;
}

/** The cars at the kerbs of one patch, each way they are drawn as one mesh, made when it is first wanted. */
interface CarCell {
  items: OutdoorObject[];
  near: THREE.Group | null;
  far: THREE.Group | null;
}
/** How large a patch is, and up to how far off its cars are worth an inside, a rim to each wheel and a number plate (m). */
const CAR_CELL_M = 48;
const CARS_NEAR_M = 34;

/** Lamps, poles, wires and meters of one 64 m cell, drawn as one mesh; without those that would hang over an opened house. */
interface CutCell {
  items: OutdoorObject[];
  mesh: THREE.Group;
  /** Which of them are left out now, and the mesh of the others. */
  without: string;
  rest: THREE.Group | null;
}

/** How high the walls of an opened room stand behind it, about. */
const ROOM_WALL_M = 3;
/** Whether a wire is between the camera and the inside of a house that is cut open: a high one is, from far in front of it. */
export function wireCrossesHouse(
  o: Pick<OutdoorObject, 'strung' | 'x' | 'y' | 'z' | 'parts'>,
  house: Pick<OutdoorObject, 'x' | 'y' | 'z' | 'w' | 'd'>,
  cam: { x: number; y: number; z: number },
): boolean {
  if (!o.strung || cam.y <= 0.01 || Math.hypot(o.x - house.x, o.z - house.z) > 140) return false;
  return o.parts.some((p) => {
    // Where the line of sight past it comes down on the floor, and on the way there on the wall at the back.
    const up = o.y + p.y - house.y;
    return [up, up - ROOM_WALL_M / 2, up - ROOM_WALL_M].some((h) => {
      const back = Math.max(0, h) / cam.y;
      const [x, z] = [o.x + p.x - cam.x * back, o.z + p.z - cam.z * back];
      return Math.abs(x - house.x) < house.w / 2 + p.w / 2 && Math.abs(z - house.z) < house.d / 2 + p.d / 2 + 0.5;
    });
  });
}
/** Whether something along the street would hang over a house that is cut open. */
export function overOpenHouse(
  o: Pick<OutdoorObject, 'kind' | 'x' | 'z' | 'strung'> & { w?: number; d?: number },
  open: readonly Pick<OutdoorObject, 'x' | 'z' | 'w' | 'd'>[],
): boolean {
  const [padX, padZ] = o.kind === 'gas-meter' ? [0.8, 0.8] : [3, 12];
  // A wire counts with all of its length: its middle can be far from a house that it crosses.
  const [halfW, halfD] = o.strung ? [(o.w ?? 0) / 2, (o.d ?? 0) / 2] : [0, 0];
  return open.some((h) => Math.abs(o.x - h.x) < h.w / 2 + padX + halfW && Math.abs(o.z - h.z) < h.d / 2 + padZ + halfD);
}

interface BuiltChunk {
  /** What it was built from: another once a tree has been cut there. */
  of: OutdoorChunk;
  group: THREE.Group;
  ground: THREE.Object3D;
  quads: QuadBatch[];
  modular: { o: OutdoorObject; mesh: THREE.Group }[];
  signs: SignEntry[];
  signById: Map<string, SignEntry>;
  /** Exterior poles, wires, lamps, and attached gas meters hidden cleanly when overlapping an active cutaway. */
  cutCells: CutCell[];
  /** Loose things that throw a shadow, by cell. */
  loose: Map<string, PlantCell>;
  cars: Map<string, CarCell>;
  /** Cells with trees in them, which can stand between the camera and an opened house. */
  plantCells: PlantCell[];
  /** What its lamps throw on the ground. */
  lights: THREE.InstancedMesh[];
}

/** How near an opened house a tree has to be before it is worth drawing on its own. */
const TREE_NEAR_HOUSE_M = 22;

/** Trees, bushes, and hedges that can stand in front of an opened building or prison in 2D Side. */
export const isForegroundPlant = (o: { kind: string }): boolean => isTree(o) || o.kind === 'bush' || o.kind === 'hedge';

/** Whether a tree outside stands in front of an opened house, seen along `cam` (from what is looked at toward the camera). */
export function treeCoversHouse(
  tree: Pick<OutdoorObject, 'x' | 'z' | 'h'>,
  house: Pick<OutdoorObject, 'x' | 'z' | 'w' | 'd'>,
  cam: { x: number; y: number; z: number },
): boolean {
  const flat = Math.hypot(cam.x, cam.z);
  if (flat < 1e-3) return false;
  // Its crown hides whatever lies this far behind it at floor height.
  const reach = Math.min(TREE_NEAR_HOUSE_M, (tree.h * flat) / Math.max(0.05, cam.y));
  const crown = Math.max(0.8, Math.min(2, tree.h * 0.32));
  const [dx, dz] = [(-cam.x / flat) * reach, (-cam.z / flat) * reach];
  let [from, to] = [0, 1];
  for (const [at, step, half] of [
    [tree.x - house.x, dx, house.w / 2 + crown],
    [tree.z - house.z, dz, house.d / 2 + crown],
  ] as const) {
    if (Math.abs(step) < 1e-6) {
      if (Math.abs(at) > half) return false;
      continue;
    }
    const [a, b] = [(-half - at) / step, (half - at) / step];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  // Beside or behind the house its shadow line only grazes the near edge.
  return from < to;
}

/** Just clear of the board a building's name is written on, measured from the building. */
export function signSpot(o: Pick<OutdoorObject, 'parts' | 'd'>, side: 1 | -1): { x: number; y: number; z: number; w: number; h: number } {
  const board = boardOf(o.parts);
  if (!board) return { x: 0, y: 3.09, z: side * (o.d / 2 + 0.19), w: 5.6, h: 0.62 };
  return { x: board.x, y: board.y + board.h / 2, z: board.z + side * (board.d / 2 + 0.012), w: board.w, h: board.h };
}

function bothSides(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const at = (x: number, y: number, side: number) => [x * side, y, side / 2];
  const face = (side: number) => [at(-0.5, -0.5, side), at(0.5, -0.5, side), at(0.5, 0.5, side), at(-0.5, 0.5, side)].flat();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...face(1), ...face(-1)], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return geo;
}

/** Pixels to a metre of sign, and the most there are across. */
const SIGN_PX = 220;
const SIGN_MAX = 1024;
interface SignPicture {
  mat: THREE.MeshBasicMaterial;
  tex: THREE.CanvasTexture;
  lit: boolean;
  refs: number;
}
const signSeed = (o: OutdoorObject): number => hashText(`sign|${o.label}`);

/** The 3D street: builds chunks as the player nears them and drops the ones left behind. */
export class StreetScene {
  readonly group = new THREE.Group();
  private readonly signsGroup = new THREE.Group();
  private readonly signGeo = new THREE.PlaneGeometry(1, 1);
  /** Both faces of a plate one thick. */
  private readonly plateGeo = bothSides();
  private readonly signMatPool = new Map<string, SignPicture>();
  /** How bright paint looks at this hour. */
  private signLight = 1;
  private readonly chunks = new Map<string, BuiltChunk>();
  private rideMesh: THREE.Group | null = null;
  private craft: CraftMesh | null = null;
  private rideMode = '';
  private rideDeck: Deck | undefined;
  private version = 0;
  private chunksVersion = 0;
  private lastSignAt: { x: number; z: number } | null = null;
  private pendingChunks = false;

  /** True when outer nearby street chunks are still queued to build incrementally on subsequent frames. */
  hasPendingChunks(): boolean {
    return this.pendingChunks;
  }
  private lastReveal: {
    cx: number;
    cy: number;
    cz: number;
    tx: number;
    ty: number;
    tz: number;
    v: number;
    whole: string;
    cutaway: boolean;
    occlude: boolean;
  } | null = null;
  private hidden: THREE.Object3D[] = [];
  private hiddenSigns: SignEntry[] = [];
  /** Houses that have made way for the player, or are cut open. */
  private readonly away = new Map<string, OutdoorObject>();
  private readonly walls = new DrawnWalls();
  private splitQuads: QuadBatch[] = [];
  private readonly cutMeshes = new Map<string, { key: string; group: THREE.Group }>();
  private readonly nearMeshes = new Map<string, NearEntry>();
  private lodNearM = 14;
  private lodDisposeM = 24;
  private drawRangeM = 66;
  private meshDetail: MeshDetailLevel = 'balanced';
  private readonly far = new FarMountains();
  private readonly heavens = new Heavens();
  private readonly below: UnderWater;
  private readonly cover: GroundCover3D;
  private readonly terrain = new TerrainDeltaLayer();
  private lastOpen: OpenWorld | null = null;
  private terrainGroundCut = false;

  /** Adjust lazy interior promotion radius (Balanced: 14m, High: 22m, Low: 10m). */
  setLodProfile(nearM: number): void {
    const safe = Math.max(8, Math.min(40, nearM));
    if (this.lodNearM === safe) return;
    this.lodNearM = safe;
    this.lodDisposeM = safe + 10;
    this.lastReveal = null;
  }

  /** Apply configurable rendering settings. Returns true if geometry chunks were invalidated and need rebuild. */
  setRenderProfile(opts: { lodNearM?: number; drawRangeM?: number; meshDetail?: MeshDetailLevel; groundCover?: GroundCoverDensity }): boolean {
    if (opts.lodNearM !== undefined) this.setLodProfile(opts.lodNearM);
    if (opts.drawRangeM !== undefined) this.drawRangeM = Math.max(36, Math.min(96, opts.drawRangeM));
    if (opts.groundCover !== undefined) this.cover.setDensity(opts.groundCover);
    if (opts.meshDetail !== undefined && opts.meshDetail !== this.meshDetail) {
      this.meshDetail = opts.meshDetail;
      for (const b of this.chunks.values()) this.drop(b);
      this.chunks.clear();
      this.splitQuads = [];
      for (const entry of this.nearMeshes.values()) {
        this.group.remove(entry.group);
        entry.releaseOverride?.();
        disposeParts(entry.group);
        for (const dl of entry.doors) {
          this.group.remove(dl.pivot);
          disposeParts(dl.pivot);
        }
        for (const ad of entry.applianceDoors) {
          this.group.remove(ad.root);
          disposeParts(ad.root);
        }
        for (const tp of entry.throwPillows) {
          this.group.remove(tp.root);
          disposeParts(tp.root);
        }
      }
      this.nearMeshes.clear();
      for (const cut of this.cutMeshes.values()) {
        this.group.remove(cut.group);
        disposeParts(cut.group);
      }
      this.cutMeshes.clear();
      this.chunksVersion++;
      this.lastReveal = null;
      return true;
    }
    return false;
  }

  private dropNear(id: string, entry: NearEntry): void {
    this.group.remove(entry.group);
    entry.releaseOverride?.();
    disposeParts(entry.group);
    for (const dl of entry.doors) {
      this.group.remove(dl.pivot);
      disposeParts(dl.pivot);
    }
    for (const ad of entry.applianceDoors) {
      this.group.remove(ad.root);
      disposeParts(ad.root);
    }
    for (const tp of entry.throwPillows) {
      this.group.remove(tp.root);
      disposeParts(tp.root);
    }
    this.nearMeshes.delete(id);
  }

  getStats(): { chunks: number; nearMeshes: number; splitQuads: number } {
    return { chunks: this.chunks.size, nearMeshes: this.nearMeshes.size, splitQuads: this.splitQuads.length };
  }

  getSignPoolStats(): { uniqueMaterials: number; activeSigns: number } {
    let activeSigns = 0;
    for (const p of this.signMatPool.values()) activeSigns += p.refs;
    return { uniqueMaterials: this.signMatPool.size, activeSigns };
  }

  /** A picture for a sign, painted when the first one needs it. */
  private signPicture(
    key: string,
    w: number,
    h: number,
    lit: boolean,
    paint: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  ): SignPicture | null {
    let made = this.signMatPool.get(key);
    if (!made) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const scale = Math.min(SIGN_PX, SIGN_MAX / w);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      paint(ctx, canvas.width, canvas.height);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      made = { mat: new THREE.MeshBasicMaterial({ map: tex, transparent: true }), tex, lit, refs: 0 };
      made.mat.color.setScalar(lit ? 1 : this.signLight);
      this.signMatPool.set(key, made);
    }
    made.refs++;
    return made;
  }

  /** What is written on the plates of a signpost: each on both sides of its board. */
  private acquirePlates(o: OutdoorObject): SignEntry | null {
    if (!o.plates?.length || typeof document === 'undefined') return null;
    const all = new THREE.Group();
    all.position.set(o.x, o.y, o.z);
    const keys: string[] = [];
    for (const p of o.plates) {
      const key = `plate|${p.kit}|${p.w.toFixed(2)}|${p.text}`;
      const picture = this.signPicture(key, p.w, p.h, false, (c, w, h) => paintPlate(c, w, h, p.text, p.kit, hashText(p.text)));
      if (!picture) continue;
      keys.push(key);
      const mesh = new THREE.Mesh(this.plateGeo, picture.mat);
      mesh.userData.skipFlat2D = true;
      mesh.position.set(p.x, p.y + p.h / 2, p.z);
      mesh.scale.set(p.w, p.h, p.t + 0.016);
      if (p.across) mesh.rotation.y = Math.PI / 2;
      all.add(mesh);
    }
    this.signsGroup.add(all);
    all.updateMatrixWorld(true);
    return { o, label: o.plates[0]!.text, mesh: all, visibleByDist: true, on: [], side: 1, keys };
  }

  private acquireSign(o: OutdoorObject, chunk: OutdoorChunk): SignEntry | null {
    if (!o.label || o.kind !== 'building' || typeof document === 'undefined') return null;
    const kit = o.blueprint?.kit ?? '';
    const seed = signSeed(o);
    const look = signLook(kit, seed, o.blueprint?.category === 'home');
    const emblem = emblemOf(o.blueprint?.placeKind, kit);
    const door = chunk.doors.find((d) => d.placeId === o.placeId);
    const side = door && door.z < o.z ? (-1 as const) : (1 as const);
    const at = signSpot(o, side);
    const keys = [`${kit}|${emblem ?? ''}|${at.w.toFixed(2)}x${at.h.toFixed(2)}|${o.label}`];
    const name = this.signPicture(keys[0]!, at.w, at.h, look.lit, (c, w, h) => paintName(c, w, h, o.label!, look, emblem, seed));
    if (!name) return null;
    const mesh = new THREE.Mesh(this.signGeo, name.mat);
    if (side < 0) mesh.rotation.y = Math.PI;
    mesh.userData.skipFlat2D = true;
    mesh.matrixAutoUpdate = false;
    this.signsGroup.add(mesh);
    const entry: SignEntry = { o, label: o.label, mesh, visibleByDist: true, on: [], side, keys };
    if (emblem && o.parts.some((p) => p.hangs)) {
      const key = `hangs|${kit}|${emblem}|${seed % 4}`;
      const picture = this.signPicture(key, 0.66, 0.66, false, (c, w, h) => paintHanging(c, w, h, look, emblem, seed));
      if (picture) {
        keys.push(key);
        for (const k of [1, -1] as const) {
          const face = new THREE.Mesh(this.signGeo, picture.mat);
          face.matrixAutoUpdate = false;
          face.userData.skipFlat2D = true;
          face.userData.face = k;
          mesh.add(face);
        }
      }
    }
    this.seatSign(entry, o.parts);
    return entry;
  }

  /** Puts a name on the board of the parts that are drawn now. */
  private seatSign(entry: SignEntry | undefined, parts: readonly PropPart[]): void {
    if (!entry || entry.on === parts) return;
    entry.on = parts;
    const { o, mesh, side } = entry;
    const at = signSpot({ parts: parts as PropPart[], d: o.d }, side);
    mesh.scale.set(at.w, at.h, 1);
    mesh.position.set(o.x + at.x, o.y + at.y, o.z + at.z);
    mesh.updateMatrix();
    const hung = parts.find((p) => p.hangs);
    const back = new THREE.Matrix4().copy(mesh.matrix).invert();
    for (const face of mesh.children) {
      face.visible = !!hung;
      if (!hung) continue;
      const k = face.userData.face as 1 | -1;
      face.matrix
        .makeRotationY((k * Math.PI) / 2)
        .scale(new THREE.Vector3(hung.d, hung.h, 1))
        .setPosition(o.x + hung.x + k * (hung.w / 2 + 0.008), o.y + hung.y + hung.h / 2, o.z + hung.z)
        .premultiply(back);
    }
    mesh.updateMatrixWorld(true);
  }

  private releaseSignMesh(entry: SignEntry): void {
    this.signsGroup.remove(entry.mesh);
    for (const key of entry.keys) this.releasePicture(key);
    if (entry.own) this.releasePicture(entry.own);
  }
  private releasePicture(key: string): void {
    const pooled = this.signMatPool.get(key);
    if (!pooled || --pooled.refs > 0) return;
    pooled.tex.dispose();
    pooled.mat.dispose();
    this.signMatPool.delete(key);
  }

  /** What people have drawn round here, on walls and on their own signs. Call it once houses have made way for the player. */
  setDrawings(list: readonly ShownDrawing[]): void {
    if (this.housesFor !== this.chunksVersion) {
      this.housesFor = this.chunksVersion;
      this.houses.clear();
    }
    if (list.length || this.walls.count) {
      const near = (d: ShownDrawing) => {
        const at = `${d.x},${d.z},${d.place ?? ''}`;
        let o = this.houses.get(at);
        if (o === undefined) {
          o = null;
          for (const c of this.chunks.values()) if ((o = houseOf(c.of.objects, d))) break;
          this.houses.set(at, o);
        }
        if (!o) return null;
        const close = this.nearMeshes.get(o.id);
        return { o, parts: close?.visible ? close.parts : o.parts, shown: !this.away.has(o.id) };
      };
      this.walls.update(
        list.filter((d) => !d.sign),
        near,
      );
    }
    if (list === this.signsFrom.list && this.chunksVersion === this.signsFrom.v) return;
    this.signsFrom = { list, v: this.chunksVersion };
    const own = new Map(list.filter((d) => d.sign).map((d) => [d.place, d]));
    for (const built of this.chunks.values())
      for (const entry of built.signs) {
        if (entry.o.kind !== 'building') continue;
        const d = entry.o.placeId ? own.get(entry.o.placeId) : undefined;
        const key = d && `own|${d.n}|${d.look}|${d.name ? entry.label : ''}|${d.strokes}`;
        if (entry.own === key) continue;
        const was = entry.own;
        const mesh = entry.mesh as THREE.Mesh;
        const picture = d && key ? this.ownSign(entry, d, key) : this.signMatPool.get(entry.keys[0]!);
        if (!picture) continue;
        mesh.material = picture.mat;
        if (key) entry.own = key;
        else delete entry.own;
        if (was) this.releasePicture(was);
      }
  }
  /** Which house each drawing is on, until the streets round here change. */
  private readonly houses = new Map<string, OutdoorObject | null>();
  private housesFor = -1;
  private signsFrom: { list: readonly ShownDrawing[]; v: number } = { list: [], v: -1 };
  /** The board with nothing on it but its edge, or with the old name too, and over that what they painted. */
  private ownSign({ o, label, side }: SignEntry, d: ShownDrawing, key: string): SignPicture | null {
    const kit = o.blueprint?.kit ?? '';
    const seed = signSeed(o);
    const look = signLook(kit, seed, o.blueprint?.category === 'home');
    const at = signSpot(o, side);
    return this.signPicture(key, at.w, at.h, look.lit || d.look === 'light', (c, w, h) => {
      if (!d.town) {
        paintName(c, w, h, d.name ? label : '', look, null, seed);
        return paintDrawing(c, w, h, d);
      }
      // Whoever works there left the name as it was, and dressed up both ends.
      const end = (x: number, y: number, r: number) => {
        const size = Math.min(r * 3, h * 0.86);
        c.save();
        c.translate(x - size / 2, y - size / 2);
        paintDrawing(c, size, size, d);
        c.restore();
      };
      paintName(c, w, h, label, look, end, seed);
    });
  }

  /** The materials are shared with the rooms; whoever made them disposes them. */
  constructor(
    private readonly mats: WorldMaterials,
    private readonly buildingOverride?: (id: string) => ArrayBuffer | null,
    private readonly refresh: () => void = () => {},
  ) {
    this.group.name = 'world_street';
    this.signsGroup.name = 'street_signs';
    this.far.group.userData.isBackdrop = true;
    this.below = new UnderWater(mats);
    this.cover = new GroundCover3D(mats);
    this.group.add(this.signsGroup, this.walls.group, this.cover.group, this.terrain.group, this.far.group, this.heavens.group, this.below.group);
  }

  /** Bring the streets around a point up to date. Returns true when something was added or removed. */
  update(world: OpenWorld, x: number, z: number): boolean {
    this.lastOpen = world;
    this.cover.update(world, x, z);
    const terrainChanged = this.terrain.update(world, x, z);
    let changed = terrainChanged;
    if (world.version !== this.version) {
      // The town itself changed: a venue opened, or a different life.
      this.version = world.version;
      for (const b of this.chunks.values()) this.drop(b);
      this.chunks.clear();
    }
    const near = world.near(x, z, this.drawRangeM);
    const missing = near.filter((c) => this.chunks.get(c.key)?.of !== c);
    if (missing.length > 1) {
      const dist2 = (c: OutdoorChunk) => {
        const cx = (c.cx + 0.5) * CHUNK_METRES - x;
        const cz = (c.cy + 0.5) * CHUNK_METRES - z;
        return cx * cx + cz * cz;
      };
      missing.sort((a, b) => dist2(a) - dist2(b));
    }
    const buildStart = typeof performance !== 'undefined' ? performance.now() : 0;
    let builtThisFrame = 0;
    let remaining = 0;
    for (let i = 0; i < missing.length; i++) {
      const c = missing[i]!;
      const was = this.chunks.get(c.key);
      if (was?.of.still && was.of.still === c.still) {
        this.lessCars(was, c);
        changed = true;
        builtThisFrame++;
        remaining = missing.length - i - 1;
        break;
      }
      if (builtThisFrame >= 1 && (builtThisFrame >= 2 || performance.now() - buildStart >= 8)) {
        remaining = missing.length - i;
        break;
      }
      if (was) this.drop(was);
      this.build(c);
      changed = true;
      builtThisFrame++;
    }
    this.pendingChunks = remaining > 0;
    const keep = new Set(world.near(x, z, this.drawRangeM + 32).map((c) => c.key));
    for (const [key, built] of this.chunks) {
      if (keep.has(key)) continue;
      this.drop(built);
      this.chunks.delete(key);
      changed = true;
    }
    if (changed) {
      this.chunksVersion++;
      this.lastSignAt = null;
      world.unloadFar({ x, y: 0, z }, 3);
    }
    if (!this.lastSignAt || Math.hypot(x - this.lastSignAt.x, z - this.lastSignAt.z) > 4) {
      this.lastSignAt = { x, z };
      for (const built of this.chunks.values()) {
        for (const s of built.signs) {
          const vis = Math.abs(s.o.x - x) <= SIGN_RANGE_M && Math.abs(s.o.z - z) <= SIGN_RANGE_M;
          s.visibleByDist = vis;
          if (!this.hiddenSigns.includes(s)) s.mesh.visible = vis;
        }
      }
    }
    return this.carsFrom(x, z) || changed;
  }

  /** Whether the ground at a spot is drawn. What stands where it isn't would hang in the air. */
  hasLand(x: number, z: number): boolean {
    const [cx, cy] = [Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)];
    for (const { of } of this.chunks.values()) if (of.cx === cx && of.cy === cy) return true;
    return false;
  }

  /** The mountains on the horizon, in the colour of the sky behind them. */
  setHorizon(
    world: World,
    at: { x: number; y: number; z: number },
    colour: THREE.Color,
    sky: HeavenlySky,
    from?: THREE.OrthographicCamera | null,
    /** Which way a flat view looks: its mountains stand behind everything. */
    behind?: THREE.Vector3,
  ): void {
    this.far.update(world, at.x, at.y, at.z, colour, behind);
    this.heavens.update(sky, at, from);
  }

  /** Someone is under the water: what is down there takes the place of the painted surface. */
  setWater(open: OpenWorld, at: { x: number; z: number }, diving: boolean, submerged: boolean, dt: number, seconds: number, daylight: number): void {
    const wet = this.below.update(open, at, diving, submerged, dt, seconds, daylight);
    for (const [key, c] of this.chunks) c.ground.visible = !this.terrainGroundCut && !wet?.has(key);
    this.far.group.visible = !submerged;
    this.cover.group.visible = !submerged;
    this.heavens.group.visible = !submerged;
  }

  private build(c: OutdoorChunk): void {
    const group = new THREE.Group();
    let ground: THREE.Object3D;
    const groundParts = c.terrainHoles?.length ? punchGroundOpenings(c.ground, c.terrainHoles) : c.ground;
    if (c.land) {
      const landMesh = buildLandMesh(c.land, this.mats.ground, this.mats.hue);
      if (groundParts.length > 1) {
        const overlayParts = groundParts.slice(1).map((p) => ({ ...p, y: p.y + c.land!.patch.at(p.x, p.z) }));
        const gGroup = new THREE.Group();
        gGroup.add(landMesh);
        gGroup.add(
          buildPartsMesh([{ kind: 'ground', parts: overlayParts, x: 0, y: 0, z: 0 }], this.mats, {
            shadows: false,
            ink: false,
            detail: this.meshDetail,
            ground: true,
          }),
        );
        ground = gGroup;
      } else {
        ground = landMesh;
      }
    } else {
      ground = buildPartsMesh([{ kind: 'ground', parts: groundParts, x: 0, y: 0, z: 0 }], this.mats, {
        shadows: false,
        ink: false,
        detail: this.meshDetail,
        ground: true,
      });
    }
    // It lies under everything: drawn last, what is hidden by the rest costs nothing.
    ground.traverse((n) => (n.renderOrder = 1));
    group.add(ground);
    // Spatial 64m sub-bucketing for loose props so camera & shadow frustum culling drop off-screen cells.
    const looseCells = new Map<string, { shadowed: OutdoorObject[]; unshadowed: OutdoorObject[] }>();
    const cutItems = new Map<string, OutdoorObject[]>();
    const plantCells: PlantCell[] = [];
    const loose = new Map<string, PlantCell>();
    const signs: SignEntry[] = [];
    const cars = new Map<string, CarCell>();
    const unshadowedCells = new Map<string, OutdoorObject[]>();
    for (const o of c.objects) {
      if (canHidePeople(o)) continue;
      if (o.kind === 'car') {
        const at = `${Math.floor(o.x / CAR_CELL_M)}:${Math.floor(o.z / CAR_CELL_M)}`;
        const cell = cars.get(at);
        if (cell) cell.items.push(o);
        else cars.set(at, { items: [o], near: null, far: null });
        continue;
      }
      const plates = this.acquirePlates(o);
      if (plates) signs.push(plates);
      if (o.kind === 'gas-meter' || o.kind === 'power-pole' || o.kind === 'telegraph-pole' || o.kind === 'street-lamp' || !!o.strung) {
        const at = `${Math.floor(o.x / 128)}:${Math.floor(o.z / 128)}`;
        const list = cutItems.get(at);
        if (list) list.push(o);
        else cutItems.set(at, [o]);
        continue;
      }
      if (NO_SHADOW_KINDS.has(o.kind)) {
        const uk = `${Math.floor(o.x / 128)}:${Math.floor(o.z / 128)}`;
        let ulist = unshadowedCells.get(uk);
        if (!ulist) unshadowedCells.set(uk, (ulist = []));
        ulist.push(o);
        continue;
      }
      const ck = `${Math.floor(o.x / 64)}:${Math.floor(o.z / 64)}`;
      let cell = looseCells.get(ck);
      if (!cell) looseCells.set(ck, (cell = { shadowed: [], unshadowed: [] }));
      cell.shadowed.push(o);
    }
    const cutCells = [...cutItems.values()].map((items): CutCell => {
      const mesh = buildPartsMesh(items, this.mats, { shadows: false, detail: this.meshDetail });
      group.add(mesh);
      return { items, mesh, without: '', rest: null };
    });
    for (const [at, cell] of looseCells) {
      if (cell.shadowed.length) {
        const mesh = buildPartsMesh(cell.shadowed, this.mats, { detail: this.meshDetail });
        group.add(mesh);
        const kept: PlantCell = { items: cell.shadowed, mesh, apart: null };
        loose.set(at, kept);
        if (cell.shadowed.some(isForegroundPlant)) plantCells.push(kept);
      }
    }
    for (const ulist of unshadowedCells.values()) {
      group.add(buildPartsMesh(ulist, this.mats, { shadows: false, detail: this.meshDetail }));
    }
    const lights = this.lamps.over(c.objects.filter((o) => o.kind === 'street-lamp' && !o.unlit));
    if (lights.length) group.add(...lights);
    const quads: QuadBatch[] = [];
    const modular: BuiltChunk['modular'] = [];
    const signById = new Map<string, SignEntry>();
    const quadBuckets = new Map<string, OutdoorObject[]>();
    for (const o of c.objects) {
      if (!canHidePeople(o)) continue;
      const entry = o.kind === 'building' ? this.acquireSign(o, c) : null;
      if (entry) {
        signs.push(entry);
        signById.set(o.id, entry);
      }
      if (o.houseFall !== undefined && !o.lod) {
        const mesh = buildPartsMesh([o], this.mats, { detail: this.meshDetail });
        modular.push({ o, mesh });
        group.add(mesh);
      } else {
        const qx = Math.floor(o.x / 128);
        const qz = Math.floor(o.z / 128);
        const qk = `${qx}:${qz}`;
        let list = quadBuckets.get(qk);
        if (!list) quadBuckets.set(qk, (list = []));
        list.push(o);
      }
    }
    for (const items of quadBuckets.values()) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const o of items) {
        minX = Math.min(minX, o.x - o.w / 2);
        maxX = Math.max(maxX, o.x + o.w / 2);
        minZ = Math.min(minZ, o.z - o.d / 2);
        maxZ = Math.max(maxZ, o.z + o.d / 2);
      }
      const batch = buildPartsMesh(items, this.mats, { detail: this.meshDetail });
      const hasFar = items.some((o) => !!o.lod?.far.length);
      const farBatch = hasFar
        ? buildPartsMesh(
            items.map((o) => (o.lod?.far.length ? { ...o, parts: o.lod.far } : o)),
            this.mats,
            { shadows: false, ink: true, detail: 'low' },
          )
        : null;
      if (farBatch) {
        farBatch.visible = false;
        group.add(farBatch);
      }
      group.add(batch);
      quads.push({ items, minX, maxX, minZ, maxZ, batch, farBatch, individuals: null, individualsGroup: null, split: false, isFar: false });
    }
    group.traverse((n) => {
      n.userData.skipFlat2D = true;
      n.matrixAutoUpdate = false;
      n.updateMatrix();
    });
    this.group.add(group);
    this.chunks.set(c.key, { of: c, group, ground, quads, modular, signs, signById, cutCells, loose, plantCells, lights, cars });
  }
  /** Draws the cars at the kerb round a point with their insides, and the rest as they look from afar. Returns whether any changed. */
  private carsFrom(x: number, z: number): boolean {
    let changed = false;
    let made = false;
    for (const { cars, group } of this.chunks.values())
      for (const [at, cell] of cars) {
        const [cx, cz] = at.split(':').map((n) => (Number(n) + 0.5) * CAR_CELL_M) as [number, number];
        const off = Math.hypot(Math.max(0, Math.abs(cx - x) - CAR_CELL_M / 2), Math.max(0, Math.abs(cz - z) - CAR_CELL_M / 2));
        let look: 'near' | 'far' = off < CARS_NEAR_M + (cell.near?.visible ? 6 : 0) ? 'near' : 'far';
        // One patch at a time once there is something to see, so that driving stays smooth.
        if (!cell[look] && made && (cell.near || cell.far)) look = look === 'near' ? 'far' : 'near';
        if (!cell[look]) {
          made = true;
          const items = look === 'near' ? cell.items : cell.items.map((o) => ({ ...o, parts: fromAfar(o.parts) }));
          const mesh = buildPartsMesh(items, this.mats, { detail: look === 'near' ? this.meshDetail : 'low' });
          mesh.traverse((n) => {
            n.userData.skipFlat2D = true;
            n.matrixAutoUpdate = false;
            n.updateMatrix();
          });
          mesh.visible = false;
          group.add(mesh);
          cell[look] = mesh;
        }
        if (cell[look]!.visible) continue;
        if (cell.near) cell.near.visible = look === 'near';
        if (cell.far) cell.far.visible = look === 'far';
        changed = true;
      }
    return changed;
  }

  /** Some of the parked cars have been pushed away: only the cells they stood in are built again. */
  private lessCars(built: BuiltChunk, c: OutdoorChunk): void {
    built.of = c;
    const left = new Set(c.objects);
    for (const cell of built.cars.values()) {
      if (cell.items.every((o) => left.has(o))) continue;
      cell.items = cell.items.filter((o) => left.has(o));
      for (const look of ['near', 'far'] as const) {
        const mesh = cell[look];
        if (!mesh) continue;
        built.group.remove(mesh);
        disposeParts(mesh);
        cell[look] = null;
      }
    }
    for (const cell of built.loose.values()) {
      if (cell.items.every((o) => left.has(o))) continue;
      cell.items = cell.items.filter((o) => left.has(o));
      for (const m of [cell.mesh, ...(cell.apart ? [cell.apart.rest, ...cell.apart.trees.map((t) => t.mesh)] : [])]) {
        built.group.remove(m);
        disposeParts(m);
      }
      cell.apart = null;
      cell.mesh = buildPartsMesh(cell.items, this.mats, { detail: this.meshDetail });
      cell.mesh.traverse((n) => {
        n.userData.skipFlat2D = true;
        n.matrixAutoUpdate = false;
        n.updateMatrix();
      });
      built.group.add(cell.mesh);
    }
  }

  /** Whether the house at a spot is there to see, and not taken out of the picture or opened up. */
  stands(x: number, z: number): boolean {
    for (const o of this.away.values()) if (Math.abs(x - o.x) <= o.w / 2 + 0.6 && Math.abs(z - o.z) <= o.d / 2 + 0.6) return false;
    return true;
  }
  /** Hide buildings standing between the camera and the player, and promote nearby modular buildings to real shells/interiors. Returns true if more near promotions remain queued. */
  revealPlayer(
    cam: THREE.Vector3,
    target: THREE.Vector3,
    opts?: {
      cutaway?: boolean;
      occlude?: boolean;
      /** Spots along what they drive, see `alongRide`: a house in front of any of it is in the way as well. */
      along?: readonly { x: number; z: number }[];
    },
  ): boolean {
    const along = opts?.along ?? [];
    const whole = along.length ? `${Math.round((along[0]!.x - target.x) * 4)}:${Math.round((along[0]!.z - target.z) * 4)}:${along.length}` : '';
    const cutaway = opts?.cutaway ?? true;
    const occlude = opts?.occlude ?? true;
    const lr = this.lastReveal;
    if (
      lr &&
      lr.v === this.chunksVersion &&
      lr.whole === whole &&
      lr.cutaway === cutaway &&
      lr.occlude === occlude &&
      Math.abs(cam.x - lr.cx) < 0.05 &&
      Math.abs(cam.y - lr.cy) < 0.05 &&
      Math.abs(cam.z - lr.cz) < 0.05 &&
      Math.abs(target.x - lr.tx) < 0.05 &&
      Math.abs(target.y - lr.ty) < 0.05 &&
      Math.abs(target.z - lr.tz) < 0.05 &&
      // Somebody may have moved or brought something in while nobody took a step.
      ![...this.nearMeshes.values()].some((e) => e.interior !== (e.o.lod?.interiorBuilder?.() ?? null))
    )
      return false;
    this.lastReveal = { cx: cam.x, cy: cam.y, cz: cam.z, tx: target.x, ty: target.y, tz: target.z, v: this.chunksVersion, whole, cutaway, occlude };

    for (const m of this.hidden) m.visible = true;
    this.hidden = [];
    for (const s of this.hiddenSigns) s.mesh.visible = s.visibleByDist;
    this.hiddenSigns = [];
    this.away.clear();
    const activeSplit = new Set<QuadBatch>();
    const activeCuts = new Set<string>();
    const activeCutObjs: OutdoorObject[] = [];
    const keepNear = new Set<string>();
    const feet = { x: target.x, y: target.y - 1, z: target.z };
    const camDir = { x: cam.x - target.x, z: cam.z - target.z };
    // Analytical O(1) segment-vs-AABB slab intersection (replaces 20-step lerpVectors ray-march).
    const dxRay = cam.x - target.x;
    const dyRay = cam.y - target.y;
    const dzRay = cam.z - target.z;
    const hides = (o: OutdoorObject, target: { x: number; y: number; z: number }): boolean => {
      const minX = o.x - o.w * 0.5 - 0.6;
      const maxX = o.x + o.w * 0.5 + 0.6;
      const minY = -1e6;
      const maxY = o.y + o.h + 0.5;
      const minZ = o.z - o.d * 0.5 - 0.6;
      const maxZ = o.z + o.d * 0.5 + 0.6;
      let tMin = 0.02;
      let tMax = 1.0;
      if (Math.abs(dxRay) < 1e-6) {
        if (target.x < minX || target.x > maxX) return false;
      } else {
        const inv = 1 / dxRay;
        let t1 = (minX - target.x) * inv;
        let t2 = (maxX - target.x) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return false;
      }
      if (Math.abs(dyRay) < 1e-6) {
        if (target.y < minY || target.y > maxY) return false;
      } else {
        const inv = 1 / dyRay;
        let t1 = (minY - target.y) * inv;
        let t2 = (maxY - target.y) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return false;
      }
      if (Math.abs(dzRay) < 1e-6) {
        if (target.z < minZ || target.z > maxZ) return false;
      } else {
        const inv = 1 / dzRay;
        let t1 = (minZ - target.z) * inv;
        let t2 = (maxZ - target.z) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return false;
      }
      return true;
    };
    // Check if the player is inside or standing at the front apron of a prison so its frontage stays clear of foreground houses.
    const prisonFrontSamples: { x: number; z: number; id: string; frontZ: number }[] = [];
    for (const { quads } of this.chunks.values()) {
      for (const q of quads) {
        if (q.maxX < target.x - 60 || q.minX > target.x + 60 || q.maxZ < target.z - 60 || q.minZ > target.z + 60) continue;
        for (const o of q.items) {
          if (o.blueprint?.archetype !== 'prison') continue;
          const nearPrison = Math.abs(target.x - o.x) <= o.w / 2 + 4 && target.z >= o.z - o.d / 2 - 2 && target.z <= o.z + o.d / 2 + 18;
          if (!nearPrison) continue;
          const frontZ = o.z + o.d / 2;
          for (const fx of [-0.42, -0.2, 0, 0.2, 0.42]) {
            prisonFrontSamples.push({ x: o.x + o.w * fx, z: frontZ + 0.5, id: o.id, frontZ });
          }
          activeCutObjs.push(o);
        }
      }
    }
    // The camera is far off, so the way to it is the same from everywhere on the vehicle (and prison front).
    const blocks = (o: OutdoorObject): boolean =>
      hides(o, target) ||
      along.some(({ x, z }) => hides(o, { x, y: target.y, z })) ||
      prisonFrontSamples.some((p) => o.id !== p.id && o.z > p.frontZ - 0.5 && hides(o, { x: p.x, y: target.y, z: p.z }));
    let nearBuildsLeft = 2;
    let hasPendingNear = false;
    const ensureNearParts = (o: OutdoorObject, urgent: boolean): NearEntry | null => {
      if (!o.lod?.nearBuilder) return null;
      let entry = this.nearMeshes.get(o.id);
      // Somebody has put something of their own in there, or changed it.
      if (entry && entry.interior !== (o.lod.interiorBuilder?.() ?? null)) {
        this.dropNear(o.id, entry);
        const cut = this.cutMeshes.get(o.id);
        if (cut) {
          this.group.remove(cut.group);
          disposeParts(cut.group);
          this.cutMeshes.delete(o.id);
        }
        entry = undefined;
        urgent = true;
      }
      if (!entry) {
        if (!urgent && nearBuildsLeft <= 0) {
          hasPendingNear = true;
          return null;
        }
        if (!urgent) nearBuildsLeft--;
        const shell = o.lod.nearBuilder();
        const intBuilt = o.lod.interiorBuilder ? o.lod.interiorBuilder() : null;
        const interior = intBuilt ? intBuilt.parts : [];
        const parts = interior.length ? [...shell, ...interior] : shell;
        const buffer = o.placeId ? this.buildingOverride?.(o.placeId) : null;
        const group = buildPartsMesh([{ ...o, parts: buffer ? shell : parts }], this.mats, { detail: this.meshDetail });
        const releaseOverride = buffer ? mountBuildingOverride(group, buffer, o, this.refresh) : undefined;
        if (buffer && interior.length) group.add(buildPartsMesh([{ ...o, parts: interior }], this.mats, { detail: this.meshDetail }));
        group.visible = false;
        this.group.add(group);
        const doors: DoorLeafEntry[] = modularDoorSpecs(o).map((spec) => {
          const leafParts = buildDoorLeafParts(spec.w, spec.h, spec.era, spec.accent, spec.trim);
          const pivot = new THREE.Group();
          pivot.position.set(spec.hingeX, spec.y, spec.hingeZ);
          pivot.rotation.y = spec.closedYaw;
          pivot.matrixAutoUpdate = true;
          const mesh = buildPartsMesh([{ kind: 'door', x: 0, y: 0, z: 0, parts: leafParts }], this.mats, { detail: this.meshDetail });
          pivot.add(mesh);
          pivot.visible = false;
          this.group.add(pivot);
          return { spec, pivot, angle: spec.closedYaw };
        });
        const applianceDoors: ApplianceDoorEntry[] = (intBuilt?.applianceDoors ?? []).map((spec) => {
          const root = new THREE.Group();
          root.name = `appliance-door:${spec.kind}`;
          root.position.set(spec.hingeX, spec.hingeY, spec.hingeZ);
          root.rotation.y = spec.closedYaw;
          const pivot = new THREE.Group();
          const leafParts = buildApplianceDoorParts(spec.kind, spec.w, spec.d);
          const mesh = buildPartsMesh([{ kind: `${spec.kind}-door`, x: 0, y: 0, z: 0, parts: leafParts }], this.mats, { detail: this.meshDetail });
          pivot.add(mesh);
          root.add(pivot);
          root.visible = false;
          this.group.add(root);
          return { spec, root, pivot, angle: spec.hingeAxis === 'y' ? spec.closedYaw : 0 };
        });
        const throwPillows: ThrowPillowEntry[] = (intBuilt?.throwPillows ?? []).map((spec) => {
          const root = new THREE.Group();
          root.name = `throw-pillow:${spec.seatKind}`;
          root.position.set(spec.restX, spec.restY, spec.restZ);
          root.rotation.y = (spec.turns * Math.PI) / 2 + (spec.spin ?? 0);
          const pParts: PropPart[] = [{ s: 'box', x: 0, y: 0, z: 0, w: spec.w, h: spec.h, d: spec.d, c: spec.color }];
          root.add(buildPartsMesh([{ kind: 'cushion', x: 0, y: 0, z: 0, parts: pParts }], this.mats, { detail: this.meshDetail, shadows: false }));
          root.visible = false;
          this.group.add(root);
          return { spec, root };
        });
        entry = {
          releaseOverride,
          o,
          interior: intBuilt,
          parts,
          group,
          doors,
          applianceDoors,
          throwPillows,
          visible: false,
          culledSides: { n: false, s: false, e: false, w: false },
        };
        this.nearMeshes.set(o.id, entry);
      }
      return entry;
    };
    for (const { quads, modular, signById, group } of this.chunks.values()) {
      for (const { o, mesh } of modular) {
        if (!cutaway || Math.abs(o.x - target.x) > 45 || Math.abs(o.z - target.z) > 45) continue;
        const cut = splitHouseCut(o, feet, camDir);
        if (!cut) continue;
        activeCuts.add(o.id);
        this.away.set(o.id, o);
        activeCutObjs.push(o);
        mesh.visible = false;
        this.hidden.push(mesh);
        const s = signById.get(o.id);
        if (s) {
          s.mesh.visible = false;
          this.hiddenSigns.push(s);
        }
        const prev = this.cutMeshes.get(o.id);
        if (prev?.key === cut.key) {
          prev.group.visible = true;
        } else {
          if (prev) {
            this.group.remove(prev.group);
            disposeParts(prev.group);
          }
          const cutGroup = buildPartsMesh([{ ...o, parts: [...cut.behind, ...cut.front] }], this.mats, { detail: this.meshDetail });
          this.group.add(cutGroup);
          this.cutMeshes.set(o.id, { key: cut.key, group: cutGroup });
        }
      }
      for (const q of quads) {
        const qcx = (q.minX + q.maxX) / 2;
        const qcz = (q.minZ + q.maxZ) / 2;
        const qDist = Math.hypot(qcx - target.x, qcz - target.z);
        const edgeDist = Math.max(q.minX - target.x, target.x - q.maxX, q.minZ - target.z, target.z - q.maxZ);
        const enterFar = Math.max(48, this.drawRangeM * 0.82);
        const farThresh = q.isFar ? enterFar - 8 : enterFar;
        const farNow = !!q.farBatch && qDist > farThresh && edgeDist > farThresh * 0.55;
        q.isFar = farNow;
        const nearIds = new Set<string>();
        const blockedIds = new Set<string>();
        const checkRange = Math.max(45, this.lodNearM + 16);
        if (
          q.maxX >= target.x - checkRange &&
          q.minX <= target.x + checkRange &&
          q.maxZ >= target.z - checkRange &&
          q.minZ <= target.z + checkRange
        ) {
          for (const o of q.items) {
            const dx = Math.abs(o.x - target.x);
            const dz = Math.abs(o.z - target.z);
            const dist = detailDistance(o, dx, dz);
            const insideXZ = dx < o.w / 2 - 0.05 && dz < o.d / 2 - 0.05;
            // By its near edge: a long wall hides somebody far from its middle too.
            const isBlocked = occlude && dx - o.w / 2 <= 45 && dz - o.d / 2 <= 45 && blocks(o);
            const isNear = !!o.lod?.nearBuilder && (dist <= this.lodNearM || insideXZ);
            const keepExistingNear = !!o.lod?.nearBuilder && this.nearMeshes.has(o.id) && dist <= this.lodDisposeM;
            if (isBlocked && !insideXZ && (o.solid || !!o.blueprint)) {
              // Hide non-entered exterior occluders cleanly instead of peeling open interiors from outside.
              blockedIds.add(o.id);
              if (keepExistingNear) keepNear.add(o.id);
            } else if (isNear || keepExistingNear || (isBlocked && !!o.lod?.nearBuilder)) {
              nearIds.add(o.id);
              keepNear.add(o.id);
            } else if (isBlocked) {
              blockedIds.add(o.id);
            }
          }
        }
        if (nearIds.size === 0 && blockedIds.size === 0) {
          if (q.farBatch) {
            q.farBatch.visible = farNow;
            q.batch.visible = !farNow;
          }
          continue;
        }
        activeSplit.add(q);
        if (!q.individuals || !q.individualsGroup) {
          const ig = new THREE.Group();
          const inds: { o: OutdoorObject; mesh: THREE.Group }[] = [];
          for (const o of q.items) {
            const mesh = buildPartsMesh([o], this.mats, { detail: this.meshDetail });
            inds.push({ o, mesh });
            ig.add(mesh);
          }
          ig.traverse((n) => {
            n.userData.skipFlat2D = true;
            n.matrixAutoUpdate = false;
            n.updateMatrix();
          });
          group.add(ig);
          q.individuals = inds;
          q.individualsGroup = ig;
        }
        if (!q.split) {
          q.batch.visible = false;
          if (q.farBatch) q.farBatch.visible = false;
          q.individualsGroup.visible = true;
          q.split = true;
        }
        for (const ind of q.individuals) {
          if (blockedIds.has(ind.o.id)) {
            ind.mesh.visible = false;
            this.away.set(ind.o.id, ind.o);
            this.hidden.push(ind.mesh);
            const nm = this.nearMeshes.get(ind.o.id);
            if (nm) {
              nm.group.visible = false;
              nm.visible = false;
              for (const dl of nm.doors) dl.pivot.visible = false;
              for (const ad of nm.applianceDoors) ad.root.visible = false;
              for (const tp of nm.throwPillows) tp.root.visible = false;
            }
            const s = signById.get(ind.o.id);
            if (s) {
              s.mesh.visible = false;
              this.hiddenSigns.push(s);
            }
            continue;
          }
          if (!nearIds.has(ind.o.id)) {
            this.seatSign(signById.get(ind.o.id), ind.o.parts);
            const nm = this.nearMeshes.get(ind.o.id);
            if (nm) {
              nm.group.visible = false;
              nm.visible = false;
              for (const dl of nm.doors) dl.pivot.visible = false;
              for (const ad of nm.applianceDoors) ad.root.visible = false;
              for (const tp of nm.throwPillows) tp.root.visible = false;
            }
            continue;
          }
          const insideIndXZ = Math.abs(ind.o.x - target.x) < ind.o.w / 2 - 0.05 && Math.abs(ind.o.z - target.z) < ind.o.d / 2 - 0.05;
          const near = ensureNearParts(ind.o, insideIndXZ);
          if (!near) continue;
          ind.mesh.visible = false;
          this.hidden.push(ind.mesh);
          near.visible = true;
          this.seatSign(signById.get(ind.o.id), near.parts);
          const cut = cutaway && (occlude || insideIndXZ) ? splitHouseCut({ ...ind.o, parts: near.parts }, feet, camDir) : null;
          if (cut) {
            const dLen = Math.hypot(camDir.x, camDir.z) || 1;
            const cnx = camDir.x / dLen;
            const cnz = camDir.z / dLen;
            near.culledSides = { s: cnz > 0.15, n: cnz < -0.15, e: cnx > 0.15, w: cnx < -0.15 };
            near.group.visible = false;
            for (const dl of near.doors) {
              const withinLv = (dl.spec.storey ?? 0) <= cut.level;
              dl.pivot.visible = withinLv && ((!!dl.spec.interior && !dl.spec.outer) || !near.culledSides[dl.spec.side]);
            }
            for (const ad of near.applianceDoors) {
              ad.root.visible = (ad.spec.storey ?? 0) <= cut.level;
            }
            for (const tp of near.throwPillows) {
              tp.root.visible = (tp.spec.storey ?? 0) <= cut.level;
            }
            activeCuts.add(ind.o.id);
            this.away.set(ind.o.id, ind.o);
            activeCutObjs.push(ind.o);
            const s = signById.get(ind.o.id);
            if (s) {
              s.mesh.visible = false;
              this.hiddenSigns.push(s);
            }
            const prev = this.cutMeshes.get(ind.o.id);
            if (prev?.key === cut.key) {
              prev.group.visible = true;
            } else {
              if (prev) {
                this.group.remove(prev.group);
                disposeParts(prev.group);
              }
              const cutGroup = buildPartsMesh([{ ...ind.o, parts: [...cut.behind, ...cut.front] }], this.mats, { detail: this.meshDetail });
              this.group.add(cutGroup);
              this.cutMeshes.set(ind.o.id, { key: cut.key, group: cutGroup });
            }
          } else {
            near.culledSides = { n: false, s: false, e: false, w: false };
            near.group.visible = true;
            for (const dl of near.doors) dl.pivot.visible = true;
            for (const ad of near.applianceDoors) ad.root.visible = true;
            for (const tp of near.throwPillows) tp.root.visible = true;
          }
        }
      }
    }
    for (const q of this.splitQuads) {
      if (activeSplit.has(q)) continue;
      if (q.farBatch) {
        q.farBatch.visible = q.isFar;
        q.batch.visible = !q.isFar;
      } else {
        q.batch.visible = true;
      }
      if (q.individualsGroup) q.individualsGroup.visible = false;
      q.split = false;
    }
    this.splitQuads = [...activeSplit];
    this.clearProps(activeCutObjs, { x: dxRay, y: dyRay, z: dzRay });
    this.clearTrees(activeCutObjs, { x: dxRay, y: dyRay, z: dzRay });
    for (const [id, entry] of this.cutMeshes) {
      if (!activeCuts.has(id)) {
        entry.group.visible = false;
      }
    }
    // Dispose lazy near+interior meshes once player leaves the hysteresis radius (LOD_DISPOSE_M).
    for (const [id, entry] of this.nearMeshes) {
      if (keepNear.has(id)) continue;
      this.dropNear(id, entry);
      const cut = this.cutMeshes.get(id);
      if (cut) {
        this.group.remove(cut.group);
        disposeParts(cut.group);
        this.cutMeshes.delete(id);
      }
    }
    if (this.lastOpen) {
      const cutUnderground = this.terrain.updateCutaway(this.lastOpen, cam, target, cutaway);
      if (cutUnderground !== this.terrainGroundCut) {
        this.terrainGroundCut = cutUnderground;
        for (const built of this.chunks.values()) {
          built.ground.visible = !cutUnderground;
        }
      }
    }
    if (hasPendingNear) this.lastReveal = null;
    return hasPendingNear;
  }

  private readonly lamps = new LampLight();
  private blades: THREE.Group | null = null;
  private stroke = -1;
  /** The oars, worked by whoever is rowing `seconds` in. */
  setOars(ride: { spec: RideSpec; state: RideState } | null, seconds: number): void {
    const rows = ride?.spec.motion === 'rowing';
    const pull = ride ? rowingPull(ride.state.speed) : 0;
    const step = rows ? Math.round(seconds * 30 * pull) + pull * 0.5 : -1;
    if (step === this.stroke) {
      if (rows && this.blades && this.rideMesh) (this.blades.position.copy(this.rideMesh.position), (this.blades.rotation.y = ride.state.yawRad));
      return;
    }
    this.stroke = step;
    if (this.blades) {
      this.group.remove(this.blades);
      disposeParts(this.blades);
      this.blades = null;
    }
    if (!rows || !this.rideMesh) return;
    this.blades = buildPartsMesh([{ parts: oars(ride.spec.w, seconds, pull), x: 0, y: 0, z: 0 }], this.mats, { bevel: 0 });
    this.blades.traverse((n) => (n.userData.skipFlat2D = true));
    this.blades.position.copy(this.rideMesh.position);
    this.blades.rotation.y = ride.state.yawRad;
    this.group.add(this.blades);
  }

  /** `eye` is where it is looked at from while somebody is about inside it; null shows it closed. */
  setRide(
    ride: { spec: RideSpec; state: RideState } | null,
    ground: (x: number, z: number) => number,
    dt = 0,
    eye: { x: number; z: number } | null = null,
  ): boolean {
    const nextKey = ride?.spec.mode ?? '';
    if (nextKey !== this.rideMode || ride?.spec.deck !== this.rideDeck) {
      this.rideMode = nextKey;
      this.rideDeck = ride?.spec.deck;
      this.craft?.dispose();
      this.craft = null;
      if (this.rideMesh) {
        this.group.remove(this.rideMesh);
        disposeParts(this.rideMesh);
        this.rideMesh = null;
      }
      if (ride?.spec.deck?.cabin || ride?.spec.deck?.rotors) {
        this.craft = new CraftMesh(ride.spec.deck, this.mats);
        this.group.add(this.craft.group);
      } else if (ride) {
        this.rideMesh = buildPartsMesh([{ kind: 'ride', label: ride.spec.label, parts: rideLook(ride.spec), x: 0, y: 0, z: 0 }], this.mats, {
          bevel: 0.03,
        });
        this.rideMesh.traverse((n) => (n.userData.skipFlat2D = true));
        this.group.add(this.rideMesh);
      }
    }
    if (ride && this.craft) {
      const { x, z, yawRad, y, vy = 0, speed, bank = 0, spin = 0 } = ride.state;
      const half = ride.spec.d / 2;
      const [ahead, behind] = [1, -1].map((k) => ground(x + Math.sin(yawRad) * half * k, z + Math.cos(yawRad) * half * k)) as [number, number];
      // People inside stand upright, so it leans only while they sit still.
      const nose = y === undefined ? Math.atan2(behind - ahead, half * 2) : eye ? 0 : Math.max(-0.16, Math.min(0.16, -vy * 0.022 + (ride.spec.air && ride.spec.air.kind !== 'plane' ? speed * 0.007 : 0))); // prettier-ignore
      this.craft.place({ x, y: y ?? ground(x, z), z, yawRad }, nose, eye ? 0 : bank, spin, dt);
      return this.craft.look(eye);
    }
    if (ride && this.rideMesh) {
      const { x, z, yawRad } = ride.state;
      const half = ride.spec.d / 2;
      const [ahead, behind] = [1, -1].map((k) => ground(x + Math.sin(yawRad) * half * k, z + Math.cos(yawRad) * half * k)) as [number, number];
      this.rideMesh.position.set(x, ground(x, z), z);
      // Nose up going uphill.
      this.rideMesh.rotation.set(Math.atan2(behind - ahead, half * 2), yawRad, 0, 'YXZ');
    }
    return false;
  }

  setDaylight(daylight01: number, windows?: WindowLight): void {
    this.mats.setLight(daylight01, false);
    if (windows) this.mats.setWindows(windows);
    this.lamps.setDaylight(daylight01);
    // Paint goes dark with the wall it is on; only a lit sign stays bright.
    this.signLight = 0.34 + 0.66 * Math.min(1, Math.max(0, daylight01));
    for (const p of this.signMatPool.values()) if (!p.lit) p.mat.color.setScalar(this.signLight);
    this.walls.setLight(this.signLight);
  }

  /** The street lamps on walls and people round `at`. Call it once the camera is in place. */
  shineLamps(camera: THREE.Camera, at: { x: number; z: number }, sight?: number): void {
    this.lamps.shine(camera, at, sight);
  }

  lampAt(x: number, z: number): number {
    return this.lamps.brightAt(x, z);
  }

  /** Smoothly swing hinged modular building doors open/shut from proximity or explicit `[E]` toggle. */
  updateDoors(
    actors: readonly { x: number; z: number; y?: number }[],
    openKeys: ReadonlySet<string>,
    closedKeys: ReadonlySet<string>,
    dt: number,
  ): void {
    const k = Math.min(1, Math.max(0.05, dt * 8.5));
    for (const entry of this.nearMeshes.values()) {
      if (!entry.visible) continue;
      for (const dl of entry.doors) {
        if (!dl.pivot.visible) continue;
        const { key, x, z, closedYaw, openYaw } = dl.spec;
        const forcedOpen = openKeys.has(key);
        const forcedClosed = closedKeys.has(key);
        const nearActor =
          !forcedClosed && actors.some((a) => Math.hypot(a.x - x, a.z - z) <= 2.4 && (a.y === undefined || Math.abs(a.y - dl.spec.y) < 1.8));
        const target = forcedOpen || nearActor ? openYaw : closedYaw;
        if (Math.abs(target - dl.angle) > 0.004) {
          dl.angle += (target - dl.angle) * k;
          dl.pivot.rotation.y = dl.angle;
        } else if (dl.angle !== target) {
          dl.angle = target;
          dl.pivot.rotation.y = target;
        }
      }
    }
  }

  /** Smoothly swing hollow fridge/oven appliance doors open once the player arrives, and shut when leaving. */
  updateApplianceDoors(openTarget: { x: number; z: number; kind: 'fridge' | 'oven' } | null, dt: number): void {
    const k = Math.min(1, Math.max(0.06, dt * 8.0));
    for (const entry of this.nearMeshes.values()) {
      for (const ad of entry.applianceDoors) {
        if (!ad.root.visible) continue;
        const match =
          openTarget !== null && ad.spec.kind === openTarget.kind && Math.hypot(ad.spec.propX - openTarget.x, ad.spec.propZ - openTarget.z) <= 0.7;
        const closed = ad.spec.hingeAxis === 'y' ? ad.spec.closedYaw : 0;
        const target = match ? ad.spec.openYaw : closed;
        if (Math.abs(target - ad.angle) > 0.004) {
          ad.angle += (target - ad.angle) * k;
          if (ad.spec.hingeAxis === 'y') ad.root.rotation.y = ad.angle;
          else ad.pivot.rotation.x = ad.angle;
        } else if (ad.angle !== target) {
          ad.angle = target;
          if (ad.spec.hingeAxis === 'y') ad.root.rotation.y = ad.angle;
          else ad.pivot.rotation.x = ad.angle;
        }
      }
    }
  }

  /** Smoothly slide throw pillows away from occupied sofa/armchair cushions and restore them on stand-up. */
  updateThrowPillows(sitters: readonly { x: number; y: number; z: number }[], dt: number): void {
    const k = Math.min(1, Math.max(0.08, dt * 8.0));
    for (const entry of this.nearMeshes.values()) {
      for (const tp of entry.throwPillows) {
        if (!tp.root.visible) continue;
        const dst = computeThrowPillowPos(tp.spec, sitters);
        tp.root.position.x += (dst.x - tp.root.position.x) * k;
        tp.root.position.y += (dst.y - tp.root.position.y) * k;
        tp.root.position.z += (dst.z - tp.root.position.z) * k;
        tp.root.rotation.y = dst.yaw;
      }
    }
  }

  /** Takes lamps, poles and wires off an opened house, and puts them back once it is closed. */
  private clearProps(open: readonly OutdoorObject[], cam: { x: number; y: number; z: number }): void {
    for (const { cutCells, group } of this.chunks.values())
      for (const cell of cutCells) {
        const out = open.length ? cell.items.filter((o) => overOpenHouse(o, open) || open.some((h) => wireCrossesHouse(o, h, cam))) : [];
        const without = out.map((o) => o.id).join();
        if (without === cell.without) continue;
        cell.without = without;
        if (cell.rest) {
          group.remove(cell.rest);
          disposeParts(cell.rest);
          cell.rest = null;
        }
        cell.mesh.visible = !out.length;
        if (!out.length || out.length === cell.items.length) continue;
        cell.rest = buildPartsMesh(
          cell.items.filter((o) => !out.includes(o)),
          this.mats,
          { shadows: false, detail: this.meshDetail },
        );
        cell.rest.traverse((n) => (n.userData.skipFlat2D = true));
        group.add(cell.rest);
      }
  }

  /** Take away trees, bushes, and hedges that stand in front of an opened house or prison, and restore cells cleanly afterward. */
  private clearTrees(open: readonly OutdoorObject[], cam: { x: number; y: number; z: number }): void {
    const close = (o: OutdoorObject) =>
      isForegroundPlant(o) &&
      open.some((h) => Math.abs(o.x - h.x) < h.w / 2 + TREE_NEAR_HOUSE_M && Math.abs(o.z - h.z) < h.d / 2 + TREE_NEAR_HOUSE_M);
    for (const { plantCells, group } of this.chunks.values())
      for (const cell of plantCells) {
        if (!open.length || !cell.items.some(close)) {
          if (cell.apart) {
            for (const m of [cell.apart.rest, ...cell.apart.trees.map((t) => t.mesh)]) {
              group.remove(m);
              disposeParts(m);
            }
            cell.apart = null;
            cell.mesh.visible = true;
          }
          continue;
        }
        if (!cell.apart) {
          const draw = (items: OutdoorObject[]) => {
            const mesh = buildPartsMesh(items, this.mats, { detail: this.meshDetail });
            mesh.traverse((n) => (n.userData.skipFlat2D = true));
            group.add(mesh);
            return mesh;
          };
          cell.apart = {
            rest: draw(cell.items.filter((o) => !isForegroundPlant(o))),
            trees: cell.items.filter(isForegroundPlant).map((o) => ({ o, mesh: draw([o]) })),
          };
          cell.mesh.visible = false;
        }
        for (const t of cell.apart.trees) t.mesh.visible = !open.some((h) => treeCoversHouse(t.o, h, cam));
      }
  }

  private drop(built: BuiltChunk): void {
    this.group.remove(built.group);
    for (const light of built.lights) {
      built.group.remove(light);
      this.lamps.drop(light);
    }
    for (const s of built.signs) this.releaseSignMesh(s);
    for (const b of built.modular) {
      const cut = this.cutMeshes.get(b.o.id);
      if (cut) {
        this.group.remove(cut.group);
        disposeParts(cut.group);
        this.cutMeshes.delete(b.o.id);
      }
    }
    for (const q of built.quads) {
      for (const o of q.items) {
        const near = this.nearMeshes.get(o.id);
        if (near) {
          this.dropNear(o.id, near);
        }
        const cut = this.cutMeshes.get(o.id);
        if (cut) {
          this.group.remove(cut.group);
          disposeParts(cut.group);
          this.cutMeshes.delete(o.id);
        }
      }
    }
    this.splitQuads = this.splitQuads.filter((q) => !built.quads.includes(q));
    this.hiddenSigns = this.hiddenSigns.filter((s) => !built.signs.includes(s));
    disposeParts(built.group);
    this.lastReveal = null;
  }

  /** Collect the promoted modular building shell/cutaway, doors, and interior props at `(x, z)` for scene export. */
  getBuildingExportAt(
    x: number,
    z: number,
  ): {
    architecture: THREE.Object3D[];
    furniture: THREE.Object3D[];
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  } | null {
    let best: NearEntry | null = null;
    let bestDist2 = Infinity;
    for (const entry of this.nearMeshes.values()) {
      const { o } = entry;
      const hw = o.w / 2 + 1.5;
      const hd = o.d / 2 + 1.5;
      if (Math.abs(x - o.x) <= hw && Math.abs(z - o.z) <= hd) {
        const d2 = (x - o.x) * (x - o.x) + (z - o.z) * (z - o.z);
        if (d2 < bestDist2) {
          bestDist2 = d2;
          best = entry;
        }
      }
    }
    if (!best) return null;
    const { o } = best;
    const cut = this.cutMeshes.get(o.id);
    const architecture: THREE.Object3D[] = [cut?.group.visible ? cut.group : best.group];
    if (cut?.group.visible && !best.releaseOverride) {
      // Cut open for the camera: the whole house comes along for whoever wants that.
      const whole = standInFor(best.group);
      whole.userData.cutAway = true;
      whole.visible = false;
      cut.group.userData.cutOpen = true;
      architecture.push(whole);
    }
    const furniture: THREE.Object3D[] = [];
    for (const dl of best.doors) {
      if (dl.pivot.visible) furniture.push(dl.pivot);
    }
    for (const ad of best.applianceDoors) {
      if (ad.root.visible) furniture.push(ad.root);
    }
    for (const tp of best.throwPillows) {
      if (tp.root.visible) furniture.push(tp.root);
    }
    return {
      architecture,
      furniture,
      bounds: {
        minX: o.x - o.w / 2 - 1.2,
        maxX: o.x + o.w / 2 + 1.2,
        minZ: o.z - o.d / 2 - 1.2,
        maxZ: o.z + o.d / 2 + 1.2,
      },
    };
  }

  dispose(): void {
    for (const near of this.nearMeshes.values()) {
      this.group.remove(near.group);
      near.releaseOverride?.();
      disposeParts(near.group);
      for (const dl of near.doors) {
        this.group.remove(dl.pivot);
        disposeParts(dl.pivot);
      }
      for (const ad of near.applianceDoors) {
        this.group.remove(ad.root);
        disposeParts(ad.root);
      }
      for (const tp of near.throwPillows) {
        this.group.remove(tp.root);
        disposeParts(tp.root);
      }
    }
    this.nearMeshes.clear();
    for (const cut of this.cutMeshes.values()) {
      this.group.remove(cut.group);
      disposeParts(cut.group);
    }
    this.cutMeshes.clear();
    this.craft?.dispose();
    this.far.dispose();
    this.heavens.dispose();
    this.lamps.dispose();
    this.cover.dispose();
    this.terrain.dispose();
    this.below.dispose();
    for (const b of this.chunks.values()) this.drop(b);
    this.chunks.clear();
    for (const pooled of this.signMatPool.values()) {
      pooled.tex.dispose();
      pooled.mat.dispose();
    }
    this.signMatPool.clear();
    this.walls.dispose();
    this.signGeo.dispose();
    this.plateGeo.dispose();
    if (this.rideMesh) disposeParts(this.rideMesh);
  }
}
