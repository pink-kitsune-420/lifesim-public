<script lang="ts">
  import { itemLook } from '../../lib/world/item-parts';
  import { session } from '../../lib/session.svelte';
  import type { StreetState } from '../../lib/world/street.svelte';

  // What to put on the table or counter you're at. Stays open so several things can go down one after another.
  let { street, compact = false }: { street: StreetState; compact?: boolean } = $props();
  const size = (id: string) => {
    const cm = Math.round(itemLook(session.game?.content.items.get(id), id).size * 100);
    return `${cm} cm`;
  };
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && street.putting) {
      e.stopPropagation();
      street.putting = null;
    }
  }}
/>

{#if street.putting}
  <div class="put" class:compact role="group" aria-label="Put something on the {street.putting.surface.label.toLowerCase()}" data-testid="put-picker">
    <div class="head">
      <strong>Put on the {street.putting.surface.label.toLowerCase()}</strong>
      <button type="button" onclick={() => (street.putting = null)}>Done</button>
    </div>
    <ul>
      {#each street.putting.choices as c (c.item)}
        <li>
          <button type="button" disabled={!!c.blocked} onclick={() => street.putOn(c.item)}>
            <span>{c.label}{c.qty > 1 ? ` ×${c.qty}` : ''}</span>
            <small>{c.blocked ?? size(c.item)}</small>
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .put {
    pointer-events: auto;
    width: min(100%, 21rem);
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 95%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }
  ul {
    display: grid;
    gap: 0.25rem;
    max-height: 10.5rem;
    margin: 0.45rem 0 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  li button {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.8rem;
    width: 100%;
    text-align: left;
  }
  /* Out of the way of the table and whoever stands at it. */
  .put:not(.compact) {
    align-self: flex-end;
    margin-bottom: 2.2rem;
  }
  @media (max-width: 640px) {
    .put:not(.compact) {
      width: 100%;
      margin-bottom: 2.6rem;
    }
    .put:not(.compact) ul {
      max-height: 8.5rem;
      display: flex;
      flex-wrap: wrap;
    }
    .put:not(.compact) li button {
      width: auto;
    }
  }
  .compact {
    width: 100%;
    padding: 0.3rem 0.5rem;
    border: 0;
    background: none;
  }
  .compact ul {
    display: flex;
    flex-wrap: wrap;
    max-height: 5.2rem;
  }
  .compact li button {
    width: auto;
  }
  small {
    color: var(--muted);
    white-space: nowrap;
  }
  button {
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: transparent;
    color: inherit;
    font-size: 0.8rem;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>
