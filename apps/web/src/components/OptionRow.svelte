<script lang="ts">
  import { fmtDuration, type ActionOption } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { MAX_PINS, pinIdOf } from '../lib/pins';

  // One thing you can do, as a row: its label, a note (where it is, or why not yet), and how long it takes. A star
  // pins it to the top bar (T-1405).
  let { option, label = option.label, note = '' }: { option: ActionOption; label?: string; note?: string } = $props();

  const pinId = $derived(pinIdOf(option));
  const pinned = $derived(session.pins.includes(pinId));
  const full = $derived(!pinned && session.pins.length >= MAX_PINS);

  const time = $derived(option.minutes >= 5 ? `${option.upTo ? 'up to ' : ''}${fmtDuration(option.minutes)}` : '');
  const why = $derived(!option.enabled && option.reason ? option.reason : note);

  function run() {
    if (!option.enabled) return;
    ui.close();
    void session.perform(option.key);
  }
</script>

<div class="row">
  <button class="opt" disabled={!option.enabled} onclick={run} title={option.description}>
    <span class="text">
      <span class="label">{label}</span>
      {#if why}<span class="note">{why}</span>{/if}
    </span>
    {#if time}<span class="time">{time}</span>{/if}
  </button>
  {#if option.enabled}
    <button
      class="star"
      class:on={pinned}
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${label}` : full ? 'Three shortcuts are pinned already' : `Pin ${label} to the top bar`}
      title={pinned ? 'Pinned to the top bar' : full ? 'Three shortcuts are pinned already' : 'Pin to the top bar'}
      onclick={() => session.togglePin(pinId)}
      disabled={full}
    >
      {pinned ? '★' : '☆'}
    </button>
  {/if}
</div>

<style>
  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 0.4rem;
  }
  .star {
    flex: none;
    width: 2.75rem;
    min-height: 2.75rem;
    font-size: 1.25rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
  }
  .star.on {
    color: var(--sodium);
  }
  .star:disabled {
    opacity: 0.4;
  }
  .opt {
    flex: 1;
    min-width: 0;
    width: 100%;
    min-height: 2.75rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    text-align: left;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
  }
  .opt:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  .opt:disabled {
    background: transparent;
    color: var(--muted);
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .note {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .time {
    flex: none;
    color: var(--muted);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
