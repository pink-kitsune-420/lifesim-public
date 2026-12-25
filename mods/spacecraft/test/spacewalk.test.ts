import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { setWorldPosition, whyNoWayOut, worldPositionOf } from '@lifesim/mod-core-life';
import { callIn, drifterNear, HULL_SPOTS, hullDrag, hullOf, isOutThere, suitOf, TANK, TETHER_M, voyageOf } from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const SHIP = 'marigold';
const newGame = (seed = 3) => Game.create(content, 'farlight.marigold', { seed, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const option = (g: Game, id: string, label = '') => g.options().find((o) => o.key.startsWith(id) && o.label.includes(label));
const act = (g: Game, id: string, label = '') => {
  const o = option(g, id, label);
  expect(o, `${id} ${label}`).toBeDefined();
  expect(o!.reason ?? null).toBeNull();
  return g.perform(o!.key);
};
/** Under way to Nacre, which is far enough for a walk. */
const flying = (seed = 3) => {
  const g = newGame(seed);
  act(g, 'spacecraft.course', 'Nacre');
  expect(voyageOf(g.world, SHIP)).not.toBeNull();
  return g;
};
const stepOut = (g: Game, more = {}) => setWorldPosition(g, { place: SHIP, room: null, x: 0, z: 0, yaw: 0, loose: true, line: true, ...more });

describe('going outside a ship under way', () => {
  it('takes a suit, and there is one in the locker', () => {
    const g = flying();
    expect(whyNoWayOut(g, g.player.id)).toContain('suit');
    expect(option(g, 'spacecraft.spacewalk')!.reason).toContain('suit');
    act(g, 'spacecraft.suit');
    expect(whyNoWayOut(g, g.player.id)).toBeNull();
    expect(suitOf(g, g.player.id)).toMatchObject({ minutes: TANK });
    act(g, 'spacecraft.spacewalk');
    expect(g.hasCondition(g.player.id, 'seen-from-outside')).toBe(true);
    expect(g.stat(g.player.id, 'skill.spacewalking')).toBeGreaterThan(4);
  });

  it('is not offered in a harbour or on a planet', () => {
    const g = newGame();
    for (const id of ['spacecraft.suit', 'spacecraft.spacewalk', 'spacecraft.mend', 'spacecraft.yard']) expect(option(g, id), id).toBeUndefined();
    expect(whyNoWayOut(g, g.player.id)).toBeNull();
  });

  it('uses up the air in the suit, which fills again indoors', () => {
    const g = flying();
    g.give(g.player.id, 'vac-suit', 1);
    stepOut(g, { legs: { spacewalk: { min: 50, m: 200 } } });
    expect(isOutThere(g, g.player.id)).toBe(true);
    setWorldPosition(g, { ...worldPositionOf(g.world)!, legs: { spacewalk: { min: 50, m: 200 } } });
    g.content.customRegistry<{ id: string; tick(g: Game, w: string, m: number): void }>('travel-modes')!.get('spacewalk')!.tick(g, g.player.id, 50);
    expect(suitOf(g, g.player.id)!.minutes).toBe(TANK - 50);
    setWorldPosition(g, null);
    g.advance(15);
    expect(suitOf(g, g.player.id)!.minutes).toBe(TANK);
  });

  it('is nothing much to somebody with a battery instead of lungs', () => {
    const g = flying();
    g.setFlag(g.player.id, 'visualLook', { speciesModel: 'android' });
    const suit = suitOf(g, g.player.id);
    if (suit) {
      expect(suit.minutes).toBeNull();
      expect(whyNoWayOut(g, g.player.id)).toBeNull();
    }
  });

  it('ends on the floor of the lock when the air does', () => {
    const g = flying();
    g.give(g.player.id, 'vac-suit', 1);
    stepOut(g);
    expect(option(g, 'spacecraft.hauled-in')!.listed).toBe(false);
    expect(g.perform('spacecraft.hauled-in||').ok).toBe(true);
    expect(isOutThere(g, g.player.id)).toBe(false);
    expect(g.hasCondition(g.player.id, 'air-starved')).toBe(true);
  });

  it('is over before the ship lands', () => {
    const g = flying();
    g.give(g.player.id, 'vac-suit', 1);
    stepOut(g);
    while (voyageOf(g.world, SHIP)) g.advance(15);
    expect(worldPositionOf(g.world)?.room).not.toBe(null);
    stepOut(g);
    callIn(g, SHIP);
    expect(worldPositionOf(g.world)).toBeNull();
  });
});

describe('the hull', () => {
  const marked = (g: Game) =>
    g.emit('spacecraft.hull', {
      ship: SHIP,
      marks: [
        { id: 'a', fault: 'pitted-plate', spot: 1 },
        { id: 'b', fault: 'weeping-seam', spot: 4 },
      ],
    });

  it('gets hit now and then on the way, never twice in one spot, and never more than three times', () => {
    let hits = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = flying(seed);
      while (voyageOf(g.world, SHIP)) g.advance(15);
      const spots = hullOf(g.world, SHIP).map((m) => m.spot);
      expect(new Set(spots).size).toBe(spots.length);
      expect(spots.length).toBeLessThanOrEqual(3);
      expect(spots.every((s) => s >= 0 && s < HULL_SPOTS)).toBe(true);
      hits += spots.length ? 1 : 0;
    }
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThan(12);
  });

  it('costs fuel until somebody goes out and mends it', () => {
    const g = flying();
    marked(g);
    expect(hullDrag(g, SHIP)).toBeCloseTo(1.26);
    g.give(g.player.id, 'vac-suit', 1);
    act(g, 'spacecraft.mend', 'pitted plate');
    expect(hullOf(g.world, SHIP).map((m) => m.id)).toEqual(['b']);
    // Out there already, it has to be within reach.
    stepOut(g);
    expect(option(g, 'spacecraft.mend')!.reason).toContain('beside');
    stepOut(g, { beside: ['b'] });
    act(g, 'spacecraft.mend');
    expect(hullDrag(g, SHIP)).toBe(1);
  });

  it('can be seen to in a harbour, for money, and makes a flight dearer', () => {
    const g = newGame();
    const fuel = () => Number(/(\d+)\D* of fuel/.exec(option(g, 'spacecraft.course', 'Nacre')!.description!)![1]);
    const sound = fuel();
    marked(g);
    expect(fuel()).toBe(Math.round(sound * 1.26));
    act(g, 'spacecraft.yard');
    expect(fuel()).toBe(sound);
  });
});

describe('what drifts by', () => {
  it('is there on some flights, out past the end of the line, and only until it is brought in', () => {
    const g = flying();
    const seen = Array.from({ length: 60 }, (_, i) => drifterNear(g.world, SHIP, i * 15)).filter((d) => d);
    expect(seen.length).toBeGreaterThan(20);
    expect(seen.length).toBeLessThan(55);
    expect(seen.every((d) => d!.metres > TETHER_M + 4)).toBe(true);
    let start = 0;
    while (!drifterNear(g.world, SHIP, start)) start += 15;
    g.emit('spacecraft.leave', { ...voyageOf(g.world, SHIP)!, start });
    const d = drifterNear(g.world, SHIP, start)!;
    g.give(g.player.id, 'vac-suit', 1);
    stepOut(g);
    expect(option(g, 'spacecraft.salvage')).toBeUndefined();
    stepOut(g, { beside: [d.id] });
    const before = g.stat(g.player.id, 'money');
    act(g, 'spacecraft.salvage');
    expect(g.stat(g.player.id, 'money')).toBeGreaterThan(before);
    expect(drifterNear(g.world, SHIP, start)).toBeNull();
  });

  it('comes out the same when the log is played again', () => {
    const g = flying(5);
    act(g, 'spacecraft.suit');
    act(g, 'spacecraft.spacewalk');
    while (voyageOf(g.world, SHIP)) g.advance(15);
    const { world } = Game.replay(content, g.log);
    expect(world.flags.hulls).toEqual(g.world.flags.hulls);
    expect(world.flags.driftersTaken).toEqual(g.world.flags.driftersTaken);
  });
});
