import {
  gravityAt,
  groundPiles,
  inHandOf,
  itemPhysical,
  layDown,
  lookCarried,
  physicsRulesOf,
  takeInHand,
  takeUp,
  throwSpeed,
  type LaidDown,
} from '@lifesim/bundled';
import type { Game, Id } from '@lifesim/engine';
import type { V3 } from './fight-body';
import type { HandsAt } from './hand-body';
import { itemLook } from './item-parts';
import type { PropPart } from './prop-parts';
import { atHeight, type Ray } from './room-arrange';
import { smallLook, type LooseThing } from './street-things';
import type { Around, ThingPhysics } from './thing-physics';
import { over, pileWeight, solidityOf } from './thing-solids';

// What somebody has in their hands. There are two ways of holding: carrying it about, where it just goes along with the
// hands and costs next to nothing; and having it in hand, to put it somewhere or push other things with, where it is a
// thing with a weight among the others and the hand pulls at it only as hard as they can. Nothing here draws anything.

export interface Holder {
  x: number;
  y: number;
  z: number;
  yawRad: number;
  /** How tall, next to an ordinary grown-up. */
  size?: number;
}
export interface HandsEnv {
  around: () => Around;
  things: readonly LooseThing[];
  /** In the streets, and in houses that stand there: heights count from the ground then, and not from a room's floor. */
  outside: boolean;
  /** Newtons, with both hands. */
  lift: number;
  /** Where a throw ends at the latest: a wall, or the like. */
  blocked?: (x: number, y: number, z: number) => boolean;
}
type Phase = 'carried' | 'by-hand' | 'setting';
/** What the screen says about it. */
export interface HandsNow {
  label: string;
  kg: number;
  phase: Phase;
  two: boolean;
  aiming: boolean;
  /** Too heavy to lift: it only slides. */
  heavy?: true;
}
interface Held {
  /** What it is, when it is theirs; only a pile on the ground otherwise. */
  item: Id | null;
  qty: number;
  pile: string | null;
  label: string;
  parts: PropPart[];
  w: number;
  h: number;
  d: number;
  kg: number;
}

/** One hand does for what is lighter than this part of what both can lift, and no bigger than this. */
const ONE_HAND = 0.4;
const ONE_HAND_M = 0.27;
/** From the wrist to the middle of what the hand closes round. */
const PALM_M = 0.085;
/** Arm's length, with a bit of leaning. */
export const REACH_M = 1.15;
const NEAREST_M = 0.24;
const HIGHEST_M = 2.05;
/** It hovers so far above what it is held over. */
const HOVER_M = 0.07;
/** Further than this on foot, and they have taken it along. */
const WALKS_OFF_M = 0.55;
const SETS_MPS = 0.9;
/** From a gentle toss to all they have, after this long. */
export const WIND_UP_S = 1.1;
const LEAST_POWER = 0.35;
const SWING_S = 0.32;
/** A push, and a sweep with the pointer at most, in metres a second. */
const PUSH_MPS = 1.5;
const SWEEP_MPS = 4;
const PUSHES_S = 0.28;
/** A pointer that goes this fast when it lets go has thrown it. */
const FLICK_MPS = 2.2;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
const toBody = (me: Holder, p: V3): V3 => {
  const [c, s, k] = [Math.cos(me.yawRad), Math.sin(me.yawRad), me.size ?? 1];
  const [x, z] = [p.x - me.x, p.z - me.z];
  return { x: (x * c - z * s) / k, y: (p.y - me.y) / k, z: (z * c + x * s) / k };
};
const toWorld = (me: Holder, p: V3): V3 => {
  const [c, s, k] = [Math.cos(me.yawRad), Math.sin(me.yawRad), me.size ?? 1];
  return { x: me.x + (p.x * c + p.z * s) * k, y: me.y + p.y * k, z: me.z + (p.z * c - p.x * s) * k };
};

/** The thing a line of sight meets first, out of those within arm's reach. `slack` is for fingers, which are less exact. */
export function thingOnRay(things: readonly LooseThing[], ray: Ray, me: Holder, slack = 0.03): LooseThing | null {
  let best: { t: LooseThing; at: number } | null = null;
  for (const t of things) {
    if (t.kind !== 'item' && t.id !== IN_HAND) continue;
    if (Math.hypot(t.x - me.x, t.z - me.z) - Math.max(t.w, t.d) / 2 > REACH_M || Math.abs(t.y - me.y) > HIGHEST_M) continue;
    const [c, s] = [Math.cos(-t.yawRad), Math.sin(-t.yawRad)];
    const turn = (x: number, z: number) => [x * c + z * s, z * c - x * s] as const;
    const [fx, fz] = turn(ray.from.x - t.x, ray.from.z - t.z);
    const [dx, dz] = turn(ray.to.x, ray.to.z);
    let [t0, t1] = [0, Infinity];
    for (const [o, v, lo, hi] of [
      [fx, dx, -t.w / 2 - slack, t.w / 2 + slack],
      [ray.from.y, ray.to.y, t.y - slack, t.y + t.h + slack],
      [fz, dz, -t.d / 2 - slack, t.d / 2 + slack],
    ] as const) {
      if (Math.abs(v) < 1e-9) {
        if (o < lo || o > hi) t1 = -1;
        continue;
      }
      t0 = Math.max(t0, Math.min((lo - o) / v, (hi - o) / v));
      t1 = Math.min(t1, Math.max((lo - o) / v, (hi - o) / v));
    }
    if (t0 <= t1 && (!best || t0 < best.at)) best = { t, at: t0 };
  }
  return best?.t ?? null;
}

