import { beginFlatAnimeScenePass, isPixelShaderStyle } from '../rig3d/flat-anime-uniforms';
import { resolveStyleProfile } from '../rig3d/style-profile';
import { bodyShapeCacheKey } from '../rig3d/anime-body-shape';
import { renderPixelGrid } from '../rig2d/pixel-art-pass';
import { FinishPass } from './finish';
import { packSetting } from '@lifesim/images';
import * as T from 'three';
import {
  BUILTIN_POSES,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  speciesCapabilitiesFor,
  speciesColorsByDefault,
  type RigPalette,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../rig3d/procedural-anime-rig';
import { getActiveAnatomyDetail } from '../rig3d/anatomy-detail';
import type { Rig3DInstance } from '../rig3d/rig3d-types';
import { evaluateRig2DFrame, paintRigActor, type Rig2DActorFrame } from '../rig2d';
import { actorStyle, at, pins, pixelFinish, spriteIndex, type Layer, type Project } from './project';
import { lowerInk } from './paint';
import { prepareWorld2DFrame, worldZFromScreenY, type World2DDrawable } from './world-stage-2d';
import type { Game } from '@lifesim/engine';

export const width = 1280,
  height = 720;
const ppm = 278;
export function canvas(w: number, h: number) {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  return out;
}
export async function decode(src: string) {
  const img = new Image();
  if (src === 'harbor') {
    const mod = await import('./harbor.webp');
    img.src = mod.default;
  } else {
    img.src = src;
  }
  await img.decode();
  if (!img.width || !img.height || img.width * img.height > 16777216) throw Error('Use a raster image up to 16 megapixels.');
  return img;
}
export function removeMatte(img: HTMLImageElement, threshold: number) {
  const out = canvas(img.width, img.height);
  const ctx = out.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, img.width, img.height);
  const a = pixels.data;
  const [r, g, b] = [a[0]!, a[1]!, a[2]!];
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.hypot(a[i]! - r, a[i + 1]! - g, a[i + 2]! - b);
    a[i + 3] = a[i + 3]! * T.MathUtils.smoothstep(d, threshold * 0.65, threshold);
  }
  ctx.putImageData(pixels, 0, 0);
  return out;
}

