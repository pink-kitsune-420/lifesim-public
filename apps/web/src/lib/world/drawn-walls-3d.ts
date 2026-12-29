// What people have drawn, on the walls of the street.
import * as THREE from 'three';
import { paintDrawing, patchesUnder, SIDES, type ShownDrawing } from './drawn-walls';
import type { OutdoorObject } from './open-world';
import type { PropPart } from './prop-parts';

/** Pixels to a metre of wall. */
const PX = 256;
/** Clear of the wall by this much, on top of what the card is told. */
const OFF = 0.004;

interface Hung {
  d: ShownDrawing;
  o: OutdoorObject;
  on: readonly PropPart[];
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
}

export class DrawnWalls {
  readonly group = new THREE.Group();
  private readonly hung = new Map<number, Hung>();
  private light = 1;

  constructor() {
    this.group.name = 'drawn_walls';
  }

  /** Brings the walls up to date. `houseAt` finds the house and the parts of it that are drawn now, or null while it is not there or cut open. */
  update(list: readonly ShownDrawing[], houseAt: (d: ShownDrawing) => { o: OutdoorObject; parts: readonly PropPart[]; shown: boolean } | null): void {
    if (!list.length && !this.hung.size) return;
    const seen = new Set<number>();
    for (const d of list) {
      const at = houseAt(d);
      if (!at) continue;
      seen.add(d.n);
      let h = this.hung.get(d.n);
      if (!h) {
        const made = this.hang(d, at.o);
        if (!made) continue;
        this.hung.set(d.n, (h = made));
      }
      const moved = h.d.x !== d.x || h.d.z !== d.z || h.d.face !== d.face || h.d.w !== d.w;
      if (h.d.strokes !== d.strokes || h.d.look !== d.look) this.paint(h, d);
      if (h.on !== at.parts || h.o !== at.o || moved) this.lay(h, d, at.o, at.parts);
      h.d = d;
      h.mesh.visible = at.shown;
    }
    for (const [n, h] of this.hung) if (!seen.has(n)) this.drop(n, h);
  }

  setLight(k: number): void {
    this.light = k;
    for (const h of this.hung.values()) this.tint(h);
  }
  private tint(h: Hung): void {
    h.mesh.material.color.setScalar(h.d.look === 'light' ? 1 : this.light);
  }

  private hang(d: ShownDrawing, o: OutdoorObject): Hung | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(d.w * PX);
    canvas.height = Math.round(d.h * PX);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); // prettier-ignore
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    mesh.userData.skipFlat2D = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    const h: Hung = { d, o, on: [], mesh, canvas };
    this.paint(h, d);
    return h;
  }
  private paint(h: Hung, d: ShownDrawing): void {
    const c = h.canvas.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, h.canvas.width, h.canvas.height);
    paintDrawing(c, h.canvas.width, h.canvas.height, d);
    h.mesh.material.map!.needsUpdate = true;
    h.d = d;
    this.tint(h);
  }
  private lay(h: Hung, d: ShownDrawing, o: OutdoorObject, parts: readonly PropPart[]): void {
    const { right, out } = SIDES[d.face];
    const [pos, uv, index]: [number[], number[], number[]] = [[], [], []];
    for (const p of patchesUnder(o, parts, d)) {
      const first = pos.length / 3;
      for (const [u, v] of [[p.u0, p.v0], [p.u1, p.v0], [p.u1, p.v1], [p.u0, p.v1]] as const) {
        const [s, off] = [(u - 0.5) * d.w, p.out + OFF];
        pos.push(d.x + right[0] * s + out[0] * off, o.y + d.y + v * d.h, d.z + right[1] * s + out[1] * off);
        uv.push(u, v);
      } // prettier-ignore
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    h.mesh.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    h.mesh.geometry = geo;
    [h.on, h.o] = [parts, o];
  }
  private drop(n: number, h: Hung): void {
    this.group.remove(h.mesh);
    h.mesh.geometry.dispose();
    h.mesh.material.map?.dispose();
    h.mesh.material.dispose();
    this.hung.delete(n);
  }
  get count(): number {
    return this.hung.size;
  }
  dispose(): void {
    for (const [n, h] of [...this.hung]) this.drop(n, h);
  }
}
