import {
  cleanTurn,
  depthBetween,
  gripOn,
  pushingRule,
  roomLayout,
  settlePushed,
  takesFloor,
  throwSpeedWith,
  type Grip,
  type RoomArrangement,
  type RoomPieceMove,
  physicsRulesOf,
  toPiece,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { FloorPhysics, type Push } from '../physics/floor';
import { draftIn, plainPiece, setDraft, type PileOn, type Pose, type RoomDraft, type StandingPiece } from './arranged-room';
import { rotated } from './facing';
import { footOf, highAt, runsInto, standsAt, tipForce, tipStrength, topples } from './fallen-pieces';
import { flungAt, lobbed, powerOf } from './hands-on';
import type { Fall } from './thing-physics';
import { heftOf, HOLLOW, TUCKS, type Heft } from './piece-weight';
import { movedWith } from './room-arrange';
import { pilesMoved, pilesOn } from './room-piles';
import { boxesFor, farFrom } from './shove';
import type { LooseThing } from './street-things';
import type { RoomNow } from './world-controller';
import type { WorldAABB } from './world-interfaces';

// Furniture that is pushed about by hand: who leans on what, and what becomes of it. How things slide and stop is
// worked out in `physics/floor.ts`, and where they end up is saved once, when everything stands again.

export interface Someone {
  id: string;
  x: number;
  z: number;
  /** Sitting or lying: what they are on stays where it is. */
  down: boolean;
  /** What they add, in newtons, when they stand by to help. */
  helps?: number;
  name?: string;
}
export interface PushInput {
  room: RoomNow | null;
  me: { x: number; z: number; r: number };
  /** Which way they want to go, as a unit, or null when they stand. */
  go: { x: number; z: number } | null;
  /** How fast they are going, in m/s. */
  pace: number;
  force: { push: number; pull: number; lift: number };
  /** How heavy things are here, as a share of what they weigh on Earth. */
  gravity?: number;
  others: readonly Someone[];
  /** How well the floor holds, against dry wood. */
  floor: number;
  things(): readonly LooseThing[];
}
/** A piece that is being moved, in metres from the middle of the room, and how fast: metres and radians a second. */
export interface MovingPiece {
  piece: StandingPiece;
  x: number;
  z: number;
  turn: number;
  up: number;
  vx: number;
  vz: number;
  spin: number;
  /** Somebody has hands on it, or had until it stopped: they take care of what stands on it. */
  steady: boolean;
}
/** What came of it: how far they go along with it this time, and which way they face. */
export interface Pushed {
  dx: number;
  dz: number;
  speed: number;
  yawRad: number;
}
/** As fast as anybody walks with their weight against something. */
const PACE = 1.4;
/** How fast they turn it, in radians a second. */
const TURNS = 1.5;
/** Nobody runs into things by accident slower than this, in m/s, and not twice in a row. */
const RUNS = 2.3;
const AGAIN_S = 0.8;
const PERSON_KG = 70;
/** How close they have to stand to take hold of something, beyond their own width. */
const AT_HAND = 0.32;
/** Further than this from their hands and it has slipped away from them. */
const SLIPS_AT = 0.7;
/** Longer than this nobody carries by themselves, whatever it weighs: it takes one at each end. */
const ALONE_M = 1.35;
/** All they can manage is just clear of the floor. What is light comes up until its middle is before the chest. */
const LIFT_M = 0.16;
const HIGHEST_LIFT_M = 0.75;
const CHEST_M = 1.02;
/** And for what has fallen away from them, a step further. */
const STEP_M = 0.7;
/** And for a throw, this much higher still, though never out of their reach. */
const SWUNG_M = 0.55;
const OVERHEAD_M = 1.55;
/** So far off to the side of where they face it can be thrown. Further round, they turn first. */
const ASIDE = 0.9;
/** What one person could carry, where only such things fall over. */
const LIGHT_KG = 25;
/** So far away somebody still comes to help a piece up. */
const HELPS_FROM = 5;
/** Hands this far from a corner, where there is that much. */
const CORNER_M = 0.16;
/** So long they try before it is said that it won't go. */
const TRIED_S = 0.7;
const REACH = 0.1;
const DEG = 180 / Math.PI;
/** `lift`: all of it off the floor, or one end. */
export type Lifted = 'all' | 'end';
export interface Hold {
  key: string;
  /** Where on it, before it is turned. */
  x: number;
  z: number;
  label: string;
  lift?: Lifted;
  /** Who carries it with them, and where along it they have hold. */
  with: { id: string; name: string; x: number; z: number; force: number; there?: boolean }[];
}
/** What the screen says about what they hold. */
export interface HoldNow {
  label: string;
  kg: number;
  lift: Lifted | null;
  /** What lifting it would do now, or why it can't be. */
  can: Lifted | null;
  why: string;
  /** Who could take the other end. */
  ask: { id: string; name: string; tag?: string }[];
  helpers: number;
  /** Still on their way over. */
  coming: number;
  /** Why it can't be pushed over, or thrown when it is lifted; null when it can. */
  over: string | null;
  /** Winding up for a throw. */
  aiming: boolean;
}
/** What takes over furniture that goes over or flies: our physics in the round. */
export interface Falls {
  fall(f: Fall): void;
  /** It has this piece just now. */
  has(key: string): boolean;
}
const NOWHERE: Falls = { fall: () => {}, has: () => false };
/** So long after a push their hands are still on it, and stop it with this much of their strength. */
const STOPS_S = 0.6;
const STOPS_WITH = 0.6;
/** Somebody who runs into furniture: how hard it was for them, and what was in the way. */
export interface Struck {
  label: string;
  /** Which way they were going. */
  way: { x: number; z: number };
  /** By how much it changed their speed, in m/s. */
  jolt: number;
  /** Knee high: they go over it, and not back from it. */
  low: boolean;
  kg: number;
  /** How fast they were. */
  pace: number;
}
/** Lower than this it takes the legs away. */
const KNEE_M = 0.62;
/** This much of what they hit it with moves it. The rest goes into them: knees and elbows give, and so does their balance. */
const PASSES_ON = 0.45;

const weightOf = (input: PushInput) => Math.max(0.05, input.gravity ?? 1);

/** Where somebody stands who has hold of this spot on its edge. */
function stepBack(p: StandingPiece, q: { x: number; z: number }): { x: number; z: number } {
  const side = Math.abs(q.x) / p.w > Math.abs(q.z) / p.d;
  const at = rotated(q.x + (side ? Math.sign(q.x) * 0.36 : 0), q.z + (side ? 0 : Math.sign(q.z) * 0.36), p.turn / DEG);
  return { x: p.x + at.x, z: p.z + at.z };
}

export class RoomPushing {
  /** Hands on it. */
  hold: Hold | null = null;
  /** Turning what they hold: 1 to the left as seen from above, -1 to the right. */
  turning: -1 | 0 | 1 = 0;
  /** Everything stands again: time to `settle`, where changes to the game are made. */
  ripe = false;
  /** Something worth saying, once. */
  notice: string | null = null;

  /** What they pushed last, and which way. */
  private pushed: { key: string; x: number; z: number; at: number } | null = null;
  private physics: FloorPhysics | null = null;
  private room: RoomNow | null = null;
  private first: readonly StandingPiece[] = [];
  private heft = new Map<string, Heft>();
  private rugs: readonly StandingPiece[] = [];
  private lifted = new Map<string, Pose>();
  private piles = new Map<string, PileOn>();
  private draft: RoomDraft | null = null;
  /** How long what they hold hasn't moved, though they want it to. */
  private trying = 0;
  /** What they walk into: it is in their way. */
  private facing: string | null = null;
  private bumped = -Infinity;
  /** What they have had hold of since everything last lay still. */
  private readonly handled = new Set<string>();
  /** How far off the floor it is by now. */
  private up = 0;
  private clock = 0;
  private quiet = 0;

  constructor(
    private readonly game: Game,
    /** Draw the room again: something has been picked out of it, or put back. */
    private readonly redraw: () => void,
    private readonly falls: Falls = NOWHERE,
  ) {}
  /** How long they have been winding up to throw what they carry. */
  private wind: number | null = null;
  /** It has just left their hands, with a push. */
  sent = false;
  /** They have just run into something, once. */
  struck: Struck | null = null;
  /** How hard it is for them: 1 is all they have. More than 0 leaning into it, less than 0 pulling it along. */
  strain = 0;
  /** Where a throw should come down, in the world, when somebody points there; and turning by key to take aim. */
  private target: { x: number; y: number; z: number } | null = null;
  aimTurn = 0;

  get active(): boolean {
    return !!this.physics;
  }

  /** Every piece that isn't where the game has it, and how fast it goes: what lies on it or in its way feels that. */
  moving(): MovingPiece[] {
    return [...this.lifted].flatMap(([key, pose]) => {
      const piece = this.first.find((q) => q.key === key);
      const b = this.physics?.get(key);
      return piece
        ? [
            {
              piece,
              x: pose.x,
              z: pose.z,
              turn: pose.turn,
              up: pose.up ?? 0,
              vx: b?.vx ?? 0,
              vz: b?.vz ?? 0,
              spin: b?.spin ?? 0,
              steady: this.handled.has(key),
            },
          ]
        : [];
    });
  }
  /** What somebody walking about bumps into while it moves, in world metres. */
  obstacles(): WorldAABB[] {
    const { room } = this;
    if (!room || !this.lifted.size) return [];
    return [...this.lifted].flatMap(([key, pose]) => {
      const p = this.first.find((q) => q.key === key)!;
      return takesFloor(p) ? this.solid({ ...p, ...pose }, room) : [];
    });
  }
  /** Chairs are walked past as if they weren't there, until somebody walks right up to one: then it is in the way. */
  leanedOn(): WorldAABB[] {
    const p = this.facing && !this.lifted.has(this.facing) ? this.pieceNow(this.facing) : null;
    return p && this.seen ? this.solid(p, this.seen) : [];
  }
  private solid(p: StandingPiece, room: RoomNow): WorldAABB[] {
    const box = { ...this.boxOf(p), x: room.mid.x + p.x, z: room.mid.z + p.z };
    return boxesFor(box, p.h).map((b) => ({ ...b, baseM: room.mid.y }));
  }

  step(dt: number, input: PushInput): Pushed | null {
    this.clock += dt;
    const { room, go } = input;
    this.seen = room;
    if (this.wind !== null) this.wind = this.hold?.lift === 'all' ? this.wind + dt : null;
    const other = draftIn(this.game.world);
    // Somebody is arranging this room: then nobody pushes.
    const elsewhere = this.room && room && (room.place !== this.room.place || room.room !== this.room.room || room.mid.x !== this.room.mid.x);
    this.strain = 0;
    if (!room || elsewhere || (other && other !== this.draft)) {
      this.hold = null;
      this.ripe = this.active;
      return null;
    }
    if (!this.physics && !this.hold && (!go || this.ruleAt(room.place) === 'off')) return null;

    const at = { x: input.me.x - room.mid.x, z: input.me.z - room.mid.z };
    const { hold } = this;
    // Who runs is at it before the next picture: with few of them a second it would stop them without a bump.
    const stride = input.pace > RUNS ? input.pace * dt : 0;
    const on = hold ? this.pieceNow(hold.key) : go && this.ahead(at, input.me.r + stride, go, room);
    // Walking up to something stops them, and no more. Whoever wants it moved takes hold of it.
    this.facing = !hold && on ? on.key : null;
    const runs = !hold && !!on && !!go && input.pace > RUNS && this.clock - this.bumped > AGAIN_S;
    if (hold && !on) this.hold = null;
    if (hold && on) this.gathered(hold, on, input, room);
    if (hold?.lift && on)
      this.share = Math.min(1, ((this.heft.get(on.key)?.kg ?? 0) * (hold.lift === 'all' ? 1 : 0.5)) / Math.max(1, this.carries(on, input, room)));
    const turn = hold && on ? this.turning || this.toTarget(input, on) : 0;
    const means = !!hold && !!on && (!!go || !!turn || !!hold.lift);
    if (means || runs) this.ripe = false;
    if ((means || runs) && !this.physics && !this.begin(room, input)) return null;
    const { physics } = this;
    if (!physics) return null;
    this.people(input, room);

    if (runs) {
      this.bumped = this.clock;
      this.handled.delete(on!.key);
      const spot = this.touch(on!, at);
      const pace = Math.min(input.pace, 5.5);
      const { kg } = this.heft.get(on!.key)!;
      const way = rotated(go!.x, go!.z, -on!.turn / DEG);
      const deep = Math.abs(way.x) * on!.w + Math.abs(way.z) * on!.d;
      const j = runsInto(kg, pace) * (this.easy ? 2 : 1);
      this.struck = { label: on!.label, way: go!, jolt: j / PERSON_KG, low: this.highBy(on!, spot) < KNEE_M, kg, pace };
      // What is light and tall goes over, and the rest is knocked aside.
      if (!this.staysUp(on!, input, room) && topples(kg, on!.h, deep, j, weightOf(input)))
        this.falls.fall({ key: on!.key, how: 'hit', at: spot, way: go!, j: j * 0.7, poses: this.handOver(on!.key) });
      else physics.bump(on!.key, spot, go!, pace * PASSES_ON, PERSON_KG * (this.easy ? 3 : 1));
    }
    let push: Push | null = null;
    if (means) {
      const spot = this.handOn(on!);
      const way = go ?? { x: Math.sign(spot.x - at.x) || 1, z: 0 };
      const toward = way.x * (spot.x - at.x) + way.z * (spot.z - at.z);
      const mine = toward < 0 ? input.force.pull : input.force.push;
      const helpers = this.helping(on!, input, room).reduce((n, o) => n + o.force, 0);
      const force = (mine + helpers) * (this.easy ? 12 : 1);
      const kg = this.heft.get(on!.key)?.kg ?? 0;
      // What they carry slows them down, the more so the nearer it is to all they can manage.
      const speed = hold.lift === 'all' ? PACE * (1 - 0.5 * Math.min(1, kg / Math.max(1, this.carries(on!, input, room)))) : PACE;
      push = { body: on!.key, ...spot, nx: way.x, nz: way.z, force, speed, wide: 0.36, held: true };
      if (turn) Object.assign(push, { turn: turn * TURNS * (speed / PACE) });
      if (!go) Object.assign(push, turn ? { speed: 0, held: false } : { stops: true });
      this.pushed = { key: push.body, x: push.nx, z: push.nz, at: this.clock };
      const needs = kg * 9.81 * weightOf(input) * (physics.get(on!.key)?.grip ?? 0.4);
      if (hold.lift !== 'all' && go) this.strain = Math.max(0.18, Math.min(1, needs / Math.max(1, force))) * (toward < 0 ? -1 : 1);
    }
    // Nobody lets a chair shoot off: who stops, stops it too.
    const last = this.pushed;
    const near = !push && last && this.clock - last.at < STOPS_S && physics.get(last.key)?.awake ? this.pieceNow(last.key) : null;
    const hand = near && (hold?.key === near.key ? this.handOn(near) : this.touch(near, at));
    const stop: Push | null =
      hand && Math.hypot(hand.x - at.x, hand.z - at.z) < input.me.r + 0.3
        ? { body: near.key, ...hand, nx: last!.x, nz: last!.z, force: input.force.pull * STOPS_WITH, speed: 1, wide: 0.36, stops: true }
        : null;
    const was = push && { ...push };
    const before = push && this.pieceNow(push.body)!;
    physics.step(dt, push ? [push] : stop ? [stop] : []);
    this.raise(dt);
    this.take(physics);

    if (!this.hold?.lift && this.up <= 0 && (physics.resting || (!push && !physics.awake().length))) this.quiet += dt;
    else this.quiet = 0;
    if (!push && !this.hold && this.quiet > 0.15) this.ripe = true;
    if (!push || !was || !before) return null;
    const now = this.pieceNow(push.body)!;
    // Where the spot they have hold of has got to. They stay on the same side of it, so they go round with it.
    const by = (now.turn - before.turn) / DEG;
    const local = rotated(was.x - before.x, was.z - before.z, by);
    const spot = { x: now.x + local.x, z: now.z + local.z };
    const me = rotated(at.x - was.x, at.z - was.z, by);
    const [dx, dz] = [spot.x + me.x - at.x, spot.z + me.z - at.z];
    const far = Math.hypot(dx, dz);
    if (Math.hypot(spot.x - at.x, spot.z - at.z) > input.me.r + SLIPS_AT) {
      this.letGo();
      this.notice = `${on!.label}: it slips out of your hands.`;
    }
    this.trying = go && far < 1e-5 ? this.trying + dt : 0;
    if (this.trying > TRIED_S) {
      this.trying = -4;
      this.notice = this.whyNot(on!, this.heft.get(on!.key)?.kg ?? Infinity, input, room);
    }
    return { dx, dz, speed: dt > 0 ? far / dt : 0, yawRad: Math.atan2(spot.x - at.x, spot.z - at.z) };
  }

  /** What they could take hold of: what they stand at and look at. */
  inReach(
    me: { x: number; z: number; yawRad: number },
    r: number,
    room: RoomNow | null,
  ): { key: string; label: string; x: number; z: number } | null {
    if (!room || this.hold || this.ruleAt(room.place) === 'off') return null;
    const at = { x: me.x - room.mid.x, z: me.z - room.mid.z };
    const p = this.ahead(at, r + AT_HAND - REACH, { x: Math.sin(me.yawRad), z: Math.cos(me.yawRad) }, room);
    if (!p || heftOf(this.game, room.place, p).kg === Infinity) return null;
    const spot = this.touch(p, at);
    return { key: p.key, label: p.label, x: room.mid.x + spot.x, z: room.mid.z + spot.z };
  }
  /** Where hands come to rest on top of what they stand at, when it is about as high as a table. */
  restSpot(me: { x: number; z: number; yawRad: number }, r: number, room: RoomNow | null): { x: number; y: number; z: number } | null {
    if (!room || this.hold) return null;
    const at = { x: me.x - room.mid.x, z: me.z - room.mid.z };
    const p = this.ahead(at, r + 0.12, { x: Math.sin(me.yawRad), z: Math.cos(me.yawRad) }, room);
    if (!p || p.fallen) return null;
    const spot = this.touch(p, at);
    const top = this.highBy(p, spot) + (p.y ?? 0);
    if (top < 0.66 || top > 1.15) return null;
    const l = Math.hypot(spot.x - at.x, spot.z - at.z) || 1;
    return { x: spot.x + ((spot.x - at.x) / l) * 0.07, y: top + 0.03, z: spot.z + ((spot.z - at.z) / l) * 0.07 };
  }
  /** Take hold of it, where their hands find the best grip. */
  grab(me: { x: number; z: number; yawRad: number }, r: number, room: RoomNow | null): boolean {
    const found = this.inReach(me, r, room);
    const p = found && this.pieceNow(found.key);
    if (!p || !room) return false;
    this.hold = { key: p.key, label: p.label, ...this.gripSpot(p, { x: me.x - room.mid.x, z: me.z - room.mid.z }), with: [] };
    this.handled.add(p.key);
    this.trying = 0;
    return true;
  }
  letGo(): void {
    this.hold = null;
    this.calmDown();
  }

  // ------------------------------------------------------------------------------------------- over, and up again

  /** Out of the way things slide: from now on it falls, and what stands on it too. Returns where they all are. */
  private handOver(key: string): ReadonlyMap<string, Pose> {
    const all = this.physics ? this.first : (this.seen?.standing ?? []);
    const [p, now] = [all.find((q) => q.key === key), this.pieceNow(key)];
    const poses = new Map<string, Pose>();
    if (!p || !now) return poses;
    for (const [id, pose] of movedWith(p, { x: now.x, z: now.z, turn: now.turn }, all)) {
      poses.set(id, { ...pose, up: this.lifted.get(id)?.up ?? 0 });
      this.lifted.delete(id);
      this.physics?.remove(id);
    }
    if (this.hold?.key === key) this.letGo();
    if (this.pushed?.key === key) this.pushed = null;
    this.up = 0;
    return poses;
  }
  /** Why this can't fall over, or null. */
  private staysUp(p: StandingPiece, input: PushInput, room: RoomNow): string | null {
    const { tips, still } = physicsRulesOf(this.game);
    const { kg } = this.heft.get(p.key) ?? heftOf(this.game, room.place, p);
    if (tips === 'none' || still) return 'Furniture stays on its feet in this world.';
    if (tips === 'light' && kg > LIGHT_KG) return 'Big things stay on their feet in this world.';
    if (!p.made || p.h < 0.3) return 'It is too low to go over.';
    if (input.others.some((o) => o.down && farFrom(this.boxOf(p), o.x - room.mid.x, o.z - room.mid.z) < 0.2)) return 'Somebody is on it.';
    return null;
  }
  /** Which way it goes over from where their hands are, and how deep it is that way. */
  private over(p: StandingPiece, hold: Hold): { way: { x: number; z: number }; deep: number } {
    const side = Math.abs(hold.x) / p.w > Math.abs(hold.z) / p.d;
    const way = rotated(side ? -Math.sign(hold.x) : 0, side ? 0 : -Math.sign(hold.z), p.turn / DEG);
    return { way, deep: side ? p.w : p.d };
  }
  private whyNotOver(p: StandingPiece, hold: Hold, input: PushInput, room: RoomNow): string | null {
    const stays = this.staysUp(p, input, room);
    if (stays) return stays;
    const { kg } = this.heft.get(p.key) ?? heftOf(this.game, room.place, p);
    if (hold.lift === 'all') return null;
    const { deep } = this.over(p, hold);
    return tipForce(kg, p.h, deep, weightOf(input)) < this.tipsWith(p, deep, input, room)
      ? null
      : `Too heavy to push over from here: about ${Math.round(kg)} kg.`;
  }
  private tipsWith(p: StandingPiece, deep: number, input: PushInput, room: RoomNow): number {
    const more = this.helping(p, input, room).reduce((n, o) => n + o.force, 0);
    const force = { push: input.force.push + more, lift: this.lifting(p, input) };
    return tipStrength(force, p.h, deep) * (this.ruleAt(room.place) === 'easy' ? 6 : 1);
  }
  /** Newtons all who have hold of it lift with. */
  private lifting(p: StandingPiece, input: PushInput): number {
    return input.force.lift + this.hands(p).reduce((n, o) => n + o.force, 0) * (input.force.lift / Math.max(1, input.force.push));
  }
  /** Away from them, over its far edge. Returns why not. */
  pushOver(input: PushInput): string | null {
    const { hold } = this;
    const { room } = input;
    const p = hold && this.pieceNow(hold.key);
    if (!hold || !p || !room) return 'You aren’t holding anything.';
    const why = this.whyNotOver(p, hold, input, room);
    if (why) return why;
    const { way, deep } = this.over(p, hold);
    const at = this.handOn(p);
    const most = this.tipsWith(p, deep, input, room);
    this.falls.fall({ key: p.key, how: 'tip', at, way, most, poses: this.handOver(p.key) });
    this.sent = true;
    return null;
  }
  /** Get ready to throw what they carry: the longer, the harder. Returns why not. */
  windUp(input: PushInput): string | null {
    const { hold } = this;
    const p = hold && this.pieceNow(hold.key);
    if (!p || !input.room || hold?.lift !== 'all') return 'Lift it first.';
    const why = this.staysUp(p, input, input.room);
    if (!why) this.wind ??= 0;
    return why;
  }
  calmDown(): void {
    this.wind = this.target = null;
    this.aimTurn = 0;
  }
  /** Where it should come down. Null goes back to straight ahead, the further the longer they wind up. */
  aimAt(p: { x: number; y: number; z: number } | null): void {
    if (this.wind !== null || !p) this.target = p;
  }
  /** Which way they have to turn to have the spot they aim at before them. */
  private toTarget(input: PushInput, p: StandingPiece): number {
    if (this.wind === null || !input.room) return 0;
    if (!this.target) return this.aimTurn;
    const off = this.offTarget(input, p, input.room);
    return Math.abs(off) > ASIDE * 0.5 ? Math.sign(off) : 0;
  }
  private yawTo(input: PushInput, p: StandingPiece, room: RoomNow): number {
    const at = this.handOn(p);
    return Math.atan2(at.x - (input.me.x - room.mid.x), at.z - (input.me.z - room.mid.z));
  }
  private offTarget(input: PushInput, p: StandingPiece, room: RoomNow): number {
    const a = Math.atan2(this.target!.x - input.me.x, this.target!.z - input.me.z) - this.yawTo(input, p, room);
    return Math.atan2(Math.sin(a), Math.cos(a));
  }
  get aiming(): boolean {
    return this.wind !== null;
  }
  /** How it would fly if they let go now: from its middle, in the world. Null while they aren't winding up. */
  aim(input: PushInput): { from: { x: number; y: number; z: number }; v: { x: number; y: number; z: number }; h: number; power: number } | null {
    const { hold, wind } = this;
    const { room } = input;
    const p = hold && this.pieceNow(hold.key);
    if (wind === null || !p || !room) return null;
    const { kg } = this.heft.get(p.key) ?? heftOf(this.game, room.place, p);
    const yaw = this.yawTo(input, p, room);
    const most = throwSpeedWith(this.lifting(p, input) * (this.ruleAt(room.place) === 'easy' ? 3 : 1), kg);
    const from = { x: room.mid.x + p.x, y: room.mid.y + this.up + p.h / 2, z: room.mid.z + p.z };
    const { target } = this;
    if (target && Math.abs(this.offTarget(input, p, room)) < ASIDE) {
      const v = lobbed(from, { ...target, y: target.y + p.h / 2 }, 9.81 * weightOf(input), most);
      return { from, v, h: p.h, power: Math.min(1, Math.hypot(v.x, v.y, v.z) / most) };
    }
    const power = powerOf(wind);
    return { from, v: flungAt(yaw, most * power, power), h: p.h, power };
  }
  /** Let it fly. */
  throwIt(input: PushInput): void {
    const aim = this.aim(input);
    const { hold } = this;
    if (!aim || !hold) return;
    this.falls.fall({ key: hold.key, how: 'throw', v: aim.v, spin: (1 + 2 * aim.power) / Math.max(0.5, aim.h), poses: this.handOver(hold.key) });
    this.sent = true;
  }
  /** A piece that has fallen over, close by and before them. */
  fallenInReach(
    me: { x: number; z: number; yawRad: number },
    r: number,
    room: RoomNow | null,
  ): { key: string; label: string; x: number; z: number } | null {
    if (!room || this.hold || !room.standing.some((p) => p.fallen) || this.ruleAt(room.place) === 'off') return null;
    const at = { x: me.x - room.mid.x, z: me.z - room.mid.z };
    let best: { p: StandingPiece; spot: { x: number; z: number }; far: number } | null = null;
    for (const p of room.standing) {
      const foot = p.fallen && !this.falls.has(p.key) && footOf(p);
      if (!foot) continue;
      const as = { ...p, ...foot };
      const far = farFrom(this.boxOf(as), at.x, at.z);
      const spot = this.touch(as, at);
      const toward = Math.cos(Math.atan2(spot.x - at.x, spot.z - at.z) - me.yawRad);
      if (far < r + STEP_M && (toward > 0.3 || far < 0.05) && far < (best?.far ?? Infinity)) best = { p, spot, far };
    }
    return best && { key: best.p.key, label: best.p.label, x: room.mid.x + best.spot.x, z: room.mid.z + best.spot.z };
  }
  /** Get it on its feet again, with whoever is about if it is too much for one. Returns why not. */
  standUp(key: string, input: PushInput): string | null {
    const { room } = input;
    const p = room?.standing.find((q) => q.key === key);
    if (!room || !p?.fallen || this.falls.has(key)) return 'It’s out of reach.';
    if (physicsRulesOf(this.game).still) return 'Things stay as they lie here. You can stand it up from the Actions menu.';
    const { kg } = heftOf(this.game, room.place, p);
    const easy = this.ruleAt(room.place) === 'easy' ? 6 : 1;
    const each = (n: number) => (n * easy) / (9.81 * weightOf(input));
    // One end stays on the floor.
    let left = kg / 2 - each(input.force.lift);
    const by: string[] = [];
    const me = { x: input.me.x, z: input.me.z };
    for (const o of input.others
      .filter((q) => q.helps && !q.down)
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))) {
      if (left <= 0 || Math.hypot(o.x - me.x, o.z - me.z) > HELPS_FROM) break;
      left -= each(o.helps! * (input.force.lift / Math.max(1, input.force.push)));
      by.push(o.name ?? 'Somebody');
    }
    if (left > 0)
      return `${p.label}: too heavy to stand up ${by.length ? 'even together' : 'by yourself'}, about ${Math.round(kg)} kg. Bit by bit it goes: see the Actions menu.`;
    const to = standsAt(p, room, (q) => takesFloor(q) && q.h > 0.12 && !this.falls.has(q.key));
    if (!to) return `${p.label}: there is no room to stand it up here.`;
    this.falls.fall({ key, how: 'stand', to });
    if (by.length) this.notice = `${by.join(' and ')} ${by.length > 1 ? 'help' : 'helps'} you get it up.`;
    return null;
  }
  /** Where their hands are on it: from the middle of the floor, how high, how far apart, and how much of it weighs on them. */
  gripNow(): { x: number; z: number; y: number; wide: number; load: number } | null {
    const p = this.hold && this.pieceNow(this.hold.key);
    if (!p || !this.hold) return null;
    const { x, z, lift } = this.hold;
    const foot = p.y ?? 0;
    const load = lift ? this.share : 0;
    if (lift !== 'all') {
      const at = rotated(x, z, p.turn / DEG);
      const low = foot + Math.min(p.h * 0.8, 0.95);
      return { x: p.x + at.x, z: p.z + at.z, y: lift ? Math.max(0.55, Math.min(low, 0.8)) : Math.max(0.35, low), wide: 0.19, load };
    }
    // Carried, it is between their hands, which have gone in along its sides.
    const side = Math.abs(x) / p.w > Math.abs(z) / p.d;
    const [across, deep] = side ? [p.d, p.w] : [p.w, p.d];
    const into = Math.min(0.16, deep * 0.3);
    const at = rotated(side ? x - Math.sign(x) * into : x, side ? z : z - Math.sign(z) * into, p.turn / DEG);
    const y = foot + this.up + Math.min(p.h * 0.42, 0.5);
    return { x: p.x + at.x, z: p.z + at.z, y: Math.max(0.3, Math.min(y, 1.8)), wide: Math.max(0.15, Math.min(across / 2, 0.34)), load };
  }
  /** What they carry, as a share of all they could. */
  private share = 0;
  /** Lift what they hold, all of it or one end, or put it down again. Returns why not. */
  lift(input: PushInput): string | null {
    const { hold } = this;
    const { room } = input;
    const p = hold && this.pieceNow(hold.key);
    if (!hold || !p || !room) return 'You aren’t holding anything.';
    if (hold.lift) {
      delete hold.lift;
      return null;
    }
    const { can, why } = this.canLift(p, input, room);
    if (!can) return why;
    if (!this.physics && !this.begin(room, input)) return why;
    hold.lift = can;
    return null;
  }
  /** Somebody comes over to take the end across from them. */
  join(o: { id: string; name: string; force: number }, input: PushInput): boolean {
    const { hold } = this;
    const { room } = input;
    const p = hold && this.pieceNow(hold.key);
    if (!hold || !p || !room || hold.with.some((w) => w.id === o.id)) return false;
    const spot = this.freeSpot(p, hold, room);
    if (!spot) return false;
    hold.with.push({ ...o, ...spot });
    return true;
  }
  /** Who has got to it by now, and who had to go. */
  private gathered(hold: Hold, p: StandingPiece, input: PushInput, room: RoomNow): void {
    if (!hold.with.length) return;
    const gone = hold.with.filter((w) => !input.others.some((o) => o.id === w.id));
    if (gone.length) hold.with = hold.with.filter((w) => !gone.includes(w));
    for (const h of this.helpers(room)) {
      const o = input.others.find((q) => q.id === h.id)!;
      const w = hold.with.find((q) => q.id === h.id)!;
      // Once they have hold of it they keep it, unless they are left well behind.
      w.there = Math.hypot(o.x - h.x, o.z - h.z) < (w.there ? 0.9 : 0.15);
    }
    if (!hold.lift) return;
    const { can } = this.canLift(p, input, room);
    if (can === 'all' || can === hold.lift) return;
    if (can) hold.lift = can;
    else delete hold.lift;
    this.notice = `${p.label}: too much for you alone. It comes down.`;
  }
  /** Where those who help stand, in the world, and which way they face. */
  helpers(room: RoomNow): { id: string; x: number; z: number; yawRad: number }[] {
    const { hold } = this;
    const p = hold && this.pieceNow(hold.key);
    if (!hold || !p) return [];
    return hold.with.map((w) => {
      const edge = rotated(w.x, w.z, p.turn / DEG);
      const out = stepBack(p, w);
      // Against a wall they squeeze in beside it.
      const x = Math.max(0.25 - room.w / 2, Math.min(room.w / 2 - 0.25, out.x));
      const z = Math.max(0.25 - room.d / 2, Math.min(room.d / 2 - 0.25, out.z));
      return { id: w.id, x: room.mid.x + x, z: room.mid.z + z, yawRad: Math.atan2(p.x + edge.x - x, p.z + edge.z - z) };
    });
  }
  /** From one spot to another, past the corners of what they hold and not through it. */
  around(from: { x: number; z: number }, to: { x: number; z: number }, room: RoomNow | null): { x: number; z: number }[] {
    const p = this.hold && this.pieceNow(this.hold.key);
    if (!p || !room) return [to];
    const own = (q: { x: number; z: number }) => rotated(q.x - room.mid.x - p.x, q.z - room.mid.z - p.z, -p.turn / DEG);
    const [a, b] = [own(from), own(to)];
    const [hw, hd] = [p.w / 2 + 0.3, p.d / 2 + 0.3];
    const clear = (s: { x: number; z: number }, e: { x: number; z: number }) => {
      for (let i = 1; i < 20; i++) {
        const t = i / 20;
        if (Math.abs(s.x + (e.x - s.x) * t) < hw - 0.02 && Math.abs(s.z + (e.z - s.z) * t) < hd - 0.02) return false;
      }
      return true;
    };
    if (clear(a, b)) return [to];
    const corners = [{ x: hw, z: hd }, { x: hw, z: -hd }, { x: -hw, z: -hd }, { x: -hw, z: hd }]; // prettier-ignore
    const ways = corners.flatMap((c, i) => [[c], [c, corners[(i + 1) % 4]!], [c, corners[(i + 3) % 4]!]]);
    const long = (way: { x: number; z: number }[]) =>
      [...way, b].reduce((n, q, i) => n + Math.hypot(q.x - (i ? way[i - 1]! : a).x, q.z - (i ? way[i - 1]! : a).z), 0);
    const fits = ways.filter((way) => [...way, b].every((q, i) => clear(i ? way[i - 1]! : a, q)));
    const best = (fits.length ? fits : ways).reduce((m, way) => (long(way) < long(m) ? way : m));
    const world = (q: { x: number; z: number }) => {
      const r = rotated(q.x, q.z, p.turn / DEG);
      return { x: room.mid.x + p.x + r.x, z: room.mid.z + p.z + r.z };
    };
    return [...best.map(world), to];
  }
  /** What there is to say about what they hold. */
  holding(input: PushInput): HoldNow | null {
    const { hold } = this;
    const { room } = input;
    const p = hold && this.pieceNow(hold.key);
    if (!hold || !p || !room) return null;
    const ask = input.others.flatMap((o) => (o.helps && o.name && !hold.with.some((w) => w.id === o.id) ? [{ id: o.id, name: o.name }] : []));
    const { can, why } = this.canLift(p, input, room);
    const kg = Math.round((this.heft.get(p.key) ?? heftOf(this.game, room.place, p)).kg);
    return {
      label: p.label,
      kg,
      lift: hold.lift ?? null,
      can,
      why,
      ask: hold.with.length ? [] : ask.slice(0, 2),
      helpers: hold.with.filter((w) => w.there).length,
      coming: hold.with.filter((w) => !w.there).length,
      over: this.whyNotOver(p, hold, input, room),
      aiming: this.wind !== null,
    };
  }

  /** Those who have hold of it too, and those who stand by it and put a shoulder to it. */
  private helping(p: StandingPiece, input: PushInput, room: RoomNow): { id: string; force: number }[] {
    const held = this.hold?.key === p.key ? this.hold.with : [];
    const by = input.others.filter((o) => o.helps && !o.down && !held.some((w) => w.id === o.id) && this.beside(p, o, room));
    return [...held.filter((w) => w.there), ...by.map((o) => ({ id: o.id, force: o.helps! }))];
  }
  /** Who has hold of it with them. Standing by is enough to push, but not to carry. */
  private hands(p: StandingPiece): { force: number }[] {
    return this.hold?.key === p.key ? this.hold.with.filter((w) => w.there) : [];
  }
  /** Kilograms all of them together can carry. */
  private carries(p: StandingPiece, input: PushInput, room: RoomNow): number {
    const helpers = this.hands(p).reduce((n, o) => n + o.force, 0) * (input.force.lift / Math.max(1, input.force.push));
    return ((input.force.lift + helpers) * (this.ruleAt(room.place) === 'easy' ? 6 : 1)) / (9.81 * weightOf(input));
  }
  private canLift(p: StandingPiece, input: PushInput, room: RoomNow): { can: Lifted | null; why: string } {
    const { kg } = this.heft.get(p.key) ?? heftOf(this.game, room.place, p);
    const most = this.carries(p, input, room);
    const alone = !this.hands(p).length;
    const long = Math.max(p.w, p.d) > ALONE_M && alone && this.ruleAt(room.place) !== 'easy';
    if (kg <= most && !long) return { can: 'all', why: '' };
    const why =
      kg <= most
        ? 'Too long to carry by yourself.'
        : `Too heavy to carry: about ${Math.round(kg)} kg, and ${alone ? 'you' : 'you both'} manage ${Math.round(most)}.`;
    return { can: kg / 2 <= most ? 'end' : null, why };
  }
  /**
   * Where hands find a hold: on the edge they stand at, both of them clear of its corners. Every piece has these places,
   * whatever it is, as they come from its size alone.
   */
  private gripSpot(p: StandingPiece, at: { x: number; z: number }): { x: number; z: number } {
    const l = rotated(at.x - p.x, at.z - p.z, -p.turn / DEG);
    const along = (v: number, half: number) => Math.max(-Math.max(0, half - CORNER_M), Math.min(Math.max(0, half - CORNER_M), v));
    // The edge they are furthest in front of.
    return Math.abs(l.x) - p.w / 2 > Math.abs(l.z) - p.d / 2
      ? { x: (Math.sign(l.x) || 1) * (p.w / 2), z: along(l.z, p.d / 2) }
      : { x: along(l.x, p.w / 2), z: (Math.sign(l.z) || 1) * (p.d / 2) };
  }
  /** The place for the next pair of hands: as far from the others as it gets, where there is room to stand. */
  private freeSpot(p: StandingPiece, hold: Hold, room: RoomNow): { x: number; z: number } | null {
    const long = p.w >= p.d ? [{ x: p.w / 2, z: 0 }, { x: -p.w / 2, z: 0 }] : [{ x: 0, z: p.d / 2 }, { x: 0, z: -p.d / 2 }]; // prettier-ignore
    const wide = p.w >= p.d ? [{ x: 0, z: p.d / 2 }, { x: 0, z: -p.d / 2 }] : [{ x: p.w / 2, z: 0 }, { x: -p.w / 2, z: 0 }]; // prettier-ignore
    const taken = [hold, ...hold.with];
    const gap = (q: { x: number; z: number }) => Math.min(...taken.map((t) => Math.hypot(t.x - q.x, t.z - q.z)));
    const free = [...long, ...wide].filter((q) => {
      const at = stepBack(p, q);
      if (gap(q) < 0.3 || Math.abs(at.x) > room.w / 2 - 0.2 || Math.abs(at.z) > room.d / 2 - 0.2) return false;
      return !room.standing.some((o) => {
        if (o.key === p.key || o.hidden || o.wall || (o.y ?? 0) > 0 || o.h < 0.3) return false;
        const l = toPiece(this.pieceNow(o.key) ?? o, at.x, at.z);
        return Math.abs(l.x) < o.w / 2 + 0.05 && Math.abs(l.z) < o.d / 2 + 0.05;
      });
    });
    return free.length ? free.reduce((best, q) => (gap(q) > gap(best) + 0.01 ? q : best)) : null;
  }
  /** Up off the floor, or down again, with everything on it. */
  private raise(dt: number): void {
    const all = this.hold?.lift === 'all' ? this.pieceNow(this.hold.key) : null;
    const light = 1 - Math.min(1, this.share / 0.85);
    const high = all ? Math.max(LIFT_M, Math.min(HIGHEST_LIFT_M, LIFT_M + (CHEST_M - all.h / 2 - LIFT_M) * Math.sqrt(light))) : 0;
    const swung = this.wind === null || !all ? 0 : Math.max(0, Math.min(SWUNG_M, OVERHEAD_M - all.h / 2 - high)) * Math.min(1, this.wind / 0.5);
    const to = high + swung;
    if (this.up === to && !to) return;
    const most = dt * (swung ? 1.6 : 0.6 + light * 1.1);
    this.up += Math.max(-most, Math.min(most, to - this.up));
    const key = this.hold?.key ?? this.pushed?.key;
    const p = key && this.first.find((q) => q.key === key);
    const now = p && this.pieceNow(p.key);
    if (!p || !now) return;
    let more = false;
    for (const [id, pose] of movedWith(p, { x: now.x, z: now.z, turn: now.turn }, this.first)) {
      const known = this.lifted.get(id);
      more ||= !known;
      if (known) known.up = this.up;
      else this.lifted.set(id, { ...pose, up: this.up });
    }
    if (more) this.show();
  }

  /** Everything stands where it is just now: save it. Called before the game is saved, too. */
  record(): void {
    const { room, physics } = this;
    if (!room || !physics) return;
    const now = this.standing();
    const moves = now.flatMap((p): RoomPieceMove[] => {
      const old = this.first.find((q) => q.key === p.key)!;
      // Bumped into and no more: it stands as it stood.
      if (Math.hypot(p.x - old.x, p.z - old.z) < 0.015 && Math.abs(((p.turn - old.turn + 540) % 360) - 180) < 1) return [];
      return [{ key: p.key, x: p.x, z: p.z, turn: p.turn }];
    });
    if (!moves.length) return;
    const whole: RoomArrangement = { w: room.w, d: room.d, pieces: this.first.map(plainPiece) };
    const piles = pilesMoved(this.piles, this.first, now, room.mid);
    if (!settlePushed(this.game, this.game.player.id, room.place, room.room, moves, whole, piles)) return;
    this.first = now;
    this.draft = this.draft && { ...this.draft, arrangement: roomLayout(this.game.world, room.place, room.room) ?? this.draft.arrangement };
    if (this.draft) setDraft(this.game.world, this.draft);
  }
  /** Let everything come to rest where it is. */
  settle(): void {
    this.letGo();
    this.trying = 0;
    this.up = 0;
    this.ripe = false;
    if (!this.physics) return;
    this.handled.clear();
    this.record();
    if (draftIn(this.game.world) === this.draft) setDraft(this.game.world, null);
    this.physics = this.room = this.draft = null;
    this.lifted = new Map();
    this.up = this.quiet = 0;
    this.redraw();
  }

  // ------------------------------------------------------------------------------------------------ the room

  private easy = false;
  private rule: { at: number; place: string; is: ReturnType<typeof pushingRule> } | null = null;
  private seen: RoomNow | null = null;

  /** Looked up again when a room is walked into, or a little while has gone by. */
  private ruleAt(place: string): ReturnType<typeof pushingRule> {
    if (this.rule?.place !== place || this.clock - this.rule.at > 1)
      this.rule = { place, at: this.clock, is: pushingRule(this.game, this.game.player.id, place) };
    return this.rule.is;
  }
  /** Lift nothing yet, only weigh everything up. */
  private begin(room: RoomNow, input: PushInput): boolean {
    const { game } = this;
    this.easy = this.ruleAt(room.place) === 'easy';
    this.room = room;
    this.first = room.standing;
    this.piles = pilesOn(game, room, input.things());
    const floor = this.first.filter((p) => takesFloor(p) && !this.falls.has(p.key));
    this.rugs = this.first.filter((p) => p.h <= 0.12 && p.w * p.d > 0.3 && /rug|carpet/.test(`${p.of} ${p.label}`.toLowerCase()));
    const shapes = floor.map((p) => heftOf(game, room.place, p).shape);
    this.heft = new Map(floor.map((p, i) => [p.key, heftOf(game, room.place, p, undefined, shapes.filter((s) => s === shapes[i]).length)]));
    const [hw, hd] = [room.w / 2 - room.inset, room.d / 2 - room.inset];
    const me = input.me.r * 1.4;
    this.physics = new FloorPhysics(
      [
        ...floor
          // Somebody can stand on a mat, and nothing is stopped by it.
          .filter((p) => p.h > 0.12)
          .map((p) => {
            const { kg, feet, shape } = this.heft.get(p.key)!;
            const { starts, slides } = this.gripOf(feet, p, room, input.floor);
            const body = { id: p.key, x: p.x, z: p.z, yaw: p.turn / DEG, w: p.w, d: p.d, mass: kg, grip: slides, starts };
            if (HOLLOW.has(shape)) return { ...body, hollow: true };
            return TUCKS.has(shape) ? { ...body, low: { back: shape === 'stool' ? 0 : 0.1 } } : body;
          }),
        // The stairs stay where they are, unless something has been put into them: that has to be able to come out again.
        ...room.built
          .filter((b) => !b.way && !floor.some((p) => depthBetween(p, { ...b, turn: 0 }) > 0.03))
          .map((b, i) => ({ id: `built:${i}`, x: b.x, z: b.z, yaw: 0, w: b.w, d: b.d, mass: Infinity, grip: 1 })),
        // What has fallen over lies in the way, unless it rests on top of a standing piece.
        ...this.first.flatMap((p) => {
          const foot = p.fallen && !this.falls.has(p.key) && footOf(p);
          return foot && !floor.some((f) => f.h > 0.12 && depthBetween(f, foot) > 0.03)
            ? [{ id: `fallen:${p.key}`, x: foot.x, z: foot.z, yaw: foot.turn / DEG, w: foot.w, d: foot.d, mass: Infinity, grip: 1 }]
            : [];
        }),
        // Nobody is run over: people stand like posts.
        { id: ME, x: input.me.x - room.mid.x, z: input.me.z - room.mid.z, yaw: 0, w: me, d: me, mass: Infinity, grip: 1 },
        ...input.others.map((o) => ({ id: WHO + o.id, x: o.x - room.mid.x, z: o.z - room.mid.z, yaw: 0, w: 0.42, d: 0.42, mass: Infinity, grip: 1 })),
      ],
      { minX: -hw, maxX: hw, minZ: -hd, maxZ: hd },
      weightOf(input),
    );
    this.quiet = 0;
    return true;
  }
  /** What it stands on, on what is underneath: the floor of the room, or a rug. */
  private gripOf(feet: string, p: { x: number; z: number }, room: RoomNow, dry: number): Grip {
    const on = (r: { x: number; z: number; w: number; d: number; turn: number }) => {
      const l = rotated(p.x - r.x, p.z - r.z, -r.turn / DEG);
      return Math.abs(l.x) < r.w / 2 && Math.abs(l.z) < r.d / 2;
    };
    const rug = (room.rug && on({ ...room.rug, turn: 0 })) || this.rugs.some(on);
    return gripOn(this.game, feet, rug ? 'carpet' : room.floor, dry * physicsRulesOf(this.game).grip);
  }
  private people(input: PushInput, room: RoomNow): void {
    const { physics } = this;
    if (!physics) return;
    physics.place(ME, input.me.x - room.mid.x, input.me.z - room.mid.z);
    for (const o of input.others) {
      // Whoever carries it with them isn't in its way.
      const off = this.hold?.with.some((w) => w.id === o.id) ? 1e3 : 0;
      physics.place(WHO + o.id, o.x - room.mid.x + off, o.z - room.mid.z);
    }
    for (const p of this.first) {
      const heft = this.heft.get(p.key);
      if (!heft || heft.kg === Infinity) continue;
      const it = this.pieceNow(p.key)!;
      const taken = input.others.some((o) => o.down && farFrom(this.boxOf(it), o.x - room.mid.x, o.z - room.mid.z) < 0.2);
      physics.setMass(p.key, taken ? Infinity : heft.kg);
      if (!physics.get(p.key)?.awake && this.hold?.key !== p.key) continue;
      // On to the rug, or off it.
      const lift = this.hold?.key === p.key ? this.hold.lift : undefined;
      const { starts, slides } = this.gripOf(heft.feet, it, room, input.floor);
      // One end up, and the floor holds only the other half.
      const held = lift === 'all' ? 0.15 : lift ? 0.5 : 1;
      physics.setGrip(p.key, slides * held, starts * held);
    }
  }
  /** What moves is drawn by itself, and the rest of the room stays as it is. */
  private take(physics: FloorPhysics): void {
    let more = false;
    const put = (key: string, pose: Pose) => {
      const known = this.lifted.get(key);
      if (known) return void Object.assign(known, pose);
      this.lifted.set(key, pose);
      more = true;
    };
    for (const b of physics.awake()) {
      if (b.id === ME || b.id.startsWith(WHO)) continue;
      const p = this.first.find((q) => q.key === b.id)!;
      const pose = { x: b.x, z: b.z, turn: cleanTurn(b.yaw * DEG) };
      // Nothing is picked out of the room before it has really moved.
      if (!this.lifted.has(b.id) && Math.hypot(p.x - b.x, p.z - b.z) < 0.001 && Math.abs(p.turn / DEG - b.yaw) < 0.001) continue;
      for (const [key, at] of movedWith(p, pose, this.first)) put(key, at);
    }
    if (more) this.show();
  }
  private show(): void {
    const { room } = this;
    if (!room) return;
    const arrangement: RoomArrangement = { w: room.w, d: room.d, pieces: this.first.map(plainPiece) };
    this.draft = {
      place: room.place,
      room: room.room,
      arrangement: this.draft?.arrangement ?? arrangement,
      lifted: this.lifted,
      piles: this.piles,
      mid: room.mid,
    };
    setDraft(this.game.world, this.draft);
    this.redraw();
  }

  private standing(): StandingPiece[] {
    return this.first.map((p) => {
      const at = this.lifted.get(p.key);
      const mm = (v: number) => Math.round(v * 1000) / 1000;
      return at ? { ...p, x: mm(at.x), z: mm(at.z), turn: at.turn } : p;
    });
  }
  private pieceNow(key: string): StandingPiece | null {
    const p = (this.physics ? this.first : (this.seen?.standing ?? [])).find((q) => q.key === key);
    const at = this.lifted.get(key);
    return p ? (at ? { ...p, ...at } : p) : null;
  }
  private boxOf(p: StandingPiece) {
    return { x: p.x, z: p.z, yaw: p.turn / DEG, w: p.w, d: p.d };
  }
  private beside(p: StandingPiece, o: { x: number; z: number }, room: RoomNow): boolean {
    return farFrom(this.boxOf(p), o.x - room.mid.x, o.z - room.mid.z) < 1;
  }
  private handOn(p: StandingPiece): { x: number; z: number } {
    const at = rotated(this.hold!.x, this.hold!.z, p.turn / DEG);
    return { x: p.x + at.x, z: p.z + at.z };
  }
  /** The nearest spot of it to somebody. */
  private touch(p: StandingPiece, at: { x: number; z: number }): { x: number; z: number } {
    const l = rotated(at.x - p.x, at.z - p.z, -p.turn / DEG);
    const held = (v: number, half: number) => Math.max(-half, Math.min(half, v));
    // Standing in it, as with a chair: the edge behind them.
    const inside = Math.abs(l.x) < p.w / 2 && Math.abs(l.z) < p.d / 2;
    const spot = inside ? l : { x: held(l.x, p.w / 2), z: held(l.z, p.d / 2) };
    const out = rotated(spot.x, spot.z, p.turn / DEG);
    return { x: p.x + out.x, z: p.z + out.z };
  }
  /** How high it is just there. */
  private highBy(p: StandingPiece, at: { x: number; z: number }): number {
    const own = rotated(at.x - p.x, at.z - p.z, -p.turn / DEG);
    return (p.made && highAt(p.made(), own.x, own.z)) || p.h;
  }
  /** What is right in front of somebody who keeps walking that way. */
  private ahead(at: { x: number; z: number }, r: number, go: { x: number; z: number }, room: RoomNow): StandingPiece | null {
    this.seen = room;
    let best: StandingPiece | null = null;
    let near = Infinity;
    for (const was of this.physics ? this.first : room.standing) {
      if (!takesFloor(was) || was.fixed || was.h <= 0.12 || this.falls.has(was.key)) continue;
      const p = this.pieceNow(was.key)!;
      // Far off: most of them.
      if (Math.abs(p.x - at.x) + Math.abs(p.z - at.z) > p.w + p.d + 1) continue;
      const box = this.boxOf(p);
      const far = farFrom(box, at.x, at.z);
      // Askew it is stepped round in squares, which keeps one a little further off.
      if (far > r + REACH + (p.turn % 90 ? 0.1 : 0)) continue;
      // Already in it, as when they get up from a chair: they walk out of it.
      if (far <= 0 && !this.lifted.has(was.key)) continue;
      const spot = far > 0 ? this.touch(p, at) : p;
      const [dx, dz] = [spot.x - at.x, spot.z - at.z];
      const toward = (dx * go.x + dz * go.z) / Math.max(1e-6, Math.hypot(dx, dz));
      if (toward < 0.6 || far - toward * 0.1 >= near) continue;
      best = p;
      near = far - toward * 0.1;
    }
    return best;
  }
  private whyNot(p: StandingPiece, kg: number, input: PushInput, room: RoomNow): string | null {
    if (input.others.some((o) => o.down && farFrom(this.boxOf(p), o.x - room.mid.x, o.z - room.mid.z) < 0.2)) return `Somebody is on it.`;
    if (kg === Infinity) return `${p.label}: it is fixed in place.`;
    const feet = this.heft.get(p.key)?.feet ?? 'wood';
    const need = (share: number) => kg * 9.81 * weightOf(input) * share > input.force.push;
    if (!need(this.gripOf(feet, p, room, input.floor).starts)) return 'Something is in the way.';
    // On bare boards it would have gone.
    const stuck = !need(gripOn(this.game, feet, 'boards').starts) ? ', and it grips the floor here' : '';
    return `${p.label}: too heavy for you, about ${Math.round(kg)} kg${stuck}.`;
  }
}
const ME = '~me';
const WHO = '~who:';
