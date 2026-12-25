import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  ROAD_KINDS,
  carriageWidth,
  drivenBands,
  lanesOf,
  roadWidth,
  roadsOf,
  stripsOf,
  walkLine,
  worldMapChunkDb,
  type RoadKind,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { OpenWorld } from '../src/lib/world/open-world';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const games = content.scenarios
  .all()
  .map((s) => [s.id, Game.create(content, s.id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } })] as const);
const kinds = Object.values(ROAD_KINDS) as RoadKind[];

describe('the road kit', () => {
  it.each(kinds.map((k) => [k.id, k] as const))('%s: its strips add up, with traffic keeping right', (_id, kind) => {
    const strips = stripsOf(kind);
    expect(strips.reduce((n, s) => n + s.w, 0)).toBeCloseTo(roadWidth(kind));
    expect(strips[0]!.at - strips[0]!.w / 2).toBeCloseTo(-roadWidth(kind) / 2);
    const twoWay = new Set(lanesOf(kind).map((l) => l.dir)).size === 2;
    if (twoWay) for (const l of lanesOf(kind)) expect(Math.sign(l.at)).toBe(l.dir);
    for (const [a, b] of drivenBands(kind)) expect(b).toBeGreaterThan(a);
    expect(walkLine(kind)).toBeGreaterThanOrEqual(carriageWidth(kind) / 2);
    expect(walkLine(kind)).toBeLessThanOrEqual(roadWidth(kind) / 2);
  });

  it('gives city roads their real width', () => {
    expect(carriageWidth(ROAD_KINDS.avenue)).toBeGreaterThan(14);
    expect(carriageWidth(ROAD_KINDS.street)).toBeGreaterThan(9);
  });
});

describe('roads in town', () => {
  it.each(games)('%s: parked cars stand in the parking strip, clear of corners', (_id, game) => {
    const open = new OpenWorld(game.world);
    let cars = 0;
    for (const chunk of worldMapChunkDb.curatedChunks(game.world)) {
      const { runs, junctions } = roadsOf(chunk);
      // An airfield has one road going by.
      if (!chunk.field) expect(junctions.length).toBeGreaterThan(3);
      const lots = chunk.plots.filter((p) => p.kind === 'car-lot').length;
      const parked = open.chunk(chunk.cx, chunk.cy).objects.filter((o) => o.kind === 'car');
      cars += parked.length;
      let loose = 0;
      for (const car of parked) {
        const strip = runs.some((r) => {
          const off = r.axis === 'x' ? car.z - r.line : r.line - car.x;
          return stripsOf(r.kind).some((s) => s.use === 'parking' && Math.abs(s.at - off) < 0.01);
        });
        if (!strip) loose++;
        else for (const j of junctions) expect(Math.abs(car.x - j.x) > j.hx + 3 || Math.abs(car.z - j.z) > j.hz + 3).toBe(true);
      }
      expect(loose).toBe(lots * 4);
    }
    expect(cars).toBeGreaterThan(30);
  });

  it.each(games)('%s: roads run on across the edge of every town tile', (_id, game) => {
    const towns = worldMapChunkDb.curatedChunks(game.world);
    for (const c of towns) {
      const east = towns.find((o) => o.cx === c.cx + 1 && o.cy === c.cy);
      if (!east) continue;
      const ends = (chunk: typeof c, at: number) =>
        chunk.roads
          .filter((r) => r.y1 === r.y2 && (r.x1 === at || r.x2 === at))
          .map((r) => `${r.y1}:${r.road}`)
          .sort();
      expect(ends(c, 512)).toEqual(ends(east, 0));
    }
  });
});
