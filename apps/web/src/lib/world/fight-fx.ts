// What a fight throws about: sparks off a shield, blood where a blade lands, and whatever a spell looks like. It is all
// soft round blobs in world metres, worked out from the time alone, so the 2D and 3D views show the same thing.

import { arrowRods, type ArrowLook, type Rod } from './fight-shoot';

type V3 = { x: number; y: number; z: number };

export interface Blob extends V3 {
  /** Metres across, half of it. */
  r: number;
  c: string;
  /** 0 to 1. */
  a: number;
  /** Shines rather than covers. */
  glow?: boolean;
  /** Lies on the ground. */
  flat?: boolean;
}

export type FxKind =
  | 'clash'
  | 'blood'
  | 'dust'
  | 'glow'
  | 'bolt'
  | 'shell'
  | 'gust'
  | 'smoke'
  | 'gather'
  | 'splash'
  | 'ripple'
  | 'bubbles'
  | 'drip'
  | 'flash'
  | 'chips'
  | 'zap'
  | 'sear';
interface Fx {
  kind: FxKind;
  from: V3;
  to: V3;
  tint: string;
  at: number;
  lasts: number;
  seed: number;
  /** How much of it. */
  k: number;
}
const LASTS: Record<FxKind, number> = {
  clash: 0.22,
  blood: 0.5,
  dust: 0.5,
  glow: 1.1,
  bolt: 0.55,
  shell: 0.6,
  gust: 0.5,
  smoke: 1.4,
  gather: 0.3,
  splash: 0.7,
  ripple: 1.5,
  bubbles: 2.2,
  drip: 0.9,
  flash: 0.5,
  chips: 0.45,
  zap: 0.12,
  sear: 0.7,
};
/** Seconds a bolt is on its way before it lands. */
const FLIES = 0.45;
const STAINS = 14;
/** Arrows left standing in things. */
const STUCK = 30;

/** Something on its way, or standing where it ended up. */
interface Flying {
  from: V3;
  to: V3;
  look: ArrowLook;
  at: number;
  lasts: number;
  /** How high it bows over the straight line, in metres. */
  arc: number;
  /** It stays there. */
  sticks: boolean;
}

const noise = (seed: number, i: number) => {
  const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const mix = (a: V3, b: V3, k: number): V3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });

export class FightFx {
  private list: Fx[] = [];
  private stains: Blob[] = [];
  private flying: Flying[] = [];
  private stuck: { tip: V3; dir: V3; look: ArrowLook }[] = [];
  private n = 0;
  private now = 0;

  /** Somewhere else now: nothing of it is left. */
  clear(): void {
    this.list = [];
    this.stains = [];
    this.flying = [];
    this.stuck = [];
  }

  /** Something shot, seen all the way there. `after`: seconds until it sets off. */
  shoot(from: V3, to: V3, look: ArrowLook, seconds: number, o: { sticks?: boolean; after?: number; arc?: number } = {}): void {
    // Long enough to be on the screen at all.
    const lasts = look.flash || look.glow ? Math.max(0.09, seconds) : seconds;
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    this.flying.push({
      from,
      to,
      look,
      at: this.now + (o.after ?? 0),
      lasts,
      arc: look.flash || look.glow ? 0 : (o.arc ?? far * 0.018),
      sticks: !!o.sticks && !look.flash && !look.glow,
    });
  }

