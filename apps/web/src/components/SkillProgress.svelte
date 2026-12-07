<script lang="ts">
  let { progress, hint }: { progress: string; hint: string } = $props();
  const hintId = $props.id();
  let trigger: HTMLButtonElement;
  let container: HTMLDivElement;
  let open = $state(false);
  let pinned = $state(false);

  function dismiss() {
    open = false;
    pinned = false;
  }

  $effect(() => {
    if (!open) return;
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
    if (e.pointerType === 'mouse') open = true;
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
  <div id={hintId} role="tooltip" hidden={!open}>{hint}</div>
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
    max-width: 31ch;
    padding: 0.6rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    color: var(--paper);
  }
</style>
