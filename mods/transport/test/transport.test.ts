import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { LICENCE_FLAG, transport, vehicleDefs, vehiclesOf } from '../src';

describe('mod-transport', () => {
  it('exposes vehicle defs, owned vehicles, licence flag, and deterministic replay', () => {
    expect(transport.id).toBe('transport');
    expect(LICENCE_FLAG).toBe('drivingLicence');
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 25,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    expect(vehicleDefs(g).all().length).toBeGreaterThan(0);
    expect(Array.isArray(vehiclesOf(g, g.player.id))).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
