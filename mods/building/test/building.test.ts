import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  comesDown,
  DEFAULT_MODS,
  draftFromPlan,
  estimate,
  fellFromBuilding,
  floorplanOfPlace,
  frameId,
  gableOver,
  houseBox,
  housesOf,
  landToken,
  modsForSetting,
  partBook,
  partsFor,
  placeOfHouse,
  readyPlans,
  roomsIn,
  roomsOfPlace,
  setWorldPosition,
  standing,
  toCome,
  totalPieces,
  wontDo,
  workRemaining,
  type Frame,
  type House,
  type HouseDraft,
  type Placed,
} from '@lifesim/bundled';

const content = (name?: string) =>
  loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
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
const draftOf = (g: Game, id: string): HouseDraft => readyPlans(g).find((r) => r.ready.id === id)!.draft;

describe('drawings', () => {
  it('has ready ones that can be built in every world', () => {
    for (const [c, scenario] of [
      [CITY, 'city.new-in-town'],
      [content('aldermere'), 'aldermere.cottage'],
      [content('wrenfield'), 'wrenfield.the-row'],
      [content('farlight'), 'farlight.marigold'],
      [content('town'), 'town.cottage'],
    ] as const) {
      const g = Game.create(c, scenario, { seed: 5, player });
      for (const { ready, draft } of readyPlans(g)) {
        expect(wontDo(g, draft), `${scenario} ${ready.id}`).toBeNull();
        expect(Object.keys(draft.frame).length).toBeGreaterThan(20);
      }
    }
  });

  it('says what is wrong with a frame draft', () => {
    const g = start();
    const draft = draftOf(g, 'cabin');
    const noDoor: Frame = Object.fromEntries(
      Object.entries(draft.frame).map(([k, p]) => [k, p.opening === 'door' ? { ...p, opening: undefined } : p]),
    );
    expect(wontDo(g, { ...draft, frame: noDoor })).toMatch(/front door/);
    // A floating piece on level 1 without walls/beams under it fails.
    const floating: Frame = { ...draft.frame, 'floor:2:1:1': { kind: 'floor', level: 2, x: 1, z: 1, part: 'floor.boards' } };
    expect(wontDo(g, { ...draft, frame: floating })).toMatch(/upper floor can’t reach/);
    // A ground-only floor (floor.earth) cannot sit upstairs.
    const earthUp: Frame = { ...draft.frame, 'floor:1:1:1': { kind: 'floor', level: 1, x: 1, z: 1, part: 'floor.earth' } };
    expect(wontDo(g, { ...draft, frame: earthUp })).toMatch(/upper floor can’t reach/);
  });

  it('accepts custom L-shaped drafts with a porch on posts', () => {
    const g = start();
    const f: Record<string, Placed> = {};
    const add = (p: Placed) => (f[frameId(p)] = p);
    for (let z = 0; z < 4; z++)
      for (let x = 0; x < (z < 2 ? 4 : 2); x++) {
        add({ kind: 'footing', level: 0, x, z, part: 'footing.concrete' });
        add({ kind: 'floor', level: 0, x, z, part: 'floor.boards' });
      }
    for (const p of [
      ...Array.from({ length: 4 }, (_, x) => ({ kind: 'wall' as const, level: 0, x, z: 0, axis: 'x' as const, part: 'wall.frame' })),
      ...Array.from({ length: 2 }, (_, x) => ({
        kind: 'wall' as const,
        level: 0,
        x: x + 2,
        z: 2,
        axis: 'x' as const,
        part: 'wall.frame',
        ...(x === 0 ? { opening: 'door' as const } : {}),
      })),
      ...Array.from({ length: 2 }, (_, x) => ({ kind: 'wall' as const, level: 0, x, z: 4, axis: 'x' as const, part: 'wall.frame' })),
      ...Array.from({ length: 4 }, (_, z) => ({ kind: 'wall' as const, level: 0, x: 0, z, axis: 'z' as const, part: 'wall.frame' })),
      ...Array.from({ length: 2 }, (_, z) => ({ kind: 'wall' as const, level: 0, x: 4, z, axis: 'z' as const, part: 'wall.frame' })),
      ...Array.from({ length: 2 }, (_, z) => ({ kind: 'wall' as const, level: 0, x: 2, z: z + 2, axis: 'z' as const, part: 'wall.frame' })),
      // Porch on posts (with floorboards underneath the front door too).
      { kind: 'footing', level: 0, x: 2, z: 2, part: 'footing.concrete' },
      { kind: 'footing', level: 0, x: 3, z: 2, part: 'footing.concrete' },
      { kind: 'floor', level: 0, x: 2, z: 2, part: 'floor.boards' },
      { kind: 'floor', level: 0, x: 3, z: 2, part: 'floor.boards' },
      { kind: 'post', level: 0, x: 4, z: 3, part: 'post.wood' },
      { kind: 'beam', level: 0, x: 4, z: 2, axis: 'z', part: 'beam.wood' },
      { kind: 'beam', level: 0, x: 2, z: 3, axis: 'x', part: 'beam.wood' },
      { kind: 'beam', level: 0, x: 3, z: 3, axis: 'x', part: 'beam.wood' },
      ...gableOver(0, 0, 4, 2, 1, 'roof.tiles'),
      ...gableOver(0, 2, 2, 2, 1, 'roof.tiles'),
    ] satisfies Placed[])
      add(p);
    expect(wontDo(g, { frame: f })).toBeNull();
    const closedRooms = roomsIn(f).filter((r) => r.closed);
    expect(closedRooms).toHaveLength(1);
    expect(closedRooms[0]!.squares).toHaveLength(12);
  });
});

