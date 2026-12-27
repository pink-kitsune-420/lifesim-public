import { describe, expect, it } from 'vitest';
import { BUILTIN_WARDROBES, BUNDLED_MODS, characterRigPaletteOf, eraStarterVisualLook, wardrobeOf } from '../src/index';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';

function makePackGame(settingId: string) {
  const clashes = new Set(BUNDLED_MODS.find((m) => m.id === settingId)?.conflicts ?? []);
  const wanted = BUNDLED_MODS.filter(
    (m) => m.id === settingId || (!m.tags?.includes('setting') && !clashes.has(m.id) && m.id !== 'ai' && m.id !== 'ai-dialogue'),
  ).map((m) => m.id);
  const { content } = loadMods(BUNDLED_MODS, wanted);
  const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === settingId) ?? content.scenarios.all()[0]!;
  return Game.create(content, scenario.id, {
    seed: 42,
    player: {
      name: 'Alex',
      pronouns: 'they',
      age: ADULT_AGE,
      bio: '',
      appearance: {} as never,
      visualLook: eraStarterVisualLook(settingId, 'they', 1),
    },
  });
}

describe('Wave 5 Slice 5B: era-authentic starter wardrobes across all 13 packs', () => {
  it('registers all 8 era WardrobeDefs', () => {
    expect(BUILTIN_WARDROBES.length).toBeGreaterThanOrEqual(8);
    const ids = new Set(BUILTIN_WARDROBES.map((w) => w.id));
    for (const id of ['medieval', 'primitive', 'industrial', 'steampunk', 'arcane', 'solarpunk', 'scifi', 'ruined']) {
      expect(ids.has(id), `wardrobe ${id}`).toBe(true);
    }
  });

  it('dresses player and residents in authentic era garb with zero modern sneakers in historical/primitive packs', () => {
    for (const setting of [
      'stone-hearth',
      'aldermere',
      'glimmerfell',
      'ironbridge',
      'brassworks',
      'highspire',
      'sunreach',
      'farlight',
      'wrenfield',
    ]) {
      const game = makePackGame(setting);
      const w = wardrobeOf(game);
      expect(w, `${setting} has wardrobeDef`).toBeDefined();
      const strictHistoric = ['stone-hearth', 'aldermere', 'glimmerfell', 'ironbridge', 'brassworks', 'highspire'].includes(setting);
      for (const ch of Object.values(game.world.characters)) {
        const pal = characterRigPaletteOf(game, ch.id);
        expect(pal.garb, `${setting}:${ch.id} garb`).toBeDefined();
        if (strictHistoric) {
          expect(pal.shoeStyle, `${setting}:${ch.id} no sneakers`).not.toBe('sneakers');
        }
      }
    }
  });

  it('honors crossEraSandbox opt-in when player picks a custom outfit', () => {
    const game = makePackGame('aldermere');
    const me = game.char(game.player.id);
    // Without crossEraSandbox, medieval wardrobe overrides modern tee/sneakers
    me.flags.visualLook = { topStyle: 'tee', shoeStyle: 'sneakers', customOutfit: true };
    expect(characterRigPaletteOf(game, me.id).garb).toBeDefined();

    // With crossEraSandbox enabled, custom player outfit opts out of automatic era override
    game.world.flags.crossEraSandbox = true;
    expect(characterRigPaletteOf(game, me.id).garb).toBeUndefined();
  });
});
