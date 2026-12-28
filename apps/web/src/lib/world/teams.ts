import { animalShape, ANIMAL_SIZE, STILL, type AnimalPose, type AnimalShape, type Tube, type V3 } from './animal-body';
import { gaitOn, outOfBody, type AnimalSeen } from './animals-around';
import { onDeckToWorld, worldToDeck, type Spot } from './decks';
import { hashText } from './prop-parts';
import { teamOf, type RideSpec, type RideState } from './vehicles';

// Animals in harness. Whatever is pulled says what by, and everything else follows from where it is and how it moves:
// the team turns before the cart does, steps as far as it goes, and stands when it stands.

export interface Team {
  body: 'horse' | 'cow';
  /** Where the shafts or the pole are fixed: how far forward of the middle, and how high. */
  pin: { y: number; z: number };
  /** Where each animal walks, from there: across, and how far on its middle is. */
  at: readonly Spot[];
  /** Between two shafts, or on both sides of a pole. */
  by: 'shafts' | 'pole';
  /** The driver's hands, from the middle of what is pulled. */
  hands?: { x: number; y: number; z: number } | undefined;
  coat?: string;
}
/** Something being pulled, where it is now. */
export interface Pulled {
  id: string;
  x: number;
  z: number;
  yawRad: number;
  speed: number;
  team: Team;
  /** The game's own animal in the harness, where it is one of those. */
  as?: { id: string; name: string; coat: string };
  /** On the road with the rest of the traffic, which keeps clear of all of it. */
  road?: true;
}

const COATS = { horse: ['bay', 'chestnut', 'bay', 'grey', 'black', 'dun'], cow: ['red', 'cream', 'red'] } as const;
/** Which coat a team has. Both of a pair match. */
export const teamCoat = (body: Team['body'], id: string): string => COATS[body][hashText(id) % COATS[body].length]!;
/** From the middle of what is pulled to the front of the team. */
export const teamReach = (team: Team): number => team.pin.z + Math.max(...team.at.map((p) => p.z)) + ANIMAL_SIZE[team.body].d * 0.4;

/**
 * Spots along the middle of a vehicle from its tail to its nose, or to the front of the team that pulls it: together the
 * whole of what somebody drives. Of something very long only what is around the middle.
 */
export function alongRide(ride: {
  spec: Pick<RideSpec, 'd' | 'team' | 'deck'>;
  state: Pick<RideState, 'x' | 'z' | 'yawRad'>;
}): { x: number; z: number }[] {
  const { x, z, yawRad } = ride.state;
  const team = teamOf(ride.spec);
  const [back, ahead] = [-ride.spec.d / 2, Math.max(ride.spec.d / 2, team ? teamReach(team) : 0)].map((v) => Math.max(-9, Math.min(9, v))) as [
    number,
    number,
  ];
  const n = Math.max(1, Math.ceil((ahead - back) / 1.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const at = back + ((ahead - back) * i) / n;
    return { x: x + Math.sin(yawRad) * at, z: z + Math.cos(yawRad) * at };
  });
}

/** The furthest a team swings round ahead of what it pulls. */
const SWING = 0.55;
const LEATHER = '#3a2a22';
const BRASS = '#b08a45';
const POLE = '#5a3d28';

