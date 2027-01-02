import type { FightingStyle, Guard, SkeletonPose, Stroke } from '@lifesim/bundled';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { posed } from './acting';
import { fallenJoints, tween, type Joints } from './fallen-pose';
import { shooterPose, shootsWith, type ArrowLook, type Shooter } from './fight-shoot';

export type V3 = { x: number; y: number; z: number };

/** `aim`: drawing or taking aim, and holding it. `loose`: just let go. `load`: getting the next one ready. `cast`: busy with a spell or the like. `down`: on their knees, and not getting up. `fall`: out of it, and all the way down. */
export type FightPhase = 'ready' | 'windup' | 'swing' | 'recover' | 'reel' | 'step' | 'aim' | 'loose' | 'load' | 'cast' | 'down' | 'fall';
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
  weapon: {
    look: 'wood' | 'steel' | 'none';
    /** What is on the end, if it isn't a blade all the way. */
    head?: 'axe';
    reach: number;
    /** End to end, for something that shoots, whether its shot scatters, and what it shoots. */
    shoots?: { size: number; spreads?: number; heats?: number };
    arrow?: ArrowLook;
  };
  shield: boolean;
  /** What is held, and how; a sword and shield if left out. */
  hold?: Hold;
  /** With a bow or a crossbow: one is on the string. */
  loaded?: boolean;
  /** 0 to 1: a gun still up from the last shot. */
  raised?: number;
  /** 0 to 1: how hot it is, for something that runs hot. */
  heat?: number;
  /** Someone going down goes forward, onto their face. */
  prone?: boolean;
  /** 0 to 1: how much of the fight has gone out of their arms, and how far they sway to one side (-1 to 1). */
  slack?: number;
  sway?: number;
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
  /** How a bow or crossbow is held. */
  shooter?: Shooter;
  /** The way each foot points, heel to toes. */
  toes: { l?: V3; r?: V3 };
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
/** Reaching for whoever is there: both arms out, and the teeth after them. */
const REACHING: Key = [v(-0.13, -0.03, 0.47), v(0, 0, 1), 0.13, 0.07];
const HANGING: Key = [v(-0.2, -0.48, 0.1), v(0, 0, 1), 0.09, 0.05];
const CLUTCH: typeof PUNCH = {
  ...PUNCH,
  thrust: [
    [v(-0.16, 0, 0.36), v(0, 0, 1), 0.02, 0.05],
    [v(-0.15, 0, 0.46), v(0, 0, 1), 0.2, 0.08],
    [v(-0.17, -0.06, 0.4), v(0, 0, 1), 0.34, 0.1],
    [v(-0.15, -0.05, 0.44), v(0, 0, 1), 0.22, 0.08],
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
  const clutch = s.hold === 'clutch';
  const bare = clutch || s.hold === 'fists' || shootsWith(s.hold);
  const [back, round, home, through] = (clutch ? CLUTCH : bare ? PUNCH : STROKE)[s.stroke];
  const parry = s.hold && s.hold !== 'shield' && !bare ? PARRY[s.guard] : undefined;
  const REST = clutch ? between(REACHING, HANGING, s.slack ?? 0) : bare ? FISTS_UP : READY;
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
      return between(READY_NOW, [v(-0.17, -0.42, 0.22), v(-0.5, -0.7, 0.5), 0.24, 0.4], ease(Math.min(1, k)));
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
const page = (a: V3) => ({ x: 0.49 + a.z / 1.9, y: 0.95 - a.y / 1.9 });
const HIP = 0.88;
const THIGH = 0.43;
const SHIN = 0.42;
/** From the ankle to the ball of the foot. */
const BALL = { ahead: 0.12, below: 0.05 };

/** Turned to the left by `a`. */
const turned = (p: V3, a: number): V3 => ({ x: p.x * Math.cos(a) + p.z * Math.sin(a), y: p.y, z: p.z * Math.cos(a) - p.x * Math.sin(a) });
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/** Side on, the shield shoulder ahead. */
const BLADED = -0.34;
/** How far the chest turns either way from there, and how long a step goes with it. */
const DRIVE: Record<Stroke, { turn: number; step: number }> = {
  high: { turn: 0.5, step: 0.16 },
  side: { turn: 0.72, step: 0.14 },
  low: { turn: 0.55, step: 0.2 },
  thrust: { turn: 0.6, step: 0.3 },
};
const BARE: Record<Stroke, { turn: number; step: number }> = {
  high: { turn: 0.75, step: 0.12 },
  side: { turn: 0.85, step: 0.08 },
  low: { turn: 0.5, step: 0 },
  // A jab leads with the other shoulder.
  thrust: { turn: -0.3, step: 0.14 },
};

/** The neck, and a face looking along `look`. */
export function headAt(neck: V3, up: V3, look: V3): Partial<Joints> {
  const left = unit(cross(up, look));
  const f = cross(left, up);
  const head = plus(neck, up, 0.15);
  const at = (side: number, ahead: number, high: number) => plus(plus(plus(head, left, side), f, ahead), up, high);
  return {
    neck,
    head,
    nose: at(0, 0.095, -0.015),
    lEye: at(0.036, 0.08, 0.018),
    rEye: at(-0.036, 0.08, 0.018),
    lEar: at(0.075, 0, 0.004),
    rEar: at(-0.075, 0, 0.004),
  };
}

/** The whole body for a stance: what the 3D rig poses to, what the 2D one is drawn from, and where sword and shield go. */
export function fightBody(s: Stance): FightBody {
  if (s.phase === 'fall') return falling(s);
  const k = Math.max(0, Math.min(1, s.k));
  const shooter = shooterPose(s);
  const [hand, blade, lean, sink]: Key = shooter ? [shooter.right, shooter.dir, shooter.lean, shooter.sink] : swordAt(s);
  const clutch = s.hold === 'clutch';
  const bare = clutch || s.hold === 'fists' || shootsWith(s.hold);
  const bladed = clutch ? -0.08 : BLADED;
  const { turn, step } = (bare ? BARE : DRIVE)[s.stroke];
  const low = s.guard === 'shield-low' ? s.up : 0;
  const gone = s.phase === 'down' ? ease(k) : 0;
  const hurt = s.phase === 'reel' ? (k < 0.25 ? ease(k * 4) : 1 - ease((k - 0.25) / 0.75)) : 0;

  // Wound up, let go, and back: -1 with everything drawn back, 1 with all of it behind the blow.
  const drive = { windup: -ease(Math.min(1, k * 1.25)), swing: 2 * k - 1, recover: 1 - ease(k) }[s.phase as 'swing'] ?? 0;
  const chestTurn = shooter
    ? shooter.chest
    : bladed * (1 - gone) + drive * turn + hurt * 0.4 - (s.phase === 'cast' ? 0.25 * ease(Math.min(1, k * 3)) : 0);
  const hipTurn = shooter ? shooter.chest * 0.7 : bladed * (1 - gone) + drive * turn * 0.5 + hurt * 0.15;
  // The front foot steps in with the blow, and is drawn back after it.
  const [out, back] = [Math.min(1, k / 0.8), Math.max(0, (k - 0.35) / 0.65)];
  const stepped = { swing: step * ease(out), recover: step * (1 - ease(back)) }[s.phase as 'swing'] ?? 0;
  const hop = step > 0 ? ({ swing: Math.sin(out * Math.PI), recover: Math.sin(back * Math.PI) }[s.phase as 'swing'] ?? 0) * 0.045 : 0;
  const kick = bare && s.stroke === 'low' ? { windup: 0, swing: k, recover: 1 - ease(Math.min(1, k * 1.6)) }[s.phase as 'swing'] || 0 : 0;

  const tilt = lean + 0.05 * low;
  const weight = (stepped * 0.55 + (drive < 0 ? 0.05 * drive : 0.03 * drive)) * (1 - gone) - hurt * 0.1 - gone * 0.03;
  const hip = v(0.01 - 0.03 * hurt, HIP - 0.03 * (1 - gone) - sink - 0.09 * low - 0.05 * hurt, weight);
  const up = unit(v(-0.05 * drive * turn + 0.08 * hurt + 0.12 * (s.sway ?? 0), Math.sqrt(1 - Math.min(0.9, (tilt / 0.48) ** 2)), tilt / 0.48));
  const neck = plus(hip, up, 0.48);

  // Left foot forward. Moving, they shuffle: the feet never cross.
  const t = s.stride * 9;
  const foot = (x: number, z: number, phase: number): V3 =>
    v(x, 0.07 + Math.max(0, Math.cos(t + phase)) * 0.06 * s.pace, z + Math.sin(t + phase) * 0.1 * s.pace);
  let front = foot(0.12, 0.22 + stepped, 0);
  let rear = foot(-0.14, -0.27 - hurt * 0.12, Math.PI);
  front.y += hop + hurt * 0.03;
  // Up on the ball of the back foot, which turns with the hips.
  const heel = Math.max(0, drive) * (kick ? 0 : 0.6) + hurt * 0.25;
  rear.y += BALL.below * (Math.cos(heel) - 1) + BALL.ahead * Math.sin(heel) + Math.sin(Math.min(1, kick) * Math.PI * 0.62) * 0.36;
  rear.z += BALL.ahead * (1 - Math.cos(heel)) + BALL.below * Math.sin(heel);
  rear.z += kick * 0.88;
  // One knee, then the other. The feet are left behind.
  const [first, second] = [ease(Math.min(1, gone * 1.5)), ease(Math.max(0, gone * 1.7 - 0.7))];
  rear = mix(rear, v(-0.12, 0.09, -0.37), first);
  front = mix(front, v(0.12, 0.09, -0.35), second);
  front.y += Math.sin(second * Math.PI) * 0.06;
  const yaws = [0.02 + hipTurn * 0.3, -0.85 + 0.45 * Math.max(0, drive) + kick * 0.6] as const;
  const toe = (yaw: number, down: number, kneeling: number): V3 => {
    const flat = turned(v(0, -Math.sin(down), Math.cos(down)), yaw * (1 - kneeling));
    return unit(mix(flat, v(0, -0.75, -0.65), kneeling));
  };
  const socket = (side: 1 | -1) => plus(hip, turned(v(0.094 * side, 0, 0), hipTurn));
  const leg = (side: 1 | -1, f: V3, yaw: number) => bend(socket(side), f, THIGH, SHIN, turned(v(0.12 * side, 0, 1), yaw * 0.7 * (1 - gone)));
  const [l, r] = [leg(1, front, yaws[0]), leg(-1, rear, yaws[1])];

  const guard = SHIELD[s.guard];
  const raised: Held = s.phase === 'reel' ? SHIELD_THROWN : guard;
  const amount = s.phase === 'reel' ? Math.sin(Math.min(1, s.k * 1.4) * Math.PI) : s.up;
  const strap = shooter ? shooter.left : offHand(s, mix(SHIELD.none[0], raised[0], amount), hand, blade, gone);
  const shoulder = (side: 1 | -1) => plus(plus(neck, up, -0.036), turned(v(0.148 * side, 0, 0), chestTurn));
  const [ls, rs] = [shoulder(1), shoulder(-1)];
  // Elbows hang, until the hand goes up over the shoulder.
  const pole = (side: 1 | -1, to: V3) => mix(v(0.7 * side, -0.8, -0.25), v(0.9 * side, 0.1, 0.3), ease(Math.max(0, Math.min(1, to.y / 0.25))));
  const drawing = shooter?.elbow ?? 0;
  const right = bend(rs, plus(neck, hand), 0.275, 0.245, drawing ? mix(pole(-1, hand), v(-0.5, 0.25, -1), drawing) : pole(-1, hand));
  const left = bend(ls, plus(neck, strap), 0.275, 0.245, pole(1, strap));

  // Eyes on whoever is in front of them, however the shoulders turn; until it hurts, or it is over.
  const look = unit(turned(v(0, -0.1 + 0.4 * hurt - 0.75 * gone, 1), chestTurn * 0.2 + hurt * 0.35));
  const joints = {
    // Those who only reach don’t hold their head up.
    ...headAt(neck, unit(mix(v(0, 1, 0), plus(up, v(clutch ? 0.42 : 0, 0, -0.5 * hurt + 0.45 * gone + 0.3 * (s.slack ?? 0))), 0.6)), look),
    lShoulder: ls,
    lElbow: left.mid,
    lWrist: left.end,
    rShoulder: rs,
    rElbow: right.mid,
    rWrist: right.end,
    lHip: socket(1),
    lKnee: l.mid,
    lAnkle: l.end,
    rHip: socket(-1),
    rKnee: r.mid,
    rAnkle: r.end,
  } as Joints;
  return {
    pose: drawn(joints),
    joints: joints as unknown as JointWorldMap,
    grip: right.end,
    blade: unit(blade),
    strap: left.end,
    face: unit(mix(SHIELD.none[1], raised[1], amount)),
    ...(shooter ? { shooter } : {}),
    toes: { l: toe(yaws[0], hop * 2 - hurt * 0.2, second), r: toe(yaws[1], heel + kick * 0.5, first) },
  };
}

const drawn = (joints: Joints): SkeletonPose =>
  posed(
    'sit-cafe-idle',
    Object.fromEntries(Object.entries(joints).flatMap(([key, p]) => (key === 'head' ? [] : [[key, page(p)]]))) as Partial<SkeletonPose>,
  );

/** Everything lets go at once: the knees first, then whichever way they were tipping. */
function falling(s: Stance): FightBody {
  const k = Math.max(0, Math.min(1, s.k));
  const from = fightBody({ ...s, phase: 'reel', k: 0.25, guard: 'none', up: 0 });
  const end = fallenJoints(!!s.prone);
  const [buckled, tipping] = s.prone ? FORWARD : BACKWARD;
  const steps: [number, Joints][] = [
    [0, from.joints as unknown as Joints],
    [0.36, buckled],
    [0.68, tipping],
    [1, end],
  ];
  const i = Math.max(
    1,
    steps.findIndex(([at]) => k <= at),
  );
  const [[a, was], [b, will]] = [steps[i - 1]!, steps[i]!];
  // Slow to go, and then quicker all the way to the ground.
  const through = (k - a) / (b - a);
  const joints = tween(was, will, i === 1 ? through * through : i === 3 ? 1 - (1 - through) ** 1.6 : through);
  return {
    ...from,
    pose: drawn(joints),
    joints: joints as unknown as JointWorldMap,
    grip: joints.rWrist,
    strap: joints.lWrist,
    toes: {},
  };
}
const limp = (joints: Omit<Joints, 'neck' | 'head' | 'nose' | 'lEye' | 'rEye' | 'lEar' | 'rEar'>, neck: V3, up: V3, look: V3) =>
  ({ ...headAt(neck, unit(up), unit(look)), ...joints }) as Joints;
/** Knees gone and sitting down into it, then over backward. */
const BACKWARD = [
  limp(
    {
      lShoulder: v(0.14, 0.93, -0.12),
      rShoulder: v(-0.14, 0.92, -0.18),
      lElbow: v(0.27, 0.71, -0.03),
      lWrist: v(0.27, 0.62, 0.19),
      rElbow: v(-0.29, 0.71, -0.1),
      rWrist: v(-0.32, 0.55, 0.08),
      lHip: v(0.09, 0.5, -0.16),
      rHip: v(-0.09, 0.5, -0.18),
      lKnee: v(0.17, 0.47, 0.25),
      lAnkle: v(0.14, 0.08, 0.17),
      rKnee: v(-0.2, 0.45, 0.22),
      rAnkle: v(-0.16, 0.08, 0.02),
    },
    v(0, 0.96, -0.15),
    v(0.05, 0.8, 0.5),
    v(0.1, -0.6, 1),
  ),
  limp(
    {
      lShoulder: v(0.15, 0.4, -0.42),
      rShoulder: v(-0.15, 0.38, -0.44),
      lElbow: v(0.35, 0.35, -0.24),
      lWrist: v(0.4, 0.42, -0.01),
      rElbow: v(-0.38, 0.28, -0.4),
      rWrist: v(-0.5, 0.34, -0.2),
      lHip: v(0.09, 0.13, -0.05),
      rHip: v(-0.09, 0.13, -0.05),
      lKnee: v(0.18, 0.42, 0.27),
      lAnkle: v(0.17, 0.08, 0.52),
      rKnee: v(-0.21, 0.44, 0.24),
      rAnkle: v(-0.2, 0.08, 0.46),
    },
    v(0, 0.42, -0.44),
    v(0, 0.75, -0.35),
    v(0.05, 0.25, 1),
  ),
] as const;
/** Onto the knees, then over forward. */
const FORWARD = [
  limp(
    {
      lShoulder: v(0.14, 0.93, 0.16),
      rShoulder: v(-0.14, 0.92, 0.12),
      lElbow: v(0.22, 0.67, 0.17),
      lWrist: v(0.21, 0.5, 0.34),
      rElbow: v(-0.24, 0.66, 0.1),
      rWrist: v(-0.25, 0.45, 0.2),
      lHip: v(0.09, 0.5, 0.05),
      rHip: v(-0.09, 0.5, 0.03),
      lKnee: v(0.15, 0.18, 0.33),
      lAnkle: v(0.13, 0.12, -0.08),
      rKnee: v(-0.17, 0.12, 0.23),
      rAnkle: v(-0.14, 0.09, -0.19),
    },
    v(0, 0.96, 0.14),
    v(0, 0.75, 0.6),
    v(0, -0.9, 1),
  ),
  limp(
    {
      lShoulder: v(0.15, 0.5, 0.62),
      rShoulder: v(-0.15, 0.47, 0.62),
      lElbow: v(0.3, 0.3, 0.76),
      lWrist: v(0.33, 0.16, 0.95),
      rElbow: v(-0.29, 0.27, 0.52),
      rWrist: v(-0.3, 0.08, 0.38),
      lHip: v(0.09, 0.38, 0.17),
      rHip: v(-0.09, 0.37, 0.17),
      lKnee: v(0.17, 0.07, -0.12),
      lAnkle: v(0.15, 0.1, -0.53),
      rKnee: v(-0.21, 0.07, -0.08),
      rAnkle: v(-0.18, 0.1, -0.49),
    },
    v(0, 0.5, 0.64),
    v(0.1, 0.1, 1),
    v(0.4, -1, 0.1),
  ),
] as const;

/** Where the left hand goes: behind a shield, on the hilt, along the staff, up by the chin, or busy with a spell. */
function offHand(s: Stance, shield: V3, hand: V3, blade: V3, gone: number): V3 {
  const k = Math.max(0, Math.min(1, s.k));
  let at = shield;
  if (s.phase === 'cast') return mix(shield, v(0.12, 0.1 + Math.sin(k * 9) * 0.03, 0.46), ease(Math.min(1, k * 3)));
  if (s.hold === 'two' && s.phase !== 'reel') at = plus(hand, unit(blade), -0.15);
  else if (s.hold === 'staff' && s.phase !== 'reel') at = plus(hand, unit(blade), 0.42);
  else if (s.hold === 'clutch') at = mix(v(0.14, -0.1, 0.44), v(0.19, -0.44, 0.14), (s.slack ?? 0) ** 3);
  else if (s.hold === 'fists' || shootsWith(s.hold)) {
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
  return gone ? mix(at, v(0.17, -0.42, 0.22), gone) : at;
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
export const AXE_HAFT = '#b98a55';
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

/** Someone who has turned, with nobody to go for: on their feet, more or less, and swaying. */
export function adriftBody(id: string, seconds: number): FightBody {
  const own = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997;
  const t = seconds * (0.7 + own * 0.4) + own * 20;
  const body = fightBody({
    phase: 'ready',
    k: 0,
    stroke: 'side',
    guard: 'none',
    up: 0,
    stride: 0,
    pace: 0,
    weapon: { look: 'none', reach: 0 },
    shield: false,
    hold: 'clutch',
    // One arm forgets to come down, on some of them.
    slack: (own > 0.6 ? 0.8 : 0.96) + 0.04 * Math.sin(t * 0.6),
    sway: Math.sin(t) * 0.55 + (own - 0.5) * 0.5,
  });
  // Not braced for anything: up off the fighting crouch, on loose knees, one foot a little behind and turned in.
  const RISE = 0.07;
  const joints = Object.fromEntries(Object.entries(body.joints).map(([k, p]) => [k, { ...p, y: p.y + RISE }])) as unknown as Joints;
  const trailing = own > 0.5 ? 1 : -1;
  for (const side of [1, -1] as const) {
    const back = side === trailing;
    const foot = v(side * (back ? 0.13 : 0.1), 0.07, back ? -0.09 : 0.05);
    const leg = bend(side > 0 ? joints.lHip : joints.rHip, foot, THIGH, SHIN, v(back ? -0.25 * side : 0.12 * side, 0, 1));
    Object.assign(joints, side > 0 ? { lKnee: leg.mid, lAnkle: leg.end } : { rKnee: leg.mid, rAnkle: leg.end });
  }
  return { ...body, pose: drawn(joints), joints: joints as unknown as JointWorldMap };
}
