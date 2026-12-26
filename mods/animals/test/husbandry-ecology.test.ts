import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  acquireLivestock,
  animalHealthOf,
  BARN_THEMES,
  BUNDLED_MODS,
  collectManureCompost,
  DEFAULT_MODS,
  ensureHusbandrySites,
  forestCanopyDensity,
  inferBarnEra,
  modsForSetting,
  paddocksOf,
  settingScenarios,
  stepHusbandry,
  treatAnimal,
} from '@lifesim/bundled';
import { emptied, yieldOf } from '../../farming/src/beds';

const makeGame = (setting = 'aldermere', seed = 44) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Rowan', pronouns: 'they', age: 27 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.addStats(game.player.id, { money: 500 });
  return { content, game };
};

describe('Slice 4 — barns, livestock husbandry, soil fertility & forest canopy ecology', () => {
  it('themes barns cleanly across all 5 era families', () => {
    for (const [setting, expected] of [
      ['aldermere', 'medieval'],
      ['ironbridge', 'industrial'],
      ['city', 'modern'],
      ['highspire', 'arcane'],
      ['farlight', 'scifi'],
    ] as const) {
      const { game } = makeGame(setting);
      expect(inferBarnEra(game.world)).toBe(expected);
      expect(BARN_THEMES[expected].name.length).toBeGreaterThan(4);
    }
  });

  it('tracks paddocks, manure->compost, vet treatment, adult livestock & replay safety without game.rng', () => {
    const { content, game } = makeGame('aldermere', 19);
    ensureHusbandrySites(game);
    const pd = paddocksOf(game.world)[0]!;
    expect(pd).toBeTruthy();

    const acq = acquireLivestock(game, game.player.id, 'cow', pd.id, 'Clover');
    expect(acq.ok).toBe(true);

    const rngBefore = JSON.stringify(game.rng.state);
    game.world.time = 2 * 1440 + 600;
    stepHusbandry(game);
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);

    const treated = treatAnimal(game, acq.animal!.id, game.player.id);
    expect(treated.ok).toBe(true);
    expect(animalHealthOf(game.world, acq.animal!.id).health).toBe(100);

    const compost = collectManureCompost(game, pd.id, game.player.id);
    expect(compost.ok).toBe(true);
    expect(compost.qty).toBeGreaterThanOrEqual(1);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.husbandry).toEqual(game.world.flags.husbandry);
  });

  it('applies crop-rotation fertility curve on farming beds and exposes forest canopy density', () => {
    const { game } = makeGame('aldermere', 23);
    const firstCrop = game.content.customRegistry<{ id: string }>('crops')?.all()[0]?.id;
    const secondCrop = game.content.customRegistry<{ id: string }>('crops')?.all()[1]?.id;
    if (firstCrop && secondCrop) {
      const mono = emptied({ id: 'test#0', crop: firstCrop, lastCropFamily: firstCrop, fertility: 75, growth: 1, water: 80, weeds: 0, health: 100 });
      expect(mono.fertility).toBeLessThan(75);
      const rotated = emptied({
        id: 'test#1',
        crop: secondCrop,
        lastCropFamily: firstCrop,
        fertility: 75,
        growth: 1,
        water: 80,
        weeds: 0,
        health: 100,
      });
      expect(rotated.fertility).toBeGreaterThan(75);
      expect(yieldOf(game, { ...rotated, crop: firstCrop, growth: 1 }, game.player.id).length).toBeGreaterThan(0);
    }
    const canopy = forestCanopyDensity(game.world);
    expect(canopy).toBeGreaterThanOrEqual(0.4);
    expect(canopy).toBeLessThanOrEqual(1.2);
  });
});
