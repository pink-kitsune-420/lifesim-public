import * as THREE from 'three';
import { animalInk, AnimalMesh } from './animal-mesh';
import type { AnimalShape } from './animal-body';
import type { WorldMaterials } from './prop-mesh';

interface Living {
  id: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  shape: AnimalShape;
}

/** Everything on four legs or two wings, in 3D. */
export class Animals3D {
  readonly group = new THREE.Group();
  private mats: WorldMaterials | null = null;
  private inkMat: THREE.Material | null = null;
  private readonly shown = new Map<string, AnimalMesh>();

  constructor() {
    this.group.name = 'world_animals';
  }

  /** Returns whether there is anything to draw anew. */
  update(list: readonly Living[], mats: WorldMaterials): boolean {
    if (mats !== this.mats) {
      this.clear();
      this.mats = mats;
      this.inkMat = mats.ink ? animalInk('#2a1d1a') : null;
    }
    const here = new Set(list.map((a) => a.id));
    let changed = list.length > 0;
    for (const [id, mesh] of this.shown)
      if (!here.has(id)) {
        this.group.remove(mesh.group);
        mesh.dispose();
        this.shown.delete(id);
        changed = true;
      }
    for (const a of list) {
      let mesh = this.shown.get(a.id);
      if (!mesh) {
        this.shown.set(a.id, (mesh = new AnimalMesh(mats, this.inkMat)));
        this.group.add(mesh.group);
      }
      mesh.set(a.shape);
      mesh.group.position.set(a.x, a.y, a.z);
      mesh.group.rotation.y = a.yawRad;
    }
    return changed;
  }

  clear(): void {
    this.group.clear();
    for (const mesh of this.shown.values()) mesh.dispose();
    this.shown.clear();
    this.inkMat?.dispose();
    this.inkMat = null;
    this.mats = null;
  }
}
