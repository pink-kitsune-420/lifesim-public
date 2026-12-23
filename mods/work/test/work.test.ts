import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { getJob, hireChance, jobsRegistry, shiftText } from '../src';

const makeGame = () =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 16,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });

describe('mod-work', () => {
  it('exposes jobs registry, hire chance, shift descriptions, and deterministic replay', () => {
    const g = makeGame();
    const jobs = jobsRegistry(g).all();
    expect(jobs.length).toBeGreaterThan(0);
    const first = jobs[0]!;
    expect(shiftText(first).length).toBeGreaterThan(0);
    const chance = hireChance(g, g.player.id, first.id);
    expect(chance).toBeGreaterThanOrEqual(0);
    expect(chance).toBeLessThanOrEqual(1);
    const current = getJob(g, g.player.id);
    expect(current === null || typeof current.id === 'string').toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
