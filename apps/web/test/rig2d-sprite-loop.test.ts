import { describe, expect, it, vi } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { angleSet } from '../src/lib/presentation/modes';
import {
  MAX_SPRITE_LOOP_CACHE_BYTES,
  SpriteLoopCache,
  spriteFrameSize,
  spriteKey,
  spriteLayout,
  spriteStride,
  spriteUsesPuppet,
  type SpriteRequest,
} from '../src/lib/rig2d/sprite-loop';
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
    { actorId: 'sprite-unit', age: 26, dressState: 'clothed' },
  );
}

function makeRequest(overrides: Partial<SpriteRequest> = {}): SpriteRequest {
  return {
    name: 'Test Actor',
    palette: makePalette(),
    style: resolveArtStyle('soft-anime-cel'),
    angleSet: 'top-down-8',
    clip: 'walk',
    treatment: 'standard',
    ...overrides,
  };
}

describe('sprite loop layout & contract', () => {
  it('maps top-down-8, top-down-4 cardinal subset, and side-scroller directions consistently', () => {
    const top8 = spriteLayout(makeRequest({ angleSet: 'top-down-8' }));
    const top4 = spriteLayout(makeRequest({ angleSet: 'top-down-4' }));
    const side = spriteLayout(makeRequest({ angleSet: 'side-scroller' }));

    expect(top8.directionOrder).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(top4.directionOrder).toEqual(['S', 'W', 'N', 'E']);
    expect(side.directionOrder).toEqual(['W', 'E']);

    const top8ById = new Map(top8.frames.filter((f) => f.index === 0).map((f) => [f.id, f]));
    for (const f of top4.frames.filter((fr) => fr.index === 0)) {
      const ref = top8ById.get(f.id);
      expect(ref).toBeDefined();
      expect(f.yawDeg).toBe(ref!.yawDeg);
      expect(f.pitchDeg).toBe(50);
      expect(f.direction).toBe(ref!.direction);
    }

    expect(side.frames.filter((f) => f.index === 0).map((f) => [f.direction, f.yawDeg, f.pitchDeg])).toEqual([
      ['W', 90, 0],
      ['E', -90, 0],
    ]);

    expect(angleSet('top-down-4')!.views.map((v) => v.yawDeg)).toEqual([0, 90, 180, 270]);
  });

  it('uses reproducible timing, unique walk stride phases, and no duplicated last frame', () => {
    const walk = spriteLayout(makeRequest({ clip: 'walk' }));
    const idle = spriteLayout(makeRequest({ clip: 'idle' }));

    expect(walk.frameCount).toBe(8);
    expect(walk.frameMs).toBe(100);
    expect(walk.durationMs).toBe(800);
    expect(walk.loop).toBe(true);
    expect(walk.strideMetres).toBeGreaterThan(0);

    expect(idle.frameCount).toBe(8);
    expect(idle.frameMs).toBe(500);
    expect(idle.durationMs).toBe(4000);
    expect(idle.strideMetres).toBe(0);

    const firstRow = walk.frames.slice(0, walk.frameCount);
    expect(firstRow.map((f) => f.timeMs)).toEqual([0, 100, 200, 300, 400, 500, 600, 700]);
    expect(new Set(firstRow.map((f) => f.durationMs))).toEqual(new Set([100]));

    const strides = Array.from({ length: 8 }, (_, i) => spriteStride(i / 8));
    const sigs = strides.map(
      (s) => `${s.left.forward.toFixed(4)},${s.left.lift.toFixed(4)},${s.right.forward.toFixed(4)},${s.right.lift.toFixed(4)}`,
    );
    expect(new Set(sigs).size).toBe(8);
    expect(sigs[0]).not.toBe(sigs[7]);
    // Wraps cleanly across full cycle.
    expect(spriteStride(1).left.forward).toBeCloseTo(spriteStride(0).left.forward, 4);
    expect(spriteStride(1).left.lift).toBeCloseTo(spriteStride(0).left.lift, 4);
  });

  it('keeps consistent ground anchors, sheet bounds, and pixelsPerMetre across treatments', () => {
    expect(spriteFrameSize('standard')).toEqual([128, 148]);
    expect(spriteFrameSize('modern')).toEqual([80, 92]);
    expect(spriteFrameSize('retro')).toEqual([56, 64]);

    for (const angleSet of ['top-down-8', 'top-down-4', 'side-scroller'] as const) {
      const ratios: number[] = [];
      for (const treatment of ['standard', 'modern', 'retro'] as const) {
        const m = spriteLayout(makeRequest({ angleSet, treatment }));
        expect(m.sheetWidth).toBe(m.frameWidth * m.frameCount);
        expect(m.sheetHeight).toBe(m.frameHeight * m.directionOrder.length);
        expect(m.pixelsPerMetre).toBeCloseTo(m.frameHeight / 2.4, 5);
        expect(m.anchor.x).toBe(Math.round(m.frameWidth / 2));
        expect(m.coordinates).toContain('Anchor is ground under root');
        for (const f of m.frames) {
          expect(f.x).toBeGreaterThanOrEqual(0);
          expect(f.y).toBeGreaterThanOrEqual(0);
          expect(f.x + f.width).toBeLessThanOrEqual(m.sheetWidth);
          expect(f.y + f.height).toBeLessThanOrEqual(m.sheetHeight);
          expect(f.anchor).toEqual(m.anchor);
        }
        ratios.push(m.anchor.y / m.frameHeight);
      }
      const expectedRatio = angleSet === 'side-scroller' ? 0.94 : 0.73;
      for (const r of ratios) expect(Math.abs(r - expectedRatio)).toBeLessThan(0.02);
    }
  });

  it('picks puppet only when the whole character and angle set are supported, otherwise falls back to flat-from-3d', () => {
    const plain = makePalette();
    expect(spriteLayout(makeRequest({ palette: plain, angleSet: 'side-scroller' })).renderer).toBe('puppet');
    expect(spriteLayout(makeRequest({ palette: plain, angleSet: 'top-down-8' })).renderer).toBe('flat-from-3d');
    expect(spriteLayout(makeRequest({ palette: plain, angleSet: 'top-down-4' })).renderer).toBe('flat-from-3d');

    const fallbacks: Record<string, unknown>[] = [
      { glasses: 'round' },
      { earrings: 'hoops' },
      { speciesModel: 'kemonomimi' },
      { speciesModel: 'kemonomimi', tailStyle: 'mammalian' },
      { mobilityAid: 'white-cane', aidSide: 'right' },
      { mobilityAid: 'walking-stick', aidSide: 'left' },
      { mobilityAid: 'wheelchair' },
      { wingPairs: 1 },
      { leftForearm: 'cast' },
      { leftArmSlot: 'bionic' },
    ];
    for (const overrides of fallbacks) {
      const p = makePalette(overrides);
      const layout = spriteLayout(makeRequest({ palette: p, angleSet: 'side-scroller' }));
      expect(layout.renderer, JSON.stringify(overrides)).toBe('flat-from-3d');
      expect(spriteUsesPuppet(p, [{ pitchDeg: 0 }])).toBe(false);
    }

    // Mobility aids other than wheelchair still walk with strideMetres > 0.
    const cane = makePalette({ mobilityAid: 'white-cane', aidSide: 'right' });
    expect(spriteLayout(makeRequest({ palette: cane, angleSet: 'side-scroller', clip: 'walk' })).strideMetres).toBeGreaterThan(0);
    const chair = makePalette({ mobilityAid: 'wheelchair' });
    expect(spriteLayout(makeRequest({ palette: chair, angleSet: 'side-scroller', clip: 'walk' })).strideMetres).toBe(0);

    // Extra overlays/uncensored fall back too.
    expect(spriteUsesPuppet({ ...plain, dressState: 'basewear' }, [{ pitchDeg: 0 }])).toBe(false);
    expect(spriteUsesPuppet({ ...plain, headphones: true }, [{ pitchDeg: 0 }])).toBe(false);
    expect(
      spriteUsesPuppet(
        {
          ...plain,
          wornBag: {
            version: 1,
            family: 'shoulder-bag',
            id: 'bag-1',
            item: 'tote',
            hand: 'right',
            color: '#222222',
            trim: '#444444',
            seconds: 0,
            strap: 0.5,
            width: 0.3,
            height: 0.3,
            cut: 'tote',
          },
        },
        [{ pitchDeg: 0 }],
      ),
    ).toBe(false);
    expect(
      spriteUsesPuppet(
        {
          ...plain,
          wornHeadwear: {
            version: 1,
            family: 'headwear',
            id: 'hat-1',
            item: 'cap',
            color: '#222222',
            trim: '#444444',
            seconds: 0,
            grip: 0,
            lift: 0,
            crown: 0.1,
            fold: 0,
          },
        },
        [{ pitchDeg: 0 }],
      ),
    ).toBe(false);
    expect(spriteUsesPuppet({ ...plain, skinMarks: [{ id: 'scar-1' }] as never }, [{ pitchDeg: 0 }])).toBe(false);
    expect(spriteUsesPuppet({ ...plain, customAnatomy: { geneticHornStyle: 'curved' } }, [{ pitchDeg: 0 }])).toBe(false);
  });

  it('invalidates cache keys when character traits, outfit, style, or expression change', () => {
    const base = makeRequest();
    const baseKey = spriteKey(base);
    expect(spriteKey(makeRequest())).toBe(baseKey);
    expect(spriteKey(makeRequest({ palette: makePalette({ topStyle: 'jacket' }) }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ palette: makePalette({ hairStyle: 'bob' }) }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ palette: makePalette({ skin: 'espresso' }) }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ palette: makePalette({ heightPct: '118' }) }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ style: resolveArtStyle('semi-realistic-anime') }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ expression: 'happy' }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ clip: 'idle' }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ treatment: 'modern' }))).not.toBe(baseKey);
    expect(spriteKey(makeRequest({ angleSet: 'top-down-4' }))).not.toBe(baseKey);
  });

  it('bounds cached sprite memory and calls onEvict on eviction and clear', () => {
    const evicted: string[] = [];
    const cache = new SpriteLoopCache<{ id: string }>(100, (_v, k) => evicted.push(k));
    expect(MAX_SPRITE_LOOP_CACHE_BYTES).toBe(16_000_000);
    expect(cache.set('a', { id: 'a' }, 45)).toBe(true);
    expect(cache.set('b', { id: 'b' }, 45)).toBe(true);
    expect(cache.totalBytes).toBe(90);
    // Touch 'a' so 'b' becomes oldest.
    expect(cache.get('a')).toEqual({ id: 'a' });
    expect(cache.set('c', { id: 'c' }, 45)).toBe(true);
    expect(cache.has('b')).toBe(false);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('c')).toBe(true);
    expect(evicted).toEqual(['b']);
    expect(cache.totalBytes).toBe(90);

    // Oversized item is rejected without corrupting state.
    expect(cache.set('huge', { id: 'huge' }, 200)).toBe(false);
    expect(cache.size).toBe(2);

    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.totalBytes).toBe(0);
    expect(evicted).toEqual(['b', 'a', 'c']);
  });

  it('produces valid manifest metadata compatible with uncompressed sprite ZIP export', async () => {
    const meta = spriteLayout(makeRequest({ angleSet: 'top-down-8', clip: 'walk', treatment: 'standard' }));
    const onCheck = vi.fn(() => JSON.stringify(meta, null, 2));
    const jsonText = onCheck();
    const zip = createZipBlob([
      { name: meta.image, data: new Uint8Array([137, 80, 78, 71]) },
      { name: 'sprites.json', data: jsonText },
    ]);
    const buf = Buffer.from(await zip.arrayBuffer());
    const text = buf.toString('utf8');
    expect(text).toContain('sprites.png');
    expect(text).toContain('sprites.json');
    const start = text.indexOf('{', text.indexOf('sprites.json'));
    const parsed = JSON.parse(text.slice(start, text.lastIndexOf('}', text.indexOf('PK\u0001\u0002', start)) + 1));
    expect(parsed.version).toBe(1);
    expect(parsed.image).toBe('sprites.png');
    expect(parsed.directionOrder).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(parsed.frames).toHaveLength(64);
    expect(parsed.anchor).toEqual(meta.anchor);
    expect(parsed.frameMs).toBe(100);
  });

  it('supports studio 5-angle and cutscene 6-view 2D viewsets with puppet selection and fallback', () => {
    const plain = makePalette();
    const studio = spriteLayout(makeRequest({ palette: plain, angleSet: 'studio', clip: 'idle' }));
    expect(studio.directionOrder).toEqual(['Front', '3/4', 'Side', '3/4 Back', 'Back']);
    expect(studio.renderer).toBe('puppet');
    expect(studio.frames).toHaveLength(40);
    expect(studio.anchor.y / studio.frameHeight).toBeCloseTo(0.9, 1);

    const cutscene = spriteLayout(makeRequest({ palette: plain, angleSet: 'cutscene', clip: 'idle' }));
    expect(cutscene.directionOrder).toEqual(['Front', '3/4', 'Side', 'Back', 'Low', 'High']);
    expect(cutscene.renderer).toBe('puppet');
    expect(cutscene.frames).toHaveLength(48);
    expect(new Set(cutscene.directionOrder).size).toBe(6);

    // Features outside puppet coverage fall back to flat-from-3d cleanly.
    const kemono = makePalette({ speciesModel: 'kemonomimi', tailStyle: 'mammalian' });
    expect(spriteLayout(makeRequest({ palette: kemono, angleSet: 'studio', clip: 'idle' })).renderer).toBe('flat-from-3d');
    const glasses = makePalette({ glasses: 'round' });
    expect(spriteLayout(makeRequest({ palette: glasses, angleSet: 'cutscene', clip: 'walk' })).renderer).toBe('flat-from-3d');
  });
});
