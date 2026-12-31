import {
  BUILTIN_POSES,
  CHIBI_PRESETS,
  chibiLook as buildChibiLook,
  interpolatePose,
  isAdultHooksAllowed,
  resolveArtStyle,
  type ArtStylePreset,
  type CharacterDesign,
  type ChibiLook,
  type RigPalette,
} from '@lifesim/bundled';
import type { ModelShape } from '@lifesim/images';
import { renderRig2DStage, type Rig2DPuppetActorInput } from '../rig2d/rig2d-puppet';
import { illustrationForFlatStyle, type Illustration } from '../rig2d/illustration';
import { chibiRig as buildChibiRig, supportsChibi, type ChibiRig } from '../rig2d/chibi-rig';
import { pickIndividual2D, regularFigure, regularPalette } from '../rig2d/regular-figure';
import type { VectorParts } from '../rig2d/vector-parts';
import { rig3DAnimationHooksOf } from '../rig3d/mod-hooks';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { png } from '../scene2d/export';
import { spriteZip } from '../rig2d/bake-sprite-loop';

export const visemes = {
  Rest: [0, 0, 0],
  A: [0.8, 0.8, 0],
  E: [0.25, 0.42, 0],
  I: [0.15, 0.24, 0.1],
  O: [0.5, 0.6, 0.85],
  U: [0.2, 0.3, 1],
  M: [0, 0, 0.45],
} as const;
export const expressions = {
  neutral: [0, 0, 0, 0],
  happy: [0.78, 0, 0.22, 0],
  sad: [0, 0.7, 0.18, 0.2],
  surprised: [0, 0, 1, 0],
  angry: [0, 0.32, 0, 0.8],
  shy: [0.35, 0, 0.09, 0.12],
} as const;
export const PUPPET_EASINGS = ['smooth', 'linear', 'ease-in', 'ease-out', 'hold'] as const;
export type PuppetEasing = (typeof PUPPET_EASINGS)[number];

export type PuppetLookMode = 'auto' | 'ink' | 'cel' | 'paint' | 'paper' | 'pixel' | 'chibi-rounded' | 'chibi-compact' | 'chibi-saved';
export type PuppetBackdropMode = 'studio' | 'checker' | 'light' | 'scene';

export interface PuppetLookConfig {
  lookMode?: PuppetLookMode;
  shape?: ModelShape;
  parts?: VectorParts;
  regularDesign?: CharacterDesign | null;
  chibiLook?: ChibiLook | null;
}

export interface PuppetStageOptions {
  backdrop?: PuppetBackdropMode;
  backdropImage?: HTMLImageElement | null;
  onionSkin?: boolean;
  showBones?: boolean;
}

export type PuppetKey = {
  pose: string;
  yaw: number;
  pitch: number;
  face: keyof typeof expressions;
  mouth: keyof typeof visemes;
  wear: 'clothed' | 'basewear' | 'uncensored';
  pair: boolean;
  frames: number;
  easing?: PuppetEasing;
};
export const newKey = (): PuppetKey => ({
  pose: 'studio-stand',
  yaw: 0,
  pitch: 0,
  face: 'neutral',
  mouth: 'Rest',
  wear: 'clothed',
  pair: false,
  frames: 15,
  easing: 'smooth',
});

export interface PuppetPreset {
  id: string;
  label: string;
  keys: () => PuppetKey[];
}

const mk = (overrides: Partial<PuppetKey>): PuppetKey => ({ ...newKey(), ...overrides });

