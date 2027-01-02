<script lang="ts">
  import type { HoldNow } from '../../lib/world/room-pushing';
  import type { StreetState } from '../../lib/world/street.svelte';

  // Furniture somebody has hold of: what it weighs, and what they can do with it.
  let { street, held }: { street: StreetState; held: HoldNow } = $props();

  const how = $derived(
    held.aiming
      ? 'Point to where it should land, or hold on to throw further. Let go to throw.'
      : held.coming
        ? 'Help is on the way.'
        : held.lift === 'all'
          ? held.helpers
            ? 'You carry it together. Walk.'
            : 'You carry it. Walk.'
          : held.lift === 'end'
            ? 'You have one end up. Walk.'
            : held.helpers
              ? 'You both have hold of it. Walk.'
              : 'Walk to drag it.',
  );
  const turn = (way: 1 | -1) => ({
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      street.turnPiece(way);
    },
    onpointerup: () => street.turnPiece(0),
    onpointercancel: () => street.turnPiece(0),
    onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && street.turnPiece(way),
    onkeyup: () => street.turnPiece(0),
    onblur: () => street.turnPiece(0),
  });
</script>

<div class="prompt hold" data-testid="hold-hud" role="group" aria-label="What you hold">
  <span>
    <strong>{held.label}</strong>
    <small>About {held.kg} kg. {how}</small>
    {#if !held.lift && held.why}<small>{held.why}{held.can === 'end' ? ' You can lift one end.' : ''}</small>{/if}
  </span>
  <div class="does">
    <button type="button" disabled={!held.lift && !held.can} title={held.can || held.lift ? undefined : held.why} onclick={() => street.liftPiece()}>
      <span class="kbd" aria-hidden="true">[F]</span>
      {held.lift ? 'Put it down' : held.can === 'end' ? 'Lift one end' : 'Lift'}
    </button>
    {#if held.lift === 'all'}
      <button
        type="button"
        disabled={!!held.over}
        title={held.over ?? 'Hold, pull to where it should land, and let go'}
        onpointerdown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          street.windUpPiece();
        }}
        onpointerup={() => street.throwPiece()}
        onpointercancel={() => street.calmPiece()}
        onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && street.windUpPiece()}
        onkeyup={(e) => (e.key === 'Enter' || e.key === ' ') && street.throwPiece()}
        onblur={() => street.calmPiece()}
      >
        <span class="kbd" aria-hidden="true">[Z]</span> Throw
      </button>
    {:else}
      <button type="button" disabled={!!held.over} title={held.over ?? 'Over its far edge, away from you'} onclick={() => street.pushOverPiece()}>
        <span class="kbd" aria-hidden="true">[Z]</span> Push over
      </button>
    {/if}
    <button type="button" aria-label="Turn left (hold)" title="Hold to turn" {...turn(1)}><span class="kbd" aria-hidden="true">[Q]</span> ↺</button>
    <button type="button" aria-label="Turn right (hold)" title="Hold to turn" {...turn(-1)}><span class="kbd" aria-hidden="true">[R]</span> ↻</button>
    {#each held.ask as who (who.id)}
      <button type="button" title={who.name} onclick={() => street.askToHelp(who.id)}>Ask {who.tag} to help</button>
    {/each}
    <button type="button" class="primary" onclick={() => street.letGoPiece()}><span class="kbd" aria-hidden="true">[G]</span> Let go</button>
  </div>
</div>

<style>
  .hold {
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.45rem 0.9rem;
    max-width: 100%;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--glass-border-accent);
    border-radius: var(--r-md);
    background: var(--glass-bg-live);
    color: var(--paper);
    font-size: 0.82rem;
    box-shadow: var(--glass-live-shadow);
  }
  small {
    display: block;
    color: var(--muted);
  }
  .does {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.35rem;
  }
  button {
    min-height: 36px;
    padding: 0.28rem 0.68rem;
    border: 1px solid var(--glass-border);
    border-radius: var(--r-pill);
    background: var(--glass-bg-strong);
    color: var(--paper);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    touch-action: none;
    user-select: none;
  }
  button:hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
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
  .kbd {
    font-size: 0.7rem;
    font-weight: 800;
    opacity: 0.75;
  }
  @media (pointer: coarse) {
    .kbd {
      display: none;
    }
    button {
      min-height: 44px;
      min-width: 44px;
    }
  }
  /* On a phone it goes above the day's hints, from edge to edge, so everything fits in a row. */
  @media (max-width: 640px) {
    .hold {
      align-self: flex-end;
      width: max-content;
      max-width: calc(100% + 5.6rem);
      margin-bottom: 3.1rem;
      padding: 0.4rem 0.55rem;
      font-size: 0.76rem;
    }
    .does button {
      min-width: 2.75rem;
    }
  }
</style>
