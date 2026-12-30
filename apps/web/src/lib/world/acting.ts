import { STROKE } from './hand-tools';
import { BUILTIN_POSES, interpolatePose, type LivePoseClipId, type PoseId, type SkeletonPose } from '@lifesim/bundled';
import type { BodyAnimationId } from '../rig3d/rig3d-types';
import type { WorldPosture } from './world-controller';

/** How a body moves while doing something. With a pose, the rig holds that pose instead of playing a loop. */
export interface Acting {
  bodyLoop: BodyAnimationId;
  pose?: SkeletonPose;
}

/** A drawn pose with some joints moved; the face goes along with the nose. */
export function posed(base: PoseId, joints: Partial<SkeletonPose>): SkeletonPose {
  const from = BUILTIN_POSES[base];
  const pose = { ...from, ...joints };
  const [dx, dy] = [pose.nose.x - from.nose.x, pose.nose.y - from.nose.y];
  for (const k of ['rEye', 'lEye', 'rEar', 'lEar'] as const) pose[k] = { x: from[k].x + dx, y: from[k].y + dy };
  return pose;
}
const at = (x: number, y: number) => ({ x, y });

/** The same pose further down the page: the rig takes low hips to mean that the knees come forward. */
const lowered = (pose: SkeletonPose, by: number) =>
  Object.fromEntries(Object.entries(pose).map(([k, p]) => [k, { x: p.x, y: p.y + by }])) as unknown as SkeletonPose;

const astride = lowered(
  posed('studio-stand', {
    rKnee: at(0.352, 0.615),
    rAnkle: at(0.356, 0.84),
    lKnee: at(0.648, 0.62),
    lAnkle: at(0.644, 0.845),
    rElbow: at(0.398, 0.385),
    rWrist: at(0.47, 0.425),
    lElbow: at(0.602, 0.39),
    lWrist: at(0.53, 0.43),
  }),
  0.1,
);
const driving = lowered(
  posed('studio-stand', {
    rKnee: at(0.44, 0.535),
    rAnkle: at(0.44, 0.755),
    lKnee: at(0.56, 0.54),
    lAnkle: at(0.56, 0.76),
    rElbow: at(0.398, 0.385),
    rWrist: at(0.462, 0.42),
    lElbow: at(0.602, 0.39),
    lWrist: at(0.538, 0.425),
  }),
  0.16,
);
/** On their feet with both hands on the wheel, easing it a little one way and back. */
const steering = (k: number) =>
  posed('studio-stand', {
    rElbow: at(0.398, 0.385),
    rWrist: at(0.462, 0.395 + k * 0.012),
    lElbow: at(0.602, 0.39),
    lWrist: at(0.538, 0.407 - k * 0.012),
  });
/** Sitting with the knees up and both hands on the oars: reaching forward, and pulled in to the chest. */
const rowing = (pull: number) =>
  lowered(
    posed('studio-stand', {
      rKnee: at(0.44, 0.47),
      rAnkle: at(0.45, 0.66),
      lKnee: at(0.56, 0.47),
      lAnkle: at(0.55, 0.66),
      rElbow: at(0.37 - pull * 0.03, 0.37 + pull * 0.02),
      rWrist: at(0.45, 0.42 - pull * 0.04),
      lElbow: at(0.63 + pull * 0.03, 0.37 + pull * 0.02),
      lWrist: at(0.55, 0.42 - pull * 0.04),
    }),
    0.16,
  );
/** Arms going out ahead and sweeping back round, legs kicking. */
const swimStroke = (k: number) =>
  posed('studio-stand', {
    rElbow: at(0.35 - k * 0.05, 0.22 + k * 0.1),
    rWrist: at(0.36 - k * 0.14, 0.08 + k * 0.28),
    lElbow: at(0.65 + k * 0.05, 0.22 + k * 0.1),
    lWrist: at(0.64 + k * 0.14, 0.08 + k * 0.28),
    rKnee: at(0.45 - k * 0.05, 0.71),
    rAnkle: at(0.46 - k * 0.07, 0.92 - k * 0.05),
    lKnee: at(0.55 + k * 0.05, 0.71),
    lAnkle: at(0.54 + k * 0.07, 0.92 - k * 0.05),
  });
