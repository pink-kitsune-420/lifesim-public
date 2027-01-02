import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, shardsOf } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { shardParts } from '../src/lib/world/shard-parts';
import { ON_FLOOR } from '../src/lib/world/stain-shapes';
import { itemLook } from '../src/lib/world/item-parts';
import { ThingPhysics, type Around } from '../src/lib/world/thing-physics';
import type { LooseThing } from '../src/lib/world/street-things';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const makeGame = (options = {}) => {
  const g = Game.create(content, 'city.new-in-town', { seed: 5, player: { name: 'Kai', age: 25, pronouns: 'they' }, options });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.emit('world.position', { place: g.player.homeId!, room: 'living', x: 0, z: 0, yaw: 0 });
  return g;
};

const roomAround = (place: string): Around => ({
  room: { id: 'living', mid: { x: 0, y: 0, z: 0 }, w: 8, d: 8, inset: 0.2, place, standing: [], built: [] },
  surfaces: [],
  ground: () => 0,
  boxes: () => [],
  free: (x, z) => ({ x, z }),
});

function dropMug(g: Game, id: string, y: number, vy = 0): { physics: ThingPhysics; thing: LooseThing } {
  const home = g.player.homeId!;
  g.emit('world.ground.add', { id, place: home, room: 'living', x: 0, z: 0 });
  g.emit('item.add', { who: g.player.id, item: 'small.mug', qty: 1 });
  g.emit('storage.transfer', { who: g.player.id, from: 'person', to: `ground:${id}`, item: 'small.mug', qty: 1 });
  const look = itemLook(g.content.items.get('small.mug'), 'small.mug', 1);
  const thing: LooseThing = {
    key: `item:${id}`,
    kind: 'item',
    id,
    label: 'Mug',
    x: 0,
    y: 0,
    z: 0,
    yawRad: 0,
    w: look.size,
    d: look.size,
    h: look.h,
    parts: look.parts,
  };
  const physics = new ThingPhysics(g);
  physics.launch(id, { x: 0, y, z: 0, yawRad: 0, v: { x: 0, y: vy, z: 0 } });
  return { physics, thing };
}

describe('ThingPhysics breaking and spilling', () => {
  it('shatters a mug dropped hard and spills coffee', () => {
    const g = makeGame();
    const { physics, thing } = dropMug(g, '1', 1.4, -3);
    const around = () => roomAround(g.player.homeId!);
    for (let i = 0; i < 60; i++) physics.step(1 / 60, [thing], around, null, [], 'living');
    const breaks = physics.takeBreaks();
    expect(breaks.some((b) => b.kind === 'break' && b.liquid === 'coffee' && b.pileId === '1')).toBe(true);
    expect(physics.takeBreaks()).toEqual([]);
  });

  it('spares a mug set down gently', () => {
    const g = makeGame();
    const { physics, thing } = dropMug(g, '2', 0.08, 0);
    const around = () => roomAround(g.player.homeId!);
    for (let i = 0; i < 60; i++) physics.step(1 / 60, [thing], around, null, [], 'living');
    expect(physics.takeBreaks()).toEqual([]);
  });

  it('only spills once when core-life.breaks is spills', () => {
    const g = makeGame({ 'core-life.breaks': 'spills' });
    const { physics, thing } = dropMug(g, '3', 1.4, -3);
    const around = () => roomAround(g.player.homeId!);
    for (let i = 0; i < 120; i++) physics.step(1 / 60, [thing], around, null, [], 'living');
    const impacts = physics.takeBreaks();
    expect(impacts.filter((b) => b.kind === 'break')).toHaveLength(0);
    expect(impacts.filter((b) => b.kind === 'spill' && b.liquid === 'coffee')).toHaveLength(1);
  });

  it('does neither when core-life.breaks is none', () => {
    const g = makeGame({ 'core-life.breaks': 'none' });
    const { physics, thing } = dropMug(g, '4', 1.4, -3);
    const around = () => roomAround(g.player.homeId!);
    for (let i = 0; i < 90; i++) physics.step(1 / 60, [thing], around, null, [], 'living');
    expect(physics.takeBreaks()).toEqual([]);
  });

  it('builds deterministic shard parts inside the spread radius', () => {
    const patch = {
      n: 7,
      place: 'home',
      room: 'living',
      x: 1,
      z: 2,
      r: 0.3,
      material: 'glass',
      color: '#cfe4ec',
      accent: '#5b3a26',
      label: 'Glass',
      at: 100,
    };
    const parts = shardParts(patch);
    expect(parts.length).toBeGreaterThanOrEqual(6);
    expect(shardParts(patch)).toBe(parts);
    for (const p of parts) {
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(patch.r);
      expect(p.y).toBeGreaterThan(ON_FLOOR);
    }
    expect(shardsOf({ flags: { shards: { next: 8, list: [patch] } } } as never)).toHaveLength(1);
  });

  it('drops shards onto the floor inside the room after a mid-air wall impact', () => {
    const g = makeGame();
    const { physics, thing } = dropMug(g, '5', 1.4, 0);
    physics.launch('5', { x: 2.5, y: 1.4, z: 0, yawRad: 0, v: { x: 9, y: 0, z: 0 } });
    const around = () => roomAround(g.player.homeId!);
    for (let i = 0; i < 60; i++) physics.step(1 / 60, [thing], around, null, [], 'living');
    const [imp] = physics.takeBreaks();
    expect(imp).toMatchObject({ kind: 'break', liquid: 'coffee', pileId: '5', y: 0 });
    expect(imp!.x).toBeLessThanOrEqual(8 / 2 - 0.2 - 0.27);
  });

  it('spares eggs gently put down via notice(), but shatters them when dropped hard', () => {
    const g = makeGame();
    const home = g.player.homeId!;
    const around = () => roomAround(home);
    const me = { x: 0, y: 0, z: 0, vx: 0, vz: 0 };
    const physics = new ThingPhysics(g);
    // Prime `this.seen` like walking into the room before putting eggs down.
    physics.step(1 / 60, [], around, me, [], 'living');
    g.emit('world.ground.add', { id: 'egg1', place: home, room: 'living', x: 0.3, z: 0 });
    g.emit('item.add', { who: g.player.id, item: 'ing.eggs', qty: 1 });
    g.emit('storage.transfer', { who: g.player.id, from: 'person', to: 'ground:egg1', item: 'ing.eggs', qty: 1 });
    const look = itemLook(g.content.items.get('ing.eggs'), 'ing.eggs', 1);
    const egg: LooseThing = {
      key: 'item:egg1',
      kind: 'item',
      id: 'egg1',
      label: 'Free-Range Eggs',
      x: 0.3,
      y: 0,
      z: 0,
      yawRad: 0,
      w: look.size,
      d: look.size,
      h: look.h,
      parts: look.parts,
    };
    for (let i = 0; i < 90; i++) physics.step(1 / 60, [egg], around, me, [], 'living');
    expect(physics.takeBreaks()).toEqual([]);

    // Now throw/drop them hard via launch() — must shatter as eggshell.
    physics.launch('egg1', { x: 0.3, y: 1.4, z: 0, yawRad: 0, v: { x: 0, y: -3, z: 0 } });
    for (let i = 0; i < 60; i++) physics.step(1 / 60, [egg], around, me, [], 'living');
    expect(physics.takeBreaks().some((b) => b.kind === 'break' && b.material === 'eggshell' && b.pileId === 'egg1')).toBe(true);
  });
});
