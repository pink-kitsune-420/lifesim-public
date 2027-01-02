import { gravityAt, groundPiles, loosen, physicsRulesOf, restThings, type Loosened, type RestingThing, type Surface } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { SolidPhysics, STEP, type Pose, type SolidSpec } from '../physics/solid';
import type { StandingPiece } from './arranged-room';
import type { LooseThing } from './street-things';
import type { MovingPiece } from './room-pushing';
import { lookOf, setStirred, SMALL, smallWeight } from './small-parts';
import { over, pieceSolid, pileWeight, solidityOf, wallSolids } from './thing-solids';
import { both, lieOf, yawed } from './tilted';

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
}
type Flying = { x: number; y: number; z: number; yawRad: number; v?: { x: number; y: number; z: number }; spin?: number };
export interface Walker {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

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
const WHO = 'who:';
/** A hand moves no faster than this, and is this eager to get there. */
const HAND_MPS = 5;
const EAGER = 14;
/** What is hit at this speed is noticed. */
const NOTICED = 1.6;
/** So long after letting go of something their own body isn't in its way. */
const CLEAR_S = 0.5;
const FEET = 0.16;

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
  private readonly shoves = new Map<string, { v: { x: number; z: number }; most: number; left: number }>();

  constructor(private readonly game: Game) {}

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
    this.shoves.set(id, { v, most, left: SHOVE_S });
  }
  takeHits(): Hit[] {
    const { hits } = this;
    if (hits.length) this.hits = [];
    return hits;
  }

  /** On by `dt` seconds. `list` is what lies about, as the game has it. */
  step(dt: number, list: readonly LooseThing[], around: () => Around, me: Walker | null, moving: readonly MovingPiece[] = [], where = ''): void {
    const own = list.filter((t) => t.kind === 'item');
    const ground = this.game.world.flags.groundItems ?? null;
    if (physicsRulesOf(this.game).still) {
      this.stop();
      this.fresh.clear();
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
    const wanted = this.physics || this.grip || this.shoves.size || this.fresh.size || moving.length;
    const items = wanted ? [...own, ...this.onFurniture(around)] : own;
    for (const t of items) this.takeOff(items, around, t);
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
    if (!me || this.grip || this.clear || this.heavyAt(me)) body.put({ x: 1e4, y: 0, z: 0, q: [0, 0, 0, 1] });
    else {
      const at = { x: me.x - this.from.x, y: me.y - this.from.y, z: me.z - this.from.z };
      body.put({ ...at, q: [0, 0, 0, 1] });
      [body.vx, body.vz] = [me.vx, me.vz];
    }
    this.carry(moving);
    this.meet();
    this.time = moving.length || this.grip ? 0 : this.time + dt;
    // A hand looks where it is at every step, however long the picture took.
    const parts = this.grip || this.shoves.size ? Math.max(1, Math.min(4, Math.round(dt / STEP))) : 1;
    let moves = false;
    for (let i = 0; i < parts; i++) {
      if (this.grip) this.pull(this.grip);
      this.pushOn(dt / parts);
      moves = physics.step(dt / parts) || moves;
      for (const { id, other, speed } of physics.impacts) {
        const who = id.startsWith(WHO) ? id : other?.startsWith(WHO) ? other : null;
        const thing = who === id ? other : id;
        if (who && thing && speed > NOTICED) this.hits.push({ who: who.slice(WHO.length), id: thing, speed });
      }
    }
    for (const [id, b] of physics.bodies) if (b.awake && b.im) this.moved.add(id);
    this.takeDown();
    if (moves) this.version++;
    this.comeAcross(items, around);
    // While furniture is on its way, so is what stands on it.
    this.ripe = !moving.length && !this.grip && (!physics.awake || this.time > LONGEST_S);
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
    const now = this.around?.people?.() ?? [];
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
      const near = { x: m.x, z: m.z, turn: m.turn, w: w + 0.1, d: d + 0.1 };
      for (const t of items) {
        if (t.small && t.small.piece !== key) continue;
        if (this.moved.has(t.id) || !over(near, t.x - room.mid.x, t.z - room.mid.z)) continue;
        if (t.on ? !jolt : Math.hypot(m.vx, m.vz) < 0.05) continue;
        this.begin(items, around, t);
        const b = this.physics!.bodies.get(t.id);
        if (!b) continue;
        this.physics!.wake(t.id);
        // It goes on as fast as it went until now.
        if (t.on) [b.vx, b.vz] = [was.vx, was.vz];
      }
    }
  }
  /** Furniture goes where hands put it, and takes along what its friction holds. */
  private carry(moving: readonly MovingPiece[]): void {
    for (const m of moving) {
      const id = `piece:${m.piece.key}`;
      const b = this.physics!.bodies.get(id);
      if (!b) continue;
      this.physics!.wake(id);
      b.put({ x: m.x, y: (m.piece.y ?? 0) + m.up, z: m.z, q: yawed((m.turn * Math.PI) / 180) });
      [b.vx, b.vz, b.wy] = [m.vx, m.vz, m.spin];
      for (const t of this.looks.values()) {
        const q = this.physics!.bodies.get(t.id);
        if (q && !q.awake && over({ ...m.piece, x: m.x, z: m.z, turn: m.turn }, q.x, q.z)) this.physics!.wake(t.id);
      }
    }
    // Put down again: it stands still from now on.
    for (const [id, b] of this.physics!.bodies)
      if (!b.im && id.startsWith('piece:') && (b.vx || b.vz || b.wy) && !moving.some((m) => `piece:${m.piece.key}` === id)) b.vx = b.vz = b.wy = 0;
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
    }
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
  private begin(items: readonly LooseThing[], around: () => Around, first: LooseThing, wide = 6, anew = true): void {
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

  /** Tell the game where everything has come to rest. What is still moving gets there at once. */
  settle(): void {
    const { physics, from, around } = this;
    if (!physics) return;
    const me = physics.bodies.get(ME);
    me?.put({ x: 1e4, y: 0, z: 0, q: [0, 0, 0, 1] });
    for (let i = 0; i < 240 && physics.awake; i++) physics.step(1 / 60);
    const rests: RestingThing[] = [];
    const off: Loosened[] = [];
    const piles = new Map(groundPiles(this.game).map((p) => [p.id, p]));
    for (const id of this.moved) {
      const b = physics.bodies.get(id);
      if (!b) continue;
      const pose = b.pose();
      const look = this.looks.get(id);
      // Nudged, and still where it belongs: it is part of the furniture again.
      if (look?.small && this.asItWas(look, pose)) continue;
      let [x, z] = [from.x + pose.x, from.z + pose.z];
      if (!from.room && around) ({ x, z } = around.free(x, z));
      // On furniture it goes along with it; lying in a heap it doesn't.
      const up = !!around?.surfaces.some((s) => over(s, x, z) && Math.abs(b.y + from.y - s.y) < 0.6 && b.y + from.y > s.y - 0.02);
      // Counted from the floor of its room, or from the ground if the game doesn't know it is in one.
      const y = piles.get(id)?.room === null ? pose.y + from.y - (around?.ground(x, z) ?? 0) : pose.y;
      const rest = { x, z, y, tilt: pose.q, ...(up ? { up: true as const } : {}) };
      if (look?.small) off.push({ ...rest, home: look.small, look: lookOf(look.parts) });
      else rests.push({ id, ...rest });
    }
    this.stop();
    restThings(this.game, rests);
    if (off.length) loosen(this.game, off);
    // None of this has just left anybody's hands.
    this.seen = this.game.world.flags.groundItems ?? null;
  }
  private asItWas(t: LooseThing, pose: Pose): boolean {
    const was = this.poseOf(t, this.from);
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
    if (this.bare.size) setStirred(this.game.world, null);
    this.bare.clear();
    this.joined = null;
    this.version++;
  }
}
