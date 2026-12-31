<script lang="ts">
  import type { Snippet } from 'svelte';
  import { liveInteractionOf, setLiveInteractionPov } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';

  let {
    title,
    collapsed = $bindable(false),
    testId,
    ariaLabel,
    showFpvToggle = true,
    onClose,
    headerMeta,
    children,
  }: {
    title: string;
    collapsed?: boolean;
    testId?: string;
    ariaLabel?: string;
    showFpvToggle?: boolean;
    onClose: () => void;
    headerMeta?: Snippet;
    children: Snippet;
  } = $props();

  const fpv = $derived.by(() => {
    session.version;
    const g = session.game;
    return Boolean(g && liveInteractionOf(g.world, g.player.id)?.firstPerson);
  });

  function toggleFpv() {
    session.mutate((g) => {
      if (!liveInteractionOf(g.world, g.player.id)) return;
      setLiveInteractionPov(g, !fpv, g.player.id);
    });
  }
</script>

<aside class="wsc-card" class:collapsed role="region" aria-label={ariaLabel ?? title} data-testid={testId}>
  <button
    type="button"
    class="wsc-grabber"
    aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
    aria-expanded={!collapsed}
    onclick={() => (collapsed = !collapsed)}
  >
    <span aria-hidden="true"></span>
  </button>

  <header class="wsc-head">
    <div class="wsc-title-wrap">
      <strong class="wsc-title">{title}</strong>
      {#if headerMeta && !collapsed}
        <div class="wsc-meta">{@render headerMeta()}</div>
      {/if}
    </div>
    <div class="wsc-head-actions">
      {#if showFpvToggle}
        <button
          type="button"
          class="wsc-head-btn"
          class:active={fpv}
          aria-pressed={fpv}
          data-testid="station-fpv-btn"
          title="Toggle First-Person POV (V)"
          onclick={toggleFpv}
        >
          1st Person
        </button>
      {/if}
      <button
        type="button"
        class="wsc-icon-btn"
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
        onclick={() => (collapsed = !collapsed)}
      >
        {collapsed ? '▸' : '▾'}
      </button>
      <button
        type="button"
        class="wsc-icon-btn wsc-close"
        data-testid="station-close-btn"
        aria-label="Close {title}"
        title="Done (Esc)"
        onclick={onClose}
      >
        ×
      </button>
    </div>
  </header>

  {#if !collapsed}
    <div class="wsc-body">
      {@render children()}
    </div>
  {/if}
</aside>

<style>
  .wsc-card {
    position: fixed;
    top: 5.75rem;
    right: 0.65rem;
    z-index: 32;
    width: min(22.5rem, calc(100vw - 1.3rem));
    max-height: calc(100dvh - 12.6rem);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--r-lg);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    box-shadow: var(--glass-shadow);
    pointer-events: auto;
  }
  .wsc-card.collapsed {
    width: auto;
    max-width: min(22rem, calc(100vw - 1.3rem));
  }
  .wsc-grabber {
    display: none;
    border: 0;
    background: transparent;
    padding: 0.34rem 0 0.1rem;
    cursor: pointer;
    place-items: center;
  }
  .wsc-grabber span {
    display: block;
    width: 2.4rem;
    height: 4px;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.28);
  }
  .wsc-head {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.52rem 0.62rem 0.52rem 0.78rem;
    border-bottom: 1px solid var(--glass-border);
  }
  .wsc-card.collapsed .wsc-head {
    border-bottom: 0;
  }
  .wsc-title-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.5rem;
    min-width: 0;
  }
  .wsc-title {
    font-size: 0.88rem;
    font-weight: 750;
    line-height: 1.15;
    white-space: nowrap;
  }
  .wsc-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  .wsc-head-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
    flex: none;
  }
  .wsc-head-btn,
  .wsc-icon-btn {
    min-height: 28px;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 0.7rem;
    font-weight: 650;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease,
      color 0.14s ease;
  }
  .wsc-head-btn {
    padding: 0.14rem 0.52rem;
    white-space: nowrap;
  }
  .wsc-icon-btn {
    width: 28px;
    padding: 0;
    display: inline-grid;
    place-items: center;
    font-size: 0.9rem;
    line-height: 1;
  }
  .wsc-head-btn:hover,
  .wsc-icon-btn:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .wsc-head-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .wsc-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 0.62rem 0.72rem 0.74rem;
    display: grid;
    gap: 0.52rem;
    font-size: 0.76rem;
  }
  .wsc-body :global(.wsc-section-label) {
    font-size: 0.67rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.055em;
    color: var(--muted);
    margin-top: 0.12rem;
  }
  .wsc-body :global(.wsc-tiles) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.36rem;
  }
  .wsc-body :global(.wsc-tile) {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    gap: 0.12rem;
    min-height: 46px;
    width: 100%;
    padding: 0.42rem 0.56rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.055);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease,
      transform 0.12s ease;
  }
  .wsc-body :global(.wsc-tile:hover:enabled) {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .wsc-body :global(.wsc-tile:disabled) {
    opacity: 0.52;
    cursor: not-allowed;
  }
  .wsc-body :global(.wsc-tile.primary) {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .wsc-body :global(.wsc-tile.primary:hover:enabled) {
    background: color-mix(in srgb, var(--sodium) 90%, white);
    border-color: transparent;
  }
  .wsc-body :global(.wsc-tile.done) {
    border-color: color-mix(in srgb, var(--good) 58%, transparent);
    background: color-mix(in srgb, var(--good) 14%, transparent);
  }
  .wsc-body :global(.wsc-tile.span-2) {
    grid-column: 1 / -1;
  }
  .wsc-body :global(.wsc-tile-head) {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.76rem;
    font-weight: 700;
    line-height: 1.2;
  }
  .wsc-body :global(.wsc-tile-check) {
    color: var(--good);
    font-weight: 800;
    font-size: 0.78rem;
  }
  .wsc-body :global(.wsc-tile.primary .wsc-tile-check) {
    color: var(--ink-on-accent);
  }
  .wsc-body :global(.wsc-tile-sub) {
    font-size: 0.67rem;
    color: var(--muted);
    line-height: 1.15;
  }
  .wsc-body :global(.wsc-tile.primary .wsc-tile-sub) {
    color: color-mix(in srgb, var(--ink-on-accent) 78%, transparent);
  }
  .wsc-body :global(.wsc-pills) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem;
  }
  .wsc-body :global(.wsc-pill) {
    min-height: 30px;
    padding: 0.18rem 0.54rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.055);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease;
  }
  .wsc-body :global(.wsc-pill:hover:enabled) {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .wsc-body :global(.wsc-pill.active) {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .wsc-body :global(.wsc-footer) {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.32rem;
    padding-top: 0.42rem;
    border-top: 1px solid var(--glass-border);
  }
  @media (max-width: 640px) {
    .wsc-card {
      top: auto;
      left: 0.45rem;
      right: 0.45rem;
      bottom: 4.1rem;
      width: auto;
      max-height: 52dvh;
      border-radius: 16px;
    }
    .wsc-card.collapsed {
      width: auto;
      max-width: calc(100vw - 0.9rem);
    }
    .wsc-grabber {
      display: grid;
    }
    .wsc-head-btn,
    .wsc-icon-btn {
      min-height: var(--hud-touch-mobile);
    }
    .wsc-icon-btn {
      min-width: var(--hud-touch-mobile);
    }
    .wsc-body :global(.wsc-tile) {
      min-height: 48px;
    }
    .wsc-body :global(.wsc-pill) {
      min-height: 36px;
    }
  }
</style>
