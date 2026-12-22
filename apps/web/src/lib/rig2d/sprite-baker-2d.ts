import * as THREE from 'three';
import { applyCharacterToneMapping } from '../rig3d/tone-mapping';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ArtStylePreset, RigPalette, SkeletonPose } from '@lifesim/bundled';
import { getActiveAnatomyDetail } from '../rig3d/anatomy-detail';
import { buildProceduralAnimeRig } from '../rig3d/procedural-anime-rig';
import { beginFlatAnimeScenePass, isPixelShaderStyle, resolveEffectiveFlat2DStyle, type Flat2DRenderStyle } from '../rig3d/flat-anime-uniforms';
import { positionCameraForRig, projectJointsToScreen2D, type ScreenJoint2D } from '../rig3d/multipass-ai-renderer';
import { createZipBlob } from '../rig3d/zip-store';
import { resolveStyleProfile } from '../rig3d/style-profile';
import { cadenceFps, resolveEffectiveCadencePolicy, type CadenceOverride } from '../presentation/motion-cadence';
import { resolveRenderStyleFromRender } from '../rig3d/render-styles';
import type { FullAnimationInput, HumanoidJointKey, Rig3DInstance } from '../rig3d/rig3d-types';
import type { OralAnimationInput } from '../rig3d/oral-anatomy';
import { viewAngleToYawDeg, type Rig2DViewAngle } from './rig2d-skeleton';
import { applyChibiProportionsTemporary, syncOrthoCameraFromPerspective, type Flat2DFramingMode } from './flat-anime-camera';
import { renderFlatAnimeHudOverlay2D, renderFlatAnimeOverlay2D } from './anime-overlay-2d';
import { applyPixelArtPass, pixelArtTargetHeight } from './pixel-art-pass';

/** Strict <2 MB memory budget across all cached baked 2D anime sprites. */
export const MAX_BAKED_SPRITE_CACHE_BYTES = 1_900_000;
const BAKER_IDLE_DISPOSE_MS = 30_000;

export interface BakedSpriteEntry<TCanvas = HTMLCanvasElement> {
  key: string;
  canvas: TCanvas;
  width: number;
  height: number;
  bytes: number;
  joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>>;
}

/** Pure bounded LRU cache holding at most `maxBytes` of baked 2D sprite canvases. */
export class BakedSpriteCache<TCanvas = HTMLCanvasElement> {
  private readonly entries = new Map<string, BakedSpriteEntry<TCanvas>>();
  private total = 0;

  constructor(readonly maxBytes = MAX_BAKED_SPRITE_CACHE_BYTES) {}

  get totalBytes(): number {
    return this.total;
  }

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): BakedSpriteEntry<TCanvas> | null {
    const found = this.entries.get(key);
    if (!found) return null;
    this.entries.delete(key);
    this.entries.set(key, found);
    return found;
  }

  set(entry: BakedSpriteEntry<TCanvas>): boolean {
    if (!entry.key || entry.bytes <= 0 || entry.bytes > this.maxBytes) return false;
    const prev = this.entries.get(entry.key);
    if (prev) {
      this.entries.delete(entry.key);
      this.total -= prev.bytes;
    }
    while (this.entries.size > 0 && this.total + entry.bytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey)!;
      this.entries.delete(oldestKey);
      this.total -= oldest.bytes;
    }
    this.entries.set(entry.key, entry);
    this.total += entry.bytes;
    return true;
  }

  clear(): void {
    this.entries.clear();
    this.total = 0;
  }
}

export interface BakeFlatAnimeSpriteRequest {
  palette: RigPalette;
  pose: SkeletonPose;
  style: ArtStylePreset;
  viewAngle?: Rig2DViewAngle;
  framingMode?: Flat2DFramingMode;
  renderStyle?: Flat2DRenderStyle;
  width?: number;
  height?: number;
  animationState?: Partial<FullAnimationInput>;
  oralState?: Partial<OralAnimationInput>;
  expressionOverride?: string;
  showVitalsFx?: boolean;
  playerLabel?: string;
  cadenceOverride?: CadenceOverride;
}

