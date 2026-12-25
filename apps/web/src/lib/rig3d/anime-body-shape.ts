import { BODY_TYPE_LIMITS, type RigPalette } from '@lifesim/bundled';
import type { RigStyleProfile } from './style-profile';

/**
 * Art-style body proportions. Anime styles draw the same character with a larger head, longer legs,
 * a slimmer neck, smaller hands and feet, and softer muscle definition; realistic styles keep the
 * character's own proportions. The amount follows the style's stylization (0 editorial realism →
 * 1 soft anime cel), so custom styles land in between.
 *
 * It multiplies the character's own proportion fields instead of replacing them, so species,
 * stature and slider choices keep their differences. Apply it once where a body is built
 * (the 3D rig and the 2D model sheet) so every consumer sees the same rest pose.
 */
export interface StyledProportionTargets {
  head: number;
  leg: number;
  torso: number;
  upperArmLen?: number;
  forearmLen?: number;
  neckGirth: number;
  neckLength: number;
  hand: number;
  foot: number;
  armGirth: number;
  calf: number;
  definition: number;
  shoulder?: number;
  /** Added to how far the shoulders slope, in percent. */
  shoulderSlope?: number;
  waist?: number;
  hip?: number;
  thigh?: number;
  /** Added to the rib cage's width, in percent. */
  ribs?: number;
  buildScale?: number;
  jawWidth?: number;
  chinLength?: number;
  eyeSize?: number;
}

export type StyledBodyProfileRef = Pick<RigStyleProfile, 'stylization'> & {
  renderStyleId?: string;
  theme?: string;
  bodyShapeAmount?: number;
  bodyTargets?: Readonly<StyledProportionTargets>;
  statureMultiplier?: number;
};

/**
 * Full-anime targets (amount 1): a slim neck, a bigger head, narrow shoulders and slender arms. The numbers sit where
 * jackets, straps and sleeves stay clear, walking feet stay put and hands meet what they hold. After a change, run the whole suite.
 */
export const ANIME_PROPORTION_TARGETS: Readonly<StyledProportionTargets> = {
  head: 1.27,
  leg: 1.07,
  torso: 0.97,
  neckGirth: 0.52,
  neckLength: 1.04,
  hand: 0.885,
  foot: 0.84,
  armGirth: 0.8,
  calf: 0.95,
  definition: 0.5,
  shoulder: 0.84,
};

/** Chibi targets (amount 1): petite super-deformed proportions (~3.5–4 heads tall, ~0.68× stature), softer jaw/chin, larger eyes & head. */
export const CHIBI_PROPORTION_TARGETS: Readonly<StyledProportionTargets> = {
  head: 1.56,
  leg: 0.56,
  torso: 0.64,
  upperArmLen: 0.62,
  forearmLen: 0.6,
  neckGirth: 0.72,
  neckLength: 0.74,
  hand: 0.9,
  foot: 0.96,
  armGirth: 0.9,
  calf: 0.92,
  definition: 0.1,
  buildScale: 0.8,
  jawWidth: 0.84,
  chinLength: 0.72,
  eyeSize: 1.24,
};

/** What each number of a body type is called here. */
const BODY_TARGETS: Readonly<Record<keyof typeof BODY_TYPE_LIMITS, keyof StyledProportionTargets>> = {
  head: 'head',
  legs: 'leg',
  torso: 'torso',
  upperArms: 'upperArmLen',
  forearms: 'forearmLen',
  neck: 'neckGirth',
  arms: 'armGirth',
  neckLength: 'neckLength',
  hands: 'hand',
  feet: 'foot',
  calves: 'calf',
  thighs: 'thigh',
  shoulders: 'shoulder',
  waist: 'waist',
  hips: 'hip',
  definition: 'definition',
  shoulderSlope: 'shoulderSlope',
  ribs: 'ribs',
};

