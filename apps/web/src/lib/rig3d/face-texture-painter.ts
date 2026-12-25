import { masculineOf } from '../rig2d/anime-face-painters';
import * as THREE from 'three';
import {
  effectiveHairDensity,
  hairVisualStage,
  hexToRgb,
  mixHex,
  resolvePhysique,
  type CharacterRamps,
  type MakeupConfig,
  type RigPalette,
} from '@lifesim/bundled';

export function resolveMakeupConfig(pal: Pick<RigPalette, 'makeupStyle' | 'makeupConfig'>, ramps: CharacterRamps): Required<MakeupConfig> {
  const style = (pal.makeupConfig?.style ?? pal.makeupStyle ?? 'natural') as NonNullable<MakeupConfig['style']>;
  const presets: Record<NonNullable<MakeupConfig['style']>, Required<MakeupConfig>> = {
    none: {
      style: 'none',
      lipColor: mixHex(ramps.skin.blush, '#a64d54', 0.46),
      lipIntensity: 0.12,
      lipGloss: 0.15,
      eyeshadowColor: ramps.skin.subsurface,
      eyeshadowIntensity: 0,
      eyelinerStyle: 'none',
      blushColor: ramps.skin.blush,
      blushIntensity: 0.08,
      highlighterIntensity: 0,
    },
    natural: {
      style: 'natural',
      lipColor: mixHex(ramps.skin.blush, '#ae4f57', 0.54),
      lipIntensity: 0.48,
      lipGloss: 0.35,
      eyeshadowColor: ramps.skin.subsurface,
      eyeshadowIntensity: 0.18,
      eyelinerStyle: 'tightline',
      blushColor: ramps.skin.blush,
      blushIntensity: 0.24,
      highlighterIntensity: 0.15,
    },
    'soft-glam': {
      style: 'soft-glam',
      lipColor: mixHex(ramps.skin.blush, '#9e3548', 0.62),
      lipIntensity: 0.78,
      lipGloss: 0.62,
      eyeshadowColor: mixHex(ramps.skin.blush, '#8d505c', 0.48),
      eyeshadowIntensity: 0.48,
      eyelinerStyle: 'winged',
      blushColor: mixHex(ramps.skin.blush, '#d66a78', 0.4),
      blushIntensity: 0.42,
      highlighterIntensity: 0.45,
    },
    liner: {
      style: 'liner',
      lipColor: mixHex(ramps.skin.blush, '#ae4f57', 0.54),
      lipIntensity: 0.52,
      lipGloss: 0.4,
      eyeshadowColor: mixHex(ramps.skin.subsurface, '#7a5258', 0.25),
      eyeshadowIntensity: 0.26,
      eyelinerStyle: 'winged',
      blushColor: ramps.skin.blush,
      blushIntensity: 0.28,
      highlighterIntensity: 0.22,
    },
    'bold-liner': {
      style: 'bold-liner',
      lipColor: '#a83244',
      lipIntensity: 0.72,
      lipGloss: 0.45,
      eyeshadowColor: '#5e4252',
      eyeshadowIntensity: 0.52,
      eyelinerStyle: 'dramatic',
      blushColor: '#d46874',
      blushIntensity: 0.38,
      highlighterIntensity: 0.48,
    },
    'berry-glam': {
      style: 'berry-glam',
      lipColor: '#7d2241',
      lipIntensity: 0.88,
      lipGloss: 0.72,
      eyeshadowColor: '#7a3a58',
      eyeshadowIntensity: 0.58,
      eyelinerStyle: 'winged',
      blushColor: '#b9536e',
      blushIntensity: 0.44,
      highlighterIntensity: 0.52,
    },
    'peach-glow': {
      style: 'peach-glow',
      lipColor: '#cc6458',
      lipIntensity: 0.68,
      lipGloss: 0.76,
      eyeshadowColor: '#c97a63',
      eyeshadowIntensity: 0.42,
      eyelinerStyle: 'tightline',
      blushColor: '#df7c68',
      blushIntensity: 0.46,
      highlighterIntensity: 0.68,
    },
    editorial: {
      style: 'editorial',
      lipColor: '#631c2e',
      lipIntensity: 0.92,
      lipGloss: 0.82,
      eyeshadowColor: '#4a3b5e',
      eyeshadowIntensity: 0.72,
      eyelinerStyle: 'dramatic',
      blushColor: '#c2586c',
      blushIntensity: 0.5,
      highlighterIntensity: 0.78,
    },
  };
  const base = presets[style] ?? presets.natural;
  const ov = pal.makeupConfig;
  if (!ov) return base;
  return {
    style,
    lipColor: ov.lipColor ?? base.lipColor,
    lipIntensity: clamp01(ov.lipIntensity ?? base.lipIntensity),
    lipGloss: clamp01(ov.lipGloss ?? base.lipGloss),
    eyeshadowColor: ov.eyeshadowColor ?? base.eyeshadowColor,
    eyeshadowIntensity: clamp01(ov.eyeshadowIntensity ?? base.eyeshadowIntensity),
    eyelinerStyle: ov.eyelinerStyle ?? base.eyelinerStyle,
    blushColor: ov.blushColor ?? base.blushColor,
    blushIntensity: clamp01(ov.blushIntensity ?? base.blushIntensity),
    highlighterIntensity: clamp01(ov.highlighterIntensity ?? base.highlighterIntensity),
  };
}
import type { ArtStyleRender } from '@lifesim/images';
import { resolveEffectiveFaceArchetype, type RigStyleProfile } from './style-profile';
import { resolveBodyPlanDescriptor, type HeadMorphId } from './body-plan';
import { mouthTreatmentForHead, mouthTreatmentOf, muzzleByHead } from './muzzle-fit';

export function resolveLiner(pal: RigPalette, ramps: CharacterRamps, profile: Pick<RigStyleProfile, 'theme'>) {
  const arch = resolveEffectiveFaceArchetype(pal.faceArchetype, profile);
  const { eyelinerStyle: style } = resolveMakeupConfig(pal, ramps);
  const stylized = arch !== 'realistic';
  const bold = style === 'dramatic' || arch === 'sharp-cool';
  const winged = bold || style === 'winged' || arch === 'classic-90s';
  const base = style === 'dramatic' ? 4.2 : style === 'winged' ? 3.2 : style === 'tightline' ? 2.3 : 1.6;
  return {
    color: mixHex(ramps.hair.deepShade, '#120c10', style === 'dramatic' || stylized ? 0.92 : 0.78),
    opacity: style === 'none' ? (stylized ? 0.78 : 0.38) : style === 'dramatic' ? 0.94 : 0.84,
    width: base + (arch === 'soft-moe' || arch === 'classic-90s' ? 1.4 : arch === 'sharp-cool' ? 1 : stylized ? 0.7 : 0),
    wing: winged ? (bold ? 11 : 7) : 0,
    tick: arch === 'classic-90s' || arch === 'soft-moe',
    lift: winged ? (bold ? 6 : 3.2) : 0,
  };
}

export interface FacePaintOptions {
  fittedLiner?: boolean;
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  blinking?: boolean;
  exprOverride?: string;
  /**
   * The anime styles paint the puppet's eyes, brows and mouth onto the head (painted-face.ts), so the skin leaves out
   * its own lid creases and brows. The UV atlas still carries lip colour.
   */
  paintedFace?: boolean;
  inspectingMouth?: boolean;
}

export interface UniversalSkinLandmarks {
  lEyeCenter: [number, number];
  rEyeCenter: [number, number];
  lEyeInner: [number, number];
  lEyeOuter: [number, number];
  lEyeTop: [number, number];
  lEyeBot: [number, number];
  rEyeInner: [number, number];
  rEyeOuter: [number, number];
  rEyeTop: [number, number];
  rEyeBot: [number, number];
  lBrowInner: [number, number];
  lBrowArch: [number, number];
  lBrowOuter: [number, number];
  rBrowInner: [number, number];
  rBrowArch: [number, number];
  rBrowOuter: [number, number];
  noseTip: [number, number];
  noseBridge: [number, number];
  lipBorder?: [number, number][];
  mouthLeft: [number, number];
  mouthRight: [number, number];
  upperLipTop: [number, number];
  lowerLipBottom: [number, number];
  mouthCenter: [number, number];
  lCheek: [number, number];
  rCheek: [number, number];
  chinTip: [number, number];
  foreheadCenter: [number, number];
}

