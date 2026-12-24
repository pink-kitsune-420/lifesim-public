import type { FightingStyle, Guard, SkeletonPose, Stroke } from '@lifesim/bundled';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { posed } from './acting';
import { jointsFromPose } from './pose-joints';

export type V3 = { x: number; y: number; z: number };

/** `cast`: busy with a spell or the like. `down`: knees gone, and not getting up. */
export type FightPhase = 'ready' | 'windup' | 'swing' | 'recover' | 'reel' | 'step' | 'cast' | 'down';
export type Hold = FightingStyle['hold'];

/** How someone with a sword and shield is standing at this moment. */
export interface Stance {
  phase: FightPhase;
  /** 0 to 1 through the phase. */
  k: number;
  stroke: Stroke;
  guard: Guard;
  /** 0 to 1: how far the shield has come round to its guard. */
  up: number;
  /** Metres walked so far, for the feet. */
  stride: number;
  /** 0 standing still, 1 on the move. */
  pace: number;
  weapon: { look: 'wood' | 'steel' | 'none'; reach: number };
  shield: boolean;
  /** What is held, and how; a sword and shield if left out. */
  hold?: Hold;
}

/** In the body's own terms: +Z ahead, +X toward its own left, the origin between its feet. */
export interface FightBody {
  pose: SkeletonPose;
  joints: JointWorldMap;
  /** The sword hand and the way the blade points; the shield hand and the way the shield faces. */
  grip: V3;
  blade: V3;
  strap: V3;
  face: V3;
}

const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const mix = (a: V3, b: V3, k: number): V3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const plus = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const unit = (a: V3): V3 => {
  const n = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / n, y: a.y / n, z: a.z / n };
};
const ease = (k: number) => k * k * (3 - 2 * k);

/** A hand, measured from the base of the neck, and where the blade in it points; how far the body leans; how low it sits. */
type Key = readonly [hand: V3, blade: V3, lean: number, sink: number];
const READY: Key = [v(-0.26, -0.36, 0.3), v(0.12, 0.72, 0.68), 0.05, 0.05];
/** Drawn back, halfway round, home, and carried through. */
const STROKE: Record<Stroke, readonly [back: Key, round: Key, home: Key, through: Key]> = {
  high: [
    [v(-0.24, 0.3, -0.02), v(0.1, 0.35, -0.93), -0.04, 0.02],
    [v(-0.16, 0.24, 0.24), v(0.05, 0.97, 0.2), 0.08, 0.04],
    [v(-0.06, -0.02, 0.46), v(0.1, -0.02, 0.99), 0.17, 0.07],
    [v(0.08, -0.4, 0.32), v(0.35, -0.7, 0.6), 0.16, 0.08],
  ],
  side: [
    [v(-0.5, -0.02, -0.05), v(-0.55, 0.35, -0.75), -0.02, 0.04],
    [v(-0.4, -0.05, 0.24), v(-0.95, 0.1, 0.3), 0.06, 0.05],
    [v(-0.1, -0.1, 0.46), v(0.12, 0.02, 0.99), 0.14, 0.07],
    [v(0.24, -0.16, 0.28), v(0.95, -0.05, 0.3), 0.12, 0.07],
  ],
  low: [
    [v(-0.46, -0.28, -0.1), v(-0.5, 0.1, -0.85), 0.04, 0.1],
    [v(-0.36, -0.34, 0.18), v(-0.82, -0.32, 0.45), 0.12, 0.15],
    [v(-0.1, -0.34, 0.36), v(0.1, -0.46, 0.88), 0.2, 0.18],
    [v(0.18, -0.34, 0.26), v(0.88, -0.36, 0.3), 0.16, 0.15],
  ],
  thrust: [
    [v(-0.28, -0.26, -0.06), v(0.08, 0.06, 1), -0.03, 0.05],
    [v(-0.2, -0.2, 0.2), v(0.05, 0.04, 1), 0.08, 0.07],
    [v(-0.06, -0.06, 0.5), v(0.02, 0.01, 1), 0.2, 0.1],
    [v(-0.1, -0.14, 0.42), v(0.04, 0.1, 1), 0.14, 0.08],
  ],
};
/** Bare hands: the same strokes without a blade. A jab is the left hand's work, and a low kick the leg's. */
const GUARDED = v(-0.13, -0.1, 0.27);
const PUNCH: Record<Stroke, readonly [back: Key, round: Key, home: Key, through: Key]> = {
  high: [
    [v(-0.2, -0.12, 0.08), v(0, 0, 1), -0.03, 0.04],
    [v(-0.12, -0.04, 0.3), v(0, 0, 1), 0.08, 0.05],
    [v(0.02, 0.05, 0.52), v(0, 0, 1), 0.16, 0.06],
    [v(-0.06, -0.04, 0.36), v(0, 0, 1), 0.1, 0.05],
  ],
  side: [
    [v(-0.4, -0.12, 0.04), v(0, 0, 1), -0.02, 0.05],
    [v(-0.38, -0.02, 0.26), v(0, 0, 1), 0.06, 0.06],
    [v(0.02, 0, 0.42), v(0, 0, 1), 0.12, 0.07],
    [v(0.14, -0.06, 0.28), v(0, 0, 1), 0.08, 0.05],
  ],
  low: [
    [v(-0.22, -0.16, 0.16), v(0, 0, 1), -0.04, 0.03],
    [v(-0.26, -0.2, 0.1), v(0, 0, 1), -0.1, 0.02],
    [v(-0.3, -0.22, 0.04), v(0, 0, 1), -0.16, 0.02],
    [v(-0.24, -0.16, 0.14), v(0, 0, 1), -0.06, 0.03],
  ],
  thrust: [
    [GUARDED, v(0, 0, 1), 0, 0.05],
    [GUARDED, v(0, 0, 1), 0.05, 0.05],
    [GUARDED, v(0, 0, 1), 0.1, 0.06],
    [GUARDED, v(0, 0, 1), 0.05, 0.05],
  ],
};
const FISTS_UP: Key = [GUARDED, v(0, 0, 1), 0.04, 0.05];
/** Where the blade goes when a longsword or a staff is held across to stop something. */
const PARRY: Partial<Record<Guard, Key>> = {
  'shield-high': [v(-0.2, 0.16, 0.34), v(0.92, 0.3, 0.2), -0.02, 0.05],
  'shield-low': [v(-0.12, -0.42, 0.36), v(0.85, -0.45, 0.25), 0.05, 0.1],
};
const THROWN: Key = [v(-0.42, -0.26, 0.1), v(-0.65, 0.35, 0.65), -0.14, 0.03];

