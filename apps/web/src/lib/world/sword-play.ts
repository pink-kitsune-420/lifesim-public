import { theirGuard, theirStroke, type Blow, type BoutSide, type Guard, type Stroke } from '@lifesim/bundled';
import type { FightPhase, Stance } from './fight-body';

// The live side of a bout: who is winding up, who has a shield where, and when a stroke gets there. It only keeps
// time; the game decides what a stroke does.

/** Seconds each part of a stroke takes. Theirs are easier to see coming the less they know. */
const YOURS = { windup: 0.24, swing: 0.13, recover: 0.32 };
const theirs = (skill: number) => ({ windup: 0.72 - skill * 0.0028, swing: 0.15, recover: 0.46 });
const REEL = 0.62;
const FLINCH = 0.38;
/** After a touch they step apart before going on. */
const APART = 0.95;
const HOP = 0.36;
const HOP_M = 1.05;
/** How long the shield takes to come round. */
const RAISE = 0.13;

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
}
const fresh = (): Swordsman => ({ phase: 'ready', t: 0, lasts: 0, stroke: 'side', guard: 'none', held: 0, up: 0, stride: 0, pace: 0 });

export interface PlaySetup {
  /** From the hand to the tip. */
  reach: number;
  skill: number;
  likes?: Stroke;
  /** Stands there and takes it. */
  straw: boolean;
  /** 0 to 1: a hurt leg makes for a short hop. */
  legs: number;
  breath(): { you: number; them: number };
  /** A stroke got there: ask the game what came of it. Null when they had no breath for it. */
  land(by: BoutSide, stroke: Stroke, guard: Guard, timing: number, rested: number): Blow | null;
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

  /** How close they have to be for a stroke to get there, centre to centre. */
  get range(): number {
    return this.set.reach + 0.62;
  }

  strike(stroke: Stroke): void {
    this.want = stroke;
    this.wantFor = 0.3;
  }

  /** Hold the shield somewhere, or let it down. */
  guard(guard: Guard): void {
    this.hold = guard;
  }

  /** A quick step back. */
  hop(): void {
    if (this.done || this.hopRest > 0 || (this.you.phase !== 'ready' && this.you.phase !== 'recover')) return;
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
    if (this.want && (this.wantFor -= dt) <= 0) this.want = null;
    for (const s of [you, them]) {
      s.t += dt;
      s.held += dt;
    }

    if (this.want && you.phase === 'ready' && !this.done && !this.apart) {
      you.stroke = this.want;
      this.want = null;
      this.go(you, 'windup', YOURS.windup);
    }
    // The shield comes down to swing, and goes back up by itself.
    if (you.phase !== 'step') this.raise(you, you.phase === 'ready' || (you.phase === 'recover' && you.t > you.lasts * 0.5) ? this.hold : 'none');
    this.advance('you', YOURS, gap);

    if (!set.straw) {
      this.theyDrop -= dt;
      if (this.theyDrop <= 0 && them.guard !== 'none') this.raise(them, 'none');
      const { breath } = set;
      const winded = breath().them < 22;
      if (them.phase === 'ready' && !this.done && !this.apart) {
        this.wait -= dt * (winded ? 0.4 : 1);
        if (this.wait <= 0 && gap < this.range - 0.04) {
          them.stroke = theirStroke(set.skill, set.likes, you.guard, this.roll());
          this.raise(them, 'none');
          this.go(them, 'windup', theirs(set.skill).windup * (this.riposte ? 0.62 : 1));
          this.riposte = false;
        }
      }
      this.advance('them', theirs(set.skill), gap);
    }
    for (const s of [you, them]) {
      const to = s.guard === 'none' ? 0 : 1;
      s.up += Math.max(-dt / RAISE, Math.min(dt / RAISE, to - s.up));
    }

    return {
      you: you.phase === 'step' ? ((HOP_M * (0.45 + 0.55 * set.legs)) / HOP) * (1.5 - you.t / HOP) : 0,
      them: set.straw || this.done ? 0 : this.footwork(gap),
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
    if (s.phase === 'ready' || s.t < s.lasts) return;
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
      if (gap <= this.range && !this.done) this.land(side);
      if (side === 'them') this.wait = this.pause();
    } else {
      this.go(s, 'ready', 0);
      if (s.guard === 'step') s.guard = 'none';
    }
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
      this.apart = APART;
      this.want = null;
      this.riposte = false;
      this.wait = this.pause() * 0.45;
    } else if (by === 'you' && blow.outcome === 'blocked' && this.roll() < 0.2 + this.set.skill * 0.008) {
      this.riposte = true;
      this.wait = 0.05;
    }
    if (blow.winner) this.done = true;
  }

  private pause(): number {
    return 1.15 - this.set.skill * 0.0045 + this.roll() * 0.8;
  }

  /** They keep just out of reach, and come in to strike. */
  private footwork(gap: number): number {
    const { them } = this;
    if (them.phase === 'reel') return 0.5;
    if (this.apart) return gap < this.range + 0.3 ? 0.9 : 0;
    if (them.phase === 'windup' || them.phase === 'swing') return gap > this.range - 0.25 ? -0.9 : 0;
    const want = this.set.breath().them < 22 ? this.range + 0.8 : this.wait < 0.6 ? this.range - 0.2 : this.range + 0.22;
    const off = want - gap;
    return Math.abs(off) < 0.06 ? 0 : Math.max(-1.3, Math.min(1.1, off * 3));
  }

  /** How one of them stands right now. */
  stance(side: BoutSide, weapon: Stance['weapon']): Stance {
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
      shield: true,
    };
  }
}
