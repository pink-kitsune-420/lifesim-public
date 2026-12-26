import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  drawHouses,
  findLand,
  houseFits,
  housesOf,
  modsForSetting,
  newHouse,
  readyPlans,
  setWorldPosition,
  type House,
} from '@lifesim/bundled';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { crewHere } from '../src/lib/world/house-crew';
import { bookOf } from '../src/lib/world/house-scene';
import { housesAbout } from '../src/lib/world/house-site';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { WorldController } from '../src/lib/world/world-controller';

const content = (setting?: string): Content =>
  loadMods(BUNDLED_MODS, setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
const CITY = content();
const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'world.weather': 'clear' };
const start = (c = CITY, scenario = 'city.new-in-town') => Game.create(c, scenario, { seed: 11, player, options: OPTIONS });

/** A house of a ready plan on the first free land by a district, with only so many pieces still to come. */
function put(g: Game, district: string, left = 0, plan = 'cottage'): House {
  const drawn = readyPlans(g).find((p) => p.ready.id === plan)!.plan;
  const spot = findLand(g.world, district, drawn.w, drawn.d)!;
  const h = newHouse(g, g.player.id, spot, drawn);
  g.emit('building.house', { house: { ...h, todo: left ? h.todo.slice(-left) : [] } as never });
  return housesOf(g.world)[h.id]!;
}
const look = (g: Game) => {
  const open = new OpenWorld(g.world, undefined, bookOf(g));
  open.refresh();
  return open;
};

describe('a house of your own in the world', () => {
  for (const [setting, scenario, district] of [
    [undefined, 'city.new-in-town', 'riverside'],
    ['town', 'town.cottage', 'harbour'],
    ['aldermere', 'aldermere.cottage', 'withybrook'],
    ['wrenfield', 'wrenfield.the-row', 'the-row'],
    ['farlight', 'farlight.marigold', 'landing'],
  ] as const)
    it(`${scenario}: stands on open land, whole, solid and with nothing growing in it`, () => {
      const g = start(setting ? content(setting) : CITY, scenario);
      for (const plan of readyPlans(g)) expect(findLand(g.world, district, plan.plan.w, plan.plan.d), plan.ready.id).toBeTruthy();
      const h = put(g, district);
      expect(houseFits(g.world, h.at.x, h.at.z, h.plan.w, h.plan.d)).not.toBe(true);
      expect(houseFits(g.world, h.at.x, h.at.z, h.plan.w, h.plan.d, h.id)).toBe(true);
      const open = look(g);
      const near = open.near(h.at.x, h.at.z, 20).flatMap((c) => c.objects);
      const [w, d] = [(h.plan.w * 3) / 2, (h.plan.d * 3) / 2];
      const within = near.filter((o) => Math.abs(o.x - h.at.x) < w && Math.abs(o.z - h.at.z) < d);
      expect(within.map((o) => o.kind)).toEqual(['building']);
      expect(within[0]!.parts.length).toBeGreaterThan(30);
      expect(within[0]!.parts.every((p) => [p.x, p.y, p.z, p.w, p.h, p.d].every(Number.isFinite))).toBe(true);
      const free = open.nearestFree(h.at.x, h.at.z, 0.3);
      expect(Math.abs(free.x - h.at.x) > w || Math.abs(free.z - h.at.z) > d).toBe(true);
    });

  it('can be begun from open ground, not from a café table, and costs no time to offer', () => {
    const g = start();
    const offered = (place: string) => {
      g.emit('move', { who: g.player.id, to: place });
      return g.options(g.player.id).some((o) => o.actionId === 'building.start');
    };
    expect(offered('riverside.park')).toBe(true);
    expect(offered('oldtown.cafe')).toBe(false);
    offered('riverside.park');
    const from = performance.now();
    // Found once, and then known.
    for (let i = 0; i < 200; i++) findLand(g.world, 'riverside', 2, 2);
    expect(performance.now() - from).toBeLessThan(100);
  });

  it('goes up piece by piece where everyone can see it', () => {
    const g = start();
    const h = put(g, 'riverside', 12);
    const open = look(g);
    const house = () =>
      open
        .near(h.at.x, h.at.z, 20)
        .flatMap((c) => c.objects)
        .find((o) => o.id.startsWith(`house:${h.id}!`))!;
    const before = house();
    g.emit('building.house', { id: h.id, done: h.todo.slice(0, 6), into: 0, use: {} });
    expect(housesOf(g.world)[h.id]!.todo).toHaveLength(6);
    open.refresh();
    expect(house().id).not.toBe(before.id);
    expect(house().parts.length).toBeGreaterThan(before.parts.length);
  });

  it('is on the map', () => {
    const g = start();
    const h = put(g, 'riverside');
    const { cx, cy } = look(g).chunkAt(h.at.x, h.at.z);
    expect(drawHouses({ cx, cy }, [h])).toContain('<rect');
    expect(drawHouses({ cx: cx + 3, cy }, [h])).toBe('');
  });
});

describe('what there is to do at a building site', () => {
  const at = (left: number) => {
    const g = start();
    const h = put(g, 'riverside', left);
    g.give(g.player.id, 'spade', 1);
    setWorldPosition(g, { place: g.player.location, room: null, x: h.at.x + 1, z: h.at.z + (h.plan.d * 3) / 2 + 2, yaw: Math.PI });
    return { g, h, ctrl: new WorldController(g) };
  };
  it('offers the house, and not a flower bed in the middle of it', () => {
    const { g, h, ctrl } = at(9);
    const all = interactablesNear(g, ctrl);
    expect(all.find((i) => i.kind === 'house')?.beside).toContain(`house:${h.id}`);
    expect(all.some((i) => i.kind === 'plot')).toBe(false);
  });
  it('is nobody else’s to build on', () => {
    const { g, h, ctrl } = at(9);
    const other = Object.values(g.world.characters).find((c) => !c.isPlayer)!;
    g.emit('building.house', { house: { ...h, own: other.id } as never });
    expect(housesAbout(g, ctrl, false).some((i) => i.kind === 'house')).toBe(false);
  });
  it('has the hired crew at it in working hours, outside the walls, and nobody at night', () => {
    const { g, h, ctrl } = at(60);
    g.setStats(g.player.id, { money: 50000 });
    expect(crewHere(g, ctrl)).toEqual([]);
    g.emit('building.house', { id: h.id, patch: { crew: { since: g.world.time, bill: 0 } } });
    while (Math.floor((g.world.time % 1440) / 60) !== 10) g.advance(15);
    const crew = crewHere(g, ctrl);
    expect(crew).toHaveLength(3);
    for (const c of crew) expect(Math.abs(c.x - h.at.x) > (h.plan.w * 3) / 2 || Math.abs(c.z - h.at.z) > (h.plan.d * 3) / 2).toBe(true);
    while (Math.floor((g.world.time % 1440) / 60) !== 22) g.advance(15);
    expect(crewHere(g, ctrl)).toEqual([]);
  });
});