/** The one they would reach for: close by, and rather before them than behind them. Null when none is within reach. */
export function inFront(things: readonly LooseThing[], me: Holder): LooseThing | null {
  let best: { t: LooseThing; far: number } | null = null;
  for (const t of things) {
    const [dx, dz] = [t.x - me.x, t.z - me.z];
    const off = Math.hypot(dx, dz);
    if (off > REACH_M || Math.abs(t.y - me.y) > HIGHEST_M) continue;
    const ahead = off < 0.05 ? 1 : (dx * Math.sin(me.yawRad) + dz * Math.cos(me.yawRad)) / off;
    const far = (off + 0.2) * (1.5 - ahead);
    if (!best || far < best.far) best = { t, far };
  }
  return best?.t ?? null;
}

/** What is under a spot, no higher than `from`: a table, or the floor. */
export const topUnder = (around: Around, x: number, z: number, from: number, floor: number): number =>
  around.surfaces.reduce((y, s) => (s.y <= from && s.y > y && over(s, x, z) ? s.y : y), floor);
/** How hard it is thrown after winding up for so many seconds: from a gentle toss to all they have. */
export const powerOf = (wound: number): number => LEAST_POWER + (1 - LEAST_POWER) * clamp((wound - 0.2) / WIND_UP_S, 0, 1);
/** Which way that goes: a little upward, and less so the harder it is. */
export function flungAt(yawRad: number, speed: number, power: number): V3 {
  const up = 0.55 - 0.38 * power;
  return { x: Math.sin(yawRad) * Math.cos(up) * speed, y: Math.sin(up) * speed, z: Math.cos(yawRad) * Math.cos(up) * speed };
}
/** Thrown so that it comes down right there, as flat as that goes, or as near to it as they can throw. */
export function lobbed(from: V3, to: V3, pull: number, most: number): V3 {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const far = Math.max(0.05, Math.hypot(dx, dz));
  const at = (up: number, speed: number): V3 => {
    const flat = (Math.cos(up) * speed) / far;
    return { x: dx * flat, y: Math.sin(up) * speed, z: dz * flat };
  };
  if (pull < 0.3) return at(Math.atan2(to.y - from.y, far), Math.min(most, 2 + far));
  for (let up = 0.3; up < 1.15; up += 0.05) {
    const rises = far * Math.tan(up) - (to.y - from.y);
    const speed = rises > 0 ? Math.sqrt((pull * far * far) / (2 * Math.cos(up) ** 2 * rises)) : Infinity;
    if (speed <= most) return at(up, speed);
  }
  return at(0.7, most);
}
/** What somebody means who points into the world: the highest top under the pointer, or the ground. */
export function pointedAt(ray: Ray, around: Around, floor: number): V3 | null {
  let best: V3 | null = null;
  for (const s of around.surfaces) {
    const p = s.y > floor - 0.1 && atHeight(ray, s.y);
    if (p && over(s, p.x, p.z) && (!best || s.y > best.y)) best = { ...p, y: s.y };
  }
  const p = best ? null : atHeight(ray, floor);
  return best ?? (p && { ...p, y: around.room ? floor : around.ground(p.x, p.z) });
}
/** The way something flies from a spot, ending where it lands. `tall` is how far down it reaches, twice. */
export function flight(
  from: V3,
  v: V3,
  pull: number,
  tall: number,
  under: (x: number, z: number, from: number) => number,
  blocked?: HandsEnv['blocked'],
): V3[] {
  const p = { ...from };
  const go = { ...v };
  const out = [{ ...p }];
  for (let i = 0; i < 240; i++) {
    const before = p.y - tall / 2;
    go.y -= pull / 60;
    for (const a of ['x', 'y', 'z'] as const) p[a] += go[a] / 60;
    if (blocked?.(p.x, p.y, p.z)) break;
    const floor = under(p.x, p.z, Math.max(before, p.y) + 0.02);
    if (p.y - tall / 2 <= floor) {
      out.push({ x: p.x, y: floor + 0.01, z: p.z });
      break;
    }
    if (i % 4 === 3) out.push({ ...p });
  }
  return out;
}

/** What is in the hands has this id among the loose things. */
export const IN_HAND = 'in-hand';