type Held = readonly [hand: V3, face: V3];
const SHIELD: Record<Guard, Held> = {
  none: [v(0.25, -0.26, 0.28), v(0.3, 0.05, 0.95)],
  step: [v(0.22, -0.2, 0.32), v(0.15, 0.05, 1)],
  'shield-high': [v(0.1, 0, 0.4), v(0, 0.12, 1)],
  'shield-low': [v(0.12, -0.46, 0.28), v(0, -0.12, 1)],
};
const SHIELD_THROWN: Held = [v(0.46, -0.22, 0.12), v(0.8, 0, 0.6)];

const between = (a: Key, b: Key, k: number): Key => [mix(a[0], b[0], k), mix(a[1], b[1], k), a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];

function swordAt(s: Stance): Key {
  const k = Math.max(0, Math.min(1, s.k));
  const bare = s.hold === 'fists';
  const [back, round, home, through] = (bare ? PUNCH : STROKE)[s.stroke];
  const parry = s.hold && s.hold !== 'shield' && !bare ? PARRY[s.guard] : undefined;
  const REST = bare ? FISTS_UP : READY;
  const READY_NOW = parry ? between(REST, parry, s.up) : REST;
  switch (s.phase) {
    case 'windup':
      return between(READY_NOW, back, ease(Math.min(1, k * 1.25)));
    case 'swing':
      return k < 0.5 ? between(back, round, k * 2) : between(round, home, k * 2 - 1);
    case 'recover':
      return k < 0.35 ? between(home, through, ease(k / 0.35)) : between(through, READY_NOW, ease((k - 0.35) / 0.65));
    case 'reel':
      return k < 0.25 ? between(READY_NOW, THROWN, ease(k * 4)) : between(THROWN, READY_NOW, ease((k - 0.25) / 0.75));
    case 'step':
      return [READY_NOW[0], READY_NOW[1], -0.1 * Math.sin(k * Math.PI), READY_NOW[3]];
    case 'cast':
      // The weapon drops back out of the way while the other hand does the work.
      return between(READY_NOW, [v(-0.34, -0.4, 0.02), v(-0.3, 0.2, 0.93), -0.05, 0.04], ease(Math.min(1, k * 3)));
    case 'down':
      return between(READY_NOW, [v(-0.3, -0.5, 0.12), v(-0.5, -0.7, 0.5), 0.3, 0.52], ease(Math.min(1, k)));
    default:
      return READY_NOW;
  }
}

