<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { money, type PanelBlock } from '@lifesim/engine';
  import type { CardCensorStyle } from '@lifesim/bundled';
  import PokerWager from './PokerWager.svelte';
  import { previewAvatar } from '../lib/hosted-art';
  import { initials } from '../lib/view';
  import { session } from '../lib/session.svelte';

  let {
    table,
    censorHand = false,
    peeking = false,
    censorStyle = 'classic-back',
    disableCashStakes = false,
  }: {
    table: Extract<PanelBlock, { type: 'pokerTable' }>;
    censorHand?: boolean;
    peeking?: boolean;
    censorStyle?: CardCensorStyle;
    disableCashStakes?: boolean;
  } = $props();
  const suits: Record<string, [string, string]> = { s: ['♠', 'spades'], h: ['♥', 'hearts'], d: ['♦', 'diamonds'], c: ['♣', 'clubs'] };
  const ranks: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };
  const cardName = (c: string) => (ranks[c[0]!] ?? c[0]) + ' of ' + suits[c[1]!]![1];
  const shortRank = (c: string) => (c[0] === 'T' ? '10' : c[0]!);
  const picOf = (who?: string) => (who && session.game ? previewAvatar(session.game, who) : undefined);

  let revealed = $state(''),
    to = $state(''),
    draft = $state(''),
    error = $state(''),
    sending = $state(false),
    chatOpen = $state(false),
    hidden = $state(false);
  let messageField = $state<HTMLInputElement>();

  async function reply(who: string) {
    to = who;
    chatOpen = true;
    await tick();
    messageField?.focus();
  }

  const recipient = $derived(table.contacts.find((c) => c.who === to) ?? table.contacts[0]);
  const acting = $derived(table.seats[table.viewer]);
  const covered = $derived(table.sharedDevice && !table.setup && !table.finished && table.viewer >= 0 && revealed !== table.privacyToken);
  const playActions = $derived(
    table.actions.filter((a) => !['leave', 'seats', 'pause'].includes(a.command) && !(disableCashStakes && a.command === 'cash')),
  );
  const handHidden = $derived(censorHand && !peeking && !table.finished);
  const pause = $derived(table.actions.find((a) => a.command === 'pause'));
  const leave = $derived(table.actions.find((a) => a.command === 'leave'));
  const seats = $derived(table.actions.find((a) => a.command === 'seats'));
  const opponentKey = $derived(table.opponentKey),
    replyKey = $derived(table.replyKey);
  const opponentSeats = $derived(table.seats.map((s, idx) => ({ seat: s, idx })).filter(({ idx }) => idx !== table.viewer || table.viewer < 0));
  const selfSeat = $derived(table.viewer >= 0 ? table.seats[table.viewer] : undefined);
  const hasSidebar = $derived(!table.setup && (table.contacts.length > 0 || !!table.remark || table.history.length > 0 || !!table.previous));

  function later(key: string | undefined, delay: number) {
    const game = session.game;
    if (!key || !game || hidden || session.takenOver) return;
    const timer = setTimeout(() => {
      if (session.game === game && !document.hidden && !session.takenOver) void session.perform(key);
    }, delay);
    return () => clearTimeout(timer);
  }
  $effect(() => later(opponentKey, 750));
  $effect(() => later(replyKey, 650));

  const viewer = $derived(table.viewer);
  const singleContact = $derived(!table.sharedDevice && table.contacts.length === 1);
  $effect(() => {
    viewer;
    chatOpen = singleContact;
    draft = '';
    to = '';
    error = '';
  });

  onMount(() => {
    const cover = () => {
      hidden = document.hidden;
      if (hidden) revealed = '';
    };
    cover();
    document.addEventListener('visibilitychange', cover);
    return () => document.removeEventListener('visibilitychange', cover);
  });

  async function sendText(text: string) {
    if (!recipient?.key || !text.trim() || sending || covered) return;
    sending = true;
    error = '';
    try {
      const r = await session.perform(recipient.key, text);
      if (r.ok && draft === text) draft = '';
      else if (!r.ok) error = r.reason ?? 'Could not send.';
    } finally {
      sending = false;
    }
  }

  async function say(e: SubmitEvent) {
    e.preventDefault();
    await sendText(draft);
  }
