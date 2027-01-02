import { animalAt, animalsOf, bondOf, kindOf, METRES_PER_UNIT, worldMapChunkDb, type Animal } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { ANIMAL_SIZE, animalShape, STILL, strideOf, tack, type AnimalBody, type AnimalPose, type AnimalShape } from './animal-body';
import type { OpenWorld } from './open-world';
import { onDeckToWorld } from './decks';
import { besideBoxes } from './fallen-pieces';
import { hashText } from './prop-parts';
import { harness, type Team } from './teams';
import { teamOf, waitsHitched, type RideSpec, type RideState } from './vehicles';
import type { InteriorZone, WorldActorState } from './world-controller';
import type { WorldAABB } from './world-interfaces';

type Point = { x: number; z: number };

/** An animal as every view draws it. */
export interface AnimalSeen {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  w: number;
  h: number;
  d: number;
  shape: AnimalShape;
  ridden: boolean;
  /** In harness, and what to. */
  pulls?: string;
}

interface Beast {
  id: string;
  body: AnimalBody;
  coat: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  goal: Point & { yaw?: number };
  /** Where the game last wanted it, before it stepped aside for anyone. */
  given: Point;
  /** Keeping up with someone. */
  with: boolean;
  pose: AnimalPose;
  speed: number;
  /** Seconds spent standing. */
  still: number;
  /** Seconds left of being petted, fed or brushed. */
  held: number;
  /** Off after a stick. */
  fetch: { out: Point; stage: 'out' | 'back' } | null;
  seed: number;
  saddled: boolean;
  /** Waiting in harness. */
  team?: Team | undefined;
  /** Given up on a goal it can't get to. */
  stuck: number;
  /** Out of the way of something that falls, for so many seconds yet. */
  flees?: (Point & { left: number }) | undefined;
}

const PACES: Record<AnimalBody, readonly [walk: number, run: number]> = {
  dog: [1.7, 6.2],
  horse: [1.6, 8],
  cow: [0.9, 3.2],
  sheep: [0.9, 3.8],
  hen: [0.55, 2.6],
  lope: [1.7, 8.4],
  tuft: [0.7, 2.6],
  nib: [1.4, 5],
};
/** Room each needs to pass. */
const ROOM: Record<AnimalBody, number> = { dog: 0.22, horse: 0.45, cow: 0.5, sheep: 0.3, hen: 0.16, lope: 0.45, tuft: 0.36, nib: 0.16 };
/** Those that keep close, sit down beside you and are pleased about it. */
const PETS: ReadonlySet<AnimalBody> = new Set(['dog', 'nib']);
const SIGHT = 80;
/** Game minutes an animal spends on one patch of grass. */
const PATCH = 9;

const turnTo = (from: number, to: number, most: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};
const ease = (now: number, to: number, dt: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));

/** Move the legs by as far as it went. */
export function gaitOn(pose: AnimalPose, body: AnimalBody, speed: number, metres: number, dt: number): void {
  const [walk, run] = PACES[body];
  const pace = speed < 0.05 ? 0 : speed <= walk ? Math.max(0.55, speed / walk) : 1 + Math.min(1, (speed - walk) / (run * 0.75 - walk));
  pose.pace = ease(pose.pace, pace, dt, 7);
  pose.stride = (pose.stride + metres / strideOf(body, Math.max(0.6, pose.pace)) + 1000) % 1000;
}
/** How far to move from (x, z) to be clear of an animal's body. */
export function outOfBody(body: AnimalBody, bx: number, bz: number, yaw: number, x: number, z: number): Point | null {
  const { w, d } = ANIMAL_SIZE[body];
  const half = d * 0.3;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const along = Math.max(-half, Math.min(half, (x - bx) * sin + (z - bz) * cos));
  const [ox, oz] = [x - (bx + sin * along), z - (bz + cos * along)];
  const off = Math.hypot(ox, oz);
  const need = w / 2 + 0.24;
  if (off >= need || off < 1e-4) return null;
  return { x: (ox / off) * (need - off), z: (oz / off) * (need - off) };
}

