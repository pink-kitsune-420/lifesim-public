<script lang="ts">
  import { KEYS } from '../lib/keys';
  import Pop from './Pop.svelte';

  // T-1801: the keyboard shortcuts (?), never active while you type.
</script>

<Pop title="Keys" label="Keyboard shortcuts" sub="Never while you're typing.">
  <dl class="keys">
    {#each KEYS as [k, what] (k + what)}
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
