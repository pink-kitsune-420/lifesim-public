<script lang="ts">
  import { session } from '../../lib/session.svelte';
  import type { StreetState } from '../../lib/world/street.svelte';

  // Doors, travel and vehicles: the same controls in every walkable view.
  let { street }: { street: StreetState } = $props();
  // Trips take game time; the banner at the top shows how long is left.
  const going = $derived(street.busy || !!session.timedActivity);
</script>

{#if street.door}
  <div class="door" data-testid="world-door-prompt">
    <span><strong>{street.door.label}</strong><small>{street.door.detail}</small></span>
    <button type="button" class="primary" disabled={!street.door.enabled || going} onclick={() => street.enter()}>
      <span class="kbd" aria-hidden="true">[E]</span>
      {going ? 'Going…' : 'Enter'}
    </button>
  </div>
{/if}

<div class="street-bar" role="group" aria-label="Getting around">
  {#if !street.outside}
    <button type="button" onclick={() => street.goOutside()}>Go outside</button>
  {:else if street.riding}
    <span class="speed">{street.riding} · {street.speedKmh} km/h</span>
    <button type="button" onclick={() => street.getOff()}>Get off</button>
  {:else}
    {#each street.rides as r (r.spec.mode)}
      <button type="button" disabled={!!r.reason} title={r.reason ?? `Ride your ${r.spec.label.toLowerCase()}`} onclick={() => street.ride(r.spec)}>
        {r.spec.label}
      </button>
    {/each}
  {/if}
</div>

<style>
  .door {
    position: absolute;
    bottom: 3.6rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    max-width: calc(100% - 1rem);
    padding: 0.45rem 0.75rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  .door small {
    display: block;
    color: var(--muted);
  }
  .street-bar {
    position: absolute;
    right: 0.65rem;
    /* Above the Actions / Go / Map / Log toolbar */
    bottom: 3rem;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.28rem;
    max-width: 60%;
  }
  button,
  .speed {
    padding: 0.3rem 0.6rem;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.8);
    color: #f1f5f9;
    font-size: 0.74rem;
    white-space: nowrap;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  @media (pointer: coarse) {
    .kbd {
      display: none;
    }
  }
</style>
