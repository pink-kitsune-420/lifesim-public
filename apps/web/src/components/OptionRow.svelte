<script lang="ts">
  import ActionButton from './ActionButton.svelte';
  import { fmtDuration, type ActionOption } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { MAX_PINS, pinIdOf } from '../lib/pins';

  // One thing you can do, as a row: its label, a note (where it is, or why not yet), and how long it takes. A star
  // pins it to the top bar (T-1405).
  let {
    option,
    label = option.label,
    note = '',
    shortcut,
    timeLabel,
    pinning = true,
  }: { option: ActionOption; label?: string; note?: string; timeLabel?: string; shortcut?: number; pinning?: boolean } = $props();

  const pinId = $derived(pinIdOf(option));
  const pinned = $derived(session.pins.includes(pinId));
  const full = $derived(!pinned && session.pins.length >= MAX_PINS);

  const time = $derived(
    option.totalMinutes
      ? `${fmtDuration(option.totalMinutes)} total`
      : option.minutes > 0
        ? `${option.upTo ? 'up to ' : ''}${fmtDuration(option.minutes)}${option.timeNote ? ' ' + option.timeNote : ''}`
        : '',
  );
  const why = $derived(!option.enabled && option.reason ? option.reason : note);

  function run() {
    if (!option.enabled) return;
    ui.close();
    void session.perform(option.key);
  }
</script>

<div class="row">
  <ActionButton {label} detail={timeLabel ?? time} note={why} {shortcut} disabled={!option.enabled} title={option.description} select={run} />
  {#if option.enabled && !shortcut && pinning}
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
</style>
