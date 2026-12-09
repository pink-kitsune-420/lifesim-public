import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  ART_STYLE_IDS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  activeArtStyle,
  artStyleOf,
  artStylePresets,
  characterPortraitSvg,
  contourLimb,
  eyeGeometry,
  hairBackShapes,
  hairFrontShapes,
  headPath,
  indoorPainting,
  normalizeArtStyleSetting,
  painting,
  resolveArtStyle,
  rigFeatureFlags,
  rigPaletteFromVisualSpec,
  setActiveArtStyle,
  setWorldArtStyle,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 77) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Ari', pronouns: 'they', age: 27 } });

const NUM = /-?\d+(?:\.\d+)?/g;
const numbersOf = (d: string) => (d.match(NUM) ?? []).map(Number);

afterEach(() => setActiveArtStyle(null));

describe('art style presets', () => {
  it('ships five presets plus custom, defaulting to semi-realistic anime', () => {
    expect(artStylePresets().map((p) => p.id)).toEqual([
      'semi-realistic-anime',
      'semi-realistic-illustrated',
      'soft-anime-cel',
      'painterly-cozy',
      'editorial-realism',
    ]);
    expect(ART_STYLE_IDS).toContain('custom');
    expect(activeArtStyle().id).toBe('semi-realistic-anime');
    for (const p of artStylePresets()) {
      expect(p.ai.positive.length).toBeGreaterThan(20);
      expect(p.ai.negative).toMatch(/lowres/);
      expect(p.ai.motion.length).toBeGreaterThan(10);
    }
    // Anime presets draw larger eyes than editorial realism.
    expect(resolveArtStyle('soft-anime-cel').render.eyeScale).toBeGreaterThan(resolveArtStyle('editorial-realism').render.eyeScale);
  });

  it('clamps a hand-edited custom style and falls back on unknown ids', () => {
    const custom = resolveArtStyle({
      id: 'custom',
      custom: { base: 'painterly-cozy', render: { eyeScale: 9, shading: -2, rimColor: 'red', hairStrands: 99 }, ai: { positive: '  ' } },
    });
    expect(custom.id).toBe('custom');
    expect(custom.render.eyeScale).toBe(1.5);
    expect(custom.render.shading).toBe(0);
    expect(custom.render.rimColor).toBe(resolveArtStyle('painterly-cozy').render.rimColor);
    expect(custom.render.hairStrands).toBe(6);
    expect(custom.ai.positive).toBe(resolveArtStyle('painterly-cozy').ai.positive);
    expect(normalizeArtStyleSetting({ id: 'nope' })).toEqual({ id: 'semi-realistic-anime' });
    expect(normalizeArtStyleSetting('soft-anime-cel')).toEqual({ id: 'soft-anime-cel' });
  });

  it('stores a per-life style through a replayable event that overrides the browser preference', () => {
    setActiveArtStyle('painterly-cozy');
    const g = start();
    expect(artStyleOf(g).id).toBe('painterly-cozy');
    setWorldArtStyle(g, { id: 'editorial-realism' });
    expect(artStyleOf(g).id).toBe('editorial-realism');
    const replayed = Game.replay(content, g.log);
    expect(replayed.world.flags.artStyle).toEqual({ id: 'editorial-realism' });
    expect(artStyleOf(Game.load(content, g.save()).game).id).toBe('editorial-realism');
    setWorldArtStyle(g, null);
    expect(artStyleOf(g).id).toBe('painterly-cozy');
  });
});

describe('rig accessory fixes', () => {
  it("never draws earrings for 'none', draws the full beard for 'beard' and tints sunglasses", () => {
    expect(rigFeatureFlags({ earrings: 'none' }).earrings).toBe('none');
    expect(rigFeatureFlags({ earrings: '' }).earrings).toBe('none');
    expect(rigFeatureFlags({ earrings: 'hoops' }).earrings).toBe('hoops');
    expect(rigFeatureFlags({ earrings: 'studs' }).earrings).toBe('studs');
    expect(rigFeatureFlags({ facialHair: 'beard' }).facialHair).toBe('full-beard');
    expect(rigFeatureFlags({ facialHair: 'full-beard' }).facialHair).toBe('full-beard');
    expect(rigFeatureFlags({ facialHair: 'stubble' }).facialHair).toBe('stubble');
    const shades = rigFeatureFlags({ glassesStyle: 'sunglasses' });
    expect(shades.glasses).toBe('sunglasses');
    expect(shades.tintedLenses).toBe(true);
    expect(rigFeatureFlags({ glassesStyle: 'round' }).tintedLenses).toBe(false);
    expect(rigFeatureFlags({ glasses: true }).glasses).toBe('square');
  });

  it('carries saved looks through the palette into the same flags', () => {
    const pal = rigPaletteFromVisualSpec({ earrings: 'none', facialHair: 'beard', glasses: 'sunglasses' });
    expect(rigFeatureFlags(pal)).toEqual({ earrings: 'none', facialHair: 'full-beard', glasses: 'sunglasses', tintedLenses: true });
  });
});

