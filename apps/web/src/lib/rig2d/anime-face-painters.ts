// Anime face feature painters shared by the illustrated 2D puppet (anime-face-2d.ts) and the 3D rig's painted face
// (rig3d/painted-face.ts): eyes, brows, nose tick, mouth and blush. Moved verbatim out of drawAnimeHeadAndFace so both
// draw the same features; the puppet's pixels do not change.

import { frameBlendOf, gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame } from './rig2d-skeleton';
import { clamp, drawAirbrushGlow, glowColor, lerp, mixHexColors, rgbaOf, shadeColor } from './anime-style-helpers';

/** What the painters read from a puppet frame: the face and vitals state, and which way the body faces. */
export type FaceFeatureFrame = Pick<Rig2DActorFrame, 'face' | 'vitals' | 'facingSign'>;

/** Where the features sit, in the head's drawing space (origin at the head centre, `r` = head radius). */
export interface AnimeFaceLayout {
  r: number;
  isProfile: boolean;
  dir: number;
  eyeY: number;
  eyeSpan: number;
  eyeW: number;
  eyeH: number;
  faceShiftX: number;
  under: number;
  over: number;
}

/** Line colours and widths for the features. */
export interface AnimeFaceInk {
  skinInk: string;
  skinShade: string;
  outlineW: number;
  zScale: number;
}

