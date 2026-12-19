import type { RigPalette } from '@lifesim/bundled';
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
  neckGirth: number;
  neckLength: number;
  hand: number;
  foot: number;
  armGirth: number;
  calf: number;
  definition: number;
}

/** Full-anime targets (amount 1): a modern anime-game adult, about 7 heads tall. */
export const ANIME_PROPORTION_TARGETS: Readonly<StyledProportionTargets> = {
  head: 1.2,
  leg: 1.08,
  torso: 0.97,
  neckGirth: 0.82,
  neckLength: 1.04,
  hand: 0.88,
  foot: 0.84,
  armGirth: 0.94,
  calf: 0.95,
  definition: 0.5,
};

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 0 for realistic styles, 1 for full anime. */
export function animeProportionAmount(profile: Pick<RigStyleProfile, 'stylization'>): number {
  return smoothstep(0.1, 1, profile.stylization);
}

/**
 * Whether a rig shapes its body for the art style when the build does not say (Rig3DBuildOptions.styledProportions).
 * On: every fitted part (hair, footwear, bionic panels, seat and recline supports) follows the shaped body. Realistic
 * styles (stylization ≤ 0.1) keep the character's own proportions. Render-only: nothing shaped is saved.
 */
export const STYLED_PROPORTIONS_BY_DEFAULT = true;

/**
 * The palette a rig builds its body from. Anything that evaluates the same character's body outside the rig (saved
 * skin marks, previews, tests) uses this so both agree on one shape per style.
 */
export function bodyPaletteForStyle<P extends Partial<RigPalette>>(
  pal: P,
  profile: Pick<RigStyleProfile, 'stylization'>,
  shaped = STYLED_PROPORTIONS_BY_DEFAULT,
): P & Partial<RigPalette> {
  return shaped ? styledProportions(pal, profile) : pal;
}

/** The palette with this style's body proportions folded in. Returns the same object when nothing changes. */
export function styledProportions<P extends Partial<RigPalette>>(pal: P, profile: Pick<RigStyleProfile, 'stylization'>): P & Partial<RigPalette> {
  const a = animeProportionAmount(profile);
  if (a <= 1e-3) return pal;
  const T = ANIME_PROPORTION_TARGETS;
  const mix = (target: number) => 1 + (target - 1) * a;
  const pct = (v: number | undefined, target: number) => (v ?? 100) * mix(target);
  return {
    ...pal,
    headScale: (pal.headScale ?? 1) * mix(T.head),
    legLenScale: (pal.legLenScale ?? 1) * mix(T.leg),
    torsoLenScale: (pal.torsoLenScale ?? 1) * mix(T.torso),
    armScale: (pal.armScale ?? 1) * mix(T.armGirth),
    neckPct: pct(pal.neckPct, T.neckGirth),
    neckLenPct: pct(pal.neckLenPct, T.neckLength),
    handPct: pct(pal.handPct, T.hand),
    footPct: pct(pal.footPct, T.foot),
    calfPct: pct(pal.calfPct, T.calf),
    deltoidPct: (pal.deltoidPct ?? 0) * mix(T.definition),
    backTonePct: (pal.backTonePct ?? 0) * mix(T.definition),
  };
}
