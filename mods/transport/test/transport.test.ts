import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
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
  it('gates e-scooters to connected transport eras and taxis to electric eras', () => {
    const city = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 25,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    city.advance(120);
    const hasMode = (g: Game, mode: string) =>
      g.options(g.player.id, { action: 'core-life.travel' }).some((o) => (o.data as { mode?: string }).mode === mode);
    expect(hasMode(city, 'scooter')).toBe(true);
    expect(hasMode(city, 'taxi')).toBe(true);

    const ironbridge = Game.create(
      loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'ironbridge', DEFAULT_MODS, DEFAULT_MODS)).content,
      'ironbridge.terrace',
      { seed: 25, player: { name: 'Alex', pronouns: 'they', age: 24 } },
    );
    ironbridge.advance(120);
    expect(hasMode(ironbridge, 'scooter')).toBe(false);
    expect(hasMode(ironbridge, 'taxi')).toBe(false);

    const oakridge = Game.create(
      loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'oakridge', DEFAULT_MODS, DEFAULT_MODS)).content,
      'oakridge.ranch',
      { seed: 25, player: { name: 'Alex', pronouns: 'they', age: 24 } },
    );
    oakridge.advance(120);
    expect(hasMode(oakridge, 'scooter')).toBe(false);
    expect(hasMode(oakridge, 'taxi')).toBe(true);
  });
});
