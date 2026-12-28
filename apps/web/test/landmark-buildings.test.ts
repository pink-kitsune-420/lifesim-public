import { describe, expect, it } from 'vitest';
import { blueprintFor, type BuildingBlueprint } from '@lifesim/bundled';
import { bayAt } from '../src/lib/world/house-fronts';
import { buildFarHull, buildMidFacade, buildNearModularShell } from '../src/lib/world/modular-building';
import { wingDoor, wingOf } from '../src/lib/world/wing-fronts';

const build = (kit: string, placeKind: string, w: number, d: number, storeys = 2, id = 'b') =>
  blueprintFor({ id, placeId: 'p', placeKind, kit: kit as BuildingBlueprint['kit'], w, d, storeys, front: 'south' });
const named = { placeId: 'p', label: 'Here' };
const top = (parts: readonly { y: number; h: number }[]) => Math.max(...parts.map((p) => p.y + p.h));

const LARGE = [
  build('medieval', 'castle', 26, 22),
  build('medieval', 'chapel', 11, 14),
  build('medieval', 'pub', 14, 10),
  build('medieval', 'smithy', 11, 8, 1),
  build('modern', 'courthouse', 18, 13),
  build('medieval', 'courthouse', 10.5, 7.5),
  build('industrial', 'courthouse', 10.5, 7.5),
  build('modern', 'theatre', 18, 14),
  build('modern', 'mansion', 20, 16),
  build('industrial', 'factory', 18, 12),
];

describe('large buildings', () => {
  it('have windows close by where they have them from further off', () => {
    for (const bp of LARGE) {
      const wings = bp.massing.volumes.map((v) => wingOf(bp, v)).filter((w) => w !== null);
      const windows = wings.flatMap((w) => w.bp.windows);
      expect(windows.length, bp.archetype).toBeGreaterThan(0);
      expect(buildNearModularShell(bp, named).filter((p) => p.glass).length, bp.archetype).toBeGreaterThanOrEqual(windows.length);
    }
  });

  it('have no window where another wing stands against the wall, nor in the way in', () => {
    for (const bp of LARGE)
      for (const vol of bp.massing.volumes) {
        const wing = wingOf(bp, vol);
        for (const o of wing?.bp.windows ?? []) {
          const door = o.storey === 0 && wingDoor(bp, vol, o.side);
          if (door) expect(Math.abs(o.offset - door.offset), bp.archetype).toBeGreaterThan((o.w + door.w) / 2);
          if (o.side !== 's' && o.side !== 'n') continue;
          const [x, z] = [vol.x + o.offset, vol.z + (o.side === 's' ? 1 : -1) * (vol.d / 2 + 0.25)];
          const level = (vol.baseStorey ?? 0) + o.storey;
          for (const v of bp.massing.volumes)
            if (v !== vol && v.kind === 'rect' && !v.isVoid && level >= (v.baseStorey ?? 0) && level < (v.baseStorey ?? 0) + v.storeys)
              expect(Math.abs(x - v.x) < v.w / 2 && Math.abs(z - v.z) < v.d / 2, `${bp.archetype} ${vol.id}`).toBe(false);
        }
      }
  });

  it('are about as high from every distance', () => {
    for (const bp of [...LARGE, build('modern', 'barn', 14, 10, 1), build('medieval', 'barn', 12, 9, 1), build('medieval', 'watchtower', 7, 7)]) {
      const near = top(buildNearModularShell(bp, named));
      expect(Math.abs(top(buildMidFacade(bp, { named: true })) - near), `${bp.archetype} ${bp.kit} mid`).toBeLessThan(0.3);
      // The cross on a chapel, a flag or a chimney may be too small to see from there.
      expect(near - top(buildFarHull(bp)), `${bp.archetype} ${bp.kit} far`).toBeLessThan(
        bp.hasSmokestack || bp.archetype === 'vaulted-chapel' ? 6 : 1,
      );
    }
  });

  it('show one board with the name, near and far', () => {
    for (const bp of [...LARGE, build('modern', 'stadium', 30, 26), build('modern', 'barn', 14, 10)]) {
      expect(
        buildNearModularShell(bp, named).filter((p) => p.board),
        bp.archetype,
      ).toHaveLength(1);
      expect(
        buildMidFacade(bp, { named: true }).filter((p) => p.board),
        bp.archetype,
      ).toHaveLength(1);
    }
  });

  it('keep the way to the door free of columns, plank doors and bales', () => {
    for (const bp of [...LARGE, build('modern', 'barn', 14, 10, 2), build('medieval', 'barn', 10.5, 7.5, 2)]) {
      if (bp.kit === 'medieval' && bp.massing.volumes.some((v) => v.kind === 'canopy')) continue; // Their posts are older than this.
      const inTheWay = buildNearModularShell(bp, named).filter(
        (p) => p.houseLayer?.facadeOnly && p.y < 1.8 && p.y + p.h > 0.5 && p.z > bp.footprint.d / 2 - 2.4 && Math.abs(p.x) + p.w / 2 < 0.65,
      );
      expect(inTheWay, `${bp.archetype} ${bp.kit}`).toEqual([]);
    }
  });
});

describe('a barn', () => {
  it('is built of boards, without a house’s windows', () => {
    for (const kit of ['modern', 'medieval', 'industrial', 'steampunk', 'solarpunk']) {
      const parts = buildNearModularShell(build(kit, 'barn', 14, 10, 2), named);
      expect(
        parts.some((p) => p.glass),
        kit,
      ).toBe(false);
      expect(
        parts.some((p) => p.finish === 'boards' && p.houseLayer?.role === 'wall' && !p.houseLayer.facadeOnly),
        kit,
      ).toBe(true);
      // Bales by the door.
      expect(parts.filter((p) => p.finish === 'thatch' && p.s === 'box' && p.h < 0.5).length, kit).toBe(3);
    }
  });
});

describe('houses', () => {
  it('have a bay on some fronts, always over people’s heads', () => {
    let bays = 0;
    for (let i = 0; i < 40; i++) {
      const bp = build(['modern', 'medieval', 'industrial', 'steampunk', 'arcane', 'solarpunk'][i % 6]!, 'home', 13, 9.5, 2 + (i % 2), `h${i}`);
      const at = bayAt(bp);
      if (at === null) continue;
      bays++;
      const out = buildNearModularShell(bp, named).filter((p) => p.glass && p.z > bp.footprint.d / 2 + 0.2);
      expect(out.length).toBeGreaterThan(0);
      for (const p of out) expect(p.y).toBeGreaterThan(2.6);
    }
    expect(bays).toBeGreaterThan(6);
    expect(bays).toBeLessThan(30);
  });

  it('have no factory chimney', () => {
    expect(build('industrial', 'home', 13, 9.5).hasSmokestack).toBe(false);
  });
});
