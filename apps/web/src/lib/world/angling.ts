import type { FishKind, Line, Water } from '@lifesim/bundled';
import { offShore } from './in-water';
import type { OpenWorld } from './open-world';
import type { AnimalShape } from './animal-body';
import { caughtFish } from './small-creatures';

// Fishing as it is played in the views you walk in: where the float lands, the moment to strike, and the fight. The
// game itself decides what bites; this only plays it out, the same way in every view.

export interface CastSpot extends Water {
  x: number;
  z: number;
}

/** Bank, jetty or boat: the water must begin this near. */
const BY_WATER = 3.4;
const REACHES = [7.5, 6.2, 5, 4, 3];
const ANGLES = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI];

/** Where a line would land: out ahead if there is water there, or else the nearest way round that has some. */
export function castSpot(open: OpenWorld, me: { x: number; z: number; yawRad: number }): CastSpot | null {
  const at = (a: number, r: number) => ({ x: me.x + Math.sin(me.yawRad + a) * r, z: me.z + Math.cos(me.yawRad + a) * r });
  const wet = (p: { x: number; z: number }) => open.depthAt(p.x, p.z);
  for (const a of ANGLES) {
    if (![1, 2, BY_WATER].some((r) => wet(at(a, r)) > 0)) continue;
    for (const r of REACHES) {
      const p = at(a, r);
      const depth = wet(p);
      if (depth > 0.35) return { ...p, depth, kind: offShore(open.chunkAt(p.x, p.z).water, p.x, p.z).of };
    }
  }
  return null;
}

/** Real seconds there are to strike once the float goes under. */
export const STRIKE_S = 2.4;
export type FightEnd = 'landed' | 'snapped' | 'slipped';

/** The fight: hold to reel, let go while it runs. */
export class FishPlay {
  /** How much line is out, 1 when it is far off, and how near the line is to parting. */
  out = 0.8;
  strain = 0.15;
  running = true;
  holding = false;
  end: FightEnd | null = null;
  private left = 0.9;
  private slack = 0;
  private seed: number;

  constructor(
    private readonly fight: number,
    private readonly skill: number,
    seed: number,
  ) {
    this.seed = seed % 1000;
  }

  private next(): number {
    const n = Math.sin((this.seed += 12.9898)) * 43758.5453;
    return n - Math.floor(n);
  }

  step(dt: number): void {
    if (this.end) return;
    const { fight: f } = this;
    if ((this.left -= dt) <= 0) {
      this.running = !this.running;
      this.left = this.running ? 0.6 + f * 1.1 + this.next() * 0.7 : 1.5 - f * 0.5 + this.next() * 1.1;
    }
    const knack = 1 - this.skill * 0.004;
    if (this.holding) {
      this.strain += (this.running ? 0.34 + f * 0.5 : 0.05 + f * 0.05) * knack * dt;
      this.out += (this.running ? 0.015 : -(0.24 - f * 0.1)) * dt;
      this.slack = 0;
    } else {
      this.strain = Math.max(0, this.strain - 0.55 * dt);
      this.out += (this.running ? 0.05 + f * 0.09 : 0.012) * dt;
      this.slack = this.strain <= 0 && !this.running ? this.slack + dt : 0;
    }
    this.end = this.strain >= 1 ? 'snapped' : this.out <= 0 ? 'landed' : this.out >= 1.25 || this.slack > 2.6 ? 'slipped' : null;
  }
}

export type V3 = readonly [x: number, y: number, z: number];
/** How far to the right of the middle the rod is held, in metres. */
export const HAND = 0.04;
/** Rod, line and float as they are this moment, above the ground the angler stands on. */
export interface Tackle {
  rod: readonly V3[];
  line: readonly V3[];
  /** The float, or null once it is out of the water. */
  float: { x: number; z: number; up: number } | null;
  /** Rings on the water: how wide, in metres, and how clear. */
  rings: { r: number; a: number }[];
  strain: number;
}

/** Someone with a line in the water. */
export class Angler {
  phase: 'cast' | 'wait' | 'bite' | 'reel' | 'shown' = 'cast';
  /** Seconds into this part of it. */
  t = 0;
  play: FishPlay | null = null;
  /** They walked off. */
  left = false;
  caught: { fish: FishKind; kg: number; shape: AnimalShape; long: number } | null = null;

  constructor(
    readonly spot: CastSpot,
    readonly from: { x: number; z: number },
    /** In a boat, which is fished from sitting down. */
    readonly seated = false,
  ) {}