  /** Arrows, in the air and standing in things. Heights are above the ground under them. */
  rods(): Rod[] {
    const out = this.stuck.flatMap((s) => arrowRods(s.tip, s.dir, s.look));
    for (const f of this.flying) {
      const t = (this.now - f.at) / f.lasts;
      if (t < 0 || t > 1) continue;
      const tip = mix(f.from, f.to, t);
      if (f.look.flash) {
        // Nobody sees a bullet, only the line it leaves in the air.
        out.push({ a: mix(f.from, f.to, Math.max(0, t - 0.45)), b: tip, r: 0.006, c: f.look.flash });
        continue;
      }
      if (f.look.glow) {
        out.push({ a: this.streak(f, t), b: tip, r: 0.013, c: f.look.shaft, glow: true });
        continue;
      }
      // A streak behind it: it is there and gone in a quarter of a second.
      const tail = mix(f.from, f.to, Math.max(0, t - 0.16));
      const height = (k: number) => 4 * f.arc * k * (1 - k);
      out.push({ a: { ...tail, y: tail.y + height(Math.max(0, t - 0.16)) }, b: { ...tip, y: tip.y + height(t) }, r: 0.0035, c: '#f6f1e2' });
      const bow = 4 * f.arc;
      out.push(
        ...arrowRods(
          { ...tip, y: tip.y + bow * t * (1 - t) },
          { x: f.to.x - f.from.x, y: f.to.y - f.from.y + bow * (1 - 2 * t), z: f.to.z - f.from.z },
          f.look,
        ),
      );
    }
    return out;
  }

  /** Where the back end of a streak of light is. */
  private streak(f: Flying, t: number): V3 {
    const far = Math.hypot(f.to.x - f.from.x, f.to.y - f.from.y, f.to.z - f.from.z) || 1;
    return mix(f.from, f.to, Math.max(0, t - f.look.length / far));
  }
  /** The light around it. */
  private halos(): Blob[] {
    return this.flying.flatMap((f) => {
      const t = (this.now - f.at) / f.lasts;
      if (!f.look.glow || t < 0 || t > 1) return [];
      const [tail, tip] = [this.streak(f, t), mix(f.from, f.to, t)];
      return [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => ({ ...mix(tail, tip, k), r: 0.05 + 0.05 * k, c: f.look.glow!, a: 0.3 + 0.35 * k, glow: true }));
    });
  }

  step(dt: number): void {
    this.now += dt;
    this.list = this.list.filter((f) => this.now - f.at < f.lasts);
    if (!this.flying.length) return;
    for (const f of this.flying)
      if (f.sticks && this.now - f.at >= f.lasts)
        this.stuck.push({ tip: f.to, dir: { x: f.to.x - f.from.x, y: f.to.y - f.from.y - 4 * f.arc, z: f.to.z - f.from.z }, look: f.look });
    this.stuck = this.stuck.slice(-STUCK);
    this.flying = this.flying.filter((f) => this.now - f.at < f.lasts);
  }

  add(kind: FxKind, from: V3, to: V3 = from, tint = '#ffffff', k = 1): void {
    if (kind === 'blood') {
      for (let i = 0; i < Math.ceil(k * 3); i++) {
        const [a, d] = [noise(this.n, i) * Math.PI * 2, 0.1 + noise(this.n, i + 9) * 0.35 * k];
        this.stains.push({
          x: from.x + Math.cos(a) * d,
          y: 0.012,
          z: from.z + Math.sin(a) * d,
          r: 0.03 + noise(this.n, i + 5) * 0.05 * k,
          c: '#7a1620',
          a: 0.8,
          flat: true,
        });
      }
      this.stains = this.stains.slice(-STAINS);
    }
    this.list.push({ kind, from, to, tint, at: this.now, lasts: LASTS[kind], seed: ++this.n, k });
  }

  /** Something to keep drawing for. */
  get busy(): boolean {
    return this.list.length > 0 || this.flying.length > 0;
  }

  /** Everything to show right now. Heights are above the ground under it. */
  blobs(): Blob[] {
    return [...this.stains, ...this.halos(), ...this.list.flatMap((f) => this.shapeOf(f))];
  }