export class Hands {
  private held: Held | null = null;
  private phase: Phase = 'carried';
  /** The middle of its foot, in the world. */
  private at: V3 = { x: 0, y: 0, z: 0 };
  /** Which way it is turned, next to the way they face. */
  private turn = 0;
  private known: string | null = null;
  /** 0 to 1: how far it has come into the hands. */
  private come = 1;
  private goal: V3 | null = null;
  /** Where setting down goes: over the spot first, and then down onto it. */
  private down: { x: number; z: number; y: number; t: number; low?: true } | null = null;
  private grabbed: { x: number; z: number } | null = null;
  private pointed: { at: V3; v: V3; t: number } | null = null;
  private clock = 0;
  private slip = { x: 0, z: 0 };
  /** Views that draw people upright, seen from above, show what they carry this much higher, so that it is in their hands. */
  shownUp = 0;
  /** And this much closer to them, for figures with short arms. */
  shownIn = 1;
  private wind: number | null = null;
  /** Where a throw should come down, when somebody points there. */
  private target: V3 | null = null;
  private swing = 0;
  /** Against something, and going along with it for a moment. */
  private openHand: { at: V3; v: { x: number; z: number }; left: number } | null = null;
  private me: Holder | null = null;
  private env: HandsEnv | null = null;
  private shown: LooseThing | null = null;
  /** How much further up it is held, by the wheel or the buttons, in metres. */
  lift = 0;
  /** -1 or 1 while a key or button turns it. */
  turning: -1 | 0 | 1 = 0;
  /** They walk off with what they have in hand: time for the game to know it is theirs. */
  due = false;
  notice: string | null = null;

  constructor(
    private readonly game: Game,
    private readonly physics: ThingPhysics,
  ) {}

  get busy(): boolean {
    return !!this.held;
  }
  get now(): HandsNow | null {
    const { held } = this;
    if (!held || !this.me) return null;
    return {
      label: held.label,
      kg: Math.round(held.kg * 10) / 10,
      phase: this.phase,
      two: this.twoHands(held),
      aiming: this.wind !== null,
      ...(this.canLift(held.kg) ? {} : { heavy: true as const }),
    };
  }
  private weight(kg: number): number {
    return kg * 9.81 * gravityAt(this.game);
  }
  canLift(kg: number): boolean {
    return !this.env || this.weight(kg) < this.env.lift * 0.9;
  }
  private twoHands(h: Held): boolean {
    return Math.max(h.w, h.d) > ONE_HAND_M || h.h > 0.7 || (!!this.env && this.weight(h.kg) > this.env.lift * ONE_HAND);
  }
  private strength(h: Held): number {
    return this.env ? this.env.lift * (this.twoHands(h) ? 1 : ONE_HAND + 0.1) : 300;
  }

  private ofItem(item: Id, qty = 1): Held {
    const def = this.game.content.items.get(item);
    const own = lookCarried(this.game.world, this.game.player.id, item);
    const { parts } = own ? smallLook(own) : itemLook(def, item, qty);
    const size = sizeOf(parts);
    return { item, qty, pile: null, label: def?.label ?? item, parts, ...size, kg: def ? itemPhysical(def).weightKg * qty : 0.5 };
  }

  // ---------------------------------------------------------------------------------------------------------- each frame

  /** On by `dt` seconds. `me` is null while their hands are busy with something else, or not to be seen. */
  step(dt: number, me: Holder | null, env: () => HandsEnv): void {
    this.clock += dt;
    this.swing = Math.max(0, this.swing - dt);
    const open = this.openHand;
    if (open && (open.left -= dt) < 0) this.openHand = null;
    else if (open) for (const a of ['x', 'z'] as const) open.at[a] += open.v[a] * dt * 0.6;
    const item = inHandOf(this.game);
    // Put in the bag, dropped or given away by other means, or taken in hand by them.
    if (item !== this.known) {
      this.known = item;
      if (item && this.held?.item !== item) this.take(this.ofItem(item), null);
      else if (!item && this.held?.item && !this.held.pile) this.clear();
    }
    if (!me) {
      if (this.held && this.phase !== 'carried') this.release();
      this.me = null;
      this.wind = null;
      return;
    }
    const first = !this.me;
    this.me = me;
    if (!this.held) return;
    this.env = env();
    const { held } = this;
    this.turn += this.turning * dt * 2.4;
    if (this.wind !== null) this.wind += dt;
    if (held.pile) {
      if (this.physics.holds !== held.pile && this.physics.active && this.physics.whereIs(held.pile) === null && !this.waiting(held.pile))
        return this.clear();
      if (this.phase === 'setting') this.goDown(dt);
      if (this.held !== held) return;
      this.pull(held, me);
      const is = this.physics.whereIs(held.pile);
      if (is) this.at = { x: is.x, y: is.y - held.h / 2, z: is.z };
      // Out of reach, or off with it.
      const far = this.grabbed ? Math.hypot(me.x - this.grabbed.x, me.z - this.grabbed.z) : 0;
      if (is && Math.hypot(is.x - me.x, is.z - me.z) > REACH_M + 0.9) this.release();
      else if (this.phase === 'by-hand' && far > WALKS_OFF_M && this.canLift(held.kg)) this.due = true;
      return;
    }
    if (first) {
      this.at = this.carry(held, me);
      this.come = 1;
    }
    this.come = Math.min(1, this.come + dt / 0.35);
    const want = this.carry(held, me);
    const load = clamp(this.weight(held.kg) / Math.max(1, this.env.lift), 0, 1);
    const rate = this.come < 1 ? 5 + 22 * this.come ** 2 : 27 * (1 - 0.55 * load);
    const k = ease(dt, rate);
    for (const a of ['x', 'y', 'z'] as const) this.at[a] += (want[a] - this.at[a]) * k;
    // They were put somewhere else.
    if (Math.hypot(want.x - this.at.x, want.z - this.at.z) > 2) this.at = want;
  }
  /** Laid down a moment ago, and the world hasn't looked yet. */
  private waiting(pile: string): boolean {
    return groundPiles(this.game).some((p) => p.id === pile);
  }