export const PUPPET_PRESETS: readonly PuppetPreset[] = [
  {
    id: 'idle-wave',
    label: 'Idle & Wave',
    keys: () => [
      mk({ pose: 'studio-stand', yaw: 6, face: 'neutral', mouth: 'Rest', frames: 14 }),
      mk({ pose: 'stand-paint-stroke', yaw: 14, face: 'happy', mouth: 'E', frames: 14 }),
      mk({ pose: 'flow-inhale', yaw: 10, face: 'happy', mouth: 'A', frames: 14 }),
      mk({ pose: 'studio-stand', yaw: 6, face: 'neutral', mouth: 'Rest', frames: 14 }),
    ],
  },
  {
    id: 'walk',
    label: 'Walk Cycle',
    keys: () => [
      mk({ pose: 'sprint-left', yaw: 55, face: 'neutral', frames: 10, easing: 'linear' }),
      mk({ pose: 'studio-stand', yaw: 55, face: 'neutral', frames: 8, easing: 'linear' }),
      mk({ pose: 'sprint-right', yaw: 55, face: 'neutral', frames: 10, easing: 'linear' }),
      mk({ pose: 'studio-stand', yaw: 55, face: 'neutral', frames: 8, easing: 'linear' }),
    ],
  },
  {
    id: 'talk',
    label: 'Talk & Express',
    keys: () => [
      mk({ pose: 'studio-stand', yaw: 0, face: 'happy', mouth: 'A', frames: 12 }),
      mk({ pose: 'flow-inhale', yaw: 10, face: 'surprised', mouth: 'O', frames: 12 }),
      mk({ pose: 'studio-stand', yaw: -8, face: 'happy', mouth: 'E', frames: 12 }),
      mk({ pose: 'flow-exhale', yaw: 0, face: 'shy', mouth: 'M', frames: 12 }),
    ],
  },
  {
    id: 'turnaround',
    label: '360° Turnaround',
    keys: () => [
      mk({ pose: 'studio-stand', yaw: 0, face: 'happy', frames: 15, easing: 'linear' }),
      mk({ pose: 'studio-stand', yaw: 90, face: 'happy', frames: 15, easing: 'linear' }),
      mk({ pose: 'studio-stand', yaw: 180, face: 'neutral', frames: 15, easing: 'linear' }),
      mk({ pose: 'studio-stand', yaw: -90, face: 'happy', frames: 15, easing: 'linear' }),
    ],
  },
  {
    id: 'jump-squat',
    label: 'Squat & Lift',
    keys: () => [
      mk({ pose: 'studio-stand', yaw: 12, face: 'neutral', frames: 10, easing: 'ease-in' }),
      mk({ pose: 'squat-deep', yaw: 12, face: 'angry', mouth: 'M', frames: 12, easing: 'ease-out' }),
      mk({ pose: 'lift-lockout', yaw: 12, face: 'surprised', mouth: 'A', frames: 14, easing: 'smooth' }),
      mk({ pose: 'studio-stand', yaw: 12, face: 'happy', mouth: 'E', frames: 12, easing: 'smooth' }),
    ],
  },
  {
    id: 'sit-cafe',
    label: 'Cafe Chill',
    keys: () => [
      mk({ pose: 'sit-cafe-idle', yaw: 18, face: 'neutral', mouth: 'Rest', frames: 16 }),
      mk({ pose: 'sit-cafe-sip', yaw: 20, face: 'happy', mouth: 'O', frames: 16 }),
      mk({ pose: 'sit-couch-relax', yaw: 14, face: 'shy', mouth: 'Rest', frames: 16 }),
    ],
  },
];

export const defaultPuppetKeys = (): PuppetKey[] => PUPPET_PRESETS[0]!.keys();

export function applyEasing(easing: PuppetEasing | undefined, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  switch (easing ?? 'smooth') {
    case 'linear':
      return x;
    case 'ease-in':
      return x * x;
    case 'ease-out':
      return 1 - (1 - x) * (1 - x);
    case 'hold':
      return x >= 1 ? 1 : 0;
    case 'smooth':
    default:
      return x * x * (3 - 2 * x);
  }
}

export const canWear = (p: RigPalette) => (p.age ?? 0) >= 18 && isAdultHooksAllowed(p.age);
export const clipsFor = (p: RigPalette) =>
  rig3DAnimationHooksOf({ actorAge: p.age ?? 0, includeAdult: p.dressState === 'uncensored' && canWear(p) }).filter(
    (h) => !h.available || h.available(p, p.customAnatomy),
  );
export const totalFrames = (keys: PuppetKey[]) => keys.reduce((n, k) => n + k.frames, 0);

const cachedPresetChibi = new Map<string, ChibiRig>();
function presetChibiRig(presetId: 'rounded' | 'compact'): ChibiRig {
  let rig = cachedPresetChibi.get(presetId);
  if (!rig) {
    const preset = CHIBI_PRESETS.find((p) => p.id === presetId) ?? CHIBI_PRESETS[0]!;
    rig = buildChibiRig(buildChibiLook(preset.label, preset.shape));
    cachedPresetChibi.set(presetId, rig);
  }
  return rig;
}

