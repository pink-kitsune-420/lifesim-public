import type { Game } from '@lifesim/engine';
import * as THREE from 'three';
import { fieldLook, tuftAt, tuftFrom, TUFT, type FieldLook } from './growing';
import type { OpenWorld, OutdoorField } from './open-world';
import { Stretches } from './in-view';
import { disposeParts, type WorldMaterials } from './prop-mesh';

const RANGE_M = 90;

/** Standing corn, stubble or bare furrows in 3D. A field is rebuilt when a day changes how it looks. */
export class Fields3D {
  readonly group = new THREE.Group();
  private readonly built = new Map<string, { look: string; mesh: THREE.Group }>();
  private mats: WorldMaterials | null = null;

  constructor() {
    this.group.name = 'world_fields';
  }

  /** Returns whether anything changed. One field a frame, so that walking stays smooth. */
  update(game: Game, open: OpenWorld | null, x: number, z: number, mats: WorldMaterials): boolean {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    const near = !open
      ? []
      : open
          .near(x, z, RANGE_M)
          .flatMap((c) => c.fields)
          .filter((f) => Math.abs(f.x - x) < RANGE_M + f.w / 2 && Math.abs(f.z - z) < RANGE_M + f.d / 2);
    const keep = new Set(near.map((f) => f.id));
    let changed = false;
    for (const [id, b] of this.built)
      if (!keep.has(id)) {
        this.drop(id, b.mesh);
        changed = true;
      }
    for (const f of near) {
      const look = fieldLook(game, f);
      const was = this.built.get(f.id);
      if (!look || was?.look === look.key) continue;
      if (was) this.drop(f.id, was.mesh);
      const mesh = rowsMesh(f, look, open!, mats);
      this.group.add(mesh);
      this.built.set(f.id, { look: look.key, mesh });
      return true;
    }
    return changed;
  }

  private drop(id: string, mesh: THREE.Group): void {
    this.group.remove(mesh);
    disposeParts(mesh);
    this.built.delete(id);
  }

  clear(): void {
    for (const [id, b] of [...this.built]) this.drop(id, b.mesh);
  }
}

/** Every row is a low ridge of earth or stalks, with blades standing on it: dark at the foot, light at the ears. */
function rowsMesh(f: OutdoorField, look: FieldLook, open: OpenWorld, mats: WorldMaterials): THREE.Group {
  const rows = Math.floor(f.d / look.step);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const [foot, ear] = [new THREE.Color(mats.hue(look.side)).multiplyScalar(0.82), new THREE.Color(mats.hue(look.top))];
  const c = new THREE.Color();
  const point = (x: number, y: number, z: number, nx: number, ny: number, nz: number, p: THREE.Color) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    col.push(p.r, p.g, p.b);
  };
  // The land bends slowly: its height is asked every two metres and drawn straight between.
  const n = Math.ceil(f.w / 2);
  const half = look.wide / 2;
  const mass = look.bare ? 1 : 0.5;
  // Row after row, to draw only those in the picture.
  const spans = new Stretches();
  const rowDone = (z: number, land: readonly number[]) => {
    const [w, d] = [f.w / 2 + look.tall, look.step + look.tall];
    spans.add(
      idx.length,
      new THREE.Box3(
        new THREE.Vector3(f.x - w, Math.min(...land) - 0.1, z - d),
        new THREE.Vector3(f.x + w, Math.max(...land) + look.tall * 1.4 + 0.1, z + d),
      ),
    );
  };
  for (let r = 0; r < rows; r++) {
    const z = f.z + (r + 0.5 - rows / 2) * look.step;
    const land = Array.from({ length: n + 1 }, (_, i) => open.groundAt(f.x + (i / n - 0.5) * f.w, z));
    const first = pos.length / 3;
    c.copy(foot).lerp(ear, look.bare ? 0.9 : 0.35);
    for (let i = 0; i <= n; i++) {
      const x = f.x + (i / n - 0.5) * f.w;
      const [y, h] = [land[i]!, look.tall * mass];
      point(x, y - 0.02, z + half, 0, 0.5, 0.86, foot);
      point(x, y + h, z + half * 0.6, 0, 0.9, 0.4, c);
      point(x, y + h, z - half * 0.6, 0, 0.9, -0.4, c);
      point(x, y - 0.02, z - half, 0, 0.5, -0.86, foot);
      const a = first + i * 4;
      if (i < n) for (const q of [0, 1, 2]) idx.push(a + q, a + 4 + q, a + 5 + q, a + q, a + 5 + q, a + 1 + q);
    }
    const last = first + n * 4;
    idx.push(first, first + 2, first + 1, first, first + 3, first + 2, last, last + 1, last + 2, last, last + 2, last + 3);
    if (look.bare) {
      rowDone(z, land);
      continue;
    }
    const blades = Math.floor(f.w / TUFT);
    for (let i = 0; i < blades; i++) {
      const k = tuftAt(r, i);
      const t = Math.max(0, Math.min(1, (i + tuftFrom(r) + (k - 0.85) * 2) / blades));
      const x = f.x + (t - 0.5) * f.w;
      const at = Math.min(n - 1, Math.max(0, Math.floor(t * n)));
      const y = land[at]! + (land[at + 1]! - land[at]!) * (t * n - at);
      const across = z + (((i * 7) % 5) / 5 - 0.4) * look.wide;
      const wide = 0.05 + 0.05 * Math.min(1, look.tall);
      const lean = (k - 0.9) * 0.5 * look.tall;
      c.copy(ear).multiplyScalar(0.84 + (k - 0.7) * 0.5);
      const b = pos.length / 3;
      point(x - wide, y, across + wide * 0.6, -0.5, 0.6, 0.6, foot);
      point(x + wide, y, across + wide * 0.6, 0.5, 0.6, 0.6, foot);
      point(x, y, across - wide, 0, 0.6, -0.8, foot);
      point(x + lean, y + look.tall * k, across + lean * 0.4, 0, 0.9, 0.3, c);
      idx.push(b, b + 1, b + 3, b + 1, b + 2, b + 3, b + 2, b, b + 3);
    }
    rowDone(z, land);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  // It has no walls. It stands where it was written, so that is the world to it as well.
  const mesh = new THREE.Mesh(g, mats.solidLocal);
  spans.watch(mesh);
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  group.traverse((o) => (o.userData.skipFlat2D = true));
  return group;
}
