import { describe, expect, it } from 'vitest';
import { boardItem, BUILTIN_MINIGAMES, BUNDLED_MODS, DEFAULT_MODS, deckItem, matchOf, putOnSurface } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { WorldController } from '../src/lib/world/world-controller';
import {
  buildRoomActivityStations,
  completeActivityStation,
  findNearestActivityStation,
  launchActivityStation,
  seatActorAtStation,
} from '../src/lib/world/activity-stations';

function makeTestGame(): Game {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  return Game.create(content, 'city.new-in-town', {
    seed: 1,
    player: { name: 'Jordan', pronouns: 'she', age: 24 },
  });
}

describe('unified interactive activity & minigame stations', () => {
  it('binds living room furniture stations to chess, poker, and universal minigame mechanics', () => {
    const game = makeTestGame();
    const ctrl = new WorldController(game);
    // Games are played where a set has been put on a table.
    for (const item of [boardItem, deckItem]) {
      game.emit('item.add', { who: game.player.id, item, qty: 1 });
      const table = ctrl.getSurfaces().find((s) => s.label === 'Table')!;
      expect(putOnSurface(game, table, item, ctrl.getPlayer())).toBeNull();
    }
    ctrl.syncFromGame(false);
    const zone = ctrl.getZone();
    const place = game.world.places[game.player.location]!;
    expect(buildRoomActivityStations(place, zone.room, zone).some((s) => s.kind === 'chess' || s.kind === 'poker')).toBe(false);
    const stations = zone.stations;
    expect(stations.some((s) => s.kind === 'chess')).toBe(true);
    expect(stations.some((s) => s.kind === 'poker')).toBe(true);
    expect(stations.some((s) => s.kind === 'couch')).toBe(true);

    const chess = stations.find((s) => s.kind === 'chess')!;
    const found = findNearestActivityStation(stations, chess.x, chess.z, 2.0);
    expect(found?.id).toBe(chess.id);

    seatActorAtStation(ctrl, chess);
    expect(ctrl.getPlayer().posture).toBe('sit');

    launchActivityStation(game, chess);
    expect(matchOf(game)?.definition).toBe('standard-chess');

    // Verify all 8 minigame mechanics exist in BUILTIN_MINIGAMES and award outcomes cleanly
    const seenMechs = new Set(BUILTIN_MINIGAMES.map((m) => m.mechanic));
    for (const mech of ['precision', 'breath', 'focus', 'sequence', 'memory', 'sort', 'rhythm', 'observe'] as const) {
      expect(seenMechs.has(mech)).toBe(true);
    }
    const mgSpec = BUILTIN_MINIGAMES.find((m) => m.mechanic === 'focus')!;
    const mg = {
      ...stations[0]!,
      id: 'test:minigame',
      kind: 'minigame' as const,
      label: mgSpec.title,
      mechanic: mgSpec.mechanic,
      minigameSpec: mgSpec,
    };
    const outcome = completeActivityStation(game, mg, 92, false);
    expect(outcome).not.toBeNull();
    expect(outcome!.score).toBe(92);
    expect(outcome!.grade).toBe('Masterful');
  });
});
