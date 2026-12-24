<script lang="ts">
  import type { AnglingState } from '../../lib/world/angling.svelte';

  // A line in the water: wait, strike, and bring it in. Hold to reel; let go while the fish runs.
  let { angling }: { angling: AnglingState } = $props();
  const v = $derived(angling.view);
  const mine = (e: KeyboardEvent) =>
    (e.key === 'e' || e.key === 'E' || e.key === ' ') && !(e.target as HTMLElement | null)?.closest?.('input, textarea, select');
</script>

<svelte:window
  onkeydowncapture={(e) => {
    if (!v || !mine(e) || v.phase === 'shown') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat && v.phase !== 'wait') angling.press();
  }}
  onkeyupcapture={(e) => v && mine(e) && angling.release()}
  onblur={() => angling.release()}
/>

{#if v}
  <div class="fishing" class:alert={v.phase === 'bite'} role="group" aria-label="Fishing" data-testid="fishing-hud">
    {#if v.phase === 'wait'}
      <span>Your line is in the water.</span>
      <button type="button" onclick={() => angling.stop()}>Pull it in</button>
    {:else if v.phase === 'shown'}
      <strong role="status">{v.caught}</strong>
    {:else}
      {#if v.phase === 'bite'}
        <i class="moment" style:--left="{v.left * 100}%"></i>
      {:else}
        <div class="bars">
          <span>Line out</span>
          <i
            role="meter"
            aria-label="Line out"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={Math.round(v.out * 100)}
            style:--left="{v.out * 100}%"
          ></i>
          <span>Strain</span>
          <i
            class="strain"
            class:high={v.strain > 0.7}
            role="meter"
            aria-label="Strain on the line"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={Math.round(v.strain * 100)}
            style:--left="{v.strain * 100}%"
          ></i>
        </div>
        <span class="says" role="status">{v.running ? 'It is running: let it' : 'It is tiring: reel'}</span>
      {/if}
      <button
        type="button"
        class="primary"
        onpointerdown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          angling.press();
        }}
        onpointerup={() => angling.release()}
        onpointercancel={() => angling.release()}
        oncontextmenu={(e) => e.preventDefault()}
      >
        <span aria-hidden="true">[E]</span>
        {v.phase === 'bite' ? 'Strike!' : 'Hold to reel'}
      </button>
    {/if}
  </div>
{/if}

<style>
  .fishing {
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem 0.8rem;
    max-width: min(100%, 34rem);
    padding: 0.5rem 0.7rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 94%, transparent);
    color: var(--paper);
    font-size: 0.85rem;
  }
  .alert {
    border-width: 2px;
  }
  .bars {
    display: grid;
    grid-template-columns: auto 8.5rem;
    align-items: center;
    gap: 0.2rem 0.5rem;
    font-size: 0.75rem;
  }
  i {
    display: block;
    height: 0.5rem;
    border-radius: 99px;
    background: linear-gradient(90deg, #8fb7c9 var(--left), rgb(255 255 255 / 0.16) var(--left));
  }
  .moment {
    width: 7rem;
    background: linear-gradient(90deg, var(--sodium) var(--left), rgb(255 255 255 / 0.16) var(--left));
  }
  .strain {
    background: linear-gradient(90deg, #d8b25a var(--left), rgb(255 255 255 / 0.16) var(--left));
  }
  .strain.high {
    background: linear-gradient(90deg, #e0604c var(--left), rgb(255 255 255 / 0.16) var(--left));
  }
  .says {
    min-width: 10.5rem;
  }
  button {
    min-height: 2.75rem;
    touch-action: none;
    user-select: none;
  }
  button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
</style>
