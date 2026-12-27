<script lang="ts">
  import { ui } from '../lib/ui.svelte';
  let {
    label,
    detail = '',
    note = '',
    picture,
    icon,
    shortcut,
    picker = false,
    disabled = false,
    title,
    select,
  }: {
    label: string;
    detail?: string;
    note?: string;
    picture?: string;
    icon?: string;
    shortcut?: number;
    picker?: boolean;
    disabled?: boolean;
    title?: string;
    select: (from: HTMLButtonElement) => void;
  } = $props();
  let failed = $state('');
  // Some ordinary action labels already include their exact price. Display it beside the duration.
  const price = $derived(/ \(((?:€|\$|£|¥|₡)[\d,.]+|[\d,.]+\s*gp)\)$/.exec(label));
  const metadata = $derived([price?.[1], detail].filter(Boolean).join(' · '));
  const disabledReason = $derived(disabled ? note || title || '' : '');
</script>

<button
  type="button"
  class="opt"
  {title}
  {disabled}
  aria-haspopup={picker ? 'dialog' : undefined}
  aria-keyshortcuts={shortcut ? String(shortcut) : undefined}
  aria-label={price ? [label, note, detail].filter(Boolean).join(' ') : undefined}
  onclick={(e) => select(e.currentTarget)}
>
  {#if shortcut && !ui.narrow}<span class="key" aria-hidden="true">{shortcut}</span>{/if}
  {#if picture && failed !== picture}<img src={picture} alt="" onerror={() => (failed = picture!)} />{:else if icon}<span
      class="icon"
      aria-hidden="true"
    >
      {icon}
    </span>{/if}
  <span class="words">
    <strong>{price ? label.slice(0, price.index) : label}</strong>
    {#if disabledReason}<small class="disabled-reason">{disabledReason}</small>{:else if note}<small>{note}</small>{/if}
    {#if metadata}<small>{metadata}</small>{/if}
  </span>
</button>

<style>
  .opt {
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    width: 100%;
    min-height: 2.25rem;
    gap: 0.38rem;
    padding: 0.3rem 0.56rem;
    text-align: left;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }
  @media (max-width: 860px) {
    .opt {
      min-height: 2.55rem;
      padding: 0.38rem 0.62rem;
    }
  }
  .opt:hover:enabled {
    border-color: var(--sodium);
  }
  .opt:disabled {
    color: var(--muted);
    background: transparent;
  }
  .words {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
    line-height: 1.18;
  }
  strong {
    font-size: var(--t-sm);
    overflow-wrap: anywhere;
  }
  small,
  .key {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  small {
    font-variant-numeric: tabular-nums;
  }
  img,
  .icon {
    width: 1.35rem;
    height: 1.35rem;
    object-fit: contain;
    flex: none;
  }
  .icon {
    display: grid;
    place-items: center;
  }
  .key {
    border: 1px solid var(--line);
    border-radius: 4px;
    min-width: 1.25rem;
    text-align: center;
  }
  :global(.dock) .opt {
    min-height: 2.2rem;
    padding: 0.24rem 0.5rem;
    overflow: hidden;
  }
  :global(.dock) .words {
    overflow: hidden;
  }
  :global(.dock) strong,
  :global(.dock) small {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .disabled-reason {
    color: var(--muted);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .opt:not(:global(.dock) .opt) .words small {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  :global(.dock) .words small:not(:last-child):not(.disabled-reason) {
    display: none;
  }
  @media (max-width: 440px) {
    :global(.dock) .opt {
      padding: 0.35rem 0.42rem;
      gap: 0.25rem;
    }
    :global(.dock) img,
    :global(.dock) .icon {
      width: 1rem;
      height: 1rem;
    }
  }
</style>
