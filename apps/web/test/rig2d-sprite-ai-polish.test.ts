import { describe, expect, it, vi } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import type { ImageRequest, ImageSource } from '@lifesim/images';
import {
  SPRITE_POLISH_DENOISE,
  SpritePolishStore,
  buildSpritePolishPrompt,
  characterPolishSignature,
  dilateAlphaMask,
  extractPolishedAlpha,
  onSpritePolishChange,
  pickChromaBackdrop,
  resampleAlphaNearest,
  sliceDirectionGrid,
  spritePolishBaseKey,
} from '../src/lib/rig2d/sprite-ai-polish';
import { spriteLayout, type SpriteRequest } from '../src/lib/rig2d/sprite-loop';
import { createZipBlob } from '../src/lib/rig3d/zip-store';

function makePalette(overrides: Record<string, unknown> = {}) {
  return rigPaletteFromVisualSpec(
    {
      topStyle: 'tee',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
      hairStyle: 'wavy',
      hairColor: 'espresso',
      glasses: 'none',
      earrings: 'none',
      ...overrides,
    },
    { actorId: 'polish-unit', age: 26, dressState: 'clothed' },
  );
}

function makeBaseReq(overrides: Partial<Omit<SpriteRequest, 'treatment'>> = {}): Omit<SpriteRequest, 'treatment'> {
  return {
    name: 'Test Character',
    palette: makePalette(),
    style: resolveArtStyle('soft-anime-cel'),
    angleSet: 'top-down-8',
    clip: 'walk',
    ...overrides,
  };
}

