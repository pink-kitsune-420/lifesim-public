import * as THREE from 'three';
import type { ArtStylePreset, MakeupConfig, RigPalette, SkeletonPose } from '@lifesim/bundled';
import {
  beginFlatAnimeScenePass,
  FLAT_ANIME_UNIFORMS,
  FlatAnimeLineartPass,
  isPixelShaderStyle,
  positionCameraForRig,
  projectJointsToScreen2D,
  resolveEffectiveFlat2DStyle,
  resolveRenderStyleFromRender,
  resolveStyleProfile,
  resolveStudioLighting,
  type Flat2DRenderStyle,
  type FullAnimationInput,
  type HumanoidJointKey,
  type OralAnimationInput,
  type Rig3DCameraPreset,
  type Rig3DInstance,
  type ScreenJoint2D,
} from '../../lib/rig3d';
import {
  applyChibiProportionsTemporary,
  applyPixelArtPass,
  evaluateRig2DFrame,
  illustrationForFlatStyle,
  paintRigActor,
  pixelArtTargetHeight,
  puppetDrawsCharacter,
  renderFlatAnimeHudOverlay2D,
  renderFlatAnimeOverlay2D,
  renderPixelGrid,
  renderRig2DStage,
  spriteUsesPuppet,
  syncOrthoCameraFromPerspective,
  type Flat2DFramingMode,
} from '../../lib/rig2d';
import { readRims } from '../../lib/rig2d/port-section';
import { renderLineArtOverlay3D } from './stage-rig-builder';
import { applyPixelPostPassIfNeeded, drawsPoseFromJoints, paintDrawingSurface, selectDrawingFallback } from './stage-render-loop';

export type CompareModeId = '3d' | '2.5d' | '2d' | 'sprite';

export interface CompareModeMeta {
  id: CompareModeId;
  label: string;
  shortLabel: string;
  rendererTarget: '3d' | '2d' | 'drawing' | 'sprites';
}

export const COMPARE_MODES: readonly CompareModeMeta[] = [
  { id: '3d', label: '3D', shortLabel: '3D', rendererTarget: '3d' },
  { id: '2.5d', label: '2.5D Cel', shortLabel: '2.5D', rendererTarget: '2d' },
  { id: '2d', label: '2D Puppet', shortLabel: '2D', rendererTarget: 'drawing' },
  { id: 'sprite', label: 'Sprites', shortLabel: 'Sprite', rendererTarget: 'sprites' },
];

export interface CompareModeSnapshot {
  id: CompareModeId;
  label: string;
  shortLabel: string;
  rendererTarget: CompareModeMeta['rendererTarget'];
  dataUrl: string;
  fallback?: string;
  pixelated?: boolean;
}

export const COMPARE_TILE_W = 216;
export const COMPARE_TILE_H = 288;

export function compareModeSignature(params: {
  styleId: string;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  cameraMode: Rig3DCameraPreset;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  speciesModel?: string;
  coatColor?: string;
  coatHex?: string;
  markingHex?: string;
  markingPattern?: string;
  topStyle?: string;
  bottomStyle?: string;
  dressState?: string;
  hairStyle?: string;
  expression?: string;
  bodyLoop?: string;
  showVitals: boolean;
  showSkeleton: boolean;
}): string {
  return [
    params.styleId,
    params.flat2DStyle,
    params.flat2DFraming,
    params.cameraMode,
    Math.round(params.yawDeg),
    Math.round(params.pitchDeg),
    params.zoom.toFixed(2),
    params.speciesModel ?? 'human',
    params.coatColor ?? '',
    params.coatHex ?? '',
    params.markingHex ?? '',
    params.markingPattern ?? '',
    params.topStyle ?? '',
    params.bottomStyle ?? '',
    params.dressState ?? 'clothed',
    params.hairStyle ?? '',
    params.expression ?? '',
    params.bodyLoop ?? '',
    params.showVitals ? 'v1' : 'v0',
    params.showSkeleton ? 's1' : 's0',
  ].join('|');
}