const spriteCache = new BakedSpriteCache<HTMLCanvasElement>(MAX_BAKED_SPRITE_CACHE_BYTES);

let offscreenRenderer: THREE.WebGLRenderer | null = null;
let offscreenEnvRT: THREE.WebGLRenderTarget | null = null;
let offscreenScene: THREE.Scene | null = null;
let offscreenHemi: THREE.HemisphereLight | null = null;
let offscreenKey: THREE.DirectionalLight | null = null;
let offscreenRim: THREE.DirectionalLight | null = null;
let offscreenFill: THREE.DirectionalLight | null = null;
let bakerFailed = false;
let idleDisposeTimer: ReturnType<typeof setTimeout> | null = null;
let bakerQueue: Promise<unknown> = Promise.resolve();

function disposeOffscreenBaker(): void {
  if (idleDisposeTimer) {
    clearTimeout(idleDisposeTimer);
    idleDisposeTimer = null;
  }
  offscreenEnvRT?.dispose();
  offscreenEnvRT = null;
  offscreenScene = null;
  offscreenHemi = null;
  offscreenKey = null;
  offscreenRim = null;
  offscreenFill = null;
  offscreenRenderer?.dispose();
  offscreenRenderer = null;
}

function scheduleIdleDispose(): void {
  if (idleDisposeTimer) clearTimeout(idleDisposeTimer);
  idleDisposeTimer = setTimeout(() => {
    disposeOffscreenBaker();
  }, BAKER_IDLE_DISPOSE_MS);
}

function ensureOffscreenBaker(): {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  hemi: THREE.HemisphereLight;
  key: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
} | null {
  if (bakerFailed || typeof document === 'undefined') return null;
  if (!offscreenRenderer || !offscreenScene || !offscreenHemi || !offscreenKey || !offscreenRim || !offscreenFill) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 384;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
        stencil: false,
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      applyCharacterToneMapping(renderer, 0.86, 'flat');
      renderer.setClearColor(0x000000, 0);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      offscreenEnvRT = pmrem.fromScene(room, 0.04);
      scene.environment = offscreenEnvRT.texture;
      room.dispose();
      pmrem.dispose();

      const hemi = new THREE.HemisphereLight('#f4f2ff', '#8f6f8a', 0.68);
      const key = new THREE.DirectionalLight('#fff9f4', 1.32);
      const rim = new THREE.DirectionalLight('#ffe8cb', 0.72);
      const fill = new THREE.DirectionalLight('#e8eeff', 0.44);
      scene.add(hemi, key, rim, fill);

      offscreenRenderer = renderer;
      offscreenScene = scene;
      offscreenHemi = hemi;
      offscreenKey = key;
      offscreenRim = rim;
      offscreenFill = fill;
    } catch {
      bakerFailed = true;
      disposeOffscreenBaker();
      return null;
    }
  }
  scheduleIdleDispose();
  return {
    renderer: offscreenRenderer,
    scene: offscreenScene,
    hemi: offscreenHemi,
    key: offscreenKey,
    rim: offscreenRim,
    fill: offscreenFill,
  };
}

export function bakedSpriteCacheKey(req: BakeFlatAnimeSpriteRequest): string {
  const { palette, pose, style } = req;
  const profile = resolveStyleProfile(style.render);
  const effectiveStyle = resolveEffectiveFlat2DStyle(req.renderStyle ?? 'auto', profile);
  return JSON.stringify({
    v: 3,
    w: req.width ?? 256,
    h: req.height ?? 384,
    ang: req.viewAngle ?? palette.viewAngle ?? 'three-quarter',
    mode: req.framingMode ?? 'auto',
    rstyle: effectiveStyle,
    renderStyleId: profile.renderStyleId,
    ...(req.cadenceOverride && req.cadenceOverride !== 'auto' ? { cadenceOverride: req.cadenceOverride } : {}),
    expr: req.expressionOverride ?? palette.expression ?? 'calm',
    fx: req.showVitalsFx ?? true,
    styleId: style.id,
    render: style.render,
    pose,
    palette: {
      ...palette,
      customBodyLayers: undefined,
      displayName: undefined,
    },
  });
}

