import * as THREE from 'three';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { LooseThing } from './street-things';

/** Parked vehicles and dropped things in 3D, indoors and out. */
export class LooseThings3D {
  readonly group = new THREE.Group();
  private list: readonly LooseThing[] | null = null;
  private mats: WorldMaterials | null = null;
  private readonly built = new Map<string, THREE.Group>();

  constructor() {
    this.group.name = 'world_things';
  }

  /** Returns whether anything was added or removed. */
  update(list: readonly LooseThing[], mats: WorldMaterials): boolean {
    if (list === this.list && mats === this.mats) return false;
    if (mats !== this.mats) this.clear();
    this.list = list;
    this.mats = mats;
    let changed = false;
    const keep = new Set(list.map((t) => t.key));
    for (const [key, mesh] of this.built) {
      if (keep.has(key)) continue;
      this.remove(key, mesh);
      changed = true;
    }
    for (const t of list) {
      if (this.built.has(t.key)) continue;
      const mesh = buildPartsMesh([{ parts: t.parts, x: 0, y: 0, z: 0 }], mats, {
        bevel: t.kind === 'bed' ? 0 : t.w < 0.5 ? 0.008 : 0.03,
        ink: t.w > 0.3 && t.kind !== 'bed',
      });
      mesh.traverse((n) => (n.userData.skipFlat2D = true));
      mesh.position.set(t.x, t.y, t.z);
      mesh.rotation.y = t.yawRad;
      this.group.add(mesh);
      this.built.set(t.key, mesh);
      changed = true;
    }
    return changed;
  }

  private remove(key: string, mesh: THREE.Group): void {
    this.group.remove(mesh);
    disposeParts(mesh);
    this.built.delete(key);
  }

  clear(): void {
    for (const [key, mesh] of [...this.built]) this.remove(key, mesh);
    this.list = null;
  }
}
