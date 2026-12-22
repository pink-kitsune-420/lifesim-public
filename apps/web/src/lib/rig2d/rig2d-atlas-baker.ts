// Hybrid 2D Puppet Texture Atlas Baker.
// Generates lightweight (<2 MB total LRU cache) art-style-shaded procedural texture
// swatches (skin grain, fabric weave, hair sheen, optional 3D snapshot capture) so
// the 2D skeletal puppet shares the exact palette and art-style surface feel of 3D.

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import { mixHexColors, rgbaOf } from './anime-style-helpers';

export interface Rig2DAtlasPack {
  key: string;
  artStyleId: string;
  skinPattern: CanvasPattern | null;
  topPattern: CanvasPattern | null;
  bottomPattern: CanvasPattern | null;
  hairPattern: CanvasPattern | null;
  /** Optional captured 3D head/portrait patch (128x128) when baked from a live WebGL canvas. */
  bakedHeadCanvas: HTMLCanvasElement | null;
  estimatedBytes: number;
  dispose: () => void;
}

const MAX_CACHED_ATLASES = 4;
const ATLAS_CACHE = new Map<string, Rig2DAtlasPack>();

function hashKey(palette: RigPalette, style: ArtStylePreset): string {
  return [
    style.id,
    JSON.stringify(style.render),
    palette.skin,
    palette.skinShade,
    palette.hair,
    palette.hairHighlight ?? '',
    palette.hairStyle ?? 'short',
    palette.top,
    palette.topAccent,
    palette.topStyle ?? 'tee',
    palette.bottom,
    palette.bottomStyle ?? 'jeans',
    palette.dressState ?? 'clothed',
  ].join('|');
}