  /** Where it goes along with them: before the chest in both arms, or at the right hand. */
  private carry(held: Held, me: Holder): V3 {
    const two = this.twoHands(held);
    const sag = this.env ? clamp(this.weight(held.kg) / this.env.lift, 0, 1) * 0.26 : 0;
    const deep = Math.max(held.w, held.d) / 2;
    if (this.wind !== null) {
      // Drawn back beside the head, or up before the chest.
      const k = clamp(this.wind / 0.25, 0, 1);
      const back = two ? { x: 0, y: 1.25, z: 0.2 + deep } : { x: -0.4, y: 1.66, z: -0.04 - 0.1 * this.power };
      const rest = two ? { x: 0, y: 1.02 - held.h / 2, z: 0.3 + deep } : { x: -0.2, y: 1.0, z: 0.32 };
      return toWorld(me, { x: rest.x + (back.x - rest.x) * k, y: rest.y + (back.y - rest.y) * k, z: rest.z + (back.z - rest.z) * k });
    }
    const y = (two ? 1.04 - Math.min(0.45, held.h / 2) : 1.02 - Math.min(0.5, held.h * 0.45)) - sag + this.lift;
    return toWorld(me, { x: two ? 0 : -0.17, y: clamp(y, 0.05, 1.7), z: two ? 0.24 + deep : 0.3 + deep * 0.5 });
  }
  /** The hand in the world of weights: after the pointer, or down to where it is set. */
  private pull(held: Held, me: Holder): void {
    const goal = this.goal ?? this.at;
    const p = this.within(goal, me, held);
    this.physics.hold({ id: held.pile!, x: p.x, y: p.y + held.h / 2, z: p.z, yaw: me.yawRad + this.turn, most: this.strength(held) });
  }
  /** As near to where it is wanted as their arms go. */
  private within(p: V3, me: Holder, held: Held): V3 {
    const size = me.size ?? 1;
    const [dx, dz] = [p.x - me.x, p.z - me.z];
    const far = Math.hypot(dx, dz) || 1e-6;
    const r = clamp(far, NEAREST_M * size + Math.min(held.w, held.d) / 2, REACH_M * size + Math.max(held.w, held.d) / 2);
    return { x: me.x + (dx / far) * r, y: clamp(p.y, me.y - 0.6, me.y + HIGHEST_M * size), z: me.z + (dz / far) * r };
  }
  /** What is under a spot, no higher than `from`: a table, or the floor. */
  private under(x: number, z: number, from = Infinity): number {
    const around = this.env!.around();
    const floor = around.room ? around.room.mid.y : around.ground(x, z);
    return topUnder(around, x, z, from, Math.max(floor, this.me && !around.room ? Math.min(this.me.y, floor + 0.35) : floor));
  }

  // -------------------------------------------------------------------------------------------------- taking and leaving

  private take(held: Held, from: LooseThing | null): void {
    if (this.held?.pile) this.physics.hold(null);
    this.held = held;
    this.phase = 'carried';
    this.goal = this.down = this.grabbed = this.pointed = this.wind = this.target = null;
    this.lift = this.turning = 0;
    this.due = false;
    this.come = from ? 0 : 1;
    if (from) {
      this.at = { x: from.x, y: from.y, z: from.z };
      this.turn = from.yawRad - (this.me?.yawRad ?? 0);
    } else if (this.me) {
      // Out of a pocket.
      this.turn = 0;
      this.at = toWorld(this.me, { x: -0.2, y: 0.8, z: 0.05 });
      this.come = 0;
    }
  }
  private clear(): void {
    this.held = null;
    this.phase = 'carried';
    this.goal = this.down = this.grabbed = this.pointed = this.wind = this.target = null;
    this.turning = this.lift = 0;
    this.due = false;
    this.shown = null;
  }
  /** Take a thing that lies about in the hands, and it is theirs. Returns why not. Changes the game. */
  pickUp(thing: LooseThing, env: HandsEnv, all = false): string | null {
    this.env = env;
    const pile = groundPiles(this.game).find((p) => p.id === thing.id);
    if (!pile) return "You can't reach that from here.";
    if (!this.canLift(pileWeight(this.game, pile))) return `The ${thing.label.toLowerCase()} is too heavy for you to pick up. You can drag it along.`;
    const took = takeUp(this.game, thing.id, all);
    if (typeof took === 'string') return took;
    this.known = took.item;
    this.take(this.ofItem(took.item, took.qty), thing);
    return null;
  }
  /** What they walked off with is theirs. Changes the game. */
  takeAlong(): void {
    this.due = false;
    const { held, env, me } = this;
    if (!held?.pile || !env || !me) return;
    const thing = env.things.find((t) => t.id === held.pile);
    const from = { ...(thing as LooseThing), ...this.at, yawRad: me.yawRad + this.turn };
    const turn = this.turn;
    this.physics.hold(null);
    const why = thing ? this.pickUp(from, env, true) : 'gone';
    if (why) {
      if (why !== 'gone') this.notice = why;
      this.clear();
    } else this.turn = turn;
  }
  /** Out of their things and onto the ground, as far as the game goes; here it is still where the hands are. */
  private leave(at: { x: number; z: number }, v?: V3, spin = 0): string | null {
    const { held, env, me } = this;
    if (!held?.item || !env || !me) return null;
    const around = env.around();
    const y = this.under(at.x, at.z, v ? Infinity : this.at.y + 0.4);
    const base = env.outside || !around.room ? around.ground(at.x, at.z) : around.room.mid.y;
    const up = around.surfaces.some((s) => Math.abs(s.y - y) < 1e-6 && over(s, at.x, at.z));
    const spot: LaidDown = { ...at, y: y - base, ...(up ? { up: true as const } : {}) };
    const pile = layDown(this.game, held.item, spot, held.qty);
    this.known = inHandOf(this.game);
    if (!pile) {
      this.notice = `You would rather keep the ${held.label.toLowerCase()}.`;
      return null;
    }
    if (!physicsRulesOf(this.game).still) this.physics.launch(pile, { ...this.at, yawRad: me.yawRad + this.turn, ...(v ? { v, spin } : {}) });
    return pile;
  }

