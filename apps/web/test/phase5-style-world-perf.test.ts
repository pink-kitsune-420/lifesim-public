import { describe, expect, it } from 'vitest';
import { CHIBI_PROPORTION_TARGETS, ANIME_PROPORTION_TARGETS } from '../src/lib/rig3d/anime-body-shape';
import { BUILTIN_RENDER_STYLES, resolveRenderStyle } from '../src/lib/rig3d/render-styles';
import { quantizePixelArtData } from '../src/lib/rig2d/pixel-art-pass';
import { spriteKey } from '../src/lib/rig2d/sprite-loop';
import { resolveArtStyle } from '@lifesim/bundled';

function hexLum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

describe('Phase 5 style parity, dithering, backdrops & chibi targets', () => {
  it('targets ~3.5-4 heads super-deformed chibi proportions (F-11)', () => {
    expect(CHIBI_PROPORTION_TARGETS.head).toBeGreaterThanOrEqual(1.5);
    expect(CHIBI_PROPORTION_TARGETS.leg).toBeLessThanOrEqual(0.6);
    expect(CHIBI_PROPORTION_TARGETS.torso).toBeLessThan(ANIME_PROPORTION_TARGETS.torso);
    expect(resolveRenderStyle('chibi').bodyShape.statureMultiplier).toBeLessThanOrEqual(0.7);
  });

  it('keeps 3D and 2.5D style backdrops closely aligned (F-20)', () => {
    for (const rs of BUILTIN_RENDER_STYLES) {
      const diff = Math.abs(hexLum(rs.shading.lighting.backdrop) - hexLum(rs.surface.flatBackdrop));
      expect(diff, `${rs.id} backdrop luminance gap`).toBeLessThanOrEqual(18);
    }
  });

  it('dithers opaque smooth radial ramps in pixel-art and pixel-modern (F-17)', () => {
    const w = 32;
    const h = 32;
    const makeRamp = () => {
      const buf = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const v = 24 + Math.round((x / (w - 1)) * 56);
          buf[i] = v;
          buf[i + 1] = v + 6;
          buf[i + 2] = v + 18;
          buf[i + 3] = 255;
        }
      }
      return buf;
    };
    const retro = makeRamp();
    const undithered = makeRamp();
    quantizePixelArtData(retro, w, h, { preset: 'retro', transparent: false });
    quantizePixelArtData(undithered, w, h, { preset: 'retro', transparent: false, ditherStrength: 0 });
    let diffs = 0;
    for (let i = 0; i < retro.length; i += 4) {
      if (retro[i] !== undithered[i] || retro[i + 1] !== undithered[i + 1] || retro[i + 2] !== undithered[i + 2]) diffs++;
    }
    expect(diffs).toBeGreaterThan(80);
  });

  it('keys sprite cache on resolved renderStyleId so switching styles invalidates LRU (F-16)', () => {
    const base = resolveArtStyle('soft-anime-cel');
    const comic = { ...base, render: { ...base.render, renderStyleId: 'comic-halftone' } };
    const water = { ...base, render: { ...base.render, renderStyleId: 'watercolor' } };
    const req = {
      palette: { skin: '#f0c8b0', hair: '#2a1d18', top: '#4338ca', bottom: '#1e293b' } as never,
      name: 'Test',
      angleSet: 'studio',
      clip: 'idle' as const,
      treatment: 'standard' as const,
    };
    expect(spriteKey({ ...req, style: comic })).not.toBe(spriteKey({ ...req, style: water }));
  });
});
