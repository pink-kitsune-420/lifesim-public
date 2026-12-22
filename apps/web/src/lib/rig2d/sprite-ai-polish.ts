import type { ImageSource } from '@lifesim/images';
import { blobOf } from '@lifesim/images';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { renderPixelGrid } from './pixel-art-pass';
import type { SpritePolishMeta, SpriteSheet, SpriteSourceFrames } from './bake-sprite-loop';
import type { SpriteClip, SpriteDirection, SpriteManifest, SpriteRequest, SpriteTreatment } from './sprite-loop';

export type SpritePolishStrength = 'subtle' | 'creative' | 'bold';

export const SPRITE_POLISH_DENOISE: Record<SpritePolishStrength, number> = {
  subtle: 0.35,
  creative: 0.52,
  bold: 0.65,
};

export interface ChromaBackdrop {
  hex: string;
  rgb: [number, number, number];
  name: string;
}

const CHROMA_CANDIDATES: readonly ChromaBackdrop[] = [
  { hex: '#ff00ff', rgb: [255, 0, 255], name: 'magenta' },
  { hex: '#00e640', rgb: [0, 230, 64], name: 'green' },
  { hex: '#00d8ff', rgb: [0, 216, 255], name: 'cyan' },
];

export interface SpritePolishCacheRecord {
  key: string;
  updatedAt: number;
  heroRawUrl: string;
  heroCleanUrl: string;
  heroSeed: number;
  directionRawUrls: Partial<Record<SpriteDirection, string>>;
  directionCleanUrls: Partial<Record<SpriteDirection, string[]>>;
  directionSeeds: Partial<Record<SpriteDirection, number>>;
  characterSignature?: string;
  angleSet?: string;
  clip?: SpriteClip;
  strength?: SpritePolishStrength;
  styleNote?: string;
  providerId?: string;
}

const polishListeners = new Set<() => void>();

/** Subscribe to AI polish cache mutations (`put` / `delete`). Returns an unsubscribe callback. */
export function onSpritePolishChange(listener: () => void): () => void {
  polishListeners.add(listener);
  return () => {
    polishListeners.delete(listener);
  };
}

function notifySpritePolishChange(): void {
  for (const fn of polishListeners) {
    try {
      fn();
    } catch {
      /* ignore listener errors */
    }
  }
}

/**
 * Canonical character/outfit/style/expression/makeup signature used to match and invalidate
 * cached AI-polished sprites during live 2D / 2.5D playback.
 */
export function characterPolishSignature(params: Pick<SpriteRequest, 'name' | 'palette' | 'style' | 'makeup' | 'expression'>): string {
  return JSON.stringify({
    v: 1,
    name: params.name,
    expression: params.expression ?? params.palette.expression ?? 'calm',
    makeup: params.makeup ?? null,
    style: { id: params.style.id, render: params.style.render },
    palette: params.palette,
  });
}

export function spritePolishBaseKey(
  request: Omit<SpriteRequest, 'treatment'>,
  strength: SpritePolishStrength,
  styleNote: string,
  providerId: string,
): string {
  return JSON.stringify({
    v: 1,
    providerId,
    strength,
    styleNote: styleNote.trim(),
    name: request.name,
    angleSet: request.angleSet,
    clip: request.clip,
    expression: request.expression ?? request.palette.expression ?? 'calm',
    makeup: request.makeup ?? null,
    style: { id: request.style.id, render: request.style.render },
    palette: request.palette,
  });
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** Pick the highest-contrast chroma backdrop relative to opaque character pixels. */
export function pickChromaBackdrop(samples: Uint8ClampedArray): ChromaBackdrop {
  let best = CHROMA_CANDIDATES[0]!;
  let bestScore = -1;
  // Subsample large buffers while keeping deterministic selection.
  const stepPx = Math.max(1, Math.floor(samples.length / (4 * 2500)));
  for (const cand of CHROMA_CANDIDATES) {
    let minDist = Infinity;
    let sumDist = 0;
    let count = 0;
    for (let i = 0; i < samples.length; i += 4 * stepPx) {
      if ((samples[i + 3] ?? 0) <= 128) continue;
      const d = colorDist(samples[i]!, samples[i + 1]!, samples[i + 2]!, cand.rgb[0], cand.rgb[1], cand.rgb[2]);
      if (d < minDist) minDist = d;
      sumDist += d;
      count++;
    }
    const score = count === 0 ? 999 : minDist * 0.75 + (sumDist / count) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

/** O(W*H) 2-pass Chebyshev distance dilation returning 1 within `radiusPx` of any pixel with alpha > 12. */
export function dilateAlphaMask(alpha: Uint8Array, width: number, height: number, radiusPx: number): Uint8Array {
  const n = width * height;
  const dist = new Int32Array(n);
  const INF = 1 << 20;
  for (let i = 0; i < n; i++) {
    dist[i] = alpha[i]! > 12 ? 0 : INF;
  }
  // Forward pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      let d = dist[i]!;
      if (d === 0) continue;
      if (x > 0 && dist[i - 1]! + 1 < d) d = dist[i - 1]! + 1;
      if (y > 0) {
        const up = i - width;
        if (dist[up]! + 1 < d) d = dist[up]! + 1;
        if (x > 0 && dist[up - 1]! + 1 < d) d = dist[up - 1]! + 1;
        if (x + 1 < width && dist[up + 1]! + 1 < d) d = dist[up + 1]! + 1;
      }
      dist[i] = d;
    }
  }
  // Backward pass
  const out = new Uint8Array(n);
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const i = row + x;
      let d = dist[i]!;
      if (x + 1 < width && dist[i + 1]! + 1 < d) d = dist[i + 1]! + 1;
      if (y + 1 < height) {
        const dn = i + width;
        if (dist[dn]! + 1 < d) d = dist[dn]! + 1;
        if (x > 0 && dist[dn - 1]! + 1 < d) d = dist[dn - 1]! + 1;
        if (x + 1 < width && dist[dn + 1]! + 1 < d) d = dist[dn + 1]! + 1;
      }
      dist[i] = d;
      out[i] = d <= radiusPx ? 1 : 0;
    }
  }
  return out;
}