/** Read an already-baked 2D anime sprite synchronously if cached. */
export function getCachedFlatAnimeSprite2D(req: BakeFlatAnimeSpriteRequest): BakedSpriteEntry<HTMLCanvasElement> | null {
  return spriteCache.get(bakedSpriteCacheKey(req));
}

/**
 * Bake a transparent 2.5D Flat-Anime PNG sprite canvas from an offscreen orthographic render of the live rig.
 * Returns null gracefully when WebGL is unavailable so callers can render the pure Canvas 2D fallback.
 */
export function bakeFlatAnimeSprite2D(req: BakeFlatAnimeSpriteRequest): Promise<BakedSpriteEntry<HTMLCanvasElement> | null> {
  const key = bakedSpriteCacheKey(req);
  const hit = spriteCache.get(key);
  if (hit) return Promise.resolve(hit);

  const task = bakerQueue.then(async (): Promise<BakedSpriteEntry<HTMLCanvasElement> | null> => {
    const again = spriteCache.get(key);
    if (again) return again;

    const baker = ensureOffscreenBaker();
    if (!baker) return null;

    const width = Math.max(96, Math.min(512, Math.round(req.width ?? 256)));
    const height = Math.max(128, Math.min(768, Math.round(req.height ?? 384)));
    const framingMode = req.framingMode ?? 'auto';
    const profile = resolveStyleProfile(req.style.render);
    const renderStyle = resolveEffectiveFlat2DStyle(req.renderStyle ?? 'auto', profile);
    const viewAngle = req.viewAngle ?? (req.palette.viewAngle as Rig2DViewAngle | undefined) ?? 'three-quarter';
    const yawDeg = viewAngleToYawDeg(viewAngle);
    const yawRad = THREE.MathUtils.degToRad(yawDeg);

    let tempRig: Rig3DInstance | null = null;
    try {
      tempRig = buildProceduralAnimeRig(req.palette, req.style.render, {
        detailPreset: { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false },
      });
      tempRig.applyPose(req.pose);
      if (req.expressionOverride) tempRig.setExpression?.(req.expressionOverride);
      if (req.oralState) tempRig.setOralState?.(req.oralState);
      if (req.animationState) tempRig.setAnimationState?.(req.animationState);
      tempRig.update(0, 0);
      baker.scene.add(tempRig.root);

      const aspect = width / height;
      const perspCam = new THREE.PerspectiveCamera(34, aspect, 0.05, 30);
      const target = positionCameraForRig(perspCam, tempRig, 'full', yawRad, 0.03, 1);
      const dist = perspCam.position.distanceTo(target);
      const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);
      syncOrthoCameraFromPerspective({
        orthoCam,
        perspCam,
        target,
        dist,
        aspect,
        framingMode,
        rig: tempRig,
        zoom: 1,
        yawRad,
        preset: 'full',
      });

      baker.renderer.setPixelRatio(1);
      baker.renderer.setSize(width, height, false);
      tempRig.updateVisibility?.(orthoCam);

      const restoreFlat = beginFlatAnimeScenePass(
        baker.scene,
        {
          renderer: baker.renderer,
          hemiLight: baker.hemi,
          keyLight: baker.key,
          rimLight: baker.rim,
          fillLight: baker.fill,
        },
        req.style.render,
        profile,
        { transparentBackdrop: true, renderStyle },
      );
      const restoreChibi = framingMode === 'chibi' && !profile.chibiMode ? applyChibiProportionsTemporary(tempRig) : null;
      let joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>> = {};
      try {
        baker.renderer.setClearColor(0x000000, 0);
        baker.renderer.clear(true, true, true);
        baker.renderer.render(baker.scene, orthoCam);
        joints2D = projectJointsToScreen2D(tempRig.getJointWorldPositions(), orthoCam, width, height);
      } finally {
        restoreChibi?.();
        restoreFlat();
      }

      const outCanvas = document.createElement('canvas');
      outCanvas.width = width;
      outCanvas.height = height;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(baker.renderer.domElement, 0, 0, width, height);

      const pixelMode = isPixelShaderStyle(renderStyle);
      const overlayOpts = {
        width,
        height,
        palette: req.palette,
        joints2D,
        elapsedSeconds: 0,
        yawDeg,
        pitchDeg: 0,
        framingMode,
        showVitalsFx: req.showVitalsFx ?? true,
        showSkeleton: false,
        showGroundShadow: false,
        renderStyle,
        transparentBackdrop: true,
        skipHudOverlays: pixelMode,
        playerLabel: req.playerLabel,
        style: req.style,
        animationState: req.animationState,
      };
      // Composite transparent overlay FX canvas on top without destroying alpha channel
      const fxCanvas = document.createElement('canvas');
      fxCanvas.width = width;
      fxCanvas.height = height;
      const fxCtx = fxCanvas.getContext('2d');
      if (fxCtx) {
        renderFlatAnimeOverlay2D(fxCtx, overlayOpts);
        ctx.drawImage(fxCanvas, 0, 0);
      }
      if (pixelMode) {
        const preset = renderStyle === 'pixel-modern' ? 'modern' : 'retro';
        applyPixelArtPass(outCanvas, outCanvas, {
          preset,
          targetHeight: pixelArtTargetHeight(preset, framingMode),
          transparent: true,
        });
        renderFlatAnimeHudOverlay2D(ctx, overlayOpts);
      }

      const entry: BakedSpriteEntry<HTMLCanvasElement> = {
        key,
        canvas: outCanvas,
        width,
        height,
        bytes: width * height * 4,
        joints2D,
      };
      spriteCache.set(entry);
      return entry;
    } catch {
      return null;
    } finally {
      if (tempRig) {
        baker.scene.remove(tempRig.root);
        tempRig.dispose();
      }
      scheduleIdleDispose();
    }
  });

  bakerQueue = task.catch(() => undefined);
  return task;
}