const DEFAULT_STYLE = resolveArtStyle('modern-anime');

export interface ResolvedPuppetAppearance {
  palette: RigPalette;
  style: ArtStylePreset;
  illustration: Illustration;
  chibiRig: ChibiRig | null;
  tailoredWaist: number | undefined;
  shape: ModelShape | undefined;
  parts: VectorParts | undefined;
}

export function resolvePuppetAppearance(
  palette: RigPalette,
  style: ArtStylePreset = DEFAULT_STYLE,
  look?: PuppetLookConfig,
): ResolvedPuppetAppearance {
  const mode = look?.lookMode ?? 'auto';
  const dressed = !palette.dressState || palette.dressState === 'clothed';
  const canChibi = dressed && supportsChibi(palette);
  let resolvedChibi: ChibiRig | null = null;
  let resolvedStyle = style;
  let resolvedPalette = palette;
  let tailoredWaist: number | undefined;
  let illustration: Illustration = illustrationForFlatStyle('auto', style.render);

  if (mode === 'ink' || mode === 'cel' || mode === 'paint' || mode === 'paper' || mode === 'pixel') {
    illustration = mode;
  }

  if (mode === 'chibi-rounded' && canChibi) {
    resolvedChibi = presetChibiRig('rounded');
  } else if (mode === 'chibi-compact' && canChibi) {
    resolvedChibi = presetChibiRig('compact');
  } else if (mode === 'chibi-saved' && canChibi && look?.chibiLook) {
    resolvedChibi = buildChibiRig(look.chibiLook);
  } else if (mode === 'auto' && supportsChibi(palette)) {
    const picked = pickIndividual2D(palette.dressState, look?.chibiLook ?? null, look?.regularDesign ?? null);
    if (picked?.kind === 'chibi') {
      resolvedChibi = buildChibiRig(picked.value);
    } else if (picked?.kind === 'regular') {
      const fig = regularFigure(picked.value, style);
      resolvedStyle = fig.style;
      resolvedPalette = regularPalette(palette, fig.details);
      tailoredWaist = fig.body.waist;
    }
  } else if (look?.regularDesign && !resolvedChibi) {
    const fig = regularFigure(look.regularDesign, style);
    resolvedStyle = fig.style;
    resolvedPalette = regularPalette(palette, fig.details);
    tailoredWaist = fig.body.waist;
  }

  return {
    palette: resolvedPalette,
    style: resolvedStyle,
    illustration,
    chibiRig: resolvedChibi,
    tailoredWaist,
    shape: look?.shape,
    parts: look?.parts,
  };
}

export function samplePuppet(keys: PuppetKey[], frame: number, loop: boolean, palette: RigPalette, style?: ArtStylePreset, look?: PuppetLookConfig) {
  let i = 0;
  while (i < keys.length - 1 && frame >= keys[i]!.frames) frame -= keys[i++]!.frames;
  const a = keys[i]!,
    b = keys[i + 1] ?? (loop ? keys[0]! : a);
  const rawT = Math.min(1, Math.max(0, frame / a.frames));
  const u = applyEasing(a.easing, rawT);
  const mix = (x: number, y: number) => x + (y - x) * u;
  const pose = (k: PuppetKey) => BUILTIN_POSES[k.pose as keyof typeof BUILTIN_POSES] ?? BUILTIN_POSES['studio-stand'];
  const basePal = { ...palette, dressState: a.wear === 'uncensored' && !canWear(palette) ? ('clothed' as const) : a.wear };
  const appearance = resolvePuppetAppearance(basePal, style ?? DEFAULT_STYLE, look);
  const hooks = clipsFor(appearance.palette);
  const mod = hooks.find((h) => 'mod:' + h.id === a.pose);
  const m = visemes[a.mouth],
    n = visemes[b.mouth];
  const start = expressions[a.face],
    end = expressions[b.face];
  const primary: Rig2DPuppetActorInput = {
    keyframed: true,
    palette: appearance.palette,
    actorAge: appearance.palette.age ?? 0,
    pose: interpolatePose(pose(a), pose(b), u),
    yawDeg: mix(a.yaw, b.yaw),
    pitchDeg: mix(a.pitch, b.pitch),
    expressionOverride: a.face,
    oralState: { jawOpen: mix(m[0], n[0]), lipOpen: mix(m[1], n[1]), lipPurse: mix(m[2], n[2]) },
    animationState: {
      face: { smile: mix(start[0], end[0]), frown: mix(start[1], end[1]), browsUp: mix(start[2], end[2]), browsFurrow: mix(start[3], end[3]) },
      bodyLoop: mod ? mod.bodyLoop : 'pose-static',
      activeModAnimationId: mod?.id ?? null,
    },
    hideShadow: true,
    illustration: appearance.illustration,
    chibiRig: appearance.chibiRig,
    tailoredWaist: appearance.tailoredWaist,
    shape: appearance.shape,
    parts: appearance.parts,
  };
  return {
    primary,
    style: appearance.style,
    modAnimations: hooks,
    companion: a.pair ? { ...primary, actorId: 'partner', flipX: true } : null,
    index: i,
  };
}

