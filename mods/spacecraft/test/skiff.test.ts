import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { airAround, boatOf, groundsOf, setWorldPosition, takeBoat } from '@lifesim/mod-core-life';
import {
  bringBack,
  comeDown,
  goAlong,
  leaveForSpace,
  leftBehind,
  OPEN_SPACE,
  portsOf,
  sightsAboard,
  SKIFF,
  spaceLeft,
  spaceOf,
  whyNoSpace,
} from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const start = (travel = 'orbits', stop = 'docks.office') => {
  const g = Game.create(content, 'farlight.marigold', {
    seed: 3,
    options: { 'spacecraft.travel': travel },
    player: { name: 'Alex', pronouns: 'they', age: 25 },
  });
  g.emit('stats.set', { who: g.player.id, values: { money: 5000 } });
  g.emit('move', { who: g.player.id, to: stop });
  return g;
};
/** At the controls of one, out of the air. */
const up = (travel = 'orbits', stop = 'docks.office') => {
  const g = start(travel, stop);
  takeBoat(g, g.player.id, '0:0:skiff-58-288');
  expect(leaveForSpace(g, g.player.id)).toBeNull();
  return g;
};
const me = (g: Game) => g.player.id;
const course = (g: Game, port: string) => g.options(me(g), { action: 'spacecraft.skiff-course' }).find((o) => o.variant === port)!;

describe('a skiff', () => {
  it('goes up out of the air, and knows which world it is near', () => {
    const g = up();
    expect(g.player.location).toBe(OPEN_SPACE);
    expect(spaceOf(g.world, me(g))).toMatchObject({ near: 'farlight', over: 'farlight' });
    expect(sightsAboard(g.world)).toHaveLength(1);
    // Still theirs, up there.
    expect(boatOf(g, me(g))).toBeTruthy();
    // Every other ground lies where it did.
    expect(Object.keys(groundsOf(g.world)).at(-1)).toBe(OPEN_SPACE);
    expect(whyNoSpace(g, me(g))).toMatch(/nowhere/);
    const port = comeDown(g, me(g))!;
    expect(port.id).toBe('farlight');
    expect(g.player.location).toBe(port.stop);
    expect(spaceOf(g.world, me(g))).toBeNull();
  });

  it('is made room for once, however often somebody goes up', () => {
    const g = up();
    comeDown(g, me(g));
    const before = g.log.length;
    leaveForSpace(g, me(g));
    expect(g.log.slice(before).filter((e) => /\.add$/.test(e.type))).toHaveLength(0);
  });

  it('flies itself to the next world, for fuel and time', () => {
    const g = up();
    expect(course(g, 'oriel').enabled).toBe(true);
    const had = g.stat(me(g), 'money');
    expect(g.perform(course(g, 'oriel').key).ok).toBe(true);
    expect(g.stat(me(g), 'money')).toBeLessThan(had);
    const left = spaceLeft(g.world, me(g));
    expect(left).toBeGreaterThan(0);
    expect(g.options(me(g), { action: 'spacecraft.skiff-course' })).toHaveLength(0);
    expect(comeDown(g, me(g))).toBeNull();
    expect(g.perform('spacecraft.skiff-wait||').ok).toBe(true);
    expect(spaceLeft(g.world, me(g))).toBe(0);
    expect(spaceOf(g.world, me(g))).toMatchObject({ near: 'oriel', over: 'oriel' });
    expect(comeDown(g, me(g))!.stop).toBe('landing.hut');
  });

  it('is too small for a journey you would have to sleep through', () => {
    const g = up();
    const far = course(g, 'nacre');
    expect(far.enabled).toBe(false);
    expect(far.reason).toMatch(/ship with a bed/);
    // Unless the engines are the other sort.
    const fast = up('lightspeed');
    expect(fast.perform(course(fast, 'nacre').key).ok).toBe(true);
    expect(spaceOf(fast.world, me(fast))).toMatchObject({ near: 'nacre', over: 'nacre' });
    expect(spaceOf(fast.world, me(fast))!.until).toBeUndefined();
  });

  it('will not go on credit', () => {
    const g = up();
    g.emit('stats.set', { who: me(g), values: { money: 0 } });
    expect(course(g, 'oriel')).toMatchObject({ enabled: false, reason: 'You can’t pay for the fuel.' });
  });

  it('plays back the same, and carries on from a save in the middle', () => {
    const g = up();
    g.perform(course(g, 'oriel').key);
    g.advance(15);
    const again = Game.load(content, structuredClone(g.save())).game;
    for (const x of [g, again]) x.perform('spacecraft.skiff-wait||');
    expect(spaceOf(again.world, me(again))).toEqual(spaceOf(g.world, me(g)));
    expect(spaceOf(again.world, me(again))!.near).toBe('oriel');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('keeps its own air in', () => {
    const g = up();
    const at = { place: OPEN_SPACE, room: null, x: 0, z: 0, yaw: 0, ride: SKIFF, up: 40 };
    setWorldPosition(g, at);
    expect(airAround(g, me(g))).toBe('none');
    setWorldPosition(g, { ...at, sealed: true });
    expect(airAround(g, me(g))).toBeNull();
  });

  it('takes a guest along, and leaves nobody out there without one', () => {
    const g = up();
    const other = Object.keys(g.world.characters).find((id) => id !== me(g))!;
    expect(leftBehind(g.world, other, me(g))).toBe(true);
    goAlong(g, other, me(g));
    expect(leftBehind(g.world, other, me(g))).toBe(false);
    expect(g.char(other).location).toBe(OPEN_SPACE);
    bringBack(g, other);
    expect(g.char(other).location).toBe('docks.office');
    bringBack(g, me(g));
    expect(g.player.location).toBe('docks.office');
    expect(boatOf(g, me(g))).toBeFalsy();
  });

  it('can be hired for an hour by somebody who would rather read about it', () => {
    const g = start();
    const o = g.options(me(g), { action: 'spacecraft.skiff-trip' })[0]!;
    expect(o).toBeDefined();
    if (o.enabled) expect(g.perform(o.key).ok).toBe(true);
    else expect(o.reason).toBeTruthy();
    expect(portsOf(g)).toHaveLength(3);
  });
});
