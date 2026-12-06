<script lang="ts">
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { visibleNeeds } from '../lib/needs';
  const needs = $derived.by(() => {
    session.version;
    return visibleNeeds(session.game!, session.needSamples);
  });
</script>

<ul class="stats-list" aria-label="Visible needs">
  {#each needs as n (n.id)}
    <li>
      <button onclick={(e) => ui.open('need', e.currentTarget, { id: n.id })}>{n.label}</button>
      <span>
        {n.word}{#if session.showNumbers}
          · {n.value}{/if}
      </span>
      <meter aria-label={n.label} min={n.min} max={n.max} value={n.value}></meter>
      {#if n.description || n.trend}<small>{n.description} {n.trend}</small>{/if}
    </li>
  {/each}
</ul>

<style>
  .stats-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.8rem;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0.15rem 0.5rem;
  }
  button {
    background: none;
    border: 0;
    text-align: left;
    color: var(--paper);
    text-decoration: underline;
    text-underline-offset: 0.2em;
    font-weight: 700;
    padding: 0.2rem 0;
  }
  li > span,
  small {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  meter,
  small {
    grid-column: 1/-1;
    width: 100%;
  }
</style>
