import type { Drone, DroneKind } from '@lifesim/bundled';
import type { OpenWorld } from './open-world';
import { ball, box, cyl, shade, type PropPart } from './prop-parts';
import type { StreetMover } from './street-traffic';

// Steering a drone from where you stand. It goes the way it is pushed, whichever way it faces, climbs over whatever is in
// front of it, and turns back by itself when there is only just enough left in the battery.

export interface DroneStick {
  /** The way to go, in the world, up to 1 long. */
  x: number;
  z: number;
  rise: number;
  hurry: boolean;
  /** Seen from its nose: the way that is being looked. */
  face?: number;
}
/** Below this it comes home whatever anybody says. */
const LOW = 0.12;
const HIGH = 42;
/** How near its owner it is home. */
const HOME_M = 1.3;
/** Between two marks of the way it came. */
const MARK_M = 1.2;

export class DroneFlight {
  x: number;
  z: number;
  y: number;
  yaw: number;
  charge: number;
  vx = 0;
  vz = 0;
  homing: boolean;
  /** It has got back, and wants putting away. */
  home = false;
  notice: string | null = null;
  /** How fast it runs down: in thin air the blades have to work harder. */
  drain = 1;
  private said: string | null = null;
  /** The way a rover came: it goes back along it. */
  private trail: { x: number; z: number }[] = [];
  private stuck = 0;

  constructor(
    d: Drone,
    readonly kind: DroneKind,
    open: OpenWorld,
  ) {
    [this.x, this.z, this.yaw, this.charge] = [d.x, d.z, d.yaw, d.charge];
    this.y = open.groundAt(d.x, d.z) + d.up;
    this.homing = !!d.homing;
  }

  far(from: { x: number; z: number }): number {
    return Math.hypot(this.x - from.x, this.z - from.z);
  }

  private say(line: string | null): void {
    if (line && line !== this.said) this.notice = line;
    this.said = line;
  }

  /** How it is written down, by what was there before. */
  saved(d: Drone, open: OpenWorld): Drone {
    const { homing: _was, ...rest } = d;
    const up = Math.max(0, this.y - open.groundAt(this.x, this.z));
    return { ...rest, x: this.x, z: this.z, yaw: this.yaw, up, charge: this.charge, ...(this.homing ? { homing: true as const } : {}) };
  }

  comeHome(): void {
    this.homing = true;
    this.stuck = 0;
  }