/** Under the water: reaching out ahead, then a long pull back to the sides, legs together. */
const glide = (k: number) =>
  posed('studio-stand', {
    rElbow: at(0.42 - k * 0.07, 0.12 + k * 0.22),
    rWrist: at(0.47 - k * 0.1, 0.0 + k * 0.46),
    lElbow: at(0.58 + k * 0.07, 0.12 + k * 0.22),
    lWrist: at(0.53 + k * 0.1, 0.0 + k * 0.46),
    rKnee: at(0.47 - k * 0.03, 0.71),
    rAnkle: at(0.48 - k * 0.06, 0.93 - k * 0.04),
    lKnee: at(0.53 + k * 0.03, 0.71),
    lAnkle: at(0.52 + k * 0.06, 0.93 - k * 0.04),
  });
/** Hanging still under the water. */
const hang = (k: number) =>
  posed('studio-stand', {
    rElbow: at(0.38 - k * 0.02, 0.37),
    rWrist: at(0.3 - k * 0.04, 0.4 - k * 0.05),
    lElbow: at(0.62 + k * 0.02, 0.37),
    lWrist: at(0.7 + k * 0.04, 0.4 - k * 0.05),
    rKnee: at(0.46, 0.7),
    rAnkle: at(0.44 - k * 0.02, 0.89 + k * 0.02),
    lKnee: at(0.54, 0.7),
    lAnkle: at(0.55 + k * 0.02, 0.91 - k * 0.02),
  });
/** With no weight on anything, arms float up and knees bend by themselves. */
const loose = (k: number) =>
  posed('studio-stand', {
    rElbow: at(0.37 - k * 0.01, 0.34 + k * 0.01),
    rWrist: at(0.31 - k * 0.015, 0.41 - k * 0.03),
    lElbow: at(0.63 + k * 0.01, 0.34 + k * 0.01),
    lWrist: at(0.69 + k * 0.015, 0.42 - k * 0.03),
    rKnee: at(0.455, 0.69),
    rAnkle: at(0.45 - k * 0.01, 0.87 + k * 0.01),
    lKnee: at(0.55, 0.7),
    lAnkle: at(0.56 + k * 0.01, 0.89 - k * 0.015),
  });
/** Upright, hands sculling at the surface. */
const tread = (k: number) =>
  posed('studio-stand', {
    rElbow: at(0.37 - k * 0.03, 0.36),
    rWrist: at(0.3 - k * 0.08, 0.32 + k * 0.03),
    lElbow: at(0.63 + k * 0.03, 0.36),
    lWrist: at(0.7 + k * 0.08, 0.32 + k * 0.03),
  });
/** One hand out in front, seen from the side: standing, and down on one knee. */
const stroke = (hand: number) =>
  posed('sit-cafe-idle', {
    nose: at(0.535, 0.17),
    neck: at(0.505, 0.255),
    rShoulder: at(0.478, 0.28),
    lShoulder: at(0.53, 0.28),
    rElbow: at(0.48, 0.42),
    rWrist: at(0.52, 0.54),
    lElbow: at(0.61, 0.37 + hand * 0.02),
    lWrist: at(0.735, 0.345 + hand * 0.07),
    rHip: at(0.47, 0.51),
    rKnee: at(0.478, 0.715),
    rAnkle: at(0.462, 0.92),
    lHip: at(0.49, 0.51),
    lKnee: at(0.52, 0.712),
    lAnkle: at(0.51, 0.92),
  });
/** Both hands on a rod held out in front, seen from the side. */
const angling = (k: number) =>
  posed('sit-cafe-idle', {
    nose: at(0.535, 0.17),
    neck: at(0.505, 0.255),
    rShoulder: at(0.478, 0.28),
    lShoulder: at(0.53, 0.28),
    rElbow: at(0.515, 0.405),
    rWrist: at(0.615, 0.43 - k * 0.008),
    lElbow: at(0.585, 0.39),
    lWrist: at(0.68, 0.4 - k * 0.012),
    rHip: at(0.47, 0.51),
    rKnee: at(0.478, 0.715),
    rAnkle: at(0.45, 0.92),
    lHip: at(0.49, 0.51),
    lKnee: at(0.525, 0.712),
    lAnkle: at(0.53, 0.92),
  });