/** The bend between two bones: from `a` toward `b`, the middle joint pushed toward `pole`. Out of reach, `b` comes closer. */
export function bend(a: V3, b: V3, upper: number, lower: number, pole: V3): { mid: V3; end: V3 } {
  const along = unit(plus(b, a, -1));
  const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const d = Math.max(Math.abs(upper - lower) + 0.01, Math.min(upper + lower - 0.004, far));
  const x = (d * d + upper * upper - lower * lower) / (2 * d);
  const dot = pole.x * along.x + pole.y * along.y + pole.z * along.z;
  const out = unit(plus(pole, along, -dot));
  return { mid: plus(plus(a, along, x), out, Math.sqrt(Math.max(0, upper * upper - x * x))), end: plus(a, along, d) };
}

/** Metres to a drawn pose seen from the side, looking to the right. */
const page = (y: number, z: number) => ({ x: 0.49 + z / 1.9, y: 0.95 - y / 1.9 });
const HIP = 0.88;

/** The whole body for a stance: what the 3D rig poses to, what the 2D one is drawn from, and where sword and shield go. */
export function fightBody(s: Stance): FightBody {
  const [hand, blade, lean, sink] = swordAt(s);
  const low = s.guard === 'shield-low' ? 0.09 * s.up : 0;
  const hip = v(0, HIP - sink - low, 0);
  const tilt = lean + (s.guard === 'shield-low' ? 0.05 * s.up : 0);
  // Left foot forward. Moving, they shuffle: the feet never cross.
  const t = s.stride * 9;
  const lunge = Math.max(0, lean) * 0.7;
  const gone = s.phase === 'down' ? ease(Math.min(1, s.k)) : 0;
  // A low kick: the back foot comes round and through.
  const kick =
    s.hold === 'fists' && s.stroke === 'low' ? { windup: 0, swing: s.k, recover: 1 - ease(Math.min(1, s.k * 1.6)) }[s.phase as 'swing'] || 0 : 0;
  const foot = (z: number, phase: number) => ({
    y: 0.07 + Math.max(0, Math.cos(t + phase)) * 0.06 * s.pace,
    z: z + Math.sin(t + phase) * 0.1 * s.pace,
  });
  const [front, rear] = [foot(0.2 + lunge, 0), foot(-0.24, Math.PI)];
  rear.z += kick * 0.86;
  rear.y += Math.sin(Math.min(1, kick) * Math.PI * 0.62) * 0.36;
  // Down on the knees, the feet are left behind.
  front.z += (-0.34 - front.z) * gone;
  rear.z += (-0.42 - rear.z) * gone;
  const leg = (f: { y: number; z: number }) => bend(hip, v(0, f.y, f.z), 0.43, 0.42, v(0, 0, 1));
  const [l, r] = [leg(front), leg(rear)];
  const neckY = hip.y + Math.sqrt(0.48 * 0.48 - tilt * tilt);
  const chest = page(neckY - 0.04, tilt);
  const flat = (a: V3) => page(a.y, a.z);

  const neckFlat = v(0, neckY, tilt);
  const roughHand = plus(neckFlat, hand);
  const guard = SHIELD[s.guard];
  const raised: Held = s.phase === 'reel' ? SHIELD_THROWN : guard;
  const amount = s.phase === 'reel' ? Math.sin(Math.min(1, s.k * 1.4) * Math.PI) : s.up;
  const strap = offHand(s, mix(SHIELD.none[0], raised[0], amount), hand, blade, gone);
  const roughStrap = plus(neckFlat, strap);
  const elbow = (z: number, y: number) => page((neckY - 0.04 + y) / 2 - 0.09, (tilt + z) / 2);
  const pose = posed('sit-cafe-idle', {
    nose: page(neckY + 0.16, tilt + 0.09),
    neck: page(neckY, tilt),
    rShoulder: chest,
    lShoulder: chest,
    rElbow: elbow(roughHand.z, roughHand.y),
    rWrist: page(roughHand.y, roughHand.z),
    lElbow: elbow(roughStrap.z, roughStrap.y),
    lWrist: page(roughStrap.y, roughStrap.z),
    lHip: flat(hip),
    rHip: flat(hip),
    lKnee: flat(l.mid),
    lAnkle: flat(l.end),
    rKnee: flat(r.mid),
    rAnkle: flat(r.end),
  });

  // The drawing only knows two dimensions, so the arms are set again where they really go.
  const joints = { ...jointsFromPose(pose) } as Record<string, V3>;
  const neck = joints.neck!;
  // The shoulders turn into the stroke.
  const turn = (hand.z - 0.2) * 0.9;
  const shoulder = (side: 1 | -1) => plus(neck, v(0.148 * side * Math.cos(turn), -0.036, -0.148 * side * Math.sin(turn)));
  const rs = shoulder(-1);
  const ls = shoulder(1);
  const right = bend(rs, plus(neck, hand), 0.275, 0.245, v(-0.7, -0.8, -0.3));
  const left = bend(ls, plus(neck, strap), 0.275, 0.245, v(0.7, -0.8, -0.1));
  Object.assign(joints, { rShoulder: rs, rElbow: right.mid, rWrist: right.end, lShoulder: ls, lElbow: left.mid, lWrist: left.end });
  return {
    pose,
    joints: joints as unknown as JointWorldMap,
    grip: right.end,
    blade: unit(blade),
    strap: left.end,
    face: unit(mix(SHIELD.none[1], raised[1], amount)),
  };
}

