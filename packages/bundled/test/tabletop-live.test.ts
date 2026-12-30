import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, SLOTS, type SaveFile } from '@lifesim/engine';
import exampleBoardPack from '../../../examples/packs/library-lines.json';
import {
  availableTabletopGamesOf,
  BUNDLED_MODS,
  chessRules,
  clearActiveTabletopGame,
  DEFAULT_MODS,
  joinTabletopSeat,
  leaveTabletopSession,
  LIVE_INTERACTIONS_FLAG,
  modsForSetting,
  packToMod,
  recordTabletopMove,
  settingScenarios,
  startBoard,
  startPoker,
  startSolitaire,
  startTabletopSession,
  TABLETOP_LIVE_FLAG,
  tabletopBanterOf,
  tabletopSessionForActor,
  tabletopSessionsOf,
} from '../src/index';

function bootSetting(settingId: string, seed = 42, extraMods: ReturnType<typeof packToMod>[] = []) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const okExtras = extraMods.map((r) => {
    if (!r.ok) throw new Error(r.errors.join(', '));
    return r.mod;
  });
  const { content } = loadMods([...BUNDLED_MODS, ...okExtras], [...mods, ...okExtras.map((m) => m.id)]);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Universal in-world tabletop & card games engine (tabletop-live)', () => {
  it('discovers built-in games and custom JSON board-rules packs via packToMod without duplicates', () => {
    const { game } = bootSetting('city', 7, [packToMod(exampleBoardPack)]);
    const games = availableTabletopGamesOf(game);
    const ids = games.map((g) => g.id);

    expect(ids).toContain('chess');
    expect(ids).toContain('checkers');
    expect(ids).toContain('poker');
    expect(ids).toContain('solitaire');
    expect(ids).toContain(exampleBoardPack.boards[0]!.id);
    // Built-in board-rules IDs should not be duplicated as custom entries.
    expect(ids.filter((id) => id === 'chess')).toHaveLength(1);
    expect(ids.filter((id) => id === 'american-checkers')).toHaveLength(0);

    const custom = games.find((g) => g.id === exampleBoardPack.boards[0]!.id)!;
    expect(custom.kind).toBe('custom-board');
    expect(custom.customRuleId).toBe(exampleBoardPack.boards[0]!.id);
    expect(custom.title).toBe(exampleBoardPack.boards[0]!.title);
  });

  it('enforces ADULT_AGE on seating and syncs Live Interaction Spine clips', () => {
    const { game } = bootSetting('city', 11);
    const minorId = 'npc.test-minor';
    // Bypass character.add (which already enforces 18+) solely to verify tabletop-live's own defense-in-depth guard.
    (game.world.characters as Record<string, typeof game.player>)[minorId] = {
      id: minorId,
      name: 'Invalid Age Fixture',
      pronouns: 'they',
      age: ADULT_AGE - 4,
      isPlayer: false,
      descriptor: 'fixture',
      location: game.player.location,
      stats: {},
      traits: [],
      conditions: {},
      inventory: {},
      flags: {},
      memories: [],
      routine: [],
    };

    const adultId = 'npc.test-adult';
    game.emit('character.add', {
      character: {
        id: adultId,
        name: 'Mira Vance',
        pronouns: 'she',
        age: ADULT_AGE + 8,
        isPlayer: false,
        descriptor: 'a neighbour',
        location: game.player.location,
        stats: {},
        traits: [],
        conditions: {},
        inventory: {},
        flags: {},
        memories: [],
        routine: [],
      },
    });

    // Underage companion is ignored on start and blocked from joining later.
    const boardSession = startTabletopSession(game, {
      tableId: 'cafe:table-1',
      gameKind: 'chess',
      companionId: minorId,
    });
    expect(boardSession).not.toBeNull();
    expect(boardSession!.seats.some((s) => s.actorId === minorId)).toBe(false);
    expect(joinTabletopSeat(game, 'cafe:table-1', minorId)).toBe(false);

    // Adult resident replaces the bot partner cleanly and cannot join twice.
    expect(joinTabletopSeat(game, 'cafe:table-1', adultId)).toBe(true);
    expect(joinTabletopSeat(game, 'cafe:table-1', adultId)).toBe(false);
    const updated = tabletopSessionForActor(game.world, game.player.id)!;
    expect(updated.seats.some((s) => s.actorId === adultId)).toBe(true);

    // Card games use deal-card clip while board games use move-piece.
    const cardSession = startTabletopSession(game, {
      tableId: 'bar:poker-1',
      gameKind: 'poker',
      companionId: adultId,
    });
    expect(cardSession).not.toBeNull();
    expect(tabletopSessionsOf(game.world)).toHaveLength(1);
    const live = (game.world.flags[LIVE_INTERACTIONS_FLAG] as Record<string, { steps: { clip: string }[] }>)[game.player.id];
    expect(live?.steps[0]?.clip).toBe('deal-card');
  });

  it('produces deterministic banter with zero game.rng drift', () => {
    const g1 = bootSetting('city', 123).game;
    const g2 = bootSetting('city', 123).game;
    startTabletopSession(g1, { tableId: 't:rng', gameKind: 'chess' });
    startTabletopSession(g2, { tableId: 't:rng', gameKind: 'chess' });

    const b1 = recordTabletopMove(g1, 't:rng', g1.player.id, { forceBanter: true });
    const b2 = recordTabletopMove(g2, 't:rng', g2.player.id, { forceBanter: true });
    recordTabletopMove(g1, 't:rng', g1.player.id, { forceBanter: true });
    // Even after extra tabletop moves, g1.rng and g2.rng must draw identical values.
    expect(g1.rng.next()).toBe(g2.rng.next());
    expect(b1?.text).toBe(b2?.text);
    expect(tabletopBanterOf(g1.world)).toHaveLength(1);
  });

  it('renders live PanelBlocks for chess, poker, and solitaire and clears cleanly', () => {
    const { game } = bootSetting('city', 55);

    startBoard(game, null, chessRules, false, false);
    const chessPanels = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
    expect(chessPanels.some((p) => p.blocks.some((b) => b.type === 'board'))).toBe(true);

    clearActiveTabletopGame(game);
    startPoker(game, null, 'holdem');
    const pokerPanels = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
    expect(pokerPanels.some((p) => p.blocks.some((b) => b.type === 'pokerTable'))).toBe(true);

    clearActiveTabletopGame(game);
    startSolitaire(game);
    const solPanels = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
    expect(solPanels.some((p) => p.blocks.some((b) => b.type === 'solitaire'))).toBe(true);

    clearActiveTabletopGame(game);
    const none = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
    expect(none.some((p) => p.blocks.some((b) => b.type === 'board' || b.type === 'pokerTable' || b.type === 'solitaire'))).toBe(false);
  });

  it('round-trips through replay, compaction, legacy saves, and prunes flags cleanly on leave', () => {
    const { content, game } = bootSetting('city', 31);
    const legacySave = structuredClone(game.save()) as SaveFile;

    startTabletopSession(game, {
      tableId: 'lib:board-1',
      gameKind: 'checkers',
      multiplayerRoomId: 'mp-room-7',
    });
    recordTabletopMove(game, 'lib:board-1', game.player.id, { forceBanter: true });
    expect(game.world.flags[TABLETOP_LIVE_FLAG]).toBeDefined();

    const saveActive = game.save();
    const replayed = Game.load(content, saveActive).game;
    expect(tabletopSessionForActor(replayed.world, replayed.player.id)?.multiplayerRoomId).toBe('mp-room-7');
    expect(tabletopBanterOf(replayed.world)).toHaveLength(1);

    game.compact({ keepMinutes: 0, minFold: 1 });
    const compacted = Game.load(content, game.save()).game;
    expect(tabletopSessionForActor(compacted.world, compacted.player.id)?.moveCount).toBe(1);

    leaveTabletopSession(compacted, compacted.player.id);
    expect(compacted.world.flags[TABLETOP_LIVE_FLAG]).toBeUndefined();
    expect(compacted.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();

    // Legacy save with zero tabletopLive flag loads untouched.
    const fromLegacy = Game.load(content, legacySave).game;
    expect(fromLegacy.world.flags[TABLETOP_LIVE_FLAG]).toBeUndefined();
    expect(tabletopSessionsOf(fromLegacy.world)).toHaveLength(0);
  });
});
