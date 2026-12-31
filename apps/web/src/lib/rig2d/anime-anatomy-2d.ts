import { torsoEdgesAt, type PelvisShell, type TorsoSheet } from './model-sheet-2d';
import { drawPelvisWrap2D, projectPelvisBasis } from './pelvis-wrap-2d';
import type { SurfaceLight } from './surface-light';
// Sculpted multi-angle anime torso, unified neck/trapezius/shoulder silhouette, limbs,
// delicate hands, sleek footwear, and live vitals renderer.

import { effectiveHairDensity, gradeHex, hairVisualStage, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import { drawnPitchRad, footAngleForShin, type Rig2DActorFrame, type Rig2DBoneSegment, type Rig2DPoint } from './rig2d-skeleton';
import { footKindFor, paintLimbCoatMarkings2D, paintTorsoCoatMarkings2D, resolveCoatMarkings2D, type CoatMarkingSpec } from './species-surface-2d';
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
  surface?: SurfaceLight,
): void {
  const { start: a, end: b, radiusStart: r1, radiusEnd: r2 } = bone;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, scalePx) * (surface?.profile.line ?? 1);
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

  if (isSkin) surface?.tube(a.x, a.y, b.x, b.y, (r1 + r2) / 2, 0.64);
  // Shape the near sleeve or trouser leg around its moving axis.
  if (!isSkin && style.render.shading) {
    const mat = ctx.createLinearGradient(p0.x, p0.y, q1.x, q1.y);
    mat.addColorStop(0, rgbaOf(style.render.rimColor, 0.29 * style.render.rimLight));
    mat.addColorStop(0.28, rgbaOf(style.render.rimColor, 0.08 * style.render.rimLight));
    mat.addColorStop(style.render.cel ? 0.61 : 0.5, rgbaOf(style.render.lineColor, 0));
    mat.addColorStop(style.render.cel ? 0.62 : 1, rgbaOf(style.render.lineColor, 0.42 * style.render.shading));
    ctx.fillStyle = mat;
    ctx.fill();
  }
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
    ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.58);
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

let limbScratchCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
function getLimbScratchCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  if (!limbScratchCanvas) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      limbScratchCanvas = document.createElement('canvas');
    } else if (typeof OffscreenCanvas !== 'undefined') {
      limbScratchCanvas = new OffscreenCanvas(w, h);
    } else {
      return null;
    }
  }
  if (limbScratchCanvas.width < w) limbScratchCanvas.width = w;
  if (limbScratchCanvas.height < h) limbScratchCanvas.height = h;
  return limbScratchCanvas;
}

/**
 * Draw a continuous 2-segment anime limb (upper arm + forearm, or thigh + shin)
 * with a unified silhouette through the joint and no internal ball-cap seam.
 */
