import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  digTerrainAt,
  fillTerrainAt,
  gradeTerrainAt,
  hasTerrainEditsInChunk,
  modsForSetting,
  paveTerrainAt,
  recommendedShoringForWorld,
  settingScenarios,
  shoreTerrainAt,
  shoringStatusAt,
  strataAt,
  strataProfileAt,
  TERRAIN_DELTAS_FLAG,
  terrainCellToWorld,
  terrainChunkDeltasOf,
  terrainDeltaAt,
  terrainDeltasOf,
  terrainSurfaceOffsetAt,
  undergroundFloorAt,
  worldToTerrainCell,
  worldVerbsFor,
} from '../src/index';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Sparse terrain deltas, geological strata, and underground layers', () => {
  it('round-trips worldToTerrainCell / terrainCellToWorld cleanly including negative coordinates', () => {
    for (const [x, z] of [
      [0.5, 0.5],
      [191.5, 191.5],
      [-0.5, -0.5],
      [-193.2, 385.1],
    ] as const) {
      const cell = worldToTerrainCell(x, z);
      expect(cell.gx).toBeGreaterThanOrEqual(0);
      expect(cell.gx).toBeLessThan(96);
      expect(cell.gz).toBeGreaterThanOrEqual(0);
      expect(cell.gz).toBeLessThan(96);
      const center = terrainCellToWorld(cell.cx, cell.cy, cell.gx, cell.gz);
      expect(worldToTerrainCell(center.x, center.z)).toEqual(cell);
    }
  });

  it('produces deterministic geological strata bands and zero game.rng drift', () => {
    const { game } = bootSetting('city', 77);
    const rngBefore = JSON.stringify(game.rng.state);

    const profile = strataProfileAt(game.world, 0, 0, 12, 18);
    expect(profile.length).toBe(4);
    expect(profile[0]!.material).toBe('topsoil');
    expect(['clay', 'sand', 'gravel']).toContain(profile[1]!.material);
    expect(['limestone', 'bedrock', 'coal-seam']).toContain(profile[2]!.material);
    expect(['bedrock', 'iron-ore', 'coal-seam', 'crystal-seam']).toContain(profile[3]!.material);

    // Same coordinates & seed always match; repeated queries never touch game.rng.
    expect(strataAt(game.world, 0, 0, 12, 18, 1.4)).toEqual(profile[1]);
    expect(strataAt(game.world, 0, 0, 12, 18, 6.0)).toEqual(profile[3]);
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);
  });

  it('supports dig, quarry, fill-and-prune, grade, pave, and surface offset lookup', () => {
    const { game } = bootSetting('city', 5);
    const rngBefore = JSON.stringify(game.rng.state);
    expect(terrainDeltasOf(game.world)).toBeUndefined();
    expect(terrainSurfaceOffsetAt(game.world, 10, 10)).toBe(0);

    const d1 = digTerrainAt(game, 10, 10, { depthMm: 600 });
    expect(d1.cell?.depthMm).toBe(-600);
    expect(d1.cell?.kind).toBe('pit');
    expect(d1.yielded).toBeDefined();
    expect(terrainSurfaceOffsetAt(game.world, 10, 10)).toBeCloseTo(-0.6, 3);

    const d2 = digTerrainAt(game, 10, 10, { depthMm: 900 });
    expect(d2.cell?.depthMm).toBe(-1500);
    expect(d2.cell?.kind).toBe('quarry');

    // Fill back to level 0 — cell and empty chunk map must be pruned completely.
    fillTerrainAt(game, 10, 10, { depthMm: 1500 });
    expect(terrainSurfaceOffsetAt(game.world, 10, 10)).toBe(0);
    expect(hasTerrainEditsInChunk(game.world, 0, 0)).toBe(false);
    expect(terrainDeltasOf(game.world)).toBeUndefined();

    // Grade to a slight terrace and pave with asphalt.
    gradeTerrainAt(game, 14, 14, { targetDepthMm: 200 });
    expect(terrainSurfaceOffsetAt(game.world, 14, 14)).toBeCloseTo(0.2, 3);
    paveTerrainAt(game, 14, 14);
    const c = worldToTerrainCell(14, 14);
    expect(terrainDeltaAt(game.world, c.cx, c.cy, c.gx, c.gz, 0)?.paved).toBe(true);

    // Zero game.rng mutation across all edits.
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);
  });

  it('supports multi-layer underground shafts, tunnels, unsupported-span checks, and era-matched shoring', () => {
    const city = bootSetting('city', 19).game;
    const alder = bootSetting('aldermere', 19).game;
    const farlight = bootSetting('farlight', 19).game;

    expect(recommendedShoringForWorld(alder.world)).toBe('timber-shoring');
    expect(recommendedShoringForWorld(city.world)).toBe('steel-shoring');
    expect(recommendedShoringForWorld(farlight.world)).toBe('steel-shoring');

    // Open a surface shaft down to -2.4m then excavate a 3-cell tunnel at layer -1.
    digTerrainAt(city, 20, 20, { layer: 0, depthMm: 2400 });
    digTerrainAt(city, 20, 20, { layer: -1 });
    digTerrainAt(city, 22, 20, { layer: -1 });
    const t3 = digTerrainAt(city, 24, 20, { layer: -1 });
    expect(t3.shoring?.stable).toBe(false);
    expect(t3.shoring?.unsupportedSpan).toBeGreaterThan(2);

    // Open shaft cell has no ceiling; covered tunnel cell has ceiling at floor + 2.65m.
    const shaftHit = undergroundFloorAt(city.world, 20, 20, 0, -2.9);
    expect(shaftHit?.layer).toBe(-1);
    expect(shaftHit?.ceilingY).toBeNull();
    const tunnelHit = undergroundFloorAt(city.world, 24, 20, 0, -2.9);
    expect(tunnelHit?.layer).toBe(-1);
    expect(tunnelHit?.ceilingY).toBeCloseTo(-0.35, 2);

    // Shoring the middle cell splits the unshored span and stabilizes the whole tunnel.
    shoreTerrainAt(city, 22, 20, { layer: -1 });
    const mid = worldToTerrainCell(22, 20);
    const end = worldToTerrainCell(24, 20);
    expect(terrainDeltaAt(city.world, mid.cx, mid.cy, mid.gx, mid.gz, -1)?.shoringMaterial).toBe('steel-shoring');
    expect(shoringStatusAt(city.world, end.cx, end.cy, end.gx, end.gz, -1).stable).toBe(true);
  });

  it('loads v0.11.0-alpha saves cleanly, replays terrain edits identically, keeps payloads compact, and exposes 5 WorldVerbs', () => {
    const { content, game: fresh } = bootSetting('city', 31);
    const legacy = JSON.parse(JSON.stringify(fresh.save())) as SaveFile;
    delete legacy.world.flags[TERRAIN_DELTAS_FLAG];

    const { game, warnings, migrated } = Game.load(content, legacy);
    expect(warnings).toEqual([]);
    expect(migrated).toEqual([]);

    // Edit 26 cells (pit + quarry + underground tunnel + grade + pave).
    for (let i = 0; i < 12; i++) digTerrainAt(game, 30 + i * 2, 30, { layer: 0, depthMm: 600 + (i % 3) * 400 });
    for (let i = 0; i < 8; i++) digTerrainAt(game, 30 + i * 2, 32, { layer: -1 });
    for (let i = 0; i < 4; i++) shoreTerrainAt(game, 30 + i * 4, 32, { layer: -1 });
    gradeTerrainAt(game, 30, 34, { targetDepthMm: 150 });
    paveTerrainAt(game, 32, 34);

    // Exact replay parity (permanent event, NOT noise).
    expect(game.content.events.get('world.terrain.edit')?.noise).toBeFalsy();
    expect(Game.replay(content, game.log).world).toEqual(game.world);

    // Compact sparse payload well under 8 KB for 26 edited cells.
    const serialized = JSON.stringify(terrainDeltasOf(game.world));
    expect(serialized.length).toBeLessThan(8192);
    expect(Object.keys(terrainChunkDeltasOf(game.world, 0, 0) ?? {}).length).toBeGreaterThanOrEqual(22);

    // All 5 terrain WorldVerbs available across hands-on, queued, and managed.
    for (const mode of ['hands-on', 'queued', 'managed'] as const) {
      const ids = worldVerbsFor(game, 'terrain', mode).map((v) => v.id);
      for (const expected of ['terrain.dig', 'terrain.fill', 'terrain.grade', 'terrain.shore', 'terrain.pave']) {
        expect(ids, `${mode} missing ${expected}`).toContain(expected);
      }
    }
  });
});
