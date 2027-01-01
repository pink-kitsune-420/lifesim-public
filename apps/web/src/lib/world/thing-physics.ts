import { gravityAt, groundPiles, physicsRulesOf, restThings, type RestingThing, type Surface } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { SolidPhysics, type Pose, type SolidSpec } from '../physics/solid';
import type { StandingPiece } from './arranged-room';
import type { LooseThing } from './street-things';
import type { MovingPiece } from './room-pushing';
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
}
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
const KICKS_KG = 6;
const KICKS_FROM = 0.4;
/** After this long it is put to rest, whatever it still does. */
const LONGEST_S = 12;
/** A piece that changes its speed by this much at once, in m/s, shakes what stands on it. */
const JOLT = 0.35;
/** And by this much in careful hands: nobody starts or stops that hard on purpose. */
const JOLT_HELD = 1.4;
const ME = 'me';
const FEET = 0.16;

export class ThingPhysics {
  private physics: SolidPhysics | null = null;
  /** What it was built about: everything in it counts from here. */
  private from = { x: 0, y: 0, z: 0, room: null as string | null, place: '' };
  private around: Around | null = null;
  /** Those that have moved since. */
  private readonly moved = new Set<string>();
  private readonly looks = new Map<string, LooseThing>();
  private seen: unknown = undefined;
  private readonly speeds = new Map<string, { vx: number; vz: number }>();
  private time = 0;
  private version = 0;
  private where = '';
  private shown: { version: number; list: readonly LooseThing[]; out: readonly LooseThing[] } | null = null;
  /** Everything lies still: time to tell the game where. */
  ripe = false;

  constructor(private readonly game: Game) {}

  get active(): boolean {
    return !!this.physics;
  }

  /** On by `dt` seconds. `list` is what lies about, as the game has it. */
  step(dt: number, list: readonly LooseThing[], around: () => Around, me: Walker | null, moving: readonly MovingPiece[] = [], where = ''): void {
    const items = list.filter((t) => t.kind === 'item');
    const ground = this.game.world.flags.groundItems ?? null;
    if (physicsRulesOf(this.game).still) {
      this.stop();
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
    this.notice(items, around, me);
    if (me && Math.hypot(me.vx, me.vz) > KICKS_FROM) this.kick(items, around, me);
    this.shake(items, around, moving);
    const { physics } = this;
    if (!physics) return;
    // Picked up while it was still rolling.
    for (const id of [...this.looks.keys()])
      if (!Object.hasOwn((ground ?? {}) as object, id)) {
        physics.remove(id);
        this.looks.delete(id);
        this.moved.delete(id);
      }
    const body = physics.bodies.get(ME)!;
    if (!me || this.heavyAt(me)) body.put({ x: 1e4, y: 0, z: 0, q: [0, 0, 0, 1] });
    else {
      const at = { x: me.x - this.from.x, y: me.y - this.from.y, z: me.z - this.from.z };
      body.put({ ...at, q: [0, 0, 0, 1] });
      [body.vx, body.vz] = [me.vx, me.vz];
    }
    this.carry(moving);
    this.time = moving.length ? 0 : this.time + dt;
    const moves = physics.step(dt);
    for (const [id, b] of physics.bodies) if (b.awake && b.im) this.moved.add(id);
    if (moves) this.version++;
    // While furniture is on its way, so is what stands on it.
    this.ripe = !moving.length && (!physics.awake || this.time > LONGEST_S);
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
    const pile = groundPiles(this.game).find((p) => p.id === id);
    return pile ? pileWeight(this.game, pile) : Infinity;
  }

  private begin(items: readonly LooseThing[], around: () => Around, first: LooseThing): void {
    this.ripe = false;
    this.time = 0;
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
        : here.boxes(first.x, first.z, 6).map((b, i) => ({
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
      this.looks.set(t.id, t);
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

  /** Tell the game where everything has come to rest. What is still moving gets there at once. */
  settle(): void {
    const { physics, from, around } = this;
    if (!physics) return;
    const me = physics.bodies.get(ME);
    me?.put({ x: 1e4, y: 0, z: 0, q: [0, 0, 0, 1] });
    for (let i = 0; i < 240 && physics.awake; i++) physics.step(1 / 60);
    const rests: RestingThing[] = [];
    const piles = new Map(groundPiles(this.game).map((p) => [p.id, p]));
    for (const id of this.moved) {
      const b = physics.bodies.get(id);
      if (!b) continue;
      const pose = b.pose();
      let [x, z] = [from.x + pose.x, from.z + pose.z];
      if (!from.room && around) ({ x, z } = around.free(x, z));
      // On furniture it goes along with it; lying in a heap it doesn't.
      const up = !!around?.surfaces.some((s) => over(s, x, z) && Math.abs(b.y + from.y - s.y) < 0.6 && b.y + from.y > s.y - 0.02);
      // Counted from the floor of its room, or from the ground if the game doesn't know it is in one.
      const y = piles.get(id)?.room === null ? pose.y + from.y - (around?.ground(x, z) ?? 0) : pose.y;
      rests.push({ id, x, z, y, tilt: pose.q, ...(up ? { up: true as const } : {}) });
    }
    this.stop();
    restThings(this.game, rests);
  }
  /** Whatever moves is forgotten, and lies where the game has it. */
  stop(): void {
    if (!this.physics) return;
    this.physics = null;
    this.around = null;
    this.shown = null;
    this.ripe = false;
    this.looks.clear();
    this.moved.clear();
    this.version++;
  }
}
