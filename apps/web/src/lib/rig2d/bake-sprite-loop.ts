import { BUILTIN_POSES } from '@lifesim/bundled';
import { MathUtils, OrthographicCamera } from 'three';
import { beginFlatAnimeScenePass } from '../rig3d/flat-anime-uniforms';
import { buildProceduralAnimeRig } from '../rig3d/procedural-anime-rig';
import { resolveStyleProfile } from '../rig3d/style-profile';
import { createZipBlob } from '../rig3d/zip-store';
import { renderPixelGrid } from './pixel-art-pass';
import { paintRigActor } from './rig2d-puppet';
import { evaluateRig2DFrame } from './rig2d-skeleton';
import { withSpriteBaker } from './sprite-baker-2d';
import { spriteLayout, spriteStride, type SpriteManifest, type SpriteRequest } from './sprite-loop';

export type SpriteSheet = { canvas: HTMLCanvasElement; meta: SpriteManifest };

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

/** One disposable actor, one atlas. Never seek the live actor or move a Studio camera. */
export async function bakeSpriteLoop(request: SpriteRequest, signal: AbortSignal, progress: (n: number) => void): Promise<SpriteSheet> {
  signal.throwIfAborted();
  const meta = spriteLayout(request);
  const runBake = async (baker: Parameters<Parameters<typeof withSpriteBaker>[0]>[0] | null): Promise<SpriteSheet> => {
    signal.throwIfAborted();
    const { palette, style, clip, treatment } = request;
    const pose = BUILTIN_POSES['studio-stand'];
    const { frameWidth, frameHeight, frameCount, durationMs } = meta;
    const sheet = surface(meta.sheetWidth, meta.sheetHeight);
    sheet.imageSmoothingEnabled = true;
    sheet.imageSmoothingQuality = 'high';
    const scale = 4;
    const width = frameWidth * scale;
    const height = frameHeight * scale;
    const ppm = meta.pixelsPerMetre * scale;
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
          const { yawDeg, pitchDeg, anchor, x, y } = meta.frames[i]!;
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
              centerX: anchor.x * scale,
              groundY: anchor.y * scale,
              // evaluateRig2DFrame scales figureHeightPx by heightFactor; liveJoints3D already includes it.
              figureHeightPx: (ppm * 1.68) / heightFactor,
              yawDeg: -yawDeg,
              pitchDeg,
              showVitalsFx: false,
              liveJoints3D: actor.getJointWorldPositions(),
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
              },
              style,
            );
            source = drawing.canvas;
          } else if (baker) {
            // A fixed world origin in an asymmetric frustum keeps the floor still through the stride.
            camera.top = (anchor.y * scale) / ppm;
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
          const tile =
            treatment === 'standard' ? source : renderPixelGrid(source, { preset: treatment, targetHeight: frameHeight, transparent: true });
          if (!tile) throw new Error('Cannot draw sprite pixels.');
          sheet.imageSmoothingEnabled = treatment === 'standard';
          sheet.imageSmoothingQuality = 'high';
          sheet.drawImage(tile, x, y, frameWidth, frameHeight);
        }
        progress(index + 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return { canvas: sheet.canvas, meta };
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

export async function spriteZip({ canvas, meta }: SpriteSheet) {
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not encode sprite sheet.');
  return createZipBlob([
    { name: meta.image, data: new Uint8Array(await png.arrayBuffer()) },
    { name: 'sprites.json', data: JSON.stringify(meta, null, 2) },
  ]);
}
