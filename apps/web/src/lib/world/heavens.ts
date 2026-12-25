import * as THREE from 'three';
import type { Sky } from '../sky';
import { seededRandom, shade } from './prop-parts';

// Stars, moons and planets: the same ones in every view, always in the same direction.

type Globe = NonNullable<Sky['globes']>[number];
export type HeavenlySky = Pick<Sky, 'top' | 'horizon' | 'stars' | 'globes'>;

interface Star {
  /** Direction and height, in radians; `up` below 0 only shows where there is no ground. */
  way: number;
  up: number;
  size: number;
  c: string;
}
let field: Star[] | null = null;
function starField(): Star[] {
  if (field) return field;
  const rnd = seededRandom(4711);
  return (field = Array.from({ length: 900 }, () => {
    const bright = rnd() ** 5;
    return {
      way: rnd() * Math.PI * 2,
      up: Math.asin(rnd() * 2 - 1),
      size: 0.6 + bright * 1.7,
      c: ['#ffffff', '#dfe9ff', '#fff0d8', '#cfe0ff'][Math.floor(rnd() * 4)]!,
    };
  }));
}

/** A planet or a moon: banded, lit from one side, with its ring if it has one. */
export function paintGlobe(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, globe: Pick<Globe, 'color' | 'ring'>): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.32);
  const ring = (front: boolean) => {
    if (!globe.ring) return;
    ctx.strokeStyle = globe.ring;
    for (const [k, w] of [
      [1.5, 0.16],
      [1.78, 0.09],
    ] as const) {
      ctx.lineWidth = r * w;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * k, r * k * 0.26, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      ctx.stroke();
    }
  };
  ring(false);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = globe.color;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  for (const [at, tall, by] of [
    [-0.72, 0.2, 0.18],
    [-0.36, 0.13, -0.12],
    [-0.12, 0.2, 0.1],
    [0.2, 0.16, -0.1],
    [0.5, 0.24, 0.14],
  ] as const) {
    ctx.fillStyle = shade(globe.color, by);
    ctx.beginPath();
    ctx.ellipse(0, r * (at + 0.1), r * 1.05, (r * tall) / 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Night on the far side.
  const dark = ctx.createLinearGradient(-r, -r * 0.4, r, r * 0.5);
  dark.addColorStop(0.42, 'rgba(8, 10, 26, 0)');
  dark.addColorStop(0.92, 'rgba(8, 10, 26, 0.82)');
  ctx.fillStyle = dark;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  ring(true);
  ctx.restore();
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The heavens behind a picture. `way` is the direction it looks in. With a `horizon` they hang above it; without one
 * the picture looks down past an edge, and what is below shows instead, sliding slowly as `drift` changes.
 */
export function paintHeavens(
  ctx: CanvasRenderingContext2D,
  sky: HeavenlySky,
  width: number,
  height: number,
  view: { way: number; horizon: number } | { drift: { x: number; y: number } },
): void {
  const clear = sky.stars ?? 0;
  const down = 'drift' in view;
  if (clear > 0.02) {
    ctx.save();
    ctx.globalAlpha = clear;
    const reach = Math.max(width, height) * 0.8;
    for (const s of starField()) {
      let x: number;
      let y: number;
      if (down) {
        const over = (v: number, by: number) => ((v % by) + by) % by;
        x = over((s.way / (Math.PI * 2)) * width * 1.02 - view.drift.x * (0.3 + s.size * 0.2), width);
        y = over((s.up / Math.PI + 0.5) * height * 1.02 - view.drift.y * (0.3 + s.size * 0.2), height);
      } else {
        const off = wrap(view.way - s.way);
        if (Math.abs(off) > 1.1 || s.up < 0) continue;
        [x, y] = [width / 2 + Math.tan(off) * reach, view.horizon - Math.tan(Math.min(1.3, s.up)) * reach * 0.8];
        if (y < -4) continue;
      }
      ctx.fillStyle = s.c;
      ctx.fillRect(x - s.size / 2, y - s.size / 2, s.size, s.size);
    }
    ctx.restore();
  }
  (sky.globes ?? []).forEach((g, i) => {
    const r = g.size * Math.max(width, height) * 0.5;
    if (down) {
      // Only what is near enough to fill a good part of the view can be seen below.
      if (i === 0) paintGlobe(ctx, width * 0.8 - view.drift.x * 1.6, height * 0.24 - view.drift.y * 1.6, r * 1.5, g);
      return;
    }
    const off = wrap(view.way - g.way);
    if (Math.abs(off) > 1.2) return;
    ctx.save();
    // By day they are pale, like our own moon.
    ctx.globalAlpha = 0.35 + 0.65 * clear;
    paintGlobe(ctx, width / 2 + Math.tan(off) * width * 0.8, view.horizon - Math.tan(g.up) * width * 0.6, r, g);
    ctx.restore();
  });
}

/** What a window in the back wall shows. The wall looks the way the streets call ahead; `aside` is how far along it the window is. */
export function paintWindowSky(
  ctx: CanvasRenderingContext2D,
  sky: HeavenlySky,
  pane: { x: number; y: number; w: number; h: number; aside?: number },
): void {
  const { x, y, w, h, aside = 0 } = pane;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, sky.top);
  g.addColorStop(1, sky.horizon);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // What is far off is in the same place in every window.
  ctx.translate(x - w * 0.3, 0);
  paintHeavens(ctx, sky, w * 1.6, h * 2.4, { way: Math.PI + aside * 0.02, horizon: y + h * 1.15 });
  ctx.restore();
}

/** Drawn before anything else and written over by all of it, however near or far either of them is. */
const BEHIND = { transparent: false, blending: THREE.CustomBlending, depthTest: false, depthWrite: false } as const;

/** The same for the 3D views: a shell round the camera, behind everything built. */
export class Heavens {
  readonly group = new THREE.Group();
  private readonly dots: THREE.Points;
  private globes: readonly Globe[] | null = null;
  private readonly discs: THREE.Sprite[] = [];
  private readonly radius = 130;

  constructor() {
    this.group.name = 'heavens';
    this.group.userData.skipFlat2D = true;
    const [at, tint]: [number[], number[]] = [[], []];
    const c = new THREE.Color();
    for (const s of starField()) {
      const flat = Math.cos(s.up) * this.radius;
      at.push(Math.sin(s.way) * flat, Math.sin(s.up) * this.radius, Math.cos(s.way) * flat);
      c.set(s.c).multiplyScalar(Math.min(1, 0.42 + s.size * 0.3));
      tint.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    this.dots = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size: 2,
        sizeAttenuation: false,
        vertexColors: true,
        ...BEHIND,
        fog: false,
        toneMapped: false,
      }),
    );
    this.dots.frustumCulled = false;
    this.dots.renderOrder = -6;
    this.dots.userData.skipFlat2D = true;
    this.group.add(this.dots);
  }

  /** `from`: a camera without perspective, which would see a hand's breadth of the sky. It gets all of it, drawn small. */
  update(sky: HeavenlySky, at: { x: number; y: number; z: number }, from?: THREE.OrthographicCamera | null): void {
    if (from) {
      const reach = (Math.hypot(from.right - from.left, from.top - from.bottom) / 2 / from.zoom) * 1.15;
      this.group.scale.setScalar(reach / this.radius);
      from
        .getWorldDirection(this.group.position)
        .multiplyScalar(from.far / 2)
        .add(from.position);
    } else {
      this.group.scale.setScalar(1);
      this.group.position.set(at.x, at.y, at.z);
    }
    const clear = sky.stars ?? 0;
    this.dots.visible = clear > 0.02;
    (this.dots.material as THREE.PointsMaterial).opacity = clear;
    const globes = sky.globes ?? [];
    if (JSON.stringify(globes) !== JSON.stringify(this.globes ?? [])) {
      this.dropDiscs();
      this.globes = globes;
      for (const g of globes) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 512;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        paintGlobe(ctx, 256, 256, 130, g);
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map, ...BEHIND, fog: false, toneMapped: false }));
        const flat = Math.cos(g.up) * this.radius;
        disc.position.set(Math.sin(g.way) * flat, Math.sin(g.up) * this.radius, Math.cos(g.way) * flat);
        disc.scale.setScalar(g.size * this.radius * 2);
        disc.renderOrder = -5;
        disc.userData.skipFlat2D = true;
        this.discs.push(disc);
        this.group.add(disc);
      }
    }
    for (const d of this.discs) d.material.opacity = 0.4 + 0.6 * clear;
  }

  private dropDiscs(): void {
    for (const d of this.discs.splice(0)) {
      this.group.remove(d);
      d.material.map?.dispose();
      d.material.dispose();
    }
  }

  dispose(): void {
    this.dropDiscs();
    this.dots.geometry.dispose();
    (this.dots.material as THREE.Material).dispose();
  }
}