export function drawAnimeEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  side: -1 | 1,
  blink: number,
  frame: FaceFeatureFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  skinInk: string,
  outlineW: number,
  isProfile = false,
  zScale = 1,
  tapered = false,
): void {
  const f = frame.face;
  const v = frame.vitals;
  const makeup = palette.makeupConfig;
  const tiredDroop = v.tiredness * 0.26;
  const openRatio = clamp((1 - blink) * (1 + f.wideEyes * 0.22 - f.eyeSquint * 0.28 - tiredDroop), 0.05, 1.25);
  const effH = h * (tapered ? Math.max(0, openRatio - 0.05) / 0.95 : openRatio);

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
  if (tapered && openRatio <= 0.05) {
    drawTaperedLid(ctx, w, h, 0, side, outlineW, zScale, style, palette, skinInk);
    ctx.restore();
    return;
  }
  if (!tapered && openRatio < 0.16) {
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
    if (tapered) {
      // An almond, a little higher toward the outside.
      const u = w * side;
      ctx.moveTo(-u * 0.97, effH * 0.16);
      ctx.bezierCurveTo(-u * 0.74, -effH * 1.0, u * 0.5, -effH * 1.14, u, -effH * 0.02);
      ctx.bezierCurveTo(u * 0.84, effH * 0.8, -u * 0.46, effH * 0.98, -u * 0.97, effH * 0.16);
    } else if (isProfile) {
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
  const ix = f.gazeX * w * (tapered ? 0.26 : 0.34) + (isProfile ? w * 0.18 : 0);
  const iy = f.gazeY * effH * 0.24 + effH * (tapered ? -0.08 : -0.04);
  // A big iris tucked under the lid looks at you; one with white all round it stares.
  const irisRx = w * (tapered ? 0.62 : isProfile ? 0.42 : 0.54);
  const irisRy = h * (tapered ? 0.9 : 0.74);
  const eyeHex = gradeHex(palette.eyeColor ?? '#4a729c', style.render);
  const irisDark = shadeColor(eyeHex, 0.46);
  const irisLight = tapered ? glowColor(eyeHex, 1.75) : shadeColor(eyeHex, 1.42);

  // Dual-tone vertical anime iris gradient (dark upper -> luminous lower crescent)
  ctx.beginPath();
  ctx.ellipse(ix, iy, irisRx, irisRy, 0, 0, Math.PI * 2);
  if (style.render.irisGradient) {
    const iGrad = ctx.createLinearGradient(ix, iy - irisRy, ix, iy + irisRy);
    iGrad.addColorStop(0, irisDark);
    iGrad.addColorStop(0.45, eyeHex);
    iGrad.addColorStop(0.84, irisLight);
    // Near white at the bottom reads as the white of the eye, and the iris seems to float.
    iGrad.addColorStop(1, tapered ? irisLight : mixHexColors(irisLight, '#ffffff', 0.32));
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
  // Light through the iris keeps the iris's colour; white there turns brown eyes grey.
  ctx.strokeStyle = rgbaOf(tapered ? shadeColor(glowColor(eyeHex, 2.4), 1.35) : '#ffffff', (tapered ? 0.6 : 0.42) + v.pupilDilation * 0.18);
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

  if (tapered) {
    drawTaperedLid(ctx, w, h, effH, side, outlineW, zScale, style, palette, skinInk);
    ctx.restore();
    return;
  }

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

// Mirror the outer corner, keeping iris motion and highlights in screen order.
// Use the aperture's own control points all the way through a blink.
/** 0 for a feminine or neutral build, up to 1 for a masculine one: narrower eyes, heavier brows, lighter lashes. */
export const masculineOf = (palette: RigPalette) => clamp(-frameBlendOf(palette) / 90, 0, 1);

function drawTaperedLid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  open: number,
  side: number,
  outline: number,
  scale: number,
  style: ArtStylePreset,
  palette: RigPalette,
  ink: string,
) {
  const liner = palette.makeupConfig?.eyelinerStyle;
  const wing = liner === 'dramatic' || liner === 'winged' ? 1.32 : 1.14;
  const t = Math.max(1.05 * scale, outline * (2.1 + style.render.lashes * 1.35) * (1 - 0.45 * masculineOf(palette)));
  const arc = h * 0.32 * (1 - clamp(open / (h * 0.35), 0, 1));
  ctx.scale(side, 1);
  ctx.fillStyle = '#1d1524';
  ctx.beginPath();
  ctx.moveTo(-w, open * 0.16);
  ctx.bezierCurveTo(-w * 0.76, arc - open * 1.0 - t * 0.5, w * 0.5, arc - open * 1.14 - t * 1.35, w * 0.98, -open * 0.04 - t * 0.95);
  ctx.lineTo(w * wing, -open * 0.12 - t * 1.25);
  ctx.lineTo(w * 1.02, t * 0.4);
  ctx.bezierCurveTo(w * 0.5, arc - open * 1.1 + t * 0.6, -w * 0.7, arc - open * 0.97 + t * 0.25, -w, open * 0.16);
  ctx.fill();
  // Two lashes swept out from the corner: the eye ends in a flick instead of a round edge.
  if (masculineOf(palette) < 0.5) {
    for (const [x, y, len] of [
      [0.92, 0.26, 0.16],
      [0.8, 0.5, 0.11],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(w * (x - 0.1), arc - open * y - t * 0.9);
      ctx.quadraticCurveTo(w * (x + len * 0.6), arc - open * y - t * 0.9, w * (x + len), arc - open * (y + 0.16) - t * 1.7);
      ctx.quadraticCurveTo(w * (x + len * 0.7), arc - open * y - t * 0.2, w * (x + 0.02), arc - open * (y - 0.12) - t * 0.3);
      ctx.fill();
    }
  }
  if (open < h * 0.12) return;
  ctx.globalAlpha *= Math.min(1, (open / h - 0.12) * 2);
  ctx.fillStyle = rgbaOf(ink, 0.65);
  ctx.beginPath();
  ctx.moveTo(w, open * 0.02);
  ctx.bezierCurveTo(w * 0.86, open * 0.74, w * 0.2, open * 0.8, -w * 0.3, open * 0.68);
  ctx.bezierCurveTo(w * 0.2, open * 0.92, w * 0.9, open * 0.94, w, open * 0.02);
  ctx.fill();
  if (style.render.line > 0.2) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.6, -open * 0.86 - t);
    ctx.quadraticCurveTo(w * 0.2, -open * 1.42 - t, w * 0.86, -open * 0.62 - t);
    ctx.strokeStyle = rgbaOf(ink, 0.43);
    ctx.lineWidth = t * 0.19;
    ctx.stroke();
  }
}

export function drawAnimeMouth(
  ctx: CanvasRenderingContext2D,
  mx: number,
  my: number,
  r: number,
  frame: FaceFeatureFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  skinInk: string,
  outlineW: number,
  isProfile = false,
  zScale = 1,
  /** Closed mouth: only the inked lip line. The 3D head paints the lip colour on its own lips. */
  lineOnly = false,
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
    if (lineOnly) {
      ctx.restore();
      return;
    }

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

/** Cheek and nose-bridge blush (style, expression, flush and makeup). */
export function drawAnimeBlush(
  ctx: CanvasRenderingContext2D,
  frame: FaceFeatureFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  layout: AnimeFaceLayout,
  ink: AnimeFaceInk,
): void {
  const f = frame.face;
  const v = frame.vitals;
  const { r, isProfile, dir, eyeY, eyeSpan, faceShiftX } = layout;
  const { outlineW, zScale } = ink;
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
}

/** Eyebrows (arch, lift and pinch from the expression). */
export function drawAnimeBrows(
  ctx: CanvasRenderingContext2D,
  frame: FaceFeatureFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  layout: AnimeFaceLayout,
  ink: AnimeFaceInk,
  tapered = false,
): void {
  const f = frame.face;
  const v = frame.vitals;
  const { r, isProfile, dir, eyeY, eyeSpan, eyeW, eyeH, faceShiftX } = layout;
  const { skinInk, outlineW, zScale } = ink;
  // Expressive Eyebrows (delicate clean anime arch well clear of upper lashes)
  const browCol = mixHexColors(gradeHex(palette.hair, style.render), skinInk, tapered ? 0.15 : 0.35);
  const browLift = -f.browsUp * r * 0.14 + (f.browsFurrow + v.stressCue * 0.35) * r * 0.09 - r * 0.04;
  const browPinch = (f.browsFurrow + v.stressCue * 0.45) * r * 0.08;
  ctx.strokeStyle = browCol;
  ctx.lineWidth = Math.max(0.42 * zScale, outlineW * (palette.browShape === 'thick' ? 1.05 : 0.74));
  if (tapered) {
    const heavy = masculineOf(palette);
    const thickness = ctx.lineWidth * (2.7 + 2 * heavy);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(faceShiftX + side * eyeSpan, eyeY + browLift - eyeH * (1.4 - 0.18 * heavy));
      ctx.scale(side * (1 + 0.1 * heavy), 1 - 0.3 * heavy);
      ctx.fillStyle = browCol;
      ctx.beginPath();
      // Rounded by the nose, thickest a third of the way along, and drawn out to a point.
      ctx.moveTo(-eyeW * 0.84, browPinch - thickness * 0.1);
      ctx.bezierCurveTo(-eyeW * 0.5, browPinch - thickness * 0.9, eyeW * 0.42, -eyeH * 0.4 - thickness * 0.3, eyeW * 1.04, eyeH * 0.04);
      ctx.bezierCurveTo(eyeW * 0.5, -eyeH * 0.2, -eyeW * 0.2, browPinch + thickness * 0.3, -eyeW * 0.8, browPinch + thickness * 0.7);
      ctx.quadraticCurveTo(-eyeW * 0.92, browPinch + thickness * 0.4, -eyeW * 0.84, browPinch - thickness * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    return;
  }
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
}

/** Nose: a dot, a tick or a small shaded wedge by style; from below, the upturned underside. Profiles draw none (the head outline is the nose). */
export function drawAnimeNose(
  ctx: CanvasRenderingContext2D,
  _frame: FaceFeatureFrame,
  _palette: RigPalette,
  style: ArtStylePreset,
  layout: AnimeFaceLayout,
  ink: AnimeFaceInk,
): void {
  const { r, isProfile, dir, eyeY, faceShiftX, under, over } = layout;
  const { skinInk, skinShade, outlineW, zScale } = ink;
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
}