/** An axe up over the shoulder, and down into the wood. Seen from the side. */
const chop = (k: number) =>
  posed('sit-cafe-idle', {
    nose: at(0.53 + k * 0.05, 0.165 + k * 0.035),
    neck: at(0.5 + k * 0.035, 0.25 + k * 0.03),
    rShoulder: at(0.47 + k * 0.04, 0.28 + k * 0.025),
    lShoulder: at(0.53 + k * 0.035, 0.28 + k * 0.025),
    rElbow: at(0.43 + k * 0.155, 0.225 + k * 0.165),
    rWrist: at(0.5 + k * 0.19, 0.13 + k * 0.325),
    lElbow: at(0.625 - k * 0.035, 0.245 + k * 0.165),
    lWrist: at(0.585 - k * 0.02, 0.155 + k * 0.285),
    rHip: at(0.46, 0.51),
    lHip: at(0.49, 0.51),
    rKnee: at(0.455, 0.715),
    rAnkle: at(0.4, 0.92),
    lKnee: at(0.545, 0.712),
    lAnkle: at(0.56, 0.92),
  });
/** Bent to a saw, pushing and pulling. */
const saw = (k: number) =>
  posed('sit-cafe-idle', {
    nose: at(0.595 + k * 0.015, 0.225),
    neck: at(0.55 + k * 0.012, 0.295),
    rShoulder: at(0.52 + k * 0.012, 0.32),
    lShoulder: at(0.572 + k * 0.01, 0.32),
    rElbow: at(0.5 + k * 0.06, 0.44),
    rWrist: at(0.57 + k * 0.095, 0.535),
    lElbow: at(0.6 + k * 0.035, 0.435),
    lWrist: at(0.64 + k * 0.08, 0.515),
    rHip: at(0.455, 0.52),
    lHip: at(0.485, 0.52),
    rKnee: at(0.46, 0.725),
    rAnkle: at(0.395, 0.92),
    lKnee: at(0.56, 0.712),
    lAnkle: at(0.555, 0.92),
  });
/** Against a trunk, one hand and the other foot up at a time. Seen from the side. */
const climb = (k: number) => {
  const [l, r] = [k, 1 - k];
  return posed('sit-cafe-idle', {
    nose: at(0.55, 0.16),
    neck: at(0.505, 0.25),
    rShoulder: at(0.49, 0.28),
    lShoulder: at(0.53, 0.28),
    rElbow: at(0.555, 0.31 - r * 0.13),
    rWrist: at(0.64, 0.27 - r * 0.21),
    lElbow: at(0.585, 0.31 - l * 0.13),
    lWrist: at(0.655, 0.27 - l * 0.21),
    rHip: at(0.46, 0.51),
    lHip: at(0.485, 0.51),
    rKnee: at(0.545 + l * 0.05, 0.68 - l * 0.09),
    rAnkle: at(0.555 + l * 0.02, 0.88 - l * 0.13),
    lKnee: at(0.56 + r * 0.05, 0.68 - r * 0.09),
    lAnkle: at(0.565 + r * 0.02, 0.88 - r * 0.13),
  });
};
const crouch = (hand: number) =>
  posed('sit-cafe-idle', {
    nose: at(0.575, 0.375),
    neck: at(0.535, 0.46),
    rShoulder: at(0.508, 0.485),
    lShoulder: at(0.56, 0.485),
    rElbow: at(0.54, 0.62),
    rWrist: at(0.62, 0.67),
    lElbow: at(0.64, 0.575 + hand * 0.015),
    lWrist: at(0.762, 0.57 + hand * 0.06),
    rHip: at(0.455, 0.69),
    rKnee: at(0.5, 0.895),
    rAnkle: at(0.285, 0.9),
    lHip: at(0.475, 0.69),
    lKnee: at(0.69, 0.7),
    lAnkle: at(0.675, 0.915),
  });