export function drawAnimeJointedLimb(
  ctx: CanvasRenderingContext2D,
  upper: Rig2DBoneSegment,
  lower: Rig2DBoneSegment,
  fill: string | CanvasPattern,
  baseHex: string,
  style: ArtStylePreset,
  scalePx: number,
  upperBelly = 0.14,
  lowerBelly = 0.1,
  isSkin = true,
  openStartCap = true,
  surface?: SurfaceLight,
  limbOpts?: {
    kind?: 'arm' | 'leg';
    side?: 'l' | 'r';
    sinYaw?: number;
    isBackView?: boolean;
    flipX?: boolean;
    /** 'ink': only stroke the closed silhouette at double weight (union outline pre-pass). */
    pass?: 'ink' | 'paint';
    /** The silhouette ink came from a union pre-pass: skip this limb's own outer outline. */
    unionInk?: boolean;
    /** When set, draw a light inner contour only outside this path (e.g. the torso), so a front
     *  limb still separates from the limb behind it without a seam across the hip. */
    innerContourOutside?: Path2D;
    /** When set (for bare legs layered over the torso), feather the upper hip root inside this
     *  torso path so the leg emerges smoothly from the hip while solidly overlapping below. */
    proximalFeather?: Path2D;
    /** When set, draw a subtle medial inner-thigh contour line clipped inside the torso path. */
    medialContourInTorso?: { torso: Path2D; strength: number };
    /** Opacity override for innerContourOutside (defaults to 0.78). */
    innerContourAlpha?: number;
    /** When set on an arm layered over the torso, draw a delicate axilla crease inside torso path. */
    armAxillaCrease?: { torso: Path2D; strength: number; trunkX: number };
    /** Model-sheet flesh edges in px along the 2D normal, [neg, pos], at station t of each bone. */
    edges?: { upper: (t: number) => [number, number]; lower: (t: number) => [number, number] };
    /** Optional deterministic 2D coat markings clipped inside bare limb silhouettes. */
    coatMarking?: CoatMarkingSpec | null;
  },
): Path2D | undefined {
  const ux = upper.end.x - upper.start.x;
  const uy = upper.end.y - upper.start.y;
  const uLen = Math.hypot(ux, uy);
  const lx = lower.end.x - lower.start.x;
  const ly = lower.end.y - lower.start.y;
  const lLen = Math.hypot(lx, ly);
  if (uLen < 1.2 || lLen < 1.2) {
    drawAnimeLimb(ctx, upper, fill, baseHex, style, scalePx, upperBelly, isSkin, openStartCap, surface);
    drawAnimeLimb(ctx, lower, fill, baseHex, style, scalePx, lowerBelly, isSkin, false, surface);
    return;
  }

  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, scalePx) * (surface?.profile.line ?? 1);
  const ink = isSkin ? deriveSkinInk(baseHex, style) : deriveShadowColor(baseHex, style, 0.52);
  const shadeCol = deriveShadowColor(baseHex, style, 0.28);
  const sssCol = deriveSubsurfaceColor(baseHex);

  const unx = -uy / uLen;
  const uny = ux / uLen;
  const lnx = -ly / lLen;
  const lny = lx / lLen;
  const uAng = Math.atan2(uy, ux);
  const lAng = Math.atan2(ly, lx);
  const j = lower.start;
  const rJ = (upper.radiusEnd + lower.radiusStart) * 0.5;

  const mx = unx + lnx;
  const my = uny + lny;
  const mLen = Math.hypot(mx, my);
  if (mLen < 0.35) {
    drawAnimeLimb(ctx, upper, fill, baseHex, style, scalePx, upperBelly, isSkin, openStartCap, surface);
    drawAnimeLimb(ctx, lower, fill, baseHex, style, scalePx, lowerBelly, isSkin, false, surface);
    return;
  }
  const jnx = mx / mLen;
  const jny = my / mLen;
  const miter = clamp(1 / Math.max(0.58, unx * jnx + uny * jny), 1, 1.32);

  const isLeg = limbOpts?.kind === 'leg';
  const smoothT = (a: number, b: number, v: number) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const legSinYaw = limbOpts?.sinYaw ?? 0;
  const legSideBlend = isLeg ? smoothT(0.24, 0.82, Math.abs(legSinYaw)) : 0;
  const facingDir = legSinYaw >= -0.05 ? 1 : -1;
  const latX = (limbOpts?.side === 'l' ? 1 : -1) * (limbOpts?.isBackView ? -1 : 1) * (limbOpts?.flipX ? -1 : 1);
  const latSide: 1 | -1 = unx * latX >= 0 ? 1 : -1;
  const antSide: 1 | -1 = unx * facingDir + uny * -0.35 >= 0 ? 1 : -1;

  const legSwell = (t: number, side: number, isUpper: boolean) => {
    if (!isLeg) return 0;
    const isLat = side === latSide;
    const isAnt = side === antSide;
    if (isUpper) {
      const frontSwell = isLat
        ? 0.14 * Math.sin(Math.PI * Math.pow(t, 0.72))
        : 0.22 * Math.exp(-Math.pow((t - 0.12) / 0.25, 2)) - 0.04 * Math.sin(Math.PI * clamp((t - 0.32) / 0.68, 0, 1));
      const sideSwell = isAnt ? 0.2 * Math.sin(Math.PI * Math.pow(t, 0.86)) : 0.12 * Math.sin(Math.PI * Math.pow(t, 0.76)) - 0.05 * t * t;
      return lerp(frontSwell, sideSwell, legSideBlend);
    }
    const frontSwell = isLat
      ? 0.17 * Math.sin(Math.PI * Math.pow(t, 0.68)) - 0.05 * Math.max(0, t - 0.65)
      : 0.22 * Math.sin(Math.PI * Math.pow(t, 0.78)) - 0.06 * Math.max(0, t - 0.68);
    const sideSwell = isAnt ? -0.04 * Math.sin(Math.PI * t) : 0.34 * Math.exp(-Math.pow((t - 0.3) / 0.24, 2)) - 0.1 * Math.max(0, t - 0.62);
    return lerp(frontSwell, sideSwell, legSideBlend);
  };

  const edges = limbOpts?.edges;
  // With model-sheet edges the measured flesh profile replaces the radius taper and swell guesses.
  const uPt = (t: number, side: number, swell = 0) => {
    if (edges) {
      const e = edges.upper(t),
        o = side > 0 ? e[1] : e[0];
      return { x: upper.start.x + ux * t + unx * o, y: upper.start.y + uy * t + uny * o };
    }
    const r = lerp(upper.radiusStart, rJ, t) * (1 + swell);
    return { x: upper.start.x + ux * t + unx * r * side, y: upper.start.y + uy * t + uny * r * side };
  };
  const lPt = (t: number, side: number, swell = 0) => {
    if (edges) {
      const e = edges.lower(t),
        o = side > 0 ? e[1] : e[0];
      return { x: j.x + lx * t + lnx * o, y: j.y + ly * t + lny * o };
    }
    const r = lerp(rJ, lower.radiusEnd, t) * (1 + swell);
    return { x: j.x + lx * t + lnx * r * side, y: j.y + ly * t + lny * r * side };
  };
  const jOuter = (side: number) => {
    if (edges) {
      const a = uPt(1, side),
        b = lPt(0, side);
      return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    }
    const kScale = isLeg ? (side === antSide ? 0.96 : lerp(0.95, 0.88, legSideBlend)) : 1;
    return {
      x: j.x + jnx * rJ * miter * kScale * side,
      y: j.y + jny * rJ * miter * kScale * side,
    };
  };

  // End caps: with measured edges the flesh is off-centre on the bone, so cap through the
  // midpoint of the two edge points instead of around the bone end.
  const capArc = (
    ex: number,
    ey: number,
    r: number,
    _ang: number,
    a0: number,
    a1: number,
    ccw: boolean,
    t0: 0 | 1,
    isLower: boolean,
    target: CanvasPath = ctx,
  ) => {
    if (!edges) return target.arc(ex, ey, r, a0, a1, ccw);
    const e = isLower ? edges.lower(t0) : edges.upper(t0);
    const nx = isLower ? lnx : unx,
      ny = isLower ? lny : uny;
    const mid = (e[0] + e[1]) * 0.5,
      hr = Math.max(0.5, (e[1] - e[0]) * 0.5);
    target.arc(ex + nx * mid, ey + ny * mid, hr, a0, a1, ccw);
  };
  const pStartPos = uPt(0, 1);
  const pArrivePos = uPt(0.88, 1, isLeg ? legSwell(0.88, 1, true) : 0);
  const pJointPos = jOuter(1);
  const pLeavePos = lPt(0.12, 1, isLeg ? legSwell(0.12, 1, false) : 0);
  const pEndPos = lPt(1, 1);

  const pEndNeg = lPt(1, -1);
  const pLeaveNeg = lPt(0.12, -1, isLeg ? legSwell(0.12, -1, false) : 0);
  const pJointNeg = jOuter(-1);
  const pArriveNeg = uPt(0.88, -1, isLeg ? legSwell(0.88, -1, true) : 0);
  const pStartNeg = uPt(0, -1);

  const uc1Pos = uPt(0.28, 1, upperBelly * 1.25);
  const uc2Pos = uPt(0.66, 1, upperBelly * 0.25);
  const lc1Pos = lPt(0.36, 1, lowerBelly * 1.15);
  const lc2Pos = lPt(0.76, 1, lowerBelly * 0.2);

  const lc1Neg = lPt(0.72, -1, lowerBelly * 0.7);
  const lc2Neg = lPt(0.32, -1, lowerBelly * 0.9);
  const uc1Neg = uPt(0.64, -1, upperBelly * 0.65);
  const uc2Neg = uPt(0.25, -1, upperBelly * 0.9);

  const traceSmoothPts = (target: CanvasPath, pts: Array<{ x: number; y: number }>) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      if (i < pts.length - 2) {
        target.quadraticCurveTo(a.x, a.y, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
      } else {
        target.quadraticCurveTo(a.x, a.y, b.x, b.y);
      }
    }
  };

  const traceOuterRightSide = (target: CanvasPath = ctx) => {
    if (isLeg) {
      traceSmoothPts(target, [
        uPt(0.18, 1, legSwell(0.18, 1, true)),
        uPt(0.38, 1, legSwell(0.38, 1, true)),
        uPt(0.62, 1, legSwell(0.62, 1, true)),
        pArrivePos,
      ]);
      target.quadraticCurveTo(pJointPos.x, pJointPos.y, pLeavePos.x, pLeavePos.y);
      traceSmoothPts(target, [
        lPt(0.28, 1, legSwell(0.28, 1, false)),
        lPt(0.48, 1, legSwell(0.48, 1, false)),
        lPt(0.74, 1, legSwell(0.74, 1, false)),
        pEndPos,
      ]);
      return;
    }
    target.bezierCurveTo(uc1Pos.x, uc1Pos.y, uc2Pos.x, uc2Pos.y, pArrivePos.x, pArrivePos.y);
    target.quadraticCurveTo(pJointPos.x, pJointPos.y, pLeavePos.x, pLeavePos.y);
    target.bezierCurveTo(lc1Pos.x, lc1Pos.y, lc2Pos.x, lc2Pos.y, pEndPos.x, pEndPos.y);
  };
  const traceOuterLeftSide = (target: CanvasPath = ctx) => {
    if (isLeg) {
      traceSmoothPts(target, [
        lPt(0.74, -1, legSwell(0.74, -1, false)),
        lPt(0.48, -1, legSwell(0.48, -1, false)),
        lPt(0.28, -1, legSwell(0.28, -1, false)),
        pLeaveNeg,
      ]);
      target.quadraticCurveTo(pJointNeg.x, pJointNeg.y, pArriveNeg.x, pArriveNeg.y);
      traceSmoothPts(target, [
        uPt(0.62, -1, legSwell(0.62, -1, true)),
        uPt(0.38, -1, legSwell(0.38, -1, true)),
        uPt(0.18, -1, legSwell(0.18, -1, true)),
        pStartNeg,
      ]);
      return;
    }
    target.bezierCurveTo(lc1Neg.x, lc1Neg.y, lc2Neg.x, lc2Neg.y, pLeaveNeg.x, pLeaveNeg.y);
    target.quadraticCurveTo(pJointNeg.x, pJointNeg.y, pArriveNeg.x, pArriveNeg.y);
    target.bezierCurveTo(uc1Neg.x, uc1Neg.y, uc2Neg.x, uc2Neg.y, pStartNeg.x, pStartNeg.y);
  };

  const traceLimb = (target: CanvasPath) => {
    target.moveTo(pStartPos.x, pStartPos.y);
    traceOuterRightSide(target);
    capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true, target);
    traceOuterLeftSide(target);
    capArc(upper.start.x, upper.start.y, upper.radiusStart, uAng, uAng - Math.PI / 2, uAng + Math.PI / 2, true, 0, false, target);
    target.closePath();
  };

  ctx.beginPath();
  traceLimb(ctx);

  if (limbOpts?.pass === 'ink') {
    const silhouette = typeof Path2D !== 'undefined' ? new Path2D() : undefined;
    if (silhouette) traceLimb(silhouette);
    // Union outline pre-pass: a double-weight stroke under every skin fill leaves exactly one
    // silhouette line around torso + legs once the fills land on top.
    if (outlineW > 0) {
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.lineWidth = outlineW * 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
    return silhouette;
  }

  const traceUpperHalfPlane = (targetCtx: CanvasRenderingContext2D, tMin: number, tMax: number) => {
    const ext = Math.max(upper.radiusStart, rJ) * 3 + 40;
    const ax0 = upper.start.x + ux * tMin;
    const ay0 = upper.start.y + uy * tMin;
    const ax1 = upper.start.x + ux * tMax;
    const ay1 = upper.start.y + uy * tMax;
    targetCtx.beginPath();
    targetCtx.moveTo(ax0 - unx * ext, ay0 - uny * ext);
    targetCtx.lineTo(ax0 + unx * ext, ay0 + uny * ext);
    targetCtx.lineTo(ax1 + unx * ext, ay1 + uny * ext);
    targetCtx.lineTo(ax1 - unx * ext, ay1 - uny * ext);
    targetCtx.closePath();
  };

  const proxFeather = isSkin && openStartCap && typeof Path2D !== 'undefined' ? limbOpts?.proximalFeather : undefined;
  let featherLayer: {
    sc: HTMLCanvasElement | OffscreenCanvas;
    lctx: CanvasRenderingContext2D;
    bx: number;
    by: number;
    bw: number;
    bh: number;
  } | null = null;
  const mainCtx = ctx;
  if (
    proxFeather &&
    typeof mainCtx.getTransform === 'function' &&
    typeof mainCtx.drawImage === 'function' &&
    mainCtx.canvas &&
    mainCtx.canvas.width > 1 &&
    mainCtx.canvas.height > 1
  ) {
    const T = mainCtx.getTransform();
    const cw = mainCtx.canvas.width;
    const ch = mainCtx.canvas.height;
    const pts = [
      pStartPos,
      pStartNeg,
      pArrivePos,
      pArriveNeg,
      pJointPos,
      pJointNeg,
      pLeavePos,
      pLeaveNeg,
      pEndPos,
      pEndNeg,
      { x: upper.start.x - unx * upper.radiusStart * 1.4, y: upper.start.y - uny * upper.radiusStart * 1.4 },
      { x: upper.start.x + unx * upper.radiusStart * 1.4, y: upper.start.y + uny * upper.radiusStart * 1.4 },
      { x: lower.end.x - lnx * lower.radiusEnd * 1.4, y: lower.end.y - lny * lower.radiusEnd * 1.4 },
      { x: lower.end.x + lnx * lower.radiusEnd * 1.4, y: lower.end.y + lny * lower.radiusEnd * 1.4 },
    ];
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const p of pts) {
      const sx = T.a * p.x + T.c * p.y + T.e;
      const sy = T.b * p.x + T.d * p.y + T.f;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    const pad = Math.max(8, upper.radiusStart * 1.6 * Math.hypot(T.a, T.b));
    const bx = Math.max(0, Math.floor(minX - pad));
    const by = Math.max(0, Math.floor(minY - pad));
    const ex = Math.min(cw, Math.ceil(maxX + pad));
    const ey = Math.min(ch, Math.ceil(maxY + pad));
    const bw = ex - bx,
      bh = ey - by;
    const sc = bw >= 2 && bh >= 2 ? getLimbScratchCanvas(cw, ch) : null;
    const lctx = sc?.getContext('2d') as CanvasRenderingContext2D | null;
    if (sc && lctx) {
      lctx.save();
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(bx, by, bw, bh);
      lctx.setTransform(T);
      lctx.beginPath();
      traceLimb(lctx);
      ctx = lctx;
      featherLayer = { sc, lctx, bx, by, bw, bh };
    }
  }

  ctx.fillStyle = fill;
  ctx.fill();

  if (isSkin && surface) {
    const legStr = style.render.cel ? (isLeg ? 0.14 : 0.18) : isLeg ? 0.48 : 0.42;
    const tubeFill = (x: number, y: number, u: number, v: number, r: number, strength = 1) => {
      if (!featherLayer) {
        surface.tube(x, y, u, v, r, strength);
        return;
      }
      if (!(r > 0 && strength > 0)) return;
      const len = Math.hypot(u - x, v - y);
      if (len < 0.001) return;
      const sign = (v - y) * 0.92 - (u - x) * 0.38 > 0 ? 1 : -1;
      const a = (sign * r * (v - y)) / len,
        b = (sign * r * (x - u)) / len;
      const g = ctx.createLinearGradient(x - a, y - b, x + a, y + b);
      const sp = surface.profile;
      const dark = (val: number) => rgbaOf(sp.ink, val * sp.shadow);
      const bright = (val: number) => rgbaOf(sp.rim, val * sp.light);
      g.addColorStop(0, bright(0.09));
      g.addColorStop(0.24, bright(sp.hard ? 0.18 : 0.36));
      g.addColorStop(sp.hard ? 0.32 : 0.54, bright(0));
      g.addColorStop(0.68 - 0.42 * sp.edge, dark(0.02));
      g.addColorStop(0.68 + 0.42 * sp.edge, dark(0.43));
      g.addColorStop(1, dark(sp.pixel ? 0.43 : 0.55));
      ctx.save();
      ctx.globalAlpha *= Math.min(1, strength);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    };
    const layerContact = (x: number, y: number, rx: number, ry: number, alpha = 0.5, angle = 0) => {
      if (!featherLayer) {
        surface.contact(x, y, rx, ry, alpha, angle);
        return;
      }
      if (!(rx > 0 && ry > 0 && alpha > 0)) return;
      ctx.save();
      ctx.translate(x, y);
      if (angle) ctx.rotate(angle);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      const a = alpha * surface.profile.shadow;
      g.addColorStop(0, rgbaOf(surface.profile.ink, a));
      g.addColorStop(0.45, rgbaOf(surface.profile.ink, a * 0.55));
      g.addColorStop(0.85, rgbaOf(surface.profile.ink, a * 0.1));
      g.addColorStop(1, rgbaOf(surface.profile.ink, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    const layerWash = (x: number, y: number, rx: number, ry: number, color: string, alpha: number, angle = 0) => {
      if (!featherLayer) {
        surface.wash(x, y, rx, ry, color, alpha, angle);
        return;
      }
      if (!(rx > 0 && ry > 0 && alpha > 0)) return;
      ctx.save();
      ctx.translate(x, y);
      if (angle) ctx.rotate(angle);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, rgbaOf(color, alpha));
      g.addColorStop(0.45, rgbaOf(color, alpha * 0.55));
      g.addColorStop(0.85, rgbaOf(color, alpha * 0.1));
      g.addColorStop(1, rgbaOf(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };

    tubeFill(upper.start.x, upper.start.y, j.x, j.y, (upper.radiusStart + rJ) * 0.5, legStr);
    ctx.beginPath();
    traceLimb(ctx);
    tubeFill(j.x, j.y, lower.end.x, lower.end.y, (rJ + lower.radiusEnd) * 0.5, legStr);
    if (isLeg) {
      // Soft inner-thigh AO contact shadow + quad/calf light wash
      const medPos = uPt(0.32, -latSide, -0.2);
      layerContact(medPos.x, medPos.y, upper.radiusStart * 0.58, uLen * 0.22, 0.18 * (1 - legSideBlend));
      if (!style.render.cel) {
        const quadHi = uPt(0.36, -latSide * 0.25, 0);
        layerWash(quadHi.x, quadHi.y, upper.radiusStart * 0.36, uLen * 0.22, style.render.rimColor, 0.14);
        const shinHi = lPt(0.34, 0, 0);
        layerWash(shinHi.x, shinHi.y, lower.radiusStart * 0.34, lLen * 0.24, style.render.rimColor, 0.12);
      }
    }
  }

  const shadowDir = (unx + lnx) * 0.38 + (uny + lny) * 0.32 >= 0 ? 1 : -1;
  ctx.save();
  ctx.clip();
  if (isSkin && limbOpts?.coatMarking) {
    paintLimbCoatMarkings2D(ctx, limbOpts.coatMarking, {
      ax: upper.start.x,
      ay: upper.start.y,
      bx: j.x,
      by: j.y,
      ex: lower.end.x,
      ey: lower.end.y,
      radius: (upper.radiusStart + rJ + lower.radiusEnd) / 3,
      isLeg,
      side: limbOpts.side ?? 'l',
      yaw: limbOpts.sinYaw ?? 0,
    });
  }
  const avgR = (upper.radiusStart + rJ * 2 + lower.radiusEnd) * 0.25;
  // The form-shadow band starts at the limb root and fades in along the bone, so it melts into
  // the trunk instead of ending in a round cap that reads as a pale patch above it.
  const s0 = uPt(isLeg && limbOpts?.unionInk ? 0.08 : 0.02, shadowDir, -0.34);
  const shadeFadeEnd = uPt(isLeg ? 0.26 : 0.22, 0, 0);
  const fadeStroke = (hex: string, alpha: number): CanvasGradient | string => {
    if (!ctx.createLinearGradient) return rgbaOf(hex, alpha);
    const g = ctx.createLinearGradient(upper.start.x, upper.start.y, shadeFadeEnd.x, shadeFadeEnd.y);
    g.addColorStop(0, rgbaOf(hex, 0));
    g.addColorStop(1, rgbaOf(hex, alpha));
    return g;
  };
  const s1 = uPt(0.5, shadowDir, -0.22);
  const s2 = jOuter(shadowDir);
  const s3 = lPt(0.5, shadowDir, -0.24);
  const s4 = lPt(0.92, shadowDir, -0.34);

  if (isSkin && !style.render.cel && style.render.shading > 0.2) {
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.quadraticCurveTo(s1.x, s1.y, s2.x, s2.y);
    ctx.quadraticCurveTo(s3.x, s3.y, s4.x, s4.y);
    ctx.strokeStyle = fadeStroke(sssCol, 0.18 * style.render.shading);
    ctx.lineWidth = avgR * 1.15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y);
  ctx.quadraticCurveTo(s1.x, s1.y, s2.x, s2.y);
  ctx.quadraticCurveTo(s3.x, s3.y, s4.x, s4.y);
  ctx.strokeStyle = fadeStroke(shadeCol, style.render.cel ? 0.24 : 0.22 * style.render.shading);
  ctx.lineWidth = avgR * (style.render.cel ? 0.84 : 0.72);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (style.render.rimLight > 0.08) {
    const r0 = uPt(isLeg ? 0.28 : 0.2, -shadowDir, -0.04);
    const r1 = uPt(0.5, -shadowDir, 0.04);
    const r2 = lPt(0.12, -shadowDir, 0.02);
    const r3 = lPt(0.5, -shadowDir, 0.04);
    const r4 = lPt(0.86, -shadowDir, -0.04);
    ctx.beginPath();
    ctx.moveTo(r0.x, r0.y);
    ctx.quadraticCurveTo(r1.x, r1.y, r2.x, r2.y);
    ctx.quadraticCurveTo(r3.x, r3.y, r4.x, r4.y);
    ctx.strokeStyle = rgbaOf(style.render.rimColor, style.render.rimLight * 0.44);
    ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.56);
    ctx.stroke();
  }

  // Subtle anatomical crease tick when the joint bends noticeably, or delicate knee contour on straight front leg
  const angleDiff = Math.atan2(ux * ly - uy * lx, ux * lx + uy * ly);
  if (Math.abs(angleDiff) > 0.14) {
    const creaseSide = angleDiff > 0 ? 1 : -1;
    const cIn = { x: j.x + jnx * rJ * 0.52 * creaseSide, y: j.y + jny * rJ * 0.52 * creaseSide };
    const cMid = { x: j.x + jnx * rJ * 0.12 * creaseSide, y: j.y + jny * rJ * 0.12 * creaseSide };
    ctx.beginPath();
    ctx.moveTo(cIn.x, cIn.y);
    ctx.lineTo(cMid.x, cMid.y);
    ctx.strokeStyle = rgbaOf(ink, 0.34);
    ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.42);
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (isSkin && isLeg && legSideBlend < 0.45 && outlineW > 0) {
    const alphaPatella = 0.24 * (1 - legSideBlend * 2);
    if (limbOpts?.isBackView) {
      // Delicate popliteal crease curve behind knee
      ctx.beginPath();
      ctx.moveTo(j.x - rJ * 0.44, j.y + rJ * 0.08);
      ctx.quadraticCurveTo(j.x, j.y - rJ * 0.16, j.x + rJ * 0.44, j.y + rJ * 0.12);
      ctx.strokeStyle = rgbaOf(ink, alphaPatella);
      ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.38);
      ctx.lineCap = 'round';
      ctx.stroke();
    } else {
      // Subtle lower patella curve + tiny medial vastus dimple (no dark kneecap circles)
      ctx.beginPath();
      ctx.moveTo(j.x - rJ * 0.24, j.y + rJ * 0.18);
      ctx.quadraticCurveTo(j.x, j.y + rJ * 0.34, j.x + rJ * 0.24, j.y + rJ * 0.14);
      ctx.strokeStyle = rgbaOf(ink, alphaPatella);
      ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.38);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }
  // Proximal blend into the trunk. With the union outline the back limb sits fully under the
  // torso, and the front limb only needs blending where it overlaps the torso; elsewhere the
  // flat cap would erase the limb's own form shading and read as a pale rounded patch.
  const capClip = limbOpts?.unionInk && !proxFeather ? limbOpts.innerContourOutside : undefined;
  if (isSkin && openStartCap && !proxFeather && ctx.createRadialGradient && (!limbOpts?.unionInk || capClip)) {
    if (capClip) ctx.clip(capClip);
    const proxR = upper.radiusStart * (isLeg ? 1.65 : 1.25);
    const pGrad = ctx.createRadialGradient(upper.start.x, upper.start.y, proxR * 0.1, upper.start.x, upper.start.y, proxR);
    pGrad.addColorStop(0, rgbaOf(baseHex, isLeg ? 0.92 : 0.85));
    pGrad.addColorStop(1, rgbaOf(baseHex, 0));
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(upper.start.x, upper.start.y, proxR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (featherLayer && proxFeather) {
    const { sc, lctx, bx, by, bw, bh } = featherLayer;
    lctx.save();
    lctx.clip(proxFeather);
    traceUpperHalfPlane(lctx, -0.4, isLeg ? 0.055 : 0.1);
    const fStart = uPt(isLeg ? -0.12 : -0.14, 0);
    const fEnd = uPt(isLeg ? 0.055 : 0.1, 0);
    const dGrad = lctx.createLinearGradient(fStart.x, fStart.y, fEnd.x, fEnd.y);
    dGrad.addColorStop(0, 'rgba(0,0,0,1)');
    dGrad.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.globalCompositeOperation = 'destination-out';
    lctx.fillStyle = dGrad;
    lctx.fill();
    lctx.restore();
    lctx.restore();

    ctx = mainCtx;
    mainCtx.save();
    mainCtx.setTransform(1, 0, 0, 1, 0, 0);
    mainCtx.drawImage(sc as CanvasImageSource, bx, by, bw, bh, bx, by, bw, bh);
    mainCtx.restore();
  }

  if (outlineW > 0 && limbOpts?.unionInk) {
    if (limbOpts.medialContourInTorso && isLeg && limbOpts.medialContourInTorso.strength > 0.05) {
      const mStr = clamp(limbOpts.medialContourInTorso.strength, 0, 1);
      const medSide = -latSide;
      const medPts = [0.2, 0.34, 0.5, 0.68, 0.84].map((t) => uPt(t, medSide, legSwell(t, medSide, true)));
      const mp0 = medPts[0]!,
        mp1 = medPts[medPts.length - 1]!;
      ctx.save();
      ctx.clip(limbOpts.medialContourInTorso.torso);
      ctx.beginPath();
      ctx.moveTo(mp0.x, mp0.y);
      traceSmoothPts(ctx, medPts.slice(1));
      const mGrad = ctx.createLinearGradient(mp0.x, mp0.y, medPts[2]!.x, medPts[2]!.y);
      mGrad.addColorStop(0, rgbaOf(ink, 0));
      mGrad.addColorStop(0.55, rgbaOf(ink, 0.42 * mStr));
      mGrad.addColorStop(1, rgbaOf(ink, 0.54 * mStr));
      ctx.strokeStyle = mGrad;
      ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.54);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
      void mp1;
    }
    if (limbOpts.armAxillaCrease && !isLeg && limbOpts.armAxillaCrease.strength > 0.05) {
      const aStr = clamp(limbOpts.armAxillaCrease.strength, 0, 1);
      const trunkX = limbOpts.armAxillaCrease.trunkX;
      const dPos = Math.abs(uPt(0.25, 1).x - trunkX);
      const dNeg = Math.abs(uPt(0.25, -1).x - trunkX);
      const foldSide: 1 | -1 = Math.abs(dPos - dNeg) < 1e-3 ? antSide : dPos < dNeg ? 1 : -1;
      const axPts = [0.06, 0.16, 0.25, 0.34].map((t) => uPt(t, foldSide, 0));
      const ap0 = axPts[0]!,
        apEnd = axPts[axPts.length - 1]!;
      ctx.save();
      ctx.clip(limbOpts.armAxillaCrease.torso);
      ctx.beginPath();
      ctx.moveTo(ap0.x, ap0.y);
      traceSmoothPts(ctx, axPts.slice(1));
      const aGrad = ctx.createLinearGradient(ap0.x, ap0.y, apEnd.x, apEnd.y);
      aGrad.addColorStop(0, rgbaOf(ink, 0));
      aGrad.addColorStop(0.45, rgbaOf(ink, 0.45 * aStr));
      aGrad.addColorStop(1, rgbaOf(ink, 0.62 * aStr));
      ctx.strokeStyle = aGrad;
      ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.52);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
    const innerAlpha = limbOpts.innerContourAlpha ?? 0.78;
    if (limbOpts.innerContourOutside && innerAlpha > 0.02) {
      // Lighter inner contour only where this limb overlaps something other than the torso
      // (e.g. far limb in 3/4 and side views), kept below t >= 0.2 on arms so no circle
      // ever outlines the proximal deltoid cap.
      const outside = new Path2D();
      outside.rect(-1e5, -1e5, 2e5, 2e5);
      outside.addPath(limbOpts.innerContourOutside);
      ctx.save();
      ctx.clip(outside, 'evenodd');
      ctx.beginPath();
      if (isLeg) {
        ctx.moveTo(pStartPos.x, pStartPos.y);
        traceOuterRightSide();
        capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true);
        traceOuterLeftSide();
      } else {
        const pArmPos = uPt(0.2, 1);
        const pArmNeg = uPt(0.2, -1);
        ctx.moveTo(pArmPos.x, pArmPos.y);
        ctx.quadraticCurveTo(uc2Pos.x, uc2Pos.y, pArrivePos.x, pArrivePos.y);
        ctx.quadraticCurveTo(pJointPos.x, pJointPos.y, pLeavePos.x, pLeavePos.y);
        ctx.bezierCurveTo(lc1Pos.x, lc1Pos.y, lc2Pos.x, lc2Pos.y, pEndPos.x, pEndPos.y);
        capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true);
        ctx.bezierCurveTo(lc1Neg.x, lc1Neg.y, lc2Neg.x, lc2Neg.y, pLeaveNeg.x, pLeaveNeg.y);
        ctx.quadraticCurveTo(pJointNeg.x, pJointNeg.y, pArriveNeg.x, pArriveNeg.y);
        ctx.quadraticCurveTo(uc1Neg.x, uc1Neg.y, pArmNeg.x, pArmNeg.y);
      }
      ctx.strokeStyle = rgbaOf(ink, innerAlpha);
      ctx.lineWidth = outlineW * 0.62;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
  } else if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (openStartCap) {
      ctx.beginPath();
      if (!isLeg && limbOpts?.kind === 'arm') {
        if (latSide > 0) {
          capArc(upper.start.x, upper.start.y, upper.radiusStart, uAng, uAng - Math.PI, uAng + Math.PI / 2, true, 0, false);
          traceOuterRightSide();
          capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true);
          ctx.bezierCurveTo(lc1Neg.x, lc1Neg.y, lc2Neg.x, lc2Neg.y, pLeaveNeg.x, pLeaveNeg.y);
          ctx.quadraticCurveTo(pJointNeg.x, pJointNeg.y, pArriveNeg.x, pArriveNeg.y);
          const pAxStopNeg = uPt(0.18, -1);
          ctx.quadraticCurveTo(uc1Neg.x, uc1Neg.y, pAxStopNeg.x, pAxStopNeg.y);
        } else {
          const pAxStopPos = uPt(0.18, 1);
          ctx.moveTo(pAxStopPos.x, pAxStopPos.y);
          ctx.quadraticCurveTo(uc2Pos.x, uc2Pos.y, pArrivePos.x, pArrivePos.y);
          ctx.quadraticCurveTo(pJointPos.x, pJointPos.y, pLeavePos.x, pLeavePos.y);
          ctx.bezierCurveTo(lc1Pos.x, lc1Pos.y, lc2Pos.x, lc2Pos.y, pEndPos.x, pEndPos.y);
          capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true);
          traceOuterLeftSide();
          capArc(upper.start.x, upper.start.y, upper.radiusStart, uAng, uAng - Math.PI / 2, uAng - Math.PI, true, 0, false);
        }
      } else {
        ctx.moveTo(pStartPos.x, pStartPos.y);
        traceOuterRightSide();
        capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true);
        traceOuterLeftSide();
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(pStartPos.x, pStartPos.y);
      traceOuterRightSide();
      capArc(lower.end.x, lower.end.y, lower.radiusEnd, lAng, lAng + Math.PI / 2, lAng - Math.PI / 2, true, 1, true);
      traceOuterLeftSide();
      capArc(upper.start.x, upper.start.y, upper.radiusStart, uAng, uAng - Math.PI / 2, uAng + Math.PI / 2, true, 0, false);
      ctx.closePath();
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
  surface?: SurfaceLight,
): void {
  const ang = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
  const s = radius * 1.65;
  const ink = deriveSkinInk(palette.skinShade, style);
  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, scalePx, 0.78) * (surface?.profile.line ?? 1);

  ctx.save();
  ctx.translate(wrist.x, wrist.y);
  ctx.rotate(ang);
  ctx.scale(1.32, sideSign);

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
    ctx.beginPath();
    ctx.moveTo(-0.12 * s, -0.64 * s);
    ctx.bezierCurveTo(0.85 * s, -0.82 * s, 1.95 * s, -0.68 * s, 2.45 * s, -0.22 * s);
    ctx.bezierCurveTo(2.62 * s, 0.08 * s, 2.25 * s, 0.52 * s, 1.56 * s, 0.58 * s);
    ctx.lineTo(1.0 * s, 0.62 * s);
    ctx.bezierCurveTo(1.18 * s, 1.05 * s, 0.78 * s, 1.32 * s, 0.36 * s, 0.98 * s);
    ctx.bezierCurveTo(0.14 * s, 0.8 * s, -0.12 * s, 0.68 * s, -0.12 * s, 0.64 * s);
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(1.42 * s, -0.34 * s);
  ctx.lineTo(2.14 * s, -0.18 * s);
  ctx.moveTo(1.38 * s, 0.08 * s);
  ctx.lineTo(2.08 * s, 0.14 * s);
  ctx.strokeStyle = rgbaOf(ink, 0.38);
  ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.45);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw sleek, perspective-aware anime foot or footwear (frontal foreshortening, sculpted heel in back, graceful arch in profile).
 */
