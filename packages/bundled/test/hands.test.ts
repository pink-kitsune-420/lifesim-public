import { describe, expect, it } from 'vitest';
import {
  ambientChatterOf,
  BUNDLED_MODS,
  DEFAULT_MODS,
  groundPiles,
  inHandOf,
  layDown,
  remark,
  setWorldPosition,
  takeInHand,
  takeUp,
  throwSpeed,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 4, player: { name: 'Alex', pronouns: 'they', age: 25 }, options });
const replays = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);
const give = (g: Game, item: string, qty = 1) => g.emit('item.add', { who: g.player.id, item, qty });
const has = (g: Game, item: string) => g.player.inventory[item] ?? 0;

describe('taking things in hand', () => {
  it('lays something down exactly there, and takes it up again', () => {
    const g = life();
    const before = has(g, 'apple');
    give(g, 'apple', 3);
    expect(takeInHand(g, 'apple')).toBeNull();
    const id = layDown(g, 'apple', { x: 1.2345, z: 0.5, y: 0.75, tilt: [0, 0, 1, 1], up: true })!;
    expect(groundPiles(g).find((p) => p.id === id)).toMatchObject({ x: 1.235, z: 0.5, y: 0.75, up: true, items: [{ id: 'apple', qty: 1 }] });
    expect(has(g, 'apple')).toBe(before + 2);
    expect(inHandOf(g)).toBeNull();
    expect(takeUp(g, id)).toEqual({ item: 'apple', qty: 1 });
    expect(inHandOf(g)).toBe('apple');
    expect(groundPiles(g).some((p) => p.id === id)).toBe(false);
    expect(has(g, 'apple')).toBe(before + 3);
    replays(g);
  });
  it('puts down the one in hand, and doesn’t take the next one out of the bag', () => {
    const g = life();
    give(g, 'umbrella', 2);
    expect(takeInHand(g, 'umbrella')).toBeNull();
    expect(g.perform('core-life.put-down||umbrella').ok).toBe(true);
    expect(has(g, 'umbrella')).toBe(1);
    expect(inHandOf(g)).toBeNull();
    replays(g);
  });
  it('takes one of several, or all of them, and leaves a mixed heap alone', () => {
    const g = life();
    give(g, 'apple', 3);
    give(g, 'umbrella');
    const had = has(g, 'apple');
    const id = layDown(g, 'apple', null, 3)!;
    expect(takeUp(g, id)).toEqual({ item: 'apple', qty: 1 });
    expect(groundPiles(g).find((p) => p.id === id)!.items[0]!.qty).toBe(2);
    expect(takeUp(g, id, true)).toEqual({ item: 'apple', qty: 2 });
    expect(has(g, 'apple')).toBe(had);
    const heap = layDown(g, 'apple', null)!;
    g.emit('storage.transfer', { who: g.player.id, from: 'person', to: `ground:${heap}`, item: 'umbrella', qty: 1 });
    expect(takeUp(g, heap)).toMatch(/several/);
    expect(takeUp(g, '999')).toMatch(/reach/);
    replays(g);
  });
  it('never lays down what they don’t have, or nowhere at all', () => {
    const g = life();
    expect(layDown(g, 'umbrella', { x: 0, z: 0 })).toBeNull();
    give(g, 'umbrella');
    expect(layDown(g, 'umbrella', { x: NaN, z: 0 })).toBeNull();
    expect(has(g, 'umbrella')).toBe(1);
  });
  it('can be done with words alone: hold, put away, throw', () => {
    const g = life();
    give(g, 'umbrella');
    const can = (id: string) => g.options(g.player.id, { action: id });
    expect(can('core-life.throw')).toEqual([]);
    expect(g.perform('core-life.hold||umbrella').ok).toBe(true);
    expect(inHandOf(g)).toBe('umbrella');
    expect(g.perform(can('core-life.stow')[0]!.key).ok).toBe(true);
    expect(inHandOf(g)).toBeNull();
    g.perform('core-life.hold||umbrella');
    setWorldPosition(g, { place: g.player.location, room: null, x: 10, z: 10, yaw: 0 });
    expect(g.perform(can('core-life.throw')[0]!.key).ok).toBe(true);
    expect(has(g, 'umbrella')).toBe(0);
    const [pile] = groundPiles(g);
    expect(pile!.x).toBe(10);
    expect(pile!.z!).toBeGreaterThan(14);
    replays(g);
  });
  it('throws light things further than heavy ones', () => {
    const g = life();
    const [cup, bag, sack] = [0.3, 5, 25].map((kg) => throwSpeed(g, kg));
    expect(cup).toBeGreaterThan(12);
    expect(bag).toBeLessThan(cup! * 0.6);
    expect(sack).toBeLessThan(4);
  });
  it('lets somebody say a word when they are hit, unless the town keeps quiet', () => {
    const g = life();
    const who = Object.keys(g.world.characters).find((id) => id !== g.player.id)!;
    remark(g, who, 'Hey!');
    remark(g, who, 'Stop it!');
    expect(ambientChatterOf(g.world).filter((e) => e.who === who).map((e) => e.text)).toEqual(['Stop it!']); // prettier-ignore
    replays(g);
    const quiet = life({ 'core-life.town-life': 'off' });
    const events = quiet.log.length;
    remark(quiet, who, 'Hey!');
    expect(quiet.log.length).toBe(events);
  });
});
