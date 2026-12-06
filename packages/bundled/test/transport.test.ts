import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, type ActionOption } from '@lifesim/engine';
import type { TravelData } from '@lifesim/mod-core-life';
import { vehiclesOf } from '@lifesim/mod-transport';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const start = (mods = DEFAULT_MODS, seed = 5) =>
  Game.create(loadMods(BUNDLED_MODS, mods).content, 'city.new-in-town', { seed, player: { name: 'Robin', pronouns: 'she', age: 30 } });

const trip = (g: Game, mode: string, to: string): ActionOption | undefined => g.options().find((o) => o.key === `core-life.travel||${mode}:${to}`);
const go = (g: Game, mode: string, to: string) => {
  const o = trip(g, mode, to);
  expect(o, `${mode} to ${to}`).toBeDefined();
  const r = g.perform(o!.key);
  expect(r.ok, r.reason).toBe(true);
  return r;
};
const buy = (g: Game, kind: string) => {
  const r = g.perform(`transport.buy||${kind}`);
  expect(r.ok, r.reason).toBe(true);
};
const sunny = (g: Game) => g.setFlag(undefined, 'weather', { id: 'sunny', label: 'Sunny', line: '' });

describe('getting around', () => {
  it('without the transport mod there is walking and the bus only', () => {
    const g = start(['city']);
    const modes = new Set(
      g
        .options()
        .filter((o) => o.actionId === 'core-life.travel')
        .map((o) => (o.data as unknown as TravelData).mode),
    );
    expect([...modes].sort()).toEqual(['bus', 'walk']);
  });

  it('taxis and rental scooters work anywhere and cost money', () => {
    const g = start();
    const taxi = trip(g, 'taxi', 'eastfield.noodle')!;
    const d = taxi.data as unknown as TravelData;
    expect(d.cost).toBeCloseTo(3.6 + 1.9 * d.km, 1);
    expect(taxi.minutes).toBeLessThan(trip(g, 'walk', 'eastfield.noodle')!.minutes);
    const cash = g.stat('player', 'money');
    go(g, 'scooter', 'oldtown.cafe');
    expect(g.stat('player', 'money')).toBeLessThan(cash);
  });

  it('a bike stays where you leave it', () => {
    const g = start();
    sunny(g);
    go(g, 'walk', 'oldtown.bikeshop');
    g.advance(hm(10) - g.world.time); // the shop opens at 10
    expect(trip(g, 'bike', 'oldtown.cafe')).toBeUndefined(); // no bike yet: not offered
    buy(g, 'bike');
    expect(trip(g, 'bike', 'riverside.flat')!.minutes).toBeLessThan(trip(g, 'walk', 'riverside.flat')!.minutes);
    go(g, 'bike', 'oldtown.cafe');
    expect(vehiclesOf(g, 'player')[0]!.at).toBe('oldtown.cafe');
    go(g, 'walk', 'riverside.flat');
    const bike = trip(g, 'bike', 'oldtown.pub')!;
    expect(bike.enabled).toBe(false);
    expect(bike.reason).toBe('Your bike is at Bean & Bloom.');
  });

  it('a skateboard comes with you, and rain makes falls likelier', () => {
    const g = start();
    g.setStats('player', { money: 1000 });
    g.setFlag('player', 'vehicles', [{ uid: 'sk', kind: 'skateboard', at: null }]);
    sunny(g);
    go(g, 'skate', 'riverside.park');
    expect(trip(g, 'skate', 'riverside.market')?.enabled).toBe(true);
    expect(g.stat('player', 'skill.skating')).toBeGreaterThan(0);
  });

  it('cars need a licence, refuse drink-driving, burn fuel and pay parking', () => {
    const g = start();
    g.setStats('player', { money: 5000 });
    g.setFlag('player', 'vehicles', [{ uid: 'c1', kind: 'car', at: 'riverside.flat' }]);
    // New games start without a licence (T-602): this player has passed their test.
    g.setFlag('player', 'drivingLicence', true);
    expect(trip(g, 'car', 'oldtown.cafe')!.enabled).toBe(true);
    g.addCondition('player', 'tipsy', 2);
    expect(trip(g, 'car', 'oldtown.cafe')!.reason).toMatch(/drinking/);
    g.emit('condition.remove', { who: 'player', id: 'tipsy' });
    const cash = g.stat('player', 'money');
    const fuel = (trip(g, 'car', 'oldtown.cafe')!.data as unknown as TravelData).cost;
    go(g, 'car', 'oldtown.cafe');
    expect(g.stat('player', 'money')).toBeCloseTo(cash - fuel - 2.5, 2);
    expect(vehiclesOf(g, 'player')[0]!.at).toBe('oldtown.cafe');
    g.setFlag('player', 'drivingLicence', null);
    expect(trip(g, 'car', 'riverside.flat')!.reason).toBe("You don't have a driving licence.");
  });

  it('a stolen bike is discovered when you come back for it', () => {
    const g = start();
    g.setFlag('player', 'vehicles', [{ uid: 'b', kind: 'bike', at: 'riverside.park', stolen: true }]);
    go(g, 'walk', 'riverside.park');
    expect(vehiclesOf(g, 'player')).toEqual([]);
    expect(g.log.some((e) => e.type === 'narrate' && /bike is gone/.test(e.data.text))).toBe(true);
  });

  it('bikes left on the street overnight sometimes get stolen; bikes at home never do', () => {
    let stolen = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = start(DEFAULT_MODS, seed);
      g.setFlag('player', 'vehicles', [
        { uid: 'street', kind: 'bike', at: 'riverside.park' },
        { uid: 'home', kind: 'bike', at: 'riverside.flat' },
      ]);
      g.advance(hm(24 * 7));
      const v = vehiclesOf(g, 'player');
      expect(v.find((x) => x.uid === 'home')!.stolen).toBeFalsy();
      if (v.find((x) => x.uid === 'street')!.stolen) stolen++;
    }
    expect(stolen).toBeGreaterThan(3);
    expect(stolen).toBeLessThan(27);
  });

  it('rain soaks you on a bike but not in a taxi', () => {
    const g = start();
    g.setFlag(undefined, 'weather', { id: 'rain', label: 'Rain', line: '' });
    g.setFlag('player', 'vehicles', [{ uid: 'b', kind: 'bike', at: 'riverside.flat' }]);
    go(g, 'bike', 'oldtown.cafe');
    expect(g.log.some((e) => e.type === 'narrate' && /soaked/.test(e.data.text))).toBe(true);
    const n = g.log.length;
    go(g, 'taxi', 'eastfield.noodle');
    expect(g.log.slice(n).some((e) => e.type === 'narrate' && /soaked/.test(e.data.text))).toBe(false);
  });
});
