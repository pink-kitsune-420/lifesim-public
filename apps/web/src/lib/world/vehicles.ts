import type { Game } from '@lifesim/engine';
import type { PropKind } from './prop-parts';

/** How a travel mode from the game handles on the street. */
export interface RideSpec {
  mode: string;
  label: string;
  prop: PropKind;
  w: number;
  d: number;
  topSpeed: number;
  accel: number;
  brake: number;
  /** Steering strength at speed, radians per second. */
  turn: number;
  radius: number;
  /** Rider's height above the road; null hides the rider (inside a car). */
  seatY: number | null;
}

export const RIDES: Readonly<Record<string, RideSpec>> = {
  car: { mode: 'car', label: 'Car', prop: 'car', w: 1.8, d: 4, topSpeed: 15, accel: 6, brake: 13, turn: 1.5, radius: 1.05, seatY: null },
  bike: { mode: 'bike', label: 'Bike', prop: 'bike', w: 0.55, d: 1.7, topSpeed: 6, accel: 3.2, brake: 8, turn: 2.4, radius: 0.45, seatY: 0.36 },
  ebike: { mode: 'ebike', label: 'E-Bike', prop: 'bike', w: 0.55, d: 1.7, topSpeed: 8, accel: 4.4, brake: 8, turn: 2.3, radius: 0.45, seatY: 0.36 },
  scooter: {
    mode: 'scooter',
    label: 'E-scooter',
    prop: 'scooter',
    w: 0.5,
    d: 1.2,
    topSpeed: 6.5,
    accel: 4,
    brake: 8,
    turn: 2.8,
    radius: 0.4,
    seatY: 0.19,
  },
  skate: {
    mode: 'skate',
    label: 'Skateboard',
    prop: 'scooter',
    w: 0.3,
    d: 0.8,
    topSpeed: 5,
    accel: 3,
    brake: 5,
    turn: 2.6,
    radius: 0.35,
    seatY: 0.19,
  },
};

export interface RideState {
  x: number;
  z: number;
  yawRad: number;
  /** Metres per second along the nose; negative is reverse. */
  speed: number;
}

/** Advance a vehicle. `move` tests the next position and returns where it can actually go. */
export function stepRide(
  s: RideState,
  spec: RideSpec,
  throttle: number,
  steer: number,
  dt: number,
  move: (x: number, z: number) => { x: number; z: number },
): RideState {
  const want = Math.max(-1, Math.min(1, throttle));
  let speed = s.speed;
  if (Math.abs(want) < 0.05) speed -= Math.sign(speed) * Math.min(Math.abs(speed), spec.accel * 0.45 * dt);
  else if (want * speed < 0) speed += want * spec.brake * dt;
  else speed += want * spec.accel * dt;
  speed = Math.max(-spec.topSpeed * 0.3, Math.min(spec.topSpeed, speed));
  // Wheels only turn you while rolling, and less sharply at speed.
  const grip = Math.min(1, Math.abs(speed) / 2) / (1 + Math.abs(speed) / (spec.topSpeed * 1.4));
  const yawRad = s.yawRad - Math.max(-1, Math.min(1, steer)) * spec.turn * grip * Math.sign(speed || 1) * dt;
  const dx = Math.sin(yawRad) * speed * dt;
  const dz = Math.cos(yawRad) * speed * dt;
  const next = move(s.x + dx, s.z + dz);
  const wanted = Math.hypot(dx, dz);
  const got = Math.hypot(next.x - s.x, next.z - s.z);
  // Running into something takes the speed off.
  if (wanted > 1e-5 && got < wanted * 0.5) speed *= Math.max(0, 1 - 8 * dt);
  return { ...next, yawRad, speed };
}

export interface TripOption {
  key: string;
  to: string;
  mode: string;
  minutes: number;
  cost: number;
  enabled: boolean;
  reason: string | null;
}

/** Travel choices the game itself offers from here. Licences, fares, tiredness and parking stay its decision. */
export function tripOptions(game: Game): TripOption[] {
  return game.options(game.player.id, { action: 'core-life.travel' }).map((o) => {
    const d = o.data as unknown as { to: string; mode: string; minutes: number; cost: number; closed?: boolean; opening?: string };
    return { key: o.key, to: d.to, mode: d.mode, minutes: d.minutes, cost: d.cost, enabled: o.enabled, reason: o.reason ?? null };
  });
}

/** What the player could ride from the current place, with the game's reason when one is refused. */
export function availableRides(trips: readonly TripOption[]): { spec: RideSpec; reason: string | null }[] {
  const out: { spec: RideSpec; reason: string | null }[] = [];
  for (const spec of Object.values(RIDES)) {
    const mine = trips.filter((t) => t.mode === spec.mode);
    if (!mine.length) continue;
    out.push({ spec, reason: mine.some((t) => t.enabled) ? null : (mine[0]!.reason ?? 'Not available right now.') });
  }
  return out;
}
