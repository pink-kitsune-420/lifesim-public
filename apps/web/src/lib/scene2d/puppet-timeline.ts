import { BUILTIN_POSES, interpolatePose, isAdultHooksAllowed, type RigPalette, type ArtStylePreset } from '@lifesim/bundled';
import { renderRig2DStage, type Rig2DPuppetActorInput } from '../rig2d/rig2d-puppet';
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
export type PuppetKey = {
  pose: string;
  yaw: number;
  pitch: number;
  face: keyof typeof expressions;
  mouth: keyof typeof visemes;
  wear: 'clothed' | 'basewear' | 'uncensored';
  pair: boolean;
  frames: number;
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
});
export const canWear = (p: RigPalette) => (p.age ?? 0) >= 18 && isAdultHooksAllowed(p.age);
export const clipsFor = (p: RigPalette) =>
  rig3DAnimationHooksOf({ actorAge: p.age ?? 0, includeAdult: p.dressState === 'uncensored' && canWear(p) }).filter(
    (h) => !h.available || h.available(p, p.customAnatomy),
  );
export const totalFrames = (keys: PuppetKey[]) => keys.reduce((n, k) => n + k.frames, 0);
export function samplePuppet(keys: PuppetKey[], frame: number, loop: boolean, palette: RigPalette) {
  let i = 0;
  while (i < keys.length - 1 && frame >= keys[i]!.frames) frame -= keys[i++]!.frames;
  const a = keys[i]!,
    b = keys[i + 1] ?? (loop ? keys[0]! : a);
  const t = Math.min(1, Math.max(0, frame / a.frames)),
    u = t * t * (3 - 2 * t);
  const mix = (x: number, y: number) => x + (y - x) * u;
  const pose = (k: PuppetKey) => BUILTIN_POSES[k.pose as keyof typeof BUILTIN_POSES] ?? BUILTIN_POSES['studio-stand'];
  const pal = { ...palette, dressState: a.wear === 'uncensored' && !canWear(palette) ? ('clothed' as const) : a.wear };
  const hooks = clipsFor(pal);
  const mod = hooks.find((h) => 'mod:' + h.id === a.pose);
  const m = visemes[a.mouth],
    n = visemes[b.mouth];
  const start = expressions[a.face],
    end = expressions[b.face];
  const primary: Rig2DPuppetActorInput = {
    keyframed: true,
    palette: pal,
    actorAge: pal.age ?? 0,
    pose: interpolatePose(pose(a), pose(b), t),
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
  };
  return {
    primary,
    modAnimations: hooks,
    companion: a.pair ? { ...primary, actorId: 'partner', flipX: true } : null,
    index: i,
  };
}
export type Timeline = { keys: PuppetKey[]; palette: RigPalette; style: ArtStylePreset; fps: number; transparent: boolean; loop: boolean };
export function drawFrame(canvas: HTMLCanvasElement, s: Timeline, frame: number) {
  const shot = samplePuppet(s.keys, frame, s.loop, s.palette);
  return renderRig2DStage(canvas.getContext('2d')!, {
    ...shot,
    width: canvas.width,
    height: canvas.height,
    style: s.style,
    transparent: s.transparent,
    elapsedSeconds: frame / s.fps,
    showVitalsFx: false,
  });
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
