import { physicsRulesOf, type Knock } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import type { Joints } from './fallen-pose';
import { freshGait, gaitBody, stepGait } from './gait-body';
import { gettingUp, liesHow, ownJoints, Ragdoll, unsteady, upAfter, type Flung, type OffBalance } from './ragdoll';
import type { ThingPhysics } from './thing-physics';
import type { WorldActorState } from './world-controller';

// People who lose their balance, go down and get up again. One who stumbles only leans for a moment; one who falls is a
// body of solid parts among the things that fall, until they lie still. Nothing is worked out while everybody stands.

/** What knocked somebody, and how hard: a change of speed in metres a second, and the way it pushed them. */
export interface Blow {
  way: { x: number; z: number };
  jolt: number;
  /** How fast they went that way themselves, when that isn't known from how they move now. */
  pace?: number;
  /** It caught their feet, so that it takes less to bring them down. */
  trips?: boolean;
  how: Knock['how'];
  by?: string;
  where?: Knock['where'];
}
/** What the game should hear about somebody, once. */
export interface Knocked extends Knock {
  who: string;
}
type Ground = (x: number, z: number, from: { x: number; z: number }) => { x: number; y: number; z: number };

/** Running into something takes this much to bring somebody down, and something that hits them less: they didn't see it coming. */
const FALLS_AT = { ran: 1.4, hit: 0.5 } as const;
const TRIPS = 0.75;
/** Less than this nobody feels. */
const FELT = 0.06;
/** They right themselves this eagerly, and sway this little past it. */
const RIGHTS = 46;
const STEADY = 7.5;
const LEANS_MOST = 0.62;
/** Flat on the ground for a moment before they get up, and never longer on their way down than this. */
const DAZED_S = 0.35;
/** Who wants to go on gets up this much faster, and doesn't wait to lie quite still. */
const HURRIES = 1.5;
const SLOW_ENOUGH = 0.9;
const DOWN_MOST_S = 4.5;
const KG = 70;

interface Tilt {
  x: number;
  z: number;
  vx: number;
  vz: number;
}
interface Down {
  doll: Ragdoll;
  t: number;
  still: number;
  last: Joints;
  /** Getting up: how they lay, in their own terms. */
  up: { t: number; lay: Joints; prone: boolean } | null;
  was: string | undefined;
}

export class Tumbles {
  private readonly tilts = new Map<string, Tilt>();
  private readonly downs = new Map<string, Down>();
  private heard: Knocked[] = [];
  constructor(
    private readonly game: Game,
    private readonly things: ThingPhysics,
  ) {}

  /** Goes up while anybody moves that way, so that views know when to draw again. */
  stirred = 0;
  get active(): boolean {
    return this.tilts.size > 0 || this.downs.size > 0;
  }
  isDown(id: string): boolean {
    return this.downs.has(id);
  }
  /** 0 steady, 1 as far off balance as anybody gets without falling. */
  unsteady(id: string): number {
    const t = this.tilts.get(id);
    return t ? Math.min(1, Math.hypot(t.x, t.z) / LEANS_MOST + Math.hypot(t.vx, t.vz) / 8) : 0;
  }
  take(): Knocked[] {
    const { heard } = this;
    if (heard.length) this.heard = [];
    return heard;
  }

  /** Somebody is knocked. Returns what it did to them. */
  knock(who: WorldActorState, b: Blow): 'falls' | 'stumbles' | null {
    const { body } = physicsRulesOf(this.game);
    if (body === 'none' || b.jolt < FELT || this.downs.has(who.id) || who.posture === 'lie') return null;
    const hard = b.jolt + (b.trips ? TRIPS : 0);
    const l = Math.hypot(b.way.x, b.way.z) || 1;
    const way = { x: b.way.x / l, z: b.way.z / l };
    const ahead = way.x * Math.sin(who.yawRad) + way.z * Math.cos(who.yawRad);
    const fell = body === 'falls' && hard >= FALLS_AT[b.how];
    this.heard.push({
      who: who.id,
      how: b.how,
      fell,
      jolt: b.jolt,
      where: b.where ?? (b.trips ? 'low' : 'middle'),
      ...(b.by ? { by: b.by } : {}),
      // Pushed ahead by something that hits them means it came from behind; running into it means it was in front.
      ...((b.how === 'hit' ? ahead > 0.3 : ahead < -0.3) ? { behind: true } : {}),
    });
    if (!fell) {
      this.sway(who.id, way, 1.6 + 3.2 * Math.min(1.2, hard));
      return 'stumbles';
    }
    // What they ran into has taken some of it.
    const pace = (b.pace ?? 0) * 0.68;
    const [vx, vz] = b.pace !== undefined ? [way.x * pace, way.z * pace] : [who.vx ?? 0, who.vz ?? 0];
    // Feet stop at what trips them and the rest goes on; what hits them takes them along.
    this.fall(who, (h) => {
      const up = Math.min(1.4, h / 1.1);
      const k = b.trips ? up : 0.35 + 0.65 * up;
      const push = (b.how === 'hit' ? Math.min(3.5, 0.8 + b.jolt * 1.3) : 0.9) * up;
      return { x: vx * k + way.x * push, y: 0, z: vz * k + way.z * push };
    });
    return 'falls';
  }
  /** Off balance that way, and no more. */
  sway(id: string, way: { x: number; z: number }, speed: number): void {
    const t = this.tilts.get(id) ?? { x: 0, z: 0, vx: 0, vz: 0 };
    Object.assign(t, { vx: t.vx + way.x * speed, vz: t.vz + way.z * speed });
    this.tilts.set(id, t);
  }
  /** Down they go, each part of them as fast as `flung` says. False where nobody falls like that. */
  fall(who: WorldActorState, flung: Flung): boolean {
    if (physicsRulesOf(this.game).body !== 'falls' || physicsRulesOf(this.game).still || this.downs.has(who.id)) return false;
    const tall = (who.physicalHeightM ?? 1.7) / 1.7;
    const doll = new Ragdoll(`body:${who.id}`, this.poseOf(who), who, { tall, kg: KG * tall ** 3, flung });
    this.things.drop(doll, who);
    this.tilts.delete(who.id);
    this.downs.set(who.id, { doll, t: 0, still: 0, last: doll.start, up: null, was: who.motion });
    return true;
  }
  /** About how they were drawn a moment ago. */
  private poseOf(who: WorldActorState): JointWorldMap {
    const gait = freshGait(who.id.length);
    if (who.speedMps) for (let i = 0; i < 20; i++) stepGait(gait, 0.03, (who.forwardSpeedMps ?? who.speedMps) * 0.03, 0, 0);
    const off = this.offOf(who);
    return off ? unsteady(gaitBody(gait), off) : gaitBody(gait);
  }
  private offOf(who: { id: string; yawRad: number }): OffBalance | null {
    const t = this.tilts.get(who.id);
    if (!t) return null;
    const [s, c] = [Math.sin(who.yawRad), Math.cos(who.yawRad)];
    return { ahead: t.x * s + t.z * c, aside: t.x * c - t.z * s };
  }

