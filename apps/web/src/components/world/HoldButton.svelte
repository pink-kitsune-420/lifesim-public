<script lang="ts">
  import type { StreetState } from '../../lib/world/street.svelte';

  // Squaring up to someone: it only counts when it is held, so nobody starts a fight with a stray tap.
  let { street, who, label, name, hint = null }: { street: StreetState; who: string; label: string; name: string; hint?: string | null } = $props();
  const k = $derived(street.squaring?.id === who ? street.squaring.k : 0);
  const enter = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
</script>

<button
  type="button"
  class="hold"
  class:on={k > 0}
  style:--k={k}
  title="Hold to square up to {name}. Nobody is hit yet."
  aria-label="{label} to {name} (hold)"
  data-testid="square-up"
  onpointerdown={(e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    street.square(who);
  }}
  onpointerup={() => street.square(null)}
  onpointercancel={() => street.square(null)}
  onkeydown={(e) => {
    if (!enter(e)) return;
    e.preventDefault();
    if (!e.repeat) street.square(who);
  }}
  onkeyup={(e) => enter(e) && street.square(null)}
  onblur={() => street.square(null)}
  oncontextmenu={(e) => e.preventDefault()}
>
  {#if hint}<span class="kbd" aria-hidden="true">[{hint}]</span>{/if}
  {k > 0 ? 'Keep holding' : label}
</button>

<style>
  .hold {
    padding: 0.25rem 0.55rem;
    border: 1px solid transparent;
    border-radius: 7px;
    background: linear-gradient(to right, color-mix(in srgb, #c0392b 70%, transparent) calc(var(--k) * 100%), transparent 0);
    color: var(--muted);
    font: inherit;
    font-size: 0.76rem;
    white-space: nowrap;
    touch-action: none;
    user-select: none;
    cursor: pointer;
  }
  .hold:hover,
  .hold.on {
    border-color: var(--line);
    color: var(--paper);
  }
  .kbd {
    font-size: 0.85em;
    opacity: 0.8;
  }
  @media (pointer: coarse) {
    .hold {
      min-height: 44px;
    }
    .kbd {
      display: none;
    }
  }
</style>
