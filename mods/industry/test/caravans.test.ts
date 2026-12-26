import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  activeCaravansOf,
  BUNDLED_MODS,
  CARAVAN_THEMES,
  DEFAULT_MODS,
  ensureIndustryWorld,
  escortCaravan,
  modsForSetting,
  settingScenarios,
  stepCaravans,
  tradeWithCaravan,
} from '@lifesim/bundled';

const makeGame = (setting = 'city', seed = 55) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Devon', pronouns: 'he', age: 30 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.addStats(game.player.id, { money: 400 });
  ensureIndustryWorld(game);
  return { content, game };
};

describe('Slice 4 — inter-district trade caravans & escort contracts', () => {
  it('defines distinct caravan labels across all 5 era families', () => {
    expect(Object.keys(CARAVAN_THEMES).sort()).toEqual(['arcane', 'industrial', 'medieval', 'modern', 'scifi']);
  });

  it('dispatches, progresses, trades, escorts, and replays cleanly without mutating game.rng', () => {
    const { content, game } = makeGame('city', 17);
    const rngBefore = JSON.stringify(game.rng.state);
    stepCaravans(game);
    const list = activeCaravansOf(game.world);
    expect(list.length).toBeGreaterThanOrEqual(1);
    const cv = list[0]!;

    expect(tradeWithCaravan(game, cv.id, game.player.id).ok).toBe(true);
    const before = game.stat(game.player.id, 'money');
    const esc = escortCaravan(game, cv.id, game.player.id);
    expect(esc.ok).toBe(true);
    expect(game.stat(game.player.id, 'money')).toBeGreaterThan(before);

    game.world.time += 200;
    stepCaravans(game);
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.caravans).toEqual(game.world.flags.caravans);
  });
});
