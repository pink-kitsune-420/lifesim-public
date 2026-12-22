import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { registerCustomDialoguePreset, registerCustomMinigame, removeCustomDialoguePreset, removeCustomMinigame } from '../src/index';

function makeGame() {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  return {
    content,
    game: Game.create(content, 'city.new-in-town', {
      seed: 77,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    }),
  };
}

describe('event-sourced dialogue presets & custom minigames replay (F-002)', () => {
  it('replays register and remove operations deterministically via Game.replay', () => {
    const { content, game } = makeGame();

    registerCustomDialoguePreset(game, {
      id: 'replay-test-preset',
      label: 'Replay Test',
      icon: '💬',
      intent: 'chat',
      placeholder: 'Say something warm…',
      promptHint: 'Keep lines brief and warm.',
      topicChips: ['coffee', 'weather'],
    });

    registerCustomMinigame(game, {
      id: 'replay-test-game',
      title: 'Replay Rhythm',
      subtitle: 'Keep time for deterministic replay testing.',
      category: 'social',
      mechanic: 'rhythm',
      sceneProp: 'cafe-table',
      posePair: ['sit-cafe-idle', 'sit-cafe-sip'],
      outfitContext: 'casual',
      accent: '#f0a43a',
      rounds: 3,
      cues: ['Tap on the beat.'],
      bonus: { funMax: 6, xpMax: 10 },
    });

    const replayedAfterAdd = Game.replay(content, game.log);
    expect(replayedAfterAdd.unknown).toEqual([]);
    expect(replayedAfterAdd.world.flags['dialogue.customPresets']).toEqual(game.world.flags['dialogue.customPresets']);
    expect(replayedAfterAdd.world.flags.customMinigames).toEqual(game.world.flags.customMinigames);

    removeCustomDialoguePreset(game, 'replay-test-preset');
    removeCustomMinigame(game, 'replay-test-game');

    const replayedAfterRemove = Game.replay(content, game.log);
    expect(replayedAfterRemove.unknown).toEqual([]);
    expect(replayedAfterRemove.world.flags['dialogue.customPresets']).toBeUndefined();
    expect(replayedAfterRemove.world.flags.customMinigames).toEqual([]);
    expect(replayedAfterRemove.world).toEqual(game.world);
  });
});
