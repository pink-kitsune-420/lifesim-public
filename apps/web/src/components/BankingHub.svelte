<script lang="ts">
  import { dayOf, money, type AccountDef } from '@lifesim/engine';
  import {
    BROKERAGE,
    CASH,
    CD,
    SAVINGS,
    breakTermDeposit,
    openTermDeposit,
    pocketDeviceReport,
    termDepositOf,
    transferFunds,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  let { readonly = false }: { readonly?: boolean } = $props();

  let fromAcc = $state('money');
  let toAcc = $state(SAVINGS);
  let transferAmt = $state('100');
  let cdAmt = $state('200');
  let cdDays = $state<7 | 30>(7);
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const defs = ((g.content.customRegistry<AccountDef>('accounts')?.all() ?? []) as AccountDef[]).filter((a) => g.content.stats.has(a.id));
    const accounts = defs.map((def) => {
      const balance = g.stat(me.id, def.id);
      const weeklyEst = def.kind === 'savings' && def.apy ? Math.round(balance * (def.apy / 52) * 100) / 100 : 0;
      return { def, balance, weeklyEst };
    });
    const transferable = accounts.filter((a) => a.def.kind !== 'term');
    const cd = termDepositOf(g);
    const cdDaysLeft = cd ? Math.max(0, Math.ceil((cd.maturesAt - g.world.time) / 1440)) : 0;
    const place = g.world.places[me.location];
    const atAtm = !!place?.tags.some((t) => t === 'bank' || t === 'atm');
    const checkingBal = g.stat(me.id, 'money');
    const fromBal = g.content.stats.has(fromAcc) ? g.stat(me.id, fromAcc) : 0;
    const totalLiquid = accounts.reduce((s, a) => s + a.balance, 0);
    const device = pocketDeviceReport(g, me.id);
    const hasMarkets = (g.content.customRegistry('securities')?.all().length ?? 0) > 0;
    return {
      accounts,
      transferable,
      cd,
      cdDaysLeft,
      atAtm,
      sandbox: !!me.flags.sandbox,
      checkingBal,
      fromBal,
      totalLiquid,
      device,
      hasMarkets,
      day: dayOf(g.world.time),
    };
  });

  const canManageHere = $derived(!readonly || v.atAtm || v.sandbox || v.device.hasCapability('banking'));

  function fillFraction(frac: number) {
    const val = Math.floor(v.fromBal * frac * 100) / 100;
    transferAmt = val > 0 ? String(val) : '0';
  }

  function submitTransfer(e: SubmitEvent) {
    e.preventDefault();
    const num = Number(transferAmt);
    session.mutate((g) => {
      const res = transferFunds(g, fromAcc, toAcc, num);
      notice = res.message;
      noticeTone = res.ok ? 'ok' : 'err';
    });
  }

  function submitOpenCD(e: SubmitEvent) {
    e.preventDefault();
    const num = Number(cdAmt);
    session.mutate((g) => {
      const res = openTermDeposit(g, num, cdDays);
      notice = res.message;
      noticeTone = res.ok ? 'ok' : 'err';
    });
  }

  function doBreakCD() {
    session.mutate((g) => {
      const res = breakTermDeposit(g);
      notice = res.message;
      noticeTone = res.ok ? 'ok' : 'err';
    });
  }
</script>

