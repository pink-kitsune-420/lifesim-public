import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { groundUnder, isIcy, isSlippery, roadPace, slipped, soleGrip, waterOnGround } from '@lifesim/mod-core-life';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (season = 'spring') =>
  Game.create(content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Wren', pronouns: 'she', age: 27 },
    options: { 'world.season-days': '0', 'world.first-season': season },
  });
const turn = (g: Game, id: string, lying = false) =>
  g.setFlag(undefined, 'weather', { id, label: id, line: '', ...(lying ? { lying } : {}), ...groundUnder(g.world, lying) });
const later = (g: Game, hours: number) => ({ ...g.world, time: g.world.time + hours * 60 });

describe('water on the ground', () => {
  it('gathers while it rains and dries when it stops', () => {
    const g = life();
    turn(g, 'sunny');
    turn(g, 'rain');
    const start = waterOnGround(g.world);
    expect(waterOnGround(later(g, 1))).toBeGreaterThan(start);
    expect(waterOnGround(later(g, 6))).toBe(1);
    g.world.time += 360;
    turn(g, 'sunny');
    expect(waterOnGround(g.world)).toBe(1);
    expect(waterOnGround(later(g, 3))).toBeLessThan(0.7);
    expect(waterOnGround(later(g, 12))).toBe(0);
  });

  it('is left behind by snow that melts, and is ice in the cold', () => {
    const g = life('winter');
    turn(g, 'snow', true);
    turn(g, 'cloudy');
    expect(waterOnGround(g.world)).toBeGreaterThan(0.3);
    turn(g, 'cold');
    expect(isIcy(g.world)).toBe(true);
    const warm = life('summer');
    turn(warm, 'rain');
    expect(isIcy(later(warm, 5) as Game['world'])).toBe(false);
  });

  it('reads weather from an older save, which never said when it began', () => {
    const g = life();
    g.setFlag(undefined, 'weather', { id: 'rain', label: 'Rain', line: '' });
    expect(waterOnGround(g.world)).toBeGreaterThan(0);
    g.setFlag(undefined, 'weather', { id: 'sunny', label: 'Sunny', line: '' });
    expect(waterOnGround(g.world)).toBe(0);
  });

  it('slows the traffic, unless slippery ground is off', () => {
    const g = life('winter');
    turn(g, 'sunny');
    g.world.time += 1440;
    expect(roadPace(g.world)).toBe(1);
    turn(g, 'snow', true);
    expect(roadPace(g.world)).toBeLessThan(0.7);
    g.emit('option.set', { id: 'world.slippery', value: false });
    expect(isSlippery(g)).toBe(false);
    expect(roadPace(g.world)).toBe(1);
  });
});

describe('going down', () => {
  it('is told, sometimes hurts, and replays the same', () => {
    const g = life('winter');
    let hurt = 0;
    for (let i = 0; i < 40; i++) {
      g.advance(1);
      const before = JSON.stringify(g.player.flags);
      const rolls = [...g.rng.state];
      slipped(g, g.player.id, { on: 'ice' });
      // Falling over changes nothing else about how the life goes.
      expect(g.rng.state).toEqual(rolls);
      if (JSON.stringify(g.player.flags) !== before) hurt++;
    }
    expect(hurt).toBeGreaterThan(0);
    expect(hurt).toBeLessThan(40);
    const { world, unknown } = Game.replay(content, g.log);
    expect(unknown).toEqual([]);
    expect(world.characters).toEqual(g.world.characters);
  });

  it('is less likely in boots with a tread', () => {
    const g = life();
    expect(soleGrip(g, g.player.id)).toBe(0);
    g.setFlag(g.player.id, 'worn', { footwear: 'chelsea-boots' });
    expect(soleGrip(g, g.player.id)).toBe(0.5);
  });
});
