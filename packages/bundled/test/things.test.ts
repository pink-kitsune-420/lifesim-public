import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  cleanPhysicsRules,
  cleanResting,
  cleanTilt,
  DEFAULT_MODS,
  ensureLaunchSystem,
  forceOf,
  gravityAt,
  groundPiles,
  inHandOf,
  modsForSetting,
  physicsRulesOf,
  restThings,
  takeInHand,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };
const life = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 4, player, options });
/** The first life in another world. */
const lifeIn = (setting: string, options = {}) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const scenario = content.scenarios.all().find((x) => x.id.startsWith(`${setting}.`))!;
  return Game.create(content, scenario.id, { seed: 4, player, options });
};
const replays = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);

describe('where things come to rest', () => {
  const withThings = () => {
    const g = life();
    const at = { place: g.player.location, room: 'living' };
    g.emit('world.ground.add', { id: '1', ...at, x: 1, z: 1, up: true, turns: 2 });
    g.emit('world.ground.add', { id: '2', ...at, x: 2, z: 1 });
    return g;
  };
  it('saves several at once, with height and tilt, in one event', () => {
    const g = withThings();
    const events = g.log.length;
    expect(restThings(g, [{ id: '1', x: 1.23456, z: 0.5, y: 0.4, tilt: [0, 0, -2, -2] }, { id: '2', x: 2.5, z: 1 }])).toBe(2); // prettier-ignore
    expect(g.log.length).toBe(events + 1);
    const [a, b] = groundPiles(g);
    expect(a).toMatchObject({ x: 1.235, z: 0.5, y: 0.4, tilt: [0, 0, 0.70711, 0.70711], room: 'living' });
    // It fell off what it stood on, and its quarter turns are in the tilt now.
    expect(a).not.toHaveProperty('up');
    expect(a).not.toHaveProperty('turns');
    expect(b).toMatchObject({ x: 2.5, z: 1 });
    expect(b).not.toHaveProperty('y');
    expect(b).not.toHaveProperty('tilt');
    replays(g);
  });
  it('saves nothing when nothing moved, and nothing that isn’t there', () => {
    const g = withThings();
    restThings(g, [{ id: '2', x: 2.5, z: 1 }]);
    const events = g.log.length;
    expect(restThings(g, [{ id: '2', x: 2.5, z: 1 }, { id: 'gone', x: 0, z: 0 }, { id: '__proto__', x: 0, z: 0 }])).toBe(0); // prettier-ignore
    expect(g.log.length).toBe(events);
  });
  it('takes only what makes sense from a file or another player', () => {
    expect(cleanResting('x')).toEqual([]);
    expect(cleanResting([null, { id: 1, x: 0, z: 0 }, { id: 'a', x: NaN, z: 0 }, { id: 'b', x: 0, z: 1e9 }])).toEqual([]);
    expect(cleanResting([{ id: 'a', x: 1, z: 1, y: Infinity, tilt: [0, 0, 0, 0], more: 1 }])).toEqual([{ id: 'a', x: 1, z: 1 }]);
    expect(cleanResting(Array.from({ length: 999 }, (_, i) => ({ id: `${i}`, x: 0, z: 0 }))).length).toBe(200);
    expect(cleanTilt([0, 0, 0, 5])).toBeUndefined();
    expect(cleanTilt([0, 1, 0, 0])).toEqual([0, 1, 0, 0]);
    expect(cleanTilt([0, 0, 1])).toBeUndefined();
  });
  it('keeps what is in somebody’s hands among their things', () => {
    const g = life();
    const item = [...content.items.all()].find((i) => !i.tags?.includes('garment'))!.id;
    expect(takeInHand(g, item)).toMatch(/don't have/);
    g.emit('item.add', { who: g.player.id, item, qty: 1 });
    expect(takeInHand(g, item)).toBeNull();
    expect(inHandOf(g)).toBe(item);
    expect(g.has(g.player.id, item)).toBeTruthy();
    replays(g);
    g.emit('item.add', { who: g.player.id, item, qty: -1 });
    expect(inHandOf(g)).toBeNull();
    expect(takeInHand(g, null)).toBeNull();
    expect(g.world.flags.inHands).toEqual({});
    replays(g);
  });
});

describe('how things behave in a world', () => {
  it('is realistic where the world is, and kinder where there is magic', () => {
    expect(physicsRulesOf(life())).toMatchObject({ id: 'real', gravity: 1, strength: 1, tips: 'all', breaks: 'all' });
    for (const id of ['glimmerfell', 'highspire']) expect(physicsRulesOf(lifeIn(id)), id).toMatchObject({ id: 'storybook', breaks: 'none' });
    for (const id of ['oakridge', 'ironbridge', 'stone-hearth', 'farlight']) expect(physicsRulesOf(lifeIn(id)).id, id).toBe('real');
  });
  it('can be chosen, whatever the world', () => {
    expect(physicsRulesOf(lifeIn('glimmerfell', { 'core-life.physics': 'real' })).id).toBe('real');
    const [real, easy] = [life(), life({ 'core-life.physics': 'easy' })];
    expect(forceOf(easy, easy.player.id)).toBeCloseTo(forceOf(real, real.player.id) * 4);
  });
  it('pulls less on a moon, whatever the rules', () => {
    const g = lifeIn('oakridge');
    expect(gravityAt(g)).toBe(1);
    expect(ensureLaunchSystem(g)).toBe(true);
    g.emit('move', { who: g.player.id, to: 'luna.landing' });
    expect(gravityAt(g)).toBeLessThan(0.2);
    expect(gravityAt(g)).toBeGreaterThan(0.1);
  });
  it('keeps rules from a pack to what can be held steady', () => {
    expect(cleanPhysicsRules({ id: 'x', gravity: -5, strength: NaN, bounce: 99, tips: 'maybe' as never })).toEqual({
      id: 'x',
      label: 'x',
      gravity: 0,
      strength: 1,
      bounce: 3,
      grip: 1,
      tips: 'all',
      breaks: 'all',
      body: 'falls',
      hurts: true,
    });
  });
});
