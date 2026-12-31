import { paintSpills2D } from './spills-2d';
import { limbEdgesAt, modelSheetFor, pelvisMidlineAt, type LimbSegment } from './model-sheet-2d';
import { buildPelvisOcclusionBuffer, drawPelvisWrap2D } from './pelvis-wrap-2d';
import type { VectorParts } from './vector-parts';
import { chibiIllustrator } from './chibi-illustrator';
import { fitChibi, supportsChibi, type ChibiRig } from './chibi-rig';
import { illustrator, type Illustration } from './illustration';
import type { ModelShape } from '@lifesim/images';
// Modern Anime & Multi-Style 2D Skeletal Puppet Renderer (HTML5 Canvas 2D).
// Orchestrates illustration-grade anime face, layered hair, multi-angle sculpted body,
// clothing, live game health/physique visual cues, 4 representation modes, and modular
// Rig2DAttachmentHook slots at 60 FPS for solo and two-actor pair scenes.

import { gradeHex, type ArtStylePreset, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import { resolveRenderStyleFromRender } from '../rig3d/render-styles';
import type { FullAnimationInput, JointWorldMap, Rig3DCameraPreset } from '../rig3d/rig3d-types';
import type { OralAnimationInput } from '../rig3d/oral-anatomy';
import type { Rig3DAnimationHook } from '../rig3d/mod-hooks';
import { getOrBakeRig2DAtlas } from './rig2d-atlas-baker';
import {
  locateRig2DTarget,
  type Rig2DFocus,
  rig2DAttachmentHooksOf,
  type Rig2DAttachmentContext,
  type Rig2DAttachmentHook,
  type Rig2DAttachmentSlot,
} from './mod-hooks';
import {
  drawnPitchRad,
  evaluateRig2DFrame,
  type Rig2DActorFrame,
  type Rig2DPosePresetId,
  type Rig2DRepresentationMode,
  type Rig2DViewAngle,
} from './rig2d-skeleton';
import { computeTopologyMetrics, resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { resolveSpeciesCapabilities } from '../rig3d/species-registry';
import { drawnLimbSkin, drawsSkullHead, resolveCoatMarkings2D, withDrawnSkin } from './species-surface-2d';
import { speciesLayers } from './species-layers';
import { dampedZoomScale, clamp, lerp } from './anime-style-helpers';
import { drawAnimeHeadAndFace } from './anime-face-2d';
import { drawAnimeBackHair, drawAnimeFrontHair } from './anime-hair-2d';
import { drawAnimeFoot, drawAnimeHand, drawAnimeJointedLimb, drawAnimeTorsoAndPelvis, drawFlowAuraFx, drawLimbBodyHair2D } from './anime-anatomy-2d';
import { garbDrawing } from './garb-2d';
import { drawAnimeArmSleeve, drawAnimeClothing, drawAnimeLegGarment } from './anime-clothing-2d';
import { drawSkeletonArm2D, drawSkeletonLeg2D, drawSkeletonSkull2D, drawSkeletonTorso2D } from './skeleton-body-2d';

export interface Rig2DPuppetActorInput {
  keyframed?: boolean;
  actorId?: string;
  label?: string;
  pose: SkeletonPose;
  palette: RigPalette;
  actorAge?: number;
  viewAngle?: Rig2DViewAngle;
  yawDeg?: number;
  pitchDeg?: number;
  flipX?: boolean;
  animationState?: Partial<FullAnimationInput>;
  oralState?: Partial<OralAnimationInput>;
  expressionOverride?: string;
  legLoad?: import('../rig3d/hindquarter-profile').QuadrupedLoad;
  liveJoints3D?: JointWorldMap | null;
  liveMotion?: import('../rig3d/rig3d-types').Rig3DLiveMotionState | null;
  drawLower?: () => void;
  hideShadow?: boolean;
  tailAside?: boolean;
  readRim?: Rig2DAttachmentContext['readRim'];
  illustration?: Illustration;
  shape?: ModelShape;
  parts?: VectorParts;
  chibiRig?: ChibiRig | null;
  tailoredWaist?: number;
}

export interface Rig2DStageRenderOptions {
  width: number;
  height: number;
  style: ArtStylePreset;
  primary: Rig2DPuppetActorInput;
  inspectionId?: string;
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
  transparent?: boolean;
  backdropColor?: string | null;
}

export interface Rig2DStageRenderResult {
  primaryFrame: Rig2DActorFrame;
  companionFrame: Rig2DActorFrame | null;
  hooksExecuted: number;
}

function drawSkeletonOverlay(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame, palette: RigPalette): void {
  const plan = resolveBodyPlanDescriptor(palette);
  const hideLegs = computeTopologyMetrics(plan).hideBipedalLegs;
  const hidden = (key: string) => (hideLegs && /Knee|Ankle/.test(key)) || (!plan.armPairs && /Wrist|Elbow/.test(key));
  ctx.save();
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  const colors = ['#f97316', '#facc15', '#4ade80', '#38bdf8', '#c084fc', '#f472b6'];
  let i = 0;
  for (const bone of Object.values(frame.bones)) {
    if (hidden(bone.from) || hidden(bone.to)) continue;
    ctx.strokeStyle = colors[i++ % colors.length]!;
    ctx.beginPath();
    ctx.moveTo(bone.start.x, bone.start.y);
    ctx.lineTo(bone.end.x, bone.end.y);
    ctx.stroke();
  }
  for (const [joint, pt] of Object.entries(frame.joints)) {
    if (hidden(joint)) continue;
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
      if (hook.adultOnly && (ctxObj.dressState !== 'uncensored' || !(Number(ctxObj.actorAge) >= 18))) continue;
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
  zoom = 1,
): number {
  // Bare skin as the 3D rig paints it: a slime's gel tint, a skeleton's bone (species-surface-2d).
  const source = withDrawnSkin(actor.palette);
  const palette =
    source.upperSkin && (!source.surfaceMedium || source.surfaceMedium === 'auto') && resolveBodyPlanDescriptor(source).headMorph === 'human'
      ? { ...source, ...source.upperSkin, speciesPigment: source.coatColor === 'species-markings' ? source.speciesPigment : undefined }
      : source;
  const coatMarking = resolveCoatMarkings2D(palette, style);
  const skull = drawsSkullHead(source);
  const bareBones = skull && source.boneWardrobe === 'bones';
  const targetCtx = ctx;
  const planForGhost = resolveBodyPlanDescriptor(source);
  const isSpectral = resolveSpeciesCapabilities(source, planForGhost).spectral;
  let spectralCanvas: HTMLCanvasElement | null = null;
  let spectralRestoreDirect = false;
  if (isSpectral) {
    if (typeof document !== 'undefined' && targetCtx.canvas?.width > 0 && targetCtx.canvas?.height > 0) {
      const off = document.createElement('canvas');
      off.width = targetCtx.canvas.width;
      off.height = targetCtx.canvas.height;
      const offCtx = off.getContext('2d');
      if (offCtx && typeof targetCtx.getTransform === 'function') {
        offCtx.setTransform(targetCtx.getTransform());
        spectralCanvas = off;
        ctx = offCtx;
      } else {
        targetCtx.save();
        targetCtx.globalAlpha *= 0.62;
        spectralRestoreDirect = true;
      }
    } else {
      targetCtx.save();
      targetCtx.globalAlpha *= 0.62;
      spectralRestoreDirect = true;
    }
  }
  const species = speciesLayers(ctx, frame, source, style, actor.illustration, actor.legLoad, zoom);
  const isWingArm = species.wingMount === 'wing-arm';
  try {
    const dressed = !bareBones && (palette.dressState === undefined || palette.dressState === 'clothed');
    // Trunk proportions from the 3D body (model sheet) for bipeds built on the universal human.
    const model =
      !(frame.chibiRig && dressed) && !species.hideBipedalLegs && !species.mounts ? modelSheetFor(palette, style, { needPelvis: !dressed }) : null;
    const sheet = model?.torso ?? null;
    const garb = dressed && !skull && !actor.parts && palette.garb ? garbDrawing(ctx, frame, palette.garb, style, dampedZoomScale(zoom)) : null;
    const illustration = actor.illustration ?? (garb ? 'cel' : undefined);
    const drawing =
      frame.chibiRig && dressed
        ? chibiIllustrator(ctx, frame, palette, frame.chibiRig)
        : illustration
          ? illustrator(ctx, frame, palette, style, illustration, species.hideBipedalLegs, actor.shape, actor.parts, zoom, sheet, garb)
          : undefined;
    const atlas = useHybridTex ? getOrBakeRig2DAtlas(ctx, palette, style) : null;
    const skinBase = gradeHex(palette.skin, style.render);
    const hairBase = gradeHex(palette.hair, style.render);
    const topBase = gradeHex(palette.top, style.render);
    const botBase = gradeHex(palette.bottom, style.render);

    const skinFill: string | CanvasPattern = useHybridTex && atlas?.skinPattern ? atlas.skinPattern : skinBase;
    // Bark heritage covers the limbs and body while the face keeps a lighter cast (species-surface-2d).
    const limbBase = gradeHex(drawnLimbSkin(source), style.render);
    const limbFill: string | CanvasPattern = limbBase === skinBase ? skinFill : limbBase;
    const hairFill: string | CanvasPattern = useHybridTex && atlas?.hairPattern ? atlas.hairPattern : hairBase;
    const topFill: string | CanvasPattern = useHybridTex && atlas?.topPattern ? atlas.topPattern : topBase;
    const botFill: string | CanvasPattern = useHybridTex && atlas?.bottomPattern ? atlas.bottomPattern : botBase;

    const hookCtx: Rig2DAttachmentContext = {
      ctx,
      frame,
      mounts: actor.drawLower ? undefined : species.mounts,
      surface: species.surface,
      readRim: actor.readRim,
      partnerFrame,
      // Hooks paint over the body: hand them the same style-graded skin tone the torso and limbs
      // use, so attached parts never read as a lighter or pinker sticker on top of the body.
      palette: { ...palette, skin: skinBase },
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

    // Measured flesh edges (px) along each leg bone at this yaw, from the model sheet. Arms keep
    // their drawn taper: they swing far from the bind pose the table was baked in, and a raised arm
    // would take a hanging arm's profile.
    const limbEdges = (upperSeg: LimbSegment, lowerSeg: LimbSegment) => {
      if (!model) return undefined;
      const k = frame.pxPerMetre;
      const camPitchRad = drawnPitchRad(frame.viewPitchRad ?? 0);
      const pitchMix = clamp(Math.abs(Math.sin(camPitchRad)), 0, 1);
      const perspAt = (z: number) => lerp(1, clamp(3.8 / Math.max(1.4, 3.8 - z), 0.78, 1.2), pitchMix);
      const at =
        (seg: LimbSegment) =>
        (t: number): [number, number] => {
          const [n, pEdge] = limbEdgesAt(model.limbs[seg], t, frame.viewYawRad, frame.flipX);
          const b = frame.bones[seg];
          const p = b ? perspAt(lerp(b.start.z, b.end.z, t)) : 1;
          return [n * k * p, pEdge * k * p];
        };
      return { upper: at(upperSeg), lower: at(lowerSeg) };
    };

    const unionInk = !skull && !(drawing && dressed) && !species.hideBipedalLegs && !!frame.bones.lThigh && !!frame.bones.rThigh;
    const bareBiped = unionInk && (!drawing || !dressed) && palette.dressState !== 'clothed';
    const bareArm =
      bareBiped &&
      !!species.armPairs &&
      !!frame.bones.lUpperArm &&
      !!frame.bones.lForeArm &&
      !!frame.bones.rUpperArm &&
      !!frame.bones.rForeArm &&
      (!palette.topStyle || palette.topStyle === 'none' || palette.topStyle === 'tank' || palette.topStyle === 'strapless');
    const underPitch = clamp(-Math.sin(frame.viewPitchRad ?? 0) / 0.86, 0, 1);
    const cosYaw = Math.cos(frame.viewYawRad);
    const absSinYaw = Math.abs(Math.sin(frame.viewYawRad));
    const smooth01 = (t: number) => {
      const c = clamp(t, 0, 1);
      return c * c * (3 - 2 * c);
    };
    const armInnerAlpha = smooth01((absSinYaw - 0.14) / 0.28) * 0.78;
    const armAxillaStr = smooth01((absSinYaw - 0.18) / 0.34) * 0.72;
    const legInnerAlpha =
      Math.max(smooth01((absSinYaw - 0.1) / 0.22), clamp(Math.abs((frame.joints.lKnee?.z ?? 0) - (frame.joints.rKnee?.z ?? 0)) * 4, 0, 1)) * 0.78;

    const drawArm = (side: 'l' | 'r', overTorso = false) => {
      if (!species.armPairs) return;
      if (isWingArm) species.wingArm(side);
      if (skull) {
        drawSkeletonArm2D(ctx, frame, side, palette, style);
        if (!bareBones) drawAnimeArmSleeve(ctx, frame, side, palette, topFill, style, species.surface);
        return;
      }
      if (drawing && dressed) return drawing.arm(side);
      const upper = frame.bones[`${side}UpperArm`]!;
      const fore = frame.bones[`${side}ForeArm`]!;
      const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
      drawAnimeJointedLimb(
        ctx,
        upper,
        fore,
        limbFill,
        limbBase,
        style,
        frame.scalePx,
        0.12 + frame.vitals.deltScale * 0.05,
        0.09,
        true,
        true,
        species.surface,
        {
          kind: 'arm',
          side,
          sinYaw,
          isBackView: frame.isBackView,
          flipX: frame.flipX,
          unionInk: bareArm,
          innerContourOutside: bareArm && overTorso ? torsoSilhouette : undefined,
          innerContourAlpha: armInnerAlpha,
          proximalFeather: bareArm && overTorso ? torsoSilhouette : undefined,
          armAxillaCrease:
            bareArm && overTorso && torsoSilhouette && armAxillaStr > 0.05
              ? { torso: torsoSilhouette, strength: armAxillaStr, trunkX: frame.joints.chest.x }
              : undefined,
          coatMarking,
        },
      );
      if (palette.dressState !== 'clothed' || palette.topStyle === 'tank' || palette.topStyle === 'tee') {
        drawLimbBodyHair2D(ctx, fore, palette, 'arms', 0.09);
      }
      if (!bareBones) drawAnimeArmSleeve(ctx, frame, side, palette, topFill, style, species.surface);
      drawAnimeHand(
        ctx,
        fore.end,
        fore.start,
        fore.radiusEnd * 1.05,
        limbFill,
        palette,
        style,
        frame.scalePx,
        side === 'l' ? 1 : -1,
        species.surface,
      );
    };

    // Union outline: torso + bipedal legs (and bare arms when un-sleeved) share one silhouette line.
    // Their double-weight strokes go under every fill first; each part then paints without its own outer
    // outline, so no seam is inked where thighs meet pelvis or bare shoulders meet torso.
    if (model?.pelvis) {
      const mid = model.pelvis;
      frame.pelvisMidline = {
        sLow: mid.sLow,
        length: mid.s[mid.s.length - 1]!,
        at: (s) => pelvisMidlineAt(mid, s),
      };
    }
    const pelvisShell = model?.pelvisShell ?? null;
    let torsoSilhouette: Path2D | undefined;
    let lLegSilhouette: Path2D | undefined;
    let rLegSilhouette: Path2D | undefined;
    const legArgs = (side: 'l' | 'r') => {
      const thigh = frame.bones[`${side}Thigh`]!;
      const shin = frame.bones[`${side}Shin`]!;
      const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
      return {
        thigh,
        shin,
        opts: {
          kind: 'leg' as const,
          side,
          sinYaw,
          isBackView: frame.isBackView,
          flipX: frame.flipX,
          edges: limbEdges(`${side}Thigh`, `${side}Shin`),
        },
      };
    };
    const inkBodyUnion = () => {
      if (!unionInk) return;
      torsoSilhouette = drawAnimeTorsoAndPelvis(ctx, frame, palette, limbFill, style, species.surface, { pass: 'ink', sheet, pelvisShell });
      hookCtx.bodySilhouette = torsoSilhouette;
      if (bareArm) {
        const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
        for (const side of ['l', 'r'] as const) {
          const upper = frame.bones[`${side}UpperArm`]!;
          const fore = frame.bones[`${side}ForeArm`]!;
          drawAnimeJointedLimb(
            ctx,
            upper,
            fore,
            limbFill,
            limbBase,
            style,
            frame.scalePx,
            0.12 + frame.vitals.deltScale * 0.05,
            0.09,
            true,
            true,
            species.surface,
            { kind: 'arm', side, sinYaw, isBackView: frame.isBackView, flipX: frame.flipX, pass: 'ink' },
          );
        }
      }
      for (const side of ['l', 'r'] as const) {
        const { thigh, shin, opts } = legArgs(side);
        const legPath = drawAnimeJointedLimb(
          ctx,
          thigh,
          shin,
          limbFill,
          limbBase,
          style,
          frame.scalePx,
          0.15 + frame.vitals.quadScale * 0.05,
          0.12,
          true,
          true,
          species.surface,
          { ...opts, pass: 'ink' },
        );
        if (side === 'l') lLegSilhouette = legPath;
        else rLegSilhouette = legPath;
      }
    };

    const legHipDiff = (frame.joints.lHip?.z ?? 0) - (frame.joints.rHip?.z ?? 0);
    const frontLegSide: 'l' | 'r' = Math.abs(legHipDiff) > 1e-4 ? (legHipDiff >= 0 ? 'l' : 'r') : frontSide;
    const backLegSide: 'l' | 'r' = frontLegSide === 'l' ? 'r' : 'l';
    const backKneeZ = frame.bones[`${backLegSide}Thigh`]?.end.z ?? 0;
    const frontKneeZ = frame.bones[`${frontLegSide}Thigh`]?.end.z ?? 0;
    const hipsZ = frame.joints.hips.z;
    const bothLegsOverTorso = bareBiped && backKneeZ > hipsZ + 0.04;
    const frontLegOverTorso = bareBiped && frontKneeZ >= hipsZ - 0.08;
    const frontOrUnder = clamp(Math.max((cosYaw + 0.25) / 0.65, underPitch * 1.2), 0, 1);
    const sideOverlap = clamp((absSinYaw - 0.18) / 0.45, 0, 1) * clamp((Math.abs(cosYaw) - 0.12) / 0.35, 0, 1);
    const medialStr = clamp(Math.max(frontOrUnder * 0.72, sideOverlap * 0.78), 0, 0.85);

    const drawLeg = (side: 'l' | 'r', overTorso = false) => {
      if (species.hideBipedalLegs) return;
      if (skull) {
        const bareFoot =
          bareBones ||
          palette.dressState === 'uncensored' ||
          palette.dressState === 'basewear' ||
          palette.shoeStyle === 'barefoot' ||
          palette.shoeLayer === 'removed';
        drawSkeletonLeg2D(ctx, frame, side, palette, style, bareFoot);
        if (!bareBones) {
          drawAnimeLegGarment(ctx, frame, side, palette, botFill, style, species.surface, legArgs(side).opts.edges);
          if (!bareFoot)
            drawAnimeFoot(
              ctx,
              frame.bones[`${side}Shin`]!.end,
              frame.facingSign,
              frame.bones[`${side}Shin`]!.radiusEnd,
              palette,
              style,
              frame.scalePx,
              species.surface,
              frame,
              side,
            );
        }
        return;
      }
      if (drawing && dressed) return drawing.leg(side);
      const { thigh, shin, opts } = legArgs(side);
      const isFrontLeg = side === frontLegSide;
      const useMedialContour =
        overTorso && unionInk && !!torsoSilhouette && medialStr > 0.06 && (isFrontLeg || (bothLegsOverTorso && underPitch > 0.15));
      drawAnimeJointedLimb(
        ctx,
        thigh,
        shin,
        limbFill,
        limbBase,
        style,
        frame.scalePx,
        0.15 + frame.vitals.quadScale * 0.05,
        0.12,
        true,
        true,
        species.surface,
        {
          ...opts,
          unionInk,
          innerContourOutside: unionInk && isFrontLeg ? torsoSilhouette : undefined,
          innerContourAlpha: legInnerAlpha,
          proximalFeather: overTorso && unionInk ? torsoSilhouette : undefined,
          medialContourInTorso: useMedialContour && torsoSilhouette ? { torso: torsoSilhouette, strength: medialStr } : undefined,
          coatMarking,
        },
      );
      if (palette.dressState !== 'clothed' || palette.bottomStyle === 'shorts' || palette.bottomStyle === 'skirt') {
        drawLimbBodyHair2D(ctx, shin, palette, 'legs', 0.12);
      }
      if (!bareBones) drawAnimeLegGarment(ctx, frame, side, palette, botFill, style, species.surface, opts.edges);
      drawAnimeFoot(ctx, shin.end, frame.facingSign, shin.radiusEnd * 1.0, palette, style, frame.scalePx, species.surface, frame, side);
    };

    const rearInFront = !!hookCtx.mounts && Math.cos(frame.viewYawRad) < 0;
    // The scene compositor supplies its own ground shadow.
    if (!actor.drawLower && !actor.hideShadow) species.groundShadow();
    drawFlowAuraFx(ctx, frame, accent);
    if (rearInFront) drawArm(backSide);
    species.behind(actor.drawLower, actor.tailAside);
    garb?.behind();
    hookCalls += invokeAttachmentHooks(hooks, 'behind-body', hookCtx);
    // Ink after the far arm (so the torso line still reads over it) but before the far leg.
    let inked = false;
    const inkOnce = () => {
      if (inked) return;
      inked = true;
      inkBodyUnion();
    };

    function paintPelvis() {
      if (!actor.drawLower) species.rearForeground();
      hookCalls += invokeAttachmentHooks(hooks, 'over-pelvis', hookCtx);
      if (hookCtx.mounts) species.nearContour();
    }
    let didUnionWrap = false;
    let backLegDrawn = false;
    let frontLegDrawn = false;
    let torsoDrawn = false;
    let frontArmDrawn = false;
    const finishBareLegsOverTorso = () => {
      if (!backLegDrawn) {
        drawLeg(backLegSide, bothLegsOverTorso);
        backLegDrawn = true;
      }
      if (!frontLegDrawn && frontLegOverTorso) {
        drawLeg(frontLegSide, true);
        frontLegDrawn = true;
      }
    };
    for (const part of frame.drawOrder) {
      switch (part) {
        case 'back-hair':
          if (skull) {
          } else if (drawing) {
            drawing.backHair();
            // From behind the hair is drawn last, and a hat goes on over it.
            if (frame.isBackView) garb?.hat(actor.shape?.head);
          } else drawAnimeBackHair(ctx, frame, palette, hairFill, style, species.surface);
          break;
        case 'back-arm':
          if (!rearInFront) {
            if (bareArm) inkOnce();
            drawArm(backSide, false);
          }
          break;
        case 'back-leg':
          inkOnce();
          if (!bothLegsOverTorso && !backLegDrawn) {
            drawLeg(backLegSide, false);
            backLegDrawn = true;
          }
          break;
        case 'torso': {
          inkOnce();
          hookCalls += invokeAttachmentHooks(hooks, 'under-clothes', hookCtx);
          const canUnionWrap =
            unionInk &&
            (!drawing || !dressed) &&
            palette.dressState !== 'clothed' &&
            !!pelvisShell &&
            !!torsoSilhouette &&
            !!lLegSilhouette &&
            !!rLegSilhouette;
          didUnionWrap = canUnionWrap;
          if (skull) {
            drawSkeletonTorso2D(ctx, frame, palette, style, species.surface);
          } else if (!drawing || !dressed)
            drawAnimeTorsoAndPelvis(ctx, frame, palette, limbFill, style, species.surface, {
              unionInk,
              bareArmUnion: bareArm,
              sheet,
              pelvisShell,
              skipPelvisWrap: canUnionWrap,
            });
          torsoDrawn = true;
          hookCalls += invokeAttachmentHooks(hooks, 'over-torso', hookCtx);
          if (bareBiped) finishBareLegsOverTorso();
          break;
        }
        case 'pelvis': {
          if (!backLegDrawn) {
            inkOnce();
            drawLeg(backLegSide, bothLegsOverTorso);
            backLegDrawn = true;
          }
          if (!frontLegDrawn) {
            inkOnce();
            drawLeg(frontLegSide, frontLegOverTorso);
            frontLegDrawn = true;
          }
          const canOcc = didUnionWrap && !!pelvisShell && typeof ctx.getTransform === 'function' && !!ctx.canvas;
          const occBuf = canOcc
            ? buildPelvisOcclusionBuffer(frame, pelvisShell, ctx.canvas.width, ctx.canvas.height, ctx.getTransform(), {
                l: limbEdges('lThigh', 'lShin'),
                r: limbEdges('rThigh', 'rShin'),
              })
            : null;
          frame.maskPelvisOcclusion = occBuf?.maskPelvisOcclusion;
          frame.isPelvisPointOccluded = occBuf?.isPelvisPointOccluded;
          if (didUnionWrap && pelvisShell && torsoSilhouette && lLegSilhouette && rLegSilhouette) {
            const wrapClip = new Path2D();
            wrapClip.addPath(torsoSilhouette);
            wrapClip.addPath(lLegSilhouette);
            wrapClip.addPath(rLegSilhouette);
            ctx.save();
            ctx.clip(wrapClip);
            drawPelvisWrap2D(ctx, frame, pelvisShell, palette, style, { occBuf });
            ctx.restore();
          }
          if (!actor.drawLower) species.waistCollar();
          if (!rearInFront) paintPelvis();
          if (bareBones) {
            // Bare-bones skeleton omits clothing and basewear shorts in 2D too.
          } else if (drawing && dressed) {
            drawing.body();
            garb?.over();
          } else
            drawAnimeClothing(
              ctx,
              frame,
              palette,
              topFill,
              botFill,
              style,
              species.hideBipedalLegs,
              source.upperSkin ? source.skin : undefined,
              species.surface,
              torsoSilhouette,
            );
          hookCalls += invokeAttachmentHooks(hooks, 'over-clothes', hookCtx);
          species.backForeground();
          break;
        }
        case 'front-leg':
          inkOnce();
          if (!frontLegOverTorso && !frontLegDrawn) {
            drawLeg(frontLegSide, false);
            frontLegDrawn = true;
          }
          break;
        case 'head':
          if (skull) drawSkeletonSkull2D(ctx, frame, palette, style);
          else if (drawing) {
            drawing.head();
            garb?.hood();
            if (!frame.isBackView) garb?.hat(actor.shape?.head);
          } else {
            drawAnimeHeadAndFace(ctx, frame, palette, skinFill, style, species.surface);
            drawAnimeFrontHair(ctx, frame, palette, hairFill, style, species.surface);
          }
          hookCalls += invokeAttachmentHooks(hooks, 'over-head', hookCtx);
          break;
        case 'front-arm':
          if (bareArm && !torsoDrawn) break;
          drawArm(frontSide, bareArm);
          frontArmDrawn = true;
          break;
      }
    }
    if (bareArm && !frontArmDrawn) {
      drawArm(frontSide, true);
      frontArmDrawn = true;
    }

    // At the back the hindquarters occlude the upright torso and arms.
    // The tail is closest, including when it covers an attachment.
    if (rearInFront) paintPelvis();
    if (!actor.drawLower) species.tailForeground(actor.tailAside ?? false);
    species.crown();
    return hookCalls;
  } finally {
    if (spectralCanvas) {
      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.globalAlpha = 0.64;
      targetCtx.shadowColor = 'rgba(130, 225, 255, 0.48)';
      targetCtx.shadowBlur = 14;
      targetCtx.drawImage(spectralCanvas, 0, 0);
      targetCtx.restore();
    } else if (spectralRestoreDirect) {
      targetCtx.restore();
    }
  }
}

/**
 * Compute center & zoom for full-body 2D puppet framing so tall characters (118% height, tall hair, kemonomimi ears)
 * keep clear top headroom even in compact 360 px cells without altering 82%/100% framing.
 */
export function computeRig2DFullFraming(
  frame: Pick<Rig2DActorFrame, 'scalePx' | 'headRadiusPx' | 'joints'>,
  width: number,
  height: number,
): { cx: number; cy: number; zoom: number } {
  const cx = width * 0.5;
  let cy = height * 0.5;
  let zoom = 1;
  const headTop = frame.joints.head.y - frame.headRadiusPx * 2.15;
  const footBottom = Math.max(frame.joints.lAnkle.y, frame.joints.rAnkle.y) + frame.scalePx * 0.05;
  const topMargin = height * 0.055;
  const botLimit = height * 0.92;
  if (headTop < topMargin) {
    const shift = Math.min(topMargin - headTop, Math.max(0, botLimit - footBottom));
    cy -= shift;
    const remainingTop = headTop + shift;
    if (remainingTop < topMargin) {
      const span = Math.max(1, footBottom - headTop);
      zoom = Math.min(1, (botLimit - topMargin) / span);
      cy = (headTop + footBottom) * 0.5 - ((botLimit + topMargin) * 0.5 - height * 0.5) / Math.max(0.01, zoom);
    }
  } else {
    const extra = Math.max(0, frame.scalePx - height * 0.68);
    const ankle = Math.max(frame.joints.lAnkle.y, frame.joints.rAnkle.y);
    cy -= Math.min(extra * 0.9, Math.max(0, height * 0.89 - ankle));
  }
  return { cx, cy, zoom };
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
  mounts?: ReturnType<typeof speciesLayers>['mounts'],
  focus?: Rig2DFocus,
): number {
  const effectiveCam = representationMode === 'vn-portrait' && (!cameraMode || cameraMode === 'full') ? 'bust' : cameraMode;
  let cx = width * 0.5;
  let cy = height * 0.5;
  let zoom = 1;

  // At full height a tall actor can put the eyes under the Studio controls or clip tall hair/ears.
  // Use free floor margin first, then zoom slightly so the whole crown stays visible.
  if (!hasCompanion && (!effectiveCam || effectiveCam === 'full' || effectiveCam === 'profile')) {
    const fit = computeRig2DFullFraming(frame, width, height);
    cx = fit.cx;
    cy = fit.cy;
    zoom = fit.zoom;
  }
  if (!hasCompanion && mounts && (!effectiveCam || effectiveCam === 'full' || effectiveCam === 'profile')) {
    cx = (frame.joints.hips.x + mounts.posterior.x) * 0.5;
  }
  if (!hasCompanion && effectiveCam && effectiveCam !== 'full' && effectiveCam !== 'profile') {
    if (effectiveCam === 'bust') {
      cx = frame.joints.neck.x;
      cy = lerp(frame.joints.head.y, frame.joints.chest.y, representationMode === 'vn-portrait' ? 0.58 : 0.36);
      zoom = representationMode === 'vn-portrait' ? 1.85 : 1.75;
    } else if (effectiveCam === 'face' || effectiveCam === 'mouth') {
      cx = effectiveCam === 'mouth' ? frame.anchors.mouth.x : frame.joints.head.x;
      cy = effectiveCam === 'mouth' ? frame.anchors.mouth.y : frame.joints.head.y;
      zoom = effectiveCam === 'mouth' ? 3.15 : 2.48;
    } else if (effectiveCam === 'upper' || effectiveCam === 'hands') {
      cx = frame.joints.chest.x;
      cy = lerp(frame.joints.head.y, frame.joints.hips.y, 0.48);
      zoom = 1.55;
    } else if (effectiveCam === 'lower' || effectiveCam === 'perineal' || effectiveCam === 'rear' || String(effectiveCam).startsWith('port-')) {
      const lower = frame.isBackView ? (mounts?.posterior ?? frame.anchors.rearCenter) : (mounts?.ventral ?? frame.anchors.lowerCenter);
      cx = lower.x;
      cy = lower.y;
      zoom = effectiveCam === 'perineal' || String(effectiveCam).startsWith('port-') ? 2.45 : 1.95;
    }
  }

  if (focus) {
    cx = focus.x;
    cy = focus.y;
    if (effectiveCam === 'port-macro') zoom = 5;
  }
  const totalZoom = clamp(zoom * userZoom, 0.55, 6);
  ctx.translate(width * 0.5 + userPanX, height * 0.5 + userPanY);
  ctx.scale(totalZoom, totalZoom);
  ctx.translate(-cx, -cy);
  return totalZoom;
}

export function paintRig2DStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: ArtStylePreset,
  backdropColor?: string | null,
): void {
  // Style-harmonized studio gradient backdrop
  const topTint = resolveRenderStyleFromRender(style.render).surface.flatBackdrop;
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
  if (!opts.transparent) paintRig2DStudioBackdrop(ctx, width, height, style, backdropColor);

  const hasCompanion = !!companion;
  // Leave clean visual headroom at top & above the bottom 2D HUD toolbar so head & shoes sit cleanly in view!
  const figureH = height * (hasCompanion ? 0.65 : 0.68);
  const actorGroundY = height * 0.78;

  const useActorChibi = (actor: Rig2DPuppetActorInput) =>
    !!actor.chibiRig && (!actor.palette.dressState || actor.palette.dressState === 'clothed') && supportsChibi(actor.palette);
  const applyActorRig = (frame: Rig2DActorFrame, actor: Rig2DPuppetActorInput): Rig2DActorFrame => {
    if (useActorChibi(actor)) return fitChibi(frame, actor.chibiRig!);
    if (actor.tailoredWaist !== undefined) return { ...frame, tailoredWaist: actor.tailoredWaist };
    return frame;
  };
  const project = (yawDeg?: number) => {
    const base = evaluateRig2DFrame({
      actorId: primary.actorId ?? 'player',
      pose: primary.pose,
      keyframed: primary.keyframed,
      palette: primary.palette,
      stageWidth: width,
      stageHeight: height,
      centerX: hasCompanion ? width * (pairActionId ? 0.44 : 0.34) : width * 0.5,
      groundY: actorGroundY,
      figureHeightPx: figureH,
      viewAngle: primary.viewAngle ?? (cameraMode === 'rear' ? 'back' : cameraMode === 'profile' ? 'side' : undefined),
      yawDeg,
      pitchDeg: primary.pitchDeg,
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
      liveMotion: primary.liveMotion,
      body: style.render.body?.shape,
      body2D: useActorChibi(primary) ? primary.chibiRig!.body : undefined,
    });
    return applyActorRig(base, primary);
  };

  const yaw = primary.yawDeg;
  let primaryFrame = project(cameraMode === 'rear' && yaw !== undefined && !hasCompanion ? yaw + 180 : yaw);
  let mounts = speciesLayers(ctx, primaryFrame, primary.palette, style).mounts;
  let focus: Rig2DFocus | undefined;
  const inspection = cameraMode === 'perineal' || cameraMode?.startsWith('port-');
  if (!hasCompanion && opts.inspectionId && (inspection || cameraMode === 'lower' || cameraMode === 'rear' || cameraMode === 'bust')) {
    const locate = () =>
      locateRig2DTarget(opts.inspectionId!, {
        frame: primaryFrame,
        mounts,
        palette: primary.palette,
        actorAge: primary.actorAge ?? primary.palette.age,
        dressState: primary.palette.dressState ?? 'clothed',
        customAnatomy: primary.palette.customAnatomy,
      });
    const point = locate();
    if (
      point &&
      (inspection ||
        point.region === cameraMode ||
        (cameraMode === 'bust' && point.region === 'chest') ||
        (cameraMode === 'lower' && point.region === 'rear'))
    ) {
      if (point.yaw && cameraMode !== 'rear') {
        primaryFrame = project((yaw ?? 0) + point.yaw);
        mounts = speciesLayers(ctx, primaryFrame, primary.palette, style).mounts;
        focus = locate();
      } else focus = point;
    }
  }

  const companionFrame = companion
    ? applyActorRig(
        evaluateRig2DFrame({
          actorId: companion.actorId ?? 'companion',
          pose: companion.pose,
          keyframed: companion.keyframed,
          palette: companion.palette,
          stageWidth: width,
          stageHeight: height,
          centerX: width * (pairActionId ? 0.56 : 0.66),
          groundY: actorGroundY,
          figureHeightPx: figureH,
          viewAngle: companion.viewAngle ?? 'three-quarter',
          yawDeg: companion.yawDeg,
          pitchDeg: companion.pitchDeg,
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
          body: style.render.body?.shape,
          body2D: useActorChibi(companion) ? companion.chibiRig!.body : undefined,
        }),
        companion,
      )
    : null;

  ctx.save();
  const stageZoom = applyCameraTransform(
    ctx,
    primaryFrame,
    width,
    height,
    cameraMode,
    representationMode,
    hasCompanion,
    userPanX,
    userPanY,
    userZoom,
    mounts,
    focus,
  );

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
      stageZoom,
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
    const pairHooks = primaryHooks.filter(
      (h) =>
        !h.adultOnly ||
        (betweenCtx.pairPermitted && betweenCtx.partnerDressState === 'uncensored' && Number(betweenCtx.partnerAge) >= 18 && compHooks.includes(h)),
    );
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
      stageZoom,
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
      stageZoom,
    );
  }

  if (showSkeleton) {
    drawSkeletonOverlay(ctx, primaryFrame, primary.palette);
    if (companionFrame && companion) drawSkeletonOverlay(ctx, companionFrame, companion.palette);
  }

  ctx.restore();

  // Subtle actor name pills when staging two actors
  if (hasCompanion) {
    const drawTag = (label: string | undefined, frame: Rig2DActorFrame) => {
      if (!label) return;
      ctx.save();
      const raw = label.trim();
      const text =
        raw.length <= 32
          ? raw
          : raw
              .slice(0, 32)
              .replace(/\s+\S*$/, '')
              .trim() || raw.slice(0, 31) + '…';
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      const tw = Math.max(46, ctx.measureText(text).width + 14);
      const tx = clamp(frame.joints.head.x, tw / 2 + 4, width - tw / 2 - 4);
      const ty = Math.max(16, frame.joints.head.y - frame.headRadiusPx - 14);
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

// Draw into an existing composited scene without clearing the other tracks.
export function paintRigActor(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame, actor: Rig2DPuppetActorInput, style: ArtStylePreset, zoom = 1) {
  const useHybridTex = actor.illustration !== 'pixel' && actor.illustration !== 'ink';
  const drawn = renderSingleActor(
    ctx,
    frame,
    null,
    actor,
    null,
    style,
    frame.elapsedSeconds,
    useHybridTex,
    actor.palette.aura,
    null,
    0,
    rig2DAttachmentHooksOf({ actorAge: actor.actorAge ?? actor.palette.age }),
    zoom,
  );
  paintSpills2D(ctx, frame, actor.palette);
  return drawn;
}