/** One hand holds the nail, the other the hammer. Seen from the side. */
const hammer = (k: number) =>
  posed('sit-cafe-idle', {
    nose: at(0.56, 0.18),
    neck: at(0.52, 0.262),
    rShoulder: at(0.49, 0.29),
    lShoulder: at(0.545, 0.29),
    rElbow: at(0.485 + k * 0.05, 0.4 - k * 0.005),
    rWrist: at(0.545 + k * 0.085, 0.285 + k * 0.095),
    lElbow: at(0.6, 0.385),
    lWrist: at(0.7, 0.385),
    rHip: at(0.46, 0.51),
    lHip: at(0.49, 0.51),
    rKnee: at(0.455, 0.715),
    rAnkle: at(0.4, 0.92),
    lKnee: at(0.545, 0.712),
    lAnkle: at(0.56, 0.92),
  });
/** A hand up at a wall, going over it. Seen from the front, so that whoever stands behind them sees the arm too. */
const drawing = (k: number) =>
  posed('studio-stand', {
    nose: at(0.494 - k * 0.012, 0.143),
    rShoulder: at(0.426, 0.238 - k * 0.006),
    rElbow: at(0.318 - k * 0.022, 0.262 - k * 0.05),
    rWrist: at(0.282 - k * 0.058, 0.142 - k * 0.05),
    lElbow: at(0.632, 0.4),
    lWrist: at(0.6, 0.52),
  });
const DRAWING = [drawing(0), drawing(1), 1.7] as const;
/** Poses of our own, by motion. */
const HELD: Record<string, readonly [from: SkeletonPose, to: SkeletonPose, seconds: number]> = {
  riding: [astride, astride, 1],
  driving: [driving, driving, 1],
  sailing: [driving, driving, 1],
  steering: [steering(0), steering(1), 3.4],
  rowing: [rowing(0), rowing(1), 2.03],
  swimming: [swimStroke(0), swimStroke(1), 1.7],
  treading: [tread(0), tread(1), 1.5],
  diving: [glide(0), glide(1), 1.9],
  hovering: [hang(0), hang(1), 2.8],
  drifting: [loose(0), loose(1), 7],
  petting: [stroke(0), stroke(1), 1.5],
  'petting-low': [crouch(0), crouch(1), 1.3],
  climbing: [climb(0), climb(1), 1.5],
  perched: [climb(0.38), climb(0.42), 3.6],
  gardening: [crouch(0.3), crouch(2.4), 1.1],
  fishing: [angling(0), angling(1), 3.4],
  'fishing-afloat': [rowing(0), rowing(0.3), 3.4],
  watering: [stroke(0.8), stroke(1.6), 1.8],
  spraying: DRAWING,
  brushing: DRAWING,
  chalking: DRAWING,
  chopping: [chop(0), chop(1), STROKE.chopping!],
  sawing: [saw(0), saw(1), STROKE.sawing!],
  hammering: [hammer(0), hammer(1), STROKE.hammering!],
  chainsawing: [saw(0.42), saw(0.5), STROKE.chainsawing!],
};

/** Two poses to go back and forth between, how many seconds a round takes, and how much of it is spent at the first. */
type Sway = readonly [from: PoseId, to: PoseId, seconds: number, rest: number];

/** What each motion looks like. Motions the game names but we don't know fall back to standing or sitting. */
const MOTIONS: Record<string, { stand: Sway | BodyAnimationId; sit: Sway | BodyAnimationId }> = {
  working: { stand: ['cook-prep', 'stand-barista-pour', 4.5, 0.35], sit: ['sit-desk-write', 'sit-desk-type', 5, 0.3] },
  cooking: { stand: 'cooking', sit: 'seated' },
  'eating-drinking': { stand: 'eating-drinking', sit: ['sit-cafe-idle', 'sit-cafe-sip', 6, 0.55] },
  reading: { stand: 'idle', sit: ['sit-desk-write', 'sit-couch-lean', 11, 0.7] },
  lounging: { stand: 'leaning', sit: ['sit-couch-relax', 'sit-couch-lean', 12, 0.6] },
  talking: { stand: 'talking', sit: ['sit-cafe-idle', 'sit-couch-lean', 5, 0.4] },
  reaching: { stand: 'reaching', sit: 'seated' },
  folding: { stand: ['studio-stand', 'stand-fold-laundry', 3, 0.2], sit: 'seated' },
  exercise: { stand: ['squat-stand', 'squat-deep', 2.6, 0.2], sit: ['sit-meditate-out', 'sit-meditate-in', 6, 0.2] },
  running: { stand: 'jog', sit: 'seated' },
  stretching: { stand: ['flow-exhale', 'flow-inhale', 7, 0.15], sit: ['sit-meditate-out', 'sit-meditate-in', 7, 0.2] },
  flying: { stand: 'avian-wing-flap', sit: 'seated' },
  gliding: { stand: ['flow-exhale', 'flow-inhale', 5, 0.1], sit: 'seated' },
  jumping: { stand: ['squat-stand', 'squat-stand', 1, 1], sit: 'seated' },
  sleeping: { stand: 'idle', sit: ['sit-couch-relax', 'sit-couch-relax', 6, 1] },
};

