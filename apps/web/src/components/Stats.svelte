<script lang="ts">
  import { fmtDuration } from '@lifesim/engine';
  import { chronicHealthReport, clinicalVisibility, feltSymptomsOf, vitalsReport } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { visibleNeeds } from '../lib/needs';

  let { compact = false, showStates = compact, showVitals = compact }: { compact?: boolean; showStates?: boolean; showVitals?: boolean } = $props();

  const needs = $derived.by(() => {
    session.version;
    return visibleNeeds(session.game!, session.needSamples);
  });

  const states = $derived.by(() => {
    session.version;
    const g = session.game!;
    return Object.entries(g.player.conditions)
      .filter(([, until]) => until > g.world.time)
      .map(([id, until]) => {
        const def = g.content.conditions.get(id);
        return {
          id,
          label: def?.label ?? id,
          tone: def?.tone ?? 'neutral',
          left: until - g.world.time,
          description: def?.description ?? '',
        };
      })
      .sort((a, b) => (a.tone === 'bad' ? -1 : b.tone === 'bad' ? 1 : a.label.localeCompare(b.label)));
  });

  const vitalsSummary = $derived.by(() => {
    session.version;
    const g = session.game!;
    const v = vitalsReport(g, g.player.id);
    const vis = clinicalVisibility(g, g.player.id);
    const syms = feltSymptomsOf(g, g.player.id).filter((s) => s.severity !== 'positive');
    const chronic = chronicHealthReport(g, g.player.id).filter((c) => c.active);
    const flaring = chronic.find((c) => c.status === 'flaring');
    if (v.diabetes.mode !== 'none' && vis.glucoseLive) {
      return `${v.diabetes.formatted} ${v.diabetes.trend.arrow}${v.cycle.doseDue ? ' · HRT due' : flaring ? ` · ${flaring.def.label}` : syms.length ? ` · ${syms.length} symptom${syms.length === 1 ? '' : 's'}` : ' · Steady'}`;
    }
    if (flaring) return `${flaring.def.label} flare${syms.length > 1 ? ` · ${syms.length} symptoms` : ''}`;
    if (v.cycle.doseDue) return `HRT dose due${syms.length ? ` · ${syms.length} symptom${syms.length === 1 ? '' : 's'}` : ''}`;
    if (syms.length > 0) return `${syms.length} active symptom${syms.length === 1 ? '' : 's'}`;
    if (chronic.length > 0) return `${chronic.length} managed condition${chronic.length === 1 ? '' : 's'}`;
    return 'Feeling well';
  });

  const tone = (priority: number) => (priority < 0.15 ? 'crit' : priority < 0.35 ? 'low' : 'ok');
</script>

<ul class="stats-list" class:compact aria-label="Visible needs">
  {#each needs as n (n.id)}
    <li class={tone(n.priority)}>
      <button type="button" class="need-label" onclick={(e) => ui.open('need', e.currentTarget, { id: n.id })}>
        {n.label}
      </button>
      <span class="state">
        {n.word}{#if (!compact || session.detailView === 'detailed') && n.trend}, {n.trend}{/if}{#if session.showNumbers || session.detailView === 'detailed'}
          <span class="num"> ({n.value})</span>{/if}
      </span>
      <meter aria-label={n.label} min={n.min} max={n.max} low={n.min + (n.max - n.min) * 0.35} optimum={n.max} value={n.value}></meter>
      {#if (!compact || session.detailView === 'detailed') && n.description}
        <small>{n.description}</small>
      {:else if compact && n.trend}
        <small class="trend-note">{n.trend}</small>
      {/if}
    </li>
  {/each}
</ul>
{#if showVitals}
  <button type="button" class="vitals-link" aria-expanded={ui.pop?.kind === 'health'} onclick={(e) => ui.open('health', e.currentTarget)}>
    <span>Health</span>
    <span class="vitals-nums">{vitalsSummary}</span>
  </button>
{/if}
{#if showStates && states.length}
  <ul class="state-chips" aria-label="Active character states">
    {#each states as st (st.id)}
      <li>
        <button type="button" class="state-pill {st.tone}" title={st.description} onclick={(e) => ui.open('state', e.currentTarget, { id: st.id })}>
          <span class="pill-name">{st.label}</span>
          <span class="pill-time">{fmtDuration(st.left)}</span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .stats-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.7rem;
  }
  .stats-list.compact {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem 0.7rem;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: 0.2rem 0.35rem;
    min-width: 0;
  }
  meter,
  small {
    grid-column: 1 / -1;
  }
  .need-label {
    background: none;
    border: 0;
    padding: 0.1rem 0;
    text-align: left;
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: rgb(235 230 220 / 0.3);
    text-underline-offset: 0.2em;
    white-space: nowrap;
  }
  .need-label:hover {
    text-decoration-color: var(--sodium);
  }
  .state {
    font-size: var(--t-xs);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
  }
  .low .state {
    color: var(--warn);
  }
  .crit .state,
  .crit .need-label {
    color: var(--bad);
  }
  meter {
    width: 100%;
    height: 7px;
    border: 0;
    border-radius: 999px;
    background: var(--sunken);
    overflow: hidden;
  }
  .compact meter {
    height: 6px;
  }
  meter::-webkit-meter-bar {
    background: var(--sunken);
    border: 0;
    border-radius: 999px;
  }
  meter::-webkit-meter-optimum-value {
    background: var(--good);
    border-radius: 999px;
  }
  .low meter::-webkit-meter-optimum-value,
  meter::-webkit-meter-suboptimum-value {
    background: var(--warn);
    border-radius: 999px;
  }
  .crit meter::-webkit-meter-optimum-value,
  .crit meter::-webkit-meter-suboptimum-value,
  meter::-webkit-meter-even-less-good-value {
    background: var(--bad);
    border-radius: 999px;
  }
  small {
    color: var(--muted);
    font-size: var(--t-xs);
    line-height: 1.3;
  }
  .trend-note {
    font-size: 0.72rem;
  }
  .state-chips {
    list-style: none;
    padding: 0;
    margin: 0.55rem 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .state-chips li {
    display: block;
  }
  .state-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.18rem 0.52rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font-size: 0.72rem;
    line-height: 1.25;
    cursor: pointer;
  }
  .state-pill:hover {
    border-color: var(--sodium);
  }
  .state-pill.good {
    border-color: color-mix(in srgb, var(--good) 55%, var(--line));
  }
  .state-pill.good .pill-name {
    color: var(--good);
    font-weight: 650;
  }
  .state-pill.bad {
    border-color: color-mix(in srgb, var(--bad) 65%, var(--line));
  }
  .state-pill.bad .pill-name {
    color: var(--bad);
    font-weight: 700;
  }
  .pill-time {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .vitals-link {
    margin-top: 0.55rem;
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    padding: 0.36rem 0.55rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .vitals-link:hover {
    border-color: var(--sodium);
  }
  .vitals-nums {
    color: var(--sodium);
    font-weight: 600;
  }
</style>