  /** Set it down in front of them: on the table there, on what lies on it, or on the floor. Changes the game. */
  setDown(): void {
    const { held, me, env } = this;
    if (!held || !me || !env) return;
    if (held.pile) return this.release();
    const ahead = (far: number) => ({ x: me.x + Math.sin(me.yawRad) * far, z: me.z + Math.cos(me.yawRad) * far });
    const size = me.size ?? 1;
    const deep = Math.min(held.w, held.d) / 2;
    const spots = [0.5, 0.62, 0.75, 0.9].map((f) => ahead(f * size + deep * 0.6));
    const floor = Math.min(...spots.map((p) => this.under(p.x, p.z, me.y + 0.1)));
    const reach = me.y + 1.6 * size;
    // Well on the table and not on its edge, if there is one.
    const tops = spots.filter((p) => this.under(p.x, p.z, reach) > floor + 0.15);
    const { top, ...at } = this.roomAt(tops[Math.min(1, tops.length - 1)] ?? spots[0]!, held, env, reach);
    const pile = this.leave(at);
    if (!pile) return;
    if (physicsRulesOf(this.game).still) return this.clear();
    Object.assign(held, { pile, item: null });
    this.phase = 'setting';
    this.wind = null;
    this.down = { ...at, y: top, t: 0 };
    this.goal = { ...this.at };
    this.pull(held, me);
  }
  /** At this spot, or beside it: on top of what lies there if that is flat and big enough, and otherwise where it is free. */
  private roomAt(spot: { x: number; z: number }, held: Held, env: HandsEnv, reach: number): { x: number; z: number; top: number } {
    const base = this.under(spot.x, spot.z, reach);
    const foot = Math.hypot(held.w, held.d) / 2;
    const there = env.things.filter((t) => t.kind === 'item' && t.y + t.h > base && t.y < reach && Math.hypot(t.x - spot.x, t.z - spot.z) < 1.2);
    const at = (x: number, z: number) => there.filter((t) => Math.hypot(t.x - x, t.z - z) < foot + Math.min(t.w, t.d) / 2 + 0.02);
    const [first, ...more] = at(spot.x, spot.z);
    if (!first) return { ...spot, top: base };
    const flat = solidityOf(first.parts).shapes[0]?.kind !== 'ball' && Math.min(first.w, first.d) >= Math.max(held.w, held.d) * 0.8;
    if (flat && !more.length) return { x: first.x, z: first.z, top: first.y + first.h };
    for (const far of [0.14, 0.24, 0.36])
      for (const a of [Math.PI / 2, -Math.PI / 2, 0, Math.PI / 4, -Math.PI / 4]) {
        const to = { x: spot.x + Math.sin(this.me!.yawRad + a) * far, z: spot.z + Math.cos(this.me!.yawRad + a) * far };
        if (!at(to.x, to.z).length && Math.abs(this.under(to.x, to.z, reach) - base) < 0.01) return { ...to, top: base };
      }
    return { ...spot, top: Math.max(...[first, ...more].map((t) => t.y + t.h)) };
  }
  private goDown(dt: number): void {
    const { down, goal, held } = this;
    if (!down || !goal || !held?.pile) return;
    down.t += dt;
    const is = this.physics.whereIs(held.pile);
    const at = is ? { x: is.x, y: is.y - held.h / 2, z: is.z } : this.at;
    const over = Math.hypot(at.x - down.x, at.z - down.z);
    if (!down.low) {
      Object.assign(goal, { x: down.x, z: down.z, y: Math.max(down.y + 0.16, Math.min(goal.y, down.y + 0.45)) });
      if (over < 0.05 || down.t > 1.2) down.low = true;
    } else {
      goal.y = Math.max(goal.y - SETS_MPS * dt, down.y - 0.12);
      // It stands on something: the hand goes on down, and it doesn't.
      if (is && at.y - goal.y > 0.07 && is.speed < 0.12) return this.release();
    }
    if (down.t > 4) this.release();
  }
  /** Open the hand: what is in it falls, and is on the ground. `v` throws it. */
  release(v?: V3): void {
    if (this.held?.pile) this.physics.hold(null, v);
    if (v) this.swing = SWING_S;
    this.clear();
  }

  /** Before the game is saved, or they go on to something else. */
  letFall(): void {
    if (this.held?.pile) this.release();
  }

