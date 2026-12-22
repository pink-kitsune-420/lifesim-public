import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { WorldController } from '../src/lib/world/world-controller';
import { buildRoomActivityStations } from '../src/lib/world/activity-stations';
import { AICompanionManager, generateCompanionReply } from '../src/lib/world/ai-companions';

function makeTestGame(): Game {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  return Game.create(content, 'city.new-in-town', {
    seed: 1,
    player: { name: 'Sam', pronouns: 'he', age: 27 },
  });
}

describe('host-driven AI social companions', () => {
  it('configures 0..N companions, ticks autonomous room navigation, and provides zero-LLM offline fallback', async () => {
    const game = makeTestGame();
    const ctrl = new WorldController(game);
    const zone = ctrl.getZone();
    const place = game.world.places[game.player.location]!;
    const stations = buildRoomActivityStations(place, zone.room, zone);

    const mgr = new AICompanionManager();
    mgr.setCount(0, zone);
    expect(mgr.getCompanions().length).toBe(0);

    mgr.setCount(3, zone);
    expect(mgr.getCompanions().length).toBe(3);

    // Tick enough seconds to trigger autonomous target picking & movement
    for (let i = 0; i < 30; i++) mgr.tick(0.25, zone, stations);
    const actors = mgr.toWorldActors();
    expect(actors.length).toBe(3);
    expect(actors.every((a) => a.kind === 'companion' && a.roomId === zone.room.id)).toBe(true);

    const reply = await generateCompanionReply(game, mgr.getCompanions()[0]!, 'Want to play chess?', { allowHostLlm: false });
    expect(reply.source).toBe('offline-fallback');
    expect(reply.text.length).toBeGreaterThan(10);
  });
});
