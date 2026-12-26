import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { MONEY, setWorldPosition } from '@lifesim/mod-core-life';
import {
  applyTripWear,
  inferVehicleEra,
  installVehicleMod,
  LICENCE_FLAG,
  manufactureVehicle,
  paintVehicle,
  refuelVehicle,
  rideCheck,
  serviceVehicle,
  setVehicles,
  VEHICLE_MODS,
  vehicleHealthPct,
  vehicleMechanicsOf,
  vehiclePerformanceOf,
  vehiclesOf,
} from '../src';

const start = (setting = 'city', seed = 31, options: Record<string, string> = {}) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Marcus', pronouns: 'he', age: 30 },
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'transport.mechanics': 'gentle',
      ...options,
    },
  });
  game.emit('stats.set', { who: game.player.id, values: { [MONEY]: 5000 } });
  game.setFlag(game.player.id, LICENCE_FLAG, true as never);
  return { content, game };
};

describe('Slice 2 — vehicle mechanics, upgrades, custom paint, manufacturing & replay safety', () => {
  it('infers era-matched workshop themes cleanly across all 5 core settings', () => {
    for (const [setting, expected] of [
      ['city', 'modern'],
      ['aldermere', 'medieval'],
      ['ironbridge', 'industrial'],
      ['highspire', 'arcane'],
      ['farlight', 'scifi'],
    ] as const) {
      const { game } = start(setting, 5);
      expect(inferVehicleEra(game.world)).toBe(expected);
    }
  });

  it('applies wear/fuel deterministically by mechanics mode without touching game.rng and blocks seized/dry cars', () => {
    // Gentle vs realistic wear
    const gentle = start('city', 12, { 'transport.mechanics': 'gentle' });
    const realistic = start('city', 12, { 'transport.mechanics': 'realistic' });
    const off = start('city', 12, { 'transport.mechanics': 'off' });

    for (const { game } of [gentle, realistic, off]) {
      setVehicles(game, game.player.id, [{ uid: 'car-1', kind: 'car', at: game.player.location }]);
    }

    const rngBefore = gentle.game.rng.snapshot();
    applyTripWear(gentle.game, gentle.game.player.id, 'car-1', 15);
    expect(gentle.game.rng.snapshot()).toEqual(rngBefore);

    applyTripWear(realistic.game, realistic.game.player.id, 'car-1', 15);
    applyTripWear(off.game, off.game.player.id, 'car-1', 15);

    const mg = vehicleMechanicsOf(vehiclesOf(gentle.game, gentle.game.player.id)[0]!);
    const mr = vehicleMechanicsOf(vehiclesOf(realistic.game, realistic.game.player.id)[0]!);
    const mo = vehicleMechanicsOf(vehiclesOf(off.game, off.game.player.id)[0]!);

    expect(mg.odometerKm).toBe(15);
    expect(mr.engine).toBeLessThan(mg.engine);
    expect(mr.fuel).toBeLessThan(mg.fuel);
    expect(mo.odometerKm).toBe(0);
    expect(mo.fuel).toBe(100);

    // Out-of-fuel and seized-engine checks in rideCheck
    setVehicles(gentle.game, gentle.game.player.id, [
      { uid: 'car-1', kind: 'car', at: gentle.game.player.location, mechanics: { ...mg, fuel: 0, engine: 80 } },
    ]);
    expect(rideCheck(gentle.game, gentle.game.player.id, 'car')).toMatch(/Out of fuel/i);

    setVehicles(gentle.game, gentle.game.player.id, [
      { uid: 'car-1', kind: 'car', at: gentle.game.player.location, mechanics: { ...mg, fuel: 50, engine: 3 } },
    ]);
    expect(rideCheck(gentle.game, gentle.game.player.id, 'car')).toMatch(/Engine seized/i);

    // Off mode ignores dry/seized state
    setVehicles(off.game, off.game.player.id, [
      { uid: 'car-1', kind: 'car', at: off.game.player.location, mechanics: { ...mo, fuel: 0, engine: 0 } },
    ]);
    expect(rideCheck(off.game, off.game.player.id, 'car')).toBe(true);

    expect(Game.replay(gentle.content, gentle.game.log).world).toEqual(gentle.game.world);
  });

  it('supports service discounts from carried parts, canister refueling, all 6 upgrades, repainting, and manufacturing', () => {
    const { content, game } = start('city', 21);
    const me = game.player.id;

    // 1. Manufacture a Custom Roadster from real Slice 1 parts
    game.give(me, 'steel-plate', 2);
    game.give(me, 'machine-parts', 3);
    game.give(me, 'lubricant-oil', 2);
    game.give(me, 'electronics-kit', 1);
    const built = manufactureVehicle(game, me, 'custom-roadster', 'Crimson Comet');
    expect(built.ok).toBe(true);
    const uid = built.vehicle!.uid;
    expect(((game.world.flags.lore as unknown as { title: string }[] | undefined) ?? []).some((l) => l.title.includes('Crimson Comet'))).toBe(true);

    // 2. Wear it down, service with carried machine-parts discount
    applyTripWear(game, me, uid, 25);
    expect(vehicleHealthPct(vehiclesOf(game, me)[0]!)).toBeLessThan(95);
    game.give(me, 'machine-parts', 1);
    const cashBeforeService = game.stat(me, MONEY);
    const svc = serviceVehicle(game, me, uid, true);
    expect(svc.ok).toBe(true);
    expect(svc.usedParts).toContain('machine-parts');
    expect(cashBeforeService - game.stat(me, MONEY)).toBe(svc.cost);
    expect(vehicleHealthPct(vehiclesOf(game, me)[0]!)).toBe(100);

    // 3. Refuel with carried refined-fuel canister (zero cash cost)
    const cashBeforeFuel = game.stat(me, MONEY);
    game.give(me, 'refined-fuel', 1);
    const fuel = refuelVehicle(game, me, uid);
    expect(fuel.ok).toBe(true);
    expect(fuel.cost).toBe(0);
    expect(fuel.usedItem).toBe('refined-fuel');
    expect(game.stat(me, MONEY)).toBe(cashBeforeFuel);
    expect(vehicleMechanicsOf(vehiclesOf(game, me)[0]!).fuel).toBe(100);

    // 4. Install all 6 vehicle modifications and check multipliers
    for (const mod of VEHICLE_MODS) {
      expect(installVehicleMod(game, me, uid, mod.id).ok).toBe(true);
    }
    const perf = vehiclePerformanceOf(vehiclesOf(game, me)[0]!);
    expect(perf.speedMult).toBeCloseTo(1.22, 2);
    expect(perf.accelMult).toBeCloseTo(1.25, 2);
    expect(perf.brakeMult).toBeCloseTo(1.32, 2);
    expect(perf.wearMult).toBeCloseTo(0.55, 2);
    expect(perf.tireWearMult).toBeCloseTo(0.55, 2);
    expect(perf.fuelMult).toBeCloseTo(0.65, 2);
    expect(perf.extraCargo).toBe(6);

    // Duplicate install is refused
    expect(installVehicleMod(game, me, uid, 'turbo-tune').ok).toBe(false);

    // 5. Repaint & inspect `transport.rides` panel output
    expect(paintVehicle(game, me, uid, 'racing-red').ok).toBe(true);
    expect(vehiclesOf(game, me)[0]!.paint).toBe('#dc2626');

    const panel = game.content.panels.get('transport.rides')!;
    const view = panel.render(game, { viewer: me });
    const row = JSON.stringify(view);
    expect(row).toContain('Crimson Comet');
    expect(row).toContain('100% cond');
    expect(row).toContain('100% fuel');
    expect(row).toContain('25 km');
    expect(row).toContain('6 mods');

    // 6. Outdoor workshop `beside` token unlocks `transport.paint` even at a non-workshop place
    setWorldPosition(game, { place: game.player.location, room: null, x: 0, z: 0, yaw: 0, beside: ['workshop:test:ws'] });
    const paintOpts = game.options(me, { action: 'transport.paint' });
    expect(paintOpts.length).toBeGreaterThan(0);

    // 7. Exact replay equality
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