describe('sprite AI polish (pure helpers)', () => {
  it('picks a high-contrast chroma backdrop away from outfit colors', () => {
    const fill = (r: number, g: number, b: number, count = 200) => {
      const buf = new Uint8ClampedArray(count * 4);
      for (let i = 0; i < count; i++) {
        buf[i * 4] = r;
        buf[i * 4 + 1] = g;
        buf[i * 4 + 2] = b;
        buf[i * 4 + 3] = 255;
      }
      return buf;
    };
    // Magenta outfit should NOT pick magenta backdrop.
    expect(pickChromaBackdrop(fill(255, 0, 255)).name).not.toBe('magenta');
    // Bright green outfit should NOT pick green backdrop.
    expect(pickChromaBackdrop(fill(0, 230, 64)).name).not.toBe('green');
    // Bright cyan outfit should NOT pick cyan backdrop.
    expect(pickChromaBackdrop(fill(0, 216, 255)).name).not.toBe('cyan');
    // Empty/transparent samples safely return a valid candidate.
    expect(pickChromaBackdrop(new Uint8ClampedArray(40)).hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('dilates the rig alpha mask within the exact Chebyshev radius', () => {
    const w = 11;
    const h = 11;
    const alpha = new Uint8Array(w * h);
    alpha[5 * w + 5] = 255;
    const mask = dilateAlphaMask(alpha, w, h, 2);
    expect(mask[5 * w + 5]).toBe(1);
    expect(mask[3 * w + 3]).toBe(1);
    expect(mask[7 * w + 7]).toBe(1);
    expect(mask[2 * w + 5]).toBe(0);
    expect(mask[5 * w + 8]).toBe(0);
  });

  it('removes chroma backdrop, keeps creative growth inside dilated margin, strips outside blobs, and defringes edges', () => {
    const w = 24;
    const h = 24;
    const bg: [number, number, number] = [255, 0, 255];
    const rigAlpha = new Uint8Array(w * h);
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = bg[0];
      rgba[i * 4 + 1] = bg[1];
      rgba[i * 4 + 2] = bg[2];
      rgba[i * 4 + 3] = 255;
    }
    // Core rig pixel at (12, 12)
    rigAlpha[12 * w + 12] = 255;
    rgba[(12 * w + 12) * 4] = 80;
    rgba[(12 * w + 12) * 4 + 1] = 100;
    rgba[(12 * w + 12) * 4 + 2] = 150;
    // Creative hair strand expansion at (14, 12) — inside dilatePx=3, dark brown (not bg)
    const growth = 12 * w + 14;
    rgba[growth * 4] = 70;
    rgba[growth * 4 + 1] = 45;
    rgba[growth * 4 + 2] = 35;
    // Stray artifact blob at (2, 2) — outside dilatePx=3
    const stray = 2 * w + 2;
    rgba[stray * 4] = 20;
    rgba[stray * 4 + 1] = 20;
    rgba[stray * 4 + 2] = 20;
    // Slightly magenta-tinted fringe pixel next to core at (12, 11)
    const fringe = 11 * w + 12;
    rgba[fringe * 4] = 175;
    rgba[fringe * 4 + 1] = 60;
    rgba[fringe * 4 + 2] = 165;

    extractPolishedAlpha(rgba, rigAlpha, w, h, bg, { dilatePx: 3, hardTol: 68, softTol: 128 });

    // Background corner removed
    expect(rgba[3]).toBe(0);
    // Core preserved
    expect(rgba[(12 * w + 12) * 4 + 3]).toBe(255);
    // Creative growth inside dilated margin preserved
    expect(rgba[growth * 4 + 3]).toBe(255);
    // Stray blob outside keep-mask eliminated
    expect(rgba[stray * 4 + 3]).toBe(0);
    // Magenta fringe neutralized (red & blue pulled down toward luminance)
    expect(rgba[fringe * 4]!).toBeLessThan(175);
    expect(rgba[fringe * 4 + 2]!).toBeLessThan(165);
  });

  it('punches out enclosed interior chroma pockets and despills dark magenta-blended outlines', () => {
    const w = 15;
    const h = 15;
    const bg: [number, number, number] = [255, 0, 255];
    const rigAlpha = new Uint8Array(w * h);
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = bg[0];
      rgba[i * 4 + 1] = bg[1];
      rgba[i * 4 + 2] = bg[2];
      rgba[i * 4 + 3] = 255;
    }
    // Solid dark-outline ring (simulating arm-torso loop) enclosing an interior 3x3 #ff00ff pocket at (6..8, 6..8)
    for (let y = 5; y <= 9; y++) {
      for (let x = 5; x <= 9; x++) {
        const p = y * w + x;
        rigAlpha[p] = 255;
        const isHole = x >= 6 && x <= 8 && y >= 6 && y <= 8;
        if (!isHole) {
          rgba[p * 4] = 40;
          rgba[p * 4 + 1] = 45;
          rgba[p * 4 + 2] = 60;
        }
      }
    }
    // Simulate a dark outline pixel blended with magenta adjacent to removed background
    const outline = 5 * w + 7;
    rgba[outline * 4] = 120;
    rgba[outline * 4 + 1] = 25;
    rgba[outline * 4 + 2] = 125;

    extractPolishedAlpha(rgba, rigAlpha, w, h, bg, { dilatePx: 3, hardTol: 68, softTol: 128 });

    // Enclosed interior pocket must be fully transparent
    expect(rgba[(7 * w + 7) * 4 + 3]).toBe(0);
    // Ring body pixels stay opaque
    expect(rgba[(9 * w + 7) * 4 + 3]).toBe(255);
    // Dark outline blended with magenta is despilled to near-neutral dark
    expect(rgba[outline * 4]!).toBeLessThanOrEqual(45);
    expect(rgba[outline * 4 + 2]!).toBeLessThanOrEqual(45);
    expect(Math.abs(rgba[outline * 4]! - rgba[outline * 4 + 1]!)).toBeLessThanOrEqual(20);
  });

  it('builds anatomy-neutral prompts including user styleNote and backdrop name', () => {
    const req = makeBaseReq({ palette: makePalette({ speciesModel: 'kemonomimi', tailStyle: 'mammalian' }) });
    const hero = buildSpritePolishPrompt(req, { hex: '#00e640', rgb: [0, 230, 64], name: 'green' }, { kind: 'hero' }, 'painterly brushwork');
    expect(hero.prompt).toContain('2 views side by side');
    expect(hero.prompt).toContain('kemonomimi');
    expect(hero.prompt).toContain('painterly brushwork');
    expect(hero.prompt).toContain('green (#00e640)');
    expect(hero.negative).toContain('nudity');
    expect(hero.negative).toContain('nsfw');

    const row = buildSpritePolishPrompt(
      req,
      { hex: '#ff00ff', rgb: [255, 0, 255], name: 'magenta' },
      { kind: 'direction', direction: 'W' },
      'bold ink',
    );
    expect(row.prompt).toContain('4x2 grid of 8 walk animation frames facing W');
    expect(row.prompt).toContain('bold ink');
    expect(SPRITE_POLISH_DENOISE.subtle).toBeLessThan(SPRITE_POLISH_DENOISE.creative);
    expect(SPRITE_POLISH_DENOISE.creative).toBeLessThan(SPRITE_POLISH_DENOISE.bold);
  });

  it('invalidates polish cache keys on character, outfit, style, strength, styleNote, or provider changes', () => {
    const base = makeBaseReq();
    const k0 = spritePolishBaseKey(base, 'creative', 'soft ink', 'openai:a');
    expect(spritePolishBaseKey(makeBaseReq(), 'creative', 'soft ink', 'openai:a')).toBe(k0);
    expect(spritePolishBaseKey(base, 'bold', 'soft ink', 'openai:a')).not.toBe(k0);
    expect(spritePolishBaseKey(base, 'creative', 'painterly', 'openai:a')).not.toBe(k0);
    expect(spritePolishBaseKey(base, 'creative', 'soft ink', 'comfyui:b')).not.toBe(k0);
    expect(spritePolishBaseKey(makeBaseReq({ palette: makePalette({ topStyle: 'jacket' }) }), 'creative', 'soft ink', 'openai:a')).not.toBe(k0);
    expect(spritePolishBaseKey(makeBaseReq({ style: resolveArtStyle('semi-realistic-anime') }), 'creative', 'soft ink', 'openai:a')).not.toBe(k0);
    expect(spritePolishBaseKey(makeBaseReq({ clip: 'idle' }), 'creative', 'soft ink', 'openai:a')).not.toBe(k0);
  });

  it('stores, evicts LRU, and deletes entries in SpritePolishStore (memory fallback)', async () => {
    const store = new SpritePolishStore(2);
    const makeRec = (key: string, updatedAt: number) => ({
      key,
      updatedAt,
      heroRawUrl: 'data:image/png;base64,AA==',
      heroCleanUrl: 'data:image/png;base64,AA==',
      heroSeed: 1,
      directionRawUrls: {},
      directionCleanUrls: {},
      directionSeeds: {},
    });
    await store.put(makeRec('k1', 1));
    await new Promise((r) => setTimeout(r, 5));
    await store.put(makeRec('k2', 2));
    await new Promise((r) => setTimeout(r, 5));
    // Touch k1 so k2 is oldest
    expect((await store.get('k1'))?.key).toBe('k1');
    await store.put(makeRec('k3', 3));
    expect(await store.get('k2')).toBeNull();
    expect((await store.get('k1'))?.key).toBe('k1');
    expect((await store.get('k3'))?.key).toBe('k3');
    await store.delete('k1');
    expect(await store.get('k1')).toBeNull();
  });

  it('keeps ImageSource contract compatible with two-stage init + characterRef requests and polish-kit ZIP shape', async () => {
    const seen: ImageRequest[] = [];
    const mockSource: ImageSource = {
      id: 'mock:polish',
      draw: vi.fn(async (r: ImageRequest) => {
        seen.push(r);
        return 'data:image/png;base64,AA==';
      }),
    };
    await mockSource.draw(
      { key: 'h', prompt: 'hero', negative: '', seed: 1, width: 512, height: 296, init: { image: 'data:image/png;base64,AA==', denoise: 0.52 } },
      new AbortController().signal,
    );
    await mockSource.draw(
      {
        key: 'd',
        prompt: 'row',
        negative: '',
        seed: 2,
        width: 1024,
        height: 592,
        init: { image: 'data:image/png;base64,AA==', denoise: 0.52 },
        characterRef: { image: 'data:image/png;base64,AA==', weight: 0.65 },
      },
      new AbortController().signal,
    );
    expect(seen).toHaveLength(2);
    expect(seen[0]!.init?.denoise).toBe(0.52);
    expect(seen[0]!.characterRef).toBeUndefined();
    expect(seen[1]!.characterRef?.weight).toBe(0.65);

    const meta = spriteLayout({ ...makeBaseReq(), treatment: 'standard' });
    const zip = createZipBlob([
      { name: 'hero-init.png', data: new Uint8Array([137, 80, 78, 71]) },
      { name: 'rows/S-init.png', data: new Uint8Array([137, 80, 78, 71]) },
      { name: 'rows/S-mask.png', data: new Uint8Array([137, 80, 78, 71]) },
      {
        name: 'polish-kit.json',
        data: JSON.stringify({ version: 1, grid: { cols: 4, rows: 2 }, directions: [{ direction: 'S', init: 'rows/S-init.png' }] }),
      },
      { name: 'sprites.json', data: JSON.stringify(meta) },
    ]);
    const text = Buffer.from(await zip.arrayBuffer()).toString('utf8');
    expect(text).toContain('hero-init.png');
    expect(text).toContain('rows/S-init.png');
    expect(text).toContain('rows/S-mask.png');
    expect(text).toContain('polish-kit.json');
  });

  it('slices direction grids proportionally when the returned image resolution differs from 4*cellWidth x 2*cellHeight', () => {
    const drawCalls: number[][] = [];
    const bg: [number, number, number] = [0, 230, 64];
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag !== 'canvas') throw new Error(`unexpected tag ${tag}`);
        let width = 0;
        let height = 0;
        let buf: Uint8ClampedArray = new Uint8ClampedArray(0);
        return {
          get width() {
            return width;
          },
          set width(v: number) {
            width = v;
            buf = new Uint8ClampedArray(width * height * 4);
          },
          get height() {
            return height;
          },
          set height(v: number) {
            height = v;
            buf = new Uint8ClampedArray(width * height * 4);
          },
          getContext: () => ({
            imageSmoothingEnabled: false,
            imageSmoothingQuality: 'low',
            drawImage: (_img: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => {
              drawCalls.push([sx, sy, sw, sh, dx, dy, dw, dh]);
              // Fill with chroma background except a dark core pixel at (16, 16)
              for (let i = 0; i < width * height; i++) {
                buf[i * 4] = bg[0];
                buf[i * 4 + 1] = bg[1];
                buf[i * 4 + 2] = bg[2];
                buf[i * 4 + 3] = 255;
              }
              const core = (16 * width + 16) * 4;
              buf[core] = 30;
              buf[core + 1] = 40;
              buf[core + 2] = 90;
              buf[core + 3] = 255;
            },
            getImageData: () => ({ data: buf }),
            putImageData: (im: { data: Uint8ClampedArray }) => {
              buf = im.data;
            },
          }),
          _buf: () => buf,
        };
      },
    });
    try {
      const cellW = 32;
      const cellH = 32;
      const mockImg = { width: 64, height: 32 } as unknown as CanvasImageSource;
      const cellAlphas = Array.from({ length: 8 }, () => {
        const a = new Uint8Array(cellW * cellH);
        a[16 * cellW + 16] = 255;
        return a;
      });
      const cells = sliceDirectionGrid(mockImg, cellW, cellH, cellAlphas, bg);
      expect(cells).toHaveLength(8);
      expect(drawCalls).toEqual([
        [0, 0, 16, 16, 0, 0, 32, 32],
        [16, 0, 16, 16, 0, 0, 32, 32],
        [32, 0, 16, 16, 0, 0, 32, 32],
        [48, 0, 16, 16, 0, 0, 32, 32],
        [0, 16, 16, 16, 0, 0, 32, 32],
        [16, 16, 16, 16, 0, 0, 32, 32],
        [32, 16, 16, 16, 0, 0, 32, 32],
        [48, 16, 16, 16, 0, 0, 32, 32],
      ]);
      for (const c of cells as unknown as { _buf: () => Uint8ClampedArray }[]) {
        const data = c._buf();
        expect(data[3]).toBe(0); // corner chroma removed
        expect(data[(16 * cellW + 16) * 4 + 3]).toBe(255); // core preserved
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('clears darkened/AA bent-elbow chroma slivers without eroding plum shirt, skin, or dark outlines', () => {
    const w = 21;
    const h = 21;
    const bg: [number, number, number] = [255, 0, 255];
    const rigAlpha = new Uint8Array(w * h);
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = bg[0];
      rgba[i * 4 + 1] = bg[1];
      rgba[i * 4 + 2] = bg[2];
      rgba[i * 4 + 3] = 255;
    }
    const setPx = (x: number, y: number, r: number, g: number, b: number, aRig = 255) => {
      const p = y * w + x;
      rigAlpha[p] = aRig;
      rgba[p * 4] = r;
      rgba[p * 4 + 1] = g;
      rgba[p * 4 + 2] = b;
      rgba[p * 4 + 3] = 255;
    };
    // Fill solid dark-outline ring around (5..15, 5..15) so slivers are enclosed.
    for (let y = 5; y <= 15; y++) {
      for (let x = 5; x <= 15; x++) {
        setPx(x, y, 30, 26, 36);
      }
    }
    // Exact darkened/AA magenta slivers observed behind the bent elbow in 52ca9f6.
    setPx(8, 8, 194, 35, 181);
    setPx(9, 8, 213, 33, 193);
    setPx(10, 8, 174, 26, 154);
    // Genuine plum shirt colors, skin tones (light/medium/dark), and dark outline inside keep-mask.
    setPx(8, 11, 127, 68, 101);
    setPx(9, 11, 83, 20, 69);
    setPx(10, 11, 238, 196, 168);
    setPx(11, 11, 182, 126, 94);
    setPx(12, 11, 74, 46, 34);
    setPx(13, 11, 30, 26, 36);

    extractPolishedAlpha(rgba, rigAlpha, w, h, bg, { dilatePx: 3, hardTol: 68, softTol: 128 });

    // Every darkened magenta sliver must be completely transparent.
    for (const [x, y] of [
      [8, 8],
      [9, 8],
      [10, 8],
    ] as const) {
      expect(rgba[(y * w + x) * 4 + 3], `sliver at (${x},${y})`).toBe(0);
    }
    // Plum shirt, light/medium/dark skin, and dark outline remain opaque.
    for (const [x, y] of [
      [8, 11],
      [9, 11],
      [10, 11],
      [11, 11],
      [12, 11],
      [13, 11],
    ] as const) {
      expect(rgba[(y * w + x) * 4 + 3], `keep at (${x},${y})`).toBe(255);
    }
  });

  it('clears darkened green and cyan enclosed slivers cleanly', () => {
    for (const [bg, sliver, keep] of [
      [
        [0, 230, 64] as [number, number, number],
        [32, 168, 48] as [number, number, number],
        [62, 108, 72] as [number, number, number],
      ],
      [
        [0, 216, 255] as [number, number, number],
        [24, 152, 182] as [number, number, number],
        [48, 88, 104] as [number, number, number],
      ],
    ]) {
      const w = 13;
      const h = 13;
      const rigAlpha = new Uint8Array(w * h);
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        rgba[i * 4] = bg[0];
        rgba[i * 4 + 1] = bg[1];
        rgba[i * 4 + 2] = bg[2];
        rgba[i * 4 + 3] = 255;
      }
      for (let y = 3; y <= 9; y++) {
        for (let x = 3; x <= 9; x++) {
          const p = y * w + x;
          rigAlpha[p] = 255;
          rgba[p * 4] = keep[0];
          rgba[p * 4 + 1] = keep[1];
          rgba[p * 4 + 2] = keep[2];
        }
      }
      const sp = 6 * w + 6;
      rgba[sp * 4] = sliver[0];
      rgba[sp * 4 + 1] = sliver[1];
      rgba[sp * 4 + 2] = sliver[2];

      extractPolishedAlpha(rgba, rigAlpha, w, h, bg, { dilatePx: 2, hardTol: 68, softTol: 128 });
      expect(rgba[sp * 4 + 3]).toBe(0);
      expect(rgba[(8 * w + 6) * 4 + 3]).toBe(255);
    }
  });

  it('describes named 2D views clearly in prompts and notifies subscribers on store mutations', async () => {
    const req = makeBaseReq({ angleSet: 'studio', clip: 'idle' });
    const pFront = buildSpritePolishPrompt(req, { hex: '#ff00ff', rgb: [255, 0, 255], name: 'magenta' }, { kind: 'direction', direction: 'Front' }, '');
    const pLow = buildSpritePolishPrompt(req, { hex: '#ff00ff', rgb: [255, 0, 255], name: 'magenta' }, { kind: 'direction', direction: 'Low' }, '');
    const p34 = buildSpritePolishPrompt(req, { hex: '#ff00ff', rgb: [255, 0, 255], name: 'magenta' }, { kind: 'direction', direction: '3/4' }, '');
    expect(pFront.prompt).toContain('front view');
    expect(pLow.prompt).toContain('low camera angle');
    expect(p34.prompt).toContain('three-quarter front view');

    const store = new SpritePolishStore(4);
    const sig = characterPolishSignature(req);
    let hits = 0;
    const off = onSpritePolishChange(() => hits++);
    try {
      await store.put({
        key: 'char-a',
        updatedAt: 1,
        heroRawUrl: 'data:image/png;base64,AA==',
        heroCleanUrl: 'data:image/png;base64,AA==',
        heroSeed: 42,
        directionRawUrls: {},
        directionCleanUrls: { Front: ['data:image/png;base64,AA=='] },
        directionSeeds: {},
        characterSignature: sig,
        angleSet: 'studio',
        clip: 'idle',
      });
      expect(hits).toBe(1);
      expect(await store.findByCharacter(sig)).toHaveLength(1);
      expect(await store.findByCharacter('other-sig')).toHaveLength(0);
      await store.delete('char-a');
      expect(hits).toBe(2);
      expect(await store.findByCharacter(sig)).toHaveLength(0);
    } finally {
      off();
    }
  });

  it('decontaminates semi-transparent cyan/magenta halos toward dark interior outlines and zeroes faint dust', () => {
    for (const [bg, halo] of [
      [
        [0, 216, 255] as [number, number, number],
        [75, 139, 151] as [number, number, number],
      ],
      [
        [255, 0, 255] as [number, number, number],
        [225, 209, 217] as [number, number, number],
      ],
    ]) {
      const w = 13;
      const h = 13;
      const rigAlpha = new Uint8Array(w * h);
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        rgba[i * 4] = bg[0];
        rgba[i * 4 + 1] = bg[1];
        rgba[i * 4 + 2] = bg[2];
        rgba[i * 4 + 3] = 255;
      }
      // Solid dark outline interior block (5..9, 5..9)
      for (let y = 5; y <= 9; y++) {
        for (let x = 5; x <= 9; x++) {
          const p = y * w + x;
          rigAlpha[p] = 255;
          rgba[p * 4] = 36;
          rgba[p * 4 + 1] = 30;
          rgba[p * 4 + 2] = 38;
        }
      }
      // Semi-transparent halo pixel on the edge adjacent to removed background
      const hp = 5 * w + 7;
      rgba[hp * 4] = halo[0];
      rgba[hp * 4 + 1] = halo[1];
      rgba[hp * 4 + 2] = halo[2];
      rgba[hp * 4 + 3] = 127;
      // Ultra-faint alpha dust pixel (a = 9)
      const dp = 4 * w + 7;
      rigAlpha[dp] = 255;
      rgba[dp * 4] = 200;
      rgba[dp * 4 + 1] = 200;
      rgba[dp * 4 + 2] = 200;
      rgba[dp * 4 + 3] = 9;

      extractPolishedAlpha(rgba, rigAlpha, w, h, bg, { dilatePx: 3, hardTol: 68, softTol: 128 });
      // Dust zeroed
      expect(rgba[dp * 4 + 3]).toBe(0);
      // Halo RGB pulled cleanly toward dark outline (no pastel/cyan fringe)
      const lum = 0.299 * rgba[hp * 4]! + 0.587 * rgba[hp * 4 + 1]! + 0.114 * rgba[hp * 4 + 2]!;
      expect(lum).toBeLessThan(110);
    }
  });

  it('extracts alpha at native high-res before downscaling in sliceDirectionGrid while keeping blue jeans opaque', () => {
    const srcW = 32;
    const srcH = 32;
    const bg: [number, number, number] = [0, 216, 255];
    const scaled = resampleAlphaNearest(
      (() => {
        const a = new Uint8Array(16 * 16);
        a[8 * 16 + 8] = 255;
        return a;
      })(),
      16,
      16,
      32,
      32,
    );
    expect(scaled[16 * 32 + 16]).toBe(255);
    expect(scaled[0]).toBe(0);

    const drawOrder: string[] = [];
    let lastRaw: Uint8ClampedArray | null = null;
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag !== 'canvas') throw new Error(`unexpected tag ${tag}`);
        let width = 0;
        let height = 0;
        let buf: Uint8ClampedArray = new Uint8ClampedArray(0);
        return {
          get width() {
            return width;
          },
          set width(v: number) {
            width = v;
            buf = new Uint8ClampedArray(width * height * 4);
          },
          get height() {
            return height;
          },
          set height(v: number) {
            height = v;
            buf = new Uint8ClampedArray(width * height * 4);
          },
          getContext: () => ({
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'high',
            drawImage: (_img: unknown, _sx: number, _sy: number, sw: number, sh: number, _dx: number, _dy: number, dw: number, dh: number) => {
              drawOrder.push(`${sw}x${sh}->${dw}x${dh}`);
              if (sw === srcW && sh === srcH && dw === srcW && dh === srcH) {
                // Fill native cell with cyan backdrop, blue jeans block, and a narrow 2px cyan gap inside.
                for (let i = 0; i < dw * dh; i++) {
                  buf[i * 4] = bg[0];
                  buf[i * 4 + 1] = bg[1];
                  buf[i * 4 + 2] = bg[2];
                  buf[i * 4 + 3] = 255;
                }
                for (let y = 10; y <= 22; y++) {
                  for (let x = 10; x <= 22; x++) {
                    const isGap = x >= 15 && x <= 16 && y >= 14 && y <= 18;
                    if (!isGap) {
                      const p = (y * dw + x) * 4;
                      buf[p] = 58;
                      buf[p + 1] = 80;
                      buf[p + 2] = 105;
                    }
                  }
                }
              } else if (lastRaw && dw === 16 && dh === 16) {
                // Simple 2x2 downsample carrying alpha from extracted native buffer
                for (let y = 0; y < dh; y++) {
                  for (let x = 0; x < dw; x++) {
                    const sp = (y * 2 * srcW + x * 2) * 4;
                    const dp = (y * dw + x) * 4;
                    buf[dp] = lastRaw[sp]!;
                    buf[dp + 1] = lastRaw[sp + 1]!;
                    buf[dp + 2] = lastRaw[sp + 2]!;
                    buf[dp + 3] = lastRaw[sp + 3]!;
                  }
                }
              }
            },
            getImageData: () => ({ data: buf }),
            putImageData: (im: { data: Uint8ClampedArray }) => {
              buf = im.data;
              if (width === srcW && height === srcH) lastRaw = new Uint8ClampedArray(buf);
            },
          }),
          _buf: () => buf,
        };
      },
    });
    try {
      const mockImg = { width: srcW * 4, height: srcH * 2 } as unknown as CanvasImageSource;
      const cellAlphas = Array.from({ length: 8 }, () => {
        const a = new Uint8Array(16 * 16);
        for (let y = 5; y <= 11; y++) for (let x = 5; x <= 11; x++) a[y * 16 + x] = 255;
        return a;
      });
      const cells = sliceDirectionGrid(mockImg, 16, 16, cellAlphas, bg);
      expect(cells).toHaveLength(8);
      // Verify native 32x32->32x32 extract happens BEFORE 32x32->16x16 downsample
      expect(drawOrder[0]).toBe('32x32->32x32');
      expect(drawOrder[1]).toBe('32x32->16x16');
      const data = (cells[0] as unknown as { _buf: () => Uint8ClampedArray })._buf();
      // Narrow gap cleared
      expect(data[(8 * 16 + 8) * 4 + 3]).toBe(0);
      // Blue jeans pixel preserved opaque
      expect(data[(6 * 16 + 6) * 4 + 3]).toBe(255);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
