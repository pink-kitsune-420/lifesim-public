import type { CharacterVisualSpec } from '@lifesim/bundled';

export type MotionStyle = NonNullable<CharacterVisualSpec['motionStyle']>;

const profiles = {
  authored: { expressionGain: 1, blinkLength: 0.16 },
  natural: { expressionGain: 0.84, blinkLength: 0.145 },
  exaggerated: { expressionGain: 1.24, blinkLength: 0.21 },
} as const;

export function motionProfile(style?: MotionStyle) {
  return profiles[style ?? 'authored'] ?? profiles.authored;
}

// Map a sinusoidal half-cycle back to elapsed progress. The quintic eases
// velocity and acceleration to zero at both reversals. The second curve
// holds the extremes longer, without changing the extrema or the beat.
export function gestureProgress(value: number, style?: MotionStyle): number {
  if (!style || style === 'authored') return value;
  const t = Math.acos(Math.min(1, Math.max(-1, 1 - 2 * value))) / Math.PI;
  const u = t * t * t * (10 + t * (6 * t - 15));
  return style === 'exaggerated' ? u * u * (3 - 2 * u) : u;
}