/** 0 at the first pose, 1 at the second, easing between them. */
function swing(t: number, seconds: number, rest: number): number {
  const phase = (((t / seconds) % 1) + 1) % 1;
  if (phase < rest) return 0;
  return Math.sin(((phase - rest) / (1 - rest)) * Math.PI) ** 2;
}

/** How someone doing `motion` looks at time `t`; `offset` keeps a room full of people out of step. */
export function actingFor(motion: string, posture: WorldPosture, t: number, offset = 0): Acting {
  if (posture === 'lie') return { bodyLoop: motion === 'sleeping' ? 'sleeping' : 'lying' };
  const held = HELD[motion];
  if (held) return { bodyLoop: 'pose-static', pose: interpolatePose(held[0], held[1], swing(t, held[2], 0)) };
  const look = MOTIONS[motion]?.[posture === 'sit' ? 'sit' : 'stand'];
  if (!look) return { bodyLoop: posture === 'sit' ? 'seated' : 'idle' };
  if (typeof look === 'string') return { bodyLoop: look };
  const [from, to, seconds, rest] = look;
  return { bodyLoop: 'pose-static', pose: interpolatePose(BUILTIN_POSES[from], BUILTIN_POSES[to], swing(t + offset, seconds, rest)) };
}

/** Upright standing live-interaction poses built from `studio-stand` so legs stay straight (zero cabinet squatting). */
const UPRIGHT_OPEN_A = posed('studio-stand', {
  rElbow: at(0.41, 0.36),
  rWrist: at(0.44, 0.44),
  lElbow: at(0.59, 0.37),
  lWrist: at(0.57, 0.47),
});
const UPRIGHT_OPEN_B = posed('studio-stand', {
  rElbow: at(0.42, 0.32),
  rWrist: at(0.47, 0.34),
  lElbow: at(0.59, 0.36),
  lWrist: at(0.58, 0.45),
});
const UPRIGHT_REACH_A = posed('studio-stand', {
  rElbow: at(0.41, 0.35),
  rWrist: at(0.46, 0.41),
  lElbow: at(0.59, 0.36),
  lWrist: at(0.56, 0.46),
});
const UPRIGHT_REACH_B = posed('studio-stand', {
  rElbow: at(0.42, 0.29),
  rWrist: at(0.48, 0.28),
  lElbow: at(0.58, 0.34),
  lWrist: at(0.55, 0.41),
});
const UPRIGHT_WORK_A = posed('studio-stand', {
  rElbow: at(0.41, 0.37),
  rWrist: at(0.46, 0.46),
  lElbow: at(0.59, 0.37),
  lWrist: at(0.54, 0.47),
});
const UPRIGHT_WORK_B = posed('studio-stand', {
  rElbow: at(0.42, 0.34),
  rWrist: at(0.48, 0.41),
  lElbow: at(0.58, 0.38),
  lWrist: at(0.53, 0.48),
});
const UPRIGHT_STIR_A = posed('studio-stand', {
  rElbow: at(0.41, 0.36),
  rWrist: at(0.47, 0.44),
  lElbow: at(0.59, 0.39),
  lWrist: at(0.56, 0.5),
});
const UPRIGHT_STIR_B = posed('studio-stand', {
  rElbow: at(0.43, 0.34),
  rWrist: at(0.51, 0.41),
  lElbow: at(0.59, 0.38),
  lWrist: at(0.55, 0.49),
});
const UPRIGHT_FOLD_A = posed('studio-stand', {
  rElbow: at(0.4, 0.37),
  rWrist: at(0.46, 0.48),
  lElbow: at(0.6, 0.37),
  lWrist: at(0.54, 0.48),
});
const UPRIGHT_FOLD_B = posed('studio-stand', {
  rElbow: at(0.41, 0.35),
  rWrist: at(0.48, 0.43),
  lElbow: at(0.59, 0.35),
  lWrist: at(0.52, 0.43),
});
const UPRIGHT_SWEEP_A = posed('studio-stand', {
  rElbow: at(0.42, 0.38),
  rWrist: at(0.49, 0.49),
  lElbow: at(0.58, 0.36),
  lWrist: at(0.53, 0.46),
});
const UPRIGHT_SWEEP_B = posed('studio-stand', {
  rElbow: at(0.4, 0.36),
  rWrist: at(0.45, 0.47),
  lElbow: at(0.6, 0.38),
  lWrist: at(0.55, 0.49),
});

