import {
  cleanTurn,
  evaluateImpact,
  gravityAt,
  groundPiles,
  loosen,
  physicsRulesOf,
  pushingRule,
  restThings,
  settlePushed,
  smallItemOf,
  type Loosened,
  type RestingThing,
  type RoomPieceMove,
  type SmallHome,
  type Surface,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { SolidPhysics, STEP, type Pose, type Solid, type SolidSpec } from '../physics/solid';
import { plainPiece, ridersOf, setTumbling, type Pose as PieceAt, type StandingPiece } from './arranged-room';
import { rotated } from './facing';
import { handHeight, liesAt, lyingBox, roundLying, solidShapes } from './fallen-pieces';
import type { Joints } from './fallen-pose';
import { heftOf } from './piece-weight';
import type { BodyPart, Ragdoll } from './ragdoll';
import type { LooseThing } from './street-things';
import type { MovingPiece } from './room-pushing';
import { lookOf, setStirred, SMALL, smallWeight } from './small-parts';
import { over, pieceSolid, pileWeight, solidityOf, wallSolids } from './thing-solids';
import { both, lieOf, turnedBy, yawed } from './tilted';
import type { WorldAABB } from './world-interfaces';

// Loose things that fall, roll and get kicked about. Between the game, which knows where things lie, and our own
// physics, which knows nothing of the game. It is built when something begins to move, out of what is near, and it is
// gone again once everything lies still: then the game is told where, in one event. Until something moves it costs nothing.

/** What is about somebody, in world metres. */
export interface Around {
  /** The room they are in, or null out of doors. */
  room: {
    id: string;
    mid: { x: number; y: number; z: number };
    w: number;
    d: number;
    inset: number;
    place: string;
    standing: readonly StandingPiece[];
    built: readonly { x: number; z: number; w: number; d: number; way?: boolean }[];
  } | null;
  surfaces: readonly Surface[];
  ground: (x: number, z: number) => number;
  /** Walls, trees, cars and so on out of doors, near a spot. */
  boxes: (x: number, z: number, r: number) => readonly { minX: number; maxX: number; minZ: number; maxZ: number; y0: number; y1: number }[];
  /** The nearest spot out of doors that isn't inside something. */
  free: (x: number, z: number) => { x: number; z: number };
  /** The small things that are still on their furniture, and where it is now. */
  small?: () => readonly LooseThing[];
  /** Whoever else is about: things bounce off them, and they notice. */
  people?: () => readonly { id: string; x: number; y: number; z: number }[];
}
/** A hand on something: where it is wanted, by its middle, and how hard the hand can pull. */
export interface Grip {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Newtons. */
  most: number;
}
/** Somebody was hit by something, this fast. */
export interface Hit {
  who: string;
  id: string;
  speed: number;
  /** A piece of furniture, when it was that: what it is called, what it weighs, which way it went, and how high up it got them. */
  piece?: { label: string; kg: number; way: Way; high: number };
}
/** A thing shattered or spilled on impact; queued for the session to emit once per frame. */
export interface BrokenImpact {
  kind: 'break' | 'spill';
  pileId?: string;
  itemId?: string;
  smallHome?: SmallHome;
  place: string;
  room: string | null;
  x: number;
  z: number;
  y: number;
  material?: string;
  color?: string;
  accent?: string;
  label: string;
  liquid?: string | null;
  speed: number;
}
type Flying = { x: number; y: number; z: number; yawRad: number; v?: { x: number; y: number; z: number }; spin?: number };
export interface Walker {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

type Way = { x: number; z: number };
/** What gets a piece of furniture off its feet, or back on them. Spots are from the middle of the room. */
export type Fall = {
  key: string;
  /** Where it and what stands on it are just now, if they were being moved. */ poses?: ReadonlyMap<string, PieceAt>;
} & (
  | { how: 'tip'; at: Way; way: Way; /** Newtons. */ most: number }
  | { how: 'hit'; at: Way; way: Way; /** Newton seconds. */ j: number; high?: number }
  | { how: 'throw'; v: { x: number; y: number; z: number }; spin: number }
  | { how: 'stand'; to: { x: number; z: number; turn: number } }
);
/** A piece that isn't furniture for the moment, but a thing with a weight among the others. */
interface LoosePiece {
  piece: StandingPiece;
  kg: number;
}
type Steered =
  | { how: 'tip'; hand: [number, number, number]; edge: [number, number, number]; deep: number; way: Way; most: number; left: number }
  | { how: 'stand'; from: Pose; to: Pose; t: number; long: number };

/** Turned as fast as people push things over, in radians a second, and given up after so long. */
const TIPS_AT = 1.3;
const TIPS_S = 2.6;
/** What hits a standing piece has to hit it this hard, in newton seconds for each of its kilograms. */
const MOVES_IT = 0.45;
/** Something nearly as heavy only has to lean on it. */
const LEANS_ON = 0.06;
const AS_HEAVY = 0.3;
/** Only what one person could carry, where the rules of the world say so. */
const LIGHT_KG = 25;
/** It stands when it is this straight, and this near the floor. */
const STRAIGHT = 0.9985;
const ON_FLOOR = 0.03;

/** Things this near to what moves are part of it. */
const NEAR_M = 3.5;
/** From about as high as hands are. */
const HANDS_M = 0.8;
/** Nobody kicks aside what is heavier. */
/** So long an open hand stays against what it pushes. */
const SHOVE_S = 0.12;
const KICKS_KG = 6;
const KICKS_FROM = 0.4;
/** After this long it is put to rest, whatever it still does. */
const LONGEST_S = 12;
/** A piece that changes its speed by this much at once, in m/s, shakes what stands on it. */
const JOLT = 0.35;
/** And by this much in careful hands: nobody starts or stops that hard on purpose. */
const JOLT_HELD = 1.4;
const ME = 'me';
const PIECE = 'piece:';
const BODY = 'body:';
const WHO = 'who:';
/** A hand moves no faster than this, and is this eager to get there. */
const HAND_MPS = 5;
const EAGER = 14;
/** What is hit at this speed is noticed. */
const NOTICED = 1.6;
/** So long after letting go of something their own body isn't in its way. */
const CLEAR_S = 0.5;
const FEET = 0.16;
/** An arm or a hip takes along what stands this near, if it is light, when they go at least this fast. */
const BRUSHES_M = 0.42;
const BRUSHES_KG = 1.2;
const BRUSHES_FROM = 2.3;

export class ThingPhysics {
  private physics: SolidPhysics | null = null;
  /** What it was built about: everything in it counts from here. */
  private from = { x: 0, y: 0, z: 0, room: null as string | null, place: '' };
  private around: Around | null = null;
  /** Those that have moved since. */
  private readonly moved = new Set<string>();
  private readonly looks = new Map<string, LooseThing>();
  /** Pieces that are drawn without their small things for now, and those by themselves, as they stood. */
  private readonly bare = new Map<string, LooseThing[]>();
  private seen: unknown = undefined;
  private readonly speeds = new Map<string, { vx: number; vz: number }>();
  private time = 0;
  private version = 0;
  private where = '';
  private shown: { version: number; list: readonly LooseThing[]; out: readonly LooseThing[] } | null = null;
  /** Everything lies still: time to tell the game where. */
  ripe = false;
  private grip: Grip | null = null;
  private clear = 0;
  /** Just laid down by the game, and where it really starts from. */
  private readonly fresh = new Map<string, Flying>();
  private hits: Hit[] = [];
  private blows: Hit[] = [];
  private breaks: BrokenImpact[] = [];
  private readonly spilled = new Set<string>();
  /** Placed via menu "Put down" tumble: spared from smashing on its own initial drop. */
  private readonly placed = new Set<string>();
  private readonly shoves = new Map<string, { v: { x: number; z: number }; most: number; left: number }>();

  private readonly pieces = new Map<string, LoosePiece>();
  private readonly steered = new Map<string, Steered>();
  private readonly poses = new Map<string, PieceAt>();
  private falls: Fall[] = [];
  private readonly told = new Set<string>();
  /** Bodies that fall, and those that are about to. */
  private readonly dolls = new Map<string, Ragdoll>();
  private drops: { doll: Ragdoll; at: Flying }[] = [];
  /** Something worth saying, once. */
  said: string | null = null;

  constructor(
    private readonly game: Game,
    /** Draw the room again: a piece has come out of it, or is back in it. */
    private readonly redraw: () => void = () => {},
  ) {}

  /** Goes up with everything that moves, so that views know when to draw again. */
  get stirred(): number {
    return this.version;
  }
  get active(): boolean {
    return !!this.physics;
  }

  /** Take hold of something that lies there, or move the hand that has it. Null lets go: it goes on as fast as it went, or as `v` says. */
  hold(grip: Grip | null, v?: { x: number; y: number; z: number }): void {
    const b = this.grip && this.physics?.bodies.get(this.grip.id);
    if (!grip && b) {
      this.clear = CLEAR_S;
      this.time = 0;
      // A hand that opens lets go gently, unless it throws.
      const slow = Math.min(1, 0.6 / (Math.hypot(b.vx, b.vy, b.vz) || 1));
      [b.vx, b.vy, b.vz] = v ? [v.x, v.y, v.z] : [b.vx * slow, b.vy * slow, b.vz * slow];
    }
    this.grip = grip;
  }
  get holds(): string | null {
    return this.grip?.id ?? null;
  }
  /** Where the middle of something is that is on the move, and how fast it goes. */
  whereIs(id: string): { x: number; y: number; z: number; speed: number } | null {
    const b = this.physics?.bodies.get(id);
    return b ? { x: b.x + this.from.x, y: b.y + this.from.y, z: b.z + this.from.z, speed: Math.hypot(b.vx, b.vy, b.vz) } : null;
  }
  /** The game has just put it on the ground; it is really still in the air here, or flying. */
  launch(id: string, from: Flying): void {
    this.fresh.set(id, from);
  }
  /** An open hand that goes this way at this speed, against the upper part of something: what is tall falls over, what is
   *  flat slides, and what is heavy hardly moves. `most` is how hard they can push, in newtons. */
  shove(id: string, v: { x: number; z: number }, most: number): void {
    this.placed.delete(id);
    this.shoves.set(id, { v, most, left: SHOVE_S });
  }
  /** A piece of furniture goes over, flies, or is stood up again. It happens with the next step. */
  fall(f: Fall): void {
    this.falls.push(f);
  }
  /** Somebody falls: from the next step on their body is one of the things. */
  drop(doll: Ragdoll, at: { x: number; y: number; z: number; yawRad: number }): void {
    this.drops.push({ doll, at });
  }
  /** Where a body is by now, in the world, and how fast it still goes. Null when it isn't among the things any more. */
  bodyOf(doll: Ragdoll): { joints: Joints; speed: number } | null {
    if (this.drops.some((d) => d.doll === doll)) return { joints: doll.start, speed: Infinity };
    const { physics, from } = this;
    if (!physics || !this.dolls.has(doll.id)) return null;
    const local = doll.joints((id) => physics.bodies.get(id)?.pose() ?? null);
    if (!local) return null;
    const joints = Object.fromEntries(Object.entries(local).map(([k, p]) => [k, { x: p.x + from.x, y: p.y + from.y, z: p.z + from.z }]));
    const speed = Math.max(...(['hips', 'chest', 'head'] as BodyPart[]).map((p) => this.speedOf(doll.of(p))));
    return { joints: joints as unknown as Joints, speed };
  }
  private speedOf(id: string): number {
    const b = this.physics!.bodies.get(id);
    return b?.awake ? Math.hypot(b.vx, b.vy, b.vz) : 0;
  }
  /** They get up: what lay on them comes down. */
  lift(doll: Ragdoll): void {
    this.drops = this.drops.filter((d) => d.doll !== doll);
    const { physics } = this;
    if (!this.dolls.delete(doll.id) || !physics) return;
    const mid = physics.bodies.get(doll.of('hips'));
    for (const { id } of doll.solids) {
      physics.remove(id);
      this.moved.delete(id);
    }
    if (mid) for (const [id, b] of physics.bodies) if (b.im && Math.hypot(b.x - mid.x, b.z - mid.z) < b.reach + 1.2) physics.wake(id);
    this.time = 0;
  }
  private startDrop(items: readonly LooseThing[], around: () => Around, d: { doll: Ragdoll; at: Flying }): void {
    this.begin(items, around, d.at);
    const { from } = this;
    const physics = this.physics!;
    this.dolls.set(d.doll.id, d.doll);
    for (const s of d.doll.solids) physics.add({ ...s, x: s.x! - from.x, y: s.y! - from.y, z: s.z! - from.z });
    for (const l of d.doll.links) physics.link(l);
  }
  /** Whether a piece is among what moves: nobody can take hold of it meanwhile. */
  has(piece: string): boolean {
    return this.poses.has(piece) || this.falls.some((f) => f.key === piece);
  }
  /** What falling furniture takes up just now, for whoever walks there. With `lying` only what hardly moves any more. */
  obstacles(lying = false): WorldAABB[] {
    if (!this.poses.size) return [];
    return [...this.poses].flatMap(([key, p]) => {
      if (lying && this.speedOf(PIECE + key) > 0.4) return [];
      const box = lyingBox(this.pieces.get(key)!.piece.made!(), { x: p.x + this.from.x, y: p.up!, z: p.z + this.from.z, q: p.q! });
      return roundLying(box, this.from.y);
    });
  }
  takeHits(): Hit[] {
    const { hits } = this;
    if (hits.length) this.hits = [];
    return hits;
  }

  /** Whom furniture has come down on, once. The player is called `me`. */
  takeBlows(): Hit[] {
    const { blows } = this;
    if (blows.length) this.blows = [];
    return blows;
  }

  /** Things that shattered or spilled on impact since last check. */
  takeBreaks(): BrokenImpact[] {
    const { breaks } = this;
    if (breaks.length) this.breaks = [];
    return breaks;
  }

  /** On by `dt` seconds. `list` is what lies about, as the game has it. */
  step(dt: number, list: readonly LooseThing[], around: () => Around, me: Walker | null, moving: readonly MovingPiece[] = [], where = ''): void {
    const own = list.filter((t) => t.kind === 'item');
    const ground = this.game.world.flags.groundItems ?? null;
    if (physicsRulesOf(this.game).still) {
      this.stop();
      this.fresh.clear();
      this.falls = [];
      this.drops = [];
      this.seen = ground;
      return;
    }
    // Somewhere else by now, with other walls: what was still moving comes to rest where it was.
    if (this.physics && where !== this.where) {
      this.ripe = true;
      this.seen = ground;
      return;
    }
    this.where = where;
    // What is on the furniture counts only once something is going on.
    const wanted = this.physics || this.grip || this.shoves.size || this.fresh.size || this.falls.length || this.drops.length || moving.length;
    const items = wanted ? [...own, ...this.onFurniture(around)] : own;
    for (const t of items) this.takeOff(items, around, t);
    for (const f of this.falls.splice(0)) this.startFall(items, around, f);
    for (const d of this.drops.splice(0)) this.startDrop(items, around, d);
    for (const id of this.shoves.keys()) {
      const t = items.find((q) => q.id === id);
      if (t) this.begin(items, around, t);
      else this.shoves.delete(id);
    }
    if (this.grip && !this.looks.has(this.grip.id)) {
      const t = items.find((q) => q.id === this.grip!.id);
      if (t) this.begin(items, around, t);
      else this.grip = null;
    }
    this.notice(items, around, me);
    if (me && Math.hypot(me.vx, me.vz) > KICKS_FROM) this.kick(items, around, me);
    // Only who runs is careless enough, where things fall at all.
    if (me && Math.hypot(me.vx, me.vz) > BRUSHES_FROM && physicsRulesOf(this.game).body === 'falls')
      this.brush([...own, ...(wanted ? items.filter((t) => t.small) : this.onFurniture(around))], around, me);
    this.shake(items, around, moving);
    const { physics } = this;
    if (!physics) return;
    // Picked up while it was still rolling.
    for (const id of [...this.looks.keys()])
      if (!id.startsWith(SMALL) && !Object.hasOwn((ground ?? {}) as object, id)) {
        physics.remove(id);
        this.looks.delete(id);
        this.moved.delete(id);
        if (this.grip?.id === id) this.grip = null;
      }
    this.clear = Math.max(0, this.clear - dt);
    const body = physics.bodies.get(ME)!;
    if (!me || this.grip || this.clear || this.poses.size || this.heavyAt(me) || this.dolls.size) body.put({ x: 1e4, y: 0, z: 0, q: [0, 0, 0, 1] });
    else {
      const at = { x: me.x - this.from.x, y: me.y - this.from.y, z: me.z - this.from.z };
      body.put({ ...at, q: [0, 0, 0, 1] });
      [body.vx, body.vz] = [me.vx, me.vz];
    }
    this.carry(moving);
    this.meet();
    // Just out of their own hands it can't hit them.
    if (me && !this.clear) this.clearOf([{ id: ME, x: me.x, y: me.y, z: me.z }]);
    this.time = moving.length || this.grip ? 0 : this.time + dt;
    // A hand looks where it is at every step, however long the picture took.
    const parts = this.grip || this.shoves.size || this.steered.size ? Math.max(1, Math.min(4, Math.round(dt / STEP))) : 1;
    let moves = false;
    for (let i = 0; i < parts; i++) {
      if (this.grip) this.pull(this.grip);
      this.pushOn(dt / parts);
      moves = this.steer(dt / parts) || moves;
      moves = physics.step(dt / parts) || moves;
      for (const { id, other, speed, force, x, y, z } of physics.impacts) {
        this.knockOn(id, other, force, { x, y, z });
        this.checkBreak(id, other, speed, { x, y, z });
        if (other) this.checkBreak(other, id, speed, { x, y, z });
        const who = id.startsWith(WHO) ? id : other?.startsWith(WHO) ? other : null;
        const thing = who === id ? other : id;
        if (who && thing && speed > NOTICED) this.hits.push({ who: who.slice(WHO.length), id: thing, speed });
      }
    }
    for (const [id, b] of physics.bodies) if (b.awake && b.im) this.moved.add(id);
    this.takeDown();
    if (this.pieces.size) this.show();
    if (moves) this.version++;
    this.comeAcross(items, around);
    // While furniture is on its way, so is what stands on it.
    this.ripe =
      !moving.length && !this.grip && !this.dolls.size && !this.steered.size && !this.falls.length && (!physics.awake || this.time > LONGEST_S);
  }

  /** The small things about: as they stand, or as they stood before something stirred them. */
  private onFurniture(around: () => Around): LooseThing[] {
    const now = (this.around?.small ?? around().small)?.() ?? [];
    return this.bare.size ? [...now.filter((t) => !this.bare.has(t.small!.piece)), ...[...this.bare.values()].flat()] : [...now];
  }
  /** A piece with something on it that moves is drawn without all that is on it, which is drawn by itself meanwhile. */
  private takeDown(): void {
    let more = false;
    for (const id of this.moved) {
      const home = this.looks.get(id)?.small;
      if (!home || this.bare.has(home.piece)) continue;
      const all = (this.around?.small?.() ?? []).filter((t) => t.small!.piece === home.piece);
      this.bare.set(
        home.piece,
        all.map((t) => this.looks.get(t.id) ?? t),
      );
      more = true;
    }
    if (more) this.tell();
  }
  private tell(): void {
    const { place, room } = this.from;
    const pieces = new Map([...this.bare].map(([piece, all]) => [piece, all.map((t) => t.small!.bit)]));
    setStirred(this.game.world, room === null ? null : { place, room, pieces });
  }

  /** Out of a hand: it starts where that was. */
  private takeOff(items: readonly LooseThing[], around: () => Around, t: LooseThing): void {
    const at = this.fresh.get(t.id);
    if (!at) return;
    this.fresh.delete(t.id);
    this.placed.delete(t.id);
    this.begin(items, around, t, 6 + Math.hypot(at.v?.x ?? 0, at.v?.z ?? 0) * 1.5);
    const b = this.physics!.bodies.get(t.id);
    if (!b) return;
    const { from } = this;
    this.physics!.place(t.id, { x: at.x - from.x, y: at.y - from.y, z: at.z - from.z, q: yawed(at.yawRad) });
    if (at.v) {
      [b.vx, b.vy, b.vz] = [at.v.x, at.v.y, at.v.z];
      // Forward over its top, the way it flies.
      const [spin, l] = [at.spin ?? 0, Math.hypot(at.v.x, at.v.z) || 1];
      [b.wx, b.wz] = [(at.v.z / l) * spin, (-at.v.x / l) * spin];
    }
    this.clear = CLEAR_S;
    this.moved.add(t.id);
  }
  private pushOn(dt: number): void {
    for (const [id, s] of this.shoves) {
      const b = this.physics!.bodies.get(id);
      if ((s.left -= dt) < 0 || !b?.im) {
        this.shoves.delete(id);
        continue;
      }
      const tall = this.looks.get(id)?.h ?? 0;
      let [fx, fz] = [(b.mass * (s.v.x - b.vx)) / (3 * STEP), (b.mass * (s.v.z - b.vz)) / (3 * STEP)];
      const size = Math.hypot(fx, fz);
      if (size > s.most) [fx, fz] = [(fx * s.most) / size, (fz * s.most) / size];
      // A hand only pushes, and never holds back what is already faster.
      if (fx * s.v.x + fz * s.v.z > 0) this.physics!.push(id, { x: b.x, y: b.y + tall * 0.35, z: b.z }, { x: fx, y: 0, z: fz });
    }
  }
  /** What a hand does: it pulls a thing to where it wants it, and keeps it upright, as hard as it can. */
  private pull(g: Grip): void {
    const b = this.physics!.bodies.get(g.id);
    if (!b?.im) return;
    this.physics!.wake(g.id);
    this.moved.add(g.id);
    const weight = b.mass * 9.81 * this.physics!.gravity;
    const lifts = weight < g.most * 0.95;
    const to = [g.x - this.from.x - b.x, lifts ? g.y - this.from.y - b.y : 0, g.z - this.from.z - b.z] as const;
    const far = Math.hypot(...to);
    const go = far > 1e-6 ? Math.min(far * EAGER, HAND_MPS) / far : 0;
    let force = [b.vx, b.vy, b.vz].map((v, k) => (b.mass * (to[k]! * go - v)) / (3 * STEP)) as [number, number, number];
    // What it weighs comes first, and what is left of their strength moves it. What is too heavy only slides.
    force[1] = lifts ? force[1] + weight : 0;
    const size = Math.hypot(...force);
    if (size > g.most) force = force.map((f) => (f * g.most) / size) as [number, number, number];
    [b.fx, b.fy, b.fz, b.forced] = [...force, true];
    if (!lifts) return;
    const e = both(yawed(g.yaw), [-b.q[0], -b.q[1], -b.q[2], b.q[3]]);
    const s = e[3] < 0 ? -20 : 20;
    const sure = 0.35 * (1 - (0.7 * weight) / g.most);
    b.wx += (e[0] * s - b.wx) * sure;
    b.wy += (e[1] * s - b.wy) * sure;
    b.wz += (e[2] * s - b.wz) * sure;
  }
  /** Where everybody stands just now. */
  private meet(): void {
    const { physics, from } = this;
    const now = this.clearOf(this.around?.people?.() ?? []);
    for (const id of physics!.bodies.keys()) if (id.startsWith(WHO) && !now.some((p) => WHO + p.id === id)) physics!.remove(id);
    for (const p of now) {
      const id = WHO + p.id;
      const at = { x: p.x - from.x, y: p.y - from.y, z: p.z - from.z };
      const b = physics!.bodies.get(id);
      if (!b) physics!.add({ id, mass: Infinity, grip: 0.4, shapes: [{ kind: 'prism', r: 0.19, h: 1.6 }], ...at });
      else if (Math.hypot(b.x - at.x, b.z - at.z) > 1e-4 || Math.abs(b.pose().y - at.y) > 1e-4) b.put({ ...at, q: [0, 0, 0, 1] });
    }
  }
  /** What flies or rolls further gets to things that were too far off at first. */
  private comeAcross(items: readonly LooseThing[], around: () => Around): void {
    for (const id of [...this.looks.keys()]) {
      const b = this.physics!.bodies.get(id);
      if (!b?.awake || Math.hypot(b.vx, b.vz) < 0.3) continue;
      const near = items.find((t) => !this.looks.has(t.id) && Math.hypot(t.x - this.from.x - b.x, t.z - this.from.z - b.z) < 1.5);
      if (near) this.begin(items, around, near, 0, false);
    }
  }

  /** What stands on a piece that is jerked about or stops dead, and what lies in its way. */
  private shake(items: readonly LooseThing[], around: () => Around, moving: readonly MovingPiece[]): void {
    for (const id of this.speeds.keys()) if (!moving.some((m) => m.piece.key === id)) this.speeds.delete(id);
    if (!moving.length) return;
    const room = this.around?.room ?? around().room;
    if (!room) return;
    for (const m of moving) {
      const { key, w, d } = m.piece;
      const was = this.speeds.get(key) ?? { vx: 0, vz: 0 };
      this.speeds.set(key, { vx: m.vx, vz: m.vz });
      const jolt = Math.hypot(m.vx - was.vx, m.vz - was.vz) > (m.steady ? JOLT_HELD : JOLT);
      const movedNow = Math.hypot(m.vx, m.vz) >= 0.05 || Math.abs(m.spin) >= 0.05 || Math.hypot(m.x - m.piece.x, m.z - m.piece.z) > 0.02;
      const near = { x: m.x, z: m.z, turn: m.turn, w: w + 0.1, d: d + 0.1 };
      const wasNear = { ...m.piece, w: w + 0.1, d: d + 0.1 };
      for (const t of items) {
        if (t.small && t.small.piece !== key) continue;
        const onNow = over(near, t.x - room.mid.x, t.z - room.mid.z);
        const onWas = over(wasNear, t.x - room.mid.x, t.z - room.mid.z);
        if (this.moved.has(t.id) || (!onNow && !onWas)) continue;
        if (t.on ? !jolt || !onNow : !movedNow) continue;
        this.begin(items, around, t);
        const b = this.physics!.bodies.get(t.id);
        if (!b) continue;
        this.physics!.wake(t.id);
        // It goes on as fast as it went until now.
        if (t.on) [b.vx, b.vz] = [was.vx, was.vz];
        this.moved.add(t.id);
      }
      if (movedNow) {
        for (const q of room.standing) {
          if (!q.fallen || q.hidden || q.key === key || this.moved.has(PIECE + q.key) || q.fallen.y <= 0.04) continue;
          if (!over(wasNear, q.x, q.z) && !over(near, q.x, q.z)) continue;
          this.begin(items, around, { x: room.mid.x + q.x, y: room.mid.y + q.fallen.y, z: room.mid.z + q.z });
          const qb = this.physics!.bodies.get(PIECE + q.key);
          if (qb?.im) {
            this.physics!.wake(qb.id);
            this.moved.add(qb.id);
          }
        }
      }
    }
  }
  /** Furniture goes where hands put it, and takes along what its friction holds. */
  private carry(moving: readonly MovingPiece[]): void {
    for (const m of moving) {
      const id = `piece:${m.piece.key}`;
      const b = this.physics!.bodies.get(id);
      if (!b || b.im || this.pieces.has(m.piece.key)) continue;
      this.physics!.wake(id);
      b.put({ x: m.x, y: (m.piece.y ?? 0) + m.up, z: m.z, q: yawed((m.turn * Math.PI) / 180) });
      [b.vx, b.vz, b.wy] = [m.vx, m.vz, m.spin];
      const nowBox = { ...m.piece, x: m.x, z: m.z, turn: m.turn };
      for (const t of this.looks.values()) {
        const q = this.physics!.bodies.get(t.id);
        if (q && !q.awake && (over(nowBox, q.x, q.z) || over(m.piece, q.x, q.z))) {
          this.physics!.wake(t.id);
          this.moved.add(t.id);
        }
      }
      for (const [pk] of this.pieces) {
        if (pk === m.piece.key) continue;
        const pid = PIECE + pk;
        const q = this.physics!.bodies.get(pid);
        if (q?.im && !q.awake && (over(nowBox, q.x, q.z) || over(m.piece, q.x, q.z))) {
          this.physics!.wake(pid);
          this.moved.add(pid);
        }
      }
    }
    // Put down again: it stands still from now on.
    for (const [id, b] of this.physics!.bodies)
      if (
        !b.im &&
        id.startsWith('piece:') &&
        !this.steered.has(id.slice(PIECE.length)) &&
        (b.vx || b.vz || b.wy) &&
        !moving.some((m) => `piece:${m.piece.key}` === id)
      )
        b.vx = b.vz = b.wy = 0;
  }
  /** Something heavy lies where they walk: that isn't kicked aside. */
  private heavyAt(me: Walker): boolean {
    for (const t of this.looks.values()) {
      const b = this.physics!.bodies.get(t.id);
      if (b && b.mass > KICKS_KG && Math.hypot(b.x + this.from.x - me.x, b.z + this.from.z - me.z) < b.reach + FEET) return true;
    }
    return false;
  }

  /** Something new in front of them: it has just left their hands, and falls. */
  private notice(items: readonly LooseThing[], around: () => Around, me: Walker | null): void {
    const now = this.game.world.flags.groundItems ?? null;
    const had = this.seen;
    this.seen = now;
    // Only what the game has just now got to know, and not what was there when somebody walks in.
    if (had === undefined || had === now || !me) return;
    const piles = groundPiles(this.game);
    const pile = (id: string) => piles.find((p) => p.id === id);
    for (const t of items) {
      if (
        (had as object | null)?.[t.id as never] ||
        t.on ||
        this.moved.has(t.id) ||
        pile(t.id)?.tilt ||
        Math.hypot(t.x - me.x, t.z - me.z) > 1.2 ||
        Math.abs(t.y - me.y) > 0.4
      )
        continue;
      this.begin(items, around, t);
      const b = this.physics!.bodies.get(t.id);
      if (!b) continue;
      const pose = b.pose();
      this.physics!.place(t.id, { ...pose, y: pose.y + HANDS_M });
      // Nobody lets go with a perfectly steady hand.
      b.wx = ((t.id.length * 7) % 5) * 0.12 - 0.24;
      b.wz = 0.3;
      this.moved.add(t.id);
      this.placed.add(t.id);
    }
  }

  // ---------------------------------------------------------------------------------------------- furniture that falls

  /** A piece as something with a weight, whichever way it lies. */
  private loose(place: string, p: StandingPiece): SolidSpec {
    const { kg } = heftOf(this.game, place, p);
    const mass = Number.isFinite(kg) ? kg : 60;
    this.pieces.set(p.key, { piece: p, kg: mass });
    return { id: PIECE + p.key, shapes: solidShapes(p.made!()), mass, grip: 0.5 * physicsRulesOf(this.game).grip, bounce: 0.05 };
  }
  /** Whether it can come off its feet here at all. */
  private gives(place: string, p: StandingPiece): boolean {
    if (p.hidden || p.fixed || p.wall || !p.made || p.h < 0.12 || pushingRule(this.game, this.game.player.id, place) === 'off') return false;
    const { kg } = heftOf(this.game, place, p);
    const { tips } = physicsRulesOf(this.game);
    return Number.isFinite(kg) && (tips === 'all' || (tips === 'light' && kg <= LIGHT_KG));
  }
  /** No longer furniture that stands there, but something that can fall, with everything on it. */
  private free(items: readonly LooseThing[], around: () => Around, key: string, poses?: ReadonlyMap<string, PieceAt>): Solid | null {
    const room = (this.around ?? around()).room;
    const p = room?.standing.find((q) => q.key === key);
    if (!room || !p || (!p.fallen && !this.gives(room.place, p))) return null;
    this.begin(items, around, { x: room.mid.x + p.x, y: room.mid.y, z: room.mid.z + p.z });
    const physics = this.physics!;
    const id = PIECE + key;
    const was = physics.bodies.get(id);
    if (was?.im) return was;
    const now = poses?.get(key);
    const at = was?.pose() ?? { x: p.x, y: p.y ?? 0, z: p.z, q: yawed((p.turn * Math.PI) / 180) };
    const spec = { ...this.loose(room.place, p), ...at, vx: was?.vx, vz: was?.vz };
    if (now) Object.assign(spec, { x: now.x, y: (p.y ?? 0) + (now.up ?? 0), z: now.z, q: yawed((now.turn * Math.PI) / 180) });
    const b = physics.add(spec);
    this.moved.add(id);
    const mine = [...this.looks.values()].filter((t) => t.small?.piece === key);
    // All that is on it is drawn by itself from now on.
    if (mine.length && !this.bare.has(key)) {
      this.bare.set(key, mine);
      this.tell();
    }
    for (const t of this.looks.values()) {
      if (!over(p, t.x - this.from.x, t.z - this.from.z) || (!t.on && !t.small)) continue;
      const q = physics.bodies.get(t.id);
      // It has come along this far already.
      if (now && q && t.small) {
        const turn = ((now.turn - p.turn) * Math.PI) / 180;
        const to = rotated(t.x - this.from.x - p.x, t.z - this.from.z - p.z, turn);
        const { x, y, z, q: had } = q.pose();
        if (Math.hypot(x - now.x - to.x, z - now.z - to.z) > 0.01)
          physics.place(t.id, { x: now.x + to.x, y: y + (now.up ?? 0), z: now.z + to.z, q: both(yawed(turn), had) });
      }
      physics.wake(t.id);
    }
    for (const r of ridersOf(p, room.standing)) this.free(items, around, r.key, poses);
    return b;
  }
  private startFall(items: readonly LooseThing[], around: () => Around, f: Fall): void {
    const b = this.free(items, around, f.key, f.poses);
    const p = this.pieces.get(f.key)?.piece;
    if (!b || !p) return;
    [this.ripe, this.time] = [false, 0];
    const physics = this.physics!;
    physics.wake(b.id);
    if (f.how === 'tip') {
      // From the hands to the edge across from them, as the piece itself counts.
      const at = b.pose();
      const own = (x: number, z: number) => rotated(x, z, -2 * Math.atan2(at.q[1], at.q[3]));
      const hand = own(f.at.x - at.x, f.at.z - at.z);
      const way = own(f.way.x, f.way.z);
      const across = (Math.abs(way.x) * p.w + Math.abs(way.z) * p.d) / 2;
      const [cx, cy, cz] = b.com;
      this.steered.set(f.key, {
        how: 'tip',
        hand: [hand.x - cx, handHeight(p.h) - cy, hand.z - cz],
        edge: [way.x * across - cx, -cy, way.z * across - cz],
        deep: across * 2,
        way: f.way,
        most: f.most,
        left: TIPS_S,
      });
    } else if (f.how === 'hit') {
      const y = b.pose().y + (f.high ?? Math.min(p.h * 0.9, 1.05));
      physics.push(b.id, { x: f.at.x, y, z: f.at.z }, { x: (f.way.x * f.j) / STEP, y: 0, z: (f.way.z * f.j) / STEP });
    } else if (f.how === 'throw') {
      [b.vx, b.vy, b.vz] = [f.v.x, f.v.y, f.v.z];
      const l = Math.hypot(f.v.x, f.v.z) || 1;
      [b.wx, b.wz] = [(f.v.z / l) * f.spin, (-f.v.x / l) * f.spin];
      this.clear = CLEAR_S;
    } else {
      const from = b.pose();
      const spec = this.loose(this.from.place, p);
      physics.add({ ...spec, mass: Infinity, ...from });
      this.moved.add(b.id);
      const to = { x: f.to.x, y: 0, z: f.to.z, q: yawed((f.to.turn * Math.PI) / 180) };
      this.steered.set(f.key, { how: 'stand', from, to, t: 0, long: 0.7 + Math.min(1.1, this.pieces.get(f.key)!.kg / 90) });
    }
  }
  /** Hands on furniture that goes over, or comes up again. */
  private steer(dt: number): boolean {
    const physics = this.physics!;
    for (const [key, s] of this.steered) {
      const b = physics.bodies.get(PIECE + key);
      if (!b) {
        this.steered.delete(key);
        continue;
      }
      if (s.how === 'stand') {
        s.t = Math.min(1, s.t + dt / s.long);
        this.raise(b, s, dt);
        if (s.t >= 1) this.steered.delete(key);
        continue;
      }
      const at = (p: [number, number, number]) => turnedBy(b.q, ...p);
      const [hand, edge] = [at(s.hand), at(s.edge)];
      // How far its middle still is from being over that edge.
      const short = edge[0] * s.way.x + edge[2] * s.way.z;
      s.left -= dt;
      if (short < -0.015 || s.left < 0) {
        this.steered.delete(key);
        if (s.left < 0) this.said = `${this.pieces.get(key)!.piece.label}: it won’t go over. Something holds it up.`;
        continue;
      }
      const [x, y, z] = [hand[0] - edge[0], hand[1] - edge[1], hand[2] - edge[2]];
      const back = x * s.way.x + z * s.way.z;
      const long = Math.hypot(y, back) || 1;
      const turns = b.wx * s.way.z - b.wz * s.way.x;
      const hold = b.mass * 9.81 * physics.gravity * Math.max(0, short);
      const force = Math.max(0, Math.min(s.most, (hold + (b.mass * long * long * (TIPS_AT - turns)) / (6 * STEP)) / long));
      const [flat, up] = [(force * y) / long, (-force * back) / long];
      physics.push(b.id, { x: b.x + hand[0], y: b.y + hand[1], z: b.z + hand[2] }, { x: s.way.x * flat, y: up, z: s.way.z * flat });
    }
    return this.steered.size > 0;
  }
  /** Up over its edge by hand: nothing holds it back, and it pushes aside what lies in its way. */
  private raise(b: Solid, s: Extract<Steered, { how: 'stand' }>, dt: number): void {
    const parts = this.pieces.get(b.id.slice(PIECE.length))!.piece.made!();
    const k = s.t * s.t * (3 - 2 * s.t);
    const sign = s.from.q.reduce((n, v, i) => n + v * s.to.q[i]!, 0) < 0 ? -1 : 1;
    const q = s.from.q.map((v, i) => v + (sign * s.to.q[i]! - v) * k) as Pose['q'];
    const l = Math.hypot(...q) || 1;
    for (let i = 0; i < 4; i++) q[i]! /= l;
    // It stays on the floor the whole way, or comes down to it.
    const above = Math.max(0, s.from.y - lieOf(parts, s.from.q).lie.y);
    const was = { x: b.x, y: b.y, z: b.z };
    b.put({ x: s.from.x + (s.to.x - s.from.x) * k, y: lieOf(parts, q).lie.y + above * (1 - k), z: s.from.z + (s.to.z - s.from.z) * k, q });
    [b.vx, b.vy, b.vz] = s.t < 1 ? [(b.x - was.x) / dt, (b.y - was.y) / dt, (b.z - was.z) / dt] : [0, 0, 0];
    for (const t of [...this.looks.keys(), ...[...this.pieces.keys()].map((id) => PIECE + id)]) {
      const o = this.physics!.bodies.get(t);
      if (o?.im && !o.awake && Math.hypot(o.x - b.x, o.z - b.z) < o.reach + b.reach + 0.1) this.physics!.wake(t);
    }
  }
  /** Something has hit a piece that stands there: hard enough, and that goes too. */
  private knockOn(id: string, other: string | null, force: number, at: { x: number; y: number; z: number }): void {
    if (!other) return;
    for (const hit of [id, other]) {
      const by = hit === id ? other : id;
      if (!hit.startsWith(PIECE)) continue;
      const [b, o] = [this.physics!.bodies.get(hit), this.physics!.bodies.get(by)];
      const key = hit.slice(PIECE.length);
      if (!b || b.im || !o?.im || this.steered.has(key) || this.falls.some((f) => f.key === key)) continue;
      const room = this.around?.room;
      const p = room?.standing.find((q) => q.key === key);
      if (!room || !p || !this.gives(room.place, p)) continue;
      const { kg } = heftOf(this.game, room.place, p);
      if (force < kg * (o.mass > kg * AS_HEAVY ? LEANS_ON : MOVES_IT)) continue;
      const [dx, dz] = [b.x - o.x, b.z - o.z];
      const l = Math.hypot(dx, dz) || 1;
      // It was hit as if it were a wall. What gives takes less.
      this.falls.push({ key, how: 'hit', at, way: { x: dx / l, z: dz / l }, j: (force * kg) / (kg + o.mass), high: at.y - b.pose().y });
    }
  }
  /** Where falling furniture is now: the room is drawn without it, and it by itself. */
  private show(): void {
    const { room } = this.around ?? {};
    if (!room) return;
    let more = false;
    for (const [key] of this.pieces) {
      const id = PIECE + key;
      const b = this.moved.has(id) ? this.physics!.bodies.get(id) : undefined;
      if (!b) continue;
      const { x, y, z, q } = b.pose();
      const known = this.poses.get(key);
      if (known) Object.assign(known, { x, z, up: y, q });
      else this.poses.set(key, { x, z, turn: 0, up: y, q });
      more ||= !known;
    }
    if (!more) return;
    setTumbling(this.game.world, {
      place: room.place,
      room: room.id,
      arrangement: { w: room.w, d: room.d, pieces: room.standing.map(plainPiece) },
      poses: this.poses,
    });
    this.redraw();
  }
  /** People step back from furniture that falls, so that it never comes to rest on anybody. They do notice. */
  private clearOf<T extends { id: string; x: number; y: number; z: number }>(people: readonly T[]): readonly T[] {
    if (!this.poses.size) return people;
    return people.filter((p) => {
      for (const key of this.poses.keys()) {
        const b = this.physics!.bodies.get(PIECE + key);
        if (!b) continue;
        const far = Math.hypot(b.x + this.from.x - p.x, b.z + this.from.z - p.z);
        if (far > b.reach + 0.3 || Math.abs(b.y + this.from.y - p.y) > 2.5) continue;
        const hit = this.told.has(p.id) ? null : this.touches(b, this.pieces.get(key)!, p);
        if (hit) {
          this.told.add(p.id);
          const all = { who: p.id, id: PIECE + key, ...hit };
          this.blows.push(all);
          if (p.id !== ME) this.hits.push(all);
        }
        return false;
      }
      return true;
    });
  }
  /** Whether a falling piece has got to somebody who stands there, and how hard. */
  private touches(b: Solid, { piece, kg }: LoosePiece, p: { x: number; y: number; z: number }): Omit<Hit, 'who' | 'id'> | null {
    const at = b.pose();
    const back: Pose['q'] = [-at.q[0], -at.q[1], -at.q[2], at.q[3]];
    let worst: Omit<Hit, 'who' | 'id'> | null = null;
    for (const high of [0.25, 0.6, 0.95, 1.3, 1.6]) {
      const [x, y, z] = [p.x - this.from.x, p.y - this.from.y + high, p.z - this.from.z];
      const [lx, ly, lz] = turnedBy(back, x - at.x, y - at.y, z - at.z);
      if (Math.abs(lx) > piece.w / 2 + FEET || Math.abs(lz) > piece.d / 2 + FEET || ly < -0.05 || ly > piece.h + 0.08) continue;
      // As fast as it goes just there.
      const [rx, ry, rz] = [x - b.x, y - b.y, z - b.z];
      const v = { x: b.vx + b.wy * rz - b.wz * ry, y: b.vy + b.wz * rx - b.wx * rz, z: b.vz + b.wx * ry - b.wy * rx };
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed < 0.5 || (worst && worst.speed >= speed)) continue;
      const flat = Math.hypot(v.x, v.z);
      const way = flat > 0.15 ? { x: v.x / flat, z: v.z / flat } : { x: x - b.x, z: z - b.z };
      worst = { speed, piece: { label: piece.label, kg, way, high } };
    }
    return worst;
  }
  /** Who stands where a piece is coming down, and where they would be out of its way: most see it coming. */
  threats(people: readonly { id: string; x: number; y: number; z: number }[]): { id: string; x: number; z: number }[] {
    if (!this.poses.size) return [];
    return people.flatMap((p) => {
      for (const key of this.poses.keys()) {
        const b = this.physics!.bodies.get(PIECE + key);
        const it = this.pieces.get(key)!.piece;
        if (!b?.awake || !b.im) continue;
        // The way its top goes, and as far as it reaches once it lies there.
        const top = turnedBy(b.q, 0, 1, 0);
        const goes = { x: top[0] + b.wz * -0.35 + b.vx * 0.4, z: top[2] + b.wx * 0.35 + b.vz * 0.4 };
        const l = Math.hypot(goes.x, goes.z);
        if (l < 0.06 || top[1] < 0.25) continue;
        const [nx, nz] = [goes.x / l, goes.z / l];
        const [dx, dz] = [p.x - this.from.x - b.x, p.z - this.from.z - b.z];
        const along = dx * nx + dz * nz;
        const aside = dx * nz - dz * nx;
        const wide = Math.max(it.w, it.d) / 2 + 0.3;
        if (along < -0.1 || along > it.h + 0.35 || Math.abs(aside) > wide) continue;
        // To whichever side is nearer.
        const go = (aside < 0 ? -1 : 1) * (wide + 0.35) - aside;
        return [{ id: p.id, x: p.x + nz * go, z: p.z - nx * go }];
      }
      return [];
    });
  }
  /** Small things near the edge that somebody brushes off as they run past, on the furniture or not. */
  private brush(items: readonly LooseThing[], around: () => Around, me: Walker): void {
    const speed = Math.hypot(me.vx, me.vz);
    for (const t of items) {
      if (!(t.on || t.small) || this.moved.has(t.id) || this.weight(t.id) > BRUSHES_KG) continue;
      const [dx, dz] = [t.x - me.x, t.z - me.z];
      const up = t.y - me.y;
      if (up < 0.4 || up > 1.3 || Math.hypot(dx, dz) > BRUSHES_M || (dx * me.vx + dz * me.vz) / speed < -0.12) continue;
      this.begin(items, around, t);
      const b = this.physics!.bodies.get(t.id);
      if (!b) continue;
      this.physics!.wake(t.id);
      [b.vx, b.vy, b.vz] = [me.vx * 0.55, 0.35, me.vz * 0.55];
      this.moved.add(t.id);
    }
  }
  /** Where the furniture that moved has come to rest, and how. */
  private settledPieces(): RoomPieceMove[] {
    const mm = (v: number) => Math.round(v * 1000) / 1000 || 0;
    return [...this.pieces].flatMap(([key, { piece: p }]): RoomPieceMove[] => {
      const b = this.moved.has(PIECE + key) ? this.physics!.bodies.get(PIECE + key) : undefined;
      if (!b) return [];
      const { x, y, z, q } = b.pose();
      const was = p.fallen;
      const at = { key, x: mm(x), z: mm(z) };
      const stays = Math.hypot(x - p.x, z - p.z) < 0.015;
      const own = p.y ?? 0;
      const level = y < ON_FLOOR || (own > 0 && !was && Math.abs(y - own) < ON_FLOOR);
      if (b.m[4]! > STRAIGHT && level) {
        const turn = cleanTurn((2 * Math.atan2(q[1], q[3]) * 180) / Math.PI);
        if (!was && stays && Math.abs(((turn - p.turn + 540) % 360) - 180) < 1) return [];
        return [{ ...at, turn, ...(own > 0 && y < ON_FLOOR ? { y: 0 } : {}) }];
      }
      if (was && stays && Math.abs(was.q.reduce((n, v, i) => n + v * q[i]!, 0)) > 0.9999) return [];
      return [{ ...at, turn: p.turn, fallen: { q, y: mm(y) } }];
    });
  }
  /** Whether a table top is on a piece that has gone from where it was. */
  private offFeet(s: { x: number; z: number }): boolean {
    for (const key of this.poses.keys()) if (over(this.pieces.get(key)!.piece, s.x - this.from.x, s.z - this.from.z)) return true;
    return false;
  }
  /** Where a small thing would be that had just gone along with its piece. Null when that hasn't moved, or lies. */
  private onPiece(t: LooseThing): Pose | null {
    const it = t.small && this.pieces.get(t.small.piece);
    const b = it && this.physics!.bodies.get(PIECE + t.small!.piece);
    if (!it || !b || it.piece.fallen || b.m[4]! < STRAIGHT) return null;
    const now = b.pose();
    const was = this.poseOf(t, this.from);
    const turn = 2 * Math.atan2(now.q[1], now.q[3]) - (it.piece.turn * Math.PI) / 180;
    const to = rotated(was.x - it.piece.x, was.z - it.piece.z, turn);
    return { x: now.x + to.x, y: was.y + now.y - (it.piece.y ?? 0), z: now.z + to.z, q: both(yawed(turn), was.q) };
  }

  /** What they walk into with their feet. */
  private kick(items: readonly LooseThing[], around: () => Around, me: Walker): void {
    const speed = Math.hypot(me.vx, me.vz);
    for (const t of items) {
      if (t.on) continue;
      const pose = this.physics?.bodies.get(t.id)?.awake;
      if (pose) continue;
      const [dx, dz] = [t.x - me.x, t.z - me.z];
      const reach = FEET + Math.max(t.w, t.d) / 2 + 0.05;
      if (Math.hypot(dx, dz) > reach || t.y + t.h < me.y + 0.01 || t.y > me.y + 0.5) continue;
      // Only on the way towards it, and nothing heavy.
      if ((dx * me.vx + dz * me.vz) / speed < 0 || this.weight(t.id) > KICKS_KG) continue;
      this.begin(items, around, t);
      this.physics!.wake(t.id);
    }
  }
  private weight(id: string): number {
    const home = id.startsWith(SMALL) ? this.looks.get(id)?.small : undefined;
    if (home) return smallWeight(this.game, home);
    const pile = groundPiles(this.game).find((p) => p.id === id);
    return pile ? pileWeight(this.game, pile) : Infinity;
  }

  /** `wide` is how far about it walls and trees count out of doors; `anew` that something has begun to move. */
  private begin(items: readonly LooseThing[], around: () => Around, first: { x: number; y: number; z: number }, wide = 6, anew = true): void {
    if (anew) [this.ripe, this.time] = [false, 0];
    if (!this.physics) {
      const here = (this.around = around());
      const { room } = here;
      this.from = room
        ? { ...room.mid, room: room.id, place: room.place }
        : { x: first.x, y: first.y, z: first.z, room: null, place: this.game.player.location };
      const { from } = this;
      const still: SolidSpec[] = room
        ? [
            ...wallSolids(room.w, room.d, room.inset),
            ...room.standing.flatMap((p) => {
              // What has fallen lies there with its weight, and not like part of the building.
              const lies = liesAt(p);
              if (lies) return p.made && !p.hidden ? [{ ...this.loose(room.place, p), ...lies, asleep: true }] : [];
              const top = here.surfaces.find((s) => over(p, s.x - from.x, s.z - from.z) && Math.hypot(s.x - from.x - p.x, s.z - from.z - p.z) < 0.15);
              return pieceSolid(this.game, room.place, p, top, from.y) ?? [];
            }),
            ...room.built.flatMap((b, i): SolidSpec[] =>
              b.way ? [] : [{ id: `built:${i}`, mass: Infinity, x: b.x, z: b.z, shapes: [{ kind: 'box', w: b.w, h: 2.4, d: b.d }] }],
            ),
          ]
        : here.boxes(first.x, first.z, wide).map((b, i) => ({
            id: `box:${i}`,
            mass: Infinity,
            x: (b.minX + b.maxX) / 2 - from.x,
            y: b.y0 - from.y,
            z: (b.minZ + b.maxZ) / 2 - from.z,
            shapes: [{ kind: 'box' as const, w: b.maxX - b.minX, h: b.y1 - b.y0, d: b.maxZ - b.minZ }],
          }));
      const rules = physicsRulesOf(this.game);
      this.physics = new SolidPhysics(still, {
        gravity: gravityAt(this.game),
        ground: room ? () => ({ y: 0 }) : (x, z) => this.slope(here, x, z),
        groundGrip: 0.55 * rules.grip,
      });
      this.physics.add({ id: ME, mass: Infinity, grip: 0.3, shapes: [{ kind: 'prism', r: FEET, h: 1.5 }], x: 1e4 });
      this.looks.clear();
      this.moved.clear();
    }
    const { from, physics } = this;
    for (const t of items) {
      if (this.looks.has(t.id) || Math.hypot(t.x - first.x, t.z - first.z) > NEAR_M) continue;
      this.looks.set(t.id, t);
      const { shapes, bounce } = solidityOf(t.parts);
      const rules = physicsRulesOf(this.game);
      physics.add({
        id: t.id,
        shapes,
        mass: this.weight(t.id),
        grip: 0.5 * rules.grip,
        bounce: Math.min(0.9, bounce * rules.bounce),
        asleep: true,
        ...this.poseOf(t, from),
      });
    }
  }
  private poseOf(t: LooseThing, from: { x: number; y: number; z: number }): Pose {
    const q = yawed(t.yawRad);
    if (!t.lie) return { x: t.x - from.x, y: t.y - from.y, z: t.z - from.z, q };
    const [c, s] = [Math.cos(t.yawRad), Math.sin(t.yawRad)];
    const { lie } = t;
    return {
      x: t.x - from.x + lie.x * c + lie.z * s,
      y: t.y - from.y + lie.y,
      z: t.z - from.z + lie.z * c - lie.x * s,
      q: both(q, lie.q),
    };
  }
  private slope(here: Around, x: number, z: number): { y: number; nx: number; ny: number; nz: number } {
    const at = (dx: number, dz: number) => here.ground(this.from.x + x + dx, this.from.z + z + dz) - this.from.y;
    const y = at(0, 0);
    const [sx, sz] = [(at(0.1, 0) - at(-0.1, 0)) / 0.2, (at(0, 0.1) - at(0, -0.1)) / 0.2];
    // A kerb is a step, and not a slope to slide down.
    const [gx, gz] = [Math.abs(sx) > 1 ? 0 : sx, Math.abs(sz) > 1 ? 0 : sz];
    const l = Math.hypot(gx, 1, gz);
    return { y, nx: -gx / l, ny: 1 / l, nz: -gz / l };
  }

  /** What lies about, with what moves where it is at this moment. */
  showing(list: readonly LooseThing[]): readonly LooseThing[] {
    const { physics, from } = this;
    if (!physics || !this.moved.size) return list;
    if (this.bare.size) list = this.withSmall(list);
    if (this.shown?.version === this.version && this.shown.list === list) return this.shown.out;
    const last = new Map(this.shown?.out.map((t) => [t.id, t]));
    const out = list.map((t) => {
      const b = t.kind === 'item' && this.moved.has(t.id) ? physics.bodies.get(t.id) : undefined;
      if (!b) return t;
      const was = last.get(t.id);
      // The same object while it lies still, so that nothing is drawn again for it.
      if (!b.awake && was?.lie && this.shown?.list === list) return was;
      const pose = b.pose();
      const { lie, w, h, d } = lieOf(t.parts, pose.q);
      const { on: _on, ...rest } = t;
      return { ...rest, x: from.x + pose.x - lie.x, y: from.y + pose.y - lie.y, z: from.z + pose.z - lie.z, yawRad: 0, lie, w, h, d };
    });
    this.shown = { version: this.version, list, out };
    return out;
  }

  private joined: { list: readonly LooseThing[]; n: number; out: readonly LooseThing[] } | null = null;
  private withSmall(list: readonly LooseThing[]): readonly LooseThing[] {
    if (this.joined?.list !== list || this.joined.n !== this.bare.size)
      this.joined = { list, n: this.bare.size, out: [...list, ...[...this.bare.values()].flat()] };
    return this.joined.out;
  }

  private checkBreak(id: string, other: string | null, speed: number, at: { x: number; y: number; z: number }): void {
    if (physicsRulesOf(this.game).breaks === 'none' || speed < 1.8) return;
    if (
      id === ME ||
      id.startsWith(PIECE) ||
      id.startsWith(BODY) ||
      id.startsWith(WHO) ||
      id.startsWith('wall:') ||
      id.startsWith('built:') ||
      id.startsWith('box:')
    )
      return;
    if (this.grip?.id === id && speed < 4.5) return;
    if (this.placed.has(id)) return;
    const t = this.looks.get(id);
    const b = this.physics?.bodies.get(id);
    if (!t || !b) return;
    const pile = t.small ? undefined : groundPiles(this.game).find((p) => p.id === id);
    const itemId = t.small ? smallItemOf(this.game, t.small.bit) : pile?.items[0]?.id;
    const itemDef = itemId ? this.game.content.items.get(itemId) : undefined;
    const alreadySpilled = this.spilled.has(id) || Boolean(pile?.spilled);
    const soft = other === null && Boolean(this.around?.room?.standing.some((p) => p.h < 0.03 && over(p, b.x, b.z)));
    const outcome = evaluateImpact(this.game, itemDef, speed, { soft, alreadySpilled });
    if (!outcome.shatters && !outcome.spills) return;
    const room = this.around?.room;
    let [lx, lz] = [at.x, at.z];
    if (room) {
      const halfW = Math.max(0, room.w / 2 - room.inset - 0.28);
      const halfD = Math.max(0, room.d / 2 - room.inset - 0.28);
      lx = Math.max(-halfW, Math.min(halfW, lx));
      lz = Math.max(-halfD, Math.min(halfD, lz));
    }
    const wx = this.from.x + lx;
    const wz = this.from.z + lz;
    // Shards fall onto the tabletop directly below impact, or all the way to the floor (never floating on a wall).
    const top = this.around?.surfaces.find(
      (s) => over(s, wx, wz) && !this.offFeet(s) && b.y + this.from.y >= s.y - 0.05 && b.y + this.from.y <= s.y + 0.35,
    );
    const wy = top ? Math.max(0, top.y - this.from.y) : 0;
    const color = t.parts[0]?.c;
    const accent = t.parts.find((p) => p.c !== color)?.c;
    if (outcome.shatters) {
      this.physics!.remove(id);
      this.looks.delete(id);
      this.moved.delete(id);
      this.spilled.delete(id);
      if (this.grip?.id === id) this.grip = null;
      if (t.small) {
        const rest = this.bare.get(t.small.piece);
        if (rest) {
          this.bare.set(
            t.small.piece,
            rest.filter((q) => q.id !== id),
          );
          this.joined = null;
          this.tell();
        }
      }
      this.breaks.push({
        kind: 'break',
        ...(t.small ? {} : { pileId: id }),
        ...(itemId ? { itemId } : {}),
        ...(t.small ? { smallHome: t.small } : {}),
        place: this.from.place,
        room: this.from.room,
        x: wx,
        z: wz,
        y: wy,
        material: outcome.material ?? 'glass',
        ...(color ? { color } : {}),
        ...(accent ? { accent } : {}),
        label: t.label,
        liquid: outcome.spills,
        speed,
      });
      this.version++;
    } else if (outcome.spills) {
      this.spilled.add(id);
      this.breaks.push({
        kind: 'spill',
        ...(t.small ? {} : { pileId: id }),
        ...(itemId ? { itemId } : {}),
        ...(t.small ? { smallHome: t.small } : {}),
        place: this.from.place,
        room: this.from.room,
        x: wx,
        z: wz,
        y: wy,
        label: t.label,
        liquid: outcome.spills,
        speed,
      });
    }
  }

  /** Tell the game where everything has come to rest. What is still moving gets there at once. */
  settle(): void {
    const { physics, from, around } = this;
    if (!physics) return;
    for (const doll of [...this.dolls.values()]) this.lift(doll);
    const me = physics.bodies.get(ME);
    me?.put({ x: 1e4, y: 0, z: 0, q: [0, 0, 0, 1] });
    for (let i = 0; i < 240 && physics.awake; i++) physics.step(1 / 60);
    const rests: RestingThing[] = [];
    const off: Loosened[] = [];
    const offSpilled: boolean[] = [];
    const piles = new Map(groundPiles(this.game).map((p) => [p.id, p]));
    const settled = this.settledPieces();
    for (const id of this.moved) {
      const b = physics.bodies.get(id);
      if (!b || id.startsWith(PIECE) || id.startsWith(BODY)) continue;
      const pose = b.pose();
      const look = this.looks.get(id);
      // Nudged, and still where it belongs: it is part of the furniture again.
      if (look?.small && this.asItWas(look, pose)) continue;
      let [x, z] = [from.x + pose.x, from.z + pose.z];
      if (!from.room && around) ({ x, z } = around.free(x, z));
      // On furniture it goes along with it; lying in a heap it doesn't.
      const up = !!around?.surfaces.some((s) => over(s, x, z) && !this.offFeet(s) && Math.abs(b.y + from.y - s.y) < 0.6 && b.y + from.y > s.y - 0.02);
      // Counted from the floor of its room, or from the ground if the game doesn't know it is in one.
      const y = piles.get(id)?.room === null ? pose.y + from.y - (around?.ground(x, z) ?? 0) : pose.y;
      const rest = { x, z, y, tilt: pose.q, ...(up ? { up: true as const } : {}) };
      if (look?.small) {
        off.push({ ...rest, home: look.small, look: lookOf(look.parts) });
        offSpilled.push(this.spilled.has(id));
      } else rests.push({ id, ...rest });
    }
    const { room } = around ?? {};
    if (settled.length && room) {
      const whole = { w: room.w, d: room.d, pieces: room.standing.map(plainPiece) };
      settlePushed(this.game, this.game.player.id, room.place, room.id, settled, whole);
    }
    this.stop();
    restThings(this.game, rests);
    if (off.length) {
      const ids = loosen(this.game, off);
      ids.forEach((pileId, idx) => {
        if (pileId && offSpilled[idx]) this.game.emit('world.ground.spilled', { id: pileId });
      });
    }
    // None of this has just left anybody's hands.
    this.seen = this.game.world.flags.groundItems ?? null;
  }
  private asItWas(t: LooseThing, pose: Pose): boolean {
    const was = this.onPiece(t) ?? this.poseOf(t, this.from);
    const turned = Math.abs(was.q[0] * pose.q[0] + was.q[1] * pose.q[1] + was.q[2] * pose.q[2] + was.q[3] * pose.q[3]);
    return Math.hypot(was.x - pose.x, was.y - pose.y, was.z - pose.z) < 0.012 && turned > 0.9995;
  }
  /** One that is still on its furniture, or has just come off it, as it is at this moment: to be taken in hand. */
  lifts(id: string): Loosened | null {
    const look = this.looks.get(id);
    const b = this.physics?.bodies.get(id);
    if (!look?.small || !b) return null;
    const pose = b.pose();
    const loose = { home: look.small, look: lookOf(look.parts), x: this.from.x + pose.x, z: this.from.z + pose.z, y: pose.y, tilt: pose.q };
    this.physics!.remove(id);
    this.looks.delete(id);
    this.moved.delete(id);
    const rest = this.bare.get(look.small.piece);
    if (rest) {
      this.bare.set(
        look.small.piece,
        rest.filter((t) => t.id !== id),
      );
      this.joined = null;
      this.tell();
    }
    if (this.grip?.id === id) this.grip = null;
    this.version++;
    return loose;
  }
  /** Whatever moves is forgotten, and lies where the game has it. */
  stop(): void {
    if (!this.physics) return;
    this.physics = null;
    this.around = null;
    this.shown = null;
    this.ripe = false;
    this.grip = null;
    this.clear = 0;
    this.looks.clear();
    this.moved.clear();
    this.spilled.clear();
    this.placed.clear();
    this.steered.clear();
    this.falls = [];
    this.dolls.clear();
    this.told.clear();
    this.pieces.clear();
    if (this.poses.size) {
      this.poses.clear();
      setTumbling(this.game.world, null);
      this.redraw();
    }
    if (this.bare.size) setStirred(this.game.world, null);
    this.bare.clear();
    this.joined = null;
    this.version++;
  }
}
