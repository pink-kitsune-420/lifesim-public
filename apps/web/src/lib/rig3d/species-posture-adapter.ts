import type { LowerBodyPlanId } from './body-plan';

/**
 * Canonical posture body-plan mapping for Phase 6A/6B species Leg IK and
 * multi-actor posture adaptation.
 */
export type PostureBodyPlanId =
  'plantigrade' | 'digitigrade' | 'quadruped-centaur' | 'serpentine-lamia' | 'arachnid' | 'merfolk-tail' | 'cecaelia-tentacles';

export type PostureStanceId = 'stand' | 'crouch' | 'kneel' | 'all-fours' | 'sit' | 'recline' | 'carry' | 'coil-elevate';

export type LegIkMode = '2bone' | '3bone-digitigrade' | 'quadruped' | 'none';

export interface DigitigradePostureParams {
  /** Target hock elevation fraction relative to rest ankle-to-knee span (`0..1`). */
  hockRatio: number;
  /** Spring bias pulling the hock posteriorly for an athletic Z-leg silhouette (`0..1`). */
  springBias: number;
  /** Max knee flexion angle in radians to prevent thigh/calf collapse. */
  maxKneeFlexRad: number;
  /** Minimum hock clearance above floor plane in metres (scaled by stature). */
  hockLiftMinM: number;
}

export interface TailAvoidanceEnvelope {
  hasTail: boolean;
  /** Horizontal keep-out radius behind the pelvis root in metres (unscaled). */
  rearRadiusM: number;
  /** Minimum height above floor plane for trailing lower body/tail mass (metres). */
  minClearanceY: number;
  /** Default lateral deflection direction when a partner occupies the rear arc (`-1 | 0 | 1`). */
  lateralDeflectBias: -1 | 0 | 1;
}

export interface SpeciesPostureSpec {
  readonly bodyPlan: PostureBodyPlanId;
  readonly legIkMode: LegIkMode;
  readonly validRestStances: readonly PostureStanceId[];
  readonly escalationLadder: readonly PostureStanceId[];
  /** Nominal hip pivot height as a fraction of actor stature (`0..1`). */
  readonly restHipHeightRatio: number;
  /** Valid vertical pelvis/coil placement range relative to the actor's floor plane (metres, unscaled). */
  readonly groundHeightRangeM: { readonly min: number; readonly rest: number; readonly max: number };
  /** Preferred outward knee pole spread in radians (plantigrade/digitigrade). */
  readonly kneePoleSpreadRad: number;
  readonly digitigradeParams?: DigitigradePostureParams;
  readonly tailAvoidanceEnvelope: TailAvoidanceEnvelope;
  /** Preferred horizontal partner-facing offsets in metres (unscaled). */
  readonly preferredPartnerOffsetM: { readonly front: number; readonly rear: number; readonly side: number };
}

const PLANTIGRADE_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'plantigrade',
  legIkMode: '2bone',
  validRestStances: ['stand', 'crouch', 'kneel', 'all-fours', 'sit', 'recline', 'carry'],
  escalationLadder: ['stand', 'crouch', 'kneel', 'sit', 'all-fours', 'recline'],
  restHipHeightRatio: 0.53,
  groundHeightRangeM: { min: 0.16, rest: 0.9, max: 1.05 },
  kneePoleSpreadRad: 0.12,
  tailAvoidanceEnvelope: { hasTail: false, rearRadiusM: 0.16, minClearanceY: 0, lateralDeflectBias: 0 },
  preferredPartnerOffsetM: { front: 0.52, rear: 0.44, side: 0.48 },
};

const DIGITIGRADE_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'digitigrade',
  legIkMode: '3bone-digitigrade',
  validRestStances: ['stand', 'crouch', 'kneel', 'all-fours', 'sit', 'recline', 'carry'],
  escalationLadder: ['stand', 'crouch', 'kneel', 'sit', 'all-fours', 'recline'],
  restHipHeightRatio: 0.55,
  groundHeightRangeM: { min: 0.18, rest: 0.94, max: 1.12 },
  kneePoleSpreadRad: 0.16,
  digitigradeParams: {
    hockRatio: 0.55,
    springBias: 0.36,
    maxKneeFlexRad: 2.35,
    hockLiftMinM: 0.14,
  },
  tailAvoidanceEnvelope: { hasTail: true, rearRadiusM: 0.46, minClearanceY: 0.08, lateralDeflectBias: 1 },
  preferredPartnerOffsetM: { front: 0.58, rear: 0.62, side: 0.52 },
};