<div class="bank-hub">
  <div class="summary-bar">
    <div>
      <span class="lbl">Total cash &amp; deposits</span>
      <strong class="big">{money(v.totalLiquid)}</strong>
    </div>
    <span class="pill">
      {#if v.atAtm || v.sandbox}
        ATM / Branch ready
      {:else if canManageHere}
        Online transfers active
      {:else}
        Financial snapshot
      {/if}
    </span>
  </div>

  {#if notice}
    <p class="notice {noticeTone}" role="status">{notice}</p>
  {/if}

  {#if v.accounts.length === 0}
    <p class="empty-accounts">No bank accounts are available in this world setting yet.</p>
  {:else}
    <ul class="acct-grid" aria-label="Bank accounts">
      {#each v.accounts as a (a.def.id)}
        <li class="acct-card">
          <div class="acct-top">
            <strong>{a.def.label}</strong>
            {#if a.def.apy}
              <span class="apy">{(a.def.apy * 100).toFixed(1)}% APY</span>
            {/if}
          </div>
          <p class="bal">{money(a.balance)}</p>
          <small>{a.def.description}</small>
          {#if a.weeklyEst > 0}
            <small class="earn">Est. +{money(a.weeklyEst)} interest this Sunday</small>
          {:else if a.def.id === CD && v.cd}
            <small class="earn">
              Matures in {v.cdDaysLeft}d · +{money(v.cd.projectedInterest)} projected interest
            </small>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if canManageHere}
    {#if v.transferable.length >= 2}
      <form class="panel" onsubmit={submitTransfer}>
        <h3>Transfer custom amount</h3>
        <div class="row-2">
          <label>
            <span>From</span>
            <select bind:value={fromAcc}>
              {#each v.transferable as a (a.def.id)}
                <option value={a.def.id}>{a.def.label} ({money(a.balance)})</option>
              {/each}
            </select>
          </label>
          <label>
            <span>To</span>
            <select bind:value={toAcc}>
              {#each v.transferable as a (a.def.id)}
                <option value={a.def.id}>{a.def.label} ({money(a.balance)})</option>
              {/each}
            </select>
          </label>
        </div>
        <div class="amt-row">
          <label class="grow">
            <span>Amount</span>
            <input type="number" min="0.01" step="0.01" bind:value={transferAmt} required />
          </label>
          <div class="quick">
            <button type="button" class="ghost" onclick={() => fillFraction(0.25)}>25%</button>
            <button type="button" class="ghost" onclick={() => fillFraction(0.5)}>50%</button>
            <button type="button" class="ghost" onclick={() => fillFraction(1)}>Max</button>
          </div>
          <button type="submit" class="primary">Transfer</button>
        </div>
        {#if (fromAcc === CASH || toAcc === CASH) && !v.atAtm && !v.sandbox}
          <small class="hint">Visit any bank or ATM to move physical cash in or out.</small>
        {/if}
      </form>
    {/if}

    <section class="panel" aria-label="Term Deposit">
      <h3>Term Deposit (CD · 9.0% APY)</h3>
      {#if v.cd}
        <p class="cd-info">
          Locked <strong>{money(v.cd.principal)}</strong> for {v.cd.days} days · matures in <strong>{v.cdDaysLeft}d</strong> with
          <strong>+{money(v.cd.projectedInterest)}</strong> interest.
        </p>
        <button type="button" class="ghost warn-btn" onclick={doBreakCD}>Break early (2% penalty)</button>
      {:else}
        <form class="amt-row" onsubmit={submitOpenCD}>
          <label class="grow">
            <span>Deposit from Checking</span>
            <input type="number" min="25" step="1" bind:value={cdAmt} required />
          </label>
          <label>
            <span>Term</span>
            <select bind:value={cdDays}>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
            </select>
          </label>
          <button type="submit" class="primary" disabled={v.checkingBal < 25}>Open CD</button>
        </form>
        <small class="hint">Locks funds from Checking and automatically pays principal + interest back at maturity.</small>
      {/if}
    </section>
  {:else}
    <section class="panel manage-card" aria-label="Manage finances">
      <h3>Manage Transfers &amp; Markets</h3>
      {#if v.device.hasCapability('banking')}
        {@const devName = v.device.activeDevice?.shortLabel ?? 'Phone'}
        <p class="cd-info">
          Make transfers, open term deposits, or trade stocks from your <strong>{v.device.activeDevice?.label ?? devName}</strong> — or visit a Bank or
          ATM in person.
        </p>
        <div class="manage-actions">
          <button type="button" class="primary" onclick={(e) => ui.openDevice('bank', e.currentTarget)}>Open {devName} Bank →</button>
          {#if v.hasMarkets}
            <button type="button" class="ghost" onclick={(e) => ui.openDevice('markets', e.currentTarget)}>Open Markets →</button>
          {/if}
        </div>
      {:else}
        <p class="cd-info">Visit a Bank or ATM in person — or carry a Smartphone or Pocket Ledger — to make transfers and manage term deposits.</p>
      {/if}
    </section>
  {/if}
</div>

<style>
  .bank-hub {
    display: grid;
    gap: 0.9rem;
  }
  .summary-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.7rem 0.9rem;
    border-radius: var(--r-md);
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .lbl {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .big {
    font-size: var(--t-xl);
    font-variant-numeric: tabular-nums;
  }
  .pill {
    font-size: var(--t-xs);
    padding: 0.18rem 0.55rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--muted);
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
  .acct-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
    gap: 0.55rem;
  }
  .empty-accounts {
    margin: 0;
    padding: 0.75rem 0.9rem;
    border-radius: var(--r-sm);
    border: 1px dashed var(--line);
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .acct-card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.65rem 0.75rem;
    display: grid;
    gap: 0.25rem;
  }
  .acct-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    font-size: var(--t-sm);
  }
  .apy {
    font-size: 0.7rem;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: var(--sunken);
    color: var(--good);
    border: 1px solid var(--line);
  }
  .bal {
    margin: 0;
    font-size: var(--t-lg);
    font-weight: 750;
    font-variant-numeric: tabular-nums;
  }
  .acct-card small {
    color: var(--muted);
    font-size: 0.74rem;
    line-height: 1.3;
  }
  .earn {
    color: var(--good) !important;
  }
  .panel {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.75rem 0.9rem;
    display: grid;
    gap: 0.6rem;
  }
  .panel h3 {
    margin: 0;
    font-size: var(--t-sm);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .row-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.55rem;
  }
  .amt-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.5rem;
  }
  .grow {
    flex: 1 1 8rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  input,
  select {
    min-height: 2.3rem;
    padding: 0.25rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .quick {
    display: flex;
    gap: 0.3rem;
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
  .ghost:hover {
    border-color: var(--sodium);
  }
  .primary {
    background: var(--sodium);
    color: #1c2029;
    border: 1px solid var(--sodium);
  }
  .primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .warn-btn {
    justify-self: start;
    color: var(--warn);
  }
  .cd-info {
    margin: 0;
    font-size: var(--t-sm);
  }
  .hint {
    color: var(--muted);
    font-size: 0.74rem;
  }
  .manage-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  @media (max-width: 640px) {
    .acct-grid,
    .row-2 {
      grid-template-columns: 1fr;
    }
    .manage-actions button {
      flex: 1 1 auto;
    }
  }
  @media (max-height: 460px) {
    .acct-grid,
    .row-2 {
      gap: 0.4rem;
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
