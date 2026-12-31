<script lang="ts">
  import { dayOf, money, SLOTS, weekdayOf, WEEKDAYS } from '@lifesim/engine';
  import { interactionModeOf, openKitchenPickerLive, weatherOver } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { isWalkableWorldMode, ui } from '../lib/ui.svelte';

  let seenGame: unknown = null;
  let lastSeenDay = -1;
  let activeSummaryDay = $state<number | null>(null);

  $effect(() => {
    session.version;
    const g = session.game;
    if (!g) {
      seenGame = null;
      lastSeenDay = -1;
      activeSummaryDay = null;
      return;
    }
    const today = dayOf(g.world.time);
    if (g !== seenGame) {
      seenGame = g;
      lastSeenDay = today;
      activeSummaryDay = null;
      return;
    }
    if (today > lastSeenDay) {
      activeSummaryDay = today;
      lastSeenDay = today;
    } else if (today < lastSeenDay) {
      lastSeenDay = today;
    }
  });

  const summary = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g || activeSummaryDay === null) return null;
    const me = g.player;
    const prevDay = activeSummaryDay - 1;
    const balance = g.stat(me.id, 'money');
    const ledger = g.world.flags.ledger as { lines?: { t: number; account: string; amount: number }[] } | undefined;
    let earned = 0;
    let spent = 0;
    for (const line of ledger?.lines ?? []) {
      if (line.account !== 'money' || dayOf(line.t) !== prevDay) continue;
      if (line.amount > 0) earned += line.amount;
      else if (line.amount < 0) spent += Math.abs(line.amount);
    }
    const jobState = me.flags.job as { id?: string; owed?: number } | undefined;
    const jobDef = jobState?.id
      ? g.content.customRegistry<{ id: string; title: string; placeId: string; wagePerHour: number }>('jobs')?.get(jobState.id)
      : undefined;
    const rentPanel = g.panels(SLOTS.money, { viewer: me.id }).find((p) => p.id === 'city.rent');
    const rentBlock = rentPanel?.blocks.find((b) => b.type === 'text');
    const rentText = rentBlock && rentBlock.type === 'text' ? rentBlock.text.split(',')[0] : '';
    const weather = weatherOver(g.world) as { label?: string; id?: string } | undefined;
    const weatherLabel = weather?.label ?? weather?.id ?? '';
    const food = Math.round(g.stat(me.id, 'need.food'));
    const place = g.place(me.location);
    const liveWorld = isWalkableWorldMode(ui.worldViewMode) && interactionModeOf(g) === 'live';

    const opts = g.options(me.id);
    const workTravelOpt = jobDef
      ? opts.find(
          (o) =>
            o.enabled &&
            (o.actionId === 'core-life.travel' || o.actionId === 'core-life.arrive') &&
            (o.variant === jobDef.placeId || o.variant?.endsWith(`:${jobDef.placeId}`)),
        )
      : undefined;

    return {
      dayNum: activeSummaryDay + 1,
      weekday: WEEKDAYS[weekdayOf(g.world.time)] ?? 'Monday',
      weatherLabel,
      balance,
      earned: Math.round(earned * 100) / 100,
      spent: Math.round(spent * 100) / 100,
      jobDef,
      owed: Math.round(jobState?.owed ?? 0),
      rentText,
      atHomeKitchen: place.tags.includes('home') && place.tags.includes('kitchen'),
      hungry: food < 65,
      liveWorld,
      workTravelOpt,
    };
  });

  function dismiss() {
    activeSummaryDay = null;
  }

  function runPrimaryCta(el: HTMLElement) {
    if (!summary || !session.game) return;
    if (summary.jobDef && session.game.player.location !== summary.jobDef.placeId) {
      if (summary.workTravelOpt) void session.perform(summary.workTravelOpt.key);
      else ui.open('act', el, { path: ['Go'] });
      dismiss();
      return;
    }
    if (!summary.jobDef) {
      ui.openPause('jobs', el);
      dismiss();
      return;
    }
    if (summary.atHomeKitchen) {
      if (summary.liveWorld) {
        session.mutate((g) => {
          openKitchenPickerLive(g, g.player.id, g.player.location);
        });
      } else {
        ui.open('kitchen', el);
      }
      dismiss();
    }
  }