type Actor = { rig: Rig3DInstance; palette: RigPalette; signature: string; last: number; track: string };
type Pose = { frame: Rig2DActorFrame; matrix: DOMMatrix; actor: Actor };
export function scenePalette(l: Layer) {
  const layerCaps = speciesCapabilitiesFor(l.species);
  const natural = l.speciesColors && speciesColorsByDefault(l.species);
  const palette = rigPaletteFromVisualSpec(
    { speciesModel: l.species, hairStyle: l.hair, skin: l.tone, coatColor: natural ? 'species-palette' : undefined, topStyle: 'long-sleeve' },
    { actorId: 'scene-' + l.id, age: 30, dressState: 'clothed', bodyFrame: 'neutral' },
  );
  palette.top = l.tint;
  palette.hair = l.hairColor;
  if (layerCaps.humanUpperSkinSplit) {
    palette.upperSkin = { skin: palette.skin, skinShade: palette.skinShade };
    palette.skin = l.coat;
    palette.coatColor = 'chestnut-bay';
  }
  return palette;
}
export class SceneRenderer {
  private isolated?: HTMLCanvasElement;
  private keyLight = new T.DirectionalLight(0xffe4cb, 2.1);
  private rimLight = new T.DirectionalLight(0xffc593, 2.5);
  private hemiLight = new T.HemisphereLight(0xfff5f4, 0xbcc0e4, 1.93);
  private sprite?: HTMLCanvasElement;
  private finish = new FinishPass();
  private actors = new Map<number, Actor>();
  private images = new Map<string, HTMLImageElement>();
  private mattes = new Map<number, { img: HTMLImageElement; amount: number; result: HTMLCanvasElement }>();
  private gl?: T.WebGLRenderer;
  private scene = new T.Scene();
  private camera = new T.OrthographicCamera(-1.6, 1.6, 2.12, -0.28, 0.01, 15);
  fallback = false;
  points = new Map<number, DOMPoint>();
  constructor() {
    this.keyLight.position.set(-3, 5, 4);
    this.rimLight.position.set(3, 4, -3);
    this.scene.add(this.keyLight, this.rimLight, this.hemiLight);
  }
  async prepare(p: Project) {
    const srcs = new Set([p.backdrop, ...p.layers.map((l) => l.src)].filter((s) => s && s !== 'none' && s !== 'world'));
    const entries = await Promise.all([...srcs].map(async (s) => [s, this.images.get(s) ?? (await decode(s))] as const));
    this.images = new Map(entries);
    this.mattes.clear();
  }
  dispose() {
    for (const a of this.actors.values()) a.rig.dispose();
    this.actors.clear();
    this.images.clear();
    this.mattes.clear();
    this.gl?.dispose();
    this.gl?.forceContextLoss();
  }
  private pose(l: Layer, p: Project, index: number, ctx: CanvasRenderingContext2D, autoScale = 1): Pose {
    const render = actorStyle(l)?.render ?? p.pack?.render ?? resolveArtStyle(p.style).render;
    const styleProfile = resolveStyleProfile(render);
    const shapeKey = bodyShapeCacheKey(styleProfile);
    const signature = [
      l.species,
      l.speciesColors,
      l.tone,
      l.coat,
      l.hair,
      l.tint,
      l.hairColor,
      // Include active RenderStyle id and body-shape hash so switching styles (e.g. into/out of Chibi or Illustrated)
      // always refreshes rig proportions cleanly in both 3D model and 2D drawn modes.
      l.mode === 'model' && !this.fallback ? JSON.stringify(render) + '|' + shapeKey : 'ink|' + shapeKey,
    ].join('/');
    let a = this.actors.get(l.id);
    if (!a || a.signature !== signature) {
      a?.rig.dispose();
      const palette = scenePalette(l);
      const rig = buildProceduralAnimeRig(palette, render, {
        detailPreset: { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false },
      });
      rig.setDetailViewDistance?.(1.5);
      a = { rig, signature, palette, track: '', last: -1 };
      this.actors.set(l.id, a);
    }
    const { rig, palette } = a;
    const key = at(l.keys, index);
    const track = p.fps + '|' + l.keys.map((k) => [k.frame, k.action, k.face].join(':')).join(',');
    // Reconstruct the approach on a seek instead of dragging stale joint
    // filters from the previous playhead position through a new frame.
    const seek = a.last < 0 || a.last > index || index - a.last > 5 || track !== a.track;
    const start = seek ? Math.max(0, index - Math.ceil(p.fps * 1.25)) : a.last + 1;
    for (let f = start; f <= index; f++) {
      const k = at(l.keys, f);
      rig.setAnimationState?.({ bodyLoop: k.action, localFloor: true });
      rig.setExpression?.(k.face);
      const reset = seek && f === start;
      rig.update(reset ? -1 : 1 / p.fps, f / p.fps, undefined, reset);
    }
    a.last = index;
    a.track = track;
    rig.root.updateMatrixWorld(true);
    const frame = evaluateRig2DFrame({
      stageMetres: true,
      actorId: 'scene-' + l.id,
      pose: BUILTIN_POSES['studio-stand']!,
      palette,
      stageWidth: width,
      stageHeight: height,
      centerX: 0,
      groundY: 0,
      figureHeightPx: ppm * 1.68,
      representationMode: styleProfile.chibiMode ? 'chibi' : 'anime',
      yawDeg: l.yaw,
      elapsedSeconds: index / p.fps,
      animationState: { bodyLoop: key.action },
      expressionOverride: key.face,
      body: render.body?.shape,
      liveJoints3D: rig.getJointWorldPositions(),
    });
    const matrix = ctx
      .getTransform()
      .translate((key.x * width) / 100, (key.y * height) / 100)
      .rotate(key.angle)
      // Keep taller base rigs in the default framing. Attached art inherits
      // this matrix, and an animation never rescales itself during a pose.
      .scale((key.scale * autoScale) / (100 * Math.max(1, palette.heightScale ?? 1)));
    return { matrix, frame, actor: a };
  }
  private actor(ctx: CanvasRenderingContext2D, l: Layer, p: Project, pose: Pose, portrait: boolean) {
    const pack = actorStyle(l) ?? p.pack;
    // An arcade finish already samples the composed shot on its own grid.
    const arcade = pixelFinish(l, p.pack);
    const { rig, palette } = pose.actor;
    const yaw = (l.yaw * Math.PI) / 180;
    ctx.setTransform(pose.matrix);
    const shift = speciesCapabilitiesFor(l.species).equineLower ? -Math.sin(yaw) * 105 : 0;
    ctx.save();
    ctx.translate(shift, -1);
    ctx.scale(92 + Math.abs(shift), 13);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, 'rgba(40,21,44,.42)');
    shadow.addColorStop(1, 'rgba(40,21,44,0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    if (l.mode === 'model' && !this.gl && !this.fallback) {
      try {
        this.gl = new T.WebGLRenderer({ alpha: true, antialias: true });
        this.gl.setSize(1152, 864, false);
      } catch {
        this.fallback = true;
      }
    }
    if (l.mode === 'model' && this.gl) {
      const top = 2.12 * Math.max(1, palette.heightScale ?? 1);
      // Match the 2D portrait framing using a smaller orthographic window,
      // keeping the model at full drawing resolution rather than magnifying a frame.
      const head = pose.frame.joints.head;
      const span = portrait ? (pose.frame.headRadiusPx * (width / height)) / (ppm * 0.275 * (4 / 3)) : 2.4;
      const wide = (span * 4) / 3;
      const left = (portrait ? head.x / ppm : 0) - wide / 2;
      this.camera.left = left;
      this.camera.right = left + wide;
      this.camera.top = portrait ? -head.y / ppm + span * (0.5 - (0.07 * (4 / 3)) / (width / height)) : top;
      this.camera.bottom = this.camera.top - span;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(-Math.sin(yaw) * 6, 0, Math.cos(yaw) * 6);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateMatrixWorld();
      this.scene.add(rig.root);
      let restore: (() => void) | undefined;
      try {
        rig.updateVisibility?.(this.camera);
        if (l.shader !== 'standard') {
          const render = pack?.render ?? resolveArtStyle(p.style).render;
          restore = beginFlatAnimeScenePass(
            this.scene,
            { renderer: this.gl, keyLight: this.keyLight, rimLight: this.rimLight, hemiLight: this.hemiLight },
            render,
            resolveStyleProfile(render),
            { transparentBackdrop: true, renderStyle: l.shader },
          );
        }
        this.gl.render(this.scene, this.camera);
        let src = this.gl.domElement;
        if (l.shader !== 'standard' && isPixelShaderStyle(l.shader)) {
          const modern = l.shader === 'pixel-modern';
          if (!arcade) {
            src =
              renderPixelGrid(src, {
                preset: modern ? 'modern' : 'retro',
                targetHeight: (portrait ? width * 0.75 : span * ppm) / (l.pixelSize || (modern ? 2 : 3)),
                transparent: true,
              }) ?? src;
            ctx.imageSmoothingEnabled = false;
          }
        }
        ctx.drawImage(src, left * ppm, -this.camera.top * ppm, wide * ppm, span * ppm);
      } finally {
        restore?.();
        this.scene.remove(rig.root);
      }
    } else {
      const style = resolveArtStyle(pack ? packSetting(pack) : p.style);
      const illustration = l.mode === 'model' ? 'ink' : l.mode;
      const paint = (target: CanvasRenderingContext2D) =>
        paintRigActor(
          target,
          pose.frame,
          {
            palette,
            illustration,
            shape: pack?.shape ?? p.pack?.shape,
            parts: l.parts,
            pose: BUILTIN_POSES['studio-stand']!,
            actorAge: 30,
            drawLower: () =>
              lowerInk(
                rig,
                target,
                yaw,
                speciesCapabilitiesFor(l.species).humanUpperSkinSplit ? l.coat : (palette.speciesPigment?.base ?? palette.skin),
                style.render,
                illustration,
              ),
          },
          style,
        );
      if (illustration === 'pixel' && !arcade) {
        // Draw at full resolution. Anchor the samples to the moving actor,
        // except in portrait where the camera tracks the face directly.
        const w = portrait ? width : 1296;
        const h = portrait ? height : 972;
        const sprite = (this.sprite ??= canvas(w, h));
        if (sprite.width !== w || sprite.height !== h) {
          sprite.width = w;
          sprite.height = h;
        }
        const dst = sprite.getContext('2d')!;
        dst.resetTransform();
        dst.clearRect(0, 0, w, h);
        if (portrait) dst.setTransform(pose.matrix);
        else dst.translate(648, 756);
        paint(dst);
        const grid = renderPixelGrid(sprite, { transparent: true, preset: 'retro', targetHeight: h / (l.pixelSize || 2), levels: 18 });
        ctx.save();
        if (portrait) ctx.resetTransform();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(grid ?? sprite, portrait ? 0 : -648, portrait ? 0 : -756, w, h);
        ctx.restore();
      } else paint(ctx);
    }
    if (l.bones) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#102338';
      ctx.fillStyle = '#65ffe5';
      const hasKnees = !!rig.getJointWorldPositions().lKnee;
      for (const bone of Object.values(pose.frame.bones)) {
        if (!hasKnees && /Knee|Ankle|Foot/i.test(bone.to)) continue;
        ctx.beginPath();
        ctx.moveTo(bone.start.x, bone.start.y);
        ctx.lineTo(bone.end.x, bone.end.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bone.end.x, bone.end.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  draw(ctx: CanvasRenderingContext2D, p: Project, index: number, only = 0, portrait = false, activeGame?: Game | null) {
    const useWorld = p.backdrop === 'world' && !!p.worldScene && !only;
    const worldFrame = useWorld
      ? prepareWorld2DFrame(p.worldScene!, width, height, p.style, p.pack, index / Math.max(1, p.fps), activeGame ?? null)
      : null;
    const background = useWorld ? undefined : this.images.get(p.backdrop);
    const behind = !useWorld && !!p.pack && !p.pack.finish.includeBackdrop;
    const paintBackground = () => {
      if (worldFrame) {
        worldFrame.drawBackground(ctx);
        return;
      }
      if (!background || only) return;
      const scale = Math.max(width / background.width, height / background.height);
      const w = background.width * scale,
        h = background.height * scale;
      ctx.drawImage(background, (width - w) / 2, (height - h) / 2, w, h);
    };
    const autoScale = worldFrame && !portrait ? worldFrame.autoFitScale : 1;
    ctx.save();
    try {
      ctx.clearRect(0, 0, width, height);
      const camera = at(p.camera, index);
      if (!only) {
        ctx.translate(width / 2, height / 2);
        ctx.scale(camera.scale / 100, camera.scale / 100);
        ctx.translate((-camera.x * width) / 100, (-camera.y * height) / 100);
        if (!behind) paintBackground();
      }
      const poses = new Map<number, Pose>();
      for (const [id, a] of this.actors)
        if (!p.layers.some((l) => l.id === id && l.type === 'rig')) {
          a.rig.dispose();
          this.actors.delete(id);
        }
      for (const l of p.layers) if (l.type === 'rig') poses.set(l.id, this.pose(l, p, index, ctx, autoScale));
      if (portrait && only) {
        const pose = poses.get(only);
        if (pose) {
          // Reproject the rig at preview resolution. The scene camera and
          // the transforms of hand-drawn attachments remain untouched.
          const { joints, headRadiusPx } = pose.frame;
          pose.matrix = new DOMMatrix()
            .translate(width / 2, height * 0.43)
            .scale((height * 0.275) / headRadiusPx)
            .translate(-joints.head.x, -joints.head.y);
        }
      }
      this.points.clear();

      const drawLayer = (l: Layer) => {
        if (l.hidden || (only && l.id !== only && l.parent !== only)) return;
        const key = at(l.keys, index);
        ctx.save();
        try {
          if (l.type === 'rig') {
            const pose = poses.get(l.id)!;
            const local = actorStyle(l);
            if (local && local.finish.technique !== 'original' && local.finish.strength > 0) {
              const sheet = (this.isolated ??= canvas(width, height));
              const dst = sheet.getContext('2d')!;
              dst.clearRect(0, 0, width, height);
              dst.save();
              try {
                this.actor(dst, l, p, pose, portrait);
                this.finish.apply(dst, local);
              } finally {
                dst.restore();
              }
              ctx.resetTransform();
              ctx.drawImage(sheet, 0, 0);
              ctx.setTransform(pose.matrix);
            } else this.actor(ctx, l, p, pose, portrait);
          } else {
            const img = this.images.get(l.src);
            if (!img) return;
            const parent = poses.get(l.parent);
            let size = 220;
            if (parent) {
              const [a, b] = pins[l.pin].map((id) => parent.frame.joints[id]);
              const dx = b!.x - a!.x,
                dy = b!.y - a!.y;
              ctx.setTransform(parent.matrix);
              if (l.fit) {
                ctx.translate(a!.x, a!.y);
                ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2);
                size = Math.hypot(dx, dy);
              } else ctx.translate(b!.x, b!.y);
            }
            ctx.translate((key.x * width) / 100, (key.y * height) / 100);
            ctx.rotate((key.angle * Math.PI) / 180);
            const n = spriteIndex(l, index / p.fps),
              sw = img.width / l.cols,
              sh = img.height / l.rows;
            let source: CanvasImageSource = img;
            if (l.chroma > 0) {
              let cached = this.mattes.get(l.id);
              if (!cached || cached.img !== img || cached.amount !== l.chroma) {
                cached = { img, amount: l.chroma, result: removeMatte(img, l.chroma) };
                this.mattes.set(l.id, cached);
              }
              source = cached.result;
            }
            const h = (size * key.scale) / 100,
              w = (h * sw) / sh;
            ctx.drawImage(source, (n % l.cols) * sw, Math.floor(n / l.cols) * sh, sw, sh, (-w * l.pivotX) / 100, (-h * l.pivotY) / 100, w, h);
          }
          this.points.set(l.id, ctx.getTransform().transformPoint(new DOMPoint()));
        } finally {
          ctx.restore();
        }
      };

      if (worldFrame && p.worldScene?.depthSort) {
        const layerById = new Map(p.layers.map((l) => [l.id, l]));
        const items: World2DDrawable[] = [...worldFrame.drawables];
        p.layers.forEach((l, orderIdx) => {
          if (l.hidden) return;
          const refLayer = l.parent ? (layerById.get(l.parent) ?? l) : l;
          const refKey = at(refLayer.keys, index);
          const z = worldZFromScreenY(worldFrame.proj, (refKey.y * height) / 100) + (l.parent ? 0.01 : 0) + orderIdx * 1e-4;
          items.push({ z, draw: () => drawLayer(l) });
        });
        for (const item of items.sort((a, b) => a.z - b.z)) item.draw(ctx);
      } else {
        if (worldFrame) for (const d of [...worldFrame.drawables].sort((a, b) => a.z - b.z)) d.draw(ctx);
        for (const l of p.layers) drawLayer(l);
      }
      if (worldFrame) worldFrame.drawOverlay(ctx);
      if (p.pack) this.finish.apply(ctx, p.pack);
      if (behind) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        paintBackground();
        ctx.restore();
      }
      if (p.motes && !only) {
        for (let n = 0; n < 34; n++) {
          const phase = (index / p.frames) * Math.PI * 2 + n * 3.47;
          ctx.fillStyle = 'rgba(255,236,165,' + (0.24 + 0.2 * Math.cos(phase)) + ')';
          ctx.beginPath();
          ctx.arc(((n * 173) % width) + Math.sin(phase) * 21, 98 + ((n * 201) % 583) + Math.cos(phase) * 23, 1 + (n % 3) * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (p.light && !only) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = p.light > 0 ? '#ffb54a' : '#19245b';
        ctx.globalAlpha = Math.abs(p.light) / 100;
        ctx.fillRect(-width * 2, -height * 2, 5 * width, 5 * height);
      }
    } finally {
      ctx.restore();
    }
  }
}
