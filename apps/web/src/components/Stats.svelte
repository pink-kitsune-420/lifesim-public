<script lang="ts">
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { visibleNeeds } from '../lib/needs';

  let { compact = false }: { compact?: boolean } = $props();

  const needs = $derived.by(() => {
    session.version;
    return visibleNeeds(session.game!, session.needSamples);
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
        {n.word}{#if !compact && n.trend}, {n.trend}{/if}{#if session.showNumbers}
          <span class="num"> ({n.value})</span>{/if}
      </span>
      <meter aria-label={n.label} min={n.min} max={n.max} low={n.min + (n.max - n.min) * 0.35} optimum={n.max} value={n.value}></meter>
      {#if !compact && n.description}
        <small>{n.description}</small>
      {:else if compact && n.trend}
        <small class="trend-note">{n.trend}</small>
      {/if}
    </li>
  {/each}
</ul>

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
</style>
