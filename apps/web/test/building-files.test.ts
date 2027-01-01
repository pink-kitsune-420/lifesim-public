import { describe, expect, it } from 'vitest';
import {
  arrangeRoom,
  BUILTIN_FURNITURE,
  BUNDLED_MODS,
  DEFAULT_MODS,
  drawingOf,
  draftOfHouse,
  housesOf,
  landToken,
  readHouseDraft,
  readyPlans,
  roomLayouts,
  setWorldPosition,
  settleHouse,
  wontDo,
  type House,
  type HouseDraft,
  type RoomArrangement,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { openBuilding, type OpenedBuilding } from '../src/lib/creator/building-files';
import { buildPlaceBlueprint } from '../src/lib/export/asset-catalog-exporter';
import { layoutOfItem } from '../src/lib/export/building-layout';
import { bookOf, houseObjects } from '../src/lib/world/house-scene';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const begin = (options: Record<string, unknown> = {}) => {
  const game = Game.create(content, 'city.new-in-town', {
    seed: 5,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
    options: { 'world.weather': 'clear', 'building.cost': 'free', ...options } as never,
  });
  game.setStats(game.player.id, { money: 50_000, 'need.energy': 100 });
  return game;
};
const LAND = landToken({ x: 900, z: 300, w: 6, d: 6, district: 'riverside' });
const stand = (g: Game, ...beside: string[]) =>
  setWorldPosition(g, { place: g.player.location, room: null, x: 900, z: 290, yaw: 0, beside: [LAND, ...beside] });
const mine = (g: Game): House => Object.values(housesOf(g.world))[0]!;
const draw = (g: Game, draft: HouseDraft) => void g.emit('building.drawing', { who: g.player.id, draft });
const ready = (g: Game, draft: HouseDraft) => {
  draw(g, draft);
  stand(g);
  expect(g.perform('building.ready||')).toEqual(expect.objectContaining({ ok: true }));
  return mine(g);
};
const plan = (g: Game, id: string) => readyPlans(g).find((r) => r.ready.id === id)!.draft;
const fileOf = (g: Game): unknown => {
  const h = mine(g);
  const house = houseObjects(g.world, h, bookOf(g), () => 0).things[0]!;
  return JSON.parse(
    JSON.stringify(buildPlaceBlueprint(g, h.place!, { houseId: h.id, houseDraft: draftOfHouse(h) as never, layout: layoutOfItem(house) })),
  );
};
const design = structuredClone(BUILTIN_FURNITURE.starters()[0]!.design);
design.id = 'my-chair';
design.name = 'My chair';
const ROOM: RoomArrangement = {
  w: 6,
  d: 3,
  pieces: [
    { key: 'bed', of: 'bed', x: -1.5, z: 0.2, turn: 90, w: 1.5, d: 2 },
    { key: 'desk', of: 'desk', x: 1.2, z: -0.4, turn: 33, w: 1.3, d: 0.62 },
    { key: 'mine', of: 'my-chair', own: true, x: 1.9, z: 0.5, turn: 210, w: 0.5, d: 0.5 },
  ],
};
const arranged = () => {
  const g = begin();
  const h = ready(g, plan(g, 'cottage'));
  const bedroom = g.world.places[h.place!]!.rooms!.find((r) => r.id === 'bedroom')!;
  const layout = { ...ROOM, w: bedroom.at!.w, d: bedroom.at!.d };
  expect(arrangeRoom(g, g.player.id, h.place!, 'bedroom', layout, [], { 'my-chair': design })).toMatchObject({ ok: true });
  return { g, h: mine(g), layout };
};
const open = (g: Game, file: unknown): OpenedBuilding => {
  const it = openBuilding(g, file);
  if (typeof it === 'string') throw new Error(it);
  return it;
};

describe('a house there at once', () => {
  it('stands finished, is a home, and replays', () => {
    const g = begin();
    const h = ready(g, plan(g, 'two-storey'));
    expect(Object.keys(h.draft)).toEqual([]);
    expect(Object.values(h.fittings ?? {}).every((f) => f!.done)).toBe(true);
    expect(g.world.places[h.place!]!.rooms!.length).toBeGreaterThan(4);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
  it('is only there where building costs nothing', () => {
    const g = begin({ 'building.cost': 'usual' });
    draw(g, plan(g, 'cabin'));
    stand(g);
    expect(g.options(g.player.id, { action: 'building.ready' })).toEqual([]);
  });
});

describe('a building file', () => {
  it('brings the furniture along, each piece where it stood', () => {
    const { g, layout } = arranged();
    const was = Object.values(roomLayouts(g.world)[mine(g).place!]!)[0]!;
    const file = fileOf(g);
    const other = begin();
    const it = open(other, file);
    expect(it).toMatchObject({ rooms: 4, notes: [] });
    const h = ready(other, it.draft);
    const now = roomLayouts(other.world)[h.place!]!.bedroom!;
    expect([now.w, now.d]).toEqual([layout.w, layout.d]);
    for (const p of was.pieces.filter((q) => !q.fixed)) {
      const q = now.pieces.find((r) => r.of === p.of)!;
      expect(q, p.of).toBeDefined();
      for (const k of ['x', 'z', 'w', 'd'] as const) expect(q[k], `${p.of} ${k}`).toBeCloseTo(p[k], 1);
      expect(Math.abs(q.turn - p.turn), p.of).toBeLessThan(0.2);
    }
    expect(h.furnish).toBeUndefined();
    // And what is exported from there is the same house once more.
    const again = open(begin(), fileOf(other));
    expect(again.draft.frame).toEqual(it.draft.frame);
    expect(again.pieces).toBe(it.pieces);
    expect(Game.replay(content, other.log).world).toEqual(other.world);
  }, 30_000);

  it('furnishes only once all of the house stands', () => {
    const file = fileOf(arranged().g);
    const g = begin();
    draw(g, open(g, file).draft);
    stand(g);
    expect(g.perform('building.start||own')).toMatchObject({ ok: true });
    const h = mine(g);
    expect(h.furnish!.rooms.length).toBeGreaterThan(0);
    const ids = Object.keys(h.draft);
    const last = ids.at(-1)!;
    g.emit('building.house', { id: h.id, done: ids.slice(0, -1), into: 0, use: {} } as never);
    expect(mine(g).furnish).toBeDefined();
    expect(Object.keys(mine(g).draft)).toEqual([last]);
    settleHouse(g, h.id);
    expect(mine(g).furnish).toBeDefined();
    g.emit('building.house', { id: h.id, done: [last], into: 0, use: {} } as never);
    settleHouse(g, h.id);
    expect(mine(g).furnish).toBeUndefined();
    expect(roomLayouts(g.world)[mine(g).place!]!.bedroom!.pieces.some((p) => p.of === 'my-chair')).toBe(true);
  }, 30_000);

  it('leaves out what costs something, unless it is to be bought', () => {
    const file = fileOf(arranged().g);
    for (const buy of [false, true]) {
      const g = begin({ 'home.designs': 'paid' });
      const { draft } = open(g, file);
      const h = ready(g, { ...draft, furnish: { ...draft.furnish!, buy } });
      const { bedroom } = roomLayouts(g.world)[h.place!]!;
      expect(bedroom!.pieces.some((p) => p.of === 'my-chair')).toBe(buy);
      expect(g.stat(g.player.id, 'money') < 50_000).toBe(buy);
    }
  }, 30_000);

  it('from before furniture kept its exact place still gives a furnished house', () => {
    const file = fileOf(arranged().g) as { layout: { foot?: unknown }[] };
    for (const p of file.layout) delete p.foot;
    const it = open(begin(), file);
    expect(it.pieces).toBeGreaterThan(8);
    const bed = it.draft.furnish!.rooms.flatMap((r) => r.layout.pieces).find((p) => p.of === 'bed')!;
    expect([bed.w, bed.d][0]!).toBeCloseTo(1.5, 0);
  }, 30_000);
});

describe('a broken or made-up file', () => {
  const g = begin();
  const good = plan(g, 'cabin');
  it.each([null, 5, [], {}, { format: 'x' }, { format: 'lifesim-building-blueprint' }])('is turned away: %j', (raw) => {
    expect(typeof openBuilding(g, raw)).toBe('string');
  });
  it('keeps nothing that makes no sense', () => {
    const rows = Object.values(good.frame);
    const raw = {
      ...good,
      frame: {
        ...good.frame,
        __proto__: { kind: 'wall' },
        a: { ...rows[0], x: 1e9 },
        b: { ...rows[0], level: -1 },
        c: { kind: 'bomb' },
        d: 'x',
        e: { ...rows[0], x: 0.5 },
      },
      uses: { '0:0:0': 'kitchen', nonsense: 'kitchen', '0:1:0': 'volcano' },
      buildingClass: 'constructor',
      fittings: { chimney: 'no-such-part', toString: 'x' },
      extra: 'kept?',
    };
    const { draft, notes } = readHouseDraft(g, raw);
    expect(draft!.frame).toEqual(good.frame);
    expect(draft!.uses).toEqual({ '0:0:0': 'kitchen' });
    expect(Object.keys(draft!).sort()).toEqual(['fittings', 'frame', 'uses']);
    expect(notes.join(' ')).toMatch(/could not be read/);
    expect(wontDo(g, draft!)).toBeNull();
  });
  it('from another world is built of what is usual here', () => {
    const frame = Object.fromEntries(Object.entries(good.frame).map(([k, p]) => [k, { ...p, part: 'wall.of-moonlight' }]));
    const { draft, notes } = readHouseDraft(g, { frame });
    expect(Object.keys(draft!.frame)).toEqual(Object.keys(good.frame));
    expect(wontDo(g, draft!)).toBeNull();
    expect(notes).toHaveLength(1);
  });
  it('leaves drawings as they are that were fine', () => {
    for (const { ready: r, draft } of readyPlans(g)) expect(readHouseDraft(g, JSON.parse(JSON.stringify(draft))), r.id).toEqual({ draft, notes: [] });
    draw(g, good);
    expect(drawingOf(g, g.player.id)).toEqual(good);
  });
});
