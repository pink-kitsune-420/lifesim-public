import { oars, rowingPull } from './boat-parts';
import type { World } from '@lifesim/engine';
import * as THREE from 'three';
import { GroundCover3D } from './ground-cover-3d';
import { LampLight } from './lamp-light';
import { Heavens, type HeavenlySky } from './heavens';
import { FarMountains } from './skyline';
import { splitHouseCut } from './house-parts';
import { UnderWater } from './under-water-3d';
import { CraftMesh } from './craft-3d';
import { buildLandMesh } from './land-mesh';
import type { OpenWorld, OutdoorChunk, OutdoorObject } from './open-world';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import { rideLook, type RideSpec, type RideState } from './vehicles';

/** How far around the player the street is built. */
const DRAW_RANGE_M = 78;

interface BuiltChunk {
  /** What it was built from: another once a tree has been cut there. */
  of: OutdoorChunk;
  group: THREE.Group;
  ground: THREE.Object3D;
  buildings: { o: OutdoorObject; mesh: THREE.Group }[];
  signs: THREE.Mesh[];
  /** What its lamps throw on the ground. */
  light: THREE.InstancedMesh | null;
}

/** Just clear of the board a building's name is written on, measured from the building. */
export function signSpot(o: Pick<OutdoorObject, 'parts' | 'd'>, side: 1 | -1): { x: number; y: number; z: number } {
  const board = o.parts.find((p) => p.y === 2.78);
  if (!board) return { x: 0, y: 3.09, z: side * (o.d / 2 + 0.18) };
  return { x: board.x, y: board.y + board.h / 2, z: board.z + side * (board.d / 2 + 0.02) };
}

function signMesh(o: OutdoorObject, chunk: OutdoorChunk): THREE.Mesh | null {
  if (!o.label || o.kind !== 'building' || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 38px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(o.label, 256, 28, 490);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const w = Math.min(o.w - 0.8, 5.6);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (52 / 512)), new THREE.MeshBasicMaterial({ map, transparent: true }));
  const door = chunk.doors.find((d) => d.placeId === o.placeId);
  const side = door && door.z < o.z ? (-1 as const) : (1 as const);
  const at = signSpot(o, side);
  mesh.position.set(o.x + at.x, o.y + at.y, o.z + at.z);
  if (side < 0) mesh.rotation.y = Math.PI;
  return mesh;
}

/** The 3D street: builds chunks as the player nears them and drops the ones left behind. */
export class StreetScene {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<string, BuiltChunk>();
  private rideMesh: THREE.Group | null = null;
  private craft: CraftMesh | null = null;
  private rideMode = '';
  private version = 0;
  private hidden: THREE.Object3D[] = [];
  private readonly cutMeshes = new Map<string, { key: string; group: THREE.Group }>();
  private readonly far = new FarMountains();
  private readonly heavens = new Heavens();
  private readonly below: UnderWater;
  private readonly cover: GroundCover3D;

  /** The materials are shared with the rooms; whoever made them disposes them. */
  constructor(private readonly mats: WorldMaterials) {
    this.group.name = 'world_street';
    this.below = new UnderWater(mats);
    this.cover = new GroundCover3D(mats);
    this.group.add(this.cover.group, this.far.group, this.heavens.group, this.below.group);
  }

  /** Bring the streets around a point up to date. Returns true when something was added or removed. */
  update(world: OpenWorld, x: number, z: number): boolean {
    this.cover.update(world, x, z);
    let changed = false;
    if (world.version !== this.version) {
      // The town itself changed: a venue opened, or a different life.
      this.version = world.version;
      for (const b of this.chunks.values()) this.drop(b);
      this.chunks.clear();
    }
    const near = world.near(x, z, DRAW_RANGE_M);
    for (const c of near) {
      const was = this.chunks.get(c.key);
      if (was?.of === c) continue;
      if (was) this.drop(was);
      this.build(c);
      changed = true;
      // One chunk per frame once there is something to stand on, so driving stays smooth.
      break;
    }
    const keep = new Set(world.near(x, z, DRAW_RANGE_M + 40).map((c) => c.key));
    for (const [key, built] of this.chunks) {
      if (keep.has(key)) continue;
      this.drop(built);
      this.chunks.delete(key);
      changed = true;
    }
    if (changed) world.unloadFar({ x, y: 0, z }, 3);
    return changed;
  }

  /** The mountains on the horizon, in the colour of the sky behind them. */
  setHorizon(
    world: World,
    at: { x: number; y: number; z: number },
    colour: THREE.Color,
    sky: HeavenlySky,
    from?: THREE.OrthographicCamera | null,
  ): void {
    this.far.update(world, at.x, at.y, at.z, colour);
    this.heavens.update(sky, at, from);
  }

  /** Someone is under the water: what is down there takes the place of the painted surface. */
  setWater(open: OpenWorld, at: { x: number; z: number }, diving: boolean, submerged: boolean, dt: number, seconds: number, daylight: number): void {
    const wet = this.below.update(open, at, diving, submerged, dt, seconds, daylight);
    for (const [key, c] of this.chunks) c.ground.visible = !wet?.has(key);
    this.far.group.visible = !submerged;
    this.cover.group.visible = !submerged;
    this.heavens.group.visible = !submerged;
  }

