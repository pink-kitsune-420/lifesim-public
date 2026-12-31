import { BUILTIN_POSES } from '@lifesim/bundled';
import { MathUtils, OrthographicCamera } from 'three';
import { beginFlatAnimeScenePass } from '../rig3d/flat-anime-uniforms';
import { buildProceduralAnimeRig } from '../rig3d/procedural-anime-rig';
import { resolveStyleProfile } from '../rig3d/style-profile';
import { resolveRenderStyleFromRender, type RenderStyle } from '../rig3d/render-styles';
import { createZipBlob } from '../rig3d/zip-store';
import { illustrationForFlatStyle } from './illustration';
import { renderPixelGrid } from './pixel-art-pass';
import { paintRigActor } from './rig2d-puppet';
import { evaluateRig2DFrame } from './rig2d-skeleton';
import { withSpriteBaker } from './sprite-baker-2d';
import { spriteLayout, spriteStride, type SpriteManifest, type SpriteRequest } from './sprite-loop';

export const SPRITE_AI_CELL = { width: 256, height: 296 } as const;

export type SpritePolishMeta = {
  strength: 'subtle' | 'creative' | 'bold';
  styleNote: string;
  heroSeed: number;
  providerId: string;
  polishedDirections: string[];
  cellWidth: number;
  cellHeight: number;
};

export type SpriteSheet = {
  canvas: HTMLCanvasElement;
  meta: SpriteManifest & { aiPolish?: SpritePolishMeta };
};

export type SpriteSourceFrames = {
  frames: HTMLCanvasElement[];
  meta: SpriteManifest;
  cellWidth: number;
  cellHeight: number;
};

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

