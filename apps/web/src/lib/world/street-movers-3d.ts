import * as THREE from 'three';
import { CraftMesh } from './craft-3d';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { StreetMover } from './street-traffic';

/** Cars and traffic lights in 3D. Each look is built once and shared by everything that has it. */
export class StreetMovers3D {
  readonly group = new THREE.Group();
  private mats: WorldMaterials | null = null;
  private readonly models = new Map<string, THREE.Group>();
  private readonly shown = new Map<string, { model: string; mesh: THREE.Object3D; craft?: CraftMesh }>();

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
      let mesh = this.shown.get(m.id)?.mesh;
      if (!mesh) {
        let model = this.models.get(m.model);
        if (!model) {
          model = buildPartsMesh([{ parts: m.roll?.still ?? m.parts, x: 0, y: 0, z: 0 }], mats, { bevel: 0.05, localSpace: true });
          model.traverse((n) => (n.userData.skipFlat2D = true));
          this.models.set(m.model, model);
        }
        mesh = model.clone();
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
    return changed;
  }

  clear(): void {
    for (const { craft } of this.shown.values()) craft?.dispose();
    this.group.clear();
    this.shown.clear();
    for (const model of this.models.values()) disposeParts(model);
    this.models.clear();
  }
}
