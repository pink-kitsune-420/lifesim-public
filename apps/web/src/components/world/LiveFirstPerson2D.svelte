<script lang="ts">
  import { untrack } from 'svelte';
  import {
    availableCookMethodsForWorld,
    availableTabletopGamesOf,
    cardCensorStyleOf,
    cardPrivacyOf,
    carryPlateToTable,
    cookSensoryStageOf,
    checkersRules,
    chessRules,
    clearActiveTabletopGame,
    dishwareStateOf,
    eatPlatedMeal,
    fridgeShelvesOf,
    isSparklingKitchen,
    isTabletopAssistAllowed,
    joinTabletopSeat,
    kitchenEraLabelsOf,
    kitchenLiveOf,
    leaveTabletopSession,
    liveInteractionOf,
    mpTabletopPolicyOf,
    plateKitchenMeal,
    prepMethodsForWorld,
    qualityTierOf,
    quickFinishKitchenCook,
    recipesOf,
    recordTabletopMove,
    selectKitchenRecipeGuide,
    setCardCensorStyle,
    setCardPrivacy,
    setKitchenBurnerLevel,
    setKitchenCookMethod,
    setKitchenPortions,
    setKitchenPrepMethod,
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
    stepSinkDishwashLive,
    tabletopSessionForActor,
    takePlatedBite,
    toggleFridgePick,
    washKitchenDishes,
    type BoardRules,
    type BurnerLevel,
    type CardCensorStyle,
    type CardPrivacyMode,
    type CookMethod,
    type MealPortions,
    type PrepMethod,
    type TabletopGameEntry,
  } from '@lifesim/bundled';
  import { ADULT_AGE, SLOTS, type PanelBlock } from '@lifesim/engine';
  import { previewAvatar } from '../../lib/hosted-art';
  import { session } from '../../lib/session.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';
  import { resolveFpv2DTheme } from '../../lib/world/live-fpv-2d';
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
    const tt = tabletopSessionForActor(g.world, g.player.id);
    const kState = kitchenLiveOf(g.world, g.player.id);
    const kLabels = kitchenEraLabelsOf(g.world);
    const kPrepMethods = prepMethodsForWorld(g.world);
    const kCookMethods = availableCookMethodsForWorld(g.world);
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
      tt,
      kState,
      kLabels,
      kPrepMethods,
      kCookMethods,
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
  {@const tt = vm.tt}
  {@const ks = vm.kState}
  {@const isCardGame = tt?.gameKind === 'poker' || tt?.gameKind === 'solitaire'}
  {@const censorOn = isCardGame && vm.privacyMode !== 'off'}

  <section
    class="fpv2d-stage"
    aria-label="In-world 2D interactive station"
    data-testid="live-fpv-2d"
    style:--table-top={t.tableTop}
    style:--table-edge={t.tableEdge}
  >
    <!-- Top Compact Ribbon floating over the live 2D room -->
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
        <strong>
          {ks.stage === 'prep'
            ? (vm.kPrepMethods.find((m) => m.id === (ks.prepMethod ?? 'cutting-board'))?.label ?? vm.kLabels.prep)
            : ks.stage === 'stove'
              ? (vm.kCookMethods.find((m) => m.id === (ks.cookMethod ?? 'skillet'))?.label ?? vm.kLabels.stove)
              : ks.stage === 'picker'
                ? 'What would you like to cook?'
                : ks.stage === 'gather'
                  ? 'Gathering Ingredients'
                  : vm.kLabels[ks.stage === 'fridge' ? 'coldStorage' : ks.stage === 'eat' ? 'table' : ks.stage]}
        </strong>
        <span class="fpv2d-pill">{qualityTierOf(ks.qualityScore).label} ({ks.qualityScore} pts)</span>
      {:else}
        <strong>{vm.active.label}</strong>
      {/if}
    </header>

    <!-- Floating Banter / Real Resident Portrait (only when real avatar or banter exists — no placeholder circle icon!) -->
    {#if tt && tt.gameKind !== 'solitaire' && (tt.banter || vm.opponentAvatar)}
      <div class="fpv2d-opponent">
        {#if tt.banter}
          <div class="fpv2d-speech" role="status" aria-live="polite" data-testid="fpv2d-banter">
            <strong>{vm.opponentSeat?.label ?? 'Partner'}:</strong> “{tt.banter.text}”
          </div>
        {/if}
        {#if vm.opponentAvatar}
          <div class="fpv2d-avatar-frame">
            <img src={vm.opponentAvatar} alt={vm.opponentSeat?.label ?? 'Opponent'} />
          </div>
        {/if}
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
          {#if ks.stage === 'fridge' || ks.stage === 'picker' || ks.stage === 'gather'}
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
                <select
                  value={ks.prepMethod ?? 'cutting-board'}
                  aria-label="Prep method"
                  onchange={(e) =>
                    session.mutate((g) => setKitchenPrepMethod(g, g.player.id, (e.currentTarget as HTMLSelectElement).value as PrepMethod))}
                >
                  {#each vm.kPrepMethods as pm (pm.id)}
                    <option value={pm.id}>Prep: {pm.label}</option>
                  {/each}
                </select>
                <select
                  value={ks.cookMethod ?? 'skillet'}
                  aria-label="Cooking method"
                  onchange={(e) =>
                    session.mutate((g) => setKitchenCookMethod(g, g.player.id, (e.currentTarget as HTMLSelectElement).value as CookMethod))}
                >
                  {#each vm.kCookMethods as cm (cm.id)}
                    <option value={cm.id}>Cook: {cm.shortLabel}</option>
                  {/each}
                </select>
              </div>
              <div class="fpv2d-row">
                <button
                  type="button"
                  class="primary"
                  disabled={ks.pickedItems.length === 0}
                  onclick={() => {
                    session.mutate((g) => startKitchenPrep(g, g.player.id, ks.prepMethod));
                    pulseHand();
                  }}
                >
                  Prep: {vm.kPrepMethods.find((m) => m.id === (ks.prepMethod ?? 'cutting-board'))?.label ?? vm.kLabels.prep}
                </button>
                <button
                  type="button"
                  onclick={() => {
                    if (ks.cookMethod === 'cold-plate') session.mutate((g) => plateKitchenMeal(g, g.player.id));
                    else session.mutate((g) => startKitchenStove(g, g.player.id, ks.cookMethod));
                  }}
                >
                  {ks.cookMethod === 'cold-plate'
                    ? 'Plate Cold Meal'
                    : `Cook: ${vm.kCookMethods.find((m) => m.id === (ks.cookMethod ?? 'skillet'))?.shortLabel ?? vm.kLabels.stove}`}
                </button>
              </div>
            </div>
          {:else if ks.stage === 'prep'}
            {@const pm = vm.kPrepMethods.find((m) => m.id === (ks.prepMethod ?? 'cutting-board')) ?? vm.kPrepMethods[0]!}
            <div class="fpv2d-prep" data-testid="fpv2d-prep">
              <div class="fpv2d-row">
                {#each vm.kPrepMethods as m (m.id)}
                  <button
                    type="button"
                    class="shaker"
                    class:picked={pm.id === m.id}
                    onclick={() => session.mutate((g) => setKitchenPrepMethod(g, g.player.id, m.id))}
                  >
                    {m.label}
                  </button>
                {/each}
              </div>
              <div class="fpv-meters">
                <div>
                  <span>{ks.prepDone ? 'Prep Ready ✓' : `${pm.label} · ${ks.prepProgressPct ?? 0}%`}</span>
                  <i class="done" style:width="{Math.min(100, ks.prepProgressPct ?? 0)}%"></i>
                </div>
              </div>
              <button
                type="button"
                class:cutting-board={pm.id === 'cutting-board'}
                class:prep-bowl={pm.id === 'mixing-bowl'}
                class:prep-colander={pm.id === 'sink-rinse'}
                class:prep-platter={pm.id === 'cold-plate'}
                disabled={Boolean(ks.prepDone) && pm.verb !== 'plate-cold'}
                onclick={() => {
                  const verb = pm.verb;
                  if (verb === 'plate-cold') session.mutate((g) => plateKitchenMeal(g, g.player.id));
                  else session.mutate((g) => stepKitchenPrep(g, g.player.id, verb));
                  pulseHand();
                  atmosphereAudio.playFoley(verb === 'rinse' ? 'splash' : verb === 'mix' ? 'clink' : 'chop');
                }}
              >
                <span class="cb-hint">{ks.prepDone && pm.verb !== 'plate-cold' ? 'Ready ✓' : `Click to ${pm.actionLabel}`}</span>
                <div class="cb-items">
                  {#each ks.pickedItems as id, idx (id)}
                    <i class="cb-slice" style:background={['#ef4444', '#22c55e', '#f59e0b', '#38bdf8'][idx % 4]}></i>
                  {/each}
                </div>
                {#if pm.id === 'cutting-board'}
                  <span class="cb-knife" aria-hidden="true"><i></i></span>
                {:else if pm.id === 'mixing-bowl'}
                  <span class="cb-whisk" aria-hidden="true"></span>
                {:else if pm.id === 'sink-rinse'}
                  <span class="cb-spray" aria-hidden="true"></span>
                {/if}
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
              <button
                type="button"
                class="primary"
                onclick={() => {
                  if (ks.cookMethod === 'cold-plate') session.mutate((g) => plateKitchenMeal(g, g.player.id));
                  else session.mutate((g) => startKitchenStove(g, g.player.id, ks.cookMethod));
                }}
              >
                {ks.cookMethod === 'cold-plate'
                  ? 'Plate Cold Meal'
                  : `Move to ${vm.kCookMethods.find((m) => m.id === (ks.cookMethod ?? 'skillet'))?.label ?? vm.kLabels.stove}`}
              </button>
            </div>
          {:else if ks.stage === 'stove'}
            {@const cm = vm.kCookMethods.find((m) => m.id === (ks.cookMethod ?? 'skillet')) ?? vm.kCookMethods[0]!}
            <div class="fpv2d-stove" data-testid="fpv2d-stove">
              <div class="fpv2d-row">
                {#each vm.kCookMethods as m (m.id)}
                  <button
                    type="button"
                    class="shaker"
                    class:picked={cm.id === m.id}
                    onclick={() => session.mutate((g) => setKitchenCookMethod(g, g.player.id, m.id))}
                  >
                    {m.shortLabel}
                  </button>
                {/each}
              </div>
              <div class="stove-deck" class:hot={ks.heatPct > 85 && cm.id !== 'cold-plate'} class:oven-mode={cm.id === 'oven'}>
                {#if cm.id === 'oven'}
                  <div class="fpv-oven-win" class:open={ks.ovenDoorOpen !== false}>
                    <div class="oven-glow-bar" aria-hidden="true"></div>
                    <div class="oven-rack">
                      <span class="oven-roast" class:scorched={Boolean(ks.panScorched)}>
                        {Math.round(ks.donenessPct)}% baked
                      </span>
                    </div>
                    <small>{ks.ovenDoorOpen === false ? 'Door Closed · Roasting' : 'Door Open · Check / Baste'}</small>
                  </div>
                {:else if cm.id === 'microwave'}
                  <div class="fpv-micro-win">
                    <div class="micro-inner">
                      <span class="oven-roast">{Math.round(ks.donenessPct)}% warm</span>
                    </div>
                    <div class="micro-pad" aria-hidden="true"><i></i><i></i><i></i></div>
                  </div>
                {:else if cm.id === 'saucepan'}
                  <div class="fpv-pot">
                    <div class="steam" class:active={ks.heatPct > 25}><i></i><i></i><i></i></div>
                    <div class="pot-body">
                      <span class="pot-broth"></span>
                      <span class="pan-readout">{Math.round(ks.donenessPct)}% simmered</span>
                    </div>
                  </div>
                {:else if cm.id === 'kettle'}
                  <div class="fpv-kettle">
                    <div class="steam" class:active={ks.heatPct > 25}><i></i><i></i><i></i></div>
                    <div class="kettle-body">
                      <span class="pan-readout">{Math.round(ks.donenessPct)}% boiled</span>
                    </div>
                  </div>
                {:else if cm.id === 'grill-hearth'}
                  <div class="fpv-grill">
                    <div class="grill-embers" aria-hidden="true"></div>
                    <div class="grill-bars">
                      <span class="oven-roast" class:scorched={Boolean(ks.panScorched)}>{Math.round(ks.donenessPct)}% seared</span>
                    </div>
                  </div>
                {:else if cm.id === 'cold-plate'}
                  <div class="fpv-cold-plate">
                    <div class="cold-platter">
                      <strong>Cold Plate</strong>
                      <small>Chilled &amp; Ready</small>
                    </div>
                  </div>
                {:else}
                  <div class="burner-back" aria-hidden="true"></div>
                  <div class="burner-glow" style:opacity={Math.max(0.2, Math.min(1, ks.heatPct / 100))} aria-hidden="true"></div>
                  <div class="fpv-pan">
                    <div class="steam" class:active={ks.heatPct > 25}><i></i><i></i><i></i></div>
                    <div class="pan-wrap">
                      <div class="pan-bowl">
                        <span class="pan-food" style:opacity={Math.max(0.45, Math.min(1, ks.donenessPct / 95))}></span>
                        <span class="pan-readout">{Math.round(ks.donenessPct)}% cooked</span>
                      </div>
                      <span class="pan-handle" aria-hidden="true"></span>
                    </div>
                  </div>
                  <div class="stove-knobs" aria-hidden="true"><i></i><i></i><i></i></div>
                {/if}
              </div>
              {#if cm.id !== 'cold-plate'}
                {@const sensory = cookSensoryStageOf(ks)}
                <div class="fpv2d-row" role="group" aria-label="Burner heat dial">
                  <span class="fpv2d-pill">{sensory.label}</span>
                  {#each ['off', 'low', 'med', 'high'] as const as lvl (lvl)}
                    <button
                      type="button"
                      class="shaker"
                      class:picked={(ks.burnerLevel ?? 'med') === lvl}
                      onclick={() => session.mutate((g) => setKitchenBurnerLevel(g, g.player.id, lvl as BurnerLevel))}
                    >
                      {lvl === 'off' ? 'Off' : lvl === 'low' ? 'Low' : lvl === 'med' ? 'Med' : 'High'}
                    </button>
                  {/each}
                  {#if ks.donenessPct < 82}
                    <button type="button" onclick={() => session.mutate((g) => quickFinishKitchenCook(g, g.player.id))}>Quick Finish</button>
                  {/if}
                </div>
                <div class="fpv-meters">
                  <div>
                    <span>Heat {Math.round(ks.heatPct)}%{ks.panScorched ? ' · SCORCHED' : ''}</span><i style:width="{Math.min(100, ks.heatPct)}%"></i>
                  </div>
                  <div><span>Doneness {Math.round(ks.donenessPct)}%</span><i class="done" style:width="{Math.min(100, ks.donenessPct)}%"></i></div>
                </div>
              {/if}
              <div class="fpv2d-row">
                <button
                  type="button"
                  onclick={() => (session.mutate((g) => stepKitchenStove(g, g.player.id, 'heat')), pulseHand(), atmosphereAudio.playFoley('sizzle'))}
                >
                  {cm.actions[0]}
                </button>
                <button
                  type="button"
                  onclick={() => (session.mutate((g) => stepKitchenStove(g, g.player.id, 'stir')), pulseHand(), atmosphereAudio.playFoley('boil'))}
                >
                  {cm.actions[1]}
                </button>
                <button
                  type="button"
                  onclick={() => (
                    session.mutate((g) => stepKitchenStove(g, g.player.id, cm.id === 'oven' ? 'toggle-oven-door' : 'flip')),
                    pulseHand(),
                    atmosphereAudio.playFoley(cm.id === 'oven' ? 'clink' : 'sizzle')
                  )}
                >
                  {cm.id === 'oven' ? (ks.ovenDoorOpen === false ? 'Open Door' : 'Close Door') : cm.actions[2]}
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
              <div class="plate-setting">
                <div class="fpv-plate">
                  <div class="plate-rim">
                    <strong>{ks.platedMeal?.title ?? 'Freshly Plated Meal'}</strong>
                    <small>{ks.platedMeal?.tierLabel ?? qualityTierOf(ks.qualityScore).label} · {ks.platedMeal?.bitesLeft ?? 0} bite(s)</small>
                  </div>
                </div>
                <span class="plate-fork" aria-hidden="true"></span>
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
          {:else if ks.stage === 'sink' && session.game}
            {@const dw = dishwareStateOf(session.game.world, ks.placeId)}
            {@const ss = ks.sinkState}
            {@const sparkling = isSparklingKitchen(session.game.world, ks.placeId)}
            <div class="fpv2d-dining" data-testid="fpv2d-sink">
              <div class="fpv2d-row">
                <span class="fpv2d-pill">Sink: {dw.dirtyQueue?.length ?? dw.dirtyPlates} dirty</span>
                <span class="fpv2d-pill">Drying Rack: {dw.dryingPlates} wet</span>
                <span class="fpv2d-pill">Clean: {dw.cleanPlates}</span>
                {#if sparkling}<span class="fpv2d-pill">Sparkling (+10%)</span>{/if}
              </div>
              <p class="fpv2d-notice">{ks.roleplayCaption ?? 'Wash dishes cleanly step-by-step.'}</p>
              <div class="fpv2d-row">
                {#if ss && ss.step !== 'done'}
                  <button
                    type="button"
                    class="primary"
                    onclick={() =>
                      session.mutate((g) => {
                        const act =
                          ss.step === 'stack'
                            ? 'stack'
                            : ss.step === 'water-soap'
                              ? 'water-soap'
                              : ss.step === 'soak'
                                ? 'soak'
                                : ss.step === 'rinse'
                                  ? 'rinse'
                                  : ss.step === 'dry'
                                    ? 'put-away-dry'
                                    : 'scrub';
                        const r = stepSinkDishwashLive(g, g.player.id, act);
                        notice = r.notice;
                      })}
                  >
                    {ss.step === 'stack'
                      ? 'Stack by Sink'
                      : ss.step === 'water-soap'
                        ? 'Warm Water & Soap'
                        : ss.step === 'soak'
                          ? 'Soak Burnt Pan'
                          : ss.step === 'rinse'
                            ? 'Rinse to Rack'
                            : ss.step === 'dry'
                              ? 'Towel-Dry & Shelve'
                              : 'Scrub Dish'}
                  </button>
                {/if}
                {#if ss?.dishwasherAvailable && ((dw.dirtyQueue?.length ?? 0) > 0 || dw.dryingPlates > 0)}
                  <button type="button" onclick={() => session.mutate((g) => stepSinkDishwashLive(g, g.player.id, 'dishwasher'))}>
                    Dishwasher (2 min)
                  </button>
                {/if}
                <button type="button" onclick={() => session.mutate((g) => stepSinkDishwashLive(g, g.player.id, 'quick-wash'))}>
                  Quick Wash All
                </button>
              </div>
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
  </section>
{/if}

<style>
  .fpv2d-stage {
    position: fixed;
    inset: 5.2rem 0 0 0;
    z-index: 20;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: radial-gradient(ellipse at 50% 42%, transparent 42%, rgba(8, 12, 20, 0.34) 100%);
    color: #f8fafc;
    overflow: hidden;
  }
  .fpv2d-ribbon {
    position: relative;
    z-index: 4;
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.35rem 0.5rem;
    margin-top: 0.55rem;
    padding: 0.34rem 0.72rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(12, 16, 24, 0.86);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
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
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: 0.35rem;
  }
  .fpv2d-speech {
    max-width: min(86vw, 24rem);
    margin-bottom: 0.25rem;
    padding: 0.32rem 0.72rem;
    border-radius: 12px;
    background: #fffdf7;
    color: #1e1b24;
    font-size: 0.78rem;
    font-weight: 600;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.36);
  }
  .fpv2d-avatar-frame {
    width: 54px;
    height: 54px;
    border-radius: 50%;
    overflow: hidden;
    border: 2.5px solid var(--sodium, #f0c46a);
    background: #2b2333;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  }
  .fpv2d-avatar-frame img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .fpv2d-table-wrap {
    position: relative;
    z-index: 3;
    flex: 1;
    width: 100%;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 0.25rem 1rem 11.4rem;
    pointer-events: none;
  }
  .fpv2d-table {
    pointer-events: auto;
    width: min(92vw, 35rem);
    max-height: calc(100dvh - 20.5rem);
    overflow: auto;
    padding: 0.58rem 0.85rem 0.72rem;
    border-radius: 18px 18px 10px 10px;
    border: 3px solid var(--table-edge);
    border-bottom-width: 10px;
    background: radial-gradient(
      ellipse at 50% 35%,
      color-mix(in srgb, var(--table-top) 90%, #101622 10%) 0%,
      color-mix(in srgb, var(--table-top) 94%, #000 6%) 100%
    );
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.6);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
  }
  .fpv2d-board-stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
  }
  .fpv2d-status {
    font-size: 0.76rem;
    font-weight: 700;
    color: #fff7e6;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.65);
  }
  .fpv2d-board {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    width: min(56vw, 15.5rem);
    border: 4px solid #4d301d;
    border-radius: 4px;
    transform: perspective(900px) rotateX(18deg);
    box-shadow: 0 14px 24px rgba(0, 0, 0, 0.52);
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
    gap: 0.48rem;
    width: 100%;
    padding: 0.72rem;
    border-radius: 12px;
    background: linear-gradient(
      180deg,
      rgba(224, 242, 254, 0.24),
      rgba(186, 230, 253, 0.14) 48%,
      rgba(226, 232, 240, 0.16) 50%,
      rgba(15, 23, 42, 0.22)
    );
    border: 2px solid rgba(224, 242, 254, 0.48);
    box-shadow:
      inset 0 12px 24px rgba(186, 230, 253, 0.18),
      inset 0 -2px 0 rgba(255, 255, 255, 0.35);
  }
  .shelf-jar {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    padding: 0.42rem 0.3rem;
    border-radius: 9px;
    border: 1px solid rgba(255, 255, 255, 0.3);
    background: rgba(15, 23, 42, 0.68);
    color: #f8fafc;
    font-size: 0.7rem;
    cursor: pointer;
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.28);
  }
  .shelf-jar.picked {
    border-color: var(--sodium, #f0c46a);
    box-shadow: 0 0 0 2px rgba(240, 196, 106, 0.5);
  }
  .jar-cap {
    width: 1.55rem;
    height: 1.15rem;
    border-radius: 4px 4px 6px 6px;
    border-top: 3px solid rgba(255, 255, 255, 0.55);
    background: linear-gradient(135deg, color-mix(in srgb, var(--jar-col) 92%, #fff), var(--jar-col));
  }
  .prep-bowl,
  .prep-colander,
  .prep-platter {
    position: relative;
    width: min(88%, 22rem);
    min-height: 7rem;
    padding: 0.75rem 1rem;
    border-radius: 999px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    cursor: pointer;
  }
  .prep-bowl {
    border: 5px solid #cbd5e1;
    background: radial-gradient(circle at 50% 35%, #fef9c3 0%, #fde68a 58%, #d97706 100%);
    color: #451a03;
  }
  .prep-colander {
    border: 4px solid #0284c7;
    background: radial-gradient(circle, rgba(186, 230, 253, 0.9) 25%, rgba(56, 189, 248, 0.75) 100%);
    color: #0c4a6e;
  }
  .prep-platter {
    border: 4px solid #cbd5e1;
    background: radial-gradient(circle, #f8fafc 40%, #e2e8f0 100%);
    color: #0f172a;
  }
  .cb-whisk {
    width: 3.2rem;
    height: 0.28rem;
    border-radius: 999px;
    background: #92400e;
    box-shadow: 2.2rem 0 0 0.26rem rgba(203, 213, 225, 0.85);
    transform: rotate(-28deg);
  }
  .cb-spray {
    width: 3.5rem;
    height: 0.4rem;
    border-radius: 999px;
    background: linear-gradient(90deg, transparent, #bae6fd, #38bdf8, #bae6fd, transparent);
  }
  .fpv-oven-win,
  .fpv-micro-win,
  .fpv-pot,
  .fpv-kettle,
  .fpv-grill,
  .fpv-cold-plate {
    position: relative;
    width: 100%;
    min-height: 7.4rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    border-radius: 10px;
    padding: 0.65rem;
  }
  .fpv-oven-win {
    border: 3px solid #475569;
    background: linear-gradient(180deg, #451a03 0%, #7c2d12 55%, #1c1917 100%);
    color: #ffedd5;
  }
  .fpv-oven-win.open {
    box-shadow:
      inset 0 -10px 0 rgba(148, 163, 184, 0.35),
      0 0 18px rgba(251, 146, 60, 0.35);
  }
  .oven-glow-bar {
    width: 72%;
    height: 0.45rem;
    border-radius: 999px;
    background: #fb923c;
    box-shadow: 0 0 16px #f97316;
  }
  .oven-rack {
    width: 76%;
    height: 3.2rem;
    border-radius: 6px;
    border: 3px solid #94a3b8;
    background: rgba(15, 23, 42, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .oven-roast {
    padding: 0.38rem 0.9rem;
    border-radius: 8px;
    background: #d97706;
    color: #fff;
    font-weight: 700;
    font-size: 0.78rem;
  }
  .oven-roast.scorched {
    background: #292524;
    color: #fca5a5;
  }
  .fpv-micro-win {
    flex-direction: row;
    gap: 0.75rem;
    border: 3px solid #cbd5e1;
    background: #e2e8f0;
    color: #0f172a;
  }
  .micro-inner {
    flex: 1;
    min-height: 5rem;
    border-radius: 8px;
    border: 3px solid #334155;
    background: radial-gradient(circle, #fde68a 0%, #f59e0b 65%, #78350f 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .micro-pad {
    display: grid;
    gap: 0.3rem;
  }
  .micro-pad i {
    width: 1.5rem;
    height: 0.9rem;
    border-radius: 4px;
    background: #475569;
  }
  .pot-body {
    width: 8rem;
    height: 4.8rem;
    border-radius: 8px 8px 24px 24px;
    border: 4px solid #cbd5e1;
    background: linear-gradient(180deg, #f59e0b 0%, #b45309 35%, #475569 36%, #334155 100%);
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 0.45rem;
  }
  .kettle-body {
    width: 6.4rem;
    height: 5.2rem;
    border-radius: 44% 44% 26% 26%;
    border: 4px solid #cbd5e1;
    background: linear-gradient(180deg, #38bdf8 0%, #64748b 45%, #334155 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .fpv-grill {
    background: #1c1917;
    border: 3px solid #44403c;
  }
  .grill-embers {
    width: 80%;
    height: 0.7rem;
    border-radius: 999px;
    background: linear-gradient(90deg, #dc2626, #f97316, #facc15, #f97316, #dc2626);
    box-shadow: 0 0 18px rgba(249, 115, 22, 0.75);
  }
  .grill-bars {
    width: 84%;
    min-height: 3.6rem;
    border-radius: 6px;
    background: repeating-linear-gradient(90deg, #1e293b 0 8px, transparent 8px 18px);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cold-platter {
    padding: 1.1rem 2.2rem;
    border-radius: 999px;
    border: 4px solid #cbd5e1;
    background: #f8fafc;
    color: #0f172a;
    text-align: center;
  }
  .cutting-board {
    position: relative;
    width: min(88%, 23rem);
    min-height: 7rem;
    padding: 0.75rem 1rem 0.85rem;
    border-radius: 12px;
    border: 4px solid #53311a;
    background:
      repeating-linear-gradient(90deg, rgba(83, 49, 26, 0.16) 0 2px, transparent 2px 34px),
      linear-gradient(180deg, #d7ab76 0%, #c08a50 56%, #a9733d 100%);
    color: #2b1a0d;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.52rem;
    font-weight: 700;
    cursor: pointer;
    transform: perspective(700px) rotateX(15deg);
    box-shadow:
      0 12px 24px rgba(0, 0, 0, 0.42),
      inset 0 2px 0 rgba(255, 244, 224, 0.45);
  }
  .cb-hint {
    text-shadow: 0 1px 0 rgba(255, 247, 230, 0.55);
  }
  .cb-items {
    display: flex;
    gap: 0.45rem;
  }
  .cb-slice {
    width: 1.45rem;
    height: 1.45rem;
    border-radius: 50%;
    border: 2px solid #fff7e6;
    box-shadow: 0 3px 6px rgba(0, 0, 0, 0.28);
  }
  .cb-knife {
    position: absolute;
    right: 0.9rem;
    bottom: 0.65rem;
    width: 4.1rem;
    height: 0.45rem;
    border-radius: 2px 8px 2px 2px;
    background: linear-gradient(180deg, #f8fafc, #94a3b8);
    transform: rotate(-18deg);
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
  }
  .cb-knife i {
    position: absolute;
    left: -1.35rem;
    top: -0.06rem;
    width: 1.4rem;
    height: 0.56rem;
    border-radius: 4px;
    background: #3b2213;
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
    gap: 0.34rem;
    padding: 0.3rem 0.62rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.3);
    background: linear-gradient(180deg, rgba(51, 65, 85, 0.9), rgba(15, 23, 42, 0.92));
    color: #f8fafc;
    font-size: 0.72rem;
    cursor: pointer;
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.3);
  }
  .shaker i {
    width: 0.78rem;
    height: 0.78rem;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.45);
    background: var(--shaker-col);
  }
  .shaker.picked {
    border-color: var(--sodium, #f0c46a);
    color: #fde68a;
  }
  .stove-deck {
    position: relative;
    width: min(94%, 25rem);
    min-height: 8.8rem;
    padding: 0.6rem 1.1rem 0.9rem;
    border-radius: 14px;
    border: 2px solid #475569;
    background: linear-gradient(180deg, #1e293b 0%, #0f172a 68%, #020617 100%);
    box-shadow:
      inset 0 2px 0 rgba(148, 163, 184, 0.25),
      0 12px 26px rgba(0, 0, 0, 0.52);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    overflow: hidden;
  }
  .burner-back {
    position: absolute;
    top: 0.9rem;
    right: 2.2rem;
    width: 3.6rem;
    height: 1.4rem;
    border-radius: 50%;
    border: 2px dashed rgba(148, 163, 184, 0.35);
    background: radial-gradient(circle, rgba(30, 41, 59, 0.8), transparent 70%);
  }
  .burner-glow {
    position: absolute;
    bottom: 1.25rem;
    width: 12.6rem;
    height: 4.9rem;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(251, 146, 60, 0.72) 0%, rgba(234, 88, 12, 0.45) 42%, transparent 72%);
    box-shadow: 0 0 28px rgba(249, 115, 22, 0.55);
    pointer-events: none;
  }
  .stove-deck.hot .burner-glow {
    background: radial-gradient(ellipse at center, rgba(254, 215, 170, 0.85) 0%, rgba(239, 68, 68, 0.65) 46%, transparent 74%);
  }
  .fpv-pan {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-bottom: 0.35rem;
  }
  .pan-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }
  .pan-bowl {
    position: relative;
    width: 11.4rem;
    height: 4.3rem;
    border-radius: 50%;
    border: 6px solid #334155;
    background: radial-gradient(circle at 46% 40%, #3b2217, #111827 82%);
    display: grid;
    place-items: center;
    box-shadow:
      0 10px 18px rgba(0, 0, 0, 0.62),
      inset 0 -6px 12px rgba(0, 0, 0, 0.6),
      inset 0 2px 6px rgba(148, 163, 184, 0.28);
    overflow: hidden;
  }
  .pan-food {
    position: absolute;
    inset: 0.55rem 1.2rem;
    border-radius: 50%;
    background: radial-gradient(circle at 40% 42%, #f59e0b, #9a3412 68%, transparent 96%);
    filter: blur(0.6px);
  }
  .pan-readout {
    position: relative;
    z-index: 1;
    font-size: 0.78rem;
    font-weight: 800;
    color: #fef3c7;
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85);
  }
  .pan-handle {
    width: 4.2rem;
    height: 0.65rem;
    margin-left: -0.5rem;
    border-radius: 2px 9px 9px 2px;
    background: linear-gradient(180deg, #64748b, #1e293b);
    transform: rotate(-8deg);
    box-shadow: 0 4px 8px rgba(0, 0, 0, 0.5);
  }
  .stove-knobs {
    display: flex;
    gap: 1.2rem;
    margin-top: 0.15rem;
  }
  .stove-knobs i {
    width: 0.85rem;
    height: 0.85rem;
    border-radius: 50%;
    border: 2px solid #94a3b8;
    background: radial-gradient(circle at 35% 35%, #64748b, #0f172a);
  }
  .steam {
    display: flex;
    gap: 0.9rem;
    margin-bottom: 0.18rem;
    opacity: 0.22;
  }
  .steam.active {
    opacity: 0.9;
  }
  .steam i {
    width: 7px;
    height: 22px;
    border-radius: 999px;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0), rgba(248, 250, 252, 0.62));
    animation: fpv-steam 2.1s ease-in-out infinite;
  }
  .steam i:nth-child(2) {
    animation-delay: 0.55s;
    height: 28px;
  }
  .steam i:nth-child(3) {
    animation-delay: 1.1s;
  }
  @keyframes fpv-steam {
    0%,
    100% {
      transform: translateY(2px) scaleX(0.95);
      opacity: 0.35;
    }
    50% {
      transform: translateY(-7px) scaleX(1.2);
      opacity: 0.85;
    }
  }
  .fpv-meters {
    width: min(88%, 21rem);
    display: grid;
    gap: 0.35rem;
    font-size: 0.7rem;
  }
  .fpv-meters div {
    position: relative;
    height: 1.18rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .fpv-meters i {
    position: absolute;
    inset: 0 auto 0 0;
    background: linear-gradient(90deg, #ea580c, #fb923c);
    transition: width 160ms ease;
  }
  .fpv-meters i.done {
    background: linear-gradient(90deg, #16a34a, #4ade80);
  }
  .fpv-meters span {
    position: relative;
    z-index: 1;
    padding-left: 0.55rem;
    font-weight: 600;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
  }
  .plate-setting {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
  .fpv-plate {
    width: 14.5rem;
    height: 7.4rem;
    border-radius: 50%;
    padding: 0.48rem;
    background: radial-gradient(circle at 42% 35%, #ffffff, #cbd5e1);
    box-shadow: 0 12px 26px rgba(0, 0, 0, 0.48);
    display: grid;
    place-items: center;
  }
  .plate-rim {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    border: 2px solid #cbd5e1;
    background: radial-gradient(circle at 48% 44%, #fffdf7 60%, #e2e8f0 100%);
    color: #1e293b;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 0.5rem 0.9rem;
  }
  .plate-fork {
    position: relative;
    width: 0.34rem;
    height: 5.2rem;
    border-radius: 999px;
    background: linear-gradient(90deg, #e2e8f0, #94a3b8);
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
  }
  .plate-fork::before {
    content: '';
    position: absolute;
    top: -0.35rem;
    left: -0.22rem;
    width: 0.78rem;
    height: 1.25rem;
    border-radius: 3px 3px 8px 8px;
    background: repeating-linear-gradient(90deg, #cbd5e1 0 2px, transparent 2px 4px);
  }
  .fpv2d-sol-wrap {
    width: 100%;
    max-width: 34rem;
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
  .fpv2d-stage :is(button, select):focus-visible {
    outline: 2px solid #38bdf8;
    outline-offset: 2px;
  }
  @media (max-width: 640px) {
    .fpv2d-table-wrap {
      padding: 0.25rem 0.45rem 10.6rem;
    }
    .fpv2d-table {
      width: calc(100vw - 0.9rem);
      padding: 0.48rem 0.55rem 0.6rem;
    }
    .pan-handle {
      width: 2.6rem;
    }
    .plate-fork {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .steam i {
      animation: none;
    }
    .fpv-meters i {
      transition: none;
    }
  }
</style>
