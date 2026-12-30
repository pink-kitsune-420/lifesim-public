<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import {
    availableTabletopGamesOf,
    cardCensorStyleOf,
    cardPrivacyOf,
    checkersRules,
    chessRules,
    clearActiveTabletopGame,
    isTabletopAssistAllowed,
    joinTabletopSeat,
    leaveTabletopSession,
    liveInteractionOf,
    mpTabletopPolicyOf,
    recordTabletopMove,
    setCardCensorStyle,
    setCardPrivacy,
    setLiveInteractionPov,
    startBoard,
    startPoker,
    startSolitaire,
    startTabletopSession,
    tabletopSessionForActor,
    type BoardRules,
    type CardCensorStyle,
    type CardPrivacyMode,
    type TabletopGameEntry,
  } from '@lifesim/bundled';
  import { ADULT_AGE, SLOTS, type PanelBlock } from '@lifesim/engine';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';
  import GameBoard from '../GameBoard.svelte';
  import PokerTable from '../PokerTable.svelte';
  import Solitaire from '../Solitaire.svelte';

  let dockCollapsed = $state(false);
  let lastAutoCollapse3d = false;
  let peeking = $state(false);

  $effect(() => {
    session.version;
    const g = session.game;
    const in3dFpv = Boolean(g && liveInteractionOf(g.world, g.player.id)?.firstPerson && ui.worldViewMode === '3d');
    if (in3dFpv !== lastAutoCollapse3d) {
      lastAutoCollapse3d = in3dFpv;
      dockCollapsed = in3dFpv;
    }
  });
  let clockLeftSec = $state<number | null>(null);
  let warned10s = false;
  let lastClockKey = '';

  const view = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const tt = tabletopSessionForActor(g.world, g.player.id);
    if (!tt) return null;
    const games = availableTabletopGamesOf(g);
    const policy = mpTabletopPolicyOf(g.world);
    const isPvp = Boolean(tt.isPvp || tt.multiplayerRoomId);
    const disableAutoplay = !isTabletopAssistAllowed(g.world, { isPvp, kind: 'autoplay' });
    const disableHints = !isTabletopAssistAllowed(g.world, { isPvp, kind: 'hint' });
    const privacyMode = cardPrivacyOf(g);
    const censorStyle = cardCensorStyleOf(g);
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
    const turnClockSec = tt.turnClockSec ?? policy.turnClockSec;
    return {
      tt,
      games,
      policy,
      isPvp,
      disableAutoplay,
      disableHints,
      privacyMode,
      censorStyle,
      turnClockSec,
      boardBlock,
      pokerBlock,
      solitaireBlock,
      candidates,
      turnKey,
    };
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

  // PvP Shot Clock countdown with 10s warning and host-configured timeout rule.
  $effect(() => {
    const cur = view;
    if (!cur || !cur.turnClockSec || cur.turnClockSec <= 0) {
      clockLeftSec = null;
      lastClockKey = '';
      warned10s = false;
      return;
    }
    const cKey = `${cur.tt.tableId}:${cur.turnKey}:${cur.turnClockSec}`;
    if (cKey !== lastClockKey) {
      lastClockKey = cKey;
      clockLeftSec = cur.turnClockSec;
      warned10s = false;
    }
    const id = setInterval(() => {
      if (clockLeftSec === null || clockLeftSec <= 0) return;
      clockLeftSec = Math.max(0, clockLeftSec - 1);
      if (clockLeftSec === 10 && !warned10s) {
        warned10s = true;
        atmosphereAudio.playFoley('clink');
      }
      if (clockLeftSec === 0) {
        clearInterval(id);
        handleShotClockExpired();
      }
    }, 1000);
    return () => clearInterval(id);
  });

  function handleShotClockExpired() {
    const cur = view;
    if (!cur) return;
    if (cur.policy.timeoutPolicy === 'forfeit') {
      const exitKey = cur.boardBlock?.exit?.key ?? cur.pokerBlock?.actions.find((a) => a.command === 'leave')?.key;
      if (exitKey) void session.perform(exitKey);
      else standUp();
      return;
    }
    // Default: auto-check/fold in Poker or play a legal fallback move in Chess/Checkers.
    if (cur.boardBlock?.moves[0]) void session.perform(cur.boardBlock.moves[0].key);
    else if (cur.pokerBlock) {
      const fallback =
        cur.pokerBlock.actions.find((a) => a.command === 'check' && a.enabled) ??
        cur.pokerBlock.actions.find((a) => a.command === 'fold' && a.enabled);
      if (fallback) void session.perform(fallback.key);
    }
  }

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
    const keepFpv = Boolean(session.game && liveInteractionOf(session.game.world, session.game.player.id)?.firstPerson);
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
      if (keepFpv) setLiveInteractionPov(g, true, g.player.id);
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

  function changePrivacy(e: Event) {
    const next = (e.currentTarget as HTMLSelectElement).value as CardPrivacyMode;
    peeking = false;
    session.mutate((g) => setCardPrivacy(g, next));
  }

  function changeCensorStyle(e: Event) {
    const next = (e.currentTarget as HTMLSelectElement).value as CardCensorStyle;
    session.mutate((g) => setCardCensorStyle(g, next));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!view || view.privacyMode === 'off') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      peeking = true;
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space') peeking = false;
  }

  function onHotspot(e: Event) {
    const kind = (e as CustomEvent<string>).detail;
    if (kind === 'card-peek' && view?.privacyMode !== 'off') {
      peeking = !peeking;
    }
  }
  onMount(() => {
    window.addEventListener('lifesim:live-hotspot', onHotspot);
    return () => window.removeEventListener('lifesim:live-hotspot', onHotspot);
  });
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={() => (peeking = false)} />