  /** One step. Returns whether it went anywhere. */
  step(dt: number, stick: DroneStick, open: OpenWorld, from: { x: number; y: number; z: number }): boolean {
    const { kind } = this;
    const was = { x: this.x, y: this.y, z: this.z };
    this.charge = Math.max(0, this.charge - (dt * this.drain) / kind.lasts);
    const asked = Math.hypot(stick.x, stick.z) > 0.05 || Math.abs(stick.rise) > 0.05;
    if (this.charge < LOW && !this.homing) {
      this.comeHome();
      this.say('The battery is nearly gone. It is coming back by itself.');
    } else if (asked && this.homing && this.charge >= LOW) this.homing = false;

    let [wx, wz, rise] = [stick.x, stick.z, stick.rise];
    let pace = kind.speed * (stick.hurry ? 1 : 0.62);
    const gap = this.far(from);
    if (this.homing) {
      pace = kind.speed;
      while (this.trail.length && Math.hypot(this.trail.at(-1)!.x - this.x, this.trail.at(-1)!.z - this.z) < 0.6) this.trail.pop();
      // Once it can see them it goes straight there; until then, the way it came.
      const to = (!kind.flies && gap > 3 && this.trail.at(-1)) || from;
      const d = Math.hypot(to.x - this.x, to.z - this.z);
      const slow = to === from ? Math.min(1, d / (kind.flies ? 5 : 1.5)) : 1;
      [wx, wz] = d > 0.05 ? [((to.x - this.x) / d) * slow, ((to.z - this.z) / d) * slow] : [0, 0];
      rise = kind.flies && gap < 6 ? Math.max(-1, Math.min(1, from.y + 1.1 - this.y)) : 0;
      if (gap < HOME_M && (!kind.flies || Math.abs(this.y - from.y) < 2.2)) this.home = true;
    }
    const size = Math.hypot(wx, wz);
    if (size > 1) [wx, wz] = [wx / size, wz / size];
    const settle = 1 - Math.exp(-dt * (kind.flies ? 2.6 : 6));
    this.vx += (wx * pace - this.vx) * settle;
    this.vz += (wz * pace - this.vz) * settle;
    const look = this.homing ? undefined : stick.face;
    if (look !== undefined || size > 0.05) {
      const to = (look ?? Math.atan2(this.vx, this.vz)) - this.yaw;
      this.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-dt * 5));
    }

    let next = { x: this.x + this.vx * dt, z: this.z + this.vz * dt };
    const out = Math.hypot(next.x - from.x, next.z - from.z);
    if (out > kind.range && out > gap) {
      // Along the edge of what the signal reaches, and no further.
      const k = kind.range / out;
      next = { x: from.x + (next.x - from.x) * k, z: from.z + (next.z - from.z) * k };
      this.say('The picture breaks up. Any further and you would lose the signal.');
    } else if (out < kind.range - 3 && !this.homing) this.said = null;

    if (kind.flies) {
      if (open.isVoid(next.x, next.z)) {
        next = { x: this.x, z: this.z };
        this.vx = this.vz = 0;
        this.say('There is nothing under it out there, and no air to stay up in.');
      }
      const ahead = { x: next.x + this.vx * 0.4, z: next.z + this.vz * 0.4 };
      const clear = Math.max(open.topOver(next.x, next.z, 0.45), open.topOver(ahead.x, ahead.z, 0.45)) + 0.35;
      this.y += rise * 4.5 * dt;
      if (this.y < clear) {
        this.y = Math.min(clear, this.y + 7 * dt);
        // Up first, then on.
        if (this.y < open.topOver(next.x, next.z, 0.45) + 0.2 && !this.homingDown(gap)) next = { x: this.x, z: this.z };
      }
      this.y = Math.min(this.y, open.groundAt(next.x, next.z) + HIGH);
      [this.x, this.z] = [next.x, next.z];
    } else {
      if (open.overWater(next.x, next.z)) {
        this.vx = this.vz = 0;
        this.say('It stops at the water’s edge, and will not be told.');
      } else {
        const free = open.slide(this.x, this.z, next.x, next.z, 0.3);
        [this.x, this.z] = [free.x, free.z];
      }
      this.y = open.groundAt(this.x, this.z);
      const last = this.trail.at(-1);
      if (!this.homing && Math.hypot((last?.x ?? from.x) - this.x, (last?.z ?? from.z) - this.z) > MARK_M) this.trail.push({ x: this.x, z: this.z });
    }
    const went = Math.hypot(this.x - was.x, this.z - was.z);
    // Something in the way that was not there before: they walk over and fetch it.
    this.stuck = this.homing && went < 0.25 * dt ? this.stuck + dt : 0;
    if (this.stuck > 3 || (this.homing && this.charge <= 0 && gap < 12)) this.home = true;
    return went > 1e-4 || Math.abs(this.y - was.y) > 1e-4;
  }
  /** Coming down to its owner's hand, who is as solid as anything else. */
  private homingDown(gap: number): boolean {
    return this.homing && gap < 2;
  }
}

const GREY = '#39424c';
const PALE = '#e9edf0';
const EYE = '#7fe3ff';

