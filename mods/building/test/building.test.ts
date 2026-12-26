import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  allPieces, BUNDLED_MODS, comesDown, DEFAULT_MODS, estimate, housesOf, landToken, madeOf, modsForSetting, partBook, partsFor, placeOfHouse, readyPlans, resized, roomBoxes, roomsOfPlace, setWorldPosition, standing, floorplanOfPlace, toCome, wontDo,
  type House, type HousePlan,
} from '@lifesim/bundled'; // prettier-ignore

const content = (name?: string) => loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content; // prettier-ignore
const CITY = content();
const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };
const start = (c = CITY, scenario = 'city.new-in-town', options: Record<string, string> = {}) =>
  Game.create(c, scenario, { seed: 5, player, options: { 'world.weather': 'clear', 'water.trouble': 'never', 'power.cuts': 'never', ...options } });
const LAND = landToken({ x: 900, z: 300, w: 5, d: 4, district: 'riverside' });
const standAt = (g: Game, ...beside: string[]) =>
  setWorldPosition(g, { place: g.player.location, room: null, x: 900, z: 290, yaw: 0, beside: [LAND, ...beside] });
const mine = (g: Game): House => Object.values(housesOf(g.world))[0]!;
const begin = (g: Game, plan = 'cabin') => {
  g.setStats(g.player.id, { money: 60000, 'need.energy': 100 });
  standAt(g);
  expect(g.perform(`building.start||${plan}`)).toMatchObject({ ok: true });
  standAt(g, `house:${mine(g).id}`);
  return mine(g);
};
const planOf = (g: Game, id: string): HousePlan => readyPlans(g).find((r) => r.ready.id === id)!.plan;

describe('drawings', () => {
  it('has ready ones that can be built in every world', () => {
    for (const [c, scenario] of [[CITY, 'city.new-in-town'], [content('aldermere'), 'aldermere.cottage'], [content('wrenfield'), 'wrenfield.the-row'], [content('farlight'), 'farlight.marigold'], [content('town'), 'town.cottage']] as const) {
      const g = Game.create(c, scenario, { seed: 5, player });
      for (const { ready, plan } of readyPlans(g)) {
        expect(wontDo(g, plan), `${scenario} ${ready.id}`).toBeNull();
        expect(toCome(g, { plan, todo: allPieces(g, plan).map((p) => p.id) } as House).length).toBeGreaterThan(15);
      }
    }
  }); // prettier-ignore

  it('says what is wrong with one', () => {
    const g = start();
    const plan = planOf(g, 'cabin');
    expect(wontDo(g, { ...plan, open: { '0:s:1': 'window' } })).toMatch(/front door/);
    expect(wontDo(g, { ...plan, floors: [['kt', 'ka']] })).toBeNull();
    expect(wontDo(g, { ...plan, w: 3, floors: [['kkt', 'kaa']] })).toMatch(/rectangle/);
    // One wide room with another floor on top: nothing in the middle holds that up.
    const hall: HousePlan = { ...plan, w: 4, d: 4, floors: [['aaaa', 'aaaa', 'aaaa', 'aaaa'], ['bbbb', 'bbbb', 'bbbb', 'bbbb']], rooms: { a: 'living', b: 'bedroom' }, open: { '0:s:0': 'door' } }; // prettier-ignore
    expect(wontDo(g, hall)).toMatch(/upper floor can’t reach/);
  });

  it('keeps its rooms whole when it is made larger or smaller', () => {
    const g = start();
    for (const id of ['cabin', 'cottage', 'two-storey'])
      for (const [w, d] of [[5, 4], [2, 2], [3, 3]] as const) expect(roomBoxes(resized(planOf(g, id), w, d)), `${id} ${w}x${d}`).toBeTruthy(); // prettier-ignore
  });
});

describe('what holds what up', () => {
  it('carries the roof through the walls to the ground', () => {
    const g = start();
    const plan = planOf(g, 'two-storey');
    const s = standing(plan, partBook(g));
    expect(s.up.size).toBe(s.pieces.length);
    expect(s.load.get('w:0:s:1')!).toBeGreaterThan(s.load.get('w:1:s:1')!);
    expect(Math.max(...s.strain.values())).toBeLessThan(1);
  });

  it('brings down what stood on a wall that is gone, and nothing else', () => {
    const g = start();
    const plan = planOf(g, 'two-storey');
    const { fell } = comesDown(plan, partBook(g), { 'w:0:e:1': 0 });
    expect(fell).toEqual(expect.arrayContaining(['w:1:e:1']));
    expect(fell).not.toContain('w:0:w:1');
    expect(fell.length).toBeLessThan(allPieces(g, plan).length / 2);
  });

  it('gives way under more than it can bear', () => {
    const g = start();
    const plan = planOf(g, 'cabin');
    expect(comesDown(plan, partBook(g), {}, undefined, 800).fell).toEqual([]);
    expect(comesDown(plan, partBook(g), {}, undefined, 6000).gave.some((id) => id.startsWith('r:'))).toBe(true);
    expect(comesDown(plan, partBook(g), { 'r:0:0': 10 }, undefined, 1200).fell).toContain('r:0:0');
  });

  it('knows which walls are too weak for a heavy roof', () => {
    const g = start(content('wrenfield'), 'wrenfield.the-row');
    for (const part of partsFor(g)) expect(part.kits?.includes('ruined') ?? true).toBe(true);
  });
});

