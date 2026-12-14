// Sculpted multi-angle anime torso, pelvis, limbs, articulated hands, feet, and live vitals renderer.
// Adapts smoothly across Front, 3/4, True Side Profile (spinal S-curve & gluteal curve),
// 3/4 Back, and Full Back views, driven by live 14-zone physique & health stats.

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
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
 * warm subsurface terminator bounce, and rim lighting.
 */
export function drawAnimeLimb(
  ctx: CanvasRenderingContext2D,
  bone: Rig2DBoneSegment,
  fill: string | CanvasPattern,
  baseHex: string,
  style: ArtStylePreset,
  scalePx: number,
  belly = 0.15,
  isSkin = true,
): void {
  const { start: a, end: b, radiusStart: r1, radiusEnd: r2 } = bone;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const outlineW = animeOutlineWidth(style, scalePx);
  const ink = isSkin ? deriveSkinInk(baseHex, style) : deriveShadowColor(baseHex, style, 0.52);
  const shadeCol = deriveShadowColor(baseHex, style, 0.3);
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
  const c1 = pt(0.3, 1, belly * 1.55);
  const c2 = pt(0.72, 1, belly * 0.25);
  const p1 = pt(1, 1);
  const q0 = pt(1, -1);
  const d1 = pt(0.68, -1, belly * 0.85);
  const d2 = pt(0.26, -1, belly * 1.15);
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

  // Subsurface warm terminator band beneath shadow edge on skin (Modern Anime)
  if (isSkin && !style.render.cel && style.render.shading > 0.2) {
    ctx.beginPath();
    ctx.moveTo(m0.x, m0.y);
    ctx.quadraticCurveTo(m1.x, m1.y, m2.x, m2.y);
    ctx.strokeStyle = rgbaOf(sssCol, 0.22 * style.render.shading);
    ctx.lineWidth = (r1 + r2) * 0.66;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(m0.x, m0.y);
  ctx.quadraticCurveTo(m1.x, m1.y, m2.x, m2.y);
  ctx.strokeStyle = rgbaOf(shadeCol, style.render.cel ? 0.44 : 0.3 * style.render.shading);
  ctx.lineWidth = (r1 + r2) * (style.render.cel ? 0.56 : 0.44);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Crisp lit-side rim accent
  if (style.render.rimLight > 0.08) {
    const e0 = pt(0.14, -shadowDir, -0.04);
    const e1 = pt(0.5, -shadowDir, 0.06);
    const e2 = pt(0.86, -shadowDir, -0.04);
    ctx.beginPath();
    ctx.moveTo(e0.x, e0.y);
    ctx.quadraticCurveTo(e1.x, e1.y, e2.x, e2.y);
    ctx.strokeStyle = rgbaOf(style.render.rimColor, style.render.rimLight * 0.5);
    ctx.lineWidth = Math.max(0.75, outlineW * 0.72);
    ctx.stroke();
  }
  ctx.restore();

  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }
}

