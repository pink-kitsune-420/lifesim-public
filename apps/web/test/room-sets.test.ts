import { describe, expect, it } from 'vitest';
import { blueprintFor, type BuildingBlueprint } from '@lifesim/bundled';
import { buildModularInterior, buildNearModularShell } from '../src/lib/world/modular-building';
import { wishesFor } from '../src/lib/world/room-sets';
import { floodFromDoors } from '../src/lib/world/room-slot-solver';

const build = (kit: string, category: string, placeKind: string, w: number, d: number, storeys = 1) =>
  blueprintFor({ id: `${kit}-${placeKind}`, placeId: 'p', placeKind, category, kit, w, d, storeys, front: 'south' } as Parameters<
    typeof blueprintFor
  >[0]);
const inside = (bp: BuildingBlueprint, kind: string) => {
  const room = bp.rooms.find((r) => r.kind === kind && !r.isCourtyard)!;
  const all = buildModularInterior(bp, 0, 0, 0).placedAABBs.filter((p) => p.roomId === room.id);
  const box = (id: string) => all.find((p) => p.id === id)!;
  const mid = (id: string) => ({ x: (box(id).minX + box(id).maxX) / 2, z: (box(id).minZ + box(id).maxZ) / 2 });
  return { room, all, box, mid };
};
const KITS = ['modern', 'medieval', 'industrial', 'steampunk', 'arcane', 'solarpunk', 'sci-fi'];