export interface HerdScene {
  zone: InteriorZone;
  outside: boolean;
  open: OpenWorld;
  me: WorldActorState;
  people: readonly WorldActorState[];
  ride: { spec: RideSpec; state: RideState } | null;
  /** The cart one of them stands before while nobody drives. Asked only for those in harness. */
  hitched?: (id: string) => { spec?: RideSpec; x: number; z: number; yawRad: number } | null;
  /** Game time to the fraction of a minute. */
  now: number;
  /** What fallen furniture takes up. */
  lies?: readonly WorldAABB[];
}

/**
 * The animals around the player, moving. The game says where each belongs and who it is with; where exactly it
 * grazes follows from the time, so it is found in the same place in every view and after loading.
 */
export class AnimalsAround {
  private readonly beasts = new Map<string, Beast>();
  private zoneId = '';
  private t = 0;
  private readonly spots = new Map<string, { at: Point; area?: { minX: number; maxX: number; minZ: number; maxZ: number } } | null>();
  private version = -1;

  constructor(private readonly game: Game) {}

  /** Where the animals of a place are when it is out of doors, without building streets far away. */
  private ground(open: OpenWorld, placeId: string, me: Point) {
    if (open.version !== this.version) {
      this.version = open.version;
      this.spots.clear();
    }
    let g = this.spots.get(placeId);
    if (g === undefined) {
      const far = worldMapChunkDb.placeWorldCoords(this.game.world, placeId);
      if (!far) this.spots.set(placeId, (g = null));
      else {
        if (Math.hypot(far.x * METRES_PER_UNIT - me.x, far.y * METRES_PER_UNIT - me.z) > SIGHT + 40) return null;
        const door = open.doorOf(placeId);
        this.spots.set(placeId, (g = door ? { at: { x: door.x, z: door.z }, ...(door.area ? { area: door.area } : {}) } : null));
      }
    }
    return g;
  }

  /** The patch an animal is on at a time of day: its own, but near the rest of the herd. */
  private patch(a: Animal, seed: number, open: OpenWorld, me: Point, now: number, room: number): (Point & { yaw: number }) | null {
    if (a.spot) return { ...a.spot, ...open.nearestFree(a.spot.x, a.spot.z, room) };
    const g = this.ground(open, a.at, me);
    if (!g) return null;
    const slot = Math.floor((now + (seed % PATCH)) / PATCH);
    const roll = (salt: string) => (hashText(`${a.id}:${slot}:${salt}`) % 1000) / 1000;
    const herd = (salt: string) => (hashText(`${a.at}:${a.kind}:${Math.floor(now / 90)}:${salt}`) % 1000) / 1000;
    const { area } = g;
    let at: Point;
    if (area) {
      const [w, d] = [area.maxX - area.minX - 3, area.maxZ - area.minZ - 3];
      const at01 = (h: number, r: number, size: number) => Math.max(0, Math.min(1, 0.12 + h * 0.76 + ((r - 0.5) * 11) / size));
      at = { x: area.minX + 1.5 + at01(herd('x'), roll('x'), w) * w, z: area.minZ + 1.5 + at01(herd('z'), roll('z'), d) * d };
    } else {
      const angle = (roll('a') - 0.5) * 2.4;
      const r = 4 + roll('r') * 6;
      at = { x: g.at.x + Math.sin(angle) * r, z: g.at.z + Math.cos(angle) * r };
    }
    return { ...open.nearestFree(at.x, at.z, room), yaw: roll('yaw') * Math.PI * 2 };
  }

