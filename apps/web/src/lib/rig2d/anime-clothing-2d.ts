// Styled anime clothing renderer with per-limb trouser & sleeve layering so back/front legs
// and arms always layer cleanly with zero skin bleed-through!

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame, Rig2DPoint } from './rig2d-skeleton';
import type { SurfaceLight } from './surface-light';
import { drawAnimeJointedLimb, drawAnimeLimb } from './anime-anatomy-2d';
import { animeOutlineWidth, deriveShadowColor, lerp, mixHexColors, rgbaOf } from './anime-style-helpers';

/**
 * Draw trouser or shorts coverage for ONE leg right after that leg's skin is drawn.
 */
export function drawAnimeLegGarment(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  side: 'l' | 'r',
  palette: RigPalette,
  botFill: string | CanvasPattern,
  style: ArtStylePreset,
  surface?: SurfaceLight,
  edges?: { upper: (t: number) => [number, number]; lower: (t: number) => [number, number] },
): void {
  if (palette.dressState === 'uncensored' || palette.dressState === 'basewear') return;
  const botStyle = (palette.bottomStyle ?? 'jeans').toLowerCase();
  if (botStyle.includes('skirt')) return;
  const isShorts = botStyle.includes('short');
  const botBase = gradeHex(palette.bottom, style.render);
  const thigh = frame.bones[`${side}Thigh`]!;
  const shin = frame.bones[`${side}Shin`]!;

  const shortEnd: Rig2DPoint = {
    x: lerp(thigh.start.x, thigh.end.x, 0.46),
    y: lerp(thigh.start.y, thigh.end.y, 0.46),
    z: thigh.end.z,
  };
  if (isShorts) {
    drawAnimeLimb(
      ctx,
      { ...thigh, end: shortEnd, radiusStart: thigh.radiusStart * 1.1, radiusEnd: thigh.radiusEnd * 1.1 },
      botFill,
      botBase,
      style,
      frame.scalePx,
      0.06,
      false,
      true,
      surface,
    );
  } else {
    const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
    const outset = edges
      ? {
          upper: (t: number): [number, number] => {
            const [n, p] = edges.upper(t);
            return [n * 1.07, p * 1.07];
          },
          lower: (t: number): [number, number] => {
            const [n, p] = edges.lower(t);
            return [n * 1.07, p * 1.07];
          },
        }
      : undefined;
    drawAnimeJointedLimb(
      ctx,
      { ...thigh, radiusStart: thigh.radiusStart * 1.1, radiusEnd: thigh.radiusEnd * 1.1 },
      { ...shin, radiusStart: shin.radiusStart * 1.1, radiusEnd: shin.radiusEnd * 1.16 },
      botFill,
      botBase,
      style,
      frame.scalePx,
      0.15 + frame.vitals.quadScale * 0.05,
      0.12,
      false,
      true,
      surface,
      { kind: 'leg', side, sinYaw, isBackView: frame.isBackView, flipX: frame.flipX, edges: outset },
    );
  }
}

/**
 * Draw sleeve coverage for ONE arm right after that arm's skin is drawn.
 */