  // ---------------------------------------------------------------------------------------------------- throwing

  private get power(): number {
    return this.wind === null ? 0 : powerOf(this.wind);
  }
  windUp(): void {
    if (this.held && !this.held.pile && this.me && this.wind === null) [this.wind, this.target] = [0, null];
  }
  calmDown(): void {
    this.wind = this.target = null;
  }
  get aiming(): boolean {
    return this.wind !== null;
  }
  /** Where it should come down. Null goes back to straight ahead, the further the longer they wind up. */
  aimAt(p: V3 | null): void {
    if (this.wind !== null || !p) this.target = p;
  }
  /** Where it leaves the hand: in front of them, arm out. */
  private leaves(held: Held, me: Holder, env: HandsEnv): V3 {
    const deep = Math.max(held.w, held.d) / 2;
    const to = this.target;
    const facing = to ? { ...me, yawRad: Math.atan2(to.x - me.x, to.z - me.z) } : me;
    const at = (z: number) => toWorld(facing, this.twoHands(held) ? { x: 0, y: 1.1, z } : { x: -0.05, y: 1.38, z });
    const out = at(0.42 + deep);
    return env.blocked?.(out.x, out.y, out.z) ? at(0.12) : out;
  }
  private speedOf(from: V3): V3 {
    const { held, me, target } = this;
    const most = throwSpeed(this.game, held!.kg);
    if (target) return lobbed(from, target, 9.81 * gravityAt(this.game), most);
    return flungAt(me!.yawRad, most * this.power, this.power);
  }
  /** The way it would fly now, ending where it lands. */
  line(): V3[] | null {
    const { held, me, env } = this;
    if (this.wind === null || !held || !me || !env) return null;
    const p = this.leaves(held, me, env);
    const v = this.speedOf(p);
    p.y += held.h / 2;
    return flight(p, v, 9.81 * gravityAt(this.game), held.h, (x, z, from) => this.under(x, z, from), env.blocked);
  }
  /** Throw it, as hard as they have wound up. Changes the game. */
  throwIt(): void {
    const { held, me, env } = this;
    if (!held || held.pile || !me || !env) return;
    this.wind ??= 0.2;
    const line = this.line();
    const end = line?.at(-1) ?? this.at;
    this.at = this.leaves(held, me, env);
    const v = this.speedOf(this.at);
    const pile = this.leave({ x: end.x, z: end.z }, v, Math.min(9, 1.5 / Math.max(0.15, held.h)));
    if (!pile) return this.calmDown();
    this.swing = SWING_S;
    this.clear();
  }

  /** With an open hand against something: away from them, or the way the pointer went. Reason when it can't be done. */
  shove(thing: LooseThing, env: HandsEnv, way?: { x: number; z: number }): string | null {
    const { me } = this;
    if (!me) return 'You need your hands for something else.';
    if (this.held) return 'Your hands are full.';
    if (physicsRulesOf(this.game).still) return 'Things stay where they are in this world.';
    if (Math.hypot(thing.x - me.x, thing.z - me.z) - Math.max(thing.w, thing.d) / 2 > REACH_M) return "You can't reach that from here.";
    const [dx, dz] = way ? [way.x, way.z] : [thing.x - me.x, thing.z - me.z];
    const fast = Math.hypot(dx, dz) || 1;
    const speed = way ? Math.min(fast, SWEEP_MPS) : PUSH_MPS;
    const v = { x: (dx / fast) * speed, z: (dz / fast) * speed };
    this.physics.shove(thing.id, v, env.lift * ONE_HAND);
    this.openHand = { at: { x: thing.x - v.x * 0.06, y: thing.y + thing.h * 0.7, z: thing.z - v.z * 0.06 }, v, left: PUSHES_S };
    return null;
  }

  // ---------------------------------------------------------------------------------------------------- by hand

