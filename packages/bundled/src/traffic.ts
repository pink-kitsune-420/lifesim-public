// Cars on the roads around whoever is looking. They keep to the lanes of the road kit, follow each other, take turns
// at corners, stop at red and brake for anyone in front of them. It is scenery, not saved: one instance per running
// game steps it, and every view of that game draws the same cars.

import { isStaff } from '@lifesim/mod-jail';
import { drawingNow } from '@lifesim/mod-drawing';
import { roadPace, stayingPut, STREET } from '@lifesim/mod-core-life';
import type { Character, World } from '@lifesim/engine';
import { cartLength, roadCartOf, cartPace } from './carts';
import { CHUNK_METRES } from './land';
import { carriageWidth, lanesOf as stripsWith, laneYaw, onRoad, roadsOf, type Junction, type RoadKind, type RoadRun } from './roads';
import { trafficModeOf, worldKitOf, type TrafficMode } from './world-kits';
import { worldMapChunkDb } from './world-map-chunks';

type Axis = 'x' | 'z';
type Way = 1 | -1;
type Turn = 'on' | 'left' | 'right';

/** Someone or something on the street that cars must not drive into. */
export interface RoadUser {
  x: number;
  z: number;
  /** Half its width. */
  r: number;
  /** For something long: its length and where it points. */
  d?: number;
  yaw?: number;
  /** Metres per second, along `yaw`. */
  speed?: number;
  /** Left standing there: nothing to wait for, so whoever can goes round. */
  left?: true;
}
/** How far something in the traffic has been knocked off its way, and how it is still moving. */
export interface Knock {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  spin: number;
}
export interface TrafficCar {
  id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  w: number;
  d: number;
  /** Picks its colour and shape. */
  look: number;
  /** Persistent non-player resident currently driving this vehicle, if assigned. */
  driverId?: string;
  /** Optional persistent passenger resident IDs riding along. */
  passengerIds?: string[];
}
/** Which of what goes by has an animal before it, by its look: every cart, in the age of steam most, among brass and gears about half. */
export const horseDrawn = (mode: TrafficMode, look: number): boolean =>
  mode === 'steam-carriage' ? look % 7 !== 0 : mode === 'steampunk' ? look % 2 !== 0 : mode === 'medieval-cart';
/** How long a carriage is with its horse, in metres. */
const CARRIAGE = 5.9;
export type Light = 'green' | 'amber' | 'red';
export interface Signal {
  key: string;
  x: number;
  z: number;
  /** Faces the traffic it is for. */
  yaw: number;
  light: Light;
}

interface Exit {
  turn: Turn;
  axis: Axis;
  dir: Way;
  line: number;
  kind: RoadKind;
}
interface Ahead {
  j: Junction;
  /** Its middle and half size along the way there. */
  at: number;
  half: number;
  exit: Exit | null;
  /** Cleared to drive in. */
  go: boolean;
}
interface Car extends TrafficCar {
  axis: Axis;
  dir: Way;
  line: number;
  kind: RoadKind;
  /** Metres right of the centre line, now and wanted. */
  off: number;
  want: number;
  /** Where along the road it is. */
  s: number;
  ahead: Ahead | null;
  /** The curve it is on across a junction. */
  arc: { p: [number, number][]; len: number; done: number; j: Junction; from: Axis; fromDir: Way; exit: Exit; off: number } | null;
  /** Drives a little faster or slower than others. */
  temper: number;
  waited: number;
  /** Run into: until its driver is back on the road. */
  knock?: Knock & { daze: number };
  /** Going round something left in its lane: where that is, and how far out. */
  round?: { x: number; z: number; off: number };
}

/** Seconds of green, amber and everyone waiting; then the other road. */
const [GREEN, AMBER, CLEAR] = [15, 2.5, 2];
const HALF_CYCLE = GREEN + AMBER + CLEAR;
/** From the junction to where cars stop: behind the crossing. */
const STOP_BACK = 4.1;
const BRAKE = 3.2;
/** What locked wheels take off its speed, how long a driver sits there afterwards, and how far off the road one can be sent. */
const [LOCKED, DAZE, ASIDE] = [4, 1.6, 5];
const NEAR = 100;
const FAR = 150;
const GONE = 180;
const MOST = 30;

export function lightFor(axis: Axis, seconds: number): Light {
  const t = (seconds + (axis === 'x' ? 0 : HALF_CYCLE)) % (2 * HALF_CYCLE);
  return t < GREEN ? 'green' : t < GREEN + AMBER ? 'amber' : 'red';
}

/** How busy the roads are, 0..1, by the hour: rush hours morning and evening, nearly nobody at night. */
export function busyness(hour: number): number {
  const peak = (at: number, wide: number) => Math.exp(-(((hour - at) / wide) ** 2));
  const day = hour > 6 && hour < 22 ? 0.55 : 0.12;
  return Math.min(1, day + 0.45 * peak(8.3, 1.3) + 0.45 * peak(17.5, 1.8));
}