export type Timeline = {
  keys: PuppetKey[];
  palette: RigPalette;
  style: ArtStylePreset;
  fps: number;
  transparent: boolean;
  loop: boolean;
  look?: PuppetLookConfig;
};

let onionCanvas: HTMLCanvasElement | null = null;
function getOnionCanvas(w: number, h: number) {
  if (!onionCanvas) onionCanvas = document.createElement('canvas');
  if (onionCanvas.width !== w || onionCanvas.height !== h) {
    onionCanvas.width = w;
    onionCanvas.height = h;
  }
  return onionCanvas;
}

function paintBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, opts?: PuppetStageOptions) {
  const mode = opts?.backdrop ?? 'studio';
  if (mode === 'checker') {
    const cell = 18;
    ctx.fillStyle = '#252b38';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#323a4b';
    for (let y = 0; y < h; y += cell) {
      for (let x = ((y / cell) % 2) * cell; x < w; x += cell * 2) {
        ctx.fillRect(x, y, cell, cell);
      }
    }
    return true;
  }
  if (mode === 'light') {
    ctx.fillStyle = '#eef1f6';
    ctx.fillRect(0, 0, w, h);
    return true;
  }
  if (mode === 'scene' && opts?.backdropImage) {
    const img = opts.backdropImage;
    const scale = Math.max(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.fillStyle = 'rgba(15, 19, 29, 0.18)';
    ctx.fillRect(0, 0, w, h);
    return true;
  }
  return false;
}

export function drawFrame(canvas: HTMLCanvasElement, s: Timeline, frame: number, stageOpts?: PuppetStageOptions) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const count = Math.max(1, totalFrames(s.keys));
  const clamped = Math.min(Math.max(0, frame), count - 1);
  ctx.clearRect(0, 0, w, h);

  const drewCustomBg = !s.transparent && paintBackdrop(ctx, w, h, stageOpts);
  const useTransparentStage = s.transparent || drewCustomBg;

  if (stageOpts?.onionSkin && count > 1) {
    const ghost = getOnionCanvas(w, h);
    const gctx = ghost.getContext('2d')!;
    const drawGhost = (targetFrame: number, alpha: number) => {
      const shot = samplePuppet(s.keys, targetFrame, s.loop, s.palette, s.style, s.look);
      gctx.clearRect(0, 0, w, h);
      renderRig2DStage(gctx, {
        ...shot,
        width: w,
        height: h,
        style: shot.style,
        transparent: true,
        elapsedSeconds: targetFrame / s.fps,
        showVitalsFx: false,
      });
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(ghost, 0, 0);
      ctx.restore();
    };
    const prev = clamped > 0 ? clamped - 1 : s.loop ? count - 1 : 0;
    const next = clamped < count - 1 ? clamped + 1 : s.loop ? 0 : count - 1;
    if (prev !== clamped) drawGhost(prev, 0.22);
    if (next !== clamped && next !== prev) drawGhost(next, 0.14);
  }

  const shot = samplePuppet(s.keys, clamped, s.loop, s.palette, s.style, s.look);
  if (!useTransparentStage) {
    return renderRig2DStage(ctx, {
      ...shot,
      width: w,
      height: h,
      style: shot.style,
      transparent: false,
      elapsedSeconds: clamped / s.fps,
      showVitalsFx: false,
      showSkeleton: !!stageOpts?.showBones,
    });
  }
  const layer = getOnionCanvas(w, h);
  const lctx = layer.getContext('2d')!;
  lctx.clearRect(0, 0, w, h);
  const result = renderRig2DStage(lctx, {
    ...shot,
    width: w,
    height: h,
    style: shot.style,
    transparent: true,
    elapsedSeconds: clamped / s.fps,
    showVitalsFx: false,
    showSkeleton: !!stageOpts?.showBones,
  });
  ctx.drawImage(layer, 0, 0);
  return result;
}

