import type { MakeupConfig, RigPalette } from '@lifesim/bundled';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import type { FullAnimationInput } from '../rig3d/rig3d-types';
import { rig2DAttachmentHooksOf } from './mod-hooks';

const isNone = (v: string | undefined | null) => !v || v === 'none';

const THREE_D_ONLY_LOOPS = new Set(['cast-ward', 'grimoire', 'mimic-surprise']);

export interface PuppetCapabilityOptions {
  /** Active makeup config overriding `palette.makeupConfig`. */
  makeup?: MakeupConfig | null;
  /** Active animation state (3D-only spell props fall back cleanly). */
  animationState?: Partial<FullAnimationInput> | null;
  /** True when the live 3D rig currently has visible surface or ballistic fluids. */
  hasActiveFluids?: boolean;
  /**
   * `'studio'` allows species layers that the Studio 2D puppet draws (kemonomimi, tails, wings, quadrupeds).
   * `'sprite'` applies the stricter baked sprite contract (biped human clothed only).
   */
  surface?: 'studio' | 'sprite';
}

function hasActiveMakeup(makeup: MakeupConfig | null | undefined): boolean {
  if (!makeup) return false;
  // `'none'` and default `'natural'` (bare lip/cheek tint) are already represented by the 2D puppet's base face painters.
  // Only stylized/glam makeup presets or explicit dramatic overrides require flat-from-3D fallback.
  if (makeup.style && makeup.style !== 'none' && makeup.style !== 'natural') return true;
  if (makeup.eyeshadowIntensity && makeup.eyeshadowIntensity > 0.25) return true;
  if (makeup.eyelinerStyle && makeup.eyelinerStyle !== 'none' && makeup.eyelinerStyle !== 'tightline') return true;
  if (makeup.lipIntensity && makeup.lipIntensity > 0.55) return true;
  if (makeup.lipGloss && makeup.lipGloss > 0.45) return true;
  if (makeup.blushIntensity && makeup.blushIntensity > 0.35) return true;
  if (makeup.highlighterIntensity && makeup.highlighterIntensity > 0.25) return true;
  return false;
}

function hasActiveNailFinish(finish: string | undefined | null): boolean {
  if (!finish) return false;
  return finish !== 'natural' && finish !== 'none';
}

/**
 * Returns every 3D feature on this character that the 2D puppet cannot faithfully draw yet.
 * When non-empty, callers fall back coherently for the **whole character** to flat-from-3D in the same art style.
 */
export function puppetUnsupportedFeatures(palette: RigPalette, opts: PuppetCapabilityOptions = {}): string[] {
  const surface = opts.surface ?? 'sprite';
  const plan = resolveBodyPlanDescriptor(palette);
  const reasons: string[] = [];

  if (surface === 'sprite') {
    if (plan.lowerBody !== 'biped') reasons.push(`lowerBody:${plan.lowerBody}`);
    if (plan.wingPairs > 0) reasons.push('wings');
    if (plan.tailChain !== 'none') reasons.push('tail');
    if (plan.headMorph !== 'human') reasons.push(`headMorph:${plan.headMorph}`);
    if (plan.surfaceMedium !== 'skin') reasons.push(`surfaceMedium:${plan.surfaceMedium}`);
    if (palette.speciesModel && palette.speciesModel !== 'human') reasons.push(`species:${palette.speciesModel}`);
    if (palette.dressState !== 'clothed') reasons.push(`dressState:${palette.dressState}`);
  }

  if (!isNone(palette.mobilityAid)) reasons.push(`mobilityAid:${palette.mobilityAid}`);
  if (plan.armPairs !== 1) reasons.push(`armPairs:${plan.armPairs}`);
  if (palette.wornBag) reasons.push('wornBag');
  if (palette.wornHeadwear) reasons.push('wornHeadwear');
  if (palette.headphones) reasons.push('headphones');
  if (palette.glasses || !isNone(palette.glassesStyle)) reasons.push('glasses');
  if (!isNone(palette.earrings)) reasons.push('earrings');
  if (palette.customBodyLayers?.length) {
    const hasStudio2DHooks = surface === 'studio' && rig2DAttachmentHooksOf({ actorAge: palette.age }).length > 0;
    const unhandledLayers = palette.customBodyLayers.filter((layer) => !(hasStudio2DHooks && layer?.handledByRig2D));
    if (unhandledLayers.length) reasons.push('customBodyLayers');
  }
  if (palette.skinMarks?.length) reasons.push('skinMarks');

  const activeMakeup = opts.makeup !== undefined ? opts.makeup : palette.makeupConfig;
  if (hasActiveMakeup(activeMakeup)) reasons.push('makeup');
  if (hasActiveNailFinish(palette.fingernails) || hasActiveNailFinish(palette.toenails)) reasons.push('nails');

  const extra = palette as RigPalette & Record<string, unknown>;
  for (const key of [
    'leftForearm',
    'rightForearm',
    'leftLowerLeg',
    'rightLowerLeg',
    'leftArmSlot',
    'rightArmSlot',
    'leftLegSlot',
    'rightLegSlot',
    'handsSlot',
    'feetSlot',
    'torsoChassisSlot',
    'spineExoskeletonSlot',
  ]) {
    if (!isNone(typeof extra[key] === 'string' ? (extra[key] as string) : undefined)) reasons.push(key);
  }

  const custom = palette.customAnatomy;
  if (custom) {
    if (!isNone(typeof custom.geneticHornStyle === 'string' ? custom.geneticHornStyle : undefined)) reasons.push('geneticHornStyle');
    if (custom.geneticGills === true) reasons.push('geneticGills');
    if (custom.geneticDorsalNodes === true) reasons.push('geneticDorsalNodes');
    if (typeof custom.bioluminescentVeinsPct === 'number' && custom.bioluminescentVeinsPct > 0) reasons.push('bioluminescentVeins');
  }

  const bodyLoop = opts.animationState?.bodyLoop;
  if (bodyLoop && THREE_D_ONLY_LOOPS.has(bodyLoop)) reasons.push(`loop:${bodyLoop}`);
  if (opts.hasActiveFluids) reasons.push('fluids');

  return reasons;
}

/** True when the 2D puppet can faithfully draw every visible feature of this character. */
export function puppetDrawsCharacter(palette: RigPalette, opts: PuppetCapabilityOptions = {}): boolean {
  return puppetUnsupportedFeatures(palette, opts).length === 0;
}
