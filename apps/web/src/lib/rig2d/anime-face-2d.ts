// Clean multi-angle anime face, eye, expression, makeup, and vitals renderer.
// Supports Front, 3/4, True Side Profile (distinct anime nose/lip/chin silhouette),
// 3/4 Back / Over-the-Shoulder Glance, and Full Back views across all 5 art styles + custom styles.

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import { headRollAngle, type Rig2DActorFrame } from './rig2d-skeleton';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { drawBeak2D, drawMuzzle, hidesHumanEars, muzzleSpecOf } from './animal-face-2d';
import { paintFaceCoatMarkings2D, resolveCoatMarkings2D } from './species-surface-2d';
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
import {
  drawAnimeBlush,
  drawAnimeBrows,
  drawAnimeEye,
  drawAnimeMouth,
  drawAnimeNose,
  type AnimeFaceInk,
  type AnimeFaceLayout,
} from './anime-face-painters';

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
  featureLayer?: (name: string) => CanvasRenderingContext2D,
): void {
  const base = ctx;
  function select(name: string) {
    if (!featureLayer) return;
    ctx = featureLayer(name);
    ctx.setTransform(base.getTransform());
  }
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
  const headTilt = headRollAngle(frame, 0.38, 0.35);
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
      select('Accessories');
      ctx.beginPath();
      ctx.arc(ex + earSide * r * 0.03, ey + r * 0.24, r * 0.08, 0, Math.PI * 2);
      ctx.fillStyle = '#f5d061';
      ctx.fill();
      ctx.strokeStyle = '#926c15';
      ctx.lineWidth = 0.45 * zScale;
      ctx.stroke();
      ctx = base;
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
      ctx.bezierCurveTo(
        -dir * r * 0.95,
        -r * (1.06 - under * 0.14 + over * 0.08),
        dir * r * 0.72,
        -r * (1.12 - under * 0.16 + over * 0.1),
        dir * r * 0.82,
        -r * 0.26 + pShift * 0.75,
      );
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

  const coatMarking = resolveCoatMarkings2D(palette, style);
  if (coatMarking) {
    const headMorph = resolveBodyPlanDescriptor(palette).headMorph;
    paintFaceCoatMarkings2D(ctx, coatMarking, { yaw: sinYaw, scale: r / 100, isMuzzled: !!muzzleSpecOf(palette, headMorph), isBackView: isFullBack });
  }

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

  const faceLayout: AnimeFaceLayout = { r, isProfile, dir, eyeY, eyeSpan, eyeW, eyeH, faceShiftX, under, over };
  const faceInk: AnimeFaceInk = { skinInk, skinShade, outlineW, zScale };
  drawAnimeBlush(ctx, frame, palette, style, faceLayout, faceInk);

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
  select('Eyes_R');
  if (isProfile) {
    drawAnimeEye(ctx, dir * r * 0.42, eyeY, eyeW, eyeH, dir, f.blinkR, frame, palette, style, skinInk, outlineW, true, zScale);
  } else {
    const nearScale = clamp(1 + Math.abs(sinYaw) * 0.06, 1, 1.08);
    const farScale = clamp(1 - Math.abs(sinYaw) * 0.24, 0.72, 1);
    const rScale = sinYaw >= 0 ? nearScale : farScale;
    const lScale = sinYaw >= 0 ? farScale : nearScale;
    drawAnimeEye(ctx, faceShiftX - eyeSpan, eyeY, eyeW * rScale, eyeH, -1, f.blinkR, frame, palette, style, skinInk, outlineW, false, zScale);
    select('Eyes_L');
    drawAnimeEye(ctx, faceShiftX + eyeSpan, eyeY, eyeW * lScale, eyeH, 1, f.blinkL, frame, palette, style, skinInk, outlineW, false, zScale);
  }

  ctx = base;
  drawAnimeBrows(ctx, frame, palette, style, faceLayout, faceInk);

  const headMorph2d = resolveBodyPlanDescriptor(palette).headMorph;
  const muzzle2d = muzzleSpecOf(palette, headMorph2d);
  const beaked2d = headMorph2d === 'beak-avian';
  if (muzzle2d || beaked2d) {
    select('Mouth');
    // Non-human snouts & beaks replace the human nose and pink human lips cleanly.
    ctx.save();
    ctx.scale((dir * r) / 100, r / 100);
    const inkOpts = {
      skin: skinBase,
      edge: skinInk,
      dark: skinShade,
      weight: (outlineW * 100) / Math.max(1, r),
      zScale,
      smile: f.smile - f.frown,
      open: clamp(f.jawOpen + f.lipPart * 0.55, 0, 1),
      lift: -sinP * Math.cos(frame.headYawRad ?? frame.viewYawRad),
    };
    if (muzzle2d) drawMuzzle(ctx, muzzle2d, Math.abs(sinYaw), inkOpts);
    else drawBeak2D(ctx, Math.abs(sinYaw), inkOpts);
    ctx.restore();
  } else {
    drawAnimeNose(ctx, frame, palette, style, faceLayout, faceInk);

    // Mouth
    const mx = isProfile ? dir * r * 0.72 : faceShiftX * 1.04;
    const my = eyeY + r * lerp(0.5, 0.35, under) * lerp(1.0, 1.1, over);
    select('Mouth');
    drawAnimeMouth(ctx, mx, my, r, frame, palette, style, skinInk, outlineW, isProfile, zScale);
  }
  const mx = isProfile ? dir * r * 0.72 : faceShiftX * 1.04;

  ctx = base;
  // Subtle facial hair (stubble / goatee / beard)
  if (palette.facialHair && palette.facialHair !== 'none' && palette.facialHair !== 'clean') {
    ctx.fillStyle = rgbaOf(palette.hair, palette.facialHair === 'stubble' ? 0.18 : 0.46);
    ctx.beginPath();
    ctx.ellipse(mx, r * 0.78, r * (isProfile ? 0.34 : 0.48), r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  select('Accessories');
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

  ctx = base;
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
