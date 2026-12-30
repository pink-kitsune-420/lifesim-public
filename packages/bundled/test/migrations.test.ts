import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, type SaveFile } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const content = () => loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

/**
 * A save as core-life 0.1.0 wrote it. 0.1 (commit 4fcc6f1) stored the same world shape as 0.2; only the recorded
 * versions differ, so the fixture is a city game with core-life's version set back to 0.1.0.
 */
function coreLife01Save(): SaveFile {
  const g = Game.create(content(), 'city.new-in-town', { seed: 4, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.perform('core-life.travel||walk:oldtown.cafe');
  g.perform('core-life.buy||coffee');
  const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
  for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'core-life')!.version = '0.1.0';
  return save;
}

describe('core-life 0.1 saves', () => {
  it('load in 0.2 with no warnings, keep playing, and replay', () => {
    const save = coreLife01Save();
    const { game, warnings, migrated } = Game.load(content(), save);
    expect(warnings).toEqual([]);
    expect(migrated).toEqual([
      'Core Life 0.1.0 → 0.2.0: travel became a registry of ways to get around (walk, bus, and whatever other mods add)',
      'Core Life 0.2.0 → 0.3.0: residents have needs, money and mood now; in older saves they start rested, fed and with no savings until the setting gives them some',
      'Core Life 0.3.0 → 0.3.1: merged species: Anthro Draconic characters are Dragonkin now and keep their green scales',
      'Core Life 0.3.1 → 0.3.2: the town is laid out half as large again, with room for real roads; what was outdoors moves with it',
      'Core Life 0.3.2 → 0.3.3: optional 2D chibi designs are saved per character. Existing characters keep their look',
      'Core Life 0.3.3 → 0.3.4: optional regular 2D designs leave existing appearances alone',
      'Core Life 0.3.4 → 0.3.5: optional world scale traditions leave existing worlds and saves unchanged',
    ]);
    // The save now records the current core-life version.
    expect(game.world.mods.find((m) => m.id === 'core-life')!.version).toBe(game.content.mods.find((m) => m.id === 'core-life')!.version);
    expect(game.player.location).toBe('oldtown.cafe');
    expect(game.perform('core-life.travel||walk:riverside.park').ok).toBe(true);
    game.advance(MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
    expect(Game.replay(game.content, game.log).world).toEqual(game.world);
  });
});