/**
 * Draw sculpted anime hand (tapered palm, articulated thumb, finger contour, optional nail polish).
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
  const s = radius * 1.12;
  const ink = deriveSkinInk(palette.skinShade, style);
  const outlineW = animeOutlineWidth(style, scalePx, 0.85);

  ctx.save();
  ctx.translate(wrist.x, wrist.y);
  ctx.rotate(ang);
  ctx.scale(1, sideSign);

  ctx.beginPath();
  ctx.moveTo(-0.18 * s, -0.72 * s);
  ctx.bezierCurveTo(0.85 * s, -0.96 * s, 1.95 * s, -0.82 * s, 2.38 * s, -0.28 * s);
  ctx.bezierCurveTo(2.58 * s, 0.08 * s, 2.26 * s, 0.58 * s, 1.62 * s, 0.66 * s);
  ctx.lineTo(1.06 * s, 0.7 * s);
  // Sculpted thumb curve
  ctx.bezierCurveTo(1.26 * s, 1.18 * s, 0.82 * s, 1.48 * s, 0.36 * s, 1.12 * s);
  ctx.bezierCurveTo(0.12 * s, 0.92 * s, -0.18 * s, 0.78 * s, -0.18 * s, 0.72 * s);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  // Subtle finger separation lines
  ctx.beginPath();
  ctx.moveTo(1.42 * s, -0.42 * s);
  ctx.lineTo(2.12 * s, -0.24 * s);
  ctx.moveTo(1.36 * s, 0.06 * s);
  ctx.lineTo(2.1 * s, 0.12 * s);
  ctx.strokeStyle = rgbaOf(ink, 0.45);
  ctx.lineWidth = Math.max(0.45, outlineW * 0.55);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw sculpted anime foot or footwear.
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
  const outlineW = animeOutlineWidth(style, scalePx, 0.85);
  const s = radius * 1.05;

  ctx.save();
  ctx.translate(ankle.x, ankle.y);
  ctx.scale(facingSign, 1);

  ctx.beginPath();
  ctx.moveTo(-0.72 * s, -0.15 * s);
  ctx.quadraticCurveTo(0.55 * s, -0.1 * s, 2.05 * s, 0.58 * s);
  ctx.quadraticCurveTo(2.38 * s, 0.92 * s, 1.85 * s, 1.08 * s);
  ctx.lineTo(-0.75 * s, 1.08 * s);
  ctx.quadraticCurveTo(-1.05 * s, 0.65 * s, -0.72 * s, -0.15 * s);
  ctx.closePath();

  ctx.fillStyle = fillCol;
  ctx.fill();
  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  // Shoe sole accent when wearing shoes
  if (!barefoot) {
    ctx.beginPath();
    ctx.moveTo(-0.82 * s, 0.96 * s);
    ctx.lineTo(1.92 * s, 0.96 * s);
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = Math.max(0.8, s * 0.22);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw sculpted multi-angle anime torso, neck, pelvis, collarbone, muscle/softness contours, and live vitals.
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

  // Slender tapered anime neck + trapezius slope
  drawAnimeLimb(ctx, frame.bones.neck!, skinFill, skinBase, style, frame.scalePx, 0.03, true);

  const wf = frame.anchors.torso.widthFactor;
  const softnessExpand = 1 + v.softness * 0.14;
  const shHalf = shoulderWidthPx * 0.48 * wf * (1 + v.deltScale * 0.08);
  const wHalf = waistWidthPx * 0.44 * wf * softnessExpand;
  const hipHalf = hipWidthPx * 0.56 * wf * (1 + v.softness * 0.1 + v.gluteScale * 0.06);

  const neckY = joints.neck.y;
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const chestY = joints.chest.y;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;
  const crotchY = hipY + hipHalf * (isSide ? 0.88 : 0.72);
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;

  const traceTorso = () => {
    ctx.beginPath();
    if (isSide) {
      // Dedicated True Side Profile torso: spinal S-curve (back) + ribcage/belly curve (front) + gluteal curve!
      const backX = cxW - dir * shHalf * 0.76;
      const frontX = cxW + dir * shHalf * 0.82;
      const bellyCurve = dir * (2.2 + v.softness * 4.4) * unit;
      const gluteCurve = -dir * (3.6 + v.gluteScale * 3.8 + v.softness * 2.2) * unit;
      const lumbarIn = dir * 2.4 * unit;

      ctx.moveTo(cxN - dir * shHalf * 0.52, shY);
      ctx.quadraticCurveTo(cxN, neckY + 2 * unit, cxN + dir * shHalf * 0.58, shY + 1.5 * unit);
      // Front ribcage -> abdomen -> pubis
      ctx.bezierCurveTo(
        frontX + dir * 2.2 * unit,
        chestY + 2 * unit,
        frontX + bellyCurve,
        lerp(waistY, hipY, 0.35),
        cxH + dir * hipHalf * 0.72,
        hipY + 2 * unit,
      );
      ctx.quadraticCurveTo(cxH + dir * hipHalf * 0.48, crotchY, cxH, crotchY + 1.6 * unit);
      // Lower gluteal fold -> sculpted glute -> lumbar S-curve -> upper back
      ctx.bezierCurveTo(
        cxH + gluteCurve * 1.12,
        lerp(hipY, crotchY, 0.65),
        cxH + gluteCurve * 1.18,
        hipY - 3 * unit,
        backX + lumbarIn,
        waistY + 1 * unit,
      );
      ctx.bezierCurveTo(backX - dir * 1.8 * unit, chestY, backX - dir * 0.8 * unit, shY + 2 * unit, cxN - dir * shHalf * 0.52, shY);
    } else {
      // Front, 3/4, 3/4 Back, and Full Back sculpted hourglass/athletic anime silhouette
      ctx.moveTo(cxN - shHalf * 0.94, shY);
      ctx.quadraticCurveTo(cxN, neckY + 2.2 * unit, cxN + shHalf * 0.94, shY);
      ctx.bezierCurveTo(cxW + shHalf * 0.92, lerp(shY, waistY, 0.48), cxW + wHalf, waistY, cxH + hipHalf, hipY);
      ctx.bezierCurveTo(cxH + hipHalf * 1.04, lerp(hipY, crotchY, 0.55), cxH + hipHalf * 0.42, crotchY, cxH, crotchY + 1.6 * unit);
      ctx.bezierCurveTo(cxH - hipHalf * 0.42, crotchY, cxH - hipHalf * 1.04, lerp(hipY, crotchY, 0.55), cxH - hipHalf, hipY);
      ctx.bezierCurveTo(cxW - wHalf, waistY, cxW - shHalf * 0.92, lerp(shY, waistY, 0.48), cxN - shHalf * 0.94, shY);
    }
    ctx.closePath();
  };

  traceTorso();
  ctx.fillStyle = skinFill;
  ctx.fill();

  // Interior shading, subsurface glow, collarbones, muscle definition, and vitals flush
  ctx.save();
  traceTorso();
  ctx.clip();

  // Directional cel or soft form shadow
  if (style.render.cel) {
    ctx.beginPath();
    ctx.rect(cxH + (isSide ? -dir * hipHalf * 1.4 : hipHalf * 0.28), shY - 8, hipHalf * 1.8, crotchY - shY + 28);
    ctx.fillStyle = rgbaOf(skinShade, 0.34);
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(cxH - hipHalf * 1.2, shY, cxH + hipHalf * 1.2, hipY);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.54, 'rgba(0,0,0,0)');
    grad.addColorStop(0.78, rgbaOf(sssCol, 0.16 * style.render.shading));
    grad.addColorStop(1, rgbaOf(skinShade, 0.34 * style.render.shading));
    ctx.fillStyle = grad;
    ctx.fillRect(cxH - hipHalf * 1.8, shY - 10, hipHalf * 3.6, crotchY - shY + 32);
  }

  // Neck cast shadow onto upper chest/clavicle (classic anime depth cue!)
  if (!isBack) {
    ctx.beginPath();
    ctx.moveTo(cxN - 4.2 * unit, neckY + 1.5 * unit);
    ctx.quadraticCurveTo(cxN, neckY + 6.4 * unit, cxN + 4.2 * unit, neckY + 1.5 * unit);
    ctx.closePath();
    ctx.fillStyle = rgbaOf(skinShade, style.render.cel ? 0.38 : 0.28);
    ctx.fill();
  }

  // Warm chest & shoulder flush when exerted or aroused
  if (frame.showVitalsFx && v.flushStrength > 0.12 && !isBack) {
    drawAirbrushGlow(ctx, joints.chest.x, joints.chest.y, shHalf * 0.92, (waistY - shY) * 0.42, '#ea6c82', v.flushStrength * 0.28);
  }

  // Anatomical surface landmarks (front / 3/4 vs back)
  if (!isBack && !isSide) {
    // Clavicles (collarbone lines)
    ctx.strokeStyle = rgbaOf(skinInk, 0.46);
    ctx.lineWidth = Math.max(0.6, outlineW * 0.68);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cxN - 1.4 * unit, shY + 1.8 * unit);
    ctx.quadraticCurveTo(cxN - shHalf * 0.45, shY + 0.6 * unit, cxN - shHalf * 0.72, shY + 1.4 * unit);
    ctx.moveTo(cxN + 1.4 * unit, shY + 1.8 * unit);
    ctx.quadraticCurveTo(cxN + shHalf * 0.45, shY + 0.6 * unit, cxN + shHalf * 0.72, shY + 1.4 * unit);
    ctx.stroke();

    // Subtle 14-zone muscle definition lines when lean & toned (absDef + definitionVisibility)
    if (v.absDef > 0.22 && v.definitionVisibility > 0.2) {
      const defAlpha = clamp(v.absDef * v.definitionVisibility * 0.44, 0, 0.42);
      ctx.strokeStyle = rgbaOf(skinInk, defAlpha);
      ctx.lineWidth = Math.max(0.55, outlineW * 0.6);
      ctx.beginPath();
      // Linea alba & subtle rectus/oblique framing lines
      ctx.moveTo(cxW, chestY + 6 * unit);
      ctx.lineTo(cxW, waistY + 4 * unit);
      ctx.moveTo(cxW - wHalf * 0.42, chestY + 8 * unit);
      ctx.quadraticCurveTo(cxW - wHalf * 0.36, waistY + 2 * unit, cxW - wHalf * 0.28, hipY - 4 * unit);
      ctx.moveTo(cxW + wHalf * 0.42, chestY + 8 * unit);
      ctx.quadraticCurveTo(cxW + wHalf * 0.36, waistY + 2 * unit, cxW + wHalf * 0.28, hipY - 4 * unit);
      ctx.stroke();
    }
  } else if (isBack && !isSide) {
    // Back view: subtle scapulae (shoulder blades), spinal furrow, and lumbar dimples
    ctx.strokeStyle = rgbaOf(skinInk, 0.36);
    ctx.lineWidth = Math.max(0.6, outlineW * 0.65);
    ctx.beginPath();
    ctx.moveTo(cxN, shY + 3 * unit);
    ctx.quadraticCurveTo(cxW, waistY, cxH, hipY - 1 * unit);
    // Scapula arcs
    ctx.moveTo(cxN - shHalf * 0.56, shY + 5 * unit);
    ctx.quadraticCurveTo(cxN - shHalf * 0.28, chestY + 3 * unit, cxN - shHalf * 0.44, chestY + 7 * unit);
    ctx.moveTo(cxN + shHalf * 0.56, shY + 5 * unit);
    ctx.quadraticCurveTo(cxN + shHalf * 0.28, chestY + 3 * unit, cxN + shHalf * 0.44, chestY + 7 * unit);
    ctx.stroke();

    // Dimples of Venus above glutes
    ctx.fillStyle = rgbaOf(skinInk, 0.34);
    ctx.beginPath();
    ctx.arc(cxH - hipHalf * 0.28, hipY - 3.2 * unit, 0.85 * unit, 0, Math.PI * 2);
    ctx.arc(cxH + hipHalf * 0.28, hipY - 3.2 * unit, 0.85 * unit, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glossy exertion sweat beads & collarbone sheen when sweating
  if (frame.showVitalsFx && v.sweatStrength > 0.32 && !isBack) {
    const bob = (Math.sin(frame.elapsedSeconds * 2.2) * 0.5 + 0.5) * 1.8 * unit;
    drawSweatDrop(ctx, cxN + shHalf * 0.38, shY + 4.5 * unit + bob, 1.15 * unit, v.sweatStrength * 0.85);
    drawSweatDrop(ctx, cxW - wHalf * 0.24, chestY + 8 * unit + bob * 1.2, 1.0 * unit, v.sweatStrength * 0.72);
  }

  ctx.restore();

  if (outlineW > 0) {
    traceTorso();
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  // Subtle SFW chest silhouette contour (in clothed/basewear modes; uncensored add-on draws detailed anatomy!)
  if (!isBack && palette.dressState !== 'uncensored') {
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    if (cs === 'full' || cs === 'medium' || cs === 'subtle') {
      const vol = cs === 'full' ? 1.15 : cs === 'medium' ? 0.85 : 0.55;
      ctx.save();
      ctx.strokeStyle = rgbaOf(skinInk, 0.48);
      ctx.lineWidth = Math.max(0.7, outlineW * 0.85);
      if (isSide) {
        const bx = frame.anchors.chest.x + dir * (shHalf * 0.52);
        const by = frame.anchors.chest.y + 3.2 * unit + frame.dynamics.chestBounceY * 0.5;
        ctx.beginPath();
        ctx.moveTo(bx - dir * 1.5 * unit, by - 4.8 * unit * vol);
        ctx.bezierCurveTo(
          bx + dir * 7.2 * unit * vol,
          by - 1.5 * unit,
          bx + dir * 7.4 * unit * vol,
          by + 5.2 * unit * vol,
          bx - dir * 1.2 * unit,
          by + 4.6 * unit * vol,
        );
        ctx.fillStyle = skinFill;
        ctx.fill();
        ctx.stroke();
      } else {
        const drop = 4.6 * unit * vol;
        for (const pt of [frame.anchors.chestL, frame.anchors.chestR]) {
          ctx.beginPath();
          ctx.moveTo(pt.x - shHalf * 0.28, pt.y + drop * 0.15);
          ctx.quadraticCurveTo(pt.x, pt.y + drop, pt.x + shHalf * 0.28, pt.y + drop * 0.12);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
}

/**
 * Draw subtle anime flow-state sparkles around the character when `palette.flowAura` is active.
 */
