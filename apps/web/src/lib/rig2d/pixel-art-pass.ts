import { clamp } from './anime-style-helpers';

const BAYER_4X4 = [
  0 / 16 - 0.5,
  8 / 16 - 0.5,
  2 / 16 - 0.5,
  10 / 16 - 0.5,
  12 / 16 - 0.5,
  4 / 16 - 0.5,
  14 / 16 - 0.5,
  6 / 16 - 0.5,
  3 / 16 - 0.5,
  11 / 16 - 0.5,
  1 / 16 - 0.5,
  9 / 16 - 0.5,
  15 / 16 - 0.5,
  7 / 16 - 0.5,
  13 / 16 - 0.5,
  5 / 16 - 0.5,
];

export interface QuantizePixelArtOptions {
  levels?: number;
  ditherStrength?: number;
  transparent?: boolean;
  outlineRgba?: [number, number, number, number];
}

/**
 * Pure pixel-buffer processor for Retro Pixel Art: applies 4x4 ordered Bayer dithering,
 * discrete color-channel quantization, and 1-pixel sprite perimeter outline (in transparent
 * sprite mode) or edge-luminance ink snap (in opaque viewport mode).
 */
export function quantizePixelArtData(data: Uint8ClampedArray, w: number, h: number, opts: QuantizePixelArtOptions = {}): void {
  const levels = Math.max(4, Math.min(32, Math.round(opts.levels ?? 14)));
  const step = 255 / (levels - 1);
  const ditherAmp = (opts.ditherStrength ?? 0.65) * step;
  const outline = opts.outlineRgba ?? [25, 20, 34, 255];

  let origAlpha: Uint8Array | null = null;
  if (opts.transparent) {
    origAlpha = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) origAlpha[i] = data[i * 4 + 3]!;
  }

  for (let y = 0; y < h; y++) {
    const rowShift = (y & 3) * 4;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3]!;
      if (a < 84) {
        if (opts.transparent) {
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
        }
        continue;
      }
      if (opts.transparent) data[idx + 3] = 255;
      const r0 = data[idx]!;
      const g0 = data[idx + 1]!;
      const b0 = data[idx + 2]!;
      const ri = (y * w + (x + 1 < w ? x + 1 : x)) * 4;
      const di = ((y + 1 < h ? y + 1 : y) * w + x) * 4;
      const gradDiff =
        Math.abs(r0 - data[ri]!) +
        Math.abs(g0 - data[ri + 1]!) +
        Math.abs(b0 - data[ri + 2]!) +
        Math.abs(r0 - data[di]!) +
        Math.abs(g0 - data[di + 1]!) +
        Math.abs(b0 - data[di + 2]!);
      const bayer = gradDiff > 6 ? BAYER_4X4[rowShift + (x & 3)]! * ditherAmp : 0;
      data[idx] = clamp(Math.round((r0 + bayer) / step) * step, 0, 255);
      data[idx + 1] = clamp(Math.round((g0 + bayer) / step) * step, 0, 255);
      data[idx + 2] = clamp(Math.round((b0 + bayer) / step) * step, 0, 255);
    }
  }

  if (origAlpha) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (origAlpha[p]! >= 84) continue;
        const left = x > 0 && origAlpha[p - 1]! >= 120;
        const right = x + 1 < w && origAlpha[p + 1]! >= 120;
        const up = y > 0 && origAlpha[p - w]! >= 120;
        const down = y + 1 < h && origAlpha[p + w]! >= 120;
        if (left || right || up || down) {
          const idx = p * 4;
          data[idx] = outline[0];
          data[idx + 1] = outline[1];
          data[idx + 2] = outline[2];
          data[idx + 3] = outline[3];
        }
      }
    }
  }
}

export interface PixelArtPassOptions {
  targetHeight?: number;
  transparent?: boolean;
  overlayCanvas?: HTMLCanvasElement | null;
  levels?: number;
  ditherStrength?: number;
}

let pixelScratchCanvas: HTMLCanvasElement | null = null;

function ensureScratchCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!pixelScratchCanvas) pixelScratchCanvas = document.createElement('canvas');
  if (pixelScratchCanvas.width !== w) pixelScratchCanvas.width = w;
  if (pixelScratchCanvas.height !== h) pixelScratchCanvas.height = h;
  return pixelScratchCanvas;
}

/**
 * Render `srcCanvas` (plus optional `overlayCanvas`) into `dstCanvas` as crisp nearest-neighbor
 * retro pixel art (`~96..136` vertical pixel grid, ordered Bayer dithering, quantized palette).
 */
export function applyPixelArtPass(srcCanvas: HTMLCanvasElement, dstCanvas: HTMLCanvasElement, opts: PixelArtPassOptions = {}): void {
  const dstW = dstCanvas.width;
  const dstH = dstCanvas.height;
  if (dstW < 8 || dstH < 8 || srcCanvas.width < 8 || srcCanvas.height < 8) return;

  const gridH = Math.max(64, Math.min(180, Math.round(opts.targetHeight ?? 128)));
  const gridW = Math.max(48, Math.min(260, Math.round((dstW / dstH) * gridH)));
  const scratch = ensureScratchCanvas(gridW, gridH);
  if (!scratch) return;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  const dctx = dstCanvas.getContext('2d');
  if (!sctx || !dctx) return;

  sctx.clearRect(0, 0, gridW, gridH);
  sctx.imageSmoothingEnabled = true;
  sctx.drawImage(srcCanvas, 0, 0, gridW, gridH);
  if (opts.overlayCanvas && opts.overlayCanvas.width > 0 && opts.overlayCanvas.height > 0) {
    sctx.drawImage(opts.overlayCanvas, 0, 0, gridW, gridH);
  }

  const img = sctx.getImageData(0, 0, gridW, gridH);
  quantizePixelArtData(img.data, gridW, gridH, {
    levels: opts.levels ?? 14,
    ditherStrength: opts.ditherStrength ?? 0.65,
    transparent: opts.transparent,
  });
  sctx.putImageData(img, 0, 0);

  dctx.save();
  dctx.clearRect(0, 0, dstW, dstH);
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(scratch, 0, 0, dstW, dstH);
  dctx.restore();
}