/** A body type's plain numbers as proportions. Whatever it leaves out stays the person's own. */
export function targetsOfBody(shape: Readonly<Record<string, number>>): StyledProportionTargets {
  const out: StyledProportionTargets = {
    head: 1,
    leg: 1,
    torso: 1,
    neckGirth: 1,
    neckLength: 1,
    hand: 1,
    foot: 1,
    armGirth: 1,
    calf: 1,
    definition: 1,
  };
  for (const key of Object.keys(BODY_TARGETS) as (keyof typeof BODY_TARGETS)[]) {
    const v = shape[key];
    const [least, most] = BODY_TYPE_LIMITS[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[BODY_TARGETS[key]] = Math.min(most, Math.max(least, v));
  }
  return out;
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
}

/** 0 for realistic/illustrated explicit-0 styles, 1 for full anime or chibi. */
export function animeProportionAmount(profile: StyledBodyProfileRef): number {
  if (typeof profile.bodyShapeAmount === 'number') return clamp01(profile.bodyShapeAmount);
  return smoothstep(0.1, 1, profile.stylization);
}

/** What the body sliders allow. Clothes, seats and grips are fitted across this range. */
const FITTED = {
  shoulder: [0.78, 1.26],
  waist: [0.72, 1.35],
  hip: [0.78, 1.32],
  thigh: [0.76, 1.34],
  arm: [0.76, 1.32],
  slope: [-100, 100],
} as const;

/** A style may slim a slim person only as far as the sliders go. Someone already past that (a species, say) stays as they are. */
function fitted(own: number, styled: number, [least, most]: readonly [number, number]): number {
  return Math.min(Math.max(most, own), Math.max(Math.min(least, own), styled));
}

/** Deterministic key for rig and model-sheet caches so style/proportion changes always refresh geometry. */
export function bodyShapeCacheKey(profile: StyledBodyProfileRef): string {
  const a = animeProportionAmount(profile);
  const id = profile.renderStyleId ?? profile.theme ?? 'default';
  const T = profile.bodyTargets ?? ANIME_PROPORTION_TARGETS;
  const vals = [
    T.head,
    T.leg,
    T.torso,
    T.upperArmLen ?? 1,
    T.forearmLen ?? 1,
    T.neckGirth,
    T.neckLength,
    T.hand,
    T.foot,
    T.armGirth,
    T.calf,
    T.definition,
    T.shoulder ?? 1,
    T.waist ?? 1,
    T.hip ?? 1,
    T.thigh ?? 1,
    T.ribs ?? 0,
    T.shoulderSlope ?? 0,
    T.buildScale ?? 1,
    T.jawWidth ?? 1,
    T.chinLength ?? 1,
    T.eyeSize ?? 1,
    profile.statureMultiplier ?? 1,
  ]
    .map((n) => n.toFixed(3))
    .join(',');
  return `${id}:${a.toFixed(3)}:${vals}`;
}

/**
 * Whether a rig shapes its body for the art style when the build does not say (Rig3DBuildOptions.styledProportions).
 * On: every fitted part (hair, footwear, bionic panels, seat and recline supports) follows the shaped body. Realistic
 * styles (bodyShapeAmount = 0 or stylization ≤ 0.1) keep the character's own proportions. Render-only: nothing shaped is saved.
 */
export const STYLED_PROPORTIONS_BY_DEFAULT = true;

/**
 * The palette a rig builds its body from. Anything that evaluates the same character's body outside the rig (saved
 * skin marks, previews, tests) uses this so both agree on one shape per style.
 */
export function bodyPaletteForStyle<P extends Partial<RigPalette>>(
  pal: P,
  profile: StyledBodyProfileRef,
  shaped = STYLED_PROPORTIONS_BY_DEFAULT,
): P & Partial<RigPalette> {
  return shaped ? styledProportions(pal, profile) : pal;
}

/** The palette with this style's body proportions folded in. Returns the same object when nothing changes. */
export function styledProportions<P extends Partial<RigPalette>>(pal: P, profile: StyledBodyProfileRef): P & Partial<RigPalette> {
  const a = animeProportionAmount(profile);
  if (a <= 1e-3) return pal;
  const T = profile.bodyTargets ?? ANIME_PROPORTION_TARGETS;
  const mix = (target: number) => 1 + (target - 1) * a;
  const pct = (v: number | undefined, target: number) => (v ?? 100) * mix(target);
  const out: P & Partial<RigPalette> = {
    ...pal,
    headScale: (pal.headScale ?? 1) * mix(T.head),
    legLenScale: (pal.legLenScale ?? 1) * mix(T.leg),
    torsoLenScale: (pal.torsoLenScale ?? 1) * mix(T.torso),
    armScale: fitted(pal.armScale ?? 1, (pal.armScale ?? 1) * mix(T.armGirth), FITTED.arm),
    neckPct: pct(pal.neckPct, T.neckGirth),
    neckLenPct: pct(pal.neckLenPct, T.neckLength),
    handPct: pct(pal.handPct, T.hand),
    footPct: pct(pal.footPct, T.foot),
    calfPct: pct(pal.calfPct, T.calf),
    deltoidPct: (pal.deltoidPct ?? 0) * mix(T.definition),
    backTonePct: (pal.backTonePct ?? 0) * mix(T.definition),
  };
  if (T.upperArmLen !== undefined) out.upperArmLenPct = pct(pal.upperArmLenPct, T.upperArmLen);
  if (T.forearmLen !== undefined) out.forearmLenPct = pct(pal.forearmLenPct, T.forearmLen);
  if (T.shoulder !== undefined) out.shoulderScale = fitted(pal.shoulderScale ?? 1, (pal.shoulderScale ?? 1) * mix(T.shoulder), FITTED.shoulder);
  if (T.waist !== undefined) out.waistScale = fitted(pal.waistScale ?? 1, (pal.waistScale ?? 1) * mix(T.waist), FITTED.waist);
  if (T.hip !== undefined) out.hipScale = fitted(pal.hipScale ?? 1, (pal.hipScale ?? 1) * mix(T.hip), FITTED.hip);
  if (T.thigh !== undefined) out.thighScale = fitted(pal.thighScale ?? 1, (pal.thighScale ?? 1) * mix(T.thigh), FITTED.thigh);
  if (T.shoulderSlope !== undefined)
    out.shoulderSlopePct = fitted(pal.shoulderSlopePct ?? 0, (pal.shoulderSlopePct ?? 0) + T.shoulderSlope * a, FITTED.slope);
  if (T.ribs !== undefined) out.ribWidthPct = (pal.ribWidthPct ?? 0) + T.ribs * a;
  if (T.buildScale !== undefined) out.buildScale = (pal.buildScale ?? 1) * mix(T.buildScale);
  if (T.jawWidth !== undefined) out.jawWidthScale = (pal.jawWidthScale ?? 1) * mix(T.jawWidth);
  if (T.chinLength !== undefined) out.chinLengthScale = (pal.chinLengthScale ?? 1) * mix(T.chinLength);
  if (T.eyeSize !== undefined) out.eyeSizePct = pct(pal.eyeSizePct, T.eyeSize);
  return out;
}
