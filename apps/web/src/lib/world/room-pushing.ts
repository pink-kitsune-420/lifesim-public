import {
  cleanTurn,
  depthBetween,
  gripOn,
  pushingRule,
  roomLayout,
  settlePushed,
  takesFloor,
  type Grip,
  type RoomArrangement,
  type RoomPieceMove,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { FloorPhysics, type Push } from '../physics/floor';
import { draftIn, plainPiece, setDraft, type PileOn, type Pose, type RoomDraft, type StandingPiece } from './arranged-room';
import { rotated } from './facing';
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
}
export interface PushInput {
  room: RoomNow | null;
  me: { x: number; z: number; r: number };
  /** Which way they want to go, as a unit, or null when they stand. */
  go: { x: number; z: number } | null;
  force: { push: number; pull: number };
  others: readonly Someone[];
  /** How well the floor holds, against dry wood. */
  floor: number;
  things(): readonly LooseThing[];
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
/** How long they keep walking into it before it is meant: longer for something heavy, which people mostly just walk up to. */
const meantFor = (kg: number): number => Math.max(0.2, Math.min(0.75, 0.15 + kg * 0.01));
const TRIED_S = 1.2;
/** So long after a push their hands are still on it, and stop it with this much of their strength. */
const STOPS_S = 0.6;
const STOPS_WITH = 0.6;
const REACH = 0.1;
const DEG = 180 / Math.PI;

export class RoomPushing {
  /** Hands on it: which piece, and where on it, before it is turned. */
  hold: { key: string; x: number; z: number; label: string } | null = null;
  /** What they leant on last, so that it can be offered to take hold of. */
  leant: { key: string; label: string; x: number; z: number; at: number } | null = null;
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
  private trying: { key: string; for: number; meant: number; said: boolean } | null = null;
  private clock = 0;
  private quiet = 0;

  constructor(
    private readonly game: Game,
    /** Draw the room again: something has been picked out of it, or put back. */
    private readonly redraw: () => void,
  ) {}

