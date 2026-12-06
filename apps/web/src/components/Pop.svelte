<script lang="ts">
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { onMount, type Snippet } from 'svelte';
  import { ui } from '../lib/ui.svelte';

  // One small panel at a time (M14): next to what was clicked on a desktop, sliding up from the bottom on a phone.
  let {
    title,
    label = title,
    sub = '',
    wide = false,
    head,
    back,
    scroller = $bindable(),
    children,
  }: {
    title: string;
    label?: string;
    sub?: string;
    wide?: boolean;
    head?: Snippet;
    back?: () => void;
    scroller?: HTMLElement;
    children: Snippet;
  } = $props();

  let box: HTMLElement | undefined = $state();

  /** Desktop placement: below what was clicked when it is in the upper half, else above it. */
  const place = $derived.by(() => {
    const a = ui.pop?.anchor;
    if (ui.narrow || !a || typeof window === 'undefined') return '';
    const width = wide ? 640 : 440;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(16, Math.min(a.left, vw - width - 16));
    if (a.top < vh / 2) return `left:${left}px;top:${a.bottom + 8}px;width:${width}px;max-height:${vh - a.bottom - 24}px`;
    return `left:${wide ? Math.max(16, (vw - width) / 2) : left}px;bottom:${vh - a.top + 8}px;width:${width}px;max-height:${a.top - 24}px`;
  });

  let keyboardInset = $state(0);
  let visibleHeight = $state<number>();
  onMount(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function measure() {
      visibleHeight = viewport!.height;
      keyboardInset = Math.max(0, window.innerHeight - viewport!.height - viewport!.offsetTop);
    }
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  });

  $effect(() => {
    // Focus the first control when it opens: a search box on a desktop; on a phone a button (no keyboard popping up).
    const first =
      box?.querySelector<HTMLElement>(ui.narrow ? 'button:not(.close):not(:disabled)' : 'input, button:not(.close):not(:disabled)') ??
      box?.querySelector<HTMLElement>('button');
    first?.focus({ preventScroll: true });
  });
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && ui.pop && box?.checkVisibility()) {
      e.preventDefault();
      ui.dismiss();
    }
  }}
/>

<div
  class:above={ui.pop?.kind === 'layout' || ui.pop?.kind === 'keys'}
  class="shade"
  class:sheet={ui.narrow}
  onclick={() => ui.dismiss()}
  aria-hidden="true"
></div>
<div
  class:above={ui.pop?.kind === 'layout' || ui.pop?.kind === 'keys'}
  class="pop"
  class:sheet={ui.narrow}
  class:wide
  class:free={!ui.narrow && !place}
  style={place || undefined}
  style:--keyboard-inset={keyboardInset + 'px'}
  style:--sheet-height={visibleHeight ? visibleHeight * 0.88 + 'px' : undefined}
  aria-modal="true"
  role="dialog"
  aria-label={label}
  use:cycleDialogTab
  bind:this={box}
>
  <div class="head">
    {#if back}<button class="close" onclick={back}>Back</button>{/if}
    {#if head}{@render head()}{/if}
    <div class="titles">
      <h2 tabindex="-1">{title}</h2>
      {#if sub}<p class="sub">{sub}</p>{/if}
    </div>
    <button class="close" onclick={() => ui.dismiss()}>Close</button>
  </div>
  <div class="panel-body" bind:this={scroller}>{@render children()}</div>
</div>

<style>
  .shade.above {
    z-index: 49;
  }
  .pop.above {
    z-index: 50;
  }
  .shade {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgb(12 14 18 / 0.25);
  }
  .shade.sheet {
    background: rgb(12 14 18 / 0.55);
  }
  .pop {
    position: fixed;
    z-index: 21;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--asphalt);
    border: 1px solid #4a5263;
    border-radius: 14px;
    padding: 1rem;
    box-shadow: 0 16px 40px rgb(0 0 0 / 0.45);
  }
  .pop.free {
    /* No anchor (opened by a key): centred near the bottom. */
    left: 50%;
    bottom: 6rem;
    transform: translateX(-50%);
    width: min(40rem, calc(100vw - 2rem));
    max-height: calc(100vh - 8rem);
  }
  .pop.sheet {
    left: 0;
    right: 0;
    bottom: var(--keyboard-inset, 0px);
    max-height: var(--sheet-height, 88dvh);
    border-radius: 16px 16px 0 0;
    border-width: 1px 0 0;
    padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom));
    box-shadow: 0 -8px 30px rgb(0 0 0 / 0.4);
    animation: up 0.18s ease-out;
  }
  @keyframes up {
    from {
      transform: translateY(30%);
      opacity: 0.4;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pop.sheet {
      animation: none;
    }
  }
  .panel-body {
    overflow-y: auto;
    overscroll-behavior: contain;
    min-height: 0;
  }
  .head {
    flex: none;
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
  }
  .titles {
    flex: 1;
    min-width: 0;
  }
  h2 {
    font-family: var(--story);
    font-weight: 600;
    font-size: var(--t-lg);
  }
  .sub {
    margin: 0.15rem 0 0;
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .close {
    flex: none;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0 0.9rem;
    min-height: 2.5rem;
    color: var(--muted);
  }
</style>
