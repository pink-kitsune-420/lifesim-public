import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  cleanLook,
  DEFAULT_MODS,
  groundPiles,
  inHandOf,
  layDown,
  lookCarried,
  loosen,
  SMALL_KINDS,
  SMALL_THING,
  smallGone,
  takeUp,
  type Loosened,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = () => Game.create(content, 'city.new-in-town', { seed: 4, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const replays = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);
const look = [{ s: 'cyl' as const, x: 0, y: 0, z: 0, w: 0.08, h: 0.09, d: 0.08, c: '#f4f0e8' }];
const mug = (g: Game, bit = 'mug.1', more: Partial<Loosened> = {}): Loosened => ({
  home: { place: g.player.location, room: 'living', piece: 'table', bit },
  look,
  ...{ x: 1, y: 0.75, z: 2, up: true as const },
  ...more,
});
/** Somewhere that isn't theirs. */
const elsewhere = (g: Game) =>
  Object.values(g.world.places).filter((p) => p.public && p.id !== g.player.location && p.id !== g.player.homeId && p.owner !== g.player.id);

describe('small things that were only drawn', () => {
  it('cost nothing until they are touched', () => {
    const g = life();
    expect(g.world.flags.smallGone).toBeUndefined();
    expect(g.world.flags.smallCarried).toBeUndefined();
  });
  it('become things of their own, once each', () => {
    const g = life();
    const [id, again, other] = loosen(g, [mug(g), mug(g), mug(g, 'plate.1')]);
    expect([typeof id, again, typeof other]).toEqual(['string', null, 'string']);
    expect(loosen(g, [mug(g)])).toEqual([null]);
    expect(smallGone(g.world, g.player.location, 'living')).toEqual({ table: ['mug.1', 'plate.1'] });
    expect(groundPiles(g).find((p) => p.id === id)).toMatchObject({ x: 1, y: 0.75, look, room: 'living', items: [{ id: 'small.mug', qty: 1 }] });
    replays(g);
  });
  it('still look the same after somebody has carried them about', () => {
    const g = life();
    g.emit('move', { who: g.player.id, to: g.player.homeId! });
    const other = [{ ...look[0]!, c: '#aa3322' }];
    const room = groundRoom(g);
    const [a, b] = loosen(g, [mug(g, 'mug.1', { room }), mug(g, 'mug.2', { room, look: other })]);
    expect(takeUp(g, a!)).toEqual({ item: 'small.mug', qty: 1 });
    expect(takeUp(g, b!)).toEqual({ item: 'small.mug', qty: 1 });
    expect(inHandOf(g)).toBe('small.mug');
    expect(lookCarried(g.world, g.player.id, 'small.mug')).toEqual(other);
    const down = [layDown(g, 'small.mug', { x: 0, z: 0 }), layDown(g, 'small.mug', { x: 1, z: 0 })];
    expect(down.map((id) => groundPiles(g).find((p) => p.id === id)!.look![0]!.c)).toEqual(['#aa3322', '#f4f0e8']);
    expect(lookCarried(g.world, g.player.id, 'small.mug')).toBeUndefined();
    replays(g);
  });
  it('stay where they belong when it isn’t theirs', () => {
    const g = life();
    const [cafe, next] = elsewhere(g);
    g.emit('move', { who: g.player.id, to: cafe!.id });
    const [id] = loosen(g, [mug(g, 'mug.1', { room: groundRoom(g) })]);
    takeUp(g, id!);
    expect(g.player.inventory['small.mug']).toBe(1);
    g.emit('move', { who: g.player.id, to: next!.id });
    expect(g.player.inventory['small.mug'] ?? 0).toBe(0);
    expect(inHandOf(g)).toBeNull();
    expect(smallGone(g.world, cafe!.id, 'living')).toBeUndefined();
    replays(g);
  });
  it('are in their place again the next day, but not at home', () => {
    const g = life();
    const home = g.player.homeId!;
    const [cafe, next] = elsewhere(g);
    g.emit('move', { who: g.player.id, to: home });
    loosen(g, [mug(g)]);
    g.emit('move', { who: g.player.id, to: cafe!.id });
    const [id] = loosen(g, [mug(g)]);
    g.emit('move', { who: g.player.id, to: next!.id });
    g.advance(10);
    expect(smallGone(g.world, cafe!.id, 'living')).toBeDefined();
    g.advance(24 * 60);
    expect(smallGone(g.world, cafe!.id, 'living')).toBeUndefined();
    expect(groundPiles(g).some((p) => p.id === id)).toBe(false);
    expect(smallGone(g.world, home, 'living')).toEqual({ table: ['mug.1'] });
    replays(g);
  });
  it('come out of a saved game as they went in', () => {
    const g = life();
    const [id] = loosen(g, [mug(g)]);
    const { game } = Game.load(content, JSON.parse(JSON.stringify(g.save())));
    expect(groundPiles(game).find((p) => p.id === id)?.look).toEqual(look);
    expect(loosen(game, [mug(game)])).toEqual([null]);
  });
  it('have an item for every kind, that costs nothing and isn’t sold', () => {
    for (const kind of SMALL_KINDS) {
      const item = content.items.get(`small.${kind}`)!;
      expect(item.tags, kind).toEqual([SMALL_THING]);
      expect(item.price, kind).toBeUndefined();
    }
  });
  it('only look like something that can be drawn', () => {
    const bad = [
      null,
      { ...look[0], c: 'url(x)' },
      { ...look[0], s: 'mesh' },
      { ...look[0], w: 50 },
      { ...look[0], x: Number.NaN },
      { ...look[0], h: -1 },
    ];
    expect(cleanLook(bad)).toBeNull();
    expect(cleanLook([...bad, look[0]])).toEqual(look);
    expect(cleanLook(Array.from({ length: 500 }, () => look[0]))).toHaveLength(24);
  });
});
/** The room they are in, as far as things on the floor go. */
function groundRoom(g: Game): string | null {
  const id = layDown(g, Object.keys(g.player.inventory).find((i) => i) ?? 'apple', null) ?? '';
  return groundPiles(g).find((p) => p.id === id)?.room ?? null;
}