  /** On by `dt`, after the things have moved. */
  step(dt: number, eager: string | null = null): void {
    if (this.active) this.stirred++;
    for (const [id, t] of this.tilts) {
      t.vx += (-RIGHTS * t.x - STEADY * t.vx) * dt;
      t.vz += (-RIGHTS * t.z - STEADY * t.vz) * dt;
      t.x += t.vx * dt;
      t.z += t.vz * dt;
      const much = Math.hypot(t.x, t.z);
      if (much > LEANS_MOST) [t.x, t.z] = [(t.x * LEANS_MOST) / much, (t.z * LEANS_MOST) / much];
      if (much < 0.012 && Math.hypot(t.vx, t.vz) < 0.12) this.tilts.delete(id);
    }
    for (const [id, d] of this.downs) {
      const hurries = id === eager;
      if (d.up) {
        d.up.t += hurries ? dt * HURRIES : dt;
        continue;
      }
      d.t += dt;
      const now = this.things.bodyOf(d.doll);
      if (now) d.last = now.joints;
      d.still = !now || now.speed < (hurries ? SLOW_ENOUGH : 0.25) ? d.still + (hurries ? dt * 2 : dt) : 0;
    }
  }
  /** Put it on somebody: where they are by now, and how they are to be drawn. */
  show(who: WorldActorState, ground: Ground, dt: number): void {
    const d = this.downs.get(who.id);
    const off = this.offOf(who);
    who.sway = off ?? undefined;
    if (!d) return;
    const tall = d.doll.tall;
    if (!d.up) {
      const how = liesHow(d.last);
      const at = ground(how.x, how.z, who);
      // On top of a bed they still belong to the side they came from, and get up there.
      const onTop = Math.hypot(at.x - how.x, at.z - how.z) > 0.05 && Math.hypot(who.x - how.x, who.z - how.z) < 1.5;
      if (onTop) who.y = ground(who.x, who.z, who).y;
      else Object.assign(who, { x: at.x, y: at.y, z: at.z });
      if (d.still > DAZED_S || d.t > DOWN_MOST_S) {
        who.yawRad = how.yawRad;
        d.up = { t: 0, lay: ownJoints(d.last, who, tall), prone: how.prone };
        this.things.lift(d.doll);
      } else who.limp = ownJoints(d.last, who, tall) as unknown as JointWorldMap;
    } else {
      // Out from under whatever lies there by now.
      const free = ground(who.x, who.z, who);
      const k = Math.min(1, dt * 6);
      Object.assign(who, { x: who.x + (free.x - who.x) * k, y: free.y, z: who.z + (free.z - who.z) * k });
    }
    Object.assign(who, {
      posture: 'lie' as const,
      motion: 'fallen',
      locomotion: 'idle' as const,
      vx: 0,
      vz: 0,
      speedMps: 0,
      forwardSpeedMps: 0,
      strafeSpeedMps: 0,
      distanceDeltaM: 0,
      angularVelRadPerSec: 0,
    });
    if (!d.up) return;
    who.limp = gettingUp(d.up.lay, d.up.prone, d.up.t) as unknown as JointWorldMap;
    if (d.up.t < upAfter(d.up.prone)) return;
    this.downs.delete(who.id);
    Object.assign(who, { posture: 'stand' as const, motion: d.was === 'fallen' ? undefined : d.was, limp: undefined });
  }
  /** They are gone, or somewhere else: nothing of this is left. */
  forget(id: string): void {
    const d = this.downs.get(id);
    if (d) this.things.lift(d.doll);
    this.downs.delete(id);
    this.tilts.delete(id);
  }
  /** Everybody this is about. */
  get all(): string[] {
    return [...new Set([...this.tilts.keys(), ...this.downs.keys()])];
  }
}