const QUADRUPED_CENTAUR_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'quadruped-centaur',
  legIkMode: 'quadruped',
  validRestStances: ['stand', 'crouch', 'kneel', 'recline'],
  escalationLadder: ['stand', 'crouch', 'kneel', 'recline'],
  restHipHeightRatio: 0.58,
  groundHeightRangeM: { min: 0.31, rest: 1.04, max: 1.18 },
  kneePoleSpreadRad: 0.08,
  tailAvoidanceEnvelope: { hasTail: true, rearRadiusM: 0.92, minClearanceY: 0.12, lateralDeflectBias: 0 },
  preferredPartnerOffsetM: { front: 0.68, rear: 1.08, side: 0.66 },
};

const SERPENTINE_LAMIA_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'serpentine-lamia',
  legIkMode: 'none',
  validRestStances: ['coil-elevate', 'stand', 'recline'],
  escalationLadder: ['coil-elevate', 'recline'],
  restHipHeightRatio: 0.46,
  groundHeightRangeM: { min: 0.24, rest: 0.72, max: 1.24 },
  kneePoleSpreadRad: 0,
  tailAvoidanceEnvelope: { hasTail: true, rearRadiusM: 0.85, minClearanceY: 0.0, lateralDeflectBias: 1 },
  preferredPartnerOffsetM: { front: 0.62, rear: 0.74, side: 0.68 },
};

const ARACHNID_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'arachnid',
  legIkMode: 'quadruped',
  validRestStances: ['stand', 'crouch', 'recline'],
  escalationLadder: ['stand', 'crouch', 'recline'],
  restHipHeightRatio: 0.52,
  groundHeightRangeM: { min: 0.34, rest: 0.98, max: 1.14 },
  kneePoleSpreadRad: 0.22,
  tailAvoidanceEnvelope: { hasTail: true, rearRadiusM: 0.82, minClearanceY: 0.14, lateralDeflectBias: 0 },
  preferredPartnerOffsetM: { front: 0.66, rear: 0.96, side: 0.84 },
};

const MERFOLK_TAIL_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'merfolk-tail',
  legIkMode: 'none',
  validRestStances: ['recline', 'sit', 'coil-elevate'],
  escalationLadder: ['sit', 'coil-elevate', 'recline'],
  restHipHeightRatio: 0.44,
  groundHeightRangeM: { min: 0.18, rest: 0.64, max: 1.15 },
  kneePoleSpreadRad: 0,
  tailAvoidanceEnvelope: { hasTail: true, rearRadiusM: 0.88, minClearanceY: 0.0, lateralDeflectBias: 1 },
  preferredPartnerOffsetM: { front: 0.58, rear: 0.72, side: 0.6 },
};

const CECAELIA_TENTACLES_SPEC: SpeciesPostureSpec = {
  bodyPlan: 'cecaelia-tentacles',
  legIkMode: 'none',
  validRestStances: ['coil-elevate', 'sit', 'recline', 'stand'],
  escalationLadder: ['coil-elevate', 'sit', 'recline'],
  restHipHeightRatio: 0.48,
  groundHeightRangeM: { min: 0.22, rest: 0.84, max: 1.2 },
  kneePoleSpreadRad: 0,
  tailAvoidanceEnvelope: { hasTail: true, rearRadiusM: 0.74, minClearanceY: 0.0, lateralDeflectBias: 0 },
  preferredPartnerOffsetM: { front: 0.62, rear: 0.66, side: 0.68 },
};

export const SPECIES_POSTURE_ADAPTERS: Readonly<Record<PostureBodyPlanId, SpeciesPostureSpec>> = Object.freeze({
  plantigrade: PLANTIGRADE_SPEC,
  digitigrade: DIGITIGRADE_SPEC,
  'quadruped-centaur': QUADRUPED_CENTAUR_SPEC,
  'serpentine-lamia': SERPENTINE_LAMIA_SPEC,
  arachnid: ARACHNID_SPEC,
  'merfolk-tail': MERFOLK_TAIL_SPEC,
  'cecaelia-tentacles': CECAELIA_TENTACLES_SPEC,
});

const ALL_POSTURE_PLANS: readonly PostureBodyPlanId[] = Object.freeze([
  'plantigrade',
  'digitigrade',
  'quadruped-centaur',
  'serpentine-lamia',
  'arachnid',
  'merfolk-tail',
  'cecaelia-tentacles',
]);

/** Map a `LowerBodyPlanId` from `body-plan.ts` to the canonical choreography posture plan. */
export function toPostureBodyPlan(lowerBody: LowerBodyPlanId | PostureBodyPlanId | string | undefined): PostureBodyPlanId {
  switch (lowerBody) {
    case 'digitigrade':
      return 'digitigrade';
    case 'quadruped':
    case 'quadruped-centaur':
      return 'quadruped-centaur';
    case 'serpentine':
    case 'serpentine-lamia':
      return 'serpentine-lamia';
    case 'arachnid':
      return 'arachnid';
    case 'aquatic-fin':
    case 'merfolk-tail':
      return 'merfolk-tail';
    case 'cecaelia-tentacles':
      return 'cecaelia-tentacles';
    case 'biped':
    case 'gelatinous':
    case 'plantigrade':
    default:
      return 'plantigrade';
  }
}

