import { fallsForward } from './fallen-pose';
import type { Hold, Stance } from './fight-body';
import { FALL, type SwordPlay } from './sword-play';

type Spot = { x: number; z: number };
type Move = (from: Spot, to: Spot) => Spot;

/** Two bodies are never closer than this. */
const TOUCHING = 0.82;
const APPROACH = 1.7;
/** Practising with something that shoots, they pace this far apart first, and give up on it after so many seconds. */
const PACED = 10.5;
const PACING = 7;

export interface DuelSetup {
  /** Who it is with; the straw man has nobody behind it. */
  foe: string;
  at: Spot & { yawRad: number };
  straw: boolean;
  play: SwordPlay;
  weapons: { you: Stance['weapon']; them: Stance['weapon'] };
  holds?: { you: Hold; them: Hold };
  shields?: { you: boolean; them: boolean };
  /** Where it is shot from, at a place that has a line to stand on. */
  stand?: Spot;
  /** How much stands in the way between two spots, 0 to 1. */
  between?(from: Spot, to: Spot): number;
}

/** A bout on the ground: where the other one stands, and how the two move round each other. */
export class Duel {
  readonly foe: DuelSetup['at'];
  /** Where you were last, and how fast each has been going lately, in metres a second. */
  private me: Spot = { x: 0, z: 0 };
  readonly going = { you: 0, them: 0 };
  private readonly home: DuelSetup['at'];
  /** Close enough to begin. */
  on = false;
  leaving = false;
  private leftFor = 0;
  private pushed: Spot = { x: 0, z: 0 };

  constructor(readonly set: DuelSetup) {
    this.foe = { ...set.at };
    this.home = { ...set.at };
  }

  gap(me: Spot): number {
    return Math.hypot(this.foe.x - me.x, this.foe.z - me.z);
  }

  /** 0 to 1: how hard they are to hit for moving. */
  moving(side: 'you' | 'them'): number {
    return Math.min(1, this.going[side] / 4.5);
  }
  private hidden = 0;
  private lookedAt = 0;
  /** 0 to 1: what stands between the two. The same from both sides. */
  cover(): number {
    return this.hidden;
  }
  /** Walking apart before the first shot. */
  pacing = false;
  private paced = 0;
  /** Something is shot: it can begin from where they are. */
  get far(): boolean {
    return !!this.set.play.set.shooting;
  }

  /**
   * Moves the other one, and says how the player is moved by the fight itself: a hop back, or being kept at arm's length.
   * `walked`: how far the player has just gone. True once it is all over and they are back where they were.
   */
  step(dt: number, me: Spot, walked: number, move: Move): boolean {
    const { foe, set } = this;
    if (this.leaving) {
      if (set.straw) return true;
      const [dx, dz] = [this.home.x - foe.x, this.home.z - foe.z];
      const d = Math.hypot(dx, dz);
      this.leftFor += dt;
      if (d < 0.1 || this.leftFor > 12) return true;
      // Their place may be a seat, which nobody can walk into.
      const near = d < 1.6 ? (_: Spot, to: Spot) => to : move;
      this.walkFoe(dt, dx / d, dz / d, Math.min(1.5, d / Math.max(dt, 0.001)), near);
      foe.yawRad = Math.atan2(dx, dz);
      return false;
    }
    const speed = (side: 'you' | 'them', m: number) => (this.going[side] += ((dt ? m / dt : 0) - this.going[side]) * Math.min(1, dt * 6));
    speed('you', Math.min(walked, dt * 6));
    const from = { ...foe };
    this.me = { x: me.x, z: me.z };
    if (this.far && set.between && (this.lookedAt -= dt) <= 0) {
      this.lookedAt = 0.12;
      this.hidden = set.between(this.me, foe);
    }
    const gap = this.gap(me) || 0.001;
    const away = { x: (me.x - foe.x) / gap, z: (me.z - foe.z) / gap };
    if (!set.straw) foe.yawRad = Math.atan2(away.x, away.z);
    this.pushed = { x: 0, z: 0 };
    if (!this.on) {
      if (this.far && set.stand) {
        this.paced += dt;
        this.on = Math.hypot(me.x - set.stand.x, me.z - set.stand.z) < 0.4 || this.paced > PACING * 2;
      } else if (this.far) {
        // In earnest it begins from wherever they are.
        this.pacing = !set.play.set.real && gap < PACED && this.paced < PACING;
        this.on = !this.pacing;
        if (this.on) return false;
        this.paced += dt;
        this.pushed = { x: away.x * 2.1 * dt, z: away.z * 2.1 * dt };
        set.play.you.stride += 2.1 * dt;
        set.play.you.pace = 1;
        if (!set.straw) this.walkFoe(dt, -away.x, -away.z, 2.1, move);
      } else if (gap < (set.straw ? set.play.range : APPROACH + 0.3)) this.on = true;
      else if (!set.straw) this.walkFoe(dt, away.x, away.z, 1.7, move);
      return false;
    }
    const { you, them } = set.play;
    const go = set.play.step(dt, gap);
    you.stride += walked;
    you.pace += ((walked > dt * 0.15 ? 1 : 0) - you.pace) * Math.min(1, dt * 9);
    const apart = go.you + (gap < TOUCHING ? (TOUCHING - gap) * 8 : 0);
    this.pushed = { x: away.x * apart * dt, z: away.z * apart * dt };
    if (!set.straw && go.them) this.walkFoe(dt, -away.x, -away.z, go.them, move);
    else them.pace += (0 - them.pace) * Math.min(1, dt * 9);
    speed('them', Math.hypot(foe.x - from.x, foe.z - from.z));
    return false;
  }

  /** How far the fight itself has moved the player this frame. */
  get shove(): Spot {
    return this.pushed;
  }

  private walkFoe(dt: number, dx: number, dz: number, speed: number, move: Move): void {
    const { them } = this.set.play;
    const to = move(this.foe, { x: this.foe.x + dx * speed * dt, z: this.foe.z + dz * speed * dt });
    const went = Math.hypot(to.x - this.foe.x, to.z - this.foe.z);
    Object.assign(this.foe, to);
    them.stride += went;
    them.pace += ((went > dt * 0.15 ? 1 : 0) - them.pace) * Math.min(1, dt * 9);
  }

  /** Down for good, and past the fall itself. */
  lying(side: 'you' | 'them'): boolean {
    const { play } = this.set;
    return play.lies === side && play[side].phase === 'fall' && play[side].t >= FALL;
  }

  stance(side: 'you' | 'them', who: string): Stance {
    const { weapons, holds, shields } = this.set;
    return { ...this.set.play.stance(side, weapons[side], holds?.[side], shields?.[side]), prone: fallsForward(who) };
  }
}
