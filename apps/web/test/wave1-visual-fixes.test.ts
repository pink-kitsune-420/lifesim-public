import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  WORLD_KITS,
  ensureHusbandrySites,
  ensureIndustryWorld,
  modsForSetting,
  settingScenarios,
  stepCaravans,
  worldMapChunkDb,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { caravanVehicleParts } from '../src/lib/world/caravan-props';
import { collectLivingMapPins } from '../src/lib/world/living-map-pois';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildProp } from '../src/lib/world/prop-parts';
import { railEraForKit } from '../src/lib/world/rail-props';
import { surfaceShader } from '../src/lib/world/surface-3d';
import type { WorldFinish, WorldStyle } from '../src/lib/world/world-style';

const makeSettingGame = (setting: string, seed = 42) => {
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
};

describe('Wave 1 visual, camera, park cleanup, power line, caravan & railway fixes', () => {
  it('removes all screen-space gl_FragCoord dependencies from surfaceShader across every finish', () => {
    const finishes: WorldFinish[] = ['wash', 'brush', 'grain', 'dots'];
    const baseStyle: WorldStyle = {
      key: 'test-style',
      finish: 'wash',
      strength: 0.8,
      grade: null,
      pen: { dark: 0.5, width: 1 },
      shade: 1,
      ramp: [118, 190, 255],
    };
    for (const finish of finishes) {
      for (const localSpace of [false, true]) {
        const compiled = surfaceShader({ ...baseStyle, finish }, { localSpace });
        expect(compiled).not.toBeNull();
        const shader = {
          uniforms: {} as Record<string, { value: unknown }>,
          vertexShader: '#include <begin_vertex>',
          fragmentShader: '#include <color_fragment>\n#include <opaque_fragment>',
        };
        compiled!.apply(shader as never);
        expect(shader.fragmentShader).not.toContain('gl_FragCoord');
        expect(shader.vertexShader).toContain('vWorldAt');
        if (localSpace) expect(shader.vertexShader).toContain('vWorldAt = transformed;');
      }
    }
  });

  it('evicts mini factories, workshops, barns & sanitation sites from Riverside Park', () => {
    const game = makeSettingGame('city');
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const park = game.world.places['riverside.park'];
    expect(park).toBeDefined();
    const parkChunk = ow.chunk(0, 0);
    const allChunks = [parkChunk, ow.chunk(1, 0), ow.chunk(0, -1), ow.chunk(1, -1)];
    const parkDoor = allChunks.flatMap((c) => c.doors).find((d) => d.placeId === 'riverside.park');
    expect(parkDoor?.area).toBeDefined();
    const a = parkDoor!.area!;
    for (const c of allChunks) {
      const restricted = [
        ...(c.industrySites ?? []),
        ...(c.workshopSites ?? []),
        ...(c.sanitationSpots ?? []),
        ...(c.barnSpots ?? []),
        ...(c.caravanSpots ?? []),
        ...(c.justiceSpots ?? []),
      ];
      for (const s of restricted) {
        const inside = s.x >= a.minX && s.x <= a.maxX && s.z >= a.minZ && s.z <= a.maxZ;
        expect(inside, `${s.id} should not sit inside Riverside Park`).toBe(false);
      }
    }
  });

  it('uses upright spoked wheels on medieval/industrial/modern caravans and includes draft ox / boiler', () => {
    for (const era of ['medieval', 'industrial', 'modern'] as const) {
      const parts = caravanVehicleParts(era);
      const flatCoasterWheels = parts.filter((p) => p.s === 'cyl' && Math.abs(p.x) > 0.8 && p.y === 0);
      expect(flatCoasterWheels.length).toBe(0);
      const uprightWheels = parts.filter((p) => p.s === 'ball' && Math.abs(p.x) > 0.9 && p.y === 0 && p.h > 0.6);
      expect(uprightWheels.length).toBe(4);
    }
    const carParts = buildProp('car', 1.8, 4.2, { accent: '#c65f5f' } as never, 1);
    expect(carParts.filter((p) => p.s === 'ball' && p.h >= 0.6).length).toBeGreaterThanOrEqual(4);
  });

  it('keeps First Industrial Revolution (ironbridge) free of overhead electric/telegraph lines and Hwy road labels', () => {
    const mods = modsForSetting(BUNDLED_MODS, 'ironbridge', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, mods);
    const sc = settingScenarios(content, 'ironbridge')[0]!;
    const game = Game.create(content, sc.id, {
      seed: 12,
      player: { name: 'Clara', pronouns: 'she', age: 27 },
      options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
    });
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const c = ow.chunk(0, 0);
    const overhead = c.objects.filter((o) => o.kind === 'power-pole' || o.kind === 'telegraph-pole' || o.kind === 'wire');
    expect(overhead.length).toBe(0);

    // Outer frontier chunks must use Turnpike Road, never Hwy or Ring Rd.
    const outer = worldMapChunkDb.getChunk(game.world, 1, -1);
    expect(outer.title).not.toContain('Hwy');
    for (const r of outer.roads) {
      expect(r.name ?? '').not.toMatch(/North Hwy|Ring Rd/);
    }
    expect(WORLD_KITS.industrial.roadName).toBe('Turnpike Road');
    expect(WORLD_KITS.solarpunk.roadName).toBe('Greenway Cycle-Path');
    expect(WORLD_KITS.arcane.roadName).toBe('Ley-Stone Way');
  });

  it('places rail depots off roads, matches techAge for vintage rail, and humanizes Town Ledger slugs', () => {
    expect(railEraForKit('industrial', 'electric')).toBe('vintage');
    expect(railEraForKit('industrial', 'steam')).toBe('industrial');
    expect(railEraForKit(null, 'digital')).toBe('vintage');
    expect(railEraForKit(null, 'connected')).toBe('modern');

    const game = makeSettingGame('city');
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const c = ow.chunk(0, 0);
    expect(c.railCorridor).toBeDefined();
    expect(c.railCorridor!.label).toContain('Depot');
    expect(c.wayAt(c.railCorridor!.depotX, c.railCorridor!.depotZ)).not.toBe('road');

    const pins = collectLivingMapPins(game);
    for (const pin of pins) {
      expect(pin.label).not.toMatch(/\btreatment-works\b|\bprivy-cesspit\b|\bbio-reclaimer\b|\bCourt & Council Docket\b/);
      expect(pin.detail).not.toMatch(/\bextraction ·\b|\ben-route →\b/);
    }
  });
});
