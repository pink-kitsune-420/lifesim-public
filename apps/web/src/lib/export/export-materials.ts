import * as THREE from 'three';
import type { WallFinish } from '../world/prop-parts';
import { finishFrom } from '../world/finish-3d';
import { TileBox, feelOf, tileSize } from './surface-tiles';

// Materials that any program understands, for what the game draws with shaders of its own: one for each surface in each
// colour, with a name that says what it is, and the pictures of `surface-tiles` on it.

const WORDS: Partial<Record<WallFinish, string>> = {
  ashlar: 'Cut stone',
  rubble: 'Rough stone',
  tiles: 'Roof tiles',
  setts: 'Cobbles',
  flags: 'Paving',
  seamed: 'Sheet metal',
  grain: 'Wood',
  weave: 'Cloth',
  glaze: 'Glazed',
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Pictures are written by way of a canvas, and only a browser has one. */
export const canWritePictures = (): boolean => typeof document !== 'undefined';

/** How much lighter than its plain colour a leaf can be. */
const LEAF_GAIN = 1.5;

export class ExportMaterials {
  private readonly made = new Map<string, THREE.MeshStandardMaterial>();
  private readonly tiles = new TileBox();
  private shades: THREE.DataTexture | null = null;

  /** Without `textures` everything keeps its plain colour. */
  constructor(readonly textures = true) {}

  private make(key: string, set: () => THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    let m = this.made.get(key);
    if (!m) {
      const how = set();
      // The red, green and blue of a material go up to one.
      const c = how.color as THREE.Color;
      c.setRGB(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));
      this.made.set(key, (m = new THREE.MeshStandardMaterial({ name: key, ...how })));
    }
    return m;
  }

  solid(finish: WallFinish | null, color: THREE.Color): THREE.MeshStandardMaterial {
    const word = finish ? (WORDS[finish] ?? capital(finish)) : 'Plain';
    return this.make(`${word} #${color.getHexString()}`, () => this.surface(finish, color));
  }

  /** What makes a material look like this surface. */
  surface(
    finish: WallFinish | null,
    color: THREE.Color,
  ): { color: THREE.Color; roughness: number; metalness: number; map?: THREE.Texture; normalMap?: THREE.Texture; normalScale?: THREE.Vector2 } {
    const tile = this.textures ? this.tiles.of(finish, color) : null;
    return {
      color: color.clone().multiplyScalar(tile?.gain ?? 1),
      ...feelOf(finish),
      // Written the way the file wants it. Here a picture's rows run down, so that its relief would show upside down.
      ...(tile ? { map: tile.map, ...(tile.normalMap ? { normalMap: tile.normalMap, normalScale: new THREE.Vector2(1, -1) } : {}) } : {}),
    };
  }

  glow(color: THREE.Color): THREE.MeshStandardMaterial {
    return this.make(`Glow #${color.getHexString()}`, () => ({ color: color.clone(), emissive: color.clone(), roughness: 0.6 }));
  }

  glass(color: THREE.Color, opacity: number): THREE.MeshStandardMaterial {
    const o = Math.round(Math.min(1, Math.max(0.05, opacity)) * 20) / 20;
    return this.make(`Glass ${Math.round(o * 100)} #${color.getHexString()}`, () => ({
      color: color.clone(),
      roughness: 0.05,
      transparent: true,
      opacity: o,
    }));
  }

  window(color: THREE.Color): THREE.MeshStandardMaterial {
    return this.make(`Window #${color.getHexString()}`, () => ({ color: color.clone(), roughness: 0.08 }));
  }

  /** Leaves and grass: one colour, lighter and darker by where on the picture a corner is, see `leafUv`. */
  leaf(color: THREE.Color): THREE.MeshStandardMaterial {
    return this.make(`Leaves #${color.getHexString()}`, () => ({
      color: color.clone().multiplyScalar(this.textures ? LEAF_GAIN : 1),
      roughness: 0.9,
      side: THREE.DoubleSide,
      ...(this.textures ? { map: this.leafShades() } : {}),
    }));
  }

  private leafShades(): THREE.DataTexture {
    if (this.shades) return this.shades;
    const size = 64;
    const data = new Uint8Array(size * 4 * 4);
    for (let i = 0; i < size * 4; i++) {
      const c = new THREE.Color().setScalar((i % size) / (size - 1));
      const v = Math.round(c.convertLinearToSRGB().r * 255);
      data.set([v, v, v, 255], i * 4);
    }
    const map = new THREE.DataTexture(data, size, 4, THREE.RGBAFormat);
    map.name = 'LifeSim leaf shades';
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return (this.shades = map);
  }

  dispose(): void {
    for (const m of this.made.values()) m.dispose();
    this.made.clear();
    this.tiles.dispose();
    this.shades?.dispose();
    this.shades = null;
  }
}

