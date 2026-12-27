import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, ROAD_KINDS, roadsOf, roadWidth, worldMapChunkDb } from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { WorldController } from '../src/lib/world/world-controller';

function makeGame(settingId: string) {
  const clashes = new Set(BUNDLED_MODS.find((m) => m.id === settingId)?.conflicts ?? []);
  const wanted = BUNDLED_MODS.filter(
    (m) => m.id === settingId || (!m.tags?.includes('setting') && !clashes.has(m.id) && m.id !== 'ai' && m.id !== 'ai-dialogue'),
  ).map((m) => m.id);
  const { content } = loadMods(BUNDLED_MODS, wanted);
  const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === settingId) ?? content.scenarios.all()[0]!;
  return {
    content,
    game: Game.create(content, scenario.id, {
      seed: 42,
      player: { name: 'Alex', pronouns: 'they', age: ADULT_AGE, bio: '', appearance: {} as never },
    }),
  };
}

describe('Wave 5 Slice 5A: organic pedestrian roads & era civic plazas', () => {
  it('defines pedestrian-only alley, promenade, and greenway kinds with speed === 0', () => {
    expect(ROAD_KINDS.alley.speed).toBe(0);
    expect(ROAD_KINDS.promenade.speed).toBe(0);
    expect(ROAD_KINDS.greenway.speed).toBe(0);
    expect(roadWidth(ROAD_KINDS.alley)).toBeGreaterThan(2);
    expect(roadWidth(ROAD_KINDS.promenade)).toBeGreaterThan(3);
    expect(roadWidth(ROAD_KINDS.greenway)).toBeGreaterThan(3);
  });

  it('places era plazas clear of buildings, roads, and rail corridors without mutating game.rng', () => {
    for (const setting of ['city', 'stone-hearth', 'aldermere', 'ironbridge', 'sunreach', 'highspire']) {
      const { content, game } = makeGame(setting);
      const rngBefore = game.rng.state;
      const ctrl = new WorldController(game);
      const open = ctrl.getOpenWorld();
      const chunks = open.near(ctrl.getPlayer().x, ctrl.getPlayer().z, 190);
      for (const ch of chunks) {
        if (!ch.town) continue;
        const mapChunk = worldMapChunkDb.getChunk(game.world, ch.cx, ch.cy);
        const { runs } = roadsOf(mapChunk);
        const plaza = ch.objects.find((o) => o.id.endsWith(':civic-plaza'));
        if (!plaza) continue;
        // Centerpiece must never overlap any building
        for (const b of ch.objects.filter((o) => o.kind === 'building')) {
          const hit = Math.abs(b.x - plaza.x) < (b.w + plaza.w) / 2 && Math.abs(b.z - plaza.z) < (b.d + plaza.d) / 2;
          expect(hit, `${setting} plaza overlaps building ${b.id}`).toBe(false);
        }
        // Centerpiece must never sit on a road carriageway
        for (const r of runs) {
          const [along, across] = r.axis === 'x' ? [plaza.x, plaza.z] : [plaza.z, plaza.x];
          const onRun = along > r.from && along < r.to && Math.abs(across - r.line) < roadWidth(r.kind) / 2;
          expect(onRun, `${setting} plaza overlaps road ${r.kind.id}`).toBe(false);
        }
        // Centerpiece must stay clear of rail corridor
        if (ch.railCorridor) {
          expect(Math.abs(plaza.z - ch.railCorridor.z), `${setting} plaza clears rail`).toBeGreaterThan(3);
        }
      }
      expect(game.rng.state).toBe(rngBefore);
      expect(Game.replay(content, game.log).world).toEqual(game.world);
    }
  });
});
