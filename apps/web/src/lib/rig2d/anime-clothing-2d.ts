// Styled anime clothing renderer (clothed garments + clean basewear) with fold lines,
// collar trims, skirt pleats, and style-matched ink & shading.

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame, Rig2DPoint } from './rig2d-skeleton';
import { drawAnimeLimb } from './anime-anatomy-2d';
import { animeOutlineWidth, deriveShadowColor, lerp, rgbaOf } from './anime-style-helpers';

export function drawAnimeClothing(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  topFill: string | CanvasPattern,
  botFill: string | CanvasPattern,
  style: ArtStylePreset,
): void {
  if (palette.dressState === 'uncensored') return;
  const { joints, shoulderWidthPx, waistWidthPx, hipWidthPx } = frame;
  const unit = frame.scalePx / 168;
  const wf = frame.anchors.torso.widthFactor;
  const shHalf = shoulderWidthPx * 0.52 * wf;
  const wHalf = waistWidthPx * 0.51 * wf;
  const hipHalf = hipWidthPx * 0.6 * wf;
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;
  const crotchY = hipY + hipHalf * 0.78;
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;
  const outlineW = animeOutlineWidth(style, frame.scalePx);
  const topBase = gradeHex(palette.top, style.render);
  const botBase = gradeHex(palette.bottom, style.render);
  const topInk = deriveShadowColor(topBase, style, 0.55);
  const botInk = deriveShadowColor(botBase, style, 0.55);

  const isBasewear = palette.dressState === 'basewear';
  const effTopFill = isBasewear ? '#2c3244' : topFill;
  const effBotFill = isBasewear ? '#232838' : botFill;

  ctx.save();
  // Lower garment
  if (isBasewear) {
    ctx.beginPath();
    ctx.moveTo(cxH - hipHalf * 0.96, hipY - hipHalf * 0.2);
    ctx.lineTo(cxH + hipHalf * 0.96, hipY - hipHalf * 0.2);
    ctx.quadraticCurveTo(cxH + hipHalf * 0.62, crotchY * 0.98, cxH, crotchY + hipHalf * 0.08);
    ctx.quadraticCurveTo(cxH - hipHalf * 0.62, crotchY * 0.98, cxH - hipHalf * 0.96, hipY - hipHalf * 0.2);
    ctx.closePath();
    ctx.fillStyle = effBotFill;
    ctx.fill();
    if (outlineW > 0) {
      ctx.strokeStyle = '#141722';
      ctx.lineWidth = outlineW * 0.9;
      ctx.stroke();
    }
  } else {
    const botStyle = (palette.bottomStyle ?? 'jeans').toLowerCase();
    const isSkirt = botStyle.includes('skirt');
    const isShorts = botStyle.includes('short');

    if (isSkirt) {
      const hemY = lerp(hipY, (joints.lKnee.y + joints.rKnee.y) * 0.5, 0.74);
      const sway = Math.sin(frame.elapsedSeconds * 1.9) * 1.8 * unit;
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 0.98, lerp(waistY, hipY, 0.42));
      ctx.lineTo(cxW + wHalf * 0.98, lerp(waistY, hipY, 0.42));
      ctx.lineTo(cxH + hipHalf * 1.48 + sway, hemY);
      ctx.quadraticCurveTo(cxH + sway, hemY + 5 * unit, cxH - hipHalf * 1.48 + sway, hemY);
      ctx.closePath();
      ctx.fillStyle = effBotFill;
      ctx.fill();
      if (outlineW > 0) {
        ctx.strokeStyle = botInk;
        ctx.lineWidth = outlineW;
        ctx.stroke();
      }
      // Crisp anime skirt pleat folds
      ctx.strokeStyle = rgbaOf(botInk, 0.45);
      ctx.lineWidth = Math.max(0.6, outlineW * 0.72);
      for (const f of [-0.52, -0.18, 0.18, 0.52]) {
        ctx.beginPath();
        ctx.moveTo(cxW + wHalf * f, lerp(waistY, hipY, 0.52));
        ctx.lineTo(cxH + hipHalf * f * 1.42 + sway, hemY + 1.5 * unit);
        ctx.stroke();
      }
    } else {
      // Waistband & hip coverage + contoured trousers/shorts
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 0.98, lerp(waistY, hipY, 0.48));
      ctx.lineTo(cxW + wHalf * 0.98, lerp(waistY, hipY, 0.48));
      ctx.lineTo(cxH + hipHalf * 1.05, hipY + hipHalf * 0.38);
      ctx.lineTo(cxH - hipHalf * 1.05, hipY + hipHalf * 0.38);
      ctx.closePath();
      ctx.fillStyle = effBotFill;
      ctx.fill();

      const legScale = isShorts ? 0.44 : 1;
      for (const side of ['l', 'r'] as const) {
        const thigh = frame.bones[`${side}Thigh`]!;
        const shin = frame.bones[`${side}Shin`]!;
        const shortEnd: Rig2DPoint = {
          x: lerp(thigh.start.x, thigh.end.x, legScale),
          y: lerp(thigh.start.y, thigh.end.y, legScale),
          z: thigh.end.z,
        };
        drawAnimeLimb(
          ctx,
          { ...thigh, end: isShorts ? shortEnd : thigh.end, radiusStart: thigh.radiusStart * 1.12, radiusEnd: thigh.radiusEnd * 1.1 },
          effBotFill,
          botBase,
          style,
          frame.scalePx,
          0.07,
          false,
        );
        if (!isShorts) {
          drawAnimeLimb(
            ctx,
            { ...shin, radiusStart: shin.radiusStart * 1.1, radiusEnd: shin.radiusEnd * 1.15 },
            effBotFill,
            botBase,
            style,
            frame.scalePx,
            0.05,
            false,
          );
        }
      }
    }
  }

  // Upper garment
  if (isBasewear) {
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    if (cs !== 'flat') {
      const bandTop = lerp(shY, waistY, 0.2);
      const bandBot = lerp(shY, waistY, 0.54);
      ctx.beginPath();
      ctx.roundRect?.(cxW - shHalf * 0.92, bandTop, shHalf * 1.84, bandBot - bandTop, 2.5 * unit);
      ctx.fillStyle = effTopFill;
      ctx.fill();
      if (outlineW > 0) {
        ctx.strokeStyle = '#151824';
        ctx.lineWidth = outlineW * 0.85;
        ctx.stroke();
      }
    }
  } else {
    const topStyle = (palette.topStyle ?? 'tee').toLowerCase();
    const hemY = topStyle === 'dress' ? lerp(hipY, (joints.lKnee.y + joints.rKnee.y) * 0.5, 0.55) : lerp(waistY, hipY, 0.68);
    const hemHalf = topStyle === 'dress' ? hipHalf * 1.38 : wHalf * 1.08;

    ctx.beginPath();
    ctx.moveTo(cxN - shHalf * 0.98, shY - 1 * unit);
    ctx.quadraticCurveTo(cxN, joints.neck.y + 5.2 * unit, cxN + shHalf * 0.98, shY - 1 * unit);
    ctx.lineTo(cxW + hemHalf, hemY);
    ctx.quadraticCurveTo(cxW, hemY + 4.2 * unit, cxW - hemHalf, hemY);
    ctx.closePath();
    ctx.fillStyle = effTopFill;
    ctx.fill();

    // Subtle fabric fold lines near waist/hem
    ctx.strokeStyle = rgbaOf(topInk, 0.35);
    ctx.lineWidth = Math.max(0.6, outlineW * 0.7);
    ctx.beginPath();
    ctx.moveTo(cxW - wHalf * 0.45, waistY - 1 * unit);
    ctx.quadraticCurveTo(cxW - wHalf * 0.15, waistY + 3 * unit, cxW - wHalf * 0.32, hemY - 2 * unit);
    ctx.moveTo(cxW + wHalf * 0.45, waistY - 1 * unit);
    ctx.quadraticCurveTo(cxW + wHalf * 0.15, waistY + 3 * unit, cxW + wHalf * 0.32, hemY - 2 * unit);
    ctx.stroke();

    if (outlineW > 0) {
      ctx.strokeStyle = topInk;
      ctx.lineWidth = outlineW;
      ctx.stroke();
    }

    // Neckline trim / hoodie drawstrings / jacket lapel accent
    ctx.beginPath();
    ctx.arc(cxN, joints.neck.y + 2.2 * unit, shHalf * 0.34, 0.14, Math.PI - 0.14);
    ctx.strokeStyle = gradeHex(palette.topAccent, style.render);
    ctx.lineWidth = Math.max(1.3, outlineW * 1.25);
    ctx.stroke();

    if (topStyle.includes('jacket') || topStyle.includes('button')) {
      ctx.beginPath();
      ctx.moveTo(cxN, joints.neck.y + 5.5 * unit);
      ctx.lineTo(cxW, hemY + 3 * unit);
      ctx.strokeStyle = rgbaOf(topInk, 0.55);
      ctx.lineWidth = Math.max(0.85, outlineW * 0.9);
      ctx.stroke();
    }
  }
  ctx.restore();
}