function surface(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}
export async function exportFrames(s: Timeline, sheet: boolean, signal: AbortSignal, progress: (n: number) => void) {
  const count = totalFrames(s.keys);
  const width = sheet ? 256 : 512,
    height = sheet ? 320 : 640,
    // At most 16 x 12 cells per page, including on memory-constrained browsers.
    capacity = 192,
    cols = Math.ceil(Math.sqrt((Math.min(count, capacity) * height) / width));
  const canvas = surface(width, height);
  const atlas = sheet ? surface(width * cols, height * Math.ceil(Math.min(count, capacity) / cols)) : null;
  const files: ZipInputFile[] = [],
    frames = [];
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    drawFrame(canvas, s, i);
    const name = 'frame-' + String(i + 1).padStart(4, '0') + '.png';
    if (atlas) {
      const cell = i % capacity,
        x = (cell % cols) * width,
        y = Math.floor(cell / cols) * height;
      const page = 'sprites-' + String(Math.floor(i / capacity) + 1).padStart(3, '0') + '.png';
      const ctx = atlas.getContext('2d')!;
      ctx.drawImage(canvas, x, y);
      frames.push({ x, y, width, height, time: i / s.fps, ...(count > capacity ? { image: page } : {}) });
      if (count > capacity && (cell === capacity - 1 || i === count - 1)) {
        files.push({ name: page, data: new Uint8Array(await (await png(atlas)).arrayBuffer()) });
        ctx.clearRect(0, 0, atlas.width, atlas.height);
      }
    } else {
      files.push({ name, data: new Uint8Array(await (await png(canvas)).arrayBuffer()) });
      frames.push({ file: name, width, height, time: i / s.fps });
    }
    progress(i + 1);
    if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const meta = { fps: s.fps, loop: s.loop, frames, transparent: s.transparent };
  if (atlas && count <= capacity) return spriteZip({ canvas: atlas, meta: { ...meta, image: 'sprites.png' } });
  return createZipBlob([...files, { name: sheet ? 'sprites.json' : 'manifest.json', data: JSON.stringify(meta, null, 2) }]);
}
export async function recordPuppet(s: Timeline, signal: AbortSignal, progress: (n: number) => void) {
  const canvas = surface(640, 800);
  drawFrame(canvas, s, 0);
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) throw Error('This browser cannot record WebM.');
  // Request each painted frame explicitly when supported. An independent capture
  // clock can sample between repaints and drop the first or final frame.
  const manual = typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype;
  const stream = canvas.captureStream(manual ? 0 : s.fps);
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5000000 }),
      chunks: Blob[] = [];
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => (chunks.length ? resolve(new Blob(chunks, { type: 'video/webm' })) : reject(Error('No video frames captured.')));
      recorder.onerror = () => reject(Error('Recording failed.'));
    });
    recorder.start();
    const start = performance.now();
    try {
      for (let i = 0; i < totalFrames(s.keys); i++) {
        if (signal.aborted || recorder.state === 'inactive') break;
        drawFrame(canvas, s, i);
        if (manual) track.requestFrame();
        progress(i + 1);
        await new Promise((resolve) => setTimeout(resolve, Math.max(1, start + ((i + 1) * 1000) / s.fps - performance.now())));
      }
    } finally {
      if (recorder.state !== 'inactive') recorder.stop();
    }
    const result = await done;
    signal.throwIfAborted();
    return result;
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}
