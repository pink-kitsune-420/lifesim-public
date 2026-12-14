import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { Box3, Vector3, type Mesh } from 'three';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  handlingProfile,
  registerHandlingProfile,
  sampleShoulderBag,
  characterRigPaletteOf,
  rigPaletteFromVisualSpec,
  garmentPieces,
  garmentMoves,
  carrySummary,
  setEquippedBag,
  homeContainerId,
  containerItemCount,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { placementMotion, placementPalette } from '../src/lib/rig3d/garment-placement';
import { render } from './port-test-utils';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
const tote = 'canvas-tote',
  messenger = 'messenger-bag';
function create() {
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.give(g.player.id, tote, 1);
  return g;
}
function option(g: Game, serial: number, mode: string, surface?: string) {
  return garmentMoves(g).find((o) => o.move.mode === mode && o.move.serial === serial && o.move.surface === surface)!;
}
function active(g: Game) {
  return carrySummary(g, g.player.id).activeBag;
}
describe('Shoulder bag ownership', () => {
  it('uses carry priority, replaces capacity on confirmation and preserves other items, slots and replay', () => {
    const g = create(),
      who = g.player.id;
    g.give(who, messenger, 1);
    g.give(who, 'knit-beanie', 1);
    g.emit('style.equip', { who, slot: 'accessory', garment: 'knit-beanie' });
    expect(active(g)?.id).toBe(messenger);
    setEquippedBag(g, who, tote);
    expect(active(g)?.capacity).toBe(4);
    expect(characterRigPaletteOf(g).wornBag?.item).toBe(tote);
    const before = g.save().world;
    const rig = buildProceduralAnimeRig(placementPalette(g, garmentPieces(g)[0]!), render);
    try {
      const m = placementMotion(rig, 'worn', 0.8, 0);
      for (let i = 0; i < 30; i++) m.step(0.1);
      m.decide('place');
      for (let i = 0; i < 20; i++) m.step(0.1);
      expect(g.world).toEqual(before);
    } finally {
      rig.dispose();
    }
    const stale = option(g, 1, 'place', 'console');
    expect(g.perform(stale.key).ok).toBe(true);
    expect(g.perform(stale.key).ok).toBe(false);
    expect(active(g)).toMatchObject({ id: messenger, capacity: 6 });
    expect(g.has(who, tote)).toBe(0);
    const loaded = Game.load(content, g.save()).game;
    expect(loaded.perform(option(loaded, 1, 'wear').key).ok).toBe(true);
    expect(active(loaded)?.id).toBe(tote);
    expect(loaded.player.flags.worn).toEqual({ accessory: 'knit-beanie' });
    expect(loaded.player.inventory).toEqual(before.characters[who]!.inventory);
    expect(Game.replay(content, loaded.log).world).toEqual(loaded.world);
  });
  it('indexes counted bags from style 0.1.3 including a stored copy exactly once', () => {
    const g = create(),
      who = g.player.id;
    const closet = homeContainerId(g.player.homeId!, 'closet');
    g.give(who, tote, 1);
    g.emit('storage.transfer', { who, from: 'person', to: closet, item: tote, qty: 1 });
    const old = g.save();
    old.mods.find((m) => m.id === 'style')!.version = '0.1.3';
    delete old.world.flags['style.garments'];
    const { game, migrated } = Game.load(content, old);
    expect(migrated.some((m) => m.includes('shoulder bags'))).toBe(true);
    expect(containerItemCount(game, closet, tote)).toBe(1);
    expect(garmentPieces(game)).toHaveLength(1);
    game.emit('storage.transfer', { who, from: closet, to: 'person', item: tote, qty: 1 });
    const copies = garmentPieces(game);
    expect(copies.map((p) => p.serial)).toEqual([1, 2]);
    expect(copies.map((p) => p.equipped)).toEqual([true, false]);
    expect(Game.load(content, game.save()).migrated).toEqual([]);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
  it('does not count placed bags, add phantom storage, or mint fresh copies on load', () => {
    const g = create();
    expect(g.perform(option(g, 1, 'place').key).ok).toBe(true);
    expect(active(g)).toBeNull();
    expect(characterRigPaletteOf(g).wornBag).toBeUndefined();
    const loaded = Game.load(content, g.save()).game;
    expect(loaded.perform(option(loaded, 1, 'collect').key).ok).toBe(true);
    expect(garmentPieces(loaded)).toMatchObject([{ serial: 1, equipped: true, item: tote }]);
    expect(active(loaded)?.capacity).toBe(4);
  });
});
describe('One-handed handling', () => {
  it('validates profile families and shape bounds and restores the same frozen defaults', () => {
    const original = handlingProfile(tote);
    const custom = { ...original, id: 'test.orchard:market', hand: 'right' as const };
    for (const bad of [{ strap: Infinity }, { height: 0.3 }, { width: -1 }, { item: 'knit-beanie' }, { trim: '#fff' }]) {
      expect(() => registerHandlingProfile({ ...custom, ...bad })).toThrow();
    }
    const off = registerHandlingProfile(custom);
    try {
      expect(handlingProfile(tote)).toMatchObject({ hand: 'right' });
      expect(Object.isFrozen(handlingProfile(tote))).toBe(true);
      expect(() => registerHandlingProfile(custom)).toThrow();
    } finally {
      off();
    }
    expect(handlingProfile(tote)).toBe(original);
  });
  it('lifts before moving out and samples the same path in both directions', () => {
    expect(() => sampleShoulderBag(NaN)).toThrow();
    expect(sampleShoulderBag(0.25)).toMatchObject({ grip: 1, lift: 0, out: 0 });
    expect(sampleShoulderBag(0.5)).toMatchObject({ lift: 1, carry: 0 });
    for (let i = 0; i <= 150; i++) {
      const { phase, ...values } = sampleShoulderBag(i / 100);
      expect(phase).toBeTruthy();
      expect(sampleShoulderBag(i / 100, true)).toMatchObject(values);
    }
  });
  it.each([
    [tote, '87', '90', 'jacket', 1],
    [messenger, '114', '114', 'parka', 0.78],
    [tote, '100', '100', 'blazer', 0],
  ] as const)('keeps the free hand independent and supports %s at height %s', (item, heightPct, shoulderPct, topStyle, height) => {
    const profile = handlingProfile(item);
    const rig = buildProceduralAnimeRig(
      { ...rigPaletteFromVisualSpec({ heightPct, shoulderPct, topStyle }), handlingBag: { profile, stowed: false } },
      render,
    );
    const d = rig.dressing!,
      bag = d.movingMesh!,
      worn = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
    const free = profile.hand === 'left' ? 'right' : 'left';
    let disposed = 0;
    bag.geometry.addEventListener('dispose', () => disposed++);
    try {
      expect(() => d.start([profile.hand], false, () => {})).toThrow(/Free/);
      d.start([free], false, () => {});
      const grip = d.step(0.1, [free])!;
      expect(grip[free]).toBeUndefined();
      expect(grip[profile.hand]).toBeDefined();
      d.cancel();
      const original = new Box3().setFromObject(worn, true);
      rig.setHandIkTarget!(free, new Vector3(0, 1, 0.3));
      const test = placementMotion(rig, 'worn', height, 0);
      for (let i = 0; i < 15; i++) test.step(0.05);
      expect(bag.visible).toBe(true);
      rig.setHandIkTarget!(profile.hand, new Vector3(0, 1, 0.3));
      expect(test.step(0.05).result).toBe('cancel');
      expect(worn.visible).toBe(true);
      expect(bag.visible).toBe(false);
      rig.setHandIkTarget!(profile.hand, null);
      const motion = placementMotion(rig, 'worn', height, 0);
      for (let i = 0; i < 60 && !d.held; i++) motion.step(0.05);
      expect(d.held).toBe(true);
      const palm = rig.root.getObjectByName(profile.hand === 'left' ? 'lMiddle1' : 'rMiddle1')!.getWorldPosition(new Vector3());
      const top = bag.localToWorld(new Vector3(0, profile.height + profile.strap, 0));
      expect(top.distanceTo(palm)).toBeLessThan(0.032);
      motion.decide('place');
      for (let i = 0; i < 40 && d.active; i++) motion.step(0.05);
      expect(motion.step(0).result).toBe('placed');
      const resting = new Box3().setFromObject(bag, true);
      expect(resting.min.y).toBeCloseTo(height + 0.003, 4);
      expect(resting.max.y - resting.min.y).toBeLessThan(original.max.y - original.min.y - 0.12);
    } finally {
      rig.dispose();
    }
    expect(disposed).toBe(1);
  });
});
