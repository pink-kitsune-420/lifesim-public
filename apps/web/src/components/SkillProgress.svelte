<script lang="ts">
  let { progress, hint }: { progress: string; hint: string } = $props();
  const hintId = $props.id();
  let trigger: HTMLButtonElement;
  let container: HTMLDivElement;
  let tooltip: HTMLDivElement;
  let open = $state(false);
  let pinned = $state(false);

  function dismiss() {
    open = false;
    pinned = false;
  }

  $effect(() => {
    if (!open) return;
    // Float next to the trigger, including after the dialog scrolls or the viewport resizes.
    function place() {
      const anchor = trigger.getBoundingClientRect();
      const tip = tooltip.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const right = left + (viewport?.width ?? innerWidth);
      const bottom = top + (viewport?.height ?? innerHeight);
      const below = bottom - anchor.bottom;
      const above = anchor.top - top;
      tooltip.style.left = Math.max(left + 8, Math.min(anchor.left, right - tip.width - 8)) + 'px';
      tooltip.style.top = (below >= tip.height + 8 || below >= above ? anchor.bottom : anchor.top - tip.height) + 'px';
    }
    place();
    const size = new ResizeObserver(place);
    size.observe(tooltip);
    size.observe(trigger);
    document.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    function outside(event: PointerEvent) {
      if (!event.composedPath().includes(container)) dismiss();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      size.disconnect();
      document.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  });
</script>

<div
  class="skill"
  role="presentation"
  bind:this={container}
  onpointerenter={(e) => {
    if (e.pointerType === 'mouse' && matchMedia('(any-hover: hover)').matches) open = true;
  }}
  onpointerleave={() => {
    if (!pinned && !trigger.matches(':focus-visible')) open = false;
  }}
>
  <button
    bind:this={trigger}
    aria-describedby={hintId}
    aria-controls={hintId}
    aria-expanded={open}
    onfocus={() => {
      if (trigger.matches(':focus-visible')) open = true;
    }}
    onblur={dismiss}
    onclick={() => {
      pinned = !pinned;
      open = pinned;
    }}
  >
    {progress} <span aria-hidden="true" class="info">i</span>
  </button>
  <div bind:this={tooltip} id={hintId} role="tooltip" hidden={!open}>{hint}</div>
</div>

<style>
  .skill {
    width: fit-content;
    max-width: 100%;
    font-size: var(--t-sm);
  }
  button {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-height: 2.75rem;
    padding: 0.25rem 0.2rem;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    text-align: start;
  }
  button[aria-expanded='true'],
  button:focus-visible {
    color: var(--paper);
  }
  .info {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 1rem;
    height: 1rem;
    border: 1px solid currentColor;
    border-radius: 50%;
    font: bold var(--t-xs)/1 var(--story);
  }
  [role='tooltip'] {
    position: fixed;
    z-index: 4;
    inset: auto;
    width: max-content;
    max-width: min(31ch, calc(100vw - 1rem));
    box-shadow: 0 0.25rem 1rem #0005;
    line-height: 1.4;
    padding: 0.6rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    color: var(--paper);
  }
</style>