  private build(c: OutdoorChunk): void {
    const group = new THREE.Group();
    const ground = c.land
      ? buildLandMesh(c.land, this.mats.solid, this.mats.hue)
      : buildPartsMesh([{ parts: c.ground, x: 0, y: 0, z: 0 }], this.mats, { shadows: false, ink: false });
    const loose = buildPartsMesh(
      c.objects.filter((o) => o.kind !== 'building'),
      this.mats,
    );
    group.add(ground, loose);
    const light = this.lamps.over(c.objects.filter((o) => o.kind === 'street-lamp' && !o.unlit));
    if (light) group.add(light);
    const buildings: BuiltChunk['buildings'] = [];
    const signs: THREE.Mesh[] = [];
    for (const o of c.objects) {
      if (o.kind !== 'building') continue;
      const mesh = buildPartsMesh([o], this.mats);
      const sign = signMesh(o, c);
      if (sign) {
        mesh.add(sign);
        signs.push(sign);
      }
      buildings.push({ o, mesh });
      group.add(mesh);
    }
    group.traverse((n) => {
      n.userData.skipFlat2D = true;
      n.matrixAutoUpdate = false;
      n.updateMatrix();
    });
    this.group.add(group);
    this.chunks.set(c.key, { of: c, group, ground, buildings, signs, light });
  }

  /** Hide buildings standing between the camera and the player. */
  revealPlayer(cam: THREE.Vector3, target: THREE.Vector3): void {
    for (const m of this.hidden) m.visible = true;
    this.hidden = [];
    const activeCuts = new Set<string>();
    const feet = { x: target.x, y: target.y - 1, z: target.z };
    const camDir = { x: cam.x - target.x, z: cam.z - target.z };
    const p = new THREE.Vector3();
    for (const { buildings } of this.chunks.values())
      for (const { o, mesh } of buildings) {
        if (Math.abs(o.x - target.x) > 45 || Math.abs(o.z - target.z) > 45) continue;
        if (o.houseFall !== undefined) {
          const cut = splitHouseCut(o, feet, camDir);
          if (!cut) continue;
          activeCuts.add(o.id);
          mesh.visible = false;
          this.hidden.push(mesh);
          const prev = this.cutMeshes.get(o.id);
          if (prev?.key === cut.key) {
            prev.group.visible = true;
          } else {
            if (prev) {
              this.group.remove(prev.group);
              disposeParts(prev.group);
            }
            const group = buildPartsMesh([{ ...o, parts: [...cut.behind, ...cut.front] }], this.mats);
            this.group.add(group);
            this.cutMeshes.set(o.id, { key: cut.key, group });
          }
          continue;
        }
        for (let i = 1; i <= 20; i++) {
          p.lerpVectors(target, cam, i / 20);
          if (p.y > o.y + o.h + 0.5 || Math.abs(p.x - o.x) > o.w / 2 + 0.6 || Math.abs(p.z - o.z) > o.d / 2 + 0.6) continue;
          mesh.visible = false;
          this.hidden.push(mesh);
          break;
        }
      }
    for (const [id, entry] of this.cutMeshes) {
      if (!activeCuts.has(id)) entry.group.visible = false;
    }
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
    const nextKey = ride ? `${ride.spec.mode}|${ride.spec.cargoKey ?? ''}` : '';
    if (nextKey !== this.rideMode) {
      this.rideMode = nextKey;
      this.craft?.dispose();
      this.craft = null;
      if (this.rideMesh) {
        this.group.remove(this.rideMesh);
        disposeParts(this.rideMesh);
        this.rideMesh = null;
      }
      if (ride?.spec.deck?.rotors) {
        this.craft = new CraftMesh(ride.spec.deck, this.mats);
        this.group.add(this.craft.group);
      } else if (ride) {
        this.rideMesh = buildPartsMesh([{ parts: rideLook(ride.spec), x: 0, y: 0, z: 0 }], this.mats, { bevel: 0.03 });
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

  setDaylight(daylight01: number): void {
    this.mats.setLight(daylight01, false);
    this.lamps.setDaylight(daylight01);
  }

  private drop(built: BuiltChunk): void {
    this.group.remove(built.group);
    if (built.light) {
      built.group.remove(built.light);
      this.lamps.drop(built.light);
    }
    for (const s of built.signs) {
      const m = s.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
    }
    for (const b of built.buildings) {
      const cut = this.cutMeshes.get(b.o.id);
      if (cut) {
        this.group.remove(cut.group);
        disposeParts(cut.group);
        this.cutMeshes.delete(b.o.id);
      }
    }
    disposeParts(built.group);
  }

  dispose(): void {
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
    this.below.dispose();
    for (const b of this.chunks.values()) this.drop(b);
    this.chunks.clear();
    if (this.rideMesh) disposeParts(this.rideMesh);
  }
}
