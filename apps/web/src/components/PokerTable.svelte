<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { PanelBlock } from '@lifesim/engine';
  import PokerWager from './PokerWager.svelte';
  import { session } from '../lib/session.svelte';
  let { table }: { table: Extract<PanelBlock, { type: 'pokerTable' }> } = $props();
  const suits: Record<string, [string, string]> = { s: ['♠', 'spades'], h: ['♥', 'hearts'], d: ['♦', 'diamonds'], c: ['♣', 'clubs'] };
  const ranks: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };
  const cardName = (c: string) => (ranks[c[0]!] ?? c[0]) + ' of ' + suits[c[1]!]![1];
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
  const playActions = $derived(table.actions.filter((a) => !['leave', 'seats', 'pause'].includes(a.command)));
  const pause = $derived(table.actions.find((a) => a.command === 'pause'));
  const leave = $derived(table.actions.find((a) => a.command === 'leave'));
  const seats = $derived(table.actions.find((a) => a.command === 'seats'));
  const opponentKey = $derived(table.opponentKey),
    replyKey = $derived(table.replyKey);
  function later(key: string | undefined, delay: number) {
    const game = session.game;
    if (!key || !game || hidden || session.takenOver) return;
    const timer = setTimeout(() => {
      if (session.game === game && !document.hidden && !session.takenOver) void session.perform(key);
    }, delay);
    return () => clearTimeout(timer);
  }
  $effect(() => later(opponentKey, 850));
  $effect(() => later(replyKey, 750));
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
  async function say(e: SubmitEvent) {
    e.preventDefault();
    if (!recipient?.key || !draft.trim() || sending || covered) return;
    sending = true;
    error = '';
    try {
      const r = await session.perform(recipient.key, draft);
      if (r.ok) draft = '';
      else error = r.reason ?? 'Could not send.';
    } finally {
      sending = false;
    }
  }
</script>

