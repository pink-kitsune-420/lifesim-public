import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { resolveFpv2DHandPalette, resolveFpv2DTheme } from '../src/lib/world/live-fpv-2d';

function boot(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  return Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
}

describe('Illustrated 2D First-Person Station View helpers (live-fpv-2d)', () => {
  it('adapts backdrop and table themes across modern, medieval, and sci-fi packs and day/night without RNG drift', () => {
    const modern = boot('city', 1);
    const modern2 = boot('city', 1);
    const dayTheme = resolveFpv2DTheme(modern.world);
    expect(dayTheme.eraLabel).toBe('Cozy Room');
    expect(modern.rng.next()).toBe(modern2.rng.next());

    const medieval = boot('aldermere', 2);
    const medTheme = resolveFpv2DTheme(medieval.world);
    expect(medTheme.eraLabel).toMatch(/Hearth|Timber/);

    const scifi = boot('farlight', 3);
    const sciTheme = resolveFpv2DTheme(scifi.world);
    expect(sciTheme.eraLabel).toBe('Orbital Deck');
  });

  it('derives foreground hand and sleeve palettes from explicit hex and named visualLook/appearance presets', () => {
    const game = boot('city', 7);
    const base = resolveFpv2DHandPalette(game, game.player.id);
    expect(base.skin).toMatch(/^#[0-9a-fA-F]{6}$/);

    game.setFlag(game.player.id, 'visualLook', { skinTone: 'deep', topColor: '#883322' });
    const styled = resolveFpv2DHandPalette(game, game.player.id);
    expect(styled.skin).toBe('#5e3824');
    expect(styled.sleeve).toBe('#883322');
  });
});
