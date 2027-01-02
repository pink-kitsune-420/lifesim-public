import { describe, expect, it } from 'vitest';
import {
  BUILDING_BLUEPRINTS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  HOUSE_PARTS,
  blueprintFor,
  cleanTurn,
  floorplanOfPlace,
  newHouse,
  roomKitOf,
  roomsOfPlace,
  type BuildingVisualKit,
  type RoomArrangement,
  type RoomPiece,
  depthBetween,
  takesFloor,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { belongings, layoutStamp, plainPiece, setDraft, type StandingPiece, type ThingRow } from '../src/lib/world/arranged-room';
import { furnishHouse, roomListOfHouse } from '../src/lib/world/house-furnish';
import { buildModularInterior } from '../src/lib/world/modular-building';
import { standingIn } from '../src/lib/world/scene-plan';
import { buildInteriorZone } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const game = (scenario = 'city.new-in-town') => Game.create(content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const g = game();
const PLACE = 'test.place';

/** The same three questions to each of the ways a room is furnished. */
interface Seen {
  size: { w: number; d: number };
  standing: StandingPiece[];
  parts: number;
  solids: { minX: number; maxX: number; minZ: number; maxZ: number }[];
  unplaced: string[];
  lifted: string[];
}
type Draw = (arrangement?: RoomArrangement, rows?: readonly ThingRow[], lifted?: readonly string[]) => Seen;
const has = (room: string, arrangement?: RoomArrangement, rows: readonly ThingRow[] = [], lifted: readonly string[] = []) => {
  const all = belongings(g.world, PLACE, rows, () => undefined);
  const poses = new Map(lifted.map((k) => [k, { x: 0, z: 0, turn: 0 }]));
  return { ...all, layout: (id: string) => (id === room && arrangement ? { arrangement, lifted: poses } : null) };
};

const scene =
  (scenario: string, kind: string): Draw =>
  (arrangement, rows = [], lifted) => {
    const at = game(scenario);
    const found = Object.values(at.world.places).flatMap((place) =>
      roomsOfPlace(place).flatMap((room) => (room.kind === kind ? [{ place, room }] : [])),
    )[0]!;
    const fp = floorplanOfPlace(found.place)?.rooms.find((r) => r.room.id === found.room.id);
    const owned = rows.map((r) => ({ id: r.id, slot: r.def.slot, name: r.def.name, def: r.def }));
    const kit = roomKitOf(at.world, found.place)?.id;
    const zone = buildInteriorZone(
      found.place,
      found.room,
      fp,
      owned,
      kit,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      has(found.room.id, arrangement, rows, lifted),
    );
    const plan = zone.plan!;
    return {
      size: plan.floor,
      standing: standingIn(plan),
      parts: plan.props.reduce((n, p) => n + p.parts.length, 0),
      solids: plan.colliders,
      unplaced: (plan.unplaced ?? []).map((u) => u.id),
      lifted: (plan.lifted ?? []).map((p) => p.piece!.key),
    };
  };
const town =
  (kit: BuildingVisualKit, front: 'south' | 'north', kind = 'living'): Draw =>
  (arrangement, rows = [], lifted) => {
    const bp = { ...blueprintFor({ id: `arr:${kit}`, category: 'home', placeKind: 'home', kit, w: 11, d: 9, storeys: 2 }), front };
    const rm = bp.rooms.find((r) => r.kind === kind) ?? bp.rooms[0]!;
    const made = buildModularInterior(
      bp,
      30,
      50,
      0,
      has(
        rm.id,
        arrangement,
        rows.map((r) => ({ ...r, roomId: rm.id })),
        lifted,
      ),
    );
    const zone = made.rooms.find((r) => r.roomId === rm.id)!;
    const inside = (b: { minX: number; maxX: number; minZ: number; maxZ: number; baseM?: number }) =>
      (b.minX + b.maxX) / 2 > zone.minX &&
      (b.minX + b.maxX) / 2 < zone.maxX &&
      (b.minZ + b.maxZ) / 2 > zone.minZ &&
      (b.minZ + b.maxZ) / 2 < zone.maxZ &&
      Math.abs((b.baseM ?? 0) - zone.floorY) < 0.1;
    return {
      size: { w: rm.rect.w, d: rm.rect.d },
      standing: made.standing.filter((p) => p.roomId === rm.id),
      parts: made.parts.filter((p) => p.of?.room === rm.id).length,
      solids: made.solids.filter(inside),
      unplaced: made.unplaced.map((u) => u.id),
      lifted: made.lifted.map((p) => p.piece!.key),
    };
  };
const byId = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
const built: Draw = (arrangement, rows = [], lifted) => {
  const fittings = { wiring: { part: 'x', done: true }, plumbing: { part: 'x', done: true }, chimney: { part: 'chimney.flue', done: true } } as const;
  const look = { part: (id?: string) => byId.get(id ?? ''), fall: 0, windows: 'glass' as const, light: 'lamp' as const, seed: 1, fittings };
  const houses = BUILDING_BLUEPRINTS.map((bp) => {
    const h = newHouse(g, g.player.id, { x: 80, z: 80, district: Object.keys(g.world.districts)[0]! }, bp.build(g));
    return { ...h, frame: { ...h.draft }, draft: {}, fittings };
  });
  const roomy = (h: (typeof houses)[number]) =>
    roomListOfHouse(g.world, h, 0, 0).find((r) => r.kind === 'living' && r.maxX - r.minX > 4 && r.maxZ - r.minZ > 4);
  const h = houses.find(roomy)!;
  const room = roomy(h)!;
  const made = furnishHouse(
    g.world,
    h,
    look,
    0,
    has(
      room.roomId,
      arrangement,
      rows.map((r) => ({ ...r, roomId: room.roomId })),
      lifted,
    ),
  );
  return {
    size: { w: room.maxX - room.minX, d: room.maxZ - room.minZ },
    standing: made.standing!.filter((p) => p.roomId === room.roomId),
    parts: made.parts.filter((p) => p.of?.room === room.roomId).length,
    solids: made.solids,
    unplaced: (made.unplaced ?? []).map((u) => u.id),
    lifted: (made.lifted ?? []).map((p) => p.piece!.key),
  };
};

const ROOMS: Record<string, Draw> = {
  'a single room': scene('city.new-in-town', 'bedroom'),
  'a single kitchen': scene('city.new-in-town', 'kitchen'),
  'a town home': town('modern', 'south'),
  'a town home that faces north': town('modern', 'north'),
  'a medieval town home': town('medieval', 'north'),
  'a built house': built,
};
const noted = (r: Seen): RoomArrangement => ({
  w: r.size.w,
  d: r.size.d,
  pieces: r.standing.map((p) => plainPiece(p)).map(({ roomId: _, ...p }: RoomPiece & { roomId?: string }) => p),
});
const poses = (r: Seen) =>
  Object.fromEntries(
    r.standing.filter((p) => !p.hidden).map((p) => [p.key, [p.x, p.z, p.turn, p.w, p.d].map((v) => Math.round(v * 100) / 100 || 0)]),
  );
const box = (b: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
  [b.minX, b.maxX, b.minZ, b.maxZ].map((v) => Math.round(v * 50) / 50 || 0).join();
const row = (id: string, name: string, slot: string): ThingRow => ({ id, label: name, roomId: '', def: { id, name, slot } });

describe.each(Object.entries(ROOMS))('%s', (_, draw) => {
  const plain = draw();
  const movable = plain.standing.filter((p) => !p.fixed && !p.wall && (p.y ?? 0) < 0.1);

  it('comes out the same when it is written down and stood up again', () => {
    const again = draw(noted(plain));
    expect(movable.length).toBeGreaterThan(2);
    expect(poses(again)).toEqual(poses(plain));
    expect(again.parts).toBe(plain.parts);
    expect(again.solids.map(box).sort()).toEqual(plain.solids.map(box).sort());
    expect(again.unplaced).toEqual([]);
    expect(poses(draw(noted(again)))).toEqual(poses(again));
  });

  it('moves, turns, copies and puts away one piece and leaves the rest', () => {
    const all = noted(plain);
    const one = movable[0]!;
    const change = (f: (p: RoomPiece) => RoomPiece[]) => draw({ ...all, pieces: all.pieces.flatMap((p) => (p.key === one.key ? f(p) : [p])) });
    const { [one.key]: __, ...others } = poses(plain);

    const moved = poses(change((p) => [{ ...p, x: p.x + 0.2, z: p.z - 0.1, turn: cleanTurn(p.turn + 37) }]));
    const { [one.key]: now, ...rest } = moved;
    expect(rest).toEqual(others);
    expect(now).toEqual([one.x + 0.2, one.z - 0.1, cleanTurn(one.turn + 37), one.w, one.d].map((v) => Math.round(v * 100) / 100 || 0));

    const two = change((p) => [p, { ...p, key: 'another', x: 0, z: 0 }]);
    expect(two.standing.filter((p) => p.of === one.of)).toHaveLength(plain.standing.filter((p) => p.of === one.of).length + 1);
    expect(two.parts).toBeGreaterThan(plain.parts);

    const away = change((p) => [{ ...p, hidden: true }]);
    expect(poses(away)).toEqual(others);
    expect(away.standing.find((p) => p.key === one.key)?.hidden).toBe(true);
    expect(away.parts).toBeLessThan(plain.parts);
  });

  it('leaves out what is being moved and says what that is', () => {
    const one = movable[0]!;
    const seen = draw(noted(plain), [], [one.key]);
    expect(seen.lifted).toEqual([one.key]);
    expect(seen.parts).toBeLessThan(plain.parts);
    expect(seen.standing.map((p) => p.key).sort()).toEqual(plain.standing.map((p) => p.key).sort());
  });

  it('shows what was bought, before and after it is arranged', () => {
    const shelf = [row('shelf-x', 'Tall bookshelf', 'storage')];
    const before = draw(undefined, shelf);
    const mine = before.standing.filter((p) => p.own);
    expect(before.unplaced.concat(mine.map((p) => p.of))).toEqual(['shelf-x']);
    // Set up after the room was arranged: it finds its own spot, and then it can be written down too.
    const later = draw(noted(plain), shelf);
    const put = later.standing.filter((p) => p.own);
    expect(later.unplaced.concat(put.map((p) => p.of))).toEqual(['shelf-x']);
    if (put.length) expect(poses(draw(noted(later), shelf))).toEqual(poses(later));
  });
});

describe('the stairs of a built house', () => {
  it('are known in the rooms below and above, and nothing is put in them', () => {
    const fittings = { wiring: { part: 'x', done: true } } as const;
    const look = { part: (id?: string) => byId.get(id ?? ''), fall: 0, windows: 'glass' as const, light: 'lamp' as const, seed: 1, fittings };
    const levels = new Set<number>();
    for (const bp of BUILDING_BLUEPRINTS) {
      const h = newHouse(g, g.player.id, { x: 80, z: 80, district: Object.keys(g.world.districts)[0]! }, bp.build(g));
      const house = { ...h, frame: { ...h.draft }, draft: {}, fittings };
      if (!Object.values(house.frame).some((p) => p.kind === 'stairs')) continue;
      const made = furnishHouse(g.world, house, look, 0);
      for (const b of made.builtIn!.filter((q) => !q.way)) {
        const r = made.rooms.find((q) => q.roomId === b.roomId)!;
        levels.add(r.level);
        for (const p of made.standing!.filter((q) => q.roomId === b.roomId && !q.hidden && !q.fixed && takesFloor(q))) {
          const at = { ...p, x: (r.minX + r.maxX) / 2 + p.x, z: (r.minZ + r.maxZ) / 2 + p.z };
          const stairs = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, w: b.maxX - b.minX, d: b.maxZ - b.minZ, turn: 0 };
          expect(depthBetween(at, stairs), `${bp.id}: ${p.key}`).toBeLessThan(0.08);
        }
      }
    }
    expect([...levels]).toEqual(expect.arrayContaining([0, 1]));
  });
});

describe('one arrangement', () => {
  const PIECES: RoomPiece[] = [
    { key: 'sofa', of: 'sofa', x: -0.6, z: -0.4, turn: 30, w: 1.8, d: 0.85 },
    { key: 'table', of: 'table', x: 0.9, z: 0.7, turn: 0, w: 0.9, d: 0.9 },
    { key: 'plant', of: 'plant', x: 1.3, z: -1.1, turn: 90, w: 0.45, d: 0.45 },
  ];
  it('is the same room wherever it is used', () => {
    const seen = Object.values(ROOMS).map((draw) => {
      const { size } = draw();
      const { standing } = draw({ w: size.w, d: size.d, pieces: PIECES });
      return Object.fromEntries(standing.filter((p) => !p.fixed).map((p) => [p.key, [p.x, p.z, p.turn]]));
    });
    for (const s of seen) expect(s).toEqual(Object.fromEntries(PIECES.map((p) => [p.key, [p.x, p.z, p.turn]])));
  });

  it('is not shrunk to fit: what finds no room is named and can be put back', () => {
    const draw = ROOMS['a town home']!;
    const { size } = draw();
    const big: RoomArrangement = {
      w: 14,
      d: 14,
      pieces: Array.from({ length: 30 }, (_, i) => ({
        key: `sofa-${i}`,
        of: 'sofa',
        x: (i % 5) * 2.5 - 5,
        z: Math.floor(i / 5) * 2 - 5,
        turn: 0,
        w: 2,
        d: 0.9,
      })),
    };
    const seen = draw(big);
    const up = seen.standing.filter((p) => p.of === 'sofa' && !p.hidden);
    expect(up.length).toBeGreaterThan(0);
    expect(up.length + seen.unplaced.length).toBe(30);
    for (const p of up) {
      expect([p.w, p.d]).toEqual([2, 0.9]);
      expect(Math.abs(p.x) + p.w / 2).toBeLessThan(size.w / 2 + 0.06);
    }
  });
});

describe('a draft', () => {
  it('is drawn instead of what is saved, and the room is drawn again only when it has to be', () => {
    const { world } = game();
    const arrangement: RoomArrangement = { w: 4, d: 4, pieces: [] };
    expect(layoutStamp(world, PLACE)).toBe('');
    const lifted = new Map([['a', { x: 0, z: 0, turn: 0 }]]);
    setDraft(world, { place: PLACE, room: 'r', arrangement, lifted });
    const stamp = layoutStamp(world, PLACE, 'r');
    expect(stamp).not.toBe('');
    lifted.get('a')!.x = 1;
    expect(layoutStamp(world, PLACE, 'r')).toBe(stamp);
    expect(layoutStamp(world, PLACE, 'other')).toBe('');
    setDraft(world, { place: PLACE, room: 'r', arrangement: { ...arrangement }, lifted });
    expect(layoutStamp(world, PLACE, 'r')).not.toBe(stamp);
    setDraft(world, null);
    expect(layoutStamp(world, PLACE)).toBe('');
  });
});

describe('newly bought furniture around fallen pieces', () => {
  it('skips or offsets past a fallen bookcase lying across a prime floor spot', () => {
    const draw = ROOMS['a town home']!;
    const plain = draw();
    const { w, d } = plain.size;
    const s = Math.SQRT1_2;
    const caseX = 0;
    const caseZ = -d / 2 + 0.9;
    const caseW = 1.0;
    const caseD = 0.35;
    const arr: RoomArrangement = {
      w,
      d,
      pieces: [{ key: 'fallen-case', of: 'bookcase', x: caseX, z: caseZ, turn: 0, w: caseW, d: caseD, fallen: { q: [-s, 0, 0, s], y: 0.18 } }],
    };
    const seen = draw(arr, [row('cabinet-x', 'Dresser', 'storage')]);
    const bought = seen.standing.find((p) => p.own && p.of === 'cabinet-x');
    expect(seen.lifted).toContain('fallen-case');
    expect(bought).toBeDefined();
    if (!bought) return;
    // Bookcase height is ~1.8 m; turned -90 deg on X, its footprint spans Z from caseZ - h to caseZ and X ± caseW/2.
    const fMinX = caseX - caseW / 2;
    const fMaxX = caseX + caseW / 2;
    const fMinZ = caseZ - 1.8;
    const fMaxZ = caseZ;
    const bMinX = bought.x - bought.w / 2;
    const bMaxX = bought.x + bought.w / 2;
    const bMinZ = bought.z - bought.d / 2;
    const bMaxZ = bought.z + bought.d / 2;
    const overlaps = bMinX < fMaxX && bMaxX > fMinX && bMinZ < fMaxZ && bMaxZ > fMinZ;
    expect(overlaps).toBe(false);
  });
});
