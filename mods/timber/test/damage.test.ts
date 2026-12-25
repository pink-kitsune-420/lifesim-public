import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { chargeOf } from '@lifesim/mod-combat';
import { brokenThings, groundPiles, medicalStateOf, owedBy, setWorldPosition, worldPositionOf } from '@lifesim/mod-core-life';
import { rideCheck, vehicleFor, vehiclesOf } from '@lifesim/mod-transport';
import { climbed, climbReason, cutTrees, fellFrom, healed, slipChance, sticksIn, treesHere, treeToken, type Bough, type Hit } from '../src/index';

const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const old = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const life = (seed = 5, content = city, scenario = 'city.new-in-town') =>
  Game.create(content, scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const BOUGHS: Bough[] = [
  { n: 0, y: 1.9, eighth: 4, thick: 24 },
  { n: 1, y: 2.1, eighth: 0, thick: 10 },
  { n: 2, y: 3.4, eighth: 2, thick: 18 },
];
const OAK = { kind: 'oak', x: 230.1, z: -60.4, h: 6, clear: 0, standing: 'wild' as const, boughs: BOUGHS };
const ID = '2301:-604';
const NORTH = 4;
const stand = (g: Game, beside: string[], more: object = {}) =>
  setWorldPosition(g, { place: g.player.location, room: null, x: OAK.x, z: OAK.z + 1, yaw: Math.PI, beside, ...more });
const does = (g: Game, action: string, variant = '') => g.options(g.player.id, { action }).find((o) => (o.variant ?? '').startsWith(variant));
const go = (g: Game, action: string, variant = '') => {
  g.setStats(g.player.id, { 'need.energy': 90 });
  const o = does(g, action, variant);
  expect(o?.enabled, `${action}: ${o?.reason}`).toBe(true);
  const res = g.perform(o!.key);
  expect(res.ok, res.reason).toBe(true);
  return o!;
};
const hit = (what: Hit['what'], more: Partial<Hit> = {}): Hit => ({
  eighth: NORTH,
  what,
  x: 230,
  z: -65,
  far: 4,
  up: what === 'roof' ? 2.6 : what === 'car' ? 0.9 : 0,
  ...more,
});
const fell = (g: Game, hits: Hit[], more: object = {}) => {
  g.give(g.player.id, 'axe', 1);
  stand(g, [treeToken({ ...OAK, hits, ...more })]);
  const notch = go(g, 'timber.notch', `${ID}/${NORTH}`);
  const down = go(g, 'timber.fell', ID);
  return { notch, down };
};
const shop = (g: Game): Id => Object.values(g.world.places).find((p) => p.public && p.id !== g.player.homeId)!.id;

describe('a tree that comes down on something', () => {
  it('says so first, breaks it, and has to be paid for', () => {
    const g = life();
    const place = shop(g);
    const { notch, down } = fell(g, [hit('road'), hit('roof', { place })]);
    expect(notch.label).toContain(`onto ${g.place(place).name} and the road`);
    expect(notch.description).toMatch(/pay/);
    expect(down.label).toContain(`onto ${g.place(place).name}`);
    expect(cutTrees(g.world)[ID]).toMatchObject({ stage: 'down', blocks: true });
    // It is held up by what it landed on.
    expect(cutTrees(g.world)[ID]!.rest).toBeCloseTo(Math.atan2(4, 2.24), 1);
    const [roof] = owedBy(g, g.player.id);
    expect(roof).toMatchObject({ what: 'roof', place, by: g.player.id });
    g.setStats(g.player.id, { money: roof!.owed! - 1 });
    expect(does(g, 'core-life.damages')!.reason).toMatch(/afford/);
    g.setStats(g.player.id, { money: roof!.owed! + 10 });
    go(g, 'core-life.damages');
    expect(g.stat(g.player.id, 'money')).toBeCloseTo(10);
    expect(owedBy(g, g.player.id)).toEqual([]);
    // Paid for is not mended: that takes a few days.
    expect(Object.keys(brokenThings(g.world))).toHaveLength(1);
    g.advance(5 * 1440);
    expect(Object.keys(brokenThings(g.world))).toHaveLength(0);
  });

  it('ends with the keepers of the peace if it isn’t', () => {
    const g = life();
    fell(g, [hit('car')]);
    const { owed } = owedBy(g, g.player.id)[0]!;
    g.advance(3 * 1440 + 120);
    expect(owedBy(g, g.player.id).filter((b) => b.what === 'car')).toEqual([]);
    expect(chargeOf(g, g.player.id)!.fine).toBeGreaterThan(owed!);
  });

  it('shuts a road until it is sawn up, by them or by somebody else', () => {
    const g = life();
    fell(g, [hit('road')]);
    expect(owedBy(g, g.player.id)).toEqual([]);
    g.advance(8 * 60);
    expect(cutTrees(g.world)[ID]).toMatchObject({ stage: 'stump' });
    expect(cutTrees(g.world)[ID]!.blocks).toBeUndefined();
    expect(owedBy(g, g.player.id)[0]!.name).toBe('clearing your tree away');

    const h = life();
    fell(h, [hit('road')]);
    go(h, 'timber.limb', ID);
    expect(cutTrees(h.world)[ID]!.blocks).toBe(true);
    go(h, 'timber.buck', ID);
    h.advance(24 * 60);
    expect(owedBy(h, h.player.id)).toEqual([]);
  });

  it('leaves their own car where it is until it is mended', () => {
    const g = life();
    const me = g.player.id;
    g.setFlag(me, 'drivingLicence', true);
    g.setFlag(me, 'vehicles', [{ uid: 'v1', kind: 'car', at: g.player.location }] as never);
    expect(vehicleFor(g, me, 'car')).toMatchObject({ vehicle: { uid: 'v1' } });
    const { notch } = fell(g, [hit('mine', { ref: 'v1' })]);
    expect(notch.label).toContain('onto your car');
    expect(notch.description).not.toMatch(/pay/);
    expect(vehiclesOf(g, me)[0]!.broken!.worth).toBeGreaterThan(0);
    expect(vehicleFor(g, me, 'car')).toMatch(/until it has been mended/);
    expect(rideCheck(g, me, 'car')).toBe(true);
    g.setStats(me, { money: 100_000 });
    go(g, 'transport.mend', 'v1');
    expect(vehicleFor(g, me, 'car')).toMatchObject({ vehicle: { uid: 'v1' } });
  });

  it('can be mended by hand at home, with nobody to pay', () => {
    const g = life();
    const me = g.player.id;
    const home = g.player.homeId!;
    fell(g, [hit('roof', { place: home })]);
    expect(owedBy(g, me)).toEqual([]);
    g.emit('move', { who: me, to: home });
    g.advance(10 * 1440);
    expect(Object.values(brokenThings(g.world))[0]).toMatchObject({ what: 'roof', place: home });
    expect(does(g, 'core-life.mend', 'self')!.reason).toMatch(/planks/);
    g.give(me, 'planks', 6);
    go(g, 'core-life.mend', 'self');
    expect(brokenThings(g.world)).toEqual({});
    expect(g.has(me, 'planks')).toBe(0);
  });

  it('costs something for the town’s own trees, and less long ago', () => {
    const g = life();
    fell(g, [], { standing: 'town', clear: 255 });
    const now = owedBy(g, g.player.id)[0]!;
    expect(now.what).toBe('tree');
    const h = life(5, old, 'aldermere.cottage');
    fell(h, [], { standing: 'town', clear: 255 });
    expect(owedBy(h, h.player.id)[0]!.owed).toBeLessThan(now.owed!);
  });

  it('is not possible at all where the world says so', () => {
    const g = life();
    g.setOption('timber.damage', false);
    g.give(g.player.id, 'axe', 1);
    stand(g, [treeToken({ ...OAK, hits: [hit('road')] })]);
    expect(does(g, 'timber.notch')?.enabled ?? false).toBe(false);
  });

  it('is the same life when it is played again', () => {
    const g = life();
    fell(g, [hit('road'), hit('thing', { ref: 'street-lamp' })]);
    g.advance(4 * 1440);
    expect(Game.replay(city, g.log).world.flags).toEqual(g.world.flags);
  });
});

describe('boughs', () => {
  it('come off one at a time, the low ones from the ground', () => {
    const g = life();
    g.give(g.player.id, 'bow-saw', 1);
    stand(g, [treeToken(OAK)]);
    const all = g.options(g.player.id, { action: 'timber.prune' });
    expect(all.map((o) => o.variant)).toEqual([`${ID}/0`, `${ID}/1`]);
    expect(all[0]!.label).toContain('on the far side');
    go(g, 'timber.prune', `${ID}/0`);
    expect(cutTrees(g.world)[ID]).toMatchObject({ stage: 'pruned', lost: 1 });
    expect(groundPiles(g)[0]!.items.map((i) => i.id)).toEqual(['firewood']);
    expect(does(g, 'timber.prune', `${ID}/0`)).toBeUndefined();
    // It is still a tree, and can come down like one.
    g.give(g.player.id, 'axe', 1);
    stand(g, [treeToken({ ...OAK, clear: 255 })]);
    go(g, 'timber.notch', `${ID}/${NORTH}`);
    expect(cutTrees(g.world)[ID]).toMatchObject({ stage: 'notched', lost: 1 });
    expect(sticksIn({ ...OAK, lost: 1 })).toBe(sticksIn(OAK) - 1);
  });

  it('are out of reach higher up, until somebody climbs', () => {
    const g = life();
    g.give(g.player.id, 'bow-saw', 1);
    stand(g, [treeToken(OAK)], { up: 2.2, tree: ID });
    expect(worldPositionOf(g.world)!.tree).toBe(ID);
    expect(does(g, 'timber.prune', `${ID}/2`)!.enabled).toBe(true);
    // Nobody fells the tree they are sitting in.
    expect(does(g, 'timber.notch')).toBeUndefined();
    g.give(g.player.id, 'bow-saw', -1);
    g.give(g.player.id, 'chainsaw', 1);
    expect(does(g, 'timber.prune', `${ID}/2`)!.reason).toMatch(/rope/);
    g.give(g.player.id, 'rope', 1);
    expect(does(g, 'timber.prune', `${ID}/2`)!.enabled).toBe(true);
  });

  it('grow again in time', () => {
    const g = life();
    g.give(g.player.id, 'bow-saw', 1);
    stand(g, [treeToken(OAK)]);
    go(g, 'timber.prune', `${ID}/0`);
    expect(healed(g.world, cutTrees(g.world)[ID]!)).toBe(false);
    g.world.time += 60 * 1440;
    g.advance(1440);
    expect(cutTrees(g.world)[ID]).toBeUndefined();
  });
});

describe('climbing', () => {
  const here = (g: Game, more: object = {}) => {
    stand(g, [treeToken({ ...OAK, ...more })]);
    return treesHere(g, g.player.id)[0]!;
  };
  it('needs a bough within reach, or something to do without one', () => {
    const g = life();
    const me = g.player.id;
    expect(climbReason(g, me, here(g))).toBeNull();
    const bare = here(g, { boughs: [BOUGHS[2]!] });
    expect(climbReason(g, me, bare)).toMatch(/out of reach/);
    g.give(me, 'rope', 1);
    expect(climbReason(g, me, bare)).toBeNull();
    expect(climbReason(g, me, here(g, { boughs: [] }))).toMatch(/nothing to hold on to/);
    g.give(me, 'climbing-spikes', 1);
    expect(climbReason(g, me, here(g, { boughs: [] }))).toBeNull();
    g.setStats(me, { 'need.energy': 5 });
    expect(climbReason(g, me, here(g))).toMatch(/tired/);
  });

  it('is safer with practice and with spikes, and worse in dead wood', () => {
    const g = life();
    const me = g.player.id;
    const at = () => slipChance(g, me, OAK);
    const plain = at();
    expect(plain).toBeGreaterThan(0);
    expect(slipChance(g, me, { kind: 'dead-tree' })).toBeGreaterThan(plain);
    g.give(me, 'climbing-spikes', 1);
    expect(at()).toBeLessThan(plain);
    g.setStats(me, { 'skill.climbing': 100 });
    expect(at()).toBeLessThan(plain / 2);
    g.setOption('timber.falls', false);
    expect(at()).toBe(0);
  });

  it('teaches, and now and then drops somebody', () => {
    let slips = 0;
    const g = life();
    const me = g.player.id;
    for (let i = 0; i < 400; i++) {
      g.setStats(me, { 'need.energy': 60 + (i % 9), 'skill.climbing': 5 + (i % 7) / 10 });
      if (climbed(g, me, { id: `${i}:0`, kind: 'oak' })) slips++;
    }
    expect(slips).toBeGreaterThan(0);
    expect(slips).toBeLessThan(40);
  });

  it('hurts from high up, but not on a rope', () => {
    let hurt = 0;
    for (let seed = 0; seed < 20; seed++) {
      const g = life(seed);
      if (fellFrom(g, g.player.id, 4.2) === 'hurt') {
        hurt++;
        expect(Object.values(medicalStateOf(g, g.player.id).injuries).length).toBeGreaterThan(0);
      }
      const h = life(seed);
      h.give(h.player.id, 'rope', 1);
      expect(fellFrom(h, h.player.id, 4.2)).toBe('held');
      expect(Object.values(medicalStateOf(h, h.player.id).injuries)).toEqual([]);
    }
    expect(hurt).toBeGreaterThan(14);
  });

  it('can be done in one go where there is no trunk to walk up to', () => {
    const g = life();
    here(g);
    const was = g.stat(g.player.id, 'skill.climbing');
    go(g, 'timber.climb', ID);
    expect(g.stat(g.player.id, 'skill.climbing')).toBeGreaterThan(was);
  });
});
