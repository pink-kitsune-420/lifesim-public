<script lang="ts">
  import { checkModel, providerFor, type ModelCheck } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  // T-1703: is the model there, and quick enough to talk with? Two short replies timed on request, and how replies
  // in play have been lately. Nothing in the game changes.
  let checking = $state(false);
  let result = $state<ModelCheck | null>(null);
  /** Bumped after a check: its replies count among the recent ones. */
  let tick = $state(0);
  const provider = $derived.by(() => {
    session.version;
    return session.game ? providerFor(session.game.content) : null;
  });
  const lately = $derived.by(() => {
    session.version;
    tick;
    const xs = provider?.recentTimes?.() ?? [];
    if (!xs.length) return null;
    const usual = [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    return `Lately in play: about ${(usual / 1000).toFixed(1)} s a reply (last ${xs.length}).`;
  });
  const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

  async function run() {
    if (!provider || checking) return;
    checking = true;
    result = null;
    try {
      result = await checkModel(provider);
    } finally {
      checking = false;
      tick++;
    }
  }
</script>

{#if provider}
  <div class="model-check">
    <div class="row">
      <button onclick={run} disabled={checking}>{checking ? 'Checking…' : 'Check the model'}</button>
      {#if lately}<span class="muted">{lately}</span>{/if}
    </div>
    {#if checking || result}
      <div role="status" aria-live="polite">
        {#if checking}
          <p class="muted">Asking for two short replies…</p>
        {:else if result}
          <p class:good={result.verdict === 'quick'} class:warn={!result.ok || result.verdict === 'slow'}>{result.message}</p>
          {#if result.times?.length}
            <p class="muted">Each reply: {result.times.map(secs).join(', ')}. Talk waits up to 3 s for one, then uses a written line.</p>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .model-check {
    margin: 0.5rem 0 1rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: center;
  }
  button {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.5rem 0.9rem;
  }
  button:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  p {
    margin: 0.35rem 0 0;
  }
  .muted {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .good {
    color: var(--good, #8fc79a);
  }
  .warn {
    color: var(--warn, #e0a85a);
  }
</style>