/** The lanes there is room to drive in; the ruts of a track are not two of them. */
const lanesOf = (kind: RoadKind) => stripsWith(kind).filter((l) => l.w > 1.5);
const ways = (axis: Axis, dir: Way): [number, number] => (axis === 'x' ? [dir, 0] : [0, dir]);
const laneFor = (kind: RoadKind, dir: Way, side: 'inner' | 'outer' | number): number => {
  const all = lanesOf(kind)
    .filter((l) => l.dir === dir)
    .map((l) => l.at)
    .sort((a, b) => Math.abs(a) - Math.abs(b));
  if (!all.length) return typeof side === 'number' ? side : 0;
  if (side === 'inner') return all[0]!;
  if (side === 'outer') return all.at(-1)!;
  return all.reduce((best, a) => (Math.abs(a - side) < Math.abs(best - side) ? a : best));
};

const NO_ROADS: ReturnType<typeof roadsOf> = { runs: [], junctions: [] };

export class Traffic {
  private readonly list: Car[] = [];
  private seconds = 0;
  /** How fast people drive in this weather, against a dry day. */
  private pace = 1;
  private nextId = 1;
  private rng: number;
  private seen: { x: number; z: number } | null = null;
  /** The roads of each tile, looked up once a step: every car asks many times. */
  private readonly tiles = new Map<number, Map<number, ReturnType<typeof roadsOf>>>();
  private readonly bodiesBuf: RoadUser[] = [];
  private readonly nearBuf: { x: number; z: number; r: number; long: number; ux: number; uz: number; speed: number; left?: true }[] = [];

  constructor(
    private readonly world: World,
    seed = 1,
  ) {
    this.rng = (seed * 2654435761) >>> 0 || 1;
  }

  get cars(): readonly TrafficCar[] {
    return this.list;
  }
  /** Set of persistent resident character IDs currently seated in active traffic cars. */
  activeDriverIds(): Set<string> {
    const out = new Set<string>();
    for (const c of this.list) {
      if (c.driverId) out.add(c.driverId);
      if (c.passengerIds) for (const pid of c.passengerIds) out.add(pid);
    }
    return out;
  }
  get time(): number {
    return this.seconds;
  }

  private roll(): number {
    this.rng = (Math.imul(this.rng, 1664525) + 1013904223) >>> 0;
    return ((this.rng ^ (this.rng >>> 15)) >>> 0) / 2 ** 32;
  }

