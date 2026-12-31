import { trouserFit } from './regular-figure';
import type { GarbDrawing } from './garb-2d';
import { surfaceLight } from './surface-light';
import { eyeProjection } from './eye-projection';
import { ensembles, handDrawings, type VectorParts } from './vector-parts';
// Per-part Canvas painters. All dimensions follow the fitted frame, never the
// viewport. The puppet owns draw order, attachments and species extensions.
import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { isPixelShaderStyle, resolveEffectiveFlat2DStyle, type Flat2DRenderStyle } from '../rig3d/flat-anime-uniforms';
import { resolveRenderStyleFromRender } from '../rig3d/render-styles';
import { resolveStyleProfile } from '../rig3d/style-profile';
import { animeOutlineWidth, dampedZoomScale, mixHexColors as mix, rgbaOf as alpha, clamp } from './anime-style-helpers';
import { drawingTilt, footAngleForShin, headRollAngle, type Rig2DActorFrame, type Rig2DPoint } from './rig2d-skeleton';

import { modelDefaults, type ModelShape } from '@lifesim/images';
import { portrait } from './vector-portrait';
import { contourLimb } from './contour-limb';
import { torsoEdgesAt, type TorsoSheet } from './model-sheet-2d';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { hidesHumanEars } from './animal-face-2d';
import {
  drawnLimbSkin,
  footKindFor,
  paintFaceCoatMarkings2D,
  paintLimbCoatMarkings2D,
  paintTorsoCoatMarkings2D,
  resolveCoatMarkings2D,
} from './species-surface-2d';
/**
 * Where the garment's centre line (buttons, lapels, neckline) sits across the trunk at this turn, in px from
 * the spine (screen-right positive). The drawn offset is 8.2 shell units (a shell unit is 1/16 of 0.53 ×
 * the shoulder width) × sin yaw. With a model sheet, the 3/4 views take where the body's own chest front
 * projects instead (front depth × sin yaw), blended in by sin²(2·yaw) so front-on and profile keep the
 * drawn offset.
 */
export function garmentCentreLinePx(f: Rig2DActorFrame, sheet: TorsoSheet | null | undefined): number {
  const yaw = Math.sin(f.viewYawRad) * (f.flipX ? -1 : 1);
  const drawn = yaw * 8.2 * ((f.shoulderWidthPx * 0.53) / 16);
  if (!sheet) return drawn;
  const front = torsoEdgesAt(sheet, 0.75, Math.PI / 2)[1];
  return drawn + (front * yaw * f.pxPerMetre - drawn) * Math.sin(2 * f.viewYawRad) ** 2;
}

export type Illustration = 'ink' | 'paint' | 'cel' | 'paper' | 'pixel';
type Side = 'l' | 'r';

/** Shared mapping from flat shader style + art style render config to the puppet's illustration mode. */
export function illustrationForFlatStyle(renderStyle: Flat2DRenderStyle, render: ArtStyleRender): Illustration {
  if (renderStyle === 'auto') {
    return resolveRenderStyleFromRender(render).surface.puppetIllustration;
  }
  const shader = resolveEffectiveFlat2DStyle(renderStyle, resolveStyleProfile(render));
  if (isPixelShaderStyle(shader)) return 'pixel';
  if (shader === 'drawn-anime') return 'ink';
  if (shader === 'watercolor') return 'paint';
  if (shader === 'comic-halftone') return 'paper';
  return 'cel';
}

/** Let the far sleeve emerge from below the sloping shoulder of the fitted jacket.
 * Only the contour starts here. The elbow, cuff and hand stay on their live joints. */
export function sleeveStart(f: Rig2DActorFrame, side: Side): Rig2DPoint {
  const { start, end, radiusStart: radius } = f.bones[side + 'UpperArm']!;
  const other = side === 'l' ? f.joints.rShoulder : f.joints.lShoulder;
  const depth = clamp(((other.z - start.z) * f.pxPerMetre) / (2 * radius), 0, 1);
  // Release the cap as the arm lifts or points at the camera. Include depth so even
  // a foreshortened upper arm has a stable direction.
  const dy = end.y - start.y;
  const length = Math.hypot(end.x - start.x, dy, (end.z - start.z) * f.pxPerMetre);
  const hanging = Math.max(0, dy) / Math.max(radius, length);
  const tuck = radius * depth * Math.sin(2 * f.viewYawRad) ** 2 * hanging ** 2;
  const inward = clamp((other.x - start.x) / f.shoulderWidthPx, -1, 1);
  return { x: start.x + inward * tuck, y: start.y + tuck, z: start.z };
}