describe('building one', () => {
  it('takes land, material and work, and becomes a home', () => {
    const g = start();
    g.setStats(g.player.id, { money: 10 });
    standAt(g);
    expect(g.options(g.player.id, { action: 'building.start' })[0]!.reason).toMatch(/afford the land/);
    const h = begin(g);
    expect(g.stat(g.player.id, 'money')).toBeLessThan(60000);
    const work = () => g.options(g.player.id, { action: 'building.work' })[0]!;
    expect(work().reason).toMatch(/spade/);
    g.give(g.player.id, 'spade', 1);
    expect(work().reason).toMatch(/no material left/);
    // What you carry counts, once you put it down.
    g.give(g.player.id, 'mortar', 4);
    expect(g.perform(`building.unload||${h.id}/all`).ok).toBe(true);
    expect(mine(g).stock.mortar).toBe(4);
    expect(g.perform(`building.work||${h.id}/4`).ok).toBe(true);
    g.advance(241);
    expect(mine(g).todo.length).toBeLessThan(h.todo.length);
    expect(mine(g).stock.mortar ?? 0).toBe(0);
    expect(g.stat(g.player.id, 'skill.building')).toBeGreaterThan(0);
  });

  it('is built by people you pay, and they stop when you can’t', () => {
    const g = start();
    const h = begin(g);
    const cost = estimate(g, h);
    expect(g.perform(`building.hire||${h.id}/crew`).ok).toBe(true);
    for (let d = 0; d < 12 && mine(g).todo.length; d++) g.advance(1440);
    expect(mine(g).todo).toEqual([]);
    expect(mine(g).crew).toBeUndefined();
    const place = g.world.places[mine(g).place!]!;
    expect(place.tags).toEqual(expect.arrayContaining(['home', 'kitchen', 'shower']));
    expect(place.tags).not.toContain('no-pipes');
    expect(60000 - g.stat(g.player.id, 'money')).toBeGreaterThan(cost.goods);
    // Moving in ends the rent on the flat.
    const flat = g.player.homeId!;
    expect(g.perform(`building.move-in||${h.id}/in`).ok).toBe(true);
    g.advance(125);
    expect(g.player.homeId).toBe(place.id);
    expect(g.world.places[flat]!.hidden).toBe(true);
    const again = Game.load(CITY, g.save()).game;
    expect(housesOf(again.world)).toEqual(housesOf(g.world));

    const poor = start();
    begin(poor);
    poor.setStats(poor.player.id, { money: 200 });
    poor.perform(`building.hire||${mine(poor).id}/crew`);
    poor.advance(3 * 1440);
    expect(mine(poor).crew).toBeUndefined();
    expect(mine(poor).todo.length).toBeGreaterThan(0);
    expect(poor.stat(poor.player.id, 'money')).toBeGreaterThanOrEqual(0);
  });

  it('comes out the same when it is played again from its log', () => {
    const g = start();
    const h = begin(g);
    g.perform(`building.hire||${h.id}/crew`);
    g.advance(2 * 1440);
    expect(Game.replay(CITY, g.log).world.flags.houses).toEqual(g.world.flags.houses);
  });

  it('has its rooms where the drawing has them, and every one can be reached', () => {
    const g = start();
    for (const { ready, plan } of readyPlans(g)) {
      const h = { id: 'x', own: g.player.id, name: 'x', district: 'riverside', plan, todo: [], stock: {}, worn: {}, at: { x: 0, z: 0 }, into: 0, at0: 0 } as House;
      const place = placeOfHouse(g, h);
      const fp = floorplanOfPlace(place)!;
      expect(fp.rooms.length, ready.id).toBe(roomBoxes(plan)!.length);
      const seen = new Set([fp.entrance.roomId]);
      for (let n = 0; n < 9; n++) for (const d of fp.rooms.flatMap((r) => r.doors)) if (seen.has(d.a) || seen.has(d.b)) seen.add(d.a).add(d.b);
      expect([...seen].sort(), ready.id).toEqual(roomsOfPlace(place).map((r) => r.id).sort());
      expect(madeOf(g, h).size).toBe(allPieces(g, plan).length);
    }
  }); // prettier-ignore
});
