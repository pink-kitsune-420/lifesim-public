import * as THREE from 'three';
import { CraftMesh } from './craft-3d';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { StreetMover } from './street-traffic';

/** A puff of smoke this big (m) darkens the ground under it. Smaller ones don't: what little shade they make is gone at once. */
const SHADY_M = 3;
/** Whether something moving on the street throws a shadow worth drawing. */
export const throwsShadow = (m: Pick<StreetMover, 'roll'>): boolean => m.roll?.size === undefined || m.roll.size > SHADY_M;

/** Leaves out whatever stands or drives where no ground is drawn. What flies, and great plumes, are seen from further off. */
export function withLand<T extends Pick<StreetMover, 'id' | 'x' | 'z' | 'roll' | 'spin'>>(
  list: readonly T[],
  hasLand: (x: number, z: number) => boolean,
): T[] {
  return list.filter((m) => m.spin !== undefined || (m.roll?.size ?? 0) > SHADY_M || /^(drone|launch)/.test(m.id) || hasLand(m.x, m.z));
}

/** The same for animals in harness; the others have ground under them wherever they are. */
export const teamsWithLand = <T extends { x: number; z: number; pulls?: string }>(
  list: readonly T[],
  hasLand: (x: number, z: number) => boolean,
): T[] => list.filter((a) => !a.pulls || hasLand(a.x, a.z));

type Prepare = (what: THREE.Object3D) => Promise<unknown>;

/** What something that moves is called, by its model. */
const nameOf = (model: string): string => {
  const kind = model.split(':')[0]!;
  return kind === 'driven' || kind === 'far' ? 'car' : kind;
};

/** Everything of one simple kind that comes in numbers (smoke, steam, sparks), drawn in one go. */
class Swarm {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private room = 0;
  private count = 0;
  private shady = false;
  private ready = true;
  private readonly left = new THREE.Color();

  /** `prepare` gets the graphics card ready for a new kind of drawing meanwhile, so that nothing has to stop and wait for it. */
  constructor(
    private readonly model: THREE.Group,
    prepare?: Prepare,
  ) {
    this.group.visible = false;
    if (!prepare) return;
    this.ready = false;
    this.grow();
    const done = () => void (this.ready = true);
    prepare(this.group).then(done, done);
  }

  /** One colour or two, and no lines round them. */
  static fits(model: THREE.Group): boolean {
    return model.children.length > 0 && model.children.every((c) => c instanceof THREE.Mesh);
  }

  begin(): void {
    this.count = 0;
    this.shady = false;
  }

  add(matrix: THREE.Matrix4, shady: boolean, left = 1): void {
    if (this.count === this.room) this.grow();
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(this.count, matrix);
      if (mesh.instanceColor) mesh.setColorAt(this.count, this.left.setScalar(left));
    }
    this.count++;
    this.shady ||= shady;
  }

  /** Returns whether there is, or just was, anything to see. */
  end(): boolean {
    const show = this.ready && this.count > 0;
    const seen = this.group.visible || show;
    this.group.visible = show;
    for (const mesh of this.meshes) {
      mesh.count = this.count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = this.shady && !!mesh.userData.solid;
    }
    return seen;
  }

  private grow(): void {
    const was = this.meshes;
    this.room = Math.max(16, this.room * 2);
    this.meshes = (this.model.children as THREE.Mesh[]).map((part, i) => {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, this.room);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (was[i]) mesh.instanceMatrix.array.set(was[i].instanceMatrix.array);
      if (part.userData.smoke) {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 3).fill(1), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        if (was[i]?.instanceColor) mesh.instanceColor.array.set(was[i].instanceColor.array);
        mesh.renderOrder = part.renderOrder;
        mesh.customDepthMaterial = part.customDepthMaterial;
      }
      mesh.userData = { skipFlat2D: true, solid: part.castShadow };
      mesh.receiveShadow = part.receiveShadow;
      // They are all over the place: working out where costs more than drawing them.
      mesh.frustumCulled = false;
      return mesh;
    });
    for (const mesh of was) mesh.dispose();
    this.group.clear();
    this.group.add(...this.meshes);
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
  }
}

/** Cars and traffic lights in 3D. Each look is built once and shared by everything that has it. */
export class StreetMovers3D {
  readonly group = new THREE.Group();
  private mats: WorldMaterials | null = null;
  private readonly models = new Map<string, THREE.Group>();
  private readonly shown = new Map<string, { model: string; mesh: THREE.Object3D; craft?: CraftMesh }>();