/**
 * Remove chroma backdrop with border-seeded flood fill, enforce a generous dilated keep-mask
 * around the ground-truth rig silhouette, and defringe chroma spill along edges.
 */
export function extractPolishedAlpha(
  rgba: Uint8ClampedArray,
  rigAlpha: Uint8Array,
  width: number,
  height: number,
  backdropRgb: [number, number, number],
  opts: { dilatePx?: number; hardTol?: number; softTol?: number } = {},
): Uint8Array {
  const dilatePx = opts.dilatePx ?? Math.max(12, Math.round(width * 0.1));
  const hardTol = opts.hardTol ?? 68;
  const softTol = opts.softTol ?? 128;
  const keep = dilateAlphaMask(rigAlpha, width, height, dilatePx);
  const n = width * height;
  const visited = new Uint8Array(n);
  const removed = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const push = (p: number) => {
    if (!visited[p]) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  const [br, bg, bb] = backdropRgb;
  const isMagenta = br > 200 && bb > 200 && bg < 80;
  const isGreen = bg > 200 && br < 80 && bb < 100;
  const isCyan = bg > 200 && bb > 200 && br < 80;

  const chromaExcess = (r: number, g: number, b: number): number => {
    if (isMagenta) return Math.min(r, b) - g;
    if (isGreen) return g - Math.max(r, b);
    if (isCyan) return Math.min(g, b) - r;
    return 0;
  };

  const isHardChromaSliver = (r: number, g: number, b: number, outsideRig: boolean): boolean => {
    if (isMagenta) {
      const excess = Math.min(r, b) - g;
      const balanced = Math.abs(r - b) <= 55;
      const minor = g;
      return balanced && excess >= (outsideRig ? 62 : 92) && Math.min(r, b) > minor * (outsideRig ? 1.85 : 2.4) + (outsideRig ? 22 : 28);
    }
    if (isGreen) {
      const excess = g - Math.max(r, b);
      const minor = Math.max(r, b);
      return excess >= (outsideRig ? 56 : 92) && g > minor * (outsideRig ? 1.65 : 2.2) + (outsideRig ? 24 : 28);
    }
    if (isCyan) {
      const excess = Math.min(g, b) - r;
      const balanced = Math.abs(g - b) <= 60;
      const minor = r;
      return balanced && excess >= (outsideRig ? 56 : 92) && Math.min(g, b) > minor * (outsideRig ? 1.75 : 2.4) + (outsideRig ? 24 : 28);
    }
    return false;
  };

  const isSoftChromaSliver = (r: number, g: number, b: number): boolean => {
    if (isMagenta) {
      const excess = Math.min(r, b) - g;
      const balanced = Math.abs(r - b) <= 55;
      const minor = g;
      return balanced && excess >= 66 && Math.min(r, b) > minor * 2.0 + 18;
    }
    if (isGreen) {
      const excess = g - Math.max(r, b);
      const minor = Math.max(r, b);
      return excess >= 66 && g > minor * 1.85 + 18;
    }
    if (isCyan) {
      const excess = Math.min(g, b) - r;
      const balanced = Math.abs(g - b) <= 60;
      const minor = r;
      return balanced && excess >= 66 && Math.min(g, b) > minor * 2.0 + 18;
    }
    return false;
  };

  // Seed from image borders, every pixel outside the dilated rig keep-mask,
  // strongly chroma-matched interior pockets (e.g. arm-torso / leg gaps),
  // and darkened/anti-aliased chroma slivers inside tight enclosed loops.
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      if (!keep[p]) {
        rgba[p * 4] = 0;
        rgba[p * 4 + 1] = 0;
        rgba[p * 4 + 2] = 0;
        rgba[p * 4 + 3] = 0;
        removed[p] = 1;
        push(p);
      } else {
        const idx = p * 4;
        const r = rgba[idx]!;
        const g = rgba[idx + 1]!;
        const b = rgba[idx + 2]!;
        const d = colorDist(r, g, b, br, bg, bb);
        const outsideRig = rigAlpha[p]! < 128;
        const isBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
        if (d <= hardTol || (outsideRig && d <= hardTol * 1.25) || isHardChromaSliver(r, g, b, outsideRig) || (isBorder && d < softTol)) {
          push(p);
        }
      }
    }
  }

  while (head < tail) {
    const p = queue[head++]!;
    const idx = p * 4;
    if (keep[p]) {
      const r = rgba[idx]!;
      const g = rgba[idx + 1]!;
      const b = rgba[idx + 2]!;
      const d = colorDist(r, g, b, br, bg, bb);
      const outsideRig = rigAlpha[p]! < 128;
      const hardSliver = isHardChromaSliver(r, g, b, outsideRig);
      const softSliver = isSoftChromaSliver(r, g, b);
      if (d >= softTol && !hardSliver && !softSliver) continue;
      if (d <= hardTol || (outsideRig && d <= hardTol * 1.25) || hardSliver) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        removed[p] = 1;
      } else {
        const tDist = d < softTol ? (d - hardTol) / Math.max(1, softTol - hardTol) : 1;
        const tExcess = softSliver ? Math.max(0, Math.min(1, 1 - (chromaExcess(r, g, b) - 62) / 38)) : 1;
        const t = Math.min(tDist, tExcess);
        rgba[idx + 3] = Math.round(rgba[idx + 3]! * t);
        // Only continue flood-filling through mostly background-colored pixels.
        if (t < 0.65) {
          /* continue to neighbors */
        } else {
          continue;
        }
      }
    }
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) push(p - 1);
    if (x + 1 < width) push(p + 1);
    if (y > 0) push(p - width);
    if (y + 1 < height) push(p + width);
  }

  // Build 2-pixel boundary rings around removed background for targeted VFX chroma despill.
  const dist1 = new Uint8Array(n);
  const dist2 = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      const a = rgba[p * 4 + 3]!;
      if (a === 0) continue;
      if (
        a < 255 ||
        (x > 0 && removed[p - 1]) ||
        (x + 1 < width && removed[p + 1]) ||
        (y > 0 && removed[p - width]) ||
        (y + 1 < height && removed[p + width])
      ) {
        dist1[p] = 1;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      if (dist1[p] || rgba[p * 4 + 3]! === 0) continue;
      if ((x > 0 && dist1[p - 1]) || (x + 1 < width && dist1[p + 1]) || (y > 0 && dist1[p - width]) || (y + 1 < height && dist1[p + width])) {
        dist2[p] = 1;
      }
    }
  }

  const maxB = Math.max(br, bg, bb);
  const bMask = [br === maxB, bg === maxB, bb === maxB] as const;

  // Build 3rd ring for native high-res extractions where JPEG chroma bleed extends ~2-3px inward.
  const dist3 = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      if (dist1[p] || dist2[p] || rgba[p * 4 + 3]! === 0) continue;
      if ((x > 0 && dist2[p - 1]) || (x + 1 < width && dist2[p + 1]) || (y > 0 && dist2[p - width]) || (y + 1 < height && dist2[p + width])) {
        dist3[p] = 1;
      }
    }
  }

  for (let p = 0; p < n; p++) {
    const strength = dist1[p] ? 1.0 : dist2[p] ? 0.8 : dist3[p] ? 0.45 : 0;
    if (strength === 0) continue;
    const idx = p * 4;
    const r = rgba[idx]!;
    const g = rgba[idx + 1]!;
    const b = rgba[idx + 2]!;
    let a = rgba[idx + 3]!;
    if (dist1[p]) {
      // Tighten soft anti-aliased edge matte so faint ghost fringes disappear on both dark & light backgrounds.
      if (a < 48) {
        a = 0;
      } else if (a > 215) {
        a = 255;
      } else {
        a = Math.round(((a - 48) / 167) * 255);
      }
      if (a > 0 && isSoftChromaSliver(r, g, b)) {
        const excess = chromaExcess(r, g, b);
        a = Math.min(a, Math.round(a * Math.max(0, 1 - (excess - 60) / 50)));
      }
      rgba[idx + 3] = a;
      if (a === 0) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        continue;
      }
    }
    if (isMagenta) {
      const spill = Math.min(r, b) - g;
      if (spill > (dist1[p] ? 8 : 14)) {
        const sub = Math.round(spill * strength);
        rgba[idx] = Math.max(0, r - sub);
        rgba[idx + 2] = Math.max(0, b - sub);
      }
      if (a < 255 && colorDist(r, g, b, br, bg, bb) < softTol * 1.65) {
        rgba[idx] = Math.min(rgba[idx]!, Math.round(g + Math.max(0, rgba[idx]! - g) * 0.15));
        rgba[idx + 2] = Math.min(rgba[idx + 2]!, Math.round(g + Math.max(0, rgba[idx + 2]! - g) * 0.15));
      }
    } else if (isGreen) {
      const spill = g - Math.max(r, b);
      if (spill > (dist1[p] ? 8 : 14)) {
        rgba[idx + 1] = Math.max(0, g - Math.round(spill * strength));
      }
      if (a < 255 && colorDist(r, g, b, br, bg, bb) < softTol * 1.65) {
        const minor = Math.max(r, b);
        rgba[idx + 1] = Math.min(rgba[idx + 1]!, Math.round(minor + Math.max(0, rgba[idx + 1]! - minor) * 0.15));
      }
    } else if (isCyan) {
      const spill = Math.min(g, b) - r;
      if (spill > (dist1[p] ? 8 : 14)) {
        const sub = Math.round(spill * strength);
        rgba[idx + 1] = Math.max(0, g - sub);
        rgba[idx + 2] = Math.max(0, b - sub);
      }
      if (a < 255 && colorDist(r, g, b, br, bg, bb) < softTol * 1.65) {
        rgba[idx + 1] = Math.min(rgba[idx + 1]!, Math.round(r + Math.max(0, rgba[idx + 1]! - r) * 0.15));
        rgba[idx + 2] = Math.min(rgba[idx + 2]!, Math.round(r + Math.max(0, rgba[idx + 2]! - r) * 0.15));
      }
    } else {
      const d = colorDist(r, g, b, br, bg, bb);
      if (d < softTol * 1.45) {
        const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        const mix = Math.max(0.25, Math.min(0.85, 1 - d / (softTol * 1.45)));
        rgba[idx] = bMask[0] ? Math.round(r * (1 - mix) + lum * mix) : r;
        rgba[idx + 1] = bMask[1] ? Math.round(g * (1 - mix) + lum * mix) : g;
        rgba[idx + 2] = bMask[2] ? Math.round(b * (1 - mix) + lum * mix) : b;
      }
    }
  }

  // Inward foreground color decontamination: pull semi-transparent AA edge pixels and
  // chroma-stained 1-2px border pixels toward clean interior opaque neighbors to prevent
  // pastel/white/cyan/magenta halos on both dark and light backgrounds.
  const snapshot = new Uint8ClampedArray(rgba);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      if (!dist1[p] && !dist2[p]) continue;
      const idx = p * 4;
      const a = snapshot[idx + 3]!;
      if (a === 0) continue;
      if (a < 18) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }
      const r = snapshot[idx]!;
      const g = snapshot[idx + 1]!;
      const b = snapshot[idx + 2]!;
      const excess = chromaExcess(r, g, b);
      const isSemi = a < 245;
      const isStained = excess > 22;
      if (!isSemi && !isStained) continue;

      let wSum = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      // Prefer clean opaque interior pixels outside dist1/dist2, then fall back to any opaque pixel.
      for (let pass = 0; pass < 2 && wSum === 0; pass++) {
        for (let dy = -3; dy <= 3; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          const nrow = ny * width;
          for (let dx = -3; dx <= 3; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const q = nrow + nx;
            const qIdx = q * 4;
            const qa = snapshot[qIdx + 3]!;
            if (qa < 245) continue;
            if (pass === 0 && (dist1[q] || dist2[q])) continue;
            const wt = 1 / (dx * dx + dy * dy);
            wSum += wt;
            rSum += snapshot[qIdx]! * wt;
            gSum += snapshot[qIdx + 1]! * wt;
            bSum += snapshot[qIdx + 2]! * wt;
          }
        }
      }
      if (wSum > 0) {
        const nr = rSum / wSum;
        const ng = gSum / wSum;
        const nb = bSum / wSum;
        const weight = isSemi ? Math.min(0.95, Math.max(0.65, 1 - (a / 255) * 0.42)) : Math.min(0.8, (excess - 16) / 40);
        rgba[idx] = Math.round(r * (1 - weight) + nr * weight);
        rgba[idx + 1] = Math.round(g * (1 - weight) + ng * weight);
        rgba[idx + 2] = Math.round(b * (1 - weight) + nb * weight);
      }
    }
  }
  zeroAlphaDust(rgba, 18);
  return keep;
}

