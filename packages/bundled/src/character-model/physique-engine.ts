// 14-zone physiological training & body-fat visibility solver.
// Pure, deterministic, framework-free: converts CharacterVisualSpec baselines, live BodyConditioningMap
// levels/fatigue, PhysiqueState body fat %, and age into smooth regional hypertrophy & definition morphs.

import type { BodyConditioningMap, PhysiqueState } from '@lifesim/mod-core-life';
import type { CharacterVisualSpec } from '../procedural-art';

export type RigViewAngle = 'front' | 'three-quarter' | 'back';

export type TrainingPreviewFocus = 'balanced' | 'lifter' | 'runner' | 'martial';

export interface ResolvedPhysique {
  bodyFatPct: number;
  /** 0 (lean 14%) .. 1 (soft 36%) — drives curve rounding on cheeks, waist, hips, thighs. */
  softness: number;
  /** 0..1 — gates muscle striation & bone/tendon visibility based on bodyFatPct. */
  definitionVisibility: number;
  /** 0..1 — acute post-workout pump & skin flush from active zone fatigue (35..85). */
  pumpFlush: number;
  /** 0..1 — shoulder/spine upright posture alignment from upper-back + mobility + cardio. */
  postureLift: number;
  /** 0 (<38) .. 1 (>=68) — subtle facial/postural age maturity planes. */
  ageMaturity: number;
  regions: {
    delts: number;
    trapsLats: number;
    pecMass: number;
    pecDef: number;
    biceps: number;
    triceps: number;
    forearms: number;
    waistTaper: number;
    absDef: number;
    lowerBackDef: number;
    glutes: number;
    quads: number;
    hamstrings: number;
    calves: number;
  };
}