/** Where on the picture of leaf shades this much of the plain colour is. */
export const leafUv = (tone: number): [number, number] => [(0.5 + Math.min(1, Math.max(0, tone / LEAF_GAIN)) * 63) / 64, 0.5];

/**
 * Where three corners lie on the tile of their surface, as in the game: measured in metres along a wall and up it, down the
 * slope of a roof, and from above on the ground. `axis` is the middle of something round that stands upright.
 */
export function surfaceUvs(
  p: ArrayLike<number>,
  n: readonly [number, number, number],
  finish: number | WallFinish,
  axis?: { x: number; z: number; r: number },
): [number, number, number, number, number, number] {
  const { finish: f, runs } = typeof finish === 'number' ? finishFrom(finish) : { finish, runs: 'along' as const };
  const size = tileSize(f) ?? { w: 1, h: 1 };
  const steep = Math.sqrt(Math.max(0, 1 - n[1] * n[1]));
  const out: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
  let first = 0;
  for (let i = 0; i < 3; i++) {
    const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    let [u, v] = steep > 0.2 ? [(x * n[2] - z * n[0]) / steep, y / steep] : [x, z];
    if (axis && steep > 0.7) {
      // Unrolled, so that it runs on round the corner.
      let turn = Math.atan2(x - axis.x, z - axis.z);
      if (i && turn - first > Math.PI) turn -= Math.PI * 2;
      else if (i && first - turn > Math.PI) turn += Math.PI * 2;
      if (!i) first = turn;
      [u, v] = [turn * axis.r, y];
    }
    if (runs === 'up' || (runs === 'deep' && steep < 0.2)) [u, v] = [v, u];
    out[i * 2] = u / size.w;
    // The top row of a picture comes first.
    out[i * 2 + 1] = -v / size.h;
  }
  // A whole number of tiles further on is the same spot, and small numbers stay exact. In large steps, so that the two halves
  // of a wall stay together.
  const [du, dv] = [Math.round(out[0] / 64) * 64, Math.round(out[1] / 64) * 64];
  for (let i = 0; i < 3; i++) {
    out[i * 2] = out[i * 2]! - du;
    out[i * 2 + 1] = out[i * 2 + 1]! - dv;
  }
  return out;
}

/** Lays the surface over a finished shape (without an index), measured in metres. */
export function laySurface(g: THREE.BufferGeometry, finish: number | WallFinish, axis?: { x: number; z: number; r: number }): void {
  const [pos, nor] = [g.getAttribute('position').array, g.getAttribute('normal').array];
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length; i += 9) {
    const m: [number, number, number] = [0, 1, 2].map((k) => nor[i + k]! + nor[i + 3 + k]! + nor[i + 6 + k]!) as [number, number, number];
    const len = Math.hypot(...m) || 1;
    uv.set(surfaceUvs(pos.slice(i, i + 9), [m[0] / len, m[1] / len, m[2] / len], finish, axis), (i / 3) * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