/** Fast nearest-neighbor resampler mapping `rigAlpha` to the native AI output resolution before chroma extraction. */
export function resampleAlphaNearest(alpha: Uint8Array, srcW: number, srcH: number, dstW: number, dstH: number): Uint8Array {
  if (srcW === dstW && srcH === dstH) return alpha;
  const out = new Uint8Array(dstW * dstH);
  const scaleX = srcW / Math.max(1, dstW);
  const scaleY = srcH / Math.max(1, dstH);
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor(y * scaleY));
    const srcRow = sy * srcW;
    const dstRow = y * dstW;
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor(x * scaleX));
      out[dstRow + x] = alpha[srcRow + sx]!;
    }
  }
  return out;
}

/** Zero ultra-faint alpha dust left over after chroma extraction or downscaling. */
function zeroAlphaDust(rgba: Uint8ClampedArray, minAlpha = 18): void {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! < minAlpha) {
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      rgba[i + 3] = 0;
    }
  }
}

/** Extract single-channel alpha array from an RGBA canvas. */
function alphaOfCanvas(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const out = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3]!;
  return out;
}

/** Sample opaque pixels across frames to choose a high-contrast chroma backdrop. */
export function chooseBackdropForFrames(frames: readonly HTMLCanvasElement[]): ChromaBackdrop {
  const chunks: number[] = [];
  for (let f = 0; f < frames.length; f += Math.max(1, Math.floor(frames.length / 8))) {
    const c = frames[f]!;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const stride = Math.max(4, Math.floor(data.length / (4 * 400)) * 4);
    for (let i = 0; i < data.length; i += stride) {
      if (data[i + 3]! > 128) chunks.push(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!);
    }
  }
  return pickChromaBackdrop(new Uint8ClampedArray(chunks));
}