  private shapeOf(f: Fx): Blob[] {
    const t = (this.now - f.at) / f.lasts;
    const { from, to, tint, seed, k } = f;
    const out: Blob[] = [];
    const spray = (n: number, speed: number, c: string, r: number, drop: number, glow = false) => {
      const s = t * f.lasts;
      for (let i = 0; i < n; i++) {
        const a = noise(seed, i) * Math.PI * 2;
        const v = speed * (0.4 + noise(seed, i + 20) * 0.6);
        const y = from.y + (0.6 + noise(seed, i + 40)) * speed * 0.5 * s - drop * s * s;
        if (y > 0) out.push({ x: from.x + Math.cos(a) * v * s, y, z: from.z + Math.sin(a) * v * s, r: r * (1 - t * 0.5), c, a: 1 - t, glow });
      }
    };
    switch (f.kind) {
      case 'clash':
        spray(6, 2.6, '#ffe9b0', 0.016, 3, true);
        break;
      case 'blood':
        spray(Math.round(4 + k * 5), 1.5, '#9c1c28', 0.022, 4.9);
        break;
      case 'dust':
        spray(6, 1.1, '#d8c9a0', 0.05, 1.5);
        break;
      case 'chips':
        spray(9, 2.4, tint, 0.022, 4.4);
        break;
      case 'zap':
        out.push(
          { ...from, r: (0.09 + 0.06 * t) * k, c: tint, a: 0.9 * (1 - t), glow: true },
          { ...from, r: 0.045 * k, c: '#ffffff', a: 1 - t, glow: true },
        );
        break;
      case 'sear': {
        // White hot for a moment, embers, and a thread of smoke.
        const s = t * f.lasts;
        if (s < 0.16) out.push({ ...from, r: 0.06 + s * 1.1, c: tint, a: 0.9 * (1 - s / 0.16), glow: true });
        spray(6, 1.5, '#ffb35c', 0.014, 3.4, true);
        for (let i = 0; i < 4; i++)
          out.push({
            x: from.x + (noise(seed, i + 3) - 0.5) * 0.1,
            y: from.y + t * (0.25 + noise(seed, i) * 0.3),
            z: from.z + (noise(seed, i + 9) - 0.5) * 0.1,
            r: 0.02 + 0.05 * t,
            c: '#9a9da3',
            a: 0.4 * (1 - t),
          });
        break;
      }
      case 'flash': {
        // Fire for a moment, out of the end of it, and then smoke that hangs there.
        const s = t * f.lasts;
        const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
        if (s < 0.07)
          for (let i = 0; i < 5; i++)
            out.push({
              x: from.x + dir.x * i * 0.22,
              y: from.y + dir.y * i * 0.22,
              z: from.z + dir.z * i * 0.22,
              r: (0.1 - i * 0.015) * k,
              c: i ? tint : '#fffbe8',
              a: 1 - s * 8,
              glow: true,
            });
        for (let i = 0; i < 5; i++) {
          const go = Math.min(1, t * 2.2) * (0.5 + noise(seed, i));
          out.push({
            x: from.x + dir.x * go + (noise(seed, i + 3) - 0.5) * 0.16 * t,
            y: from.y + dir.y * go + t * 0.2 + (noise(seed, i + 6) - 0.5) * 0.1,
            z: from.z + dir.z * go + (noise(seed, i + 9) - 0.5) * 0.16 * t,
            r: (0.03 + 0.07 * t) * k,
            c: '#d5d6d8',
            a: 0.45 * (1 - t),
          });
        }
        break;
      }
      case 'splash':
        spray(Math.round(8 + k * 8), 1.9 * k, '#e6f4fa', 0.035, 3.2);
        break;
      case 'ripple': {
        const r = (0.22 + t * 0.8) * k;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          out.push({
            x: from.x + Math.cos(a) * r,
            y: from.y,
            z: from.z + Math.sin(a) * r,
            r: 0.05 + t * 0.03,
            c: tint,
            a: 0.4 * (1 - t),
            flat: true,
          });
        }
        break;
      }
      case 'drip': {
        // Off a sleeve or a hem, and a small ring where it lands.
        const fall = Math.min(1, t / 0.45);
        if (fall < 1) out.push({ ...from, y: from.y * (1 - fall * fall), r: 0.008 * k, c: tint, a: 0.85 });
        else out.push({ ...from, y: 0.012, r: 0.014 + 0.06 * (t - 0.45), c: tint, a: 0.35 * (1 - t), flat: true });
        break;
      }
      case 'bubbles':
        // `to` is where the surface is: that is as far as they go.
        for (let i = 0; i < Math.round(5 * k); i++) {
          const s = t * f.lasts - i * 0.09;
          const y = from.y + s * (1.1 + noise(seed, i) * 0.5);
          if (s < 0 || y > to.y) continue;
          const sway = Math.sin(s * 7 + i * 2) * 0.05;
          out.push({ x: from.x + (noise(seed, i + 9) - 0.5) * 0.16 + sway, y, z: from.z + (noise(seed, i + 4) - 0.5) * 0.16, r: 0.02 + noise(seed, i + 30) * 0.03, c: '#dff6ff', a: 0.75 * (1 - t) }); // prettier-ignore
        }
        break;
      case 'gather':
        // Motes drawn in to the hand while a spell is being said.
        for (let i = 0; i < 4; i++) {
          const a = noise(seed, i) * Math.PI * 2;
          const d = 0.28 * (1 - t);
          out.push({
            x: from.x + Math.cos(a) * d,
            y: from.y + Math.sin(a * 3) * d * 0.7,
            z: from.z + Math.sin(a) * d,
            r: 0.022,
            c: tint,
            a: t,
            glow: true,
          });
        }
        out.push({ ...from, r: 0.05 + 0.03 * k, c: tint, a: 0.55, glow: true });
        break;
      case 'glow':
        for (let i = 0; i < 14; i++) {
          const a = noise(seed, i) * Math.PI * 2 + t * 2.4;
          const d = 0.18 + noise(seed, i + 7) * 0.2;
          out.push({
            x: to.x + Math.cos(a) * d,
            y: 0.15 + ((noise(seed, i + 3) + t * 0.9) % 1) * 1.6,
            z: to.z + Math.sin(a) * d,
            r: 0.03,
            c: tint,
            a: Math.sin(t * Math.PI),
            glow: true,
          });
        }
        out.push({ x: to.x, y: 0.95, z: to.z, r: 0.55, c: tint, a: 0.3 * Math.sin(t * Math.PI), glow: true });
        break;
      case 'bolt': {
        const flight = FLIES / f.lasts;
        if (t < flight) {
          for (let i = 0; i < 6; i++) {
            const p = mix(from, to, Math.max(0, t / flight - i * 0.05));
            out.push({ ...p, r: 0.085 * (1 - i * 0.13), c: i ? tint : '#ffffff', a: 1 - i * 0.14, glow: true });
          }
        } else {
          const b = (t - flight) / (1 - flight);
          out.push({ ...to, r: 0.12 + b * 0.4, c: tint, a: 0.8 * (1 - b), glow: true });
        }
        break;
      }
      case 'shell':
        for (let i = 0; i < 22; i++) {
          const y = 1 - (2 * (i + 0.5)) / 22;
          const [d, a] = [Math.sqrt(1 - y * y), i * 2.4];
          out.push({
            x: to.x + Math.cos(a) * d * 0.62,
            y: 0.95 + y * 0.92,
            z: to.z + Math.sin(a) * d * 0.62,
            r: 0.04,
            c: tint,
            a: Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.9,
            glow: true,
          });
        }
        break;
      case 'gust':
        for (let i = 0; i < 12; i++) {
          const p = mix(from, to, Math.min(1.25, t * 1.4 + noise(seed, i) * 0.25));
          out.push({
            x: p.x + (noise(seed, i + 3) - 0.5) * 0.7,
            y: 0.3 + noise(seed, i + 6) * 1.3,
            z: p.z + (noise(seed, i + 9) - 0.5) * 0.7,
            r: 0.05,
            c: tint,
            a: 0.7 * (1 - t),
          });
        }
        break;
      case 'smoke':
        for (let i = 0; i < 12; i++) {
          const a = noise(seed, i) * Math.PI * 2 + t * 3;
          const p = mix(from, to, Math.min(1, t * 2.4));
          const d = 0.12 + 0.3 * t;
          out.push({
            x: p.x + Math.cos(a) * d,
            y: Math.max(0.05, p.y + 0.3 - t * 0.9 + noise(seed, i + 4) * 0.7),
            z: p.z + Math.sin(a) * d,
            r: 0.09,
            c: tint,
            a: 0.5 * Math.sin(Math.min(1, t * 1.2) * Math.PI),
          });
        }
        break;
    }
    return out;
  }
}
