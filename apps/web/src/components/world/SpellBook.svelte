<script lang="ts">
  import { session } from '../../lib/session.svelte';
  import type { StreetState } from '../../lib/world/street.svelte';

  // Spells to learn from whoever is here, or to cast on yourself and the people around you. The same in every view.
  let { street, compact = false }: { street: StreetState; compact?: boolean } = $props();
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && street.magic) {
      e.stopPropagation();
      street.magic = null;
    }
  }}
/>

{#if street.magic}
  {@const m = street.magic}
  <div class="spells" class:compact role="group" aria-label={m.title} data-testid="spell-book">
    <div class="head">
      <span><strong>{m.title}</strong> <small>{m.note}</small></span>
      <button type="button" onclick={() => (street.magic = null)}>Done</button>
    </div>
    {#if m.choices.length}
      <ul>
        {#each m.choices as c (c.key)}
          <li>
            <button
              type="button"
              style:--tint={c.tint}
              disabled={!!c.reason || street.busy || !!session.timedActivity}
              onclick={() => street.doSpell(c)}
            >
              {c.label}
              <small>{c.reason ?? c.note}</small>
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p>Nobody here needs anything you know how to do, and neither do you.</p>
    {/if}
  </div>
{/if}

<style>
  .spells {
    pointer-events: auto;
    width: min(100%, 24rem);
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 95%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  .spells:not(.compact) {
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
    display: grid;
    gap: 0.3rem;
    max-height: 13rem;
    margin: 0.45rem 0 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  .compact ul {
    max-height: 6rem;
  }
  p {
    margin: 0.45rem 0 0;
    color: var(--muted);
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
  li button {
    width: 100%;
    border-left: 3px solid var(--tint, var(--line));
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
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>
