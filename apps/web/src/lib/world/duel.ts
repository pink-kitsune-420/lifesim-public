import { fallsForward } from './fallen-pose';
import type { Hold, Stance } from './fight-body';
import { FALL, type SwordPlay } from './sword-play';

type Spot = { x: number; z: number };
type Move = (from: Spot, to: Spot) => Spot;

/** Two bodies are never closer than this. */
const TOUCHING = 0.82;
const APPROACH = 1.7;

export interface DuelSetup {
  /** Who it is with; the straw man has nobody behind it. */
  foe: string;
  at: Spot & { yawRad: number };
  straw: boolean;
  play: SwordPlay;
  weapons: { you: Stance['weapon']; them: Stance['weapon'] };
  holds?: { you: Hold; them: Hold };
  shields?: { you: boolean; them: boolean };
}

/** A bout on the ground: where the other one stands, and how the two move round each other. */
export class Duel {
  readonly foe: DuelSetup['at'];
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
    const gap = this.gap(me) || 0.001;
    const away = { x: (me.x - foe.x) / gap, z: (me.z - foe.z) / gap };
    if (!set.straw) foe.yawRad = Math.atan2(away.x, away.z);
    this.pushed = { x: 0, z: 0 };
    if (!this.on) {
      if (gap < (set.straw ? set.play.range : APPROACH + 0.3)) this.on = true;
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
