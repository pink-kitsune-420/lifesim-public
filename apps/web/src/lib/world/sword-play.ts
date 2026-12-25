import {
  theirAim,
  theirCover,
  theirGuard,
  theirStroke,
  TOO_CLOSE,
  type Blow,
  type BoutEnding,
  type BoutSide,
  type Guard,
  type Launcher,
  type Shot,
  type Stroke,
  type Trick,
} from '@lifesim/bundled';
import type { FightPhase, Hold, Stance } from './fight-body';

// The live side of a bout: who is winding up, who has a shield where, and when a stroke gets there. It only keeps
// time; the game decides what a stroke does.

/** Seconds each part of a stroke takes. Theirs are easier to see coming the less they know. */
const YOURS = { windup: 0.24, swing: 0.13, recover: 0.32 };
const theirs = (skill: number) => ({ windup: 0.72 - skill * 0.0028, swing: 0.15, recover: 0.46 });
const REEL = 0.62;
const FLINCH = 0.38;
/** From the blow that did it to flat on the ground. */
export const FALL = 1;
/** After a touch they step apart before going on. */
const APART = 0.95;
const HOP = 0.36;
const HOP_M = 1.05;
/** How long the shield takes to come round. */
const RAISE = 0.13;

/** Nothing under way that can't be dropped to jump aside. */
const FREE: readonly FightPhase[] = ['ready', 'recover', 'aim', 'load', 'loose'];

export interface Swordsman {
  phase: FightPhase;
  /** Seconds into the phase. */
  t: number;
  lasts: number;
  stroke: Stroke;
  guard: Guard;
  /** Seconds the guard has been held. */
  held: number;
  up: number;
  stride: number;
  pace: number;
  /** What they are busy with, in the `cast` phase. */
  trick: Trick | null;
  /** Seconds since they last shot, and how much longer the gun stays up. */
  still: number;
  raised: number;
}
const fresh = (): Swordsman => ({
  phase: 'ready',
  t: 0,
  lasts: 0,
  stroke: 'side',
  guard: 'none',
  held: 0,
  up: 0,
  stride: 0,
  pace: 0,
  trick: null,
  still: 9,
  raised: 0,
});

/** Seconds something is in the air. */
export const flightTime = (gap: number, by: Pick<Launcher, 'speed'>): number => Math.max(0.05, gap / by.speed);
/** Seconds after letting go before the hands are free again. */
const LET_GO = 0.3;
/** A gun stays up this long after a shot, for the next one, and takes this long to come down. */
const STAYS_UP = 1.3;
const LOWERS = 0.3;
/** Less than this and nobody has seen it coming. */
const SEEN = 0.12;
/** Nobody holds a full draw for longer. */
const HOLDS = 3.2;
/** How fast someone comes at a person who is shooting at them, and how fast one who shoots backs away. */
const CHARGE = 3.1;
const BACK_OFF = 1.7;
/** Inside this, someone who shoots takes up something else. */
const CORNERED = 2.5;

/** For fights where something is shot: who shoots, and what the game says about it. */
export interface Shooting {
  with: { you?: Launcher; them?: Launcher };
  loaded(side: BoutSide): boolean;
  /** Out of arrows. */
  empty(side: BoutSide): boolean;
  /** Nothing more goes in, or it is as cool as it gets. */
  full(side: BoutSide): boolean;
  /** 0 to 1: how hot what they shoot with is by now. */
  heat?(side: BoutSide): number;
  /** `rested`: seconds since anything happened. `still`: since this one last shot. */
  loose(by: BoutSide, aim: Stroke, rested: number, still: number): Shot | null;
  arrive(shot: Shot, guard: Guard, timing: number, gap: number): Blow | null;
  /** The next one is ready. */
  ready(side: BoutSide): void;
  /** Too close for it: they change to something else, and `with` and `theirReach` with it. */
  sidearm(): void;
  /** 0 to 1: how much of them is behind something, seen from the other. */
  cover(side: BoutSide): number;
}

