import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, SLOTS, type SaveFile } from '@lifesim/engine';
import {
  autoFpvOf,
  BUNDLED_MODS,
  cardCensorStyleOf,
  cardPrivacyOf,
  chessRules,
  DEFAULT_MODS,
  DEFAULT_MP_TABLETOP_POLICY,
  isTabletopAssistAllowed,
  LIVE_INTERACTIONS_FLAG,
  liveInteractionOf,
  modsForSetting,
  MP_POLICY_FLAG,
  mpTabletopPolicyOf,
  setAutoFpv,
  setCardCensorStyle,
  setCardPrivacy,
  setLiveInteractionPov,
  setMpTabletopPolicy,
  settingScenarios,
  startBoard,
  startLiveInteraction,
  startPoker,
  startTabletopSession,
  tabletopSessionForActor,
} from '../src/index';

function bootCity(seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, 'city')[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Slice 9b: First-Person POV, Card Privacy & MP Tabletop Policy', () => {
  it('reads defaults, updates tabletop policy, and prunes world.flags.mpPolicy back to zero bytes when reset', () => {
    const { game } = bootCity(10);
    expect(game.world.flags[MP_POLICY_FLAG]).toBeUndefined();
    expect(mpTabletopPolicyOf(game.world)).toEqual(DEFAULT_MP_TABLETOP_POLICY);

    setMpTabletopPolicy(game, { turnClockSec: 60, timeoutPolicy: 'forfeit', allowCashStakes: false, defaultCardCensorStyle: 'frosted-bar' });
    expect(game.world.flags[MP_POLICY_FLAG]).toBeDefined();
    expect(mpTabletopPolicyOf(game.world).turnClockSec).toBe(60);
    expect(mpTabletopPolicyOf(game.world).timeoutPolicy).toBe('forfeit');
    expect(mpTabletopPolicyOf(game.world).allowCashStakes).toBe(false);
    expect(mpTabletopPolicyOf(game.world).defaultCardCensorStyle).toBe('frosted-bar');

    // Resetting all fields back to defaults prunes the flag completely.
    setMpTabletopPolicy(game, { ...DEFAULT_MP_TABLETOP_POLICY });
    expect(game.world.flags[MP_POLICY_FLAG]).toBeUndefined();
  });

  it('enforces PvP autoplay/hint gating while preserving PvE assist when allowed', () => {
    const { game } = bootCity(12);
    // Default policy disables PvP autoplay & hints, allows PvE assist.
    expect(isTabletopAssistAllowed(game.world, { isPvp: true, kind: 'autoplay' })).toBe(false);
    expect(isTabletopAssistAllowed(game.world, { isPvp: true, kind: 'hint' })).toBe(false);
    expect(isTabletopAssistAllowed(game.world, { isPvp: false, kind: 'autoplay' })).toBe(true);
    expect(isTabletopAssistAllowed(game.world, { isPvp: false, kind: 'hint' })).toBe(true);

    // Same-device / PvP chess match must suppress autoplay in rendered board panel.
    startBoard(game, null, chessRules, false, true);
    const pvpPanels = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
    const boardBlock = pvpPanels.flatMap((p) => p.blocks).find((b) => b.type === 'board');
    expect(boardBlock && boardBlock.type === 'board' ? boardBlock.autoplay : undefined).toBeUndefined();

    // Host can disable PvE assist too or disable cash stakes on poker.
    setMpTabletopPolicy(game, { allowPveAssist: false, allowCashStakes: false });
    expect(isTabletopAssistAllowed(game.world, { isPvp: false, kind: 'autoplay' })).toBe(false);
    expect(isTabletopAssistAllowed(game.world, { isPvp: false, kind: 'hint' })).toBe(false);

    startPoker(game, null, 'holdem');
    const pokerPanels = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
    const pokerBlock = pokerPanels.flatMap((p) => p.blocks).find((b) => b.type === 'pokerTable');
    if (pokerBlock && pokerBlock.type === 'pokerTable') {
      expect(pokerBlock.actions.some((a) => a.command === 'cash')).toBe(false);
    }
  });

  it('persists autoFpv, cardPrivacy, cardCensorStyle, and world.interact.pov through replay and legacy saves', () => {
    const { content, game } = bootCity(21);
    const legacy = structuredClone(game.save()) as SaveFile;

    expect(autoFpvOf(game)).toBe(false);
    expect(cardPrivacyOf(game)).toBe('off');
    expect(cardCensorStyleOf(game)).toBe('classic-back');

    setAutoFpv(game, true);
    setCardPrivacy(game, 'streamer-blur');
    setCardCensorStyle(game, 'pixel-blur');
    expect(autoFpvOf(game)).toBe(true);
    expect(cardPrivacyOf(game)).toBe('streamer-blur');
    expect(cardCensorStyleOf(game)).toBe('pixel-blur');

    const gRngCheck1 = bootCity(77).game;
    const gRngCheck2 = bootCity(77).game;
    startLiveInteraction(gRngCheck1, { stationKind: 'tabletop-game', stationId: 't1', label: 'Chess' });
    startLiveInteraction(gRngCheck2, { stationKind: 'tabletop-game', stationId: 't1', label: 'Chess' });
    setLiveInteractionPov(gRngCheck1, true);
    setLiveInteractionPov(gRngCheck1, false);
    setLiveInteractionPov(gRngCheck1, true);
    // Zero game.rng mutation from POV toggling!
    expect(gRngCheck1.rng.next()).toBe(gRngCheck2.rng.next());
    expect(liveInteractionOf(gRngCheck1.world, gRngCheck1.player.id)?.firstPerson).toBe(true);

    startTabletopSession(game, { tableId: 'mp:t1', gameKind: 'poker', multiplayerRoomId: 'room-9' });
    const tt = tabletopSessionForActor(game.world, game.player.id);
    expect(tt?.isPvp).toBe(true);
    expect(liveInteractionOf(game.world, game.player.id)?.firstPerson).toBe(true);

    const replayed = Game.load(content, game.save()).game;
    expect(autoFpvOf(replayed)).toBe(true);
    expect(cardPrivacyOf(replayed)).toBe('streamer-blur');
    expect(cardCensorStyleOf(replayed)).toBe('pixel-blur');
    expect(liveInteractionOf(replayed.world, replayed.player.id)?.firstPerson).toBe(true);

    const fromLegacy = Game.load(content, legacy).game;
    expect(fromLegacy.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
    expect(fromLegacy.world.flags[MP_POLICY_FLAG]).toBeUndefined();
    expect(autoFpvOf(fromLegacy)).toBe(false);
  });
});