export function packHeroCard(
  source: SpriteSourceFrames,
  backdropHex: string,
): { canvas: HTMLCanvasElement; dataUrl: string; rigAlpha: Uint8Array; width: number; height: number } {
  const { frames, meta, cellWidth, cellHeight } = source;
  const dirs = meta.directionOrder;
  const firstDir = dirs.includes('S') ? dirs.indexOf('S') : dirs.includes('Front') ? dirs.indexOf('Front') : 0;
  const secondDir = dirs.includes('E')
    ? dirs.indexOf('E')
    : dirs.includes('Side')
      ? dirs.indexOf('Side')
      : Math.min(1, dirs.length - 1);
  const frameIdx = Math.min(1, meta.frameCount - 1);
  const width = cellWidth * 2;
  const height = cellHeight;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const mctx = maskCanvas.getContext('2d')!;
  mctx.drawImage(frames[firstDir * meta.frameCount + frameIdx]!, 0, 0, cellWidth, cellHeight);
  mctx.drawImage(frames[secondDir * meta.frameCount + frameIdx]!, cellWidth, 0, cellWidth, cellHeight);
  const rigAlpha = alphaOfCanvas(maskCanvas);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = backdropHex;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(maskCanvas, 0, 0);
  maskCanvas.width = 0;
  maskCanvas.height = 0;

  return { canvas, dataUrl: canvas.toDataURL('image/png'), rigAlpha, width, height };
}

