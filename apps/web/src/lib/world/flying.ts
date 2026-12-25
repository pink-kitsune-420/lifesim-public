import type { RideSpec, RideState } from './vehicles';

// Aircraft. A helicopter goes up and down and stands still in the air; a plane needs a run to leave the ground, and has
// to keep moving once it has. Neither is flown into anything: they lift over what is ahead of them, and only come down
// where there is room. A skiff goes up like a helicopter; out of the air altogether it is another thing again, and goes
// on the way it was going until something is done about it.

export interface Flies {
  kind: 'helicopter' | 'plane' | 'skiff';
  /** Metres a second, up or down. */
  climb: number;
  /** The speed it takes to leave the ground and stay off it; 0 for what lifts itself. */
  lift: number;
  /** How far above the ground it goes. */
  ceiling: number;
}
/** What the pilot, or the craft by itself, is doing. */
export interface Stick {
  throttle: number;
  steer: number;
  rise: number;
  hurry: boolean;
  /** Somebody is at the controls. */
  manned: boolean;
  /** Stop, where nothing stops by itself. */
  still?: boolean;
}
/** What there is below and around. */
export interface Sky {
  move(x: number, z: number, feet: number | undefined): { x: number; z: number };
  ground(x: number, z: number): number;
  /** The highest thing under it there. */
  top(x: number, z: number): number;
  /** Why it can't come down there, or null. */
  bars(x: number, z: number, yawRad: number): string | null;
}

/** How far it clears what it flies over. */
const CLEAR = 2.2;
/** As low as it stays without being told to land. */
const LOW = 1.4;
/** Where a landing that can't be ends. */
const HELD = 1.8;

export const aloftRide = (s: RideState): boolean => s.y !== undefined;
/** How slowly a plane can go and still fly. */
export const slowest = (spec: RideSpec): number => (spec.air?.lift ?? 0) * 1.08;

const toward = (at: number, to: number, by: number) => (at < to ? Math.min(to, at + by) : Math.max(to, at - by));

export function stepFlight(s: RideState, spec: RideSpec, stick: Stick, dt: number, sky: Sky): { state: RideState; notice?: string } {
  const air = spec.air!;
  const heli = air.kind !== 'plane';
  const cruise = spec.easy ?? spec.topSpeed;
  const push = Math.max(-1, Math.min(1, stick.throttle));
  const steer = Math.max(-1, Math.min(1, stick.steer));
  const up = aloftRide(s);
  const landing = up && stick.rise < 0;
  let notice: string | undefined;
  const spin = toward(s.spin ?? 0, stick.manned || up ? 1 : 0, dt * (stick.manned || up ? 0.75 : 0.35));

  // Along.
  let speed = s.speed;
  const full = stick.hurry ? spec.topSpeed : cruise;
  if (heli)
    speed = up ? toward(speed, push * (push < 0 ? cruise * 0.45 : full), dt * (Math.abs(push) > 0.05 ? spec.accel : spec.brake * 0.6)) : toward(speed, 0, dt * 9); // prettier-ignore
  else if (up) {
    const want = push > 0.05 ? full : push < -0.05 || landing ? slowest(spec) : Math.max(speed, slowest(spec));
    speed = toward(speed, want, dt * (want > speed ? spec.accel : spec.brake * 0.5));
  } else if (stick.rise > 0) speed = toward(speed, spec.topSpeed, dt * spec.accel);
  else if (stick.rise < 0 || push * speed < -0.01) speed = toward(speed, 0, dt * spec.brake);
  else if (Math.abs(push) > 0.05) speed = toward(speed, push > 0 ? push * full : -1.2, dt * spec.accel);
  else speed = toward(speed, 0, dt * spec.accel * 0.45);

  // Round. On its wheels it answers only while rolling; on its skids not at all.
  const answers = up ? (heli ? 1 - 0.4 * Math.min(1, Math.abs(speed) / spec.topSpeed) : 1) : heli ? 0 : 1.7 * Math.min(1, Math.abs(speed) / 3) * Math.sign(speed); // prettier-ignore
  const yawRad = s.yawRad - steer * spec.turn * answers * dt;
  const leans = up ? steer * 0.24 * Math.min(1, Math.abs(speed) / cruise) : 0;
  const bank = (s.bank ?? 0) + (leans - (s.bank ?? 0)) * Math.min(1, dt * 2.6);

  const [sin, cos] = [Math.sin(yawRad), Math.cos(yawRad)];
  const [dx, dz] = [sin * speed * dt, cos * speed * dt];
  const next = sky.move(s.x + dx, s.z + dz, s.y);
  const wanted = Math.hypot(dx, dz);
  const stuck = wanted > 1e-5 && Math.hypot(next.x - s.x, next.z - s.z) < wanted * 0.5;
  if (stuck && (heli || !up)) speed *= Math.max(0, 1 - 8 * dt);

  // Up and down.
  const state: RideState = { x: next.x, z: next.z, yawRad, speed, spin, ...(Math.abs(bank) > 0.002 ? { bank } : {}) };
  const ground = sky.ground(next.x, next.z);
  if (!up) {
    if (stick.rise <= 0) return { state };
    if (heli ? spin < 0.97 : speed < air.lift) return { state };
    return { state: { ...state, y: ground + 0.05, vy: heli ? 0.6 : 1.4 } };
  }
  let vy = (s.vy ?? 0) + (stick.rise * air.climb - (s.vy ?? 0)) * Math.min(1, dt * 2.4);
  // What lies ahead: as far as it takes to climb over it, or to stop once down.
  const reach = landing ? (speed * speed) / (2 * spec.brake) + 2 : Math.abs(speed) * 3.2 + 1;
  let [least, inTheWay] = [ground, false];
  for (let m = 0; m <= reach; m += 3) {
    const [x, z] = [next.x + sin * m * Math.sign(speed || 1), next.z + cos * m * Math.sign(speed || 1)];
    const [land, top] = [sky.ground(x, z), sky.top(x, z)];
    const over = top > land + 0.4;
    const need = over ? top + CLEAR : landing ? ground : land + LOW;
    if (need > least) least = need;
    if (over && s.y! < top + CLEAR + 0.5) inTheWay = true;
  }
  if (stuck) least = Math.max(least, s.y! + 3);
  const bars = landing && s.y! < ground + HELD + 0.4 ? sky.bars(next.x, next.z, yawRad) : null;
  if (bars) least = Math.max(least, ground + HELD);
  if (landing && (bars || inTheWay) && s.y! <= least + 0.3) notice = bars ?? "There isn't room to come down here.";
  if (s.y! < least) vy = Math.max(vy, Math.min(9, (least - s.y!) * 2.4));
  else vy = Math.max(vy, (least - s.y!) / Math.max(dt, 1e-3));
  let y = s.y! + vy * dt;
  const most = ground + air.ceiling;
  if (y > most) {
    y = Math.max(most, s.y! - air.climb * dt);
    vy = Math.min(0, vy);
  }
  // Never into the ground, wherever that has got to.
  if (y <= ground + 0.02) {
    if (landing && !bars && !inTheWay) return { state: { ...state, speed: heli ? speed * 0.3 : speed } };
    y = ground + 0.02;
  }
  return { state: { ...state, y, vy }, ...(notice ? { notice } : {}) };
}

