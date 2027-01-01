import {
  BUILDING_BLUEPRINTS,
  BUILTIN_FURNITURE,
  BUNDLED_MODS,
  DEFAULT_MODS,
  buildDesign,
  designSize,
  HOUSE_PARTS,
  newHouse,
  resizeDesign,
  roomFurniture,
  roomsOfPlace,
  type FurnitureDesign,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { finishNumber } from '../src/lib/world/finish-3d';
import { designStations, designSurfaces, drawDesign, frontsOf, placeDesign, standDesign } from '../src/lib/world/furniture-parts';
import { furnishHouse, roomListOfHouse } from '../src/lib/world/house-furnish';
import { actPerch, perchFor } from '../src/lib/world/perches';
import type { PropPart } from '../src/lib/world/prop-parts';
import { glowOf } from '../src/lib/world/scene-plan';
import { surfacesOf } from '../src/lib/world/surfaces';
import { turnPlan } from '../src/lib/world/view-turn';
import { belongings } from '../src/lib/world/arranged-room';
import { WorldController, buildInteriorZone, type InteriorZone } from '../src/lib/world/world-controller';

const starter = (id: string, as = `design.${id}`): FurnitureDesign => ({
  ...structuredClone(BUILTIN_FURNITURE.starters().find((s) => s.id === id)!.design),
  id: as,
});
const game = (seed = 21) =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const owned = (d: FurnitureDesign) => ({ id: d.id, slot: 'decor', name: d.name, def: { design: d } });
const box = (parts: readonly PropPart[]) => ({
  w: Math.max(...parts.map((p) => p.x + p.w / 2)) - Math.min(...parts.map((p) => p.x - p.w / 2)),
  d: Math.max(...parts.map((p) => p.z + p.d / 2)) - Math.min(...parts.map((p) => p.z - p.d / 2)),
  h: Math.max(...parts.map((p) => p.y + p.h)),
});
const living = (things: FurnitureDesign[], size?: { name: string }): InteriorZone => {
  const g = game();
  const place = Object.values(g.world.places).find((p) => roomsOfPlace(p).some((r) => r.kind === (size?.name ?? 'living')))!;
  const room = roomsOfPlace(place).find((r) => r.kind === (size?.name ?? 'living'))!;
  return buildInteriorZone(place, room, undefined, things.map(owned));
};
const clash = (a: { x: number; z: number; w: number; d: number }, b: typeof a) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.005 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.005;

describe('drawing a design', () => {
  it('draws every starting point at its real size, in every world', () => {
    for (const { id } of BUILTIN_FURNITURE.starters())
      for (const kit of [null, 'medieval', 'station'] as const) {
        const d = { ...starter(id), matchWorld: true };
        const drawn = drawDesign(d, undefined, kit);
        const size = designSize(d);
        const made = box(drawn.parts);
        expect(
          [made.w, made.h, made.d].map((v) => v.toFixed(3)),
          `${id} ${kit}`,
        ).toEqual([size.w, size.h, size.d].map((v) => v.toFixed(3)));
        expect(
          drawn.parts.every((p) => /^#[0-9a-f]{6}$/i.test(p.c)),
          id,
        ).toBe(true);
      }
  });

  it('shows what it is made of', () => {
    expect(drawDesign(starter('chair')).parts.every((p) => p.finish === 'grain')).toBe(true);
    expect(drawDesign(starter('lamp')).parts.some((p) => p.glow)).toBe(true);
    // Wood runs along a board, whichever way the board lies.
    const along = (w: number, h: number, d: number) => finishNumber('grain', { w, h, d });
    expect(new Set([along(1, 0.1, 0.1), along(0.1, 1, 0.1), along(0.1, 0.1, 1)]).size).toBe(3);
  });

  it('wraps an existing prop at the size asked for, and survives one it does not know', () => {
    const wrap = (prop: string): FurnitureDesign => ({
      ...starter('chair', 'design.wrap'),
      parts: [{ id: 'a', kind: 'prop', x: 0, y: 0, z: 0, w: 1.4, h: 0.9, d: 0.6, slot: 'wood', opts: { prop } }],
    });
    expect(box(drawDesign(wrap('cabinet')).parts).h).toBeCloseTo(0.9, 2);
    expect(box(drawDesign(wrap('no-such-thing')).parts)).toMatchObject({ w: 1.4, h: 0.9, d: 0.6 });
  });

  it('turns its seats and tops with it', () => {
    const sofa = drawDesign(starter('sofa'));
    for (const t of [0, 1, 2, 3]) {
      const p = placeDesign(sofa, 2, 3, t);
      const seat = p.design!.uses.find((u) => u.kind === 'sit')!;
      expect(seat.turns).toBe(t);
      const s = designStations(p, 'living').find((q) => q.kind === 'couch')!;
      expect(s).toMatchObject({ posture: 'sit', seatHeightM: seat.y });
      expect(s.seats).toBeGreaterThan(1);
      expect(Math.abs(s.x - p.x)).toBeLessThan(p.w / 2);
      expect(Math.abs(s.z - p.z)).toBeLessThan(p.d / 2);
    }
  });
});

describe('a design in a room', () => {
  it('stands at its real size, clear of everything else, with its back to a wall', () => {
    const shelf = resizeDesign(starter('bookcase'), { w: 1.3, h: 1.9 });
    const zone = living([shelf, starter('bench'), starter('coffee-table')]);
    const mine = zone.plan!.props.filter((p) => p.design);
    expect(zone.plan!.unplaced).toBeUndefined();
    expect(mine).toHaveLength(3);
    const it0 = mine.find((p) => p.design!.id === shelf.id)!;
    expect([it0.w, it0.d].sort()).toEqual([designSize(shelf).w, designSize(shelf).d].sort());
    for (const p of mine) {
      expect(zone.plan!.props.filter((q) => q !== p && !q.wall && q.y === 0 && clash(p, q)).map((q) => q.kind)).toEqual([]);
      expect(p.x - p.w / 2).toBeGreaterThanOrEqual(zone.space.width / -2 - 0.01);
      expect(p.x + p.w / 2).toBeLessThanOrEqual(zone.space.width / 2 + 0.01);
    }
  });

  it('never skips one: what finds no room is named', () => {
    const hall = { ...resizeDesign(starter('table'), { w: 6, d: 6 }), name: 'Banquet table' };
    const zone = living([hall]);
    expect(zone.plan!.props.some((p) => p.design)).toBe(false);
    expect(zone.plan!.unplaced).toMatchObject([{ id: 'design.table', name: 'Banquet table' }]);
  });

  it('takes the place of the usual bed, and is where one sleeps', () => {
    const bed = starter('bed');
    const zone = living([bed], { name: 'bedroom' });
    expect(zone.plan!.props.filter((p) => p.kind === 'bed')).toEqual([]);
    const mine = zone.plan!.props.find((p) => p.design)!;
    const perch = perchFor({ id: 'bed', posture: 'lie', tags: ['bed'] } as never, mine, zone.plan!.props, [], zone.clampPosition);
    expect(perch).toMatchObject({ posture: 'lie', on: { kind: 'bed' } });
    expect(perch.on!.surface).toBeCloseTo(mine.design!.uses.find((u) => u.kind === 'lie')!.y);
    expect(Math.abs(perch.x - mine.x)).toBeLessThan(mine.w / 2);
  });

  it('seats people side by side, and they keep off each other', () => {
    const zone = living([starter('sofa')]);
    const mine = zone.plan!.props.find((p) => p.design)!;
    const sit = { tags: ['seat'], kinds: ['sofa'], side: 'on', posture: 'sit', motion: 'seated' } as never;
    const one = actPerch(sit, mine, [mine], [], zone.clampPosition);
    const two = actPerch(sit, mine, [mine], [one], zone.clampPosition);
    expect(Math.hypot(one.x - two.x, one.z - two.z)).toBeGreaterThan(0.45);
    expect(one.seatSlots).toBeGreaterThan(1);
  });

  it('has tops for things, lights the dark, and looks the same from every side', () => {
    const zone = living([starter('round-table'), starter('lamp')]);
    const table = zone.plan!.props.find((p) => p.design?.id === 'design.round-table')!;
    const top = surfacesOf(zone.plan).find((s) => s.id === table.id)!;
    expect(top).toMatchObject({ label: table.design!.name, round: true });
    expect(top.y).toBeCloseTo(table.h);
    expect(designSurfaces(table, 3)[0]!.y).toBeCloseTo(table.h + 3);
    expect(
      glowOf(
        zone.plan!.props.find((p) => p.design?.id === 'design.lamp')!,
        zone.plan!,
      )?.r,
    ).toBeGreaterThan(1);
    const turned = turnPlan(zone.plan!, 1).props.find((p) => p.id === table.id)!;
    expect(turned.design!.uses[0]!.turns).toBe((table.turns + 1) % 4);
  });

  it('leaves the floor before a seat free while there is room elsewhere', () => {
    const zone = living([starter('armchair'), starter('bench'), starter('desk')]);
    const mine = zone.plan!.props.filter((p) => p.design);
    expect(mine).toHaveLength(3);
    for (const p of mine)
      for (const f of frontsOf(p))
        for (const o of mine.filter((q) => q !== p))
          expect(
            clash(o, { x: (f.minX + f.maxX) / 2, z: (f.minZ + f.maxZ) / 2, w: f.maxX - f.minX, d: f.maxZ - f.minZ }),
            `${o.id} before ${p.id}`,
          ).toBe(false);
  });

  it('keeps a way through a full room', () => {
    const at = standDesign({ minX: 0, maxX: 1, minZ: 0, maxZ: 1, free: () => true }, drawDesign(starter('sofa')));
    expect(at).toBeNull();
  });
});

describe('a design in a house somebody built', () => {
  it('stands in the room it was moved to', () => {
    const g = game();
    const byId = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
    const look = { part: (id?: string) => byId.get(id ?? ''), fall: 0, windows: 'glass' as const, light: null, seed: 1, fittings: {} };
    const houses = BUILDING_BLUEPRINTS.map((bp) => {
      const h = newHouse(g, g.player.id, { x: 80, z: 80, district: 'oldtown' }, bp.build(g));
      return { ...h, frame: { ...h.draft }, draft: {}, place: 'built.test' };
    });
    const big = (h: (typeof houses)[number]) => roomListOfHouse(g.world, h, 0, 0).filter((r) => r.maxX - r.minX > 2.8 && r.maxZ - r.minZ > 2.8);
    const house = houses.find((h) => big(h).length > 1)!;
    const bench = starter('bench');
    for (const room of big(house).slice(0, 2)) {
      const world = structuredClone(g.world);
      world.flags.furniture = { 'built.test': [bench.id] };
      world.flags.furnitureRooms = { 'built.test': { [bench.id]: room.roomId } };
      const def = { id: bench.id, slot: 'decor', name: bench.name, design: bench };
      const row = { id: bench.id, label: bench.name, roomId: room.roomId, def };
      const made = furnishHouse(
        world,
        house,
        look,
        0,
        belongings(world, 'built.test', [row], () => undefined),
      );
      expect(made.unplaced ?? []).toEqual([]);
      const seats = made.stations.filter((s) => s.label === 'Bench');
      expect(seats.length).toBeGreaterThan(0);
      expect(seats.every((s) => s.roomId === room.roomId)).toBe(true);
    }
  });
});

describe('a design in the life itself', () => {
  it('appears where the player lives, changes there, and goes when packed up', () => {
    const g = game(7);
    const home = g.player.homeId!;
    const room = roomsOfPlace(g.world.places[home]!)[0]!.id;
    const ctrl = new WorldController(g);
    const inside = () => {
      const o = ctrl['outside'].open.buildingOf(home);
      const built = o?.lod?.interiorBuilder?.();
      return built ? { built, o: o! } : null;
    };
    const was = inside();
    expect(buildDesign(g, g.player.id, home, starter('bench'), room)).toMatchObject({ ok: true });
    expect(roomFurniture(g, home).some((f) => f.id === 'design.bench')).toBe(true);
    if (!was) return expect(was).not.toBeNull();
    const now = inside()!;
    expect(now.built).not.toBe(was.built);
    expect(now.built).toBe(inside()!.built);
    const placed = now.built.workProps.find((p) => p.design?.id === 'design.bench');
    expect(placed ?? now.built.unplaced.find((u) => u.id === 'design.bench')).toBeTruthy();
    if (placed) {
      expect(now.built.stations.some((s) => s.seatHeightM !== undefined && s.label === 'Bench')).toBe(true);
      const r = now.built.rooms.find((q) => q.roomId === placed.roomId)!;
      expect(placed.x).toBeGreaterThan(r.minX);
      expect(placed.x).toBeLessThan(r.maxX);
    }
    buildDesign(g, g.player.id, home, resizeDesign(starter('bench'), { w: 1.0 }));
    expect(inside()!.built).not.toBe(now.built);
  });
});
