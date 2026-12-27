import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { findClimbSurface, planVault, stepVault, type ClimbableBox } from '../src/lib/world/climb-vault';
import { WorldController } from '../src/lib/world/world-controller';

describe('Wave 4 Slice 4B: smooth climbing onto furniture & jump/vault movement', () => {
  const bench: ClimbableBox = { minX: -0.8, maxX: 0.8, minZ: 1.0, maxZ: 1.55, baseM: 0, heightM: 0.45, label: 'Bench' };
  const table: ClimbableBox = { minX: -1.0, maxX: 1.0, minZ: 2.5, maxZ: 3.5, baseM: 0, heightM: 0.78, label: 'Table' };
  const tallWall: ClimbableBox = { minX: -5.0, maxX: 5.0, minZ: 4.0, maxZ: 4.4, baseM: 0, heightM: 2.8, label: 'Wall' };
  const wideBuilding: ClimbableBox = { minX: -4.0, maxX: 4.0, minZ: 1.0, maxZ: 6.0, baseM: 0, heightM: 0.9, label: 'Wide Block' };

  it('finds climbable furniture top surfaces within step-up height and ignores tall walls', () => {
    expect(findClimbSurface([bench], 0, 1.25, 0.1, 0.34)).toBeCloseTo(0.45, 5);
    expect(findClimbSurface([table], 0, 3.0, 0.45, 0.34)).toBeCloseTo(0.78, 5);
    // Ground-level feet (0) cannot auto-step straight onto a 0.78 m table without jumping
    expect(findClimbSurface([table], 0, 3.0, 0, 0.34)).toBeNull();
    // Tall walls are never climbable surfaces
    expect(findClimbSurface([tallWall], 0, 4.2, 0.8, 0.34)).toBeNull();
  });

  it('plans smooth collision-free vaults over low thin obstacles and refuses blocked/wide/tall ones', () => {
    const plan = planVault(
      [bench],
      0,
      0.6,
      0,
      1,
      0,
      0.34,
      () => false,
      () => 0,
    );
    expect(plan).not.toBeNull();
    expect(plan!.toZ).toBeGreaterThan(bench.maxZ + 0.34);
    expect(plan!.apexY).toBeGreaterThan(bench.heightM!);

    // Step vault through parabolic arc to clean landing
    let last = stepVault(plan!, 0.1);
    expect(last.done).toBe(false);
    expect(last.y).toBeGreaterThan(0.3);
    last = stepVault(plan!, 0.3);
    expect(last.done).toBe(true);
    expect(last.z).toBeCloseTo(plan!.toZ, 5);
    expect(last.y).toBeCloseTo(plan!.toY, 5);

    // Refuses vault when far side is blocked (zero AABB entrapment)
    expect(
      planVault(
        [bench],
        0,
        0.6,
        0,
        1,
        0,
        0.34,
        () => true,
        () => 0,
      ),
    ).toBeNull();

    // Refuses tall walls and wide structures
    expect(
      planVault(
        [tallWall],
        0,
        3.6,
        0,
        1,
        0,
        0.34,
        () => false,
        () => 0,
      ),
    ).toBeNull();
    expect(
      planVault(
        [wideBuilding],
        0,
        0.6,
        0,
        1,
        0,
        0.34,
        () => false,
        () => 0,
      ),
    ).toBeNull();
  });

  it('preserves replay determinism and indoor/outdoor jump/flight behavior in WorldController', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    const game = Game.create(content, 'city.new-in-town', {
      seed: 9,
      player: { name: 'Alex', pronouns: 'they', age: ADULT_AGE, bio: '', appearance: {} as never },
    });
    const logLen = game.log.length;
    const ctrl = new WorldController(game);
    ctrl.step(0.05, { jump: true, moveZ: 0 });
    for (let i = 0; i < 20; i++) ctrl.step(0.05, {});
    expect(ctrl.vaulting).toBe(false);
    expect(game.log.length).toBe(logLen);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
