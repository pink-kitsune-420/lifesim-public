// Modern Anime & Multi-Style 2D Skeletal Puppet Renderer (HTML5 Canvas 2D).
// Orchestrates illustration-grade anime face, layered hair, multi-angle sculpted body,
// clothing, live game health/physique visual cues, 4 representation modes, and modular
// Rig2DAttachmentHook slots at 60 FPS for solo and two-actor pair scenes.

import { gradeHex, type ArtStylePreset, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import type { FullAnimationInput, JointWorldMap, Rig3DCameraPreset } from '../rig3d/rig3d-types';
import type { OralAnimationInput } from '../rig3d/oral-anatomy';
import type { Rig3DAnimationHook } from '../rig3d/mod-hooks';
import { getOrBakeRig2DAtlas } from './rig2d-atlas-baker';
import { rig2DAttachmentHooksOf, type Rig2DAttachmentContext, type Rig2DAttachmentHook, type Rig2DAttachmentSlot } from './mod-hooks';
import {
  evaluateRig2DFrame,
  type Rig2DActorFrame,
  type Rig2DPosePresetId,
  type Rig2DRepresentationMode,
  type Rig2DViewAngle,
} from './rig2d-skeleton';
import { clamp, lerp } from './anime-style-helpers';
import { drawAnimeHeadAndFace } from './anime-face-2d';
import { drawAnimeBackHair, drawAnimeFrontHair } from './anime-hair-2d';
import { drawAnimeFoot, drawAnimeHand, drawAnimeLimb, drawAnimeTorsoAndPelvis, drawFlowAuraFx, drawLimbBodyHair2D } from './anime-anatomy-2d';
import { drawAnimeArmSleeve, drawAnimeClothing, drawAnimeLegGarment } from './anime-clothing-2d';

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
  representationMode?: Rig2DRepresentationMode;
  posePreset?: Rig2DPosePresetId;
  showVitalsFx?: boolean;
  userPanX?: number;
  userPanY?: number;
  userZoom?: number;
  elapsedSeconds?: number;
  accent?: string;
  showSkeleton?: boolean;
  texturedMode?: boolean;
  modAnimations?: readonly Rig3DAnimationHook[];
  pairActionId?: string | null;
  pairPermitted?: boolean;
  pairPhase?: number;
  backdropColor?: string | null;
}

export interface Rig2DStageRenderResult {
  primaryFrame: Rig2DActorFrame;
  companionFrame: Rig2DActorFrame | null;
  hooksExecuted: number;
}

