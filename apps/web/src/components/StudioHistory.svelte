<script lang="ts">
  import { useStudio } from '../lib/studio/session.svelte';
  const studio = useStudio();
  const history = $derived(studio.doc.history);
  const modified = $derived(studio.doc.modified.length);
</script>

<div class="history" role="group" aria-label="Appearance history">
  <button type="button" title={history.previous ?? 'Undo (Ctrl+Z)'} disabled={!history.undo} onclick={() => studio.run((d) => d.undo())}>Undo</button>
  <button type="button" title={history.next ?? 'Redo (Ctrl+Shift+Z)'} disabled={!history.redo} onclick={() => studio.run((d) => d.redo())}>
    Redo
  </button>
  <button type="button" disabled={!modified} onclick={() => studio.run((d) => d.resetAll())}>Restore original</button>
  <small aria-live="polite">{modified} modified</small>
</div>
{#if studio.error}<p role="alert">{studio.error}</p>{/if}

<style>
  .history {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
    font-size: 0.82rem;
  }
  button {
    font: inherit;
    cursor: pointer;
    color: inherit;
    background: var(--sunken, #131a24);
    padding: 0.42rem 0.55rem;
    border-radius: 0.45rem;
    border: 1px solid #8192aa80;
    min-height: 34px;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  small {
    margin-left: auto;
    font-size: 0.76rem;
  }
  @media (max-width: 480px) {
    .history {
      gap: 0.25rem;
    }
    button {
      padding: 0.38rem 0.42rem;
      min-height: 2.35rem;
    }
  }
</style>