  /** Where an animal should be now, or null when it isn't around here. */
  private goalOf(a: Animal, seed: number, body: AnimalBody, s: HerdScene, nth: number): (Beast['goal'] & { with: boolean }) | null {
    const { world, player } = this.game;
    const { zone, open, me } = s;
    const place = animalAt(world, a);
    const indoorKind = !!kindOf(this.game, a)?.indoors;
    const beside = (who: WorldActorState, back: number) => {
      const side = seed % 2 ? 1 : -1;
      const angle = who.yawRad + Math.PI + side * 0.95;
      return { x: who.x + Math.sin(angle) * back, z: who.z + Math.cos(angle) * back };
    };
    if (a.follows === player.id) {
      if (!s.outside && !indoorKind) return null;
      const at = beside(me, PETS.has(body) ? 1.15 : 1.9 + nth * 0.8);
      return { ...(s.outside ? open.nearestFree(at.x, at.z, ROOM[body]) : zone.clampPosition(at.x, at.z, 0.25)), with: true };
    }
    if (a.follows) {
      const who = s.people.find((p) => p.id === a.follows);
      if (!who || (!s.outside && !indoorKind)) return null;
      const at = beside(who, 1.1);
      return { ...(s.outside ? open.nearestFree(at.x, at.z, ROOM[body]) : zone.clampPosition(at.x, at.z, 0.25)), with: true };
    }
    const hour = (s.now / 60) % 24;
    const stable = !!world.places[place]?.tags.includes('stable');
    // By day some are out in the yard, by night all are in.
    const inside =
      (stable && !a.spot && (hour < 7 || hour >= 18 || seed % 2 === 0)) || (indoorKind && !a.spot && !!world.places[place]?.rooms?.length);
    if (!s.outside) {
      if (place !== player.location || !inside) return null;
      const { bounds, room } = zone;
      if (stable) {
        if (room.kind !== 'stable') return null;
        const x = bounds.minX + 1.5 + nth * 1.9;
        return { ...zone.clampPosition(Math.min(bounds.maxX - 1.2, x), bounds.minZ + 1.7, 0.5), yaw: 0.35 - (nth % 3) * 0.3, with: false };
      }
      // By the fire, or whatever room people sit in.
      if (world.places[place]?.rooms?.[0]?.id !== room.id) return null;
      const spot = Math.floor(s.now / 40);
      const at = (salt: string) => (hashText(`${a.id}:${spot}:${salt}`) % 100) / 100 - 0.5;
      return { ...zone.clampPosition(at('x') * (bounds.maxX - bounds.minX) * 0.6, at('z') * (bounds.maxZ - bounds.minZ) * 0.6, 0.35), with: false };
    }
    if (inside) return null;
    const at = this.patch(a, seed, open, me, s.now, ROOM[body]);
    return at && { ...at, with: false };
  }

  /** Bring the list up to date and move everyone a little. */
  step(dt: number, s: HerdScene): boolean {
    this.t += dt;
    const fresh = this.zoneId !== s.zone.zoneId;
    if (fresh) {
      this.zoneId = s.zone.zoneId;
      this.beasts.clear();
    }
    const list = Object.values(animalsOf(this.game.world));
    if (!list.length && !this.beasts.size) return false;
    let moving = false;
    const seen = new Set<string>();
    const nth = new Map<string, number>();
    for (const a of list) {
      const kind = kindOf(this.game, a);
      if (!kind) continue;
      const seed = hashText(a.id);
      const known = this.beasts.get(a.id);
      const mine = a.owner === this.game.player.id;
      if (a.ridden && a.follows === this.game.player.id) {
        if (!s.ride) continue;
        const b = known ?? this.add(a, kind.body, seed, { x: s.ride.state.x, z: s.ride.state.z }, s.ride.state.yawRad);
        this.carry(b, s.ride, dt);
        seen.add(a.id);
        moving = true;
        continue;
      }
      if (waitsHitched(a)) {
        const cart = s.hitched?.(a.id);
        const team = cart && cart.spec && teamOf(cart.spec);
        if (!cart || !team) continue;
        const at = onDeckToWorld(cart, { x: 0, z: team.pin.z + team.at[0]!.z });
        const b = known ?? this.add(a, kind.body, seed, at, cart.yawRad);
        Object.assign(b, { ...at, yaw: cart.yawRad, team, saddled: false, name: a.name, coat: a.coat, speed: 0, goal: at, given: at, with: false });
        this.wait(b, s.me, dt);
        seen.add(a.id);
        moving = true;
        continue;
      }
      const queue = a.follows ?? a.at;
      const n = nth.get(queue) ?? 0;
      const goal = this.goalOf(a, seed, kind.body, s, n);
      if (!goal) continue;
      nth.set(queue, n + 1);
      if (Math.hypot(goal.x - s.me.x, goal.z - s.me.z) > SIGHT && !known) continue;
      seen.add(a.id);
      let b = known;
      if (!b) b = this.add(a, kind.body, seed, goal, goal.yaw ?? (seed % 63) / 10);
      Object.assign(b, { name: a.name, coat: a.coat, saddled: mine && !!kind.ride, team: undefined, with: goal.with });
      if (b.given.x !== goal.x || b.given.z !== goal.z) {
        b.given = goal;
        // A new patch, or whoever it is with has moved on.
        b.goal = goal;
        if (!goal.with) b.stuck = 0;
      }
      if (this.move(b, s, dt, bondOf(a, this.game.player.id))) moving = true;
    }
    for (const id of this.beasts.keys()) if (!seen.has(id)) this.beasts.delete(id);
    return moving;
  }

