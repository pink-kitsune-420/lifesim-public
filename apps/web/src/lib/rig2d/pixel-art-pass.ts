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
 * - `'retro'`: 16-bit SNES/GBA feel (14 levels, crisp dark 1px perimeter outline).
 * - `'modern'`: hi-bit / HD-2D feel (28 levels, subtle shadow/highlight hue shift, clean clusters, selective tinted outlines).
 */
export function quantizePixelArtData(data: Uint8ClampedArray, w: number, h: number, opts: QuantizePixelArtOptions = {}): void {
  const isModern = opts.preset === 'modern';
  const levels = Math.max(4, Math.min(36, Math.round(opts.levels ?? (isModern ? 28 : 14))));
  const step = 255 / (levels - 1);
  const ditherAmp = (opts.ditherStrength ?? (opts.transparent ? 0 : isModern ? 0.55 : 0.78)) * step;
  const gradThreshold = opts.gradThreshold ?? (isModern ? 14 : 6);
  const hueShift = opts.hueShift ?? (isModern ? 1 : 0);
  const selectiveOutline = opts.selectiveOutline ?? isModern;
  const outline = opts.outlineRgba ?? [25, 20, 34, 255];

  // Read neighbors from the same unmodified frame. Average small differences
  // within a material before rounding so tiny variations near a palette
  // boundary don't turn into speckles. Exclude ink, glints and silhouettes.
  const source = data.slice();
  const stride = 4 * w;
  // Most of a picture is areas of one colour, where every pixel comes out the same: work each out once.
  const [from, to] = data.byteOffset % 4 ? [] : [new Uint32Array(source.buffer), new Uint32Array(data.buffer, data.byteOffset, w * h)];
  let [flat, flatOut] = [-1, 0];
  const light = (j: number) => (source[j + 3]! < 240 ? 0 : (source[j]! + 2 * source[j + 1]! + source[j + 2]!) / 4);
  for (let y = 0; y < h; y++) {
    const rowShift = (y & 3) * 4;
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      let plain = false;
      if (from && x > 0 && y > 0 && x + 1 < w && y + 1 < h) {
        const c = from[p]!;
        plain =
          from[p - 1] === c &&
          from[p + 1] === c &&
          from[p - w] === c &&
          from[p + w] === c &&
          from[p - w - 1] === c &&
          from[p - w + 1] === c &&
          from[p + w - 1] === c &&
          from[p + w + 1] === c;
        if (plain && c === flat) {
          to![p] = flatOut;
          continue;
        }
      }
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
      if (x > 0 && y > 0 && x + 1 < w && y + 1 < h && a >= 240) {
        let red = 0,
          green = 0,
          blue = 0,
          n = 0;
        // The center always qualifies and is counted once.
        for (let row = idx - stride; row <= idx + stride; row += stride) {
          for (let j = row - 4; j <= row + 4; j += 4) {
            if (source[j + 3]! < 240 || Math.abs(r0 - source[j]!) > 20 || Math.abs(g0 - source[j + 1]!) > 20 || Math.abs(b0 - source[j + 2]!) > 20)
              continue;
            red += source[j]!;
            green += source[j + 1]!;
            blue += source[j + 2]!;
            n++;
          }
        }
        // Recover thin ink strokes lost during reduction. Only deepen a dark
        // trough between two brighter samples, never a one-sided shadow edge.
        const contrast = Math.max(Math.min(light(idx - 4), light(idx + 4)), Math.min(light(idx - stride), light(idx + stride))) - light(idx);
        const ink = Math.min(48, Math.max(0, contrast - 20) * 1.2);
        r0 = Math.max(0, red / n - ink);
        g0 = Math.max(0, green / n - ink);
        b0 = Math.max(0, blue / n - ink);
      }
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
      let bayer = 0;
      if (ditherAmp) {
        const right = x + 1 < w ? idx + 4 : idx;
        const down = y + 1 < h ? idx + stride : idx;
        let gradient = 0;
        for (let c = 0; c < 3; c++) {
          gradient += Math.abs(source[idx + c]! - source[right + c]!) + Math.abs(source[idx + c]! - source[down + c]!);
        }
        const ditherOpaqueRamp = !opts.transparent && gradient >= 1 && gradient <= (isModern ? 24 : 28);
        if (ditherOpaqueRamp || (opts.transparent && gradient > gradThreshold)) {
          bayer = BAYER_4X4[rowShift + (x & 3)]! * ditherAmp;
        }
      }
      const qr = clamp(Math.round((r0 + bayer) / step) * step, 0, 255);
      const qg = clamp(Math.round((g0 + bayer) / step) * step, 0, 255);
      const qb = clamp(Math.round((b0 + bayer) / step) * step, 0, 255);
      data[idx] = qr;
      data[idx + 1] = qg;
      data[idx + 2] = qb;
      if (plain) [flat, flatOut] = [from![p]!, to![p]!];
    }
  }

  if (opts.transparent) {
    const alpha = (p: number) => source[p * 4 + 3]!;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (alpha(p) >= 84) continue;
        const leftP = x > 0 && alpha(p - 1) >= 120 ? p - 1 : -1;
        const rightP = x + 1 < w && alpha(p + 1) >= 120 ? p + 1 : -1;
        const upP = y > 0 && alpha(p - w) >= 120 ? p - w : -1;
        const downP = y + 1 < h && alpha(p + w) >= 120 ? p + w : -1;
        const refP = leftP >= 0 ? leftP : rightP >= 0 ? rightP : upP >= 0 ? upP : downP;
        if (refP >= 0) {
          const idx = p * 4;
          if (selectiveOutline) {
            const ref = refP * 4;
            data[idx] = clamp(Math.round(data[ref]! * 0.34 + 10), 14, 92);
            data[idx + 1] = clamp(Math.round(data[ref + 1]! * 0.3 + 6), 10, 80);
            data[idx + 2] = clamp(Math.round(data[ref + 2]! * 0.4 + 18), 18, 108);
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

// The returned canvas is shared scratch space. Draw it immediately, with
// smoothing disabled, so the output only goes through one enlargement.
export function renderPixelGrid(
  srcCanvas: HTMLCanvasElement,
  opts: PixelArtPassOptions = {},
  aspect = srcCanvas.width / srcCanvas.height,
): HTMLCanvasElement | null {
  if (srcCanvas.width < 8 || srcCanvas.height < 8) return null;
  const preset: PixelArtPreset = opts.preset ?? 'retro';
  const gridH = Math.max(64, Math.min(512, Math.round(opts.targetHeight ?? pixelArtTargetHeight(preset))));
  const gridW = Math.max(48, Math.min(960, Math.round(aspect * gridH)));
  const scratch = ensureScratchCanvas(gridW, gridH);
  if (!scratch) return null;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;

  sctx.clearRect(0, 0, gridW, gridH);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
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

  return scratch;
}

export function applyPixelArtPass(srcCanvas: HTMLCanvasElement, dstCanvas: HTMLCanvasElement, opts: PixelArtPassOptions = {}): void {
  const { width: dstW, height: dstH } = dstCanvas;
  if (dstW < 8 || dstH < 8) return;
  const dctx = dstCanvas.getContext('2d');
  if (!dctx) return;
  const scratch = renderPixelGrid(srcCanvas, opts, dstW / dstH);
  if (!scratch) return;
  dctx.save();
  dctx.clearRect(0, 0, dstW, dstH);
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(scratch, 0, 0, dstW, dstH);
  dctx.restore();
}
