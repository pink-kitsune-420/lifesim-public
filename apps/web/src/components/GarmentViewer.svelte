<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { onOuterwearChange } from '@lifesim/bundled';
  import { createFrameMeter, advanceGarmentFrame } from '../lib/rig3d/garment-frame';
  interface Scene {
    advance: (dt: number) => boolean;
    redraw: () => void;
    dispose: () => void;
  }
  let {
    title,
    caption,
    description,
    message,
    create,
    oncancel,
    overlay,
    actions,
    cancelLabel = 'Cancel',
  }: {
    title: string;
    caption: string;
    description: string;
    message: string;
    create: (canvas: HTMLCanvasElement) => Scene;
    oncancel: () => void;
    overlay?: Snippet;
    actions: Snippet;
    cancelLabel?: string;
  } = $props();
  let dialog: HTMLDialogElement, canvas: HTMLCanvasElement;
  let failed = $state(false);
  const showFPS = typeof location !== 'undefined' && new URLSearchParams(location.search).has('studioFPS');
  let timing = $state('');
  let schedule = () => {};
  export function resume() {
    schedule();
  }
  onMount(() => {
    const sheet = dialog,
      element = canvas;
    sheet.showModal();
    let active = true,
      paused = false,
      last = 0,
      frame = 0,
      scene: Scene | undefined;
    const meter = showFPS ? createFrameMeter() : undefined;
    const fail = () => {
      failed = true;
      cancelAnimationFrame(frame);
    };
    const animate = (now: number) => {
      if (!active || failed) return;
      try {
        const start = meter ? performance.now() : 0;
        scene ??= create(element);
        const dt = last ? (now - last) / 1000 : 0;
        last = now;
        paused = !advanceGarmentFrame(scene, dt);
        if (meter) {
          const result = meter.sample(start, paused);
          if (result !== undefined) timing = result.toFixed(1) + ' FPS · ' + element.width + ' × ' + element.height;
        }
        if (!paused) frame = requestAnimationFrame(animate);
      } catch {
        fail();
      }
    };
    schedule = () => {
      if (!active || failed) return;
      cancelAnimationFrame(frame);
      paused = false;
      last = 0;
      meter?.reset();
      timing = '';
      frame = requestAnimationFrame(animate);
    };
    const hide = () => {
      if (document.hidden) oncancel();
    };
    const off = onOuterwearChange(oncancel);
    const resize = new ResizeObserver(() => {
      if (active && paused && !failed)
        try {
          scene?.redraw();
        } catch {
          fail();
        }
    });
    document.addEventListener('visibilitychange', hide);
    element.addEventListener('webglcontextlost', fail);
    resize.observe(element);
    schedule();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      off();
      document.removeEventListener('visibilitychange', hide);
      element.removeEventListener('webglcontextlost', fail);
      resize.disconnect();
      sheet.close();
      scene?.dispose();
    };
  });
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="handoffTitle"
  oncancel={(e) => {
    e.preventDefault();
    oncancel();
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') e.stopPropagation();
  }}
>
  <header>
    <div>{caption}</div>
    <h3 id="handoffTitle">{title}</h3>
  </header>
  <div class="scene">
    <canvas bind:this={canvas} hidden={failed} aria-label={description}></canvas>
    {#if !failed && timing}<span
        class="timing"
        title="Average frame rate during this action, excluding initial setup. Final reading stays visible at rest."
      >
        {timing}
      </span>{/if}
    {#if !failed && overlay}{@render overlay()}{/if}
  </div>
  <p role="status">{failed ? 'The preview could not finish. Your garment is safe. Go back to use the instant actions.' : message}</p>
  <footer>
    <button type="button" onclick={oncancel}>{failed ? 'Go back' : cancelLabel}</button>{#if !failed}{@render actions()}{/if}
  </footer>
</dialog>

<style>
  dialog {
    color: var(--paper);
    background: var(--panel);
    width: min(34rem, 94vw);
    max-height: 94dvh;
    padding: 1rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    overflow: auto;
  }
  dialog::backdrop {
    background: #060b15ce;
  }
  header div {
    font-size: 0.9rem;
    color: var(--muted);
  }
  h3 {
    font-size: 1.18rem;
    margin: 0.3rem 0 0.8rem;
  }
  .scene {
    position: relative;
  }
  .timing {
    position: absolute;
    top: 0.35rem;
    left: 0.35rem;
    color: #f0fcff;
    background: #101723e8;
    border-radius: 0.35rem;
    font: 0.8rem/1.5 monospace;
    padding: 0.12rem 0.45rem;
    pointer-events: none;
  }
  canvas[hidden] {
    display: none;
  }
  canvas {
    display: block;
    width: 100%;
    height: clamp(10rem, 49dvh, 24rem);
    border-radius: var(--r-sm);
    background: #161f30;
  }
  p {
    margin: 0.85rem 0;
    min-height: 1.5em;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    justify-content: space-between;
  }
  footer :global(button) {
    border: 1px solid var(--line);
    color: inherit;
    background: var(--raised);
    font: inherit;
    font-weight: 650;
    border-radius: var(--r-sm);
    min-height: 2.6rem;
    padding: 0.4rem 0.7rem;
    cursor: pointer;
  }
  footer :global(.give) {
    color: #141923;
    background: #ffb451;
  }
  @media (max-height: 660px) {
    dialog {
      padding-block: 0.55rem;
    }
    h3 {
      margin: 0.15rem 0 0.55rem;
    }
    p {
      margin: 0.45rem 0;
    }
    footer {
      row-gap: 0.4rem;
    }
  }
</style>
