import * as THREE from 'three';
import { hexToRgb, mixHex, resolvePhysique, type CharacterRamps, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';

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
  lEyeCenter: [0.589, 0.812],
  rEyeCenter: [0.411, 0.812],
  lEyeInner: [0.556, 0.809],
  lEyeOuter: [0.625, 0.814],
  lEyeTop: [0.583, 0.822],
  lEyeBot: [0.583, 0.803],
  rEyeInner: [0.444, 0.809],
  rEyeOuter: [0.375, 0.814],
  rEyeTop: [0.417, 0.822],
  rEyeBot: [0.417, 0.803],
  lBrowInner: [0.548, 0.842],
  lBrowArch: [0.593, 0.854],
  lBrowOuter: [0.642, 0.844],
  rBrowInner: [0.452, 0.842],
  rBrowArch: [0.407, 0.854],
  rBrowOuter: [0.358, 0.844],
  noseTip: [0.5, 0.752],
  noseBridge: [0.5, 0.808],
  mouthLeft: [0.562, 0.708],
  mouthRight: [0.438, 0.708],
  upperLipTop: [0.5, 0.719],
  lowerLipBottom: [0.5, 0.692],
  mouthCenter: [0.5, 0.707],
  lCheek: [0.645, 0.765],
  rCheek: [0.355, 0.765],
  chinTip: [0.5, 0.652],
  foreheadCenter: [0.5, 0.892],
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
 * - Top half (v in [0.5, 1.0], canvas y in [0, 512]): sculpted head/face features
 * - Bottom half (v in [0.0, 0.5], canvas y in [512, 1024]): seamless neck/clavicle/body tone
 */
export function paintUniversalHumanSkinCanvas(
  canvas: HTMLCanvasElement,
  opts: FacePaintOptions,
  landmarks: UniversalSkinLandmarks = DEFAULT_LANDMARKS,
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

  const px = (uv: [number, number]): [number, number] => [uv[0] * W, (1 - uv[1]) * H];

  // 1. Unified seamless skin base across BOTH head and body zones (zero neck seam at y = 512)
  ctx.fillStyle = ramps.skin.base;
  ctx.fillRect(0, 0, W, H);

  // Subtle head peripheral warmth (left/right back of skull & nape, blending smoothly to base at neck seam y=512)
  const headSideGrad = ctx.createLinearGradient(0, 0, W, 0);
  headSideGrad.addColorStop(0, ramps.skin.subsurface);
  headSideGrad.addColorStop(0.24, ramps.skin.base);
  headSideGrad.addColorStop(0.5, ramps.skin.highlight);
  headSideGrad.addColorStop(0.76, ramps.skin.base);
  headSideGrad.addColorStop(1, ramps.skin.subsurface);
  const headFade = ctx.createLinearGradient(0, 0, 0, H * 0.5);
  headFade.addColorStop(0, 'rgba(255,255,255,0.22)');
  headFade.addColorStop(0.84, 'rgba(255,255,255,0.14)');
  headFade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H * 0.5);
  ctx.clip();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = headSideGrad;
  ctx.fillRect(0, 0, W, H * 0.5);
  ctx.restore();
  void headFade;

  // Fine organic skin micro-grain (breaks up CGI waxiness cleanly without noise speckles)
  ctx.save();
  for (let i = 0; i < 1800; i++) {
    const gx = (((i * 397 + 19) % 1009) / 1009) * W;
    const gy = (((i * 613 + 73) % 1013) / 1013) * H;
    // Keep right around neck seam uniform
    if (Math.abs(gy - H * 0.5) < 10) continue;
    ctx.fillStyle = i % 2 === 0 ? ramps.skin.highlight : ramps.skin.subsurface;
    ctx.globalAlpha = 0.025;
    ctx.fillRect(gx, gy, 2, 2);
  }
  ctx.restore();

  // 2. Body zone subtle anatomical tonal gradients (y in [512, 1024], front centered at u=0.25, back at u=0.75)
  const frontCx = W * 0.25;
  const backCx = W * 0.75;
  // Subtle clavicle & sternum warm depth below neck seam (never touching y=512 seam line)
  drawSoftOval(ctx, frontCx, H * 0.575, W * 0.09, H * 0.032, ramps.skin.subsurface, 0.14);
  drawSoftOval(ctx, frontCx, H * 0.558, W * 0.055, H * 0.018, ramps.skin.highlight, 0.1);
  // Subtle muscle/torso definition when toned
  const tone = clamp01(phys.definitionVisibility * 0.85);
  if (tone > 0.05) {
    drawSoftOval(ctx, frontCx, H * 0.65, W * 0.045, H * 0.055, ramps.skin.midShade, tone * 0.08);
    drawSoftOval(ctx, backCx, H * 0.59, W * 0.075, H * 0.045, ramps.skin.midShade, tone * 0.09);
  }
  // Subtle palm/foot/knee blush
  drawSoftOval(ctx, frontCx - W * 0.055, H * 0.81, W * 0.028, H * 0.032, ramps.skin.blush, 0.08);
  drawSoftOval(ctx, frontCx + W * 0.055, H * 0.81, W * 0.028, H * 0.032, ramps.skin.blush, 0.08);

  // 3. Head zone facial warmth, blush, sockets, eyebrows, lips, and details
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

  // Cheekbone blush + temple highlight + warm nose tip + philtrum/nostril sculptural tint
  const blushAlpha = expr === 'blush' ? 0.42 : 0.14 + R.blush * 0.18 + phys.pumpFlush * 0.08;
  drawSoftOval(ctx, lCheek[0], lCheek[1] + 6, 48, 34, ramps.skin.blush, blushAlpha);
  drawSoftOval(ctx, rCheek[0], rCheek[1] + 6, 48, 34, ramps.skin.blush, blushAlpha);
  drawSoftOval(ctx, noseTip[0], noseTip[1], 24, 16, ramps.skin.blush, blushAlpha * 0.65);
  drawSoftOval(ctx, noseTip[0] - 11, noseTip[1] + 8, 7, 5, ramps.skin.midShade, 0.28);
  drawSoftOval(ctx, noseTip[0] + 11, noseTip[1] + 8, 7, 5, ramps.skin.midShade, 0.28);
  drawSoftOval(ctx, noseBridge[0], noseBridge[1], 10, 26, ramps.skin.highlight, 0.14);
  // Subtle under-chin & jawline definition
  drawSoftOval(ctx, chinTip[0], chinTip[1] + 24, 60, 20, ramps.skin.midShade, 0.22);
  // Soft nasolabial warmth with age
  if (phys.ageMaturity > 0.35) {
    const foldA = (phys.ageMaturity - 0.35) * 0.18;
    drawSoftOval(ctx, (mouthL[0] + noseTip[0]) * 0.52, (mouthL[1] + noseTip[1]) * 0.52, 14, 22, ramps.skin.midShade, foldA);
    drawSoftOval(ctx, (mouthR[0] + noseTip[0]) * 0.48, (mouthR[1] + noseTip[1]) * 0.52, 14, 22, ramps.skin.midShade, foldA);
  }

  // Eyelid ambient tint & soft lashline tightlining around both eyes
  const drawEyeAccent = (
    innerUv: [number, number],
    topUv: [number, number],
    outerUv: [number, number],
    botUv: [number, number],
    center: [number, number],
  ) => {
    const pIn = px(innerUv);
    const pTop = px(topUv);
    const pOut = px(outerUv);
    const pBot = px(botUv);

    // Warm upper eyelid wash
    const eyeSpan = Math.abs(pOut[0] - pIn[0]);
    const lidCol = makeupStyle === 'soft-glam' ? mixHex(ramps.skin.blush, '#965c64', 0.4) : ramps.skin.subsurface;
    drawSoftOval(ctx, pTop[0], pTop[1] - 4, eyeSpan * 0.58, eyeSpan * 0.24, lidCol, makeupStyle === 'soft-glam' ? 0.28 : 0.14);

    // Subtle dark espresso tightline along upper lash edge
    ctx.save();
    ctx.strokeStyle = mixHex(ramps.hair.deepShade, '#181114', 0.72);
    ctx.lineCap = 'round';
    ctx.lineWidth = makeupStyle === 'soft-glam' ? 3.2 : 2.1;
    ctx.globalAlpha = makeupStyle === 'bare' ? 0.42 : 0.68;
    ctx.beginPath();
    ctx.moveTo(pIn[0], pIn[1]);
    ctx.quadraticCurveTo(pTop[0], pTop[1] - 1, pOut[0], pOut[1]);
    ctx.stroke();

    // Very soft lower lash edge definition
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(pIn[0] + (pOut[0] - pIn[0]) * 0.15, pBot[1]);
    ctx.quadraticCurveTo(pBot[0], pBot[1] + 1, pOut[0], pOut[1] + 1);
    ctx.stroke();

    // Caruncle (inner tear corner) moist pink warmth
    drawSoftOval(ctx, pIn[0], pIn[1], 5, 4, '#c46c6a', 0.26);
    void center;
    ctx.restore();
  };

  drawEyeAccent(landmarks.lEyeInner, landmarks.lEyeTop, landmarks.lEyeOuter, landmarks.lEyeBot, lEye);
  drawEyeAccent(landmarks.rEyeInner, landmarks.rEyeTop, landmarks.rEyeOuter, landmarks.rEyeBot, rEye);

  // Feathered individual hair-stroke Eyebrows along actual brow ridge UV points
  const drawBrow = (innerUv: [number, number], archUv: [number, number], outerUv: [number, number], side: 1 | -1) => {
    const pIn = px(innerUv);
    const pArch = px(archUv);
    const pOut = px(outerUv);

    const archLift = browShape === 'high-arch' ? -8 : browShape === 'straight' ? 4 : browShape === 'angled' ? -4 : browShape === 'rounded' ? -3 : 0;
    const thick = browShape === 'thick' ? 1.35 : browShape === 'thin' ? 0.65 : 1.0;

    pArch[1] += archLift;
    if (browShape === 'straight') pOut[1] = (pIn[1] + pArch[1]) * 0.5;

    const browBase = mixHex(ramps.hair.deepShade, ramps.skin.midShade, 0.18);
    const browDark = mixHex(browBase, '#161012', 0.45);

    ctx.save();
    // Soft powder under-tint
    ctx.strokeStyle = browBase;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 9 * thick;
    ctx.beginPath();
    ctx.moveTo(pIn[0], pIn[1]);
    ctx.quadraticCurveTo(pArch[0], pArch[1], pOut[0], pOut[1]);
    ctx.stroke();

    // 28 tapered individual brow hair strokes
    const strokes = 28;
    for (let i = 0; i < strokes; i++) {
      const t = i / (strokes - 1);
      const mt = 1 - t;
      const bx = mt * mt * pIn[0] + 2 * mt * t * pArch[0] + t * t * pOut[0];
      const by = mt * mt * pIn[1] + 2 * mt * t * pArch[1] + t * t * pOut[1];
      const halfH = (5.5 - t * 3.2) * thick;
      const dx = side * (3.5 + t * 5.0);
      const dy = -halfH * (1 - t * 0.35);
      ctx.strokeStyle = i % 3 === 0 ? browDark : browBase;
      ctx.globalAlpha = (0.65 + 0.28 * Math.sin(t * Math.PI)) * (R.cel ? 0.96 : 0.88);
      ctx.lineWidth = 1.3 + (1 - t) * 0.85 * thick;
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
        ? mixHex(ramps.skin.blush, ramps.skin.base, 0.32)
        : mixHex(ramps.skin.blush, '#b3575c', 0.38);

  const lipW = Math.min(Math.abs(mouthL[0] - mouthR[0]), W * 0.112) * (lipFullness === 'heart' ? 0.92 : 1.0);
  const fullMul = lipFullness === 'full' ? 1.24 : lipFullness === 'thin' ? 0.76 : 1.0;
  const mouthLineY = mouthC[1] + 2;
  const upperY = Math.max(upperLipTop[1], mouthLineY - H * 0.016);
  const lowerY = Math.min(lowerLipBot[1], mouthLineY + H * 0.02);
  const lipH = Math.max(12, Math.min(34, (lowerY - upperY) * fullMul));
  const lipLeftX = mouthC[0] + lipW * 0.5;
  const lipRightX = mouthC[0] - lipW * 0.5;

  ctx.save();
  // Soft vermilion outer feathering
  drawSoftOval(ctx, mouthC[0], mouthLineY, lipW * 0.54, lipH * 0.72, lipColor, makeupStyle === 'soft-glam' ? 0.68 : 0.56);
  // Crisp sculpted cupid's bow upper lip + fuller lower lip pillow
  ctx.globalAlpha = makeupStyle === 'soft-glam' ? 0.78 : 0.64;
  ctx.fillStyle = mixHex(lipColor, ramps.skin.subsurface, 0.22);
  ctx.beginPath();
  ctx.moveTo(lipRightX + 2, mouthLineY);
  ctx.quadraticCurveTo(mouthC[0] - lipW * 0.18, mouthLineY - lipH * 0.48, mouthC[0], mouthLineY - lipH * 0.3);
  ctx.quadraticCurveTo(mouthC[0] + lipW * 0.18, mouthLineY - lipH * 0.48, lipLeftX - 2, mouthLineY);
  ctx.quadraticCurveTo(mouthC[0], mouthLineY + lipH * 0.66, lipRightX + 2, mouthLineY);
  ctx.fill();

  // Inner lip parting crease
  ctx.strokeStyle = mixHex(lipColor, '#3b1c20', 0.68);
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(lipRightX + 5, mouthLineY + 1);
  ctx.quadraticCurveTo(mouthC[0], mouthLineY + 2.5, lipLeftX - 5, mouthLineY + 1);
  ctx.stroke();

  // Soft lower-lip dewy highlight & cupid's bow peak highlight
  drawSoftOval(ctx, mouthC[0], mouthLineY + lipH * 0.28, lipW * 0.2, lipH * 0.15, '#fff4f0', 0.2);
  drawSoftOval(ctx, mouthC[0], mouthLineY - lipH * 0.38, lipW * 0.13, 3.5, ramps.skin.highlight, 0.22);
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

  // Facial hair subtle sculpted shading (stubble / goatee / beard)
  if (pal.facialHair && pal.facialHair !== 'none') {
    ctx.save();
    const fhCol = mixHex(ramps.hair.deepShade, ramps.skin.midShade, 0.35);
    drawSoftOval(ctx, chinTip[0], chinTip[1] - 4, 52, 32, fhCol, pal.facialHair === 'stubble' ? 0.24 : 0.46);
    if (pal.facialHair === 'full-beard') {
      drawSoftOval(ctx, lCheek[0] - 14, chinTip[1] - 14, 42, 34, fhCol, 0.34);
      drawSoftOval(ctx, rCheek[0] + 14, chinTip[1] - 14, 42, 34, fhCol, 0.34);
    }
    ctx.restore();
  }

  return canvas;
}

/** Backwards-compatible export alias using the unified landmark-driven skin canvas. */
export function paintAnimeFaceCanvas(canvas: HTMLCanvasElement, opts: FacePaintOptions): HTMLCanvasElement {
  return paintUniversalHumanSkinCanvas(canvas, opts, DEFAULT_LANDMARKS);
}

/** Paint a dedicated high-detail 1024x1024 head portrait texture mapped into v=[0.5, 1.0]. */
export function buildUniversalSkinTexture(opts: FacePaintOptions, landmarks: UniversalSkinLandmarks): THREE.Texture {
  if (typeof document === 'undefined') {
    const rgb = hexToRgb(opts.ramps.skin.base);
    const tex = new THREE.DataTexture(new Uint8Array([rgb.r, rgb.g, rgb.b, 255]), 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  paintUniversalHumanSkinCanvas(canvas, opts, landmarks);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
