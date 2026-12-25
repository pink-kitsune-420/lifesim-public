import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { flightMinutes, fuelFor, voyageOf, whyNoLaunch, type PortDef } from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const SHIP = 'marigold';
const newGame = () => Game.create(content, 'farlight.marigold', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const port = (id: string) => content.customRegistry<PortDef>('ports')!.get(id)!;
const key = (g: Game, id: string) => g.options().find((o) => o.key.startsWith(id))?.key ?? '';

describe('ships', () => {
  it('take longer to go further, and less time when they are fast', () => {
    const g = newGame();
    const there = flightMinutes(g, port('farlight'), port('oriel'));
    expect(there).toBe(flightMinutes(g, port('oriel'), port('farlight')));
    expect(there).toBeGreaterThan(90);
    expect(flightMinutes(g, port('farlight'), port('oriel'), 2)).toBeLessThan(there);
    expect(fuelFor(there)).toBeGreaterThan(fuelFor(10) - 1);
  });

  it('go where they are told by whoever owns them, and nobody else', () => {
    const g = newGame();
    const ship = g.place(SHIP);
    expect(whyNoLaunch(g, g.player.id, ship)).toBeNull();
    expect(whyNoLaunch(g, 'odile', ship)).toContain('yours');
  });

  it('cannot leave without fuel, and say so', () => {
    const g = newGame();
    g.emit('stats.set', { who: g.player.id, values: { money: 0 } });
    const o = g.options().find((q) => q.key.startsWith('spacecraft.course'))!;
    expect(o.enabled).toBe(false);
    expect(o.reason).toBeTruthy();
  });

  it('are still on the way after a save and a load', () => {
    const g = newGame();
    expect(g.perform(key(g, 'spacecraft.course')).ok).toBe(true);
    const back = Game.load(content, g.save()).game;
    expect(voyageOf(back.world, SHIP)).toEqual(voyageOf(g.world, SHIP));
    for (const x of [g, back]) x.advance(60 * 5);
    expect(back.world.places[SHIP]!.district).toBe('landing');
    expect(back.world).toEqual(g.world);
  });
});