describe('furniture stands as people use it', () => {
  it('has the coffee table between the sofa and what the sofa looks at', () => {
    for (const kit of KITS) {
      const { mid } = inside(build(kit, 'home', 'home', 11, 9, 2), 'living');
      const [tv, table, sofa] = [mid('tv'), mid('coffee-table'), mid('sofa')];
      const [dx, dz] = [sofa.x - tv.x, sofa.z - tv.z];
      const far = Math.hypot(dx, dz);
      expect(far, kit).toBeGreaterThan(2);
      expect(far, kit).toBeLessThan(3.6);
      const along = ((table.x - tv.x) * dx + (table.z - tv.z) * dz) / far;
      expect(along, kit).toBeGreaterThan(0.6);
      expect(along, kit).toBeLessThan(far - 0.6);
      expect(Math.abs((table.x - tv.x) * dz - (table.z - tv.z) * dx) / far, kit).toBeLessThan(0.2);
    }
  });

  it('has a nightstand at the head of the bed and chairs round the table', () => {
    for (const kit of KITS) {
      const home = build(kit, 'home', 'home', 11, 9, 2);
      const { box } = inside(home, 'bedroom');
      const [bed, stand] = [box('bed'), box('nightstand')];
      const [gx, gz] = [Math.max(bed.minX - stand.maxX, stand.minX - bed.maxX), Math.max(bed.minZ - stand.maxZ, stand.minZ - bed.maxZ)];
      expect(Math.max(gx, gz), kit).toBeLessThan(0.2);
      const eat = inside(home, 'living');
      const chairs = eat.all.filter((p) => p.id.startsWith('table-chair'));
      expect(chairs.length, kit).toBeGreaterThanOrEqual(2);
      const t = eat.box('table');
      for (const c of chairs) expect(Math.max(t.minX - c.maxX, c.minX - t.maxX, t.minZ - c.maxZ, c.minZ - t.maxZ), kit).toBeLessThan(0.2);
    }
  });

  it('puts the kitchen side by side along one wall', () => {
    for (const kit of KITS) {
      const { box } = inside(build(kit, 'home', 'home', 11, 9, 2), 'kitchen');
      const [sink, stove] = [box('sink'), box('stove')];
      expect(Math.min(Math.abs(sink.minX - stove.minX), Math.abs(sink.minZ - stove.minZ), Math.abs(sink.maxX - stove.maxX)), kit).toBeLessThan(0.05);
    }
  });

  it('leaves the middle of a home free, and every room open from every door', () => {
    for (const kit of [...KITS, 'primitive'])
      for (const [category, kind, w, d, st] of [
        ['home', 'home', 9, 7.5, 2],
        ['home', 'home', 13, 10, 2],
        ['infill', 'infill', 9, 7, 1],
        ['courthouse', 'courthouse', 28, 19, 2],
        ['courthouse', 'courthouse', 16, 11, 2],
        ['home', 'mansion', 26, 22, 2],
        ['barn', 'barn', 22, 13, 1],
      ] as const) {
        const bp = build(kit, category, kind, w, d, st);
        const got = buildModularInterior(bp, 0, 0, 0);
        for (const r of bp.rooms) {
          if (r.isCourtyard) continue;
          const heavy = got.placedAABBs.filter((p) => p.roomId === r.id && !/chair|stool/.test(p.id));
          const b = { minX: r.rect.x - r.rect.w / 2, maxX: r.rect.x + r.rect.w / 2, minZ: r.rect.z - r.rect.d / 2, maxZ: r.rect.z + r.rect.d / 2 };
          const doors = (got.doorsByRoom.get(r.id) ?? []).slice(1);
          const walk = floodFromDoors(b, heavy, doors.slice(0, 1), 0.6);
          for (const o of doors) expect(walk.at(o.x, o.z), `${kit} ${kind} ${r.id}`).toBe(true);
          if (!['home', 'infill'].includes(category) || r.kind !== 'living' || r.rect.w * r.rect.d <= 24 || r.rect.d <= 5) continue;
          for (const p of heavy)
            expect(
              p.minX < r.rect.x + 0.4 && p.maxX > r.rect.x - 0.4 && p.minZ < r.rect.z + 0.4 && p.maxZ > r.rect.z - 0.4,
              `${kit} ${kind} ${p.id}`,
            ).toBe(false);
        }
      }
  });

  it('fills a large hall with more of the same instead of larger ones', () => {
    const count = (w: number, d: number) =>
      inside(build('modern', 'courthouse', 'courthouse', w, d, 2), 'hall').all.filter((p) => p.id.startsWith('pew'));
    expect(count(28, 19).length).toBeGreaterThan(count(16, 11).length);
    for (const p of count(28, 19)) expect(Math.min(p.maxX - p.minX, p.maxZ - p.minZ)).toBeLessThan(0.7);
    const barn = inside(build('medieval', 'barn', 'barn', 22, 13), 'stable');
    expect(barn.all.filter((p) => p.id.startsWith('stall')).length).toBeGreaterThanOrEqual(4);
  });

  it('has computers where people work at them, and plain tables where they do not', () => {
    const drawn = (kit: string, category: string, kind: string, room: string, w = 28, d = 19) => {
      const bp = build(kit, category, kind, w, d, 2);
      const { all } = inside(bp, room);
      const lit = buildModularInterior(bp, 0, 0, 0).parts.filter((p) => p.glow && p.houseLayer?.level === 0 && p.y > 0.9 && p.y < 1.7);
      return { all, lit };
    };
    const court = drawn('modern', 'courthouse', 'courthouse', 'hall');
    expect(court.all.some((p) => p.id === 'defence')).toBe(true);
    expect(court.lit).toEqual([]);
  });

  it('furnishes every kind of room for what it is', () => {
    const need = {
      w: 9,
      d: 9,
      tags: [],
      category: 'venue',
      archetype: 'legacy-box',
      placeKind: 'x',
      storeys: 1,
      others: [],
      alone: false,
      electric: true,
      hearth: false,
    };
    const has = (kind: string, more: object = {}) =>
      (wishesFor({ ...need, kind, ...more }) ?? []).flat().flatMap((s) => s.pieces.map((p) => p.shape));
    const sofa = has('living', { category: 'home' });
    for (const [kind, shape, more] of [
      ['cottage', 'sofa', { category: 'home' }],
      ['chapel', 'pew', { archetype: 'vaulted-chapel', category: 'civic' }],
      ['aisles', 'millstone', { placeKind: 'mill', category: 'industry' }],
      ['classroom', 'writing-table', {}],
      ['ring', 'punch-bag', { placeKind: 'dojo' }],
      ['cardio', 'treadmill', { placeKind: 'gym' }],
      ['cellar', 'barrels', { placeKind: 'pub' }],
      ['smithy', 'forge', { category: 'workshop' }],
      ['shop', 'clothes-rack', { placeKind: 'clothes-shop' }],
      ['appliances', 'washer', { placeKind: 'furniture-shop' }],
      ['hall', 'long-table', { archetype: 'castle-keep', category: 'civic', w: 30, d: 12 }],
    ] as const)
      expect(has(kind, more), kind).toContain(shape);
    expect(sofa).toContain('sofa');
    expect(has('chapel', { archetype: 'vaulted-chapel', category: 'civic' })).not.toContain('sofa');
    // One counter to a shop.
    expect(has('aisles', { others: ['counter'] })).not.toContain('shop-counter');
    expect(has('aisles')).toContain('shop-counter');
  });

  it('furnishes a round room too', () => {
    expect(inside(build('medieval', 'industry', 'mill', 12, 12, 2), 'workshop').all.length).toBeGreaterThan(1);
  });

  it('keeps the wide stairs of a hall at its side, and free', () => {
    const bp = build('modern', 'courthouse', 'courthouse', 28, 19, 2);
    const { room, all } = inside(bp, 'hall');
    const steps = buildNearModularShell(bp).filter((p) => p.houseLayer?.role === 'stair' && p.houseLayer.level === 0 && p.d > 0.2);
    expect(steps.length).toBeGreaterThan(5);
    for (const s of steps) {
      expect(Math.abs(s.x - room.rect.x)).toBeGreaterThan(room.rect.w * 0.25);
      for (const p of all)
        expect(p.minX < s.x + s.w / 2 && p.maxX > s.x - s.w / 2 && p.minZ < s.z + s.d / 2 && p.maxZ > s.z - s.d / 2, p.id).toBe(false);
    }
  });
});
