import * as THREE from 'three';
import { sourceOf } from '../world/prop-mesh';
import { NAMELESS, plainName, splitColours, splitSource, type Piece, type PieceSort, type SplitOptions } from './split-parts';

// Everything in a scene that isn't alive, copied for a file: what the game had merged as the pieces it was made of, the
// rest as it is, sorted into what stands still for good, what stands about, and what drives.

interface How {
  materials: SplitOptions['materials'];
  shapes: THREE.BufferGeometry[];
  skip(o: THREE.Object3D): boolean;
  /** Makes the materials of a copied tree fit for other programs. */
  bake(o: THREE.Object3D): void;
  /** Only what is this near. */
  near?: { at: THREE.Vector3; radius: number };
}

const coloured = (o: THREE.Object3D): o is THREE.Mesh =>
  o instanceof THREE.Mesh &&
  !(o instanceof THREE.SkinnedMesh) &&
  !(o instanceof THREE.InstancedMesh) &&
  !Array.isArray(o.material) &&
  o.material.vertexColors === true &&
  !o.material.map &&
  !!o.geometry.getAttribute('color');

const contains = (o: THREE.Object3D): boolean => !!sourceOf(o) || coloured(o) || o.children.some(contains);

/** Things that go together in the file, as they do in the game. */
interface Folder {
  name: string;
  at: THREE.Matrix4;
  by: Map<PieceSort, THREE.Group>;
}

export class StillCopy {
  private readonly kept: Record<PieceSort, THREE.Object3D[]> = { structure: [], furniture: [], vehicle: [] };
  /** What was put in by us, and is ours to name. */
  private readonly ours = new Set<THREE.Object3D>();
  private readonly folders = new Set<THREE.Object3D>();
  private finished = false;

  constructor(private readonly how: How) {}

  /** `sort`: what it is where it doesn't say itself. `all`: what all of it is. */
  take(o: THREE.Object3D, sort: PieceSort, all?: PieceSort): void {
    o.updateWorldMatrix(true, true);
    this.walk(o, sort, all);
  }

  /** All there is of one sort, each called something else. */
  of(sort: PieceSort): THREE.Object3D[] {
    this.finish();
    return this.kept[sort];
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const taken = new Set<string>();
    const numbered = (name: string): string => {
      let it = name;
      for (let n = 2; taken.has(it); n++) it = `${name} ${n}`;
      taken.add(it);
      return it;
    };
    for (const [sort, list] of Object.entries(this.kept) as [PieceSort, THREE.Object3D[]][]) {
      this.kept[sort] = list.flatMap((o) => {
        if (!this.folders.has(o)) return [o];
        if (o.children.length !== 1) return o.children.length ? [o] : [];
        // Nobody needs a folder for one thing.
        const only = o.children[0]!;
        o.updateMatrix();
        only.applyMatrix4(o.matrix);
        if (only.name === NAMELESS) only.name = o.name;
        o.remove(only);
        return [only];
      });
      for (const o of this.kept[sort]) {
        o.name = numbered(o.name);
        if (!this.folders.has(o)) continue;
        for (const c of o.children) if (this.ours.has(c)) c.name = numbered(taken.has(c.name) ? `${c.name} (${o.name})` : c.name);
      }
    }
  }

  private place(o: THREE.Object3D, world: THREE.Matrix4): void {
    world.decompose(o.position, o.quaternion, o.scale);
  }

  private walk(o: THREE.Object3D, sort: PieceSort, all: PieceSort | undefined, folder?: Folder): void {
    // The hills behind the town are for looking at, where only a part of it is wanted.
    if (this.how.skip(o) || (this.how.near && o.userData.isBackdrop)) return;
    if (!folder && o.name && o.children.length && !/^world_/.test(o.name)) folder = { name: plainName(o.name), at: o.matrixWorld, by: new Map() };
    // A copy of a merged mesh still has its shapes.
    const source =
      o instanceof THREE.Mesh
        ? null
        : (sourceOf(o) ?? o.children.map((c) => (c instanceof THREE.InstancedMesh ? null : sourceOf(c))).find((s) => !!s) ?? null);
    const made = (c: THREE.Object3D) => c.userData.sharedShape || (!!source && sourceOf(c) === source);
    if (source) {
      const own = o.children.filter(made);
      // Where something else was put in its place they are there still, unseen.
      if (!own.length || own.some((c) => c.visible)) this.put(splitSource(source, this.split(o.matrixWorld, all)), [o.matrixWorld], folder);
      for (const c of o.children) if (!made(c)) this.walk(c, sort, all, folder);
      return;
    }
    if (coloured(o)) {
      const mesh = splitColours(o, o.name || 'Ground', this.split(o.matrixWorld, all));
      if (mesh) this.put([{ name: mesh.name, sort, mesh }], [o.matrixWorld], folder);
      return;
    }
    if (contains(o)) {
      const swarms = new Set<unknown>();
      for (const c of o.children) {
        const many = c instanceof THREE.InstancedMesh ? sourceOf(c) : null;
        if (!many) this.walk(c, sort, all, folder);
        else if (!swarms.has(many) && !this.how.skip(c)) {
          // The same thing many times over: one shape, wherever it stands.
          swarms.add(many);
          const it = c as THREE.InstancedMesh;
          const spots = Array.from({ length: it.count }, (_, i) => {
            const at = new THREE.Matrix4();
            it.getMatrixAt(i, at);
            return at.premultiply(it.matrixWorld);
          }).filter((at) => this.close(new THREE.Vector3().setFromMatrixPosition(at)));
          if (spots.length) this.put(splitSource(many, { ...this.split(it.matrixWorld, all), near: undefined }), spots, folder);
        }
      }
      return;
    }
    this.copy(o, all ?? sort, folder);
  }