</script>

{#snippet face(c: string)}
  <span class="corner" aria-hidden="true">
    <span class="rank">{shortRank(c)}</span>
    <span class="mini-suit">{suits[c[1]!]![0]}</span>
  </span>
  <span class="suit" aria-hidden="true">{suits[c[1]!]![0]}</span>
{/snippet}

{#snippet card(c: string, big = false)}
  <span class="face" class:big class:red={'hd'.includes(c[1]!)} role="img" aria-label={cardName(c)}>
    {@render face(c)}
  </span>
{/snippet}

{#snippet portrait(who: string | undefined, name: string)}
  {@const pic = picOf(who)}
  {#if pic}
    <img class="seat-avatar" src={pic} alt="" />
  {:else}
    <span class="seat-avatar fallback" aria-hidden="true">{initials(name) || '?'}</span>
  {/if}
{/snippet}

{#snippet remarkBubble()}
  {#if table.remark && !covered}
    <div class="remark-bubble">
      {@render portrait(table.remark.who, table.remark.name)}
      <div class="remark-body">
        <div class="remark-head">
          <b>{table.remark.name}</b>
          {#if table.contacts.some((c) => c.who === table.remark?.who)}
            <button type="button" class="reply-chip" onclick={() => table.remark && reply(table.remark.who)}>Reply</button>
          {/if}
        </div>
        <p>“{table.remark.line}”</p>
      </div>
    </div>
  {/if}
{/snippet}

<div class="poker-layout" class:with-side={hasSidebar}>
  <div class="poker-main">
    <section class="felt" aria-label="Poker table">
      <header class="felt-head">
        <div class="stage-group">
          <strong class="stage-pill">{table.stage}</strong>
          <span class="clock" aria-label={'Game time ' + table.clock}>{table.clock}</span>
        </div>
        <div class="pot-group">
          {#if table.setup}
            <span class="pot-pill">{table.seats.length} / 4 seats</span>
          {:else}
            <span class="pot-pill">
              {table.finished ? 'Pot awarded' : 'Pot'} <b>{table.pot}</b>
            </span>
          {/if}
        </div>
      </header>

      {#if table.setup}
        <div class="setup-body">
          <ul class="roster">
            {#each table.seats as s}
              <li>
                <div class="roster-who">
                  {@render portrait(s.who, s.name)}
                  <strong>{s.name}</strong>
                </div>
                {#if s.removeKey}
                  <button aria-label={'Remove ' + s.name} onclick={() => s.removeKey && session.perform(s.removeKey)}>Remove</button>
                {/if}
              </li>
            {/each}
          </ul>
          {#if table.invites.length}
            <div class="invite-block">
              <h3>Add a player</h3>
              <p class="hint">Local players pass this device between turns. Each player reveals their own hand.</p>
              <div class="buttons">
                {#each table.invites as a}
                  <button onclick={() => session.perform(a.key)}>{a.label}</button>
                {/each}
              </div>
            </div>
          {/if}
          <p class="funding-note">{table.funding} · 1 min per round</p>
        </div>
      {:else}
        <details class="pots">
          <summary>
            {table.cash ? 'Cash' : 'For fun'} · {table.finished ? 'Pot by round' : 'This round: ' + (table.rounds.at(-1)?.amount ?? 0) + ' chips'}
          </summary>
          <table aria-label="Pot by round">
            <thead><tr><th>Round</th><th>Added</th><th>Pot</th></tr></thead>
            <tbody>
              {#each table.rounds as round, i}
                <tr>
                  <td>{round.label}</td>
                  <td>{round.amount}</td>
                  <td>{table.rounds.slice(0, i + 1).reduce((n, r) => n + r.amount, 0)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          {#if table.refund}<small>{table.refund}</small>{/if}
          {#if table.cash}<small>10 chips = {money(1)} in-game</small>{/if}
        </details>

        <!-- Opponents row across the top of the felt -->
        <div class="players" aria-label="Table seats">
          {#each opponentSeats as { seat: s, idx } (idx)}
            {@const winner = table.winners?.includes(idx)}
            <section
              class="seat"
              class:active={s.active}
              class:folded={s.folded}
              class:winner
              aria-label={table.seats.length === 2 && idx === 1 ? 'Opponent hand' : s.name + ' seat'}
            >
              <div class="seat-top">
                {@render portrait(s.who, s.name)}
                <div class="seat-meta">
                  <h3>
                    <span class="seat-name">{s.name}</span>
                    {#if s.dealer}<span title="Dealer" aria-label="Dealer" class="dealer">D</span>{/if}
                  </h3>
                  <span class="numbers">
                    {s.chips} chips{#if s.committed}
                      · <b>{s.committed} in</b>{/if}
                  </span>
                </div>
                <div class="seat-badges">
                  {#if winner}<span class="tag win">Winner</span>
                  {:else if s.folded}<span class="tag fold">Folded</span>
                  {:else if s.active}<span class="tag act">Thinking…</span>{/if}
                </div>
              </div>
              {#if s.net}<small class="net">Table: {s.net > 0 ? '+' : ''}{s.net}</small>{/if}
              {#if s.revealed && (table.sharedDevice || idx !== table.viewer)}
                <div class="cards mini">
                  {#each s.revealed as c}{@render card(c)}{/each}
                </div>
              {:else if !s.folded && s.count > 0}
                <div class="back-stack" role="img" aria-label={s.count + ' face-down cards'}>
                  {#each Array(s.count) as _, k (k)}
                    <span class="card-back" aria-hidden="true"></span>
                  {/each}
                </div>
              {/if}
            </section>
          {/each}
        </div>

        <!-- Community cards center board -->
        {#if table.sharedBoard}
          <section class="board-area" aria-label="Community cards">
            <h3>Community cards</h3>
            <div class="cards board-cards">
              {#each table.community as c}{@render card(c)}{/each}
              {#each Array(Math.max(0, 5 - table.community.length)) as _}
                <span class="space" aria-hidden="true"></span>
              {/each}
            </div>
          </section>
        {/if}

        <!-- Player seat + private hand anchored at bottom of felt -->
        {#if covered}
          <div class="handoff">
            <strong>Pass the device to {acting?.name}.</strong>
            <button class="primary" onclick={() => (revealed = table.privacyToken)}>Reveal my hand</button>
          </div>
        {:else if acting && table.hand.length}
          {@const selfWinner = table.winners?.includes(table.viewer)}
          <section class="hand-area" class:active={selfSeat?.active} class:winner={selfWinner} aria-label="Your hand">
            <div class="hand-head">
              <div class="hand-title">
                <h3>
                  {table.viewer === 0 ? 'Your hand' : acting.name + '’s hand'}
                  {#if selfSeat?.dealer}<span title="Dealer" aria-label="Dealer" class="dealer">D</span>{/if}
                </h3>
                {#if table.handRank}
                  <span class="rank-pill">{table.handRank}</span>
                {/if}
                {#if table.hand.some((c) => c.key)}
                  <small class="draw-hint">· {table.hand.filter((c) => c.selected).length} to replace</small>
                {/if}
              </div>
              {#if selfSeat}
                <div class="self-stats">
                  <span class="numbers">
                    {selfSeat.chips} chips{#if selfSeat.committed}
                      · <b>{selfSeat.committed} in</b>{/if}
                  </span>
                  {#if selfWinner}<span class="tag win">Winner</span>
                  {:else if selfSeat.folded}<span class="tag fold">Folded</span>
                  {:else if selfSeat.active}<span class="tag act">To act</span>{/if}
                </div>
              {/if}
            </div>
            <div class="cards player-cards" class:censored-hand={handHidden} data-censor-style={censorStyle}>
              {#each table.hand as h}
                {#if handHidden}
                  <span
                    class="face big censored-card"
                    class:style-blur={censorStyle === 'pixel-blur'}
                    class:style-frosted={censorStyle === 'frosted-bar'}
                    class:style-custom={censorStyle === 'custom-pack'}
                    role="img"
                    aria-label="Hidden card (hold Peek or Space to view)"
                  >
                    <span class="censor-label">{censorStyle === 'frosted-bar' ? 'HIDDEN' : '✦'}</span>
                  </span>
                {:else if h.key}
                  <button
                    class="face big"
                    class:red={'hd'.includes(h.card[1]!)}
                    aria-label={'Replace ' + cardName(h.card)}
                    aria-pressed={h.selected}
                    onclick={() => h.key && session.perform(h.key)}
                  >
                    {@render face(h.card)}
                    {#if h.selected}<span class="mark">Replace</span>{/if}
                  </button>
                {:else}
                  {@render card(h.card, true)}
                {/if}
              {/each}
            </div>
          </section>
        {/if}
      {/if}
    </section>

    {#if !covered}
      <div class="decision">
        <p class="status-line" role="status">{table.status}</p>
        {#if table.wagers.length > 1}
          {#key table.wagers[0]?.key}
            <PokerWager wagers={table.wagers} raising={table.seats.some((s) => s.committed > 0)} pot={table.pot} />
          {/key}
        {/if}
        <div class="buttons action-row" role="group" aria-label="Poker actions">
          {#each playActions as a}
            <button
              class:primary={['deal', 'call', 'check', 'draw', 'resume'].includes(a.command)}
              class:fold={a.command === 'fold'}
              disabled={!a.enabled}
              title={a.reason}
              onclick={() => session.perform(a.key)}
            >
              {a.label}
            </button>
            {#if !a.enabled && a.reason}<small class="disabled-reason">{a.reason}</small>{/if}
          {/each}
        </div>
      </div>
    {/if}

    {#if table.cash && !table.setup && !table.finished}
      <small class="cash-note">Cash out early and your local seats will check or fold until payout.</small>
    {/if}

    <div class="buttons utility">
      {#if pause}<button onclick={() => pause && session.perform(pause.key)}>Pause hand</button>{/if}
      {#if seats}<button onclick={() => seats && session.perform(seats.key)}>{seats.label}</button>{/if}
      {#if leave}<button onclick={() => leave && session.perform(leave.key)}>{leave.label}</button>{/if}
      {#if session.dialogSaveFailed}<button onclick={() => session.retryDialogSave()}>Retry save</button>{/if}
    </div>
  </div>

  {#if hasSidebar}
    <aside class="poker-side" aria-label="Table talk and history">
      {#if !chatOpen && table.remark && !covered}
        {@render remarkBubble()}
      {/if}

      {#if table.contacts.length && !covered}
        <details class="chat-panel" bind:open={chatOpen}>
          <summary>Table talk</summary>
          <div class="chat-body">
            {#if table.contacts.length > 1}
              <label class="to-select">
                <span>Talk to</span>
                <select value={recipient?.who} onchange={(e) => (to = e.currentTarget.value)}>
                  {#each table.contacts as c}<option value={c.who}>{c.name}</option>{/each}
                </select>
              </label>
            {/if}

            <div class="chat-stream" aria-live="polite">
              {#if table.remark}
                {@render remarkBubble()}
              {/if}
              {#if table.conversation.length}
                {#each table.conversation as line (line.id)}
                  <div class="exchange">
                    <div class="msg me">
                      <p><b>You</b> {line.said}</p>
                    </div>
                    <div class="msg them">
                      {@render portrait(line.who, line.name)}
                      <p><b>{line.name}</b> {line.reply ?? 'Thinking…'}</p>
                    </div>
                  </div>
                {/each}
              {:else if !table.remark}
                <p class="chat-empty">Chat with {recipient?.name ?? 'the table'} between bets.</p>
              {/if}
            </div>

            {#if recipient?.introduceKey || table.suggestions?.length}
              <div class="suggestions" role="group" aria-label="Quick table talk">
                {#if recipient?.introduceKey}
                  <button
                    type="button"
                    class="chip intro"
                    disabled={sending}
                    onclick={() => recipient.introduceKey && session.perform(recipient.introduceKey)}
                  >
                    Introduce yourself
                  </button>
                {/if}
                {#each table.suggestions ?? [] as s (s.label)}
                  <button type="button" class="chip" disabled={!recipient?.key || sending} onclick={() => sendText(s.message)}>
                    {s.label}
                  </button>
                {/each}
              </div>
            {/if}

            <form class="compose" onsubmit={say}>
              <input
                bind:this={messageField}
                aria-label="Poker message"
                placeholder={'Message ' +
                  (recipient?.name
                    ? recipient.name
                        .replace(/^(a|an)\s+/i, 'the ')
                        .replace(/\s+(with|in|wearing|carrying|holding)\b.*$/i, '')
                        .slice(0, 22)
                    : 'the table') +
                  '…'}
                bind:value={draft}
                maxlength={200}
                autocomplete="off"
              />
              <button type="submit" class="send-btn" disabled={!recipient?.key || sending || !draft.trim()}>Send</button>
            </form>
            {#if error}<p class="chat-error" role="alert">{error}</p>{/if}
          </div>
        </details>
      {/if}

      {#if table.previous}
        <details class="log-card">
          <summary>Previous hand</summary>
          <p class="log-copy">{table.previous}</p>
        </details>
      {/if}
      {#if table.history.length}
        <details class="log-card">
          <summary>{table.history.at(-1)}</summary>
          <ol class="history-list" aria-label="Hand history">
            {#each table.history as line}<li>{line}</li>{/each}
          </ol>
        </details>
      {/if}
    </aside>
  {/if}
</div>

<style>
  .poker-layout {
    display: grid;
    gap: 0.9rem;
    align-items: start;
  }
  @media (min-width: 820px) {
    .poker-layout.with-side {
      grid-template-columns: minmax(0, 1.48fr) minmax(17rem, 1fr);
      gap: 1rem;
    }
  }
  .poker-main,
  .poker-side {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  /* ---- Felt Table ---- */
  .felt {
    background: radial-gradient(ellipse at 50% 35%, #1e5245 0%, #14362e 100%);
    color: #f6f4e6;
    border: 1px solid #4e7d6c;
    box-shadow: inset 0 0 0 3px #0e282266;
    border-radius: var(--r-lg);
    padding: clamp(0.75rem, 2vw, 1.1rem);
    display: grid;
    gap: 0.75rem;
  }
  .felt-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    border-bottom: 1px solid #4e7d6c66;
    padding-bottom: 0.5rem;
    font-variant-numeric: tabular-nums;
  }
  .stage-group,
  .pot-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .stage-pill {
    background: #0d2620aa;
    border: 1px solid #537e6f;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    font-size: var(--t-xs);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .clock {
    font-size: var(--t-xs);
    color: #cfe0d9;
  }
  .pot-pill {
    background: #f4bf6522;
    border: 1px solid #f4bf6588;
    color: #fae3b0;
    padding: 0.18rem 0.65rem;
    border-radius: 999px;
    font-size: var(--t-sm);
  }
  .pot-pill b {
    color: #fff3d1;
    margin-left: 0.2rem;
  }

  .pots {
    margin: 0;
    font-size: var(--t-xs);
    color: #cfe0d9;
  }
  .pots summary {
    cursor: pointer;
    user-select: none;
  }
  .pots table {
    width: 100%;
    text-align: start;
    font-variant-numeric: tabular-nums;
    margin-top: 0.35rem;
  }
  .pots th {
    text-align: start;
    color: #9ec0b5;
  }

  /* ---- Seats ---- */
  .players {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .seat {
    background: #0f2c2588;
    border: 1px solid #4e7d6c88;
    border-radius: var(--r-md);
    padding: 0.55rem 0.65rem;
    min-width: 0;
    display: grid;
    gap: 0.35rem;
  }
  .seat.active {
    border-color: #f5c15d;
    box-shadow: 0 0 0 1px #f5c15d55;
  }
  .seat.winner {
    border-color: #8ee09c;
    background: #16443299;
  }
  .seat.folded {
    opacity: 0.68;
  }
  .seat-top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .seat-meta {
    flex: 1;
    min-width: 0;
  }
  .seat-meta h3 {
    margin: 0;
    font-size: var(--t-sm);
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .seat-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .seat-avatar {
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
    border: 1px solid #537e6f;
  }
  .seat-avatar.fallback {
    display: grid;
    place-items: center;
    background: #23473d;
    color: #e6efe9;
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .numbers {
    display: block;
    font-size: var(--t-xs);
    color: #c5dad2;
    font-variant-numeric: tabular-nums;
  }
  .numbers b {
    color: #f6dfab;
  }
  .net {
    font-size: 0.72rem;
    color: #a9c7bc;
  }
  .tag {
    display: inline-block;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    white-space: nowrap;
  }
  .tag.act {
    background: #f4bf6526;
    color: #f8d48c;
    border: 1px solid #f4bf6566;
  }
  .tag.win {
    background: #6bd4822e;
    color: #b4f5c1;
    border: 1px solid #6bd48288;
  }
  .tag.fold {
    background: #ffffff14;
    color: #bacbc5;
  }
  .dealer {
    display: inline-grid;
    place-items: center;
    width: 1.1rem;
    height: 1.1rem;
    font-size: 0.66rem;
    font-weight: 800;
    border-radius: 50%;
    background: #f6e4bf;
    color: #21352d;
    flex: none;
  }

  /* ---- Visual Card Backs ---- */
  .back-stack {
    display: inline-flex;
    align-items: center;
    padding-top: 0.1rem;
  }
  .card-back {
    width: 1.55rem;
    height: 2.15rem;
    border-radius: 0.25rem;
    border: 1.5px solid #e9dfc8;
    background: repeating-linear-gradient(45deg, #27537a 0 3px, #1e4263 3px 6px);
    box-shadow: 0 2px 4px #00000044;
  }
  .card-back + .card-back {
    margin-left: -0.55rem;
  }

  /* ---- Community & Player Cards ---- */
  .board-area {
    background: #0c241e55;
    border: 1px solid #4e7d6c55;
    border-radius: var(--r-md);
    padding: 0.65rem 0.75rem;
    display: grid;
    gap: 0.45rem;
    justify-items: center;
  }
  .board-area h3 {
    margin: 0;
    font-size: 0.74rem;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: #b7d2c8;
  }
  .hand-area {
    background: #0f2c25aa;
    border: 1px solid #4e7d6c99;
    border-radius: var(--r-md);
    padding: 0.65rem 0.75rem;
    display: grid;
    gap: 0.55rem;
  }
  .hand-area.active {
    border-color: #f5c15d;
  }
  .hand-area.winner {
    border-color: #8ee09c;
  }
  .hand-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .hand-title {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  .hand-title h3 {
    margin: 0;
    font-size: var(--t-sm);
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .rank-pill {
    background: #f4bf6526;
    border: 1px solid #f4bf6580;
    color: #fae3b0;
    font-size: var(--t-xs);
    font-weight: 650;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
  }
  .draw-hint {
    color: #cfe0d9;
    font-size: var(--t-xs);
  }
  .self-stats {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .cards {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  .board-cards {
    justify-content: center;
  }
  .face,
  .space {
    box-sizing: border-box;
    width: clamp(2.85rem, 9vw, 3.55rem);
    height: 4.35rem;
    border-radius: 0.4rem;
  }
  .face.big {
    width: clamp(3.25rem, 11vw, 4rem);
    height: 4.95rem;
  }
  .face {
    background: linear-gradient(180deg, #fffdf6 0%, #f5edd9 100%);
    color: #172726;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    position: relative;
    line-height: 1;
    border: 1.5px solid #d4c9b2;
    box-shadow: 0 3px 8px #00000044;
    padding: 0;
    transition:
      transform 0.12s ease,
      border-color 0.12s ease;
  }
  .face.red {
    color: #b42832;
  }
  .corner {
    position: absolute;
    top: 0.22rem;
    left: 0.28rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    line-height: 0.95;
  }
  .rank {
    font-size: 0.92rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
  .mini-suit {
    font-size: 0.72rem;
  }
  .suit {
    font-size: 1.55rem;
    margin-top: 0.55rem;
  }
  .face.big .rank {
    font-size: 1.05rem;
  }
  .face.big .suit {
    font-size: 1.85rem;
  }
  .space {
    border: 1.5px dashed #7aa39466;
    background: #0d272044;
  }
  .mini {
    gap: 0.22rem;
  }
  .mini .face {
    width: 2rem;
    height: 2.7rem;
    border-radius: 0.28rem;
  }
  .mini .corner {
    top: 0.12rem;
    left: 0.16rem;
  }
  .mini .rank {
    font-size: 0.72rem;
  }
  .mini .mini-suit {
    display: none;
  }
  .mini .suit {
    font-size: 1rem;
    margin-top: 0.4rem;
  }
  button.face {
    cursor: pointer;
  }
  button.face:hover {
    transform: translateY(-0.15rem);
  }
  button.face[aria-pressed='true'] {
    border: 2.5px solid #f4bf65;
    transform: translateY(-0.28rem);
    box-shadow: 0 6px 14px #00000066;
  }
  .mark {
    position: absolute;
    bottom: -0.45rem;
    left: 50%;
    transform: translateX(-50%);
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-size: 0.62rem;
    font-weight: 800;
    padding: 0.08rem 0.35rem;
    border-radius: 999px;
    white-space: nowrap;
  }

  /* ---- Decision & Actions ---- */
  .decision {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.7rem 0.85rem;
    display: grid;
    gap: 0.45rem;
  }
  .status-line {
    margin: 0;
    font-size: var(--t-sm);
    font-weight: 550;
    color: var(--paper);
  }
  .buttons {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    align-items: center;
  }
  button:not(.face):not(.preset):not(.chip):not(.reply-chip),
  select,
  input {
    font: inherit;
    min-height: 2.5rem;
    border-radius: var(--r-sm);
    padding: 0.35rem 0.75rem;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  button:not(.face):not(.preset):not(.chip):not(.reply-chip):hover:enabled {
    border-color: var(--sodium);
  }
  button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: var(--sodium);
    font-weight: 700;
  }
  button.fold {
    margin-inline-start: auto;
    color: var(--bad);
  }
  button.fold:hover:enabled {
    border-color: var(--bad);
  }
  .disabled-reason,
  .cash-note {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .utility button {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .utility button:hover {
    color: var(--paper);
  }

  /* ---- Setup ---- */
  .setup-body {
    display: grid;
    gap: 0.7rem;
  }
  .roster {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.35rem;
  }
  .roster li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    padding: 0.4rem 0.55rem;
    background: #0f2c2588;
    border: 1px solid #4e7d6c66;
    border-radius: var(--r-sm);
  }
  .roster-who {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  .invite-block h3 {
    margin: 0 0 0.2rem;
    font-size: var(--t-sm);
  }
  .hint,
  .funding-note {
    margin: 0 0 0.45rem;
    font-size: var(--t-xs);
    color: #cfe0d9;
  }
  .handoff {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding: 0.75rem;
    background: #0f2c25cc;
    border: 1px solid #f4bf6566;
    border-radius: var(--r-md);
  }

  /* ---- Right Sidebar: Unified Table Talk & Logs ---- */
  .chat-panel,
  .log-card {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.6rem 0.75rem;
  }
  .chat-panel summary,
  .log-card summary {
    cursor: pointer;
    font-size: var(--t-sm);
    font-weight: 650;
    color: var(--paper);
    user-select: none;
  }
  .chat-body {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    margin-top: 0.55rem;
  }
  .to-select {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .to-select select {
    flex: 1;
    min-height: 2.1rem;
    padding: 0.2rem 0.5rem;
  }
  .chat-stream {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-height: 16rem;
    overflow-y: auto;
    padding-right: 0.15rem;
  }
  .chat-empty {
    margin: 0.25rem 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .remark-bubble {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-inline-start: 3px solid var(--sodium);
    border-radius: var(--r-sm);
    padding: 0.5rem 0.6rem;
    font-size: var(--t-sm);
  }
  .remark-body {
    flex: 1;
    min-width: 0;
  }
  .remark-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    margin-bottom: 0.15rem;
  }
  .remark-head b {
    font-size: var(--t-xs);
    color: var(--sodium);
  }
  .remark-body p {
    margin: 0;
    line-height: 1.35;
  }
  .reply-chip {
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
    font: inherit;
    font-size: 0.72rem;
    padding: 0.1rem 0.45rem;
    cursor: pointer;
  }
  .reply-chip:hover {
    border-color: var(--sodium);
    color: var(--paper);
  }
  .exchange {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: var(--t-sm);
    overflow-wrap: anywhere;
  }
  .msg {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
  }
  .msg p {
    margin: 0;
    padding: 0.42rem 0.6rem;
    border-radius: var(--r-sm);
    line-height: 1.38;
    flex: 1;
    min-width: 0;
  }
  .msg.me p {
    background: var(--sodium-dim);
    border: 1px solid #f4bf6544;
  }
  .msg.them p {
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .msg b {
    display: block;
    font-size: 0.72rem;
    color: var(--muted);
    margin-bottom: 0.1rem;
  }
  .msg .seat-avatar {
    width: 1.65rem;
    height: 1.65rem;
    margin-top: 0.1rem;
  }
  .suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .chip {
    min-height: 1.9rem;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .chip:hover:enabled {
    border-color: var(--sodium);
  }
  .chip.intro {
    border-color: var(--sodium);
    color: var(--sodium);
    font-weight: 600;
  }
  .compose {
    display: flex;
    gap: 0.35rem;
  }
  .compose input {
    flex: 1;
    min-width: 0;
    font-size: max(0.95em, 16px);
  }
  .send-btn {
    background: var(--sodium) !important;
    color: var(--ink-on-accent) !important;
    border-color: var(--sodium) !important;
    font-weight: 700;
  }
  .send-btn:disabled {
    background: var(--raised) !important;
    color: var(--muted) !important;
    border-color: var(--line) !important;
  }
  .chat-error {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--bad);
  }
  .log-copy {
    margin: 0.45rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.4;
  }
  .history-list {
    margin: 0.45rem 0 0;
    padding-left: 1.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
    display: grid;
    gap: 0.2rem;
    max-height: 10rem;
    overflow-y: auto;
  }
  .censored-card {
    background: repeating-linear-gradient(45deg, #27537a 0 4px, #1e4263 4px 8px) !important;
    border-color: #e9dfc8 !important;
    color: #f8fafc !important;
  }
  .censored-card.style-blur {
    background: linear-gradient(135deg, #475569 0%, #94a3b8 50%, #334155 100%) !important;
    filter: blur(0.4px) saturate(0.7);
  }
  .censored-card.style-frosted {
    background: rgba(148, 163, 184, 0.35) !important;
    backdrop-filter: blur(8px);
    border-color: rgba(241, 245, 249, 0.55) !important;
  }
  .censored-card.style-custom {
    background: repeating-linear-gradient(-45deg, #4c1d95 0 5px, #6d28d9 5px 10px) !important;
    border-color: #ddd6fe !important;
  }
  .censor-label {
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #f8fafc;
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
  }
  .poker-layout :is(button, select, input):focus-visible {
    outline: 2px solid var(--sodium);
    outline-offset: 2px;
  }
  @media (max-width: 640px) {
    .felt {
      padding: 0.58rem;
      gap: 0.52rem;
    }
    .cards {
      gap: 0.3rem;
    }
    .face.big {
      width: clamp(2.85rem, 11vw, 3.6rem);
      height: 4.35rem;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .poker-layout * {
      transition: none;
      animation: none;
    }
  }
</style>
