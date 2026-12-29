import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  characterRigPaletteOf,
  DEFAULT_MODS,
  drip,
  isRainedOn,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  asWorn,
  wetnessOf,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { soaksUp } from '../src/lib/rig3d/wet-cloth';

const light = (hex: string) => {
  const c = new THREE.Color(hex);
  return c.r + c.g + c.b;
};
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
function start(weather: string): Game {
  const game = Game.create(content, 'city.new-in-town', { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  game.setFlag(undefined, 'weather', { id: weather, label: weather, line: '' });
  game.setFlag(game.player.id, 'hasActed', true);
  return game;
}
const outside = (game: Game, more = {}) => game.emit('world.position', { place: game.player.location, room: null, x: 40, z: 9, yaw: 0, ...more });

describe('getting wet', () => {
  it('happens out in the rain, and not under a roof, an umbrella or a clear sky', () => {
    const game = start('rain');
    const me = game.player.id;
    expect(isRainedOn(game, me)).toBe(false);
    outside(game);
    expect(isRainedOn(game, me)).toBe(true);
    game.advance(15);
    expect(wetnessOf(game, me)).toBeGreaterThan(0.6);
    expect(Game.replay(content, game.log).world).toEqual(game.world);

    game.give(me, 'umbrella', 1);
    expect(isRainedOn(game, me)).toBe(false);
    const dry = start('sunny');
    outside(dry);
    dry.advance(60);
    expect(wetnessOf(dry, dry.player.id)).toBe(0);
  });

  it('wears off bit by bit, sooner with a towel or dry clothes', () => {
    const game = start('sunny');
    const me = game.player.id;
    drip(game, me);
    expect(wetnessOf(game, me)).toBe(1);
    const seen = [1, 2, 3, 4].map(() => (game.advance(45), wetnessOf(game, me)));
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeLessThan(seen[i - 1]!);
    expect(seen.at(-1)).toBe(0);

    drip(game, me);
    game.perform('core-life.dry-off||');
    expect(wetnessOf(game, me)).toBe(0);
    drip(game, me);
    game.emit('style.wear', { who: me, outfit: 'casual' });
    expect(wetnessOf(game, me)).toBe(0);
  });

  it('darkens what people wear and their hair, never their skin, and leaves the saved look alone', () => {
    const game = start('sunny');
    const me = game.player.id;
    const dry = characterRigPaletteOf(game, me);
    expect(asWorn(dry)).toBe(dry);
    drip(game, me);
    const now = characterRigPaletteOf(game, me);
    expect([now.wet, now.top, now.hair]).toEqual([1, dry.top, dry.hair]);
    const wet = asWorn(now);
    for (const k of ['top', 'bottom', 'hair', 'shoes'] as const) expect(light(wet[k]!), k).toBeLessThan(light(dry[k]!));
    expect(wet.skin).toBe(dry.skin);
  });

  it('shows on a 3D figure without a rebuild, stays opaque, and dries back to exactly what it was', () => {
    for (const style of ['semi-realistic-anime', 'editorial-realism']) {
      const rig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ topStyle: 'tee' }, { age: 27, dressState: 'clothed' }),
        resolveArtStyle(style).render,
      );
      try {
        const look = () => {
          const out = new Map<string, { color: number; rough: number; clear: boolean }>();
          rig.root.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            [o.material].flat().forEach((m: THREE.MeshStandardMaterial, i) => {
              if (m.isMeshStandardMaterial)
                out.set(`${o.uuid}.${i}`, { color: m.color.r + m.color.g + m.color.b, rough: m.roughness, clear: m.transparent || m.opacity < 1 });
            });
          });
          return out;
        };
        const dry = look();
        rig.setWet!(1);
        const wet = look();
        const changed = [...wet].filter(([k, v]) => v.color < dry.get(k)!.color - 1e-4);
        expect(changed.length, style).toBeGreaterThan(2);
        for (const [k, v] of wet) expect(v.clear).toBe(dry.get(k)!.clear);
        for (const [k, v] of changed) expect(v.rough).toBeLessThanOrEqual(dry.get(k)!.rough);
        const skin = rig.root.getObjectByName('head_skin')!;
        expect(changed.some(([k]) => k.startsWith(skin.uuid))).toBe(false);
        rig.setWet!(0);
        expect(look()).toEqual(dry);
      } finally {
        rig.dispose();
      }
    }
  });

  it('starts out clean, also where nobody says how dirty it is, as in the character creator', () => {
    const cloth = soaksUp(new THREE.MeshStandardMaterial(), 'cloth');
    expect(cloth.sheen.value).toBe(0);
    expect(cloth.age.value.toArray()).toEqual([0, 0]);
    expect(cloth.stains.value.map((v) => v.w)).toEqual([0, 0]);
  });
});