/** A shape in its harness, joined up to what it pulls. `lead` is how far it has turned ahead of that. */
export function harness(shape: AnimalShape, team: Team, nth: number, lead: number): AnimalShape {
  const me = team.at[nth]!;
  const tubes: Tube[] = [];
  const line = (r: number, c: string, ...pts: V3[]) => tubes.push({ pts: pts.map(([x, y, z]) => [x, y, z, r] as const), c, soft: r < 0.03 });
  const [px, py, pz] = [-me.x, team.pin.y, -me.z];
  const both = (each: (s: 1 | -1) => void) => ([1, -1] as const).forEach(each);
  if (team.body === 'horse') {
    both((s) => {
      // A collar round the foot of the neck, in halves, with the bright hames on it.
      const round = (turn: number, wide: number, tall: number, on = 0): V3 => {
        const [side, up] = [Math.sin(turn) * wide, Math.cos(turn) * tall];
        return [s * side, 1.42 + up * 0.63 + on * 0.78, 0.74 - up * 0.78 + on * 0.63];
      };
      line(0.05, LEATHER, ...[0, 0.8, 1.6, 2.4, Math.PI].map((t) => round(t, 0.25, 0.3)));
      line(0.016, BRASS, ...[0.25, 1, 1.8, 2.5].map((t) => round(t, 0.275, 0.32, 0.035)));
      // Round the belly, and round behind for holding back.
      line(0.022, LEATHER, [0, 1.525, 0.1], [s * 0.24, 1.43, 0.1], [s * 0.35, 1.16, 0.1], [s * 0.25, 0.9, 0.1], [0, 0.8, 0.1]);
      line(0.018, LEATHER, [s * 0.35, 1.12, 0.1], [s * 0.36, 1.08, -0.5], [s * 0.27, 1.04, -0.84], [0, 1.04, -0.97]);
    });
    if (team.by === 'shafts') both((s) => line(0.034, POLE, [s * 0.43, 1.12, 0.66], [s * 0.44, 1.05, 0], [px + s * 0.42, py, pz]));
    else {
      both((s) => line(0.012, LEATHER, [s * 0.3, 1.14, 0.62], [s * 0.36, 0.98, -0.4], [s * 0.3, py, pz + 0.12]));
      line(0.022, POLE, [-0.36, py, pz + 0.12], [0.36, py, pz + 0.12]);
      line(0.012, LEATHER, [px, 1.02, 0.84], [px * 0.4, 1.1, 0.9], [0, 1.2, 0.95]);
    }
  } else {
    // A yoke lies on the neck, held by a bow under it.
    both((s) => line(0.022, POLE, [s * 0.25, 1.4, 0.86], [s * 0.27, 1.08, 0.88], [s * 0.16, 0.8, 0.88], [0, 0.76, 0.88]));
    if (team.by === 'shafts') {
      line(0.06, POLE, [-0.56, 1.42, 0.86], [0, 1.4, 0.86], [0.56, 1.42, 0.86]);
      both((s) => line(0.036, POLE, [s * 0.52, 1.36, 0.92], [s * 0.54, 1.05, 0.1], [px + s * 0.46, py, pz]));
    } else line(0.06, POLE, [-0.36, 1.42, 0.86], [0, 1.4, 0.86], [0.36, 1.42, 0.86]);
  }
  if (team.by === 'pole' && nth === 0) {
    const tall = team.body === 'horse' ? 1.02 : 1.36;
    line(0.042, POLE, [px, py, pz], [px, lerp(py, tall, 0.55), pz * 0.4], [px, tall, 0.86]);
    if (team.body === 'cow') line(0.05, POLE, [px - Math.abs(px) + 0.3, 1.42, 0.86], [px + Math.abs(px) - 0.3, 1.42, 0.86]);
  }
  const { bridle } = shape;
  if (bridle && team.body === 'horse')
    both((s) => {
      const { ear, mouth, over } = bridle[s === 1 ? 0 : 1]!;
      line(0.012, LEATHER, ear, mouth);
      line(0.012, LEATHER, mouth, over);
      if (!team.hands) return;
      const { x, y, z } = team.hands;
      const to = worldToDeck({ x: 0, z: 0, yawRad: lead }, { x, z: z - team.pin.z });
      line(0.009, LEATHER, mouth, [s * 0.13, 1.7, 0.56], [to.x - me.x + s * 0.05, y, to.z - me.z]);
    });
  return { ...shape, tubes: [...shape.tubes, ...tubes] };
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (now: number, to: number, dt: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));
const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Beast {
  x: number;
  z: number;
  seed: number;
  pose: AnimalPose;
  /** As it was drawn last, until it moves. */
  shape?: AnimalShape;
}
interface Hitch {
  x: number;
  z: number;
  yaw: number;
  lead: number;
  team: Team;
  road: boolean;
  beasts: Beast[];
}

/** Every animal in harness around the player. */
export class Teams {
  private readonly hitched = new Map<string, Hitch>();
  private t = 0;

  private stand(p: Pulled, lead: number, nth: number): Spot {
    const pin = onDeckToWorld(p, { x: 0, z: p.team.pin.z });
    return onDeckToWorld({ ...pin, yawRad: p.yawRad + lead }, p.team.at[nth]!);
  }