  private add(a: Animal, body: AnimalBody, seed: number, at: Point, yaw: number): Beast {
    const b: Beast = {
      id: a.id,
      body,
      coat: a.coat,
      name: a.name,
      x: at.x,
      z: at.z,
      yaw,
      goal: { x: at.x, z: at.z },
      given: { x: at.x, z: at.z },
      with: false,
      pose: { ...STILL },
      speed: 0,
      still: (seed % 90) / 10,
      held: 0,
      fetch: null,
      seed,
      saddled: false,
      stuck: 0,
    };
    this.beasts.set(a.id, b);
    return b;
  }

  /** Standing in the shafts until somebody takes the reins. */
  private wait(b: Beast, me: Point, dt: number): void {
    const { pose } = b;
    b.held = Math.max(0, b.held - dt);
    b.fetch = null;
    gaitOn(pose, b.body, 0, 0, dt);
    const toward = Math.atan2(me.x - b.x, me.z - b.z) - b.yaw;
    const side = Math.atan2(Math.sin(toward), Math.cos(toward));
    const minded = b.held > 0 || Math.hypot(me.x - b.x, me.z - b.z) < 2.4;
    const idle = Math.sin(this.t * 0.37 + b.seed) > 0.72 ? Math.sin(b.seed) * 0.5 : 0;
    pose.look = ease(pose.look, minded && Math.abs(side) < 2.2 ? Math.max(-0.8, Math.min(0.8, side)) : idle, dt, 3);
    pose.graze = ease(pose.graze, b.held > 0 ? 0.12 : 0, dt, 2.2);
    pose.lie = ease(pose.lie, 0, dt, 2.2);
    pose.tail = Math.sin(this.t * 1.3 + b.seed) ** 3;
    pose.breath = Math.sin(this.t * 1.6 + b.seed);
  }

  /** Carrying a rider, or pulling the cart behind it. */
  private carry(b: Beast, ride: { spec: RideSpec; state: RideState }, dt: number): void {
    const { state, spec } = ride;
    const team = teamOf(spec);
    const ahead = team ? team.pin.z + team.at[0]!.z : 0;
    const was = b.yaw;
    b.yaw = ahead ? turnTo(b.yaw, state.yawRad, dt * 2.4 + Math.abs(Math.sin(state.yawRad - b.yaw)) * 0.1) : state.yawRad;
    if (Math.abs(Math.atan2(Math.sin(b.yaw - state.yawRad), Math.cos(b.yaw - state.yawRad))) > 0.6) b.yaw = state.yawRad;
    b.x = state.x + Math.sin(state.yawRad) * ahead;
    b.z = state.z + Math.cos(state.yawRad) * ahead;
    b.saddled = !ahead;
    b.team = undefined;
    b.speed = state.speed;
    b.held = 0;
    gaitOn(b.pose, b.body, Math.abs(state.speed), state.speed * dt, dt);
    b.pose.graze = ease(b.pose.graze, 0, dt, 5);
    b.pose.lie = ease(b.pose.lie, 0, dt, 5);
    b.pose.look = ease(
      b.pose.look,
      Math.max(-0.5, Math.min(0.5, dt > 0 ? (Math.atan2(Math.sin(b.yaw - was), Math.cos(b.yaw - was)) / dt) * 0.5 : 0)),
      dt,
      4,
    );
    b.pose.tail = Math.sin(this.t * 2.1 + b.seed) * 0.4;
  }