describe('what holds what up', () => {
  it('carries the roof through the walls to the ground', () => {
    const g = start();
    const draft = draftOf(g, 'two-storey');
    const s = standing(draft.frame, partBook(g));
    expect(s.up.size).toBe(Object.keys(draft.frame).length);
    const groundWall = Object.keys(draft.frame).find(
      (id) => id.startsWith('wall:0:') && id.endsWith(':x') && draft.frame[id.replace('wall:0:', 'wall:1:')],
    )!;
    const upperWall = groundWall.replace('wall:0:', 'wall:1:');
    expect(s.load.get(groundWall)!).toBeGreaterThan(s.load.get(upperWall)!);
    expect(Math.max(...s.strain.values())).toBeLessThan(1);
  });

  it('brings down what stood on a wall that is gone, and nothing else', () => {
    const g = start();
    const draft = draftOf(g, 'two-storey');
    // Removing a footing removes the wall and upper floor resting on it without collapsing the opposite wall.
    const { fell } = comesDown(draft.frame, partBook(g), { 'footing:0:0:0': 0 });
    expect(fell).toContain('floor:0:0:0');
    expect(fell).not.toContain('footing:0:5:5');
    expect(fell.length).toBeLessThan(Object.keys(draft.frame).length / 2);
  });

  it('gives way under more than it can bear', () => {
    const g = start();
    const draft = draftOf(g, 'cabin');
    expect(comesDown(draft.frame, partBook(g), {}, 800).fell).toEqual([]);
    expect(comesDown(draft.frame, partBook(g), {}, 8000).gave.some((id) => id.startsWith('roof:'))).toBe(true);
    expect(comesDown(draft.frame, partBook(g), { 'roof:1:0:0': 10 }, 1600).fell).toContain('roof:1:0:0');
  });

  it('filters parts by world kit', () => {
    const g = start(content('wrenfield'), 'wrenfield.the-row');
    for (const part of partsFor(g)) expect(part.kits?.includes('ruined') ?? true).toBe(true);
  });
});