  step(dt: number, pulled: readonly Pulled[]): boolean {
    if (dt <= 0) return this.hitched.size > 0;
    this.t += dt;
    const here = new Set<string>();
    for (const p of pulled) {
      here.add(p.id);
      let h = this.hitched.get(p.id);
      // New here, or put down somewhere else.
      if (!h || h.beasts.length !== p.team.at.length || Math.hypot(p.x - h.x, p.z - h.z) > 6) {
        h = {
          x: p.x,
          z: p.z,
          yaw: p.yawRad,
          lead: 0,
          team: p.team,
          road: !!p.road,
          beasts: p.team.at.map((_, i) => ({ ...this.stand(p, 0, i), seed: hashText(`${p.id}:${i}`), pose: { ...STILL, stride: (i * 0.37) % 1 } })),
        };
        this.hitched.set(p.id, h);
      }
      // On a bend they are already round it by as much as they are ahead.
      const bend = around(p.yawRad - h.yaw) / dt / Math.max(1, Math.abs(p.speed));
      h.lead = ease(h.lead, Math.max(-SWING, Math.min(SWING, bend * (p.team.pin.z + p.team.at[0]!.z))), dt, 4);
      Object.assign(h, { x: p.x, z: p.z, yaw: p.yawRad, team: p.team, road: !!p.road });
      const facing = p.yawRad + h.lead;
      for (const [i, b] of h.beasts.entries()) {
        const at = this.stand(p, h.lead, i);
        const [dx, dz] = [at.x - b.x, at.z - b.z];
        const on = dx * Math.sin(facing) + dz * Math.cos(facing);
        // Stepping round on the spot is walking too.
        const metres = Math.abs(on) > Math.hypot(dx, dz) * 0.4 ? on : Math.hypot(dx, dz);
        Object.assign(b, at, { shape: undefined });
        const { pose, seed } = b;
        gaitOn(pose, p.team.body, Math.abs(metres) / dt, metres, dt);
        const idle = pose.pace < 0.1 && Math.sin(this.t * 0.31 + seed) > 0.6 ? Math.sin(seed) * 0.45 : 0;
        pose.look = ease(pose.look, idle || h.lead * 0.5, dt, 3);
        pose.tail = Math.sin(this.t * 1.3 + seed) ** 3 * (pose.pace > 0.1 ? 0.4 : 1);
        pose.breath = Math.sin(this.t * 1.6 + seed);
      }
    }
    for (const id of this.hitched.keys()) if (!here.has(id)) this.hitched.delete(id);
    return this.hitched.size > 0;
  }

  /** All of them, standing where what they pull is this very moment. */
  list(pulled: readonly Pulled[], ground: (x: number, z: number) => number): AnimalSeen[] {
    return pulled.flatMap((p) => {
      const h = this.hitched.get(p.id);
      const lead = h?.lead ?? 0;
      return p.team.at.map((_, i): AnimalSeen => {
        const at = this.stand(p, lead, i);
        const beast = h?.beasts[i];
        const coat = p.as?.coat ?? p.team.coat ?? teamCoat(p.team.body, p.id);
        return {
          id: p.as?.id ?? `team:${p.id}:${i}`,
          name: p.as?.name ?? (p.team.body === 'horse' ? 'Horse' : 'Ox'),
          ...at,
          y: ground(at.x, at.z),
          yawRad: p.yawRad + lead,
          ...ANIMAL_SIZE[p.team.body],
          // Only worked out for those that are drawn, and once for every view of them.
          get shape() {
            const made = beast?.shape ?? harness(animalShape(p.team.body, coat, beast?.pose ?? STILL), p.team, i, lead);
            if (beast) beast.shape = made;
            return made;
          },
          ridden: !!p.as,
          pulls: p.id,
        };
      });
    });
  }

  /** Those that people walk round and drivers mind; what is in the traffic has its own room there. */
  bodies(): Spot[] {
    return [...this.hitched.values()].flatMap((h) => (h.road ? [] : h.beasts));
  }
  /** Keep a walker from standing inside one. */
  besides(x: number, z: number): Spot | null {
    for (const h of this.hitched.values())
      for (const b of h.beasts) {
        const off = outOfBody(h.team.body, b.x, b.z, h.yaw + h.lead, x, z);
        if (off) return { x: x + off.x, z: z + off.z };
      }
    return null;
  }
}