  private move(b: Beast, s: HerdScene, dt: number, bond: number): boolean {
    const { me } = s;
    const [walk, run] = PACES[b.body];
    const dog = PETS.has(b.body);
    let goal: Beast['goal'] = b.goal;
    if (b.fetch) {
      goal = b.fetch.stage === 'out' ? b.fetch.out : { x: me.x + Math.sin(me.yawRad) * 0.9, z: me.z + Math.cos(me.yawRad) * 0.9 };
      if (Math.hypot(goal.x - b.x, goal.z - b.z) < 0.35) {
        if (b.fetch.stage === 'out') b.fetch.stage = 'back';
        else {
          b.fetch = null;
          b.held = 2.5;
        }
      }
    }
    b.held = Math.max(0, b.held - dt);
    const flees = b.flees && (b.flees.left -= dt) > 0 ? b.flees : null;
    if (!flees) b.flees = undefined;
    if (flees) goal = flees;
    else if (s.lies?.length) {
      // Beside it, and not under it.
      goal = { ...goal, ...besideBoxes(goal.x, goal.z, 0.25, s.lies) };
      Object.assign(b, besideBoxes(b.x, b.z, 0.12, s.lies));
    }
    const gap = Math.hypot(goal.x - b.x, goal.z - b.z);
    // The clock jumped, or they went a long way without it.
    if (gap > (b.with ? 22 : 30)) Object.assign(b, { x: goal.x, z: goal.z, speed: 0 });
    // Close enough is close enough: a dog doesn't stand on a mark.
    const slack = flees ? 0.05 : b.fetch ? 0.2 : b.with ? (b.speed > 0.1 ? 0.35 : dog ? 0.95 : 1.3) : 0.3;
    const wanted = flees
      ? gap > slack
        ? run
        : 0
      : b.held > 0 || (b.stuck > 1.2 && !b.with) || gap <= slack
        ? 0
        : b.fetch
          ? run * 0.85
          : b.with
            ? Math.min(run, Math.max(walk * 0.7, gap * 1.35))
            : walk * 0.8;
    b.speed = ease(b.speed, wanted, dt, flees ? 14 : wanted ? 5 : 9);
    let moved = 0;
    if (b.speed > 0.06 && gap > 0.02 && gap < 60) {
      const step = Math.min(gap, b.speed * dt);
      const to = { x: b.x + ((goal.x - b.x) / gap) * step, z: b.z + ((goal.z - b.z) / gap) * step };
      const next = s.outside ? s.open.slide(b.x, b.z, to.x, to.z, ROOM[b.body] * 0.8) : s.zone.clampPosition(to.x, to.z, 0.2);
      moved = Math.hypot(next.x - b.x, next.z - b.z);
      if (moved > 1e-5) b.yaw = turnTo(b.yaw, Math.atan2(next.x - b.x, next.z - b.z), dt * (dog ? 9 : 4));
      b.stuck = moved < step * 0.3 ? b.stuck + dt : 0;
      Object.assign(b, next);
    }
    gaitOn(b.pose, b.body, dt > 0 ? moved / dt : 0, moved, dt);
    b.still = moved > 1e-4 ? 0 : b.still + dt;

    const { pose } = b;
    const near = Math.hypot(me.x - b.x, me.z - b.z);
    const hour = (s.now / 60) % 24;
    const night = hour >= 21 || hour < 5;
    const wary = near < 3.2 && !dog && bond < 5;
    const minded = b.held > 0 || near < (dog ? 3.5 : 2.4);
    // Each keeps its own time: some graze, some stare, some lie down.
    const beat = Math.sin(this.t * 0.11 + b.seed) + Math.sin(this.t * 0.043 + b.seed * 1.7) * 0.7;
    const resting = b.still > 1.5 && !b.held && !b.fetch;
    const lie = resting && !minded && !b.with && (night ? b.seed % 5 !== 0 : beat < -1.15) && b.body !== 'horse' ? 1 : 0;
    const graze = resting && s.outside && !dog && !minded && !lie && !night && beat > -0.45 ? 1 : 0;
    const sit = dog && !lie && b.still > (b.with ? 2.2 : 5) && (b.held <= 0 || bond > 20) ? 1 : 0;
    pose.lie = ease(pose.lie, lie, dt, 2.2);
    pose.graze = ease(pose.graze, b.held > 0 ? 0.12 : graze * (0.94 + Math.sin(this.t * 1.7 + b.seed) * 0.06), dt, 2.2);
    pose.sit = ease(pose.sit, sit, dt, 4);
    if (b.held > 0 && near < 4 && near > 0.3)
      b.yaw = turnTo(b.yaw, Math.atan2(me.x - b.x, me.z - b.z) + (dog ? 0 : 0.95 * (b.seed % 2 ? 1 : -1)), dt * 2.5);
    const toward = Math.atan2(me.x - b.x, me.z - b.z) - b.yaw;
    const side = Math.atan2(Math.sin(toward), Math.cos(toward));
    const idle = Math.sin(this.t * 0.37 + b.seed) > 0.72 ? Math.sin(b.seed) * 0.6 : 0;
    pose.look = ease(pose.look, minded && Math.abs(side) < 2.2 ? Math.max(-1.1, Math.min(1.1, side)) : graze || lie ? 0 : idle, dt, 3);
    const happy = dog ? Math.min(1, (b.held > 0 ? 0.8 : 0) + (near < 5 ? bond / 70 : 0) + (b.fetch ? 1 : 0)) : 0;
    pose.tail = dog ? Math.sin(this.t * (6 + happy * 9)) * (0.08 + happy * 0.9) : Math.sin(this.t * 1.3 + b.seed) ** 3;
    pose.breath = Math.sin(this.t * 1.6 + b.seed);
    // Room for whoever comes to stand here.
    if (!dog && !b.held && !b.with)
      for (const p of s.people) {
        const off = outOfBody(b.body, b.x, b.z, b.yaw, p.x, p.z);
        if (!off) continue;
        const to = { x: b.goal.x - off.x * 1.3, z: b.goal.z - off.z * 1.3 };
        if (s.outside ? !s.open.blocked(to.x, to.z, ROOM[b.body]) : true)
          Object.assign(b, { goal: { ...to, yaw: b.yaw }, x: b.x - off.x * Math.min(1, dt * 3), z: b.z - off.z * Math.min(1, dt * 3) });
      }
    // Something with doubts about you moves off a little.
    if (wary && (b.body === 'sheep' || b.body === 'tuft') && !b.held && !b.with && near < 1.7 && near > 0.05) {
      const k = 3.2 / near;
      const off = { x: b.x + (b.x - me.x) * k, z: b.z + (b.z - me.z) * k };
      if (s.outside && !s.open.blocked(off.x, off.z, ROOM[b.body])) Object.assign(b, { goal: off, stuck: 0, still: 0 });
    }
    return true;
  }