/** Shared disposable-actor baker emitting one frame per (direction, index) slot into `onFrame`. */
async function renderLoopFrames(
  request: SpriteRequest,
  meta: SpriteManifest,
  renderScale: number,
  signal: AbortSignal,
  progress: (n: number) => void,
  onFrame: (source: HTMLCanvasElement, slotIndex: number, frame: SpriteManifest['frames'][number]) => void,
): Promise<void> {
  signal.throwIfAborted();
  const runBake = async (baker: Parameters<Parameters<typeof withSpriteBaker>[0]>[0] | null): Promise<void> => {
    signal.throwIfAborted();
    const { palette, style, clip } = request;
    const pose = BUILTIN_POSES['studio-stand'];
    const { frameWidth, frameHeight, frameCount, durationMs } = meta;
    const width = frameWidth * renderScale;
    const height = frameHeight * renderScale;
    const ppm = meta.pixelsPerMetre * renderScale;
    const drawing = meta.renderer === 'puppet' ? surface(width, height) : null;
    const camera = new OrthographicCamera(-width / (2 * ppm), width / (2 * ppm), 1, -1, 0.05, 20);
    const profile = resolveStyleProfile(style.render);
    const actor = buildProceduralAnimeRig(palette, style.render);
    try {
      actor.applyPose(pose);
      actor.setNailFinishes?.(palette);
      if (request.makeup) actor.setMakeup?.(request.makeup);
      if (request.expression) actor.setExpression?.(request.expression);
      const animationState = { bodyLoop: clip, breathing: { rateBpm: 15 }, locomotion: { distanceDeltaM: 0 } };
      actor.setAnimationState?.(animationState);
      if (meta.renderer !== 'puppet' && baker) {
        baker.scene.add(actor.root);
        baker.renderer.setPixelRatio(1);
        baker.renderer.setSize(width, height, false);
      }

      // Warm up cloth and secondary motion. Use fixed simulation ticks independent of wall time.
      const ticks = durationMs / 50;
      const interval = ticks / frameCount;
      for (let tick = -16; tick < ticks; tick++) {
        signal.throwIfAborted();
        const phase = ((tick + ticks) % ticks) / ticks;
        const elapsedSeconds = (tick + 16) / 20;
        actor.update(0.05, elapsedSeconds, undefined, true, meta.strideMetres ? spriteStride(phase) : undefined);
        if (tick < 0 || tick % interval) {
          if (tick % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
          continue;
        }
        const index = tick / interval;
        for (let i = index; i < meta.frames.length; i += frameCount) {
          signal.throwIfAborted();
          const frameMeta = meta.frames[i]!;
          const { yawDeg, pitchDeg, anchor } = frameMeta;
          let source: HTMLCanvasElement;
          if (meta.renderer === 'puppet' && drawing) {
            drawing.clearRect(0, 0, width, height);
            const heightFactor = Math.max(0.82, Math.min(1.18, Number.isFinite(palette.heightScale) ? palette.heightScale! : 1));
            const frame = evaluateRig2DFrame({
              palette,
              pose,
              actorId: palette.actorId,
              animationState,
              elapsedSeconds,
              stageMetres: true,
              stageWidth: width,
              stageHeight: height,
              centerX: anchor.x * renderScale,
              groundY: anchor.y * renderScale,
              // evaluateRig2DFrame scales figureHeightPx by heightFactor; liveJoints3D already includes it.
              figureHeightPx: (ppm * 1.68) / heightFactor,
              yawDeg: -yawDeg,
              pitchDeg,
              representationMode: profile.chibiMode ? 'chibi' : 'anime',
              showVitalsFx: false,
              liveJoints3D: actor.getJointWorldPositions(),
              body: style.render.body?.shape,
              expressionOverride: request.expression,
            });
            paintRigActor(
              drawing,
              frame,
              {
                palette,
                pose,
                actorAge: palette.age,
                actorId: palette.actorId,
                hideShadow: true,
                animationState,
                illustration: illustrationForFlatStyle('auto', style.render),
              },
              style,
            );
            source = drawing.canvas;
          } else if (baker) {
            // A fixed world origin in an asymmetric frustum keeps the floor still through the stride.
            camera.top = (anchor.y * renderScale) / ppm;
            camera.bottom = camera.top - height / ppm;
            camera.position.setFromSphericalCoords(5, MathUtils.degToRad(90 - pitchDeg), MathUtils.degToRad(yawDeg));
            camera.lookAt(0, 0, 0);
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
            actor.updateVisibility?.(camera);
            const restore = beginFlatAnimeScenePass(
              baker.scene,
              {
                renderer: baker.renderer,
                hemiLight: baker.hemi,
                keyLight: baker.key,
                fillLight: baker.fill,
                rimLight: baker.rim,
              },
              style.render,
              profile,
              { transparentBackdrop: true, renderStyle: 'auto' },
            );
            try {
              baker.renderer.setClearColor(0x000000, 0);
              baker.renderer.clear(true, true, true);
              baker.renderer.render(baker.scene, camera);
            } finally {
              restore();
            }
            source = baker.renderer.domElement;
          } else {
            throw new Error('Sprite baking needs WebGL 2.');
          }
          onFrame(source, i, frameMeta);
        }
        progress(index + 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    } finally {
      if (drawing) {
        drawing.canvas.width = 0;
        drawing.canvas.height = 0;
      }
      if (baker) baker.scene.remove(actor.root);
      actor.dispose();
    }
  };
  return meta.renderer === 'puppet' ? runBake(null) : withSpriteBaker(runBake);
}

/**
 * Apply active RenderStyle surface filters (comic halftone dots, watercolor wash/tooth,
 * hard-cel contrast punch) clipped cleanly to non-transparent sprite pixels so Sprite
 * Preview stays visually distinct across styles (F-16).
 */
export function applySpriteStyleFilter(canvas: HTMLCanvasElement, rs: RenderStyle): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  if (w < 8 || h < 8) return;

  if (rs.id === 'comic-halftone' || rs.surface.overlayPass === 'comic-frame') {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! < 64) continue;
      const lum = (0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!) / 255;
      const boost = lum < 0.48 ? 0.84 : lum > 0.72 ? 1.07 : 1.0;
      d[i] = Math.min(255, Math.round(d[i]! * boost));
      d[i + 1] = Math.min(255, Math.round(d[i + 1]! * boost));
      d[i + 2] = Math.min(255, Math.round(d[i + 2]! * boost));
    }
    ctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(18, 15, 30, 0.28)';
    const step = Math.max(4, Math.round(h / 48));
    ctx.beginPath();
    for (let row = 0, y = 0; y < h; row++, y += step) {
      const off = (row & 1) * (step * 0.5);
      for (let x = off; x < w; x += step) {
        ctx.moveTo(x + step * 0.24, y);
        ctx.arc(x, y, step * 0.24, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
  } else if (rs.id === 'watercolor' || rs.surface.overlayPass === 'watercolor-paper') {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3]! < 48) continue;
        const grain = ((Math.sin(x * 0.43 + y * 0.29) * 0.5 + Math.cos(x * 0.19 - y * 0.51) * 0.5) * 9) | 0;
        d[i] = Math.max(0, Math.min(255, Math.round(d[i]! * 1.03 + 6 + grain)));
        d[i + 1] = Math.max(0, Math.min(255, Math.round(d[i + 1]! * 0.99 + 2 + grain)));
        d[i + 2] = Math.max(0, Math.min(255, Math.round(d[i + 2]! * 0.9 + grain * 0.7)));
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (rs.id === 'hard-cel') {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! < 128) continue;
      for (let c = 0; c < 3; c++) {
        const v = d[i + c]!;
        d[i + c] = Math.max(0, Math.min(255, Math.round(Math.round(v / 42) * 42 * 0.42 + v * 0.58 + (v > 140 ? 8 : -8))));
      }
    }
    ctx.putImageData(img, 0, 0);
  }
}