export interface TurnaroundSheetExportOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  perspCam: THREE.PerspectiveCamera;
  orthoCam: THREE.OrthographicCamera;
  rig: Rig3DInstance;
  palette: RigPalette;
  style: ArtStylePreset;
  framingMode?: Flat2DFramingMode;
  renderStyle?: Flat2DRenderStyle;
  cadenceOverride?: CadenceOverride;
  showVitalsFx?: boolean;
  name?: string;
  frameWidth?: number;
  frameHeight?: number;
  hemiLight?: THREE.HemisphereLight | null;
  keyLight?: THREE.DirectionalLight | null;
  rimLight?: THREE.DirectionalLight | null;
  fillLight?: THREE.DirectionalLight | null;
  floorGroup?: THREE.Object3D | null;
  shadowMesh?: THREE.Object3D | null;
  /**
   * The views to bake, e.g. a presentation angle set. Leave out for the classic 5-angle turnaround. A view without a
   * yaw (tilt only) is baked from the front.
   */
  views?: readonly { id: string; yawDeg?: number; pitchDeg?: number }[];
  /** Recorded in the manifest with the views. */
  angleSetId?: string;
  /** Optional post-pass hook to overlay cached AI-polished frames and attach metadata to `sheet-meta.json`. */
  aiPolishOverlay?: (
    sheetCtx: CanvasRenderingContext2D,
    slots: ReadonlyArray<{ id: string; yawDeg: number; pitchDeg: number }>,
    frameWidth: number,
    frameHeight: number,
  ) => Record<string, unknown> | null;
}

const SHEET_ANGLES: Array<{ id: Rig2DViewAngle; yawDeg: number }> = [
  { id: 'front', yawDeg: 0 },
  { id: 'three-quarter', yawDeg: -35 },
  { id: 'side', yawDeg: 90 },
  { id: 'three-quarter-back', yawDeg: 145 },
  { id: 'back', yawDeg: 180 },
];

/**
 * Capture a crisp 5-angle transparent PNG turnaround sprite sheet + JSON skeleton/frame manifest
 * directly from the live Studio orthographic 2.5D Flat-Anime renderer.
 */
