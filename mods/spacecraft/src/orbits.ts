// Orbits: where the planets are, and what it takes to fly from one to another. Planets go round their star in circles,
// all in one plane; a flight is a piece of an ellipse round the star, worked out with Lambert's problem, and leaving or
// reaching a planet is a burn close to it. Real units throughout: kilometres, seconds, and game minutes at the edges.
import type { World } from '@lifesim/engine';
import { groundsOf, type Ground, type Star } from '@lifesim/mod-core-life';

interface Vec {
  x: number;
  y: number;
}
/** A star of one solar mass, km³/s². */
const SUN = 1.32712e11;
/** Weight at the surface of somewhere ordinary, km/s². */
const G = 9.80665e-3;
/** What it still takes to set down gently once the air has done the braking, km/s. */
const TOUCHDOWN = 0.3;
const MINUTE = 60;

/** Where on the way out from a planet a port is. */
interface Berth {
  planet: Ground;
  star: Star;
  /** From the middle of the planet, km. */
  r: number;
  /** Standing on it, rather than going round it. */
  landed: boolean;
}
/** The pull of a planet, km³/s². */
const pullOf = (g: Ground) => (g.pull ?? 1) * G * (g.size ?? 6371) ** 2;

/** Where a ground is among the stars; null where nobody has said. */
export function berthOf(world: World, ground: Ground | null | undefined): Berth | null {
  const orbit = ground?.orbit;
  if (!ground || !orbit) return null;
  if (typeof orbit.around !== 'string') return { planet: ground, star: orbit.around, r: ground.size ?? 6371, landed: true };
  const planet = groundsOf(world)[orbit.around];
  return planet?.orbit && typeof planet.orbit.around !== 'string' ? { planet, star: planet.orbit.around, r: orbit.far, landed: false } : null;
}

/** How long once round takes, in minutes. */
export const yearOf = (planet: Ground, star: Star): number => (2 * Math.PI * Math.sqrt(planet.orbit!.far ** 3 / (star.mass * SUN))) / MINUTE;

/** Where a planet is, km from its star, and how it is moving, km/s. */
export function planetAt(planet: Ground, star: Star, minute: number): Vec & { vx: number; vy: number } {
  const far = planet.orbit!.far;
  const a = 2 * Math.PI * ((planet.orbit!.turn ?? 0) + minute / yearOf(planet, star));
  const v = Math.sqrt((star.mass * SUN) / far);
  return { x: Math.cos(a) * far, y: Math.sin(a) * far, vx: -Math.sin(a) * v, vy: Math.cos(a) * v };
}

/** Stumpff functions, which let one formula do for ellipses and for faster paths that would never come back. */
function stumpff(z: number): [c: number, s: number] {
  if (z > 1e-6) {
    const q = Math.sqrt(z);
    return [(1 - Math.cos(q)) / z, (q - Math.sin(q)) / q ** 3];
  }
  if (z < -1e-6) {
    const q = Math.sqrt(-z);
    return [(Math.cosh(q) - 1) / -z, (Math.sinh(q) - q) / q ** 3];
  }
  return [1 / 2 - z / 24, 1 / 6 - z / 120];
}

/** The path from one point to another in a given time, going the way the planets go: the speeds at each end. */
export function lambert(a: Vec, b: Vec, seconds: number, mu: number): { v1: Vec; v2: Vec } | null {
  const [r1, r2] = [Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)];
  const turn = (Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y) + 2 * Math.PI) % (2 * Math.PI);
  // Straight across, or straight back, the formula has nothing to say about the way round.
  if (Math.abs(Math.sin(turn)) < 0.004) return null;
  const A = Math.sin(turn) * Math.sqrt((r1 * r2) / (1 - Math.cos(turn)));
  const high = (z: number, c: number, s: number) => r1 + r2 + (A * (z * s - 1)) / Math.sqrt(c);
  const y = (z: number) => high(z, ...stumpff(z));
  const time = (z: number) => {
    const [c, s] = stumpff(z);
    const h = high(z, c, s);
    return h < 0 ? -1 : ((h / c) ** 1.5 * s + A * Math.sqrt(h)) / Math.sqrt(mu);
  };
  // Time only grows with z, so halving always finds it.
  let [lo, hi] = [-400, 4 * Math.PI ** 2 - 1e-4];
  if (time(hi) < seconds || time(lo) > seconds) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (time(mid) < seconds) lo = mid;
    else hi = mid;
  }
  const h = y((lo + hi) / 2);
  if (!(h > 0)) return null;
  const f = 1 - h / r1;
  const g = A * Math.sqrt(h / mu);
  const back = 1 - h / r2;
  return {
    v1: { x: (b.x - f * a.x) / g, y: (b.y - f * a.y) / g },
    v2: { x: (back * b.x - a.x) / g, y: (back * b.y - a.y) / g },
  };
}

/** The burn between a berth and a path that is doing `over` km/s against the planet once it is well away. */
function burn(at: Berth, over: number, arriving: boolean): number {
  if (arriving && at.landed && hasAir(at.planet)) return TOUCHDOWN;
  const deep = Math.sqrt(over ** 2 + (2 * pullOf(at.planet)) / at.r);
  return at.landed ? deep : deep - Math.sqrt(pullOf(at.planet) / at.r);
}
const hasAir = (g: Ground) => (g.air ?? 'open') !== 'none';

export interface Flight {
  /** When it leaves, in game minutes, and how long it takes. */
  depart: number;
  minutes: number;
  /** All the changes of speed it takes, km/s: what fuel is spent on. */
  dv: number;
}