export interface PlaySetup {
  /** From the hand to the tip: yours, and theirs if it is different. */
  reach: number;
  theirReach?: number;
  /** How quick each one's way of fighting is: 1 for sword and shield, less is quicker. */
  pace?: { you: number; them: number };
  /** In earnest: nobody steps back politely after a touch. */
  real?: boolean;
  skill: number;
  likes?: Stroke;
  /** Stands there and takes it. */
  straw: boolean;
  /** 0 to 1: a hurt leg makes for a short hop. */
  legs: number;
  breath(): { you: number; them: number };
  /** A stroke got there: ask the game what came of it. Null when they had no breath for it. */
  land(by: BoutSide, stroke: Stroke, guard: Guard, timing: number, rested: number): Blow | null;
  /** Something other than a stroke is done: metres it pushes the other one back, and whether that ended it. */
  trick?(by: BoutSide, trick: Trick, rested: number): { push?: number; over?: BoutEnding } | null;
  /** Left out when nobody shoots. */
  shooting?: Shooting;
  /** What they would rather do than strike, if anything. */
  theirTrick?(roll: number): Trick | null;
}

/** How well a guard was timed: best just as the blow comes, still good when held, no use when it is still on its way up. */
export function guardTiming(guard: Guard, held: number): number {
  if (guard === 'none') return 0;
  if (guard === 'step') return held < 0.32 ? 1 : 0.3;
  if (held < 0.05) return 0.1;
  return held < 0.32 ? 1 : Math.max(0.45, 1 - (held - 0.32) * 0.9);
}

export class SwordPlay {
  readonly you = fresh();
  readonly them = fresh();
  /** Over: nobody swings any more. */
  done = false;
  private want: Stroke | null = null;
  private wantFor = 0;
  private hold: Guard = 'none';
  private wait = 1.4;
  private theyDrop = 0;
  private sinceLast = 1;
  private hopRest = 0;
  private apart = 0;
  /** Straight back from behind the shield, which is quicker. */
  private riposte = false;

  constructor(
    readonly set: PlaySetup,
    private readonly roll: () => number = Math.random,
  ) {}

  /** How close you have to be for a stroke of yours to get there, centre to centre. */
  get range(): number {
    return this.set.reach + 0.62;
  }
  private get theirRange(): number {
    return (this.set.theirReach ?? this.set.reach) + 0.62;
  }
  /** Driven back by something: metres still to go. */
  private shoved = { you: 0, them: 0 };

  /** Begin something that takes a moment. Being hit spoils it. */
  cast(trick: Trick): boolean {
    if (this.done || this.you.phase !== 'ready' || trick.reason) return false;
    this.begin(this.you, trick);
    return true;
  }
  private begin(s: Swordsman, trick: Trick): void {
    this.go(s, 'cast', Math.max(0.35, trick.seconds));
    s.trick = trick;
    this.raise(s, 'none');
  }

  /** Out of it, and not only on their knees. */
  lies: BoutSide | null = null;

  /** It is over for one of them, and they go down. Whoever yields stays on their knees. */
  fall(side: BoutSide, yields = false): void {
    if (!yields) this.lies = side;
    this.go(this[side], yields ? 'down' : 'fall', yields ? 0.8 : FALL);
    this[side].guard = 'none';
    this.done = true;
  }

