import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, cutTrees, DEFAULT_MODS, modsForSetting, treeId, treeWay, type CutTree } from '@lifesim/bundled';
import { cutTreeParts, cutTreesAround, FALL_S, fallAngle, tipped, treeNear, waysDown } from '../src/lib/world/cut-trees';
import { hasTool, otherHand, STROKE, toolRods } from '../src/lib/world/hand-tools';
import { isTree, OpenWorld } from '../src/lib/world/open-world';

const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const start = () => {
  const g = Game.create(content, 'aldermere.cottage', { seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  const open = new OpenWorld(g.world);
  open.refresh();
  return { g, open };
};
/** An oak out in the country with room all round it. */
const OAK = (() => {
  const { open } = start();
  const all = open.near(480, 40, 120).flatMap((c) => c.objects.filter((o) => o.kind === 'oak'));
  const { x, z } = all.find((o) => waysDown(open, { x: o.x, z: o.z, h: 7 }).clear === 255)!;
  return { x, z };
})();
const ID = treeId(OAK.x, OAK.z);
const cut = (g: Game, stage: CutTree['stage'], way = Math.PI / 2, over: Partial<CutTree> = {}) =>
  g.emit('timber.tree', { tree: { id: ID, kind: 'oak', ...OAK, h: 7, full: 7, stage, way, at: g.world.time, by: g.player.id, ...over } });
const trees = (open: OpenWorld) =>
  open.near(OAK.x, OAK.z, 6).flatMap((c) => c.objects.filter((o) => isTree(o) && Math.hypot(o.x - OAK.x, o.z - OAK.z) < 0.2));

describe('a tree that has been cut', () => {
  it('leaves the land it grew on, and only its own piece of land is laid out again', () => {
    const { g, open } = start();
    expect(trees(open)).toHaveLength(1);
    const before = open.near(OAK.x, OAK.z, 120);
    const here = open.chunkAt(OAK.x, OAK.z);
    cut(g, 'notched');
    open.refresh();
    expect(trees(open)).toHaveLength(0);
    const after = open.near(OAK.x, OAK.z, 120);
    expect(open.chunkAt(OAK.x, OAK.z)).not.toBe(here);
    for (const c of before) if (c !== here) expect(after).toContain(c);
    // It is still there to look at, a part of the changed things.
    expect(cutTreesAround(g, open, OAK.x, OAK.z, new Set()).things.some((t) => t.id === `tree:${ID}`)).toBe(true);
  });

  it('is back in its place once the game has forgotten that it was cut', () => {
    const { g, open } = start();
    const was = trees(open)[0]!;
    cut(g, 'stump');
    open.refresh();
    expect(trees(open)).toHaveLength(0);
    g.emit('timber.tree', { gone: [ID] });
    open.refresh();
    expect(trees(open)[0]!.parts).toEqual(was.parts);
  });

  it('looks the same to everyone, and after loading', () => {
    const { g, open } = start();
    cut(g, 'down');
    open.refresh();
    const again = Game.load(content, g.save()).game;
    const other = new OpenWorld(again.world);
    other.refresh();
    const seen = (game: Game, o: OpenWorld) => cutTreeParts(game, o, cutTrees(game.world)[ID]!);
    expect(seen(again, other)).toEqual(seen(g, open));
  });

  it('is in the way where it lies, until it is sawn up', () => {
    const { g, open } = start();
    const long = (stage: CutTree['stage']) => {
      cut(g, stage);
      return cutTreesAround(g, open, OAK.x, OAK.z, new Set()).solid.reduce((m, b) => Math.max(m, b.maxX - OAK.x), 0);
    };
    expect(long('down')).toBeGreaterThan(3.5);
    expect(long('stump')).toBeLessThan(0.6);
  });
});

describe('falling', () => {
  it('starts slowly, ends flat, and nothing goes into the ground', () => {
    const { g, open } = start();
    const parts = trees(open)[0]!.parts;
    expect(fallAngle(0)).toBe(0);
    expect(fallAngle(FALL_S / 3)).toBeLessThan(0.4);
    expect(fallAngle(FALL_S)).toBeCloseTo(Math.PI / 2, 3);
    for (const e of [0, 1, 2, 3, 4, 5, 6, 7])
      for (const t of [0.4, 1.2, 1.8, FALL_S])
        for (const p of tipped(parts, treeWay(e), fallAngle(t), 0.4)) {
          expect(p.h).toBeGreaterThan(0);
          expect(p.y).toBeGreaterThan(p.s === 'leaves' ? -p.h * 0.3 : -0.001);
        }
  });

  it('is offered only toward where there is nothing to hit', () => {
    const { open } = start();
    const w = open.near(0, 0, 400).flatMap((c) => c.objects.filter((o) => isTree(o)));
    const by = (o: { x: number; z: number }) => waysDown(open, { x: o.x, z: o.z, h: 7 }).clear;
    for (const o of w.slice(0, 120)) {
      const bits = by(o);
      for (let e = 0; e < 8; e++)
        if (bits & (1 << e))
          for (let d = 1; d < 7; d += 0.9) expect(open.landingOn(o.x + Math.sin(treeWay(e)) * d, o.z + Math.cos(treeWay(e)) * d)).toBeNull();
    }
  });
});

describe('standing at one', () => {
  it('finds a standing tree beside somebody, and a trunk all along its length', () => {
    const { g, open } = start();
    const me = { x: OAK.x, z: OAK.z + 1 };
    expect(treeNear(g, open, me, 1.6, false)).toMatchObject({ id: ID, kind: 'oak' });
    expect(treeNear(g, open, { x: OAK.x, z: OAK.z + 2.4 }, 1.6, true)).toBeNull();
    expect(treeNear(g, open, me, 1.6, true)).toMatchObject({ id: ID, kind: 'oak' });
    cut(g, 'down');
    open.refresh();
    expect(treeNear(g, open, { x: OAK.x + 4, z: OAK.z + 1 }, 1.6, false)).toMatchObject({ id: ID });
    expect(treeNear(g, open, { x: OAK.x - 4, z: OAK.z + 1 }, 1.6, false)).toBeNull();
  });

  it('is worked with a tool that stays in both hands', () => {
    const hand = { x: 1, y: 1, z: 1 };
    for (const motion of Object.keys(STROKE)) {
      expect(hasTool(motion)).toBe(true);
      for (let t = 0; t < 2; t += 0.13) {
        const rods = toolRods(motion, t, hand, 0.7);
        expect(rods.length).toBeGreaterThan(2);
        for (const r of rods) for (const p of [r.a, r.b]) expect(Math.hypot(p.x - 1, p.y - 1, p.z - 1)).toBeLessThan(0.9);
        const other = otherHand(motion, t, hand, 0.7);
        if (other) expect(Math.hypot(other.x - 1, other.y - 1, other.z - 1)).toBeLessThan(0.4);
      }
    }
    expect(hasTool('petting')).toBe(false);
  });
});