/** Up to something going round the same planet, or down from it: half an ellipse, whenever you like. */
function hop(a: Berth, b: Berth, depart: number): Flight {
  const mu = pullOf(a.planet);
  const half = (a.r + b.r) / 2;
  const speed = (r: number) => Math.sqrt(mu * (2 / r - 1 / half));
  const end = (at: Berth, arriving: boolean) =>
    at.landed ? (arriving && hasAir(at.planet) ? TOUCHDOWN : speed(at.r)) : Math.abs(speed(at.r) - Math.sqrt(mu / at.r));
  return {
    depart,
    minutes: roundUp((Math.PI * Math.sqrt(half ** 3 / mu)) / MINUTE, 5),
    dv: end(a, false) + end(b, true),
  };
}
const roundUp = (n: number, by: number) => Math.ceil(n / by) * by;

/** One flight, leaving and taking exactly so long; null when there is no such path. */
export function flight(a: Berth, b: Berth, depart: number, minutes: number): Flight | null {
  if (a.planet.id === b.planet.id) return hop(a, b, depart);
  const [from, to] = [planetAt(a.planet, a.star, depart), planetAt(b.planet, b.star, depart + minutes)];
  const path = lambert(from, to, minutes * MINUTE, a.star.mass * SUN);
  if (!path) return null;
  const off = (v: Vec, p: { vx: number; vy: number }) => Math.hypot(v.x - p.vx, v.y - p.vy);
  return { depart, minutes, dv: burn(a, off(path.v1, from), false) + burn(b, off(path.v2, to), true) };
}

export interface Choices {
  /** The cheapest way to leave now; null when nothing leaving now is within reach. */
  now: Flight | null;
  /** A good deal quicker, and dearer. */
  fast: Flight | null;
  /** The cheapest before the planets come round to the same places again. Looked for when somebody asks. */
  readonly best: Flight | null;
}

const HOUR = 60;
const known = new Map<string, Choices>();
/** What there is to choose from between two grounds, for a ship that can change its speed by `reach` km/s in all. */
export function choicesBetween(world: World, from: Ground | null, to: Ground | null, minute: number, reach: number): Choices | null {
  const [a, b] = [berthOf(world, from), berthOf(world, to)];
  if (!a || !b || a.star.name !== b.star.name) return null;
  if (a.planet.id === b.planet.id) {
    const now = hop(a, b, minute);
    return { now, fast: null, best: now };
  }
  // The planets hardly move in an hour, and menus ask often.
  const depart = Math.floor(minute / HOUR) * HOUR;
  const at = (x: Berth) => [
    x.planet.id,
    x.star.mass,
    x.planet.orbit!.far,
    x.planet.orbit!.turn,
    x.planet.pull,
    x.planet.size,
    x.planet.air,
    x.r,
    x.landed,
  ];
  const key = JSON.stringify([at(a), at(b), depart, reach]);
  const had = known.get(key);
  if (had) return had;
  const easy = (Math.PI * Math.sqrt(((a.planet.orbit!.far + b.planet.orbit!.far) / 2) ** 3 / (a.star.mass * SUN))) / MINUTE;
  const flights = (when: number, steps: number) =>
    Array.from({ length: steps }, (_, i) => flight(a, b, when, roundUp(easy * (0.15 + (1.45 * i) / (steps - 1)), HOUR))).filter(
      (f): f is Flight => !!f && f.dv <= reach,
    );
  const cheapest = (all: Flight[]) => all.reduce<Flight | null>((m, f) => (!m || f.dv < m.dv ? f : m), null);
  const today = flights(depart, 70);
  const now = cheapest(today);
  const limit = now ? (now.dv + reach) / 2 : 0;
  const quick = today.find((f) => f.dv <= limit) ?? null;
  // The same places come round again once the inner planet has lapped the outer one.
  const lap = 1 / Math.abs(1 / yearOf(a.planet, a.star) - 1 / yearOf(b.planet, b.star));
  const search = () => {
    let best = now;
    for (let i = 1; i <= 48; i++) best = cheapest([...(best ? [best] : []), ...flights(roundUp(depart + (lap * i) / 48, HOUR), 24)]);
    return best;
  };
  let found: Flight | null | undefined;
  const choices: Choices = {
    now,
    fast: now && quick && quick.minutes <= now.minutes * 0.75 ? quick : null,
    get best() {
      return found === undefined ? (found = search()) : found;
    },
  };
  if (known.size > 200) known.clear();
  known.set(key, choices);
  return choices;
}

/** The path of a flight, for drawing: points round the star, km, evenly spaced in time. */
export function pathOf(world: World, from: Ground | null, to: Ground | null, depart: number, minutes: number, points = 48): Vec[] {
  const [a, b] = [berthOf(world, from), berthOf(world, to)];
  if (!a || !b || a.planet.id === b.planet.id) return [];
  const mu = a.star.mass * SUN;
  const start = planetAt(a.planet, a.star, depart);
  const path = lambert(start, planetAt(b.planet, b.star, depart + minutes), minutes * MINUTE, mu);
  if (!path) return [];
  const out: Vec[] = [{ x: start.x, y: start.y }];
  let [p, v]: [Vec, Vec] = [{ x: start.x, y: start.y }, path.v1];
  const fine = 24;
  const dt = (minutes * MINUTE) / (points * fine);
  const pull = (q: Vec) => {
    const k = -mu / Math.hypot(q.x, q.y) ** 3;
    return { x: q.x * k, y: q.y * k };
  };
  for (let i = 1; i <= points * fine; i++) {
    const g = pull(p);
    const mid = { x: v.x + (g.x * dt) / 2, y: v.y + (g.y * dt) / 2 };
    p = { x: p.x + mid.x * dt, y: p.y + mid.y * dt };
    const h = pull(p);
    v = { x: mid.x + (h.x * dt) / 2, y: mid.y + (h.y * dt) / 2 };
    if (i % fine === 0) out.push(p);
  }
  return out;
}