function makeOffscreen(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function paintSkinTile(c: HTMLCanvasElement, palette: RigPalette, style: ArtStylePreset): void {
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const s = c.width;
  const base = gradeHex(palette.skin, style.render);
  const shade = gradeHex(palette.skinShade, style.render);
  const warmSub = mixHexColors(base, '#e89684', 0.24);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);

  // Subtle living-skin subsurface mottling & tactile micro-grain across all illustrated styles
  for (let i = 0; i < 24; i++) {
    const x = ((i * 53 + 17) % 97) * (s / 97);
    const y = ((i * 37 + 11) % 89) * (s / 89);
    const rx = 5 + (i % 4) * 2.5;
    const ry = 3.5 + ((i * 3) % 4) * 1.8;
    ctx.fillStyle = i % 2 === 0 ? rgbaOf(warmSub, 0.036) : rgbaOf(shade, 0.028);
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (i * 0.6) % Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let y = 0; y < s; y += 3) {
    for (let x = (y % 6 === 0 ? 0 : 1); x < s; x += 3) {
      ctx.fillStyle = (x * 7 + y * 13) & 4 ? rgbaOf(shade, 0.02) : rgbaOf('#fff5ee', 0.022);
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  if (style.id === 'painterly-cozy') {
    // Soft gouache brushwork grain
    for (let i = 0; i < 42; i++) {
      const x = (i * 29) % s;
      const y = (i * 19) % s;
      ctx.fillStyle = i % 2 === 0 ? rgbaOf(shade, 0.07) : 'rgba(255,246,235,0.07)';
      ctx.fillRect(x, y, 10, 3);
    }
  } else if (style.id === 'editorial-realism') {
    // Subtle micro-pore tonal stipple
    for (let y = 0; y < s; y += 4) {
      for (let x = 0; x < s; x += 4) {
        ctx.fillStyle = (x * 7 + y * 13) & 4 ? rgbaOf(shade, 0.045) : 'rgba(255,255,255,0.045)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else if (style.id === 'semi-realistic-illustrated') {
    // Subtle graphic paper tooth
    ctx.strokeStyle = rgbaOf(shade, 0.05);
    ctx.lineWidth = 0.7;
    for (let i = -s; i < s * 2; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - s * 0.4, s);
      ctx.stroke();
    }
  }
}

function paintFabricTile(c: HTMLCanvasElement, baseHex: string, accentHex: string, style: ArtStylePreset): void {
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const s = c.width;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);

  if (style.render.cel) {
    // Clean cel fabric without noisy weave
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, s * 0.65, s, s * 0.35);
    ctx.globalAlpha = 1;
    return;
  }

  // Subtle twill / woven crosshatch
  ctx.globalAlpha = style.id === 'painterly-cozy' ? 0.12 : 0.08;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 1;
  for (let i = 0; i < s; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, s);
    ctx.moveTo(0, i);
    ctx.lineTo(s, i);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintHairTile(c: HTMLCanvasElement, palette: RigPalette, style: ArtStylePreset): void {
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const s = c.width;
  ctx.fillStyle = palette.hair;
  ctx.fillRect(0, 0, s, s);

  ctx.globalAlpha = style.render.cel ? 0.16 : 0.12;
  ctx.strokeStyle = palette.hairHighlight ?? '#ffffff';
  ctx.lineWidth = style.render.cel ? 2.2 : 1.1;
  for (let x = 3; x < s; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + 2, s * 0.5, x, s);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * Retrieve or bake a compact 2D texture atlas pack for a character palette + art style.
 * Enforces an LRU cap of 4 packs (<2 MB total memory) and gracefully falls back to
 * solid fills in headless environments without DOM canvas support.
 */
export function getOrBakeRig2DAtlas(
  targetCtx: CanvasRenderingContext2D | null,
  palette: RigPalette,
  style: ArtStylePreset,
  sourceWebglCanvas?: HTMLCanvasElement | null,
): Rig2DAtlasPack {
  const key = hashKey(palette, style);
  const existing = ATLAS_CACHE.get(key);
  if (existing) {
    // Refresh LRU order
    ATLAS_CACHE.delete(key);
    ATLAS_CACHE.set(key, existing);
    return existing;
  }

  const tileSize = 64;
  const skinTile = makeOffscreen(tileSize);
  const topTile = makeOffscreen(tileSize);
  const bottomTile = makeOffscreen(tileSize);
  const hairTile = makeOffscreen(tileSize);

  if (skinTile) paintSkinTile(skinTile, palette, style);
  if (topTile) paintFabricTile(topTile, palette.top, palette.topAccent, style);
  if (bottomTile) paintFabricTile(bottomTile, palette.bottom, palette.bottomShade ?? palette.topAccent, style);
  if (hairTile) paintHairTile(hairTile, palette, style);

  let bakedHeadCanvas: HTMLCanvasElement | null = null;
  if (sourceWebglCanvas && sourceWebglCanvas.width > 0 && sourceWebglCanvas.height > 0) {
    const headCanvas = makeOffscreen(128);
    const hctx = headCanvas?.getContext('2d');
    if (headCanvas && hctx) {
      try {
        const sw = sourceWebglCanvas.width;
        const sh = sourceWebglCanvas.height;
        const cropSize = Math.min(sw, sh) * 0.45;
        hctx.drawImage(sourceWebglCanvas, (sw - cropSize) * 0.5, sh * 0.08, cropSize, cropSize, 0, 0, 128, 128);
        bakedHeadCanvas = headCanvas;
      } catch {
        bakedHeadCanvas = null;
      }
    }
  }

  const createPat = (c: HTMLCanvasElement | null): CanvasPattern | null => {
    if (!targetCtx || !c || typeof targetCtx.createPattern !== 'function') return null;
    try {
      return targetCtx.createPattern(c, 'repeat');
    } catch {
      return null;
    }
  };

  // 4 tiles of 64x64 RGBA (~64 KB) + optional 128x128 head patch (~64 KB) <= 130 KB per look.
  const estimatedBytes = tileSize * tileSize * 4 * 4 + (bakedHeadCanvas ? 128 * 128 * 4 : 0);

  const pack: Rig2DAtlasPack = {
    key,
    artStyleId: style.id,
    skinPattern: createPat(skinTile),
    topPattern: createPat(topTile),
    bottomPattern: createPat(bottomTile),
    hairPattern: createPat(hairTile),
    bakedHeadCanvas,
    estimatedBytes,
    dispose: () => {
      if (skinTile) skinTile.width = 0;
      if (topTile) topTile.width = 0;
      if (bottomTile) bottomTile.width = 0;
      if (hairTile) hairTile.width = 0;
      if (bakedHeadCanvas) bakedHeadCanvas.width = 0;
    },
  };

  ATLAS_CACHE.set(key, pack);
  while (ATLAS_CACHE.size > MAX_CACHED_ATLASES) {
    const oldestKey = ATLAS_CACHE.keys().next().value;
    if (!oldestKey) break;
    const oldest = ATLAS_CACHE.get(oldestKey);
    oldest?.dispose();
    ATLAS_CACHE.delete(oldestKey);
  }

  return pack;
}

export function clearRig2DAtlasCache(): void {
  for (const pack of ATLAS_CACHE.values()) {
    pack.dispose();
  }
  ATLAS_CACHE.clear();
}

export function rig2DAtlasCacheStats(): { entries: number; estimatedBytes: number } {
  let estimatedBytes = 0;
  for (const pack of ATLAS_CACHE.values()) {
    estimatedBytes += pack.estimatedBytes;
  }
  return { entries: ATLAS_CACHE.size, estimatedBytes };
}
