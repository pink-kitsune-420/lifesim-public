import type { ArtStyleRender, RigPalette } from '@lifesim/bundled';
import { styledProportions, type StyledProportionTargets } from '../rig3d/anime-body-shape';

/**
 * Super-deformed proportions for the Chibi look in 3D: a stocky caricature a little under four heads tall, with a big
 * head, short limbs and soft muscles. The body is built this way, so clothes, hair and poses all fit it. The neck is
 * long for its size only to keep the chin clear of the shoulders.
 */
export const SD_TARGETS: Readonly<StyledProportionTargets> = {
  head: 1.8,
  leg: 0.56,
  torso: 0.64,
  upperArmLen: 0.63,
  forearmLen: 0.61,
  neckGirth: 0.8,
  neckLength: 1.05,
  hand: 1.05,
  foot: 1,
  armGirth: 0.88,
  calf: 0.78,
  definition: 0,
  buildScale: 0.82,
  jawWidth: 1.05,
  chinLength: 0.9,
  eyeSize: 1.4,
};

/** Drawn this much larger, they stand about 1.45 m tall: enough to see over a counter in a world built for full-size people. */
export const SD_SCALE = 1.13;

/** The same character, super-deformed. Build the rig with `styledProportions: false`, or the art style shapes it again. */
export const sdPalette = (pal: RigPalette): RigPalette =>
  styledProportions(pal, { stylization: 1, bodyShapeAmount: 1, bodyTargets: SD_TARGETS }) as RigPalette;

/** Big eyes and a dot of a nose, whatever the art style. */
export const sdRender = (render: ArtStyleRender): ArtStyleRender => ({ ...render, eyeScale: Math.max(render.eyeScale, 1.5), nose: 'dot' });

/** How high the hips belong, in metres above the floor, when resting on furniture made for full-size people. */
const HIPS_AT: Readonly<Record<string, number>> = { seated: 0.54, lounging: 0.6, lying: 0.15, 'lying-reclined': 0.15, kneeling: 0.28 };

/** How far to raise someone with short legs so they rest on the seat, not in it. */
export function sdLift(bodyLoop: string, hipsAboveFloor: number): number {
  const at = HIPS_AT[bodyLoop];
  return at === undefined ? 0 : Math.max(0, at - hipsAboveFloor);
}