/** One disposable actor, one atlas. Never seek the live actor or move a Studio camera. */
export async function bakeSpriteLoop(request: SpriteRequest, signal: AbortSignal, progress: (n: number) => void): Promise<SpriteSheet> {
  const meta = spriteLayout(request);
  const rs = resolveRenderStyleFromRender(request.style.render);
  const effectiveTreatment =
    request.treatment !== 'standard'
      ? request.treatment
      : rs.surface.overlayPass === 'pixel-retro'
        ? 'retro'
        : rs.surface.overlayPass === 'pixel-modern'
          ? 'modern'
          : 'standard';
  const sheet = surface(meta.sheetWidth, meta.sheetHeight);
  sheet.imageSmoothingEnabled = effectiveTreatment === 'standard';
  sheet.imageSmoothingQuality = 'high';
  const filterWork =
    effectiveTreatment === 'standard' &&
    (rs.id === 'comic-halftone' ||
      rs.id === 'watercolor' ||
      rs.id === 'hard-cel' ||
      rs.surface.overlayPass === 'comic-frame' ||
      rs.surface.overlayPass === 'watercolor-paper')
      ? surface(meta.frameWidth, meta.frameHeight)
      : null;
  await renderLoopFrames(request, meta, 4, signal, progress, (source, _i, { x, y, width, height }) => {
    if (effectiveTreatment !== 'standard') {
      const tile = renderPixelGrid(source, { preset: effectiveTreatment, targetHeight: height, transparent: true });
      if (!tile) throw new Error('Cannot draw sprite pixels.');
      sheet.imageSmoothingEnabled = false;
      sheet.drawImage(tile, x, y, width, height);
      return;
    }
    if (filterWork) {
      filterWork.clearRect(0, 0, width, height);
      filterWork.imageSmoothingEnabled = true;
      filterWork.imageSmoothingQuality = 'high';
      filterWork.drawImage(source, 0, 0, width, height);
      applySpriteStyleFilter(filterWork.canvas, rs);
      sheet.drawImage(filterWork.canvas, x, y, width, height);
      return;
    }
    sheet.imageSmoothingEnabled = true;
    sheet.imageSmoothingQuality = 'high';
    sheet.drawImage(source, x, y, width, height);
  });
  if (filterWork) {
    filterWork.canvas.width = 0;
    filterWork.canvas.height = 0;
  }
  return { canvas: sheet.canvas, meta };
}

/** Bake high-res (2× standard, typically 256×296) transparent frames for AI Polish grids. */
export async function bakeSpriteSourceFrames(
  request: Omit<SpriteRequest, 'treatment'>,
  signal: AbortSignal,
  progress: (n: number) => void = () => {},
): Promise<SpriteSourceFrames> {
  const fullRequest: SpriteRequest = { ...request, treatment: 'standard' };
  const meta = spriteLayout(fullRequest);
  const cellWidth = meta.frameWidth * 2;
  const cellHeight = meta.frameHeight * 2;
  const frames: HTMLCanvasElement[] = new Array(meta.frames.length);
  await renderLoopFrames(fullRequest, meta, 4, signal, progress, (source, slotIndex) => {
    const cell = surface(cellWidth, cellHeight);
    cell.imageSmoothingEnabled = true;
    cell.imageSmoothingQuality = 'high';
    cell.drawImage(source, 0, 0, cellWidth, cellHeight);
    frames[slotIndex] = cell.canvas;
  });
  return { frames, meta, cellWidth, cellHeight };
}

export async function spriteZip<T extends { image: string }>(
  { canvas, meta }: { canvas: HTMLCanvasElement; meta: T },
  extraMeta?: Record<string, unknown>,
) {
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not encode sprite sheet.');
  const manifest = extraMeta ? { ...meta, ...extraMeta } : meta;
  return createZipBlob([
    { name: meta.image, data: new Uint8Array(await png.arrayBuffer()) },
    { name: 'sprites.json', data: JSON.stringify(manifest, null, 2) },
  ]);
}