type Fill = string | CanvasGradient;
export function illustrator(
  c: CanvasRenderingContext2D,
  f: Rig2DActorFrame,
  p: RigPalette,
  style: ArtStylePreset,
  kind: Illustration,
  alternate: boolean,
  shape: ModelShape = modelDefaults,
  parts?: VectorParts,
  zoom = 1,
  sheet: TorsoSheet | null = null,
  garb: GarbDrawing | null = null,
  split?: (name: string) => CanvasRenderingContext2D,
) {
  function onLayer(name: string | null, fn: () => void) {
    if (!split || !name) {
      fn();
      return;
    }
    const prev = c;
    const next = split(name);
    next.save();
    if (typeof prev.getTransform === 'function' && typeof next.setTransform === 'function') {
      next.setTransform(prev.getTransform());
    }
    next.lineCap = prev.lineCap;
    next.lineJoin = prev.lineJoin;
    c = next;
    try {
      fn();
    } finally {
      next.restore();
      c = prev;
    }
  }
  const explicitParts = parts !== undefined;
  const resolvedParts: VectorParts = parts ?? ensembles.Original;
  const rawTop = (p.topStyle ?? 'tee').toLowerCase();
  const rawBot = (p.bottomStyle ?? 'jeans').toLowerCase();
  const isDress = !garb && !explicitParts && rawTop === 'dress';
  const isSkirt = !garb && !explicitParts && (rawBot.includes('skirt') || isDress);
  const isShorts = !garb && !explicitParts && !isSkirt && rawBot.includes('short');
  const isTank = !garb && !explicitParts && (rawTop.includes('tank') || rawTop.includes('camisole'));
  const isShortSleeve = !garb && !explicitParts && !isTank && (rawTop.includes('tee') || rawTop.includes('t-shirt') || isDress || !p.topStyle);
  const isHoodieTop = explicitParts ? resolvedParts.outfit === 'Hoodie' : rawTop.includes('hoodie');
  const isCloakTop = explicitParts && resolvedParts.outfit === 'Travel cloak';
  const isSailorTop = explicitParts && resolvedParts.outfit === 'Sailor';
  const isZipJacket = !explicitParts && rawTop.includes('jacket') && !rawTop.includes('blazer') && !rawTop.includes('coat');
  const isBlazerTop = explicitParts ? resolvedParts.outfit === 'Blazer' : rawTop.includes('blazer') || rawTop.includes('coat');
  const isButtonUpTop = !explicitParts && !isBlazerTop && rawTop.includes('button');
  const isSweaterTop =
    !garb && !explicitParts && !isBlazerTop && !isHoodieTop && !isButtonUpTop && (rawTop.includes('sweater') || rawTop.includes('long-sleeve'));
  const paint = kind === 'paint',
    paper = kind === 'paper',
    pixel = kind === 'pixel';
  const cel = kind === 'cel' || pixel;
  const r = style.render,
    j = f.joints,
    unit = f.scalePx / 168;
  const grade = (v: string) => gradeHex(v, r);
  const top = grade(garb?.main ?? p.top),
    pants = grade(p.bottom),
    hair = grade(p.hair),
    skin = grade(p.skin),
    limbSkin = grade(drawnLimbSkin(p)),
    ink = r.lineColor,
    rim = r.rimColor;
  const shade = (color: string, t = 0.48) => mix(color, ink, t * (0.55 + r.shading * 0.7));
  const lit = (color: string, t = 0.32) => mix(color, rim, t * (0.55 + r.rimLight * 0.7));
  const accent = mix('#facb89', rim, 0.28);
  const coatMarking = resolveCoatMarkings2D(p, style);
  const yaw = Math.sin(f.viewYawRad) * (f.flipX ? -1 : 1);
  const tilt = drawingTilt(f.viewPitchRad);
  const above = Math.max(0, tilt);
  const below = Math.max(0, -tilt);
  const dir = yaw < 0 ? -1 : 1;
  // The head keeps the camera yaw; the body above takes the drawn turn (rig2d-skeleton).
  const headYaw = Math.sin(f.headYawRad ?? f.viewYawRad) * (f.flipX ? -1 : 1);
  const headDir = headYaw < 0 ? -1 : 1;
  const near = j.lShoulder.z >= j.rShoulder.z ? 'l' : 'r';
  const back = f.isBackView && !f.lookBackActive;
  const vector = !paper;
  const feet = footKindFor(p);
  const zScale = dampedZoomScale(zoom);
  const outline =
    r.line <= 0.04
      ? 0
      : (animeOutlineWidth(style, f.scalePx) / Math.max(0.1, unit)) * (kind === 'ink' ? 0.88 : paper ? 0.78 : paint ? 0.36 : cel ? 0.68 : 0) * zScale;
  function path(d: string, fill: Fill, width = 0, stroke = ink) {
    const shape = new Path2D(d);
    c.fillStyle = fill;
    c.fill(shape);
    if (width > 0) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke(shape);
    }
    return shape;
  }
  function line(d: string, color: string, width: number) {
    if (width <= 0) return;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(d));
  }
  function oval(x: number, y: number, w: number, h: number, color: Fill, rotation = 0) {
    c.beginPath();
    c.ellipse(x, y, w, h, rotation, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  function wash(color: string, x: number, y: number, u: number, v: number) {
    if (paper) return color;
    const g = c.createLinearGradient(x, y, u, v);
    g.addColorStop(0, lit(color, paint ? 0.54 : 0.22));
    g.addColorStop(paint ? 0.36 : 0.12, color);
    g.addColorStop(cel || (r.cel && !paint) ? 0.625 : 0.52, color);
    g.addColorStop(cel || (r.cel && !paint) ? 0.63 : 0.92, shade(color));
    g.addColorStop(1, cel ? shade(color) : mix(shade(color), rim, 0.18));
    return g;
  }
  function place(x: number, y: number, angle = 0, scale = unit) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale, scale);
    c.lineCap = 'round';
    c.lineJoin = paper ? 'bevel' : 'round';
  }
  // Each segment has its own length, taper, cuff and near/far value.
  function segment(a: Rig2DPoint, b: Rig2DPoint, w: number, v: number, color: string, cuff: boolean, bare = false) {
    const h = Math.max(0.15, Math.hypot(b.x - a.x, b.y - a.y) / unit);
    place(a.x, a.y, Math.atan2(a.x - b.x, b.y - a.y));
    const d = paper
      ? `M${-w} 0 L${-w * 0.6} ${-w * 0.78} L${w * 0.72} ${-w * 0.8} L${w} 0 L${v} ${h} L0 ${h + v * 0.78} L${-v} ${h} Z`
      : `M${-w} 0 C${-w} ${-1.33 * w} ${w} ${-1.33 * w} ${w} 0 Q${w * 1.13} ${h * 0.32} ${v} ${h} Q0 ${h + 1.65 * v} ${-v} ${h} Q${-w * 1.08} ${h * 0.36} ${-w} 0Z`;
    const shape = path(d, wash(color, -w, 0, w, h * 0.07), outline * 0.67, shade(color, 0.82));
    c.clip(shape);
    if (bare && coatMarking) {
      paintLimbCoatMarkings2D(c, coatMarking, {
        ax: 0,
        ay: 0,
        bx: 0,
        by: h * 0.5,
        ex: 0,
        ey: h,
        radius: (w + v) * 0.5,
        isLeg: false,
        side: 'l',
        yaw,
      });
    }
    if (!paper && h > 9) {
      path(`M${-w} ${h * 0.67} l${w * 1.42} ${h * 0.13} L${-w} ${h * 0.74}Z`, alpha(ink, 0.24 * r.shading));
      line(`M${-w * 0.78} 0 Q${-w} ${h * 0.42} ${-v * 0.76} ${h * 0.74}`, alpha(rim, r.rimLight * 0.36), 0.55 * zScale);
    }
    if (cuff) {
      c.fillStyle = shade(color, 0.6);
      c.fillRect(-w * 1.6, h - 3.9, w * 3.2, 8);
      line(`M${-w} ${h - 3.3} h${w * 2}`, paper ? shade(color, 0.74) : lit(color, 0.23), 0.83 * zScale);
    }
    c.restore();
  }
  function armPart(side: Side, part: 'upper' | 'lower' | 'hand' | 'all') {
    const a = j[side === 'l' ? 'lShoulder' : 'rShoulder'],
      b = j[side === 'l' ? 'lElbow' : 'rElbow'],
      e = j[side === 'l' ? 'lWrist' : 'rWrist'];
    const under = garb?.sleeve(side);
    const baseColor = garb && !under ? limbSkin : under ? under : isTank ? limbSkin : side === near ? lit(top, 0.045) : shade(top, 0.34);
    const bareColor = side === near ? lit(limbSkin, 0.04) : shade(limbSkin, 0.24);
    const w = f.bones[side + 'UpperArm']!.radiusStart / unit;
    if (part === 'upper' || part === 'lower' || part === 'all') {
      const seg = part === 'all' ? 'both' : part;
      if (vector) {
        const startPt = sheet ? sleeveStart(f, side) : a;
        const paintArmMark = coatMarking
          ? (ctx: CanvasRenderingContext2D) =>
              paintLimbCoatMarkings2D(ctx, coatMarking, {
                ax: startPt.x,
                ay: startPt.y,
                bx: b.x,
                by: b.y,
                ex: e.x,
                ey: e.y,
                radius: w * unit,
                isLeg: false,
                side,
                yaw,
              })
          : undefined;
        if (isShortSleeve) {
          contourLimb(c, startPt, b, e, unit, w, bareColor, ink, rim, outline, r, shape, false, paint, true, paintArmMark, seg);
          if (part !== 'lower') {
            const sleeveEnd: Rig2DPoint = {
              x: startPt.x + (b.x - startPt.x) * 0.56,
              y: startPt.y + (b.y - startPt.y) * 0.56,
              z: startPt.z + (b.z - startPt.z) * 0.56,
            };
            const sleeveCol = side === near ? lit(top, 0.045) : shade(top, 0.34);
            const len = Math.max(0.15, Math.hypot(sleeveEnd.x - startPt.x, sleeveEnd.y - startPt.y) / unit);
            const rw = w * 1.18,
              rv = w * 0.96;
            place(startPt.x, startPt.y, Math.atan2(startPt.x - sleeveEnd.x, sleeveEnd.y - startPt.y));
            const sd = `M${-rw} 0 C${-rw} ${-0.9 * rw} ${rw} ${-0.9 * rw} ${rw} 0 L${rv} ${len} Q0 ${len + 1.2 * rv} ${-rv} ${len} Z`;
            path(sd, wash(sleeveCol, -rw, 0, rw, len * 0.15), outline * 0.66, shade(sleeveCol, 0.82));
            c.restore();
          }
        } else {
          contourLimb(
            c,
            startPt,
            b,
            e,
            unit,
            w,
            baseColor,
            ink,
            rim,
            outline,
            r,
            shape,
            false,
            paint,
            isTank,
            isTank ? paintArmMark : undefined,
            seg,
          );
          if (part !== 'upper') {
            garb?.arm(side, startPt, b, e, w, (color, k, on) =>
              contourLimb(c, startPt, b, e, unit, w * k, color, ink, rim, outline, r, shape, false, paint, false, on, seg),
            );
          } else {
            garb?.arm(side, startPt, b, e, w, (color, k, on) =>
              contourLimb(c, startPt, b, e, unit, w * k, color, ink, rim, outline, r, shape, false, paint, false, on, 'upper'),
            );
          }
        }
      } else {
        if (isShortSleeve) {
          if (part !== 'lower') {
            segment(a, b, w * 1.31, w * 0.99, bareColor, false, true);
            const sleeveEnd: Rig2DPoint = {
              x: a.x + (b.x - a.x) * 0.56,
              y: a.y + (b.y - a.y) * 0.56,
              z: a.z + (b.z - a.z) * 0.56,
            };
            segment(a, sleeveEnd, w * 1.36, w * 1.12, side === near ? lit(top, 0.045) : shade(top, 0.34), false);
          }
          if (part !== 'upper') {
            segment(b, e, w, w * 0.68, bareColor, false, true);
          }
        } else {
          if (part !== 'lower') segment(a, b, w * 1.31, w * 0.99, baseColor, false, isTank);
          if (part !== 'upper') segment(b, e, w, w * 0.68, baseColor, !isTank, isTank);
          garb?.arm(side, a, b, e, w, (color, k, on) => {
            if (part !== 'lower') segment(a, b, w * 1.31 * k, w * 0.99 * k, color, false);
            if (part !== 'upper') segment(b, e, w * k, w * 0.68 * k, color, false);
            on();
          });
        }
      }
    }
    if (part === 'hand' || part === 'all') {
      place(e.x, e.y, Math.atan2(b.x - e.x, e.y - b.y));
      c.scale(side === 'l' ? 1 : -1, 1);
      const hasGlove = Boolean(garb?.glove(side));
      const baseHand = hasGlove ? garb!.glove(side)! : side === near ? lit(limbSkin, 0.04) : shade(limbSkin, 0.16);
      const handFill: Fill = paper
        ? baseHand
        : hasGlove
          ? wash(baseHand, -3.5, 5, 4.5, 5)
          : (() => {
              const g = c.createLinearGradient(-3.5, 5, 4.5, 5);
              g.addColorStop(0, mix(baseHand, rim, 0.14 * r.rimLight));
              g.addColorStop(0.55, baseHand);
              g.addColorStop(1, mix(baseHand, ink, 0.14 * r.shading));
              return g;
            })();
      const handStroke = hasGlove ? ink : mix(baseHand, ink, 0.68);
      const creaseStroke = alpha(hasGlove ? ink : mix(baseHand, ink, 0.72), 0.3);
      if (paper) path('M-2.6 -1 L2.8 -1 5 4 3.1 5.2 2 9 -1 11 -3.2 6Z', hasGlove ? baseHand : skin);
      else if (vector && resolvedParts.hands !== 'Relaxed') {
        const def = handDrawings[resolvedParts.hands],
          glove = resolvedParts.hands === 'Gloves';
        path(def.contour, glove ? wash(shade(top, 0.64), -3.5, 5, 4.5, 5) : handFill, outline * 0.66, glove ? ink : handStroke);
        line(def.seams, glove ? alpha(rim, 0.54) : creaseStroke, 0.38 * zScale);
        if (glove) path('M-3.6 -1 H3.6 L3 1.5 H-3Z', accent, outline * 0.52);
      } else {
        path(
          'M-2.6 -1 C-2.1 1 -3.8 3 -3.4 5 L-2.6 9.5 Q-2.1 11 -1.6 10.2 L-1 11.9 Q-.6 12.6 .1 11.9 Q1.3 12.1 1.4 10.7 Q2.4 10.8 2.6 9 L2.8 4.9 L4.4 6.9 Q5.8 7.5 5.3 5.8 Q4.1 2.1 2.4 1 L2.4 -1 Z',
          handFill,
          outline * 0.64,
          handStroke,
        );
        line('M-2.1 6.4 L-1.6 10.2 M-.5 6.7 L.1 11.9 M1.2 6.6 L1.4 10.7 M2.8 4.9 Q1.2 3.4 1.6 2.4', creaseStroke, 0.35 * zScale);
      }
      c.restore();
    }
  }
  const arm = (side: Side) => armPart(side, 'all');
  function legPart(side: Side, part: 'upper' | 'lower' | 'foot' | 'all') {
    const hip = j[side === 'l' ? 'lHip' : 'rHip'],
      knee = j[side === 'l' ? 'lKnee' : 'rKnee'],
      foot = j[side === 'l' ? 'lAnkle' : 'rAnkle'];
    const legCol =
      isSkirt || isShorts ? (side === near ? lit(limbSkin, 0.04) : shade(limbSkin, 0.24)) : side === near ? lit(pants, 0.08) : shade(pants, 0.36);
    const w = f.bones[side + 'Thigh']!.radiusStart / unit;
    if (part === 'upper' || part === 'lower' || part === 'all') {
      const seg = part === 'all' ? 'both' : part;
      if (vector) {
        const bareLeg = isSkirt || isShorts;
        const paintLegMark =
          bareLeg && coatMarking
            ? (ctx: CanvasRenderingContext2D) =>
                paintLimbCoatMarkings2D(ctx, coatMarking, {
                  ax: hip.x,
                  ay: hip.y,
                  bx: knee.x,
                  by: knee.y,
                  ex: foot.x,
                  ey: foot.y,
                  radius: w * unit,
                  isLeg: true,
                  side,
                  yaw,
                })
            : undefined;
        contourLimb(c, hip, knee, foot, unit, w, legCol, ink, rim, outline, r, shape, true, paint, bareLeg, paintLegMark, seg);
        garb?.leg(side, hip, knee, foot, w, (color, k, on) =>
          contourLimb(c, hip, knee, foot, unit, w * k, color, ink, rim, outline, r, shape, true, paint, false, on, seg),
        );
        if (isShorts && part !== 'lower') {
          const shortEnd: Rig2DPoint = {
            x: hip.x + (knee.x - hip.x) * 0.5,
            y: hip.y + (knee.y - hip.y) * 0.5,
            z: hip.z + (knee.z - hip.z) * 0.5,
          };
          const shortCol = side === near ? lit(pants, 0.08) : shade(pants, 0.36);
          const len = Math.max(0.15, Math.hypot(shortEnd.x - hip.x, shortEnd.y - hip.y) / unit);
          const rw = w * (1.18 + shape.taper * 0.16),
            rv = w * 0.96;
          const crown = rw * 1.34;
          place(hip.x, hip.y, Math.atan2(hip.x - shortEnd.x, shortEnd.y - hip.y));
          const sd = `M${-rw} 0 C${-rw} ${-crown} ${rw} ${-crown} ${rw} 0 L${rv} ${len} Q0 ${len + 0.9 * rv} ${-rv} ${len} Z`;
          path(sd, wash(shortCol, -rw, 0, rw, len * 0.15), outline * 0.66, shade(shortCol, 0.82));
          c.restore();
        }
      } else {
        const bareLeg = isSkirt || isShorts;
        if (part !== 'lower') segment(hip, knee, w * 1.11, w * 0.77, legCol, false, bareLeg);
        if (part !== 'upper') segment(knee, foot, w * 0.78, w * 0.52, legCol, !bareLeg, bareLeg);
        if (part !== 'upper') {
          garb?.leg(side, hip, knee, foot, w, (color, k, on) => {
            segment(knee, foot, w * 0.78 * k, w * 0.52 * k, color, false);
            on();
          });
        }
        if (isShorts && part !== 'lower') {
          const shortEnd: Rig2DPoint = {
            x: hip.x + (knee.x - hip.x) * 0.5,
            y: hip.y + (knee.y - hip.y) * 0.5,
            z: hip.z + (knee.z - hip.z) * 0.5,
          };
          segment(hip, shortEnd, w * 1.16, w * 0.92, side === near ? lit(pants, 0.08) : shade(pants, 0.36), false);
        }
      }
      if (paper && part !== 'upper' && !isSkirt && !isShorts) {
        line(`M${knee.x - 1.4 * unit} ${knee.y} L${knee.x + 1.4 * unit} ${knee.y - 0.5 * unit}`, alpha(ink, 0.24), 0.75 * zScale);
      }
    }
    if (part !== 'foot' && part !== 'all') return;
    const trunkAngle = Math.atan2(j.neck.x - j.hips.x, j.hips.y - j.neck.y);
    place(foot.x, foot.y, footAngleForShin(knee, foot, trunkAngle));
    c.scale(Math.abs(yaw) < 0.1 ? (side === 'l' ? 1 : -1) : dir * (0.55 + 0.58 * Math.abs(yaw)), 1);
    if (feet === 'shoe') {
      const shoe = paper ? shade(top, 0.7) : grade(p.shoes);
      // The toe is in front of the ankle. Reveal the vamp or the sole
      // without moving the heel away from its projected joint.
      // From behind the toe only moves: above or below, the heel hides the
      // vamp and the sole is never seen from above.
      const toe = tilt * Math.cos(f.viewYawRad) * 12;
      const facing = Math.cos(f.viewYawRad) > 0;
      const topDepth = facing ? Math.max(0, toe) : 0;
      const soleDepth = facing ? Math.max(0, -toe) : 0;
      path(
        `M-5 -3 L4 -3 Q6 ${1.4 + toe * 0.35} 12 ${2.1 + toe} Q16 ${3.1 + toe} 15 ${6 + toe} Q${5 + topDepth} ${6 + toe + topDepth * 0.68} -5 6Z`,
        wash(shoe, 0, -3, 1, 6),
        outline,
      );
      if (soleDepth > 0) {
        path(`M-5 6 L15 ${6 - soleDepth} Q14 ${6 + soleDepth * 0.4} 5 ${6 + soleDepth * 0.25} Q-5 ${6 + soleDepth * 0.3} -5 6Z`, shade(shoe, 0.66));
      }
      line(`M-5 5.4 Q${5 + topDepth} ${5.4 + toe * 0.5 + topDepth * 1.18} 14 ${5.4 + toe}`, shade(shoe, 0.65), (paper ? 1.25 : 1.1) * zScale);
      line(`M4.8 ${-1 + toe * 0.2} L2 ${1 + toe * 0.2} M7 ${toe * 0.4} L4 ${2 + toe * 0.4}`, shade(shoe, 0.58), 0.48 * zScale);
    } else if (feet === 'hoof') {
      // A hoof below the coat: the coronet band, optional equine fetlock tuft, then a dark keratin wall (cloven cleft for bovine/satyr/deer).
      const horn = grade('#2b2629');
      const isCloven = p.speciesModel === 'anthro-bovine' || p.speciesModel === 'satyr' || p.speciesModel === 'deer';
      const isEquine = !isCloven && p.speciesModel === 'anthro-equine';
      if (isEquine) {
        path('M-5.2 -5.4 Q-7.2 -2 -6.2 0.8 L-2.6 -0.6 L-3.2 -5.4Z', wash(grade(p.hair || limbSkin), -5, -5, -3, 0.8), outline * 0.55);
      }
      path('M-3.4 -3 L4.4 -3 L4.8 -0.6 L-3.8 -0.6Z', wash(limbSkin, 0, -3, 1, 0), outline * 0.7);
      path('M-3.8 -0.6 L4.8 -0.6 Q8.6 2 9.6 6 L-4.6 6Z', wash(horn, 0, -1, 1, 6), outline);
      if (isCloven) line('M2.6 -0.3 L4.6 6', alpha('#0d0b0e', 0.72), 0.9 * zScale);
      line('M-2 0.8 Q3 0.2 6.4 1.6', alpha(rim, 0.5), 0.6 * zScale);
    } else {
      // A paw (or a taloned foot, or a bare foot) in the skin or coat colour, toes forward.
      const pad = feet === 'bare' ? 'M-4 -3 L4 -3 Q5 2 11 3 Q14 4 13 6 L-4.6 6Z' : 'M-4.4 -3 L4 -3 Q5 0 9 1.2 Q14.4 2.2 13.6 6 L-4.6 6Z';
      path(pad, wash(limbSkin, 0, -3, 1, 6), outline * 0.85);
      if (feet === 'paw') {
        line('M8.4 3.2 L8.8 6 M11 2.6 L11.4 6', alpha(ink, 0.48), 0.55 * zScale);
        // Subtle plantar pad & small toe claws.
        path('M-3.2 4.8 Q2 4.2 7.2 5.4 L-3.2 6Z', alpha(ink, 0.34));
        for (const x of [9.6, 12.1, 13.9]) path(`M${x - 0.8} 4.8 L${x + 1.2} 6.2 L${x - 0.2} 6.2Z`, grade('#efe3c8'), outline * 0.35);
      }
      if (feet === 'talon') {
        line('M8.4 3.2 L8.8 6 M11 2.6 L11.4 6', alpha(ink, 0.45), 0.5 * zScale);
        // Rear hallux claw spur + three forward talons.
        path('M-4.2 3.8 L-8.2 6.2 L-3.8 5.6Z', grade('#efe3c8'), outline * 0.42);
        for (const x of [9.2, 11.8, 14.2]) path(`M${x - 1.2} 5.2 L${x + 1.8} 6.6 L${x - 0.6} 6.6Z`, grade('#efe3c8'), outline * 0.45);
      }
    }
    c.restore();
  }
  const leg = (side: Side) => legPart(side, 'all');
  /**
   * A garment shell from the model sheet, in the body() frame: origin at the shoulder midpoint, rotated so +y runs
   * to the hips, scaled sx per x unit and sy per y unit (in `unit`s). The neckline and shoulder slope stay drawn.
   */
  function tailoredFit() {
    if (f.tailoredWaist === undefined || !vector || alternate || garb) return null;
    const cap = (f.bones.lThigh!.radiusStart / unit) * (1.05 + 0.16 * shape.taper);
    const root = Math.hypot(j.lHip.x - j.rHip.x, j.lHip.y - j.rHip.y) / (2 * unit);
    return { ...trouserFit(root, cap, (f.hipWidthPx * 0.55) / unit), cap, waist: f.tailoredWaist };
  }
  const tailor = tailoredFit();
  function sheetShell(table: TorsoSheet, ox: number, oy: number, angle: number, sx: number, sy: number, centre: number) {
    const hp = j.hips,
      nk = j.neck;
    const axX = nk.x - hp.x,
      axY = nk.y - hp.y;
    const axL2 = Math.max(1e-6, axX * axX + axY * axY),
      axL = Math.sqrt(axL2);
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    // Screen → shell-local.
    const local = (x: number, y: number): [number, number] => {
      const dx = x - ox,
        dy = y - oy;
      return [(dx * cos + dy * sin) / unit / sx, (-dx * sin + dy * cos) / unit / sy];
    };
    const ease = 0.012; // a jacket stands about 1.2 cm off the body
    const edgesAtY = (yLocal: number): [number, number] => {
      const s = yLocal / 50;
      const qx = ox + (hp.x - ox) * s,
        qy = oy + (hp.y - oy) * s;
      const t = ((qx - hp.x) * axX + (qy - hp.y) * axY) / axL2;
      const [l, r] = torsoEdgesAt(table, t, f.viewYawRad, f.flipX);
      const k = f.pxPerMetre;
      const px = -axY / axL,
        py = axX / axL;
      const bx = hp.x + axX * t,
        by = hp.y + axY * t;
      return [local(bx + px * (l - ease) * k, by + py * (l - ease) * k)[0], local(bx + px * (r + ease) * k, by + py * (r + ease) * k)[0]];
    };
    const ys = [3, 8, 13, 18, 23, 28, 33, 38, 43, 48];
    const rows = ys.map((y) => {
      const [left, right] = edgesAtY(y);
      if (!tailor || y <= 18) return [y, left, right] as const;
      const t = (y - 18) / 30;
      const blend = t * t * (3 - 2 * t);
      const mid = (left + right) * 0.5 * (1 - 0.82 * blend);
      const target = tailor.span / sx;
      const contour = 1.1 * Math.abs(Math.sin(f.viewYawRad)) + (tailor.waist - 1) * target;
      const half = (right - left) * 0.5 * (1 - blend) + target * blend + Math.sin(Math.PI * t) * contour;
      return [y, mid - half, mid + half] as const;
    });
    const [, l0, r0] = rows[0]!;
    const [, lB, rB] = rows[rows.length - 1]!;
    const mid = (l0 + r0) / 2;
    // Shoulder caps reach the trunk's shoulder width; the neckline stays centred on the neck.
    const neckX = ((nk.x - ox) * cos + (nk.y - oy) * sin) / unit / sx;
    const fmt = (n: number) => n.toFixed(2);
    // Each rim projects as an arc. Near points move down from above,
    // up from below. A quadratic control point moves twice its midpoint.
    const shoulder = -4 - 9 * above;
    const collar = 1 + 7 * tilt;
    let d = `M${fmt(neckX - 5)} ${shoulder} Q${fmt(l0 + (neckX - 5 - l0) * 0.3)} ${shoulder} ${fmt(l0)} ${3}`;
    for (let i = 1; i < rows.length; i++) {
      const [y, l] = rows[i]!;
      const [py, pl] = rows[i - 1]!;
      d += ` Q${fmt(pl)} ${py} ${fmt((pl + l) / 2)} ${(py + y) / 2}`;
      if (i === rows.length - 1) d += ` L${fmt(l)} ${y}`;
    }
    d += ` L${fmt(lB)} 50 Q${fmt((lB + rB) / 2)} ${54 + 20 * tilt} ${fmt(rB)} 50 L${fmt(rB)} 48`;
    for (let i = rows.length - 2; i >= 0; i--) {
      const [y, , r] = rows[i]!;
      const [ny, , nr] = rows[i + 1]!;
      d += ` Q${fmt(nr)} ${ny} ${fmt((nr + r) / 2)} ${(ny + y) / 2}`;
      if (i === 0) d += ` L${fmt(r)} ${y}`;
    }
    // The neckline dips to the front of the neck, which turns toward the far side about half as far as the
    // chest's centre line (body()). It is the same curve split at its low point, so front-on, in profile and
    // from behind (no shift) it is unchanged, and the low point stays between the neck edges.
    const dip = neckX + clamp(back ? 0 : centre * 0.5 * clamp(Math.cos(f.viewYawRad) * 2, 0, 1), -3.5, 3.5);
    d += ` Q${fmt(r0 + (neckX + 5 - r0) * 0.3)} ${shoulder} ${fmt(neckX + 5)} ${shoulder}`;
    d += ` Q${fmt((neckX + 5 + dip) / 2)} ${collar} ${fmt(dip)} ${collar} Q${fmt((neckX - 5 + dip) / 2)} ${collar} ${fmt(neckX - 5)} ${shoulder}Z`;
    return { d, belt: [rows[7]![1], rows[7]![2]] as const, seat: [lB, rB] as const, hipMid: ((lB + rB) / 2) * sx, hipHalf: (rB - lB) / 2, mid };
  }
  // The local Y axis follows the moving spine, including a reclining pose.
  function body() {
    const shoulderX = (j.lShoulder.x + j.rShoulder.x) * 0.5,
      shoulderY = (j.lShoulder.y + j.rShoulder.y) * 0.5;
    if (vector) {
      const n = Math.max(0.1, Math.hypot(j.head.x - shoulderX, j.head.y - shoulderY) / unit);
      place(shoulderX, shoulderY, Math.atan2(j.head.x - shoulderX, shoulderY - j.head.y));
      const neck = path(`M-7 1 Q-4 -5 -4.7 ${-n} H4.7 Q4 -5 7 1 Q0 6 -7 1Z`, skin, outline * 0.65, shade(skin, 0.75));
      c.clip(neck);
      if (coatMarking) {
        paintTorsoCoatMarkings2D(c, coatMarking, {
          cx: 0,
          shY: -n,
          waistY: -n * 0.5,
          hipY: -1,
          crotchY: 2,
          shHalf: 6,
          hipHalf: 6.5,
          yaw,
          isBackView: back,
        });
      }
      path(`M-8 ${-n} H8 L8 -8 Q-1 -2 -8 -5Z`, shade(skin, 0.33));
      c.restore();
    } else segment(j.head, { x: shoulderX, y: shoulderY, z: 0 }, 4.7, 5.6, shade(skin, 0.14), false, true);
    const h = Math.max(11, Math.hypot(j.hips.x - shoulderX, j.hips.y - shoulderY) / unit);
    const w = (f.shoulderWidthPx * 0.53) / unit,
      b = (f.hipWidthPx * 0.55) / unit;
    const trunkAngle = Math.atan2(shoulderX - j.hips.x, j.hips.y - shoulderY);
    // The garment shell follows the body's measured trunk edges at this turn (model sheet), so a 3/4
    // view narrows the far side and a profile shows chest, back and seat. In the shell's local frame
    // x spans ±16 across the shoulders and y runs 0 → 50 from the shoulder line to the hips.
    // The sheet was measured on an upright body turning on the spot. A lying, bowing or foreshortened trunk keeps
    // the drawn shell.
    const trunkPx = Math.hypot(j.neck.x - j.hips.x, j.neck.y - j.hips.y);
    const upright = Math.abs(trunkAngle) < 0.6 && !!sheet && trunkPx > sheet.hipNeckM * f.pxPerMetre * 0.8 * Math.sqrt(1 - tilt ** 2);
    // The garment's centre line (buttons, lapels, neckline), in shell units.
    const centre = garmentCentreLinePx(f, vector && upright ? sheet : null) / (unit * (w / 16));
    function drawnShell(fit: NonNullable<typeof tailor>) {
      const bottom = (fit.span * 16) / w;
      const rib = Math.max(12.7, bottom * 0.86);
      const waist = Math.max(rib, bottom) * 0.82 * 0.96 * fit.waist + 1.45;
      const bulge = 2.65 * Math.sin(f.viewYawRad) * (f.flipX ? -1 : 1);
      const d = `M-5 -4 Q-10 -4 -12.25 -2
        C-13.75 4 ${-rib + bulge} 13 ${-rib + bulge} 21
        C${-rib + bulge} 27 ${-waist} 29 ${-waist} 35
        C${-waist} 41 ${-bottom} 44 ${-bottom} 50
        Q0 54 ${bottom} 50
        C${bottom} 44 ${waist} 41 ${waist} 35
        C${waist} 29 ${rib + bulge} 27 ${rib + bulge} 21
        C${rib + bulge} 13 13.75 4 12.25 -2 Q10 -4 5 -4 Q0 5 -5 -4Z`;
      return { d, hipMid: 0, hipHalf: bottom, belt: [-waist, waist] as const, seat: [-bottom, bottom] as const };
    }
    const fitted =
      vector && sheet && upright ? sheetShell(sheet, shoulderX, shoulderY, trunkAngle, w / 16, h / 50, centre) : tailor ? drawnShell(tailor) : null;
    place(shoulderX, shoulderY, trunkAngle);
    if (!alternate) {
      if (isSkirt) {
        const skirtColor = isDress ? top : pants;
        const hipHalf = fitted ? fitted.hipHalf * (w / 16) : b;
        const skirtLen = Math.max(20, Math.abs(((j.lKnee.y + j.rKnee.y) * 0.5 - j.hips.y) / unit) * (isDress ? 0.62 : 0.74));
        const sway = Math.sin(f.elapsedSeconds * 1.9) * 1.4;
        const skirtD = `M${(-hipHalf * 0.92).toFixed(2)} ${(h - 6).toFixed(2)} L${(hipHalf * 0.92).toFixed(2)} ${(h - 6).toFixed(2)} L${(hipHalf * 1.42 + sway).toFixed(2)} ${(h + skirtLen).toFixed(2)} Q${sway.toFixed(2)} ${(h + skirtLen + 4.5 + 8 * tilt).toFixed(2)} ${(-hipHalf * 1.42 + sway).toFixed(2)} ${(h + skirtLen).toFixed(2)} Z`;
        path(skirtD, wash(skirtColor, -hipHalf, h - 4, hipHalf, h + skirtLen * 0.4), outline * 0.85, shade(skirtColor, 0.75));
        for (const fOff of [-0.52, -0.18, 0.18, 0.52]) {
          line(
            `M${(hipHalf * fOff * 0.92).toFixed(2)} ${(h - 2).toFixed(2)} L${(hipHalf * fOff * 1.32 + sway).toFixed(2)} ${(h + skirtLen + 1).toFixed(2)}`,
            alpha(shade(skirtColor, 0.65), 0.42),
            0.55 * zScale,
          );
        }
      } else if (!garb) {
        if (tailor) {
          const rx = tailor.bridge,
            ry = tailor.cap * 0.76;
          if (rx > 0) path(`M${-rx} ${h - ry * 0.66} H${rx} V${h + ry * 0.34} Q0 ${h + ry * 1.5} ${-rx} ${h + ry * 0.34}Z`, shade(pants, 0.055));
        } else oval(fitted?.hipMid ?? 0, h - 1.5, (fitted ? fitted.hipHalf * (w / 16) : b) * 1.03, 9.2, shade(pants, 0.25));
      }
    }

    c.scale(w / 16, h / 50);
    const bodyScale = Math.hypot(w / 16, h / 50) * 0.7071;
    const bodyOutline = outline / Math.max(0.4, bodyScale);
    const d = paper
      ? 'M-5 -4 L-16 0 -12 29 -16 51 3 55 16 49 13 27 16 0 5 -4Z'
      : 'M-5 -4 Q-9 -3 -15.5 -3 C-20 6 -12 17 -12.5 30 Q-13 38 -15.8 47 L-15 50 Q0 54 15 50 L15.8 47 Q12 40 12.6 32 C13 22 20 13 16 -3 Q8 -3 5 -4 Q0 6 -5 -4Z';
    const hoodie = vector && isHoodieTop,
      cloak = vector && isCloakTop,
      sailor = vector && isSailorTop;
    const cream = lit('#f8e6cb', 0.31);
    if (hoodie) path('M-14 6 Q-24 -11 -6 -8 Q0 -4 6 -8 Q25 -10 14 6Z', wash(top, -12, -5, 13, 6), bodyOutline);
    if (fitted && below > 0) {
      oval(fitted.hipMid / (w / 16), 50, fitted.hipHalf, below * 8, shade(top, 0.74));
    }
    const shell = path(
      fitted
        ? fitted.d
        : hoodie
          ? 'M-6 -5 L-15 -2 Q-20 3 -16 20 L-17 39 Q-18 48 -14 49 L-14 52 Q0 56 14 52 L14 49 Q18 47 16 37 L16 17 Q20 0 15 -2 L6 -5 Q0 4 -6 -5Z'
          : d,
      wash(top, -15, 7, 15, 17),
      bodyOutline,
    );
    c.save();
    c.clip(shell);
    const cloth = surfaceLight(c, style, kind, undefined, zoom);
    cloth.contact(0, 1, 10, 6, 0.46);
    cloth.wash(-6, 9, 11, 24, rim, cloth.profile.light * 0.31);
    // Lit shoulder tops read as a glassy patch on the back, so the front only.
    if (fitted && above > 0 && !back) {
      path(`M-22 -14 H22 V4 Q0 ${4 - 14 * above} -22 4Z`, alpha(lit(top, 0.55), above));
    }
    if (paper) {
      path('M-17 0 L7 41 17 18 18 60 -20 60Z', shade(top, 0.32));
      c.fillStyle = alpha(ink, 0.16 * r.shading);
      for (let hy = 14; hy <= 44; hy += 6) {
        for (let hx = -13; hx <= 2; hx += 6) {
          if (hy > hx * 1.4 + 26) {
            c.beginPath();
            c.arc(hx + ((hy / 6) % 2) * 2.5, hy, 1.05, 0, Math.PI * 2);
            c.fill();
          }
        }
      }
      line(`M-16 47 Q0 ${51 + 16 * tilt} 16 46`, shade(top, 0.56), 1.15 * zScale);
    } else {
      path('M-20 13 Q-11 24 6 21 Q-10 30 -16 26Z M17 30 Q9 38 -6 38 L17 34Z M-16 35 Q-5 43 4 44 Q-11 44 -16 41Z', alpha(ink, r.shading * 0.32));
      line('M-12 32 Q-10 38 -1 40 M4 23 Q10 22 14 18 M-11 47 Q-4 49 10 47', alpha(rim, 0.26 * r.rimLight), 0.54 * zScale);
      if (tailor && fitted) line(`M${-fitted.hipHalf} 47 Q0 51 ${fitted.hipHalf} 47`, shade(top, 0.42), zScale);
      else line(`M-16 46 Q-1 ${51 + 20 * tilt} 16 46`, shade(top, 0.53), 1.85 * zScale);
    }
    if (garb) {
      garb.torso(centre, bodyOutline);
      c.restore();
      c.restore();
      const [bl, br] = fitted?.belt ?? [-12.4, 12.4];
      const onScreen = (x: number, y: number) => {
        const [u, v] = [(x * w * unit) / 16, (y * h * unit) / 50];
        const [cos, sin] = [Math.cos(trunkAngle), Math.sin(trunkAngle)];
        return { x: shoulderX + u * cos - v * sin, y: shoulderY + u * sin + v * cos };
      };
      const [sl, sr] = fitted?.seat ?? [-15.4, 15.4];
      garb.skirt([onScreen(bl, 38), onScreen(br, 38)], [onScreen(sl, 49), onScreen(sr, 49)]);
      place(shoulderX, shoulderY, trunkAngle);
      c.scale(w / 16, h / 50);
      c.clip(shell);
      garb.belt(centre);
      c.restore();
      return;
    }
    if (sailor) line('M-16 42 Q0 46 16 42 M-16 39 Q0 43 16 39', cream, 0.8 * zScale);
    if (hoodie) path(tailor ? 'M-40 45 Q0 51 40 45 V60 H-40Z' : 'M-18 46 Q0 50 18 46 V56 H-18Z', shade(top, 0.52));
    c.translate(centre, 7 * tilt);
    if (vector) c.scale(1 - 0.31 * Math.abs(yaw), 1);
    if (hoodie && !back) {
      path('M-11 41 L-6 31 H6 L11 41 Q0 43 -11 41Z', shade(top, 0.25), bodyOutline * 0.5);
      line('M-10 40 L-6 32 M10 40 L6 32', lit(top, 0.52), 0.65 * zScale);
      path('M-13 -4 Q-7 3 0 4 Q8 3 14 -5 L9 4 L0 9 -10 4Z', shade(top, 0.48), bodyOutline * 0.55);
      for (const s of [-1, 1]) {
        line(`M${s * 3} 4 Q${s * 5} 10 ${s * 4} ${16 + 2 * s}`, cream, 0.56 * zScale);
        oval(s * 4, 16 + 2 * s, 0.75, 1.5, accent);
      }
      path('M0 18 L1 21 4 22 1 23 0 26 -1 23 -4 22 -1 21Z', accent);
    } else if (sailor) {
      path(back ? 'M-14 -6 H14 V14 H-14Z' : 'M-21 -6 H20 L0 15Z', cream, bodyOutline * 0.58);
      line(back ? 'M-13 11 H13' : 'M-15 -2 L0 11 15 -2', top, 0.96 * zScale);
      if (!back) {
        path('M0 10 Q-8 4 -8 8 L-7 15 0 12 7 15 8 8 Q7 4 0 10 M0 12 L-6 23 -2 21 0 24 0 14 3 22 6 20Z', '#b5354b', bodyOutline * 0.58);
        oval(0, 11, 2.1, 2.6, accent);
      }
    } else if (cloak) {
      path('M-18 2 L1 10 -9 54 -14 50Z', shade(top, 0.4), bodyOutline * 0.8);
      line('M-6 50 L5 4 M-10 50 L2 4', accent, 0.65 * zScale);
      path('M-16 37 Q0 41 16 37 L16 42 Q0 46 -16 42Z', shade('#71402f', 0.25));
      path('M-3 39 H3 V43 H-3Z', accent, bodyOutline * 0.72);
    } else if (!back) {
      if (isZipJacket) {
        // Closed zipper jacket matching the 3D rig silhouette (no open blazer lapels or tie).
        path('M-11 -4 L-6 4 0 5 6 4 11 -4 L7 -5 0 -1 -7 -5Z', shade(top, 0.3), bodyOutline * 0.58);
        line('M0 5 V50', shade(top, 0.72), 1.05 * zScale);
        line('M0.8 5 V49', alpha('#cbd5e1', 0.72), 0.45 * zScale);
        path('M-1 6.5 H1 V10 H-1Z', '#d4d8e2', bodyOutline * 0.3);
        line('M-10.5 34 L-4.5 37 M10.5 34 L4.5 37', shade(top, 0.65), 0.9 * zScale);
        line('M-10.5 33.4 L-4.5 36.4 M10.5 33.4 L4.5 36.4', alpha(rim, 0.36 * r.rimLight), 0.42 * zScale);
      } else if (isBlazerTop) {
        if (vector) {
          path('M-9 -1 L0 18 8 -1 L2 -4 -2 -4Z', lit('#fff0dc', 0.1), bodyOutline * 0.55);
          path('M-8 -2 L-11 6 -7 7 -9 10 0 22 -4 5Z M8 -2 L11 6 7 7 9 10 0 22 4 5Z', lit(top, 0.25), bodyOutline * 0.62);
          line('M0 22 V50', shade(top, 0.66), 0.58 * zScale);
          line('M-1 22 V47', alpha(rim, 0.6 * r.rimLight), 0.4 * zScale);
          for (const y of [26, 34, 42]) {
            oval(-2.4, y, 1.05, 1.05, shade(top, 0.82));
            oval(-2.65, y - 0.32, 0.76, 0.76, accent);
          }
          line('M4 15 L11 13', shade(top), 1.3 * zScale);
          line('M4 14.4 L11 12.4', lit(top, 0.41), 0.6 * zScale);
          line('M4 37 L10 34 M-10 34 L-5 37', shade(top), 0.8 * zScale);
        }
        path(
          paper ? 'M-10 -4 L0 1 -4 10 -12 -2Z M10 -4 L0 1 4 10 12 -2Z' : 'M-7 -4 L0 2 -3 8 -10 -1Z M7 -4 L0 2 3 8 10 -1Z',
          paper ? lit(top, 0.28) : vector ? '#fff2db' : lit(top, 0.33),
          bodyOutline * 0.62,
        );
        if (cel || kind === 'ink') path('M0 0 L2.5 4 1 6 2 14 0 17 -2 14 -1 6 -2.5 4Z', accent, bodyOutline * 0.62);
      } else if (isButtonUpTop) {
        // Collared button-up shirt without blazer lapels or tie.
        path('M-7 -4 L0 2 -3 8 -10 -1Z M7 -4 L0 2 3 8 10 -1Z', lit(top, 0.28), bodyOutline * 0.56);
        line('M0 2 V50', shade(top, 0.62), 0.56 * zScale);
        for (const y of [12, 20, 28, 36, 44]) {
          oval(-1.8, y, 0.82, 0.82, shade(top, 0.76));
          oval(-2.0, y - 0.2, 0.52, 0.52, accent);
        }
      } else if (isSweaterTop) {
        // Crew-neck knit sweater with ribbed lower band.
        line('M-8 -2 Q0 7 8 -2', shade(top, 0.58), 0.9 * zScale);
        path('M-18 45 Q0 49 18 45 V56 H-18Z', shade(top, 0.38));
        for (let rx = -14; rx <= 14; rx += 4) line(`M${rx} 46 V52`, alpha(shade(top, 0.68), 0.45), 0.42 * zScale);
      } else {
        // Tee / tank / dress: clean crew/scoop neckline matching the 3D rig & sprite silhouette.
        const neckDrop = isTank ? 8 : isDress ? 7 : 5;
        line(`M-7.5 -2.5 Q0 ${neckDrop} 7.5 -2.5`, grade(p.topAccent), 1.05 * zScale);
        line(`M-7.5 -1.4 Q0 ${neckDrop + 1.1} 7.5 -1.4`, alpha(shade(top, 0.6), 0.4), 0.45 * zScale);
      }
    }
    c.restore();
    if (cloak) {
      path('M-5 -5 Q-18 -8 -21 14 Q-7 19 6 9 L20 16 Q21 -7 6 -5 Q0 0 -5 -5Z', wash(top, -16, 0, 18, 0), bodyOutline);
      line('M-20 12 Q-8 16 6 7 L20 14', accent, 0.86 * zScale);
      path('M-9 -6 Q0 1 10 -6 L12 -2 Q5 10 -12 1Z', shade('#bd4937', 0.14), bodyOutline * 0.62);
      if (!back) {
        oval(5, 5, 3, 3, accent);
        oval(5, 5, 1.8, 1.8, lit(top, 0.23));
      }
    }
    c.restore();
  }
  if (vector) return { arm, leg, armPart, legPart, body, ...portrait(c, f, p, style, shape, kind, resolvedParts, zoom, split) };
  const hs = p.hairStyle;
  const long = hs === 'long' || hs === 'wavy' || hs === 'braids' || hs === 'curly';
  const radius = f.headRadiusPx * (paint ? 0.94 : paper ? 1.09 : 1.06);
  const headOutline = outline * (unit / Math.max(0.05, radius / 100));
  const angle = headRollAngle(f, 0.38, 0.35);
  const sway = Math.sin(f.elapsedSeconds * 2.2) * 7 - f.dynamics.pelvisVelocityX * 11;
  function atHead() {
    place(j.head.x, j.head.y, angle, radius / 100);
    c.scale(headDir, 1);
  }
  function backHair() {
    if (hs === 'buzz') return;
    atHead();
    const h = long ? (hs === 'wavy' ? 217 : 288) : hs === 'bob' ? 131 : 82;
    c.translate(-Math.abs(headYaw) * 24, 0);
    c.transform(1, 0, (sway - 14 * Math.abs(headYaw)) / h, 1, 0, 0);
    const base = shade(hair, 0.3);
    if (paper) {
      path(`M-103 -38 L-39 -99 74 -77 96 -9 104 ${h - 23} 34 ${h} -46 ${h - 16} -113 ${h}Z`, base);
    } else {
      path(
        `M-93 -37 Q-5 -151 83 -43 C119 17 77 ${h * 0.6} 112 ${h} Q53 ${h - 12} 29 ${h - 32} L37 ${h + 4} Q-33 ${h - 12} -66 ${h - 45} L-71 ${h} C-157 ${h * 0.7} -100 49 -93 -37Z`,
        wash(base, -110, 10, 80, 50),
        headOutline,
      );
      if (long)
        for (let i = 0; i < r.hairStrands; i++) {
          const x = -92 + i * 27;
          line(`M${x} -16 C${x - 26} 85 ${x + 19} ${h * 0.62} ${x + 6} ${h - 46}`, alpha(lit(hair, 0.45), 0.32 * r.hairSheen), paint ? 2.2 : 4);
        }
    }
    if (hs === 'bun') oval(-56, -91, 61, 54, wash(hair, -82, -134, -43, -42));
    if (hs === 'braids' || hs === 'curly') {
      for (const s of [-1, 1])
        for (let i = 0; i < 8; i++)
          oval(s * (91 + Math.sin(i * 3) * 7), (i * h) / 8, hs === 'braids' ? 19 : 32, 25, lit(base, 0.05 + 0.05 * (i % 2)), s * 0.5);
    }
    c.restore();
  }
  function eye(x: number, y: number, side: number, blink: number, scale: number) {
    c.save();
    c.translate(x, y);
    c.scale(side * scale, 1);
    const open = clamp((1 - blink) * (1 + f.face.wideEyes * 0.56 - f.face.eyeSquint * 0.36), 0, 1.4);
    const iris = grade(p.eyeColor ?? '#405789');
    const dy = f.face.browsFurrow * 15 - f.face.browsUp * 12;
    line(`M-19 ${-24 + dy} Q2 ${-32 - f.face.browsUp * 11} 20 -26`, shade(hair), paper ? 6 : 4.2);
    const { offset, width, light } = eyeProjection(headYaw, side, f.face.gazeX);
    if (open < 0.1) line('M-18 0 Q-2 8 20 -1', ink, 4);
    else if (paper) {
      oval(offset * 0.4, 0, 9, 14 * open, ink);
      oval(offset * 0.4 - light * 2, -3 * open, 3.3, 3.3 * open, rim);
    } else {
      c.scale(1, open * (paint ? 1 : 1.42));
      const lid = 'M-20 2 Q-6 -18 19 -5 Q8 13 -20 2Z';
      c.save();
      c.clip(path(lid, '#fff5e8'));
      const dx = offset * 0.84;
      oval(dx, 0, 10 * width, 12, iris);
      oval(dx, -1, 6.4 * width, 9, ink);
      oval(dx - 3 * light * width, -4, 3.7 * width, 3.6, '#fffdf2');
      if (r.catchlights === 2) oval(dx + 4 * light * width, 3, 1.6, 1.6, rim);
      c.restore();
      line('M-20 2 Q-7 -18 19 -5 L24 -9', ink, 2.1 + 2 * r.lashes);
      line('M-14 4 Q4 9 14 2', alpha(ink, 0.63), 1.4);
    }
    c.restore();
  }
  function head() {
    atHead();
    const turn = Math.abs(headYaw),
      profile = turn > 0.74;
    const face = paper
      ? 'M-84 -61 L22 -89 81 -45 88 19 97 39 82 44 67 83 19 104 -39 81 -85 29Z'
      : profile
        ? 'M-83 -33 Q-45 -114 44 -81 Q89 -65 79 0 L96 29 Q98 34 82 36 L80 51 Q78 59 75 65 Q75 98 50 96 Q8 94 -45 53 Q-89 19 -83 -33Z'
        : 'M-89 -24 Q-86 -101 0 -100 Q93 -95 90 -20 C90 48 55 85 8 106 C-48 92 -93 48 -89 -24Z';
    const bg = wash(skin, 74, -42, -68, 58);
    if (!back) {
      const cut = path(face, bg, headOutline, shade(skin, 0.82));
      c.save();
      c.clip(cut);
      if (paint) {
        const glow = c.createRadialGradient(28, 6, 1, 28, 6, 84);
        glow.addColorStop(0, alpha(rim, 0.46));
        glow.addColorStop(1, alpha(rim, 0));
        c.fillStyle = glow;
        c.fillRect(-100, -100, 200, 220);
      }
      if (cel) path('M-99 -38 L-33 -5 -11 -20 9 0 30 -11 85 4 90 -100 -100 -100Z', alpha(ink, 0.21));
      if (coatMarking) paintFaceCoatMarkings2D(c, coatMarking, { yaw: headYaw, scale: 1, isMuzzled: false, isBackView: back });
      const faceTilt = tilt * Math.sqrt(1 - turn * turn);
      c.translate(0, 84 * faceTilt);
      c.scale(1, Math.sqrt(1 - faceTilt ** 2));
      const x = profile ? 45 : turn * 25;
      const size = clamp(r.eyeScale * (paint ? 0.88 : 0.98), 0.7, 1.38);
      for (const s of profile ? [-1] : [-1, 1]) {
        const ex = x + (profile ? 0 : s * 37);
        const physical = headDir * s;
        if (!paper) {
          const blush = c.createRadialGradient(ex, 31, 0, ex, 31, 27);
          blush.addColorStop(0, alpha('#e9675a', 0.1 + 0.56 * (r.blush + f.face.blush)));
          blush.addColorStop(1, alpha('#e9675a', 0));
          oval(ex, 31, 28, 22, blush);
        } else oval(ex, 32, 15, 10, alpha('#de634a', 0.47));
        onLayer(physical === 1 ? 'Eyes_L' : 'Eyes_R', () => {
          eye(ex, 4, s, physical === 1 ? f.face.blinkL : f.face.blinkR, size * (s > 0 ? 1 - turn * 0.54 : 1));
        });
      }
      if (!profile) path(`M${x} 9 l9 23 -13 -1Z`, shade(skin, 0.29));
      const smile = f.face.smile - f.face.frown;
      const open = clamp(f.face.jawOpen + f.face.lipPart * 0.48, 0, 1);
      onLayer('Mouth', () => {
        c.save();
        c.translate(profile ? 66 : x, 56);
        c.scale(profile ? 0.63 : 1, 1);
        const lip = `M-19 ${-smile * 7} Q-1 ${3 + smile * 11} 19 ${-smile * 7}`;
        if (open > 0.06) path(lip + ` Q0 ${open * 38 + 5} -19 ${-smile * 7}Z`, '#75293d');
        line(lip, mix(ink, '#ac4352', paint ? 0.6 : 0.32), paint ? 4.6 : 3.8);
        c.restore();
      });
      c.restore();
      if (!hidesHumanEars(resolveBodyPlanDescriptor(p).headMorph)) {
        const ear = profile ? -11 : -80;
        oval(ear, 18, 14, 21, skin, -0.24);
        line(`M${ear - 5} 13 q6 -11 11 5 l-6 6`, shade(skin, 0.36), 3.6);
      }
    }
    if (back) oval(0, -7, 101, 107, wash(hair, -64, -88, 88, 79));
    else {
      onLayer('Hair_Front', () => {
        const short = hs === 'buzz' || hs === 'short';
        const fall = short ? 37 : hs === 'bob' ? 116 : 164;
        const fringe = paper
          ? 'M-102 -5 L-76 -86 -14 -116 63 -95 94 -47 86 -13 43 -43 24 -26 1 -54 -32 5 -48 85 -95 58Z'
          : hs === 'buzz'
            ? 'M-96 17 Q-109 -114 5 -105 Q89 -108 87 -30 Q55 -68 -19 -57 L-59 13Z'
            : cel
              ? `M-95 61 Q-140 -47 -66 -90 L-82 -111 -17 -101 Q77 -121 98 -17 L68 -39 80 -12 Q54 -20 28 -54 L39 -16 3 -40 -18 -3 -21 -22 -51 ${fall} Q-82 87 -78 15Z`
              : `M-94 38 C-130 -85 -45 -118 19 -108 Q88 -97 90 -16 Q62 -31 47 -57 Q56 -30 78 -12 Q34 -24 21 -66 Q-19 -59 -32 -16 Q-30 -21 -32 -27 Q-74 28 -48 ${fall} Q-106 64 -94 38Z`;
        const fringeTilt = tilt * Math.sqrt(1 - turn * turn);
        c.translate(0, 60 * fringeTilt);
        c.scale(1, 1 + 0.55 * fringeTilt);
        const mass = path(fringe, wash(hair, -68, -103, 35, 20), headOutline * 0.85);
        c.save();
        c.clip(mass);
        if (!paper) {
          line('M-107 -45 Q-51 -97 56 -73', alpha(lit(hair, 0.63), r.hairSheen * 0.64), cel ? 13 : 9);
          for (let n = 0; n < r.hairStrands; n++) {
            const x = -86 + n * 18;
            line(`M${x} 58 Q${x - 22} -62 15 -99`, alpha(rim, 0.29 * r.hairSheen), paint ? 1.6 : 3.2);
          }
        } else path('M-80 -72 L-10 -101 -47 -52 -96 -30Z', lit(hair, 0.24));
        c.restore();
      });
    }
    c.restore();
  }
  return { arm, leg, armPart, legPart, body, head, backHair };
}