  /** Take hold of something with the pointer. What is in the hands already comes out of them. Changes the game for that one only. */
  grab(thing: LooseThing, env: HandsEnv, ray?: Ray): boolean {
    const { me } = this;
    if (!me || physicsRulesOf(this.game).still) return false;
    this.env = env;
    if (thing.id === IN_HAND) {
      const { held } = this;
      if (!held || held.pile) return false;
      const pile = this.leave({ x: this.at.x, z: this.at.z });
      if (!pile) return false;
      Object.assign(held, { pile, item: null });
    } else {
      if (this.held) return false;
      const pile = groundPiles(this.game).find((p) => p.id === thing.id);
      if (!pile) return false;
      // As it lies, it is as tall as it lies; the hand puts it upright, and then it is as it was made.
      this.held = {
        item: null,
        qty: 1,
        pile: thing.id,
        label: thing.label,
        parts: thing.parts,
        ...sizeOf(thing.parts),
        kg: pileWeight(this.game, pile),
      };
      this.at = { x: thing.x, y: thing.y, z: thing.z };
      this.turn = thing.yawRad - me.yawRad;
    }
    this.phase = 'by-hand';
    this.wind = null;
    this.lift = 0;
    this.goal = { ...this.at, y: this.at.y + (thing.id === IN_HAND ? 0 : HOVER_M) };
    this.grabbed = { x: me.x, z: me.z };
    // Taken by its middle it stays by its middle: what counts is where its foot goes, and not what is behind it.
    const foot = ray && atHeight(ray, this.at.y);
    const off = foot ? { x: this.at.x - foot.x, z: this.at.z - foot.z } : null;
    this.slip = off && Math.hypot(off.x, off.z) < 1.5 ? off : { x: 0, z: 0 };
    this.pull(this.held!, me);
    return true;
  }
  get byHand(): boolean {
    return this.phase === 'by-hand';
  }
  /** The ground pile id currently held directly by hand, if any. */
  get heldPileId(): string | null {
    return this.held?.pile ?? null;
  }
  /** Clamp a 3D release velocity to what this character can throw given the held item's weight. */
  clampReleaseVelocity(v: V3): V3 {
    const { held } = this;
    if (!held) return { x: 0, y: 0, z: 0 };
    const fast = Math.hypot(v.x, v.y, v.z);
    if (fast < 1e-4) return { x: 0, y: 0, z: 0 };
    const max = throwSpeed(this.game, held.kg);
    const scale = fast > max ? max / fast : 1;
    return { x: v.x * scale, y: v.y * scale, z: v.z * scale };
  }
  /** Move whatever is held by hand directly to a 3D world pose (used by VR controllers). */
  moveTo(worldPos: V3, worldYaw?: number): void {
    const { held, me } = this;
    if (!held?.pile || !me || this.phase !== 'by-hand') return;
    const was = this.pointed;
    const dt = was ? this.clock - was.t : 0;
    if (was && dt > 0.004) {
      const k = ease(dt, 22);
      const v = { ...was.v };
      for (const a of ['x', 'y', 'z'] as const) v[a] += ((worldPos[a] - was.at[a]) / dt - v[a]) * k;
      this.pointed = { at: { ...worldPos }, v, t: this.clock };
    } else if (!was) {
      this.pointed = { at: { ...worldPos }, v: { x: 0, y: 0, z: 0 }, t: this.clock };
    }
    this.goal = { ...worldPos };
    if (worldYaw !== undefined) this.turn = worldYaw - me.yawRad;
  }
  /** The pointer is here now. What is in the hand goes over whatever is under the pointer. */
  point(ray: Ray): void {
    const { held, me, env } = this;
    if (!held?.pile || !me || !env || this.phase !== 'by-hand') return;
    const at = this.seen(ray, held, me, env);
    if (!at) return;
    const was = this.pointed;
    const dt = was ? this.clock - was.t : 0;
    if (was && dt > 0.004) {
      const k = ease(dt, 22);
      const v = { ...was.v };
      for (const a of ['x', 'y', 'z'] as const) v[a] += ((at[a] - was.at[a]) / dt - v[a]) * k;
      this.pointed = { at, v, t: this.clock };
    } else if (!was) this.pointed = { at, v: { x: 0, y: 0, z: 0 }, t: this.clock };
    this.goal = { ...at, y: at.y + this.lift };
  }
  private seen(given: Ray, held: Held, me: Holder, env: HandsEnv): V3 | null {
    const { to } = given;
    const from = { x: given.from.x + this.slip.x, y: given.from.y, z: given.from.z + this.slip.z };
    const ray = { from, to };
    const long = Math.hypot(to.x, to.y, to.z) || 1;
    const steep = Math.abs(to.y) / long;
    /** Up, down and across the picture, and as far away as it is. */
    const upright = (): V3 | null => {
      const flat = Math.hypot(to.x, to.z);
      const t = ((this.at.x - from.x) * to.x + (this.at.z - from.z) * to.z) / (flat * flat);
      return t > 0 ? { x: from.x + to.x * t, y: from.y + to.y * t, z: from.z + to.z * t } : null;
    };
    if (steep < 0.22) return upright();
    const around = env.around();
    const floor = around.room ? around.room.mid.y : me.y;
    const tops = [
      ...around.surfaces,
      ...env.things
        .filter((t) => t.kind === 'item' && t.id !== held.pile && Math.hypot(t.x - me.x, t.z - me.z) < 2)
        .map((t) => ({ x: t.x, z: t.z, w: t.w, d: t.d, y: t.y + t.h, turn: (t.yawRad * 180) / Math.PI })),
    ];
    let best: { y: number; x: number; z: number } | null = null;
    for (const s of tops) {
      const p = s.y > floor - 0.1 && atHeight(ray, s.y);
      if (p && over(s, p.x, p.z) && (!best || s.y > best.y)) best = { ...p, y: s.y };
    }
    const p = best ?? (atHeight(ray, floor) && { ...atHeight(ray, floor)!, y: floor });
    // Past the edge of the table the pointer is over something far behind it. They mean higher, not over there.
    if (steep < 0.8 && (!p || Math.hypot(p.x - me.x, p.z - me.z) > REACH_M + 0.15 || this.behind(p, me))) return upright();
    return p && { x: p.x, y: p.y + HOVER_M, z: p.z };
  }
  /** At their back, while what they have in hand is before them. */
  private behind(p: { x: number; z: number }, me: Holder): boolean {
    return toBody(me, { x: p.x, y: 0, z: p.z }).z < -0.1 && toBody(me, this.at).z > 0;
  }
  raise(by: number): void {
    const was = this.lift;
    this.lift = clamp(this.lift + by, -0.7, 1.1);
    if (this.goal && this.phase === 'by-hand') this.goal.y += this.lift - was;
  }
  turnBy(a: number): void {
    this.turn += a;
  }
  /** The pointer lets go: with a flick it flies. */
  drop(): void {
    const { held, pointed } = this;
    if (!held?.pile || this.phase !== 'by-hand') return;
    const v = pointed && this.clock - pointed.t < 0.09 ? pointed.v : null;
    const fast = v ? Math.hypot(v.x, v.y, v.z) : 0;
    if (!v || fast < FLICK_MPS || !this.canLift(held.kg)) return this.release();
    const speed = Math.min(fast * 0.9, throwSpeed(this.game, held.kg));
    const k = speed / fast;
    this.release({ x: v.x * k, y: Math.max(v.y, 0) * k + 0.28 * speed, z: v.z * k });
  }

