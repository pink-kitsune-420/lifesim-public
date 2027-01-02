import * as THREE from 'three';

// Rain and snow. The drops are worked out from the time alone, in world metres around whoever is being watched, so every view
// shows the same shower and walking through it moves you past it.

type V3 = { x: number; y: number; z: number };
/** How fast it comes down, in metres a second: slower than life, or it can't be seen at all. */
const FALL = 11;
/** How much the wind carries it along for each metre it drops. */
const SLANT = 0.09;
const STREAK = 0.34;
/** Seconds a ring on the ground lasts. */
const RING = 0.42;
const SIDES = 7;

const noise = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** The copy of a repeating spot that lies within half a patch of `near`. */
const wrap = (at: number, near: number, wide: number): number => near + (((((at - near) % wide) + wide * 1.5) % wide) - wide / 2);

export interface Shower {
  /** From the lower end of each streak to the upper one. */
  drops: { a: V3; b: V3 }[];
  /** Where drops have just landed: how wide, and how much of it is left to see. */
  rings: { x: number; z: number; r: number; a: number }[];
}

/** The rain over a patch of ground `wide` by `deep` metres round `at`, and `high` metres up from it. */
export function rainAround(
  at: { x: number; z: number },
  now: number,
  patch: { wide: number; deep: number; high: number },
  most: number,
  skip?: (x: number, z: number) => boolean,
): Shower {
  const { wide, deep, high } = patch;
  const drops: Shower['drops'] = [];
  for (let i = 0; i < most; i++) {
    const down = now * FALL * (0.85 + noise(i, 3) * 0.3) + noise(i, 1) * high;
    // Each time one lands, the next comes down somewhere else.
    const turn = Math.floor(down / high);
    const y = high - (down - turn * high);
    const x = wrap(noise(i, turn) * wide, at.x, wide) + y * SLANT;
    const z = wrap(noise(turn, i + 0.5) * deep, at.z, deep);
    const ax = x;
    const bx = x + STREAK * SLANT;
    if (skip && (skip(ax, z) || skip(bx, z))) continue;
    drops.push({ a: { x: ax, y, z }, b: { x: bx, y: y + STREAK, z } });
  }
  const rings: Shower['rings'] = [];
  for (let i = 0; i < most / 5; i++) {
    const go = now / RING + noise(i, 7);
    const turn = Math.floor(go);
    const t = go - turn;
    const x = wrap(noise(i + 0.3, turn) * wide, at.x, wide);
    const z = wrap(noise(turn, i + 0.8) * deep, at.z, deep);
    if (skip && skip(x, z)) continue;
    rings.push({
      x,
      z,
      r: 0.02 + 0.1 * t,
      a: 1 - t,
    });
  }
  return { drops, rings };
}

/** Seconds a flake takes to come down one metre. */
const DRIFT = 0.9;
/** Snow over the same kind of patch: slow, and never quite straight down. `r` is how big each flake is, in metres. */
export function snowAround(
  at: { x: number; z: number },
  now: number,
  patch: { wide: number; deep: number; high: number },
  most: number,
  skip?: (x: number, z: number) => boolean,
): (V3 & { r: number })[] {
  const { wide, deep, high } = patch;
  const flakes: (V3 & { r: number })[] = [];
  for (let i = 0; i < most; i++) {
    const down = (now / DRIFT) * (0.75 + noise(i, 3) * 0.5) + noise(i, 1) * high;
    const turn = Math.floor(down / high);
    const y = high - (down - turn * high);
    const sway = Math.sin(now * (0.7 + noise(i, 5) * 0.8) + i) * 0.22;
    const x = wrap(noise(i, turn) * wide + now * 0.25 + sway, at.x, wide);
    const z = wrap(noise(turn, i + 0.5) * deep + sway * 0.6, at.z, deep);
    if (skip && skip(x, z)) continue;
    flakes.push({
      x,
      y,
      z,
      r: 0.018 + noise(i, 9) * 0.02,
    });
  }
  return flakes;
}

interface ScreenBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** Without what would be drawn over a building that is open to look into: it falls out in the street, before the walls. */
export function keepDry(shower: Shower, place: (p: V3) => { x: number; y: number }, boxes: readonly ScreenBox[]): Shower {
  if (!boxes.length) return shower;
  const wet = (p: V3) => !within(place(p), boxes);
  return {
    drops: shower.drops.filter(({ a, b }) => wet(a) && wet(b)),
    rings: shower.rings.filter((r) => wet({ x: r.x, y: 0.01, z: r.z })),
  };
}
export const keepClear = <T extends V3>(flakes: T[], place: (p: V3) => { x: number; y: number }, boxes: readonly ScreenBox[]): T[] =>
  boxes.length ? flakes.filter((f) => !within(place(f), boxes)) : flakes;
const within = (p: { x: number; y: number }, boxes: readonly ScreenBox[]): boolean =>
  boxes.some((b) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1);

