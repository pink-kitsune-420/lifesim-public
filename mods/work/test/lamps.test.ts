import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { lampLit, lampsByHand, lampsIn, setWorldPosition, spotId } from '@lifesim/mod-core-life';
import { getJob, lampToken } from '../src/index';

const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const WARD = 'market-ward';
const JOB = 'aldermere.lamplighter';
const life = (hired = false) => {
  const g = Game.create(content, 'aldermere.cottage', { seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  if (hired) hire(g);
  return g;
};
const hire = (g: Game, who = g.player.id) => g.setFlag(who, 'job', { id: JOB, since: g.world.time, performance: 60, missed: 0, owed: 0, done: [] });
const until = (g: Game, hour: number) => {
  const day = g.world.time - (g.world.time % 1440);
  const goal = day + hour * 60 > g.world.time ? day + hour * 60 : day + 1440 + hour * 60;
  while (g.world.time < goal) {
    g.setStats(g.player.id, { 'need.energy': 90, 'need.food': 90 });
    g.advance(Math.min(15, goal - g.world.time));
  }
};
const under = (g: Game, n: number, of = 4) =>
  setWorldPosition(g, { place: g.player.location, room: null, x: n * 10, z: 5, yaw: 0, beside: [lampToken(WARD, n * 10, 5, of)] });
const lamp = (g: Game) => g.options(g.player.id, { action: 'work.light-lamp' })[0];

describe('lamps lit by hand', () => {
  it('has a town say how many there are, and burns from dusk to dawn', () => {
    const g = life();
    expect(lampsByHand(g.world, WARD)).toBe(true);
    expect(lampsIn(g.world, 'withybrook')).toBe(1);
    expect(lampLit(g.world, WARD)).toBe(false);
    until(g, 20);
    expect(lampLit(g.world, WARD)).toBe(true);
    until(g, 7);
    expect(lampLit(g.world, WARD)).toBe(false);
  });

  it('leaves the street dark while the player who has the post does nothing', () => {
    const g = life(true);
    until(g, 20);
    expect(lampLit(g.world, WARD)).toBe(false);
    expect(lampLit(g.world, 'castle-hill')).toBe(true);
    expect(getJob(g, g.player.id)!.missed).toBe(1);
  });

  it('is done lamp by lamp, and the round is a shift that pays', () => {
    const g = life(true);
    until(g, 18);
    for (const n of [1, 2, 3]) {
      under(g, n);
      expect(lamp(g)!.enabled, lamp(g)!.reason).toBe(true);
      expect(g.perform(lamp(g)!.key).ok).toBe(true);
      expect(lampLit(g.world, WARD, spotId(n * 10, 5))).toBe(true);
      expect(lampLit(g.world, WARD)).toBe(false);
      // A lit one needs nothing.
      expect(lamp(g)).toBeUndefined();
    }
    expect(getJob(g, g.player.id)!.owed).toBe(0);
    under(g, 4);
    g.perform(lamp(g)!.key);
    expect(lampLit(g.world, WARD)).toBe(true);
    expect(getJob(g, g.player.id)).toMatchObject({ owed: 21, missed: 0 });
    until(g, 22);
    expect(getJob(g, g.player.id)).toMatchObject({ owed: 21, missed: 0 });
    expect(Game.replay(content, g.log).world.flags.mains).toEqual(g.world.flags.mains);
  });

  it('pays for as much of the round as was done', () => {
    const g = life(true);
    until(g, 18);
    under(g, 1);
    g.perform(lamp(g)!.key);
    until(g, 22);
    expect(getJob(g, g.player.id)).toMatchObject({ owed: 5.25, missed: 0 });
    expect(lampLit(g.world, WARD, spotId(10, 5))).toBe(true);
    expect(lampLit(g.world, WARD, spotId(20, 5))).toBe(false);
  });

  it('can be worked as one shift where nobody walks the streets', () => {
    const g = life(true);
    until(g, 18);
    g.emit('move', { who: g.player.id, to: 'market.square' });
    const shift = g.options(g.player.id, { action: 'work.shift' })[0]!;
    expect(shift.enabled, shift.reason).toBe(true);
    g.perform(shift.key);
    expect(lampLit(g.world, WARD)).toBe(true);
  });

  it('takes a flame for anybody else, and the dark', () => {
    const g = life();
    under(g, 1);
    expect(lamp(g)!.reason).toMatch(/daylight/);
    until(g, 18);
    expect(lamp(g)!.reason).toMatch(/tinderbox/);
    g.give(g.player.id, 'tinderbox', 1);
    expect(lamp(g)!.enabled).toBe(true);
  });
});