/** Procedural pose clip map for shared live in-world interactions across 2D Side, 2.5D, and 3D. Zero RNG. */
const LIVE_CLIPS: Readonly<Record<LivePoseClipId, readonly [from: PoseId | SkeletonPose, to: PoseId | SkeletonPose, seconds: number, rest: number]>> =
  {
    'open-door': [UPRIGHT_OPEN_A, UPRIGHT_OPEN_B, 1.8, 0.15],
    'reach-shelf': [UPRIGHT_REACH_A, UPRIGHT_REACH_B, 1.6, 0.1],
    'carry-tray': [UPRIGHT_FOLD_A, UPRIGHT_FOLD_B, 2.2, 0.2],
    chop: [UPRIGHT_WORK_A, UPRIGHT_WORK_B, 0.65, 0.05],
    stir: [UPRIGHT_STIR_A, UPRIGHT_STIR_B, 1.15, 0.1],
    'flip-pan': [UPRIGHT_STIR_A, UPRIGHT_STIR_B, 1.4, 0.2],
    'eat-utensil': ['sit-cafe-idle', 'sit-cafe-sip', 2.2, 0.25],
    'wash-scrub': [UPRIGHT_WORK_A, UPRIGHT_WORK_B, 0.85, 0.05],
    'move-piece': ['sit-cafe-idle', 'sit-desk-write', 1.9, 0.2],
    'deal-card': ['sit-desk-write', 'sit-cafe-idle', 1.35, 0.15],
    'pour-drink': [UPRIGHT_STIR_A, UPRIGHT_REACH_B, 2.4, 0.2],
    'sit-lean': ['sit-couch-relax', 'sit-couch-lean', 4.5, 0.35],
    'lie-down': ['sit-couch-relax', 'sit-couch-relax', 4.0, 1.0],
    'shower-wash': [UPRIGHT_REACH_A, UPRIGHT_REACH_B, 1.3, 0.1],
    'fold-laundry': [UPRIGHT_FOLD_A, UPRIGHT_FOLD_B, 1.9, 0.15],
    'craft-hammer': [UPRIGHT_WORK_A, UPRIGHT_WORK_B, 0.9, 0.1],
    'type-desk': ['sit-desk-write', 'sit-desk-type', 1.6, 0.1],
    'sweep-floor': [UPRIGHT_SWEEP_A, UPRIGHT_SWEEP_B, 1.1, 0.08],
    'lounge-sip': ['sit-cafe-idle', 'sit-cafe-sip', 2.4, 0.25],
    'hammer-forge': [UPRIGHT_WORK_A, UPRIGHT_WORK_B, 0.75, 0.12],
    'barbell-lift': ['squat-stand', 'squat-deep', 1.8, 0.18],
    'yoga-flow': ['flow-exhale', 'flow-inhale', 3.4, 0.15],
    'spar-punch': [UPRIGHT_WORK_A, UPRIGHT_STIR_B, 0.65, 0.05],
  };

/** Resolve a smooth procedural `SkeletonPose` for any `LivePoseClipId` at time `t` seconds. */
export function poseForLiveClip(clip: LivePoseClipId, t: number): SkeletonPose {
  const [from, to, seconds, rest] = LIVE_CLIPS[clip] ?? LIVE_CLIPS['craft-hammer'];
  const pFrom = typeof from === 'string' ? BUILTIN_POSES[from] : from;
  const pTo = typeof to === 'string' ? BUILTIN_POSES[to] : to;
  return interpolatePose(pFrom, pTo, swing(t, seconds, rest));
}
