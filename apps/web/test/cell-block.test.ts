import { describe, expect, it } from 'vitest';
import { blueprintFor, type BuildingBlueprint } from '@lifesim/bundled';
import { buildModularInterior, modularDoorSpecs, perimeterWallSolids } from '../src/lib/world/modular-building';

const build = (placeKind: string, w: number, d: number, front: 'south' | 'north' = 'south', kit = 'modern') =>
  blueprintFor({ id: 'b', placeId: 'p', placeKind, kit: kit as BuildingBlueprint['kit'], w, d, storeys: 1, front });
const COURTS = (['south', 'north'] as const).flatMap((front) => [
  build('courthouse', 27.8, 18.8, front),
  build('courthouse', 21, 13.5, front, 'medieval'),
]);

describe('the cells of a courthouse', () => {
  it('stand in one row from wall to wall, along the wall furthest from whoever looks', () => {
    for (const bp of COURTS) {
      const { cells } = buildModularInterior(bp);
      const wing = bp.massing.volumes.find((v) => v.role === 'cellblock')!;
      const row = cells.sort((a, b) => a.minX - b.minX);
      expect(row.length).toBe(Math.floor((wing.w - 0.56) / 2.6));
      const sign = bp.front === 'north' ? -1 : 1;
      const ends = [wing.x * sign - wing.w / 2, ...row.flatMap((c) => [c.minX, c.maxX]), wing.x * sign + wing.w / 2];
      for (let i = 0; i < ends.length; i += 2) expect(ends[i + 1]! - ends[i]!, `${bp.front} ${i}`).toBeLessThan(0.5);
      for (const c of row) {
        expect(c.out).toEqual({ x: 0, z: 1 });
        expect(c.minZ - (wing.z * sign - wing.d / 2)).toBeLessThan(0.6);
      }
    }
  });

  it('have a fenced yard before them, with a way out to it', () => {
    for (const bp of COURTS) {
      const sign = bp.front === 'north' ? -1 : 1;
      const [yard, wing] = ['yard', 'cellblock'].map((role) => bp.massing.volumes.find((v) => v.role === role)!);
      const walls = perimeterWallSolids(bp, 0, 0).filter((s) => (s.baseM ?? 0) >= 0.2 && (s.baseM ?? 0) < 1);
      const shut = (x: number, z: number) => walls.some((s) => x > s.minX - 0.3 && x < s.maxX + 0.3 && z > s.minZ - 0.3 && z < s.maxZ + 0.3);
      const [x, z] = [yard!.x * sign, yard!.z * sign];
      expect(shut(x, z)).toBe(false);
      // Its door goes with the wall it hangs in, so that it never stands alone before the cells.
      const door = modularDoorSpecs({ id: 'b', x: 0, y: 0, z: 0, blueprint: bp }).find((q) => q.key.endsWith(':yard'))!;
      expect([door.outer, door.side]).toEqual([true, 's']);
      // From the corridor straight out into the yard, and no further.
      const steps = (from: number, to: number) => Array.from({ length: 80 }, (_, i) => from + ((to - from) * i) / 79);
      expect(steps(wing!.z * sign, z).some((q) => shut(x, q))).toBe(false);
      expect(steps(z, z + yard!.d).some((q) => shut(x, q))).toBe(true);
      expect(steps(x, x + yard!.w).some((q) => shut(q, z))).toBe(true);
      expect(steps(x, x - yard!.w).some((q) => shut(q, z))).toBe(true);
    }
  });
});

it('no door hangs in the middle of a floor: there is a wall beside every one', () => {
  for (const bp of [
    ...COURTS,
    build('stable', 16, 12, 'south', 'medieval'),
    build('smithy', 14, 10, 'south', 'medieval'),
    build('station', 22, 14),
  ]) {
    const walls = perimeterWallSolids(bp, 0, 0).filter((s) => (s.heightM ?? 0) > 1.5);
    for (const door of modularDoorSpecs({ id: 'b', x: 0, y: 0, z: 0, blueprint: bp }).filter((q) => q.interior)) {
      const along = door.side === 'e' || door.side === 'w';
      const beside = [-1, 1].every((k) => {
        const [x, z] = [door.x + (along ? 0 : k * 1.15), door.z + (along ? k * 1.15 : 0)];
        return walls.some((s) => x > s.minX - 0.4 && x < s.maxX + 0.4 && z > s.minZ - 0.1 && z < s.maxZ + 0.1);
      });
      expect(beside, `${bp.archetype} ${bp.front} ${door.key}`).toBe(true);
    }
  }
});
