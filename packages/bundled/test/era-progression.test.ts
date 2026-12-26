import { describe, expect, it } from 'vitest';
import { Game, loadMods, type LoreEntry } from '@lifesim/engine';
import { ageIdOf, BUNDLED_MODS, DEFAULT_MODS, eraProgressionMode, eraProgressOf, modsForSetting, partsFor } from '../src';

const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };

const makeStoneHearth = (mode: 'off' | 'milestone' | 'accelerated') => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'stone-hearth', DEFAULT_MODS, DEFAULT_MODS));
  const game = Game.create(content, 'stone-hearth.camp', {
    seed: 12,
    player,
    options: { 'core-life.era-progression': mode },
  });
  return { content, game };
};

describe('optional live era progression', () => {
  it('stays fixed when set to off (default)', () => {
    const { game } = makeStoneHearth('off');
    expect(eraProgressionMode(game)).toBe('off');
    expect(ageIdOf(game.world)).toBe('primitive');
    game.advance(14 * 1440);
    expect(ageIdOf(game.world)).toBe('primitive');
  });

  it('advances primitive -> ancient via research breakthroughs, unlocks Ancient parts, logs lore, and replays identically', () => {
    const { content, game } = makeStoneHearth('milestone');
    expect(ageIdOf(game.world)).toBe('primitive');
    expect(partsFor(game).some((p) => p.id === 'footing.roman-concrete')).toBe(false);

    for (let i = 0; i < 6 && ageIdOf(game.world) === 'primitive'; i++) {
      game.addStats(game.player.id, { 'need.energy': 20 });
      const res = game.perform('core-life.research-era||');
      expect(res.ok, res.ok ? '' : res.reason).toBe(true);
    }

    expect(ageIdOf(game.world)).toBe('ancient');
    expect(eraProgressOf(game.world, game).unlockedAges).toContain('ancient');
    expect(partsFor(game).some((p) => p.id === 'footing.roman-concrete')).toBe(true);
    expect(partsFor(game).some((p) => p.id === 'floor.hypocaust')).toBe(true);
    const lore = (game.world.flags.lore as unknown as LoreEntry[] | undefined) ?? [];
    expect(lore.some((l) => l.id === 'era-advance:ancient')).toBe(true);

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });

  it('advances automatically every few days in accelerated mode and replays identically', () => {
    const { content, game } = makeStoneHearth('accelerated');
    expect(ageIdOf(game.world)).toBe('primitive');
    game.advance(4 * 1440);
    expect(ageIdOf(game.world)).toBe('ancient');

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });
});
