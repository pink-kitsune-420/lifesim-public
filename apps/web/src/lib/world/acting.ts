import { BUILTIN_POSES, interpolatePose, type PoseId, type SkeletonPose } from '@lifesim/bundled';
import type { BodyAnimationId } from '../rig3d/rig3d-types';
import type { WorldPosture } from './world-controller';

/** How a body moves while doing something. With a pose, the rig holds that pose instead of playing a loop. */
export interface Acting {
  bodyLoop: BodyAnimationId;
  pose?: SkeletonPose;
}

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
  const look = MOTIONS[motion]?.[posture === 'sit' ? 'sit' : 'stand'];
  if (!look) return { bodyLoop: posture === 'sit' ? 'seated' : 'idle' };
  if (typeof look === 'string') return { bodyLoop: look };
  const [from, to, seconds, rest] = look;
  return { bodyLoop: 'pose-static', pose: interpolatePose(BUILTIN_POSES[from], BUILTIN_POSES[to], swing(t + offset, seconds, rest)) };
}