export function drawAnimeFoot(
  ctx: CanvasRenderingContext2D,
  ankle: Rig2DPoint,
  facingSign: number,
  radius: number,
  palette: RigPalette,
  style: ArtStylePreset,
  scalePx: number,
  surface?: SurfaceLight,
  frame?: Rig2DActorFrame,
  side?: 'l' | 'r',
): void {
  // Paws, hooves and talons go unshod as in 3D (species-surface-2d); the bare foot takes the coat colour.
  const barefoot =
    palette.dressState === 'uncensored' || palette.dressState === 'basewear' || palette.shoeStyle === 'barefoot' || footKindFor(palette) !== 'shoe';
  const fillCol = barefoot ? gradeHex(palette.skin, style.render) : gradeHex(palette.shoes, style.render);
  const shadeCol = barefoot ? deriveShadowColor(palette.skin, style, 0.24) : deriveShadowColor(palette.shoes, style, 0.32);
  const ink = barefoot ? deriveSkinInk(palette.skinShade, style) : deriveShadowColor(palette.shoes, style, 0.58);
  const outlineW = animeOutlineWidth(style, scalePx, 0.78) * (surface?.profile.line ?? 1);
  const zScale = surface?.profile.zoomScale ?? 1;
  const s = radius * 1.68;

  const sinYaw = frame ? Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1) : facingSign;
  const absSin = Math.abs(sinYaw);
  const sideBlend = frame ? clamp((absSin - 0.22) / 0.56, 0, 1) : 1;
  const smoothBlend = sideBlend * sideBlend * (3 - 2 * sideBlend);
  const isBack = !!frame?.isBackView;
  const dir = sinYaw >= -0.05 ? 1 : -1;
  const outSign = (side === 'r' ? -1 : 1) * (isBack ? -1 : 1) * (frame?.flipX ? -1 : 1);

  ctx.save();
  ctx.translate(ankle.x, ankle.y);
  if (frame && side) {
    const trunkAngle = Math.atan2(frame.joints.neck.x - frame.joints.hips.x, frame.joints.hips.y - frame.joints.neck.y);
    const knee = frame.joints[side === 'l' ? 'lKnee' : 'rKnee'];
    const fa = footAngleForShin(knee, ankle, trunkAngle);
    if (fa !== 0) ctx.rotate(fa);
  }

  if (smoothBlend < 0.36) {
    // Front or Back foreshortened view (clean oval forefoot or sculpted heel, zero sideways profile!)
    const turn = outSign * (0.14 + smoothBlend * 0.4) * (isBack ? -0.45 : 1);
    const stretchX = 1 + smoothBlend * 0.22;
    ctx.scale(stretchX, 1);
    if (isBack) {
      // Back view: slender tapered Achilles heel + plantar pad
      ctx.beginPath();
      ctx.moveTo(-0.56 * s, -0.35 * s);
      ctx.quadraticCurveTo(-0.62 * s, 0.35 * s, -0.52 * s, 0.88 * s);
      ctx.quadraticCurveTo(0, 1.02 * s, 0.52 * s, 0.88 * s);
      ctx.quadraticCurveTo(0.62 * s, 0.35 * s, 0.56 * s, -0.35 * s);
      ctx.closePath();
    } else {
      // Front / subtle 3-4: natural gentle downward-foreshortened instep & toe box
      const xOff = turn * 0.65 * s;
      ctx.beginPath();
      ctx.moveTo(-0.52 * s, -0.32 * s);
      ctx.quadraticCurveTo(-0.68 * s + xOff * 0.3, 0.42 * s, -0.62 * s + xOff, 0.9 * s);
      ctx.quadraticCurveTo(xOff, 1.12 * s, 0.64 * s + xOff, 0.9 * s);
      ctx.quadraticCurveTo(0.7 * s + xOff * 0.3, 0.42 * s, 0.52 * s, -0.32 * s);
      ctx.closePath();
    }
    ctx.fillStyle = fillCol;
    ctx.fill();
    surface?.wash(0, 0.42 * s, 0.45 * s, 0.38 * s, style.render.rimColor, 0.12);
    if (barefoot) {
      ctx.beginPath();
      ctx.ellipse(0, 0.85 * s, 0.48 * s, 0.16 * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgbaOf(shadeCol, 0.24);
      ctx.fill();
    }
    if (outlineW > 0) {
      ctx.beginPath();
      if (isBack) {
        ctx.moveTo(-0.56 * s, -0.32 * s);
        ctx.quadraticCurveTo(-0.62 * s, 0.35 * s, -0.52 * s, 0.88 * s);
        ctx.quadraticCurveTo(0, 1.02 * s, 0.52 * s, 0.88 * s);
        ctx.quadraticCurveTo(0.62 * s, 0.35 * s, 0.56 * s, -0.32 * s);
      } else {
        const xOff = turn * 0.65 * s;
        ctx.moveTo(-0.52 * s, -0.3 * s);
        ctx.quadraticCurveTo(-0.68 * s + xOff * 0.3, 0.42 * s, -0.62 * s + xOff, 0.9 * s);
        ctx.quadraticCurveTo(xOff, 1.12 * s, 0.64 * s + xOff, 0.9 * s);
        ctx.quadraticCurveTo(0.7 * s + xOff * 0.3, 0.42 * s, 0.52 * s, -0.3 * s);
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = outlineW;
      ctx.lineCap = 'round';
      ctx.stroke();

      if (!barefoot && !isBack) {
        const xOff = turn * 0.65 * s;
        ctx.beginPath();
        ctx.moveTo(-0.52 * s + xOff * 0.7, 0.72 * s);
        ctx.quadraticCurveTo(xOff, 0.84 * s, 0.52 * s + xOff * 0.7, 0.72 * s);
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = Math.max(0.55 * zScale, s * 0.14);
        ctx.stroke();
      } else if (barefoot && !isBack) {
        const xOff = turn * 0.65 * s;
        ctx.strokeStyle = rgbaOf(ink, 0.34);
        ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.44);
        for (const tx of [-0.3, -0.08, 0.14, 0.34]) {
          ctx.beginPath();
          ctx.moveTo(xOff + tx * s, 0.74 * s);
          ctx.lineTo(xOff + tx * 1.04 * s, 0.95 * s);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    return;
  }

  // Smooth oblique -> true side profile foot pointing along `dir` with open ankle join
  const toeReach = lerp(0.85, 1.88, smoothBlend);
  ctx.scale(dir * lerp(0.9, 1.2, smoothBlend), 1);

  ctx.beginPath();
  ctx.moveTo(-0.62 * s, -0.36 * s);
  ctx.lineTo(0.46 * s, -0.32 * s);
  ctx.quadraticCurveTo(0.68 * s, 0.3 * s, toeReach * s, 0.54 * s);
  ctx.quadraticCurveTo((toeReach + 0.3) * s, 0.84 * s, (toeReach - 0.18) * s, 0.96 * s);
  ctx.lineTo(-0.66 * s, 0.96 * s);
  ctx.quadraticCurveTo(-0.84 * s, 0.45 * s, -0.62 * s, -0.36 * s);
  ctx.closePath();

  ctx.fillStyle = fillCol;
  ctx.fill();
  if (outlineW > 0) {
    ctx.beginPath();
    ctx.moveTo(0.46 * s, -0.32 * s);
    ctx.quadraticCurveTo(0.68 * s, 0.3 * s, toeReach * s, 0.54 * s);
    ctx.quadraticCurveTo((toeReach + 0.3) * s, 0.84 * s, (toeReach - 0.18) * s, 0.96 * s);
    ctx.lineTo(-0.66 * s, 0.96 * s);
    ctx.quadraticCurveTo(-0.84 * s, 0.45 * s, -0.62 * s, -0.36 * s);
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  if (!barefoot) {
    ctx.beginPath();
    for (const x of [0.46, 0.7, 0.95]) {
      ctx.moveTo(x * s, (x * 0.46 - 0.22) * s);
      ctx.lineTo((x - 0.2) * s, (x * 0.46 - 0.04) * s);
    }
    ctx.strokeStyle = rgbaOf(ink, 0.72);
    ctx.lineWidth = Math.max(0.32 * zScale, s * 0.08);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.7 * s, 0.88 * s);
    ctx.lineTo((toeReach - 0.12) * s, 0.88 * s);
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = Math.max(0.6 * zScale, s * 0.18);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw unified continuous anime Neck -> Trapezius -> Shoulders -> Ribcage -> Waist -> Pelvis silhouette,
 * with clean anatomical landmarks and live vitals cues.
 */
/** Continue the current path through pts[1..] as a Catmull-Rom spline (pts[0] is the current point). */
function catmullRomTo(t: CanvasPath, pts: [number, number][]) {
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!,
      p1 = pts[i]!,
      p2 = pts[i + 1]!,
      p3 = pts[Math.min(n - 1, i + 2)]!;
    t.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
}

export function drawAnimeTorsoAndPelvis(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  skinFill: string | CanvasPattern,
  style: ArtStylePreset,
  surface?: SurfaceLight,
  opts?: {
    pass?: 'ink' | 'paint';
    unionInk?: boolean;
    bareArmUnion?: boolean;
    sheet?: TorsoSheet | null;
    pelvisShell?: PelvisShell | null;
    skipPelvisWrap?: boolean;
  },
): Path2D | undefined {
  const { joints, shoulderWidthPx, waistWidthPx, hipWidthPx, vitals: v } = frame;
  const unit = frame.scalePx / 168;
  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, frame.scalePx) * (surface?.profile.line ?? 1);
  const skinBase = gradeHex(palette.skin, style.render);
  const skinShade = deriveShadowColor(palette.skin, style, 0.28);
  const skinInk = deriveSkinInk(palette.skinShade, style);
  const sssCol = deriveSubsurfaceColor(skinBase);

  const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const isSide = frame.isSideView;
  const isBack = frame.isBackView;
  const dir = sinYaw >= -0.05 ? 1 : -1;
  const sideSmooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const sideBlend = sideSmooth(0.28, 0.86, Math.abs(sinYaw));

  const softnessExpand = 1 + v.softness * 0.14;
  const pitchRad = frame.viewPitchRad ?? 0;
  const camPitchRad = drawnPitchRad(pitchRad);
  const cosCamP = Math.cos(camPitchRad);
  const pitchAmt = clamp(Math.abs(Math.sin(camPitchRad)), 0, 1);
  const perspAt = (z: number) => lerp(1, clamp(3.8 / Math.max(1.4, 3.8 - z), 0.78, 1.2), pitchAmt);
  const underPitch = clamp(-Math.sin(pitchRad) / 0.86, 0, 1);
  const overPitch = clamp(Math.sin(pitchRad) / 0.65, 0, 1);
  // Proportional neck anchored cleanly under jaw (never inverts below neckBaseY under pitch)
  const neckHalf = frame.neckGirth ? 4.14 * unit * frame.neckGirth : clamp(frame.headRadiusPx * 0.36, 3.2 * unit, 6.2 * unit);
  const neckBaseY = joints.neck.y;
  const neckTopY = Math.min(neckBaseY - 1.5 * unit, joints.head.y + frame.headRadiusPx * lerp(0.56, 0.22, underPitch) * lerp(1.0, 0.65, overPitch));
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const chestY = joints.chest.y;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;

  const cxHHead = joints.head.x;
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;
  const armR = frame.bones.lUpperArm?.radiusStart ?? 3.6 * unit;
  const shoulderJointHalf = Math.max(Math.abs(joints.lShoulder.x - cxN), Math.abs(joints.rShoulder.x - cxN));
  const shHalf = Math.max(shoulderWidthPx * 0.44, shoulderJointHalf * (1 - sideBlend * 0.42)) * (1 + v.deltScale * 0.04);
  const wHalf = waistWidthPx * 0.41 * softnessExpand;
  const axillaHalf = Math.max(wHalf * 1.06, shoulderJointHalf - armR * 0.68);
  const hipHalf = hipWidthPx * 0.54 * (1 + v.softness * 0.1 + v.gluteScale * 0.06);
  const lThighR = frame.bones.lThigh?.radiusStart ?? 0;
  const rThighR = frame.bones.rThigh?.radiusStart ?? 0;
  const maxThighR = Math.max(lThighR, rThighR);
  const thighOuterHalf = Math.max(Math.abs(joints.lHip.x - cxH) + lThighR * 0.98, Math.abs(joints.rHip.x - cxH) + rThighR * 0.98);
  const frontalHipHalf = clamp(Math.max(hipHalf, thighOuterHalf), hipHalf, hipHalf * 1.28);
  const hipAttachY = lThighR > 0 ? Math.max(hipY + 0.8 * unit * cosCamP, (joints.lHip.y + joints.rHip.y) * 0.5 + 1.0 * unit * cosCamP) : hipY;
  let crotchY = Number.isFinite(frame.pelvisCrotchY)
    ? frame.pelvisCrotchY - lerp(0.9, 1.15, underPitch) * unit
    : hipY + Math.max(hipHalf * lerp(0.62, 0.72, underPitch) * lerp(1.0, 0.88, overPitch), 8.8 * unit) * lerp(1.0, 1.05, sideBlend);
  // With the measured midline, the crotch is where the body's own midline reaches lowest on screen
  // at this view: it rises toward the vulva seen from the front and shows the perineum from below,
  // and swings with the pelvis as the body turns.
  let crotchX = cxH;
  const mid = frame.pelvisMidline;
  let bestMid: Rig2DPoint | null = null;
  if (mid) {
    for (let s = mid.sLow - 0.1; s <= mid.length; s += 0.005) {
      const q = mid.at(s);
      const p = frame.projectPelvis(0, q.y, q.z);
      if (!bestMid || p.y > bestMid.y) bestMid = p;
    }
    if (bestMid) {
      crotchY = bestMid.y - lerp(0.9, 1.15, underPitch) * unit;
      crotchX = bestMid.x;
    }
  }

  // Smoothly interpolate each frontal/back control point into its side-profile counterpart across 16°-59° -> 90°
  const lp = (ax: number, ay: number, bx: number, by: number): [number, number] => [lerp(ax, bx, sideBlend), lerp(ay, by, sideBlend)];
  const backX = cxW - dir * shHalf * 0.68;
  const frontX = cxW + dir * shHalf * 0.72;
  const bellyCurve = dir * (1.2 + v.softness * 3.8) * unit;
  const gluteCurve = -dir * (4.8 + v.gluteScale * 4.4 + v.softness * 2.4) * unit;
  const lumbarIn = dir * 2.9 * unit;
  const posSideExtent = Math.max((joints.lHip.x - cxH) * dir + lThighR * 0.98, (joints.rHip.x - cxH) * dir + rThighR * 0.98, 0);
  const negSideExtent = Math.max((cxH - joints.lHip.x) * dir + lThighR * 0.98, (cxH - joints.rHip.x) * dir + rThighR * 0.98, 0);
  const sideFrontHipOff = Math.max(hipHalf * 0.62, maxThighR * 1.0);
  const sideBackHipOff = Math.max(Math.abs(gluteCurve) * 1.18, maxThighR * 1.08);
  let hipROff = Math.min(frontalHipHalf * 1.14, Math.max(lerp(frontalHipHalf, sideFrontHipOff, sideBlend), posSideExtent));
  let hipLOff = Math.min(frontalHipHalf * 1.16, Math.max(lerp(frontalHipHalf, sideBackHipOff, sideBlend), negSideExtent));

  // Model sheet: the trunk's real edges at this yaw, from the 3D body. "R" is the dir side.
  const sheet = opts?.sheet;
  const hp = joints.hips,
    nk = joints.neck;
  const axX = nk.x - hp.x,
    axY = nk.y - hp.y;
  const axL2 = Math.max(1e-6, axX * axX + axY * axY),
    axL = Math.sqrt(axL2);
  const tOfY = (x: number, y: number) => ((x - hp.x) * axX + (y - hp.y) * axY) / axL2;
  const sheetPt = (t: number, side: 'R' | 'L'): [number, number] => {
    const [l, r] = torsoEdgesAt(sheet!, t, frame.viewYawRad, frame.flipX);
    const p = perspAt(lerp(hp.z, nk.z, t));
    const off = ((side === 'R') === dir > 0 ? r : l) * frame.pxPerMetre * p;
    return [hp.x + axX * t + (-axY / axL) * off, hp.y + axY * t + (axX / axL) * off];
  };
  if (sheet) {
    const tHip = tOfY(cxH, hipAttachY);
    hipROff = Math.max(1.5 * unit, (sheetPt(tHip, 'R')[0] - cxH) * dir);
    hipLOff = Math.max(1.5 * unit, (cxH - sheetPt(tHip, 'L')[0]) * dir);
  }

  const rSideIsL = (joints.lShoulder.x - cxN) * dir >= (joints.rShoulder.x - cxN) * dir;
  const rShPt = rSideIsL ? joints.lShoulder : joints.rShoulder;
  const lShPt = rSideIsL ? joints.rShoulder : joints.lShoulder;
  const rArmR = (rSideIsL ? frame.bones.lUpperArm?.radiusStart : frame.bones.rUpperArm?.radiusStart) ?? armR;
  const lArmR = (rSideIsL ? frame.bones.rUpperArm?.radiusStart : frame.bones.lUpperArm?.radiusStart) ?? armR;
  const rHipPt = rSideIsL ? joints.lHip : joints.rHip;
  const lHipPt = rSideIsL ? joints.rHip : joints.lHip;

  const sidePitchBlend = sideBlend * pitchAmt;
  const shTopSideR = cxN + dir * Math.max(shoulderJointHalf * 0.55, shHalf * 0.52);
  const shTopSideL = cxN - dir * Math.max(shoulderJointHalf * 0.55, shHalf * 0.52);
  const pNeckTopR = lp(cxHHead + dir * neckHalf, neckTopY, cxHHead + dir * neckHalf * 0.88, neckTopY);
  const pShRC1 = lp(cxN + dir * neckHalf * 1.02, lerp(neckTopY, neckBaseY, 0.72), cxN + dir * neckHalf * 0.92, lerp(neckTopY, neckBaseY, 0.84));
  // In profile both shoulder joints sit on the neck line; push each shoulder top outward toward the
  // profile slope (never inward, so 3/4 shoulders still cover the arm roots) so the neck can't pinch.
  const outward = (x: number, toward: number, side: number) => (side * (toward - x) > 0 ? lerp(x, toward, sideBlend) : x);
  const pShRTop: [number, number] = [
    lerp(outward(rShPt.x, shTopSideR, dir), shTopSideR, sidePitchBlend),
    // The skeleton already welds this shoulder onto the trunk line at steep pitch; only the cap flattens.
    rShPt.y - rArmR * lerp(0.92, 0.48 * cosCamP, sidePitchBlend),
  ];
  const pShRC2: [number, number] = [lerp(cxN, pShRTop[0], 0.52), neckBaseY + (0.1 + 0.25 * sideBlend) * unit * cosCamP];
  const pShR = lp(
    rShPt.x,
    rShPt.y + rArmR * 0.14 * cosCamP,
    cxN + dir * Math.max(shoulderJointHalf * 0.92, shHalf * 0.58),
    shY + 0.6 * unit * cosCamP,
  );
  const maxAxillaY = lerp(shY, waistY, 0.55);
  const rAxYFront = Math.min(maxAxillaY, lerp(shY, rShPt.y, pitchAmt * (1 - sideBlend)) + 5.2 * unit * cosCamP);
  const rAxYSide = Math.min(maxAxillaY, shY + 4.4 * unit * cosCamP);
  let pAxillaR = lp(cxN + dir * axillaHalf, rAxYFront, frontX + dir * 0.8 * unit, rAxYSide);

  // Two-stage anatomical torso contour: Ribcage -> Cinched Waist -> Iliac Crest -> Hip
  const pRibRC = lp(cxW + dir * shHalf * 0.82, lerp(shY, waistY, 0.5), frontX + dir * 2.2 * unit, chestY + 2.0 * unit * cosCamP);
  let pWaistR = lp(cxW + dir * wHalf, waistY, frontX - dir * 0.6 * unit, waistY);
  const pHipRC = lp(cxH + dir * lerp(wHalf, hipROff, 0.65), lerp(waistY, hipAttachY, 0.48), frontX + bellyCurve, lerp(waistY, hipAttachY, 0.55));
  let pHipR: [number, number] = [cxH + dir * hipROff, hipAttachY];

  const pCrotchC1 = lp(
    cxH + dir * hipROff * lerp(0.54, 0.64, underPitch),
    lerp(hipAttachY, crotchY, 0.45),
    cxH + dir * hipROff * 0.74,
    lerp(hipAttachY, crotchY, 0.58),
  );
  const pCrotchC2 = lp(
    crotchX + dir * hipROff * lerp(0.28, 0.42, underPitch),
    crotchY + lerp(0.05, 0.35, underPitch) * unit,
    cxH + dir * hipROff * 0.36,
    crotchY,
  );
  const pCrotch = lp(crotchX, crotchY + lerp(0.9, 1.15, underPitch) * unit, cxH, crotchY + 1.2 * unit);
  const pHipLC1 = lp(
    crotchX - dir * hipLOff * lerp(0.28, 0.42, underPitch),
    crotchY + lerp(0.05, 0.35, underPitch) * unit,
    cxH - dir * hipLOff * 0.62,
    crotchY,
  );
  const pHipLC2 = lp(
    cxH - dir * hipLOff * lerp(0.54, 0.64, underPitch),
    lerp(hipAttachY, crotchY, 0.45),
    cxH - dir * hipLOff * 1.04,
    lerp(hipAttachY, crotchY, 0.66),
  );
  let pHipL: [number, number] = [cxH - dir * hipLOff, hipAttachY];

  const pHipLC = lp(
    cxH - dir * lerp(wHalf, hipLOff, 0.65),
    lerp(waistY, hipAttachY, 0.48),
    cxH - dir * hipLOff * 0.85,
    lerp(waistY, hipAttachY, 0.58),
  );
  let pWaistL = lp(cxW - dir * wHalf, waistY, backX + lumbarIn, waistY - 0.5 * unit * cosCamP);
  const pRibLC = lp(cxW - dir * shHalf * 0.82, lerp(shY, waistY, 0.5), backX - dir * 2.0 * unit, chestY + 1.0 * unit * cosCamP);
  const lAxYFront = Math.min(maxAxillaY, lerp(shY, lShPt.y, pitchAmt * (1 - sideBlend)) + 5.2 * unit * cosCamP);
  const lAxYSide = Math.min(maxAxillaY, shY + 4.0 * unit * cosCamP);
  let pAxillaL = lp(cxN - dir * axillaHalf, lAxYFront, backX - dir * 0.6 * unit, lAxYSide);
  const pShL = lp(
    lShPt.x,
    lShPt.y + lArmR * 0.14 * cosCamP,
    cxN - dir * Math.max(shoulderJointHalf * 0.92, shHalf * 0.56),
    shY + 0.4 * unit * cosCamP,
  );
  const pShLTop: [number, number] = [
    lerp(outward(lShPt.x, shTopSideL, -dir), shTopSideL, sidePitchBlend),
    // The skeleton already welds this shoulder onto the trunk line at steep pitch; only the cap flattens.
    lShPt.y - lArmR * lerp(0.92, 0.48 * cosCamP, sidePitchBlend),
  ];
  const pNeckLC1: [number, number] = [lerp(cxN, pShLTop[0], 0.52), neckBaseY + (0.1 + 0.25 * sideBlend) * unit * cosCamP];
  const pNeckLC2 = lp(cxN - dir * neckHalf * 1.02, lerp(neckTopY, neckBaseY, 0.74), cxN - dir * neckHalf * 1.02, neckBaseY);
  const pNeckTopL = lp(cxHHead - dir * neckHalf, neckTopY, cxHHead - dir * neckHalf * 0.88, neckTopY);

  // With a sheet, each flank (armpit → hip) is a smooth curve through the baked edges.
  let flankR: [number, number][] | null = null;
  let flankL: [number, number][] | null = null;
  if (sheet) {
    const tWaist = tOfY(cxW, waistY);
    const tAxMin = Math.min(0.96, tWaist + 0.12);
    const tAxR = clamp(tOfY(pAxillaR[0], pAxillaR[1]), tAxMin, 0.96);
    const tAxL = clamp(lerp(tAxR, tOfY(pAxillaL[0], pAxillaL[1]), pitchAmt), tAxMin, 0.96);
    const tHipMax = Math.max(-0.25, tWaist - 0.12);
    const rHipY = lerp(hipAttachY, rHipPt.y + 0.8 * unit * cosCamP, pitchAmt * (1 - sideBlend));
    const lHipY = lerp(hipAttachY, lHipPt.y + 0.8 * unit * cosCamP, pitchAmt * (1 - sideBlend));
    const tHipR = clamp(tOfY(cxH, rHipY), -0.25, tHipMax);
    const tHipL = clamp(lerp(tHipR, tOfY(cxH, lHipY), pitchAmt), -0.25, tHipMax);
    const N = 9;
    flankR = Array.from({ length: N }, (_, i) => sheetPt(lerp(tAxR, tHipR, i / (N - 1)), 'R'));
    flankL = Array.from({ length: N }, (_, i) => sheetPt(lerp(tHipL, tAxL, i / (N - 1)), 'L'));
    pAxillaR = flankR[0]!;
    pHipR = flankR[N - 1]!;
    pHipL = flankL[0]!;
    pAxillaL = flankL[N - 1]!;
    pWaistR = sheetPt(tWaist, 'R');
    pWaistL = sheetPt(tWaist, 'L');
  }
  const traceFlankR = (t: CanvasPath) => {
    if (flankR) return catmullRomTo(t, flankR);
    t.quadraticCurveTo(pRibRC[0], pRibRC[1], pWaistR[0], pWaistR[1]);
    t.quadraticCurveTo(pHipRC[0], pHipRC[1], pHipR[0], pHipR[1]);
  };
  const traceFlankL = (t: CanvasPath) => {
    if (flankL) return catmullRomTo(t, flankL);
    t.quadraticCurveTo(pHipLC[0], pHipLC[1], pWaistL[0], pWaistL[1]);
    t.quadraticCurveTo(pRibLC[0], pRibLC[1], pAxillaL[0], pAxillaL[1]);
  };

  // Real 3D lower pelvis / buttock silhouette from PelvisShell trunk vertices.
  let lowerPts: [number, number][] | null = null;
  const pelvisShell = opts?.pelvisShell;
  const pelvisBasis = typeof frame.projectPelvis === 'function' ? projectPelvisBasis(frame) : null;
  if (pelvisShell && pelvisBasis) {
    const x0 = pHipR[0],
      x1 = pHipL[0],
      dx = x1 - x0;
    const M = 11;
    const stepX = Math.abs(dx) / (M - 1);
    if (stepX > 0.5) {
      const B = pelvisBasis;
      const { pos, norm, isTrunk } = pelvisShell;
      const binY = new Float64Array(M).fill(-Infinity);
      binY[0] = pHipR[1];
      binY[M - 1] = pHipL[1];
      const isRearOrUnder = -Math.cos(frame.viewYawRad) > 0.15 || underPitch > 0.2;
      let kMid = -1;
      if (bestMid) {
        const uMid = clamp((bestMid.x - x0) / dx, 0, 1);
        kMid = Math.min(M - 2, Math.max(1, Math.round(uMid * (M - 1))));
      }
      const nv = isTrunk.length;
      const pitchT = clamp(underPitch / 0.35, 0, 1);
      const vzMin = lerp(-1.1, -0.22, pitchT * pitchT * (3 - 2 * pitchT));
      for (let i = 0; i < nv; i++) {
        if (!isTrunk[i]) continue;
        const lx = pos[3 * i]!,
          ly = pos[3 * i + 1]!,
          lz = pos[3 * i + 2]!;
        if (ly > 0.025) continue;
        const vz = norm[3 * i]! * B.nr[2] + norm[3 * i + 1]! * B.nu[2] + norm[3 * i + 2]! * B.nf[2];
        if (vz < vzMin) continue;
        const px = B.ox + lx * B.rx + ly * B.ux + lz * B.fx;
        const py = B.oy + lx * B.ry + ly * B.uy + lz * B.fy;
        for (let k = 1; k < M - 1; k++) {
          if (isRearOrUnder && k === kMid && Math.abs(lx) > 0.022) continue;
          const xk = x0 + (dx * k) / (M - 1);
          if (Math.abs(px - xk) <= 0.78 * stepX && py > binY[k]!) binY[k] = py;
        }
      }
      for (let k = 1; k < M - 1; k++) {
        if (Number.isFinite(binY[k]!)) binY[k]! += 0.45 * unit;
      }
      if (bestMid && kMid >= 1 && kMid <= M - 2) {
        binY[kMid] = Math.max(binY[kMid]!, bestMid.y + 0.45 * unit);
      }
      for (let k = 1; k < M - 1; k++) {
        if (Number.isFinite(binY[k]!)) continue;
        let lo = k - 1;
        while (lo > 0 && !Number.isFinite(binY[lo]!)) lo--;
        let hi = k + 1;
        while (hi < M - 1 && !Number.isFinite(binY[hi]!)) hi++;
        binY[k] = lerp(binY[lo]!, binY[hi]!, (k - lo) / (hi - lo));
      }
      for (let k = 1; k < M - 1; k++) {
        binY[k] = Math.max(binY[k]!, lerp(pHipR[1], pHipL[1], k / (M - 1)));
      }
      let smoothY = binY.slice();
      for (let pass = 0; pass < 3; pass++) {
        const nextY = smoothY.slice();
        for (let k = 1; k < M - 1; k++) {
          nextY[k] = (smoothY[k - 1]! + 3 * smoothY[k]! + smoothY[k + 1]!) * 0.2;
        }
        smoothY = nextY;
      }
      if (bestMid && kMid >= 1 && kMid <= M - 2) {
        if (isRearOrUnder && kMid >= 2 && kMid <= M - 3) {
          const flankAvg = (smoothY[kMid - 1]! + smoothY[kMid + 1]!) * 0.5;
          if (flankAvg > smoothY[kMid]!) {
            smoothY[kMid] = Math.min(smoothY[kMid]!, flankAvg - 0.15 * unit);
          }
        }
        smoothY[kMid] = Math.max(smoothY[kMid]!, bestMid.y + 0.35 * unit);
      }
      lowerPts = Array.from({ length: M }, (_, k) => [x0 + (dx * k) / (M - 1), k === 0 ? pHipR[1] : k === M - 1 ? pHipL[1] : smoothY[k]!]);
      let maxLowerY = pHipR[1];
      for (const pt of lowerPts) if (pt[1] > maxLowerY) maxLowerY = pt[1];
      crotchY = maxLowerY - lerp(0.9, 1.15, underPitch) * unit;
    }
  }

  const traceUnifiedBody = (t: CanvasPath = ctx) => {
    if (t === ctx) ctx.beginPath();
    t.moveTo(pNeckTopL[0], pNeckTopL[1]);
    t.lineTo(pNeckTopR[0], pNeckTopR[1]);
    t.bezierCurveTo(pShRC1[0], pShRC1[1], pShRC2[0], pShRC2[1], pShRTop[0], pShRTop[1]);
    t.quadraticCurveTo(pShR[0], pShR[1], pAxillaR[0], pAxillaR[1]);
    traceFlankR(t);
    if (lowerPts) {
      catmullRomTo(t, lowerPts);
    } else {
      t.bezierCurveTo(pCrotchC1[0], pCrotchC1[1], pCrotchC2[0], pCrotchC2[1], pCrotch[0], pCrotch[1]);
      t.bezierCurveTo(pHipLC1[0], pHipLC1[1], pHipLC2[0], pHipLC2[1], pHipL[0], pHipL[1]);
    }
    traceFlankL(t);
    t.quadraticCurveTo(pShL[0], pShL[1], pShLTop[0], pShLTop[1]);
    t.bezierCurveTo(pNeckLC1[0], pNeckLC1[1], pNeckLC2[0], pNeckLC2[1], pNeckTopL[0], pNeckTopL[1]);
    t.closePath();
  };

  if (opts?.pass === 'ink') {
    // Union outline pre-pass (see drawAnimeJointedLimb): stroke under all skin fills.
    const silhouette = typeof Path2D !== 'undefined' ? new Path2D() : undefined;
    if (silhouette) traceUnifiedBody(silhouette);
    if (outlineW > 0) {
      traceUnifiedBody();
      ctx.save();
      ctx.strokeStyle = skinInk;
      ctx.lineWidth = outlineW * 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    return silhouette;
  }

  traceUnifiedBody();
  ctx.fillStyle = skinFill;
  ctx.fill();

  traceUnifiedBody();
  surface?.volume(cxW, lerp(shY, crotchY, 0.44), lerp(shHalf, hipHalf, 0.54), (crotchY - shY) * 0.78, style.render.cel ? 0.16 : 0.48, dir);
  traceUnifiedBody();
  surface?.tube(joints.chest.x, shY, cxH, lerp(waistY, hipY, 0.72), hipHalf, style.render.cel ? 0.12 : 0.45);
  // Interior shading, chin cast shadow on neck, collarbones, rib/waist contour, glutes, and vitals flush
  ctx.save();
  traceUnifiedBody();
  ctx.clip();

  const torsoCoatMarking = resolveCoatMarkings2D(palette, style);
  if (torsoCoatMarking) {
    paintTorsoCoatMarkings2D(ctx, torsoCoatMarking, {
      cx: cxW,
      shY,
      waistY,
      hipY,
      crotchY,
      shHalf,
      hipHalf,
      yaw: Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1),
      isBackView: isBack,
    });
  }

  if (style.render.cel) {
    // Curved anatomical form shadow replacing straight vertical rect cut
    const shEdgeSign = isSide ? -dir : 1;
    const edgePt = (pt: [number, number], inset: number): [number, number] => [
      lerp(cxW, pt[0], inset) + (isSide ? -dir * frontalHipHalf * 0.12 : 0),
      pt[1],
    ];
    const outerSide = (isSide && dir > 0) || !isSide;
    // Terminator runs parallel to the silhouette (a band ~quarter of the half-width deep), so the
    // form shadow follows ribcage, waist and hip instead of reading as a ruler-straight stripe.
    const sNeck = edgePt(outerSide ? pNeckTopR : pNeckTopL, 0.66);
    const sSh = edgePt(outerSide ? pAxillaR : pAxillaL, 0.74);
    const sWaist = edgePt(outerSide ? pWaistR : pWaistL, 0.7);
    const sHip = edgePt(outerSide ? pHipR : pHipL, 0.72);
    ctx.beginPath();
    ctx.moveTo(sNeck[0], neckTopY - 4);
    ctx.lineTo(cxH + shEdgeSign * frontalHipHalf * 2.0, neckTopY - 4);
    ctx.lineTo(cxH + shEdgeSign * frontalHipHalf * 2.0, crotchY + 24);
    ctx.lineTo(sHip[0], crotchY + 24);
    ctx.quadraticCurveTo(sHip[0], sHip[1], sWaist[0], sWaist[1]);
    ctx.quadraticCurveTo(lerp(sWaist[0], sSh[0], 0.55), lerp(sWaist[1], sSh[1], 0.55), sSh[0], sSh[1]);
    ctx.quadraticCurveTo(lerp(sSh[0], sNeck[0], 0.5), lerp(sSh[1], sNeck[1], 0.5), sNeck[0], neckTopY - 4);
    ctx.closePath();
    const celGrad = ctx.createLinearGradient(0, shY, 0, lerp(hipY, crotchY, 0.75));
    celGrad.addColorStop(0, rgbaOf(skinShade, 0.24));
    celGrad.addColorStop(0.72, rgbaOf(skinShade, 0.24));
    celGrad.addColorStop(1, rgbaOf(skinShade, 0));
    ctx.fillStyle = celGrad;
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(cxH - frontalHipHalf * 1.2, shY, cxH + frontalHipHalf * 1.2, hipY);
    grad.addColorStop(0, 'rgba(255,255,255,0.13)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0)');
    grad.addColorStop(0.8, rgbaOf(sssCol, 0.16 * style.render.shading));
    grad.addColorStop(1, rgbaOf(skinShade, 0.32 * style.render.shading));
    ctx.fillStyle = grad;
    ctx.fillRect(cxH - frontalHipHalf * 1.8, neckTopY - 6, frontalHipHalf * 3.6, crotchY - neckTopY + 32);
  }

  // Subtle subsurface warmth across collarbones, lower abdomen, iliac crests, and upper-inner pelvis + micro-skin tonal texture
  surface?.wash(cxN, lerp(shY, chestY, 0.4), shHalf * 0.65, 5.2 * unit * cosCamP, sssCol, 0.09);
  surface?.wash(cxH, hipY + 1.5 * unit * cosCamP, hipHalf * 0.68, 6.4 * unit * cosCamP, sssCol, 0.1);
  surface?.wash(cxH - hipHalf * 0.34, hipY - 0.6 * unit * cosCamP, hipHalf * 0.28, 3.8 * unit * cosCamP, sssCol, 0.085);
  surface?.wash(cxH + hipHalf * 0.34, hipY - 0.6 * unit * cosCamP, hipHalf * 0.28, 3.8 * unit * cosCamP, sssCol, 0.085);

  const has3DWrap = !opts?.skipPelvisWrap && drawPelvisWrap2D(ctx, frame, pelvisShell, palette, style);
  const cosYaw = Math.cos(frame.viewYawRad);
  const frontVis = clamp((cosYaw + 0.18) / 0.55, 0, 1);
  const backVis = clamp((-cosYaw + 0.18) / 0.55, 0, 1);
  const waistTone = mixHexColors(skinShade, sssCol, 0.22);

  if (isBack && !isSide) {
    if (!has3DWrap && !opts?.skipPelvisWrap) {
      const hipRollSpread = hipHalf * 0.44;
      for (const sign of [-1, 1]) {
        const center = cxH + hipRollSpread * sign;
        surface?.contact(center, hipY + unit * 7.4 * cosCamP, hipHalf * 0.48, unit * 1.8 * cosCamP, 0.22, sign * -0.22);
      }
      // Lumbar & intergluteal shadow
      surface?.contact(cxW, waistY, unit * 2.2, (hipY - shY) * 0.42, 0.22);
      surface?.wash(cxH, hipY + unit * 4.8 * cosCamP, unit * 2.0, unit * 4.8 * cosCamP, mixHexColors(skinShade, sssCol, 0.2), 0.24);
    }
  } else if (!isBack && !isSide) {
    // Feathered inguinal hip-to-thigh creases & fallback lower pubic/perineal turn-under shadow
    const groinTint = mixHexColors(skinShade, sssCol, 0.24);
    surface?.wash(cxH - hipROff * 0.42, lerp(hipAttachY, crotchY, 0.52), hipROff * 0.3, 2.5 * unit * cosCamP, groinTint, 0.12, 0.52);
    surface?.wash(cxH + hipROff * 0.42, lerp(hipAttachY, crotchY, 0.52), hipROff * 0.3, 2.5 * unit * cosCamP, groinTint, 0.12, -0.52);
    if (!has3DWrap && !opts?.skipPelvisWrap) {
      const rollAlpha = clamp(0.28 * (1 - underPitch * 0.62) + overPitch * 0.14, 0.1, 0.36);
      if (rollAlpha > 0.02) {
        const rTop = crotchY - lerp(4.6, 2.8, underPitch) * unit * cosCamP;
        const rBot = crotchY + 1.4 * unit * cosCamP;
        const rollTint = mixHexColors(skinShade, sssCol, 0.18);
        const rGrad = ctx.createLinearGradient(cxH, rTop, cxH, rBot);
        rGrad.addColorStop(0, rgbaOf(rollTint, 0));
        rGrad.addColorStop(0.28, rgbaOf(rollTint, rollAlpha * 0.14));
        rGrad.addColorStop(0.56, rgbaOf(rollTint, rollAlpha * 0.44));
        rGrad.addColorStop(0.82, rgbaOf(rollTint, rollAlpha * 0.78));
        rGrad.addColorStop(1, rgbaOf(rollTint, rollAlpha));
        ctx.fillStyle = rGrad;
        ctx.fillRect(cxH - hipROff * 0.65, rTop, hipROff * 1.3, rBot - rTop);
      }
    }
  }
  // Subtle anime chin shadow wedge & sternocleidomastoid tint
  ctx.beginPath();
  ctx.moveTo(cxHHead - neckHalf * 1.1, neckTopY);
  ctx.lineTo(cxHHead + neckHalf * 1.1, neckTopY);
  ctx.quadraticCurveTo(cxHHead, neckTopY + frame.headRadiusPx * 0.48 * cosCamP, cxHHead - neckHalf * 1.1, neckTopY);
  ctx.closePath();
  ctx.fillStyle = rgbaOf(skinShade, style.render.cel ? 0.34 : 0.24);
  ctx.fill();
  if (underPitch > 0.15) {
    const sternalY = lerp(neckBaseY, shY + 1.2 * unit * cosCamP, 0.65);
    ctx.strokeStyle = rgbaOf(skinInk, 0.28 * underPitch);
    ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.44);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lerp(cxHHead, pNeckTopL[0], 0.72), neckTopY + 0.4 * unit);
    ctx.quadraticCurveTo(lerp(cxN, cxHHead, 0.35), lerp(neckTopY, sternalY, 0.6), cxN, sternalY);
    ctx.moveTo(lerp(cxHHead, pNeckTopR[0], 0.72), neckTopY + 0.4 * unit);
    ctx.quadraticCurveTo(lerp(cxN, cxHHead, 0.35), lerp(neckTopY, sternalY, 0.6), cxN, sternalY);
    ctx.stroke();
  }

  // Warm chest & shoulder flush when exerted or aroused
  if (frame.showVitalsFx && v.flushStrength > 0.12 && !isBack) {
    drawAirbrushGlow(ctx, joints.chest.x, joints.chest.y, shHalf * 0.88, Math.max(2 * unit, (waistY - shY) * 0.4), '#ea6c82', v.flushStrength * 0.26);
  }

  // Front / 3-quarter torso sculpting: waist obliques, under-rib contour, iliac V, clavicles, navel, inguinal creases
  if (frontVis > 0.05) {
    // Waist-cinch oblique washes tucked inside the waist and tapering toward the iliac crests
    surface?.wash(
      lerp(cxW, pWaistR[0], 0.74),
      lerp(waistY, hipAttachY, 0.22),
      wHalf * 0.26,
      (hipAttachY - waistY) * 0.68,
      waistTone,
      0.13 * frontVis,
      -0.18 * dir,
    );
    surface?.wash(
      lerp(cxW, pWaistL[0], 0.74),
      lerp(waistY, hipAttachY, 0.22),
      wHalf * 0.26,
      (hipAttachY - waistY) * 0.68,
      waistTone,
      0.13 * frontVis,
      0.18 * dir,
    );
    surface?.wash(cxW, lerp(chestY, waistY, 0.46), wHalf * 0.52, 2.2 * unit * cosCamP, waistTone, 0.09 * frontVis);
    // Iliac / lower-belly V-contour washes
    const iliacY = lerp(waistY, hipAttachY, 0.72);
    surface?.wash(cxH - hipHalf * 0.34, iliacY, hipHalf * 0.22, 2.8 * unit * cosCamP, waistTone, 0.11 * frontVis, 0.48);
    surface?.wash(cxH + hipHalf * 0.34, iliacY, hipHalf * 0.22, 2.8 * unit * cosCamP, waistTone, 0.11 * frontVis, -0.48);

    const navelX = cxW + sinYaw * wHalf * 0.36;
    const navelY = waistY + 5.6 * unit * cosCamP;
    surface?.wash(navelX, navelY - 0.5 * unit * cosCamP, 1.0 * unit, 1.4 * unit * cosCamP, waistTone, 0.14 * frontVis);

    ctx.strokeStyle = rgbaOf(skinInk, 0.38 * frontVis);
    ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cxN - 1.2 * unit, shY + 0.6 * unit * cosCamP);
    ctx.quadraticCurveTo(cxN - shHalf * 0.42, shY - 0.5 * unit * cosCamP, cxN - shHalf * 0.68, shY + 0.6 * unit * cosCamP);
    ctx.moveTo(cxN + 1.2 * unit, shY + 0.6 * unit * cosCamP);
    ctx.quadraticCurveTo(cxN + shHalf * 0.42, shY - 0.5 * unit * cosCamP, cxN + shHalf * 0.68, shY + 0.6 * unit * cosCamP);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(navelX - 0.55 * unit, navelY);
    ctx.quadraticCurveTo(navelX, navelY + 1.1 * unit * cosCamP, navelX + 0.55 * unit, navelY);
    ctx.strokeStyle = rgbaOf(skinInk, 0.28 * frontVis);
    ctx.lineWidth = Math.max(0.24 * zScale, outlineW * 0.44);
    ctx.stroke();

    if (v.absDef > 0.24 && v.definitionVisibility > 0.22) {
      const defAlpha = clamp(v.absDef * v.definitionVisibility * 0.38, 0, 0.36) * frontVis;
      ctx.strokeStyle = rgbaOf(skinInk, defAlpha);
      ctx.lineWidth = Math.max(0.26 * zScale, outlineW * 0.48);
      ctx.beginPath();
      ctx.moveTo(navelX, chestY + 6 * unit * cosCamP);
      ctx.lineTo(navelX, waistY + 4 * unit * cosCamP);
      ctx.moveTo(cxW - wHalf * 0.4, chestY + 8 * unit * cosCamP);
      ctx.quadraticCurveTo(cxW - wHalf * 0.34, waistY + 2 * unit * cosCamP, cxW - wHalf * 0.26, hipY - 4 * unit * cosCamP);
      ctx.moveTo(cxW + wHalf * 0.4, chestY + 8 * unit * cosCamP);
      ctx.quadraticCurveTo(cxW + wHalf * 0.34, waistY + 2 * unit * cosCamP, cxW + wHalf * 0.26, hipY - 4 * unit * cosCamP);
      ctx.stroke();
    }
  }

  // Back / 3-quarter-rear sculpting: lumbar spine valley, lateral waist pinch, sacral dimples
  if (backVis > 0.05) {
    const spineMidX = cxW - sinYaw * wHalf * 0.28;
    const hipMidX = cxH - sinYaw * wHalf * 0.22;
    surface?.wash(spineMidX, lerp(chestY, hipY, 0.55), 2.4 * unit, (hipY - chestY) * 0.46, waistTone, 0.16 * backVis);
    surface?.wash(lerp(spineMidX, pWaistL[0], 0.7), lerp(waistY, hipAttachY, 0.18), wHalf * 0.28, 3.2 * unit * cosCamP, waistTone, 0.12 * backVis);
    surface?.wash(lerp(spineMidX, pWaistR[0], 0.7), lerp(waistY, hipAttachY, 0.18), wHalf * 0.28, 3.2 * unit * cosCamP, waistTone, 0.12 * backVis);

    ctx.strokeStyle = rgbaOf(skinInk, 0.3 * backVis);
    ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.48);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cxN, shY + 2.5 * unit * cosCamP);
    ctx.quadraticCurveTo(spineMidX, waistY, hipMidX, hipY - 1 * unit * cosCamP);
    if (!isSide) {
      ctx.moveTo(cxN - shHalf * 0.52, shY + 4.5 * unit * cosCamP);
      ctx.quadraticCurveTo(cxN - shHalf * 0.26, chestY + 3 * unit * cosCamP, cxN - shHalf * 0.4, chestY + 6.8 * unit * cosCamP);
      ctx.moveTo(cxN + shHalf * 0.52, shY + 4.5 * unit * cosCamP);
      ctx.quadraticCurveTo(cxN + shHalf * 0.26, chestY + 3 * unit * cosCamP, cxN + shHalf * 0.4, chestY + 6.8 * unit * cosCamP);
    }
    ctx.stroke();

    if (pelvisBasis) {
      const pProj = (lx: number, ly: number, lz: number): [number, number] => [
        pelvisBasis.ox + lx * pelvisBasis.rx + ly * pelvisBasis.ux + lz * pelvisBasis.fx,
        pelvisBasis.oy + lx * pelvisBasis.ry + ly * pelvisBasis.uy + lz * pelvisBasis.fy,
      ];
      for (const sign of [-1, 1]) {
        const [dx, dy] = pProj(sign * 0.038, 0.055, -0.072);
        surface?.wash(dx, dy, 1.15 * unit, 0.85 * unit * cosCamP, waistTone, 0.18 * backVis);
      }
    } else {
      surface?.contact(cxH - hipHalf * 0.25, hipY - 2.4 * unit * cosCamP, 1.3 * unit, 0.9 * unit * cosCamP, 0.16 * backVis);
      surface?.contact(cxH + hipHalf * 0.25, hipY - 2.4 * unit * cosCamP, 1.3 * unit, 0.9 * unit * cosCamP, 0.16 * backVis);
    }
  }

  // Side-profile lumbar arch & hip-to-glute wrap shadow
  if (sideBlend > 0.2) {
    surface?.wash(pWaistL[0] + dir * wHalf * 0.24, waistY, wHalf * 0.34, 4.2 * unit * cosCamP, waistTone, 0.14 * sideBlend, 0.18 * dir);
    surface?.wash(
      cxH - dir * hipLOff * 0.35,
      lerp(waistY, hipAttachY, 0.68),
      hipLOff * 0.42,
      4.8 * unit * cosCamP,
      waistTone,
      0.13 * sideBlend,
      -0.22 * dir,
    );
  }

  if (frame.showVitalsFx && v.sweatStrength > 0.32 && !isBack) {
    const bob = (Math.sin(frame.elapsedSeconds * 2.2) * 0.5 + 0.5) * 1.6 * unit * cosCamP;
    drawSweatDrop(ctx, cxN + shHalf * 0.36, shY + 4.2 * unit * cosCamP + bob, 1.05 * unit, v.sweatStrength * 0.82);
    drawSweatDrop(ctx, cxW - wHalf * 0.22, chestY + 7.5 * unit * cosCamP + bob * 1.15, 0.9 * unit, v.sweatStrength * 0.68);
  }

  ctx.restore();

  if (outlineW > 0) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Outer torso & trapezius silhouette at full fine-liner weight (open at frontal shoulder socket).
    // Skipped when the union pre-pass already inked the torso + legs silhouette as one line.
    ctx.beginPath();
    if (!opts?.unionInk) {
      ctx.moveTo(pNeckTopR[0], pNeckTopR[1]);
      ctx.bezierCurveTo(pShRC1[0], pShRC1[1], pShRC2[0], pShRC2[1], pShRTop[0], pShRTop[1]);
      ctx.moveTo(pAxillaR[0], pAxillaR[1]);
      traceFlankR(ctx);
      ctx.moveTo(pHipL[0], pHipL[1]);
      traceFlankL(ctx);
      ctx.moveTo(pShLTop[0], pShLTop[1]);
      ctx.bezierCurveTo(pNeckLC1[0], pNeckLC1[1], pNeckLC2[0], pNeckLC2[1], pNeckTopL[0], pNeckTopL[1]);
      ctx.strokeStyle = skinInk;
      ctx.lineWidth = outlineW;
      ctx.stroke();
    }

    // Shoulder-socket chest/back silhouette fades cleanly in as body turns into profile.
    // With bareArmUnion, only stroke the lower pectoral/back axillary edge on the FAR side
    // (t = 0.48..1.0) once turning past ~30 deg, so the upper shoulder blends seamlessly.
    const frontIsL = joints.lShoulder.z >= joints.rShoulder.z;
    const frontOnR = frontIsL === rSideIsL;
    if (opts?.bareArmUnion) {
      const farAxAlpha = sideSmooth(0.46, 0.9, Math.abs(sinYaw)) * 0.68;
      if (farAxAlpha > 0.02) {
        const t0 = 0.48;
        const splitQuad = (A: [number, number], B: [number, number], C: [number, number]) => {
          const mt = 1 - t0;
          const S: [number, number] = [mt * mt * A[0] + 2 * mt * t0 * B[0] + t0 * t0 * C[0], mt * mt * A[1] + 2 * mt * t0 * B[1] + t0 * t0 * C[1]];
          const K: [number, number] = [mt * B[0] + t0 * C[0], mt * B[1] + t0 * C[1]];
          ctx.moveTo(S[0], S[1]);
          ctx.quadraticCurveTo(K[0], K[1], C[0], C[1]);
        };
        ctx.beginPath();
        if (!frontOnR) splitQuad(pShRTop, pShR, pAxillaR);
        else splitQuad(pShLTop, pShL, pAxillaL);
        ctx.strokeStyle = rgbaOf(skinInk, farAxAlpha);
        ctx.lineWidth = outlineW;
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(pShRTop[0], pShRTop[1]);
      ctx.quadraticCurveTo(pShR[0], pShR[1], pAxillaR[0], pAxillaR[1]);
      ctx.moveTo(pAxillaL[0], pAxillaL[1]);
      ctx.quadraticCurveTo(pShL[0], pShL[1], pShLTop[0], pShLTop[1]);
      ctx.strokeStyle = rgbaOf(skinInk, sideBlend);
      ctx.lineWidth = outlineW;
      ctx.stroke();
    }

    // Whisper-soft lower perineal arch pulled inward so no stroke crosses hip-to-thigh overlap
    ctx.beginPath();
    ctx.moveTo(lerp(cxH, pCrotchC2[0], 0.42), pCrotchC2[1]);
    ctx.quadraticCurveTo(pCrotch[0], pCrotch[1], lerp(cxH, pHipLC1[0], 0.42), pHipLC1[1]);
    ctx.strokeStyle = rgbaOf(skinInk, 0.08);
    ctx.lineWidth = Math.max(0.2 * zScale, outlineW * 0.32);
    ctx.stroke();
  }
  ctx.beginPath();

  // Subtle chest contour (clothed / basewear)
  if (!isBack && palette.dressState !== 'uncensored') {
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    if (cs === 'full' || cs === 'medium' || cs === 'subtle') {
      const vol = cs === 'full' ? 1.1 : cs === 'medium' ? 0.82 : 0.52;
      ctx.save();
      ctx.strokeStyle = rgbaOf(skinInk, 0.42);
      ctx.lineWidth = Math.max(0.32 * zScale, outlineW * 0.62);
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
  return undefined;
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
