<script lang="ts">
  import { untrack } from 'svelte';
  import {
    availableTabletopGamesOf,
    checkersRules,
    chessRules,
    clearActiveTabletopGame,
    joinTabletopSeat,
    leaveTabletopSession,
    recordTabletopMove,
    startBoard,
    startPoker,
    startSolitaire,
    startTabletopSession,
    tabletopSessionForActor,
    type BoardRules,
    type TabletopGameEntry,
  } from '@lifesim/bundled';
  import { ADULT_AGE, SLOTS, type PanelBlock } from '@lifesim/engine';
  import { session } from '../../lib/session.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';
  import GameBoard from '../GameBoard.svelte';
  import PokerTable from '../PokerTable.svelte';
  import Solitaire from '../Solitaire.svelte';

  const view = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const tt = tabletopSessionForActor(g.world, g.player.id);
    if (!tt) return null;
    const games = availableTabletopGamesOf(g);
    const panels = g.panels(SLOTS.dialog, { viewer: g.world.playerId });
    let boardBlock: Extract<PanelBlock, { type: 'board' }> | null = null;
    let pokerBlock: Extract<PanelBlock, { type: 'pokerTable' }> | null = null;
    let solitaireBlock: Extract<PanelBlock, { type: 'solitaire' }> | null = null;
    for (const p of panels) {
      for (const b of p.blocks) {
        if (b.type === 'board' && !boardBlock) boardBlock = b;
        else if (b.type === 'pokerTable' && !pokerBlock) pokerBlock = b;
        else if (b.type === 'solitaire' && !solitaireBlock) solitaireBlock = b;
      }
    }
    const candidates = g
      .presentAt(g.player.location, g.player.id)
      .filter((c) => !c.isPlayer && (typeof c.age !== 'number' || c.age >= ADULT_AGE))
      .filter((c) => !tt.seats.some((s) => s.actorId === c.id));
    const turnKey = boardBlock
      ? `b:${tt.gameId}:${boardBlock.history?.length ?? 0}`
      : pokerBlock
        ? `p:${tt.gameId}:${pokerBlock.stage}:${pokerBlock.pot}:${pokerBlock.history.length}`
        : solitaireBlock
          ? `s:${tt.gameId}:${solitaireBlock.turn}`
          : '';
    return { tt, games, boardBlock, pokerBlock, solitaireBlock, candidates, turnKey };
  });

  let lastTurnKey = '';
  $effect(() => {
    const cur = view;
    if (!cur) {
      lastTurnKey = '';
      return;
    }
    const tk = cur.turnKey;
    if (!tk) return;
    if (lastTurnKey && tk !== lastTurnKey) {
      const isCard = cur.tt.gameKind === 'poker' || cur.tt.gameKind === 'solitaire';
      const tableId = cur.tt.tableId;
      untrack(() => {
        atmosphereAudio.playFoley(isCard ? 'card-riffle' : 'piece-clack');
        session.mutate((g) => {
          recordTabletopMove(g, tableId, g.player.id);
        });
      });
    }
    lastTurnKey = tk;
  });

  function launchEntry(g: NonNullable<typeof session.game>, entry: TabletopGameEntry, companionId: string | null, isRemote: boolean) {
    clearActiveTabletopGame(g);
    if (entry.kind === 'custom-board' && entry.customRuleId) {
      const rules = g.content.customRegistry<BoardRules>('board-rules')?.get(entry.customRuleId);
      if (rules) startBoard(g, companionId, rules, false, isRemote);
    } else if (entry.kind === 'chess') {
      startBoard(g, companionId, chessRules, false, isRemote);
    } else if (entry.kind === 'checkers') {
      startBoard(g, companionId, checkersRules, false, isRemote);
    } else if (entry.kind === 'poker') {
      startPoker(g, companionId, 'holdem');
    } else if (entry.kind === 'solitaire') {
      startSolitaire(g);
    }
  }

  function switchGame(e: Event) {
    const cur = view;
    if (!cur) return;
    const gameId = (e.currentTarget as HTMLSelectElement).value;
    const entry = cur.games.find((x) => x.id === gameId);
    if (!entry) return;
    const companionId = cur.tt.seats.find((s) => s.actorId && s.actorId !== session.game?.player.id && !s.isBot)?.actorId ?? null;
    lastTurnKey = '';
    session.mutate((g) => {
      launchEntry(g, entry, companionId, !!cur.tt.multiplayerRoomId);
      startTabletopSession(g, {
        actorId: g.player.id,
        tableId: cur.tt.tableId,
        gameKind: entry.kind,
        gameId: entry.id,
        title: entry.title,
        ...(entry.customRuleId ? { customRuleId: entry.customRuleId } : {}),
        companionId,
        multiplayerRoomId: cur.tt.multiplayerRoomId ?? null,
        placeId: cur.tt.placeId,
        ...(cur.tt.roomId ? { roomId: cur.tt.roomId } : {}),
      });
    });
    atmosphereAudio.playFoley(entry.kind === 'poker' || entry.kind === 'solitaire' ? 'card-riffle' : 'piece-clack');
  }

  function setupBoard() {
    const cur = view;
    if (!cur) return;
    const entry = cur.games.find((x) => x.id === cur.tt.gameId) ?? cur.games[0];
    if (!entry) return;
    const companionId = cur.tt.seats.find((s) => s.actorId && s.actorId !== session.game?.player.id && !s.isBot)?.actorId ?? null;
    session.mutate((g) => {
      launchEntry(g, entry, companionId, !!cur.tt.multiplayerRoomId);
    });
    atmosphereAudio.playFoley(entry.kind === 'poker' || entry.kind === 'solitaire' ? 'card-riffle' : 'piece-clack');
  }

  function inviteResident() {
    const cur = view;
    const guest = cur?.candidates[0];
    if (!cur || !guest) return;
    session.mutate((g) => {
      joinTabletopSeat(g, cur.tt.tableId, guest.id, { label: guest.name });
      recordTabletopMove(g, cur.tt.tableId, guest.id, { banterText: 'Mind if I join a round?', forceBanter: true });
    });
    atmosphereAudio.playFoley('clink');
  }

  function quickBanter() {
    const cur = view;
    if (!cur) return;
    session.mutate((g) => {
      recordTabletopMove(g, cur.tt.tableId, g.player.id, { forceBanter: true });
    });
  }

  function standUp() {
    session.mutate((g) => {
      clearActiveTabletopGame(g);
      leaveTabletopSession(g, g.player.id);
    });
  }