export function packDirectionGrid(
  source: SpriteSourceFrames,
  rowIndex: number,
  backdropHex: string,
): { canvas: HTMLCanvasElement; dataUrl: string; cellAlphas: Uint8Array[]; width: number; height: number } {
  const { frames, meta, cellWidth, cellHeight } = source;
  const cols = 4;
  const rows = 2;
  const width = cellWidth * cols;
  const height = cellHeight * rows;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = backdropHex;
  ctx.fillRect(0, 0, width, height);

  const cellAlphas: Uint8Array[] = [];
  for (let i = 0; i < meta.frameCount; i++) {
    const src = frames[rowIndex * meta.frameCount + i]!;
    cellAlphas.push(alphaOfCanvas(src));
    const col = i % cols;
    const row = Math.floor(i / cols);
    ctx.drawImage(src, col * cellWidth, row * cellHeight, cellWidth, cellHeight);
  }
  return { canvas, dataUrl: canvas.toDataURL('image/png'), cellAlphas, width, height };
}

export async function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode AI-generated sprite image.'));
    img.src = dataUrl;
  });
}

export function sliceDirectionGrid(
  img: CanvasImageSource,
  cellWidth: number,
  cellHeight: number,
  cellAlphas: readonly Uint8Array[],
  backdropRgb: [number, number, number],
): HTMLCanvasElement[] {
  const cols = 4;
  const rows = Math.max(1, Math.ceil(cellAlphas.length / cols));
  let imgW = cols * cellWidth;
  let imgH = rows * cellHeight;
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
    imgW = img.naturalWidth || img.width || imgW;
    imgH = img.naturalHeight || img.height || imgH;
  } else if ('width' in img && 'height' in img) {
    imgW = Number(img.width) || imgW;
    imgH = Number(img.height) || imgH;
  }
  const srcW = imgW / cols;
  const srcH = imgH / rows;
  const extractAtNative = srcW > cellWidth || srcH > cellHeight;
  const out: HTMLCanvasElement[] = [];
  for (let i = 0; i < cellAlphas.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const canvas = document.createElement('canvas');
    canvas.width = cellWidth;
    canvas.height = cellHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (extractAtNative) {
      const rawW = Math.max(cellWidth, Math.round(srcW));
      const rawH = Math.max(cellHeight, Math.round(srcH));
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = rawW;
      rawCanvas.height = rawH;
      const rctx = rawCanvas.getContext('2d', { willReadFrequently: true })!;
      rctx.imageSmoothingEnabled = false;
      rctx.drawImage(img, col * srcW, row * srcH, srcW, srcH, 0, 0, rawW, rawH);
      const rawIm = rctx.getImageData(0, 0, rawW, rawH);
      const nativeAlpha = resampleAlphaNearest(cellAlphas[i]!, cellWidth, cellHeight, rawW, rawH);
      extractPolishedAlpha(rawIm.data, nativeAlpha, rawW, rawH, backdropRgb);
      rctx.putImageData(rawIm, 0, 0);
      ctx.drawImage(rawCanvas, 0, 0, rawW, rawH, 0, 0, cellWidth, cellHeight);
      rawCanvas.width = 0;
      rawCanvas.height = 0;
      const finalIm = ctx.getImageData(0, 0, cellWidth, cellHeight);
      zeroAlphaDust(finalIm.data, 18);
      ctx.putImageData(finalIm, 0, 0);
    } else {
      ctx.drawImage(img, col * srcW, row * srcH, srcW, srcH, 0, 0, cellWidth, cellHeight);
      const im = ctx.getImageData(0, 0, cellWidth, cellHeight);
      extractPolishedAlpha(im.data, cellAlphas[i]!, cellWidth, cellHeight, backdropRgb);
      ctx.putImageData(im, 0, 0);
    }
    out.push(canvas);
  }
  return out;
}

