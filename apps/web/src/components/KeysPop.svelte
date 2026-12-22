<script lang="ts">
  import { keysForMode } from '../lib/keys';
  import { isWalkableWorldMode, ui } from '../lib/ui.svelte';
  import Pop from './Pop.svelte';

  // T-1801: the keyboard shortcuts (?), never active while you type, tailored to the active world mode.
  const entries = $derived(keysForMode(isWalkableWorldMode(ui.worldViewMode)));
</script>

<Pop title="Keys" label="Keyboard shortcuts" sub="Never while you're typing.">
  <dl class="keys">
    {#each entries as [k, what] (k + what)}
      <dt><kbd>{k}</kbd></dt>
      <dd>{what}</dd>
    {/each}
  </dl>
</Pop>

<style>
  .keys {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.5rem 1rem;
    margin: 0;
  }
  dt {
    margin: 0;
  }
  dd {
    margin: 0;
    color: var(--paper);
  }
  kbd {
    display: inline-block;
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 700;
    padding: 0.1rem 0.45rem;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 6px;
    background: var(--raised);
  }
</style>
