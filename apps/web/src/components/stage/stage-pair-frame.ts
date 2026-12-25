import * as THREE from 'three';
import { figureKeyOf, resolveArtStyle, type ArtStylePreset, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import {
  beginFlatAnimeScenePass,
  FLAT_ANIME_UNIFORMS,
  FlatAnimeLineartPass,
  resolveEffectiveFlat2DStyle,
  resolveStyleProfile,
  viewHeightAt,
  type Flat2DRenderStyle,
  type FullAnimationInput,
  type RenderPassMode,
  type Rig3DInspectionController,
  type Rig3DInspectionPass,
  type Rig3DInspectionSettings,
} from '../../lib/rig3d';
import { puppetDrawsCharacter, syncOrthoCameraDirect, type Flat2DFramingMode } from '../../lib/rig2d';
import { drawCast, visibleCast, type CastMember } from '../../lib/rig2d/illustrated-cast';
import type { createPairPreview } from '../../lib/rig3d/pair-preview';
import type { PairSession } from '../../lib/studio/pair-session.svelte';
import type { StudioView } from '../../lib/rig3d/studio-review';
import type { createGhostStage } from '../../lib/rig3d/ghost-stage';
import type PortSection from '../PortSection.svelte';
import { measure } from '../../lib/studio/profile';
import { renderLineArtOverlay3D } from './stage-rig-builder';
import {
  applyPixelPostPassIfNeeded,
  clearOverlay2DSurface,
  drawsPoseFromJoints,
  paintDrawingSurface,
  type DrawingFallbackReason,
} from './stage-render-loop';

export interface PairedStageState {
  session: PairSession;
  palettes: [RigPalette, RigPalette, ...RigPalette[]];
  preview: ReturnType<typeof createPairPreview>;
  cast: WeakMap<THREE.Object3D, CastMember>;
  intervals: number[];
  elapsed: number;
  drawn?: string;
  view: StudioView;
  spin: boolean;
  started: number;
  last: number;
  inspectionCtrl: Rig3DInspectionController;
  inspectionSig: string;
}

export function drawPairedStageFrame(params: {
  paired: PairedStageState;
  stepDt: number;
  frameMs: number;
  nowMs: number;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orthoCamera: THREE.OrthographicCamera | null;
  hemiLight: THREE.HemisphereLight | null;
  keyLight: THREE.DirectionalLight | null;
  rimLight: THREE.DirectionalLight | null;
  fillLight: THREE.DirectionalLight | null;
  floorGroup: THREE.Group | null;
  shadowMesh: THREE.Object3D | null;
  ghosts: ReturnType<typeof createGhostStage>;
  getLineartPass: () => FlatAnimeLineartPass;
  lineArtInk: THREE.Color;
  overlay2DCanvasEl: HTMLCanvasElement | null;
  canvasEl: HTMLCanvasElement | null;
  section?: PortSection;
  sectionOpen?: boolean;
  lowCost?: boolean;
  sizeViewport: (desiredNear: number) => { cw: number; ch: number };
  liveYaw: number;
  livePitch: number;
  liveZoom: number;
  livePanX: number;
  livePanY: number;
  focusPoint: THREE.Vector3 | null;
  art: ArtStylePreset;
  rendererKind: '3d' | '2d' | 'drawing';
  isFlat2D: boolean;
  illustrated: boolean;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  flat2DTiltUnlocked: boolean;
  flat2DShowSkeleton: boolean;
  passMode: RenderPassMode | Rig3DInspectionPass;
  inspection?: Rig3DInspectionSettings;
  animationState?: Partial<FullAnimationInput>;
  pose: SkeletonPose;
  setLastCamDist: (d: number) => void;
  setLastOrthoWorldHeight: (h: number) => void;
  setDrawingFallback: (f: DrawingFallbackReason) => void;
  disposeRetiredRigs: () => void;
}): void {
  const { paired, stepDt, frameMs, nowMs, renderer, scene, camera, orthoCamera } = params;
  const { session, preview } = paired;
  if (params.shadowMesh) params.shadowMesh.visible = false;
  session.advance(stepDt);
  const previousRoster = preview.rosterVersion();
  const {
    center,
    braced,
    reading,
    incomplete,
    seconds,
    frame,
    extraMm,
    unresolved,
    swept,
    reachMm,
    gestureIssue,
    status,
    support,
    reachGapMm,
    lodAssignments,
  } = preview.step(session, stepDt, { lowCost: params.lowCost, frameMs });
  if (lodAssignments) session.lodAssignments = lodAssignments;
  if (previousRoster !== preview.rosterVersion()) session.rosterVersion++;
  if (params.floorGroup) params.floorGroup.visible = !braced && !params.isFlat2D;
  if (!session.showPerformance || session.paused || !frameMs || frameMs >= 1000) {
    paired.intervals.length = 0;
    paired.elapsed = 0;
    if (session.fps) session.fps = 0;
  } else if (frameMs > 0) {
    paired.elapsed += frameMs;
    paired.intervals.push(frameMs);
    if (paired.elapsed >= 1000) {
      session.fps = (1000 * paired.intervals.length) / paired.elapsed;
      paired.intervals.sort((a, b) => a - b);
      session.p95 = paired.intervals[Math.ceil(0.95 * paired.intervals.length) - 1]!;
      paired.intervals.length = 0;
      paired.elapsed = 0;
    }
  }
  if (swept) session.swept = true;
  if (session.gestureIssue !== gestureIssue) session.gestureIssue = gestureIssue;
  if (session.status !== status) session.status = status;
  if (session.paused || nowMs - paired.last >= 150 || session.unresolved !== unresolved) {
    paired.last = nowMs;
    session.incomplete = incomplete;
    session.reading = reading;
    session.seconds = seconds;
    session.extraMm = extraMm;
    session.unresolved = unresolved;
    session.reachMm = reachMm;
    session.reachGapMm = reachGapMm;
    session.support = support;
  }
  const { cw, ch } = params.sizeViewport(0.03);
  const nextPairInsp: Rig3DInspectionSettings = {
    cutaway: params.inspection?.cutaway ?? false,
    cutawayAngleDeg: params.inspection?.cutawayAngleDeg ?? 0,
    cutawayConstant: params.inspection?.cutawayConstant ?? 0,
    xray: params.inspection?.xray ?? false,
    xrayOpacity: params.inspection?.xrayOpacity ?? 0.22,
    measurementOverlay: false,
  };
  const nextPairInspSig = `${!!nextPairInsp.cutaway}|${nextPairInsp.cutawayAngleDeg}|${nextPairInsp.cutawayConstant}|${!!nextPairInsp.xray}|${nextPairInsp.xrayOpacity}|${!!params.inspection?.probeLight}`;
  if (nextPairInspSig !== paired.inspectionSig) {
    paired.inspectionSig = nextPairInspSig;
    paired.inspectionCtrl.setSettings(nextPairInsp);
    preview.setInspectionVisibility?.({
      xray: !!nextPairInsp.xray,
      cutaway: !!nextPairInsp.cutaway,
      interiorPortId: null,
      probeLight: !!params.inspection?.probeLight,
    });
  }
  const signature = session.paused
    ? [
        frame,
        cw,
        ch,
        renderer.getPixelRatio(),
        params.liveYaw,
        params.livePitch,
        params.liveZoom,
        params.livePanX,
        params.livePanY,
        params.focusPoint?.x,
        params.focusPoint?.y,
        params.focusPoint?.z,
        params.art.id,
        params.art.renderStyleId ?? '',
        figureKeyOf(params.art.render),
        params.rendererKind,
        params.flat2DStyle,
        params.flat2DTiltUnlocked,
        params.flat2DShowSkeleton,
        nextPairInspSig,
      ].join('/')
    : undefined;
  if (params.section && params.sectionOpen) params.section.paintCast(visibleCast(preview.group, paired.cast));
  if (signature && paired.drawn === signature) return;
  paired.drawn = signature;
  const lift = Number(session.values['pair.y'] ?? 0) / 1000;
  const activeCount = Math.max(2, Math.floor(session.actorCount));
  const scaleA = Math.max(0.08, Math.min(6, session.scaleA ?? 1));
  const scaleB = Math.max(0.08, Math.min(6, session.scaleB ?? 1));
  const pairX = Number(session.values['pair.x'] ?? 0) / 1000;
  const pairZ = Number(session.values['pair.z'] ?? 0) / 1000;
  let minX = Math.min(-pairX / 2 - 0.25 * scaleA, pairX / 2 - 0.25 * scaleB);
  let maxX = Math.max(-pairX / 2 + 0.25 * scaleA, pairX / 2 + 0.25 * scaleB);
  let minZ = Math.min(-pairZ / 2 - 0.25 * scaleA, pairZ / 2 - 0.25 * scaleB);
  let maxZ = Math.max(-pairZ / 2 + 0.25 * scaleA, pairZ / 2 + 0.25 * scaleB);
  const [heightA = 1.75, heightB = 1.75] = preview.standingHeights;
  const tall = Math.max(heightA * scaleA, heightB * scaleB);
  let maxY = Math.max(1.75 * scaleA, lift + 1.75 * scaleB, heightA * scaleA, lift + heightB * scaleB);
  if (activeCount > 2 && session.extraActors?.length) {
    for (const ext of session.extraActors.slice(0, activeCount - 2)) {
      const ex = (ext.x ?? 0) / 1000;
      const ey = (ext.y ?? 0) / 1000;
      const ez = (ext.z ?? 0) / 1000;
      const es = Math.max(0.08, Math.min(6, ext.scale ?? 1));
      minX = Math.min(minX, ex - 0.3 * es);
      maxX = Math.max(maxX, ex + 0.3 * es);
      minZ = Math.min(minZ, ez - 0.3 * es);
      maxZ = Math.max(maxZ, ez + 0.3 * es);
      maxY = Math.max(maxY, ey + 1.75 * es);
    }
  }
  for (const [i, radius] of preview.tentacleRadii.entries()) {
    if (!radius) continue;
    const sign = i === 0 ? -1 : 1;
    const r = radius * (i === 0 ? scaleA : scaleB);
    minX = Math.min(minX, (sign * pairX) / 2 - r);
    maxX = Math.max(maxX, (sign * pairX) / 2 + r);
    minZ = Math.min(minZ, (sign * pairZ) / 2 - r);
    maxZ = Math.max(maxZ, (sign * pairZ) / 2 + r);
  }
  const midX = (minX + maxX) * 0.5;
  const midZ = (minZ + maxZ) * 0.5;
  const midY = Math.max(0.45, maxY * 0.5);
  const target =
    params.focusPoint?.clone() ??
    new THREE.Vector3(midX, activeCount > 2 ? midY : Math.max(0.9, tall * 0.5) + (braced ? Math.min(0, lift) : lift / 2), midZ);
  if (!params.focusPoint) target.add(center);
  const effPairPitch = params.isFlat2D && !params.flat2DTiltUnlocked ? 0 : params.livePitch;
  const yaw = THREE.MathUtils.degToRad(params.liveYaw);
  const pitch = THREE.MathUtils.degToRad(effPairPitch);
  if (params.livePanX) {
    target.x += Math.cos(yaw) * params.livePanX;
    target.z -= Math.sin(yaw) * params.livePanX;
  }
  if (params.livePanY) {
    const sinP = Math.sin(pitch);
    target.x -= Math.sin(yaw) * sinP * params.livePanY;
    target.y += Math.cos(pitch) * params.livePanY;
    target.z -= Math.cos(yaw) * sinP * params.livePanY;
  }
  const spanX = Math.max(1.1, maxX - minX + 0.45);
  const spanZ = Math.max(0.45, maxZ - minZ + 0.35);
  const halfWidth = spanX * 0.5;
  const halfDepth = spanZ * 0.5;
  const spanY = Math.max(1.08 + Math.abs(lift) / 2, maxY * 0.58);
  const distance = (Math.max(spanY, halfWidth / camera.aspect) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) + halfDepth) / params.liveZoom;
  params.setLastCamDist(Math.max(0.01, distance));
  camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw).add(target);
  camera.lookAt(target);
  const finish = measure('pair render submission');
  const cast = params.illustrated ? visibleCast(preview.group, paired.cast) : [];
  const pairFeaturesSupported = cast.every(({ palette: actorPalette, rig: actorRig }) =>
    puppetDrawsCharacter(actorPalette, {
      animationState: params.animationState,
      hasActiveFluids:
        !!actorRig.fluidSystem &&
        (actorRig.fluidSystem.activeTexelCount() > 0 || actorRig.fluidSystem.listPortReservoirs().some((r) => r.leakEnabled && r.volumeMl > 0.01)),
      surface: 'studio',
    }),
  );
  const fallbackCheck = !params.illustrated
    ? { draw: false, fallback: undefined }
    : (() => {
        const poseOk = cast.every(({ rig }) => drawsPoseFromJoints(rig.getJointWorldPositions()));
        const fallback: DrawingFallbackReason = !pairFeaturesSupported ? 'feature' : poseOk ? undefined : 'pose';
        return { draw: !fallback, fallback };
      })();
  params.setDrawingFallback(fallbackCheck.fallback);
  const styleToUse = paired.session.figures ? resolveArtStyle('soft-anime-cel').render : params.art.render;
  const pairProfile = resolveStyleProfile(styleToUse);
  const pairEffectiveFlat = resolveEffectiveFlat2DStyle(params.flat2DStyle, pairProfile);
  const pairOverlayPass =
    params.flat2DStyle !== 'auto'
      ? pairEffectiveFlat === 'pixel-art'
        ? 'pixel-retro'
        : pairEffectiveFlat === 'pixel-modern'
          ? 'pixel-modern'
          : pairEffectiveFlat === 'watercolor'
            ? 'watercolor-paper'
            : pairEffectiveFlat === 'comic-halftone'
              ? 'comic-frame'
              : 'none'
      : (pairProfile.overlayPass ?? 'none');
  if (fallbackCheck.draw && params.overlay2DCanvasEl && params.passMode === 'color') {
    const wh = viewHeightAt(distance, camera.fov);
    params.setLastOrthoWorldHeight(wh);
    paintDrawingSurface({
      surface: params.overlay2DCanvasEl,
      cw,
      ch,
      flat2DStyle: params.flat2DStyle,
      flat2DFraming: params.flat2DFraming,
      artRender: params.art.render,
      paint: (ctx, illustration) =>
        drawCast(ctx, cast, {
          width: cw,
          height: ch,
          worldHeight: wh,
          target,
          yaw,
          pitchDeg: effPairPitch,
          pose: params.pose,
          style: params.art,
          elapsedSeconds: seconds,
          illustration,
        }),
    });
  } else if (params.isFlat2D && orthoCamera) {
    const orthoRes = syncOrthoCameraDirect({
      orthoCam: orthoCamera,
      target,
      worldHeight: viewHeightAt(distance, camera.fov),
      aspect: camera.aspect,
      yawRad: yaw,
      pitchRad: pitch,
    });
    params.setLastOrthoWorldHeight(orthoRes.worldHeight);
    const restoreFlat = beginFlatAnimeScenePass(
      scene,
      {
        renderer,
        hemiLight: params.hemiLight,
        keyLight: params.keyLight,
        rimLight: params.rimLight,
        fillLight: params.fillLight,
        floorGroup: params.floorGroup,
        shadowMesh: params.shadowMesh,
      },
      styleToUse,
      resolveStyleProfile(styleToUse),
      { renderStyle: params.flat2DStyle },
    );
    try {
      params.getLineartPass().render(renderer, scene, orthoCamera, {
        inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
        inkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain.value,
        enableCreaseLines: true,
      });
    } finally {
      restoreFlat();
    }
    applyPixelPostPassIfNeeded({
      flat2DStyle: pairEffectiveFlat,
      overlayCanvas: params.overlay2DCanvasEl,
      baseCanvas: params.canvasEl,
      cw,
      ch,
      overlayPass: pairOverlayPass,
    });
  } else if (params.flat2DStyle !== 'auto' || pairOverlayPass !== 'none') {
    const restoreFlat = beginFlatAnimeScenePass(
      scene,
      {
        renderer,
        hemiLight: params.hemiLight,
        keyLight: params.keyLight,
        rimLight: params.rimLight,
        fillLight: params.fillLight,
        floorGroup: params.floorGroup,
        shadowMesh: params.shadowMesh,
      },
      styleToUse,
      pairProfile,
      { renderStyle: params.flat2DStyle, hideStageHelpers: false },
    );
    try {
      if (params.passMode === 'color') {
        params.ghosts.draw(renderer, scene, camera, preview.group.children);
        if (!params.lowCost) {
          renderLineArtOverlay3D({
            renderer,
            scene,
            camera,
            render: styleToUse,
            lineartPass: params.getLineartPass(),
            inkColorScratch: params.lineArtInk,
            inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
          });
        }
      } else renderer.render(scene, camera);
    } finally {
      restoreFlat();
    }
    applyPixelPostPassIfNeeded({
      flat2DStyle: pairEffectiveFlat,
      overlayCanvas: params.overlay2DCanvasEl,
      baseCanvas: params.canvasEl,
      cw,
      ch,
      overlayPass: pairOverlayPass,
    });
  } else {
    if (params.passMode === 'color') {
      params.ghosts.draw(renderer, scene, camera, preview.group.children);
      if (!params.lowCost) {
        renderLineArtOverlay3D({
          renderer,
          scene,
          camera,
          render: styleToUse,
          lineartPass: params.getLineartPass(),
          inkColorScratch: params.lineArtInk,
        });
      }
    } else renderer.render(scene, camera);
    clearOverlay2DSurface(params.overlay2DCanvasEl);
  }
  finish();
  params.disposeRetiredRigs();
}