/** Retrieve the immutable posture adapter spec for a body plan or lower-body ID. */
export function getSpeciesPostureAdapter(input: LowerBodyPlanId | PostureBodyPlanId | string | undefined): SpeciesPostureSpec {
  const plan = toPostureBodyPlan(input);
  return SPECIES_POSTURE_ADAPTERS[plan];
}

export function listAllSpeciesPostureAdapters(): readonly SpeciesPostureSpec[] {
  return ALL_POSTURE_PLANS.map((id) => SPECIES_POSTURE_ADAPTERS[id]);
}

/** Return `requested` when supported by the species body plan, otherwise its closest valid rest stance. */
export function resolveValidStance(adapter: SpeciesPostureSpec, requested: PostureStanceId): PostureStanceId {
  if (adapter.validRestStances.includes(requested)) return requested;
  if (requested === 'kneel' || requested === 'all-fours' || requested === 'crouch') {
    for (const fallback of ['crouch', 'sit', 'coil-elevate', 'recline'] as const) {
      if (adapter.validRestStances.includes(fallback)) return fallback;
    }
  }
  if (requested === 'sit' && adapter.validRestStances.includes('coil-elevate')) return 'coil-elevate';
  return adapter.validRestStances[0] ?? 'stand';
}

export interface LegRestTargetsResult {
  hipHeightM: number;
  leftTarget: [number, number, number];
  rightTarget: [number, number, number];
  poleSpreadRad: number;
  mode: LegIkMode;
}

/**
 * Compute actor-local rest/stance leg targets for a species posture adapter scaled to stature `scaleY`.
 * Coordinates follow the rig convention: `+X` left, `+Y` up, `+Z` forward.
 */
export function computeLegRestTargets(
  adapter: SpeciesPostureSpec,
  stance: PostureStanceId,
  hipHalfWidthM: number,
  legSpanM: number,
  scaleY = 1,
): LegRestTargetsResult {
  const resolved = resolveValidStance(adapter, stance);
  const s = Number.isFinite(scaleY) && scaleY > 0.1 ? scaleY : 1;
  const xBase = Math.max(0.05, hipHalfWidthM);
  const span = Math.max(0.25, legSpanM);
  const groundMin = adapter.groundHeightRangeM.min * s;
  const groundMax = adapter.groundHeightRangeM.max * s;

  const clampH = (h: number) => Math.max(groundMin, Math.min(groundMax, h));

  if (adapter.legIkMode === 'none' || adapter.legIkMode === 'quadruped') {
    const hipHeightM = clampH(adapter.groundHeightRangeM.rest * s);
    return {
      hipHeightM,
      leftTarget: [xBase, 0, 0],
      rightTarget: [-xBase, 0, 0],
      poleSpreadRad: adapter.kneePoleSpreadRad,
      mode: adapter.legIkMode,
    };
  }

  switch (resolved) {
    case 'kneel':
      return {
        hipHeightM: clampH(span * 0.56),
        leftTarget: [xBase + 0.03 * s, 0.025 * s, -span * 0.44],
        rightTarget: [-(xBase + 0.03 * s), 0.025 * s, -span * 0.44],
        poleSpreadRad: Math.max(adapter.kneePoleSpreadRad, 0.14),
        mode: adapter.legIkMode,
      };
    case 'all-fours':
      return {
        hipHeightM: clampH(span * 0.52),
        leftTarget: [xBase + 0.04 * s, 0.025 * s, -span * 0.48],
        rightTarget: [-(xBase + 0.04 * s), 0.025 * s, -span * 0.48],
        poleSpreadRad: Math.max(adapter.kneePoleSpreadRad, 0.16),
        mode: adapter.legIkMode,
      };
    case 'crouch':
      return {
        hipHeightM: clampH(span * 0.54),
        leftTarget: [xBase + 0.055 * s, 0, 0.04 * s],
        rightTarget: [-(xBase + 0.055 * s), 0, 0.04 * s],
        poleSpreadRad: Math.max(adapter.kneePoleSpreadRad, 0.3),
        mode: adapter.legIkMode,
      };
    case 'sit':
      return {
        hipHeightM: clampH(span * 0.56),
        leftTarget: [xBase + 0.035 * s, 0, span * 0.46],
        rightTarget: [-(xBase + 0.035 * s), 0, span * 0.46],
        poleSpreadRad: Math.max(adapter.kneePoleSpreadRad, 0.14),
        mode: adapter.legIkMode,
      };
    case 'stand':
    default:
      return {
        hipHeightM: clampH(adapter.groundHeightRangeM.rest * s),
        leftTarget: [xBase, 0, 0],
        rightTarget: [-xBase, 0, 0],
        poleSpreadRad: adapter.kneePoleSpreadRad,
        mode: adapter.legIkMode,
      };
  }
}