  /** A stroke; or with a bow, to draw and aim there. `held`: until `release`. */
  strike(stroke: Stroke, held = false): void {
    if (this.you.phase === 'aim') this.you.stroke = stroke;
    this.want = stroke;
    this.wantFor = 0.3;
    this.holding = held;
  }
  /** Let go of the string, as soon as it is fully drawn. */
  release(): void {
    this.holding = false;
  }
  /** Load it now, with some still left in it. */
  reload(): void {
    const sh = this.set.shooting;
    if (this.done || !(sh?.with.you?.holds || sh?.with.you?.heats) || this.you.phase !== 'ready' || sh.full('you') || sh.empty('you')) return;
    this.want = null;
    this.load('you', sh.with.you);
  }
  private load(side: BoutSide, l: Launcher): void {
    this[side].raised = 0;
    this.go(this[side], 'load', l.load);
  }
  /** Take aim. A gun that is still up is quickly back on them. */
  private aim(s: Swordsman, seconds: number): void {
    this.go(s, 'aim', s.raised > 0 ? seconds * 0.3 : seconds);
  }
  private holding = false;
  private theyHold = 0;
  /** On their way: seconds left until they are there. */
  private flying: { shot: Shot; left: number; answer: { guard: Guard; timing: number } | null }[] = [];
  /** Somebody shoots with something they could use from here. */
  private shoots(side: BoutSide, gap: number): Launcher | null {
    const l = this.set.shooting?.with[side];
    return l && gap >= TOO_CLOSE ? l : null;
  }
  /** Walking pace while drawing or loading, a run when there is ground to cover, and the usual footwork up close. */
  footSpeed(gap: number): number {
    if (!this.set.shooting) return 1.7;
    if (this.you.phase === 'aim' || this.you.phase === 'load') return 0.9;
    return gap > 3 ? 3.3 : 1.7;
  }

  /** Hold the shield somewhere, or let it down. */
  guard(guard: Guard): void {
    this.hold = guard;
  }

  /** A quick step back. */
  hop(): void {
    if (this.done || this.hopRest > 0 || !FREE.includes(this.you.phase)) return;
    this.hopRest = 0.75;
    this.go(this.you, 'step', HOP);
    this.you.guard = 'step';
    this.you.held = 0;
  }

  /** `gap`: metres between the two. Returns how fast each moves along the line between them, away from the other being positive. */
  step(dt: number, gap: number): { you: number; them: number } {
    const { you, them, set } = this;
    this.sinceLast += dt;
    this.hopRest = Math.max(0, this.hopRest - dt);
    this.apart = Math.max(0, this.apart - dt);
    // With the string held back, or still busy with the last one, the wish keeps.
    if (this.want && !(this.holding && set.shooting?.with.you) && (this.wantFor -= dt) <= 0) this.want = null;
    for (const s of [you, them]) {
      s.t += dt;
      s.held += dt;
      s.still += dt;
      if (s.phase === 'ready' || s.phase === 'step') s.raised = Math.max(0, s.raised - dt);
    }

    const mine = this.shoots('you', gap);
    if (mine && you.phase === 'ready' && !this.done) {
      if (this.want && set.shooting!.empty('you')) this.want = null;
      else if (this.want && set.shooting!.loaded('you')) {
        you.stroke = this.want;
        this.want = null;
        this.aim(you, mine.draw);
      } else if (!set.shooting!.loaded('you') && !set.shooting!.empty('you') && (this.want || you.pace < 0.2)) {
        // Whoever stands still gets on with it by themselves.
        this.want = null;
        this.load('you', mine);
      }
    }
    if (!mine && this.want && you.phase === 'ready' && !this.done && !this.apart) {
      you.stroke = this.want;
      this.want = null;
      this.go(you, 'windup', YOURS.windup * (set.pace?.you ?? 1));
    }
    // The shield comes down to swing, and goes back up by itself.
    if (you.phase !== 'step') this.raise(you, you.phase === 'ready' || (you.phase === 'recover' && you.t > you.lasts * 0.5) ? this.hold : 'none');
    if (you.phase === 'aim' && you.t >= you.lasts && (!this.holding || you.t > you.lasts + HOLDS)) this.letFly('you', gap);
    this.advance('you', YOURS, gap);

    this.fly(dt, gap);
    if (!set.straw) {
      this.theyDrop -= dt;
      if (this.theyDrop <= 0 && them.guard !== 'none') this.raise(them, 'none');
      const { breath } = set;
      const winded = breath().them < 22;
      if (them.phase === 'ready' && !this.done && !this.apart) {
        this.wait -= dt * (winded ? 0.4 : 1);
        const trick = this.wait <= 0 && !this.riposte && gap < 6 ? set.theirTrick?.(this.roll()) : null;
        if (trick) {
          this.begin(them, trick);
          this.wait = this.pause();
        } else if (this.theyShoot(gap)) {
          // Busy with that.
        } else if (this.wait <= 0 && gap < this.theirRange - 0.04) {
          them.stroke = theirStroke(set.skill, set.likes, you.guard, this.roll());
          this.raise(them, 'none');
          this.go(them, 'windup', theirs(set.skill).windup * (this.riposte ? 0.62 : 1) * (set.pace?.them ?? 1));
          this.riposte = false;
        }
      }
      if (them.phase === 'aim' && them.t >= them.lasts + this.theyHold) {
        // Not at a tree.
        if (set.shooting!.cover('you') < 0.8 || them.t > them.lasts + HOLDS) this.letFly('them', gap);
      }
      this.advance('them', theirs(set.skill), gap);
    }
    for (const s of [you, them]) {
      const to = s.guard === 'none' ? 0 : 1;
      s.up += Math.max(-dt / RAISE, Math.min(dt / RAISE, to - s.up));
    }

    const blown = (side: BoutSide) => {
      const go = Math.min(this.shoved[side], dt * 5);
      this.shoved[side] -= go;
      return dt ? go / dt : 0;
    };
    return {
      you: (you.phase === 'step' ? ((HOP_M * (0.45 + 0.55 * set.legs)) / HOP) * (1.5 - you.t / HOP) : 0) + blown('you'),
      them: set.straw ? 0 : (this.done ? 0 : this.footwork(gap)) + blown('them'),
    };
  }

