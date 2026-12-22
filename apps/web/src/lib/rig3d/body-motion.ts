import type { LowerBodyPlanId } from './body-plan';
import type { BodyAnimationId } from './rig3d-types';

// Resolve ordinary actions against the fitted skeleton, independent of species
// or appearance. Explicit clips and externally supported poses keep ownership.
type MotionProfile = { travel?: BodyAnimationId; groundSeat?: boolean; fold?: boolean };
const profiles: Record<LowerBodyPlanId, MotionProfile> = {
  biped: {},
  digitigrade: {},
  gelatinous: {},
  quadruped: { travel: 'quadruped-trot', fold: true },
  serpentine: { travel: 'serpentine-slither', groundSeat: true },
  arachnid: { travel: 'arachnid-skitter', groundSeat: true },
  'aquatic-fin': { travel: 'aquatic-swim', groundSeat: true },
  'cecaelia-tentacles': { travel: 'tentacle-sway', groundSeat: true },
};

export function resolveBodyMotion(plan: LowerBodyPlanId, action: BodyAnimationId, externalSupport = false, seatedPose = false) {
  const profile = profiles[plan] ?? profiles.biped;
  const travel = !externalSupport && (action === 'walk' || action === 'jog' || action === 'run') && profile.travel;
  const loop = travel || action;
  const seated = action === 'seated' || action === 'lounging' || (action === 'pose-static' && seatedPose);
  const lower = profile.groundSeat && seated ? (externalSupport ? 'pose-static' : 'seated') : loop;
  const folded =
    !externalSupport &&
    !!profile.fold &&
    (seated ||
      action === 'lying' ||
      action === 'sleeping' ||
      action === 'lying-reclined' ||
      action === 'kneeling' ||
      action === 'kneeling-spread' ||
      action === 'all-fours');
  return { loop, lower, folded, travel: !!travel, tempo: travel ? (action === 'walk' ? 0.72 : action === 'run' ? 1.32 : 1) : 1 };
}
