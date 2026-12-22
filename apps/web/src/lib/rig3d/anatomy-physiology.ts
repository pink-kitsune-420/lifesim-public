import * as THREE from 'three';

export interface BoneRomSpec {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const DEG = Math.PI / 180;

export const BONE_ROM_LIMITS: Record<string, BoneRomSpec> = {
  hips: { minX: -45 * DEG, maxX: 45 * DEG, minY: -45 * DEG, maxY: 45 * DEG, minZ: -35 * DEG, maxZ: 35 * DEG },
  spine: { minX: -25 * DEG, maxX: 42 * DEG, minY: -35 * DEG, maxY: 35 * DEG, minZ: -30 * DEG, maxZ: 30 * DEG },
  chest: { minX: -20 * DEG, maxX: 30 * DEG, minY: -30 * DEG, maxY: 30 * DEG, minZ: -25 * DEG, maxZ: 25 * DEG },
  neck: { minX: -35 * DEG, maxX: 42 * DEG, minY: -45 * DEG, maxY: 45 * DEG, minZ: -30 * DEG, maxZ: 30 * DEG },
  head: { minX: -32 * DEG, maxX: 38 * DEG, minY: -50 * DEG, maxY: 50 * DEG, minZ: -32 * DEG, maxZ: 32 * DEG },
  lShoulder: { minX: -25 * DEG, maxX: 25 * DEG, minY: -25 * DEG, maxY: 25 * DEG, minZ: -25 * DEG, maxZ: 32 * DEG },
  rShoulder: { minX: -25 * DEG, maxX: 25 * DEG, minY: -25 * DEG, maxY: 25 * DEG, minZ: -32 * DEG, maxZ: 25 * DEG },
  lUpperArm: { minX: -165 * DEG, maxX: 60 * DEG, minY: -90 * DEG, maxY: 95 * DEG, minZ: -155 * DEG, maxZ: 75 * DEG },
  rUpperArm: { minX: -165 * DEG, maxX: 60 * DEG, minY: -95 * DEG, maxY: 90 * DEG, minZ: -75 * DEG, maxZ: 155 * DEG },
  lForearm: { minX: -145 * DEG, maxX: 10 * DEG, minY: -85 * DEG, maxY: 85 * DEG, minZ: -145 * DEG, maxZ: 20 * DEG },
  rForearm: { minX: -145 * DEG, maxX: 10 * DEG, minY: -85 * DEG, maxY: 85 * DEG, minZ: -20 * DEG, maxZ: 145 * DEG },
  lHand: { minX: -75 * DEG, maxX: 75 * DEG, minY: -35 * DEG, maxY: 35 * DEG, minZ: -45 * DEG, maxZ: 45 * DEG },
  rHand: { minX: -75 * DEG, maxX: 75 * DEG, minY: -35 * DEG, maxY: 35 * DEG, minZ: -45 * DEG, maxZ: 45 * DEG },
  lThigh: { minX: -125 * DEG, maxX: 40 * DEG, minY: -45 * DEG, maxY: 45 * DEG, minZ: -55 * DEG, maxZ: 35 * DEG },
  rThigh: { minX: -125 * DEG, maxX: 40 * DEG, minY: -45 * DEG, maxY: 45 * DEG, minZ: -35 * DEG, maxZ: 55 * DEG },
  lShin: { minX: -10 * DEG, maxX: 145 * DEG, minY: -15 * DEG, maxY: 15 * DEG, minZ: -10 * DEG, maxZ: 10 * DEG },
  rShin: { minX: -10 * DEG, maxX: 145 * DEG, minY: -15 * DEG, maxY: 15 * DEG, minZ: -10 * DEG, maxZ: 10 * DEG },
  lFoot: { minX: -45 * DEG, maxX: 55 * DEG, minY: -25 * DEG, maxY: 25 * DEG, minZ: -25 * DEG, maxZ: 25 * DEG },
  rFoot: { minX: -45 * DEG, maxX: 55 * DEG, minY: -25 * DEG, maxY: 25 * DEG, minZ: -25 * DEG, maxZ: 25 * DEG },
  lToe: { minX: -45 * DEG, maxX: 65 * DEG, minY: -10 * DEG, maxY: 10 * DEG, minZ: -10 * DEG, maxZ: 10 * DEG },
  rToe: { minX: -45 * DEG, maxX: 65 * DEG, minY: -10 * DEG, maxY: 10 * DEG, minZ: -10 * DEG, maxZ: 10 * DEG },
};

export function clampBoneRotation(boneName: string, euler: THREE.Euler): THREE.Euler {
  let spec = BONE_ROM_LIMITS[boneName];
  if (
    !spec &&
    (boneName.includes('Thumb') ||
      boneName.includes('Index') ||
      boneName.includes('Middle') ||
      boneName.includes('Ring') ||
      boneName.includes('Pinky'))
  ) {
    spec = { minX: -105 * DEG, maxX: 30 * DEG, minY: -35 * DEG, maxY: 35 * DEG, minZ: -105 * DEG, maxZ: 105 * DEG };
  } else if (!spec) {
    if (boneName.startsWith('tail') || boneName.startsWith('coil') || boneName.startsWith('fin') || boneName.startsWith('tentacle')) {
      spec = { minX: -75 * DEG, maxX: 75 * DEG, minY: -75 * DEG, maxY: 75 * DEG, minZ: -60 * DEG, maxZ: 60 * DEG };
    } else if (boneName.startsWith('wing')) {
      spec = { minX: -65 * DEG, maxX: 65 * DEG, minY: -85 * DEG, maxY: 85 * DEG, minZ: -110 * DEG, maxZ: 110 * DEG };
    } else if (boneName.startsWith('extraArm')) {
      spec = { minX: -155 * DEG, maxX: 60 * DEG, minY: -90 * DEG, maxY: 90 * DEG, minZ: -135 * DEG, maxZ: 135 * DEG };
    } else if (boneName.startsWith('taur') || boneName.startsWith('spiderLeg') || boneName.startsWith('abdomen')) {
      spec = { minX: -95 * DEG, maxX: 95 * DEG, minY: -55 * DEG, maxY: 55 * DEG, minZ: -75 * DEG, maxZ: 75 * DEG };
    } else if (boneName === 'lumbarFlex' || boneName.startsWith('ribCage')) {
      spec = { minX: -25 * DEG, maxX: 35 * DEG, minY: -30 * DEG, maxY: 30 * DEG, minZ: -25 * DEG, maxZ: 25 * DEG };
    }
  }
  if (!spec) return euler;
  euler.x = Math.max(spec.minX, Math.min(spec.maxX, euler.x));
  euler.y = Math.max(spec.minY, Math.min(spec.maxY, euler.y));
  euler.z = Math.max(spec.minZ, Math.min(spec.maxZ, euler.z));
  return euler;
}

export interface MuscleActivationMap {
  orbicularisOris: number;
  buccinator: number;
  masseter: number;
  zygomaticus: number;
  frontalis: number;
  orbicularisOculi: number;
  genioglossus: number;
  pharyngealConstrictor: number;
  sternocleidomastoid: number;
  diaphragm: number;
  intercostals: number;
  rectusAbdominis: number;
  deltoidL: number;
  deltoidR: number;
  bicepsL: number;
  bicepsR: number;
  forearmFlexorsL: number;
  forearmFlexorsR: number;
  quadricepsL: number;
  quadricepsR: number;
  pectoralisL: number;
  pectoralisR: number;
  latissimusL: number;
  latissimusR: number;
  obliquesL: number;
  obliquesR: number;
  gluteusL: number;
  gluteusR: number;
  hamstringsL: number;
  hamstringsR: number;
  calvesL: number;
  calvesR: number;
  dorsalWingL: number;
  dorsalWingR: number;
  serpentineTrunk: number;
}

import { createExchangeModel, respiratoryPlan, type RespiratoryPlan } from './respiration';

export interface CirculatoryState {
  respiratory?: RespiratoryPlan;
  carbonDioxideLoad?: number;
  coolantHeat?: number;
  heartRateBpm: number;
  pulsePhase: number;
  pulseWave: number;
  respirationRateBpm: number;
  respirationPhase: number;
  breathDepth: number;
  bloodOxygenPct: number;
  facePerfusion: number;
  lipPerfusion: number;
  cheekFlush: number;
  neckPerfusion: number;
  handPerfusion: number;
}

export interface CavityTelemetry {
  apertureWidthMm: number;
  apertureHeightMm: number;
  lipSealTension: number;
  buccalPressure: number;
  pharynxDiameterMm: number;
  propWidthMm: number;
  propHeightMm: number;
  propInsertionMm: number;
  visemeId: string;
}

export interface AnatomyLandmarkTelemetry {
  jawTmj: [number, number, number];
  hyoid: [number, number, number];
  palateSoft: [number, number, number];
  uvula: [number, number, number];
  pharynxLumen: [number, number, number];
}

export interface AnatomyTelemetry {
  boneCount: number;
  boneNames: string[];
  muscles: MuscleActivationMap;
  circulatory: CirculatoryState;
  cavity: CavityTelemetry;
  landmarks: AnatomyLandmarkTelemetry;
}

export interface PhysiologyStepInput {
  boneNames: string[];
  exertionPct: number;
  stressPct: number;
  flushOverride?: number;
  heartRateOverrideBpm?: number;
  breathDepthScale?: number;
  breathRateBpm?: number;
  breathPhase?: number;
  expression: string;
  bodyAction: string;
  jawOpen: number;
  lipOpen: number;
  lipPurse: number;
  cheekPuff: number;
  tongueOut: number;
  throatExpansion: number;
  swallowActive: boolean;
  blinkAmt: number;
  browsUp: number;
  armIkActiveR: boolean;
  armIkActiveL: boolean;
  gripLoadL: number;
  gripLoadR: number;
  propWidthMm: number;
  propHeightMm: number;
  propInsertionMm: number;
  visemeId: string;
  landmarks: AnatomyLandmarkTelemetry;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Realistic biphasic arterial waveform (systolic upstroke + dicrotic notch). */
export function evaluateArterialPulse(phase01: number): number {
  const p = ((phase01 % 1) + 1) % 1;
  const systolic = Math.exp(-Math.pow((p - 0.16) / 0.08, 2));
  const dicrotic = 0.42 * Math.exp(-Math.pow((p - 0.42) / 0.11, 2));
  return clamp(systolic + dicrotic, 0, 1);
}

export function createAnatomyPhysiologyEngine(plan = respiratoryPlan({}), previous?: CirculatoryState) {
  const exchange = createExchangeModel(previous?.respiratory?.dynamic && previous.respiratory.medium === plan.medium ? previous : undefined);
  const perfused = plan.medium === 'blood' && plan.pump !== 'none';
  let pulsePhase = 0;
  let respPhase = 0;
  let smoothHr = 68;
  let smoothResp = 14;
  let smoothFlush = 0.15;

  const muscles: MuscleActivationMap = {
    orbicularisOris: 0.08,
    buccinator: 0.06,
    masseter: 0.12,
    zygomaticus: 0.08,
    frontalis: 0.05,
    orbicularisOculi: 0.08,
    genioglossus: 0.05,
    pharyngealConstrictor: 0.1,
    sternocleidomastoid: 0.08,
    diaphragm: 0.25,
    intercostals: 0.2,
    rectusAbdominis: 0.14,
    deltoidL: 0.1,
    deltoidR: 0.1,
    bicepsL: 0.08,
    bicepsR: 0.08,
    forearmFlexorsL: 0.08,
    forearmFlexorsR: 0.08,
    quadricepsL: 0.22,
    quadricepsR: 0.22,
    pectoralisL: 0.1,
    pectoralisR: 0.1,
    latissimusL: 0.1,
    latissimusR: 0.1,
    obliquesL: 0.12,
    obliquesR: 0.12,
    gluteusL: 0.18,
    gluteusR: 0.18,
    hamstringsL: 0.18,
    hamstringsR: 0.18,
    calvesL: 0.16,
    calvesR: 0.16,
    dorsalWingL: 0.05,
    dorsalWingR: 0.05,
    serpentineTrunk: 0.08,
  };

  function step(dtSeconds: number, _elapsedSeconds: number, input: PhysiologyStepInput): AnatomyTelemetry {
    const dt = Number.isFinite(dtSeconds) ? clamp(dtSeconds, 0, 0.1) : 0;
    const ex = clamp(input.exertionPct / 100, 0, 1);
    const stress = clamp(input.stressPct / 100, 0, 1);

    const activityHrBoost =
      input.bodyAction === 'exercise'
        ? 58
        : input.bodyAction === 'run'
          ? 44
          : input.bodyAction === 'stretching'
            ? 20
            : input.bodyAction === 'walk'
              ? 14
              : input.bodyAction === 'eating-drinking' || input.bodyAction === 'talking'
                ? 8
                : 0;
    const targetHr =
      input.heartRateOverrideBpm !== undefined && input.heartRateOverrideBpm > 0
        ? clamp(input.heartRateOverrideBpm, 45, 190)
        : clamp(66 + ex * 68 + stress * 24 + activityHrBoost, 52, 185);
    smoothHr = plan.pump === 'none' ? 0 : lerp(smoothHr, targetHr, Math.min(1, dt * 3.5 + 0.05));

    const targetResp = clamp(12.5 + (smoothHr - 66) * 0.18, 10, 38);
    smoothResp =
      plan.exchange === 'none' || plan.exchange === 'diffuse'
        ? 0
        : (input.breathRateBpm ?? lerp(smoothResp, targetResp, Math.min(1, dt * 3.0 + 0.05)));

    pulsePhase = (pulsePhase + (dt * smoothHr) / 60) % 1;
    respPhase = smoothResp ? (input.breathPhase ?? (respPhase + (dt * smoothResp) / 60) % 1) : 0;
    const gases = plan.dynamic ? exchange(plan, dt, smoothResp, input.breathDepthScale ?? 1, ex) : undefined;
    const pulseWave = plan.pump === 'none' ? 0 : evaluateArterialPulse(pulsePhase);
    const breathWave = 0.5 - 0.5 * Math.cos(respPhase * Math.PI * 2);
    const breathDepth = !smoothResp ? 0 : clamp((0.28 + ex * 0.55) * (input.breathDepthScale ?? 1), 0.08, 1);

    const exprFlush = input.expression === 'blush' ? 0.55 : input.expression === 'strained' ? 0.35 : input.expression === 'happy' ? 0.18 : 0.08;
    const targetFlush =
      input.flushOverride !== undefined && input.flushOverride >= 0
        ? clamp(input.flushOverride, 0, 1)
        : clamp(exprFlush + ex * 0.48 + stress * 0.22 + (input.cheekPuff < -0.1 ? 0.12 : 0), 0.04, 1);
    smoothFlush = lerp(smoothFlush, targetFlush, Math.min(1, dt * 4 + 0.08));

    const pulseRipple = (pulseWave - 0.35) * 0.08;
    const facePerfusion = !perfused ? 0 : clamp(0.28 + smoothFlush * 0.65 + pulseRipple, 0, 1);
    const lipPerfusion = !perfused ? 0 : clamp(0.42 + smoothFlush * 0.45 + input.lipPurse * 0.12 + pulseRipple * 1.2, 0, 1);
    const cheekFlush = !perfused ? 0 : clamp(smoothFlush + pulseRipple * 0.9, 0, 1);
    const neckPerfusion = !perfused ? 0 : clamp(0.24 + smoothFlush * 0.5 + ex * 0.2 + pulseRipple * 0.8, 0, 1);
    const handPerfusion = !perfused ? 0 : clamp(0.25 + ex * 0.45 + Math.max(input.gripLoadL, input.gripLoadR) * 0.18 + pulseRipple * 0.7, 0, 1);

    const targetMuscles: MuscleActivationMap = {
      orbicularisOris: clamp(0.08 + input.lipPurse * 0.82 + (input.lipOpen === 0 ? 0.25 : 0) + (input.propInsertionMm > 0 ? 0.45 : 0), 0, 1),
      buccinator: clamp(0.06 + Math.abs(input.cheekPuff) * 0.85 + input.lipPurse * 0.25, 0, 1),
      masseter: clamp(0.1 + (1 - input.jawOpen) * 0.2 + (input.swallowActive ? 0.45 : 0) + (input.bodyAction === 'eating-drinking' ? 0.35 : 0), 0, 1),
      zygomaticus: clamp(input.expression === 'happy' ? 0.78 : input.expression === 'blush' ? 0.35 : 0.06, 0, 1),
      frontalis: clamp(0.05 + input.browsUp * 0.82, 0, 1),
      orbicularisOculi: clamp(0.06 + input.blinkAmt * 0.85 + (input.expression === 'happy' ? 0.28 : 0), 0, 1),
      genioglossus: clamp(0.06 + Math.max(0, input.tongueOut) * 0.85 + (input.swallowActive ? 0.65 : 0), 0, 1),
      pharyngealConstrictor: clamp(0.08 + (input.swallowActive ? 0.92 : Math.abs(input.throatExpansion) * 0.65), 0, 1),
      sternocleidomastoid: clamp(0.08 + ex * 0.45 + (input.swallowActive ? 0.35 : 0) + (input.jawOpen > 0.55 ? 0.25 : 0), 0, 1),
      diaphragm: clamp(0.18 + breathWave * breathDepth * 0.78, 0, 1),
      intercostals: clamp(0.15 + breathWave * breathDepth * 0.68 + ex * 0.22, 0, 1),
      rectusAbdominis: clamp(0.12 + ex * 0.52 + (input.bodyAction === 'exercise' ? 0.35 : 0), 0, 1),
      deltoidL: clamp(
        0.08 + (input.armIkActiveL ? 0.48 : 0) + (input.bodyAction === 'stretching' || input.bodyAction === 'exercise' ? 0.55 : 0),
        0,
        1,
      ),
      deltoidR: clamp(
        0.08 + (input.armIkActiveR ? 0.55 : 0) + (input.bodyAction === 'stretching' || input.bodyAction === 'exercise' ? 0.55 : 0),
        0,
        1,
      ),
      bicepsL: clamp(0.06 + input.gripLoadL * 0.35 + (input.armIkActiveL ? 0.42 : 0) + (input.bodyAction === 'exercise' ? 0.45 : 0), 0, 1),
      bicepsR: clamp(0.06 + input.gripLoadR * 0.35 + (input.armIkActiveR ? 0.62 : 0) + (input.bodyAction === 'exercise' ? 0.45 : 0), 0, 1),
      forearmFlexorsL: clamp(0.06 + input.gripLoadL * 0.85, 0, 1),
      forearmFlexorsR: clamp(0.06 + input.gripLoadR * 0.85 + (input.armIkActiveR ? 0.35 : 0), 0, 1),
      quadricepsL: clamp(
        input.bodyAction === 'seated'
          ? 0.14
          : input.bodyAction === 'run'
            ? 0.88
            : input.bodyAction === 'exercise'
              ? 0.82
              : input.bodyAction === 'walk'
                ? 0.56
                : input.bodyAction === 'dance'
                  ? 0.48
                  : 0.24,
        0,
        1,
      ),
      quadricepsR: clamp(
        input.bodyAction === 'seated'
          ? 0.14
          : input.bodyAction === 'run'
            ? 0.88
            : input.bodyAction === 'exercise'
              ? 0.82
              : input.bodyAction === 'walk'
                ? 0.56
                : input.bodyAction === 'dance'
                  ? 0.48
                  : 0.24,
        0,
        1,
      ),
      pectoralisL: clamp(
        0.1 + (input.armIkActiveL ? 0.36 : 0) + (input.bodyAction === 'exercise' || input.bodyAction === 'hugging' ? 0.45 : 0),
        0,
        1,
      ),
      pectoralisR: clamp(
        0.1 + (input.armIkActiveR ? 0.36 : 0) + (input.bodyAction === 'exercise' || input.bodyAction === 'hugging' ? 0.45 : 0),
        0,
        1,
      ),
      latissimusL: clamp(0.1 + ex * 0.38 + (input.bodyAction === 'exercise' || input.bodyAction === 'stretching' ? 0.42 : 0), 0, 1),
      latissimusR: clamp(0.1 + ex * 0.38 + (input.bodyAction === 'exercise' || input.bodyAction === 'stretching' ? 0.42 : 0), 0, 1),
      obliquesL: clamp(0.12 + ex * 0.4 + (input.bodyAction === 'dance' || input.bodyAction === 'turn' ? 0.35 : 0), 0, 1),
      obliquesR: clamp(0.12 + ex * 0.4 + (input.bodyAction === 'dance' || input.bodyAction === 'turn' ? 0.35 : 0), 0, 1),
      gluteusL: clamp(input.bodyAction === 'run' || input.bodyAction === 'exercise' ? 0.78 : input.bodyAction === 'walk' ? 0.46 : 0.16, 0, 1),
      gluteusR: clamp(input.bodyAction === 'run' || input.bodyAction === 'exercise' ? 0.78 : input.bodyAction === 'walk' ? 0.46 : 0.16, 0, 1),
      hamstringsL: clamp(input.bodyAction === 'run' || input.bodyAction === 'exercise' ? 0.76 : input.bodyAction === 'walk' ? 0.44 : 0.16, 0, 1),
      hamstringsR: clamp(input.bodyAction === 'run' || input.bodyAction === 'exercise' ? 0.76 : input.bodyAction === 'walk' ? 0.44 : 0.16, 0, 1),
      calvesL: clamp(input.bodyAction === 'run' ? 0.84 : input.bodyAction === 'walk' || input.bodyAction === 'dance' ? 0.48 : 0.14, 0, 1),
      calvesR: clamp(input.bodyAction === 'run' ? 0.84 : input.bodyAction === 'walk' || input.bodyAction === 'dance' ? 0.48 : 0.14, 0, 1),
      dorsalWingL: clamp(0.06 + ex * 0.55 + (input.bodyAction === 'stretching' || input.bodyAction === 'exercise' ? 0.35 : 0), 0, 1),
      dorsalWingR: clamp(0.06 + ex * 0.55 + (input.bodyAction === 'stretching' || input.bodyAction === 'exercise' ? 0.35 : 0), 0, 1),
      serpentineTrunk: clamp(0.1 + ex * 0.48 + (input.bodyAction === 'walk' || input.bodyAction === 'dance' ? 0.42 : 0), 0, 1),
    };

    const alpha = Math.min(1, dt * 10 + 0.15);
    (Object.keys(muscles) as (keyof MuscleActivationMap)[]).forEach((k) => {
      muscles[k] = lerp(muscles[k], targetMuscles[k], alpha);
    });

    const effectiveOpen = input.lipOpen >= 0 ? input.lipOpen : input.jawOpen;
    const apertureWidthMm = Math.max(input.propWidthMm, Number((44 * (1 - input.lipPurse * 0.45)).toFixed(1)));
    const apertureHeightMm = Math.max(input.propHeightMm, Number((effectiveOpen * (14 + input.jawOpen * 26)).toFixed(1)));
    const pharynxDiameterMm = Number((14 + clamp(input.throatExpansion, 0, 1) * 14 - (input.swallowActive ? 5 : 0)).toFixed(1));

    return {
      boneCount: input.boneNames.length,
      boneNames: input.boneNames,
      muscles: { ...muscles },
      circulatory: {
        heartRateBpm: Math.round(smoothHr),
        pulsePhase,
        pulseWave,
        respirationRateBpm: Number(smoothResp.toFixed(1)),
        respirationPhase: respPhase,
        breathDepth,
        respiratory: plan,
        bloodOxygenPct: plan.medium === 'blood' ? Number((gases?.oxygen ?? clamp(99 - ex * 1.5, 95, 100)).toFixed(1)) : 0,
        carbonDioxideLoad: plan.medium === 'blood' ? gases?.load : undefined,
        coolantHeat: plan.medium === 'coolant' ? gases?.heat : undefined,
        facePerfusion,
        lipPerfusion,
        cheekFlush,
        neckPerfusion,
        handPerfusion,
      },
      cavity: {
        apertureWidthMm,
        apertureHeightMm,
        lipSealTension: clamp(input.lipPurse * 0.6 + (input.propInsertionMm > 0 ? 0.45 : 0), 0, 1),
        buccalPressure: clamp(input.cheekPuff, -1, 1),
        pharynxDiameterMm,
        propWidthMm: Number(input.propWidthMm.toFixed(1)),
        propHeightMm: Number(input.propHeightMm.toFixed(1)),
        propInsertionMm: Number(input.propInsertionMm.toFixed(1)),
        visemeId: input.visemeId,
      },
      landmarks: input.landmarks,
    };
  }

  return { step };
}
