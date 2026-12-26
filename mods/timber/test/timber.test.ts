import { describe, expect, it } from 'vitest';
import { Game, loadMods, WorldHost, type Content } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { readyStyle, styleById, styleTrouble, weaponOf } from '@lifesim/mod-combat';
import { chargeOf, cutIn, groundPiles, owedBy, setCharge, setWorldPosition } from '@lifesim/mod-core-life';
import { faultsOf } from '@lifesim/mod-power';
import {
  cutTrees,
  FELLING,
  galeToken,
  girthOf,
  grownBack,
  logsIn,
  minutesOn,
  soilToken,
  toolFor,
  treeToken,
  under,
  wayOf,
  type CutTree,
} from '../src/index';

const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const life = (c: Content = content, scenario = 'aldermere.cottage', seed = 5) =>
  Game.create(c, scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const OAK = { kind: 'oak', x: 230.1, z: -60.4, h: 6, clear: 255, standing: 'wild' as const };
const ID = '2301:-604';
/** South of the tree, looking at it. */
const stand = (g: Game, beside: string[], at = { x: OAK.x, z: OAK.z + 1 }) =>
  setWorldPosition(g, { place: g.player.location, room: null, ...at, yaw: Math.PI, beside });
const does = (g: Game, action: string, variant = '') => g.options(g.player.id, { action }).find((o) => (o.variant ?? '').startsWith(variant));
const go = (g: Game, action: string, variant = '') => {
  g.setStats(g.player.id, { 'need.energy': 90 });
  const o = does(g, action, variant);
  expect(o?.enabled, `${action}: ${o?.reason}`).toBe(true);
  const res = g.perform(o!.key);
  expect(res.ok, res.reason).toBe(true);
};
const tree = (g: Game): CutTree => cutTrees(g.world)[ID]!;
const felled = (g: Game) => {
  stand(g, [treeToken(OAK)]);
  go(g, 'timber.notch', `${ID}/4`);
  go(g, 'timber.fell', ID);
};

describe('felling', () => {
  it('takes a tool, and is only offered beside a tree', () => {
    const g = life();
    expect(does(g, 'timber.notch')).toBeUndefined();
    stand(g, [treeToken(OAK)]);
    expect(does(g, 'timber.notch')!.reason).toMatch(/axe or a saw/);
    g.give(g.player.id, 'axe', 1);
    expect(does(g, 'timber.notch')!.enabled).toBe(true);
  });

  it('goes from standing to logs, sticks and a stump, a step at a time', () => {
    const g = life();
    g.give(g.player.id, 'axe', 1);
    g.give(g.player.id, 'bow-saw', 1);
    felled(g);
    expect(tree(g).stage).toBe('down');
    // North, away from where they stood.
    expect(Math.cos(tree(g).way!)).toBeLessThan(-0.7);
    go(g, 'timber.limb', ID);
    expect(g.has(g.player.id, 'sticks')).toBeGreaterThan(0);
    const n = logsIn(tree(g));
    go(g, 'timber.buck', ID);
    expect(tree(g).stage).toBe('stump');
    const pile = groundPiles(g).find((p) => p.items.some((i) => i.id === 'log'))!;
    expect(pile.items[0]!.qty).toBe(n);
    expect(pile.room).toBeNull();
    // They are worked where they lie.
    go(g, 'timber.split', '1');
    expect(g.has(g.player.id, 'firewood')).toBe(6);
    expect(groundPiles(g).find((p) => p.id === pile.id)!.items[0]!.qty).toBe(n - 1);
    go(g, 'timber.planks', 'all');
    expect(g.has(g.player.id, 'planks')).toBe((n - 1) * 4);
    expect(g.has(g.player.id, 'log')).toBe(0);
    expect(groundPiles(g).some((p) => p.id === pile.id)).toBe(false);
    expect(g.stat(g.player.id, FELLING)).toBeGreaterThan(3);
  });

  it('waits for a friend to get out from under it, but not for one who has gone home', () => {
    const host = WorldHost.begin(content, 'aldermere.cottage', { name: 'Alex', pronouns: 'they', age: 25 }, { seed: 5 });
    const g = host.game;
    const [me, sam] = [g.player.id, host.join({ name: 'Sam', pronouns: 'she', age: 30 })];
    host.enter(me);
    host.enter(sam);
    const north = { place: g.char(sam).location, room: null, x: OAK.x, z: OAK.z - 4, yaw: 0 };
    g.sit(sam);
    setWorldPosition(g, north);
    g.sit(me);
    g.give(me, 'axe', 1);
    stand(g, [treeToken(OAK)]);
    go(g, 'timber.notch', `${ID}/4`);
    expect(does(g, 'timber.fell', ID)!.reason).toMatch(/^Sam is standing/);
    host.leave(sam);
    expect(does(g, 'timber.fell', ID)!.enabled).toBe(true);
  });

  it('goes only where nothing is in the way, and never onto anybody', () => {
    const g = life();
    g.give(g.player.id, 'axe', 1);
    stand(g, [treeToken({ ...OAK, clear: 1 << 4 })]);
    expect(g.options(g.player.id, { action: 'timber.notch' }).map((o) => o.variant)).toEqual([`${ID}/4`]);
    stand(g, [treeToken({ ...OAK, clear: 0 })]);
    expect(does(g, 'timber.notch')?.enabled ?? false).toBe(false);
    stand(g, [treeToken(OAK)]);
    go(g, 'timber.notch', `${ID}/4`);
    stand(g, [treeToken(OAK)], { x: OAK.x, z: OAK.z - 3 });
    expect(does(g, 'timber.fell', ID)!.reason).toMatch(/standing where it will come down/);
    for (let seed = 0; seed < 25; seed++) {
      const h = life(content, 'aldermere.cottage', seed);
      h.give(h.player.id, 'axe', 1);
      stand(h, [treeToken({ ...OAK, clear: 1 << 4 })]);
      go(h, 'timber.notch', `${ID}/4`);
      go(h, 'timber.fell', ID);
      expect(Math.abs(tree(h).way! - Math.PI)).toBeLessThan(Math.PI / 8 + 0.001);
      expect(under(OAK, tree(h).way!, { x: OAK.x, z: OAK.z + 1 })).toBe(false);
    }
  });

  it('leaves the town’s trees alone, unless there is no town left', () => {
    const g = life();
    g.setOption('timber.damage', false);
    g.give(g.player.id, 'axe', 1);
    stand(g, [treeToken({ ...OAK, standing: 'town' })]);
    expect(does(g, 'timber.notch')!.reason).toMatch(/belongs to the town/);
    g.emit('flag.set', { key: 'worldKit', value: 'ruined' });
    expect(does(g, 'timber.notch')!.enabled).toBe(true);
  });

  it('is quicker with a chainsaw, with practice and in softer wood', () => {
    const g = life();
    const me = g.player.id;
    g.give(me, 'axe', 1);
    const by = (work: number) => minutesOn(g, me, 'fell', work);
    const slow = by(60);
    g.setStats(me, { [FELLING]: 100 });
    expect(by(60)).toBeLessThan(slow);
    g.give(me, 'chainsaw', 1);
    expect(by(60)).toBeLessThan(slow / 3);
    expect(girthOf(OAK)).toBeGreaterThan(girthOf({ kind: 'birch', h: 6 }));
  });
});

describe('afterwards', () => {
  const stumped = (kind = 'oak') => {
    const g = life();
    const t: CutTree = { id: ID, kind, x: OAK.x, z: OAK.z, h: 6, full: 6, stage: 'stump', at: g.world.time };
    g.emit('timber.tree', { tree: t });
    return g;
  };
  it('grows back by itself, and is then a tree like any other', () => {
    const g = stumped();
    expect(grownBack(g.world, tree(g))).toBeNull();
    g.world.time += 20 * 1440;
    expect(grownBack(g.world, tree(g))).toBeGreaterThan(0.3);
    expect(grownBack(g.world, tree(g))).toBeLessThan(0.6);
    g.world.time += 21 * 1440;
    expect(grownBack(g.world, tree(g))).toBe(1);
    g.advance(1440);
    expect(tree(g)).toBeUndefined();
  });

  it('or not, if the world says so, until somebody plants one', () => {
    const g = stumped('pine');
    g.setOption('timber.regrowth', 'never');
    g.world.time += 4000 * 1440;
    expect(grownBack(g.world, tree(g))).toBeNull();
    stand(g, [treeToken({ ...OAK, kind: 'pine' })]);
    g.give(g.player.id, 'sapling-birch', 1);
    go(g, 'timber.plant', 'sapling-birch');
    expect(tree(g)).toMatchObject({ kind: 'birch', stage: 'young', planted: true });
    g.world.time += 35 * 1440;
    g.advance(1440);
    // One that only stands there because somebody planted it is kept.
    expect(grownBack(g.world, tree(g))).toBe(1);
  });

  it('a sapling can go into open ground', () => {
    const g = life();
    g.give(g.player.id, 'sapling-oak', 1);
    stand(g, []);
    expect(does(g, 'timber.plant')).toBeUndefined();
    stand(g, [soilToken(12.3, 45.6)]);
    go(g, 'timber.plant');
    expect(cutTrees(g.world)['123:456']).toMatchObject({ kind: 'oak', stage: 'young' });
    expect(g.has(g.player.id, 'sapling-oak')).toBe(0);
  });

  it('is saved, and replays to the same', () => {
    const g = life();
    g.give(g.player.id, 'axe', 1);
    felled(g);
    const back = Game.load(content, JSON.parse(JSON.stringify(g.save()))).game;
    expect(cutTrees(back.world)).toEqual(cutTrees(g.world));
    const { world, unknown } = Game.replay(content, g.log);
    expect(unknown).toEqual([]);
    expect(cutTrees(world)).toEqual(cutTrees(g.world));
  });

  it('every eighth of a turn is told apart', () => expect(new Set(Array.from({ length: 8 }, (_, i) => wayOf(i))).size).toBe(8));
});

describe('without a wood to walk into', () => {
  it('there is a fallen tree to cut up once a day', () => {
    const g = life();
    const me = g.player.id;
    g.emit('move', { who: me, to: 'withybrook.spinney' });
    expect(does(g, 'timber.windfall')).toBeUndefined();
    g.give(me, 'axe', 1);
    go(g, 'timber.windfall');
    expect(g.has(me, 'firewood')).toBe(6);
    expect(does(g, 'timber.windfall')!.reason).toMatch(/today/);
    g.advance(1440);
    g.setStats(me, { 'need.energy': 90 });
    expect(does(g, 'timber.windfall')!.enabled).toBe(true);
  });
});

describe('an axe in a fight', () => {
  it('is a way of fighting for whoever has one, and only a lent wooden one in a training yard', () => {
    const g = life();
    const me = g.player.id;
    const style = styleById(g, 'axe');
    expect(style.id).toBe('axe');
    expect(styleTrouble(g, me, style, true)).toMatch(/nothing to fight/);
    g.give(me, 'axe', 1);
    expect(styleTrouble(g, me, style, true)).toBeNull();
    expect(readyStyle(g, me, true, style).weapon).toBe('axe');
    expect(weaponOf(g, readyStyle(g, me, false, style).weapon)!.practice).toBe(true);
  });
});

describe('trees and power lines', () => {
  const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const born = (often = 'never', damage = true) =>
    Game.create(city, 'city.new-in-town', {
      seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'power.cuts': often, 'timber.damage': damage },
    }); // prettier-ignore
  const LINE = { eighth: 4, what: 'line' as const, x: OAK.x, z: OAK.z - 3, far: 3, up: 6, ref: 'mains:riverside' };

  it('brings the line down with the tree, puts the street in the dark and sends a bill', () => {
    const g = born();
    g.advance(30);
    g.give(g.player.id, 'axe', 1);
    stand(g, [treeToken({ ...OAK, clear: 0, hits: [LINE] })]);
    expect(does(g, 'timber.notch', `${ID}/4`)!.label).toMatch(/power line/);
    felledOnto(g);
    expect(faultsOf(g.world)).toMatchObject([
      { id: 'mains:riverside', cause: 'tree', by: g.player.id },
      { id: 'cable:riverside', cause: 'tree', by: g.player.id },
    ]);
    expect(cutIn(g.world, 'riverside')).toBeTruthy();
    expect(owedBy(g, g.player.id).some((b) => /power line/.test(b.name))).toBe(true);
  });
  const felledOnto = (g: Game) => {
    g.setStats(g.player.id, { [FELLING]: 100 });
    go(g, 'timber.notch', `${ID}/4`);
    go(g, 'timber.fell', ID);
  };

  const gale = (g: Game, hours: number, storm = true) => {
    for (let i = 0; i < hours * 4; i++) {
      g.setFlag(undefined, 'weather', { id: 'rain', label: 'Storm', line: '', ...(storm ? { storm } : {}) });
      stand(g, [galeToken({ ...OAK, kind: 'dead-tree', clear: 1 << 2, hits: [LINE] })], { x: OAK.x + 30, z: OAK.z });
      g.advance(15);
    }
  };
  it('lets a gale do it too, and nobody is asked to pay', () => {
    const g = born();
    gale(g, 60);
    const down = tree(g);
    expect(down.stage).toBe('down');
    expect(down.by).toBeUndefined();
    expect([2, 4]).toContain(Math.round((down.way ?? 0) / (Math.PI / 4)));
    expect(owedBy(g, g.player.id)).toEqual([]);
    expect(Game.replay(city, g.log).world.flags.timber).toEqual(g.world.flags.timber);
  });
  it('needs a gale for that, and the setting', () => {
    const calm = born();
    gale(calm, 60, false);
    expect(cutTrees(calm.world)).toEqual({});
    const safe = born('never', false);
    gale(safe, 60);
    expect(cutTrees(safe.world)).toEqual({});
  });
});

describe('an electric chainsaw', () => {
  it('is as quick as petrol until the battery is empty', () => {
    const g = life();
    const me = g.player.id;
    g.give(me, 'electric-chainsaw', 1);
    stand(g, [treeToken(OAK)]);
    expect(toolFor(g, me, 'fell')).toMatchObject({ tool: 'chainsaw' });
    go(g, 'timber.notch', `${ID}/4`);
    expect(chargeOf(g, me, 'electric-chainsaw')).toBeLessThan(100);
    setCharge(g, me, 'electric-chainsaw', 0);
    expect(toolFor(g, me, 'fell')).toBeNull();
    g.give(me, 'chainsaw', 1);
    expect(toolFor(g, me, 'fell')).toMatchObject({ tool: 'chainsaw' });
  });
});