describe('building one', () => {
  it('takes land, material and work, and supports put/paint/remove events', () => {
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
    expect(workRemaining(mine(g))).toBeLessThan(workRemaining(h));
    expect(Object.keys(mine(g).frame).length).toBeGreaterThan(0);
    expect(mine(g).stock.mortar ?? 0).toBeLessThan(4);
    expect(g.stat(g.player.id, 'skill.building')).toBeGreaterThan(0);

    // Direct piece mutations: put, paint, remove.
    const piece: Placed = { kind: 'post', level: 0, x: 4, z: 4, part: 'post.wood' };
    g.emit('building.house', { id: h.id, put: piece, built: true });
    expect(mine(g).frame['post:0:4:4']).toBeTruthy();
    g.emit('building.house', { id: h.id, paint: { piece: 'post:0:4:4', c: '#d04a3b' } });
    expect(mine(g).frame['post:0:4:4']!.c).toBe('#d04a3b');
    g.emit('building.house', { id: h.id, remove: ['post:0:4:4'] });
    expect(mine(g).frame['post:0:4:4']).toBeUndefined();
  });

  it('is built by people you pay, and they stop when you can’t', () => {
    const g = start();
    const h = begin(g);
    const cost = estimate(g, h);
    expect(g.perform(`building.hire||${h.id}/crew`).ok).toBe(true);
    for (let d = 0; d < 12 && workRemaining(mine(g)); d++) g.advance(1440);
    expect(workRemaining(mine(g))).toBe(0);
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
    expect(workRemaining(mine(poor))).toBeGreaterThan(0);
    expect(poor.stat(poor.player.id, 'money')).toBeGreaterThanOrEqual(0);
  });

  it('comes out the same when it is played again from its log', () => {
    const g = start();
    const h = begin(g);
    g.perform(`building.hire||${h.id}/crew`);
    g.advance(2 * 1440);
    expect(Game.replay(CITY, g.log).world.flags.houses).toEqual(g.world.flags.houses);
  });

  it('has its rooms where the pieces put them, and every one can be reached', () => {
    const g = start();
    for (const { ready, draft } of readyPlans(g)) {
      const h: House = {
        id: 'x',
        own: g.player.id,
        name: 'x',
        district: 'riverside',
        frame: draft.frame,
        draft: {},
        ...(draft.uses ? { uses: draft.uses } : {}),
        stock: {},
        worn: {},
        at: { x: 0, z: 0 },
        into: 0,
        at0: 0,
      };
      const place = placeOfHouse(g, h);
      const fp = floorplanOfPlace(place)!;
      expect(fp.rooms.length, ready.id).toBe(roomsIn(draft.frame).length);
      const seen = new Set([fp.entrance.roomId]);
      for (let n = 0; n < 9; n++) for (const d of fp.rooms.flatMap((r) => r.doors)) if (seen.has(d.a) || seen.has(d.b)) seen.add(d.a).add(d.b);
      expect([...seen].sort(), ready.id).toEqual(
        roomsOfPlace(place)
          .map((r) => r.id)
          .sort(),
      );
      expect(totalPieces(h)).toBe(Object.keys(draft.frame).length);
    }
  });

  it('migrates 0.1.0 drawing-based saves cleanly to 0.2.0 frames', () => {
    const g = start();
    const { plan } = readyPlans(g).find((r) => r.ready.id === 'cabin')!;
    const save = g.save();
    // Rewrite building version back to 0.1.0 and inject a legacy house + legacy houseDrawing.
    save.mods = save.mods.map((m) => (m.id === 'building' ? { ...m, version: '0.1.0' } : m));
    const legacyHouse = {
      id: '9000.3000',
      own: g.player.id,
      name: 'Old cabin',
      at: { x: 900, z: 300 },
      district: 'riverside',
      plan,
      // Footings and ground floor done; walls and roof still todo.
      todo: [
        'w:0:n:0',
        'w:0:n:1',
        'w:0:e:0',
        'w:0:e:1',
        'w:0:s:0',
        'w:0:s:1',
        'w:0:w:0',
        'w:0:w:1',
        'i:0:0:0:e',
        'i:0:0:0:s',
        'i:0:1:0:s',
        'r:0:0',
        'r:1:0',
        'r:0:1',
        'r:1:1',
        'g:n',
        'g:s',
        'c',
        'e',
        'p',
      ],
      into: 1.5,
      stock: { planks: 12 },
      worn: { 'f:0:0': 82 },
      at0: 100,
    };
    save.world.flags.houses = { [legacyHouse.id]: legacyHouse } as never;
    save.world.characters[g.player.id]!.flags.houseDrawing = plan as never;

    const loaded = Game.load(CITY, save);
    expect(loaded.migrated.some((m) => m.includes('Building') && m.includes('0.1.0') && m.includes('0.2.0'))).toBe(true);
    const h = housesOf(loaded.game.world)[legacyHouse.id]!;
    expect(h.frame).toBeTruthy();
    expect(h.draft).toBeTruthy();
    // Footprint centre matches legacy `at` (900, 300).
    const b = houseBox(h);
    expect(b.cx).toBeCloseTo(900, 3);
    expect(b.cz).toBeCloseTo(300, 3);
    // Footings + floor built, walls + roof still in draft, worn score preserved on converted footing ids.
    expect(Object.values(h.frame).every((p) => p.kind === 'footing' || p.kind === 'floor')).toBe(true);
    expect(Object.values(h.draft).some((p) => p.kind === 'wall')).toBe(true);
    expect(Object.values(h.draft).some((p) => p.kind === 'roof')).toBe(true);
    expect(h.worn['footing:0:0:0']).toBe(82);
    expect(h.fittings?.wiring?.done).toBe(false);
    expect(toCome(loaded.game, h).length).toBe(workRemaining(h));
    // Legacy drawing converted as well.
    const drawn = loaded.game.char(g.player.id).flags.houseDrawing as unknown as HouseDraft;
    expect(drawn.frame).toBeTruthy();
    expect(Object.keys(drawn.frame).length).toBe(Object.keys(draftFromPlan(plan).frame).length);
    // Replay stays identical.
    expect(Game.replay(CITY, loaded.game.log).world.flags.houses).toEqual(loaded.game.world.flags.houses);
  });

  it('records falls from buildings deterministically for replay', () => {
    const g = start();
    g.setStats(g.player.id, { 'need.energy': 100 });
    const res = fellFromBuilding(g, g.player.id, 3.6);
    expect(['landed', 'hurt']).toContain(res);
    expect(g.stat(g.player.id, 'need.energy')).toBeLessThan(100);
    expect(Game.replay(CITY, g.log).world.characters[g.player.id]!.stats).toEqual(g.world.characters[g.player.id]!.stats);
  });
});
