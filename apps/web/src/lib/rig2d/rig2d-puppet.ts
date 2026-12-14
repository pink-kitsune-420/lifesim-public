// Hybrid Textured / Vector 2D Skeletal Puppet Renderer (HTML5 Canvas 2D).
// Renders 1 or 2 articulated actors at 60 FPS using evaluateRig2DFrame() and
// Rig2DAtlasPack across all 5 art styles, camera presets, dress states, and
// modular Rig2DAttachmentHook slots.

import { gradeHex, type ArtStylePreset, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import type { FullAnimationInput, JointWorldMap, Rig3DCameraPreset } from '../rig3d/rig3d-types';
import type { OralAnimationInput } from '../rig3d/oral-anatomy';
import type { Rig3DAnimationHook } from '../rig3d/mod-hooks';
import { getOrBakeRig2DAtlas, type Rig2DAtlasPack } from './rig2d-atlas-baker';
import { rig2DAttachmentHooksOf, type Rig2DAttachmentContext, type Rig2DAttachmentHook, type Rig2DAttachmentSlot } from './mod-hooks';
import { evaluateRig2DFrame, type Rig2DActorFrame, type Rig2DBoneSegment, type Rig2DPoint, type Rig2DViewAngle } from './rig2d-skeleton';

export interface Rig2DPuppetActorInput {
  actorId?: string;
  label?: string;
  pose: SkeletonPose;
  palette: RigPalette;
  actorAge?: number;
  viewAngle?: Rig2DViewAngle;
  yawDeg?: number;
  flipX?: boolean;
  animationState?: Partial<FullAnimationInput>;
  oralState?: Partial<OralAnimationInput>;
  expressionOverride?: string;
  liveJoints3D?: JointWorldMap | null;
}

export interface Rig2DStageRenderOptions {
  width: number;
  height: number;
  style: ArtStylePreset;
  primary: Rig2DPuppetActorInput;
  companion?: Rig2DPuppetActorInput | null;
  cameraMode?: Rig3DCameraPreset | 'full' | 'upper' | 'lower' | 'bust';
  elapsedSeconds?: number;
  accent?: string;
  showSkeleton?: boolean;
  texturedMode?: boolean;
  modAnimations?: readonly Rig3DAnimationHook[];
  pairActionId?: string | null;
  pairPhase?: number;
  backdropColor?: string | null;
}

export interface Rig2DStageRenderResult {
  primaryFrame: Rig2DActorFrame;
  companionFrame: Rig2DActorFrame | null;
  hooksExecuted: number;
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function shadeHex(hex: string, factor: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const r = clamp(Math.round(factor < 1 ? ((n >> 16) & 255) * factor : ((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * (factor - 1)), 0, 255);
  const g = clamp(Math.round(factor < 1 ? ((n >> 8) & 255) * factor : ((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * (factor - 1)), 0, 255);
  const b = clamp(Math.round(factor < 1 ? (n & 255) * factor : (n & 255) + (255 - (n & 255)) * (factor - 1)), 0, 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function outlineWidthFor(style: ArtStylePreset, scalePx: number): number {
  const base =
    style.id === 'soft-anime-cel' ? 1.8 : style.id === 'semi-realistic-illustrated' ? 1.45 : style.id === 'editorial-realism' ? 0.65 : 1.05;
  return clamp(base * (scalePx / 220), 0.5, 2.8);
}

function strokeColorFor(style: ArtStylePreset, palette: RigPalette): string {
  if (style.id === 'soft-anime-cel') return '#1c1824';
  if (style.id === 'painterly-cozy') return shadeHex(palette.skinShade, 0.58);
  return shadeHex(palette.skinShade, 0.45);
}

/** Draw a tapered, anatomically contoured limb capsule between two joints with style shading. */
function drawContouredLimb(
  ctx: CanvasRenderingContext2D,
  bone: Rig2DBoneSegment,
  fill: string | CanvasPattern,
  shadeCol: string,
  outlineCol: string,
  outlineW: number,
  style: ArtStylePreset,
  belly = 0.14,
): void {
  const { start: a, end: b, radiusStart: r1, radiusEnd: r2 } = bone;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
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
  const c1 = pt(0.32, 1, belly * 1.6);
  const c2 = pt(0.72, 1, belly * 0.35);
  const p1 = pt(1, 1);
  const q0 = pt(1, -1);
  const d1 = pt(0.68, -1, belly * 0.9);
  const d2 = pt(0.28, -1, belly * 1.2);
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

  // Form shadow along the shadow edge
  const shadowDir = nx * 0.75 + ny * 0.65 >= 0 ? 1 : -1;
  const m0 = pt(0.12, shadowDir, -0.35);
  const m1 = pt(0.5, shadowDir, -0.25);
  const m2 = pt(0.88, shadowDir, -0.35);
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(m0.x, m0.y);
  ctx.quadraticCurveTo(m1.x, m1.y, m2.x, m2.y);
  ctx.strokeStyle = shadeCol;
  ctx.lineWidth = (r1 + r2) * (style.render.cel ? 0.58 : 0.48);
  ctx.lineCap = 'round';
  ctx.globalAlpha = style.render.cel ? 0.42 : 0.28;
  ctx.stroke();

  if (style.render.rimLight > 0) {
    const e0 = pt(0.18, shadowDir, -0.08);
    const e1 = pt(0.5, shadowDir, 0.02);
    const e2 = pt(0.82, shadowDir, -0.08);
    ctx.beginPath();
    ctx.moveTo(e0.x, e0.y);
    ctx.quadraticCurveTo(e1.x, e1.y, e2.x, e2.y);
    ctx.strokeStyle = style.render.rimColor;
    ctx.lineWidth = Math.max(0.8, outlineW * 0.75);
    ctx.globalAlpha = style.render.rimLight * 0.48;
    ctx.stroke();
  }
  ctx.restore();

  if (outlineW > 0.1) {
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }
}

function drawHand(
  ctx: CanvasRenderingContext2D,
  wrist: Rig2DPoint,
  elbow: Rig2DPoint,
  radius: number,
  fill: string | CanvasPattern,
  outlineCol: string,
  outlineW: number,
): void {
  const ang = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
  ctx.save();
  ctx.translate(wrist.x, wrist.y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.ellipse(radius * 1.05, 0, radius * 1.45, radius * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = outlineW * 0.85;
  ctx.stroke();
  ctx.restore();
}

function drawFoot(
  ctx: CanvasRenderingContext2D,
  ankle: Rig2DPoint,
  facingSign: number,
  radius: number,
  palette: RigPalette,
  outlineCol: string,
  outlineW: number,
): void {
  const barefoot = palette.dressState === 'uncensored' || palette.dressState === 'basewear' || palette.shoeStyle === 'barefoot';
  ctx.save();
  ctx.translate(ankle.x, ankle.y + radius * 0.35);
  ctx.beginPath();
  ctx.ellipse(facingSign * radius * 0.75, radius * 0.3, radius * 1.85, radius * 0.85, 0, 0, Math.PI * 2);
  ctx.fillStyle = barefoot ? palette.skin : palette.shoes;
  ctx.fill();
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = outlineW * 0.85;
  ctx.stroke();
  ctx.restore();
}

function drawTorsoAndPelvis(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  atlas: Rig2DAtlasPack | null,
  style: ArtStylePreset,
  outlineCol: string,
  outlineW: number,
  textured: boolean,
): void {
  const { joints, shoulderWidthPx, waistWidthPx, hipWidthPx } = frame;
  const wf = frame.anchors.torso.widthFactor;
  const shHalf = shoulderWidthPx * 0.5 * wf;
  const wHalf = waistWidthPx * 0.48 * wf;
  const hipHalf = hipWidthPx * 0.56 * wf;
  const skinFill: string | CanvasPattern = textured && atlas?.skinPattern ? atlas.skinPattern : palette.skin;

  // Neck
  drawContouredLimb(ctx, frame.bones.neck!, skinFill, palette.skinShade, outlineCol, outlineW * 0.85, style, 0.04);

  // Sculpted Torso + Pelvis silhouette
  const neckY = joints.neck.y;
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;
  const crotchY = hipY + hipHalf * 0.72;
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;

  ctx.beginPath();
  ctx.moveTo(cxN - shHalf * 0.92, shY);
  ctx.quadraticCurveTo(cxN, neckY + 2, cxN + shHalf * 0.92, shY);
  ctx.bezierCurveTo(cxW + shHalf * 0.95, lerp(shY, waistY, 0.55), cxW + wHalf, waistY, cxH + hipHalf, hipY);
  ctx.quadraticCurveTo(cxH + hipHalf * 0.88, crotchY, cxH, crotchY + hipHalf * 0.14);
  ctx.quadraticCurveTo(cxH - hipHalf * 0.88, crotchY, cxH - hipHalf, hipY);
  ctx.bezierCurveTo(cxW - wHalf, waistY, cxW - shHalf * 0.95, lerp(shY, waistY, 0.55), cxN - shHalf * 0.92, shY);
  ctx.closePath();

  ctx.fillStyle = skinFill;
  ctx.fill();

  // Torso shading & subtle anatomy contours (SFW clavicle & waist shadow)
  ctx.save();
  ctx.clip();
  const grad = ctx.createLinearGradient(cxH - hipHalf, shY, cxH + hipHalf, hipY);
  grad.addColorStop(0, 'rgba(255,255,255,0.12)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0)');
  grad.addColorStop(1, palette.skinShade);
  ctx.globalAlpha = style.render.cel ? 0.36 : 0.28;
  ctx.fillStyle = grad;
  ctx.fillRect(cxH - hipHalf * 1.6, shY - 8, hipHalf * 3.2, crotchY - shY + 24);

  // Subtle flush glow on upper chest when exerted / flushed
  if (frame.face.flush > 0.08 && !frame.isBackView) {
    ctx.globalAlpha = frame.face.flush * 0.22;
    ctx.fillStyle = '#e06678';
    ctx.beginPath();
    ctx.ellipse(joints.chest.x, joints.chest.y, shHalf * 0.72, (waistY - shY) * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = outlineW;
  ctx.stroke();

  // Subtle SFW chest silhouette contour when front/three-quarter and medium/full chestStyle (clothed or basewear)
  if (!frame.isBackView && palette.dressState !== 'uncensored') {
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    if (cs === 'full' || cs === 'medium' || cs === 'subtle') {
      const drop = (cs === 'full' ? 0.28 : cs === 'medium' ? 0.2 : 0.13) * shoulderWidthPx;
      ctx.save();
      ctx.strokeStyle = palette.skinShade;
      ctx.lineWidth = outlineW * 0.85;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(frame.anchors.chestL.x - shHalf * 0.26, frame.anchors.chestL.y + drop * 0.2);
      ctx.quadraticCurveTo(
        frame.anchors.chestL.x,
        frame.anchors.chestL.y + drop,
        frame.anchors.chestL.x + shHalf * 0.26,
        frame.anchors.chestL.y + drop * 0.15,
      );
      ctx.moveTo(frame.anchors.chestR.x - shHalf * 0.26, frame.anchors.chestR.y + drop * 0.15);
      ctx.quadraticCurveTo(
        frame.anchors.chestR.x,
        frame.anchors.chestR.y + drop,
        frame.anchors.chestR.x + shHalf * 0.26,
        frame.anchors.chestR.y + drop * 0.2,
      );
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawClothing(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  atlas: Rig2DAtlasPack | null,
  style: ArtStylePreset,
  outlineCol: string,
  outlineW: number,
  textured: boolean,
): void {
  if (palette.dressState === 'uncensored') return;
  const { joints, shoulderWidthPx, waistWidthPx, hipWidthPx } = frame;
  const wf = frame.anchors.torso.widthFactor;
  const shHalf = shoulderWidthPx * 0.52 * wf;
  const wHalf = waistWidthPx * 0.52 * wf;
  const hipHalf = hipWidthPx * 0.6 * wf;
  const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const waistY = joints.spine.y;
  const hipY = joints.hips.y;
  const crotchY = hipY + hipHalf * 0.78;
  const cxN = joints.neck.x;
  const cxW = joints.spine.x;
  const cxH = joints.hips.x;

  const isBasewear = palette.dressState === 'basewear';
  const topFill: string | CanvasPattern = isBasewear ? '#2b3040' : textured && atlas?.topPattern ? atlas.topPattern : palette.top;
  const botFill: string | CanvasPattern = isBasewear ? '#232838' : textured && atlas?.bottomPattern ? atlas.bottomPattern : palette.bottom;

  // Lower garment (briefs in basewear, pants/shorts/skirt in clothed)
  ctx.save();
  if (isBasewear) {
    ctx.beginPath();
    ctx.moveTo(cxH - hipHalf * 0.96, hipY - hipHalf * 0.18);
    ctx.lineTo(cxH + hipHalf * 0.96, hipY - hipHalf * 0.18);
    ctx.quadraticCurveTo(cxH + hipHalf * 0.65, crotchY * 0.98, cxH, crotchY + hipHalf * 0.1);
    ctx.quadraticCurveTo(cxH - hipHalf * 0.65, crotchY * 0.98, cxH - hipHalf * 0.96, hipY - hipHalf * 0.18);
    ctx.closePath();
    ctx.fillStyle = botFill;
    ctx.fill();
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = outlineW * 0.9;
    ctx.stroke();
  } else {
    const botStyle = (palette.bottomStyle ?? 'jeans').toLowerCase();
    const isSkirt = botStyle.includes('skirt');
    const isShorts = botStyle.includes('short');
    if (isSkirt) {
      const hemY = lerp(hipY, (joints.lKnee.y + joints.rKnee.y) * 0.5, 0.78);
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 0.96, lerp(waistY, hipY, 0.45));
      ctx.lineTo(cxW + wHalf * 0.96, lerp(waistY, hipY, 0.45));
      ctx.lineTo(cxH + hipHalf * 1.42, hemY);
      ctx.quadraticCurveTo(cxH, hemY + 5, cxH - hipHalf * 1.42, hemY);
      ctx.closePath();
      ctx.fillStyle = botFill;
      ctx.fill();
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = outlineW;
      ctx.stroke();
    } else {
      // Pelvic waist block + leg sleeves
      ctx.beginPath();
      ctx.moveTo(cxW - wHalf * 0.95, lerp(waistY, hipY, 0.5));
      ctx.lineTo(cxW + wHalf * 0.95, lerp(waistY, hipY, 0.5));
      ctx.lineTo(cxH + hipHalf * 1.04, hipY + hipHalf * 0.35);
      ctx.lineTo(cxH - hipHalf * 1.04, hipY + hipHalf * 0.35);
      ctx.closePath();
      ctx.fillStyle = botFill;
      ctx.fill();
      const legScale = isShorts ? 0.46 : 1;
      for (const side of ['l', 'r'] as const) {
        const thigh = frame.bones[`${side}Thigh`]!;
        const shin = frame.bones[`${side}Shin`]!;
        const shortEnd: Rig2DPoint = {
          x: lerp(thigh.start.x, thigh.end.x, legScale),
          y: lerp(thigh.start.y, thigh.end.y, legScale),
          z: thigh.end.z,
        };
        drawContouredLimb(
          ctx,
          { ...thigh, end: isShorts ? shortEnd : thigh.end, radiusStart: thigh.radiusStart * 1.12, radiusEnd: thigh.radiusEnd * 1.1 },
          botFill,
          palette.bottomShade ?? shadeHex(palette.bottom, 0.72),
          outlineCol,
          outlineW * 0.9,
          style,
          0.06,
        );
        if (!isShorts) {
          drawContouredLimb(
            ctx,
            { ...shin, radiusStart: shin.radiusStart * 1.1, radiusEnd: shin.radiusEnd * 1.14 },
            botFill,
            palette.bottomShade ?? shadeHex(palette.bottom, 0.72),
            outlineCol,
            outlineW * 0.9,
            style,
            0.04,
          );
        }
      }
    }
  }

  // Upper garment (bandeau/top in basewear if chestStyle !== flat, or full top when clothed)
  if (isBasewear) {
    const cs = (palette.chestStyle ?? 'flat').toLowerCase();
    if (cs !== 'flat') {
      const bandTop = lerp(shY, waistY, 0.22);
      const bandBot = lerp(shY, waistY, 0.56);
      ctx.beginPath();
      ctx.rect(cxW - shHalf * 0.92, bandTop, shHalf * 1.84, bandBot - bandTop);
      ctx.fillStyle = topFill;
      ctx.fill();
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = outlineW * 0.85;
      ctx.stroke();
    }
  } else {
    const hemY = lerp(waistY, hipY, 0.72);
    ctx.beginPath();
    ctx.moveTo(cxN - shHalf * 0.96, shY - 1);
    ctx.quadraticCurveTo(cxN, joints.neck.y + 5, cxN + shHalf * 0.96, shY - 1);
    ctx.lineTo(cxW + wHalf * 1.08, hemY);
    ctx.quadraticCurveTo(cxW, hemY + 4, cxW - wHalf * 1.08, hemY);
    ctx.closePath();
    ctx.fillStyle = topFill;
    ctx.fill();
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = outlineW;
    ctx.stroke();

    // Accent collar / stripe
    ctx.beginPath();
    ctx.arc(cxN, joints.neck.y + 2, shHalf * 0.34, 0.15, Math.PI - 0.15);
    ctx.strokeStyle = palette.topAccent;
    ctx.lineWidth = Math.max(1.4, outlineW * 1.25);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBackHair(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  atlas: Rig2DAtlasPack | null,
  outlineCol: string,
  outlineW: number,
  textured: boolean,
): void {
  const style = (palette.hairStyle ?? 'short').toLowerCase();
  if (style === 'buzz' || style === 'short') return;
  const h = frame.joints.head;
  const r = frame.headRadiusPx;
  const fill: string | CanvasPattern = textured && atlas?.hairPattern ? atlas.hairPattern : palette.hair;

  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = outlineW;
  ctx.beginPath();
  if (style === 'long' || style === 'wavy') {
    const drop = style === 'long' ? r * 3.1 : r * 2.4;
    ctx.moveTo(h.x - r * 1.12, h.y - r * 0.3);
    ctx.quadraticCurveTo(h.x - r * 1.35, h.y + drop * 0.55, h.x - r * 0.95, h.y + drop);
    ctx.quadraticCurveTo(h.x, h.y + drop + r * 0.3, h.x + r * 0.95, h.y + drop);
    ctx.quadraticCurveTo(h.x + r * 1.35, h.y + drop * 0.55, h.x + r * 1.12, h.y - r * 0.3);
  } else if (style === 'bob' || style === 'curly') {
    const spread = style === 'curly' ? 1.35 : 1.18;
    ctx.ellipse(h.x, h.y + r * 0.35, r * spread, r * 1.32, 0, 0, Math.PI * 2);
  } else if (style === 'bun') {
    ctx.arc(h.x - frame.facingSign * r * 0.3, h.y - r * 1.12, r * 0.58, 0, Math.PI * 2);
  } else if (style === 'braids') {
    ctx.ellipse(h.x - r * 0.95, h.y + r * 1.3, r * 0.32, r * 1.35, 0.12, 0, Math.PI * 2);
    ctx.ellipse(h.x + r * 0.95, h.y + r * 1.3, r * 0.32, r * 1.35, -0.12, 0, Math.PI * 2);
  } else {
    ctx.ellipse(h.x, h.y + r * 0.1, r * 1.1, r * 1.15, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawHeadAndFace(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  atlas: Rig2DAtlasPack | null,
  style: ArtStylePreset,
  outlineCol: string,
  outlineW: number,
  textured: boolean,
): void {
  const h = frame.joints.head;
  const r = frame.headRadiusPx;
  const f = frame.face;
  const skinFill: string | CanvasPattern = textured && atlas?.skinPattern ? atlas.skinPattern : palette.skin;
  const hairFill: string | CanvasPattern = textured && atlas?.hairPattern ? atlas.hairPattern : palette.hair;

  // Head silhouette (oval with gentle chin taper)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(h.x - r * 0.92, h.y - r * 0.15);
  ctx.bezierCurveTo(h.x - r * 0.98, h.y - r * 1.08, h.x + r * 0.98, h.y - r * 1.08, h.x + r * 0.92, h.y - r * 0.15);
  ctx.bezierCurveTo(h.x + r * 0.88, h.y + r * 0.65, h.x + r * 0.36, h.y + r * 1.04, h.x, h.y + r * 1.08);
  ctx.bezierCurveTo(h.x - r * 0.36, h.y + r * 1.04, h.x - r * 0.88, h.y + r * 0.65, h.x - r * 0.92, h.y - r * 0.15);
  ctx.closePath();
  ctx.fillStyle = skinFill;
  ctx.fill();
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = outlineW;
  ctx.stroke();

  // If back view, cover head with hair cap and skip facial features.
  if (frame.isBackView) {
    ctx.beginPath();
    ctx.arc(h.x, h.y - r * 0.05, r * 1.04, 0, Math.PI * 2);
    ctx.fillStyle = hairFill;
    ctx.fill();
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = outlineW;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Facial features shift smoothly with yaw (front -> 3/4 -> side)
  const shiftX = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1) * r * 0.42;
  const eyeSpan = r * 0.36 * clamp(Math.abs(Math.cos(frame.viewYawRad)) + 0.3, 0.35, 1);
  const eyeY = h.y - r * 0.04;
  const eyeR = r * (style.id === 'soft-anime-cel' || style.id === 'semi-realistic-anime' ? 0.185 : 0.145);

  // Cheek blush / arousal flush
  if (f.blush > 0.08 || f.flush > 0.12) {
    ctx.save();
    ctx.fillStyle = '#eb6b81';
    ctx.globalAlpha = clamp(Math.max(f.blush * 0.42, f.flush * 0.32), 0, 0.55);
    ctx.beginPath();
    ctx.ellipse(h.x + shiftX - eyeSpan * 1.12, eyeY + r * 0.3, r * 0.24, r * 0.13, 0, 0, Math.PI * 2);
    ctx.ellipse(h.x + shiftX + eyeSpan * 1.12, eyeY + r * 0.3, r * 0.24, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Eyes (with live blink, gaze tracking, wideEyes & eyeSquint)
  const drawEye = (ex: number, blink: number) => {
    const openH = eyeR * clamp((1 - blink) * (1 + f.wideEyes * 0.25 - f.eyeSquint * 0.3), 0.06, 1.3);
    if (openH < eyeR * 0.16) {
      // Closed lash curve
      ctx.beginPath();
      ctx.moveTo(ex - eyeR * 1.05, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + eyeR * 0.45, ex + eyeR * 1.05, eyeY);
      ctx.strokeStyle = '#1e1924';
      ctx.lineWidth = Math.max(1.2, outlineW * 1.1);
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeR * 1.06, openH, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fbfbfe';
    ctx.fill();

    // Iris + pupil
    const gx = ex + f.gazeX * eyeR * 0.42;
    const gy = eyeY + f.gazeY * openH * 0.35;
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.arc(gx, gy, eyeR * 0.68, 0, Math.PI * 2);
    ctx.fillStyle = palette.eyeColor ?? '#4d6b8a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx, gy, eyeR * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#14131c';
    ctx.fill();
    // Specular catchlight
    ctx.beginPath();
    ctx.arc(gx - eyeR * 0.22, gy - eyeR * 0.22, eyeR * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // Upper lash line
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeR * 1.08, openH, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.strokeStyle = '#1a1622';
    ctx.lineWidth = Math.max(1.3, outlineW * 1.25);
    ctx.stroke();
  };

  drawEye(h.x + shiftX - eyeSpan, f.blinkR);
  if (!frame.isSideView || Math.abs(Math.cos(frame.viewYawRad)) > 0.22) {
    drawEye(h.x + shiftX + eyeSpan, f.blinkL);
  }

  // Eyebrows
  const browLift = -f.browsUp * r * 0.14 + f.browsFurrow * r * 0.1;
  ctx.strokeStyle = shadeHex(palette.hair, 0.78);
  ctx.lineWidth = Math.max(1.1, outlineW * 1.05);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(h.x + shiftX - eyeSpan - eyeR * 1.0, eyeY - eyeR * 1.55 + browLift);
  ctx.quadraticCurveTo(
    h.x + shiftX - eyeSpan,
    eyeY - eyeR * 1.82 + browLift,
    h.x + shiftX - eyeSpan + eyeR * 0.9,
    eyeY - eyeR * 1.48 + browLift + f.browsFurrow * r * 0.08,
  );
  ctx.moveTo(h.x + shiftX + eyeSpan - eyeR * 0.9, eyeY - eyeR * 1.48 + browLift + f.browsFurrow * r * 0.08);
  ctx.quadraticCurveTo(h.x + shiftX + eyeSpan, eyeY - eyeR * 1.82 + browLift, h.x + shiftX + eyeSpan + eyeR * 1.0, eyeY - eyeR * 1.55 + browLift);
  ctx.stroke();

  // Nose subtle line
  ctx.beginPath();
  ctx.moveTo(h.x + shiftX * 1.15, eyeY + r * 0.12);
  ctx.lineTo(h.x + shiftX * 1.22 + frame.facingSign * r * 0.06, eyeY + r * 0.34);
  ctx.strokeStyle = palette.skinShade;
  ctx.lineWidth = Math.max(0.85, outlineW * 0.8);
  ctx.stroke();

  // Mouth (jawOpen, lipPart, smile/frown/pout, live tongue protrusion & lift)
  const mx = h.x + shiftX * 1.05;
  const my = h.y + r * 0.52;
  const mouthW = r * (0.34 * (1 - f.pout * 0.38));
  const openY = r * (0.04 + f.jawOpen * 0.24 + f.lipPart * 0.12);
  const curve = (f.smile - f.frown) * r * 0.16;

  if (f.jawOpen > 0.12 || f.lipPart > 0.16) {
    ctx.beginPath();
    ctx.ellipse(mx, my + openY * 0.35, mouthW, openY, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#5c1e2a';
    ctx.fill();
    ctx.strokeStyle = '#c46a74';
    ctx.lineWidth = Math.max(1, outlineW * 0.9);
    ctx.stroke();

    // Tongue (visible inside mouth or protruding during lick/oral actions)
    if (f.tongueOut > 0.05 || f.jawOpen > 0.28) {
      const tExt = r * (0.14 + f.tongueOut * 0.34);
      const tLift = -f.tongueLift * r * 0.16;
      ctx.beginPath();
      ctx.ellipse(mx + shiftX * 0.15, my + openY * 0.65 + tExt * 0.35 + tLift, mouthW * 0.68, tExt * 0.65, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#e57b8d';
      ctx.fill();
      ctx.strokeStyle = '#b44f62';
      ctx.lineWidth = Math.max(0.7, outlineW * 0.65);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(mx - mouthW, my);
    ctx.quadraticCurveTo(mx, my + curve, mx + mouthW, my);
    ctx.strokeStyle = '#9c4c58';
    ctx.lineWidth = Math.max(1.25, outlineW * 1.1);
    ctx.stroke();
  }

  // Front hair crown & bangs
  ctx.beginPath();
  ctx.arc(h.x, h.y - r * 0.12, r * 1.04, Math.PI * 0.96, Math.PI * 2.04);
  ctx.quadraticCurveTo(h.x + r * 0.35, h.y - r * 0.32, h.x - r * 0.1, h.y - r * 0.56);
  ctx.quadraticCurveTo(h.x - r * 0.65, h.y - r * 0.3, h.x - r * 1.04, h.y - r * 0.12);
  ctx.closePath();
  ctx.fillStyle = hairFill;
  ctx.fill();
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = outlineW;
  ctx.stroke();

  // Hair angel-ring highlight for anime / illustrated styles
  if (style.id === 'semi-realistic-anime' || style.id === 'soft-anime-cel' || style.id === 'semi-realistic-illustrated') {
    ctx.beginPath();
    ctx.arc(h.x, h.y - r * 0.28, r * 0.72, Math.PI * 1.18, Math.PI * 1.82);
    ctx.strokeStyle = palette.hairHighlight ?? 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(1.6, r * 0.12);
    ctx.globalAlpha = style.id === 'semi-realistic-anime' ? 0.58 : 0.36;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawSkeletonOverlay(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame): void {
  ctx.save();
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  const colors = ['#f97316', '#facc15', '#4ade80', '#38bdf8', '#c084fc', '#f472b6'];
  let i = 0;
  for (const bone of Object.values(frame.bones)) {
    ctx.strokeStyle = colors[i++ % colors.length]!;
    ctx.beginPath();
    ctx.moveTo(bone.start.x, bone.start.y);
    ctx.lineTo(bone.end.x, bone.end.y);
    ctx.stroke();
  }
  for (const pt of Object.values(frame.joints)) {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function invokeAttachmentHooks(hooks: readonly Rig2DAttachmentHook[], slot: Rig2DAttachmentSlot, ctxObj: Rig2DAttachmentContext): number {
  let ran = 0;
  for (const hook of hooks) {
    try {
      hook.draw(slot, ctxObj);
      ran += 1;
    } catch {
      // Never break rendering if an external add-on hook throws.
    }
  }
  return ran;
}

function renderSingleActor(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  partnerFrame: Rig2DActorFrame | null,
  actor: Rig2DPuppetActorInput,
  partner: Rig2DPuppetActorInput | null,
  style: ArtStylePreset,
  elapsedSeconds: number,
  textured: boolean,
  pairActionId: string | null,
  pairPhase: number,
  hooks: readonly Rig2DAttachmentHook[],
): number {
  const palette = actor.palette;
  const atlas = textured ? getOrBakeRig2DAtlas(ctx, palette, style) : null;
  const outlineW = outlineWidthFor(style, frame.scalePx);
  const outlineCol = strokeColorFor(style, palette);
  const skinFill: string | CanvasPattern = textured && atlas?.skinPattern ? atlas.skinPattern : palette.skin;

  const hookCtx: Rig2DAttachmentContext = {
    ctx,
    frame,
    partnerFrame,
    palette,
    partnerPalette: partner?.palette ?? null,
    style,
    customAnatomy: palette.customAnatomy,
    partnerCustomAnatomy: partner?.palette.customAnatomy,
    dressState: palette.dressState ?? 'clothed',
    partnerDressState: partner?.palette.dressState,
    actorAge: actor.actorAge ?? palette.age,
    partnerAge: partner?.actorAge ?? partner?.palette.age,
    elapsedSeconds,
    viewAngle: frame.viewAngle,
    viewYawRad: frame.viewYawRad,
    scalePx: frame.scalePx,
    animationState: actor.animationState,
    oralState: actor.oralState,
    pairActionId,
    pairPhase,
  };

  let hookCalls = 0;
  const isLeftFront = frame.joints.lShoulder.z >= frame.joints.rShoulder.z;
  const backSide = isLeftFront ? 'r' : 'l';
  const frontSide = isLeftFront ? 'l' : 'r';

  const drawArm = (side: 'l' | 'r') => {
    const upper = frame.bones[`${side}UpperArm`]!;
    const fore = frame.bones[`${side}ForeArm`]!;
    drawContouredLimb(ctx, upper, skinFill, palette.skinShade, outlineCol, outlineW, style, 0.13);
    drawContouredLimb(ctx, fore, skinFill, palette.skinShade, outlineCol, outlineW, style, 0.1);
    drawHand(ctx, fore.end, fore.start, fore.radiusEnd * 1.15, skinFill, outlineCol, outlineW);
  };

  const drawLeg = (side: 'l' | 'r') => {
    const thigh = frame.bones[`${side}Thigh`]!;
    const shin = frame.bones[`${side}Shin`]!;
    drawContouredLimb(ctx, thigh, skinFill, palette.skinShade, outlineCol, outlineW, style, 0.16);
    drawContouredLimb(ctx, shin, skinFill, palette.skinShade, outlineCol, outlineW, style, 0.13);
    drawFoot(ctx, shin.end, frame.facingSign, shin.radiusEnd * 1.1, palette, outlineCol, outlineW);
  };

  // Floor shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(frame.joints.hips.x, Math.max(frame.joints.lAnkle.y, frame.joints.rAnkle.y) + 7, frame.hipWidthPx * 0.9, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  hookCalls += invokeAttachmentHooks(hooks, 'behind-body', hookCtx);

  for (const part of frame.drawOrder) {
    switch (part) {
      case 'back-hair':
        drawBackHair(ctx, frame, palette, atlas, outlineCol, outlineW, textured);
        break;
      case 'back-arm':
        drawArm(backSide);
        break;
      case 'back-leg':
        drawLeg(backSide);
        break;
      case 'torso':
        hookCalls += invokeAttachmentHooks(hooks, 'under-clothes', hookCtx);
        drawTorsoAndPelvis(ctx, frame, palette, atlas, style, outlineCol, outlineW, textured);
        hookCalls += invokeAttachmentHooks(hooks, 'over-torso', hookCtx);
        break;
      case 'pelvis':
        hookCalls += invokeAttachmentHooks(hooks, 'over-pelvis', hookCtx);
        drawClothing(ctx, frame, palette, atlas, style, outlineCol, outlineW, textured);
        hookCalls += invokeAttachmentHooks(hooks, 'over-clothes', hookCtx);
        break;
      case 'front-leg':
        drawLeg(frontSide);
        break;
      case 'head':
        drawHeadAndFace(ctx, frame, palette, atlas, style, outlineCol, outlineW, textured);
        hookCalls += invokeAttachmentHooks(hooks, 'over-head', hookCtx);
        break;
      case 'front-arm':
        drawArm(frontSide);
        break;
    }
  }

  return hookCalls;
}

/**
 * Apply camera preset framing transform so bust/face/mouth/lower/perineal/rear zoom
 * directly onto the relevant anatomical region of the 2D skeletal puppet.
 */
function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  width: number,
  height: number,
  cameraMode: Rig2DStageRenderOptions['cameraMode'],
  hasCompanion: boolean,
): void {
  if (hasCompanion || !cameraMode || cameraMode === 'full' || cameraMode === 'profile') return;
  let cx = frame.joints.spine.x;
  let cy = frame.joints.spine.y;
  let zoom = 1;

  if (cameraMode === 'bust') {
    cx = frame.joints.neck.x;
    cy = lerp(frame.joints.head.y, frame.joints.chest.y, 0.45);
    zoom = 1.95;
  } else if (cameraMode === 'face' || cameraMode === 'mouth') {
    cx = frame.joints.head.x;
    cy = cameraMode === 'mouth' ? frame.anchors.mouth.y : frame.joints.head.y;
    zoom = cameraMode === 'mouth' ? 3.2 : 2.55;
  } else if (cameraMode === 'upper' || cameraMode === 'hands') {
    cx = frame.joints.chest.x;
    cy = lerp(frame.joints.head.y, frame.joints.hips.y, 0.48);
    zoom = 1.55;
  } else if (cameraMode === 'lower' || cameraMode === 'perineal' || cameraMode === 'rear' || String(cameraMode).startsWith('port-')) {
    cx = frame.anchors.pelvis.x;
    cy = frame.anchors.lowerCenter.y;
    zoom = cameraMode === 'perineal' || String(cameraMode).startsWith('port-') ? 2.45 : 1.95;
  }

  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
}

/**
 * Render a full 1-actor or 2-actor 2D skeletal puppet stage frame onto a Canvas 2D context.
 */
export function renderRig2DStage(ctx: CanvasRenderingContext2D, opts: Rig2DStageRenderOptions): Rig2DStageRenderResult {
  const {
    width,
    height,
    style,
    primary,
    companion = null,
    cameraMode = 'full',
    elapsedSeconds = 0,
    accent = '#4ade80',
    showSkeleton = false,
    texturedMode = true,
    modAnimations,
    pairActionId = null,
    pairPhase = 0,
    backdropColor = null,
  } = opts;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Studio gradient backdrop harmonized with active art style
  const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.18, 8, width * 0.5, height * 0.55, Math.max(width, height) * 0.78);
  bgGrad.addColorStop(0, backdropColor ?? gradeHex('#222638', style.render));
  bgGrad.addColorStop(1, gradeHex('#0e1018', style.render));
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle accent floor glow
  const floorY = height * 0.87;
  const floorGrad = ctx.createLinearGradient(0, floorY - 12, 0, height);
  floorGrad.addColorStop(0, 'rgba(255,255,255,0.05)');
  floorGrad.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY - 6, width, height - floorY + 6);

  const hasCompanion = !!companion;
  const figureH = height * (hasCompanion ? 0.78 : 0.82);

  const primaryFrame = evaluateRig2DFrame({
    actorId: primary.actorId ?? 'player',
    pose: primary.pose,
    palette: primary.palette,
    stageWidth: width,
    stageHeight: height,
    centerX: hasCompanion ? width * (pairActionId ? 0.44 : 0.34) : width * 0.5,
    groundY: height * 0.91,
    figureHeightPx: figureH,
    viewAngle: primary.viewAngle ?? (cameraMode === 'rear' ? 'back' : cameraMode === 'profile' ? 'side' : undefined),
    yawDeg: primary.yawDeg,
    flipX: primary.flipX ?? false,
    elapsedSeconds,
    animationState: primary.animationState,
    oralState: primary.oralState,
    expressionOverride: primary.expressionOverride,
    modAnimations,
    liveJoints3D: primary.liveJoints3D,
  });

  const companionFrame = companion
    ? evaluateRig2DFrame({
        actorId: companion.actorId ?? 'companion',
        pose: companion.pose,
        palette: companion.palette,
        stageWidth: width,
        stageHeight: height,
        centerX: width * (pairActionId ? 0.56 : 0.66),
        groundY: height * 0.91,
        figureHeightPx: figureH,
        viewAngle: companion.viewAngle ?? 'three-quarter',
        yawDeg: companion.yawDeg,
        flipX: companion.flipX ?? true,
        elapsedSeconds,
        animationState: companion.animationState,
        oralState: companion.oralState,
        expressionOverride: companion.expressionOverride,
        modAnimations,
        liveJoints3D: companion.liveJoints3D,
      })
    : null;

  ctx.save();
  applyCameraTransform(ctx, primaryFrame, width, height, cameraMode, hasCompanion);

  const primaryHooks = rig2DAttachmentHooksOf({ actorAge: primary.actorAge ?? primary.palette.age });
  let hooksExecuted = 0;

  if (companion && companionFrame) {
    const compHooks = rig2DAttachmentHooksOf({ actorAge: companion.actorAge ?? companion.palette.age });
    hooksExecuted += renderSingleActor(
      ctx,
      companionFrame,
      primaryFrame,
      companion,
      primary,
      style,
      elapsedSeconds,
      texturedMode,
      pairActionId,
      pairPhase,
      compHooks,
    );

    // Pair-between slot for depth-interleaved two-actor interactions
    const betweenCtx: Rig2DAttachmentContext = {
      ctx,
      frame: primaryFrame,
      partnerFrame: companionFrame,
      palette: primary.palette,
      partnerPalette: companion.palette,
      style,
      customAnatomy: primary.palette.customAnatomy,
      partnerCustomAnatomy: companion.palette.customAnatomy,
      dressState: primary.palette.dressState ?? 'clothed',
      partnerDressState: companion.palette.dressState ?? 'clothed',
      actorAge: primary.actorAge ?? primary.palette.age,
      partnerAge: companion.actorAge ?? companion.palette.age,
      elapsedSeconds,
      viewAngle: primaryFrame.viewAngle,
      viewYawRad: primaryFrame.viewYawRad,
      scalePx: primaryFrame.scalePx,
      animationState: primary.animationState,
      oralState: primary.oralState,
      pairActionId,
      pairPhase,
    };
    hooksExecuted += invokeAttachmentHooks(primaryHooks, 'pair-between', betweenCtx);

    hooksExecuted += renderSingleActor(
      ctx,
      primaryFrame,
      companionFrame,
      primary,
      companion,
      style,
      elapsedSeconds,
      texturedMode,
      pairActionId,
      pairPhase,
      primaryHooks,
    );
    hooksExecuted += invokeAttachmentHooks(primaryHooks, 'pair-foreground', betweenCtx);
  } else {
    hooksExecuted += renderSingleActor(
      ctx,
      primaryFrame,
      null,
      primary,
      null,
      style,
      elapsedSeconds,
      texturedMode,
      pairActionId,
      pairPhase,
      primaryHooks,
    );
  }

  if (showSkeleton) {
    drawSkeletonOverlay(ctx, primaryFrame);
    if (companionFrame) drawSkeletonOverlay(ctx, companionFrame);
  }

  ctx.restore();

  // Subtle actor name pills
  const drawTag = (label: string | undefined, frame: Rig2DActorFrame) => {
    if (!label) return;
    ctx.save();
    const tx = clamp(frame.joints.head.x, 42, width - 42);
    const ty = Math.max(16, frame.joints.head.y - frame.headRadiusPx - 14);
    const text = label.slice(0, 16);
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    const tw = Math.max(46, ctx.measureText(text).width + 14);
    ctx.fillStyle = 'rgba(14, 16, 24, 0.78)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect?.(tx - tw / 2, ty - 8, tw, 16, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f1ece2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, tx, ty + 0.5);
    ctx.restore();
  };
  if (hasCompanion) {
    drawTag(primary.label, primaryFrame);
    if (companionFrame) drawTag(companion?.label, companionFrame);
  }

  ctx.restore();
  return { primaryFrame, companionFrame, hooksExecuted };
}
