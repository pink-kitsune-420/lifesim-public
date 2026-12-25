<script lang="ts">
  import { fallenOf } from '@lifesim/bundled';
  import { dayOf } from '@lifesim/engine';
  import { onMount } from 'svelte';
  import { session } from '../lib/session.svelte';

  // The player's character has died. Nothing is lost: there is usually a moment before it to go back to.
  const game = session.game!;
  const died = fallenOf(game.player);
  let before = $state(false);
  let busy = $state(false);
  let failed = $state('');
  let first: HTMLButtonElement | undefined = $state();
  onMount(async () => {
    before = await session.hasBefore();
    queueMicrotask(() => first?.focus());
  });
  async function back() {
    busy = true;
    if (!(await session.goBefore())) failed = session.loadError ?? 'That moment could not be opened.';
    busy = false;
  }
</script>

<div class="ended" role="dialog" aria-modal="true" aria-labelledby="ended-title" data-testid="life-ended">
  <div class="card">
    <h2 id="ended-title">{game.player.name}</h2>
    <p>{died?.turned ? 'Turned' : 'Died'} on day {dayOf(died?.at ?? game.world.time) + 1}, of {died?.cause ?? 'their wounds'}.</p>
    {#if failed}<p role="alert">{failed}</p>{/if}
    <div class="row">
      {#if before}
        <button type="button" class="primary" bind:this={first} disabled={busy} onclick={back}>
          Go back to before {died?.turned ? 'you were bitten' : 'the fight'}
        </button>
      {/if}
      <button type="button" disabled={busy} onclick={() => session.quit()}>Leave it here</button>
    </div>
    {#if !before}<small>There is no earlier moment kept for this one. Your other lives are on the title screen.</small>{/if}
  </div>
</div>

<style>
  .ended {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    padding: 1rem;
    background: color-mix(in srgb, #0b0a10 82%, transparent);
  }
  .card {
    max-width: 26rem;
    padding: 1.4rem 1.6rem;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--sunken);
    color: var(--paper);
    text-align: center;
  }
  h2 {
    margin: 0 0 0.4rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.6rem;
    margin: 1rem 0 0.4rem;
  }
  small {
    color: var(--muted);
  }
  button {
    min-height: 44px;
    padding: 0.5rem 1rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: transparent;
    color: var(--paper);
    cursor: pointer;
  }
  .primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
</style>