/** Anatomy-neutral prompt builder for both Stage 1 (hero card) and Stage 2 (direction 4×2 grid). */
export function buildSpritePolishPrompt(
  request: Omit<SpriteRequest, 'treatment'>,
  backdrop: ChromaBackdrop,
  stage: { kind: 'hero' } | { kind: 'direction'; direction: SpriteDirection },
  styleNote: string,
): { prompt: string; negative: string } {
  const { palette, style, clip } = request;
  const traits: string[] = [];
  if (palette.speciesModel && palette.speciesModel !== 'human') {
    traits.push(`${palette.speciesModel.replace(/-/g, ' ')} character`);
  } else {
    traits.push('character');
  }
  if (palette.hairStyle) traits.push(`${palette.hairStyle.replace(/-/g, ' ')} hair`);
  if (palette.topStyle) traits.push(`wearing ${palette.topStyle.replace(/-/g, ' ')}`);
  if (palette.bottomStyle) traits.push(`${palette.bottomStyle.replace(/-/g, ' ')}`);
  if (palette.shoeStyle) traits.push(`${palette.shoeStyle.replace(/-/g, ' ')}`);
  if (palette.glassesStyle && palette.glassesStyle !== 'none') traits.push(`${palette.glassesStyle} glasses`);
  if (palette.earrings && palette.earrings !== 'none') traits.push(`${palette.earrings} earrings`);
  if (palette.mobilityAid && palette.mobilityAid !== 'none') traits.push(`with ${palette.mobilityAid.replace(/-/g, ' ')}`);
  if (palette.tailStyle && palette.tailStyle !== 'none') traits.push(`${palette.tailStyle.replace(/-/g, ' ')} tail`);

  const describeDirection = (direction: SpriteDirection): string => {
    switch (direction) {
      case 'Front':
        return 'front view';
      case '3/4':
        return 'three-quarter front view';
      case 'Side':
        return 'side profile view';
      case '3/4 Back':
        return 'three-quarter back view';
      case 'Back':
        return 'back view';
      case 'Low':
        return 'front view from a low camera angle';
      case 'High':
        return 'front view from a high camera angle';
      default:
        return `facing ${direction}`;
    }
  };

  const layout =
    stage.kind === 'hero'
      ? `clean 2D anime game character reference sheet, 2 views side by side, matching exact positions`
      : `clean 2D anime game sprite sheet, 4x2 grid of 8 ${clip} animation frames ${describeDirection(stage.direction)}, exact same frame slots and consistent character design across every frame`;

  const parts = [
    layout,
    traits.join(', '),
    style.ai?.positive?.trim() || 'modern anime cel illustration, crisp clean linework',
    styleNote.trim(),
    `solid flat ${backdrop.name} (${backdrop.hex}) background, no shadows on background, no floor, no text`,
  ].filter(Boolean);

  return {
    prompt: parts.join(', '),
    negative: 'text, watermark, background scenery, floor shadow, cropped, extra limbs, distorted grid, nudity, nsfw',
  };
}

export async function polishHeroCard(params: {
  source: SpriteSourceFrames;
  request: Omit<SpriteRequest, 'treatment'>;
  imageSource: ImageSource;
  strength: SpritePolishStrength;
  styleNote: string;
  seed: number;
  backdrop: ChromaBackdrop;
  signal: AbortSignal;
}): Promise<{ rawUrl: string; cleanUrl: string; cleanCanvas: HTMLCanvasElement }> {
  const { source, request, imageSource, strength, styleNote, seed, backdrop, signal } = params;
  const hero = packHeroCard(source, backdrop.hex);
  const { prompt, negative } = buildSpritePolishPrompt(request, backdrop, { kind: 'hero' }, styleNote);
  const rawUrl = await imageSource.draw(
    {
      key: `sprite-hero:${seed}:${strength}:${backdrop.hex}`,
      prompt,
      negative,
      seed,
      width: hero.width,
      height: hero.height,
      init: { image: hero.dataUrl, denoise: SPRITE_POLISH_DENOISE[strength] },
    },
    signal,
  );
  hero.canvas.width = 0;
  hero.canvas.height = 0;

  const img = await loadImageFromDataUrl(rawUrl);
  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = hero.width;
  cleanCanvas.height = hero.height;
  const ctx = cleanCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const natW = img.naturalWidth || img.width || hero.width;
  const natH = img.naturalHeight || img.height || hero.height;
  if (natW > hero.width || natH > hero.height) {
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = natW;
    rawCanvas.height = natH;
    const rctx = rawCanvas.getContext('2d', { willReadFrequently: true })!;
    rctx.imageSmoothingEnabled = false;
    rctx.drawImage(img, 0, 0, natW, natH);
    const rawIm = rctx.getImageData(0, 0, natW, natH);
    const nativeAlpha = resampleAlphaNearest(hero.rigAlpha, hero.width, hero.height, natW, natH);
    extractPolishedAlpha(rawIm.data, nativeAlpha, natW, natH, backdrop.rgb);
    rctx.putImageData(rawIm, 0, 0);
    ctx.drawImage(rawCanvas, 0, 0, natW, natH, 0, 0, hero.width, hero.height);
    rawCanvas.width = 0;
    rawCanvas.height = 0;
    const finalIm = ctx.getImageData(0, 0, hero.width, hero.height);
    zeroAlphaDust(finalIm.data, 18);
    ctx.putImageData(finalIm, 0, 0);
  } else {
    ctx.drawImage(img, 0, 0, hero.width, hero.height);
    const im = ctx.getImageData(0, 0, hero.width, hero.height);
    extractPolishedAlpha(im.data, hero.rigAlpha, hero.width, hero.height, backdrop.rgb);
    ctx.putImageData(im, 0, 0);
  }
  return { rawUrl, cleanUrl: cleanCanvas.toDataURL('image/png'), cleanCanvas };
}

