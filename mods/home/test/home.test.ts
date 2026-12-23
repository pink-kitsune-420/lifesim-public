import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { decorOf, furnitureAt, furnitureInPlace, home, homeMealBonus, homeSkillBonus } from '../src';

describe('mod-home', () => {
  it('reports home furniture, decor, meal/skill bonuses, and replays deterministically', () => {
    expect(home.id).toBe('home');
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 21,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    const homeId = g.player.homeId ?? g.player.location;
    expect(Array.isArray(furnitureAt(g, homeId))).toBe(true);
    expect(Array.isArray(furnitureInPlace(g, homeId))).toBe(true);
    expect(decorOf(g, homeId)).toBeGreaterThanOrEqual(0);
    expect(homeMealBonus(g, homeId)).toBeGreaterThanOrEqual(1);
    expect(homeSkillBonus(g, homeId, 'skill.cooking')).toBeGreaterThanOrEqual(1);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
