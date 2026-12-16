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

export type PixelArtPreset = 'retro' | 'modern';

export interface QuantizePixelArtOptions {
  preset?: PixelArtPreset;
  levels?: number;
  ditherStrength?: number;
  gradThreshold?: number;
  hueShift?: number;
  selectiveOutline?: boolean;
  transparent?: boolean;
  outlineRgba?: [number, number, number, number];
}

/**
 * Resolve crisp target pixel grid height for Retro vs. Modern (hi-bit) Pixel Art.
 */
export function pixelArtTargetHeight(preset: PixelArtPreset, framingMode: 'auto' | 'vn-portrait' | 'chibi' = 'auto'): number {
  if (preset === 'modern') return framingMode === 'vn-portrait' ? 164 : 208;
  return framingMode === 'vn-portrait' ? 96 : 128;
}

/**
 * Pure pixel-buffer processor for Retro and Modern Pixel Art:
 * - `'retro'`: 16-bit SNES/GBA feel (14 levels, gradient-only 4x4 Bayer dithering, crisp dark 1px perimeter outline).
 * - `'modern'`: hi-bit / HD-2D feel (28 levels, subtle shadow/highlight hue shift, clean clusters, selective tinted outlines).
 */
export function quantizePixelArtData(data: Uint8ClampedArray, w: number, h: number, opts: QuantizePixelArtOptions = {}): void {
  const isModern = opts.preset === 'modern';
  const levels = Math.max(4, Math.min(36, Math.round(opts.levels ?? (isModern ? 28 : 14))));
  const step = 255 / (levels - 1);
  const ditherAmp = (opts.ditherStrength ?? (isModern ? 0.18 : 0.65)) * step;
  const gradThreshold = opts.gradThreshold ?? (isModern ? 14 : 6);
  const hueShift = opts.hueShift ?? (isModern ? 1 : 0);
  const selectiveOutline = opts.selectiveOutline ?? isModern;
  const outline = opts.outlineRgba ?? [25, 20, 34, 255];

  let origAlpha: Uint8Array | null = null;
  let interiorRgb: Uint8ClampedArray | null = null;
  if (opts.transparent) {
    origAlpha = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) origAlpha[i] = data[i * 4 + 3]!;
    if (selectiveOutline) {
      interiorRgb = new Uint8ClampedArray(w * h * 3);
    }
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
      let r0 = data[idx]!;
      let g0 = data[idx + 1]!;
      let b0 = data[idx + 2]!;
      if (hueShift > 0) {
        const lum = (0.299 * r0 + 0.587 * g0 + 0.114 * b0) / 255;
        if (lum < 0.45) {
          const sh = (0.45 - lum) * 2.2 * hueShift;
          r0 = clamp(r0 - 4 * sh, 0, 255);
          g0 = clamp(g0 - 5 * sh, 0, 255);
          b0 = clamp(b0 + 5 * sh, 0, 255);
        } else if (lum > 0.68) {
          const hi = (lum - 0.68) * 3.0 * hueShift;
          r0 = clamp(r0 + 4 * hi, 0, 255);
          g0 = clamp(g0 + 2 * hi, 0, 255);
          b0 = clamp(b0 - 3 * hi, 0, 255);
        }
      }
      const ri = (y * w + (x + 1 < w ? x + 1 : x)) * 4;
      const di = ((y + 1 < h ? y + 1 : y) * w + x) * 4;
      const gradDiff =
        Math.abs(r0 - data[ri]!) +
        Math.abs(g0 - data[ri + 1]!) +
        Math.abs(b0 - data[ri + 2]!) +
        Math.abs(r0 - data[di]!) +
        Math.abs(g0 - data[di + 1]!) +
        Math.abs(b0 - data[di + 2]!);
      const bayer = gradDiff > gradThreshold ? BAYER_4X4[rowShift + (x & 3)]! * ditherAmp : 0;
      const qr = clamp(Math.round((r0 + bayer) / step) * step, 0, 255);
      const qg = clamp(Math.round((g0 + bayer) / step) * step, 0, 255);
      const qb = clamp(Math.round((b0 + bayer) / step) * step, 0, 255);
      data[idx] = qr;
      data[idx + 1] = qg;
      data[idx + 2] = qb;
      if (interiorRgb) {
        const p3 = (y * w + x) * 3;
        interiorRgb[p3] = qr;
        interiorRgb[p3 + 1] = qg;
        interiorRgb[p3 + 2] = qb;
      }
    }
  }

  if (origAlpha) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (origAlpha[p]! >= 84) continue;
        const leftP = x > 0 && origAlpha[p - 1]! >= 120 ? p - 1 : -1;
        const rightP = x + 1 < w && origAlpha[p + 1]! >= 120 ? p + 1 : -1;
        const upP = y > 0 && origAlpha[p - w]! >= 120 ? p - w : -1;
        const downP = y + 1 < h && origAlpha[p + w]! >= 120 ? p + w : -1;
        const refP = leftP >= 0 ? leftP : rightP >= 0 ? rightP : upP >= 0 ? upP : downP;
        if (refP >= 0) {
          const idx = p * 4;
          if (selectiveOutline && interiorRgb) {
            const p3 = refP * 3;
            data[idx] = clamp(Math.round(interiorRgb[p3]! * 0.34 + 10), 14, 92);
            data[idx + 1] = clamp(Math.round(interiorRgb[p3 + 1]! * 0.3 + 6), 10, 80);
            data[idx + 2] = clamp(Math.round(interiorRgb[p3 + 2]! * 0.4 + 18), 18, 108);
            data[idx + 3] = 255;
          } else {
            data[idx] = outline[0];
            data[idx + 1] = outline[1];
            data[idx + 2] = outline[2];
            data[idx + 3] = outline[3];
          }
        }
      }
    }
  }
}

export interface PixelArtPassOptions {
  preset?: PixelArtPreset;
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
 * retro or modern hi-bit pixel art (`~96..208` vertical pixel grid, ordered Bayer dithering, quantized palette).
 */
export function applyPixelArtPass(srcCanvas: HTMLCanvasElement, dstCanvas: HTMLCanvasElement, opts: PixelArtPassOptions = {}): void {
  const dstW = dstCanvas.width;
  const dstH = dstCanvas.height;
  if (dstW < 8 || dstH < 8 || srcCanvas.width < 8 || srcCanvas.height < 8) return;

  const preset: PixelArtPreset = opts.preset ?? 'retro';
  const gridH = Math.max(64, Math.min(240, Math.round(opts.targetHeight ?? pixelArtTargetHeight(preset))));
  const gridW = Math.max(48, Math.min(360, Math.round((dstW / dstH) * gridH)));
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
    preset,
    levels: opts.levels,
    ditherStrength: opts.ditherStrength,
    transparent: opts.transparent,
  });
  sctx.putImageData(img, 0, 0);

  dctx.save();
  dctx.clearRect(0, 0, dstW, dstH);
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(scratch, 0, 0, dstW, dstH);
  dctx.restore();
}
