import { formatBodyMeasure, formatHeight, type CharacterVisualSpec, type MeasurementUnit } from '@lifesim/bundled';

const UNIT_KEY = 'lifesim.units.v1';

export function loadMeasureUnit(): MeasurementUnit {
  if (typeof localStorage === 'undefined') return 'metric';
  try {
    return localStorage.getItem(UNIT_KEY) === 'imperial' ? 'imperial' : 'metric';
  } catch {
    return 'metric';
  }
}

export function saveMeasureUnit(unit: MeasurementUnit): MeasurementUnit {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(UNIT_KEY, unit);
    } catch {
      // Ignore storage quota / private sandbox errors.
    }
  }
  return unit;
}

export interface BodyProportionSlider {
  key:
    'heightPct' | 'buildPct' | 'shoulderPct' | 'chestPct' | 'waistPct' | 'hipPct' | 'torsoLenPct' | 'legLenPct' | 'armPct' | 'thighPct' | 'headPct';
  label: string;
  tier: 'core' | 'fine';
  min: number;
  max: number;
  baseCm?: number;
  isHeight?: boolean;
}

export const BODY_PROPORTION_SLIDERS: readonly BodyProportionSlider[] = [
  { key: 'heightPct', label: 'Height', tier: 'core', min: 82, max: 118, isHeight: true },
  { key: 'buildPct', label: 'Build / Weight', tier: 'core', min: 76, max: 132 },
  { key: 'chestPct', label: 'Chest / Bust Size', tier: 'core', min: 75, max: 135, baseCm: 92 },
  { key: 'waistPct', label: 'Waist Width', tier: 'core', min: 72, max: 135, baseCm: 76 },
  { key: 'hipPct', label: 'Hip Width', tier: 'core', min: 78, max: 132, baseCm: 96 },
  { key: 'shoulderPct', label: 'Shoulder Width', tier: 'fine', min: 78, max: 126, baseCm: 44 },
  { key: 'torsoLenPct', label: 'Torso Length', tier: 'fine', min: 84, max: 116, baseCm: 52 },
  { key: 'legLenPct', label: 'Leg Length / Inseam', tier: 'fine', min: 84, max: 116, baseCm: 80 },
  { key: 'armPct', label: 'Arm Thickness', tier: 'fine', min: 76, max: 132 },
  { key: 'thighPct', label: 'Thigh Thickness', tier: 'fine', min: 76, max: 134, baseCm: 56 },
  { key: 'headPct', label: 'Head Scale', tier: 'fine', min: 86, max: 114 },
];

export function formatSliderMeasure(spec: Partial<CharacterVisualSpec>, slider: BodyProportionSlider, unit: MeasurementUnit): string {
  const pct = Number(spec[slider.key] ?? 100);
  if (slider.isHeight) return `${formatHeight(pct, unit)} (${Math.round(pct)}%)`;
  if (slider.baseCm) return `${formatBodyMeasure(pct, slider.baseCm, unit)} (${Math.round(pct)}%)`;
  return `${Math.round(pct)}%`;
}