function drawSkeletonOverlay(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame): void {
  ctx.save();
  ctx.lineWidth = 2.1;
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
    ctx.arc(pt.x, pt.y, 3.0, 0, Math.PI * 2);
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
  useHybridTex: boolean,
  accent: string,
  pairActionId: string | null,
  pairPhase: number,
  hooks: readonly Rig2DAttachmentHook[],
): number {
  const palette = actor.palette;
  const atlas = useHybridTex ? getOrBakeRig2DAtlas(ctx, palette, style) : null;
  const skinBase = gradeHex(palette.skin, style.render);
  const hairBase = gradeHex(palette.hair, style.render);
  const topBase = gradeHex(palette.top, style.render);
  const botBase = gradeHex(palette.bottom, style.render);

  const skinFill: string | CanvasPattern = useHybridTex && atlas?.skinPattern ? atlas.skinPattern : skinBase;
  const hairFill: string | CanvasPattern = useHybridTex && atlas?.hairPattern ? atlas.hairPattern : hairBase;
  const topFill: string | CanvasPattern = useHybridTex && atlas?.topPattern ? atlas.topPattern : topBase;
  const botFill: string | CanvasPattern = useHybridTex && atlas?.bottomPattern ? atlas.bottomPattern : botBase;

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
    drawAnimeLimb(ctx, upper, skinFill, skinBase, style, frame.scalePx, 0.12 + frame.vitals.deltScale * 0.05, true, true);
    drawAnimeLimb(ctx, fore, skinFill, skinBase, style, frame.scalePx, 0.09, true, true);
    if (palette.dressState !== 'clothed' || palette.topStyle === 'tank' || palette.topStyle === 'tee') {
      drawLimbBodyHair2D(ctx, fore, palette, 'arms', 0.09);
    }
    drawAnimeArmSleeve(ctx, frame, side, palette, topFill, style);
    drawAnimeHand(ctx, fore.end, fore.start, fore.radiusEnd * 1.05, skinFill, palette, style, frame.scalePx, side === 'l' ? 1 : -1);
  };

  const drawLeg = (side: 'l' | 'r') => {
    const thigh = frame.bones[`${side}Thigh`]!;
    const shin = frame.bones[`${side}Shin`]!;
    drawAnimeLimb(ctx, thigh, skinFill, skinBase, style, frame.scalePx, 0.15 + frame.vitals.quadScale * 0.05, true, true);
    drawAnimeLimb(ctx, shin, skinFill, skinBase, style, frame.scalePx, 0.12, true, true);
    if (palette.dressState !== 'clothed' || palette.bottomStyle === 'shorts' || palette.bottomStyle === 'skirt') {
      drawLimbBodyHair2D(ctx, shin, palette, 'legs', 0.12);
    }
    drawAnimeLegGarment(ctx, frame, side, palette, botFill, style);
    drawAnimeFoot(ctx, shin.end, frame.facingSign, shin.radiusEnd * 1.0, palette, style, frame.scalePx);
  };

  // Soft floor contact shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.ellipse(frame.joints.hips.x, Math.max(frame.joints.lAnkle.y, frame.joints.rAnkle.y) + 6, frame.hipWidthPx * 0.92, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawFlowAuraFx(ctx, frame, accent);
  hookCalls += invokeAttachmentHooks(hooks, 'behind-body', hookCtx);

  for (const part of frame.drawOrder) {
    switch (part) {
      case 'back-hair':
        drawAnimeBackHair(ctx, frame, palette, hairFill, style);
        break;
      case 'back-arm':
        drawArm(backSide);
        break;
      case 'back-leg':
        drawLeg(backSide);
        break;
      case 'torso':
        hookCalls += invokeAttachmentHooks(hooks, 'under-clothes', hookCtx);
        drawAnimeTorsoAndPelvis(ctx, frame, palette, skinFill, style);
        hookCalls += invokeAttachmentHooks(hooks, 'over-torso', hookCtx);
        break;
      case 'pelvis':
        hookCalls += invokeAttachmentHooks(hooks, 'over-pelvis', hookCtx);
        drawAnimeClothing(ctx, frame, palette, topFill, botFill, style);
        hookCalls += invokeAttachmentHooks(hooks, 'over-clothes', hookCtx);
        break;
      case 'front-leg':
        drawLeg(frontSide);
        break;
      case 'head':
        drawAnimeHeadAndFace(ctx, frame, palette, skinFill, style);
        drawAnimeFrontHair(ctx, frame, palette, hairFill, style);
        hookCalls += invokeAttachmentHooks(hooks, 'over-head', hookCtx);
        break;
      case 'front-arm':
        drawArm(frontSide);
        break;
    }
  }

  return hookCalls;
}

function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  width: number,
  height: number,
  cameraMode: Rig2DStageRenderOptions['cameraMode'],
  representationMode: Rig2DRepresentationMode,
  hasCompanion: boolean,
  userPanX = 0,
  userPanY = 0,
  userZoom = 1,
): void {
  const effectiveCam = representationMode === 'vn-portrait' && (!cameraMode || cameraMode === 'full') ? 'bust' : cameraMode;
  let cx = width * 0.5;
  let cy = height * 0.5;
  let zoom = 1;

  if (!hasCompanion && effectiveCam && effectiveCam !== 'full' && effectiveCam !== 'profile') {
    if (effectiveCam === 'bust') {
      cx = frame.joints.neck.x;
      cy = lerp(frame.joints.head.y, frame.joints.chest.y, representationMode === 'vn-portrait' ? 0.58 : 0.45);
      zoom = representationMode === 'vn-portrait' ? 1.85 : 1.95;
    } else if (effectiveCam === 'face' || effectiveCam === 'mouth') {
      cx = frame.joints.head.x;
      cy = effectiveCam === 'mouth' ? frame.anchors.mouth.y : frame.joints.head.y;
      zoom = effectiveCam === 'mouth' ? 3.15 : 2.48;
    } else if (effectiveCam === 'upper' || effectiveCam === 'hands') {
      cx = frame.joints.chest.x;
      cy = lerp(frame.joints.head.y, frame.joints.hips.y, 0.48);
      zoom = 1.55;
    } else if (effectiveCam === 'lower' || effectiveCam === 'perineal' || effectiveCam === 'rear' || String(effectiveCam).startsWith('port-')) {
      cx = frame.anchors.pelvis.x;
      cy = frame.anchors.lowerCenter.y;
      zoom = effectiveCam === 'perineal' || String(effectiveCam).startsWith('port-') ? 2.45 : 1.95;
    }
  }

  const totalZoom = clamp(zoom * userZoom, 0.55, 6);
  ctx.translate(width * 0.5 + userPanX, height * 0.5 + userPanY);
  ctx.scale(totalZoom, totalZoom);
  ctx.translate(-cx, -cy);
}