export function paintSnow(
  ctx: CanvasRenderingContext2D,
  flakes: (V3 & { r: number })[],
  place: (p: V3) => { x: number; y: number },
  ppm: number,
  daylight: number,
): void {
  ctx.save();
  ctx.fillStyle = daylight > 0.45 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(214, 224, 238, 0.75)';
  ctx.beginPath();
  for (const f of flakes) {
    const p = place(f);
    const r = Math.max(1.1, f.r * ppm);
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

/** Streaks in the drawn views, each end put on the picture by `place`. */
export function paintRain(
  ctx: CanvasRenderingContext2D,
  drops: Shower['drops'],
  place: (p: V3) => { x: number; y: number },
  thick: number,
  daylight: number,
): void {
  ctx.save();
  ctx.strokeStyle = daylight > 0.45 ? 'rgba(236, 244, 250, 0.5)' : 'rgba(190, 208, 228, 0.36)';
  ctx.lineWidth = thick;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const { a, b } of drops) {
    const [p, q] = [place(a), place(b)];
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Surface wetness intensity [0..1] derived deterministically from weather and daylight. */
export function rainWetnessOf(weatherId: string | undefined, daylight01: number): number {
  if (weatherId !== 'rain' && weatherId !== 'storm') return 0;
  const base = weatherId === 'storm' ? 0.9 : 0.65;
  return Math.max(0.25, Math.min(1, base + (1 - Math.max(0, Math.min(1, daylight01))) * 0.15));
}

export function paintRings(
  ctx: CanvasRenderingContext2D,
  rings: Shower['rings'],
  place: (p: V3) => { x: number; y: number },
  ppm: number,
  tall: number,
): void {
  ctx.save();
  ctx.lineWidth = Math.max(0.7, ppm * 0.012);
  for (const { x, z, r, a } of rings) {
    const p = place({ x, y: 0.01, z });
    ctx.strokeStyle = `rgba(232, 242, 250, ${(a * 0.56).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * ppm, r * ppm * tall, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

const MOST_3D = 700;
/** The same shower as lines in the 3D scene, where walls and roofs hide what is behind them. */
export class Rain3D {
  readonly lines: THREE.LineSegments;
  private readonly at = new Float32Array((MOST_3D + (MOST_3D / 5) * SIDES) * 6);

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: '#e6eff6', transparent: true, opacity: 0.4, depthWrite: false, fog: true }),
    );
    this.lines.name = 'rain';
    // It is always round whoever is looking.
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  /** `ground` gives the height of the ground; `skip` omits points under a roof. */
  update(at: V3 | null, now: number, daylight: number, ground: (x: number, z: number) => number, skip?: (x: number, z: number) => boolean): void {
    this.lines.visible = !!at;
    if (!at) return;
    const { drops, rings } = rainAround(at, now, { wide: 18, deep: 18, high: 9 }, MOST_3D, skip);
    let n = 0;
    const line = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      this.at.set([ax, ay, az, bx, by, bz], n);
      n += 6;
    };
    for (const { a, b } of drops) line(a.x, at.y + a.y, a.z, b.x, at.y + b.y, b.z);
    for (const { x, z, r, a } of rings) {
      const y = ground(x, z) + 0.02;
      // One colour for every line, so a ring goes by closing up.
      const [size, shown] = [r, Math.ceil(a * SIDES)];
      for (let i = 0; i < shown; i++) {
        const [s, e] = [(i / SIDES) * Math.PI * 2, ((i + 1) / SIDES) * Math.PI * 2];
        line(x + Math.cos(s) * size, y, z + Math.sin(s) * size, x + Math.cos(e) * size, y, z + Math.sin(e) * size);
      }
    }
    this.lines.geometry.setDrawRange(0, n / 3);
    this.lines.geometry.getAttribute('position').needsUpdate = true;
    (this.lines.material as THREE.LineBasicMaterial).opacity = 0.26 + 0.36 * Math.min(1, daylight);
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}

const FLAKES_3D = 900;
/** Snow in the 3D scene. */
export class Snow3D {
  readonly points: THREE.Points;
  private readonly at = new Float32Array(FLAKES_3D * 3);

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.PointsMaterial({ color: '#ffffff', size: 0.055, transparent: true, opacity: 0.9, depthWrite: false, fog: true });
    // Round, not the squares points are drawn as.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_particle_fragment>',
        '#include <map_particle_fragment>\n  if (length(gl_PointCoord - 0.5) > 0.5) discard;',
      );
    };
    this.points = new THREE.Points(geometry, material);
    this.points.name = 'snow';
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  update(at: V3 | null, now: number, daylight: number, skip?: (x: number, z: number) => boolean): void {
    this.points.visible = !!at;
    if (!at) return;
    const flakes = snowAround(at, now, { wide: 18, deep: 18, high: 9 }, FLAKES_3D, skip);
    flakes.forEach((f, i) => this.at.set([f.x, at.y + f.y, f.z], i * 3));
    this.points.geometry.setDrawRange(0, flakes.length);
    this.points.geometry.getAttribute('position').needsUpdate = true;
    (this.points.material as THREE.PointsMaterial).opacity = 0.45 + 0.5 * Math.min(1, daylight);
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