export function drawAnimeArmSleeve(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  side: 'l' | 'r',
  palette: RigPalette,
  topFill: string | CanvasPattern,
  style: ArtStylePreset,
  surface?: SurfaceLight,
): void {
  if (palette.dressState === 'uncensored' || palette.dressState === 'basewear') return;
  const topStyle = (palette.topStyle ?? 'tee').toLowerCase();
  if (topStyle.includes('tank') || topStyle.includes('camisole')) return;
  const isLongSleeve =
    topStyle.includes('long-sleeve') ||
    topStyle.includes('hoodie') ||
    topStyle.includes('jacket') ||
    topStyle.includes('button') ||
    topStyle.includes('sweater');
  const topBase = gradeHex(palette.top, style.render);
  const upper = frame.bones[`${side}UpperArm`]!;
  const fore = frame.bones[`${side}ForeArm`]!;

  const shortEnd: Rig2DPoint = {
    x: lerp(upper.start.x, upper.end.x, 0.48),
    y: lerp(upper.start.y, upper.end.y, 0.48),
    z: upper.end.z,
  };
  drawAnimeLimb(
    ctx,
    { ...upper, end: isLongSleeve ? upper.end : shortEnd, radiusStart: upper.radiusStart * 1.14, radiusEnd: upper.radiusEnd * 1.14 },
    topFill,
    topBase,
    style,
    frame.scalePx,
    0.04,
    false,
    true,
    surface,
  );
  if (isLongSleeve) {
    drawAnimeLimb(
      ctx,
      { ...fore, radiusStart: fore.radiusStart * 1.16, radiusEnd: fore.radiusEnd * 1.2 },
      topFill,
      topBase,
      style,
      frame.scalePx,
      0.04,
      false,
      true,
      surface,
    );
  }
}

/**
 * Draw torso top, waistband/skirt/briefs covering the pelvis & upper body cleanly.
 */
