import * as THREE from 'three';
import { coverIn, type Tuft } from './ground-cover';
import type { OpenWorld } from './open-world';
import type { WorldMaterials } from './prop-mesh';
import { speck } from './plants';

import type { GroundCoverDensity } from '../perf-presets';

/** How far from the player there are blades to see, and how far they walk before more is laid out. */
const REACH = 26;
const STRIDE = 4;
const MOST = 5200;

type V3 = readonly [number, number, number];
function shape(tris: readonly (readonly [V3, number, number])[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flatMap(([p]) => [...p]), 3)); // prettier-ignore
  g.setAttribute('normal', new THREE.Float32BufferAttribute(tris.flatMap(() => [0, 1, 0]), 3)); // prettier-ignore
  g.setAttribute('color', new THREE.Float32BufferAttribute(tris.flatMap(([, k]) => [k, k, k]), 3)); // prettier-ignore
  g.setAttribute('give', new THREE.Float32BufferAttribute(tris.map(([, , give]) => give), 1)); // prettier-ignore
  return g;
}
/** Five blades a metre tall, lit like the ground so that a lawn stays one surface. */
const tuft = () =>
  shape(
    Array.from({ length: 5 }, (_, i) => {
      const a = i * 1.257 + speck(i, 1);
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const [r, lean, h, w] = [0.04 + speck(i, 2) * 0.12, 0.06 + speck(i, 3) * 0.16, 0.62 + speck(i, 4) * 0.38, 0.03];
      return [
        [[dx * r - dz * w, 0, dz * r + dx * w], 0.74, 0],
        [[dx * r + dz * w, 0, dz * r - dx * w], 0.74, 0],
        [[dx * (r + lean), h, dz * (r + lean)], 1.34, 0.05],
      ] as const;
    }).flat(),
  );
/** Leaves lying flat, a metre across all together. */
const fallen = () =>
  shape(
    Array.from({ length: 5 }, (_, i) => {
      const [a, q, t, l] = [i * 2.4, Math.sqrt((i + 0.4) / 5) * 0.6, speck(i, 7) * 6, 0.11 + speck(i, 8) * 0.05];
      const [x, z] = [Math.cos(a) * q, Math.sin(a) * q];
      const at = (f: number, s: number): V3 => [x + Math.cos(t) * l * f - Math.sin(t) * l * s, 0.012 + i * 0.004 + Math.abs(s) * 0.02, z + Math.sin(t) * l * f + Math.cos(t) * l * s]; // prettier-ignore
      const k = 0.85 + speck(i, 9) * 0.35;
      return [at(-1, 0), at(0.1, 0.55), at(1.2, 0), at(-1, 0), at(1.2, 0), at(0.1, -0.55)].map((p) => [p, k, 0] as const);
    }).flat(),
  );
/** Four little heads on short stalks. */
const speckle = () =>
  shape(
    Array.from({ length: 4 }, (_, i) => {
      const [a, q, h] = [i * 1.9, 0.12 + speck(i, 5) * 0.28, 0.75 + speck(i, 6) * 0.25];
      const [x, z] = [Math.cos(a) * q, Math.sin(a) * q];
      return [0, 1, 2, 3].flatMap((k) => {
        const [b, c] = [(k / 4) * Math.PI * 2, ((k + 1) / 4) * Math.PI * 2];
        return [
          [[x, h + 0.05, z], 0.86, 0.04],
          [[x + Math.cos(b) * 0.05, h, z + Math.sin(b) * 0.05], 1, 0.04],
          [[x + Math.cos(c) * 0.05, h, z + Math.sin(c) * 0.05], 1, 0.04],
        ] as const;
      });
    }).flat(),
  );
const SPECKS = ['#fbf9f0', '#f3cd36', '#d9a3c4', '#fbf9f0'];

/** The grass about the player, laid out again as they go. */
export class GroundCover3D {
  readonly group = new THREE.Group();
  private at: { x: number; z: number; open: OpenWorld; version: number } | null = null;
  private density: GroundCoverDensity = 'reduced';
  private meshes: Record<Tuft['kind'], THREE.InstancedMesh>;

  setDensity(mode: GroundCoverDensity): void {
    if (this.density === mode) return;
    this.density = mode;
    this.group.visible = mode !== 'off';
    this.at = null;
  }

  constructor(private readonly mats: WorldMaterials) {
    this.group.name = 'world_ground_cover';
    const make = (g: THREE.BufferGeometry, most: number) => {
      const mesh = new THREE.InstancedMesh(g, mats.leaf, most);
      mesh.count = 0;
      mesh.receiveShadow = true;
      // It is always round the player, and its bounds would have to be worked out every time.
      mesh.frustumCulled = false;
      mesh.setColorAt(0, new THREE.Color());
      mesh.userData.skipFlat2D = true;
      this.group.add(mesh);
      return mesh;
    };
    this.group.userData.skipFlat2D = true;
    this.meshes = { grass: make(tuft(), MOST), speckle: make(speckle(), 500), litter: make(fallen(), 1500) };
  }

  update(open: OpenWorld, x: number, z: number): void {
    if (this.density === 'off') return;
    const was = this.at;
    if (was && was.open === open && was.version === open.version && Math.hypot(was.x - x, was.z - z) < STRIDE) return;
    this.at = { x, z, open, version: open.version };
    const reach = this.density === 'full' ? REACH : 18;
    const reduced = this.density === 'reduced';
    const caps: Record<Tuft['kind'], number> = reduced ? { grass: 2400, speckle: 250, litter: 700 } : { grass: MOST, speckle: 500, litter: 1500 };
    const [m, q, p, s, up, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Color()]; // prettier-ignore
    for (const mesh of Object.values(this.meshes)) mesh.count = 0;
    coverIn(open, x - reach, x + reach, z - reach, z + reach, (t) => {
      if (reduced && (t.seed & 1) === 1) return;
      const away = Math.hypot(t.x - x, t.z - z);
      if (away > reach) return;
      const mesh = this.meshes[t.kind];
      if (mesh.count >= caps[t.kind]) return;
      // Shorter toward the edge, so that none of it pops up.
      const k = Math.min(1, (reach - away) / 7);
      q.setFromAxisAngle(up, speck(t.seed, 8) * 6.28);
      if (t.kind === 'litter') s.set(0.9, 1, 0.9).multiplyScalar(0.3 + k * 0.7);
      else s.set(0.8, t.h * k * 1.25, 0.8);
      mesh.setMatrixAt(mesh.count, m.compose(p.set(t.x, t.y, t.z), q, s));
      c.set(this.mats.hue(t.kind === 'speckle' ? SPECKS[t.seed % SPECKS.length]! : t.c)).multiplyScalar(0.94 + speck(t.seed, 9) * 0.14);
      mesh.setColorAt(mesh.count, c);
      mesh.count++;
    });
    for (const mesh of Object.values(this.meshes)) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}
