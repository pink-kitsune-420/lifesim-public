<script lang="ts">
  import type { PanelBlock } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  type Table = Extract<PanelBlock, { type: 'pokerTable' }>;
  let { wagers, raising }: { wagers: Table['wagers']; raising: boolean } = $props();
  let draft = $state<string | null>(null);
  const min = $derived(wagers[0]!.amount);
  const max = $derived(wagers[wagers.length - 1]!.amount);
  const text = $derived(draft ?? String(min));
  const amount = $derived(text.trim() ? Number(text) : NaN);
  const choice = $derived(wagers.find((w) => w.amount === amount));
  const sliderValue = $derived(Number.isFinite(amount) ? Math.min(max, Math.max(min, Math.round(amount))) : min);
  const id = $props.id();
  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (choice) void session.perform(choice.key);
  }
</script>

<form class="wager" onsubmit={submit} novalidate>
  <label for={id}>Wager total <small>({min}–{max} chips)</small></label>
  <input
    class="slider"
    aria-label="Adjust wager"
    type="range"
    {min}
    {max}
    step="1"
    value={sliderValue}
    oninput={(e) => (draft = e.currentTarget.value)}
  />
  <input
    class="amount"
    {id}
    type="number"
    inputmode="numeric"
    {min}
    {max}
    step="1"
    value={text}
    aria-invalid={!choice}
    aria-describedby={!choice ? id + '-error' : undefined}
    oninput={(e) => (draft = e.currentTarget.value)}
  />
  <button type="submit" disabled={!choice}>{raising ? 'Raise to' : 'Bet'}{choice ? ' ' + choice.amount : ''}</button>
  {#if !choice}<small id={id + '-error'} class="error">Enter a whole number from {min} to {max}.</small>{/if}
</form>

<style>
  .wager {
    display: grid;
    grid-template-columns: minmax(4rem, 1fr) 4rem auto;
    gap: 0.25rem 0.5rem;
    align-items: center;
    margin: 0.45rem 0;
  }
  label,
  .error {
    grid-column: 1 / -1;
  }
  small {
    font-weight: normal;
  }
  .slider {
    width: 100%;
    min-width: 0;
    height: 2.75rem;
    margin: 0;
    accent-color: #f4bf65;
    cursor: pointer;
  }
  .amount,
  button {
    font: inherit;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 0.4rem;
    min-height: 2.75rem;
    box-sizing: border-box;
  }
  .amount {
    width: 100%;
    padding: 0 0.25rem;
    text-align: center;
    font-size: max(1rem, 16px);
    font-variant-numeric: tabular-nums;
  }
  button {
    padding: 0.35rem 0.65rem;
  }
  button:disabled {
    opacity: 0.55;
  }
</style>