  private close(at: THREE.Vector3): boolean {
    const { near } = this.how;
    return !near || Math.hypot(at.x - near.at.x, at.z - near.at.z) <= near.radius;
  }

  private split(world: THREE.Matrix4, all?: PieceSort): SplitOptions {
    const { near, materials, shapes } = this.how;
    const at = near?.at.clone().applyMatrix4(world.clone().invert());
    return { materials, shapes, ...(all ? { sort: all } : {}), ...(near && at ? { near: { at, radius: near.radius } } : {}) };
  }

  /** A thing with nothing merged in it goes along as it is. */
  private copy(o: THREE.Object3D, sort: PieceSort, folder?: Folder): void {
    const box = new THREE.Box3().setFromObject(o);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const { near } = this.how;
    if (near && Math.max(size.x, size.z) <= near.radius * 1.5 && !this.close(box.getCenter(new THREE.Vector3()))) return;
    const copy = o.clone(true);
    this.place(copy, o.matrixWorld);
    // Of something larger than that, only its near parts.
    if (near && copy.children.length && Math.max(size.x, size.z) > near.radius * 1.5)
      copy.remove(...copy.children.filter((_, i) => !this.close(box.setFromObject(o.children[i]!).getCenter(new THREE.Vector3()))));
    copy.traverse((c) => {
      if (!(c instanceof THREE.Mesh) || c.geometry.drawRange.count === Infinity) return;
      // What the camera doesn't see just now belongs to it too.
      const g = new THREE.BufferGeometry();
      for (const [key, value] of Object.entries(c.geometry.attributes)) g.setAttribute(key, value as THREE.BufferAttribute);
      g.setIndex(c.geometry.index);
      c.geometry.groups.forEach((q: { start: number; count: number; materialIndex?: number }) => g.addGroup(q.start, q.count, q.materialIndex));
      this.how.shapes.push(g);
      c.geometry = g;
    });
    this.how.bake(copy);
    copy.name = plainName((copy.name || 'part').replace(/^world_/, ''));
    let parts = 0;
    copy.traverse((c) => {
      if (c !== copy && !c.name) c.name = `${copy.name} part ${++parts}`;
    });
    this.keep(copy, sort, folder && this.in(folder, sort));
  }

  private keep(o: THREE.Object3D, sort: PieceSort, parent?: THREE.Group): void {
    this.ours.add(o);
    if (!parent) return void this.kept[sort].push(o);
    o.updateMatrix();
    o.applyMatrix4(parent.matrixWorld.clone().invert());
    parent.add(o);
  }

  /** The folder of this for things of this sort, put in at its first. */
  private in(folder: Folder, sort: PieceSort): THREE.Group {
    let g = folder.by.get(sort);
    if (!g) {
      folder.by.set(sort, (g = new THREE.Group()));
      g.name = folder.name;
      this.place(g, folder.at);
      g.updateMatrixWorld(true);
      this.ours.add(g);
      this.folders.add(g);
      this.kept[sort].push(g);
    }
    return g;
  }

  /** Puts pieces down wherever they stand. */
  private put(pieces: readonly Piece[], spots: readonly THREE.Matrix4[], folder?: Folder): void {
    for (const world of spots) {
      const own = new Map<unknown, Folder>();
      for (const p of pieces) {
        let to = spots.length > 1 ? undefined : folder;
        if (p.of && !to) {
          const { item, name } = p.of;
          // What stands in a house goes with the furniture, under the name of the house.
          const key = p.sort === 'furniture' ? name : item;
          to = own.get(key);
          if (!to)
            own.set(key, (to = { name: p.sort === 'furniture' ? `${name} furniture` : name, at: new THREE.Matrix4().makeTranslation(item.x, item.y, item.z).premultiply(world), by: new Map() })); // prettier-ignore
        }
        const mesh = spots.length > 1 ? p.mesh.clone() : p.mesh;
        mesh.updateMatrix();
        mesh.applyMatrix4(world);
        mesh.name = p.name;
        this.keep(mesh, p.sort, to && this.in(to, p.sort));
      }
    }
  }
}