export function drawFlowAuraFx(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame, accent: string): void {
  if (!frame.showVitalsFx || !frame.vitals.flowAura) return;
  const t = frame.elapsedSeconds;
  const cx = frame.joints.chest.x;
  const cy = frame.joints.chest.y;
  const span = frame.shoulderWidthPx * 1.35;

  ctx.save();
  for (let i = 0; i < 6; i++) {
    const a = t * 0.9 + (i * Math.PI) / 3;
    const sx = cx + Math.cos(a) * span * (0.75 + (i % 2) * 0.28);
    const sy = cy + Math.sin(a * 1.3) * frame.scalePx * 0.24 - 12;
    const sz = 2.6 + Math.sin(t * 3.2 + i) * 1.2;
    ctx.fillStyle = rgbaOf(accent, 0.55);
    ctx.beginPath();
    ctx.moveTo(sx, sy - sz);
    ctx.lineTo(sx + sz * 0.35, sy - sz * 0.35);
    ctx.lineTo(sx + sz, sy);
    ctx.lineTo(sx + sz * 0.35, sy + sz * 0.35);
    ctx.lineTo(sx, sy + sz);
    ctx.lineTo(sx - sz * 0.35, sy + sz * 0.35);
    ctx.lineTo(sx - sz, sy);
    ctx.lineTo(sx - sz * 0.35, sy - sz * 0.35);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