export function paintRig2DStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: ArtStylePreset,
  backdropColor?: string | null,
): void {
  // Style-harmonized studio gradient backdrop
  const topTint =
    style.render.backdrop === 'painterly'
      ? '#2f221b'
      : style.render.backdrop === 'editorial'
        ? '#141720'
        : style.render.backdrop === 'sunlit'
          ? '#1c2438'
          : '#231d36';
  const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.16, 8, width * 0.5, height * 0.58, Math.max(width, height) * 0.78);
  bgGrad.addColorStop(0, backdropColor ?? gradeHex(topTint, style.render));
  bgGrad.addColorStop(1, gradeHex('#0d0f17', style.render));
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle floor plane gradient
  const floorY = height * 0.87;
  const floorGrad = ctx.createLinearGradient(0, floorY - 10, 0, height);
  floorGrad.addColorStop(0, 'rgba(255,255,255,0.045)');
  floorGrad.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY - 6, width, height - floorY + 6);
}

/**
 * Render a full 1-actor or 2-actor illustrated 2D skeletal puppet stage frame onto a Canvas 2D context.
 */
export function renderRig2DStage(ctx: CanvasRenderingContext2D, opts: Rig2DStageRenderOptions): Rig2DStageRenderResult {
  const {
    width,
    height,
    style,
    primary,
    companion = null,
    cameraMode = 'full',
    representationMode = 'anime',
    posePreset = 'auto',
    showVitalsFx = true,
    userPanX = 0,
    userPanY = 0,
    userZoom = 1,
    elapsedSeconds = 0,
    accent = '#4ade80',
    showSkeleton = false,
    texturedMode,
    modAnimations,
    pairActionId = null,
    pairPermitted = false,
    pairPhase = 0,
    backdropColor = null,
  } = opts;

  const useHybridTex = texturedMode ?? (representationMode === 'hybrid-3d' || style.render.texture > 0.12);

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  paintRig2DStudioBackdrop(ctx, width, height, style, backdropColor);

  const hasCompanion = !!companion;
  // Leave clean visual headroom at top & above the bottom 2D HUD toolbar so head & shoes sit cleanly in view!
  const figureH = height * (hasCompanion ? 0.65 : 0.68);
  const actorGroundY = height * 0.78;

  const primaryFrame = evaluateRig2DFrame({
    actorId: primary.actorId ?? 'player',
    pose: primary.pose,
    palette: primary.palette,
    stageWidth: width,
    stageHeight: height,
    centerX: hasCompanion ? width * (pairActionId ? 0.44 : 0.34) : width * 0.5,
    groundY: actorGroundY,
    figureHeightPx: figureH,
    viewAngle: primary.viewAngle ?? (cameraMode === 'rear' ? 'back' : cameraMode === 'profile' ? 'side' : undefined),
    yawDeg: primary.yawDeg,
    representationMode,
    posePreset,
    showVitalsFx,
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
        groundY: actorGroundY,
        figureHeightPx: figureH,
        viewAngle: companion.viewAngle ?? 'three-quarter',
        yawDeg: companion.yawDeg,
        representationMode,
        posePreset,
        showVitalsFx,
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
  applyCameraTransform(ctx, primaryFrame, width, height, cameraMode, representationMode, hasCompanion, userPanX, userPanY, userZoom);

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
      useHybridTex,
      accent,
      pairActionId,
      pairPhase,
      compHooks,
    );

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
      pairPermitted: pairPermitted === true && typeof pairActionId === 'string' && !!pairActionId.trim(),
      pairPhase,
    };
    // Ordinary depth effects remain available without a selected action.
    const pairHooks = primaryHooks.filter(h => !h.adultOnly || (
      betweenCtx.pairPermitted && Number.isFinite(betweenCtx.actorAge) &&
      Number.isFinite(betweenCtx.partnerAge) && compHooks.includes(h)
    ));
    hooksExecuted += invokeAttachmentHooks(pairHooks, 'pair-between', betweenCtx);

    hooksExecuted += renderSingleActor(
      ctx,
      primaryFrame,
      companionFrame,
      primary,
      companion,
      style,
      elapsedSeconds,
      useHybridTex,
      accent,
      pairActionId,
      pairPhase,
      primaryHooks,
    );
    hooksExecuted += invokeAttachmentHooks(pairHooks, 'pair-foreground', betweenCtx);
  } else {
    hooksExecuted += renderSingleActor(
      ctx,
      primaryFrame,
      null,
      primary,
      null,
      style,
      elapsedSeconds,
      useHybridTex,
      accent,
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

  // Subtle actor name pills when staging two actors
  if (hasCompanion) {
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
    drawTag(primary.label, primaryFrame);
    if (companionFrame) drawTag(companion?.label, companionFrame);
  }

  ctx.restore();
  return { primaryFrame, companionFrame, hooksExecuted };
}
