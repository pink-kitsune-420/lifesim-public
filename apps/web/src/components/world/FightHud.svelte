<script lang="ts">
  import type { Stroke } from '@lifesim/bundled';
  import type { FightState } from '../../lib/world/fight.svelte';

  // The bout that is on: the score, both people's breath, and a button for each move. The same in every view.
  let { fight, compact = false }: { fight: FightState; compact?: boolean } = $props();

  const STROKES: { id: Stroke; label: string; key: string }[] = [
    { id: 'high', label: 'High', key: 'J' },
    { id: 'side', label: 'Side', key: 'K' },
    { id: 'low', label: 'Low', key: 'L' },
    { id: 'thrust', label: 'Thrust', key: 'I' },
  ];
  const COMING: Record<Stroke, string> = { high: 'High!', side: 'From the side!', low: 'Low!', thrust: 'Thrust!' };
  /** Up for as long as it is held. */
  const held = (guard: 'shield-high' | 'shield-low') => ({
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      fight.guard(guard, true);
    },
    onpointerup: () => fight.guard(guard, false),
    onpointercancel: () => fight.guard(guard, false),
    onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && fight.guard(guard, true),
    onkeyup: () => fight.guard(guard, false),
    onblur: () => fight.guard(guard, false),
  });
</script>

{#if fight.view}
  {@const v = fight.view}
  <div class="fight" class:compact role="group" aria-label="Sparring with {v.foe}" data-testid="fight">
    <div class="score">
      <div class="side">
        <span>
          You {#if v.to}<strong>{v.touches.you}</strong>{/if}
        </span>
        <meter min="0" max="100" low="20" high="45" optimum="100" value={v.breath.you} aria-label="Your breath: {v.breath.you} of 100"></meter>
      </div>
      <small class="to">{v.to ? `First to ${v.to}` : `${v.touches.you} ${v.touches.you === 1 ? 'hit' : 'hits'}`}</small>
      {#if v.to}
        <div class="side them">
          <span><strong>{v.touches.them}</strong> {v.foe.split(' ')[0]}</span>
          <meter min="0" max="100" low="20" high="45" optimum="100" value={v.breath.them} aria-label="{v.foe}'s breath: {v.breath.them} of 100"
          ></meter>
        </div>
      {/if}
      <button type="button" class="stop" onclick={() => fight.stop()}>Stop</button>
    </div>
    <p class="said" class:coming={v.coming}>
      {v.coming ? COMING[v.coming] : v.said || (v.live ? (v.to ? 'Watch the sword, not the eyes.' : 'It won’t hit back.') : ' ')}
    </p>
    <div class="moves">
      {#each STROKES as s (s.id)}
        <button type="button" onclick={() => fight.strike(s.id)}>
          {s.label}{#if v.live}<kbd aria-hidden="true">{s.key}</kbd>{/if}
        </button>
      {/each}
      {#if v.to}
        {#if v.live}
          <button type="button" title="Hold" {...held('shield-high')}>Shield up<kbd aria-hidden="true">F</kbd></button>
          <button type="button" title="Hold" {...held('shield-low')}>Shield low<kbd aria-hidden="true">C</kbd></button>
        {:else}
          <button type="button" onclick={() => fight.guard('shield-high', true)}>Guard</button>
        {/if}
        <button type="button" onclick={() => fight.hop()}>
          Step back{#if v.live}<kbd aria-hidden="true">Space</kbd>{/if}
        </button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .fight {
    pointer-events: auto;
    width: min(100%, 40rem);
    padding: 0.35rem 0.6rem 0.45rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 90%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  .score {
    display: flex;
    align-items: end;
    gap: 0.8rem;
  }
  .side {
    flex: 1;
    display: grid;
    gap: 0.15rem;
  }
  .them {
    text-align: right;
  }
  .side strong {
    font-size: 1.15rem;
  }
  .them meter {
    transform: scaleX(-1);
  }
  meter {
    width: 100%;
    height: 0.6rem;
  }
  .to {
    color: var(--muted);
    white-space: nowrap;
  }
  .said {
    min-height: 1.3em;
    margin: 0.15rem 0;
    text-align: center;
  }
  .coming {
    color: var(--sodium);
    font-weight: 700;
  }
  .moves {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.3rem;
  }
  .moves button {
    min-height: 2.1rem;
    padding: 0.2rem 0.5rem;
    white-space: nowrap;
    touch-action: none;
    user-select: none;
  }
  kbd {
    margin-left: 0.35rem;
    color: var(--muted);
    font-size: 0.72em;
  }
  @media (pointer: coarse) {
    .moves button {
      min-height: 44px;
    }
    kbd {
      display: none;
    }
  }
  .stop {
    color: var(--muted);
  }
</style>