  /** Stand still for whoever is seeing to it. */
  hold(id: string, seconds: number): Point | null {
    const b = this.beasts.get(id);
    if (!b) return null;
    b.held = Math.max(b.held, seconds);
    b.fetch = null;
    return { x: b.x, z: b.z };
  }

  /** Off it goes, out of the way of something that comes down. */
  startle(id: string, to: Point): void {
    const b = this.beasts.get(id);
    if (b) Object.assign(b, { flees: b.flees ?? { ...to, left: 3 }, held: 0, still: 0, stuck: 0 });
  }

  /** After the stick. */
  throwFor(id: string, to: Point): void {
    const b = this.beasts.get(id);
    if (b) Object.assign(b, { fetch: { out: to, stage: 'out' }, held: 0, still: 0 });
  }

  coatOf(id: string): string | undefined {
    return this.beasts.get(id)?.coat;
  }

  at(id: string): (Point & { yaw: number }) | null {
    const b = this.beasts.get(id);
    return b ? { x: b.x, z: b.z, yaw: b.yaw } : null;
  }

  /** Keep a walker from standing inside a horse. */
  besides(x: number, z: number): Point | null {
    for (const b of this.beasts.values()) {
      const off = PETS.has(b.body) ? null : outOfBody(b.body, b.x, b.z, b.yaw, x, z);
      if (off) return { x: x + off.x, z: z + off.z };
    }
    return null;
  }

  list(ground: (x: number, z: number) => number, ride: { spec: RideSpec } | null): AnimalSeen[] {
    return [...this.beasts.values()].flatMap((b) => {
      // In harness: drawn with the rest of those (see teams.ts).
      if (ride && teamOf(ride.spec) && ride.spec.animal === b.id) return [];
      const size = ANIMAL_SIZE[b.body];
      let shape = animalShape(b.body, b.coat, b.fetch?.stage === 'back' ? { ...b.pose, stick: true } : b.pose);
      if (b.team) shape = harness(shape, { ...b.team, hands: undefined }, 0, 0);
      else if (b.saddled) shape = tack(shape);
      const ridden = !!ride?.spec.animal && ride.spec.animal === b.id;
      return { id: b.id, name: b.name, x: b.x, y: ground(b.x, b.z), z: b.z, yawRad: b.yaw, ...size, shape, ridden };
    });
  }
}
