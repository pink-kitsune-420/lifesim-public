<script lang="ts">
  import { dayOf, money } from '@lifesim/engine';
  import { BROKERAGE, executeMarketTrade, portfolioSummary } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let selectedId = $state('');
  let side = $state<'buy' | 'sell'>('buy');
  let mode = $state<'amount' | 'shares'>('amount');
  let funding = $state<string>(BROKERAGE);
  let inputVal = $state('100');
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');

  const pf = $derived.by(() => {
    session.version;
    const g = session.game!;
    const summary = portfolioSummary(g);
    const checking = g.stat(g.player.id, 'money');
    return { ...summary, checking };
  });

  const active = $derived(pf.positions.find((p) => p.def.id === selectedId) ?? pf.positions[0]);

  function sparkPath(pts: number[]): string {
    if (pts.length < 2) return 'M 0 14 L 84 14';
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = Math.max(0.01, max - min);
    return pts
      .map((v, i) => {
        const x = (i / (pts.length - 1)) * 84;
        const y = 24 - ((v - min) / span) * 20;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }

  function availCash(): number {
    return funding === 'money' ? pf.checking : pf.brokerageCash;
  }

  function fillQuick(frac: number) {
    if (!active) return;
    if (side === 'buy') {
      const cash = availCash();
      if (mode === 'amount') inputVal = String(Math.floor(cash * frac * 100) / 100);
      else inputVal = String(Math.floor((cash / Math.max(0.01, active.price)) * frac * 100) / 100);
    } else {
      if (mode === 'shares') inputVal = String(Math.floor(active.shares * frac * 1000) / 1000);
      else inputVal = String(Math.floor(active.value * frac * 100) / 100);
    }
  }

  function submitTrade(e: SubmitEvent) {
    e.preventDefault();
    if (!active) return;
    const val = Number(inputVal);
    session.mutate((g) => {
      const res = executeMarketTrade(g, active.def.id, side, {
        ...(mode === 'amount' ? { amount: val } : { shares: val }),
        fundingAccount: funding,
      });
      notice = res.message;
      noticeTone = res.ok ? 'ok' : 'err';
    });
  }

  function sellAll() {
    if (!active) return;
    session.mutate((g) => {
      const res = executeMarketTrade(g, active.def.id, 'sell', { all: true, fundingAccount: funding });
      notice = res.message;
      noticeTone = res.ok ? 'ok' : 'err';
    });
  }
</script>

<div class="market-hub">
  <div class="pf-bar">
    <div>
      <span class="lbl">Portfolio value</span>
      <strong class="big">{money(pf.marketValue)}</strong>
    </div>
    <div>
      <span class="lbl">Unrealized P&amp;L</span>
      <strong class="pnl" class:up={pf.unrealizedPnL > 0} class:down={pf.unrealizedPnL < 0}>
        {pf.unrealizedPnL >= 0 ? '+' : ''}{money(pf.unrealizedPnL)}
        {#if pf.investedCost > 0}
          <small>({pf.unrealizedPct >= 0 ? '+' : ''}{pf.unrealizedPct.toFixed(1)}%)</small>
        {/if}
      </strong>
    </div>
    <div>
      <span class="lbl">Brokerage cash</span>
      <strong>{money(pf.brokerageCash)}</strong>
    </div>
    <div>
      <span class="lbl">Checking</span>
      <strong>{money(pf.checking)}</strong>
    </div>
  </div>

  {#if notice}
    <p class="notice {noticeTone}" role="status">{notice}</p>
  {/if}

  <div class="split">
    <ul class="ticker-list" aria-label="Listed securities">
      {#each pf.positions as pos (pos.def.id)}
        {@const up = pos.changePct >= 0}
        <li>
          <button type="button" class="ticker-card" class:selected={active?.def.id === pos.def.id} onclick={() => (selectedId = pos.def.id)}>
            <div class="t-left">
              <div class="t-title">
                <strong class="sym">{pos.def.ticker}</strong>
                <span class="sector">{pos.def.sector}</span>
              </div>
              <small class="name">{pos.def.name}</small>
              {#if pos.shares > 0}
                <small class="held">
                  {pos.shares} sh · {money(pos.value)}
                  <span class:up={pos.pnl >= 0} class:down={pos.pnl < 0}>
                    ({pos.pnl >= 0 ? '+' : ''}{money(pos.pnl)})
                  </span>
                </small>
              {/if}
            </div>
            <svg class="spark" width="84" height="28" viewBox="0 0 84 28" aria-hidden="true">
              <path d={sparkPath(pos.history)} fill="none" stroke={up ? 'var(--good)' : 'var(--bad)'} stroke-width="2" />
            </svg>
            <div class="t-right">
              <strong class="price">{money(pos.price)}</strong>
              <span class="chg" class:up class:down={!up}>
                {up ? '+' : ''}{pos.changePct.toFixed(1)}%
              </span>
            </div>
          </button>
        </li>
      {/each}
    </ul>

    {#if active}
      <form class="ticket" onsubmit={submitTrade}>
        <div class="ticket-head">
          <div>
            <h3>{active.def.ticker} · {active.def.name}</h3>
            <small>{active.def.description}</small>
          </div>
          <strong class="price">{money(active.price)}</strong>
        </div>

        <div class="meta-pills">
          <span>Sector: {active.def.sector}</span>
          {#if active.def.dividendYield}
            <span>Dividend: {(active.def.dividendYield * 100).toFixed(1)}%/yr</span>
          {/if}
          {#if active.shares > 0}
            <span>Held: {active.shares} sh (avg {money(active.avgCost)})</span>
          {/if}
        </div>

        <div class="seg" role="group" aria-label="Order side">
          <button type="button" class:on={side === 'buy'} onclick={() => (side = 'buy')}>Buy</button>
          <button type="button" class:on={side === 'sell'} onclick={() => (side = 'sell')}>Sell</button>
        </div>

        <div class="row-2">
          <label>
            <span>Order by</span>
            <select bind:value={mode}>
              <option value="amount">Currency amount</option>
              <option value="shares">Share count</option>
            </select>
          </label>
          <label>
            <span>Account</span>
            <select bind:value={funding}>
              <option value={BROKERAGE}>Brokerage ({money(pf.brokerageCash)})</option>
              <option value="money">Checking ({money(pf.checking)})</option>
            </select>
          </label>
        </div>

        <div class="amt-row">
          <label class="grow">
            <span>{mode === 'amount' ? 'Amount' : 'Shares'}</span>
            <input type="number" min="0.01" step="0.01" bind:value={inputVal} required />
          </label>
          <div class="quick">
            <button type="button" class="ghost" onclick={() => fillQuick(0.25)}>25%</button>
            <button type="button" class="ghost" onclick={() => fillQuick(0.5)}>50%</button>
            <button type="button" class="ghost" onclick={() => fillQuick(1)}>Max</button>
          </div>
        </div>

        <div class="act-row">
          <button type="submit" class="primary">{side === 'buy' ? `Buy ${active.def.ticker}` : `Sell ${active.def.ticker}`}</button>
          {#if side === 'sell' && active.shares > 0}
            <button type="button" class="ghost" onclick={sellAll}>Sell all ({active.shares})</button>
          {/if}
        </div>
      </form>
    {/if}
  </div>

  {#if pf.headlines.length}
    <section class="wire" aria-label="Market wire headlines">
      <h3>Market Wire</h3>
      <ul>
        {#each pf.headlines.slice(0, 6) as h, i (`${h.t}-${h.ticker}-${i}`)}
          <li>
            <span class="wire-tag">{h.ticker}</span>
            <span class="wire-text">{h.headline}</span>
            <span class="wire-day">Day {dayOf(h.t) + 1}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .market-hub {
    display: grid;
    gap: 0.85rem;
  }
  .pf-bar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 0.55rem;
    padding: 0.7rem 0.9rem;
    border-radius: var(--r-md);
    background: var(--raised);
    border: 1px solid var(--line);
    font-variant-numeric: tabular-nums;
  }
  .lbl {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .big {
    font-size: var(--t-lg);
  }
  .up {
    color: var(--good);
  }
  .down {
    color: var(--bad);
  }
  .notice {
    margin: 0;
    padding: 0.45rem 0.7rem;
    border-radius: var(--r-sm);
    font-size: var(--t-xs);
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .notice.ok {
    border-color: var(--good);
    color: var(--good);
  }
  .notice.err {
    border-color: var(--bad);
    color: var(--bad);
  }
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
    min-width: 0;
  }
  @media (max-width: 900px) {
    .split {
      grid-template-columns: 1fr;
    }
  }
  .ticker-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
  }
  .ticker-card {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.65rem;
    text-align: left;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    cursor: pointer;
  }
  .ticker-card:hover,
  .ticker-card.selected {
    border-color: var(--sodium);
  }
  .ticker-card.selected {
    background: var(--sunken);
  }
  .t-left {
    min-width: 0;
    display: grid;
    gap: 0.12rem;
  }
  .t-title {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .sym {
    font-size: var(--t-sm);
    letter-spacing: 0.04em;
  }
  .sector {
    font-size: 0.68rem;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
    background: var(--asphalt);
    color: var(--muted);
    border: 1px solid var(--line);
  }
  .name,
  .held {
    font-size: 0.74rem;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .spark {
    flex: none;
  }
  .t-right {
    text-align: right;
    display: grid;
    gap: 0.1rem;
    font-variant-numeric: tabular-nums;
  }
  .price {
    font-size: var(--t-sm);
  }
  .chg {
    font-size: 0.74rem;
    font-weight: 700;
  }
  .ticket {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.8rem 0.9rem;
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }
  .ticket-head {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    align-items: flex-start;
    min-width: 0;
  }
  .ticket-head > div {
    min-width: 0;
  }
  .ticket-head h3 {
    margin: 0;
    font-size: var(--t-md);
  }
  .ticket-head small {
    color: var(--muted);
    font-size: 0.76rem;
    line-height: 1.35;
  }
  .meta-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .meta-pills span {
    font-size: 0.72rem;
    padding: 0.12rem 0.48rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .seg {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.35rem;
  }
  .seg button {
    min-height: 2.2rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
  }
  .row-2 {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.5rem;
    min-width: 0;
  }
  .amt-row,
  .act-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.45rem;
    min-width: 0;
  }
  .grow {
    flex: 1 1 7rem;
    min-width: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
    min-width: 0;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    min-height: 2.25rem;
    padding: 0.2rem 0.5rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .quick {
    display: flex;
    gap: 0.25rem;
  }
  .ghost,
  .primary {
    min-height: 2.3rem;
    padding: 0.3rem 0.75rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .ghost {
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .primary {
    background: var(--sodium);
    color: #1c2029;
    border: 1px solid var(--sodium);
  }
  .wire {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.7rem 0.9rem;
  }
  .wire h3 {
    margin: 0 0 0.45rem;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .wire ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .wire li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 0.5rem;
    align-items: baseline;
    font-size: var(--t-xs);
  }
  .wire-tag {
    font-weight: 750;
    color: var(--sodium);
  }
  .wire-day {
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .pf-bar,
    .row-2 {
      grid-template-columns: 1fr;
    }
    .ticker-card,
    .wire li {
      grid-template-columns: 1fr;
      gap: 0.25rem;
    }
  }
  @media (max-height: 460px) {
    .pf-bar,
    .split {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button,
    input,
    select {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