{#if view}
  {@const tt = view.tt}
  {@const isCardGame = tt.gameKind === 'poker' || tt.gameKind === 'solitaire'}
  {@const censorOn = isCardGame && view.privacyMode !== 'off'}
  <aside class="tabletop-dock" class:collapsed={dockCollapsed} aria-label="Live tabletop game" data-testid="live-tabletop-overlay">
    <header class="tt-head">
      <div class="tt-title">
        <strong>{tt.title}</strong>
        {#if !dockCollapsed}
          <select value={tt.gameId} onchange={switchGame} aria-label="Switch tabletop game" data-testid="tabletop-game-select">
            {#each view.games as entry (entry.id)}
              <option value={entry.id}>{entry.title}</option>
            {/each}
          </select>
        {/if}
      </div>
      <div class="tt-meta">
        {#if clockLeftSec !== null}
          <span class="tt-pill clock" class:urgent={clockLeftSec <= 10} data-testid="tabletop-clock">
            ⏱ {clockLeftSec}s
          </span>
        {/if}
        {#if tt.multiplayerRoomId}
          <span class="tt-pill mp">MP Synced</span>
        {/if}
        <button
          type="button"
          class="tt-collapse-btn"
          data-testid="tabletop-collapse-btn"
          aria-expanded={!dockCollapsed}
          onclick={() => (dockCollapsed = !dockCollapsed)}
        >
          {dockCollapsed ? 'Expand' : 'Hide'}
        </button>
      </div>
    </header>

    {#if !dockCollapsed}
      <div class="tt-badges">
        <span class="tt-pill">{tt.moveCount} move{tt.moveCount === 1 ? '' : 's'}</span>
        {#if view.isPvp && view.disableAutoplay}<span class="tt-pill rule">No Autoplay</span>{/if}
        {#if view.isPvp && view.disableHints}<span class="tt-pill rule">No Hints</span>{/if}
        {#if !view.policy.allowCashStakes && tt.gameKind === 'poker'}<span class="tt-pill rule">For-Fun</span>{/if}
      </div>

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
        <button type="button" data-testid="tabletop-banter-btn" onclick={quickBanter}>Banter</button>
        <button type="button" data-testid="tabletop-leave-btn" onclick={standUp}>Stand Up</button>
      </div>

      {#if isCardGame}
        <div class="tt-privacy-bar" data-testid="tabletop-privacy-bar">
          <select value={view.privacyMode} onchange={changePrivacy} aria-label="Held-card privacy mode" data-testid="tabletop-privacy-select">
            <option value="off">Cards: Visible</option>
            <option value="streamer-blur">Streamer Blur</option>
            <option value="hold-peek">Hold-to-Peek</option>
          </select>
          <select value={view.censorStyle} onchange={changeCensorStyle} aria-label="Card censor style" data-testid="tabletop-censor-style">
            <option value="classic-back">Classic Back</option>
            <option value="pixel-blur">Pixel Blur</option>
            <option value="frosted-bar">Frosted Bar</option>
            <option value="custom-pack">Custom Pack</option>
          </select>
          {#if censorOn}
            <button
              type="button"
              class="peek-btn"
              class:active={peeking}
              data-testid="tabletop-peek-btn"
              onpointerdown={() => (peeking = true)}
              onpointerup={() => (peeking = false)}
              onpointerleave={() => (peeking = false)}
              onpointercancel={() => (peeking = false)}
            >
              {peeking ? 'Peeking…' : 'Hold to Peek (Space)'}
            </button>
          {/if}
        </div>
      {/if}

      {#if tt.banter}
        <p class="tt-banter" data-testid="tabletop-banter" aria-live="polite">
          “{tt.banter.text}”
        </p>
      {/if}

      <div class="tt-surface" data-testid="tabletop-surface">
        {#if view.boardBlock && (tt.gameKind === 'chess' || tt.gameKind === 'checkers' || tt.gameKind === 'custom-board')}
          <GameBoard board={view.boardBlock} disableAutoplay={view.disableAutoplay} disableHints={view.disableHints} />
        {:else if view.pokerBlock && tt.gameKind === 'poker'}
          <PokerTable
            table={view.pokerBlock}
            censorHand={censorOn}
            {peeking}
            censorStyle={view.censorStyle}
            disableCashStakes={!view.policy.allowCashStakes}
          />
        {:else if view.solitaireBlock && tt.gameKind === 'solitaire'}
          <Solitaire board={view.solitaireBlock} />
        {:else}
          <div class="tt-empty">
            <p>Table is ready for {tt.title}.</p>
            <button type="button" class="primary" data-testid="tabletop-setup-btn" onclick={setupBoard}> Deal / Set Up Board </button>
          </div>
        {/if}
      </div>
    {/if}
  </aside>
{/if}

<style>
  /* Sleek right-side mini-dock: keeps seated actors, SpeechBubbles, and top camera zoom bar completely clear. */
  .tabletop-dock {
    position: fixed;
    right: 0.75rem;
    top: 5.4rem;
    z-index: 25;
    pointer-events: auto;
    display: grid;
    gap: 0.36rem;
    width: min(94vw, 24.5rem);
    max-height: calc(100dvh - 11.8rem);
    overflow-y: auto;
    padding: 0.56rem 0.72rem;
    border-radius: 12px;
    border: 1px solid var(--sodium, #f0c46a);
    background: color-mix(in srgb, var(--sunken, #0f172a) 94%, transparent);
    color: var(--paper, #f1f5f9);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.48);
  }
  .tabletop-dock.collapsed {
    width: auto;
    max-width: min(92vw, 20rem);
  }
  .tt-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.3rem 0.5rem;
  }
  .tt-title,
  .tt-meta,
  .tt-badges,
  .tt-seats,
  .tt-privacy-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .tt-title strong {
    font-size: 0.85rem;
  }
  .tt-title select,
  .tt-seats button,
  .tt-privacy-bar select,
  .tt-privacy-bar button,
  .tt-collapse-btn,
  .tt-empty button {
    padding: 0.2rem 0.48rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.08);
    color: #f1f5f9;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .tt-privacy-bar button.peek-btn {
    border-color: #38bdf8;
    background: rgba(56, 189, 248, 0.16);
    color: #e0f2fe;
    font-weight: 700;
    user-select: none;
  }
  .tt-privacy-bar button.peek-btn.active {
    background: #38bdf8;
    color: #0f172a;
  }
  .tt-empty button.primary {
    border-color: transparent;
    background: var(--sodium, #f0c46a);
    color: var(--ink-on-accent, #111827);
    font-weight: 700;
  }
  .tt-pill {
    font-size: 0.66rem;
    padding: 0.12rem 0.42rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: var(--muted, #9aa4b2);
  }
  .tt-pill.mp {
    color: #86efac;
    border-color: rgba(134, 239, 172, 0.5);
  }
  .tt-pill.rule {
    color: #fde68a;
    border-color: rgba(253, 230, 138, 0.45);
  }
  .tt-pill.clock.urgent {
    color: #fca5a5;
    border-color: #ef4444;
    font-weight: 700;
  }
  .tt-seat {
    font-size: 0.68rem;
    padding: 0.12rem 0.42rem;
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
    padding: 0.24rem 0.48rem;
    border-left: 2px solid var(--sodium, #f0c46a);
    background: rgba(255, 255, 255, 0.05);
    font-size: 0.74rem;
    color: #fde68a;
    border-radius: 0 6px 6px 0;
  }
  .tt-surface {
    max-height: 58vh;
    overflow: auto;
    border-radius: 9px;
    padding: 0.25rem;
    background: rgba(0, 0, 0, 0.2);
  }
  .tt-surface :global(.board) {
    width: min(100%, 18.2rem);
  }
  .tt-surface :global(.felt) {
    padding: 0.5rem 0.6rem;
    gap: 0.4rem;
  }
  .tt-surface :global(.table) {
    --height: clamp(2.4rem, 7vw, 3.8rem);
    padding: 6px;
  }
  .tt-empty {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.6rem 0.7rem;
    font-size: 0.76rem;
  }
  .tt-empty p {
    margin: 0;
  }
  @media (max-width: 640px) {
    .tabletop-dock {
      left: 0.5rem;
      right: 0.5rem;
      top: auto;
      bottom: 6.2rem;
      width: auto;
      max-height: 54dvh;
    }
  }
</style>
