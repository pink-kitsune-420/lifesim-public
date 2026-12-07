<script lang="ts">
  import type { PanelBlock } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  type Table = Extract<PanelBlock, { type: 'pokerTable' }>;
  let { wagers, raising, pot = 0 }: { wagers: Table['wagers']; raising: boolean; pot?: number } = $props();
  let draft = $state<string | null>(null);
  const min = $derived(wagers[0]!.amount);
  const max = $derived(wagers[wagers.length - 1]!.amount);
  const text = $derived(draft ?? String(min));
  const amount = $derived(text.trim() ? Number(text) : NaN);
  const choice = $derived(wagers.find((w) => w.amount === amount));
  const sliderValue = $derived(Number.isFinite(amount) ? Math.min(max, Math.max(min, Math.round(amount))) : min);
  const id = $props.id();

  const presets = $derived.by(() => {
    const candidates: { label: string; value: number }[] = [
      { label: 'Min', value: min },
      ...(pot >= 4 ? [{ label: '½ Pot', value: Math.round(pot / 2) }] : []),
      ...(pot >= 2 ? [{ label: 'Pot', value: pot }] : []),
      { label: 'Max', value: max },
    ];
    const seen = new Set<number>();
    const out: { label: string; value: number }[] = [];
    for (const c of candidates) {
      const clamped = Math.min(max, Math.max(min, c.value));
      if (!wagers.some((w) => w.amount === clamped) || seen.has(clamped)) continue;
      seen.add(clamped);
      out.push({ label: c.label, value: clamped });
    }
    return out;
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (choice) void session.perform(choice.key);
  }
</script>

<form class="wager" onsubmit={submit} novalidate>
  <div class="wager-head">
    <label for={id}>Wager total <small>({min}–{max} chips)</small></label>
    {#if presets.length > 1}
      <div class="presets" role="group" aria-label="Quick bet amounts">
        {#each presets as p (p.value)}
          <button type="button" class="preset" class:selected={amount === p.value} onclick={() => (draft = String(p.value))}>
            {p.label}
          </button>
        {/each}
      </div>
    {/if}
  </div>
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
  <button class="submit-bet" type="submit" disabled={!choice}>{raising ? 'Raise to' : 'Bet'}{choice ? ' ' + choice.amount : ''}</button>
  {#if !choice}<small id={id + '-error'} class="error">Enter a whole number from {min} to {max}.</small>{/if}
</form>

<style>
  .wager {
    display: grid;
    grid-template-columns: minmax(4rem, 1fr) 4.25rem auto;
    gap: 0.35rem 0.5rem;
    align-items: center;
    margin: 0.45rem 0;
  }
  .wager-head {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  label {
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .error {
    grid-column: 1 / -1;
    color: #f3a4a0;
    font-size: var(--t-xs);
  }
  small {
    font-weight: normal;
    color: var(--muted);
  }
  .presets {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
  }
  .preset {
    min-height: 1.85rem;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .preset:hover {
    border-color: var(--sodium);
    color: var(--paper);
  }
  .preset.selected {
    background: var(--sodium-dim);
    border-color: var(--sodium);
    color: var(--paper);
  }
  .slider {
    width: 100%;
    min-width: 0;
    height: 2.5rem;
    margin: 0;
    accent-color: #f4bf65;
    cursor: pointer;
  }
  .amount,
  .submit-bet {
    font: inherit;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    min-height: 2.5rem;
    box-sizing: border-box;
  }
  .amount {
    width: 100%;
    padding: 0 0.25rem;
    text-align: center;
    font-size: max(1rem, 16px);
    font-variant-numeric: tabular-nums;
  }
  .submit-bet {
    padding: 0.35rem 0.75rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .submit-bet:hover:enabled {
    border-color: var(--sodium);
  }
  .submit-bet:disabled {
    opacity: 0.5;
  }
</style>