  private readonly swarms = new Map<string, Swarm>();
  private readonly spot = new THREE.Object3D();
  /** How whoever draws this gets ready for something new. */
  prepare?: Prepare;

  constructor() {
    this.group.name = 'world_traffic';
  }

  /** Returns whether anything moved, came or went. `insideId` cuts open that mover's roof and near cabin side for `eye`. */
  update(
    list: readonly StreetMover[],
    mats: WorldMaterials,
    dt = 0,
    insideId: string | null = null,
    eye: { x: number; z: number } | null = null,
  ): boolean {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    let changed = false;
    for (const swarm of this.swarms.values()) swarm.begin();
    const keep = new Map(list.map((m) => [m.id, m.model]));
    for (const [id, was] of this.shown) {
      if (keep.get(id) === was.model) continue;
      if (was.craft) was.craft.dispose();
      else this.group.remove(was.mesh);
      this.shown.delete(id);
      changed = true;
    }
    for (const m of list) {
      if (m.deck?.cabin || m.deck?.rotors) {
        // Cabin decks and rotorcraft use CraftMesh so roofs/sides can cut away and blades spin.
        let craft = this.shown.get(m.id)?.craft;
        if (!craft) {
          craft = new CraftMesh(m.deck, mats);
          this.group.add(craft.group);
          this.shown.set(m.id, { model: m.model, mesh: craft.group, craft });
        }
        craft.place(m, 0, m.bank ?? 0, m.spin ?? 0, dt);
        if (craft.look(insideId && m.id === insideId ? eye : null)) changed = true;
        changed = true;
        continue;
      }
      const swarm = m.roll && this.swarmOf(m, mats);
      if (swarm) {
        const { spot } = this;
        spot.position.set(m.x, m.y + m.roll!.up, m.z);
        spot.rotation.set(0, m.yawRad, -m.roll!.turn, 'YXZ');
        spot.scale.setScalar(m.roll!.size ?? 1);
        spot.updateMatrix();
        swarm.add(spot.matrix, throwsShadow(m), m.roll!.fade);
        continue;
      }
      let mesh = this.shown.get(m.id)?.mesh;
      if (!mesh) {
        mesh = this.modelOf(m, mats).clone();
        this.group.add(mesh);
        this.shown.set(m.id, { model: m.model, mesh });
        changed = true;
      } else if (!m.roll && mesh.position.x === m.x && mesh.position.y === m.y && mesh.position.z === m.z && mesh.rotation.y === m.yawRad) continue;
      mesh.position.set(m.x, m.y + (m.roll?.up ?? 0), m.z);
      if (m.roll) {
        mesh.rotation.set(0, m.yawRad, -m.roll.turn, 'YXZ');
        mesh.scale.setScalar(m.roll.size ?? 1);
      } else mesh.rotation.y = m.yawRad;
      changed = true;
    }
    for (const swarm of this.swarms.values()) if (swarm.end()) changed = true;
    return changed;
  }

  private modelOf(m: StreetMover, mats: WorldMaterials): THREE.Group {
    let model = this.models.get(m.model);
    if (!model) {
      model = buildPartsMesh([{ kind: m.roll ? 'mover' : 'ride', label: nameOf(m.model), parts: m.roll?.still ?? m.parts, x: 0, y: 0, z: 0 }], mats, {
        bevel: 0.05,
        localSpace: true,
      });
      model.traverse((n) => (n.userData.skipFlat2D = true));
      this.models.set(m.model, model);
    }
    return model;
  }

  private swarmOf(m: StreetMover, mats: WorldMaterials): Swarm | null {
    let swarm = this.swarms.get(m.model);
    if (!swarm) {
      const model = this.modelOf(m, mats);
      if (!Swarm.fits(model)) return null;
      this.swarms.set(m.model, (swarm = new Swarm(model, this.prepare)));
      this.group.add(swarm.group);
    }
    return swarm;
  }

  clear(): void {
    for (const swarm of this.swarms.values()) swarm.dispose();
    this.swarms.clear();
    for (const { craft } of this.shown.values()) craft?.dispose();
    this.group.clear();
    this.shown.clear();
    for (const model of this.models.values()) disposeParts(model);
    this.models.clear();
  }
}
