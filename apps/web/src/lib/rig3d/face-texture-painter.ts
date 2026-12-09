import * as THREE from 'three';
import { hexToRgb, mixHex, resolvePhysique, type CharacterRamps, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile } from './style-profile';

export interface FacePaintOptions {
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  blinking?: boolean;
  exprOverride?: string;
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

function drawSoftOval(ctx: CanvasRenderingContext2D, ox: number, oy: number, rx: number, ry: number, color: string, alpha: number) {
  if (rx <= 0 || ry <= 0 || alpha <= 0.002) return;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Paint a unified 1024x1024 sRGB skin atlas using exact landmark UV coordinates:
 * - Top half (v in [0.54, 1.0]): 3-zone facial warmth, sculpted eyes/brows/lips/pores
 * - Dedicated isolated patch (u in [0.01..0.22], v in [0.502..0.534]): dark oral cavity interior
 * - Bottom half (v in [0.0, 0.5]): seamless neck/clavicle/torso tone
 */
export function paintUniversalHumanSkinCanvas(
  canvas: HTMLCanvasElement,
  opts: FacePaintOptions,
  landmarks: UniversalSkinLandmarks = DEFAULT_LANDMARKS,
  profile?: RigStyleProfile,
): HTMLCanvasElement {
  const W = 1024;
  const H = 1024;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const { pal, ramps, render: R, exprOverride } = opts;
  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const expr = exprOverride ?? pal.expression ?? 'calm';
  const makeupStyle = pal.makeupStyle ?? 'natural';
  const lipFullness = pal.lipFullness ?? 'medium';
  const browShape = pal.browShape ?? 'soft-arch';
  const beautyMark = pal.beautyMark ?? 'none';
  const scarStyle = pal.scarStyle ?? 'none';
  const poreStrength = profile?.poreStrength ?? (R.cel ? 0 : 0.35);
  const painterly = profile?.painterlyStrength ?? (R.texture > 0.25 ? 0.8 : 0);

  const px = (uv: [number, number]): [number, number] => [uv[0] * W, (1 - uv[1]) * H];

  // 1. Unified seamless skin base across BOTH head and body zones (zero neck seam at v=0.50)
  ctx.fillStyle = ramps.skin.base;
  ctx.fillRect(0, 0, W, H);

  // Isolated dark oral-cavity patch strictly inside u=[0.01..0.22], v=[0.502..0.534]
  // Never overlaps neck seam (neck maps u=[0..1], v>=0.542 and torso v<=0.49)
  ctx.fillStyle = '#240c11';
  ctx.fillRect(W * 0.01, H * 0.466, W * 0.21, H * 0.032);

  // Head peripheral warmth
  const headSideGrad = ctx.createLinearGradient(0, 0, W, 0);
  headSideGrad.addColorStop(0, ramps.skin.subsurface);
  headSideGrad.addColorStop(0.24, ramps.skin.base);
  headSideGrad.addColorStop(0.5, ramps.skin.highlight);
  headSideGrad.addColorStop(0.76, ramps.skin.base);
  headSideGrad.addColorStop(1, ramps.skin.subsurface);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H * 0.455);
  ctx.clip();
  ctx.globalAlpha = 0.22;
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

  // 2. Body zone subtle anatomical tonal gradients (y in [512, 1024], front u=0.25, back u=0.75)
  const frontCx = W * 0.25;
  const backCx = W * 0.75;
  drawSoftOval(ctx, frontCx, H * 0.575, W * 0.09, H * 0.032, ramps.skin.subsurface, 0.14);
  drawSoftOval(ctx, frontCx, H * 0.558, W * 0.055, H * 0.018, ramps.skin.highlight, 0.1);
  const tone = clamp01(phys.definitionVisibility * 0.85);
  if (tone > 0.05) {
    drawSoftOval(ctx, frontCx, H * 0.65, W * 0.045, H * 0.055, ramps.skin.midShade, tone * 0.09);
    drawSoftOval(ctx, backCx, H * 0.59, W * 0.075, H * 0.045, ramps.skin.midShade, tone * 0.09);
  }
  drawSoftOval(ctx, frontCx - W * 0.055, H * 0.81, W * 0.028, H * 0.032, ramps.skin.blush, 0.08);
  drawSoftOval(ctx, frontCx + W * 0.055, H * 0.81, W * 0.028, H * 0.032, ramps.skin.blush, 0.08);

  // 3. Facial 3-Color Zones (warm golden forehead, rosy cheek/nose/ear mid-face, cooler subtle jaw)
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

  // Forehead warm golden glow
  drawSoftOval(ctx, forehead[0], forehead[1] + 6, 125, 36, mixHex(ramps.skin.highlight, '#f2c98d', 0.25), 0.16);

  // Cheekbone, ear & nose blush
  const blushAlpha = expr === 'blush' ? 0.44 : 0.16 + R.blush * 0.2 + phys.pumpFlush * 0.08;
  drawSoftOval(ctx, lCheek[0], lCheek[1] + 4, 52, 34, ramps.skin.blush, blushAlpha);
  drawSoftOval(ctx, rCheek[0], rCheek[1] + 4, 52, 34, ramps.skin.blush, blushAlpha);
  drawSoftOval(ctx, noseTip[0], noseTip[1], 24, 15, ramps.skin.blush, blushAlpha * 0.65);
  drawSoftOval(ctx, noseTip[0] - 11, noseTip[1] + 7, 7, 5, ramps.skin.midShade, 0.3);
  drawSoftOval(ctx, noseTip[0] + 11, noseTip[1] + 7, 7, 5, ramps.skin.midShade, 0.3);
  drawSoftOval(ctx, noseBridge[0], noseBridge[1], 9, 24, ramps.skin.highlight, 0.16);
  // Ears warm rose subsurface
  drawSoftOval(ctx, W * 0.21, lEye[1] + 14, 24, 30, ramps.skin.blush, 0.18);
  drawSoftOval(ctx, W * 0.79, rEye[1] + 14, 24, 30, ramps.skin.blush, 0.18);
  // Subtle cooler jaw & under-chin contour
  drawSoftOval(ctx, chinTip[0], chinTip[1] + 20, 62, 18, ramps.skin.midShade, 0.24);
  if (phys.ageMaturity > 0.35) {
    const foldA = (phys.ageMaturity - 0.35) * 0.18;
    drawSoftOval(ctx, (mouthL[0] + noseTip[0]) * 0.52, (mouthL[1] + noseTip[1]) * 0.52, 14, 22, ramps.skin.midShade, foldA);
    drawSoftOval(ctx, (mouthR[0] + noseTip[0]) * 0.48, (mouthR[1] + noseTip[1]) * 0.52, 14, 22, ramps.skin.midShade, foldA);
  }

  // Eyelid ambient tint & soft lashline tightlining around both eyes
  const drawEyeAccent = (innerUv: [number, number], topUv: [number, number], outerUv: [number, number], botUv: [number, number]) => {
    const pIn = px(innerUv);
    const pTop = px(topUv);
    const pOut = px(outerUv);
    const pBot = px(botUv);

    const eyeSpan = Math.abs(pOut[0] - pIn[0]);
    const lidCol = makeupStyle === 'soft-glam' ? mixHex(ramps.skin.blush, '#965c64', 0.42) : ramps.skin.subsurface;
    drawSoftOval(ctx, pTop[0], pTop[1] - 4, eyeSpan * 0.58, eyeSpan * 0.24, lidCol, makeupStyle === 'soft-glam' ? 0.3 : 0.16);

    ctx.save();
    ctx.strokeStyle = mixHex(ramps.hair.deepShade, '#181114', 0.75);
    ctx.lineCap = 'round';
    ctx.lineWidth = makeupStyle === 'soft-glam' ? 3.2 : 2.2;
    ctx.globalAlpha = makeupStyle === 'bare' ? 0.48 : 0.72;
    ctx.beginPath();
    ctx.moveTo(pIn[0], pIn[1]);
    ctx.quadraticCurveTo(pTop[0], pTop[1] - 1, pOut[0], pOut[1]);
    ctx.stroke();

    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(pIn[0] + (pOut[0] - pIn[0]) * 0.15, pBot[1]);
    ctx.quadraticCurveTo(pBot[0], pBot[1] + 1, pOut[0], pOut[1] + 1);
    ctx.stroke();

    drawSoftOval(ctx, pIn[0], pIn[1], 5, 4, '#c46c6a', 0.28);
    ctx.restore();
  };

  drawEyeAccent(landmarks.lEyeInner, landmarks.lEyeTop, landmarks.lEyeOuter, landmarks.lEyeBot);
  drawEyeAccent(landmarks.rEyeInner, landmarks.rEyeTop, landmarks.rEyeOuter, landmarks.rEyeBot);

  // Feathered individual hair-stroke Eyebrows along actual brow ridge UV points
  const drawBrow = (innerUv: [number, number], archUv: [number, number], outerUv: [number, number], side: 1 | -1) => {
    const pIn = px(innerUv);
    const pArch = px(archUv);
    const pOut = px(outerUv);

    const archLift = browShape === 'high-arch' ? -7 : browShape === 'straight' ? 4 : browShape === 'angled' ? -4 : browShape === 'rounded' ? -3 : 0;
    const thick = browShape === 'thick' ? 1.32 : browShape === 'thin' ? 0.68 : 1.0;

    pArch[1] += archLift;
    if (browShape === 'straight') pOut[1] = (pIn[1] + pArch[1]) * 0.5;

    const browBase = mixHex(ramps.hair.deepShade, ramps.skin.midShade, 0.16);
    const browDark = mixHex(browBase, '#161012', 0.45);

    ctx.save();
    ctx.strokeStyle = browBase;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.44;
    ctx.lineWidth = 8.5 * thick;
    ctx.beginPath();
    ctx.moveTo(pIn[0], pIn[1]);
    ctx.quadraticCurveTo(pArch[0], pArch[1], pOut[0], pOut[1]);
    ctx.stroke();

    const strokes = 32;
    for (let i = 0; i < strokes; i++) {
      const t = i / (strokes - 1);
      const mt = 1 - t;
      const bx = mt * mt * pIn[0] + 2 * mt * t * pArch[0] + t * t * pOut[0];
      const by = mt * mt * pIn[1] + 2 * mt * t * pArch[1] + t * t * pOut[1];
      const halfH = (5.0 - t * 3.0) * thick;
      const dx = side * (3.5 + t * 5.0);
      const dy = -halfH * (1 - t * 0.35);
      ctx.strokeStyle = i % 3 === 0 ? browDark : browBase;
      ctx.globalAlpha = (0.68 + 0.26 * Math.sin(t * Math.PI)) * (R.cel ? 0.96 : 0.88);
      ctx.lineWidth = 1.2 + (1 - t) * 0.8 * thick;
      ctx.beginPath();
      ctx.moveTo(bx - dx * 0.25, by + halfH * 0.45);
      ctx.lineTo(bx + dx * 0.75, by + dy);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawBrow(landmarks.lBrowInner, landmarks.lBrowArch, landmarks.lBrowOuter, 1);
  drawBrow(landmarks.rBrowInner, landmarks.rBrowArch, landmarks.rBrowOuter, -1);

  // Soft Multi-Plane Lips plotted directly around landmarks.mouth* (clamped to true vermilion bounds)
  const lipColor =
    makeupStyle === 'soft-glam'
      ? mixHex(ramps.skin.blush, '#a23b4e', 0.55)
      : makeupStyle === 'bare'
        ? mixHex(ramps.skin.blush, ramps.skin.base, 0.3)
        : mixHex(ramps.skin.blush, '#b3575c', 0.4);

  const lipW = Math.min(Math.abs(mouthL[0] - mouthR[0]), W * 0.112) * (lipFullness === 'heart' ? 0.92 : 1.0);
  const fullMul = lipFullness === 'full' ? 1.24 : lipFullness === 'thin' ? 0.76 : 1.0;
  const mouthLineY = mouthC[1] + 2;
  const upperY = Math.max(upperLipTop[1], mouthLineY - H * 0.015);
  const lowerY = Math.min(lowerLipBot[1], mouthLineY + H * 0.018);
  const lipH = Math.max(12, Math.min(32, (lowerY - upperY) * fullMul));
  const lipLeftX = mouthC[0] + lipW * 0.5;
  const lipRightX = mouthC[0] - lipW * 0.5;

  ctx.save();
  drawSoftOval(ctx, mouthC[0], mouthLineY, lipW * 0.54, lipH * 0.72, lipColor, makeupStyle === 'soft-glam' ? 0.7 : 0.58);
  ctx.globalAlpha = makeupStyle === 'soft-glam' ? 0.8 : 0.66;
  ctx.fillStyle = mixHex(lipColor, ramps.skin.subsurface, 0.22);
  ctx.beginPath();
  ctx.moveTo(lipRightX + 2, mouthLineY);
  ctx.quadraticCurveTo(mouthC[0] - lipW * 0.18, mouthLineY - lipH * 0.48, mouthC[0], mouthLineY - lipH * 0.3);
  ctx.quadraticCurveTo(mouthC[0] + lipW * 0.18, mouthLineY - lipH * 0.48, lipLeftX - 2, mouthLineY);
  ctx.quadraticCurveTo(mouthC[0], mouthLineY + lipH * 0.66, lipRightX + 2, mouthLineY);
  ctx.fill();

  ctx.strokeStyle = mixHex(lipColor, '#3b1c20', 0.7);
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.74;
  ctx.beginPath();
  ctx.moveTo(lipRightX + 5, mouthLineY + 1);
  ctx.quadraticCurveTo(mouthC[0], mouthLineY + 2.5, lipLeftX - 5, mouthLineY + 1);
  ctx.stroke();

  drawSoftOval(ctx, mouthC[0], mouthLineY + lipH * 0.28, lipW * 0.2, lipH * 0.15, '#fff4f0', 0.22);
  drawSoftOval(ctx, mouthC[0], mouthLineY - lipH * 0.38, lipW * 0.13, 3.5, ramps.skin.highlight, 0.24);
  ctx.restore();

  // Freckles / Beauty Mark / Scars
  if (beautyMark === 'freckles') {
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
  } else if (beautyMark !== 'none') {
    ctx.save();
    ctx.fillStyle = mixHex(ramps.skin.midShade, '#231614', 0.72);
    ctx.globalAlpha = 0.78;
    const mx = beautyMark === 'chin' ? chinTip[0] + 18 : rCheek[0] + 14;
    const my = beautyMark === 'chin' ? chinTip[1] - 8 : rEye[1] + 22;
    ctx.beginPath();
    ctx.arc(mx, my, 2.4, 0, Math.PI * 2);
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
    } else {
      ctx.moveTo(lCheek[0] - 10, lCheek[1] - 16);
      ctx.lineTo(lCheek[0] + 18, lCheek[1] + 14);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Facial hair subtle sculpted shading
  if (pal.facialHair && pal.facialHair !== 'none') {
    ctx.save();
    const fhCol = mixHex(ramps.hair.deepShade, ramps.skin.midShade, 0.35);
    drawSoftOval(ctx, chinTip[0], chinTip[1] - 4, 52, 32, fhCol, pal.facialHair === 'stubble' ? 0.26 : 0.48);
    if (pal.facialHair === 'full-beard') {
      drawSoftOval(ctx, lCheek[0] - 14, chinTip[1] - 14, 42, 34, fhCol, 0.36);
      drawSoftOval(ctx, rCheek[0] + 14, chinTip[1] - 14, 42, 34, fhCol, 0.36);
    }
    ctx.restore();
  }

  return canvas;
}

/** Paint a 512x512 linear roughness map (glossier T-zone/eyelids/dewy lips, matte cheeks, subtle pores). */
export function paintUniversalRoughnessCanvas(
  canvas: HTMLCanvasElement,
  landmarks: UniversalSkinLandmarks = DEFAULT_LANDMARKS,
  profile?: RigStyleProfile,
): HTMLCanvasElement {
  const S = 512;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isCel = profile?.theme === 'soft-anime-cel';
  const baseVal = profile?.theme === 'painterly-cozy' ? 202 : isCel ? 178 : 162; // 0.63..0.79
  ctx.fillStyle = `rgb(${baseVal},${baseVal},${baseVal})`;
  ctx.fillRect(0, 0, S, S);

  const px = (uv: [number, number]): [number, number] => [uv[0] * S, (1 - uv[1]) * S];
  const noseTip = px(landmarks.noseTip);
  const noseBridge = px(landmarks.noseBridge);
  const forehead = px(landmarks.foreheadCenter);
  const mouthC = px(landmarks.mouthCenter);
  const lEyeTop = px(landmarks.lEyeTop);
  const rEyeTop = px(landmarks.rEyeTop);
  const chin = px(landmarks.chinTip);

  if (!isCel) {
    // Natural T-zone oil sheen (forehead center + nose bridge/tip + chin)
    drawSoftOval(ctx, forehead[0], forehead[1], 44, 16, '#767676', 0.45);
    drawSoftOval(ctx, noseBridge[0], noseBridge[1], 8, 18, '#6c6c6c', 0.52);
    drawSoftOval(ctx, noseTip[0], noseTip[1], 12, 9, '#626262', 0.62);
    drawSoftOval(ctx, chin[0], chin[1], 18, 9, '#7a7a7a', 0.38);
    // Slightly glossy eyelids
    drawSoftOval(ctx, lEyeTop[0], lEyeTop[1], 14, 7, '#646464', 0.5);
    drawSoftOval(ctx, rEyeTop[0], rEyeTop[1], 14, 7, '#646464', 0.5);
    // Dewy lips (~0.24 roughness)
    drawSoftOval(ctx, mouthC[0], mouthC[1] + 2, 26, 9, '#3e3e3e', 0.85);
  }

  // Fine pore variation in realistic presets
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

/** Backwards-compatible export alias using the unified landmark-driven skin canvas. */
export function paintAnimeFaceCanvas(canvas: HTMLCanvasElement, opts: FacePaintOptions): HTMLCanvasElement {
  return paintUniversalHumanSkinCanvas(canvas, opts, DEFAULT_LANDMARKS);
}

/** Paint both 1024x1024 skin albedo and 512x512 linear roughness maps (Node/Vitest safe). */
export function buildUniversalSkinTextures(
  opts: FacePaintOptions,
  landmarks: UniversalSkinLandmarks,
  profile?: RigStyleProfile,
): { albedoMap: THREE.Texture; roughnessMap: THREE.Texture } {
  if (typeof document === 'undefined') {
    const rgb = hexToRgb(opts.ramps.skin.base);
    const albedoMap = new THREE.DataTexture(new Uint8Array([rgb.r, rgb.g, rgb.b, 255]), 1, 1, THREE.RGBAFormat);
    albedoMap.colorSpace = THREE.SRGBColorSpace;
    albedoMap.needsUpdate = true;

    const rVal = 150;
    const roughnessMap = new THREE.DataTexture(new Uint8Array([rVal, rVal, rVal, 255]), 1, 1, THREE.RGBAFormat);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.needsUpdate = true;
    return { albedoMap, roughnessMap };
  }

  const aCanvas = document.createElement('canvas');
  paintUniversalHumanSkinCanvas(aCanvas, opts, landmarks, profile);
  const albedoMap = new THREE.CanvasTexture(aCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 4;
  albedoMap.needsUpdate = true;

  const rCanvas = document.createElement('canvas');
  paintUniversalRoughnessCanvas(rCanvas, landmarks, profile);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { albedoMap, roughnessMap };
}

export function buildUniversalSkinTexture(opts: FacePaintOptions, landmarks: UniversalSkinLandmarks): THREE.Texture {
  return buildUniversalSkinTextures(opts, landmarks).albedoMap;
}
