import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { canvas, height, width, SceneRenderer } from './renderer';
import type { Project } from './project';
import type { Game } from '@lifesim/engine';

export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function png(el: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => el.toBlob((b) => (b ? resolve(b) : reject(Error('PNG encoding failed.'))), 'image/png'));
}

export async function bake(p: Project, only: number, signal: AbortSignal, progress: (frame: number) => void, activeGame?: Game | null) {
  const files: ZipInputFile[] = [],
    frames = [];
  const renderer = new SceneRenderer();
  const frame = canvas(width, height),
    stage = frame.getContext('2d')!;
  const w = 480,
    h = 270,
    cols = 4,
    capacity = 16;
  const sheet = canvas(w * cols, h * 4),
    ctx = sheet.getContext('2d')!;
  try {
    await renderer.prepare(p);
    for (let i = 0; i < p.frames; i++) {
      if (signal.aborted) throw Error('Export cancelled.');
      const cell = i % capacity,
        x = (cell % cols) * w,
        y = Math.floor(cell / cols) * h;
      const file = 'sheet-' + String(1 + Math.floor(i / capacity)).padStart(3, '0') + '.png';
      renderer.draw(stage, p, i, only, false, activeGame);
      ctx.drawImage(frame, x, y, w, h);
      frames.push({ file, x, y, width: w, height: h, durationMs: 1000 / p.fps });
      if (cell === capacity - 1 || i === p.frames - 1) {
        files.push({ name: file, data: new Uint8Array(await (await png(sheet)).arrayBuffer()) });
        ctx.clearRect(0, 0, sheet.width, sheet.height);
      }
      progress(i + 1);
      if (i % 3 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    files.push({ name: 'animation.json', data: JSON.stringify({ version: 1, fps: p.fps, transparent: !!only, frames }, null, 2) });
    return createZipBlob(files);
  } finally {
    renderer.dispose();
  }
}
