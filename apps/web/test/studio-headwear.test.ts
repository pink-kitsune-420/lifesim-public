import { Game, loadMods } from '@lifesim/engine';
import {
  rigPaletteFromVisualSpec,
  handlingProfile,
  registerHandlingProfile,
  registerOuterwearPath,
  sampleHeadwear,
  onOuterwearChange,
  characterRigPaletteOf,
  garmentMoves,
  garmentPieces,
  BUNDLED_MODS,
  DEFAULT_MODS,
} from '@lifesim/bundled';
import { describe, it, expect } from 'vitest';
import { Box3, Vector3 } from 'three';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { placementMotion, placementPalette } from '../src/lib/rig3d/garment-placement';
import { render } from './port-test-utils';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
const item = 'knit-beanie';
const builtIn = handlingProfile(item)!;
const profile = { ...builtIn, id: 'test.harbour:knit', lift: 0.17 };
function create() {
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  const who = g.player.id;
  g.emit('move', { who, to: g.player.homeId! });
  g.give(who, item, 1);
  g.emit('style.equip', { who, slot: 'accessory', garment: item });
  return g;
}
describe('Removable knit headwear', () => {
  it('validates data, freezes installs and keeps disposal scoped', () => {
    let events = 0;
    const off = onOuterwearChange(() => events++);
    expect(handlingProfile('unknown')).toBeUndefined();
    for (const bad of [
      { id: 'bare' },
      { item: 'wool-coat' },
      { trim: '#ff' },
      { lift: NaN },
      { seconds: 0 },
      { grip: -1 },
      { crown: 2 },
      { fold: 0.8 },
    ]) {
      expect(() => registerHandlingProfile({ ...profile, ...bad })).toThrow();
    }
    const first = registerHandlingProfile(profile);
    try {
      expect(Object.isFrozen(handlingProfile(item))).toBe(true);
      expect(() => registerHandlingProfile({ ...profile, item: 'other' })).toThrow();
      expect(() => registerHandlingProfile({ ...profile, id: 'test.hat:other' })).toThrow();
      expect(() =>
        registerOuterwearPath({ version: 1, style: profile.id, item: 'other', name: 'other', closure: 'open', seconds: 2, reach: 0.2, fold: 1 }),
      ).toThrow();
      expect(first()).toBe(true);
      const next = registerHandlingProfile(profile);
      expect(first()).toBe(false);
      expect(handlingProfile(item)).toEqual(profile);
      next();
      expect(handlingProfile(item)).toBe(builtIn);
      expect(events).toBe(4);
    } finally {
      first();
      off();
    }
  });
  it('clears the crown before lowering and reverses with identical transforms', () => {
    expect(() => sampleHeadwear(Infinity)).toThrow();
    expect(sampleHeadwear(0.2)).toMatchObject({ lift: 0, grip: 1 });
    expect(sampleHeadwear(0.62)).toMatchObject({ lift: 1, carry: 0 });
    for (let i = 0; i <= 150; i++) {
      const { phase, ...pose } = sampleHeadwear(i / 100);
      expect(sampleHeadwear(i / 100, true)).toMatchObject(pose);
      expect(phase).toBeTruthy();
    }
  });
  it('keeps the same serial and replays a complete equip cycle independently of the profile', () => {
    const g = create();
    const remove = registerHandlingProfile(profile);
    try {
      const base = characterRigPaletteOf(g);
      expect(base.wornHeadwear).toEqual(profile);
      expect(placementPalette(g, garmentPieces(g)[0]!)).toMatchObject({ top: base.top, handlingHeadwear: { stowed: false, profile } });
      expect(characterRigPaletteOf(g, g.player.id, 'casual', { dressState: 'basewear' }).wornHeadwear).toBeUndefined();
      const place = garmentMoves(g).find((o) => o.move.mode === 'place' && o.move.surface === 'console')!;
      expect(g.perform(place.key).ok).toBe(true);
      expect(characterRigPaletteOf(g).wornHeadwear).toBeUndefined();
      const save = g.save();
      expect(JSON.stringify(save)).not.toContain(profile.id);
      remove();
      const loaded = Game.load(content, save).game;
      expect(loaded.perform(garmentMoves(loaded).find((o) => o.move.mode === 'wear')!.key).ok).toBe(true);
      expect(characterRigPaletteOf(loaded).wornHeadwear).toBe(builtIn);
      expect(garmentPieces(loaded)[0]).toMatchObject({ serial: 1, item, equipped: true });
      expect(Game.replay(content, loaded.log).world).toEqual(loaded.world);
    } finally {
      remove();
    }
  });
  it.each([
    ['87', '90'],
    ['114', '114'],
  ])('keeps the resting rim fixed during approach, then refits at %s height and %s shoulder width', (heightPct, shoulderPct) => {
    const rig = buildProceduralAnimeRig(
      { ...rigPaletteFromVisualSpec({ heightPct, shoulderPct, topStyle: 'jacket' }), handlingHeadwear: { profile, stowed: true } },
      render,
    );
    try {
      const d = rig.dressing!;
      const motion = placementMotion(rig, 'surface', 0.78, 1.2);
      const cloth = d.movingMesh!;
      let samples = 0;
      for (let i = 0; i < 100 && !d.held; i++) {
        motion.step(0.05);
        if (motion.gap > 0) {
          const rim = cloth.getWorldPosition(new Vector3());
          expect(rim.z).toBeCloseTo(0.69, 5);
          expect(rim.y).toBeCloseTo(0.783, 5);
          samples++;
        }
      }
      expect(samples).toBeGreaterThan(4);
      expect(d.held).toBe(true);
      motion.decide('return');
      for (let i = 0; i < 100 && d.active; i++) motion.step(0.05);
      expect(motion.step(0).result).toBe('worn');
      expect(cloth.visible).toBe(false);
      expect(rig.root.getObjectByName('worn_headwear')!.visible).toBe(true);
    } finally {
      rig.dispose();
    }
  });
  it.each([0, 0.8, 1])('cancels, holds and rests above a %s metre support', (height) => {
    const game = create();
    const before = game.save().world;
    const rig = buildProceduralAnimeRig({ ...placementPalette(game, garmentPieces(game)[0]!), topStyle: 'blazer' }, render);
    const worn = rig.root.getObjectByName('worn_headwear')!;
    const coat = rig.root.getObjectByName('torso_clothing')!;
    const cloth = rig.dressing!.movingMesh!;
    let disposed = 0;
    cloth.geometry.addEventListener('dispose', () => disposed++);
    try {
      const cancel = placementMotion(rig, 'worn', height, 0);
      for (let i = 0; i < 25; i++) cancel.step(0.05);
      expect(cloth.visible).toBe(true);
      expect(worn.visible).toBe(false);
      rig.dressing!.cancel();
      expect(worn.visible).toBe(true);
      expect(cloth.visible).toBe(false);
      const motion = placementMotion(rig, 'worn', height, 0.5);
      for (let i = 0; i < 120 && !rig.dressing!.held; i++) motion.step(0.05);
      expect(rig.dressing!.held).toBe(true);
      expect(coat.visible).toBe(true);
      const joints = rig.getJointWorldPositions();
      const mid = new Vector3().lerpVectors(joints.lWrist!, joints.rWrist!, 0.5);
      expect(cloth.getWorldPosition(new Vector3()).distanceTo(mid)).toBeLessThan(0.035);
      motion.decide('place');
      for (let i = 0; i < 50 && rig.dressing!.active; i++) motion.step(0.05);
      expect(motion.step(0).result).toBe('placed');
      const bounds = new Box3().setFromObject(cloth, true);
      expect(bounds.min.y).toBeCloseTo(height + 0.003, 4);
      expect(bounds.getSize(new Vector3()).y).toBeLessThan(0.1);
      expect(game.world).toEqual(before);
    } finally {
      rig.dispose();
    }
    expect(disposed).toBe(1);
  });
});
