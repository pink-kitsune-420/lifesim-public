import { CHUNK_METRES, worldMapChunkDb } from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import * as THREE from 'three';
import { hashText } from './prop-parts';

// Mountains seen from far off. They stand where the real ranges are, so walking toward one brings you to it.

/** How far off, in tiles, a range can be made out. */
const SIGHT = 7;
interface Summit {
  /** Direction, as `atan2(x, z)`. */
  way: number;
  half: number;
  /** Height over distance. */
  up: number;
}

const around = new WeakMap<World, { key: string; summits: Summit[] }>();
function summitsFrom(world: World, x: number, z: number): Summit[] {
  // Close enough for something this far away, and only worked out now and then.
  const step = CHUNK_METRES / 4;
  const [gx, gz] = [Math.round(x / step), Math.round(z / step)];
  const key = `${gx}:${gz}:${worldMapChunkDb.syncWorld(world).worldId}`;
  const had = around.get(world);
  if (had?.key === key) return had.summits;
  const [ex, ez] = [gx * step, gz * step];
  const [cx, cy] = [Math.floor(ex / CHUNK_METRES), Math.floor(ez / CHUNK_METRES)];
  const summits: Summit[] = [];
  for (let ty = cy - SIGHT; ty <= cy + SIGHT; ty++)
    for (let tx = cx - SIGHT; tx <= cx + SIGHT; tx++) {
      if (!worldMapChunkDb.mountainsAt(world, tx, ty)) continue;
      for (let i = 0; i < 3; i++) {
        const h = hashText(`summit|${tx}|${ty}|${i}`);
        const [px, pz] = [(tx + 0.15 + ((h % 100) / 100) * 0.7) * CHUNK_METRES, (ty + 0.15 + (((h >>> 8) % 100) / 100) * 0.7) * CHUNK_METRES];
        const far = Math.hypot(px - ex, pz - ez);
        // Nearer than this it is standing there for real.
        const clear = Math.min(1, Math.max(0, (far - 130) / 130)) * Math.min(1, (SIGHT + 0.3 - far / CHUNK_METRES) / 1.5);
        if (clear <= 0) continue;
        const tall = 62 + ((h >>> 16) % 60);
        summits.push({ way: Math.atan2(px - ex, pz - ez), half: Math.atan((tall * 1.5) / far), up: (tall / (far + 90)) * clear });
      }
    }
  around.set(world, { key, summits });
  return summits;
}

/** Up and down between 0 and 1 in straight lines. */
const zigzag = (t: number) => Math.abs((((t % 1) + 1) % 1) * 2 - 1);

/** How high the mountains reach in a direction, as height over distance; 0 where there are none. */
export function skylineAt(world: World, x: number, z: number): (way: number) => number {
  const summits = summitsFrom(world, x, z);
  if (!summits.length) return () => 0;
  return (way) => {
    let best = 0;
    for (const s of summits) {
      // Asked for every few pixels of every picture, so no trigonometry here.
      const apart = way - s.way;
      const off = Math.abs(apart - Math.PI * 2 * Math.round(apart / (Math.PI * 2))) / s.half;
      if (off < 1) best = Math.max(best, s.up * (1 - off) ** 0.9);
    }
    // Broken up, so no slope runs straight.
    const rough = 0.5 * zigzag(way * 7.3) + 0.3 * zigzag(way * 18.1 + 0.3) + 0.2 * zigzag(way * 41.7 + 0.6);
    return best * (0.76 + 0.3 * rough);
  };
}

/** The snow begins this far up the tallest of them. */
export const SNOW_FROM = 0.125;

export interface FogMood {
  tintHex: string;
  tintStrength: number;
  nearFactor: number;
  farFactor: number;
}

/** Atmospheric fog mood across sunrise/sunset, night, and rain/fog weather (zero extra passes). */
export function atmosphereFogMood(daylight01: number, minute: number, weatherId?: string): FogMood {
  const m = ((minute % 1440) + 1440) % 1440;
  const duskBand = Math.max(0, 1 - Math.min(Math.abs(m - 345), Math.abs(m - 1155)) / 95);
  if (weatherId === 'fog' || weatherId === 'rain' || weatherId === 'storm') {
    return {
      tintHex: daylight01 > 0.35 ? '#98a6b5' : '#263042',
      tintStrength: weatherId === 'fog' ? 0.55 : 0.35,
      nearFactor: weatherId === 'fog' ? 0.5 : 0.72,
      farFactor: weatherId === 'fog' ? 0.58 : 0.78,
    };
  }
  if (duskBand > 0.05) {
    return { tintHex: '#f09a64', tintStrength: duskBand * 0.38, nearFactor: 0.9, farFactor: 0.95 };
  }
  if (daylight01 < 0.25) {
    return { tintHex: '#1b2640', tintStrength: 0.32, nearFactor: 0.82, farFactor: 0.9 };
  }
  return { tintHex: '#cfe0f5', tintStrength: 0.06, nearFactor: 1, farFactor: 1 };
}

