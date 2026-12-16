// Sculpted multi-angle anime torso, unified neck/trapezius/shoulder silhouette, limbs,
// delicate hands, sleek footwear, and live vitals renderer.

import { effectiveHairDensity, gradeHex, hairVisualStage, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame, Rig2DBoneSegment, Rig2DPoint } from './rig2d-skeleton';
import {
  animeOutlineWidth,
  clamp,
  deriveShadowColor,
  deriveSkinInk,
  deriveSubsurfaceColor,
  drawAirbrushGlow,
  drawSweatDrop,
  lerp,
  rgbaOf,
} from './anime-style-helpers';

/**
 * Draw a sculpted, tapered anime limb with colored-ink contour, cel/soft form shading,
 * warm subsurface terminator bounce, and optional open proximal cap so joints blend smoothly.
 */
export function drawAnimeLimb(
  ctx: CanvasRenderingContext2D,
  bone: Rig2DBoneSegment,
  fill: string | CanvasPattern,
  baseHex: string,
  style: ArtStylePreset,
  scalePx: number,
  belly = 0.14,
  isSkin = true,
  openStartCap = false,
): void {
  const { start: a, end: b, radiusStart: r1, radiusEnd: r2 } = bone;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const outlineW = animeOutlineWidth(style, scalePx);
  const ink = isSkin ? deriveSkinInk(baseHex, style) : deriveShadowColor(baseHex, style, 0.52);
  const shadeCol = deriveShadowColor(baseHex, style, 0.28);
  const sssCol = deriveSubsurfaceColor(baseHex);

  if (len < 1.2) {
    ctx.beginPath();
    ctx.arc(a.x, a.y, Math.max(r1, r2), 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    return;
  }
  const nx = -dy / len;
  const ny = dx / len;
  const pt = (t: number, side: number, swell = 0) => {
    const r = lerp(r1, r2, t) * (1 + swell);
    return { x: a.x + dx * t + nx * r * side, y: a.y + dy * t + ny * r * side };
  };
  const ang = Math.atan2(dy, dx);
  const p0 = pt(0, 1);
  const c1 = pt(0.3, 1, belly * 1.45);
  const c2 = pt(0.72, 1, belly * 0.25);
  const p1 = pt(1, 1);
  const q0 = pt(1, -1);
  const d1 = pt(0.68, -1, belly * 0.8);
  const d2 = pt(0.26, -1, belly * 1.05);
  const q1 = pt(0, -1);

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
  ctx.arc(b.x, b.y, r2, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.bezierCurveTo(d1.x, d1.y, d2.x, d2.y, q1.x, q1.y);
  ctx.arc(a.x, a.y, r1, ang - Math.PI / 2, ang + Math.PI / 2, true);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();

  const shadowDir = nx * 0.76 + ny * 0.65 >= 0 ? 1 : -1;
  ctx.save();
  ctx.clip();
  const m0 = pt(0.08, shadowDir, -0.34);
  const m1 = pt(0.5, shadowDir, -0.22);
  const m2 = pt(0.92, shadowDir, -0.34);

  if (isSkin && !style.render.cel && style.render.shading > 0.2) {
    ctx.beginPath();
    ctx.moveTo(m0.x, m0.y);
    ctx.quadraticCurveTo(m1.x, m1.y, m2.x, m2.y);
    ctx.strokeStyle = rgbaOf(sssCol, 0.2 * style.render.shading);
    ctx.lineWidth = (r1 + r2) * 0.62;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(m0.x, m0.y);
  ctx.quadraticCurveTo(m1.x, m1.y, m2.x, m2.y);
  ctx.strokeStyle = rgbaOf(shadeCol, style.render.cel ? 0.42 : 0.28 * style.render.shading);
  ctx.lineWidth = (r1 + r2) * (style.render.cel ? 0.54 : 0.42);
  ctx.lineCap = 'round';
  ctx.stroke();

  if (style.render.rimLight > 0.08) {
    const e0 = pt(0.14, -shadowDir, -0.04);
    const e1 = pt(0.5, -shadowDir, 0.06);
    const e2 = pt(0.86, -shadowDir, -0.04);
    ctx.beginPath();
    ctx.moveTo(e0.x, e0.y);
    ctx.quadraticCurveTo(e1.x, e1.y, e2.x, e2.y);
    ctx.strokeStyle = rgbaOf(style.render.rimColor, style.render.rimLight * 0.46);
    ctx.lineWidth = Math.max(0.65, outlineW * 0.68);
    ctx.stroke();
  }
  ctx.restore();

  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.lineCap = 'round';
    if (openStartCap) {
      // Stroke only the outer longitudinal sides so shoulder/hip joints blend seamlessly without a sticker cap!
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
      ctx.moveTo(q0.x, q0.y);
      ctx.bezierCurveTo(d1.x, d1.y, d2.x, d2.y, q1.x, q1.y);
      ctx.stroke();
    } else {
      ctx.stroke();
    }
  }
}

/**
 * Draw delicate, proportional anime hand (slender wrist, tapered fingers & thumb).
 */
export function drawAnimeHand(
  ctx: CanvasRenderingContext2D,
  wrist: Rig2DPoint,
  elbow: Rig2DPoint,
  radius: number,
  fill: string | CanvasPattern,
  palette: RigPalette,
  style: ArtStylePreset,
  scalePx: number,
  sideSign: 1 | -1,
): void {
  const ang = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
  const s = radius * 0.92;
  const ink = deriveSkinInk(palette.skinShade, style);
  const outlineW = animeOutlineWidth(style, scalePx, 0.78);

  ctx.save();
  ctx.translate(wrist.x, wrist.y);
  ctx.rotate(ang);
  ctx.scale(1, sideSign);

  ctx.beginPath();
  ctx.moveTo(-0.12 * s, -0.64 * s);
  ctx.bezierCurveTo(0.85 * s, -0.82 * s, 1.95 * s, -0.68 * s, 2.45 * s, -0.22 * s);
  ctx.bezierCurveTo(2.62 * s, 0.08 * s, 2.25 * s, 0.52 * s, 1.56 * s, 0.58 * s);
  ctx.lineTo(1.0 * s, 0.62 * s);
  ctx.bezierCurveTo(1.18 * s, 1.05 * s, 0.78 * s, 1.32 * s, 0.36 * s, 0.98 * s);
  ctx.bezierCurveTo(0.14 * s, 0.8 * s, -0.12 * s, 0.68 * s, -0.12 * s, 0.64 * s);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(1.42 * s, -0.34 * s);
  ctx.lineTo(2.14 * s, -0.18 * s);
  ctx.moveTo(1.38 * s, 0.08 * s);
  ctx.lineTo(2.08 * s, 0.14 * s);
  ctx.strokeStyle = rgbaOf(ink, 0.38);
  ctx.lineWidth = Math.max(0.4, outlineW * 0.5);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw sleek, proportional anime foot or footwear (graceful arch, never bulky).
 */
export function drawAnimeFoot(
  ctx: CanvasRenderingContext2D,
  ankle: Rig2DPoint,
  facingSign: number,
  radius: number,
  palette: RigPalette,
  style: ArtStylePreset,
  scalePx: number,
): void {
  const barefoot = palette.dressState === 'uncensored' || palette.dressState === 'basewear' || palette.shoeStyle === 'barefoot';
  const fillCol = barefoot ? gradeHex(palette.skin, style.render) : gradeHex(palette.shoes, style.render);
  const ink = barefoot ? deriveSkinInk(palette.skinShade, style) : deriveShadowColor(palette.shoes, style, 0.58);
  const outlineW = animeOutlineWidth(style, scalePx, 0.8);
  const s = radius * 0.88;

  ctx.save();
  ctx.translate(ankle.x, ankle.y);
  ctx.scale(facingSign, 1);

  ctx.beginPath();
  ctx.moveTo(-0.68 * s, -0.1 * s);
  ctx.quadraticCurveTo(0.55 * s, -0.04 * s, 1.92 * s, 0.52 * s);
  ctx.quadraticCurveTo(2.24 * s, 0.84 * s, 1.72 * s, 0.96 * s);
  ctx.lineTo(-0.72 * s, 0.96 * s);
  ctx.quadraticCurveTo(-0.98 * s, 0.56 * s, -0.68 * s, -0.1 * s);
  ctx.closePath();

  ctx.fillStyle = fillCol;
  ctx.fill();
  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  if (!barefoot) {
    ctx.beginPath();
    ctx.moveTo(-0.76 * s, 0.88 * s);
    ctx.lineTo(1.8 * s, 0.88 * s);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = Math.max(0.7, s * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw unified continuous anime Neck -> Trapezius -> Shoulders -> Ribcage -> Waist -> Pelvis silhouette,
 * with clean anatomical landmarks and live vitals cues.
 */
export function drawAnimeTorsoAndPelvis(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  skinFill: string | CanvasPattern,
  style: ArtStylePreset,
): void {
  const { joints, shoulderWidthPx, waistWidthPx, hipWidthPx, vitals: v } = frame;
  const unit = frame.scalePx / 168;
  const outlineW = animeOutlineWidth(style, frame.scalePx);
  const skinBase = gradeHex(palette.skin, style.render);
  const skinShade = deriveShadowColor(palette.skin, style, 0.28);
  const skinInk = deriveSkinInk(palette.skinShade, style);
  const sssCol = deriveSubsurfaceColor(skinBase);

  const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const isSide = frame.isSideView;
  const isBack = frame.isBackView;
  const dir = sinYaw >= -0.05 ? 1 : -1;

  const wf = frame.anchors.torso.widthFactor;
  const softnessExpand = 1 + v.softness * 0.14;
  // Slender anime neck width (~0.32 * headR)
  const neckHalf = clamp(frame.headRadiusPx * 0.3, 2.6 * unit, 5.8 * unit);
  const neckTopY = joints.head.y + frame.headRadiusPx * 0.45;
  const neckBaseY = joints.neck.y;
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const chestY = joints.chest.y;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;

  const shHalf = shoulderWidthPx * 0.5 * wf * (1 + v.deltScale * 0.06);
  const wHalf = waistWidthPx * 0.43 * wf * softnessExpand;
  const hipHalf = hipWidthPx * 0.55 * wf * (1 + v.softness * 0.1 + v.gluteScale * 0.06);
  const crotchY = hipY + hipHalf * (isSide ? 0.85 : 0.7);
  const cxHHead = joints.head.x;
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;

  const traceUnifiedBody = () => {
    ctx.beginPath();
    if (isSide) {
      // Dedicated True Side Profile: continuous slender neck -> chest/belly -> pubis -> glute -> lumbar S-curve -> nape!
      const backX = cxW - dir * shHalf * 0.72;
      const frontX = cxW + dir * shHalf * 0.78;
      const bellyCurve = dir * (1.8 + v.softness * 4.2) * unit;
      const gluteCurve = -dir * (3.6 + v.gluteScale * 3.8 + v.softness * 2.2) * unit;
      const lumbarIn = dir * 2.4 * unit;

      ctx.moveTo(cxHHead - dir * neckHalf * 0.9, neckTopY);
      ctx.lineTo(cxHHead + dir * neckHalf * 0.9, neckTopY);
      // Throat -> collarbone -> ribcage -> abdomen -> pubis
      ctx.quadraticCurveTo(cxN + dir * neckHalf * 0.95, neckBaseY, cxN + dir * shHalf * 0.58, shY + 1.2 * unit);
      ctx.bezierCurveTo(
        frontX + dir * 1.8 * unit,
        chestY + 2 * unit,
        frontX + bellyCurve,
        lerp(waistY, hipY, 0.35),
        cxH + dir * hipHalf * 0.68,
        hipY + 2 * unit,
      );
      ctx.quadraticCurveTo(cxH + dir * hipHalf * 0.45, crotchY, cxH, crotchY + 1.5 * unit);
      // Lower gluteal fold -> sculpted glute -> lumbar S-curve -> upper back -> nape
      ctx.bezierCurveTo(
        cxH + gluteCurve * 1.12,
        lerp(hipY, crotchY, 0.62),
        cxH + gluteCurve * 1.18,
        hipY - 3 * unit,
        backX + lumbarIn,
        waistY + 1 * unit,
      );
      ctx.bezierCurveTo(backX - dir * 1.6 * unit, chestY, cxN - dir * shHalf * 0.52, shY, cxN - dir * neckHalf * 1.05, neckBaseY);
      ctx.lineTo(cxHHead - dir * neckHalf * 0.9, neckTopY);
    } else {
      // ONE unified, flowing anime silhouette from neck -> graceful trapezius slope -> rounded shoulder deltoid -> waist -> hips!
      ctx.moveTo(cxHHead - neckHalf, neckTopY);
      ctx.lineTo(cxHHead + neckHalf, neckTopY);
      // Right neck curve -> sloped trapezius -> rounded shoulder deltoid
      ctx.bezierCurveTo(
        cxN + neckHalf * 1.02,
        lerp(neckTopY, neckBaseY, 0.72),
        cxN + shHalf * 0.42,
        neckBaseY + 1.2 * unit,
        cxN + shHalf,
        shY + 1.5 * unit,
      );
      // Ribcage -> slender anime waist -> sculpted hip curve
      ctx.bezierCurveTo(cxW + shHalf * 0.94, lerp(shY, waistY, 0.45), cxW + wHalf, waistY, cxH + hipHalf, hipY);
      ctx.bezierCurveTo(cxH + hipHalf * 1.02, lerp(hipY, crotchY, 0.54), cxH + hipHalf * 0.4, crotchY, cxH, crotchY + 1.4 * unit);
      ctx.bezierCurveTo(cxH - hipHalf * 0.4, crotchY, cxH - hipHalf * 1.02, lerp(hipY, crotchY, 0.54), cxH - hipHalf, hipY);
      ctx.bezierCurveTo(cxW - wHalf, waistY, cxW - shHalf * 0.94, lerp(shY, waistY, 0.45), cxN - shHalf, shY + 1.5 * unit);
      // Left shoulder deltoid -> sloped trapezius -> left neck curve
      ctx.bezierCurveTo(
        cxN - shHalf * 0.42,
        neckBaseY + 1.2 * unit,
        cxN - neckHalf * 1.02,
        lerp(neckTopY, neckBaseY, 0.72),
        cxHHead - neckHalf,
        neckTopY,
      );
    }
    ctx.closePath();
  };

  traceUnifiedBody();
  ctx.fillStyle = skinFill;
  ctx.fill();

  // Interior shading, chin cast shadow on neck, collarbones, muscle definition, and vitals flush
  ctx.save();
  traceUnifiedBody();
  ctx.clip();

  if (style.render.cel) {
    ctx.beginPath();
    ctx.rect(cxH + (isSide ? -dir * hipHalf * 1.4 : hipHalf * 0.3), neckTopY - 4, hipHalf * 1.8, crotchY - neckTopY + 28);
    ctx.fillStyle = rgbaOf(skinShade, 0.32);
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(cxH - hipHalf * 1.2, shY, cxH + hipHalf * 1.2, hipY);
    grad.addColorStop(0, 'rgba(255,255,255,0.12)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0)');
    grad.addColorStop(0.8, rgbaOf(sssCol, 0.15 * style.render.shading));
    grad.addColorStop(1, rgbaOf(skinShade, 0.32 * style.render.shading));
    ctx.fillStyle = grad;
    ctx.fillRect(cxH - hipHalf * 1.8, neckTopY - 6, hipHalf * 3.6, crotchY - neckTopY + 32);
  }

  // Subtle anime chin shadow wedge right under jaw
  ctx.beginPath();
  ctx.moveTo(cxHHead - neckHalf * 1.1, neckTopY);
  ctx.lineTo(cxHHead + neckHalf * 1.1, neckTopY);
  ctx.quadraticCurveTo(cxHHead, neckTopY + frame.headRadiusPx * 0.54, cxHHead - neckHalf * 1.1, neckTopY);
  ctx.closePath();
  ctx.fillStyle = rgbaOf(skinShade, style.render.cel ? 0.36 : 0.26);
  ctx.fill();

  // Warm chest & shoulder flush when exerted or aroused
  if (frame.showVitalsFx && v.flushStrength > 0.12 && !isBack) {
    drawAirbrushGlow(ctx, joints.chest.x, joints.chest.y, shHalf * 0.88, (waistY - shY) * 0.4, '#ea6c82', v.flushStrength * 0.26);
  }

  // Clavicles & sternocleidomastoid lines (front / 3/4)
  if (!isBack && !isSide) {
    ctx.strokeStyle = rgbaOf(skinInk, 0.42);
    ctx.lineWidth = Math.max(0.55, outlineW * 0.62);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cxN - 1.2 * unit, shY + 0.6 * unit);
    ctx.quadraticCurveTo(cxN - shHalf * 0.42, shY - 0.5 * unit, cxN - shHalf * 0.68, shY + 0.6 * unit);
    ctx.moveTo(cxN + 1.2 * unit, shY + 0.6 * unit);
    ctx.quadraticCurveTo(cxN + shHalf * 0.42, shY - 0.5 * unit, cxN + shHalf * 0.68, shY + 0.6 * unit);
    ctx.stroke();

    if (v.absDef > 0.24 && v.definitionVisibility > 0.22) {
      const defAlpha = clamp(v.absDef * v.definitionVisibility * 0.38, 0, 0.36);
      ctx.strokeStyle = rgbaOf(skinInk, defAlpha);
      ctx.lineWidth = Math.max(0.5, outlineW * 0.55);
      ctx.beginPath();
      ctx.moveTo(cxW, chestY + 6 * unit);
      ctx.lineTo(cxW, waistY + 4 * unit);
      ctx.moveTo(cxW - wHalf * 0.4, chestY + 8 * unit);
      ctx.quadraticCurveTo(cxW - wHalf * 0.34, waistY + 2 * unit, cxW - wHalf * 0.26, hipY - 4 * unit);
      ctx.moveTo(cxW + wHalf * 0.4, chestY + 8 * unit);
      ctx.quadraticCurveTo(cxW + wHalf * 0.34, waistY + 2 * unit, cxW + wHalf * 0.26, hipY - 4 * unit);
      ctx.stroke();
    }
  } else if (isBack && !isSide) {
    ctx.strokeStyle = rgbaOf(skinInk, 0.34);
    ctx.lineWidth = Math.max(0.55, outlineW * 0.62);
    ctx.beginPath();
    ctx.moveTo(cxN, shY + 2.5 * unit);
    ctx.quadraticCurveTo(cxW, waistY, cxH, hipY - 1 * unit);
    ctx.moveTo(cxN - shHalf * 0.52, shY + 4.5 * unit);
    ctx.quadraticCurveTo(cxN - shHalf * 0.26, chestY + 3 * unit, cxN - shHalf * 0.4, chestY + 6.8 * unit);
    ctx.moveTo(cxN + shHalf * 0.52, shY + 4.5 * unit);
    ctx.quadraticCurveTo(cxN + shHalf * 0.26, chestY + 3 * unit, cxN + shHalf * 0.4, chestY + 6.8 * unit);
    ctx.stroke();

    ctx.fillStyle = rgbaOf(skinInk, 0.3);
    ctx.beginPath();
    ctx.arc(cxH - hipHalf * 0.26, hipY - 3 * unit, 0.8 * unit, 0, Math.PI * 2);
    ctx.arc(cxH + hipHalf * 0.26, hipY - 3 * unit, 0.8 * unit, 0, Math.PI * 2);
    ctx.fill();
  }

  if (frame.showVitalsFx && v.sweatStrength > 0.32 && !isBack) {
    const bob = (Math.sin(frame.elapsedSeconds * 2.2) * 0.5 + 0.5) * 1.6 * unit;
    drawSweatDrop(ctx, cxN + shHalf * 0.36, shY + 4.2 * unit + bob, 1.05 * unit, v.sweatStrength * 0.82);
    drawSweatDrop(ctx, cxW - wHalf * 0.22, chestY + 7.5 * unit + bob * 1.15, 0.9 * unit, v.sweatStrength * 0.68);
  }

  ctx.restore();

  if (outlineW > 0) {
    traceUnifiedBody();
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  // Subtle chest contour (clothed / basewear)
  if (!isBack && palette.dressState !== 'uncensored') {
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    if (cs === 'full' || cs === 'medium' || cs === 'subtle') {
      const vol = cs === 'full' ? 1.1 : cs === 'medium' ? 0.82 : 0.52;
      ctx.save();
      ctx.strokeStyle = rgbaOf(skinInk, 0.42);
      ctx.lineWidth = Math.max(0.65, outlineW * 0.8);
      if (isSide) {
        const bx = frame.anchors.chest.x + dir * (shHalf * 0.48);
        const by = frame.anchors.chest.y + 3 * unit + frame.dynamics.chestBounceY * 0.5;
        ctx.beginPath();
        ctx.moveTo(bx - dir * 1.4 * unit, by - 4.5 * unit * vol);
        ctx.bezierCurveTo(
          bx + dir * 6.8 * unit * vol,
          by - 1.4 * unit,
          bx + dir * 7.0 * unit * vol,
          by + 4.8 * unit * vol,
          bx - dir * 1.1 * unit,
          by + 4.3 * unit * vol,
        );
        ctx.fillStyle = skinFill;
        ctx.fill();
        ctx.stroke();
      } else {
        const drop = 4.2 * unit * vol;
        for (const pt of [frame.anchors.chestL, frame.anchors.chestR]) {
          ctx.beginPath();
          ctx.moveTo(pt.x - shHalf * 0.25, pt.y + drop * 0.14);
          ctx.quadraticCurveTo(pt.x, pt.y + drop, pt.x + shHalf * 0.25, pt.y + drop * 0.12);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
  drawTorsoBodyHair2D(ctx, frame, palette, unit);
}

export function drawLimbBodyHair2D(
  ctx: CanvasRenderingContext2D,
  bone: Rig2DBoneSegment,
  palette: RigPalette,
  zoneId: 'arms' | 'legs',
  belly: number,
): void {
  const bh = palette.bodyHair;
  if (!bh || !bh.enabled) return;
  const zone = bh.zones[zoneId];
  const stage = hairVisualStage(zone);
  const eff = effectiveHairDensity(zone);
  if (stage === 'smooth' || eff <= 0.04 || !zone) return;

  const dx = bone.end.x - bone.start.x;
  const dy = bone.end.y - bone.start.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const tx = dx / len;
  const ty = dy / len;
  const nx = -ty;
  const ny = tx;

  ctx.save();
  const isStubble = stage === 'stubble';
  const count = Math.round((isStubble ? 10 : 14) * eff);
  ctx.strokeStyle = rgbaOf(palette.hair || '#3d2820', isStubble ? 0.34 : Math.min(0.65, 0.25 + eff * 0.35));
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.5, len * 0.012);

  for (let i = 0; i < count; i++) {
    const s = 0.16 + ((i + 0.5) / count) * 0.72;
    const jitter = Math.sin(i * 17.3 + (zoneId === 'legs' ? 1.1 : 3.7)) * 0.58;
    const r = lerp(bone.radiusStart, bone.radiusEnd, s) * (1 + belly * Math.sin(Math.PI * s) * 0.45);
    const x = bone.start.x + dx * s + nx * r * jitter;
    const y = bone.start.y + dy * s + ny * r * jitter;
    if (isStubble) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.55, r * 0.07), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const hLen = Math.min(r * 0.45, Math.max(1.5, zone.lengthMm * 0.22));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + nx * jitter * hLen * 0.55 + tx * hLen * 0.55, y + ny * jitter * hLen * 0.55 + ty * hLen * 0.55);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawTorsoBodyHair2D(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame, palette: RigPalette, unit: number): void {
  const bh = palette.bodyHair;
  if (!bh || !bh.enabled) return;
  const exposed = palette.dressState === 'basewear' || palette.dressState === 'uncensored';
  if (!exposed) return;
  const col = palette.hair || '#3d2820';

  const drawPatch = (zoneId: 'chest' | 'abdomen' | 'underarms', cx: number, cy: number, rx: number, ry: number, cols: number) => {
    const zone = bh.zones[zoneId];
    const stage = hairVisualStage(zone);
    const eff = effectiveHairDensity(zone);
    if (stage === 'smooth' || eff <= 0.04 || !zone) return;

    ctx.save();
    const isStubble = stage === 'stubble';
    const alpha = isStubble ? 0.32 * eff : Math.min(0.62, 0.24 + eff * 0.34);
    ctx.strokeStyle = rgbaOf(col, alpha);
    ctx.fillStyle = rgbaOf(col, alpha);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.45, 0.48 * unit);

    for (let i = 0; i < cols; i++) {
      const a = Math.sin(i * 12.7 + cx * 0.13);
      const b = Math.cos(i * 19.1 + cy * 0.17);
      const x = cx + a * rx * 0.78;
      const y = cy + b * ry * 0.78;
      if (isStubble) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.45, 0.35 * unit), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const sLen = Math.min(2.6 * unit, Math.max(0.9 * unit, zone.lengthMm * 0.14 * unit));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + a * sLen * 0.35, y + sLen);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  if (!frame.isBackView) {
    const abdX = (frame.joints.spine.x + frame.joints.hips.x) * 0.5;
    const abdY = (frame.joints.spine.y + frame.joints.hips.y) * 0.5;
    drawPatch('chest', frame.anchors.chest.x, frame.anchors.chest.y + 1.2 * unit, frame.shoulderWidthPx * 0.38, 5.8 * unit, 16);
    drawPatch('abdomen', abdX, abdY + 1.2 * unit, frame.waistWidthPx * 0.22, 7.5 * unit, 12);
    drawPatch('underarms', frame.joints.lShoulder.x, frame.joints.lShoulder.y + 4.5 * unit, 2.2 * unit, 2.8 * unit, 7);
    drawPatch('underarms', frame.joints.rShoulder.x, frame.joints.rShoulder.y + 4.5 * unit, 2.2 * unit, 2.8 * unit, 7);
  }
}

export function drawFlowAuraFx(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame, accent: string): void {
  if (!frame.showVitalsFx || !frame.vitals.flowAura) return;
  const t = frame.elapsedSeconds;
  const cx = frame.joints.chest.x;
  const cy = frame.joints.chest.y;
  const span = frame.shoulderWidthPx * 1.3;

  ctx.save();
  for (let i = 0; i < 6; i++) {
    const a = t * 0.9 + (i * Math.PI) / 3;
    const sx = cx + Math.cos(a) * span * (0.72 + (i % 2) * 0.24);
    const sy = cy + Math.sin(a * 1.3) * frame.scalePx * 0.22 - 10;
    const sz = 2.4 + Math.sin(t * 3.2 + i) * 1.1;
    ctx.fillStyle = rgbaOf(accent, 0.52);
    ctx.beginPath();
    ctx.moveTo(sx, sy - sz);
    ctx.lineTo(sx + sz * 0.34, sy - sz * 0.34);
    ctx.lineTo(sx + sz, sy);
    ctx.lineTo(sx + sz * 0.34, sy + sz * 0.34);
    ctx.lineTo(sx, sy + sz);
    ctx.lineTo(sx - sz * 0.34, sy + sz * 0.34);
    ctx.lineTo(sx - sz, sy);
    ctx.lineTo(sx - sz * 0.34, sy - sz * 0.34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
