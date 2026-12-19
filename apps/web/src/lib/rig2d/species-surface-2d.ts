import { SPECIES_PIGMENTS, type RigPalette } from '@lifesim/bundled';
import { computeTopologyMetrics, resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { mixHexColors } from './anime-style-helpers';

/**
 * What the 2D drawing paints as "skin" and wears on its feet, from the same rules the 3D rig uses, so a species looks
 * the same in both: a slime's gel tint and a skeleton's bone replace the human tone the palette may still carry, and
 * feet that can't take shoes (paws, hooves, talons) go bare like the 3D digitigrade foot.
 */
export type FootKind = 'shoe' | 'bare' | 'paw' | 'hoof' | 'talon';

// The same species lists as the 3D digitigrade foot (species-model-builder).
const HOOVES = new Set(['satyr', 'deer', 'anthro-equine', 'anthro-bovine']);
const TALONS = new Set(['kobold', 'harpy-avian', 'anthro-avian', 'dragonkin', 'lizardfolk-reptilian']);

export function footKindFor(p: RigPalette): FootKind {
  const plan = resolveBodyPlanDescriptor(p);
  if (!computeTopologyMetrics(plan).clothingFootwearSupported) {
    if (plan.lowerBody !== 'digitigrade') return 'bare';
    const id = plan.speciesId ?? p.speciesModel ?? '';
    return HOOVES.has(id) ? 'hoof' : TALONS.has(id) ? 'talon' : 'paw';
  }
  if (p.dressState === 'uncensored' || p.dressState === 'basewear' || p.shoeStyle === 'barefoot' || p.shoeLayer === 'removed') return 'bare';
  return 'shoe';
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function linearRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6).padEnd(6, '0'), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}
function hexOf([r, g, b]: readonly number[]): string {
  const byte = (v: number) =>
    Math.round(Math.max(0, Math.min(1, toSrgb(Math.max(0, Math.min(1, v))))) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${byte(r!)}${byte(g!)}${byte(b!)}`;
}

// Heritage signatures, as in procedural-anime-rig (kind, strength): 1 decay, 2 bark, 3 fungal, 4 pallor.
const HERITAGE: Partial<Record<string, readonly [number, number]>> = {
  zombie: [1, 1],
  ghoul: [1, 0.65],
  plantfolk: [2, 0.8],
  dryad: [2, 1],
  mushroom: [3, 1],
  vampire: [4, 1],
};
type Rgb = [number, number, number];
const mixRgb = (a: Rgb, b: readonly number[], t: number): Rgb => [a[0] + (b[0]! - a[0]) * t, a[1] + (b[1]! - a[1]) * t, a[2] + (b[2]! - a[2]) * t];
const luma = ([r, g, b]: Rgb) => r * 0.299 + g * 0.587 + b * 0.114;

/** The heritage signature as one flat colour: the 3D shader's cast without its noise (blotches at their average). */
function heritageTint(rgb: Rgb, kind: number, strength: number, part: 'face' | 'body'): Rgb {
  const lum = luma(rgb);
  if (kind === 1) {
    const dead = [0.4, 0.47, 0.36].map((v) => v * (lum * 0.7 + 0.25));
    const cast = mixRgb(rgb, dead, 0.8 * strength);
    return mixRgb(cast, [cast[0] * 0.55, cast[1] * 0.42, cast[2] * 0.52], 0.1 * strength);
  }
  if (kind === 2) {
    // Bark covers the body and limbs; the face keeps its skin with a green cast.
    if (part === 'face') return mixRgb(rgb, [rgb[0] * 0.82, rgb[1], rgb[2] * 0.74], 0.6 * strength);
    const bark = [0.29, 0.26, 0.135].map((v) => v * (0.6 + lum * 0.5));
    return mixRgb(rgb, bark, 0.85 * strength).map((v) => v * (1 - 0.2 * strength)) as Rgb;
  }
  if (kind === 3) return mixRgb(rgb, [rgb[0] * 0.92, rgb[1] * 0.78, rgb[2] * 0.84], 0.7 * strength);
  const pale = [lum * 0.95 * 1.12 + 0.04, lum * 0.97 * 1.12 + 0.04, lum * 1.04 * 1.12 + 0.05];
  return mixRgb(rgb, pale, 0.55 * strength);
}

/**
 * The colour the drawing paints bare skin, matching the 3D skin shader's surface tints. `part` 'body' is for hands
 * and limbs, where a bark heritage shows in full; the face keeps a lighter cast.
 */
export function drawnSkin(p: RigPalette, part: 'face' | 'body' = 'face'): string {
  const plan = resolveBodyPlanDescriptor(p);
  if (plan.speciesId === 'skeleton' || p.speciesModel === 'skeleton') return p.speciesPigment?.base ?? SPECIES_PIGMENTS.skeleton.base;
  const heritage = HERITAGE[p.speciesModel ?? ''];
  if (heritage) return hexOf(heritageTint(linearRgb(p.skin), heritage[0], heritage[1], part));
  const gel = plan.surfaceMedium === 'translucent-gel' || plan.lowerBody === 'gelatinous';
  if (!gel) return p.skin;
  const [r, g, b] = linearRgb(p.skin);
  // universal-human-material: jelly mixes toward magenta, other gels take a cyan tint over the base colour.
  if (p.speciesModel === 'jelly') return hexOf([r + (0.43 - r) * 0.34, g + (0.033 - g) * 0.34, b + (0.34 - b) * 0.34]);
  return hexOf([r * 0.2 + 0.015, g * 0.85 + 0.18, b * 1.05 + 0.32]);
}

/** A skeleton's head is the skull the species layer draws: no face and no hair, as in 3D. */
export function drawsSkullHead(p: RigPalette): boolean {
  return p.speciesModel === 'skeleton' || resolveBodyPlanDescriptor(p).speciesId === 'skeleton';
}

/**
 * The palette with the drawn skin in place (and its shade kept in step), or the same palette when nothing changes.
 * The limb colour, when it differs (bark), is what drawnLimbSkin returns for the converted palette.
 */
export function withDrawnSkin(p: RigPalette): RigPalette {
  const skin = drawnSkin(p);
  if (skin === p.skin) return p;
  const limb = drawnSkin(p, 'body');
  const out = { ...p, skin, skinShade: mixHexColors(skin, '#000000', 0.14) };
  if (limb !== skin) limbSkins.set(out, limb);
  return out;
}
const limbSkins = new WeakMap<RigPalette, string>();

/** The colour of bare hands and limbs for a palette from withDrawnSkin (bark limbs), else its skin. */
export function drawnLimbSkin(p: RigPalette): string {
  return limbSkins.get(p) ?? p.skin;
}

/** Face countershading the 3D head paints (species-model-builder applySpeciesMarkings): top colour over a pale underside. */
export function faceCountershade(p: RigPalette): { top: string; under: string } | null {
  const head = resolveBodyPlanDescriptor(p).headMorph;
  const pale = mixHexColors('#fff2cf', p.skinShade ?? p.skin, 0.12);
  if (head === 'shark') return { top: '#567b94', under: pale };
  if (head === 'kobold') return { top: '#ae6151', under: pale };
  if (head === 'frog') return { top: '#669669', under: pale };
  return null;
}
