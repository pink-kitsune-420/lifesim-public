import * as THREE from 'three';
import type { Sky } from '../sky';
import { seededRandom, shade } from './prop-parts';

// Stars, moons and planets: the same ones in every view, always in the same direction.

type Globe = NonNullable<Sky['globes']>[number];
export type HeavenlySky = Pick<Sky, 'top' | 'horizon' | 'stars' | 'globes' | 'clouds'>;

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
  const colour = () => ['#ffffff', '#dfe9ff', '#fff0d8', '#cfe0ff'][Math.floor(rnd() * 4)]!;
  field = Array.from({ length: 900 }, () => {
    const bright = rnd() ** 5;
    return { way: rnd() * Math.PI * 2, up: Math.asin(rnd() * 2 - 1), size: 0.6 + bright * 1.7, c: colour() };
  });
  // Fainter ones, most of them along a band right round the sky.
  for (let i = 0; i < 1500; i++) {
    const [round, off] = [rnd() * Math.PI * 2, (rnd() + rnd() + rnd() - 1.5) * (i % 4 ? 0.34 : 2)];
    const [x, y, z] = [Math.cos(round) * Math.cos(off), Math.sin(off), Math.sin(round) * Math.cos(off)];
    // Tipped over, so that it rises steeply out of the horizon.
    const [a, b] = [x * 0.42 - y * 0.91, x * 0.91 + y * 0.42];
    field.push({ way: Math.atan2(a, z), up: Math.asin(Math.max(-1, Math.min(1, b))), size: 0.4 + rnd() * 0.45, c: colour() });
  }
  return field;
}

