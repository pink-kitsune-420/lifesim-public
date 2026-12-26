import { ageOf, knows, TECH_AGES } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import type { FrameKind } from '../src/frame';
import { hoursBy, METHODS, methodsFor } from '../src/methods';
import { PARTS } from '../src/parts';

const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };
const begin = (setting?: string, scenario = 'city.new-in-town') =>
  Game.create(loadMods(BUNDLED_MODS, setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content, scenario, { seed: 11, player }); // prettier-ignore
const inAge = (g: Game, id: string) => {
  g.emit('flag.set', { key: 'techAge', value: id });
  return g;
};
const KINDS: FrameKind[] = ['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof'];

describe('what people know how to make', () => {
  it('follows from the game pack, and a world can say otherwise', () => {
    const g = begin();
    expect(ageOf(g).id).toBe('connected');
    expect(ageOf(begin('aldermere', 'aldermere.cottage')).id).toBe('medieval');
    expect(ageOf(begin('farlight', 'farlight.marigold')).id).toBe('starfaring');
    expect(ageOf(inAge(g, 'steam')).id).toBe('steam');
    expect(knows(g, 'medieval')).toBe(true);
    expect(knows(g, 'electric')).toBe(false);
    expect(knows(g, 'no-such-age')).toBe(false);
  });
});

describe('how things are built', () => {
  it('has a way to put up every piece in every age', () => {
    const g = begin();
    for (const a of TECH_AGES) {
      inAge(g, a.id);
      for (const kind of KINDS) expect(methodsFor(g, { kind, part: 'any' }).length, `${kind} in the ${a.id} age`).toBeGreaterThan(0);
    }
  });
  it('is the way of its own time', () => {
    const g = begin();
    const best = (age: string, part = 'wall.frame') => methodsFor(inAge(g, age), { kind: 'wall', part }).find((m) => m.by !== 'machine')!.id;
    expect(best('primitive')).toBe('wood.lashed');
    expect(best('medieval')).toBe('wood.pegged');
    expect(best('medieval', 'wall.wattle')).toBe('wall.woven');
    expect(best('steam')).toBe('wood.nailed');
    expect(methodsFor(inAge(g, 'steam'), { kind: 'wall', part: 'wall.frame' }).some((m) => m.id === 'lift.steam-crane')).toBe(true);
    expect(best('digital')).toBe('wood.cordless');
    expect(methodsFor(inAge(g, 'digital'), { kind: 'wall', part: 'wall.frame' }).some((m) => m.id === 'lift.crane')).toBe(true);
    expect(best('automated')).toBe('bots.crew');
    expect(best('starfaring')).toBe('field.formed');
    // Brick stays brick, however late it gets.
    expect(best('connected', 'wall.brick')).toBe('wall.courses');
  });
  it('lets a world have ways that are not of its time', () => {
    const g = inAge(begin(), 'medieval');
    g.emit('flag.set', { key: 'buildingMethods', value: ['bots.crew'] });
    expect(methodsFor(g, { kind: 'wall', part: 'wall.wattle' }).map((m) => m.id)).toEqual(['bots.crew', 'wall.woven']);
  });
  it('is far quicker with machines, and a frame is hard to raise alone', () => {
    const by = (id: string) => METHODS.find((m) => m.id === id)!;
    expect(hoursBy(by('bots.crew'), 10)).toBeLessThan(hoursBy(by('wood.cordless'), 10) / 4);
    expect(hoursBy(by('field.formed'), 10)).toBeLessThan(hoursBy(by('bots.crew'), 10));
    const pegged = by('wood.pegged');
    expect(hoursBy(pegged, 10, 1)).toBeGreaterThan(10 * pegged.pace);
    expect(hoursBy(pegged, 10, 3) * 3).toBeGreaterThan(hoursBy(pegged, 10, 1) * 0.9);
  });
  it('names only parts that there are', () => {
    for (const m of METHODS)
      for (const o of m.of ?? [])
        expect(
          PARTS.some((p) => p.id.startsWith(o)),
          o,
        ).toBe(true);
  });
});