  private raise(s: Swordsman, guard: Guard): void {
    if (s.guard === guard) return;
    s.guard = guard;
    s.held = 0;
    if (guard !== 'none') s.up = Math.min(s.up, 0.4);
  }

  private go(s: Swordsman, phase: FightPhase, lasts: number): void {
    Object.assign(s, { phase, t: 0, lasts });
  }

  private advance(side: BoutSide, times: typeof YOURS, gap: number): void {
    const s = this[side];
    if (s.phase === 'ready' || s.phase === 'aim' || s.phase === 'down' || s.phase === 'fall' || s.t < s.lasts) return;
    if (s.phase === 'windup') {
      this.go(s, 'swing', times.swing);
      if (side === 'you' && !this.set.straw && (this.them.phase === 'ready' || this.them.phase === 'recover')) {
        const g = theirGuard(this.set.skill, s.stroke, [this.roll(), this.roll()]);
        this.raise(this.them, g.guard === 'step' ? 'none' : g.guard);
        this.answer = g;
        this.theyDrop = 0.55;
      } else this.answer = null;
    } else if (s.phase === 'swing') {
      this.go(s, 'recover', times.recover);
      if (gap <= (side === 'you' ? this.range : this.theirRange) && !this.done) this.land(side);
      if (side === 'them') this.wait = this.pause();
    } else if (s.phase === 'load') {
      this.go(s, 'ready', 0);
      this.set.shooting?.ready(side);
    } else if (s.phase === 'loose') {
      // A bow has its next arrow fetched and nocked; a crossbow is spanned when there is time for it.
      const l = this.set.shooting?.with[side];
      const next = l && !l.spans && !l.between;
      this.go(s, next ? 'load' : 'ready', next ? l.load : 0);
    } else if (s.phase === 'cast') {
      const { trick } = s;
      s.trick = null;
      this.go(s, 'recover', 0.22);
      if (!trick || this.done) return;
      const res = this.set.trick?.(side, trick, this.sinceLast);
      const to = side === 'you' ? 'them' : 'you';
      if (res?.push) {
        this.shoved[to] = res.push;
        this.go(this[to], 'reel', REEL);
      }
      if (res?.over) this.fall(to, res.over === 'yields');
    } else {
      this.go(s, 'ready', 0);
      if (s.guard === 'step') s.guard = 'none';
    }
  }

