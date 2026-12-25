import * as THREE from 'three';

// Rain. The drops are worked out from the time alone, in world metres around whoever is being watched, so every view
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
export function rainAround(at: { x: number; z: number }, now: number, patch: { wide: number; deep: number; high: number }, most: number): Shower {
  const { wide, deep, high } = patch;
  const drops: Shower['drops'] = [];
  for (let i = 0; i < most; i++) {
    const down = now * FALL * (0.85 + noise(i, 3) * 0.3) + noise(i, 1) * high;
    // Each time one lands, the next comes down somewhere else.
    const turn = Math.floor(down / high);
    const y = high - (down - turn * high);
    const x = wrap(noise(i, turn) * wide, at.x, wide) + y * SLANT;
    const z = wrap(noise(turn, i + 0.5) * deep, at.z, deep);
    drops.push({ a: { x, y, z }, b: { x: x + STREAK * SLANT, y: y + STREAK, z } });
  }
  const rings: Shower['rings'] = [];
  for (let i = 0; i < most / 5; i++) {
    const go = now / RING + noise(i, 7);
    const turn = Math.floor(go);
    const t = go - turn;
    rings.push({
      x: wrap(noise(i + 0.3, turn) * wide, at.x, wide),
      z: wrap(noise(turn, i + 0.8) * deep, at.z, deep),
      r: 0.02 + 0.1 * t,
      a: 1 - t,
    });
  }
  return { drops, rings };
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
    ctx.strokeStyle = `rgba(232, 242, 250, ${(a * 0.45).toFixed(3)})`;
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

  /** `ground` gives the height of the ground; leave the place out where it is dry. */
  update(at: V3 | null, now: number, daylight: number, ground: (x: number, z: number) => number): void {
    this.lines.visible = !!at;
    if (!at) return;
    const { drops, rings } = rainAround(at, now, { wide: 18, deep: 18, high: 9 }, MOST_3D);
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
    (this.lines.material as THREE.LineBasicMaterial).opacity = 0.22 + 0.34 * Math.min(1, daylight);
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}