export async function polishDirectionRow(params: {
  source: SpriteSourceFrames;
  request: Omit<SpriteRequest, 'treatment'>;
  rowIndex: number;
  direction: SpriteDirection;
  heroRawUrl: string;
  imageSource: ImageSource;
  strength: SpritePolishStrength;
  styleNote: string;
  seed: number;
  backdrop: ChromaBackdrop;
  signal: AbortSignal;
}): Promise<{ rawUrl: string; cells: HTMLCanvasElement[]; cellUrls: string[] }> {
  const { source, request, rowIndex, direction, heroRawUrl, imageSource, strength, styleNote, seed, backdrop, signal } = params;
  const grid = packDirectionGrid(source, rowIndex, backdrop.hex);
  const { prompt, negative } = buildSpritePolishPrompt(request, backdrop, { kind: 'direction', direction }, styleNote);
  const rawUrl = await imageSource.draw(
    {
      key: `sprite-row:${direction}:${seed}:${strength}:${backdrop.hex}`,
      prompt,
      negative,
      seed,
      width: grid.width,
      height: grid.height,
      init: { image: grid.dataUrl, denoise: SPRITE_POLISH_DENOISE[strength] },
      characterRef: { image: heroRawUrl, weight: 0.65 },
    },
    signal,
  );
  grid.canvas.width = 0;
  grid.canvas.height = 0;

  const img = await loadImageFromDataUrl(rawUrl);
  const cells = sliceDirectionGrid(img, source.cellWidth, source.cellHeight, grid.cellAlphas, backdrop.rgb);
  const cellUrls = cells.map((c) => c.toDataURL('image/png'));
  return { rawUrl, cells, cellUrls };
}

/**
 * Compose a finished SpriteSheet in the requested visual treatment (standard / modern / retro)
 * from high-res polished direction rows, using the deterministic fallback canvas for any unpolished rows.
 * Switching treatments after polishing requires zero additional AI calls.
 */
export function composePolishedSheet(params: {
  baseMeta: SpriteManifest;
  treatment: SpriteTreatment;
  fallbackCanvas: HTMLCanvasElement;
  polishedRows: ReadonlyMap<SpriteDirection, readonly HTMLCanvasElement[]>;
  polishMeta: Omit<SpritePolishMeta, 'polishedDirections'>;
}): SpriteSheet {
  const { baseMeta, treatment, fallbackCanvas, polishedRows, polishMeta } = params;
  const canvas = document.createElement('canvas');
  canvas.width = baseMeta.sheetWidth;
  canvas.height = baseMeta.sheetHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(fallbackCanvas, 0, 0, baseMeta.sheetWidth, baseMeta.sheetHeight);

  const polishedDirections: string[] = [];
  for (let row = 0; row < baseMeta.directionOrder.length; row++) {
    const dir = baseMeta.directionOrder[row]!;
    const cells = polishedRows.get(dir);
    if (!cells || cells.length !== baseMeta.frameCount) continue;
    polishedDirections.push(dir);
    for (let i = 0; i < baseMeta.frameCount; i++) {
      const f = baseMeta.frames[row * baseMeta.frameCount + i]!;
      ctx.clearRect(f.x, f.y, f.width, f.height);
      const cell = cells[i]!;
      const tile = treatment === 'standard' ? cell : renderPixelGrid(cell, { preset: treatment, targetHeight: f.height, transparent: true });
      if (!tile) continue;
      ctx.imageSmoothingEnabled = treatment === 'standard';
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tile, f.x, f.y, f.width, f.height);
      if (treatment === 'standard') {
        const slotIm = ctx.getImageData(f.x, f.y, f.width, f.height);
        zeroAlphaDust(slotIm.data, 28);
        ctx.putImageData(slotIm, f.x, f.y);
      }
    }
  }
  return {
    canvas,
    meta: {
      ...baseMeta,
      aiPolish: { ...polishMeta, polishedDirections },
    },
  };
}

