import { describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  cartLength,
  DEFAULT_MODS,
  modsForSetting,
  roadCartOf,
  roadKind,
  lanesOf,
  settingScenarios,
  trafficModeOf,
  trafficOf,
} from '@lifesim/bundled';
import { cartDeck, cartKey } from '../src/lib/world/cart-parts';
import { deckParts, worldToDeck } from '../src/lib/world/decks';
import { trafficDeckOf } from '../src/lib/world/street-traffic';
import { teamReach } from '../src/lib/world/teams';
import { WorldController } from '../src/lib/world/world-controller';

vi.mock('../src/lib/session.svelte', () => ({ session: { game: null } }));

const looks = Array.from({ length: 960 }, (_, i) => i);
const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const start = () => {
  const game = Game.create(content, settingScenarios(content, 'aldermere')[0]!.id, { seed: 11, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  while (game.world.time % 1440 < 660) game.advance(15);
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  return { game, ctrl };
};

describe('carts', () => {
  it('come in many kinds, each with room for it and what pulls it in its lane', () => {
    const builds = new Map(looks.map((l) => [cartKey(roadCartOf(l)), roadCartOf(l)]));
    expect(builds.size).toBeGreaterThan(60);
    expect(new Set([...builds.values()].map((b) => `${b.wheels}${b.team}${b.pair}${!!b.cover}`)).size).toBeGreaterThanOrEqual(5);
    const lane = Math.min(...(['cobbled', 'high-street', 'dirt-road'] as const).flatMap((k) => lanesOf(roadKind(k)).map((l) => l.w)));
    for (const [key, build] of builds) {
      const deck = cartDeck(build);
      const parts = deckParts(deck);
      for (const p of parts) for (const n of [p.x, p.y, p.z, p.w, p.h, p.d]) expect(Number.isFinite(n), key).toBe(true);
      // A limb that lies quite flat has no way up to be drawn by.
      for (const p of parts) if (p.s === 'limb') expect(p.h, key).toBeGreaterThan(0);
      const wide = Math.max(...parts.map((p) => Math.abs(p.x) + (p.s === 'limb' ? 0 : p.w / 2)));
      expect(wide * 2, key).toBeLessThan(lane);
      expect(teamReach(deck.team!) - deck.sides[0]![0], key).toBeLessThanOrEqual(cartLength(build) + 0.1);
      // Nobody sits in the hay.
      for (const f of deck.fixtures.slice(1)) expect(f.z + f.d / 2, key).toBeLessThan(deck.helm.z - 0.1);
    }
  });

  it('drive about a medieval town, each with a carter, without going through anything', () => {
    const { game, ctrl } = start();
    expect(trafficModeOf(game.world)).toBe('medieval-cart');
    const open = ctrl.getOpenWorld();
    const people = Object.keys(game.world.characters).length;
    const before = JSON.stringify(game.save().log?.length ?? 0);
    const seen = new Set<number>();
    let driven = 0;
    const hits = new Set<string>();
    for (const [x, z] of [
      [100, 86],
      [60, 60],
    ] as const) {
      ctrl.goTo(x, z);
      for (let i = 0; i < 900; i++) {
        ctrl.step(0.05, {});
        if (i % 6) continue;
        const boxes = open.traffic;
        open.traffic = [];
        for (const c of trafficOf(game.world).cars) {
          driven += c.speed;
          if (Math.hypot(c.x - x, c.z - z) > 60) continue;
          seen.add(c.id);
          const { at } = trafficDeckOf(game, c)!;
          for (const m of [-1.2, 0, 1.2, 3])
            if (open.blocked(at.x + Math.sin(c.yaw) * m, at.z + Math.cos(c.yaw) * m, 0.65))
              hits.add(
                `${at.x.toFixed(0)},${at.z.toFixed(0)} yaw ${c.yaw.toFixed(1)} m ${m}: ${open
                  .chunkAt(at.x, at.z)
                  .objects.filter((o) => o.solid && Math.hypot(o.x - at.x, o.z - at.z) < 4 + Math.max(o.w, o.d) / 2 && o.kind !== 'building')
                  .map((o) => `${o.kind} ${o.x.toFixed(1)},${o.z.toFixed(1)}`)}`,
              );
        }
        open.traffic = boxes;
      }
    }
    expect(seen.size).toBeGreaterThan(3);
    expect(driven).toBeGreaterThan(0);
    expect([...hits]).toEqual([]);
    const me = ctrl.getPlayer();
    const animals = ctrl.getAnimals();
    const actors = ctrl.getNpcsInRoom();
    for (const c of trafficOf(game.world).cars.filter((q) => Math.hypot(q.x - me.x, q.z - me.z) < 60)) {
      const build = roadCartOf(c.look);
      const { deck, at } = trafficDeckOf(game, c)!;
      expect(animals.filter((a) => a.pulls === `car:${c.id}`)).toHaveLength(build.pair ? 2 : 1);
      const carter = actors.find((a) => a.id === `carter:${c.id}`)!;
      expect(worldToDeck(at, carter).z).toBeCloseTo(deck.helm.z, 3);
    }
    // They come from elsewhere: nobody of the town went missing for it, and nothing of it is saved.
    expect(Object.keys(game.world.characters)).toHaveLength(people);
    expect(JSON.stringify(game.save().log?.length ?? 0)).toBe(before);
  }, 60_000);
});