/** The moon of an ordinary night: grey seas, and as much of it lit as the time of the month allows. */
function paintMoon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y);
  const halo = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 3.2);
  halo.addColorStop(0, 'rgba(226, 232, 255, 0.24)');
  halo.addColorStop(1, 'rgba(226, 232, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-r * 3.2, -r * 3.2, r * 6.4, r * 6.4);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#ece8dc';
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.fillStyle = 'rgba(150, 152, 160, 0.42)';
  for (const [a, b, c, d] of [
    [-0.3, -0.35, 0.34, 0.27],
    [0.2, -0.42, 0.22, 0.18],
    [0.36, -0.02, 0.24, 0.2],
    [-0.42, 0.16, 0.26, 0.32],
    [0.06, 0.42, 0.2, 0.12],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(a * r, b * r, c * r, d * r, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 0 new, half a full moon: the shadow's edge is an ellipse through both poles.
  const lit = Math.cos(phase * Math.PI * 2);
  const side = phase < 0.5 ? -1 : 1;
  ctx.fillStyle = 'rgba(20, 26, 52, 0.86)';
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.02, -Math.PI / 2, Math.PI / 2, side < 0);
  ctx.ellipse(0, 0, Math.abs(lit) * r * 1.02, r * 1.02, 0, Math.PI / 2, -Math.PI / 2, lit > 0 === side > 0);
  ctx.fill();
  ctx.restore();
}

interface Cloud {
  way: number;
  up: number;
  size: number;
  puffs: [x: number, y: number, r: number][];
}
let sheep: Cloud[] | null = null;
function cloudField(): Cloud[] {
  if (sheep) return sheep;
  const rnd = seededRandom(977);
  return (sheep = Array.from({ length: 46 }, () => {
    const many = 3 + Math.floor(rnd() * 4);
    return {
      way: rnd() * Math.PI * 2,
      up: 0.1 + rnd() ** 1.4 * 1.05,
      size: 0.6 + rnd() * 0.9,
      puffs: Array.from({ length: many }, (_, i): [number, number, number] => {
        const at = many > 1 ? i / (many - 1) - 0.5 : 0;
        return [at * many * 0.62, -(0.5 - Math.abs(at)) * (0.5 + rnd() * 0.5), 0.42 + (0.5 - Math.abs(at)) * 0.55 + rnd() * 0.14];
      }),
    };
  }));
}
function paintCloud(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, cloud: Cloud, light: string, shadow: string): void {
  const shape = (dy: number, k: number) => {
    ctx.beginPath();
    for (const [a, b, c] of cloud.puffs) {
      ctx.moveTo(x + (a + c * k) * r, y + (b + dy) * r);
      ctx.arc(x + a * r, y + (b + dy) * r, c * k * r, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  ctx.save();
  // Flat underneath, as if they all lay on the same pane of glass.
  ctx.beginPath();
  ctx.rect(x - r * 4, y - r * 3, r * 8, r * 3.2);
  ctx.clip();
  ctx.fillStyle = shadow;
  shape(0, 1);
  ctx.fillStyle = light;
  shape(-0.13, 0.93);
  ctx.restore();
}

/**
 * Clouds over an ordinary sky: as many as the weather brings, drifting with the wind. `near` places a few at a height
 * of their own that whoever is flying passes by: `at(x, up)` says where on the picture that is.
 */
export function paintClouds(
  ctx: CanvasRenderingContext2D,
  sky: HeavenlySky,
  width: number,
  height: number,
  view: { way: number; horizon: number; seconds: number; near?: { s: number; along: number; at: (up: number) => number } },
): void {
  const much = sky.clouds ?? 0;
  if (much <= 0) return;
  const rgb = (c: string) => (c.match(/\d+/g) ?? ['200', '210', '220']).slice(0, 3).map(Number);
  const [top, low] = [rgb(sky.top), rgb(sky.horizon)];
  const day = Math.max(...low) / 255;
  const mix = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * k)).join(', ')})`;
  const [light, shadow] = [mix(low, [255, 255, 255], 0.75 * day * (1.1 - much * 0.45)), mix(low, top, 0.35)];
  const reach = Math.max(width, height) * 0.8;
  const field = cloudField();
  ctx.save();
  ctx.globalAlpha = 0.25 + 0.65 * day;
  for (const c of field.slice(0, Math.round(field.length * much))) {
    const off = wrap(view.way - c.way - view.seconds * 0.0016 * c.size);
    if (Math.abs(off) > 1.1) continue;
    const [x, y] = [width / 2 + Math.tan(off) * reach, view.horizon - Math.tan(c.up) * reach * 0.8];
    const r = reach * 0.075 * c.size * (0.5 + c.up);
    if (y > -r * 2 && y < height + r * 2) paintCloud(ctx, x, y, r, c, light, shadow);
  }
  if (view.near) {
    const { s, along, at } = view.near;
    // They come round again after a while; nobody remembers a cloud.
    const span = Math.max(260, (width / s) * 1.6);
    field.slice(0, 5 + Math.round(6 * much)).forEach((c, i) => {
      const from = (c.way / (Math.PI * 2)) * span - along * (0.45 + 0.3 * c.size) + view.seconds * 0.5;
      const x = ((((from % span) + span) % span) - span / 2) * s + width / 2;
      const r = 3.4 * c.size * s;
      const y = at(30 + ((i * 37) % 80));
      if (y > -r * 2 && y < height + r && Math.abs(x - width / 2) < width / 2 + r * 4) paintCloud(ctx, x, y, r, c, light, shadow);
    });
  }
  ctx.restore();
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
  view: { way: number; horizon: number; /** Lets one fall now and then. */ seconds?: number } | { drift: { x: number; y: number } },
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
      const wide = s.size * (down ? 1 : 1.35);
      if (wide > 2) {
        // The brightest are round, with a glint.
        ctx.beginPath();
        ctx.arc(x, y, wide * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x - wide * 1.5, y - 0.35, wide * 3, 0.7);
        ctx.fillRect(x - 0.35, y - wide * 1.5, 0.7, wide * 3);
      } else ctx.fillRect(x - wide / 2, y - wide / 2, wide, wide);
    }
    if (!down && view.seconds !== undefined && clear > 0.5) {
      const [n, t] = [Math.floor(view.seconds / 9), (view.seconds % 9) / 0.7];
      if (t < 1 && n > 0) {
        const rnd = seededRandom(n * 131 + 7);
        const [x, y, way] = [(0.1 + rnd() * 0.8) * width, rnd() * 0.45 * Math.min(height, Math.max(60, view.horizon)), rnd() < 0.5 ? -1 : 1];
        const [hx, hy, long] = [x + way * t * width * 0.2, y + t * height * 0.12, (1 - t) * width * 0.09];
        const trail = ctx.createLinearGradient(hx, hy, hx - way * long, hy - long * 0.45);
        trail.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        trail.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.strokeStyle = trail;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx - way * long, hy - long * 0.45);
        ctx.stroke();
      }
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
    const [x, y] = [width / 2 + Math.tan(off) * width * 0.8, view.horizon - Math.tan(g.up) * width * 0.6];
    if (g.phase === undefined) paintGlobe(ctx, x, y, r, g);
    else paintMoon(ctx, x, y, r, g.phase);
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
    this.group.userData.isStageHelper = true;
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
      const span = Math.hypot(from.right - from.left, from.top - from.bottom);
      const reach = Math.max(4, Math.min(from.far * 0.42, (span / 2 / Math.max(0.1, from.zoom)) * 1.15));
      this.group.scale.setScalar(reach / this.radius);
      const depth = Math.max(from.near + 2, Math.min(from.far - 2, from.far * 0.5));
      from.getWorldDirection(this.group.position).multiplyScalar(depth).add(from.position);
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
        if (g.phase === undefined) paintGlobe(ctx, 256, 256, 130, g);
        else paintMoon(ctx, 256, 256, 130, g.phase);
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
