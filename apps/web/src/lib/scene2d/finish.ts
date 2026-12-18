import type { StylePack } from '@lifesim/images';
import { parseHex } from '../rig2d/anime-style-helpers';

// Immutable screen-space texture. Scrubbing and offline sheet renders must agree.
const grain = Uint8Array.from({ length: 65536 }, (_, i) => {
  let n = Math.imul(i + 1, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) & 255;
});

// Only read from the untouched luminance buffer when tracing boundaries.
// Keep the alpha channel intact, including antialiased edges on layer exports.
export function stylize(data: Uint8ClampedArray, w: number, h: number, style: StylePack, luma: Uint8Array) {
  const { technique: mode, strength, paper } = style.finish;
  if (mode === 'original' || strength === 0) return;
  const [ir, ig, ib] = parseHex(style.render.lineColor),
    [pr, pg, pb] = parseHex(paper);
  const { texture, line } = style.render;
  const comic = mode === 'halftone',
    mono = mode === 'duotone',
    wash = mode === 'wash',
    pixel = mode === 'pixel';
  // Keep thin details like eyes and collars separate on a fine grid.
  const step = pixel && style.finish.pixelSize <= 2 ? 1 : Math.max(1, Math.round(line));
  for (let i = 0, j = 0; i < w * h; i++, j += 4) luma[i] = (data[j]! * 54 + data[j + 1]! * 183 + data[j + 2]! * 19) >> 8;
  for (let y = 0, i = 0, j = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++, j += 4) {
      const a = data[j + 3]!;
      if (!a) continue;
      const L = luma[i]!,
        R = data[j]!,
        G = data[j + 1]!,
        B = data[j + 2]!;
      let r = R,
        g = G,
        b = B;
      const noise = (grain[(x & 255) + ((y & 255) << 8)]! - 128) * 0.092 * texture;
      let edge = 0;
      if (x >= step && x < w - step && y >= step && y < h - step) {
        const dx = Math.abs(luma[i - step]! - luma[i + step]!),
          dy = Math.abs(luma[i - w * step]! - luma[i + w * step]!);
        const cut = 255 - Math.min(data[j - step * 4 + 3]!, data[j + step * 4 + 3]!, data[j - 4 * w * step + 3]!, data[j + 4 * w * step + 3]!);
        edge = Math.min(0.96, Math.max(0, Math.max(cut, dx + dy) - 28) * 0.005 * line) * (wash ? 0.37 : pixel ? 0.44 : 0.85);
      }
      if (mono) {
        const cross = ((x + y * 2) % 11 < 2 && L < 172) || ((x * 2 - y + 4096) % 9 < 2 && L < 98);
        const t = Math.min(1, Math.max(0, (L - 30) / 177 - (cross ? 0.27 : 0) + noise / 255));
        r = ir + (pr - ir) * t;
        g = ig + (pg - ig) * t;
        b = ib + (pb - ib) * t;
      } else if (wash) {
        const t = 0.14 + (0.22 * L) / 255;
        r += (pr - R) * t + noise;
        g += (pg - G) * t + noise;
        b += (pb - B) * t + noise;
      } else if (pixel) {
        r = Math.round(R / 17) * 17;
        g = Math.round(G / 17) * 17;
        b = Math.round(B / 17) * 17;
      } else {
        const band = comic ? 54 : 38;
        const q = (Math.round(L / band) * band - L) * (comic ? 0.54 : 0.37);
        const t = (1 - L / 255) * (comic ? 0.31 : 0.18),
          light = Math.max(0, (L - 155) / 100) * 0.18;
        r += q + (ir - R) * t + (pr - R) * light;
        g += q + (ig - G) * t + (pg - G) * light;
        b += q + (ib - B) * t + (pb - B) * light;
        if (comic) {
          const dx = ((x + (y >> 3) * 4) % 8) - 4,
            dy = (y % 8) - 4;
          if (dx * dx + dy * dy < (1 - L / 255) * 7.8) edge = Math.max(edge, texture * 0.46);
        }
      }
      data[j] = R + (r + (ir - r) * edge - R) * strength;
      data[j + 1] = G + (g + (ig - g) * edge - G) * strength;
      data[j + 2] = B + (b + (ib - b) * edge - B) * strength;
    }
  }
}

export class FinishPass {
  private buffer?: HTMLCanvasElement;
  private luma = new Uint8Array(0);
  apply(ctx: CanvasRenderingContext2D, pack: StylePack) {
    if (pack.finish.technique === 'original' || pack.finish.strength === 0) return;
    const canvas = ctx.canvas;
    const scale = pack.finish.technique === 'pixel' ? pack.finish.pixelSize : 1;
    const w = Math.ceil(canvas.width / scale),
      h = Math.ceil(canvas.height / scale);
    const buffer = (this.buffer ??= document.createElement('canvas'));
    if (buffer.width !== w || buffer.height !== h) {
      buffer.width = w;
      buffer.height = h;
    }
    if (this.luma.length < w * h) this.luma = new Uint8Array(w * h);
    const temp = buffer.getContext('2d', { willReadFrequently: true })!;
    temp.clearRect(0, 0, w, h);
    temp.imageSmoothingQuality = 'high';
    temp.drawImage(canvas, 0, 0, w, h);
    const image = temp.getImageData(0, 0, w, h);
    stylize(image.data, w, h, pack, this.luma);
    if (scale === 1) {
      ctx.putImageData(image, 0, 0);
      return;
    }
    temp.putImageData(image, 0, 0);
    ctx.save();
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
}