  private roads(x: number, z: number) {
    const [cx, cz] = [Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)];
    let row = this.tiles.get(cx);
    if (!row) this.tiles.set(cx, (row = new Map()));
    let here = row.get(cz);
    if (!here) {
      here = worldKitOf(this.world)?.traffic === false ? NO_ROADS : roadsOf(worldMapChunkDb.getChunk(this.world, cx, cz));
      row.set(cz, here);
    }
    return here;
  }

  /** The stretch of a road that holds a point just ahead of `s`, if it goes on there. */
  private runAt(axis: Axis, line: number, s: number): RoadRun | null {
    const { runs } = axis === 'x' ? this.roads(s, line) : this.roads(line, s);
    return runs.find((r) => r.axis === axis && Math.abs(r.line - line) < 0.01 && s >= r.from - 0.01 && s <= r.to + 0.01) ?? null;
  }

  /** The next junction along a road, and whether the road leads anywhere at all. */
  private scan(axis: Axis, line: number, dir: Way, s: number): { next: Omit<Ahead, 'exit' | 'go'> | null; leads: boolean } {
    let from = s;
    for (let hop = 0; hop < 3; hop++) {
      const run = this.runAt(axis, line, from + dir * 0.02);
      if (!run) return { next: null, leads: false };
      const { junctions } = axis === 'x' ? this.roads(from + dir * 0.02, line) : this.roads(line, from + dir * 0.02);
      const next = junctions
        .filter((j) => (axis === 'x' ? j.z : j.x) === run.line)
        .map((j) => (axis === 'x' ? { j, at: j.x, half: j.hx } : { j, at: j.z, half: j.hz }))
        .filter((q) => (q.at - s) * dir > q.half)
        .sort((a, b) => (a.at - b.at) * dir)[0];
      if (next) return { next, leads: true };
      from = dir > 0 ? run.to : run.from;
      // It only carries on where the neighbouring tile takes it over.
      if (Math.abs(from / CHUNK_METRES - Math.round(from / CHUNK_METRES)) > 1e-6) return { next: null, leads: false };
    }
    return { next: null, leads: true };
  }

  private exits(car: Pick<Car, 'axis' | 'dir'>, j: Junction): Exit[] {
    const [hx, hz] = ways(car.axis, car.dir);
    const out: Exit[] = [];
    for (const [turn, x, z] of [
      ['on', hx, hz],
      ['right', -hz, hx],
      ['left', hz, -hx],
    ] as const) {
      const axis: Axis = x ? 'x' : 'z';
      const dir = (x || z) as Way;
      const open = axis === 'x' ? (dir > 0 ? j.arms.e : j.arms.w) : dir > 0 ? j.arms.s : j.arms.n;
      if (!open) continue;
      const line = axis === 'x' ? j.z : j.x;
      const edge = (axis === 'x' ? j.x : j.z) + dir * (axis === 'x' ? j.hx : j.hz);
      const kind = axis === 'x' ? j.across : j.down;
      if (kind.speed > 0 && lanesOf(kind).some((l) => l.dir === dir) && this.scan(axis, line, dir, edge).leads)
        out.push({ turn, axis, dir, line, kind });
    }
    return out;
  }

  /** Look up the next corner and decide where to go there. */
  private planAhead(car: Car): void {
    const { next } = this.scan(car.axis, car.line, car.dir, car.s);
    car.ahead = null;
    car.waited = 0;
    if (!next) return;
    const exits = this.exits(car, next.j);
    const weight = (e: Exit) => (e.turn === 'on' ? 3 : 1) * (e.kind.main ? 2 : 1);
    let pick = this.roll() * exits.reduce((n, e) => n + weight(e), 0);
    const exit = exits.find((e) => (pick -= weight(e)) <= 0) ?? exits[0] ?? null;
    car.ahead = { ...next, exit, go: false };
    if (exit?.turn === 'left') car.want = laneFor(car.kind, car.dir, 'inner');
    else if (exit?.turn === 'right') car.want = laneFor(car.kind, car.dir, 'outer');
  }

  private place(car: Car): void {
    if (car.arc) {
      const { p, len, done } = car.arc;
      const t = Math.min(1, done / len);
      const u = 1 - t;
      const [a, b, c] = p as [[number, number], [number, number], [number, number]];
      car.x = u * u * a[0] + 2 * u * t * b[0] + t * t * c[0];
      car.z = u * u * a[1] + 2 * u * t * b[1] + t * t * c[1];
      const [dx, dz] = [u * (b[0] - a[0]) + t * (c[0] - b[0]), u * (b[1] - a[1]) + t * (c[1] - b[1])];
      if (dx || dz) car.yaw = Math.atan2(dx, dz);
      return;
    }
    const at = onRoad({ axis: car.axis, line: car.line }, car.s, car.off);
    car.x = at.x;
    car.z = at.z;
    // Leans into a lane change.
    const drift = Math.max(-0.16, Math.min(0.16, (car.want - car.off) * 0.12)) * Math.min(1, car.speed / 4);
    car.yaw = laneYaw(car.axis, car.dir) - drift * car.dir;
  }

  /** The way ahead of the middle of a car, `m` metres on. */
  private along(car: Car, m: number): [number, number] {
    if (car.arc) {
      const { p, len, done } = car.arc;
      const left = len - done;
      if (m <= left) {
        const t = (done + m) / len;
        const u = 1 - t;
        const [a, b, c] = p as [[number, number], [number, number], [number, number]];
        return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
      }
      const [hx, hz] = ways(car.arc.exit.axis, car.arc.exit.dir);
      const end = p[2]!;
      return [end[0] + hx * (m - left), end[1] + hz * (m - left)];
    }
    const at = onRoad({ axis: car.axis, line: car.line }, car.s + car.dir * m, m > 6 ? car.want : car.off);
    return [at.x, at.z];
  }

  /** Metres of clear road, from its bumper, and how fast what ends it moves away. */
  private clear(car: Car, carIdx: number, others: readonly RoadUser[], bodies: readonly RoadUser[]): { gap: number; away: number } {
    const reach = 7 + (car.speed * car.speed) / (2 * BRAKE);
    const halfD = car.d * 0.5;
    const halfW = car.w * 0.5;
    const pad = reach + 8;
    const straight = car.arc === null;
    const fx = straight ? (car.axis === 'x' ? car.dir : 0) : 0;
    const fz = straight ? (car.axis === 'z' ? car.dir : 0) : 0;
    const rx = -fz;
    const rz = fx;
    const latLimit = halfW + Math.abs(car.want - car.off) + 0.65;
    const near = this.nearBuf;
    near.length = 0;
    const pushIfNear = (o: RoadUser) => {
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      if (straight) {
        const oRad = Math.max(o.r, (o.d ?? 0) * 0.5) + 0.35;
        const fwd = dx * fx + dz * fz;
        if (fwd + oRad < halfD || fwd - oRad > halfD + reach) return;
        const lat = Math.abs(dx * rx + dz * rz);
        if (lat - oRad > latLimit) return;
      } else if (Math.abs(dx) >= pad || Math.abs(dz) >= pad) return;
      const yaw = o.yaw ?? 0;
      near.push({
        x: o.x,
        z: o.z,
        r: o.r,
        long: Math.max(0, (o.d ?? 0) * 0.5 - o.r),
        ux: Math.sin(yaw),
        uz: Math.cos(yaw),
        speed: o.speed ?? 0,
        left: o.left,
      });
    };
    for (let i = 0; i < others.length; i++) {
      const o = others[i]!;
      if (car.round && o.left && Math.hypot(o.x - car.round.x, o.z - car.round.z) < 1) continue;
      pushIfNear(o);
    }
    for (let i = 0; i < bodies.length; i++) {
      if (i !== carIdx) pushIfNear(bodies[i]!);
    }
    if (near.length) {
      const carSin = Math.sin(car.yaw);
      const carCos = Math.cos(car.yaw);
      const maxM = halfD + reach;
      for (let m = halfD + 0.3; m < maxM; m += 0.7) {
        const [px, pz] = this.along(car, m);
        for (let ni = 0; ni < near.length; ni++) {
          const o = near[ni]!;
          const k = Math.max(-o.long, Math.min(o.long, (px - o.x) * o.ux + (pz - o.z) * o.uz));
          if (Math.hypot(px - o.x - o.ux * k, pz - o.z - o.uz * k) > halfW + o.r + 0.15) continue;
          // Far enough from something left there to pull out round it.
          return { gap: m - halfD - (o.left ? 2.6 : 0), away: Math.max(0, o.speed * (o.ux * carSin + o.uz * carCos)) };
        }
      }
    }
    return { gap: Infinity, away: 0 };
  }

  /** Whether a car may drive into the junction it has reached. */
  private mayGo(car: Car): boolean {
    const { j, exit } = car.ahead!;
    if (!exit) return false;
    const mine = car.axis === 'x' ? j.across : j.down;
    const other = car.axis === 'x' ? j.down : j.across;
    if (j.lights && lightFor(car.axis, this.seconds) !== 'green') return false;
    const patient = car.waited < 25;
    const out = laneYaw(exit.axis, exit.dir);
    for (const o of this.list) {
      if (o === car) continue;
      const inside = o.arc?.j === j || (o.ahead?.j === j && o.ahead.go);
      const [axis, dir, its] = o.arc?.j === j ? [o.arc.from, o.arc.fromDir, o.arc.exit] : [o.axis, o.dir, o.ahead?.exit];
      if (inside && its) {
        if (axis === car.axis && dir === car.dir) continue;
        const sameWay =
          Math.abs(Math.cos(laneYaw(its.axis, its.dir)) - Math.cos(out)) + Math.abs(Math.sin(laneYaw(its.axis, its.dir)) - Math.sin(out)) < 0.1;
        if (
          axis === car.axis ? sameWay || (exit.turn === 'left') !== (its.turn === 'left') : sameWay || (exit.turn !== 'right' && its.turn !== 'right')
        )
          return false;
      } else if (o.ahead?.j === j && patient) {
        // Give way: turning left to oncoming traffic, and from a side street to the main road.
        const gap = Math.abs(o.ahead.at - o.s) - o.ahead.half;
        const soon = o.speed > 1.5 && gap < o.speed * 4 + 5;
        if (!soon) continue;
        const oncoming = o.axis === car.axis && o.dir !== car.dir;
        if (exit.turn === 'left' && oncoming && o.ahead.exit?.turn !== 'left') return false;
        if (!j.lights && !mine.main && other.main && o.axis !== car.axis) return false;
      }
    }
    // Never stop in the middle: there must be room on the far side.
    const edge = (exit.axis === 'x' ? j.x : j.z) + exit.dir * (exit.axis === 'x' ? j.hx : j.hz);
    const lane = this.exitLane(car, exit);
    return !this.list.some((o) => {
      if (o === car || o.arc || o.axis !== exit.axis || o.dir !== exit.dir || Math.abs(o.line - exit.line) > 0.01 || Math.abs(o.off - lane) > 1.6)
        return false;
      const past = (o.s - edge) * exit.dir;
      return past > -1 && past < 11 && o.speed < 2;
    });
  }

  private exitLane(car: Car, exit: Exit): number {
    return laneFor(exit.kind, exit.dir, exit.turn === 'left' ? 'inner' : exit.turn === 'right' ? 'outer' : car.off);
  }

  private enter(car: Car): void {
    const { j, exit } = car.ahead!;
    const off = this.exitLane(car, exit!);
    const from = onRoad({ axis: car.axis, line: car.line }, car.s, car.off);
    const edge = (exit!.axis === 'x' ? j.x : j.z) + exit!.dir * (exit!.axis === 'x' ? j.hx : j.hz);
    const to = onRoad({ axis: exit!.axis, line: exit!.line }, edge, off);
    const mid: [number, number] =
      exit!.turn === 'on' ? [(from.x + to.x) / 2, (from.z + to.z) / 2] : car.axis === 'x' ? [to.x, from.z] : [from.x, to.z];
    const p: [number, number][] = [[from.x, from.z], mid, [to.x, to.z]];
    let len = 0;
    let last = p[0]!;
    for (let i = 1; i <= 12; i++) {
      const [t, u] = [i / 12, 1 - i / 12];
      const q: [number, number] = [0, 1].map((k) => u * u * p[0]![k]! + 2 * u * t * p[1]![k]! + t * t * p[2]![k]!) as [number, number];
      len += Math.hypot(q[0] - last[0], q[1] - last[1]);
      last = q;
    }
    car.arc = { p, len: Math.max(0.1, len), done: 0, j, from: car.axis, fromDir: car.dir, exit: exit!, off };
    car.ahead = null;
  }

  private drive(car: Car, carIdx: number, dt: number, others: readonly RoadUser[], bodies: readonly RoadUser[]): void {
    let most = car.kind.speed * car.temper * this.pace;
    if (car.arc && car.arc.exit.turn !== 'on') most = Math.min(most, car.arc.exit.turn === 'left' ? 5.5 : 4.2);
    if (!car.arc) this.goRound(car, others);
    if (car.round) most = Math.min(most, Math.abs(car.off - car.want) > 0.5 ? 1.8 : 3.5);
    const { gap, away } = this.clear(car, carIdx, others, bodies);
    if (gap < Infinity) most = Math.min(most, Math.sqrt(away * away + 2 * BRAKE * Math.max(0, gap - 1.6)));
    const a = car.ahead;
    // A narrower road takes over ahead: be in the inner lane by then.
    if (!a && !car.arc) {
      const on = this.runAt(car.axis, car.line, car.s);
      const edge = on ? (on.to < car.s + 1 || car.dir < 0 ? on.from : on.to) : car.s;
      const then = Math.abs(edge - car.s) < 85 ? this.runAt(car.axis, car.line, edge + car.dir * 0.5) : null;
      if (on && then && lanesOf(then.kind).length < lanesOf(on.kind).length) {
        car.want = laneFor(car.kind, car.dir, 'inner');
        const left = Math.abs(edge - car.s) - 24;
        if (Math.abs(car.off - car.want) > 0.6) most = Math.min(most, Math.max(2.5, left / 5));
      }
    }
    if (a && !car.arc) {
      const toBox = Math.abs(a.at - car.s) - a.half;
      const toStop = toBox - (a.j.across.city && a.j.down.city ? STOP_BACK : 1) - car.d / 2;
      if (!a.go && toStop < (car.speed * car.speed) / (2 * BRAKE) + 5) {
        // Too close to stop at amber: carry on.
        a.go = toStop > -1.5 && this.mayGo(car);
        if (car.speed < 0.5) car.waited += dt;
      }
      if (!a.go) most = Math.min(most, Math.sqrt(2 * BRAKE * Math.max(0, toStop)));
      else if (a.exit!.turn !== 'on') most = Math.min(most, Math.sqrt((a.exit!.turn === 'left' ? 30 : 17) + 2 * BRAKE * Math.max(0, toBox)));
    } else if (!a && !car.arc && !this.runAt(car.axis, car.line, car.s + car.dir * 12)) most = Math.min(most, 1);
    const hurry = most > car.speed ? 2.4 : Math.max(BRAKE * 1.3, (car.speed - most) * 5);
    car.speed += Math.max(-hurry * dt, Math.min(hurry * dt, most - car.speed));
    if (car.speed < 0.02) car.speed = 0;
    let go = car.speed * dt;

    if (car.arc) {
      car.arc.done += go;
      if (car.arc.done < car.arc.len) return;
      const { exit, off, len, done, p } = car.arc;
      Object.assign(car, { axis: exit.axis, dir: exit.dir, line: exit.line, kind: exit.kind, off, want: off, arc: null });
      car.s = (exit.axis === 'x' ? p[2]![0] : p[2]![1]) + exit.dir * (done - len);
      this.planAhead(car);
      return;
    }
    // Whatever else it wants, first past this.
    if (car.round) {
      car.want = car.round.off;
      car.off += Math.max(-1, Math.min(1, (car.want - car.off) * 3)) * Math.min(1, car.speed) * 1.2 * dt;
    } else if (car.off !== car.want && Math.abs(car.want - car.off) > 0.01) {
      // Change lanes only next to a gap.
      const beside = this.list.some(
        (o) =>
          o !== car &&
          !o.arc &&
          o.axis === car.axis &&
          o.dir === car.dir &&
          Math.abs(o.line - car.line) < 0.01 &&
          Math.abs(o.s - car.s) < 8 &&
          Math.abs(o.off - car.want) < 1.6 &&
          Math.abs(o.off - car.off) > 1.2,
      );
      const near = a ? Math.abs(a.at - car.s) - a.half < 14 : false;
      if (!beside && !near) car.off += Math.max(-1, Math.min(1, (car.want - car.off) * 3)) * Math.min(1, car.speed / 5) * 1.3 * dt;
      else if (near) {
        // Missed the lane for it: go on straight instead, if there is a way on.
        car.want = laneFor(car.kind, car.dir, car.off);
        car.off += Math.max(-1, Math.min(1, (car.want - car.off) * 3)) * Math.min(1, car.speed / 5) * 1.3 * dt;
        if (a && !a.go && Math.abs(car.want - laneFor(car.kind, car.dir, a.exit?.turn === 'left' ? 'inner' : 'outer')) > 0.1 && a.exit?.turn !== 'on')
          a.exit = this.exits(car, a.j).find((e) => e.turn === 'on') ?? a.exit;
      }
    }
    if (a) {
      const toBox = Math.abs(a.at - car.s) - a.half;
      if (a.go && go >= toBox) {
        car.s += car.dir * toBox;
        go -= toBox;
        this.enter(car);
        car.arc!.done = go;
        return;
      }
    }
    car.s += car.dir * go;
    // Another kind of road took over at a tile border.
    const run = this.runAt(car.axis, car.line, car.s);
    if (run && run.kind !== car.kind) {
      car.kind = run.kind;
      car.want = laneFor(run.kind, car.dir, car.off);
    }
  }

  /** Kept somewhere, or in company: whoever is at the player's place can't be at a wheel as well. */
  private elsewhere(c: Character): boolean {
    const here = this.world.characters[this.world.playerId]?.location;
    return !!stayingPut(c, this.world.time) || (c.location === here && here !== STREET);
  }

  /** Somebody of age who isn't in another car, at work on a wall, or kept somewhere. */
  private freeDriver(): string | undefined {
    const taken = this.activeDriverIds();
    const candidates = Object.values(this.world.characters)
      .filter(
        (c) =>
          !c.isPlayer &&
          !isStaff(c.id) &&
          !this.elsewhere(c) &&
          !taken.has(c.id) &&
          !drawingNow(this.world, c.id) &&
          (typeof c.age !== 'number' || c.age >= 18),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const driverHash = Math.imul(this.nextId ^ (this.world.seed || 1), 2654435761) >>> 0;
    return candidates[driverHash % Math.max(1, candidates.length)]?.id;
  }

  private spawn(x: number, z: number, nearest: number, minGap = 13): void {
    const span = CHUNK_METRES;
    const runs: RoadRun[] = [];
    for (let cz = Math.floor((z - FAR) / span); cz <= Math.floor((z + FAR) / span); cz++)
      for (let cx = Math.floor((x - FAR) / span); cx <= Math.floor((x + FAR) / span); cx++)
        runs.push(...this.roads((cx + 0.5) * span, (cz + 0.5) * span).runs.filter((r) => r.kind.speed > 0 && lanesOf(r.kind).length));
    if (!runs.length) return;
    const weight = (r: RoadRun) => (r.to - r.from) * (r.kind.main ? (r.kind.city ? 3 : 0.8) : 1);
    let pick = this.roll() * runs.reduce((n, r) => n + weight(r), 0);
    const run = runs.find((r) => (pick -= weight(r)) <= 0) ?? runs[0]!;
    const lanes = lanesOf(run.kind);
    const lane = lanes[Math.floor(this.roll() * lanes.length)]!;
    const s = run.from + this.roll() * (run.to - run.from);
    if (!run.spans.some((q) => s > q.from + 11 && s < q.to - 11)) return;
    const at = onRoad(run, s, lane.at);
    const far = Math.hypot(at.x - x, at.z - z);
    if (far < nearest || far > FAR || !this.scan(run.axis, run.line, lane.dir, s).leads) return;
    if (this.list.some((o) => Math.hypot(o.x - at.x, o.z - at.z) < minGap)) return;
    const mode = trafficModeOf(this.world);
    // Carts come in from all round with carters of their own.
    const driver = mode === 'medieval-cart' ? undefined : this.freeDriver();
    const look = Math.floor(this.roll() * 1e6);
    const cart = mode === 'medieval-cart' ? roadCartOf(look) : null;
    const car: Car = {
      id: this.nextId++,
      ...at,
      yaw: laneYaw(run.axis, lane.dir),
      speed: run.kind.speed * (cart ? cartPace(cart) : 0.7),
      w: 1.8,
      d: cart ? cartLength(cart) : horseDrawn(mode, look) ? CARRIAGE : 4.1,
      look,
      ...(driver ? { driverId: driver } : {}),
      axis: run.axis,
      dir: lane.dir,
      line: run.line,
      kind: run.kind,
      off: lane.at,
      want: lane.at,
      s,
      ahead: null,
      arc: null,
      temper: (0.85 + this.roll() * 0.25) * (cart ? cartPace(cart) : 1),
      waited: 0,
    };
    this.planAhead(car);
    this.list.push(car);
  }

  /** Move everything on by `dt` seconds. `others` are the people and vehicles cars must mind. */
  step(
    dt: number,
    at: { x: number; z: number },
    others: readonly RoadUser[],
    hour: number,
    /** Whether something knocked aside has room there. */
    fits: (car: TrafficCar, x: number, z: number, yaw: number) => boolean = () => true,
  ): void {
    const step = Math.min(0.1, Math.max(0, dt));
    this.tiles.clear();
    this.seconds += step;
    this.pace = roadPace(this.world);
    // Whoever has to be somewhere else is not at the wheel as well.
    for (const c of this.list) {
      const who = c.driverId ? this.world.characters[c.driverId] : undefined;
      if (!who || !this.elsewhere(who)) continue;
      const other = this.freeDriver();
      if (other) c.driverId = other;
      else delete c.driverId;
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]!;
      const far = Math.hypot(c.x - at.x, c.z - at.z);
      if (far > GONE || (far > 60 && !c.arc && !this.runAt(c.axis, c.line, c.s))) this.list.splice(i, 1);
    }
    const mode = trafficModeOf(this.world);
    const slow = mode === 'steam-carriage' || mode === 'steampunk' || mode === 'arcane';
    // Carts are slow: it takes more of them for one to come by as often.
    const cap = mode === 'medieval-cart' ? 18 : slow ? 9 : mode === 'solarpunk' ? 18 : MOST;
    const minGap = slow ? 22 : mode === 'solarpunk' || mode === 'medieval-cart' ? 16 : 13;
    const want = Math.round(cap * busyness(hour));
    // Arriving somewhere, the roads are already busy; after that, cars only ever drive in from out of sight.
    const arrived = !this.seen || Math.hypot(this.seen.x - at.x, this.seen.z - at.z) > 60;
    this.seen = { x: at.x, z: at.z };
    for (let i = 0; i < (arrived ? want * 8 : 4) && this.list.length < want; i++) this.spawn(at.x, at.z, arrived ? 14 : NEAR, minGap);
    if (this.list.length > want + 2) {
      const i = this.list.findIndex((c) => Math.hypot(c.x - at.x, c.z - at.z) > NEAR);
      if (i >= 0) this.list.splice(i, 1);
    }
    const bodies = this.bodiesBuf;
    bodies.length = this.list.length;
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i]!;
      const b = bodies[i];
      if (b) {
        b.x = c.x;
        b.z = c.z;
        b.r = c.w * 0.5;
        b.d = c.d;
        b.yaw = c.yaw;
        b.speed = c.speed;
      } else {
        bodies[i] = { x: c.x, z: c.z, r: c.w * 0.5, d: c.d, yaw: c.yaw, speed: c.speed };
      }
    }
    for (let i = 0; i < this.list.length; i++) {
      const car = this.list[i]!;
      if (!this.sliding(car, step, fits)) this.drive(car, i, step, others, bodies);
      this.place(car);
      if (car.knock) this.backOnTheRoad(car, car.knock, step);
      const b = bodies[i]!;
      b.x = car.x;
      b.z = car.z;
      b.yaw = car.yaw;
      b.speed = car.speed;
    }
  }

  /** How it moves right now, if it has been run into. */
  knockOf(id: number): Readonly<Knock> | undefined {
    return this.list.find((c) => c.id === id)?.knock;
  }
  /** Somebody has run into it: from now on it goes `v`, from `aside` of where it was. */
  knock(id: number, v: { vx: number; vz: number; spin: number }, aside: { x: number; z: number } = { x: 0, z: 0 }): void {
    const car = this.list.find((c) => c.id === id);
    if (!car) return;
    const was = car.knock ?? { x: 0, z: 0, yaw: 0 };
    car.knock = { x: was.x + aside.x, z: was.z + aside.z, yaw: was.yaw, ...v, daze: DAZE };
    car.speed = 0;
    car.x += aside.x;
    car.z += aside.z;
  }
  /** On locked wheels for as long as it slides, and a moment longer while the driver gets over it. */
  private sliding(car: Car, dt: number, fits: (car: TrafficCar, x: number, z: number, yaw: number) => boolean): boolean {
    const k = car.knock;
    if (!k || k.daze <= 0) return false;
    const speed = Math.hypot(k.vx, k.vz);
    if (speed > 0.05 || Math.abs(k.spin) > 0.05) {
      const next = { x: k.x + k.vx * dt, z: k.z + k.vz * dt, yaw: k.yaw + k.spin * dt };
      if (Math.hypot(next.x, next.z) < ASIDE && fits(car, car.x + next.x - k.x, car.z + next.z - k.z, car.yaw + next.yaw - k.yaw))
        Object.assign(k, next);
      else k.vx = k.vz = k.spin = 0;
      const left = Math.max(0, 1 - (LOCKED * dt) / Math.max(speed, 1e-3));
      k.vx *= left;
      k.vz *= left;
      k.spin = Math.sign(k.spin) * Math.max(0, Math.abs(k.spin) - 2.5 * dt);
    } else k.daze -= dt;
    car.speed = 0;
    return true;
  }
  /** Where it stands, and back into its lane as it drives on. */
  private backOnTheRoad(car: Car, k: NonNullable<Car['knock']>, dt: number): void {
    if (k.daze <= 0) {
      const far = Math.hypot(k.x, k.z);
      const left = far ? Math.max(0, 1 - (car.speed * 0.45 * dt) / far) : 0;
      k.x *= left;
      k.z *= left;
      k.yaw = Math.sign(k.yaw) * Math.max(0, Math.abs(k.yaw) - car.speed * 0.2 * dt);
      if (far < 0.02 && !k.yaw) {
        delete car.knock;
        return;
      }
    }
    car.x += k.x;
    car.z += k.z;
    car.yaw += k.yaw;
  }

  /** Something has been left standing in the lane: out round it when nobody is coming, and back. */
  private goRound(car: Car, others: readonly RoadUser[]): void {
    const across = (o: { x: number; z: number }) => (car.axis === 'x' ? o.z - car.line : car.line - o.x);
    const ahead = (o: { x: number; z: number }) => ((car.axis === 'x' ? o.x : o.z) - car.s) * car.dir;
    /** Half of what it takes up along the road, and across it. */
    const size = (o: RoadUser): [number, number] => {
      const [s, c] = [Math.abs(Math.sin(o.yaw ?? 0)), Math.abs(Math.cos(o.yaw ?? 0))];
      const [w, d] = [o.r, Math.max(o.r, (o.d ?? 0) / 2)];
      return car.axis === 'x' ? [d * s + w * c, d * c + w * s] : [d * c + w * s, d * s + w * c];
    };
    if (car.round) {
      const { x, z } = car.round;
      const it = others.find((o) => o.left && Math.hypot(o.x - x, o.z - z) < 1);
      if (it && ahead(it) > -(size(it)[0] + car.d / 2 + 0.6)) {
        car.want = car.round.off;
        return;
      }
      car.round = undefined;
      car.want = laneFor(car.kind, car.dir, car.dir * 1e-3);
    }
    const room = carriageWidth(car.kind) / 2 - car.w / 2;
    for (const o of others) {
      if (!o.left) continue;
      const [long, wide] = size(o);
      const gap = ahead(o) - long - car.d / 2;
      if (gap < -0.5 || gap > 13 || Math.abs(across(o) - car.off) > wide + car.w / 2 + 0.2) continue;
      if (car.ahead && Math.abs(car.ahead.at - car.s) - car.ahead.half < gap + long * 2 + car.d) return;
      const off = [-1, 1]
        .map((side) => across(o) + side * (wide + car.w / 2 + 0.35))
        .filter((q) => Math.abs(q) <= room)
        .sort((a, b) => Math.abs(a - car.off) - Math.abs(b - car.off))[0];
      if (off === undefined) return;
      const coming = this.list.some((c) => {
        if (c === car || c.axis !== car.axis || Math.abs(c.line - car.line) > 0.01 || Math.abs(c.off - off) > 1.9) return false;
        const far = (c.s - car.s) * car.dir;
        return far > -8 && far < (c.dir === car.dir ? 8 : 34);
      });
      if (coming) return;
      car.round = { x: o.x, z: o.z, off };
      car.want = off;
      return;
    }
  }

  /** The traffic lights around a point: one for each road into a junction, on its right. */
  signals(x: number, z: number, range: number): Signal[] {
    const out: Signal[] = [];
    for (let cz = Math.floor((z - range) / CHUNK_METRES); cz <= Math.floor((z + range) / CHUNK_METRES); cz++)
      for (let cx = Math.floor((x - range) / CHUNK_METRES); cx <= Math.floor((x + range) / CHUNK_METRES); cx++)
        for (const j of roadsOf(worldMapChunkDb.getChunk(this.world, cx, cz)).junctions) {
          if (!j.lights || Math.abs(j.x - x) > range || Math.abs(j.z - z) > range) continue;
          for (const p of signalPosts(j)) out.push({ ...p, light: lightFor(p.axis, this.seconds) });
        }
    return out;
  }
}

/** Where the lights of a junction stand: on the pavement, right of each road that comes in, at its stop line. */
export function signalPosts(j: Junction): { key: string; x: number; z: number; yaw: number; axis: Axis }[] {
  const out: ReturnType<typeof signalPosts> = [];
  for (const [axis, dir, open] of [
    ['x', 1, j.arms.w],
    ['x', -1, j.arms.e],
    ['z', 1, j.arms.n],
    ['z', -1, j.arms.s],
  ] as const) {
    if (!open) continue;
    const [mid, half, side] = axis === 'x' ? [j.x, j.hx, j.hz] : [j.z, j.hz, j.hx];
    const at = onRoad({ axis, line: axis === 'x' ? j.z : j.x }, mid - dir * (half + 3.4), dir * (side + 0.45));
    out.push({ key: `${j.x}:${j.z}:${axis}${dir}`, ...at, yaw: laneYaw(axis, dir === 1 ? -1 : 1), axis });
  }
  return out;
}

const running = new WeakMap<World, Traffic>();
/** The traffic of a running game, the same for every view of it. */
export function trafficOf(world: World): Traffic {
  let t = running.get(world);
  if (!t) running.set(world, (t = new Traffic(world, world.seed || 1)));
  return t;
}