export interface CaptureCompareParams {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orthoCamera: THREE.OrthographicCamera;
  rig: Rig3DInstance;
  lineartPass: FlatAnimeLineartPass;
  inkColorScratch: THREE.Color;
  hemiLight: THREE.HemisphereLight | null;
  keyLight: THREE.DirectionalLight | null;
  rimLight: THREE.DirectionalLight | null;
  fillLight: THREE.DirectionalLight | null;
  floorGroup: THREE.Group | null;
  shadowMesh: THREE.Object3D | null;
  palette: RigPalette;
  pose: SkeletonPose;
  art: ArtStylePreset;
  playerLabel: string;
  cameraMode: Rig3DCameraPreset;
  inspectionPortId: string;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  panX: number;
  panY: number;
  focusPoint: THREE.Vector3 | null;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  flat2DShowVitals: boolean;
  flat2DShowSkeleton: boolean;
  showTailAside: boolean;
  drawingSeconds: number;
  animElapsed: number;
  animationState?: Partial<FullAnimationInput>;
  oralState?: OralAnimationInput;
  makeupConfig?: MakeupConfig;
  expressionOverride?: string;
  redrawMain?: () => void;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function compositeBackdropTile(src: HTMLCanvasElement, w: number, h: number, bg: string, pixelated: boolean): string {
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Subtle sprite checkerboard in the centre frame when pixelated/sprite
  if (pixelated) {
    const sz = 12;
    for (let y = 0; y < h; y += sz) {
      for (let x = 0; x < w; x += sz) {
        if ((x / sz + y / sz) % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.035)';
          ctx.fillRect(x, y, sz, sz);
        }
      }
    }
  }
  ctx.imageSmoothingEnabled = !pixelated;
  const scale = Math.min((w - 8) / Math.max(1, src.width), (h - 8) / Math.max(1, src.height));
  const dw = Math.round(src.width * scale);
  const dh = Math.round(src.height * scale);
  ctx.drawImage(src, Math.round((w - dw) * 0.5), Math.round((h - dh) * 0.5), dw, dh);
  return out.toDataURL('image/png');
}

/**
 * Capture synchronized `3D`, `2.5D`, `2D`, and `Sprites` snapshot cards using the existing
 * single WebGL renderer (zero extra WebGL contexts). Saves and restores all renderer/camera/scene state.
 */