export async function exportFlatAnimeSpriteSheetZip(opts: TurnaroundSheetExportOptions): Promise<Blob> {
  const {
    renderer,
    scene,
    perspCam,
    orthoCam,
    rig,
    palette,
    style,
    framingMode = 'auto',
    renderStyle: requestedRenderStyle = 'auto',
    showVitalsFx = true,
    name = 'character',
    frameWidth = 512,
    frameHeight = 768,
  } = opts;

  const profile = resolveStyleProfile(style.render);
  const renderStyle = resolveEffectiveFlat2DStyle(requestedRenderStyle, profile);
  // The classic turnaround keeps its slight 0.02 rad lift; a chosen view set bakes at each view's own tilt.
  const slots = opts.views?.length
    ? opts.views.map((v) => ({ id: v.id, yawDeg: v.yawDeg ?? 0, pitchDeg: v.pitchDeg ?? 0, pitchRad: THREE.MathUtils.degToRad(v.pitchDeg ?? 0) }))
    : SHEET_ANGLES.map((a) => ({ ...a, pitchDeg: 0, pitchRad: 0.02 }));

  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevRatio = renderer.getPixelRatio();
  const prevAspect = perspCam.aspect;
  const prevClearCol = renderer.getClearColor(new THREE.Color());
  const prevClearAlpha = renderer.getClearAlpha();

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = frameWidth * slots.length;
  sheetCanvas.height = frameHeight;
  const sheetCtx = sheetCanvas.getContext('2d')!;

  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = frameWidth;
  fxCanvas.height = frameHeight;
  const fxCtx = fxCanvas.getContext('2d')!;

  const manifestFrames: Array<{
    id: string;
    yawDeg: number;
    pitchDeg: number;
    x: number;
    y: number;
    width: number;
    height: number;
    joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>>;
  }> = [];

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(frameWidth, frameHeight, false);
    const aspect = frameWidth / frameHeight;
    perspCam.aspect = aspect;
    perspCam.updateProjectionMatrix();

    const restoreFlat = beginFlatAnimeScenePass(
      scene,
      {
        renderer,
        hemiLight: opts.hemiLight,
        keyLight: opts.keyLight,
        rimLight: opts.rimLight,
        fillLight: opts.fillLight,
        floorGroup: opts.floorGroup,
        shadowMesh: opts.shadowMesh,
      },
      style.render,
      profile,
      { transparentBackdrop: true, renderStyle },
    );
    const restoreChibi = framingMode === 'chibi' && !profile.chibiMode ? applyChibiProportionsTemporary(rig) : null;

    try {
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i]!;
        const yawRad = THREE.MathUtils.degToRad(slot.yawDeg);
        const target = positionCameraForRig(perspCam, rig, 'full', yawRad, slot.pitchRad, 1);
        const dist = perspCam.position.distanceTo(target);
        syncOrthoCameraFromPerspective({
          orthoCam,
          perspCam,
          target,
          dist,
          aspect,
          framingMode,
          rig,
          zoom: 1,
          yawRad,
          preset: 'full',
        });
        rig.updateVisibility?.(orthoCam);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        renderer.render(scene, orthoCam);

        const ox = i * frameWidth;
        const joints2D = projectJointsToScreen2D(rig.getJointWorldPositions(), orthoCam, frameWidth, frameHeight);
        const pixelMode = isPixelShaderStyle(renderStyle);
        const overlayOpts = {
          width: frameWidth,
          height: frameHeight,
          palette,
          joints2D,
          elapsedSeconds: 0,
          yawDeg: slot.yawDeg,
          pitchDeg: slot.pitchDeg,
          framingMode,
          showVitalsFx,
          showSkeleton: false,
          showGroundShadow: false,
          renderStyle,
          transparentBackdrop: true,
          skipHudOverlays: pixelMode,
          playerLabel: name,
          style,
        };
        if (pixelMode) {
          fxCtx.clearRect(0, 0, frameWidth, frameHeight);
          if (showVitalsFx || framingMode === 'vn-portrait') {
            renderFlatAnimeOverlay2D(fxCtx, overlayOpts);
          }
          const preset = renderStyle === 'pixel-modern' ? 'modern' : 'retro';
          applyPixelArtPass(renderer.domElement, fxCanvas, {
            preset,
            targetHeight: pixelArtTargetHeight(preset, framingMode),
            overlayCanvas: fxCanvas,
            transparent: true,
          });
          sheetCtx.drawImage(fxCanvas, ox, 0);
          if (framingMode === 'vn-portrait') {
            fxCtx.clearRect(0, 0, frameWidth, frameHeight);
            renderFlatAnimeHudOverlay2D(fxCtx, overlayOpts);
            sheetCtx.drawImage(fxCanvas, ox, 0);
          }
        } else {
          sheetCtx.drawImage(renderer.domElement, ox, 0, frameWidth, frameHeight);
          if (showVitalsFx || framingMode === 'vn-portrait') {
            renderFlatAnimeOverlay2D(fxCtx, overlayOpts);
            sheetCtx.drawImage(fxCanvas, ox, 0);
          }
        }

        manifestFrames.push({
          id: slot.id,
          yawDeg: slot.yawDeg,
          pitchDeg: slot.pitchDeg,
          x: ox,
          y: 0,
          width: frameWidth,
          height: frameHeight,
          joints2D,
        });
      }
    } finally {
      restoreChibi?.();
      restoreFlat();
    }
  } finally {
    renderer.setClearColor(prevClearCol, prevClearAlpha);
    renderer.setPixelRatio(prevRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    perspCam.aspect = prevAspect;
    perspCam.updateProjectionMatrix();
  }

  const aiPolishMeta = opts.aiPolishOverlay ? opts.aiPolishOverlay(sheetCtx, slots, frameWidth, frameHeight) : null;

  const pngBlob = await new Promise<Blob | null>((resolve) => sheetCanvas.toBlob(resolve, 'image/png'));
  if (!pngBlob) throw new Error('Failed to encode 2D turnaround PNG sprite sheet.');
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

  const resolvedRenderStyle = resolveRenderStyleFromRender(style.render);
  const effectiveCadence = resolveEffectiveCadencePolicy(resolvedRenderStyle.motion, opts.cadenceOverride);
  return createZipBlob([
    { name: 'turnaround-sheet.png', data: pngBytes },
    {
      name: 'sheet-meta.json',
      data: JSON.stringify(
        {
          version: 1,
          character: name,
          artStyle: style.id,
          renderStyleId: resolvedRenderStyle.id,
          cadence: {
            id: effectiveCadence.cadence,
            fps: cadenceFps(effectiveCadence.cadence) || 60,
            holdFrames: effectiveCadence.holdFrames,
            poseHoldFrames: effectiveCadence.poseHoldFrames,
            stepCameraTurn: effectiveCadence.stepCameraTurn,
            source: opts.cadenceOverride && opts.cadenceOverride !== 'auto' ? 'override' : 'style',
          },
          angleSet: opts.angleSetId ?? 'turnaround',
          framingMode,
          sheetWidth: sheetCanvas.width,
          sheetHeight: sheetCanvas.height,
          frameWidth,
          frameHeight,
          frames: manifestFrames,
          ...(aiPolishMeta ? { aiPolish: aiPolishMeta } : {}),
        },
        null,
        2,
      ),
    },
  ]);
}

/** Serialize multi-frame work with still bakes. A suspended job must never
 * keep shared flat uniforms active or let the idle timer dispose its context. */
export function withSpriteBaker<T>(work: (baker: NonNullable<ReturnType<typeof ensureOffscreenBaker>>) => Promise<T>): Promise<T> {
  const task = bakerQueue.then(async () => {
    const baker = ensureOffscreenBaker();
    if (!baker) throw new Error('Sprite baking needs WebGL 2.');
    if (idleDisposeTimer) clearTimeout(idleDisposeTimer);
    try {
      return await work(baker);
    } finally {
      scheduleIdleDispose();
    }
  });
  bakerQueue = task.catch(() => undefined);
  return task;
}