  /** Whatever someone who shoots does next. True when they are at it. */
  private theyShoot(gap: number): boolean {
    const { set, them } = this;
    const sh = set.shooting;
    // Out of breath: no arm for it.
    if (!sh?.with.them || (set.breath().them < 24 && gap >= CORNERED)) return false;
    if (gap < CORNERED || sh.empty('them')) {
      sh.sidearm();
      this.go(them, 'recover', 0.55);
      this.wait = this.pause() * 0.6;
      return true;
    }
    const { between } = sh.with.them;
    if (!sh.loaded('them')) this.load('them', sh.with.them);
    else if (this.wait <= 0) {
      them.stroke = theirAim(set.skill, this.roll());
      this.raise(them, 'none');
      // The less they know, the longer they take over it.
      this.aim(them, sh.with.them.draw * (1.5 - set.skill * 0.005));
      this.theyHold = 0.15 + this.roll() * (between ? 0.4 : 0.7);
      // With more in it, the next one isn't long in coming.
      this.wait = between ? between + this.roll() * (1.1 - set.skill * 0.005) : this.pause();
    } else return false;
    return true;
  }

  private letFly(by: BoutSide, gap: number): void {
    const s = this[by];
    const mine = this.set.shooting?.with[by];
    const shot = this.set.shooting?.loose(by, s.stroke, this.sinceLast, s.still);
    this.sinceLast = 0;
    if (mine?.between) s.raised = STAYS_UP;
    this.go(s, 'loose', mine?.between ?? LET_GO);
    if (!shot) return;
    s.still = 0;
    const answer = by === 'you' && flightTime(gap, mine!) > SEEN ? this.theirAnswer(s.stroke) : null;
    this.flying.push({ shot, left: flightTime(gap, mine!), answer });
  }
  /** They see it leave: up with the shield, or out of the way. */
  private theirAnswer(aim: Stroke): { guard: Guard; timing: number } | null {
    const { them } = this;
    if (this.set.straw || !FREE.includes(them.phase) || them.phase === 'aim') return null;
    const answer = theirCover(this.set.skill, this.theyHaveShield, aim, [this.roll(), this.roll()]);
    this.raise(them, answer.guard === 'step' ? 'none' : answer.guard);
    this.theyDrop = 0.9;
    if (answer.guard === 'step') this.go(them, 'step', HOP);
    return answer;
  }
  /** Whether they have a shield to get behind. */
  theyHaveShield = false;

  private fly(dt: number, gap: number): void {
    for (const f of this.flying) f.left -= dt;
    const there = this.flying.filter((f) => f.left <= 0);
    if (!there.length) return;
    this.flying = this.flying.filter((f) => f.left > 0);
    for (const { shot, answer } of there) {
      if (this.done) return;
      const to = shot.by === 'you' ? 'them' : 'you';
      const other = this[to];
      const free = ['ready', 'recover', 'step', 'load', 'loose'].includes(other.phase);
      const met = to === 'them' ? (answer ?? { guard: 'none' as const, timing: 0 }) : { guard: free ? other.guard : ('none' as const), timing: guardTiming(other.guard, other.held) }; // prettier-ignore
      const blow = this.set.shooting?.arrive(shot, met.guard, met.timing, gap);
      if (!blow) continue;
      if (blow.touch && !(to === 'them' && this.set.straw)) {
        // Hit, and whatever they were doing is spoiled.
        this.go(other, 'reel', FLINCH);
        other.trick = null;
        if (to === 'them') this.wait = this.pause() * 0.6;
      }
      this.settled(blow);
    }
  }
  private settled(blow: Blow): void {
    // Won, or pulled apart by whoever was standing nearest.
    if (blow.winner || blow.ending) this.done = true;
    if (blow.winner && this.set.real) this.fall(blow.winner === 'you' ? 'them' : 'you', blow.ending === 'yields');
  }