const DEFAULT_LANDMARKS: UniversalSkinLandmarks = {
  lEyeCenter: [0.589, 0.825],
  rEyeCenter: [0.411, 0.825],
  lEyeInner: [0.538, 0.822],
  lEyeOuter: [0.596, 0.827],
  lEyeTop: [0.563, 0.836],
  lEyeBot: [0.564, 0.816],
  rEyeInner: [0.462, 0.822],
  rEyeOuter: [0.404, 0.827],
  rEyeTop: [0.437, 0.836],
  rEyeBot: [0.436, 0.816],
  lBrowInner: [0.531, 0.856],
  lBrowArch: [0.573, 0.865],
  lBrowOuter: [0.616, 0.858],
  rBrowInner: [0.469, 0.856],
  rBrowArch: [0.427, 0.865],
  rBrowOuter: [0.384, 0.858],
  noseTip: [0.5, 0.77],
  noseBridge: [0.5, 0.822],
  mouthLeft: [0.604, 0.715],
  mouthRight: [0.396, 0.715],
  upperLipTop: [0.5, 0.737],
  lowerLipBottom: [0.487, 0.695],
  mouthCenter: [0.5, 0.73],
  lCheek: [0.648, 0.782],
  rCheek: [0.352, 0.782],
  chinTip: [0.5, 0.688],
  foreheadCenter: [0.5, 0.903],
};

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function drawSoftOval(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  edge = 'rgba(255,255,255,0)',
) {
  if (rx <= 0 || ry <= 0 || alpha <= 0.002) return;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(1, edge);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Whether this is bare human skin in a style with no drawing in it. */
function isRealSkin(opts: FacePaintOptions, profile?: RigStyleProfile): boolean {
  if (opts.paintedFace || !profile || opts.render.cel || (profile.painterlyStrength ?? 0) > 0.2) return false;
  if (resolveEffectiveFaceArchetype(opts.pal.faceArchetype, profile) !== 'realistic') return false;
  return mouthTreatmentOf(opts.pal, resolveBodyPlanDescriptor(opts.pal).headMorph) === 'human';
}

/** The same scatter every time, so a face doesn't change between paintings. */
function scatter(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * What stops skin looking like plastic: blood close under the cheeks, nose, chin and ears, a yellower forehead, thin
 * bluish skin below the eyes, a cooler jaw where a beard would grow, and uneven patches over all of it.
 */
function paintRealSkinTones(
  ctx: CanvasRenderingContext2D,
  ramps: CharacterRamps,
  at: Record<'lEye' | 'rEye' | 'lCheek' | 'rCheek' | 'nose' | 'mouth' | 'chin' | 'forehead', [number, number]>,
  beard: number,
) {
  const soft = (x: number, y: number, rx: number, ry: number, col: string, a: number) => drawSoftOval(ctx, x, y, rx, ry, col, a, col + '00');
  const blood = mixHex(ramps.skin.base, '#b8322f', 0.42);
  const golden = mixHex(ramps.skin.base, '#d9a24e', 0.35);
  const thin = mixHex(ramps.skin.base, '#6a4a70', 0.4);
  const next = scatter(7);
  for (const [cheek, side] of [
    [at.lCheek, 1],
    [at.rCheek, -1],
  ] as const) {
    soft(cheek[0] - side * 16, cheek[1] + 12, 74, 44, blood, 0.24);
    soft(cheek[0] - side * 34, cheek[1] + 12, 40, 26, blood, 0.1);
  }
  soft(at.nose[0], at.nose[1], 62, 30, blood, 0.24);
  soft(at.chin[0], at.chin[1] - 14, 34, 14, blood, 0.2);
  soft(at.forehead[0], at.forehead[1] + 10, 130, 34, golden, 0.26);
  for (const eye of [at.lEye, at.rEye]) {
    soft(eye[0], eye[1] + 14, 30, 9, thin, 0.34);
    soft(eye[0], eye[1] - 9, 32, 9, mixHex(blood, thin, 0.4), 0.3);
  }
  if (beard > 0) {
    const cool = mixHex(ramps.skin.base, '#4c5866', 0.5);
    soft(at.mouth[0], at.mouth[1] + 22, 100, 34, cool, 0.3 * beard);
    soft(at.mouth[0], at.mouth[1] - 16, 46, 9, cool, 0.3 * beard);
  }
  const [cx, top, bottom] = [at.nose[0], at.forehead[1] - 30, at.chin[1] + 20];
  for (let i = 0; i < 520; i++) {
    const r = 3 + next() ** 2 * 15;
    const col = [blood, golden, ramps.skin.highlight, ramps.skin.midShade][i % 4]!;
    soft(cx + (next() - 0.5) * 440, top + next() * (bottom - top), r * 1.5, r, col, 0.05 + next() * 0.08);
  }
}

/**
 * Paint a unified 1024x1024 sRGB skin atlas using exact landmark UV coordinates and full character context:
 * - Subtle anatomical planes (orbital recess, brow ridge, alar crease, nostril depth, philtrum, chin shadow)
 * - Context-driven realism (fatigue under-eye tone, hydration lip luster, exertion/blush warmth, age folds, follicle facial hair)
 * - Dedicated isolated oral-cavity patch strictly inside u=[0.01..0.22], v=[0.502..0.534]
 */
export function paintUniversalHumanSkinCanvas(
  canvas: HTMLCanvasElement,
  opts: FacePaintOptions,
  landmarks: UniversalSkinLandmarks = DEFAULT_LANDMARKS,
  profile?: RigStyleProfile,
): HTMLCanvasElement {
  const W = 1024;
  const H = 1024;
  const { pal, ramps, render: R, exprOverride } = opts;
  // Realistic skin is painted at twice the size: single brow hairs are thinner than a pixel otherwise.
  const real = isRealSkin(opts, profile);
  const fine = real ? 2 : 1;
  canvas.width = W * fine;
  canvas.height = H * fine;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(fine, fine);

  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const expr = exprOverride ?? pal.expression ?? 'calm';
  const makeup = resolveMakeupConfig(pal, ramps);
  const browShape = pal.browShape ?? 'soft-arch';
  // An animal snout or creature face: leathery/scale/skin-matched lips and brow instead of human lipstick.
  const facePlan = resolveBodyPlanDescriptor(pal).headMorph;
  const mouthTreatment = mouthTreatmentOf(pal, facePlan);
  const snout = mouthTreatment === 'snout';
  const beaked = mouthTreatment === 'beak';
  const creatureMouth = mouthTreatment === 'creature';
  const muzzleShape = muzzleByHead[facePlan]?.shape;
  const eyeShape = pal.eyeShape ?? 'almond';
  const beautyMark = pal.beautyMark ?? 'none';
  const scarStyle = pal.scarStyle ?? 'none';
  const poreStrength = profile?.poreStrength ?? (R.cel ? 0 : 0.35);
  const painterly = profile?.painterlyStrength ?? (R.texture > 0.25 ? 0.8 : 0);
  const faceArch = resolveEffectiveFaceArchetype(pal.faceArchetype, profile ?? { theme: R.cel ? 'soft-anime-cel' : 'semi-realistic-anime' });
  const isCleanAnime = R.nose === 'dot' || faceArch === 'soft-moe' || faceArch === 'classic-90s' || faceArch === 'modern-anime';
  const liner = resolveLiner(pal, ramps, profile ?? { theme: R.cel ? 'soft-anime-cel' : 'semi-realistic-anime' });

  const age = pal.age ?? 26;
  const energyPct = pal.energyPct ?? 75;
  const hydrationPct = pal.hydrationPct ?? 78;
  const exertionPct = pal.exertionPct ?? 15;
  const flushPct = clamp01(pal.flushPct ?? phys.pumpFlush);
  const tiredness = clamp01((50 - energyPct) / 42);
  const dryNorm = clamp01((68 - hydrationPct) / 55);
  const browSilver = clamp01((age - 50) / 28);

  const px = (uv: [number, number]): [number, number] => [uv[0] * W, (1 - uv[1]) * H];

  // 1. Unified seamless skin base across BOTH head and body zones (zero neck seam at v=0.50)
  ctx.fillStyle = ramps.skin.base;
  ctx.fillRect(0, 0, W, H);

  // Isolated dark oral-cavity patch strictly inside u=[0.01..0.22], v=[0.502..0.534]
  ctx.fillStyle = '#240c11';
  ctx.fillRect(W * 0.01, H * 0.466, W * 0.21, H * 0.032);

  // Head peripheral warmth
  const headSideGrad = ctx.createLinearGradient(0, 0, W, 0);
  headSideGrad.addColorStop(0.04, ramps.skin.subsurface);
  headSideGrad.addColorStop(0.24, ramps.skin.base);
  headSideGrad.addColorStop(0.5, ramps.skin.highlight);
  headSideGrad.addColorStop(0.76, ramps.skin.base);
  headSideGrad.addColorStop(0.96, ramps.skin.subsurface);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H * 0.455);
  ctx.clip();
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = headSideGrad;
  ctx.fillRect(0, 0, W, H * 0.455);
  ctx.restore();

  // Style-adaptive micro-grain or painterly brushwork
  ctx.save();
  if (painterly > 0.2) {
    for (let i = 0; i < 420; i++) {
      const gx = (((i * 397 + 19) % 1009) / 1009) * W;
      const gy = (((i * 613 + 73) % 1013) / 1013) * H;
      if (Math.abs(gy - H * 0.49) < 30) continue;
      ctx.fillStyle = i % 2 === 0 ? ramps.skin.highlight : ramps.skin.subsurface;
      ctx.globalAlpha = 0.055 * painterly;
      ctx.fillRect(gx, gy, 18, 6);
    }
  } else if (poreStrength > 0.05) {
    const count = Math.round(1400 + poreStrength * 2200);
    for (let i = 0; i < count; i++) {
      const gx = (((i * 397 + 19) % 1009) / 1009) * W;
      const gy = (((i * 613 + 73) % 1013) / 1013) * H;
      if (Math.abs(gy - H * 0.49) < 28) continue;
      ctx.fillStyle = i % 2 === 0 ? ramps.skin.highlight : ramps.skin.subsurface;
      ctx.globalAlpha = 0.02 + poreStrength * 0.028;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }
  ctx.restore();

  // Two throat islands meet at u=1 and u=0.17–0.31. A horizontal
  // gradient alone paints a wedge of temple colour into the throat.
  // Return to the same skin tone at both poles before the islands split.
  const rgb = hexToRgb(ramps.skin.base);
  const glaze = (a: number) => `rgba(${rgb.r},${rgb.g},${rgb.b},${a})`;
  const poles = ctx.createLinearGradient(0, 0, 0, H);
  poles.addColorStop(0.025, glaze(1));
  poles.addColorStop(0.062, glaze(0));
  poles.addColorStop(0.317, glaze(0));
  poles.addColorStop(0.398, glaze(1));
  ctx.fillStyle = poles;
  ctx.fillRect(0, 0, W, Math.ceil(H * 0.46));

  // 2. Body zone anatomical tonal gradients
  const frontCx = W * 0.25;
  const backCx = W * 0.75;
  drawSoftOval(ctx, frontCx, H * 0.575, W * 0.09, H * 0.032, ramps.skin.subsurface, 0.16);
  drawSoftOval(ctx, frontCx, H * 0.558, W * 0.055, H * 0.018, ramps.skin.highlight, 0.12);
  const tone = clamp01(phys.definitionVisibility * 0.85);
  if (tone > 0.05) {
    drawSoftOval(ctx, frontCx, H * 0.65, W * 0.045, H * 0.055, ramps.skin.midShade, tone * 0.1);
    drawSoftOval(ctx, backCx, H * 0.59, W * 0.075, H * 0.045, ramps.skin.midShade, tone * 0.1);
  }
  drawSoftOval(ctx, frontCx - W * 0.055, H * 0.81, W * 0.028, H * 0.032, ramps.skin.blush, 0.09);
  drawSoftOval(ctx, frontCx + W * 0.055, H * 0.81, W * 0.028, H * 0.032, ramps.skin.blush, 0.09);

  // 3. Facial 3-Color Zones & Sculptural Plane Depth
  const lEye = px(landmarks.lEyeCenter);
  const rEye = px(landmarks.rEyeCenter);
  const noseTip = px(landmarks.noseTip);
  const noseBridge = px(landmarks.noseBridge);
  const mouthC = px(landmarks.mouthCenter);
  const mouthL = px(landmarks.mouthLeft);
  const mouthR = px(landmarks.mouthRight);
  const upperLipTop = px(landmarks.upperLipTop);
  const lowerLipBot = px(landmarks.lowerLipBottom);
  const lCheek = px(landmarks.lCheek);
  const rCheek = px(landmarks.rCheek);
  const chinTip = px(landmarks.chinTip);
  const forehead = px(landmarks.foreheadCenter);

  // Forehead warm golden glow + subtle temple contour
  drawSoftOval(ctx, forehead[0], forehead[1] + 6, 125, 36, mixHex(ramps.skin.highlight, '#f2c98d', 0.25), 0.18);
  drawSoftOval(ctx, W * 0.31, forehead[1] + 10, 40, 28, ramps.skin.subsurface, 0.14);
  drawSoftOval(ctx, W * 0.69, forehead[1] + 10, 40, 28, ramps.skin.subsurface, 0.14);

  // Orbital socket depth & soft zygomatic cheekbone lift
  drawSoftOval(ctx, lEye[0], lEye[1] - 4, 34, 22, ramps.skin.subsurface, 0.18);
  drawSoftOval(ctx, rEye[0], rEye[1] - 4, 34, 22, ramps.skin.subsurface, 0.18);
  // The painted face supplies its own cheek colour. Layering both leaves pale rings at the temples.
  if (!opts.paintedFace) {
    drawSoftOval(ctx, lCheek[0] - 10, lCheek[1] - 8, 36, 16, ramps.skin.highlight, 0.16);
    drawSoftOval(ctx, rCheek[0] + 10, rCheek[1] - 8, 36, 16, ramps.skin.highlight, 0.16);
  }

  // Cheekbone, ear & nose blush (modulated tastefully by flushPct, exertion, blush expression, and makeup)
  const blushAlpha = clamp01(
    (expr === 'blush' || expr === 'shy' ? 0.34 : 0.1) + R.blush * 0.15 + flushPct * 0.14 + (exertionPct / 100) * 0.08 + makeup.blushIntensity * 0.42,
  );
  const blushCol = mixHex(ramps.skin.blush, makeup.blushColor, clamp01(makeup.blushIntensity * 1.1));
  if (!opts.paintedFace) {
    drawSoftOval(ctx, lCheek[0], lCheek[1] + 4, 52, 34, blushCol, blushAlpha);
    drawSoftOval(ctx, rCheek[0], rCheek[1] + 4, 52, 34, blushCol, blushAlpha);
    drawSoftOval(ctx, noseTip[0], noseTip[1], 24, 15, blushCol, blushAlpha * 0.56);
  }
  if (makeup.highlighterIntensity > 0.04) {
    const hiA = makeup.highlighterIntensity * 0.34;
    const hiCol = mixHex(ramps.skin.highlight, '#fff6eb', 0.45);
    drawSoftOval(ctx, lCheek[0] - 8, lCheek[1] - 12, 32, 12, hiCol, hiA);
    drawSoftOval(ctx, rCheek[0] + 8, rCheek[1] - 12, 32, 12, hiCol, hiA);
    drawSoftOval(ctx, noseBridge[0], noseBridge[1], 6, 22, hiCol, hiA * 0.85);
    drawSoftOval(ctx, noseTip[0], noseTip[1] - 3, 8, 6, hiCol, hiA * 0.9);
  }
  // Alar nose-wing shadow + soft dark nostril depth + subtle nose bridge highlight
  // A painted face draws its nose as a tick: no nostril shadows.
  const noseShadowScale = opts.paintedFace ? 0 : isCleanAnime ? 0.14 : faceArch === 'sharp-cool' || faceArch === 'manhwa' ? 0.42 : 1.0;
  drawSoftOval(ctx, noseTip[0] - 14, noseTip[1] + 4, 10, 8, ramps.skin.midShade, 0.28 * noseShadowScale);
  drawSoftOval(ctx, noseTip[0] + 14, noseTip[1] + 4, 10, 8, ramps.skin.midShade, 0.28 * noseShadowScale);
  drawSoftOval(ctx, noseTip[0] - 8, noseTip[1] + 8, 5, 4, mixHex(ramps.skin.shadowCore, '#1e1012', 0.45), 0.38 * noseShadowScale);
  drawSoftOval(ctx, noseTip[0] + 8, noseTip[1] + 8, 5, 4, mixHex(ramps.skin.shadowCore, '#1e1012', 0.45), 0.38 * noseShadowScale);
  // A painted face draws its nose (a tick from the front, a flat mark at 3/4): no soft bridge or tip highlight, which
  // shows as a pale streak down the cheek in profile. A snout or beak keeps its own nose.
  if (!opts.paintedFace || snout || beaked) {
    drawSoftOval(ctx, noseBridge[0], noseBridge[1], 8, 26, ramps.skin.highlight, 0.2 * (isCleanAnime ? 0.35 : 0.85));
    drawSoftOval(ctx, noseTip[0], noseTip[1] - 2, isCleanAnime ? 6 : 10, isCleanAnime ? 5 : 7, ramps.skin.highlight, isCleanAnime ? 0.26 : 0.18);
  }

  // Canvas interpolates RGB even at zero alpha. Fading to white leaves pale rings on dark chins.
  const chinEdge = opts.paintedFace && !snout && !opts.inspectingMouth ? ramps.skin.midShade + '00' : undefined;
  // Philtrum columns & subtle mentolabial chin crease
  drawSoftOval(ctx, mouthC[0], (noseTip[1] + upperLipTop[1]) * 0.5, 5, 11, ramps.skin.subsurface, 0.2 * noseShadowScale);
  drawSoftOval(ctx, mouthC[0], lowerLipBot[1] + 7, 26, 7, ramps.skin.midShade, 0.22 * (isCleanAnime ? 0.32 : 0.9), chinEdge);

  // Ears warm rose subsurface. A painted face draws its ears flat (one skin tone, drawn inner lines).
  if (!opts.paintedFace) {
    drawSoftOval(ctx, W * 0.21, lEye[1] + 14, 24, 30, ramps.skin.blush, 0.18 + flushPct * 0.12);
    drawSoftOval(ctx, W * 0.79, rEye[1] + 14, 24, 30, ramps.skin.blush, 0.18 + flushPct * 0.12);
  }

  if (real) {
    paintRealSkinTones(
      ctx,
      ramps,
      { lEye, rEye, lCheek, rCheek, nose: noseTip, mouth: mouthC, chin: chinTip, forehead },
      age >= 18 ? masculineOf(pal) : 0,
    );
  }

  // Subtle cooler jaw & under-chin contour
  drawSoftOval(ctx, chinTip[0], chinTip[1] + 20, 62, 18, ramps.skin.midShade, isCleanAnime ? 0.08 : 0.26, chinEdge);

  // Tasteful under-eye tiredness tint when energy is low
  if (tiredness > 0.06) {
    const tiredCol = mixHex(ramps.skin.shadowCore, '#5d5370', 0.38);
    drawSoftOval(ctx, lEye[0], lEye[1] + 14, 24, 9, tiredCol, tiredness * 0.24);
    drawSoftOval(ctx, rEye[0], rEye[1] + 14, 24, 9, tiredCol, tiredness * 0.24);
  }

  // Age-appropriate soft nasolabial contours & fine crow's feet
  if (phys.ageMaturity > 0.25) {
    const foldA = (phys.ageMaturity - 0.25) * 0.2;
    drawSoftOval(ctx, (mouthL[0] + noseTip[0]) * 0.52, (mouthL[1] + noseTip[1]) * 0.52, 13, 22, ramps.skin.midShade, foldA);
    drawSoftOval(ctx, (mouthR[0] + noseTip[0]) * 0.48, (mouthR[1] + noseTip[1]) * 0.52, 13, 22, ramps.skin.midShade, foldA);
    if (age >= 45) {
      drawSoftOval(ctx, lEye[0] + 28, lEye[1] + 3, 12, 7, ramps.skin.midShade, foldA * 0.65);
      drawSoftOval(ctx, rEye[0] - 28, rEye[1] + 3, 12, 7, ramps.skin.midShade, foldA * 0.65);
    }
  }

  // Eyelid ambient tint, anatomical lid crease, caruncle & lashline tightlining
  const drawEyeAccent = (innerUv: [number, number], topUv: [number, number], outerUv: [number, number], botUv: [number, number], side: 1 | -1) => {
    const pIn = px(innerUv);
    const pTop = px(topUv);
    const pOut = px(outerUv);
    const pBot = px(botUv);

    const eyeSpan = Math.abs(pOut[0] - pIn[0]);
    const lidAlpha = 0.14 + makeup.eyeshadowIntensity * 0.56;
    drawSoftOval(ctx, pTop[0], pTop[1] - 6, eyeSpan * 0.68, eyeSpan * 0.3, makeup.eyeshadowColor, lidAlpha);
    if (makeup.eyeshadowIntensity > 0.2) {
      drawSoftOval(
        ctx,
        pOut[0] - side * eyeSpan * 0.18,
        pTop[1] - 5,
        eyeSpan * 0.34,
        eyeSpan * 0.22,
        mixHex(makeup.eyeshadowColor, '#1d1218', 0.35),
        makeup.eyeshadowIntensity * 0.36,
      );
    }

    // Subtle upper eyelid crease fold (softer for monolid/hooded)
    if (eyeShape !== 'monolid') {
      ctx.save();
      ctx.strokeStyle = mixHex(ramps.skin.midShade, ramps.skin.shadowCore, 0.35);
      ctx.lineWidth = eyeShape === 'hooded' ? 1.3 : 1.7;
      ctx.lineCap = 'round';
      ctx.globalAlpha = eyeShape === 'hooded' ? 0.24 : 0.36;
      ctx.beginPath();
      ctx.moveTo(pIn[0] + side * 4, pTop[1] - 7);
      ctx.quadraticCurveTo(pTop[0], pTop[1] - 12, pOut[0] - side * 2, pTop[1] - 6);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = liner.color;
    ctx.lineCap = 'round';
    if (!opts.fittedLiner) {
      ctx.lineWidth = liner.width;
      ctx.globalAlpha = liner.opacity;
      ctx.beginPath();
      ctx.moveTo(pIn[0], pIn[1]);
      ctx.quadraticCurveTo(pTop[0], pTop[1] - (faceArch === 'classic-90s' ? 3.2 : 1.5), pOut[0], pOut[1]);
      if (liner.wing) ctx.lineTo(pOut[0] + side * liner.wing, pOut[1] - liner.lift);
      ctx.stroke();
    }

    if (!opts.fittedLiner && (faceArch === 'classic-90s' || faceArch === 'soft-moe')) {
      ctx.lineWidth = 2.0;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(pOut[0] - side * eyeSpan * 0.12, pBot[1]);
      ctx.lineTo(pOut[0] + side * 4.5, pBot[1] + 2.5);
      ctx.stroke();
    }

    ctx.lineWidth = 1.3;
    ctx.globalAlpha = faceArch === 'soft-moe' ? 0.14 : 0.24;
    ctx.beginPath();
    ctx.moveTo(pIn[0] + (pOut[0] - pIn[0]) * 0.15, pBot[1]);
    ctx.quadraticCurveTo(pBot[0], pBot[1] + 1, pOut[0], pOut[1] + 1);
    ctx.stroke();

    // Inner lacrimal caruncle
    drawSoftOval(ctx, pIn[0], pIn[1], 5, 4, '#c46c6a', 0.32);
    ctx.restore();
  };

  if (!opts.paintedFace) {
    drawEyeAccent(landmarks.lEyeInner, landmarks.lEyeTop, landmarks.lEyeOuter, landmarks.lEyeBot, 1);
    drawEyeAccent(landmarks.rEyeInner, landmarks.rEyeTop, landmarks.rEyeOuter, landmarks.rEyeBot, -1);
  }

  // A bird-featured face: overlapping feathers from the brow to the temple and along the cheekbone, a keratin ring
  // round each eye and a keratin-toned nose tip. Plumage takes the hair colour.
  function paintPlumage() {
    if (!ctx) return;
    const plumage = pal.hair ?? '#6f5138';
    const pale = mixHex(plumage, '#f3ead8', 0.5);
    const dark = mixHex(plumage, '#17100d', 0.5);
    const keratin = mixHex('#d39b3f', plumage, 0.2);
    const unit = Math.hypot(rEye[0] - lEye[0], rEye[1] - lEye[1]) / 64;
    const midX = (lEye[0] + rEye[0]) / 2;
    // `reach` 0..1 runs from the inner (facial) edge of a row to the temple: inner
    // feathers are faint so the plumage grows out of the skin instead of sitting on it.
    const feather = (x: number, y: number, len: number, wide: number, angle: number, fill: string, reach = 1) => {
      const fade = 0.25 + 0.75 * reach;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, -wide);
      ctx.quadraticCurveTo(len * 0.85, -wide * 1.05, len, 0);
      ctx.quadraticCurveTo(len * 0.85, wide * 1.05, 0, wide);
      ctx.closePath();
      const vane = ctx.createLinearGradient(0, 0, len, 0);
      vane.addColorStop(0, mixHex(fill, pale, 0.35));
      vane.addColorStop(1, fill);
      ctx.fillStyle = vane;
      ctx.globalAlpha = 0.8 * fade;
      ctx.fill();
      ctx.strokeStyle = dark;
      ctx.lineWidth = unit * 0.35;
      ctx.globalAlpha = 0.22 * fade;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.8, 0);
      ctx.lineWidth = unit * 0.3;
      ctx.globalAlpha = 0.25 * fade;
      ctx.stroke();
      ctx.restore();
    };
    for (const eye of [lEye, rEye]) {
      const side = Math.sign(eye[0] - midX) || 1;
      // Back-to-front so the feathers nearer the face overlap the ones behind them.
      const sweepBack = side > 0 ? 0 : Math.PI;
      for (let row = 2; row >= 0; row--) {
        for (let i = 7; i >= 0; i--) {
          const x = eye[0] + side * unit * (i * 6.5 - 6);
          const y = eye[1] - unit * (11 + row * 6 - i * 0.9);
          feather(x, y, unit * (13 - row * 2), unit * 3.4, sweepBack - side * (0.25 + row * 0.12), mixHex(plumage, dark, row * 0.18), i / 7);
        }
      }
      for (let row = 1; row >= 0; row--) {
        for (let i = 6; i >= 0; i--) {
          const x = eye[0] + side * unit * (i * 6 - 2);
          const y = eye[1] + unit * (12 + row * 6 + i * 1.1);
          feather(x, y, unit * (11 - row * 1.5), unit * 3, sweepBack + side * (0.18 + row * 0.1), mixHex(pale, plumage, row * 0.35), i / 6);
        }
      }
      ctx.save();
      ctx.strokeStyle = keratin;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = unit * 1.3;
      ctx.beginPath();
      ctx.ellipse(eye[0], eye[1], unit * 10.5, unit * 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    const beakTone = ctx.createRadialGradient(noseTip[0], noseTip[1], 0, noseTip[0], noseTip[1], unit * 9);
    beakTone.addColorStop(0, keratin);
    beakTone.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = beakTone;
    ctx.fillRect(noseTip[0] - unit * 10, noseTip[1] - unit * 10, unit * 20, unit * 20);
    ctx.restore();
  }

  // Feathered individual hair-stroke Eyebrows (with subtle silvering at mature ages)
  // Snouts and beaks carry fur or feathers over the brow ridge: brows fade.
  let browFade = 1;
  const drawBrow = (innerUv: [number, number], archUv: [number, number], outerUv: [number, number], side: 1 | -1) => {
    const pIn = px(innerUv);
    const pArch = px(archUv);
    const pOut = px(outerUv);

    const archLift = browShape === 'high-arch' ? -7 : browShape === 'straight' ? 4 : browShape === 'angled' ? -4 : browShape === 'rounded' ? -3 : 0;
    const thick = browShape === 'thick' ? 1.32 : browShape === 'thin' ? 0.68 : 1.0;

    pArch[1] += archLift;
    // Over a real brow ridge a level brow seems to climb towards the nose, which looks worried.
    if (real) {
      pIn[1] += 7;
      pArch[1] -= 2;
      pOut[1] -= 2;
    }
    if (browShape === 'straight') pOut[1] = (pIn[1] + pArch[1]) * 0.5;

    let browBase = mixHex(ramps.hair.deepShade, ramps.skin.midShade, 0.16);
    if (browSilver > 0.05) browBase = mixHex(browBase, '#b9bcc2', browSilver * 0.6);
    const browDark = mixHex(browBase, '#161012', 0.45);

    ctx.save();
    ctx.strokeStyle = browBase;
    ctx.lineCap = 'round';
    if (real) {
      // Hundreds of fine hairs over a faint shadow. They stand up by the nose, then lie over towards the temple, with
      // the top row combed down and the bottom row up so they meet along the middle.
      const next = scatter(side > 0 ? 11 : 29);
      const along = (t: number): [number, number] => {
        const mt = 1 - t;
        return [mt * mt * pIn[0] + 2 * mt * t * pArch[0] + t * t * pOut[0], mt * mt * pIn[1] + 2 * mt * t * (pArch[1] + 2) + t * t * pOut[1] + 2];
      };
      const half = (t: number) => 5.4 * thick * Math.min(1, 0.55 + t * 2.4) * (1 - 0.72 * Math.max(0, (t - 0.35) / 0.65) ** 1.4);
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const [x, y] = along(t);
        drawSoftOval(ctx, x, y, 11, half(t) * 1.25, browBase, browFade * 0.13, browBase + '00');
      }
      for (let i = 0; i < 330; i++) {
        const t = Math.min(1, next() ** 0.9);
        const [x, y] = along(t);
        const v = next() * 2 - 1;
        const lie = Math.min(1, t * 2.6);
        const len = (5 + 6 * lie) * (0.7 + next() * 0.5);
        const lean = (1 - lie) * -5.5 + lie * v * 1.6 + (next() - 0.5) * 1.6;
        const x0 = x + (next() - 0.5) * 3;
        const y0 = y - v * half(t) * (0.75 + next() * 0.3);
        ctx.strokeStyle = mixHex(browBase, i % 3 ? browDark : ramps.hair.base, next() * 0.7);
        ctx.globalAlpha = browFade * (0.35 + next() * 0.4) * (t < 0.1 ? 0.45 + t * 5.5 : 1);
        ctx.lineWidth = 0.55 + next() * 0.45;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x0 + side * len * 0.45, y0 + lean * 0.7, x0 + side * len, y0 + lean);
        ctx.stroke();
      }
    } else if (isCleanAnime) {
      ctx.globalAlpha = browFade * 0.88;
      ctx.lineWidth = (faceArch === 'classic-90s' ? 4.4 : faceArch === 'sharp-cool' ? 5.8 : 5.2) * thick;
      ctx.beginPath();
      ctx.moveTo(pIn[0], pIn[1]);
      ctx.quadraticCurveTo(pArch[0], pArch[1], pOut[0], pOut[1]);
      ctx.stroke();
    } else {
      ctx.globalAlpha = browFade * 0.42;
      ctx.lineWidth = 8.2 * thick;
      ctx.beginPath();
      ctx.moveTo(pIn[0], pIn[1]);
      ctx.quadraticCurveTo(pArch[0], pArch[1], pOut[0], pOut[1]);
      ctx.stroke();

      const strokes = 34;
      for (let i = 0; i < strokes; i++) {
        const t = i / (strokes - 1);
        const mt = 1 - t;
        const bx = mt * mt * pIn[0] + 2 * mt * t * pArch[0] + t * t * pOut[0];
        const by = mt * mt * pIn[1] + 2 * mt * t * pArch[1] + t * t * pOut[1];
        const halfH = (5.0 - t * 3.0) * thick;
        const dx = side * (3.5 + t * 5.0);
        const dy = -halfH * (1 - t * 0.35);
        ctx.strokeStyle = i % 3 === 0 ? browDark : browBase;
        ctx.globalAlpha = browFade * ((0.7 + 0.24 * Math.sin(t * Math.PI)) * (R.cel ? 0.96 : 0.88));
        ctx.lineWidth = 1.2 + (1 - t) * 0.8 * thick;
        ctx.beginPath();
        ctx.moveTo(bx - dx * 0.25, by + halfH * 0.45);
        ctx.lineTo(bx + dx * 0.75, by + dy);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  if (facePlan === 'avian-face') paintPlumage();
  if (snout || facePlan === 'avian-face') browFade = beaked || facePlan === 'avian-face' ? 0.12 : 0.28;
  if (!opts.paintedFace) {
    drawBrow(landmarks.lBrowInner, landmarks.lBrowArch, landmarks.lBrowOuter, 1);
    drawBrow(landmarks.rBrowInner, landmarks.rBrowArch, landmarks.rBrowOuter, -1);
  }
  browFade = 1;

  // Soft Multi-Plane Sculpted Upper & Lower Lips aligned to MakeHuman's exact mouth-slit UV
  const baseNaturalLip = beaked
    ? mixHex('#c88d36', ramps.skin.midShade, 0.2)
    : snout
      ? muzzleShape === 'bovine'
        ? mixHex(ramps.skin.blush, ramps.skin.midShade, 0.42)
        : muzzleShape === 'reptile'
          ? mixHex(ramps.skin.midShade, '#2f2924', 0.48)
          : mixHex(ramps.skin.midShade, '#2a1e1f', 0.72)
      : creatureMouth
        ? mixHex(ramps.skin.midShade, ramps.skin.base, 0.35)
        : real
          ? mixHex(ramps.skin.base, '#9a3d42', 0.4)
          : mixHex(ramps.skin.blush, '#a64d54', 0.46);
  // Natural (or no) makeup leaves a snout/beak/creature mouth its own colour; chosen lip colour still shows.
  const plainLips = (snout || creatureMouth) && (makeup.style === 'natural' || makeup.style === 'none');
  const rawLip = mixHex(baseNaturalLip, makeup.lipColor, plainLips ? 0.06 : clamp01((real ? 0 : 0.2) + makeup.lipIntensity * 0.8));
  const lipColor = dryNorm > 0.1 ? mixHex(rawLip, ramps.skin.midShade, dryNorm * 0.18 * (1 - makeup.lipIntensity * 0.6)) : rawLip;

  const lipW = Math.abs(mouthL[0] - mouthR[0]) * 0.78;
  const slitY = upperLipTop[1] * 0.645 + lowerLipBot[1] * 0.355;
  // A painted (anime) face inks only the lip line over the head; its colour lives here on the 3D lips, so it
  // follows them as they move and stays on when the mouth opens. Anime lips get a flat, soft tint with no
  // dark seam band (the ink line is the seam); a snout, beak, or creature face keeps its own lips.
  const animeLips = !!opts.paintedFace && mouthTreatment === 'human';
  const furredMouth = plainLips && snout && !beaked;
  {
    ctx.save();
    const pigment = ctx.createLinearGradient(0, upperLipTop[1], 0, lowerLipBot[1]);
    pigment.addColorStop(0, ramps.skin.base);
    if (animeLips) {
      pigment.addColorStop(0.3, mixHex(lipColor, ramps.skin.base, 0.3));
      pigment.addColorStop(0.55, lipColor);
      pigment.addColorStop(0.72, mixHex(lipColor, ramps.skin.base, 0.2));
    } else if (plainLips) {
      // Leathery lips along a snout: one dark band, no gloss.
      pigment.addColorStop(0.2, lipColor);
      pigment.addColorStop(0.8, lipColor);
    } else {
      pigment.addColorStop(0.27, mixHex(lipColor, ramps.skin.midShade, 0.15));
      pigment.addColorStop(0.38, mixHex(lipColor, '#572d33', 0.32));
      pigment.addColorStop(0.63, mixHex(lipColor, ramps.skin.highlight, 0.18));
    }
    pigment.addColorStop(1, ramps.skin.base);
    // Bare anime lips have no colour of their own: any at all reads as a smudge. Chosen lipstick builds to full intensity.
    const tint = opts.inspectingMouth ? 0.42 + makeup.lipIntensity * 0.55 : Math.max(0, (makeup.lipIntensity - 0.45) / 0.55) ** 1.3 * 0.95;
    // Animals have no coloured lips: their fur or hide runs right up to the mouth, and the line below is all there is.
    const opacity = furredMouth ? 0.1 : plainLips ? 1 : animeLips ? clamp01(tint) : clamp01(0.68 + makeup.lipIntensity * 0.28);
    ctx.fillStyle = pigment;
    if (landmarks.lipBorder) {
      const border = landmarks.lipBorder.map(px);
      // Feather pigment inward from the vermilion border on the same UVs
      // used by the deformed lips.
      ctx.globalAlpha = 1 - Math.pow(1 - opacity, 1 / 7);
      for (let band = 0; band < 7; band++) {
        ctx.beginPath();
        for (const [i, [x, y]] of border.entries()) {
          const bx = mouthC[0] + (x - mouthC[0]) * (1 - band * (animeLips || real ? 0.022 : 0.006));
          const by = slitY + (y - slitY) * (1 - band * (real ? 0.075 : 0.045));
          if (i === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        }
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.ellipse(mouthC[0], slitY, lipW / 2, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (furredMouth) {
    // The mouth of an animal from the front: a split down from the nose, then a line each way that dips and runs back
    // up along the cheek. Hooved and scaled snouts have no split.
    const split = muzzleShape !== 'equine' && muzzleShape !== 'bovine' && muzzleShape !== 'reptile';
    const half = Math.abs(mouthL[0] - mouthR[0]) / 2;
    if (split) {
      // A pale muzzle and chin, whatever the coat, so they stand out from the face.
      const cy = slitY + (noseTip[1] - slitY) * 0.25;
      ctx.save();
      ctx.translate(mouthC[0], cy);
      ctx.scale(half * 1.7, Math.abs(slitY - noseTip[1]) * 1.9);
      const pale = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      const cream = mixHex('#fff4dc', pal.speciesPigment?.base ?? ramps.skin.base, 0.16);
      pale.addColorStop(0, cream);
      pale.addColorStop(0.55, cream);
      pale.addColorStop(1, cream + '00');
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = pale;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = mixHex(lipColor, '#1d1416', 0.45);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = Math.max(1.6, half * 0.036);
    // Cats, rabbits and mice have a small curled mouth. Dogs and wolves have a longer one that just turns up.
    const curled = muzzleShape === 'feline' || muzzleShape === 'rodent' || muzzleShape === 'mask' || muzzleShape === 'bat';
    for (const side of [-1, 1]) {
      const at = (x: number, y: number) => [mouthC[0] + side * half * x, slitY + half * y] as const;
      ctx.beginPath();
      ctx.moveTo(mouthC[0], slitY);
      if (curled) ctx.bezierCurveTo(...at(0.2, 0.02), ...at(0.62, 0.05), ...at(0.8, -0.14));
      else {
        ctx.bezierCurveTo(...at(0.3, 0.02), ...at(0.7, 0.03), ...at(0.92, -0.03));
        ctx.quadraticCurveTo(...at(1.0, -0.05), ...at(1.04, -0.13));
      }
      ctx.stroke();
    }
    if (split) {
      ctx.lineWidth *= 0.85;
      ctx.beginPath();
      ctx.moveTo(mouthC[0], slitY);
      // Up to the pad of the nose, not over it.
      ctx.lineTo(mouthC[0], slitY + (noseTip[1] - slitY) * 0.7);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Freckles / Beauty Mark / Scars
  if (beautyMark === 'freckles' || pal.freckles) {
    ctx.save();
    ctx.fillStyle = mixHex(ramps.skin.subsurface, '#5e3726', 0.58);
    for (let i = 0; i < 34; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const hash1 = ((i * 53 + 7) % 29) / 29;
      const hash2 = ((i * 97 + 13) % 31) / 31;
      const fx = noseTip[0] + side * (12 + hash1 * 72);
      const fy = noseTip[1] - 14 + hash2 * 32;
      ctx.globalAlpha = 0.18 + hash1 * 0.22;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.3 + hash2 * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (beautyMark !== 'none' && beautyMark !== 'freckles') {
    ctx.save();
    ctx.fillStyle = mixHex(ramps.skin.midShade, '#231614', 0.74);
    ctx.globalAlpha = 0.8;
    const mx = beautyMark === 'lip' ? mouthL[0] + 8 : beautyMark === 'cheek' ? lCheek[0] - 16 : rEye[0] + 12;
    const my = beautyMark === 'lip' ? mouthL[1] + 5 : beautyMark === 'cheek' ? lCheek[1] + 8 : rEye[1] + 18;
    ctx.beginPath();
    ctx.arc(mx, my, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (scarStyle !== 'none') {
    ctx.save();
    ctx.strokeStyle = mixHex(ramps.skin.blush, ramps.skin.midShade, 0.45);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    if (scarStyle === 'brow') {
      ctx.moveTo(rEye[0] - 8, rEye[1] - 42);
      ctx.lineTo(rEye[0] + 5, rEye[1] - 14);
    } else if (scarStyle === 'chin') {
      ctx.moveTo(chinTip[0] - 8, chinTip[1] - 6);
      ctx.lineTo(chinTip[0] + 6, chinTip[1] + 10);
    } else {
      ctx.moveTo(lCheek[0] - 10, lCheek[1] - 16);
      ctx.lineTo(lCheek[0] + 18, lCheek[1] + 14);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Facial hair: directional follicle hair strokes instead of flat ovals (synced with bodyHair.zones.face regrowth)
  const faceZone = pal.bodyHair?.zones?.face;
  const faceStage = pal.bodyHair?.enabled && faceZone && effectiveHairDensity(faceZone) > 0.2 ? hairVisualStage(faceZone) : null;
  const fh =
    pal.facialHair && pal.facialHair !== 'none'
      ? pal.facialHair
      : faceStage === 'stubble' || faceStage === 'short'
        ? 'stubble'
        : faceStage === 'natural'
          ? 'full-beard'
          : 'none';
  if (fh && fh !== 'none') {
    ctx.save();
    let fhCol = mixHex(ramps.hair.deepShade, ramps.skin.midShade, 0.25);
    if (browSilver > 0.05) fhCol = mixHex(fhCol, '#b8bcc4', browSilver * 0.52);
    const isFull = fh === 'full-beard' || fh === 'beard';
    const isStubble = fh === 'stubble';
    const isMustache = fh === 'mustache';
    const isGoatee = fh === 'goatee';

    drawSoftOval(ctx, chinTip[0], chinTip[1] - 4, 48, 28, fhCol, isStubble ? 0.16 : isMustache ? 0.04 : 0.34);
    if (isFull) {
      drawSoftOval(ctx, lCheek[0] - 16, chinTip[1] - 16, 42, 32, fhCol, 0.28);
      drawSoftOval(ctx, rCheek[0] + 16, chinTip[1] - 16, 42, 32, fhCol, 0.28);
    }

    const strokeFollicles = (cx: number, cy: number, rx: number, ry: number, count: number, len: number) => {
      ctx.strokeStyle = fhCol;
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const h1 = Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(i * 93.9898 + 19.133) * 24634.6345) % 1;
        const fx = cx + (h1 * 2 - 1) * rx * 0.88;
        const fy = cy + (h2 * 2 - 1) * ry * 0.82;
        if (((fx - cx) / rx) ** 2 + ((fy - cy) / ry) ** 2 > 0.92) continue;
        ctx.globalAlpha = isStubble ? 0.35 : 0.62;
        ctx.lineWidth = isStubble ? 1.0 : 1.4;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + (h1 - 0.5) * 1.4, fy + len);
        ctx.stroke();
      }
    };

    if (isMustache || isFull || isGoatee || isStubble) {
      strokeFollicles(mouthC[0], upperLipTop[1] - 4, lipW * 0.56, 6, isMustache ? 140 : 90, isStubble ? 2.2 : 4.5);
    }
    if (!isMustache) {
      strokeFollicles(chinTip[0], chinTip[1] - 4, 44, 24, isStubble ? 240 : 320, isStubble ? 2.4 : 6.0);
    }
    if (isFull) {
      strokeFollicles(lCheek[0] - 16, chinTip[1] - 18, 36, 26, 180, 5.5);
      strokeFollicles(rCheek[0] + 16, chinTip[1] - 18, 36, 26, 180, 5.5);
    }
    ctx.restore();
  }

  return canvas;
}

/** Paint a 512x512 linear roughness map (glossier T-zone/eyelids/hydration-aware lips, exertion sheen, matte cheeks). */
export function paintUniversalRoughnessCanvas(
  canvas: HTMLCanvasElement,
  landmarks: UniversalSkinLandmarks = DEFAULT_LANDMARKS,
  profile?: RigStyleProfile,
  opts?: {
    hydrationPct?: number;
    exertionPct?: number;
    sweat?: boolean;
    lipGloss?: number;
    highlighterIntensity?: number;
    headMorph?: HeadMorphId;
    plainLips?: boolean;
  },
): HTMLCanvasElement {
  const S = 512;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isCel = profile?.theme === 'soft-anime-cel';
  const baseVal = profile?.theme === 'painterly-cozy' ? 204 : isCel ? 174 : 168;
  ctx.fillStyle = `rgb(${baseVal},${baseVal},${baseVal})`;
  ctx.fillRect(0, 0, S, S);

  const px = (uv: [number, number]): [number, number] => [uv[0] * S, (1 - uv[1]) * S];
  const noseTip = px(landmarks.noseTip);
  const noseBridge = px(landmarks.noseBridge);
  const forehead = px(landmarks.foreheadCenter);
  const mouthC = px(landmarks.mouthCenter);
  const rUpperLip = px(landmarks.upperLipTop);
  const rLowerLip = px(landmarks.lowerLipBottom);
  const rSlitY = rUpperLip[1] * 0.645 + rLowerLip[1] * 0.355;
  const lEyeTop = px(landmarks.lEyeTop);
  const rEyeTop = px(landmarks.rEyeTop);
  const lCheek = px(landmarks.lCheek);
  const rCheek = px(landmarks.rCheek);
  const chin = px(landmarks.chinTip);

  const hydration = clamp01((opts?.hydrationPct ?? 78) / 100);
  const sweatBoost = clamp01((opts?.exertionPct ?? 15) / 100) * 0.45 + (opts?.sweat ? 0.35 : 0);

  if (!isCel) {
    drawSoftOval(ctx, forehead[0], forehead[1], 44, 16, '#767676', 0.45 + sweatBoost * 0.35);
    drawSoftOval(ctx, noseBridge[0], noseBridge[1], 8, 18, '#6c6c6c', 0.52);
    drawSoftOval(ctx, noseTip[0], noseTip[1], 12, 9, '#626262', 0.62);
    drawSoftOval(ctx, chin[0], chin[1], 18, 9, '#7a7a7a', 0.38);
    drawSoftOval(ctx, lEyeTop[0], lEyeTop[1], 14, 7, '#646464', 0.5);
    drawSoftOval(ctx, rEyeTop[0], rEyeTop[1], 14, 7, '#646464', 0.5);
    if (sweatBoost > 0.1) {
      drawSoftOval(ctx, lCheek[0], lCheek[1] - 6, 18, 10, '#6a6a6a', sweatBoost * 0.5);
      drawSoftOval(ctx, rCheek[0], rCheek[1] - 6, 18, 10, '#6a6a6a', sweatBoost * 0.5);
    }
    const skipLipGloss = opts?.plainLips && mouthTreatmentForHead(opts?.headMorph ?? 'human') !== 'human';
    if (!skipLipGloss) {
      const gloss = clamp01(opts?.lipGloss ?? 0.35);
      const lipGrey = Math.round(clamp01(1 - hydration * 0.52 - gloss * 0.38) * 165 + 24);
      const lipHex = `rgb(${lipGrey},${lipGrey},${lipGrey})`;
      drawSoftOval(ctx, mouthC[0], rSlitY + 1, 27, 14, lipHex, 0.88);
    }
    if ((opts?.highlighterIntensity ?? 0) > 0.08) {
      const hiG = Math.round(132 - (opts?.highlighterIntensity ?? 0) * 76);
      const hiHex = `rgb(${hiG},${hiG},${hiG})`;
      drawSoftOval(ctx, lCheek[0] - 4, lCheek[1] - 6, 16, 6, hiHex, 0.55);
      drawSoftOval(ctx, rCheek[0] + 4, rCheek[1] - 6, 16, 6, hiHex, 0.55);
    }
  }

  const pore = profile?.poreStrength ?? 0.3;
  if (pore > 0.1) {
    for (let i = 0; i < Math.round(pore * 1800); i++) {
      const x = (((i * 211 + 17) % 509) / 509) * S;
      const y = (((i * 389 + 41) % 503) / 503) * S;
      ctx.fillStyle = i % 2 === 0 ? '#b8b8b8' : '#787878';
      ctx.globalAlpha = 0.08 * pore;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  return canvas;
}

/** Paint a 512x512 linear facial micro-bump map (pores, lip creases, brow texture, lid fold). */
export function paintUniversalBumpCanvas(
  canvas: HTMLCanvasElement,
  landmarks: UniversalSkinLandmarks = DEFAULT_LANDMARKS,
  profile?: RigStyleProfile,
  opts?: { hydrationPct?: number; age?: number },
): HTMLCanvasElement {
  const S = 512;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  const px = (uv: [number, number]): [number, number] => [uv[0] * S, (1 - uv[1]) * S];
  const mouthC = px(landmarks.mouthCenter);
  const bUpperLip = px(landmarks.upperLipTop);
  const bLowerLip = px(landmarks.lowerLipBottom);
  const bSlitY = bUpperLip[1] * 0.645 + bLowerLip[1] * 0.355;
  const dry = clamp01((70 - (opts?.hydrationPct ?? 78)) / 55);
  const pore = profile?.poreStrength ?? 0.3;

  // Fine pore micro-relief
  if (pore > 0.08) {
    for (let i = 0; i < Math.round(pore * 1600); i++) {
      const x = (((i * 193 + 23) % 509) / 509) * S;
      const y = (((i * 367 + 47) % 503) / 503) * S;
      ctx.fillStyle = i % 2 === 0 ? '#8c8c8c' : '#707070';
      ctx.globalAlpha = 0.16 * pore;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  }

  // Subtle vertical lip creases (more noticeable when dehydrated)
  ctx.save();
  ctx.strokeStyle = '#606060';
  ctx.lineWidth = 1.0;
  ctx.globalAlpha = 0.22 + dry * 0.34;
  for (let i = -7; i <= 7; i++) {
    const lx = mouthC[0] + i * 3.1;
    ctx.beginPath();
    ctx.moveTo(lx, bSlitY - 5);
    ctx.lineTo(lx + (i % 2 === 0 ? 0.5 : -0.5), bSlitY + 8);
    ctx.stroke();
  }
  ctx.restore();

  return canvas;
}

/** Backwards-compatible export alias using the unified landmark-driven skin canvas. */
export function paintAnimeFaceCanvas(canvas: HTMLCanvasElement, opts: FacePaintOptions): HTMLCanvasElement {
  return paintUniversalHumanSkinCanvas(canvas, opts, DEFAULT_LANDMARKS);
}

/** Paint 1024x1024 albedo, 512x512 linear roughness, and 512x512 linear bump maps (Node/Vitest safe). */
export function buildUniversalSkinTextures(
  opts: FacePaintOptions,
  landmarks: UniversalSkinLandmarks,
  profile?: RigStyleProfile,
): { albedoMap: THREE.Texture; roughnessMap: THREE.Texture; bumpMap: THREE.Texture } {
  if (typeof document === 'undefined') {
    const rgb = hexToRgb(opts.ramps.skin.base);
    const albedoMap = new THREE.DataTexture(new Uint8Array([rgb.r, rgb.g, rgb.b, 255]), 1, 1, THREE.RGBAFormat);
    albedoMap.colorSpace = THREE.SRGBColorSpace;
    albedoMap.needsUpdate = true;

    const rVal = 150;
    const roughnessMap = new THREE.DataTexture(new Uint8Array([rVal, rVal, rVal, 255]), 1, 1, THREE.RGBAFormat);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.needsUpdate = true;

    const bVal = 128;
    const bumpMap = new THREE.DataTexture(new Uint8Array([bVal, bVal, bVal, 255]), 1, 1, THREE.RGBAFormat);
    bumpMap.colorSpace = THREE.NoColorSpace;
    bumpMap.needsUpdate = true;
    return { albedoMap, roughnessMap, bumpMap };
  }

  const aCanvas = document.createElement('canvas');
  paintUniversalHumanSkinCanvas(aCanvas, opts, landmarks, profile);
  const albedoMap = new THREE.CanvasTexture(aCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 4;
  albedoMap.needsUpdate = true;

  const mk = resolveMakeupConfig(opts.pal, opts.ramps);
  const headMorph = resolveBodyPlanDescriptor(opts.pal).headMorph;
  const plainLips = mk.style === 'natural' || mk.style === 'none';
  const rCanvas = document.createElement('canvas');
  paintUniversalRoughnessCanvas(rCanvas, landmarks, profile, {
    hydrationPct: opts.pal.hydrationPct,
    exertionPct: opts.pal.exertionPct,
    sweat: opts.pal.sweat,
    lipGloss: mk.lipGloss,
    highlighterIntensity: mk.highlighterIntensity,
    headMorph,
    plainLips,
  });
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  const bCanvas = document.createElement('canvas');
  paintUniversalBumpCanvas(bCanvas, landmarks, profile, {
    hydrationPct: opts.pal.hydrationPct,
    age: opts.pal.age,
  });
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { albedoMap, roughnessMap, bumpMap };
}

export function buildUniversalSkinTexture(opts: FacePaintOptions, landmarks: UniversalSkinLandmarks): THREE.Texture {
  return buildUniversalSkinTextures(opts, landmarks).albedoMap;
}

/** Repaint skin albedo & roughness textures in-place for live makeup / perfusion updates. */
export function repaintUniversalSkinTextures(
  maps: { albedoMap: THREE.Texture; roughnessMap: THREE.Texture },
  opts: FacePaintOptions,
  landmarks: UniversalSkinLandmarks,
  profile?: RigStyleProfile,
): void {
  if (typeof document === 'undefined') return;
  const aImg = (maps.albedoMap as THREE.CanvasTexture).image as HTMLCanvasElement | undefined;
  const rImg = (maps.roughnessMap as THREE.CanvasTexture).image as HTMLCanvasElement | undefined;
  if (aImg && typeof aImg.getContext === 'function') {
    paintUniversalHumanSkinCanvas(aImg, opts, landmarks, profile);
    maps.albedoMap.needsUpdate = true;
  }
  if (rImg && typeof rImg.getContext === 'function') {
    const mk = resolveMakeupConfig(opts.pal, opts.ramps);
    const headMorph = resolveBodyPlanDescriptor(opts.pal).headMorph;
    const plainLips = mk.style === 'natural' || mk.style === 'none';
    paintUniversalRoughnessCanvas(rImg, landmarks, profile, {
      hydrationPct: opts.pal.hydrationPct,
      exertionPct: opts.pal.exertionPct,
      sweat: opts.pal.sweat,
      lipGloss: mk.lipGloss,
      highlighterIntensity: mk.highlighterIntensity,
      headMorph,
      plainLips,
    });
    maps.roughnessMap.needsUpdate = true;
  }
}