describe('semi-realistic rig sculpting', () => {
  const R = resolveArtStyle('semi-realistic-anime').render;

  it('draws limbs as cubic-Bézier contours with joint caps', () => {
    const d = contourLimb({ x: 100, y: 60 }, { x: 104, y: 100 }, 5.4, 4.4);
    expect(d).toMatch(/^M [\d.]+ [\d.]+ C /);
    expect(d.match(/ A /g)?.length).toBe(2);
    expect(numbersOf(d).every(Number.isFinite)).toBe(true);
  });

  it('sculpts the head with a tapering jaw and soft chin', () => {
    const d = headPath(200, 50, 13.6);
    expect(d).toContain(' C ');
    expect(d).toContain(' Q ');
    // The chin sits on the centre line at cy + 1.06·hr, narrower than the cheekbones.
    expect(d).toContain(`200.0 ${(50 + 13.6 * 1.06).toFixed(1)}`);
  });

  it('covers the skull with every hair style and never stacks plain circles for curls or braids', () => {
    const styles = ['short', 'side-part', 'bob', 'wavy', 'long', 'curly', 'bun', 'braids', 'buzz'];
    for (const style of styles) {
      const front = hairFrontShapes(style, 200, 50, 13.6, 0, '#3d2820', '#6a4a3a', R);
      expect(front.length, style).toBeGreaterThan(0);
      for (const s of [...front, ...hairBackShapes(style, 200, 50, 13.6, 64, 0, '#3d2820', R)]) {
        expect(numbersOf(s.d).every(Number.isFinite), style).toBe(true);
      }
      if (style !== 'curly') {
        // Crown arc reaches above the head path's top (cy - 1.12·hr), so no bald dome shows above the hair.
        const crown = front[0]!.d;
        const [, , rx, ry] = numbersOf(crown);
        expect(ry! + 0.5, style).toBeGreaterThanOrEqual(13.6 * 1.12);
        expect(rx, style).toBeCloseTo(13.6, 1);
      }
    }
    const curly = hairBackShapes('curly', 200, 50, 13.6, 64, 0, '#3d2820', R)[0]!.d;
    expect(curly.match(/ A /g)!.length).toBeGreaterThanOrEqual(12);
    const braids = hairBackShapes('braids', 200, 50, 13.6, 64, 0, '#3d2820', R);
    expect(braids.filter((s) => s.stroke).length).toBeGreaterThanOrEqual(14);
  });

  it('scales layered eyes with the style and keeps the iris inside the eye', () => {
    const small = eyeGeometry(200, 50, 1, resolveArtStyle('editorial-realism').render);
    const big = eyeGeometry(200, 50, 1, resolveArtStyle('soft-anime-cel').render);
    expect(big.irisR).toBeGreaterThan(small.irisR);
    expect(big.lash).toContain(' L ');
    expect(big.irisR).toBeLessThanOrEqual(big.h * 1.01);
  });
});

describe('portraits and painted scenes follow the style', () => {
  it('renders the portrait with style-specific eyes, backdrop and tinted shades', () => {
    const spec = { hairStyle: 'braids', glasses: 'sunglasses', facialHair: 'beard', earrings: 'none' } as const;
    const anime = decodeURIComponent(characterPortraitSvg(spec, 'p1', 'P', resolveArtStyle('soft-anime-cel')));
    const real = decodeURIComponent(characterPortraitSvg(spec, 'p1', 'P', resolveArtStyle('editorial-realism')));
    expect(anime).toContain('data-art-style="soft-anime-cel"');
    expect(real).toContain('data-art-style="editorial-realism"');
    expect(anime).not.toEqual(real);
    expect(anime).toMatch(/-lens\)/);
    expect(anime).not.toMatch(/stroke="#f0c46a"/); // no hoops for earrings: 'none'
    expect(anime.match(/<ellipse[^>]*rotate\(/g)!.length).toBeGreaterThanOrEqual(12); // plaited braids, not stacked circles
  });

  it('paints sunlit outdoor and indoor backdrops in the active style', () => {
    const out = decodeURIComponent(painting('p', 'day', 'clear', 'park', resolveArtStyle('painterly-cozy')));
    expect(out).toContain('data-art-style="painterly-cozy"');
    expect(out).toContain('url(#sun)');
    expect(out).toContain('url(#grain)');
    const room = decodeURIComponent(indoorPainting('living', 'day', 'clear', resolveArtStyle('semi-realistic-anime')));
    expect(room).toContain('data-art-style="semi-realistic-anime"');
  });
});
