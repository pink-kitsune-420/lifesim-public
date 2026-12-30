<script lang="ts">
  import { untrack } from 'svelte';
  import {
    availableTabletopGamesOf,
    cardCensorStyleOf,
    cardPrivacyOf,
    carryPlateToTable,
    checkersRules,
    chessRules,
    clearActiveTabletopGame,
    eatPlatedMeal,
    fridgeShelvesOf,
    isTabletopAssistAllowed,
    joinTabletopSeat,
    kitchenEraLabelsOf,
    kitchenLiveOf,
    leaveTabletopSession,
    liveInteractionOf,
    mpTabletopPolicyOf,
    plateKitchenMeal,
    qualityTierOf,
    recipesOf,
    recordTabletopMove,
    selectKitchenRecipeGuide,
    setCardCensorStyle,
    setCardPrivacy,
    setKitchenPortions,
    setLiveInteractionPov,
    sharePlatedMeal,
    startBoard,
    startKitchenPrep,
    startKitchenStove,
    startPoker,
    startSolitaire,
    startTabletopSession,
    stepKitchenPrep,
    stepKitchenStove,
    tabletopSessionForActor,
    takePlatedBite,
    toggleFridgePick,
    washKitchenDishes,
    type BoardRules,
    type CardCensorStyle,
    type CardPrivacyMode,
    type MealPortions,
    type TabletopGameEntry,
  } from '@lifesim/bundled';
  import { ADULT_AGE, SLOTS, type PanelBlock } from '@lifesim/engine';
  import { previewAvatar } from '../../lib/hosted-art';
  import { session } from '../../lib/session.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';
  import { resolveFpv2DHandPalette, resolveFpv2DTheme } from '../../lib/world/live-fpv-2d';
  import Solitaire from '../Solitaire.svelte';

  const SEASONINGS: readonly { id: string; label: string; color: string }[] = [
    { id: 'salt', label: 'Salt', color: '#f1f5f9' },
    { id: 'pepper', label: 'Pepper', color: '#334155' },
    { id: 'herbs', label: 'Herbs', color: '#4ade80' },
    { id: 'garlic', label: 'Garlic', color: '#fde68a' },
  ];

  const SUITS: Record<string, [string, boolean]> = { s: ['♠', false], c: ['♣', false], h: ['♥', true], d: ['♦', true] };
  const rankOf = (c: string) => (c[0] === 'T' ? '10' : (c[0] ?? ''));

  let selectedSq = $state<number | null>(null);
  let promoteTo = $state<number | null>(null);
  let peeking = $state(false);
  let handPulse = $state(false);
  let pulseTimer: ReturnType<typeof setTimeout> | null = null;
  let notice = $state('');
  let lastTurnKey = '';

  function pulseHand() {
    handPulse = false;
    if (pulseTimer) clearTimeout(pulseTimer);
    requestAnimationFrame(() => {
      handPulse = true;
      pulseTimer = setTimeout(() => (handPulse = false), 260);
    });
  }

  const vm = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const active = liveInteractionOf(g.world, g.player.id);
    if (!active) return null;
    const theme = resolveFpv2DTheme(g.world);
    const hands = resolveFpv2DHandPalette(g, g.player.id);
    const tt = tabletopSessionForActor(g.world, g.player.id);
    const kState = kitchenLiveOf(g.world, g.player.id);
    const kLabels = kitchenEraLabelsOf(g.world);
    const shelves = kState ? fridgeShelvesOf(g, g.player.id) : [];
    const recipes = kState ? recipesOf(g).slice(0, 12) : [];
    const games = tt ? availableTabletopGamesOf(g) : [];
    const policy = mpTabletopPolicyOf(g.world);
    const isPvp = Boolean(tt?.isPvp || tt?.multiplayerRoomId);
    const disableAutoplay = !isTabletopAssistAllowed(g.world, { isPvp, kind: 'autoplay' });
    const disableHints = !isTabletopAssistAllowed(g.world, { isPvp, kind: 'hint' });
    const privacyMode = cardPrivacyOf(g);
    const censorStyle = cardCensorStyleOf(g);
    const panels = tt ? g.panels(SLOTS.dialog, { viewer: g.world.playerId }) : [];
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
    const opponentSeat = tt?.seats.find((s) => s.actorId !== g.player.id) ?? null;
    const opponentAvatar = opponentSeat?.actorId ? previewAvatar(g, opponentSeat.actorId) : undefined;
    const candidates = tt
      ? g
          .presentAt(g.player.location, g.player.id)
          .filter((c) => !c.isPlayer && (typeof c.age !== 'number' || c.age >= ADULT_AGE))
          .filter((c) => !tt.seats.some((s) => s.actorId === c.id))
      : [];
    const turnKey = boardBlock
      ? `b:${tt!.gameId}:${boardBlock.history?.length ?? 0}`
      : pokerBlock
        ? `p:${tt!.gameId}:${pokerBlock.stage}:${pokerBlock.pot}:${pokerBlock.history.length}`
        : solitaireBlock
          ? `s:${tt!.gameId}:${solitaireBlock.turn}`
          : '';
    return {
      active,
      theme,
      hands,
      tt,
      kState,
      kLabels,
      shelves,
      recipes,
      games,
      policy,
      isPvp,
      disableAutoplay,
      disableHints,
      privacyMode,
      censorStyle,
      boardBlock,
      pokerBlock,
      solitaireBlock,
      opponentSeat,
      opponentAvatar,
      candidates,
      turnKey,
    };
  });

  $effect(() => {
    const cur = vm;
    if (!cur?.tt || !cur.turnKey) {
      lastTurnKey = '';
      return;
    }
    if (lastTurnKey && cur.turnKey !== lastTurnKey) {
      const isCard = cur.tt.gameKind === 'poker' || cur.tt.gameKind === 'solitaire';
      const tableId = cur.tt.tableId;
      untrack(() => {
        atmosphereAudio.playFoley(isCard ? 'card-riffle' : 'piece-clack');
        session.mutate((g) => recordTabletopMove(g, tableId, g.player.id));
      });
    }
    lastTurnKey = cur.turnKey;
  });

  // Auto-step computer/bot opponent turns when playing Chess/Checkers or Poker
  $effect(() => {
    const key = vm?.boardBlock?.opponentKey ?? vm?.pokerBlock?.opponentKey;
    const game = session.game;
    if (!key || !game || session.takenOver) return;
    const timer = setTimeout(() => {
      if (session.game === game && !document.hidden) void session.perform(key);
    }, 650);
    return () => clearTimeout(timer);
  });

  function launchEntry(g: NonNullable<typeof session.game>, entry: TabletopGameEntry, companionId: string | null, isRemote: boolean) {
    clearActiveTabletopGame(g);
    if (entry.kind === 'custom-board' && entry.customRuleId) {
      const rules = g.content.customRegistry<BoardRules>('board-rules')?.get(entry.customRuleId);
      if (rules) startBoard(g, companionId, rules, false, isRemote);
    } else if (entry.kind === 'chess') startBoard(g, companionId, chessRules, false, isRemote);
    else if (entry.kind === 'checkers') startBoard(g, companionId, checkersRules, false, isRemote);
    else if (entry.kind === 'poker') startPoker(g, companionId, 'holdem');
    else if (entry.kind === 'solitaire') startSolitaire(g);
  }

  function switchGame(e: Event) {
    const cur = vm;
    if (!cur?.tt) return;
    const id = (e.currentTarget as HTMLSelectElement).value;
    const entry = cur.games.find((x) => x.id === id);
    if (!entry) return;
    const companionId = cur.tt.seats.find((s) => s.actorId && s.actorId !== session.game?.player.id && !s.isBot)?.actorId ?? null;
    selectedSq = null;
    promoteTo = null;
    lastTurnKey = '';
    session.mutate((g) => {
      launchEntry(g, entry, companionId, !!cur.tt!.multiplayerRoomId);
      startTabletopSession(g, {
        actorId: g.player.id,
        tableId: cur.tt!.tableId,
        gameKind: entry.kind,
        gameId: entry.id,
        title: entry.title,
        ...(entry.customRuleId ? { customRuleId: entry.customRuleId } : {}),
        companionId,
        multiplayerRoomId: cur.tt!.multiplayerRoomId ?? null,
        placeId: cur.tt!.placeId,
        ...(cur.tt!.roomId ? { roomId: cur.tt!.roomId } : {}),
      });
      setLiveInteractionPov(g, true, g.player.id);
    });
    pulseHand();
    atmosphereAudio.playFoley(entry.kind === 'poker' || entry.kind === 'solitaire' ? 'card-riffle' : 'piece-clack');
  }

  function setupBoard() {
    const cur = vm;
    if (!cur?.tt) return;
    const entry = cur.games.find((x) => x.id === cur.tt!.gameId) ?? cur.games[0];
    if (!entry) return;
    const companionId = cur.tt.seats.find((s) => s.actorId && s.actorId !== session.game?.player.id && !s.isBot)?.actorId ?? null;
    session.mutate((g) => launchEntry(g, entry, companionId, !!cur.tt!.multiplayerRoomId));
    pulseHand();
  }

  function clickSquare(i: number, choice?: string) {
    const board = vm?.boardBlock;
    if (!board) return;
    const origin = board.forced ?? selectedSq;
    const dests = board.moves.filter((m) => m.from === origin);
    if (!choice && dests.filter((m) => m.to === i && m.choice).length > 1) {
      promoteTo = i;
      return;
    }
    promoteTo = null;
    const move = dests.find((m) => m.to === i && (!choice || m.choice === choice)) ?? board.moves.find((m) => m.from === i && m.to === i);
    if (!move) {
      selectedSq = board.moves.some((m) => m.from === i) ? i : null;
      return;
    }
    selectedSq = null;
    pulseHand();
    atmosphereAudio.playFoley('piece-clack');
    void session.perform(move.key);
  }

  function standUp() {
    session.mutate((g) => {
      clearActiveTabletopGame(g);
      leaveTabletopSession(g, g.player.id);
    });
  }

  function inviteGuest() {
    const cur = vm;
    const guest = cur?.candidates[0];
    if (!cur?.tt || !guest) return;
    session.mutate((g) => {
      joinTabletopSeat(g, cur.tt!.tableId, guest.id, { label: guest.name });
      recordTabletopMove(g, cur.tt!.tableId, guest.id, { banterText: 'Mind if I sit across from you?', forceBanter: true });
    });
    atmosphereAudio.playFoley('clink');
  }

  function onBanter() {
    if (!vm?.tt) return;
    session.mutate((g) => recordTabletopMove(g, vm!.tt!.tableId, g.player.id, { forceBanter: true }));
    pulseHand();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!vm || vm.privacyMode === 'off' || !vm.tt) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      peeking = true;
    }
  }
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={(e) => e.code === 'Space' && (peeking = false)} onblur={() => (peeking = false)} />