  private answer: { guard: Guard; timing: number } | null = null;

  private land(by: BoutSide): void {
    const attacker = this[by];
    const other = this[by === 'you' ? 'them' : 'you'];
    const met =
      by === 'you'
        ? (this.answer ?? { guard: 'none' as const, timing: 0 })
        : {
            guard: other.phase === 'ready' || other.phase === 'recover' || other.phase === 'step' ? other.guard : 'none',
            timing: guardTiming(other.guard, other.held),
          };
    const blow = this.set.land(by, attacker.stroke, met.guard, met.timing, this.sinceLast);
    this.sinceLast = 0;
    if (!blow) return;
    if (blow.opened) this.go(attacker, 'reel', REEL);
    else if (blow.touch && !(by === 'you' && this.set.straw)) {
      // Hit first, and what they were about to do never comes. Then both step apart and begin again.
      this.go(other, 'reel', FLINCH);
      if (other.trick) other.trick = null;
      this.apart = this.set.real ? APART * 0.45 : APART;
      this.want = null;
      this.riposte = false;
      this.wait = this.pause() * 0.45;
    } else if (by === 'you' && blow.outcome === 'blocked' && this.roll() < 0.2 + this.set.skill * 0.008) {
      this.riposte = true;
      this.wait = 0.05;
    }
    this.settled(blow);
  }

  private pause(): number {
    return 1.15 - this.set.skill * 0.0045 + this.roll() * 0.8;
  }

  /** They keep just out of reach, and come in to strike. */
  private footwork(gap: number): number {
    const { them } = this;
    if (them.phase === 'reel') return 0.5;
    const range = this.theirRange;
    const sh = this.set.shooting;
    if (sh?.with.them) {
      // Someone who shoots wants room, and not too much of it.
      if (them.phase === 'aim' || them.phase === 'loose' || them.phase === 'load') return gap < 4 && them.phase !== 'aim' ? BACK_OFF * 0.6 : 0;
      return gap < 8 ? BACK_OFF : gap > 20 ? -1.6 : 0;
    }
    // Under fire, or with a field between you, they run at you, slower behind a shield.
    if (sh && gap > range + 0.6) return -(them.guard === 'none' ? CHARGE : 2.3);
    if (this.apart) return gap < range + 0.3 ? 0.9 : 0;
    if (them.phase === 'cast') return gap < range + 1 ? 0.7 : 0;
    if (them.phase === 'windup' || them.phase === 'swing') return gap > range - 0.25 ? -0.9 : 0;
    const want = this.set.breath().them < 22 ? range + 0.8 : this.wait < 0.6 ? range - 0.2 : range + 0.22;
    const off = want - gap;
    return Math.abs(off) < 0.06 ? 0 : Math.max(-1.3, Math.min(1.1, off * 3));
  }

  /** How one of them stands right now. */
  stance(side: BoutSide, weapon: Stance['weapon'], hold: Hold = 'shield', shield = true): Stance {
    const s = this[side];
    return {
      phase: s.phase,
      k: s.lasts ? Math.min(1, s.t / s.lasts) : 0,
      stroke: s.stroke,
      guard: s.guard,
      up: s.up,
      stride: s.stride,
      pace: s.pace,
      weapon,
      loaded: this.set.shooting?.with[side] ? this.set.shooting.loaded(side) : undefined,
      raised: Math.min(1, s.raised / LOWERS),
      heat: this.set.shooting?.heat?.(side),
      shield: shield && s.phase !== 'down' && s.phase !== 'fall',
      hold,
    };
  }
}
