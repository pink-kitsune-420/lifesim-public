import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  activeLiveInteractionsOf,
  advanceLiveInteraction,
  BUNDLED_MODS,
  cancelLiveInteraction,
  DEFAULT_MODS,
  interactionModeOf,
  LIVE_INTERACTIONS_FLAG,
  liveInteractionOf,
  modsForSetting,
  operateDeckMachine,
  paveTerrainAt,
  setInteractionMode,
  settingScenarios,
  startLiveInteraction,
  terrainDeltaAt,
  worldToTerrainCell,
} from '../src/index';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Live interactions state machine & Phase 1 polish', () => {
  it('defaults to live mode and switches cleanly between live, classic, and quick', () => {
    const { game } = bootSetting('city');
    expect(interactionModeOf(game)).toBe('live');
    expect(setInteractionMode(game, 'classic')).toBeNull();
    expect(interactionModeOf(game)).toBe('classic');
    expect(setInteractionMode(game, 'quick')).toBeNull();
    expect(interactionModeOf(game)).toBe('quick');
    expect(setInteractionMode(game, 'live')).toBeNull();
    expect(interactionModeOf(game)).toBe('live');
  });

  it('starts, advances step-by-step, completes, and prunes live interaction flags with zero rng drift', () => {
    const { content, game } = bootSetting('city');
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
    const rngBefore = JSON.stringify(game.rng);

    const started = startLiveInteraction(game, {
      actorId: game.player.id,
      stationKind: 'kitchen-stove',
      stationId: 'stove:1',
      label: 'Stove',
      x: 3,
      y: 0,
      z: 2,
    });
    expect(started.focusCamera).toBe(true);
    expect(started.steps.length).toBeGreaterThanOrEqual(2);
    expect(liveInteractionOf(game.world, game.player.id)?.stepIndex).toBe(0);
    expect(activeLiveInteractionsOf(game.world).length).toBe(1);

    const mid = advanceLiveInteraction(game, game.player.id);
    expect(mid.done).toBe(false);
    expect(mid.session?.stepIndex).toBe(1);
    expect(JSON.stringify(game.rng)).toBe(rngBefore);

    // Replay & compaction parity mid-session
    expect(Game.replay(content, game.log).world.flags[LIVE_INTERACTIONS_FLAG]).toEqual(game.world.flags[LIVE_INTERACTIONS_FLAG]);
    game.compact({ keepMinutes: 0, minFold: 1 });
    const loaded = Game.load(content, game.save()).game;
    expect(liveInteractionOf(loaded.world, loaded.player.id)?.stepIndex).toBe(1);

    const done = advanceLiveInteraction(game, game.player.id, { finishAll: true });
    expect(done.done).toBe(true);
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
  });

  it('cancels active sessions cleanly and supports legacy saves without liveInteractions', () => {
    const { content, game } = bootSetting('aldermere');
    startLiveInteraction(game, {
      stationKind: 'kitchen-fridge',
      stationId: 'larder:1',
      label: 'Larder',
    });
    expect(liveInteractionOf(game.world, game.player.id)).toBeTruthy();
    cancelLiveInteraction(game, game.player.id);
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();

    const save: SaveFile = game.save();
    const restored = Game.load(content, save).game;
    expect(liveInteractionOf(restored.world, restored.player.id)).toBeNull();
  });

  it('supports distinct concrete slab paving via paveTerrainAt and Concrete Lorry', () => {
    const { game } = bootSetting('city');
    paveTerrainAt(game, 12, 14, { material: 'concrete' });
    const c1 = worldToTerrainCell(12, 14);
    expect(terrainDeltaAt(game.world, c1.cx, c1.cy, c1.gx, c1.gz, 0)?.material).toBe('concrete');

    const res = operateDeckMachine(game, { specId: 'deck.concrete-lorry', actorId: game.player.id, x: 18, z: 14 });
    expect(res.ok).toBe(true);
    const c2 = worldToTerrainCell(18, 14);
    expect(terrainDeltaAt(game.world, c2.cx, c2.cy, c2.gx, c2.gz, 0)?.material).toBe('concrete');
  });
});
