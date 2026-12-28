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

/** Who is looking: where from, and whether something of a size at a spot is in the picture. */
export interface AnimalView {
  x: number;
  z: number;
  sees: (x: number, y: number, z: number, radius: number) => boolean;
}
/** Big enough round any animal, its wings and a rider's horse included. */
const ROOM = 2.4;
/** This near (m) an animal is kept up even out of the picture: its shadow may still fall into it. */
const BESIDE = 9;
const INK_TO = 26;
/** An animal moves its legs in every picture up close, and in fewer of them the farther off it is. */
export const animalPace = (far: number): number => (far < 14 ? 1 : far < 28 ? 2 : far < 50 ? 4 : 8);

/** Everything on four legs or two wings, in 3D. */
export class Animals3D {
  readonly group = new THREE.Group();
  private mats: WorldMaterials | null = null;
  private inkMat: THREE.Material | null = null;
  private readonly shown = new Map<string, AnimalMesh>();
  private turn = 0;

  constructor() {
    this.group.name = 'world_animals';
  }

  /** Returns whether there is anything to draw anew. */
  update(list: readonly Living[], mats: WorldMaterials, view?: AnimalView): boolean {
    if (mats !== this.mats) {
      this.clear();
      this.mats = mats;
      this.inkMat = mats.ink ? animalInk('#2a1d1a') : null;
    }
    const here = new Set(list.map((a) => a.id));
    let changed = false;
    this.turn++;
    for (const [id, mesh] of this.shown)
      if (!here.has(id)) {
        this.group.remove(mesh.group);
        mesh.dispose();
        this.shown.delete(id);
        changed = true;
      }
    for (const [i, a] of list.entries()) {
      let mesh = this.shown.get(a.id);
      const far = view ? Math.hypot(a.x - view.x, a.z - view.z) : 0;
      const seen = !view || far < BESIDE || view.sees(a.x, a.y + 0.8, a.z, ROOM);
      if (mesh && mesh.group.visible !== seen) changed = true;
      const back = !mesh?.group.visible;
      if (mesh) mesh.group.visible = seen;
      if (!seen) continue;
      changed = true;
      const isNew = !mesh;
      if (!mesh) {
        this.shown.set(a.id, (mesh = new AnimalMesh(mats, this.inkMat)));
        this.group.add(mesh.group);
      }
      // Taking turns, so that they don't all fall in the same picture.
      if (isNew || back || (this.turn + i) % animalPace(far) === 0) mesh.set(a.shape);
      mesh.inked = far < INK_TO;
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
