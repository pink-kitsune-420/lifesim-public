import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  applyCollisionWear,
  BUNDLED_MODS,
  DEFAULT_MODS,
  modsForSetting,
  setTowedHitch,
  towedHitchOf,
  vehicleMechanicsOf,
  vehiclesOf,
} from '@lifesim/bundled';

function bootCity(opts: Record<string, string> = {}) {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'city')!;
  return {
    content,
    game: Game.create(content, sc.id, {
      seed: 42,
      player: { name: 'Rowan', pronouns: 'she', age: 26 },
      options: { 'transport.mechanics': 'realistic', ...opts },
    }),
  };
}

describe('transport towed hitches and collision wear', () => {
  it('persists towed hitches across save/reload and Game.replay with zero RNG drift', () => {
    const { content, game } = bootCity();
    const me = game.player.id;
    const rngBefore = game.rng.snapshot();

    expect(towedHitchOf(game.world, me)).toBeNull();
    setTowedHitch(game, me, { id: 'cart-1', end: 1, behind: 'car' });
    expect(towedHitchOf(game.world, me)).toEqual({ id: 'cart-1', end: 1, behind: 'car' });
    expect(game.rng.snapshot()).toEqual(rngBefore);

    const saved = game.save();
    const loaded = Game.load(content, saved).game;
    expect(towedHitchOf(loaded.world, me)).toEqual({ id: 'cart-1', end: 1, behind: 'car' });

    const replayed = Game.replay(content, saved.log);
    expect(towedHitchOf(replayed.world, me)).toEqual({ id: 'cart-1', end: 1, behind: 'car' });

    // Clearing the hitch removes it cleanly on reload and leaves old saves without the flag compatible.
    setTowedHitch(loaded, me, null);
    expect(towedHitchOf(loaded.world, me)).toBeNull();
    expect(loaded.world.flags.towedHitches).toBeUndefined();
  });

  it('keeps old saves without towedHitches 100% compatible', () => {
    const { content, game } = bootCity();
    delete (game.world.flags as Record<string, unknown>).towedHitches;
    const loaded = Game.load(content, game.save()).game;
    expect(towedHitchOf(loaded.world, loaded.player.id)).toBeNull();
  });

  it('applies deterministic collision wear respecting mechanics mode and reinforced-chassis', () => {
    const { game } = bootCity({ 'transport.mechanics': 'realistic' });
    const { game: offGame } = bootCity({ 'transport.mechanics': 'off' });
    const me = game.player.id;
    game.setFlag(me, 'vehicles', [
      { uid: 'v1', kind: 'car', at: game.char(me).location, riding: true },
      { uid: 'v2', kind: 'car', at: game.char(me).location, mods: ['reinforced-chassis'] },
    ] as never);
    offGame.setFlag(offGame.player.id, 'vehicles', [{ uid: 'v1', kind: 'car', at: offGame.char(offGame.player.id).location }] as never);

    const rngBefore = game.rng.snapshot();
    // Low-speed taps cause zero wear
    expect(applyCollisionWear(game, me, 'v1', 0.8)).toBe(0);
    // Disabled mechanics mode causes zero wear
    expect(applyCollisionWear(offGame, offGame.player.id, 'v1', 9)).toBe(0);

    const dmgPlain = applyCollisionWear(game, me, 'v1', 8);
    const dmgArmored = applyCollisionWear(game, me, 'v2', 8);
    expect(dmgPlain).toBeGreaterThan(0);
    expect(dmgArmored).toBeLessThan(dmgPlain);
    expect(dmgArmored).toBeCloseTo(dmgPlain * 0.55, 0);

    const v1 = vehiclesOf(game, me).find((v) => v.uid === 'v1')!;
    expect(vehicleMechanicsOf(v1).chassis).toBeCloseTo(100 - dmgPlain, 1);
    expect(game.rng.snapshot()).toEqual(rngBefore);
  });
});
