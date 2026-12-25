import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  cutTrees,
  DEFAULT_MODS,
  modsForSetting,
  setWorldPosition,
  spotId,
  treesHere,
  treeId,
  treeToken,
  treeWay,
  worldPositionOf,
  type CutTree,
} from '@lifesim/bundled';
import { boughsOf, trunkAt, without } from '../src/lib/world/boughs';
import { cutTreeParts, treeNear, waysDown } from '../src/lib/world/cut-trees';
import { interactablesNear } from '../src/lib/world/interactables';
import { isTree, OpenWorld, type OutdoorObject } from '../src/lib/world/open-world';
import { buildProp, DEFAULT_PROP_COLORS, type PropKind } from '../src/lib/world/prop-parts';
import { seasonalParts } from '../src/lib/world/seasonal';
import { recordWorldPosition, WorldController, type WorldMoveInput } from '../src/lib/world/world-controller';
import { roofAt } from '../src/lib/world/broken-things';

const old = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (content = old, scenario = 'aldermere.cottage') => {
  const g = Game.create(content, scenario, { seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  g.setStats(g.player.id, { 'need.energy': 90 });
  g.setOption('timber.falls', false);
  const open = new OpenWorld(g.world);
  open.refresh();
  return { g, open };
};
const oakOf = (open: OpenWorld) =>
  open.near(480, 40, 120).flatMap((c) => c.objects.filter((o) => o.kind === 'oak' && waysDown(open, { x: o.x, z: o.z, h: 7 }).clear === 255))[0]!;
const at = (g: Game, o: { x: number; z: number }) => {
  setWorldPosition(g, { place: g.player.location, room: null, x: o.x, z: o.z + 0.7, yaw: Math.PI });
  return new WorldController(g);
};
const run = (ctrl: WorldController, seconds: number, input: WorldMoveInput = {}) => {
  for (let t = 0; t < seconds; t += 1 / 30) ctrl.step(1 / 30, input);
};

describe('the boughs of a tree', () => {
  it('are counted the same way in every season', () => {
    for (const kind of ['oak', 'tree', 'birch', 'pine', 'dead-tree'] as PropKind[])
      for (let seed = 1; seed < 12; seed++) {
        const parts = buildProp(kind, 0.7, 0.7, DEFAULT_PROP_COLORS, seed);
        const says = (list: typeof parts) => boughsOf(list).map(({ n, y, eighth, thick }) => ({ n, y, eighth, thick }));
        const all = says(parts);
        expect(all.length, kind).toBeGreaterThan(1);
        for (const season of ['spring', 'summer', 'autumn', 'winter'] as const)
          for (const snow of [false, true]) expect(says(seasonalParts(kind, `t${seed}`, parts, { season, snow } as never))).toEqual(all);
      }
  });

  it('take their leaves with them, and leave a stub', () => {
    const parts = buildProp('oak', 0.7, 0.7, DEFAULT_PROP_COLORS, 3);
    const leaves = (list: typeof parts) => list.filter((p) => p.s === 'leaves').length;
    const less = without(parts, 0b101);
    expect(leaves(less)).toBe(leaves(parts) - 2);
    expect(without(parts, 0)).toEqual(parts);
    // The trunk is still there to climb.
    expect(trunkAt(less, 1.5)).toEqual(trunkAt(parts, 1.5));
  });

  it('reach the game with everything it needs to know', () => {
    const { g, open } = start();
    const o = oakOf(open);
    const t = treeNear(g, open, { x: o.x, z: o.z + 0.7 }, 1.3, true)!;
    setWorldPosition(g, { place: g.player.location, room: null, x: o.x, z: o.z + 1, yaw: 0, beside: [t.token] });
    const [seen] = treesHere(g, g.player.id);
    expect(seen!.boughs).toHaveLength(boughsOf(o.parts).length);
    expect(treeToken(seen!)).toBe(t.token);
  });
});

describe('up a tree', () => {
  it('goes hand over hand, stops at the top, and comes down again', () => {
    const { g, open } = start();
    const o = oakOf(open);
    const ctrl = at(g, o);
    expect(ctrl.climbTree(treeId(o.x, o.z))).toBe(true);
    run(ctrl, 1, { ahead: 1 });
    const some = ctrl.inTree!.up;
    expect(some).toBeGreaterThan(0.6);
    expect(ctrl.getPlayer().motion).toBe('climbing');
    expect(ctrl.getPlayer().y).toBeCloseTo(ctrl.groundAt(o.x, o.z) + some, 3);
    run(ctrl, 0.5);
    expect(ctrl.getPlayer().motion).toBe('perched');
    // Which way the camera or the walking keys point is all the same.
    run(ctrl, 12, { ahead: 1, moveX: 1 });
    expect(ctrl.inTree!.up).toBe(ctrl.inTree!.top);
    expect(Math.hypot(ctrl.getPlayer().x - o.x, ctrl.getPlayer().z - o.z)).toBeLessThan(1);
    expect(ctrl.takeClimbed()).toMatchObject({ kind: 'oak' });
    run(ctrl, 12, { rise: -1 });
    expect(ctrl.inTree).toBeNull();
    expect(ctrl.getPlayer().y).toBeCloseTo(ctrl.groundAt(ctrl.getPlayer().x, ctrl.getPlayer().z), 1);
    // And can walk off.
    const from = { ...ctrl.getPlayer() };
    run(ctrl, 1, { moveZ: 1 });
    expect(ctrl.getPlayer().z - from.z).toBeGreaterThan(0.5);
  });

  it('is saved, and they are still up there after loading', () => {
    const { g, open } = start();
    const o = oakOf(open);
    const ctrl = at(g, o);
    ctrl.climbTree(treeId(o.x, o.z));
    ctrl.climbBy(2);
    run(ctrl, 4);
    recordWorldPosition(g);
    const up = ctrl.inTree!.up;
    expect(up).toBeCloseTo(2.12, 1);
    expect(worldPositionOf(g.world)).toMatchObject({ tree: treeId(o.x, o.z) });
    const again = new WorldController(Game.load(old, g.save()).game);
    run(again, 0.5);
    expect(again.inTree!.up).toBeCloseTo(up, 1);
  });

  it('ends on the ground for whoever loses their hold, and on the rope for whoever has one', () => {
    const { g, open } = start();
    const o = oakOf(open);
    const ctrl = at(g, o);
    ctrl.climbTree(treeId(o.x, o.z));
    run(ctrl, 5, { ahead: 1 });
    const { up } = ctrl.inTree!;
    ctrl.loseHold(true);
    run(ctrl, 0.2, { ahead: 1 });
    expect(ctrl.inTree!.up).toBeLessThan(up - 0.4);
    ctrl.loseHold(false);
    expect(ctrl.inTree).toBeNull();
    run(ctrl, 1.2);
    expect(ctrl.getPlayer()).toMatchObject({ posture: 'lie', motion: 'fallen' });
    expect(ctrl.getPlayer().y).toBeCloseTo(ctrl.groundAt(ctrl.getPlayer().x, ctrl.getPlayer().z), 1);
    run(ctrl, 3);
    expect(ctrl.getPlayer().posture).toBe('stand');
  });

  it('offers to climb without a tool, and only the tree while they are in it', () => {
    const { g, open } = start();
    const o = oakOf(open);
    const ctrl = at(g, o);
    const tree = () => interactablesNear(g, ctrl).find((i) => i.kind === 'tree');
    expect(tree()!.verb).toBe('Climb it');
    ctrl.climbTree(treeId(o.x, o.z));
    run(ctrl, 2, { ahead: 1 });
    expect(interactablesNear(g, ctrl).map((i) => i.verb)).toEqual(['Climb down']);
    g.give(g.player.id, 'bow-saw', 1);
    expect(tree()!.verb).toBe('Cut a bough');
  });
});

describe('what a tree comes down on', () => {
  const { g, open } = start(city, 'city.new-in-town');
  const trees = open.near(0, 0, 220).flatMap((c) => c.objects.filter((o) => isTree(o)));
  const all = trees.map((o) => ({ o, ways: waysDown(open, { x: o.x, z: o.z, h: 6 }) }));
  const find = (what: string) => all.flatMap(({ o, ways }) => ways.hits.filter((h) => h.what === what).map((h) => ({ o, h })))[0]!;

  it('is known for every way it can go, and no way is both', () => {
    expect(all.length).toBeGreaterThan(20);
    for (const { ways } of all) for (const h of ways.hits) expect(ways.clear & (1 << h.eighth)).toBe(0);
    for (const what of ['road', 'roof', 'thing']) expect(find(what), what).toBeTruthy();
  });

  it('is broken for everybody from then on, until it is mended', () => {
    const { h } = find('roof');
    const house = () =>
      open
        .near(h.x, h.z, 5)
        .flatMap((c) => c.objects)
        .find((o: OutdoorObject) => o.kind === 'building' && o.x === h.x && o.z === h.z)!;
    const whole = house();
    const id = spotId(h.x, h.z);
    g.emit('world.broken', {
      broken: {
        id,
        what: 'roof',
        name: 'a roof',
        x: h.x,
        z: h.z,
        at: g.world.time,
        worth: 100,
        way: treeWay(h.eighth),
        hit: { x: h.x, z: h.z, y: h.up },
      },
    });
    open.refresh();
    expect(house().parts.length).toBeGreaterThan(whole.parts.length + 10);
    expect(house().id).not.toBe(whole.id);
    g.emit('world.broken', { mended: [id] });
    open.refresh();
    expect(house().parts).toEqual(whole.parts);
  });

  it('is broken where the house is, and covered up half a day later', () => {
    const { h } = find('roof');
    const id = spotId(h.x, h.z);
    const house = () => open.near(h.x, h.z, 5).flatMap((c) => c.objects).find((o: OutdoorObject) => o.kind === 'building' && o.x === h.x && o.z === h.z)!; // prettier-ignore
    const whole = house();
    const n = whole.parts.length;
    for (const y of [whole.h, 3]) {
      const way = treeWay(h.eighth);
      const at = { x: h.x - Math.sin(way) * whole.w, z: h.z - Math.cos(way) * whole.d, y };
      g.emit('world.broken', { broken: { id, what: 'roof', name: 'a roof', x: h.x, z: h.z, at: g.world.time + y, worth: 100, way, hit: at } });
      open.refresh();
      // Nothing hangs in the air beside it: only the bits on the ground lie outside.
      for (const p of house()
        .parts.slice(n)
        .filter((q) => q.y > 0.1)) {
        expect(Math.abs(p.x)).toBeLessThan(whole.w / 2 + 0.3);
        expect(Math.abs(p.z)).toBeLessThan(whole.d / 2 + 0.3);
        if (y > 3) expect(p.y + p.h).toBeGreaterThan(roofAt(whole.parts, p.x, p.z).y - 0.5);
        else expect(p.y).toBeLessThan(4);
      }
      const torn = house().parts.length;
      g.world.time += 800;
      open.refresh();
      expect(house().parts.length).not.toBe(torn);
      g.world.time -= 800;
    }
    g.emit('world.broken', { mended: [id] });
    open.refresh();
    expect(house().parts).toEqual(whole.parts);
  });

  it('lets people walk over what is left of a lamp post', () => {
    const { h } = find('thing');
    expect(open.blocked(h.x, h.z, 0.2)).toBe(true);
    g.emit('world.broken', { broken: { id: spotId(h.x, h.z), what: 'thing', name: 'it', x: h.x, z: h.z, at: g.world.time, worth: 100, way: 1 } });
    open.refresh();
    expect(open.blocked(h.x, h.z, 0.2)).toBe(false);
    const left = open
      .near(h.x, h.z, 3)
      .flatMap((c) => c.objects)
      .find((o) => o.x === h.x && o.z === h.z)!;
    expect(left.parts.some((p) => p.glow)).toBe(false);
    expect(left.h).toBeLessThan(1);
  });

  it('holds it up', () => {
    const { o, h } = find('roof');
    const t: CutTree = { id: treeId(o.x, o.z), kind: o.kind, x: o.x, z: o.z, h: 6, full: 6, stage: 'down', way: treeWay(h.eighth), at: g.world.time };
    const tall = (rest?: number) => Math.max(...cutTreeParts(g, open, { ...t, ...(rest ? { rest } : {}) }).things.map((q) => q.h));
    expect(tall(0.7)).toBeGreaterThan(tall() + 1);
    expect(cutTrees(g.world)).toEqual({});
  });
});

describe('a tree on its way down', () => {
  it('breaks nothing until it has landed', () => {
    const { g, open } = start();
    const o = oakOf(open);
    const ctrl = at(g, o);
    run(ctrl, 0.1);
    ctrl.getLooseThings();
    const view = ctrl.getOpenWorld();
    const house = view
      .near(o.x, o.z, 400)
      .flatMap((c) => c.objects)
      .find((q) => q.kind === 'building')!;
    const parts = () => view.chunkAt(house.x, house.z).objects.find((q) => q.x === house.x && q.z === house.z)!.parts.length;
    const tree = { id: treeId(o.x, o.z), kind: 'oak', x: o.x, z: o.z, h: 6, full: 6, way: 0, at: g.world.time };
    g.emit('timber.tree', { tree: { ...tree, stage: 'notched' } });
    ctrl.getLooseThings();
    view.refresh();
    const whole = parts();
    g.emit('timber.tree', { tree: { ...tree, stage: 'down' } });
    g.emit('world.broken', {
      broken: { id: spotId(house.x, house.z), what: 'roof', name: 'a roof', x: house.x, z: house.z, at: g.world.time, worth: 100 },
    });
    const step = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) {
        ctrl.step(0.1, {});
        ctrl.getLooseThings();
        view.refresh();
      }
    };
    step(1);
    expect(parts()).toBe(whole);
    step(3);
    expect(parts()).toBeGreaterThan(whole);
  });
});