export interface ResolvePhysiqueInput {
  spec: Partial<CharacterVisualSpec>;
  conditioning?: BodyConditioningMap | null;
  physiqueState?: Pick<PhysiqueState, 'bodyFatPct' | 'locked'> | null;
  bodyFrame?: string;
  strengthSkill?: number;
  age?: number;
  /** Optional 0..100 Creator preview override to scrub Untrained -> Peak live. */
  trainingPreviewLevel?: number;
  trainingPreviewFocus?: TrainingPreviewFocus;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const clampRange = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

const FOCUS_WEIGHTS: Record<TrainingPreviewFocus, Record<string, number>> = {
  balanced: {},
  lifter: {
    chest: 1.15,
    shoulders: 1.15,
    'upper-back': 1.15,
    biceps: 1.15,
    triceps: 1.15,
    forearms: 1.05,
    abs: 1,
    'lower-back': 1.1,
    glutes: 1.05,
    quads: 1.1,
    hamstrings: 1.05,
    calves: 0.95,
    cardio: 0.7,
    mobility: 0.85,
  },
  runner: {
    chest: 0.72,
    shoulders: 0.78,
    'upper-back': 0.85,
    biceps: 0.7,
    triceps: 0.7,
    forearms: 0.72,
    abs: 1.05,
    'lower-back': 0.9,
    glutes: 1.12,
    quads: 1.15,
    hamstrings: 1.15,
    calves: 1.2,
    cardio: 1.25,
    mobility: 1.1,
  },
  martial: {
    chest: 0.98,
    shoulders: 1.12,
    'upper-back': 1.08,
    biceps: 0.95,
    triceps: 1.05,
    forearms: 1.12,
    abs: 1.18,
    'lower-back': 1.05,
    glutes: 1.02,
    quads: 1.08,
    hamstrings: 1.05,
    calves: 1.1,
    cardio: 1.15,
    mobility: 1.2,
  },
};

function zoneLevel(
  zoneId: string,
  baseTone: number,
  conditioning: BodyConditioningMap | null | undefined,
  previewLevel: number | undefined,
  focus: TrainingPreviewFocus,
): { level: number; fatigue: number } {
  if (typeof previewLevel === 'number' && Number.isFinite(previewLevel)) {
    const w = FOCUS_WEIGHTS[focus]?.[zoneId] ?? 1;
    return { level: clampRange(previewLevel * w, 0, 100), fatigue: previewLevel >= 75 ? 42 : 0 };
  }
  const st = conditioning?.[zoneId];
  if (st && typeof st.level === 'number') {
    // Blend starting muscleTonePct baseline gently with in-game zone progress (starts at 10 by default)
    const effective = Math.max(st.level, baseTone * 0.55 + (st.level - 10) * 0.75);
    return { level: clampRange(effective, 0, 100), fatigue: clampRange(st.fatigue ?? 0, 0, 100) };
  }
  return { level: clampRange(10 + baseTone * 0.65, 0, 100), fatigue: 0 };
}

/** Convert conditioning zones, baseline tone, body fat %, and acute fatigue into regional morph weights. */
export function resolvePhysique(input: ResolvePhysiqueInput): ResolvedPhysique {
  const { spec, conditioning, physiqueState, strengthSkill = 0, age = 26, trainingPreviewLevel, trainingPreviewFocus = 'balanced' } = input;

  const rawTone = Number(spec.muscleTonePct ?? 32);
  const baseTone = Number.isFinite(rawTone) ? clampRange(rawTone, 0, 100) : 32;
  const specBf = Number(spec.bodyFatPct ?? 22);
  const baseBf = Number.isFinite(specBf) ? clampRange(specBf, 10, 40) : 22;

  const rawBf = physiqueState?.bodyFatPct ?? baseBf;
  const z = (id: string) => zoneLevel(id, baseTone, conditioning, trainingPreviewLevel, trainingPreviewFocus);

  const cardio = z('cardio');
  const mobility = z('mobility');
  // In Studio preview, high cardio training slightly leans previewed body fat by up to -2.5%
  const previewBfDelta = typeof trainingPreviewLevel === 'number' ? -clamp01((cardio.level - 25) / 75) * 2.5 : 0;
  const bodyFatPct = clampRange(rawBf + previewBfDelta, 10, 40);

  const softness = clamp01((bodyFatPct - 14) / 22);
  const fatVisibilityGate = clamp01((30 - bodyFatPct) / 18);

  const chest = z('chest');
  const shoulders = z('shoulders');
  const upperBack = z('upper-back');
  const biceps = z('biceps');
  const triceps = z('triceps');
  const forearms = z('forearms');
  const abs = z('abs');
  const lowerBack = z('lower-back');
  const glutes = z('glutes');
  const quads = z('quads');
  const hamstrings = z('hamstrings');
  const calves = z('calves');

  const zoneArr = [chest, shoulders, upperBack, biceps, triceps, forearms, abs, lowerBack, glutes, quads, hamstrings, calves];
  const avgLevel = zoneArr.reduce((s, item) => s + item.level, 0) / zoneArr.length;
  const maxFatigue = Math.max(...zoneArr.map((item) => item.fatigue), cardio.fatigue);
  const pumpFlush = clamp01((maxFatigue - 28) / 52);

  // Convert 0..100 level (10 = untrained baseline) -> 0..1 hypertrophy score + subtle acute pump
  const skillBoost = clamp01((strengthSkill - 25) / 75) * 0.12;
  const massOf = (item: { level: number; fatigue: number }, scale = 1) => {
    const base = clamp01((item.level - 10) / 90) * scale;
    const pump = clamp01((item.fatigue - 30) / 55) * 0.08;
    return clamp01(base + skillBoost * 0.4 + pump);
  };
  const defOf = (item: { level: number }) => clamp01(fatVisibilityGate * Math.sqrt(clamp01(item.level / 100)));

  const definitionVisibility = clamp01(fatVisibilityGate * Math.sqrt(clamp01(avgLevel / 100)));
  const postureLift = clamp01((upperBack.level * 0.45 + mobility.level * 0.35 + cardio.level * 0.2 - 10) / 85);
  const ageMaturity = clamp01((age - 38) / 30);

  return {
    bodyFatPct,
    softness,
    definitionVisibility,
    pumpFlush,
    postureLift,
    ageMaturity,
    regions: {
      delts: massOf(shoulders),
      trapsLats: massOf(upperBack),
      pecMass: massOf(chest),
      pecDef: defOf(chest),
      biceps: massOf(biceps),
      triceps: massOf(triceps),
      forearms: massOf(forearms),
      waistTaper: clamp01((massOf(abs) * 0.6 + massOf(lowerBack) * 0.4) * (1 - softness * 0.55)),
      absDef: defOf(abs),
      lowerBackDef: defOf(lowerBack),
      glutes: massOf(glutes),
      quads: massOf(quads),
      hamstrings: massOf(hamstrings),
      calves: massOf(calves),
    },
  };
}
