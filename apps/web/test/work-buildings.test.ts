import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  acquireBusiness,
  availableBusinessListings,
  ensureHusbandrySites,
  ensureIndustryWorld,
  modsForSetting,
  settingScenarios,
  stepCaravans,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { collectLivingMapPins } from '../src/lib/world/living-map-pois';
import { OpenWorld } from '../src/lib/world/open-world';

function makeGame(setting: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, setting)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Vera', pronouns: 'she', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  if (content.isLoaded('animals')) ensureHusbandrySites(game);
  if (content.isLoaded('industry')) {
    ensureIndustryWorld(game);
    stepCaravans(game);
  }
  return game;
}

describe('Slice C — Full-sized walkable modular work buildings', () => {
  it('replaces mini industry, workshop, barn, courthouse, and sanitation props with full-sized modular buildings', () => {
    for (const setting of ['city', 'ironbridge', 'aldermere']) {
      const game = makeGame(setting);
      const ow = new OpenWorld(game.world);
      ow.refresh();
      const c = ow.chunk(0, 0);
      const workObjs = c.objects.filter((o) => /:industry:|:workshop:|:barn:|:justice:|:san:/.test(o.id));
      expect(workObjs.length, `${setting} should place full-sized work buildings`).toBeGreaterThanOrEqual(1);
      for (const o of workObjs) {
        expect(o.kind, `${o.id} must be a real building, not a mini site prop`).toBe('building');
        expect(o.blueprint, `${o.id} must carry a BuildingBlueprint`).toBeDefined();
        expect(o.houseFall, `${o.id} must enable cutaway`).toBe(0);
        expect(o.w, `${o.id} width must be full-sized`).toBeGreaterThanOrEqual(7.5);
        expect(o.d, `${o.id} depth must be full-sized`).toBeGreaterThanOrEqual(6.0);
        expect(o.solid, `${o.id} must use split perimeterWallSolids so the door is walkable`).toBe(false);
        expect(o.lod?.far.length).toBeGreaterThanOrEqual(3);
        expect(o.lod?.nearBuilder?.().length).toBeGreaterThan(10);
        // Verify walking path into the center front door is clear of solid walls (ignoring ground plinth <= 0.35m and overhead roof >= 1.8m).
        const doorX = o.x;
        const doorZ = o.z + o.d / 2 - 0.1;
        const blocked = c.solids.some(
          (s) =>
            (s.baseM ?? 0) < 1.8 &&
            (s.baseM ?? 0) + (s.heightM ?? 3) > 0.6 &&
            s.minX < doorX + 0.1 &&
            s.maxX > doorX - 0.1 &&
            s.minZ < doorZ + 0.1 &&
            s.maxZ > doorZ - 0.1,
        );
        expect(blocked, `${o.id} street doorway must be walkable`).toBe(false);
        // Verify a walkable outdoor entry spot 2.2 m south of the front doorway is clear of building solids.
        const yardZ = o.z + o.d / 2 + 2.2;
        const yardBlocked = c.solids.some((s) => s.minX < doorX + 0.2 && s.maxX > doorX - 0.2 && s.minZ < yardZ + 0.2 && s.maxZ > yardZ - 0.2);
        expect(yardBlocked, `${o.id} entry yard 2.2 m south of doorway must be walkable`).toBe(false);
        // Verify no road overlaps the building center.
        expect(c.wayAt(o.x, o.z)).not.toBe('road');
      }
      // Verify map pins still resolve cleanly.
      const pins = collectLivingMapPins(game);
      expect(pins.length).toBeGreaterThan(0);
    }
  });

  it('attaches owned business signboards onto the real storefront building without spawning a free-standing site prop', () => {
    const game = makeGame('city');
    const listing = availableBusinessListings(game)[0];
    expect(listing).toBeDefined();
    game.addStats(game.player.id, { money: 5000 });
    const acq = acquireBusiness(game, game.player.id, listing!.id, 'owned');
    expect(acq.ok).toBe(true);

    const ow = new OpenWorld(game.world);
    ow.refresh();
    const chunks = [ow.chunk(0, 0), ow.chunk(1, 0), ow.chunk(0, -1), ow.chunk(1, -1)];
    const freeBizProps = chunks.flatMap((c) => c.objects).filter((o) => o.kind === 'site' && o.id.includes(':biz:'));
    expect(freeBizProps.length).toBe(0);
    const bizSpots = chunks.flatMap((c) => c.businessSpots ?? []);
    expect(bizSpots.length).toBeGreaterThanOrEqual(1);
  });

  it('never places two work buildings overlapping each other across town chunks', () => {
    for (const setting of ['city', 'ironbridge', 'aldermere']) {
      const game = makeGame(setting);
      const ow = new OpenWorld(game.world);
      ow.refresh();
      for (const [cx, cy] of [
        [0, 0],
        [1, 0],
        [0, -1],
        [1, -1],
      ] as const) {
        const c = ow.chunk(cx, cy);
        const work = c.objects.filter((o) => /:industry:|:workshop:|:barn:|:justice:|:san:/.test(o.id));
        for (let i = 0; i < work.length; i++) {
          for (let j = i + 1; j < work.length; j++) {
            const a = work[i]!;
            const b = work[j]!;
            const overlap = Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1;
            expect(overlap, `${setting} chunk (${cx},${cy}): ${a.id} overlaps ${b.id}`).toBe(false);
          }
        }
      }
    }
  });

  it('never places work buildings inside Riverside Park', () => {
    const game = makeGame('city');
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const allChunks = [ow.chunk(0, 0), ow.chunk(1, 0), ow.chunk(0, -1), ow.chunk(1, -1)];
    const parkDoor = allChunks.flatMap((c) => c.doors).find((d) => d.placeId === 'riverside.park');
    expect(parkDoor?.area).toBeDefined();
    const a = parkDoor!.area!;
    for (const c of allChunks) {
      for (const o of c.objects) {
        if (!/:industry:|:workshop:|:barn:|:justice:|:san:/.test(o.id)) continue;
        const overlap = o.x + o.w / 2 > a.minX && o.x - o.w / 2 < a.maxX && o.z + o.d / 2 > a.minZ && o.z - o.d / 2 < a.maxZ;
        expect(overlap, `${o.id} must not overlap Riverside Park`).toBe(false);
      }
    }
  });
});
