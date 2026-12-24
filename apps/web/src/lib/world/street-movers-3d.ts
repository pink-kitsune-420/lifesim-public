import * as THREE from 'three';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { StreetMover } from './street-traffic';

/** Cars and traffic lights in 3D. Each look is built once and shared by everything that has it. */
export class StreetMovers3D {
  readonly group = new THREE.Group();
  private mats: WorldMaterials | null = null;
  private readonly models = new Map<string, THREE.Group>();
  private readonly shown = new Map<string, { model: string; mesh: THREE.Object3D }>();

  constructor() {
    this.group.name = 'world_traffic';
  }

  /** Returns whether anything moved, came or went. */
  update(list: readonly StreetMover[], mats: WorldMaterials): boolean {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    let changed = false;
    const keep = new Map(list.map((m) => [m.id, m.model]));
    for (const [id, was] of this.shown) {
      if (keep.get(id) === was.model) continue;
      this.group.remove(was.mesh);
      this.shown.delete(id);
      changed = true;
    }
    for (const m of list) {
      let mesh = this.shown.get(m.id)?.mesh;
      if (!mesh) {
        let model = this.models.get(m.model);
        if (!model) {
          model = buildPartsMesh([{ parts: m.parts, x: 0, y: 0, z: 0 }], mats, { bevel: 0.05 });
          model.traverse((n) => (n.userData.skipFlat2D = true));
          this.models.set(m.model, model);
        }
        mesh = model.clone();
        this.group.add(mesh);
        this.shown.set(m.id, { model: m.model, mesh });
        changed = true;
      } else if (mesh.position.x === m.x && mesh.position.z === m.z && mesh.rotation.y === m.yawRad) continue;
      mesh.position.set(m.x, m.y, m.z);
      mesh.rotation.y = m.yawRad;
      changed = true;
    }
    return changed;
  }

  clear(): void {
    this.group.clear();
    this.shown.clear();
    for (const model of this.models.values()) disposeParts(model);
    this.models.clear();
  }
}
