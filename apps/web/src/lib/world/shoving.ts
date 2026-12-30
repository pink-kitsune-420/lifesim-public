import {
  isAway,
  moveCargoVehicle,
  moveCart,
  moveRover,
  setTowedHitch,
  shoveCar,
  shovedCars,
  spotId,
  towedHitchOf,
  trafficOf,
  updateVehicle,
  vehiclesOf,
  type RoadUser,
  type TowedHitch,
  type TrafficCar,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { OpenWorld, OutdoorObject } from './open-world';
import { box } from './prop-parts';
import { boxesFor, bump, canShift, drawn, farFrom, holdsBack, holdsRound, paceOf, rolling, rounds, stands, touching, type Body } from './shove';
import { CARGO_PREFIX, ROVER_PREFIX, type LooseThing } from './street-things';
import type { StreetMover } from './street-traffic';
import type { RideSpec, RideState } from './vehicles';

// Vehicles out in the street that get in each other's way: run into, pushed or pulled by hand, or towed. Whatever
// stands is part of the street as always; what moves is kept here until it stands again, and then its place is saved.

/** The cars of other people along the street, among the loose things. */
export const STREET_CAR = 'street:';

const KILOS: Record<string, number> = {
  car: 1250,
  camper: 2300,
  bus: 9000,
  tram: 14000,
  stagecoach: 800,
  handcart: 70,
  'ox-cart': 320,
  'steam-wagon': 4200,
  lorry: 3400,
  hauler: 2600,
  digger: 1700,
  'surface-rover': 2400,
  'ley-carriage': 1100,
  bike: 85,
  ebike: 95,
  scooter: 80,
  skate: 70,
  moped: 160,
};
/** Things that roll as soon as somebody leans on them. */
const LOOSE_WHEELS = new Set(['handcart', 'ox-cart', 'cart', 'stagecoach']);
const kilos = (spec: RideSpec | undefined, id: string): number =>
  id === 'cart' ? 260 : spec ? (KILOS[spec.mode] ?? 260 * spec.w * spec.d) * (1 + (spec.loadDrag ?? 0) * 3) : KILOS.car!;

interface Known extends Body {
  thing?: LooseThing;
  car?: TrafficCar;
  /** Its picture lies along x: a quarter turn from the way it rolls. */
  turned: number;
}
interface Moving extends Known {
  thing: LooseThing;
  /** Seconds it has stood. */
  still: number;
}
/** What somebody has their hands on: at its front or its back, and how fast it goes. */
interface Hold {
  id: string;
  end: 1 | -1;
  speed: number;
}
/** What somebody can push and pull with, in newtons. */
export interface Force {
  push: number;
  pull: number;
}
/** What is hitched up behind, by which end, and to what. */
type Tow = TowedHitch;
/** A vehicle collision above threshold, emitted for audio and wear feedback. */
export interface BumpEvent {
  aId: string;
  bId: string;
  closing: number;
}
type Pose = { x: number; z: number; yaw: number };
const GRIP = 0.42;
/** From the back of one to the front of the other. */
const BAR = 0.95;
/** How near the back one has to be to hitch up. */
const HITCH_M = 2.4;
/** Two things on a bar can fold together this far. */
const FOLD = 1.25;

const round = (n: number) => Math.round(n * 100) / 100;
const shapeKey = (t: LooseThing) => t.key.replace(/:-?\d+\.\d+:-?\d+\.\d+/, '');

/** Whether something can be pushed about: on wheels, on land, wide enough to be in the way, and with no horse to hold it. */
export const shovable = (t: LooseThing): boolean => t.kind === 'vehicle' && !t.spec?.by && !t.spec?.air && !t.spec?.animal && t.w >= 1;
/** Whether it pushes what it runs into. Animals know better. */
export const shoves = (spec: RideSpec): boolean => !spec.by && !spec.air && !spec.animal && !spec.team && !spec.deck?.team;

export class Shoving {
  /** Goes up whenever something starts to move or comes to rest. */
  version = 0;
  hold: Hold | null = null;
  tow: Tow | null = null;
  private left: Tow | null = null;
  private readonly bumps: BumpEvent[] = [];
  private readonly moving = new Map<string, Moving>();
  private readonly bodies = new WeakMap<LooseThing, Known>();
  private readonly cars = new WeakMap<OutdoorObject, LooseThing>();
  private things: readonly LooseThing[] = [];
  private awayFor: unknown[] = [];
  private listed = 0;
  /** Something started or stopped since the things standing about were listed. */
  get stale(): boolean {
    return this.listed !== this.version;
  }

  constructor(
    private readonly game: Game,
    private readonly open: OpenWorld,
  ) {
    this.left = towedHitchOf(this.game.world, this.game.player.id);
  }

  /** Drain recorded high-enough-speed vehicle bumps since the last frame. */
  consumeBumps(): BumpEvent[] {
    if (!this.bumps.length) return [];
    return this.bumps.splice(0, this.bumps.length);
  }

  /** Re-sync pending saved tow hitch from world flags (after reload). */
  syncSavedHitch(): Tow | null {
    if (!this.tow) this.left = towedHitchOf(this.game.world, this.game.player.id);
    return this.tow ?? this.left;
  }

  /** What the player and others have standing about, as last listed. */
  setThings(things: readonly LooseThing[]): void {
    this.listed = this.version;
    this.things = things.filter(shovable);
  }
  isMoving(id: string): boolean {
    return this.moving.has(id);
  }
  body(id: string): Readonly<Body> | null {
    return this.moving.get(id) ?? null;
  }

  // What there is.

  private bodyOf(t: LooseThing): Known {
    let b = this.bodies.get(t);
    if (!b) {
      const turned = t.w > t.d && !t.spec ? Math.PI / 2 : 0;
      const [w, d] = turned ? [t.d, t.w] : [t.w, t.d];
      const loose = LOOSE_WHEELS.has(t.spec?.mode ?? t.id);
      b = { id: t.id, x: t.x, z: t.z, yaw: t.yawRad + turned, w, d, mass: kilos(t.spec, t.id), vx: 0, vz: 0, spin: 0, rolls: loose ? 1.1 : 2.2, thing: t, turned }; // prettier-ignore
      this.bodies.set(t, b);
    }
    return b;
  }
  private carThing(o: OutdoorObject, id = STREET_CAR + spotId(o.x, o.z)): LooseThing {
    let t = this.cars.get(o);
    if (!t) {
      t = { key: `${id}:${o.x.toFixed(1)}:${o.z.toFixed(1)}`, kind: 'vehicle', id, label: 'Parked car', x: o.x, y: o.y, z: o.z, yawRad: 0, w: o.w, d: o.d, h: o.h, parts: o.parts }; // prettier-ignore
      this.cars.set(o, t);
    }
    return t;
  }
  /** Those of other people that stand somewhere else than they were parked. */
  shoved(x: number, z: number): LooseThing[] {
    return Object.entries(shovedCars(this.game.world)).flatMap(([at, c]) => {
      const id = STREET_CAR + at;
      if (!isAway(this.game.world, c) || this.moving.has(id) || Math.abs(c.x - x) > 160 || Math.abs(c.z - z) > 160) return [];
      const o = this.open.carFrom(at);
      if (!o) return [];
      return [{ ...this.carThing(o, id), key: `${id}:${c.x.toFixed(1)}:${c.z.toFixed(1)}:${c.yaw}`, x: c.x, y: this.open.groundAt(c.x, c.z), z: c.z, yawRad: c.yaw }]; // prettier-ignore
    });
  }
  /** Take what has been pushed out of the street, and put back what its owner has fetched. */
  clearStreet(): void {
    const cars = shovedCars(this.game.world);
    const now = [cars, this.version, Math.floor(this.game.world.time / 30)];
    if (now.every((v, i) => v === this.awayFor[i])) return;
    this.awayFor = now;
    this.open.setAway(
      new Set([
        ...Object.keys(cars).filter((id) => isAway(this.game.world, cars[id]!)),
        ...[...this.moving.keys()].filter((id) => id.startsWith(STREET_CAR)).map((id) => id.slice(STREET_CAR.length)),
      ]),
    );
  }

  /** Everything on wheels near a point, but for one. */
  private near(x: number, z: number, but?: string): Known[] {
    const by = (b: { x: number; z: number }) => Math.abs(b.x - x) < 9 && Math.abs(b.z - z) < 9;
    const out: Known[] = [];
    for (const m of this.moving.values()) if (m.id !== but && by(m)) out.push(m);
    for (const t of this.things) if (t.id !== but && by(t) && !this.moving.has(t.id)) out.push(this.bodyOf(t));
    for (const o of this.open.parkedCars(x, z, 9)) {
      const t = this.carThing(o);
      if (t.id !== but && !this.moving.has(t.id)) out.push(this.bodyOf(t));
    }
    const traffic = trafficOf(this.game.world);
    for (const c of traffic.cars) {
      if (!by(c)) continue;
      const k = traffic.knockOf(c.id);
      const [vx, vz] = k ? [k.vx, k.vz] : [0, 0];
      const [sx, sz] = [Math.sin(c.yaw) * c.speed, Math.cos(c.yaw) * c.speed];
      out.push({ id: `car:${c.id}`, x: c.x, z: c.z, yaw: c.yaw, w: c.w, d: c.d, mass: 260 * c.d, vx: vx + sx, vz: vz + sz, spin: k?.spin ?? 0, rolls: 4, car: c, turned: 0 }); // prettier-ignore
    }
    return out;
  }
  /** Whether walls, trees and water leave room for it there. Whatever is already stuck may go any way out. */
  private fits(b: Body, to: Pose): boolean {
    const hits = (p: Pose) => rounds({ ...p, w: b.w, d: b.d }).some((q) => this.open.blocked(q.x, q.z, q.r));
    return this.open.besidesWheels(() => !hits(to) || hits(b));
  }
  private wake(b: Known): Known {
    if (!b.thing || this.moving.has(b.id)) return b;
    const m: Moving = { ...b, thing: b.thing, still: 0 };
    this.moving.set(b.id, m);
    this.version++;
    // The next to look finds it standing, wherever that is by then.
    Object.assign(b, { vx: 0, vz: 0, spin: 0 });
    return m;
  }
  /** Out of the way by this much, if there is room. */
  private giveWay(b: Known, dx: number, dz: number): boolean {
    const to = { x: b.x + dx, z: b.z + dz, yaw: b.yaw };
    if (!this.fits(b, to)) return false;
    if (b.car) {
      trafficOf(this.game.world).knock(b.car.id, { vx: b.vx, vz: b.vz, spin: b.spin }, { x: dx, z: dz });
      return true;
    }
    const { vx, vz, spin } = b;
    Object.assign(this.wake(b), { x: to.x, z: to.z, vx, vz, spin });
    return true;
  }
  /** `a` has gone into `b`: `b` gives way if it can be moved. Returns how far `a` has to back off instead. */
  private against(a: Body, b: Known): { x: number; z: number } | null {
    const hit = touching(a, b);
    if (!hit) return null;
    // Standing still it is as heavy as its brakes make it.
    const was = { vx: b.vx, vz: b.vz, spin: b.spin };
    const closing = bump(a, b, hit);
    if (closing >= 1.2) this.bumps.push({ aId: a.id, bId: b.id, closing });
    const goes = Math.hypot(b.vx, b.vz) > (this.moving.has(b.id) ? 0.1 : 0.25) || a.mass > b.mass * 0.4;
    if (goes && this.giveWay(b, hit.nx * hit.depth, hit.nz * hit.depth)) return null;
    // It stays: whatever ran into it is stopped, as far as it was going that way.
    if (this.moving.has(b.id)) Object.assign(b, { vx: 0, vz: 0, spin: 0 });
    else Object.assign(b, was);
    const into = a.vx * hit.nx + a.vz * hit.nz;
    if (into > 0) {
      a.vx -= into * hit.nx;
      a.vz -= into * hit.nz;
    }
    return { x: -hit.nx * hit.depth, z: -hit.nz * hit.depth };
  }

  // What happens.

  /** Move on whatever rolls by itself. `foot` is somebody standing in the street. */
  step(dt: number, foot: { x: number; z: number } | null): void {
    if (!this.moving.size) {
      if (this.open.rolling.length) this.open.rolling = [];
      return;
    }
    for (const m of [...this.moving.values()]) {
      if (m.id === this.hold?.id || m.id === this.tow?.id) {
        m.still = 0;
        continue;
      }
      const to = rolling(m, dt);
      const runsOver =
        !!foot && farFrom({ ...m, ...to }, foot.x, foot.z) < 0.36 && farFrom(m, foot.x, foot.z) > farFrom({ ...m, ...to }, foot.x, foot.z);
      if (!runsOver && this.fits(m, to)) Object.assign(m, to);
      else if (!runsOver && this.fits(m, { ...to, yaw: m.yaw })) Object.assign(m, { x: to.x, z: to.z, spin: 0 });
      else Object.assign(m, { vx: -m.vx * 0.15, vz: -m.vz * 0.15, spin: 0 });
      for (const n of this.near(m.x, m.z, m.id)) {
        const back = this.against(m, n);
        if (back && this.fits(m, { x: m.x + back.x, z: m.z + back.z, yaw: m.yaw })) Object.assign(m, { x: m.x + back.x, z: m.z + back.z });
      }
      m.still = stands(m) ? m.still + dt : 0;
      if (m.still > 0.25) this.rest(m);
    }
    this.open.rolling = [...this.moving.values()].flatMap((m) => boxesFor(m, m.thing.h));
  }

  /** One vehicle has driven to `next`: what it runs into gives way, or stops it. */
  meet(spec: RideSpec, from: RideState, next: RideState): RideState {
    const [sin, cos] = [Math.sin(next.yawRad), Math.cos(next.yawRad)];
    const slide = next.slide ?? 0;
    const me: Body = {
      id: 'me',
      x: next.x,
      z: next.z,
      yaw: next.yawRad,
      w: spec.w,
      d: spec.d,
      mass: kilos(spec, '') + (this.tow ? (this.moving.get(this.tow.id)?.mass ?? 0) : 0),
      vx: sin * next.speed + cos * slide,
      vz: cos * next.speed - sin * slide,
      spin: 0,
      rolls: 0,
    };
    let met = false;
    for (const n of this.near(me.x, me.z, this.tow?.id)) {
      if (!touching(me, n)) continue;
      met = true;
      const back = this.against(me, n);
      if (!back) continue;
      const free = !this.open.besidesWheels(() => this.open.blocked(me.x + back.x, me.z + back.z, spec.radius));
      Object.assign(me, free ? { x: me.x + back.x, z: me.z + back.z } : { x: from.x, z: from.z });
    }
    if (!met) return next;
    return { ...next, x: me.x, z: me.z, speed: me.vx * sin + me.vz * cos, ...(slide ? { slide: me.vx * cos - me.vz * sin } : {}) };
  }

  // By hand.

  /** What somebody at (x, z) could take hold of, and at which end. */
  inReach(x: number, z: number): { id: string; label: string; end: 1 | -1; x: number; z: number; need: number; braked: boolean } | null {
    const all = this.near(x, z).flatMap((b) => {
      if (!b.thing) return [];
      const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      const [side, along] = [(x - b.x) * c - (z - b.z) * s, (x - b.x) * s + (z - b.z) * c];
      const gap = Math.abs(along) - b.d / 2;
      if (Math.abs(side) > b.w / 2 + 0.15 || gap < 0 || gap > 1) return [];
      const end: 1 | -1 = along > 0 ? 1 : -1;
      return [
        {
          gap,
          id: b.id,
          label: b.thing.label,
          end,
          x: b.x + (s * end * b.d) / 2,
          z: b.z + (c * end * b.d) / 2,
          need: this.need(b),
          braked: b.id.startsWith(STREET_CAR),
        },
      ];
    });
    return all.sort((a, b) => a.gap - b.gap)[0] ?? null;
  }
  /** What it takes to move it: other people's cars stand with their brakes on, and nobody has the key. */
  private need(b: Known): number {
    return holdsBack(b.mass, b.id.startsWith(STREET_CAR) ? 'braked' : LOOSE_WHEELS.has(b.thing?.spec?.mode ?? b.id) ? 'rims' : 'tyres');
  }
  /** How much of their strength what they hold takes, 0 to 1 and over. */
  strain(force: Force): number {
    const m = this.hold && this.moving.get(this.hold.id);
    return m ? this.need(m) / Math.max(1, force.push) : 0;
  }
  take(id: string, end: 1 | -1, at: { x: number; z: number }): boolean {
    const b = this.near(at.x, at.z).find((q) => q.id === id);
    if (!b?.thing) return false;
    Object.assign(this.wake(b), { vx: 0, vz: 0, spin: 0 });
    this.hold = { id, end, speed: 0 };
    return true;
  }
  letGo(): void {
    const m = this.hold && this.moving.get(this.hold.id);
    if (m && this.hold) Object.assign(m, { vx: Math.sin(m.yaw) * this.hold.speed * 0.6, vz: Math.cos(m.yaw) * this.hold.speed * 0.6 });
    if (m?.id.startsWith(STREET_CAR)) Object.assign(m, { vx: 0, vz: 0 });
    this.hold = null;
  }
  /** Where the hands are, which way they face, and how fast they go: after leaning (x, z) into it for a moment. */
  heave(dt: number, x: number, z: number, force: Force): { x: number; z: number; yawRad: number; speed: number; moved: boolean } | null {
    const { hold } = this;
    const m = hold && this.moving.get(hold.id);
    if (!hold || !m) return null;
    const [s, c] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    const long = hold.end * (m.d / 2 + GRIP);
    const loose = LOOSE_WHEELS.has(m.thing.spec?.mode ?? m.id);
    const need = this.need(m);
    const [along, across] = [x * s + z * c, x * c - z * s];
    // Between the shafts they lean into it going forward; otherwise away from them is pushing and toward them is pulling.
    const might = (loose && hold.end > 0 ? along > 0 : along * hold.end < 0) ? force.push : force.pull;
    const most = paceOf(might, need);
    // Something heavy takes a while to get going, and to stop.
    const gains = Math.min(2.4, Math.max(0.12, (might - need) / m.mass));
    const want = along * most;
    const slows = Math.abs(want) < Math.abs(hold.speed) || want * hold.speed < 0;
    const by = (slows ? Math.min(2.4, gains + need / m.mass + 0.4) : gains) * dt;
    hold.speed += Math.max(-by, Math.min(by, want - hold.speed));
    // Two wheels swing round on the spot, and so does anything for whoever is strong enough. A car has to be steered.
    const swings = loose || m.mass < 200 || canShift(might, holdsRound(m.mass));
    const go = hold.speed * dt;
    const turn = swings ? ((across * most * 0.9) / long) * dt : (across * hold.speed * dt) / m.d;
    const hands = (p: Pose) => ({ x: p.x + Math.sin(p.yaw) * long, z: p.z + Math.cos(p.yaw) * long });
    const deep = (p: Pose) => this.near(m.x, m.z, m.id).reduce((n, o) => Math.max(n, touching({ ...m, ...p }, o)?.depth ?? 0), 0);
    const now = deep(m);
    const can = (p: Pose) => {
      const at = hands(p);
      return this.fits(m, p) && deep(p) <= now + 1e-4 && !this.open.besidesWheels(() => this.open.blocked(at.x, at.z, 0.28));
    };
    const to = [
      { x: m.x + s * go, z: m.z + c * go, yaw: m.yaw + turn },
      { x: m.x + s * go, z: m.z + c * go, yaw: m.yaw },
      { x: m.x, z: m.z, yaw: m.yaw + turn },
    ].find((p) => Math.abs(p.x - m.x) + Math.abs(p.z - m.z) + Math.abs(p.yaw - m.yaw) > 1e-6 && can(p));
    if (to) Object.assign(m, to);
    else hold.speed = 0;
    // Between the shafts one walks ahead of a cart; anything else is pushed or dragged facing it.
    const shafts = hold.end > 0 && loose;
    const yawRad = shafts || hold.end < 0 ? m.yaw : m.yaw + Math.PI;
    return { ...hands(m), yawRad, speed: to ? Math.max(Math.abs(hold.speed), Math.abs(turn * long) / dt) : 0, moved: !!to };
  }

  // Behind another.

  private hitchOf(spec: RideSpec, s: { x: number; z: number; yawRad: number }): { x: number; z: number } {
    const back = spec.d / 2 + BAR / 2;
    return { x: s.x - Math.sin(s.yawRad) * back, z: s.z - Math.cos(s.yawRad) * back };
  }
  /** What stands near enough behind to be hitched up. */
  toHitch(spec: RideSpec, state: RideState): { id: string; label: string; end: 1 | -1; x: number; z: number } | null {
    if (this.tow) return null;
    const h = this.hitchOf(spec, state);
    const ends = this.near(h.x, h.z).flatMap((b) =>
      b.thing
        ? ([1, -1] as const).map((end) => {
            const [x, z] = [b.x + (Math.sin(b.yaw) * end * b.d) / 2, b.z + (Math.cos(b.yaw) * end * b.d) / 2];
            return { id: b.id, label: b.thing!.label, end, x, z, far: Math.hypot(x - h.x, z - h.z), b };
          })
        : [],
    );
    const best = ends
      .filter((e) => e.far < HITCH_M && Math.abs(this.fold(spec, state, e.b)) < FOLD)
      // By the shafts or the bumper, sooner than backwards.
      .sort((a, b) => a.far - (a.end > 0 ? 0.8 : 0) - (b.far - (b.end > 0 ? 0.8 : 0)))[0];
    return best ? { id: best.id, label: best.label, end: best.end, x: best.x, z: best.z } : null;
  }
  /** How far it stands out of line with what goes before it. */
  private fold(spec: RideSpec, state: { x: number; z: number; yawRad: number }, b: Pose): number {
    const h = this.hitchOf(spec, state);
    const turn = Math.atan2(h.x - b.x, h.z - b.z) - state.yawRad;
    return Math.atan2(Math.sin(turn), Math.cos(turn));
  }
  hitch(spec: RideSpec, state: RideState, id: string, end: 1 | -1, persist = true): boolean {
    const b =
      this.near(state.x, state.z).find((q) => q.id === id) ??
      this.near(...(Object.values(this.hitchOf(spec, state)) as [number, number])).find((q) => q.id === id);
    if (!b?.thing) return false;
    const h = this.hitchOf(spec, state);
    const to = drawn(b, h.x, h.z, end * (b.d / 2 + BAR / 2));
    if (!this.fits(b, to)) return false;
    Object.assign(this.wake(b), to, { vx: 0, vz: 0, spin: 0 });
    this.tow = { id, end, behind: spec.mode };
    this.left = null;
    if (persist) setTowedHitch(this.game, this.game.player.id, this.tow);
    return true;
  }
  unhitch(): void {
    this.tow = this.left = null;
    setTowedHitch(this.game, this.game.player.id, null);
  }
  /** Whoever was driving got out: it stays on the bar, and comes along again when they drive on. */
  leave(): void {
    if (this.tow) this.left = this.tow;
    this.tow = null;
  }
  /** Back behind the wheel, with it still there behind. */
  resume(spec: RideSpec, state: RideState): void {
    const was = this.left ?? towedHitchOf(this.game.world, this.game.player.id);
    this.left = null;
    const it = was?.behind === spec.mode ? this.toHitch(spec, state) : null;
    if (was && it?.id === was.id) this.hitch(spec, state, it.id, was.end, false);
    else if (was && was.behind === spec.mode) this.left = was;
  }
  /** How much harder it is to go with that behind, on top of the load. */
  drag(spec: RideSpec): number {
    const m = this.tow && this.moving.get(this.tow.id);
    return m ? Math.min(0.3, (spec.loadDrag ?? 0) + (0.3 * m.mass) / (m.mass + kilos(spec, ''))) : (spec.loadDrag ?? 0);
  }
  /** What is hitched up comes along. False when it can't, and then nor can what pulls it. */
  follow(spec: RideSpec, next: RideState): boolean {
    const { tow } = this;
    const m = tow && this.moving.get(tow.id);
    if (!tow || !m) {
      this.tow = null;
      return true;
    }
    const h = this.hitchOf(spec, next);
    const to = drawn(m, h.x, h.z, tow.end * (m.d / 2 + BAR / 2));
    const [now, then] = [Math.abs(this.fold(spec, next, m)), Math.abs(this.fold(spec, next, to))];
    if ((then > FOLD && then >= now - 1e-6 && next.speed < 0) || !this.fits(m, to)) return false;
    // Nor may their corners meet in a tight bend.
    const front = { x: next.x, z: next.z, yaw: next.yawRad, w: spec.w, d: spec.d };
    const deep = touching(front, { ...m, ...to })?.depth ?? 0;
    if (deep > 0.03 && deep > (touching(front, m)?.depth ?? 0) - 1e-3 && then > 0.5) return false;
    const [vx, vz] = [Math.sin(next.yawRad) * next.speed, Math.cos(next.yawRad) * next.speed];
    const me: Body = { ...m, ...to, vx, vz, spin: 0, mass: m.mass + kilos(spec, '') };
    for (const n of this.near(to.x, to.z, m.id)) {
      const hit = touching(me, n);
      if (hit && hit.depth > (touching(m, n)?.depth ?? 0) + 1e-4 && this.against(me, n)) return false;
    }
    Object.assign(m, to, { vx: 0, vz: 0, spin: 0 });
    return true;
  }

  // What is left of it.

  private spotOf(m: Moving): Pose {
    return { x: round(m.x), z: round(m.z), yaw: round(m.yaw - m.turned) };
  }
  private save(m: Moving): void {
    const { game } = this;
    const spot = this.spotOf(m);
    // It counts as parked at whatever it stands in front of.
    const at = this.open.doorsNear(spot.x, spot.z, 60).find((d) => game.world.places[d.placeId])?.placeId;
    const who = game.player.id;
    if (m.id.startsWith(STREET_CAR)) shoveCar(game, m.id.slice(STREET_CAR.length), spot);
    else if (m.id.startsWith(CARGO_PREFIX)) moveCargoVehicle(game, m.id.slice(CARGO_PREFIX.length), spot, at);
    else if (m.id.startsWith(ROVER_PREFIX)) moveRover(game, m.id.slice(ROVER_PREFIX.length), spot, at);
    else if (m.id === 'cart') moveCart(game, who, spot, at);
    else if (vehiclesOf(game, who).some((v) => v.uid === m.id && !v.riding))
      updateVehicle(game, who, m.id, (v) => ({ ...v, ...(at ? { at } : {}), spot }));
  }
  private rest(m: Moving): void {
    this.save(m);
    this.moving.delete(m.id);
    this.version++;
  }
  /** Before the game is saved: everything counts as standing where it is just now. */
  record(): void {
    for (const m of this.moving.values()) this.save(m);
  }
  /** Nobody is looking any more: let everything come to rest where it is, keeping any saved hitch for reload. */
  settle(): void {
    if (this.tow) this.left = this.tow;
    this.hold = this.tow = null;
    for (const m of [...this.moving.values()]) this.rest(m);
  }

  /** What moves, for the views. */
  movers(): StreetMover[] {
    const out = [...this.moving.values()].map((m): StreetMover => {
      const { w, d, h, parts } = m.thing;
      return { id: `moved:${m.id}`, model: `moved:${shapeKey(m.thing)}`, x: m.x, y: this.open.groundAt(m.x, m.z), z: m.z, yawRad: m.yaw - m.turned, w, d, h, parts }; // prettier-ignore
    });
    const m = this.tow && this.moving.get(this.tow.id);
    if (m && this.tow) {
      const end = m.yaw + (this.tow.end > 0 ? 0 : Math.PI);
      const far = m.d / 2 + BAR / 2;
      const [x, z] = [m.x + Math.sin(end) * far, m.z + Math.cos(end) * far];
      out.push({ id: 'moved:bar', model: 'moved:bar', x, y: this.open.groundAt(x, z), z, yawRad: end, w: 0.2, d: BAR + 0.5, h: 0.6, parts: TOWBAR });
    }
    return out;
  }
  /** What stands about on the road for others to go round, or moves there. */
  roadUsers(out: RoadUser[]): void {
    for (const m of this.moving.values())
      out.push({ x: m.x, z: m.z, r: m.w / 2, d: m.d, yaw: m.yaw, speed: 0, ...(m.still ? { left: true as const } : {}) });
    for (const t of this.things) {
      if (this.moving.has(t.id)) continue;
      const b = this.bodyOf(t);
      out.push({ x: b.x, z: b.z, r: b.w / 2, d: b.d, yaw: b.yaw, left: true });
    }
  }
  /** A car in the traffic slides as far as walls let it. */
  readonly hasRoom = (c: TrafficCar, x: number, z: number, yaw: number): boolean =>
    this.fits({ id: '', x: c.x, z: c.z, yaw: c.yaw, w: c.w, d: c.d, mass: 1, vx: 0, vz: 0, spin: 0, rolls: 0 }, { x, z, yaw });
}

const TOWBAR = [box(0, 0.42, 0, 0.08, 0.08, BAR + 0.4, '#4b4f55'), box(0, 0.36, -BAR / 2 - 0.12, 0.26, 0.16, 0.12, '#33363b'), box(0, 0.36, BAR / 2 + 0.12, 0.2, 0.18, 0.14, '#33363b')]; // prettier-ignore