  private go(phase: Angler['phase']): void {
    this.phase = phase;
    this.t = 0;
  }
  step(dt: number): void {
    this.t += dt;
    if (this.phase === 'cast' && this.t > 0.9) this.go('wait');
    if (this.phase === 'reel') this.play?.step(dt);
  }
  /** The line has been in long enough for something to come of it, even where the clock doesn't run. */
  get settled(): boolean {
    return this.phase === 'wait' && this.t > 1.6 + (Math.abs(this.spot.x * 7.3 + this.spot.z * 3.1) % 2);
  }
  bite(): void {
    if (this.settled) this.go('bite');
  }
  get missed(): boolean {
    return this.phase === 'bite' && this.t > STRIKE_S;
  }
  hook(line: Line, fight: number, skill: number): void {
    this.play = new FishPlay(fight, skill, line.at + line.kg * 37);
    this.go('reel');
  }
  show(fish: FishKind, kg: number): void {
    this.caught = { fish, kg, ...caughtFish(fish.look, kg) };
    this.go('shown');
  }

  /** `yaw` is which way they face; `water` how high the water lies above the ground they stand on. */
  tackle(me: { x: number; z: number; yawRad: number }, water: number): Tackle {
    const { spot, t, phase, play } = this;
    const [s, c] = [Math.sin(me.yawRad), Math.cos(me.yawRad)];
    /** Ahead of them, to their right, and up. */
    const at = (ahead: number, up: number, side = HAND): V3 => [me.x + s * ahead - c * side, up, me.z + c * ahead + s * side];
    // Back over the shoulder and out, when casting.
    const swing = phase === 'cast' ? (t < 0.45 ? -(t / 0.45) : Math.max(0, 1 - (t - 0.45) / 0.3) * -1) : 0;
    const strain = play && phase === 'reel' ? play.strain : 0;
    const lift = phase === 'shown' ? 0.45 : phase === 'reel' ? 0.35 : 0;
    const angle = 0.62 + lift - swing * 1.5;
    const held = this.seated ? 0.74 : 1.02;
    const grip = at(0.34, held);
    const long = 2.3;
    // Bent by what pulls on it.
    const bend = strain * 0.8 + (phase === 'bite' ? 0.12 + 0.1 * Math.sin(t * 22) : 0) + (phase === 'shown' ? 0.25 : 0);
    const rod: V3[] = [0, 0.35, 0.7, 1].map((k) => {
      const a = angle - bend * k * k;
      return at(0.34 + Math.cos(a) * long * k, held + Math.sin(a) * long * k);
    });
    rod[0] = grip;
    const tip = rod[3]!;
    if (phase === 'shown')
      return { rod, line: [tip, at(0.62, this.caught && this.caught.long > 0.62 ? 0.7 : 1.42)], float: null, rings: [], strain: 0 };
    // It comes in as line does, swinging from side to side.
    const k = play ? Math.max(0, Math.min(1.2, play.out / 0.8)) : phase === 'cast' ? Math.max(0, (t - 0.45) / 0.45) : 1;
    const near = play ? 0.22 : 0;
    const way = near + (1 - near) * k;
    const swim = play ? Math.sin(t * (play.running ? 2.6 : 1.1)) * 0.5 * k : 0;
    const [dx, dz] = [spot.x - me.x, spot.z - me.z];
    const off = Math.hypot(dx, dz) || 1;
    const dip = phase === 'bite' ? -0.1 - 0.06 * Math.sin(t * 13) : phase === 'reel' ? -0.12 : Math.sin(t * 2.1) * 0.02;
    const flying = phase === 'cast' ? Math.sin(Math.min(1, k) * Math.PI) * 1.6 + (1 - Math.min(1, k)) * (tip[1] - water) : 0;
    const float = { x: me.x + dx * way + (dz / off) * swim, z: me.z + dz * way - (dx / off) * swim, up: water + 0.05 + dip + flying };
    const sag = phase === 'reel' ? 0.25 * (1 - Math.min(1, strain * 2)) : phase === 'cast' ? 0 : 0.5;
    const line: V3[] = Array.from({ length: 9 }, (_, i) => {
      const q = i / 8;
      return [tip[0] + (float.x - tip[0]) * q, tip[1] + (float.up - tip[1]) * q - Math.sin(q * Math.PI) * sag, tip[2] + (float.z - tip[2]) * q];
    });
    const lively = phase === 'bite' || (phase === 'reel' && !!play?.running);
    const every = lively ? 0.55 : 1.9;
    const rings =
      phase === 'cast'
        ? []
        : [0, 0.5].map((o) => ({ r: 0.08 + ((t / every + o) % 1) * (lively ? 0.75 : 0.35), a: (1 - ((t / every + o) % 1)) * (lively ? 0.9 : 0.5) }));
    return { rod, line, float, rings, strain };
  }
}
