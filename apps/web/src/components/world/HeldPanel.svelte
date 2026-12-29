<script lang="ts">
  import type { StreetState } from '../../lib/world/street.svelte';

  // Locked up, or kept somewhere: where, for how long still, and the ways to let the time go by.
  let { street }: { street: StreetState } = $props();
</script>

{#if street.held}
  <div class="held" role="group" aria-label={street.held.title} data-testid="held" bind:clientHeight={street.heldHeight}>
    <p role="status"><strong>{street.held.title}</strong> <span>{street.held.left}</span></p>
    <div>
      {#each street.held.waits as w (w.key)}
        <button type="button" disabled={street.busy} onclick={() => street.decide(w.key)}>{w.label}</button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .held {
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.35rem 0.9rem;
    max-width: min(100%, 52rem);
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  p {
    margin: 0;
  }
  span {
    margin-left: 0.4rem;
    color: var(--muted);
  }
  div > div {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  button {
    min-height: 2rem;
    padding: 0.2rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: color-mix(in srgb, var(--paper) 10%, transparent);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