export function drawAnimeClothing(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  topFill: string | CanvasPattern,
  botFill: string | CanvasPattern,
  style: ArtStylePreset,
  alternateLowerBody = false,
  lowerColor?: string,
  surface?: SurfaceLight,
  /** The bare torso outline at this view. Basewear is cut from it, so it wraps the body at every turn. */
  bodyClip?: Path2D,
): void {
  if (palette.dressState === 'uncensored') return;
  const { joints, shoulderWidthPx, waistWidthPx, hipWidthPx } = frame;
  const unit = frame.scalePx / 168;
  const shHalf = shoulderWidthPx * 0.54;
  const wHalf = waistWidthPx * 0.48;
  const hipHalf = hipWidthPx * 0.59;
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;
  const crotchY = hipY + hipHalf * 0.68;
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;
  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, frame.scalePx) * (surface?.profile.line ?? 1);
  const topBase = gradeHex(palette.top, style.render);
  const botBase = gradeHex(palette.bottom, style.render);
  const topInk = deriveShadowColor(topBase, style, 0.55);
  const botInk = deriveShadowColor(botBase, style, 0.55);

  const isBasewear = palette.dressState === 'basewear';
  const effTopFill = isBasewear ? palette.underwearColor || '#2c3244' : topFill;
  const effBotFill = isBasewear ? palette.underwearColor || '#232838' : botFill;

  ctx.save();
  // A replacement lower body meets the top at the waist. Cover the
  // pelvis without drawing trouser legs or suspended cuffs over it.
  if (alternateLowerBody) {
    ctx.beginPath();
    ctx.moveTo(cxW - wHalf, waistY);
    ctx.lineTo(cxW + wHalf, waistY);
    ctx.lineTo(cxH + hipHalf, hipY + hipHalf * 0.55);
    ctx.quadraticCurveTo(cxH, crotchY + 7 * unit, cxH - hipHalf, hipY + hipHalf * 0.55);
    ctx.closePath();
    ctx.fillStyle = lowerColor ? gradeHex(lowerColor, style.render) : effBotFill;
    ctx.fill();
  } else if (isBasewear && bodyClip) {
    // Briefs: the pelvis below a waistband line, cut from the body outline (front, side and back alike).
    const wbY = hipY - hipHalf * 0.22;
    const reach = hipHalf * 4;
    const band = new Path2D();
    band.rect(cxH - reach, wbY, reach * 2, crotchY + hipHalf - wbY);
    ctx.save();
    ctx.clip(bodyClip);
    ctx.fillStyle = effBotFill;
    ctx.fill(band);
    if (outlineW > 0) {
      ctx.strokeStyle = '#141722';
      ctx.lineWidth = outlineW * 0.85;
      ctx.beginPath();
      ctx.moveTo(cxH - reach, wbY);
      ctx.lineTo(cxH + reach, wbY);
      ctx.stroke();
    }
    ctx.restore();
  } else if (isBasewear) {
    ctx.beginPath();
    ctx.moveTo(cxH - hipHalf * 0.96, hipY - hipHalf * 0.22);
    ctx.lineTo(cxH + hipHalf * 0.96, hipY - hipHalf * 0.22);
    ctx.quadraticCurveTo(cxH + hipHalf * 0.62, crotchY * 0.98, cxH, crotchY + hipHalf * 0.08);
    ctx.quadraticCurveTo(cxH - hipHalf * 0.62, crotchY * 0.98, cxH - hipHalf * 0.96, hipY - hipHalf * 0.22);
    ctx.closePath();
    ctx.fillStyle = effBotFill;
    ctx.fill();
    if (outlineW > 0) {
      ctx.strokeStyle = '#141722';
      ctx.lineWidth = outlineW * 0.85;
      ctx.stroke();
    }
  } else {
    const botStyle = (palette.bottomStyle ?? 'jeans').toLowerCase();
    const isSkirt = botStyle.includes('skirt');

    if (isSkirt) {
      const hemY = lerp(hipY, (joints.lKnee.y + joints.rKnee.y) * 0.5, 0.72);
      const sway = Math.sin(frame.elapsedSeconds * 1.9) * 1.6 * unit;
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 0.98, lerp(waistY, hipY, 0.36));
      ctx.lineTo(cxW + wHalf * 0.98, lerp(waistY, hipY, 0.36));
      ctx.lineTo(cxH + hipHalf * 1.46 + sway, hemY);
      ctx.quadraticCurveTo(cxH + sway, hemY + 4.5 * unit, cxH - hipHalf * 1.46 + sway, hemY);
      ctx.closePath();
      ctx.fillStyle = effBotFill;
      ctx.fill();
      if (outlineW > 0) {
        ctx.strokeStyle = botInk;
        ctx.lineWidth = outlineW;
        ctx.stroke();
      }
      ctx.strokeStyle = rgbaOf(botInk, 0.42);
      ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.55);
      for (const f of [-0.52, -0.18, 0.18, 0.52]) {
        ctx.beginPath();
        ctx.moveTo(cxW + wHalf * f, lerp(waistY, hipY, 0.45));
        ctx.lineTo(cxH + hipHalf * f * 1.4 + sway, hemY + 1.2 * unit);
        ctx.stroke();
      }
    } else {
      // Seamless pelvic trouser/shorts waist block fully covering crotch skin in front, side & back
      const wbY = lerp(waistY, hipY, 0.28);
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 1.0, wbY);
      ctx.lineTo(cxW + wHalf * 1.0, wbY);
      ctx.lineTo(cxH + hipHalf * 1.04, hipY + hipHalf * 0.44);
      ctx.quadraticCurveTo(cxH + hipHalf * 0.44, crotchY * 0.99, cxH, crotchY + 1.2 * unit);
      ctx.quadraticCurveTo(cxH - hipHalf * 0.44, crotchY * 0.99, cxH - hipHalf * 1.04, hipY + hipHalf * 0.44);
      ctx.closePath();
      ctx.fillStyle = effBotFill;
      ctx.fill();
      if (outlineW > 0) {
        ctx.strokeStyle = botInk;
        ctx.lineWidth = outlineW * 0.85;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 0.96, wbY + 1.8 * unit);
      ctx.quadraticCurveTo(cxW, wbY + 2.5 * unit, cxW + wHalf * 0.96, wbY + 1.8 * unit);
      ctx.strokeStyle = rgbaOf(botInk, 0.45);
      ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.55);
      ctx.stroke();
    }
  }

  // Upper garment
  if (isBasewear) {
    if (palette.underwearTop === 'none') {
      // Bare chest underlayer
    } else {
      const cs = (palette.chestStyle ?? 'flat').toLowerCase();
      if (cs !== 'flat' && bodyClip) {
        // A chest band that wraps the torso: cut from the body outline so it follows the bust in profile.
        const bandTop = lerp(shY, waistY, 0.2);
        const bandBot = lerp(shY, waistY, 0.52);
        const reach = shHalf * 4;
        ctx.save();
        ctx.clip(bodyClip);
        ctx.fillStyle = effTopFill;
        ctx.fillRect(cxW - reach, bandTop, reach * 2, bandBot - bandTop);
        if (outlineW > 0) {
          ctx.strokeStyle = '#151824';
          ctx.lineWidth = outlineW * 0.85;
          ctx.beginPath();
          ctx.moveTo(cxW - reach, bandTop);
          ctx.lineTo(cxW + reach, bandTop);
          ctx.moveTo(cxW - reach, bandBot);
          ctx.lineTo(cxW + reach, bandBot);
          ctx.stroke();
        }
        ctx.restore();
      } else if (cs !== 'flat') {
        const bandTop = lerp(shY, waistY, 0.2);
        const bandBot = lerp(shY, waistY, 0.52);
        ctx.beginPath();
        ctx.roundRect?.(cxW - shHalf * 0.86, bandTop, shHalf * 1.72, bandBot - bandTop, 2.5 * unit);
        ctx.fillStyle = effTopFill;
        ctx.fill();
        if (outlineW > 0) {
          ctx.strokeStyle = '#151824';
          ctx.lineWidth = outlineW * 0.85;
          ctx.stroke();
        }
      }
    }
  } else {
    const topStyle = (palette.topStyle ?? 'tee').toLowerCase();
    const hemY =
      topStyle === 'dress' ? lerp(hipY, (joints.lKnee.y + joints.rKnee.y) * 0.5, 0.52) : lerp(waistY, hipY, alternateLowerBody ? 0.91 : 0.72);
    const hemHalf = topStyle === 'dress' ? hipHalf * 1.4 : lerp(wHalf, hipHalf, 0.85) * 1.08;
    const collarDrop = shY + 3.2 * unit;
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    const bustVol = cs === 'full' ? 1.1 : cs === 'medium' ? 0.82 : cs === 'subtle' ? 0.52 : 0;
    const dir = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1) >= -0.05 ? 1 : -1;

    ctx.beginPath();
    if (frame.isSideView) {
      const bustFwd = dir * (2.5 + bustVol * 5.6) * unit;
      ctx.moveTo(cxN - dir * shHalf * 0.82, shY + 0.6 * unit);
      ctx.quadraticCurveTo(cxN, collarDrop + 1.2 * unit, cxN + dir * shHalf * 0.86, shY + 0.8 * unit);
      ctx.bezierCurveTo(
        cxN + dir * shHalf * 1.02 + bustFwd,
        lerp(shY, waistY, 0.42),
        cxW + dir * wHalf * 1.05,
        waistY + 1 * unit,
        cxW + dir * hemHalf,
        hemY,
      );
      ctx.quadraticCurveTo(cxW, hemY + 3.2 * unit, cxW - dir * hemHalf * 0.92, hemY);
      ctx.bezierCurveTo(
        cxW - dir * wHalf * 1.02,
        waistY,
        cxW - dir * shHalf * 0.95,
        lerp(shY, waistY, 0.48),
        cxN - dir * shHalf * 0.82,
        shY + 0.6 * unit,
      );
    } else {
      ctx.moveTo(cxN - shHalf * 1.03, shY + 0.6 * unit);
      // Natural curved scoop/crew neckline leaving the neck & clavicles graceful and exposed!
      ctx.quadraticCurveTo(cxN - shHalf * 0.36, shY - 0.8 * unit, cxN - shHalf * 0.28, shY - 0.2 * unit);
      ctx.quadraticCurveTo(cxN, collarDrop + 3.5 * unit, cxN + shHalf * 0.28, shY - 0.2 * unit);
      ctx.quadraticCurveTo(cxN + shHalf * 0.36, shY - 0.8 * unit, cxN + shHalf * 1.03, shY + 0.6 * unit);
      ctx.bezierCurveTo(cxW + shHalf * 1.02, lerp(shY, waistY, 0.48), cxW + Math.max(wHalf, hemHalf * 0.92), waistY, cxW + hemHalf, hemY);
      ctx.quadraticCurveTo(cxW, hemY + 3.8 * unit, cxW - hemHalf, hemY);
      ctx.bezierCurveTo(
        cxW - Math.max(wHalf, hemHalf * 0.92),
        waistY,
        cxW - shHalf * 1.02,
        lerp(shY, waistY, 0.48),
        cxN - shHalf * 1.03,
        shY + 0.6 * unit,
      );
    }
    ctx.closePath();

    ctx.fillStyle = effTopFill;
    ctx.fill();
    if (outlineW > 0) {
      ctx.strokeStyle = mixHexColors(topInk, style.render.lineColor, 0.52);
      ctx.lineWidth = outlineW;
      ctx.stroke();
    }
    // Keep the form shadow and light on the fabric, including during a bend.
    ctx.save();
    ctx.clip();
    const light = ctx.createLinearGradient(cxN - shHalf, shY, cxW + hemHalf, waistY);
    light.addColorStop(0, rgbaOf(style.render.rimColor, style.render.rimLight * 0.48));
    light.addColorStop(0.31, rgbaOf(style.render.rimColor, 0));
    light.addColorStop(style.render.cel ? 0.64 : 0.5, rgbaOf(topInk, 0));
    light.addColorStop(style.render.cel ? 0.645 : 0.92, rgbaOf(style.render.lineColor, style.render.shading * 0.45));
    ctx.fillStyle = light;
    ctx.fill();
    for (const k of [0.22, 0.73, 0.88]) {
      const y = lerp(shY, hemY, k);
      const x = lerp(cxN, cxW, k);
      const side = k === 0.73 ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(x + side * shHalf, y - unit * 2);
      ctx.quadraticCurveTo(x + side * wHalf * 0.7, y + unit * 2.2, x - side * wHalf * 0.38, y + unit * 3);
      ctx.quadraticCurveTo(x + side * wHalf * 0.55, y + unit * 3.1, x + side * shHalf, y + unit * 1.4);
      ctx.fillStyle = rgbaOf(style.render.lineColor, style.render.shading * 0.3);
      ctx.fill();
    }
    ctx.restore();

    // Subtle fabric fold lines near waist/hem
    ctx.strokeStyle = rgbaOf(topInk, 0.32);
    ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.55);
    ctx.beginPath();
    ctx.moveTo(cxW - wHalf * 0.42, waistY - 1 * unit);
    ctx.quadraticCurveTo(cxW - wHalf * 0.14, waistY + 2.8 * unit, cxW - wHalf * 0.3, hemY - 2 * unit);
    ctx.moveTo(cxW + wHalf * 0.42, waistY - 1 * unit);
    ctx.quadraticCurveTo(cxW + wHalf * 0.14, waistY + 2.8 * unit, cxW + wHalf * 0.3, hemY - 2 * unit);
    ctx.stroke();

    // Accent collar trim
    ctx.beginPath();
    ctx.moveTo(cxN - shHalf * 0.28, shY - 0.2 * unit);
    ctx.quadraticCurveTo(cxN, collarDrop + 3.5 * unit, cxN + shHalf * 0.28, shY - 0.2 * unit);
    ctx.strokeStyle = gradeHex(palette.topAccent, style.render);
    ctx.lineWidth = Math.max(0.6 * zScale, outlineW * 0.95);
    ctx.stroke();

    if (topStyle.includes('jacket') || topStyle.includes('button')) {
      ctx.beginPath();
      ctx.moveTo(cxN, collarDrop + 3.5 * unit);
      ctx.lineTo(cxW, hemY + 3 * unit);
      ctx.strokeStyle = rgbaOf(topInk, 0.5);
      ctx.lineWidth = Math.max(0.45 * zScale, outlineW * 0.72);
      ctx.stroke();
    }
  }
  ctx.restore();
}
