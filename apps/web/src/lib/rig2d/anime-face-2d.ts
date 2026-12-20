// Clean multi-angle anime face, eye, expression, makeup, and vitals renderer.
// Supports Front, 3/4, True Side Profile (distinct anime nose/lip/chin silhouette),
// 3/4 Back / Over-the-Shoulder Glance, and Full Back views across all 5 art styles + custom styles.

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame } from './rig2d-skeleton';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { hidesHumanEars } from './animal-face-2d';
import type { SurfaceLight } from './surface-light';
import {
  animeOutlineWidth,
  clamp,
  deriveShadowColor,
  deriveSkinInk,
  deriveSubsurfaceColor,
  drawAirbrushGlow,
  drawSweatDrop,
  lerp,
  mixHexColors,
  rgbaOf,
  shadeColor,
} from './anime-style-helpers';

function drawAnimeEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  side: -1 | 1,
  blink: number,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  skinInk: string,
  outlineW: number,
  isProfile = false,
  zScale = 1,
): void {
  const f = frame.face;
  const v = frame.vitals;
  const makeup = palette.makeupConfig;
  const tiredDroop = v.tiredness * 0.26;
  const openRatio = clamp((1 - blink) * (1 + f.wideEyes * 0.22 - f.eyeSquint * 0.28 - tiredDroop), 0.05, 1.25);
  const effH = h * openRatio;

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle eyeshadow wash above the upper lid when makeup is active
  if (makeup?.eyeshadowIntensity && makeup.eyeshadowIntensity > 0.05) {
    drawAirbrushGlow(ctx, 0, -h * 0.55, w * 1.35, h * 0.72, makeup.eyeshadowColor ?? '#c47a8e', clamp(makeup.eyeshadowIntensity * 0.45, 0, 0.55));
  }

  // Tired under-eye shadow line when energyPct is low
  if (v.tiredness > 0.28) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.65, h * 0.82);
    ctx.quadraticCurveTo(0, h * 1.06, w * 0.65, h * 0.78);
    ctx.strokeStyle = rgbaOf(skinInk, v.tiredness * 0.32);
    ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.52);
    ctx.stroke();
  }

  // Closed or blinking eye -> graceful curved anime eyelash arch
  if (openRatio < 0.16) {
    const smileLift = f.smile > 0.45 ? -h * 0.35 : h * 0.22;
    ctx.beginPath();
    ctx.moveTo(-w * 0.98, 0);
    ctx.quadraticCurveTo(0, smileLift, w * 0.98, 0);
    ctx.strokeStyle = '#1b1420';
    ctx.lineWidth = Math.max(0.75 * zScale, outlineW * (1.05 + style.render.lashes * 0.55));
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Almond / anime eye aperture path
  const drawAperture = () => {
    ctx.beginPath();
    if (isProfile) {
      ctx.moveTo(-w * 0.78, -effH * 0.15);
      ctx.quadraticCurveTo(w * 0.1, -effH * 1.05, w * 0.85, -effH * 0.12);
      ctx.quadraticCurveTo(w * 0.2, effH * 0.96, -w * 0.78, effH * 0.32);
    } else {
      ctx.moveTo(-w, effH * 0.08);
      ctx.bezierCurveTo(-w * 0.62, -effH * 1.08, w * 0.62, -effH * 1.08, w, effH * 0.06);
      ctx.bezierCurveTo(w * 0.58, effH * 0.98, -w * 0.58, effH * 0.98, -w, effH * 0.08);
    }
    ctx.closePath();
  };

  // Sclera fill
  drawAperture();
  ctx.fillStyle = '#fcfcff';
  ctx.fill();

  // Clip interior for iris, upper-lid shadow, pupil, and catchlights
  ctx.save();
  drawAperture();
  ctx.clip();

  // Soft sclera upper-lid cast shadow (gives instant Live2D depth!)
  ctx.fillStyle = 'rgba(130, 140, 178, 0.22)';
  ctx.fillRect(-w * 1.2, -effH * 1.2, w * 2.4, effH * 0.68);

  // Iris center tracks gaze smoothly
  const ix = f.gazeX * w * 0.34 + (isProfile ? w * 0.18 : 0);
  const iy = f.gazeY * effH * 0.24 - effH * 0.04;
  const irisRx = w * (isProfile ? 0.42 : 0.54);
  const irisRy = h * 0.74;
  const eyeHex = gradeHex(palette.eyeColor ?? '#4a729c', style.render);
  const irisDark = shadeColor(eyeHex, 0.46);
  const irisLight = shadeColor(eyeHex, 1.42);

  // Dual-tone vertical anime iris gradient (dark upper -> luminous lower crescent)
  ctx.beginPath();
  ctx.ellipse(ix, iy, irisRx, irisRy, 0, 0, Math.PI * 2);
  if (style.render.irisGradient) {
    const iGrad = ctx.createLinearGradient(ix, iy - irisRy, ix, iy + irisRy);
    iGrad.addColorStop(0, irisDark);
    iGrad.addColorStop(0.45, eyeHex);
    iGrad.addColorStop(0.84, irisLight);
    iGrad.addColorStop(1, mixHexColors(irisLight, '#ffffff', 0.32));
    ctx.fillStyle = iGrad;
  } else {
    ctx.fillStyle = eyeHex;
  }
  ctx.fill();

  // Crisp limbal ring around iris
  ctx.strokeStyle = rgbaOf(irisDark, 0.78);
  ctx.lineWidth = Math.max(0.45 * zScale, outlineW * 0.72);
  ctx.stroke();

  // Lower luminous crescent highlight inside iris
  ctx.beginPath();
  ctx.arc(ix, iy + irisRy * 0.22, irisRx * 0.56, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.strokeStyle = rgbaOf('#ffffff', 0.42 + v.pupilDilation * 0.18);
  ctx.lineWidth = Math.max(0.8, irisRx * 0.18);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Dynamic pupil (expands with arousalDilate / flush!)
  const pupilScale = lerp(0.38, 0.54, v.pupilDilation);
  ctx.beginPath();
  ctx.ellipse(ix, iy - irisRy * 0.04, irisRx * pupilScale, irisRy * pupilScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#14111d';
  ctx.fill();

  // Upper eyelid drop shadow cast across top of iris
  ctx.fillStyle = rgbaOf('#1c1528', 0.32);
  ctx.fillRect(-w * 1.2, -effH * 1.2, w * 2.4, effH * 0.58);

  // Primary & secondary anime specular catchlights
  const clSize = Math.max(1.0, irisRx * (0.28 + v.pupilDilation * 0.08));
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(ix - irisRx * 0.36, iy - irisRy * 0.32, clSize * 0.92, clSize * 0.72, -0.25, 0, Math.PI * 2);
  ctx.fill();
  if (style.render.catchlights >= 2 || v.pupilDilation > 0.5) {
    ctx.beginPath();
    ctx.arc(ix + irisRx * 0.32, iy + irisRy * 0.28, clSize * 0.44, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Sculpted upper eyelash ribbon (graceful outer sweep, crisp anime open-bottom look!)
  const lashW = Math.max(0.75 * zScale, outlineW * (1.0 + style.render.lashes * 0.72));
  const wingExtra = makeup?.eyelinerStyle === 'winged' || makeup?.eyelinerStyle === 'dramatic' ? w * 0.24 : w * 0.08;
  ctx.beginPath();
  ctx.moveTo(-w * (side < 0 ? 1.02 + wingExtra / w : 0.96), effH * 0.04);
  ctx.bezierCurveTo(-w * 0.54, -effH * 1.08, w * 0.54, -effH * 1.08, w * (side > 0 ? 1.02 + wingExtra / w : 0.96), effH * 0.02);
  ctx.strokeStyle = '#1d1524';
  ctx.lineWidth = lashW;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Whisper-thin lower lash hint (NO heavy dark lower outline!)
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, effH * 0.78);
  ctx.quadraticCurveTo(0, effH * 0.9, w * 0.42, effH * 0.78);
  ctx.strokeStyle = rgbaOf(skinInk, 0.32);
  ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.42);
  ctx.stroke();

  // Delicate double-eyelid crease line above eye
  if (style.render.line > 0.2) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.74, -effH * 0.98 - h * 0.16);
    ctx.quadraticCurveTo(0, -effH * 1.24 - h * 0.22, w * 0.74, -effH * 0.94 - h * 0.14);
    ctx.strokeStyle = rgbaOf(skinInk, 0.42);
    ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.48);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAnimeMouth(
  ctx: CanvasRenderingContext2D,
  mx: number,
  my: number,
  r: number,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  skinInk: string,
  outlineW: number,
  isProfile = false,
  zScale = 1,
): void {
  const f = frame.face;
  const v = frame.vitals;
  const makeup = palette.makeupConfig;
  // Delicate modern anime mouth width (dainty curved rose line, never a heavy flat bar!)
  const fullMul = palette.lipFullness === 'full' ? 1.2 : palette.lipFullness === 'thin' ? 0.8 : 1;
  const mouthW = r * (isProfile ? 0.14 : 0.19) * (1 - f.pout * 0.3);
  const openY = r * (0.04 + f.jawOpen * 0.22 + f.lipPart * 0.11);
  const curve = (f.smile - f.frown) * r * 0.11;

  const baseLipCol =
    makeup?.lipColor && (makeup.lipIntensity ?? 0) > 0.1
      ? mixHexColors('#d67f89', makeup.lipColor, clamp(makeup.lipIntensity ?? 0.5, 0, 1))
      : mixHexColors(gradeHex(palette.skin, style.render), '#d16b78', 0.45);
  const lipGloss = clamp(Math.max(makeup?.lipGloss ?? 0, v.lipGloss * 0.55), 0, 1);

  ctx.save();
  if (f.jawOpen > 0.11 || f.lipPart > 0.14) {
    // Open expressive anime mouth (cavity + upper teeth glint + tongue + glossy lower lip)
    ctx.beginPath();
    ctx.moveTo(mx - mouthW, my - openY * 0.15);
    ctx.quadraticCurveTo(mx, my - openY * 0.85, mx + mouthW, my - openY * 0.15);
    ctx.quadraticCurveTo(mx, my + openY * 1.18, mx - mouthW, my - openY * 0.15);
    ctx.closePath();
    ctx.fillStyle = '#6c2233';
    ctx.fill();

    ctx.save();
    ctx.clip();
    // Subtle upper teeth line
    if (f.jawOpen > 0.18) {
      ctx.fillStyle = '#fff9f8';
      ctx.fillRect(mx - mouthW * 0.82, my - openY * 0.9, mouthW * 1.64, openY * 0.44);
    }
    // Warm shaded tongue (protrudes cleanly during lick/oral states)
    const tOut = f.tongueOut;
    const tLift = -f.tongueLift * r * 0.14;
    ctx.beginPath();
    ctx.ellipse(mx, my + openY * 0.55 + tOut * r * 0.14 + tLift, mouthW * 0.72, Math.max(openY * 0.58, r * 0.12), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#eb8496';
    ctx.fill();
    ctx.restore();

    // Extended tongue outside lips if actively protruding
    if (f.tongueOut > 0.25) {
      const ext = r * (f.tongueOut - 0.15) * 0.36;
      const tLift = -f.tongueLift * r * 0.14;
      ctx.beginPath();
      ctx.ellipse(
        mx + (isProfile ? frame.facingSign * ext * 0.45 : 0),
        my + openY * 0.68 + ext * 0.4 + tLift,
        mouthW * 0.58,
        ext * 0.75,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = '#ec8395';
      ctx.fill();
      ctx.strokeStyle = '#b45266';
      ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.56);
      ctx.stroke();
    }

    ctx.strokeStyle = mixHexColors(skinInk, baseLipCol, 0.55);
    ctx.lineWidth = Math.max(0.48 * zScale, outlineW * 0.72);
    ctx.stroke();
  } else {
    // Closed anime lips: soft upper cupid's bow + tinted lower lip pillow + specular gloss dot
    ctx.beginPath();
    ctx.moveTo(mx - mouthW, my);
    ctx.quadraticCurveTo(mx, my + curve, mx + mouthW, my);
    ctx.strokeStyle = mixHexColors(skinInk, '#8d3e4d', 0.48);
    ctx.lineWidth = Math.max(0.55 * zScale, outlineW * 0.78);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Soft tinted lower lip fill
    ctx.beginPath();
    ctx.ellipse(mx, my + r * 0.055 * fullMul + curve * 0.35, mouthW * 0.68, r * 0.068 * fullMul, 0, 0, Math.PI * 2);
    ctx.fillStyle = rgbaOf(baseLipCol, 0.36 + (makeup?.lipIntensity ?? 0) * 0.35);
    ctx.fill();

    if (lipGloss > 0.2) {
      ctx.beginPath();
      ctx.ellipse(mx - mouthW * 0.14, my + r * 0.055 * fullMul + curve * 0.32, mouthW * 0.26, r * 0.025, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${(lipGloss * 0.65).toFixed(2)})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Draw the complete illustrated anime head, ears, facial features, makeup, glasses, and expression cues.
 */
export function drawAnimeHeadAndFace(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  skinFill: string | CanvasPattern,
  style: ArtStylePreset,
  surface?: SurfaceLight,
): void {
  const h = frame.joints.head;
  const r = frame.headRadiusPx;
  const f = frame.face;
  const v = frame.vitals;
  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, frame.scalePx) * (surface?.profile.line ?? 1);
  const skinBase = gradeHex(palette.skin, style.render);
  const skinShade = deriveShadowColor(palette.skin, style, 0.28);
  const skinInk = deriveSkinInk(palette.skinShade, style);
  const sssCol = deriveSubsurfaceColor(skinBase);

  const sinYaw = Math.sin(frame.headYawRad ?? frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const cosYaw = Math.cos(frame.headYawRad ?? frame.viewYawRad);
  const viewPitch = frame.viewPitchRad ?? 0;
  const sinP = Math.sin(viewPitch);
  const under = clamp(-sinP, 0, 1);
  const over = clamp(sinP, 0, 1);
  const isFullBack = frame.isBackView && !frame.lookBackActive;
  const isProfile = !isFullBack && Math.abs(sinYaw) > 0.74;
  const dir = frame.lookBackActive ? frame.facingSign : sinYaw >= -0.05 ? 1 : -1;

  // Jaw/chin shape modifiers from character customization + body-fat cheek softness
  const jawMul = clamp((palette.jawWidthScale ?? 1) * (1 + v.softness * 0.09), 0.82, 1.2);
  const chinMul = clamp(palette.chinLengthScale ?? 1, 0.85, 1.18);
  const eyeScale = clamp(style.render.eyeScale * (((palette.eyeSizePct ?? 50) / 50) * 0.24 + 0.88), 0.78, 1.55);

  ctx.save();
  ctx.translate(h.x, h.y);
  // Subtle head tilt following neck/head bone orientation
  const headTilt = clamp(frame.anchors.head.angleRad * 0.38, -0.35, 0.35);
  ctx.rotate(headTilt);

  // Ears drawn behind face silhouette (for front/3/4/back), shifting opposite face pitch (Live2D depth parallax)
  const earY = r * (0.12 + under * 0.24 - over * 0.22);
  const drawEar = (ex: number, ey: number, earSide: number) => {
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.16, r * 0.26, earSide * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = skinFill;
    ctx.fill();
    if (outlineW > 0) {
      ctx.strokeStyle = skinInk;
      ctx.lineWidth = outlineW * 0.78;
      ctx.stroke();
    }
    // Inner ear shadow curve
    ctx.beginPath();
    ctx.arc(ex - earSide * r * 0.03, ey, r * 0.09, Math.PI * 0.4, Math.PI * 1.6, earSide > 0);
    ctx.strokeStyle = rgbaOf(skinInk, 0.45);
    ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.52);
    ctx.stroke();
    // Ear flush during high blush/arousal
    if (v.flushStrength > 0.25) {
      drawAirbrushGlow(ctx, ex, ey, r * 0.15, r * 0.2, '#e8687c', v.flushStrength * 0.42);
    }
    // Earrings
    if (palette.earrings && palette.earrings !== 'none') {
      ctx.beginPath();
      ctx.arc(ex + earSide * r * 0.03, ey + r * 0.24, r * 0.08, 0, Math.PI * 2);
      ctx.fillStyle = '#f5d061';
      ctx.fill();
      ctx.strokeStyle = '#926c15';
      ctx.lineWidth = 0.45 * zScale;
      ctx.stroke();
    }
  };

  // Animal heads wear their ears on the crown (species layers), so the human ear is left out.
  const humanEars = !hidesHumanEars(resolveBodyPlanDescriptor(palette).headMorph);
  if (!isProfile && humanEars) {
    if (sinYaw <= 0.35) drawEar(r * 0.93, earY, 1);
    if (sinYaw >= -0.35) drawEar(-r * 0.93, earY, -1);
  }

  // Live2D submental / under-jaw plane when camera looks up from below (`under > 0.08`)
  if (under > 0.08) {
    const ndx = frame.joints.neck.x - h.x;
    const ndy = frame.joints.neck.y - h.y;
    const cosT = Math.cos(-headTilt);
    const sinT = Math.sin(-headTilt);
    const neckLocalX = clamp(ndx * cosT - ndy * sinT, -r * 0.45, r * 0.45);
    const neckLocalY = clamp(ndx * sinT + ndy * cosT, r * 0.68, r * 1.28);
    const neckW = r * 0.36;
    ctx.save();
    ctx.beginPath();
    if (isProfile) {
      const pShift = sinP * r * 0.32;
      ctx.moveTo(-dir * r * 0.54, r * 0.54 + pShift * 0.55);
      ctx.lineTo(neckLocalX - dir * neckW * 0.8, neckLocalY);
      ctx.lineTo(neckLocalX + dir * neckW * 0.8, neckLocalY);
      ctx.quadraticCurveTo(dir * r * 0.32, r * 0.96 * chinMul + pShift * 0.85, dir * r * 0.52, r * 1.02 * chinMul + pShift * 0.95);
    } else {
      const jawSpan = r * 0.58 * jawMul;
      const jawY = r * (0.42 - under * 0.16);
      ctx.moveTo(-jawSpan, jawY);
      ctx.quadraticCurveTo(lerp(-jawSpan, neckLocalX - neckW, 0.55), lerp(jawY, neckLocalY, 0.72), neckLocalX - neckW, neckLocalY);
      ctx.lineTo(neckLocalX + neckW, neckLocalY);
      ctx.quadraticCurveTo(lerp(jawSpan, neckLocalX + neckW, 0.55), lerp(jawY, neckLocalY, 0.72), jawSpan, jawY);
    }
    ctx.closePath();
    ctx.fillStyle = skinFill;
    ctx.fill();
    ctx.fillStyle = rgbaOf(skinShade, 0.34 * under);
    ctx.fill();
    if (outlineW > 0) {
      ctx.strokeStyle = skinInk;
      ctx.lineWidth = outlineW * 0.88;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  // Head silhouette path (True Side Profile vs Front / 3/4 tapered anime chin with 2.5D pitch warp)
  const traceHead = () => {
    ctx.beginPath();
    if (isProfile) {
      const pShift = sinP * r * 0.32;
      // Authentic anime side-profile face contour with pitch rotation
      ctx.moveTo(-dir * r * 0.86, -r * 0.15 - pShift * 0.25);
      ctx.bezierCurveTo(-dir * r * 0.95, -r * (1.06 - under * 0.14 + over * 0.08), dir * r * 0.72, -r * (1.12 - under * 0.16 + over * 0.1), dir * r * 0.82, -r * 0.26 + pShift * 0.75);
      // Brow dip -> nose bridge -> delicate anime nose tip
      ctx.lineTo(dir * r * 0.8, -r * 0.06 + pShift * 0.85);
      ctx.lineTo(dir * r * 1.03, r * 0.2 + pShift);
      ctx.quadraticCurveTo(dir * r * 0.94, r * 0.29 + pShift, dir * r * 0.84, r * 0.32 + pShift);
      // Upper lip -> lower lip -> refined anime chin
      ctx.lineTo(dir * r * 0.88, r * 0.46 + pShift * 0.95);
      ctx.lineTo(dir * r * 0.83, r * 0.56 + pShift * 0.95);
      ctx.lineTo(dir * r * 0.86, r * 0.68 + pShift * 0.92);
      ctx.quadraticCurveTo(dir * r * 0.82, r * 0.98 * chinMul + pShift * 0.9, dir * r * 0.52, r * 1.02 * chinMul + pShift * 0.9);
      // Jawline back to ear/nape
      ctx.quadraticCurveTo(-dir * r * 0.12, r * 0.96 + pShift * 0.68, -dir * r * 0.58, r * 0.58 + pShift * 0.36);
      ctx.quadraticCurveTo(-dir * r * 0.82, r * 0.25 + pShift * 0.1, -dir * r * 0.86, -r * 0.15 - pShift * 0.25);
    } else {
      // Refined modern anime oval with slender jaw & graceful chin taper
      const shift = (frame.lookBackActive ? dir * 0.26 : sinYaw * 0.24) * r;
      const wL = r * 0.85 * jawMul * (1 + under * 0.04);
      const wR = r * 0.85 * jawMul * (1 + under * 0.04);
      const topCtrlY = -r * (1.08 - under * 0.18 + over * 0.12);
      const chinY = r * (1.05 * chinMul - under * 0.32 + over * 0.08);
      const sideY = -r * (0.12 + under * 0.08 - over * 0.06);
      const jawCtrlY = r * (0.46 - under * 0.18 + over * 0.08);
      ctx.moveTo(-wL, sideY);
      ctx.bezierCurveTo(-wL * 1.04, topCtrlY, wR * 1.04, topCtrlY, wR, sideY);
      ctx.bezierCurveTo(wR * 0.92, jawCtrlY, shift + wR * (0.36 + under * 0.1), chinY * 0.92, shift, chinY);
      ctx.bezierCurveTo(shift - wL * (0.36 + under * 0.1), chinY * 0.92, -wL * 0.92, jawCtrlY, -wL, sideY);
    }
    ctx.closePath();
  };

  traceHead();
  ctx.fillStyle = skinFill;
  ctx.fill();

  // Clip head interior for volumetric/cel shading, subsurface edge bounce, and blush
  ctx.save();
  traceHead();
  ctx.clip();

  // Directional form shadow + warm subsurface bounce along jaw & far cheek
  const shadowSideSign = isProfile ? -dir : sinYaw >= 0 ? -1 : 1;
  if (style.render.cel) {
    // Crisp 2-tone cel crescent along shadow side of face & under chin
    ctx.beginPath();
    ctx.ellipse(shadowSideSign * r * 0.62, r * 0.42, r * 0.72, r * 1.1, shadowSideSign * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = rgbaOf(skinShade, 0.36);
    ctx.fill();
  } else {
    const faceGrad = ctx.createLinearGradient(-shadowSideSign * r, -r * 0.6, shadowSideSign * r * 1.1, r * 0.95);
    faceGrad.addColorStop(0, 'rgba(255,255,255,0.12)');
    faceGrad.addColorStop(0.58, 'rgba(0,0,0,0)');
    faceGrad.addColorStop(0.84, rgbaOf(sssCol, 0.16 * style.render.shading));
    faceGrad.addColorStop(1, rgbaOf(skinShade, 0.36 * style.render.shading));
    ctx.fillStyle = faceGrad;
    ctx.fillRect(-r * 1.3, -r * 1.3, r * 2.6, r * 2.6);
  }

  // Rim light along the lit cheek edge
  if (style.render.rimLight > 0.08) {
    ctx.strokeStyle = rgbaOf(style.render.rimColor, style.render.rimLight * 0.52);
    ctx.lineWidth = Math.max(1.1, r * 0.1);
    traceHead();
    ctx.stroke();
  }
  if (viewPitch < -0.15) {
    const chinShade = clamp((-viewPitch - 0.15) / 0.85, 0, 1);
    ctx.beginPath();
    ctx.ellipse(0, r * (0.86 - under * 0.24), r * 0.82, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fillStyle = rgbaOf(skinShade, 0.28 * chinShade);
    ctx.fill();
  }
  ctx.restore();

  if (outlineW > 0) {
    traceHead();
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  // In full back view (without look-back), hair covers the rear cranium — draw nape detail if pitched up, then return.
  if (isFullBack) {
    if (under > 0.12) {
      ctx.strokeStyle = rgbaOf(skinInk, 0.3 * under);
      ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.48);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, r * 0.56);
      ctx.quadraticCurveTo(-r * 0.12, r * 0.72, -r * 0.16, r * 0.86);
      ctx.moveTo(r * 0.18, r * 0.56);
      ctx.quadraticCurveTo(r * 0.12, r * 0.72, r * 0.16, r * 0.86);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Side-profile ear sits on top of the head silhouette
  if (isProfile && humanEars) {
    drawEar(-dir * r * 0.24, earY + r * 0.04, -dir);
  }

  // Clean anime eye spacing (1 full eye-width gap across nose bridge across front & 3/4)
  const pitchShiftY = sinP * r * 0.42;
  const faceShiftX = isProfile ? dir * r * 0.38 : (frame.lookBackActive ? dir * 0.24 : sinYaw * 0.24) * r;
  const eyeY = r * 0.08 + pitchShiftY;
  const eyeSpan = r * 0.41 * clamp(Math.abs(cosYaw) * 0.7 + 0.34, 0.4, 1);
  const eyeW = r * 0.175 * eyeScale * (isProfile ? 0.72 : 1);
  const eyeH = r * 0.145 * eyeScale * lerp(1, 0.72, Math.abs(sinP));

  // Airbrushed anime cheek & nose-bridge blush (combines style.render.blush + face.blush + vitals.flushStrength + makeup)
  const blushCol = palette.makeupConfig?.blushColor ?? '#f07488';
  const blushAmt = clamp(
    style.render.blush * 0.4 + f.blush * 0.48 + v.flushStrength * 0.46 + (palette.makeupConfig?.blushIntensity ?? 0) * 0.32,
    0,
    0.78,
  );
  if (blushAmt > 0.06) {
    if (isProfile) {
      drawAirbrushGlow(ctx, dir * r * 0.46, eyeY + r * 0.28, r * 0.28, r * 0.15, blushCol, blushAmt * 0.65);
    } else {
      drawAirbrushGlow(ctx, faceShiftX - eyeSpan * 1.05, eyeY + r * 0.27, r * 0.27, r * 0.14, blushCol, blushAmt * 0.62);
      drawAirbrushGlow(ctx, faceShiftX + eyeSpan * 1.05, eyeY + r * 0.27, r * 0.27, r * 0.14, blushCol, blushAmt * 0.62);
      if (v.flushStrength > 0.35) {
        // Subtle warm blush connecting across the nose bridge when heavily flushed/aroused
        drawAirbrushGlow(ctx, faceShiftX, eyeY + r * 0.24, r * 0.34, r * 0.1, blushCol, (v.flushStrength - 0.25) * 0.35);
      }
      // Classic anime diagonal blush hash strokes in Anime Cel / Modern Anime when blushing strongly
      if (blushAmt > 0.45 && (style.render.cel || style.id === 'semi-realistic-anime')) {
        ctx.strokeStyle = rgbaOf('#e45b74', (blushAmt - 0.35) * 0.65);
        ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.55);
        for (const bx of [faceShiftX - eyeSpan * 1.08, faceShiftX + eyeSpan * 1.08]) {
          for (let k = -1; k <= 1; k++) {
            ctx.beginPath();
            ctx.moveTo(bx + k * r * 0.075, eyeY + r * 0.23);
            ctx.lineTo(bx + k * r * 0.075 - r * 0.04, eyeY + r * 0.32);
            ctx.stroke();
          }
        }
      }
    }
  }

  // Freckles / beauty mark
  if (palette.freckles && !isProfile) {
    ctx.fillStyle = rgbaOf(skinInk, 0.42);
    for (const side of [-1, 1]) {
      const fx = faceShiftX + side * eyeSpan * 0.95;
      for (const [dx, dy] of [
        [-0.08, 0.23],
        [0, 0.26],
        [0.07, 0.22],
        [-0.03, 0.3],
      ]) {
        ctx.beginPath();
        ctx.arc(fx + dx * r, eyeY + dy * r, Math.max(0.45, r * 0.022), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (palette.beautyMark && palette.beautyMark !== 'none') {
    ctx.beginPath();
    ctx.arc(faceShiftX + eyeSpan * 0.82, eyeY + r * 0.26, Math.max(0.7, r * 0.032), 0, Math.PI * 2);
    ctx.fillStyle = rgbaOf(skinInk, 0.78);
    ctx.fill();
  }

  // Eyes
  if (isProfile) {
    drawAnimeEye(ctx, dir * r * 0.42, eyeY, eyeW, eyeH, dir, f.blinkR, frame, palette, style, skinInk, outlineW, true, zScale);
  } else {
    const nearScale = clamp(1 + Math.abs(sinYaw) * 0.06, 1, 1.08);
    const farScale = clamp(1 - Math.abs(sinYaw) * 0.24, 0.72, 1);
    const rScale = sinYaw >= 0 ? nearScale : farScale;
    const lScale = sinYaw >= 0 ? farScale : nearScale;
    drawAnimeEye(ctx, faceShiftX - eyeSpan, eyeY, eyeW * rScale, eyeH, -1, f.blinkR, frame, palette, style, skinInk, outlineW, false, zScale);
    drawAnimeEye(ctx, faceShiftX + eyeSpan, eyeY, eyeW * lScale, eyeH, 1, f.blinkL, frame, palette, style, skinInk, outlineW, false, zScale);
  }

  // Expressive Eyebrows (delicate clean anime arch well clear of upper lashes)
  const browCol = mixHexColors(gradeHex(palette.hair, style.render), skinInk, 0.35);
  const browLift = -f.browsUp * r * 0.14 + (f.browsFurrow + v.stressCue * 0.35) * r * 0.09 - r * 0.04;
  const browPinch = (f.browsFurrow + v.stressCue * 0.45) * r * 0.08;
  ctx.strokeStyle = browCol;
  ctx.lineWidth = Math.max(0.42 * zScale, outlineW * (palette.browShape === 'thick' ? 1.05 : 0.74));
  ctx.lineCap = 'round';
  if (isProfile) {
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.18, eyeY - eyeH * 1.48 + browLift);
    ctx.quadraticCurveTo(dir * r * 0.48, eyeY - eyeH * 1.66 + browLift, dir * r * 0.72, eyeY - eyeH * 1.38 + browLift + browPinch);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(faceShiftX - eyeSpan - eyeW * 0.92, eyeY - eyeH * 1.42 + browLift);
    ctx.quadraticCurveTo(
      faceShiftX - eyeSpan,
      eyeY - eyeH * 1.68 + browLift,
      faceShiftX - eyeSpan + eyeW * 0.88,
      eyeY - eyeH * 1.38 + browLift + browPinch,
    );
    ctx.moveTo(faceShiftX + eyeSpan - eyeW * 0.88, eyeY - eyeH * 1.38 + browLift + browPinch);
    ctx.quadraticCurveTo(faceShiftX + eyeSpan, eyeY - eyeH * 1.68 + browLift, faceShiftX + eyeSpan + eyeW * 0.92, eyeY - eyeH * 1.42 + browLift);
    ctx.stroke();
  }

  // Nose (style-driven: dot, shaded anime tip, or sculpted comic/photo bridge; profile nose is already in silhouette!)
  if (!isProfile) {
    const nx = faceShiftX * 1.12;
    const ny = eyeY + r * lerp(0.31, 0.17, under) * lerp(1.0, 1.14, over);
    if (under > 0.24) {
      // Upturned anime nose-underside wedge when viewed from below
      ctx.beginPath();
      ctx.moveTo(nx - r * 0.045, ny + r * 0.02);
      ctx.lineTo(nx + dir * r * 0.045, ny + r * 0.02);
      ctx.lineTo(nx + dir * r * 0.01, ny - r * 0.045);
      ctx.closePath();
      ctx.fillStyle = rgbaOf(skinShade, 0.42 * under);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(nx - r * 0.04, ny + r * 0.02);
      ctx.quadraticCurveTo(nx, ny + r * 0.035, nx + r * 0.045, ny + r * 0.015);
      ctx.strokeStyle = rgbaOf(skinInk, 0.65 * under);
      ctx.lineWidth = Math.max(0.3 * zScale, outlineW * 0.52);
      ctx.stroke();
    } else if (style.render.nose === 'dot') {
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(0.6, r * 0.028), 0, Math.PI * 2);
      ctx.fillStyle = rgbaOf(skinInk, 0.72);
      ctx.fill();
    } else if (style.render.nose === 'bridge') {
      ctx.beginPath();
      ctx.moveTo(nx - dir * r * 0.02, eyeY + r * 0.06);
      ctx.lineTo(nx + dir * r * 0.05, ny);
      ctx.lineTo(nx - dir * r * 0.04, ny + r * 0.05);
      ctx.strokeStyle = rgbaOf(skinInk, 0.65);
      ctx.lineWidth = Math.max(0.38 * zScale, outlineW * 0.65);
      ctx.stroke();
    } else {
      // Modern Anime / Watercolor soft shaded nose wedge
      ctx.beginPath();
      ctx.moveTo(nx, eyeY + r * 0.14);
      ctx.lineTo(nx + dir * r * 0.055, ny);
      ctx.lineTo(nx - dir * r * 0.04, ny + r * 0.035);
      ctx.closePath();
      ctx.fillStyle = rgbaOf(skinShade, 0.45);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(nx + dir * r * 0.045, ny - r * 0.02);
      ctx.lineTo(nx - dir * r * 0.03, ny + r * 0.03);
      ctx.strokeStyle = rgbaOf(skinInk, 0.62);
      ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.58);
      ctx.stroke();
    }
  }

  // Mouth
  const mx = isProfile ? dir * r * 0.72 : faceShiftX * 1.04;
  const my = eyeY + r * lerp(0.5, 0.35, under) * lerp(1.0, 1.1, over);
  drawAnimeMouth(ctx, mx, my, r, frame, palette, style, skinInk, outlineW, isProfile, zScale);

  // Subtle facial hair (stubble / goatee / beard)
  if (palette.facialHair && palette.facialHair !== 'none' && palette.facialHair !== 'clean') {
    ctx.fillStyle = rgbaOf(palette.hair, palette.facialHair === 'stubble' ? 0.18 : 0.46);
    ctx.beginPath();
    ctx.ellipse(mx, r * 0.78, r * (isProfile ? 0.34 : 0.48), r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glasses
  if ((palette.glasses || (palette.glassesStyle && palette.glassesStyle !== 'none')) && !isProfile) {
    ctx.strokeStyle = '#252936';
    ctx.lineWidth = Math.max(0.6 * zScale, outlineW * 0.95);
    ctx.fillStyle = 'rgba(210, 232, 255, 0.14)';
    for (const gx of [faceShiftX - eyeSpan, faceShiftX + eyeSpan]) {
      ctx.beginPath();
      ctx.roundRect?.(gx - eyeW * 1.24, eyeY - eyeH * 1.12, eyeW * 2.48, eyeH * 2.15, eyeH * 0.42);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(faceShiftX - eyeSpan + eyeW * 1.24, eyeY - eyeH * 0.1);
    ctx.lineTo(faceShiftX + eyeSpan - eyeW * 1.24, eyeY - eyeH * 0.1);
    ctx.stroke();
  }

  // Adhesive cheek bandage when injured/sore (`palette.bandage`)
  if (palette.bandage && frame.showVitalsFx) {
    ctx.save();
    ctx.translate(faceShiftX + (isProfile ? -dir * r * 0.02 : eyeSpan * 0.98), eyeY + r * 0.34);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#f2dfd0';
    ctx.strokeStyle = '#c5a48e';
    ctx.lineWidth = 0.5 * zScale;
    ctx.beginPath();
    ctx.roundRect?.(-r * 0.22, -r * 0.08, r * 0.44, r * 0.16, r * 0.05);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e5ccb8';
    ctx.fillRect(-r * 0.08, -r * 0.06, r * 0.16, r * 0.12);
    ctx.restore();
  }

  // Live sweat drop on temple during high exertion or stress!
  if (frame.showVitalsFx && (v.sweatStrength > 0.34 || v.stressCue > 0.62)) {
    const dropBob = (Math.sin(frame.elapsedSeconds * 2.6) * 0.5 + 0.5) * r * 0.14;
    drawSweatDrop(
      ctx,
      faceShiftX + (isProfile ? dir * r * 0.06 : eyeSpan * 1.55),
      -r * 0.18 + dropBob,
      r * 0.095,
      Math.max(v.sweatStrength, v.stressCue),
    );
  }

  ctx.restore();
}