  get active(): boolean {
    return !!this.physics;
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
  /** Chairs are walked past as if they weren't there, until somebody walks right up to one: then it is in the way, and gives. */
  leanedOn(): WorldAABB[] {
    const p = this.trying && !this.lifted.has(this.trying.key) ? this.pieceNow(this.trying.key) : null;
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
    const other = draftIn(this.game.world);
    // Somebody is arranging this room: then nobody pushes.
    const elsewhere = this.room && room && (room.place !== this.room.place || room.room !== this.room.room || room.mid.x !== this.room.mid.x);
    if (!room || elsewhere || (other && other !== this.draft)) {
      this.hold = null;
      this.ripe = this.active;
      return null;
    }
    if (!this.physics && !this.hold && (!go || this.ruleAt(room.place) === 'off')) return null;

    const at = { x: input.me.x - room.mid.x, z: input.me.z - room.mid.z };
    const on = this.hold ? this.pieceNow(this.hold.key) : go && this.ahead(at, input.me.r, go, room);
    if (!on && !this.physics) {
      this.trying = null;
      return null;
    }
    if (on && !this.hold) {
      if (this.trying?.key !== on.key) this.trying = { key: on.key, for: 0, meant: meantFor(heftOf(this.game, room.place, on).kg), said: false };
      this.trying.for += dt;
    } else if (!on) this.trying = null;
    if (on && go) this.ripe = false;
    const means = !!on && !!go && (!!this.hold || this.trying!.for > this.trying!.meant);
    if (means && !this.physics && !this.begin(room, input)) return null;
    const { physics } = this;
    if (!physics) return null;
    this.people(input, room);

    let push: Push | null = null;
    if (means) {
      const spot = this.hold ? this.handOn(on) : this.touch(on, at);
      const toward = go!.x * (spot.x - at.x) + go!.z * (spot.z - at.z);
      const mine = this.hold && toward < 0 ? input.force.pull : input.force.push;
      const helpers = input.others.reduce((n, o) => n + (o.helps && !o.down && this.beside(on, o, room) ? o.helps : 0), 0);
      const force = (mine + helpers) * (this.easy ? 12 : 1);
      push = { body: on.key, ...spot, nx: go!.x, nz: go!.z, force, speed: PACE, wide: 0.36, ...(this.hold ? { held: true } : {}) };
      this.leant = { key: on.key, label: on.label, x: room.mid.x + spot.x, z: room.mid.z + spot.z, at: this.clock };
    }
    // Nobody lets a chair shoot off: who stops, stops it too.
    const last = this.pushed;
    const near = !push && last && this.clock - last.at < STOPS_S && physics.get(last.key)?.awake ? this.pieceNow(last.key) : null;
    const hand = near && (this.hold?.key === near.key ? this.handOn(near) : this.touch(near, at));
    const stop: Push | null =
      hand && Math.hypot(hand.x - at.x, hand.z - at.z) < input.me.r + 0.3
        ? { body: near.key, ...hand, nx: last!.x, nz: last!.z, force: input.force.pull * STOPS_WITH, speed: 1, wide: 0.36, stops: true }
        : null;
    if (push) this.pushed = { key: push.body, x: push.nx, z: push.nz, at: this.clock };
    const was = push && { ...push };
    const before = push && this.pieceNow(push.body)!;
    physics.step(dt, push ? [push] : stop ? [stop] : []);
    this.take(physics);

    if (physics.resting || (!push && !physics.awake().length)) this.quiet += dt;
    else this.quiet = 0;
    if (!push && !this.hold && this.quiet > 0.15) this.ripe = true;
    if (!push || !was || !before) return null;
    const now = this.pieceNow(push.body)!;
    // Where the spot they lean on has got to.
    const local = rotated(was.x - before.x, was.z - before.z, -before.turn / DEG);
    const spot = rotated(local.x, local.z, now.turn / DEG);
    const [dx, dz] = [now.x + spot.x - was.x, now.z + spot.z - was.z];
    const far = Math.hypot(dx, dz);
    // What has moved stops at a wall sooner or later: no need to say so.
    if (far >= 1e-5 && this.trying) this.trying.said = true;
    if (far < 1e-5 && this.trying && this.trying.for > TRIED_S && !this.trying.said) {
      this.trying.said = true;
      const kg = this.heft.get(on!.key)?.kg ?? Infinity;
      this.notice = this.whyNot(on!, kg, input, room);
    }
    return { dx, dz, speed: dt > 0 ? far / dt : 0, yawRad: Math.atan2(was.x - at.x, was.z - at.z) };
  }

  /** Take hold of what they just leant on. */
  grab(me: { x: number; z: number }, room: RoomNow | null): boolean {
    // As it stands now, which may be after everything came to rest.
    this.seen = room;
    const { leant } = this;
    const p = leant && this.pieceNow(leant.key);
    if (!leant || !p || !room) return false;
    const spot = this.touch(p, { x: me.x - room.mid.x, z: me.z - room.mid.z });
    const local = rotated(spot.x - p.x, spot.z - p.z, -p.turn / DEG);
    this.hold = { key: p.key, label: p.label, ...local };
    return true;
  }
  letGo(): void {
    this.hold = null;
  }
  /** What they could take hold of from where they stand: only what they have leant on, so that it isn't offered all the time. */
  inReach(me: { x: number; z: number }): { key: string; label: string; x: number; z: number } | null {
    const { leant } = this;
    if (!leant || this.hold || this.clock - leant.at > 6 || Math.hypot(leant.x - me.x, leant.z - me.z) > 1.1) return null;
    return leant;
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
    this.hold = null;
    this.trying = null;
    this.ripe = false;
    if (!this.physics) return;
    this.record();
    if (draftIn(this.game.world) === this.draft) setDraft(this.game.world, null);
    this.physics = this.room = this.draft = null;
    this.lifted = new Map();
    this.quiet = 0;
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
    const floor = this.first.filter((p) => takesFloor(p));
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
        // Nobody is run over: people stand like posts.
        { id: ME, x: input.me.x - room.mid.x, z: input.me.z - room.mid.z, yaw: 0, w: me, d: me, mass: Infinity, grip: 1 },
        ...input.others.map((o) => ({ id: WHO + o.id, x: o.x - room.mid.x, z: o.z - room.mid.z, yaw: 0, w: 0.42, d: 0.42, mass: Infinity, grip: 1 })),
      ],
      { minX: -hw, maxX: hw, minZ: -hd, maxZ: hd },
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
    return gripOn(this.game, feet, rug ? 'carpet' : room.floor, dry);
  }
  private people(input: PushInput, room: RoomNow): void {
    const { physics } = this;
    if (!physics) return;
    physics.place(ME, input.me.x - room.mid.x, input.me.z - room.mid.z);
    for (const o of input.others) physics.place(WHO + o.id, o.x - room.mid.x, o.z - room.mid.z);
    for (const p of this.first) {
      const heft = this.heft.get(p.key);
      if (!heft || heft.kg === Infinity) continue;
      const it = this.pieceNow(p.key)!;
      const taken = input.others.some((o) => o.down && farFrom(this.boxOf(it), o.x - room.mid.x, o.z - room.mid.z) < 0.2);
      physics.setMass(p.key, taken ? Infinity : heft.kg);
      if (!physics.get(p.key)?.awake) continue;
      // On to the rug, or off it.
      const { starts, slides } = this.gripOf(heft.feet, it, room, input.floor);
      physics.setGrip(p.key, slides, starts);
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
    if (!more || !this.room) return;
    const { room } = this;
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
  /** What is right in front of somebody who keeps walking that way. */
  private ahead(at: { x: number; z: number }, r: number, go: { x: number; z: number }, room: RoomNow): StandingPiece | null {
    this.seen = room;
    let best: StandingPiece | null = null;
    let near = Infinity;
    for (const was of this.physics ? this.first : room.standing) {
      if (!takesFloor(was) || was.fixed || was.h <= 0.12) continue;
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
    const need = (share: number) => kg * 9.81 * share > input.force.push;
    if (!need(this.gripOf(feet, p, room, input.floor).starts)) return 'Something is in the way.';
    // On bare boards it would have gone.
    const stuck = !need(gripOn(this.game, feet, 'boards').starts) ? ', and it grips the floor here' : '';
    return `${p.label}: too heavy for you, about ${Math.round(kg)} kg${stuck}.`;
  }
}
const ME = '~me';
const WHO = '~who:';