/** What there is to run into where there is no ground, and how far out it is worth going. */
export interface Around {
  /** The way out of whatever is touched there, and how far in it is; null in the clear. */
  touch(x: number, y: number, z: number): { x: number; y: number; z: number; deep: number } | null;
  middle: { x: number; z: number };
  reach: number;
  low: number;
  high: number;
}
/** As slowly as it goes on with nobody at the controls, unless it is holding still. */
const DRIFT = 3.5;

/** One step where there is no air: a push lasts until there is another. `bump` is how hard it ran into something. */
export function stepDrift(
  s: RideState,
  spec: RideSpec,
  stick: Stick,
  dt: number,
  around: Around,
): { state: RideState; notice?: string; bump?: number } {
  const push = Math.max(-1, Math.min(1, stick.throttle));
  const steer = Math.max(-1, Math.min(1, stick.steer));
  const [s0, c0] = [Math.sin(s.yawRad), Math.cos(s.yawRad)];
  const slide = s.slide ?? 0;
  const v = { x: s0 * s.speed + c0 * slide, y: s.vy ?? 0, z: c0 * s.speed - s0 * slide };
  const yawRad = s.yawRad - steer * spec.turn * dt;
  const [sin, cos] = [Math.sin(yawRad), Math.cos(yawRad)];
  const along = (by: number) => {
    v.x += sin * by;
    v.z += cos * by;
  };
  if (Math.abs(push) > 0.05) along(push * spec.accel * (push < 0 ? 0.7 : 1) * dt);
  v.y += Math.max(-1, Math.min(1, stick.rise)) * spec.accel * 0.7 * dt;
  const fast = Math.hypot(v.x, v.y, v.z);
  const scale = (k: number) => {
    v.x *= k;
    v.y *= k;
    v.z *= k;
  };
  if (stick.still) scale(fast > 0.02 ? Math.max(0, 1 - (spec.brake * dt) / fast) : 0);
  else if (fast > spec.topSpeed) scale(spec.topSpeed / fast);
  else if (!stick.manned && fast < DRIFT) along(spec.accel * 0.3 * dt);

  let notice: string | undefined;
  const at = { x: s.x + v.x * dt, y: (s.y ?? 0) + v.y * dt, z: s.z + v.z * dt };
  if (at.y < around.low || at.y > around.high) {
    at.y = Math.max(around.low, Math.min(around.high, at.y));
    v.y = 0;
  }
  const [ox, oz] = [at.x - around.middle.x, at.z - around.middle.z];
  const out = Math.hypot(ox, oz);
  if (out > around.reach) {
    const [nx, nz] = [ox / out, oz / out];
    [at.x, at.z] = [around.middle.x + nx * around.reach, around.middle.z + nz * around.reach];
    const off = v.x * nx + v.z * nz;
    if (off > 0) {
      v.x -= nx * off;
      v.z -= nz * off;
      if (stick.manned) notice = 'There is nothing further out that you could reach by hand. Set a course, or turn back.';
    }
  }
  let bump: number | undefined;
  const hit = around.touch(at.x, at.y, at.z);
  if (hit) {
    at.x += hit.x * hit.deep;
    at.y += hit.y * hit.deep;
    at.z += hit.z * hit.deep;
    const into = v.x * hit.x + v.y * hit.y + v.z * hit.z;
    if (into < 0) {
      // Off again, a good deal slower.
      bump = -into;
      v.x -= hit.x * into * 1.35;
      v.y -= hit.y * into * 1.35;
      v.z -= hit.z * into * 1.35;
    }
  }
  const leans = steer * 0.2;
  const bank = (s.bank ?? 0) + (leans - (s.bank ?? 0)) * Math.min(1, dt * 2.6);
  const [speed, aside] = [sin * v.x + cos * v.z, cos * v.x - sin * v.z];
  return {
    state: { ...at, yawRad, speed, slide: aside, vy: v.y, spin: 1, ...(Math.abs(bank) > 0.002 ? { bank } : {}) },
    ...(notice ? { notice } : {}),
    ...(bump === undefined ? {} : { bump }),
  };
}
