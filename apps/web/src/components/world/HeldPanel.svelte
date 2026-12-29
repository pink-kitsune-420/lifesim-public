<script lang="ts">
  import type { StreetState } from '../../lib/world/street.svelte';

  // Locked up, or kept somewhere: where, for how long still, the ways to let the time go by, and those to be out sooner.
  // While you are being heard, what you can say.
  let { street }: { street: StreetState } = $props();
  let open = $state(false);
</script>

{#if street.held}
  {@const { title, left, waits, ways, says } = street.held}
  <div class="held" role="group" aria-label={title} data-testid="held" bind:clientHeight={street.heldHeight}>
    <p role="status">
      <strong>{title}</strong>
      {#if left}<span>{left}</span>{/if}
    </p>
    <div>
      {#each [...says, ...waits] as w (w.key)}
        <button type="button" disabled={street.busy} onclick={() => street.decide(w.key)}>{w.label}</button>
      {/each}
      {#if ways.length}
        <button type="button" aria-expanded={open} aria-controls="ways-out" onclick={() => (open = !open)}>What you can do</button>
      {/if}
    </div>
    {#if ways.length && open}
      <ul id="ways-out">
        {#each ways as w (w.key)}
          <li>
            <button type="button" disabled={street.busy || !!w.reason} onclick={() => street.decide(w.key)}>{w.label}</button>
            {#if w.reason}<small>{w.reason}</small>{/if}
          </li>
        {/each}
      </ul>
    {/if}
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
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
    gap: 0.35rem 0.75rem;
    width: 100%;
    max-height: 32vh;
    margin: 0;
    padding: 0.35rem 0 0;
    border-top: 1px solid var(--line);
    overflow-y: auto;
    list-style: none;
  }
  li button {
    width: 100%;
    text-align: left;
  }
  small {
    display: block;
    padding: 0.1rem 0.2rem 0;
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