</script>

{#if summary}
  <section class="morning-banner" data-testid="morning-summary-banner" aria-label="Morning daily summary">
    <div class="mb-main">
      <div class="mb-title">
        <strong>Good morning — Day {summary.dayNum}</strong>
        <span class="mb-sub">{summary.weekday}{summary.weatherLabel ? ` · ${summary.weatherLabel}` : ''}</span>
      </div>
      <div class="mb-pills">
        <span class="mb-pill">Balance <strong>{money(summary.balance)}</strong></span>
        {#if summary.earned > 0 || summary.spent > 0}
          <span class="mb-pill">
            Yesterday
            {#if summary.earned > 0}<strong class="gain">+{money(summary.earned)}</strong>{/if}
            {#if summary.spent > 0}<strong class="loss">-{money(summary.spent)}</strong>{/if}
          </span>
        {/if}
        <span class="mb-pill">
          {#if summary.jobDef}
            Job <strong>{summary.jobDef.title}</strong> (€{summary.jobDef.wagePerHour}/h{summary.owed > 0 ? ` · €${summary.owed} owed` : ''})
          {:else}
            No job yet
          {/if}
        </span>
        {#if summary.rentText}
          <span class="mb-pill">{summary.rentText}</span>
        {/if}
      </div>
    </div>
    <div class="mb-actions">
      {#if summary.jobDef && session.game && session.game.player.location !== summary.jobDef.placeId}
        <button type="button" class="mb-cta" onclick={(e) => runPrimaryCta(e.currentTarget)}>Go to Work</button>
      {:else if !summary.jobDef}
        <button type="button" class="mb-cta" onclick={(e) => runPrimaryCta(e.currentTarget)}>Find Work</button>
      {:else if summary.atHomeKitchen && summary.hungry}
        <button type="button" class="mb-cta" onclick={(e) => runPrimaryCta(e.currentTarget)}>Cook Breakfast</button>
      {/if}
      <button type="button" class="mb-dismiss" data-testid="morning-summary-dismiss" onclick={dismiss}>
        Start Day {summary.dayNum}
      </button>
    </div>
  </section>
{/if}

<style>
  .morning-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.42rem 0.78rem;
    border-bottom: 1px solid color-mix(in srgb, var(--sodium, #f0c46a) 45%, var(--line));
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--sodium, #f0c46a) 14%, var(--raised)),
      color-mix(in srgb, var(--raised) 94%, var(--sunken))
    );
    color: var(--paper);
    font-size: 0.78rem;
  }
  .mb-main {
    display: flex;
    flex-direction: column;
    gap: 0.24rem;
    min-width: 0;
  }
  .mb-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.45rem;
  }
  .mb-title strong {
    color: var(--sodium, #f0c46a);
    font-size: 0.84rem;
  }
  .mb-sub {
    color: var(--muted);
    font-size: 0.72rem;
  }
  .mb-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .mb-pill {
    padding: 0.14rem 0.48rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--sunken) 85%, transparent);
    border: 1px solid var(--line);
    font-size: 0.71rem;
    white-space: nowrap;
  }
  .mb-pill .gain {
    color: #86efac;
  }
  .mb-pill .loss {
    color: #fda4af;
  }
  .mb-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.35rem;
  }
  .mb-cta,
  .mb-dismiss {
    min-height: 30px;
    padding: 0.22rem 0.62rem;
    border-radius: 999px;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .mb-cta {
    border: 1px solid transparent;
    background: var(--sodium, #f0c46a);
    color: #111827;
  }
  .mb-dismiss {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
  }
  @media (max-width: 640px) {
    .morning-banner {
      flex-direction: column;
      align-items: stretch;
      padding: 0.38rem 0.52rem;
      gap: 0.4rem;
    }
    .mb-pills {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .mb-pills::-webkit-scrollbar {
      display: none;
    }
    .mb-actions {
      justify-content: flex-end;
    }
    .mb-cta,
    .mb-dismiss {
      min-height: 34px;
    }
  }
</style>