function blades(x: number, z: number, y: number, reach: number): PropPart[] {
  return [cyl(x, y - 0.06, z, 0.07, 0.07, GREY), cyl(x, y, z, reach * 2, 0.012, '#aab4bd'), cyl(x, y + 0.012, z, 0.05, 0.03, GREY)];
}
const made = new Map<string, PropPart[]>();
/** Facing +z, standing on y = 0. A little larger than life, so that it can be found again. */
export function droneParts(look: string, loaded = false): PropPart[] {
  const key = `${look}|${loaded}`;
  const known = made.get(key);
  if (known) return known;
  let parts: PropPart[];
  if (look === 'rover') {
    parts = [
      ...[-0.24, 0, 0.24].flatMap((z) => [-1, 1].map((s) => box(s * 0.25, 0, z, 0.1, 0.18, 0.18, '#23282e'))),
      box(0, 0.13, 0, 0.4, 0.17, 0.62, '#e08a3c'),
      box(0, 0.3, -0.06, 0.34, 0.03, 0.42, '#2f4f7c'),
      cyl(0, 0.3, 0.22, 0.04, 0.26, GREY),
      box(0, 0.55, 0.23, 0.17, 0.1, 0.1, PALE),
      box(0, 0.57, 0.285, 0.08, 0.06, 0.02, EYE, true),
      cyl(-0.12, 0.33, -0.24, 0.015, 0.36, GREY),
    ];
    if (loaded) parts.push(box(0, 0.33, -0.08, 0.3, 0.2, 0.28, '#b98a55'));
  } else {
    const big = look === 'carrier';
    const [arm, reach, c] = big ? [0.42, 0.2, '#e6b23c'] : [0.3, 0.17, PALE];
    const spots = big
      ? Array.from({ length: 6 }, (_, i) => [Math.sin(((i + 0.5) * Math.PI) / 3) * arm, Math.cos(((i + 0.5) * Math.PI) / 3) * arm] as const)
      : ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([a, b]) => [a * arm * 0.78, b * arm * 0.78] as const); // prettier-ignore
    parts = [
      box(0, 0.12, 0, 0.22, 0.12, 0.34, c),
      box(0, 0.24, -0.02, 0.16, 0.04, 0.22, shade(c, -0.2)),
      ball(0, 0.04, 0.13, 0.12, GREY),
      box(0, 0.075, 0.185, 0.05, 0.05, 0.02, EYE, true),
      box(0, 0.17, -0.175, 0.06, 0.03, 0.02, '#ff6a5a', true),
      ...[-0.11, 0.11].flatMap((x) => [box(x, 0, 0, 0.025, 0.13, 0.025, GREY), box(x, 0, 0, 0.03, 0.02, 0.3, GREY)]),
      // Arms, in steps out from the middle.
      ...spots.flatMap(([x, z]) => [0.35, 0.65, 0.95].map((k) => box(x * k, 0.17, z * k, 0.07, 0.035, 0.07, GREY))),
      ...spots.flatMap(([x, z]) => blades(x, z, 0.26, reach)),
    ];
    if (loaded) parts.push(box(0, -0.2, 0, 0.28, 0.2, 0.28, '#b98a55'));
  }
  made.set(key, parts);
  return parts;
}

/** The id of the player's own among the things that move. */
export const OWN_DRONE = 'drone:mine';
export interface SeenDrone {
  look: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  loaded?: boolean;
}
/** One as something the views draw among the traffic. */
export function droneMover(id: string, d: SeenDrone, seconds: number): StreetMover {
  const flies = d.look !== 'rover';
  return {
    id: `drone:${id}`,
    model: `drone:${d.look}:${!!d.loaded}`,
    x: d.x,
    // It never hangs quite still.
    y: d.y + (flies ? Math.sin(seconds * 2.1) * 0.03 : 0),
    z: d.z,
    yawRad: d.yaw,
    w: flies ? 0.9 : 0.6,
    d: flies ? 0.9 : 0.64,
    h: flies ? 0.32 : 0.68,
    parts: droneParts(d.look, d.loaded),
  };
}
