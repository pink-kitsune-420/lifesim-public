import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { WorldController, recordWorldPosition } from '../src/lib/world/world-controller';

function makeGame() {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai'),
  );
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Riley', pronouns: 'they', age: 25 },
  });
}

describe('Slice 3 — outdoor nearby places & resident quick-talk loop', () => {
  it('discovers deduped outdoor district doors near Day-1 riverside.flat sorted by distance', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    const steppedOut = ctrl.stepOutside();
    expect(steppedOut).toBe(true);
    expect(ctrl.isOutside).toBe(true);

    const me = ctrl.getPlayer();
    const rawDoors = ctrl.getOpenWorld().doorsNear(me.x, me.z, 220);
    const seen = new Map<string, { placeId: string; label: string; distM: number }>();
    for (const d of rawDoors) {
      if (d.wild) continue;
      if (g.world.places[d.placeId]?.hidden) continue;
      const distM = Math.max(0, Math.round(Math.hypot(d.x - me.x, d.z - me.z)));
      const prev = seen.get(d.placeId);
      if (!prev || distM < prev.distM) {
        seen.set(d.placeId, { placeId: d.placeId, label: d.label, distM });
      }
    }
    const places = [...seen.values()].sort((a, b) => a.distM - b.distM);

    expect(places.length).toBeGreaterThanOrEqual(2);
    expect(places.every((p) => !p.placeId.includes('sewer'))).toBe(true);
    expect(places.some((p) => p.placeId === g.player.homeId)).toBe(true);
    expect(places.some((p) => p.placeId !== g.player.homeId)).toBe(true);
    for (let i = 1; i < places.length; i += 1) {
      expect(places[i]!.distM).toBeGreaterThanOrEqual(places[i - 1]!.distM);
    }
  });

  it('lists resident NPCs at oldtown.cafe and exposes an enabled talk.start option', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    expect(ctrl.stepOutside()).toBe(true);
    recordWorldPosition(g);
    const arrive = g.perform('core-life.arrive||oldtown.cafe');
    expect(arrive.ok).toBe(true);

    ctrl.syncFromGame(true, 1);

    const npcs = ctrl.getNpcsPresent().filter((n) => n.kind === 'npc' && !!g.world.characters[n.id]);
    expect(npcs.length).toBeGreaterThan(0);

    const options = g.options(g.player.id);
    const talkable = npcs.filter((n) => options.some((o) => o.enabled && o.actionId === 'talk.start' && o.target === n.id));
    expect(talkable.length).toBeGreaterThan(0);
  });
});