export function captureCompareModeSnapshots(p: CaptureCompareParams): CompareModeSnapshot[] {
  const { renderer, scene, camera, orthoCamera, rig } = p;
  const w = COMPARE_TILE_W;
  const h = COMPARE_TILE_H;
  const aspect = w / h;

  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevPixelRatio = renderer.getPixelRatio();
  const prevBg = scene.background;
  const prevAspect = camera.aspect;
  const prevNear = camera.near;
  const prevFar = camera.far;
  const prevCamPos = camera.position.clone();
  const prevCamQuat = camera.quaternion.clone();
  const prevOrtho = {
    left: orthoCamera.left,
    right: orthoCamera.right,
    top: orthoCamera.top,
    bottom: orthoCamera.bottom,
    near: orthoCamera.near,
    far: orthoCamera.far,
    zoom: orthoCamera.zoom,
    pos: orthoCamera.position.clone(),
    quat: orthoCamera.quaternion.clone(),
  };

  const styleProfile = resolveStyleProfile(p.art.render);
  const renderStyle = resolveRenderStyleFromRender(p.art.render);
  const effectiveFlatStyle = resolveEffectiveFlat2DStyle(p.flat2DStyle, styleProfile);
  const effectiveOverlayPass =
    p.flat2DStyle !== 'auto'
      ? effectiveFlatStyle === 'pixel-art'
        ? 'pixel-retro'
        : effectiveFlatStyle === 'pixel-modern'
          ? 'pixel-modern'
          : effectiveFlatStyle === 'watercolor'
            ? 'watercolor-paper'
            : effectiveFlatStyle === 'comic-halftone'
              ? 'comic-frame'
              : 'none'
      : (styleProfile.overlayPass ?? 'none');
  const pixelActive = isPixelShaderStyle(effectiveFlatStyle) || effectiveOverlayPass === 'pixel-retro' || effectiveOverlayPass === 'pixel-modern';

  const yawRad = (p.yawDeg * Math.PI) / 180;
  const pitchRad = (p.pitchDeg * Math.PI) / 180;
  const tileOverlay = makeCanvas(w, h);
  const snap3dOut = makeCanvas(w, h);
  const snap25dOut = makeCanvas(w, h);
  const snap2dOut = makeCanvas(w, h);

  let url3d = '';
  let url25d = '';
  let url2d = '';
  let urlSprite = '';
  let fallback2d: string | undefined;
  let fallbackSprite: string | undefined;

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const sockets = rig.getInteractionSockets?.();
    const camTarget = positionCameraForRig(camera, rig, p.cameraMode, yawRad, pitchRad, p.zoom, p.panY, p.inspectionPortId, {
      panX: p.panX,
      focus: p.focusPoint,
      sockets,
    });
    const dist = Math.max(0.01, camera.position.distanceTo(camTarget));

    // ── 1. 3D snapshot ──
    scene.background = new THREE.Color(resolveStudioLighting(p.art.render).backdrop);
    rig.updateVisibility?.(camera);
    const useStylized3D = p.flat2DStyle !== 'auto' || effectiveOverlayPass !== 'none';
    if (useStylized3D) {
      const restoreFlat = beginFlatAnimeScenePass(
        scene,
        {
          renderer,
          hemiLight: p.hemiLight,
          keyLight: p.keyLight,
          rimLight: p.rimLight,
          fillLight: p.fillLight,
          floorGroup: p.floorGroup,
          shadowMesh: p.shadowMesh,
        },
        p.art.render,
        styleProfile,
        { renderStyle: p.flat2DStyle, hideStageHelpers: false },
      );
      try {
        renderer.clear(true, true, true);
        renderer.render(scene, camera);
        renderLineArtOverlay3D({
          renderer,
          scene,
          camera,
          render: p.art.render,
          lineartPass: p.lineartPass,
          inkColorScratch: p.inkColorScratch,
          inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
        });
      } finally {
        restoreFlat();
      }
      applyPixelPostPassIfNeeded({
        flat2DStyle: effectiveFlatStyle,
        overlayCanvas: tileOverlay,
        baseCanvas: renderer.domElement,
        cw: w,
        ch: h,
        overlayPass: effectiveOverlayPass,
      });
    } else {
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      renderLineArtOverlay3D({
        renderer,
        scene,
        camera,
        render: p.art.render,
        lineartPass: p.lineartPass,
        inkColorScratch: p.inkColorScratch,
      });
    }
    const ctx3d = snap3dOut.getContext('2d');
    if (ctx3d) {
      ctx3d.clearRect(0, 0, w, h);
      ctx3d.drawImage(renderer.domElement, 0, 0, w, h);
      if (useStylized3D && (pixelActive || effectiveOverlayPass === 'watercolor-paper' || effectiveOverlayPass === 'comic-frame')) {
        ctx3d.drawImage(tileOverlay, 0, 0, w, h);
      }
    }
    url3d = snap3dOut.toDataURL('image/png');
    p.lineartPass.invalidateIdCache();

    // ── 2. 2.5D snapshot ──
    syncOrthoCameraFromPerspective({
      orthoCam: orthoCamera,
      perspCam: camera,
      target: camTarget,
      dist,
      aspect,
      framingMode: p.flat2DFraming,
      rig,
      zoom: p.zoom,
      panX: p.panX,
      panY: p.panY,
      yawRad,
      preset: p.cameraMode,
    });
    rig.updateVisibility?.(orthoCamera);
    const restoreFlat25 = beginFlatAnimeScenePass(
      scene,
      {
        renderer,
        hemiLight: p.hemiLight,
        keyLight: p.keyLight,
        rimLight: p.rimLight,
        fillLight: p.fillLight,
        floorGroup: p.floorGroup,
        shadowMesh: p.shadowMesh,
      },
      p.art.render,
      styleProfile,
      { renderStyle: p.flat2DStyle },
    );
    const restoreChibi = p.flat2DFraming === 'chibi' && !styleProfile.chibiMode ? applyChibiProportionsTemporary(rig) : null;
    let joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>> = {};
    try {
      p.lineartPass.render(renderer, scene, orthoCamera, {
        inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
        inkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain.value,
        enableCreaseLines: true,
      });
      joints2D = projectJointsToScreen2D(rig.getJointWorldPositions(), orthoCamera, w, h);
    } finally {
      restoreChibi?.();
      restoreFlat25();
    }
    const ovCtx = tileOverlay.getContext('2d');
    if (ovCtx) {
      const overlayOpts = {
        width: w,
        height: h,
        palette: p.palette,
        joints2D,
        elapsedSeconds: p.animElapsed,
        yawDeg: p.yawDeg,
        pitchDeg: p.pitchDeg,
        framingMode: p.flat2DFraming,
        showVitalsFx: p.flat2DShowVitals,
        showSkeleton: p.flat2DShowSkeleton,
        showGroundShadow: true,
        renderStyle: effectiveFlatStyle,
        skipHudOverlays: isPixelShaderStyle(effectiveFlatStyle),
        playerLabel: p.playerLabel,
        style: p.art,
        animationState: p.animationState,
      };
      ovCtx.setTransform(1, 0, 0, 1, 0, 0);
      renderFlatAnimeOverlay2D(ovCtx, overlayOpts);
      if (isPixelShaderStyle(effectiveFlatStyle)) {
        const preset = effectiveFlatStyle === 'pixel-modern' ? 'modern' : 'retro';
        applyPixelArtPass(renderer.domElement, tileOverlay, {
          preset,
          targetHeight: pixelArtTargetHeight(preset, p.flat2DFraming),
          overlayCanvas: tileOverlay,
          transparent: false,
        });
        ovCtx.setTransform(1, 0, 0, 1, 0, 0);
        renderFlatAnimeHudOverlay2D(ovCtx, overlayOpts);
      }
    }
    const ctx25 = snap25dOut.getContext('2d');
    if (ctx25) {
      ctx25.clearRect(0, 0, w, h);
      if (!isPixelShaderStyle(effectiveFlatStyle)) ctx25.drawImage(renderer.domElement, 0, 0, w, h);
      ctx25.drawImage(tileOverlay, 0, 0, w, h);
    }
    url25d = snap25dOut.toDataURL('image/png');

    // ── 3. 2D Puppet snapshot (or flat-from-3D fallback) ──
    const liveJoints = rig.getJointWorldPositions();
    const poseSupported = drawsPoseFromJoints(liveJoints);
    const hasActiveFluids =
      !!rig.fluidSystem &&
      (rig.fluidSystem.activeTexelCount() > 0 || rig.fluidSystem.listPortReservoirs().some((r) => r.leakEnabled && r.volumeMl > 0.01));
    const decision = selectDrawingFallback(
      true,
      p.pitchDeg,
      () => poseSupported,
      puppetDrawsCharacter(p.palette, { makeup: p.makeupConfig, animationState: p.animationState, hasActiveFluids, surface: 'studio' }),
    );
    if (decision.draw) {
      paintDrawingSurface({
        surface: snap2dOut,
        cw: w,
        ch: h,
        flat2DStyle: p.flat2DStyle,
        flat2DFraming: p.flat2DFraming,
        artRender: p.art.render,
        paint: (ctx, illustration) =>
          renderRig2DStage(ctx, {
            width: w,
            height: h,
            style: p.art,
            elapsedSeconds: p.drawingSeconds,
            primary: {
              palette: p.palette,
              pose: p.pose,
              actorAge: p.palette.age,
              actorId: p.palette.actorId,
              yawDeg: -p.yawDeg,
              animationState: p.animationState,
              oralState: p.oralState,
              expressionOverride: p.expressionOverride,
              liveJoints3D: liveJoints,
              pitchDeg: p.pitchDeg,
              legLoad: rig.getQuadrupedLoad?.(),
              readRim: readRims(rig),
              illustration,
              tailAside: p.showTailAside,
            },
            cameraMode: p.cameraMode,
            representationMode: p.flat2DFraming === 'auto' ? (styleProfile.chibiMode ? 'chibi' : 'anime') : p.flat2DFraming,
            userZoom: p.zoom,
            userPanX: -p.panX * h * 0.5,
            userPanY: p.panY * h * 0.5,
            showVitalsFx: p.flat2DShowVitals,
            showSkeleton: p.flat2DShowSkeleton,
          }),
      });
      url2d = snap2dOut.toDataURL('image/png');
    } else {
      url2d = url25d;
      fallback2d = decision.fallback === 'tilt' ? '3D at tilt' : decision.fallback === 'feature' ? '3D for look' : '3D for pose';
    }

    // ── 4. Native Sprite snapshot ──
    const treatment: 'standard' | 'modern' | 'retro' =
      renderStyle.id === 'pixel-art' || effectiveFlatStyle === 'pixel-art'
        ? 'retro'
        : renderStyle.id === 'pixel-modern' || effectiveFlatStyle === 'pixel-modern'
          ? 'modern'
          : 'standard';
    const spW = treatment === 'retro' ? 56 : treatment === 'modern' ? 80 : 128;
    const spH = treatment === 'retro' ? 64 : treatment === 'modern' ? 92 : 148;
    const spriteSrc = makeCanvas(spW, spH);
    const usesPuppet = spriteUsesPuppet(p.palette, [{ pitchDeg: p.pitchDeg }], {
      makeup: p.makeupConfig,
      animationState: p.animationState,
      hasActiveFluids,
    });
    if (usesPuppet) {
      const sctx = spriteSrc.getContext('2d');
      if (sctx) {
        const ppm = treatment === 'retro' ? 28 : treatment === 'modern' ? 40 : 62;
        const heightFactor = Math.max(0.82, Math.min(1.18, Number.isFinite(p.palette.heightScale) ? p.palette.heightScale! : 1));
        const frame = evaluateRig2DFrame({
          palette: p.palette,
          pose: p.pose,
          actorId: p.palette.actorId,
          animationState: p.animationState,
          elapsedSeconds: p.drawingSeconds,
          stageMetres: true,
          stageWidth: spW,
          stageHeight: spH,
          centerX: spW * 0.5,
          groundY: spH * 0.9,
          figureHeightPx: (ppm * 1.68) / heightFactor,
          yawDeg: -p.yawDeg,
          pitchDeg: p.pitchDeg,
          representationMode: styleProfile.chibiMode ? 'chibi' : 'anime',
          showVitalsFx: false,
          liveJoints3D: liveJoints,
          expressionOverride: p.expressionOverride,
          body: p.art.render.body?.shape,
        });
        paintRigActor(
          sctx,
          frame,
          {
            palette: p.palette,
            pose: p.pose,
            actorAge: p.palette.age,
            actorId: p.palette.actorId,
            hideShadow: true,
            animationState: p.animationState,
            illustration: illustrationForFlatStyle(p.flat2DStyle, p.art.render),
          },
          p.art,
        );
      }
    } else {
      fallbackSprite = '3D bake';
      const sctx = spriteSrc.getContext('2d');
      if (sctx) {
        sctx.imageSmoothingEnabled = treatment === 'standard';
        sctx.drawImage(snap25dOut, 0, 0, spW, spH);
      }
    }
    const finalSprite =
      treatment === 'standard'
        ? spriteSrc
        : (renderPixelGrid(spriteSrc, { preset: treatment, targetHeight: spH, transparent: true }, spW / spH) ?? spriteSrc);
    urlSprite = compositeBackdropTile(finalSprite, w, h, '#141824', treatment !== 'standard' || pixelActive);
  } finally {
    // Restore renderer, cameras, and scene cleanly so the main viewport never glitches.
    renderer.setPixelRatio(prevPixelRatio);
    if (prevSize.x > 0 && prevSize.y > 0) renderer.setSize(prevSize.x, prevSize.y, false);
    camera.aspect = prevAspect;
    camera.near = prevNear;
    camera.far = prevFar;
    camera.position.copy(prevCamPos);
    camera.quaternion.copy(prevCamQuat);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    orthoCamera.left = prevOrtho.left;
    orthoCamera.right = prevOrtho.right;
    orthoCamera.top = prevOrtho.top;
    orthoCamera.bottom = prevOrtho.bottom;
    orthoCamera.near = prevOrtho.near;
    orthoCamera.far = prevOrtho.far;
    orthoCamera.zoom = prevOrtho.zoom;
    orthoCamera.position.copy(prevOrtho.pos);
    orthoCamera.quaternion.copy(prevOrtho.quat);
    orthoCamera.updateProjectionMatrix();
    orthoCamera.updateMatrixWorld();

    scene.background = prevBg;
    p.lineartPass.invalidateIdCache();
    p.redrawMain?.();
  }

  return [
    { ...COMPARE_MODES[0]!, dataUrl: url3d, pixelated: pixelActive },
    { ...COMPARE_MODES[1]!, dataUrl: url25d, pixelated: pixelActive },
    { ...COMPARE_MODES[2]!, dataUrl: url2d, fallback: fallback2d, pixelated: pixelActive },
    { ...COMPARE_MODES[3]!, dataUrl: urlSprite, fallback: fallbackSprite, pixelated: true },
  ];
}