{#snippet face(c: string)}<span class="rank">{c[0] === 'T' ? '10' : c[0]}</span><span class="suit">{suits[c[1]!]![0]}</span>{/snippet}
{#snippet card(c: string)}<span class="face" class:red={'hd'.includes(c[1]!)} role="img" aria-label={cardName(c)}>{@render face(c)}</span>{/snippet}

<section class="felt" aria-label="Poker table">
  <header>
    <strong>{table.stage}</strong><span aria-label={'Game time ' + table.clock}>{table.clock}</span><span>
      {#if table.setup}{table.seats.length} / 4 seats{:else}{table.finished ? 'Pot awarded' : 'Pot'} <b>{table.pot}</b>{/if}
    </span>
  </header>
  {#if table.setup}
    <ul class="roster">
      {#each table.seats as s}<li>
          <strong>{s.name}</strong>{#if s.removeKey}<button
              aria-label={'Remove ' + s.name}
              onclick={() => s.removeKey && session.perform(s.removeKey)}
            >
              Remove
            </button>{/if}
        </li>{/each}
    </ul>
    {#if table.invites.length}<div>
        <h3>Add a player</h3>
        <p>Local players pass this device between turns. Each player reveals their own hand.</p>
        <div class="buttons">
          {#each table.invites as a}<button onclick={() => session.perform(a.key)}>{a.label}</button>{/each}
        </div>
      </div>{/if}
    <p>{table.funding} · 1 min per round</p>
  {:else}
    <details class="pots">
      <summary>
        {table.cash ? 'Cash' : 'For fun'} · {table.finished ? 'Pot by round' : 'This round: ' + (table.rounds.at(-1)?.amount ?? 0) + ' chips'}
      </summary>
      <table aria-label="Pot by round">
        <thead><tr><th>Round</th><th>Added</th><th>Pot</th></tr></thead><tbody>
          {#each table.rounds as round, i}<tr>
              <td>{round.label}</td><td>{round.amount}</td><td>{table.rounds.slice(0, i + 1).reduce((n, r) => n + r.amount, 0)}</td>
            </tr>{/each}
        </tbody>
      </table>
      {#if table.refund}<small>{table.refund}</small>{/if}
      {#if table.cash}<small>10 chips = €1 in-game</small>{/if}
    </details>
    <div class="players" aria-label="Table seats">
      {#each table.seats as s, i}
        <section
          class="seat"
          class:active={s.active}
          class:folded={s.folded}
          aria-label={table.seats.length === 2 && i === 1 ? 'Opponent hand' : s.name + ' seat'}
        >
          <h3>
            {s.name}{#if s.dealer}<span title="Dealer" aria-label="Dealer" class="dealer">D</span>{/if}
          </h3>
          <span class="numbers">
            {s.chips} chips{#if s.committed}
              · {s.committed} in{/if}
          </span>
          {#if s.net}<small>At this table: {s.net > 0 ? '+' : ''}{s.net}</small>{/if}
          {#if s.folded}<span class="tag">Folded</span>{:else if s.active}<span class="tag">To act</span>{/if}
          {#if s.revealed && (table.sharedDevice || i !== table.viewer)}<div class="cards mini">
              {#each s.revealed as c}{@render card(c)}{/each}
            </div>
          {:else if i !== table.viewer && !s.folded}<span class="back" role="img" aria-label={s.count + ' face-down cards'}>▧ × {s.count}</span>{/if}
        </section>
      {/each}
    </div>
    {#if table.sharedBoard}<section aria-label="Community cards">
        <h3>Community cards</h3>
        <div class="cards">
          {#each table.community as c}{@render card(c)}{/each}{#each Array(5 - table.community.length) as _}<span class="space" aria-hidden="true"
            ></span>{/each}
        </div>
      </section>{/if}
    {#if covered}
      <div class="handoff">
        <strong>Pass the device to {acting?.name}.</strong>
        <button class="primary" onclick={() => (revealed = table.privacyToken)}>Reveal my hand</button>
      </div>
    {:else if acting && table.hand.length}
      <section aria-label="Your hand">
        <h3>
          {table.viewer === 0 ? 'Your hand' : acting.name + '’s hand'}{#if table.hand.some((c) => c.key)}
            <small>· {table.hand.filter((c) => c.selected).length} to replace</small>{/if}
        </h3>
        <div class="cards">
          {#each table.hand as h}
            {#if h.key}<button
                class="face"
                class:red={'hd'.includes(h.card[1]!)}
                aria-label={'Replace ' + cardName(h.card)}
                aria-pressed={h.selected}
                onclick={() => h.key && session.perform(h.key)}
              >
                {@render face(h.card)}{#if h.selected}<span class="mark">✓</span>{/if}
              </button>
            {:else}{@render card(h.card)}{/if}
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</section>

{#if !covered}
  <div class="decision">
    <p role="status">{table.status}</p>
    {#if table.wagers.length > 1}
      {#key table.wagers[0]?.key}<PokerWager wagers={table.wagers} raising={table.seats.some((s) => s.committed > 0)} />{/key}
    {/if}
    <div class="buttons" role="group" aria-label="Poker actions">
      {#each playActions as a}<button
          class:primary={['deal', 'call', 'check', 'draw', 'resume'].includes(a.command)}
          class:fold={a.command === 'fold'}
          disabled={!a.enabled}
          title={a.reason}
          onclick={() => session.perform(a.key)}
        >
          {a.label}
        </button>
        {#if !a.enabled && a.reason}<small>{a.reason}</small>{/if}{/each}
    </div>
  </div>
{/if}
{#if table.remark && !covered}<div class="remark">
    <b>{table.remark.name}</b> “{table.remark.line}” {#if table.contacts.some((c) => c.who === table.remark?.who)}<button
        onclick={() => table.remark && reply(table.remark.who)}
      >
        Reply
      </button>{/if}
  </div>{/if}
{#if table.contacts.length && !covered}
  <details class="chat" bind:open={chatOpen}>
    <summary>Table talk</summary>
    <form onsubmit={say}>
      {#if table.contacts.length > 1}<label>
          Talk to <select value={recipient?.who} onchange={(e) => (to = e.currentTarget.value)}>
            {#each table.contacts as c}<option value={c.who}>{c.name}</option>{/each}
          </select>
        </label>
      {:else}<small>Talk to {recipient?.name}</small>{/if}
      {#if table.conversation.length}
        {#each table.conversation.slice(-2) as line (line.id)}
          <div class="exchange">
            <p><b>You</b> {line.said}</p>
            <p><b>{line.name}</b> {line.reply ?? 'Thinking…'}</p>
          </div>
        {/each}
      {/if}
      <div class="compose">
        <input
          bind:this={messageField}
          aria-label="Poker message"
          placeholder="Say something…"
          bind:value={draft}
          maxlength={200}
          autocomplete="off"
        /><button disabled={!recipient?.key || sending || !draft.trim()}> Send </button>
      </div>
      {#if error}<p role="alert">{error}</p>{/if}
    </form>
  </details>
{/if}
{#if table.previous}<details>
    <summary>Previous hand</summary>
    <p>{table.previous}</p>
  </details>{/if}
{#if table.history.length}<details>
    <summary>{table.history.at(-1)}</summary>
    <ol aria-label="Hand history">
      {#each table.history as line}<li>{line}</li>{/each}
    </ol>
  </details>{/if}
{#if table.cash && !table.setup && !table.finished}<small>Cash out early and your local seats will check or fold until payout.</small>{/if}
<div class="buttons utility">
  {#if pause}<button onclick={() => pause && session.perform(pause.key)}>Pause hand</button>{/if}
  {#if seats}<button onclick={() => seats && session.perform(seats.key)}>{seats.label}</button>{/if}{#if leave}<button
      onclick={() => leave && session.perform(leave.key)}
    >
      {leave.label}
    </button>{/if}
  {#if session.dialogSaveFailed}<button onclick={() => session.retryDialogSave()}>Retry save</button>{/if}
</div>

<style>
  .pots {
    margin: 0;
  }
  .pots table {
    width: 100%;
    text-align: start;
    font-variant-numeric: tabular-nums;
  }
  .pots th {
    text-align: start;
  }
  .remark {
    margin: 0.45rem 0;
  }
  .remark {
    border-inline-start: 2px solid var(--line);
    padding-inline-start: 0.65rem;
  }
  .remark button {
    margin-inline-start: 0.25rem;
  }
  .felt {
    background: #173e35;
    color: #f6f4e6;
    border: 1px solid #4e7968;
    border-radius: var(--r-md);
    padding: clamp(0.55rem, 2vw, 1rem);
    display: grid;
    gap: 0.65rem;
  }
  header,
  .roster li,
  .handoff {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }
  header {
    border-bottom: 1px solid #53766b;
    padding-bottom: 0.45rem;
  }
  .players {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
    gap: 0.35rem;
  }
  .seat {
    border: 1px solid #53766b;
    border-radius: 0.35rem;
    padding: 0.35rem 0.45rem;
    min-width: 0;
  }
  .seat.active {
    border-color: #f5c15d;
  }
  .seat.folded {
    color: #ccd6d1;
  }
  .tag,
  .back,
  .numbers {
    display: block;
    font-size: var(--t-xs);
  }
  .tag {
    color: #f4dba3;
  }
  .dealer {
    font-size: 0.68rem;
    padding: 0.05rem 0.23rem;
    border-radius: 50%;
    background: #f6e4bf;
    color: #283c33;
    margin-left: 0.3rem;
  }
  .cards,
  .buttons,
  .compose {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .numbers,
  header {
    font-variant-numeric: tabular-nums;
  }
  h3 {
    margin: 0 0 0.25rem;
    font-size: var(--t-sm);
  }
  h3 small {
    font-weight: 400;
  }
  .face,
  .space {
    box-sizing: border-box;
    width: clamp(2.75rem, 10vw, 3.4rem);
    height: 3.65rem;
    border-radius: 0.3rem;
  }
  .face {
    background: #fff9e9;
    color: #172c2a;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    position: relative;
    line-height: 1;
    border: 2px solid #d4cbb7;
    padding: 0;
  }
  .face.red {
    color: #a22d37;
  }
  .rank {
    font-size: 1.12rem;
    font-weight: 750;
  }
  .suit {
    font-size: 1.4rem;
  }
  .space {
    border: 1px dashed #79948a;
  }
  .mini {
    gap: 0.12rem;
  }
  .mini .face {
    width: 1.45rem;
    height: 2rem;
  }
  .mini .rank,
  .mini .suit {
    font-size: 0.8rem;
  }
  button.face[aria-pressed='true'] {
    border: 3px solid #d3891a;
    transform: translateY(-0.15rem);
  }
  .mark {
    position: absolute;
    right: 0;
    top: 0;
    background: #f8b740;
    color: #172c2a;
    font-size: 0.68rem;
  }
  button:not(.face),
  select,
  input {
    font: inherit;
    min-height: 2.75rem;
    border-radius: 0.4rem;
    padding: 0.35rem 0.6rem;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  button.primary {
    background: #f4bf65;
    color: #282019;
    border-color: #d49840;
    font-weight: 700;
  }
  button.fold {
    margin-inline-start: auto;
  }
  p {
    margin: 0.25rem 0;
  }
  .decision {
    margin: 0.6rem 0;
  }
  .decision p {
    margin-bottom: 0.45rem;
  }
  .utility {
    margin: 0.55rem 0;
  }
  .roster {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .roster li {
    min-height: 2.75rem;
    border-bottom: 1px solid #45685e;
  }
  .handoff {
    padding: 0.55rem;
    background: #233d36;
    border-radius: 0.3rem;
  }
  details {
    margin: 0.55rem 0;
  }
  summary {
    cursor: pointer;
    font-size: var(--t-sm);
  }
  form {
    display: grid;
    gap: 0.4rem;
    margin: 0.45rem 0;
  }
  .compose input {
    flex: 1;
    min-width: 6rem;
    font-size: max(1em, 16px);
  }
  .exchange {
    font-size: var(--t-sm);
    overflow-wrap: anywhere;
  }
  .exchange b {
    margin-right: 0.25rem;
  }
</style>
