import * as THREE from 'three';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { LooseThing } from './street-things';
import { turnedBy, yawed } from './tilted';

/** Parked vehicles and dropped things in 3D, indoors and out. */
/** Whether the ground at a spot is drawn. */
export type HasLand = (x: number, z: number) => boolean;

/** Where its own middle is, and how it is turned: for what lies on its side as well. */
function lay(mesh: THREE.Object3D, t: LooseThing): void {
  if (!t.lie) {
    mesh.position.set(t.x, t.y, t.z);
    mesh.rotation.set(0, t.yawRad, 0);
    return;
  }
  const turn = yawed(t.yawRad);
  const [x, y, z] = turnedBy(turn, t.lie.x, t.lie.y, t.lie.z);
  mesh.position.set(t.x + x, t.y + y, t.z + z);
  mesh.quaternion.set(...turn).multiply(TURN.set(...t.lie.q));
}
const TURN = new THREE.Quaternion();

export class LooseThings3D {
  readonly group = new THREE.Group();
  private list: readonly LooseThing[] | null = null;
  private mats: WorldMaterials | null = null;
  private readonly built = new Map<string, THREE.Group>();
  private readonly laid = new Map<string, LooseThing>();

  constructor() {
    this.group.name = 'world_things';
  }

  /** Returns whether anything was added, moved or removed. */
  update(list: readonly LooseThing[], mats: WorldMaterials, hasLand: HasLand = () => true): boolean {
    const shown = this.standing(list, hasLand);
    if (shown === this.list && mats === this.mats) return false;
    if (mats !== this.mats) this.clear();
    this.list = shown;
    this.mats = mats;
    let changed = false;
    const keep = new Set(shown.map((t) => t.key));
    for (const [key, mesh] of this.built) {
      if (keep.has(key)) continue;
      this.remove(key, mesh);
      changed = true;
    }
    for (const t of shown) {
      const there = this.built.get(t.key);
      if (there) {
        // The same thing, somewhere else.
        if (this.laid.get(t.key) !== t) {
          this.laid.set(t.key, t);
          const [p, q] = [there.position.clone(), there.quaternion.clone()];
          lay(there, t);
          changed ||= !p.equals(there.position) || !q.equals(there.quaternion);
        }
        continue;
      }
      const mesh = buildPartsMesh([{ parts: t.parts, x: 0, y: 0, z: 0 }], mats, {
        bevel: t.kind === 'bed' ? 0 : t.w < 0.5 ? 0.008 : 0.03,
        ink: t.w > 0.3 && t.kind !== 'bed',
      });
      mesh.traverse((n) => (n.userData.skipFlat2D = true));
      lay(mesh, t);
      this.laid.set(t.key, t);
      this.group.add(mesh);
      this.built.set(t.key, mesh);
      changed = true;
    }
    return changed;
  }

  /** Those with ground under them; the same list as last time while they are the same. */
  private standing(list: readonly LooseThing[], hasLand: HasLand): readonly LooseThing[] {
    const now = list.filter((t) => hasLand(t.x, t.z));
    return this.list && now.length === this.list.length && now.every((t, i) => t === this.list![i]) ? this.list : now;
  }

  private remove(key: string, mesh: THREE.Group): void {
    this.group.remove(mesh);
    disposeParts(mesh);
    this.built.delete(key);
    this.laid.delete(key);
  }

  clear(): void {
    for (const [key, mesh] of [...this.built]) this.remove(key, mesh);
    this.list = null;
  }
}
