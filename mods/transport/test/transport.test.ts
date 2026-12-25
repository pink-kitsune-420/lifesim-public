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
  it('sells aircraft only to someone who can fly them', () => {
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 25,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    const flying = vehicleDefs(g).all().filter((v) => v.needsSkill); // prettier-ignore
    expect(flying.map((v) => v.id).sort()).toEqual(['helicopter', 'light-plane']);
    g.setStats(g.player.id, { money: 100000 });
    const buy = () => g.options(g.player.id).filter((o) => /helicopter|light-plane/.test(JSON.stringify(o)));
    const field = Object.values(g.world.places).find((p) => p.kind === 'airfield')!;
    g.emit('move', { who: g.player.id, to: field.id });
    while (!g.isOpen(field)) g.advance(60);
    const refused = buy();
    expect(refused.length).toBeGreaterThan(0);
    expect(JSON.stringify(refused)).toMatch(/lesson|fly/i);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
