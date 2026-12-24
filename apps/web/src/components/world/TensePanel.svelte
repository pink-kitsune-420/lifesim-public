<script lang="ts">
  import type { StreetState } from '../../lib/world/street.svelte';

  // Squared up to someone, two people fighting, or the law wanting a word: what there is to do about it. The same in
  // every view. Letting it go always comes first, and what can't be taken back looks like it.
  let { street, compact = false }: { street: StreetState; compact?: boolean } = $props();
</script>

{#if street.tense}
  {@const t = street.tense}
  <div class="tense" class:compact role="group" aria-label={t.title} data-testid="tense" data-kind={t.kind} bind:clientHeight={street.tenseHeight}>
    <p role="status"><strong>{t.title}</strong> {t.text}</p>
    <div class="choices">
      {#each t.choices as c, i (c.key)}
        <button type="button" class:grave={c.grave} disabled={!!c.reason || street.busy} title={c.reason} onclick={() => street.decide(c.key)}>
          {c.label}{#if !compact}<kbd aria-hidden="true">{i + 1}</kbd>{/if}
          {#if c.reason}<small>{c.reason}</small>{/if}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .tense {
    pointer-events: auto;
    max-width: min(100%, 44rem);
    padding: 0.5rem 0.75rem 0.6rem;
    border: 1px solid #b4533f;
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 94%, transparent);
    color: var(--paper);
    font-size: 0.84rem;
  }
  p {
    margin: 0 0 0.45rem;
    text-align: center;
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem;
  }
  button {
    min-height: 2.2rem;
    padding: 0.25rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: color-mix(in srgb, var(--paper) 10%, transparent);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .grave {
    border-color: #b4533f;
    background: color-mix(in srgb, #b4533f 24%, transparent);
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  small {
    display: block;
    color: var(--muted);
  }
  kbd {
    margin-left: 0.4rem;
    color: var(--muted);
    font-size: 0.72em;
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
    kbd {
      display: none;
    }
  }
</style>
