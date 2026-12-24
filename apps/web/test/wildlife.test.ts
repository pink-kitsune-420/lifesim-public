import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { OpenWorld } from '../src/lib/world/open-world';
import { Wildlife } from '../src/lib/world/wildlife';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const game = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const open = new OpenWorld(game.world);
const park = open.doorOf('riverside.park')!;
const dice = () => {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};

describe('birds and squirrels', () => {
  const me = { x: park.x, z: park.z, speed: 0 };

  it('live in the city by day and sleep at night', () => {
    const wild = new Wildlife(dice());
    wild.step(0.1, open, me, [], 12);
    expect(wild.list().length).toBeGreaterThan(4);
    const night = new Wildlife(dice());
    night.step(0.1, open, me, [], 23);
    expect(night.list()).toHaveLength(0);
  });

  it('fly in to land, and settle on the ground', () => {
    const wild = new Wildlife(dice());
    wild.step(0.1, open, { ...me, x: me.x + 4000 }, [], 12);
    for (let i = 0; i < 8; i++) wild.step(0.1, open, me, [], 12);
    const flock = wild.list().filter((c) => c.id.startsWith('b:'));
    expect(flock.length).toBeGreaterThan(3);
    expect(Math.max(...flock.map((b) => b.up))).toBeGreaterThan(1);
    for (let i = 0; i < 60; i++) wild.step(0.1, open, me, [], 12);
    const down = wild.list().filter((c) => c.id.startsWith('b:'));
    expect(Math.min(...down.map((b) => b.up))).toBeLessThan(0.1);
  });

  it('fly off together when someone comes close', () => {
    const wild = new Wildlife(dice());
    wild.step(0.1, open, me, [], 12);
    const bird = wild.list().find((c) => c.id.startsWith('b:'))!;
    const flock = bird.id.replace(/#.*/, '');
    for (let i = 0; i < 10; i++) wild.step(0.1, open, { x: bird.x + 0.5, z: bird.z, speed: 1 }, [], 12);
    const up = wild.list().filter((c) => c.id.startsWith(`${flock}#`));
    expect(up.length).toBeGreaterThan(1);
    for (const b of up) expect(b.up).toBeGreaterThan(0.5);
  });
});
