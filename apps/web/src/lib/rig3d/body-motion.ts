import type { LowerBodyPlanId } from './body-plan';
import type { BodyAnimationId } from './rig3d-types';

// Resolve ordinary actions against the fitted skeleton, independent of species
// or appearance. Explicit clips and externally supported poses keep ownership.
type MotionProfile = {
  travel?: BodyAnimationId;
  groundSeat?: boolean;
  fold?: boolean;
  bipedalLegs: boolean;
  extensionSafe?: BodyAnimationId;
};
const profiles: Record<LowerBodyPlanId, MotionProfile> = {
  biped: { bipedalLegs: true },
  digitigrade: { bipedalLegs: true },
  gelatinous: { bipedalLegs: true },
  quadruped: { travel: 'quadruped-trot', fold: true, bipedalLegs: false, extensionSafe: 'idle' },
  serpentine: { travel: 'serpentine-slither', groundSeat: true, bipedalLegs: false, extensionSafe: 'serpentine-coil' },
  arachnid: { travel: 'arachnid-skitter', groundSeat: true, bipedalLegs: false, extensionSafe: 'idle' },
  'aquatic-fin': { travel: 'aquatic-swim', groundSeat: true, bipedalLegs: false, extensionSafe: 'idle' },
  'cecaelia-tentacles': { travel: 'tentacle-sway', groundSeat: true, bipedalLegs: false, extensionSafe: 'idle' },
};

const EXPRESSIVE_UPRIGHT: ReadonlySet<BodyAnimationId> = new Set([
  'dance',
  'exercise',
  'turn',
  'stretching',
  'flirting',
  'hugging',
  'cooking',
  'reaching',
  'standing-wide',
]);

const TAIL_ENERGY_BY_ACTION: Partial<Record<BodyAnimationId, number>> = {
  run: 1.35,
  'quadruped-trot': 1.3,
  dance: 1.25,
  exercise: 1.15,
  'arachnid-skitter': 1.15,
  'avian-wing-flap': 1.0,
  'slime-bounce': 1.0,
  'aquatic-swim': 1.0,
  jog: 0.95,
  turn: 0.9,
  flirting: 0.9,
  walk: 0.85,
  'serpentine-slither': 0.95,
  'multi-arm-gesture': 0.7,
  reaching: 0.65,
  hugging: 0.6,
  stretching: 0.55,
  cooking: 0.55,
  talking: 0.5,
  'eating-drinking': 0.45,
  idle: 0.4,
  seated: 0.35,
  'seated-lean': 0.32,
  'cross-legged': 0.3,
  lounging: 0.32,
  kneeling: 0.35,
  'kneel-back': 0.32,
  lying: 0.25,
  'couch-side': 0.16,
  'couch-sprawl': 0.16,
  sleeping: 0.15,
};

const WING_ENERGY_BY_ACTION: Partial<Record<BodyAnimationId, number>> = {
  'avian-wing-flap': 1.4,
  dance: 0.8,
  run: 0.8,
  exercise: 0.72,
  jog: 0.65,
  stretching: 0.65,
  turn: 0.5,
  flirting: 0.5,
  walk: 0.45,
  'multi-arm-gesture': 0.45,
  reaching: 0.4,
  hugging: 0.35,
  cooking: 0.3,
  talking: 0.28,
  idle: 0.25,
  seated: 0.18,
  'seated-lean': 0.16,
  'cross-legged': 0.16,
  lounging: 0.18,
  lying: 0.15,
  'couch-side': 0.1,
  'couch-sprawl': 0.1,
  sleeping: 0.08,
};

export function resolveBodyMotion(plan: LowerBodyPlanId, action: BodyAnimationId, externalSupport = false, seatedPose = false) {
  const profile = profiles[plan] ?? profiles.biped;
  const travel = !externalSupport && (action === 'walk' || action === 'jog' || action === 'run') && profile.travel;
  const loop = travel || action;
  const seated =
    action === 'seated' || action === 'seated-lean' || action === 'cross-legged' || action === 'lounging' || (action === 'pose-static' && seatedPose);
  const expressiveNonBiped = !externalSupport && !profile.bipedalLegs && EXPRESSIVE_UPRIGHT.has(loop);
  const lower =
    profile.groundSeat && seated ? (externalSupport ? 'pose-static' : 'seated') : expressiveNonBiped ? (profile.extensionSafe ?? 'idle') : loop;
  const folded =
    !externalSupport &&
    !!profile.fold &&
    (seated ||
      action === 'lying' ||
      action === 'couch-side' ||
      action === 'couch-sprawl' ||
      action === 'sleeping' ||
      action === 'lying-reclined' ||
      action === 'kneeling' ||
      action === 'kneel-back' ||
      action === 'kneeling-spread' ||
      action === 'all-fours');
  const hipDropScale = profile.bipedalLegs ? 1 : 0;
  const tailEnergy = TAIL_ENERGY_BY_ACTION[loop] ?? 0.5;
  const wingEnergy = WING_ENERGY_BY_ACTION[loop] ?? 0.25;
  return {
    loop,
    lower,
    folded,
    travel: !!travel,
    tempo: travel ? (action === 'walk' ? 0.72 : action === 'run' ? 1.32 : 1) : 1,
    bipedalLegs: profile.bipedalLegs,
    hipDropScale,
    tailEnergy,
    wingEnergy,
  };
}