</script>

{#if view}
  {@const tt = view.tt}
  <section class="tabletop-overlay" aria-label="Live tabletop game" data-testid="live-tabletop-overlay">
    <header class="tt-head">
      <div class="tt-title">
        <strong>{tt.title}</strong>
        <select value={tt.gameId} onchange={switchGame} aria-label="Switch tabletop game" data-testid="tabletop-game-select">
          {#each view.games as entry (entry.id)}
            <option value={entry.id}>{entry.title}</option>
          {/each}
        </select>
      </div>
      <div class="tt-meta">
        {#if tt.multiplayerRoomId}
          <span class="tt-pill mp">MP Synced</span>
        {/if}
        <span class="tt-pill">{tt.moveCount} move{tt.moveCount === 1 ? '' : 's'}</span>
      </div>
    </header>

    <div class="tt-seats">
      {#each tt.seats as seat (seat.seatIndex)}
        <span class="tt-seat" class:turn={tt.turnIndex === seat.seatIndex} class:bot={seat.isBot}>
          {seat.label}{seat.isRemote ? ' · MP' : seat.isBot ? ' · AI' : ''}
        </span>
      {/each}
      {#if view.candidates.length > 0 && tt.gameKind !== 'solitaire'}
        <button type="button" data-testid="tabletop-invite-btn" onclick={inviteResident}>
          Invite {view.candidates[0]!.name}
        </button>
      {/if}
      <button type="button" data-testid="tabletop-banter-btn" onclick={quickBanter}>Quick Banter</button>
      <button type="button" data-testid="tabletop-leave-btn" onclick={standUp}>Stand Up</button>
    </div>

    {#if tt.banter}
      <p class="tt-banter" data-testid="tabletop-banter" aria-live="polite">
        “{tt.banter.text}”
      </p>
    {/if}

    <div class="tt-surface" data-testid="tabletop-surface">
      {#if view.boardBlock && (tt.gameKind === 'chess' || tt.gameKind === 'checkers' || tt.gameKind === 'custom-board')}
        <GameBoard board={view.boardBlock} />
      {:else if view.pokerBlock && tt.gameKind === 'poker'}
        <PokerTable table={view.pokerBlock} />
      {:else if view.solitaireBlock && tt.gameKind === 'solitaire'}
        <Solitaire board={view.solitaireBlock} />
      {:else}
        <div class="tt-empty">
          <p>Table is ready for {tt.title}.</p>
          <button type="button" class="primary" data-testid="tabletop-setup-btn" onclick={setupBoard}> Deal / Set Up Board </button>
        </div>
      {/if}
    </div>
  </section>
{/if}

<style>
  .tabletop-overlay {
    pointer-events: auto;
    display: grid;
    gap: 0.42rem;
    min-width: min(94vw, 24rem);
    max-width: min(96vw, 44rem);
    padding: 0.62rem 0.78rem;
    border-radius: 12px;
    border: 1px solid var(--sodium, #f0c46a);
    background: color-mix(in srgb, var(--sunken, #0f172a) 95%, transparent);
    color: var(--paper, #f1f5f9);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.46);
  }
  .tt-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.35rem 0.6rem;
  }
  .tt-title,
  .tt-meta,
  .tt-seats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .tt-title strong {
    font-size: 0.88rem;
  }
  .tt-title select,
  .tt-seats button,
  .tt-empty button {
    padding: 0.22rem 0.52rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.08);
    color: #f1f5f9;
    font-size: 0.74rem;
    cursor: pointer;
  }
  .tt-empty button.primary {
    border-color: transparent;
    background: var(--sodium, #f0c46a);
    color: var(--ink-on-accent, #111827);
    font-weight: 700;
  }
  .tt-pill {
    font-size: 0.68rem;
    padding: 0.14rem 0.45rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: var(--muted, #9aa4b2);
  }
  .tt-pill.mp {
    color: #86efac;
    border-color: rgba(134, 239, 172, 0.5);
  }
  .tt-seat {
    font-size: 0.7rem;
    padding: 0.14rem 0.45rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid rgba(255, 255, 255, 0.14);
  }
  .tt-seat.turn {
    border-color: var(--sodium, #f0c46a);
    color: #fde68a;
  }
  .tt-banter {
    margin: 0;
    padding: 0.28rem 0.5rem;
    border-left: 2px solid var(--sodium, #f0c46a);
    background: rgba(255, 255, 255, 0.05);
    font-size: 0.76rem;
    color: #fde68a;
    border-radius: 0 6px 6px 0;
  }
  .tt-surface {
    max-height: 46vh;
    overflow: auto;
    border-radius: 9px;
    padding: 0.25rem;
    background: rgba(0, 0, 0, 0.2);
  }
  .tt-surface :global(.board) {
    width: min(100%, 19.5rem);
  }
  .tt-surface :global(.felt) {
    padding: 0.55rem 0.65rem;
    gap: 0.45rem;
  }
  .tt-surface :global(.table) {
    --height: clamp(2.6rem, 7.5vw, 4.1rem);
    padding: 8px;
  }
  .tt-empty {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.65rem 0.75rem;
    font-size: 0.78rem;
  }
  .tt-empty p {
    margin: 0;
  }
</style>
