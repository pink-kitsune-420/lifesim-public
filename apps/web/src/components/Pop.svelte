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
  let winWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280);
  let winHeight = $state(typeof window !== 'undefined' ? window.innerHeight : 800);

  /** Desktop placement: wide feature modals center cleanly so they never clip; compact popovers anchor next to their trigger. */
  const place = $derived.by(() => {
    if (ui.narrow || typeof window === 'undefined') return '';
    if (wide) return '';
    const a = ui.pop?.anchor;
    if (!a) return '';
    const vw = winWidth;
    const vh = visibleHeight ?? winHeight;
    const width = Math.min(440, Math.max(280, vw - 32));
    const left = Math.max(16, Math.min(a.left, vw - width - 16));
    const spaceBelow = vh - a.bottom - 24;
    const spaceAbove = a.top - 24;
    // Choose the taller side (preferring below when ample room exists) so centered triggers never collapse into tiny boxes
    if (spaceBelow >= 280 || spaceBelow >= spaceAbove) {
      const maxH = Math.min(Math.round(vh * 0.82), Math.max(220, spaceBelow));
      const top = Math.max(12, Math.min(a.bottom + 8, vh - maxH - 12));
      return `left:${left}px;top:${top}px;width:${width}px;max-height:${maxH}px`;
    }
    const maxH = Math.min(Math.round(vh * 0.82), Math.max(220, spaceAbove));
    const bottom = Math.max(12, Math.min(vh - a.top + 8, vh - maxH - 12));
    return `left:${left}px;bottom:${bottom}px;width:${width}px;max-height:${maxH}px`;
  });

  let keyboardInset = $state(0);
  let visibleHeight = $state<number>();
  onMount(() => {
    const viewport = window.visualViewport;
    function measure() {
      winWidth = window.innerWidth;
      winHeight = window.innerHeight;
      if (viewport) {
        visibleHeight = viewport.height;
        keyboardInset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      } else {
        visibleHeight = window.innerHeight;
        keyboardInset = 0;
      }
    }
    measure();
    window.addEventListener('resize', measure);
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    return () => {
      window.removeEventListener('resize', measure);
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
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
  class:aside={ui.stageInWorld}
  class:sheet={ui.narrow}
  onclick={() => ui.dismiss()}
  aria-hidden="true"
></div>
<div
  class:above={ui.pop?.kind === 'layout' || ui.pop?.kind === 'keys'}
  class="pop"
  class:aside={ui.stageInWorld}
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
  /* What was opened to start an activity waits out of sight while it's played in the world. */
  .aside {
    display: none !important;
  }
  .shade.above {
    z-index: calc(var(--z-pop-above) - 1);
  }
  .pop.above {
    z-index: var(--z-pop-above);
  }
  .shade {
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-pop) - 1);
    background: rgb(12 14 18 / 0.28);
  }
  .shade.sheet {
    background: var(--scrim);
  }
  .pop {
    position: fixed;
    z-index: var(--z-pop);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: 1rem;
    box-shadow: var(--shadow-modal);
  }
  .pop.free {
    /* Centered comfortably on desktop so wide modals never get squished or clip buttons. */
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(44rem, calc(100vw - 2rem));
    max-height: min(86dvh, 780px);
  }
  .pop.free.wide {
    width: min(48rem, calc(100vw - 2rem));
    max-height: min(88dvh, 800px);
  }
  .pop.sheet {
    left: 0;
    right: 0;
    bottom: var(--keyboard-inset, 0px);
    max-height: var(--sheet-height, 88dvh);
    border-radius: 16px 16px 0 0;
    border-width: 1px 0 0;
    padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px));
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
    flex: 1 1 auto;
    overflow-y: auto;
    overscroll-behavior: contain;
    min-height: 0;
    -webkit-overflow-scrolling: touch;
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