{#if vm}
  {@const t = vm.theme}
  {@const h = vm.hands}
  {@const tt = vm.tt}
  {@const ks = vm.kState}
  {@const isCardGame = tt?.gameKind === 'poker' || tt?.gameKind === 'solitaire'}
  {@const censorOn = isCardGame && vm.privacyMode !== 'off'}

  <section
    class="fpv2d-stage"
    aria-label="2D First-Person station view"
    data-testid="live-fpv-2d"
    style:--bg-top={t.backdropTop}
    style:--bg-bot={t.backdropBottom}
    style:--wall-accent={t.wallAccent}
    style:--win-glow={t.windowGlow}
    style:--table-top={t.tableTop}
    style:--table-edge={t.tableEdge}
    style:--lamp-glow={t.lampGlow}
  >
    <!-- Ambient Room Backdrop -->
    <div class="fpv2d-room" aria-hidden="true">
      <div class="fpv2d-window"></div>
      <div class="fpv2d-lamp"></div>
      <div class="fpv2d-wainscot"></div>
    </div>

    <!-- Top Compact Ribbon -->
    <header class="fpv2d-ribbon">
      <span class="fpv2d-era">{t.eraLabel}</span>
      {#if tt}
        <strong>{tt.title}</strong>
        <select value={tt.gameId} onchange={switchGame} aria-label="Switch game" data-testid="fpv2d-game-select">
          {#each vm.games as entry (entry.id)}
            <option value={entry.id}>{entry.title}</option>
          {/each}
        </select>
        {#if tt.multiplayerRoomId}<span class="fpv2d-pill mp">MP Synced</span>{/if}
        {#if vm.isPvp && vm.disableAutoplay}<span class="fpv2d-pill rule">No Autoplay</span>{/if}
        {#if vm.isPvp && vm.disableHints}<span class="fpv2d-pill rule">No Hints</span>{/if}
        {#if vm.candidates.length > 0 && tt.gameKind !== 'solitaire'}
          <button type="button" onclick={inviteGuest}>Invite {vm.candidates[0]!.name}</button>
        {/if}
        <button type="button" onclick={onBanter}>Banter</button>
        <button type="button" onclick={standUp}>Stand Up</button>
      {:else if ks}
        <strong>{vm.kLabels[ks.stage === 'fridge' ? 'coldStorage' : ks.stage === 'eat' ? 'table' : ks.stage]}</strong>
        <span class="fpv2d-pill">{qualityTierOf(ks.qualityScore).label} ({ks.qualityScore} pts)</span>
      {:else}
        <strong>{vm.active.label}</strong>
      {/if}
    </header>

    <!-- Opponent / Companion Facing You Across the Table -->
    {#if tt && tt.gameKind !== 'solitaire'}
      <div class="fpv2d-opponent">
        {#if tt.banter}
          <div class="fpv2d-speech" role="status" aria-live="polite" data-testid="fpv2d-banter">“{tt.banter.text}”</div>
        {/if}
        <div class="fpv2d-avatar-frame">
          {#if vm.opponentAvatar}
            <img src={vm.opponentAvatar} alt={vm.opponentSeat?.label ?? 'Opponent'} />
          {:else}
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="28" r="14" fill="#d9b394" />
              <path d="M26 26c0-11 28-11 28 0v-6c0-12-28-12-28 0z" fill="#3a281d" />
              <circle cx="35" cy="28" r="2" fill="#1e1b24" />
              <circle cx="45" cy="28" r="2" fill="#1e1b24" />
              <path d="M36 34q4 3 8 0" stroke="#7c4a38" stroke-width="1.8" fill="none" stroke-linecap="round" />
              <path d="M16 78c2-20 12-30 24-30s22 10 24 30z" fill="#3f5a75" />
            </svg>
          {/if}
        </div>
        <span class="fpv2d-nameplate">{vm.opponentSeat?.label ?? 'Partner'}</span>
      </div>
    {/if}

    <!-- Perspective Table / Counter Surface -->
    <div class="fpv2d-table-wrap">
      <div class="fpv2d-table">
        {#if tt}
          {#if vm.boardBlock && (tt.gameKind === 'chess' || tt.gameKind === 'checkers' || tt.gameKind === 'custom-board')}
            {@const board = vm.boardBlock}
            {@const origin = board.forced ?? selectedSq}
            {@const dests = board.moves.filter((m) => m.from === origin)}
            <div class="fpv2d-board-stage">
              <div class="fpv2d-status">{board.status}</div>
              <div class="fpv2d-board" data-testid="fpv2d-board" style:--cols={board.columns}>
                {#each board.cells as cell, i (i)}
                  {@const dark = (Math.floor(i / board.columns) + (i % board.columns)) % 2 === 1}
                  {@const legal = dests.some((m) => m.to === i)}
                  {@const usable = board.moves.some((m) => m.from === i) || legal}
                  <button
                    type="button"
                    class:dark
                    class:active={origin === i}
                    class:legal
                    data-square={i}
                    disabled={!usable}
                    aria-label={cell.label}
                    onclick={() => clickSquare(i)}
                  >
                    <span class:red={cell.side === 1}>{cell.mark}</span>
                  </button>
                {/each}
              </div>
              {#if promoteTo !== null}
                <div class="fpv2d-row">
                  {#each dests.filter((m) => m.to === promoteTo) as m}
                    <button type="button" class="primary" onclick={() => clickSquare(m.to, m.choice)}>Promote: {m.choice}</button>
                  {/each}
                </div>
              {/if}
            </div>
          {:else if vm.pokerBlock && tt.gameKind === 'poker'}
            {@const pk = vm.pokerBlock}
            {@const oppSeat = pk.seats.find((_, idx) => idx !== pk.viewer)}
            {@const actions = pk.actions.filter(
              (a) => !['leave', 'seats', 'pause'].includes(a.command) && !(!vm!.policy.allowCashStakes && a.command === 'cash'),
            )}
            <div class="fpv2d-felt" data-testid="fpv2d-poker">
              <div class="fpv2d-opp-cards">
                <span class="fpv2d-pill">{oppSeat?.name ?? 'Opponent'} · {oppSeat?.chips ?? 0} chips</span>
                <div class="fpv2d-mini-backs">
                  {#each Array(oppSeat?.count || 2) as _, k (k)}
                    <i class="back-mini"></i>
                  {/each}
                </div>
              </div>
              <div class="fpv2d-community">
                <span class="fpv2d-pot">Pot <b>{pk.pot}</b> · {pk.stage}</span>
                <div class="fpv2d-cards-row">
                  {#each pk.community as c, k (k)}
                    {@const s = SUITS[c[1]!] ?? ['♠', false]}
                    <span class="fpv-card" class:red={s[1]}><b>{rankOf(c)}</b><em>{s[0]}</em></span>
                  {/each}
                  {#each Array(Math.max(0, 5 - pk.community.length)) as _, k (k)}
                    <span class="fpv-slot"></span>
                  {/each}
                </div>
              </div>
              <div class="fpv2d-row">
                <select
                  value={vm.privacyMode}
                  aria-label="Held-card privacy"
                  data-testid="fpv2d-privacy-select"
                  onchange={(e) => {
                    peeking = false;
                    session.mutate((g) => setCardPrivacy(g, (e.currentTarget as HTMLSelectElement).value as CardPrivacyMode));
                  }}
                >
                  <option value="off">Cards Visible</option>
                  <option value="streamer-blur">Streamer Blur</option>
                  <option value="hold-peek">Hold-to-Peek</option>
                </select>
                <select
                  value={vm.censorStyle}
                  aria-label="Card censor style"
                  onchange={(e) => session.mutate((g) => setCardCensorStyle(g, (e.currentTarget as HTMLSelectElement).value as CardCensorStyle))}
                >
                  <option value="classic-back">Classic Back</option>
                  <option value="pixel-blur">Pixel Blur</option>
                  <option value="frosted-bar">Frosted Bar</option>
                  <option value="custom-pack">Custom Pack</option>
                </select>
                {#if censorOn}
                  <button
                    type="button"
                    class="peek-pill"
                    class:active={peeking}
                    data-testid="fpv2d-peek-btn"
                    onpointerdown={() => (peeking = true)}
                    onpointerup={() => (peeking = false)}
                    onpointerleave={() => (peeking = false)}
                  >
                    {peeking ? 'Peeking…' : 'Hold to Peek (Space)'}
                  </button>
                {/if}
              </div>
              {#if pk.hand.length > 0}
                <div class="fpv2d-my-hand" data-testid="fpv2d-my-hand">
                  {#each pk.hand as hc, k (k)}
                    {@const s = SUITS[hc.card[1]!] ?? ['♠', false]}
                    {#if censorOn && !peeking && !pk.finished}
                      <span
                        class="fpv-card big censored"
                        class:blur={vm.censorStyle === 'pixel-blur'}
                        class:frosted={vm.censorStyle === 'frosted-bar'}
                        class:custom={vm.censorStyle === 'custom-pack'}
                        role="img"
                        aria-label="Hidden card"
                      >
                        {vm.censorStyle === 'frosted-bar' ? 'HIDDEN' : '✦'}
                      </span>
                    {:else}
                      <span class="fpv-card big" class:red={s[1]}><b>{rankOf(hc.card)}</b><em>{s[0]}</em></span>
                    {/if}
                  {/each}
                </div>
              {/if}
              <div class="fpv2d-row">
                {#each actions as a (a.key)}
                  <button
                    type="button"
                    class:primary={['deal', 'call', 'check', 'resume'].includes(a.command)}
                    disabled={!a.enabled}
                    onclick={() => {
                      pulseHand();
                      atmosphereAudio.playFoley('card-riffle');
                      void session.perform(a.key);
                    }}
                  >
                    {a.label}
                  </button>
                {/each}
              </div>
            </div>
          {:else if vm.solitaireBlock && tt.gameKind === 'solitaire'}
            <div class="fpv2d-sol-wrap"><Solitaire board={vm.solitaireBlock} /></div>
          {:else}
            <div class="fpv2d-center-card">
              <p>Table ready for <strong>{tt.title}</strong>.</p>
              <button type="button" class="primary" data-testid="fpv2d-setup-btn" onclick={setupBoard}>Deal / Set Up Board</button>
            </div>
          {/if}
        {:else if ks}
          <!-- Illustrated 2D First-Person Kitchen Stations -->
          {#if ks.stage === 'fridge'}
            <div class="fpv2d-fridge" data-testid="fpv2d-fridge">
              <div class="fpv2d-row">
                <select
                  value={ks.recipeId ?? ''}
                  aria-label="Recipe guide"
                  onchange={(e) => {
                    const id = (e.currentTarget as HTMLSelectElement).value || null;
                    session.mutate((g) => selectKitchenRecipeGuide(g, g.player.id, id, { autoPick: !!id }));
                    pulseHand();
                    atmosphereAudio.playFoley('clink');
                  }}
                >
                  <option value="">Free-form improv</option>
                  {#each vm.recipes as r (r.id)}
                    <option value={r.id}>{r.label}</option>
                  {/each}
                </select>
                <select
                  value={String(ks.portions ?? 1)}
                  aria-label="Portions"
                  onchange={(e) => {
                    const v = Number((e.currentTarget as HTMLSelectElement).value);
                    const p: MealPortions = v === 4 ? 4 : v === 2 ? 2 : 1;
                    session.mutate((g) => setKitchenPortions(g, g.player.id, p));
                  }}
                >
                  <option value="1">Solo (×1)</option>
                  <option value="2">Share (×2)</option>
                  <option value="4">Feast (×4)</option>
                </select>
              </div>
              <div class="fpv2d-shelves">
                {#each vm.shelves.slice(0, 10) as it (it.itemId)}
                  {@const picked = ks.pickedItems.includes(it.itemId)}
                  <button
                    type="button"
                    class="shelf-jar"
                    class:picked
                    style:--jar-col={it.colorHex}
                    onclick={() => {
                      session.mutate((g) => toggleFridgePick(g, g.player.id, it.itemId, ks.recipeId));
                      pulseHand();
                      atmosphereAudio.playFoley('clink');
                    }}
                  >
                    <i class="jar-cap"></i>
                    <span>{it.label}</span>
                    <small>×{it.qty}</small>
                  </button>
                {/each}
              </div>
              <div class="fpv2d-row">
                <button
                  type="button"
                  class="primary"
                  disabled={ks.pickedItems.length === 0}
                  onclick={() => {
                    session.mutate((g) => startKitchenPrep(g, g.player.id));
                    pulseHand();
                  }}
                >
                  Carry to {vm.kLabels.prep}
                </button>
                <button type="button" onclick={() => session.mutate((g) => startKitchenStove(g, g.player.id))}>
                  Straight to {vm.kLabels.stove}
                </button>
              </div>
            </div>
          {:else if ks.stage === 'prep'}
            <div class="fpv2d-prep" data-testid="fpv2d-prep">
              <button
                type="button"
                class="cutting-board"
                onclick={() => {
                  session.mutate((g) => stepKitchenPrep(g, g.player.id, 'chop'));
                  pulseHand();
                  atmosphereAudio.playFoley('chop');
                }}
              >
                <span class="cb-hint">Click Board to Chop ({ks.chopsDone} chops)</span>
                <div class="cb-items">
                  {#each ks.pickedItems as id, idx (id)}
                    <i class="cb-slice" style:background={['#ef4444', '#22c55e', '#f59e0b', '#38bdf8'][idx % 4]}></i>
                  {/each}
                </div>
              </button>
              <div class="fpv2d-shakers">
                {#each SEASONINGS as sp (sp.id)}
                  {@const on = ks.seasoningIds.includes(sp.id)}
                  <button
                    type="button"
                    class="shaker"
                    class:picked={on}
                    style:--shaker-col={sp.color}
                    onclick={() => {
                      session.mutate((g) => stepKitchenPrep(g, g.player.id, 'season', sp.id));
                      pulseHand();
                      atmosphereAudio.playFoley('clink');
                    }}
                  >
                    <i></i>{sp.label}
                  </button>
                {/each}
              </div>
              <button type="button" class="primary" onclick={() => session.mutate((g) => startKitchenStove(g, g.player.id))}>
                Move to {vm.kLabels.stove}
              </button>
            </div>
          {:else if ks.stage === 'stove'}
            <div class="fpv2d-stove" data-testid="fpv2d-stove">
              <div class="fpv-pan">
                <div class="steam"><i></i><i></i><i></i></div>
                <div class="pan-bowl"><span>{Math.round(ks.donenessPct)}% cooked</span></div>
              </div>
              <div class="fpv-meters">
                <div><span>Heat {Math.round(ks.heatPct)}%</span><i style:width="{Math.min(100, ks.heatPct)}%"></i></div>
                <div><span>Doneness {Math.round(ks.donenessPct)}%</span><i class="done" style:width="{Math.min(100, ks.donenessPct)}%"></i></div>
              </div>
              <div class="fpv2d-row">
                <button
                  type="button"
                  onclick={() => (session.mutate((g) => stepKitchenStove(g, g.player.id, 'heat')), pulseHand(), atmosphereAudio.playFoley('sizzle'))}
                >
                  Add Heat
                </button>
                <button
                  type="button"
                  onclick={() => (session.mutate((g) => stepKitchenStove(g, g.player.id, 'stir')), pulseHand(), atmosphereAudio.playFoley('boil'))}
                >
                  Stir
                </button>
                <button
                  type="button"
                  onclick={() => (session.mutate((g) => stepKitchenStove(g, g.player.id, 'flip')), pulseHand(), atmosphereAudio.playFoley('sizzle'))}
                >
                  Flip
                </button>
                <button
                  type="button"
                  class="primary"
                  onclick={() => (session.mutate((g) => plateKitchenMeal(g, g.player.id)), pulseHand(), atmosphereAudio.playFoley('clink'))}
                >
                  Plate Meal
                </button>
              </div>
            </div>
          {:else if ks.stage === 'plate' || ks.stage === 'eat'}
            <div class="fpv2d-dining" data-testid="fpv2d-dining">
              <div class="fpv-plate">
                <strong>{ks.platedMeal?.title ?? 'Freshly Plated Meal'}</strong>
                <small>{ks.platedMeal?.tierLabel ?? qualityTierOf(ks.qualityScore).label} · {ks.platedMeal?.bitesLeft ?? 0} bite(s)</small>
              </div>
              <div class="fpv2d-row">
                {#if ks.stage === 'plate'}
                  <button type="button" class="primary" onclick={() => session.mutate((g) => carryPlateToTable(g, g.player.id))}>
                    Carry to Table &amp; Eat
                  </button>
                {:else}
                  <button
                    type="button"
                    class="primary"
                    onclick={() => {
                      session.mutate((g) => {
                        const r = takePlatedBite(g, g.player.id);
                        notice = r.notice;
                      });
                      pulseHand();
                      atmosphereAudio.playFoley('clink');
                    }}
                  >
                    Take Bite
                  </button>
                {/if}
                {#if (ks.platedMeal?.servingsLeft ?? 0) > 1}
                  <button type="button" onclick={() => session.mutate((g) => sharePlatedMeal(g, g.player.id))}>Share Extra</button>
                {/if}
                <button type="button" onclick={() => session.mutate((g) => eatPlatedMeal(g, g.player.id))}>Finish Meal</button>
                <button type="button" onclick={() => session.mutate((g) => washKitchenDishes(g, g.player.id, g.player.location, { scrubbed: true }))}>
                  Wash Dishes
                </button>
              </div>
              {#if notice}<p class="fpv2d-notice">{notice}</p>{/if}
            </div>
          {:else}
            <div class="fpv2d-center-card">
              <p>Soapy basin ready.</p>
              <button
                type="button"
                class="primary"
                onclick={() => (
                  session.mutate((g) => washKitchenDishes(g, g.player.id, g.player.location, { scrubbed: true })),
                  pulseHand(),
                  atmosphereAudio.playFoley('splash')
                )}
              >
                Scrub Dishes
              </button>
            </div>
          {/if}
        {:else}
          <div class="fpv2d-center-card">
            <p><strong>{vm.active.label}</strong> — step {vm.active.stepIndex + 1}/{vm.active.steps.length}</p>
          </div>
        {/if}
      </div>
    </div>

    <!-- Foreground Illustrated 2D First-Person Hands & Sleeves -->
    <div class="fpv2d-hands" class:reach={handPulse} aria-hidden="true">
      <svg class="hand left" viewBox="0 0 180 140">
        <path d="M-20 140 L38 62 L84 82 L44 140 Z" fill={h.sleeve} stroke={h.sleeveEdge} stroke-width="3" />
        <path d="M35 64 L82 84 L88 74 L41 54 Z" fill={h.cuff} stroke={h.sleeveEdge} stroke-width="2" />
        <path d="M48 58 Q62 28 84 36 Q98 42 94 64 L82 76 Z" fill={h.skin} stroke={h.skinShade} stroke-width="2.5" />
      </svg>
      <svg class="hand right" viewBox="0 0 180 140">
        <path d="M200 140 L142 62 L96 82 L136 140 Z" fill={h.sleeve} stroke={h.sleeveEdge} stroke-width="3" />
        <path d="M145 64 L98 84 L92 74 L139 54 Z" fill={h.cuff} stroke={h.sleeveEdge} stroke-width="2" />
        <path d="M132 58 Q118 28 96 36 Q82 42 86 64 L98 76 Z" fill={h.skin} stroke={h.skinShade} stroke-width="2.5" />
      </svg>
    </div>
  </section>
{/if}

<style>
  .fpv2d-stage {
    position: fixed;
    inset: 3.1rem 0 0 0;
    z-index: 20;
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: linear-gradient(180deg, var(--bg-top) 0%, var(--bg-bot) 58%, var(--table-edge) 100%);
    color: #f8fafc;
    overflow: hidden;
  }
  .fpv2d-room {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .fpv2d-window {
    position: absolute;
    left: 8%;
    top: 10%;
    width: 16%;
    height: 32%;
    border-radius: 6px;
    border: 4px solid var(--wall-accent);
    background: linear-gradient(180deg, var(--win-glow), transparent);
  }
  .fpv2d-lamp {
    position: absolute;
    top: -10%;
    left: 50%;
    width: 60%;
    height: 55%;
    transform: translateX(-50%);
    background: radial-gradient(ellipse at 50% 0%, var(--lamp-glow) 0%, transparent 72%);
  }
  .fpv2d-wainscot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 42%;
    height: 3px;
    background: var(--wall-accent);
    opacity: 0.65;
  }
  .fpv2d-ribbon {
    position: relative;
    z-index: 4;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.35rem 0.5rem;
    margin-top: 0.55rem;
    padding: 0.34rem 0.72rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(12, 16, 24, 0.82);
    font-size: 0.74rem;
  }
  .fpv2d-era {
    color: var(--muted, #9aa4b2);
    font-size: 0.68rem;
  }
  .fpv2d-ribbon button,
  .fpv2d-ribbon select,
  .fpv2d-row button,
  .fpv2d-row select {
    padding: 0.22rem 0.52rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.09);
    color: #f8fafc;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .fpv2d-stage button.primary {
    border-color: transparent;
    background: var(--sodium, #f0c46a);
    color: #111827;
    font-weight: 700;
  }
  .fpv2d-pill {
    font-size: 0.66rem;
    padding: 0.12rem 0.44rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .fpv2d-pill.mp {
    color: #86efac;
    border-color: rgba(134, 239, 172, 0.5);
  }
  .fpv2d-pill.rule {
    color: #fde68a;
    border-color: rgba(253, 230, 138, 0.45);
  }
  .fpv2d-opponent {
    position: relative;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: 0.45rem;
  }
  .fpv2d-speech {
    max-width: min(86vw, 22rem);
    margin-bottom: 0.35rem;
    padding: 0.32rem 0.72rem;
    border-radius: 12px;
    background: #fffdf7;
    color: #1e1b24;
    font-size: 0.78rem;
    font-weight: 600;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.32);
  }
  .fpv2d-avatar-frame {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    overflow: hidden;
    border: 3px solid var(--sodium, #f0c46a);
    background: #2b2333;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  }
  .fpv2d-avatar-frame img,
  .fpv2d-avatar-frame svg {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .fpv2d-nameplate {
    margin-top: 0.18rem;
    font-size: 0.68rem;
    color: #fde68a;
    text-shadow: 0 1px 4px #000;
  }
  .fpv2d-table-wrap {
    position: relative;
    z-index: 3;
    flex: 1;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.25rem 1rem 6.4rem;
  }
  .fpv2d-table {
    width: min(94vw, 44rem);
    min-height: min(44vh, 19rem);
    max-height: calc(100dvh - 15.8rem);
    overflow: auto;
    padding: 0.85rem 1.1rem 1rem;
    border-radius: 22px 22px 12px 12px;
    border: 4px solid var(--table-edge);
    border-bottom-width: 14px;
    background: radial-gradient(ellipse at 50% 35%, color-mix(in srgb, var(--table-top) 88%, #fff 12%) 0%, var(--table-top) 100%);
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.55rem;
  }
  .fpv2d-board-stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
  }
  .fpv2d-status {
    font-size: 0.78rem;
    font-weight: 700;
    color: #fff7e6;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
  }
  .fpv2d-board {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    width: min(68vw, 19rem);
    border: 6px solid #4d301d;
    border-radius: 4px;
    transform: perspective(900px) rotateX(22deg);
    box-shadow: 0 16px 26px rgba(0, 0, 0, 0.5);
  }
  .fpv2d-board button {
    aspect-ratio: 1;
    border: 0;
    padding: 0;
    background: #ebd9b8;
    display: grid;
    place-items: center;
    font-size: clamp(1.05rem, 3vw, 1.75rem);
    cursor: pointer;
  }
  .fpv2d-board button.dark {
    background: #9f7e5b;
  }
  .fpv2d-board button:disabled {
    cursor: default;
    opacity: 1;
  }
  .fpv2d-board button.active {
    box-shadow: inset 0 0 0 3px #f59e0b;
  }
  .fpv2d-board button.legal {
    box-shadow: inset 0 0 0 4px #16a34a;
  }
  .fpv2d-board span {
    color: #1e293b;
    text-shadow: 0 1px rgba(255, 255, 255, 0.55);
  }
  .fpv2d-board span.red {
    color: #8f2218;
  }
  .fpv2d-felt {
    width: 100%;
    padding: 0.7rem 0.9rem;
    border-radius: 16px;
    border: 3px solid #3f6f5e;
    background: radial-gradient(ellipse at 50% 40%, #1e5749 0%, #11342b 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.55rem;
  }
  .fpv2d-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.35rem;
  }
  .fpv2d-mini-backs {
    display: inline-flex;
    gap: 0.25rem;
    margin-left: 0.4rem;
  }
  .back-mini {
    display: inline-block;
    width: 1.4rem;
    height: 1.95rem;
    border-radius: 4px;
    border: 1.5px solid #e9dfc8;
    background: repeating-linear-gradient(45deg, #27537a 0 3px, #1e4263 3px 6px);
  }
  .fpv2d-cards-row,
  .fpv2d-my-hand {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.45rem;
  }
  .fpv2d-my-hand .fpv-card.big {
    transform: translateY(-2px);
  }
  .fpv-card {
    width: 2.7rem;
    height: 3.7rem;
    border-radius: 7px;
    border: 2px solid #d4c9b2;
    background: #fffdf6;
    color: #172726;
    display: grid;
    place-items: center;
    line-height: 1;
    box-shadow: 0 5px 12px rgba(0, 0, 0, 0.38);
  }
  .fpv-card.big {
    width: 3.6rem;
    height: 5rem;
    font-size: 1.2rem;
  }
  .fpv-card.red {
    color: #b42832;
  }
  .fpv-card em {
    font-style: normal;
  }
  .fpv-card.censored {
    background: repeating-linear-gradient(45deg, #27537a 0 4px, #1e4263 4px 8px);
    color: #f8fafc;
    font-size: 0.72rem;
    font-weight: 800;
  }
  .fpv-card.censored.blur {
    background: linear-gradient(135deg, #475569, #94a3b8, #334155);
  }
  .fpv-card.censored.frosted {
    background: rgba(148, 163, 184, 0.4);
    backdrop-filter: blur(8px);
    border-color: rgba(241, 245, 249, 0.6);
  }
  .fpv-card.censored.custom {
    background: repeating-linear-gradient(-45deg, #4c1d95 0 5px, #6d28d9 5px 10px);
  }
  .fpv-slot {
    width: 2.7rem;
    height: 3.7rem;
    border-radius: 7px;
    border: 1.5px dashed rgba(255, 255, 255, 0.25);
  }
  .peek-pill {
    border-color: #38bdf8 !important;
    background: rgba(56, 189, 248, 0.2) !important;
    font-weight: 700;
  }
  .peek-pill.active {
    background: #38bdf8 !important;
    color: #0f172a !important;
  }
  .fpv2d-fridge,
  .fpv2d-prep,
  .fpv2d-stove,
  .fpv2d-dining {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
  }
  .fpv2d-shelves {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(5.8rem, 1fr));
    gap: 0.45rem;
    width: 100%;
    padding: 0.65rem;
    border-radius: 12px;
    background: linear-gradient(180deg, rgba(254, 249, 195, 0.25), rgba(226, 232, 240, 0.16));
    border: 2px solid rgba(255, 255, 255, 0.35);
  }
  .shelf-jar {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    padding: 0.42rem 0.3rem;
    border-radius: 9px;
    border: 1px solid rgba(255, 255, 255, 0.3);
    background: rgba(15, 23, 42, 0.6);
    color: #f8fafc;
    font-size: 0.7rem;
    cursor: pointer;
  }
  .shelf-jar.picked {
    border-color: var(--sodium, #f0c46a);
    box-shadow: 0 0 0 2px rgba(240, 196, 106, 0.45);
  }
  .jar-cap {
    width: 1.5rem;
    height: 1.1rem;
    border-radius: 4px 4px 6px 6px;
    background: var(--jar-col);
  }
  .cutting-board {
    width: min(84%, 22rem);
    min-height: 6.4rem;
    border-radius: 10px;
    border: 4px solid #5a3921;
    background: #c59560;
    color: #2b1a0d;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    font-weight: 700;
    cursor: pointer;
    transform: perspective(700px) rotateX(18deg);
  }
  .cb-items {
    display: flex;
    gap: 0.4rem;
  }
  .cb-slice {
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 50%;
    border: 2px solid #fff7e6;
  }
  .fpv2d-shakers {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  .shaker {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.28rem 0.58rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    background: rgba(15, 23, 42, 0.72);
    color: #f8fafc;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .shaker i {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    background: var(--shaker-col);
  }
  .shaker.picked {
    border-color: var(--sodium, #f0c46a);
    color: #fde68a;
  }
  .fpv-pan {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .pan-bowl {
    width: 11rem;
    height: 4.2rem;
    border-radius: 50%;
    border: 6px solid #1e293b;
    background: radial-gradient(circle at 50% 45%, #7c3b20, #2a1810);
    display: grid;
    place-items: center;
    font-size: 0.78rem;
    font-weight: 700;
    color: #fde68a;
  }
  .steam {
    display: flex;
    gap: 0.8rem;
    margin-bottom: 0.2rem;
  }
  .steam i {
    width: 6px;
    height: 18px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.38);
  }
  .fpv-meters {
    width: min(82%, 19rem);
    display: grid;
    gap: 0.35rem;
    font-size: 0.7rem;
  }
  .fpv-meters div {
    position: relative;
    height: 1.1rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.65);
    overflow: hidden;
  }
  .fpv-meters i {
    position: absolute;
    inset: 0 auto 0 0;
    background: #f97316;
  }
  .fpv-meters i.done {
    background: #22c55e;
  }
  .fpv-meters span {
    position: relative;
    z-index: 1;
    padding-left: 0.5rem;
  }
  .fpv-plate {
    width: 14rem;
    height: 7.2rem;
    border-radius: 50%;
    border: 6px solid #e2e8f0;
    background: #fffdf7;
    color: #1e293b;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 0.6rem;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);
  }
  .fpv2d-hands {
    position: fixed;
    inset: auto 0 2.6rem 0;
    z-index: 4;
    pointer-events: none;
    display: flex;
    justify-content: space-between;
    padding: 0 1.2rem;
  }
  .fpv2d-hands .hand {
    width: clamp(7rem, 16vw, 12.5rem);
    transition: transform 200ms ease;
    filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.45));
  }
  .fpv2d-hands.reach .hand.right {
    transform: translate(-18px, -22px) rotate(-6deg);
  }
  .fpv2d-hands.reach .hand.left {
    transform: translate(10px, -10px) rotate(4deg);
  }
  .fpv2d-sol-wrap {
    width: 100%;
    max-width: 40rem;
  }
  .fpv2d-center-card {
    text-align: center;
    padding: 1rem;
  }
  .fpv2d-notice {
    margin: 0;
    font-size: 0.74rem;
    color: #fde68a;
  }
  @media (prefers-reduced-motion: reduce) {
    .fpv2d-hands .hand {
      transition: none;
    }
  }
</style>
