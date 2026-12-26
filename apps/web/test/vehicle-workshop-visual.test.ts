import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, setVehicles, settingScenarios, type VehicleEra, type VehicleModId } from '@lifesim/bundled';
import { vehicleModOverlayParts, vehicleWorkshopParts } from '../src/lib/world/garage-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { workshopMovers } from '../src/lib/world/station-movers';
import { parkedVehicles, rideSpecOf } from '../src/lib/world/street-things';

const ERAS: readonly VehicleEra[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];

const makeCity = () => {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  return Game.create(content, settingScenarios(content, 'city')[0]!.id, {
    seed: 37,
    player: { name: 'Devon', pronouns: 'he', age: 30 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'transport.mechanics': 'gentle' },
  });
};

describe('Slice 2 visual — era workshops, mod overlays, painted vehicles, OpenWorld & workshopMovers', () => {
  it('builds rich procedural geometry for all 5 era vehicle workshops', () => {
    for (const era of ERAS) {
      const parts = vehicleWorkshopParts(era);
      expect(parts.length).toBeGreaterThanOrEqual(11);
    }
  });

  it('builds visible aftermarket mod overlays for cargo-rack, reinforced-chassis, turbo-tune, and offroad-tires', () => {
    const base = vehicleModOverlayParts([], 1.8, 4.0, 1.5);
    expect(base.length).toBe(0);
    for (const mod of ['cargo-rack', 'reinforced-chassis', 'turbo-tune', 'offroad-tires'] as VehicleModId[]) {
      expect(vehicleModOverlayParts([mod], 1.8, 4.0, 1.5).length).toBeGreaterThanOrEqual(3);
    }
    const all = vehicleModOverlayParts(['cargo-rack', 'reinforced-chassis', 'turbo-tune', 'offroad-tires'], 1.8, 4.0, 1.5);
    expect(all.length).toBeGreaterThanOrEqual(16);
  });

  it('applies custom paint, name, mods, and performance multipliers in rideSpecOf and parkedVehicles', () => {
    const game = makeCity();
    const me = game.player.id;
    const plain = { uid: 'r-1', kind: 'custom-roadster', at: game.player.location };
    const upgraded = {
      uid: 'r-1',
      kind: 'custom-roadster',
      at: game.player.location,
      customName: 'Solar Flare',
      paint: '#dc2626',
      mods: ['turbo-tune', 'heavy-brakes', 'cargo-rack', 'reinforced-chassis'] as VehicleModId[],
    };

    const plainSpec = rideSpecOf(game, plain)!;
    const upSpec = rideSpecOf(game, upgraded)!;
    expect(upSpec.label).toBe('Solar Flare');
    expect(upSpec.topSpeed).toBeGreaterThan(plainSpec.topSpeed);
    expect(upSpec.accel).toBeGreaterThan(plainSpec.accel);
    expect(upSpec.brake).toBeGreaterThan(plainSpec.brake);

    const ow = new OpenWorld(game.world);
    setVehicles(game, me, [plain]);
    const [plainParked] = parkedVehicles(game, ow);
    setVehicles(game, me, [upgraded]);
    const [upParked] = parkedVehicles(game, ow);

    expect(upParked!.key).not.toBe(plainParked!.key);
    expect(upParked!.key).toContain('#dc2626');
    expect(upParked!.key).toContain('cargo-rack');
    expect(upParked!.parts.length).toBeGreaterThan(plainParked!.parts.length);
    expect(upParked!.parts.some((p) => p.c === '#dc2626')).toBe(true);
  });

  it('places workshopSites in OpenWorld and emits live welding sparks/embers/glyph motes', () => {
    const game = makeCity();
    const ow = new OpenWorld(game.world);
    ow.refresh();

    let found: ReturnType<OpenWorld['workshopsNear']>[number] | undefined;
    for (const cx of [-1, 0, 1]) {
      for (const cy of [-1, 0, 1]) {
        const ws = ow.chunk(cx, cy).workshopSites?.[0];
        if (ws) found = ws;
      }
    }
    expect(found).toBeTruthy();
    expect(found!.era).toBe('modern');
    expect(ow.workshopsNear(found!.x, found!.z, 5).length).toBeGreaterThanOrEqual(1);

    const movers = workshopMovers(game.world, ow, found!.x, found!.z, 1.25);
    expect(movers.length).toBe(4);
    expect(movers.every((m) => m.id.startsWith('ws-spark:'))).toBe(true);
  });
});
