<script lang="ts">
  import type { StreetState } from '../../lib/world/street.svelte';

  // How the animal or the bed of soil beside you is doing, and everything you can do for it. The same in every view.
  let { street, compact = false }: { street: StreetState; compact?: boolean } = $props();
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && street.caring) {
      e.stopPropagation();
      street.caring = null;
    }
  }}
/>

{#if street.caring}
  {@const c = street.caring}
  <div class="care" class:compact role="group" aria-label="Look after {c.name}" data-testid="animal-care">
    <div class="head">
      <span><strong>{c.name}</strong> <small>{c.feeling}</small></span>
      <button type="button" onclick={() => (street.caring = null)}>Done</button>
    </div>
    <ul class="needs">
      {#each [...c.needs, ...(c.bond === undefined ? [] : [{ label: 'Bond', value: c.bond }])] as n (n.label)}
        <li>
          <span>{n.label}</span>
          <meter min="0" max="100" low="30" high="60" optimum="100" value={n.value} aria-label="{n.label}: {Math.round(n.value)} of 100"></meter>
        </li>
      {/each}
    </ul>
    <ul class="do">
      {#if !c.choices.length}<li class="none">{c.none ?? 'Nothing to do right now.'}</li>{/if}
      {#each c.choices as o (o.key)}
        <li>
          <button type="button" disabled={!!o.reason || street.busy} title={o.reason ?? o.label} onclick={() => street.tend(o.key, c.id)}>
            {o.label}
            {#if o.reason}<small>{o.reason}</small>{/if}
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .care {
    pointer-events: auto;
    width: min(100%, 23rem);
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 95%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  /* Beside the animal, not over it. */
  .care:not(.compact) {
    align-self: flex-end;
    margin-bottom: 2.2rem;
  }
  .compact {
    width: 100%;
    padding: 0.3rem 0.5rem;
    border: 0;
    background: none;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }
  ul {
    margin: 0.45rem 0 0;
    padding: 0;
    list-style: none;
  }
  .needs {
    display: flex;
    gap: 0.6rem;
  }
  .needs li {
    flex: 1;
    min-width: 0;
    color: var(--muted);
    font-size: 0.72rem;
  }
  meter {
    display: block;
    width: 100%;
    height: 0.55rem;
  }
  .do {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    max-height: 9.5rem;
    overflow-y: auto;
  }
  .compact .do {
    max-height: 5.2rem;
  }
  button {
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: transparent;
    color: inherit;
    font-size: 0.8rem;
    text-align: left;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  small {
    color: var(--muted);
  }
  button small {
    display: block;
    max-width: 15rem;
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
  @media (max-width: 640px) {
    .care:not(.compact) {
      width: 100%;
      margin-bottom: 2.6rem;
    }
    .care:not(.compact) .do {
      max-height: 6.5rem;
    }
  }
</style>