function visualizeKeepMask(cellAlphas: readonly Uint8Array[], cellWidth: number, cellHeight: number): HTMLCanvasElement {
  const cols = 4;
  const rows = 2;
  const canvas = document.createElement('canvas');
  canvas.width = cellWidth * cols;
  canvas.height = cellHeight * rows;
  const ctx = canvas.getContext('2d')!;
  const dilatePx = Math.max(12, Math.round(cellWidth * 0.1));
  for (let i = 0; i < cellAlphas.length; i++) {
    const keep = dilateAlphaMask(cellAlphas[i]!, cellWidth, cellHeight, dilatePx);
    const im = ctx.createImageData(cellWidth, cellHeight);
    for (let p = 0; p < keep.length; p++) {
      const v = keep[p] ? 255 : 0;
      im.data[p * 4] = v;
      im.data[p * 4 + 1] = v;
      im.data[p * 4 + 2] = v;
      im.data[p * 4 + 3] = 255;
    }
    const col = i % cols;
    const row = Math.floor(i / cols);
    ctx.putImageData(im, col * cellWidth, row * cellHeight);
  }
  return canvas;
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode PNG for AI Polish Kit.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Export a self-contained offline AI Polish Kit ZIP (works with AI off). */
export async function exportSpritePolishKitZip(params: {
  source: SpriteSourceFrames;
  request: Omit<SpriteRequest, 'treatment'>;
  bakedSheet: SpriteSheet;
  strength: SpritePolishStrength;
  styleNote: string;
}): Promise<Blob> {
  const { source, request, bakedSheet, strength, styleNote } = params;
  const backdrop = chooseBackdropForFrames(source.frames);
  const hero = packHeroCard(source, backdrop.hex);
  const heroPrompt = buildSpritePolishPrompt(request, backdrop, { kind: 'hero' }, styleNote);
  const files: ZipInputFile[] = [
    { name: 'hero-init.png', data: await canvasToPngBytes(hero.canvas) },
    { name: 'sprites-baked.png', data: await canvasToPngBytes(bakedSheet.canvas) },
    { name: 'sprites.json', data: JSON.stringify(bakedSheet.meta, null, 2) },
  ];
  hero.canvas.width = 0;
  hero.canvas.height = 0;

  const directions: Array<{
    direction: SpriteDirection;
    init: string;
    mask: string;
    prompt: string;
    negative: string;
  }> = [];

  for (let row = 0; row < source.meta.directionOrder.length; row++) {
    const dir = source.meta.directionOrder[row]!;
    const grid = packDirectionGrid(source, row, backdrop.hex);
    const maskCanvas = visualizeKeepMask(grid.cellAlphas, source.cellWidth, source.cellHeight);
    const safeDir = dir.replace(/[^A-Za-z0-9_-]+/g, '-');
    const initPath = `rows/${safeDir}-init.png`;
    const maskPath = `rows/${safeDir}-mask.png`;
    files.push({ name: initPath, data: await canvasToPngBytes(grid.canvas) });
    files.push({ name: maskPath, data: await canvasToPngBytes(maskCanvas) });
    grid.canvas.width = 0;
    grid.canvas.height = 0;
    maskCanvas.width = 0;
    maskCanvas.height = 0;
    const p = buildSpritePolishPrompt(request, backdrop, { kind: 'direction', direction: dir }, styleNote);
    directions.push({ direction: dir, init: initPath, mask: maskPath, prompt: p.prompt, negative: p.negative });
  }

  files.push({
    name: 'polish-kit.json',
    data: JSON.stringify(
      {
        version: 1,
        character: request.name,
        angleSet: request.angleSet,
        clip: request.clip,
        strength,
        denoise: SPRITE_POLISH_DENOISE[strength],
        styleNote: styleNote.trim(),
        backdrop,
        cellWidth: source.cellWidth,
        cellHeight: source.cellHeight,
        grid: { cols: 4, rows: 2, width: source.cellWidth * 4, height: source.cellHeight * 2 },
        hero: { init: 'hero-init.png', width: source.cellWidth * 2, height: source.cellHeight, ...heroPrompt },
        directions,
      },
      null,
      2,
    ),
  });

  return createZipBlob(files);
}

/** Persistent LRU cache for polished sprite sets (IndexedDB with automatic in-memory fallback). */
export class SpritePolishStore {
  private readonly memory = new Map<string, SpritePolishCacheRecord>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  constructor(
    private readonly maxEntries = 24,
    private readonly dbName = 'lifesim-sprite-polish-v1',
  ) {}

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(this.dbName, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('entries')) {
              db.createObjectStore('entries', { keyPath: 'key' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  private evictMemory(): void {
    if (this.memory.size <= this.maxEntries) return;
    const sorted = Array.from(this.memory.values()).sort((a, b) => a.updatedAt - b.updatedAt);
    while (sorted.length > this.maxEntries) {
      const oldest = sorted.shift()!;
      this.memory.delete(oldest.key);
    }
  }

  async get(key: string): Promise<SpritePolishCacheRecord | null> {
    const hit = this.memory.get(key);
    if (hit) {
      hit.updatedAt = Date.now();
      return hit;
    }
    const db = await this.openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('entries', 'readonly');
        const req = tx.objectStore('entries').get(key);
        req.onsuccess = () => {
          const rec = (req.result as SpritePolishCacheRecord | undefined) ?? null;
          if (rec) this.memory.set(key, rec);
          resolve(rec);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async findByCharacter(characterSignature: string): Promise<SpritePolishCacheRecord[]> {
    const matches = (rec: SpritePolishCacheRecord): boolean => {
      if (rec.characterSignature) return rec.characterSignature === characterSignature;
      try {
        const parsed = JSON.parse(rec.key) as Partial<SpriteRequest> & { v?: number };
        if (!parsed || !parsed.palette || !parsed.style || !parsed.name) return false;
        const legacySig = characterPolishSignature({
          name: parsed.name,
          palette: parsed.palette,
          style: parsed.style,
          makeup: parsed.makeup ?? undefined,
          expression: parsed.expression,
        });
        return legacySig === characterSignature;
      } catch {
        return false;
      }
    };

    const byKey = new Map<string, SpritePolishCacheRecord>();
    for (const rec of this.memory.values()) {
      if (matches(rec)) byKey.set(rec.key, rec);
    }
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('entries', 'readonly');
          const req = tx.objectStore('entries').getAll();
          req.onsuccess = () => {
            const items = (req.result as SpritePolishCacheRecord[]) || [];
            for (const rec of items) {
              if (matches(rec)) {
                this.memory.set(rec.key, rec);
                byKey.set(rec.key, rec);
              }
            }
            resolve();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    return Array.from(byKey.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async put(record: SpritePolishCacheRecord): Promise<void> {
    const saved: SpritePolishCacheRecord = { ...record, updatedAt: Date.now() };
    this.memory.set(saved.key, saved);
    this.evictMemory();
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('entries', 'readwrite');
          const store = tx.objectStore('entries');
          store.put(saved);
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const items = (allReq.result as SpritePolishCacheRecord[]) || [];
            if (items.length > this.maxEntries) {
              items.sort((a, b) => a.updatedAt - b.updatedAt);
              while (items.length > this.maxEntries) {
                const oldest = items.shift()!;
                store.delete(oldest.key);
              }
            }
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    notifySpritePolishChange();
  }

  async delete(key: string): Promise<void> {
    this.memory.delete(key);
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('entries', 'readwrite');
          tx.objectStore('entries').delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    notifySpritePolishChange();
  }
}

// Re-export blobOf usage check helper for external callers inspecting cached data URLs.
export { blobOf };