/** Past any land that is drawn, and still in sight of the camera. */
const BEHIND_M = 400;

/** The far mountains for the 3D views: a ring round the camera, further off than anything built. */
export class FarMountains {
  readonly group = new THREE.Group();
  private readonly rock = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide });
  private readonly snow = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide });
  /** From high up their feet show: they are lost in the haze there, as the land before them is. */
  private readonly haze = new THREE.MeshBasicMaterial({
    fog: false,
    side: THREE.DoubleSide,
    vertexColors: true,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
  });
  private built: Summit[] | null = null;

  constructor(private readonly radius = 136) {
    this.group.name = 'far_mountains';
    this.group.userData.skipFlat2D = true;
  }

  /**
   * `behind`: the way a view without perspective looks. Nothing gets smaller with distance there, so land goes on past where
   * the ring stands: it moves back behind all of it, which doesn't change where it is in the picture.
   */
  update(world: World, x: number, y: number, z: number, sky: THREE.Color, behind?: THREE.Vector3): void {
    this.group.position.set(x, y, z);
    if (behind) this.group.position.addScaledVector(behind, BEHIND_M);
    this.rock.color.copy(sky).lerp(new THREE.Color('#5d7488').multiplyScalar(0.35 + 0.65 * Math.max(sky.r, sky.g, sky.b)), 0.5);
    this.snow.color.copy(sky).lerp(new THREE.Color('#ffffff'), 0.45 * Math.max(sky.r, sky.g, sky.b));
    this.haze.color.copy(sky);
    const summits = summitsFrom(world, x, z);
    if (summits === this.built) return;
    this.built = summits;
    this.clear();
    const at = skylineAt(world, x, z);
    const n = 540;
    const [rock, snow]: [number[], number[]] = [[], []];
    const point = (i: number, up: number): [number, number, number] => {
      const a = (i / n) * Math.PI * 2;
      return [Math.sin(a) * this.radius, up * this.radius, Math.cos(a) * this.radius];
    };
    const tops = Array.from({ length: n + 1 }, (_, i) => at(((i % n) / n) * Math.PI * 2));
    const wall = (to: number[], i: number, low: [number, number], high: [number, number]) => {
      const [a, b, c, d] = [point(i, low[0]), point(i + 1, low[1]), point(i + 1, high[1]), point(i, high[0])];
      to.push(...a, ...b, ...c, ...a, ...c, ...d);
    };
    for (let i = 0; i < n; i++) {
      const [a, b] = [tops[i]!, tops[i + 1]!];
      if (a <= 0 && b <= 0) continue;
      wall(rock, i, [-0.12, -0.12], [a, b]);
      const line = (k: number) => SNOW_FROM + 0.018 * Math.sin(k * 1.9) + 0.012 * Math.sin(k * 4.3);
      const [la, lb] = [line(i), line(i + 1)];
      if (a > la || b > lb) wall(snow, i, [Math.min(a, la), Math.min(b, lb)], [a, b]);
    }
    for (const [pos, mat, order] of [
      [rock, this.rock, -2],
      [snow, this.snow, -1],
    ] as const) {
      if (!pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const mesh = new THREE.Mesh(g, mat);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      if (order === -1) mesh.scale.setScalar(0.998);
      mesh.userData.skipFlat2D = true;
      this.group.add(mesh);
    }
    if (rock.length) this.group.add(this.veil());
  }

  private veil(): THREE.Mesh {
    const n = 72;
    const [pos, col]: [number[], number[]] = [[], []];
    const r = this.radius * 0.99;
    for (let i = 0; i <= n; i++)
      for (const [up, alpha] of [[0.055, 0], [0, 1], [-0.2, 1]] as const) {
        const a = (i / n) * Math.PI * 2;
        pos.push(Math.sin(a) * r, up * r, Math.cos(a) * r);
        col.push(1, 1, 1, alpha);
      } // prettier-ignore
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(Array.from({ length: n * 2 }, (_, k) => Math.floor(k / 2) * 3 + (k % 2)).flatMap((k) => [k, k + 3, k + 1, k + 1, k + 3, k + 4]));
    const mesh = new THREE.Mesh(g, this.haze);
    mesh.renderOrder = -1;
    mesh.frustumCulled = false;
    mesh.userData.skipFlat2D = true;
    return mesh;
  }

  private clear(): void {
    for (const m of [...this.group.children]) {
      (m as THREE.Mesh).geometry.dispose();
      this.group.remove(m);
    }
  }

  dispose(): void {
    this.clear();
    this.rock.dispose();
    this.snow.dispose();
    this.haze.dispose();
  }
}