  // ---------------------------------------------------------------------------------------------------- what shows

  /** What they carry, as something to draw. What is on the ground as far as the game goes is drawn there already. */
  thing(): LooseThing | null {
    const { held, me } = this;
    if (!held || held.pile || !me) return null;
    const yawRad = me.yawRad + this.turn;
    const y = this.at.y + this.shownUp;
    const x = me.x + (this.at.x - me.x) * this.shownIn;
    const z = me.z + (this.at.z - me.z) * this.shownIn;
    const was = this.shown;
    if (was && was.parts === held.parts && Math.hypot(was.x - x, was.y - y, was.z - z) < 0.0005 && Math.abs(was.yawRad - yawRad) < 0.001) return was; // prettier-ignore
    return (this.shown = {
      key: `${IN_HAND}:${held.item}:${held.qty}`,
      kind: 'fixture',
      id: IN_HAND,
      label: held.label,
      x,
      y,
      z,
      yawRad,
      w: held.w,
      d: held.d,
      h: held.h,
      parts: held.parts,
    });
  }
  /** Where their hands are, in the body's own terms; null when they just hang. */
  reach(): HandsAt | null {
    const { held, me } = this;
    if (!me) return null;
    if (!held) {
      if (this.openHand) {
        const at = toBody(me, this.openHand.at);
        // The hand that is on that side.
        return at.x > 0.05 ? { left: at } : { right: at };
      }
      if (!this.swing) return null;
      // After the throw the arm comes down in front of them.
      const k = 1 - this.swing / SWING_S;
      return { right: { x: -0.16 + 0.12 * k, y: 1.5 - 0.75 * k, z: 0.5 - 0.12 * k } };
    }
    const at = toBody(me, this.at);
    const size = me.size ?? 1;
    const [c, s] = [Math.abs(Math.cos(this.turn)), Math.abs(Math.sin(this.turn))];
    const half = { x: (held.w * c + held.d * s) / 2 / size, z: (held.d * c + held.w * s) / 2 / size };
    const y = at.y + (held.h * 0.5) / size;
    if (!this.twoHands(held)) {
      // The hand is closed round it: the wrist stays behind, or under it when the arm is drawn back.
      const up = this.wind === null ? 0 : clamp(this.wind / 0.25, 0, 1);
      const low = at.y < 0.6 ? 1 : 0;
      const back = PALM_M * (1 - up) * (1 - low * 0.6);
      return {
        right: { x: at.x - Math.max(0, half.x - 0.05), y: y - PALM_M * up + PALM_M * low * 0.7, z: at.z - Math.max(0, half.z - 0.05) - back },
      };
    }
    const wide = Math.min(half.x, 0.34);
    const z = at.z - Math.max(0, half.z - 0.12) * 0.7;
    const low = at.y + (held.h * 0.3) / size;
    return { left: { x: at.x + wide, y: low, z }, right: { x: at.x - wide, y: low, z } };
  }
  /** Which way they have to look to have it before them, when it is too far to the side. */
  facing(): number | null {
    const { me, held, target } = this;
    if (me && held && target && this.wind !== null) return Math.atan2(target.x - me.x, target.z - me.z);
    if (!me || !held?.pile) return null;
    const p = toBody(me, this.goal ?? this.at);
    const a = Math.atan2(p.x, p.z);
    return Math.abs(a) > 0.45 ? me.yawRad + a - Math.sign(a) * 0.3 : null;
  }
  /** It is put away. Changes the game. */
  stow(): void {
    const { held, env } = this;
    if (!held) return;
    if (held.pile && env) {
      const thing = env.things.find((t) => t.id === held.pile);
      this.physics.hold(null);
      const why = thing && this.pickUp(thing, env, true);
      if (why) {
        this.notice = why;
        return this.clear();
      }
    }
    takeInHand(this.game, null);
    this.known = null;
    this.clear();
  }
}

/** As wide, high and deep as it is, and standing on its foot. */
function sizeOf(parts: readonly PropPart[]): { w: number; h: number; d: number } {
  const [s] = solidityOf(parts).shapes;
  if (!s) return { w: 0.2, h: 0.2, d: 0.2 };
  if (s.kind === 'box') return { w: s.w, h: s.h, d: s.d };
  return s.kind === 'ball' ? { w: s.r * 2, h: s.r * 2, d: s.r * 2 } : { w: s.r * 2, h: s.h, d: s.r * 2 };
}
