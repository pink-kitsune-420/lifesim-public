import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { skyOver } from '../src/lib/sky';

const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
  seed: 3,
  player: { name: 'Wren', pronouns: 'she', age: 27 },
  options: { 'world.weather': 'clear' },
});
const at = (day: number, hour: number) => skyOver({ ...game.world, time: day * 1440 + hour * 60 });

describe('the sky over an ordinary town', () => {
  it('has stars and a moon by night, and neither at noon', () => {
    expect(at(1, 12).stars).toBe(0);
    expect(at(1, 12).globes).toBeUndefined();
    expect(at(1, 0).stars).toBeGreaterThan(0.3);
    expect(at(1, 0).globes).toHaveLength(1);
  });
  it('moves the moon across, highest in the middle of the night, and changes its shape from day to day', () => {
    const [early, middle, late] = [at(1, 20), at(1, 23.5), at(2, 3)].map((s) => s.globes?.[0]);
    expect(early!.way).toBeLessThan(middle!.way);
    expect(middle!.way).toBeLessThan(late!.way);
    expect(middle!.up).toBeGreaterThan(early!.up);
    // Before and after midnight is one night with one moon.
    expect(late!.phase).toBe(middle!.phase);
    expect(new Set(Array.from({ length: 28 }, (_, d) => at(d + 1, 23).globes![0]!.phase)).size).toBe(28);
  });
  it('is clouded over as the weather has it', () => expect(at(1, 12).clouds).toBeGreaterThan(0));
});