/** Where the left hand goes: behind a shield, on the hilt, along the staff, up by the chin, or busy with a spell. */
function offHand(s: Stance, shield: V3, hand: V3, blade: V3, gone: number): V3 {
  const k = Math.max(0, Math.min(1, s.k));
  let at = shield;
  if (s.phase === 'cast') return mix(shield, v(0.12, 0.1 + Math.sin(k * 9) * 0.03, 0.46), ease(Math.min(1, k * 3)));
  if (s.hold === 'two' && s.phase !== 'reel') at = plus(hand, unit(blade), -0.15);
  else if (s.hold === 'staff' && s.phase !== 'reel') at = plus(hand, unit(blade), 0.42);
  else if (s.hold === 'fists') {
    at = mix(
      v(0.12, -0.06, 0.34),
      s.guard === 'shield-low' ? v(0.14, -0.3, 0.28) : v(0.08, 0.04, 0.26),
      s.guard === 'none' || s.guard === 'step' ? 0 : s.up,
    );
    if (s.stroke === 'thrust') {
      const out = s.phase === 'windup' ? -0.12 * ease(k) : s.phase === 'swing' ? k : s.phase === 'recover' ? 1 - ease(k) : 0;
      at = mix(at, v(0.03, 0.04, 0.53), Math.max(-0.12, out));
    }
  }
  return gone ? mix(at, v(0.26, -0.5, 0.12), gone) : at;
}

/** From the body's own terms to the world's. */
export const outOf = (p: V3, at: { x: number; y: number; z: number; yawRad: number }): V3 => {
  const [sin, cos] = [Math.sin(at.yawRad), Math.cos(at.yawRad)];
  return { x: at.x + p.x * cos + p.z * sin, y: at.y + p.y, z: at.z + p.z * cos - p.x * sin };
};

const WOOD = { blade: '#c79a5e', guard: '#7a5230', grip: '#4a3424', pommel: '#7a5230' };
const STEEL = { blade: '#cfd6de', guard: '#8d7a4a', grip: '#3b2a22', pommel: '#8d7a4a' };
export const swordColors = (look: Stance['weapon']['look']) => (look === 'wood' ? WOOD : STEEL);
export const STAFF_COLOR = '#8a6238';
/** How far a staff goes on behind the leading hand. */
export const STAFF_BEHIND = 0.75;
export const SHIELD_R = 0.31;
export const SHIELD_COLORS = { rim: '#5b4632', face: '#8c2f35', band: '#d9b45c', boss: '#9aa3ad' };

/** From the wrist to the middle of the fist, along the forearm. */
export function fist(elbow: V3, wrist: V3, by = 0.07): V3 {
  const d = { x: wrist.x - elbow.x, y: wrist.y - elbow.y, z: wrist.z - elbow.z };
  const n = Math.hypot(d.x, d.y, d.z) || 1;
  return { x: wrist.x + (d.x / n) * by, y: wrist.y + (d.y / n) * by, z: wrist.z + (d.z / n) * by };
}
