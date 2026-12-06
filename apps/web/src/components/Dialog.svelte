<script lang="ts">
  import { SLOTS } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import SlotPanel from './SlotPanel.svelte';

  // Mods put modal exchanges (a conversation) in the dialog slot. While one is open it covers the game.
  const panels = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.dialog, { viewer: g.world.playerId });
  });

  /** A scene or life event (T-1407): a card over the feed, the place still in view above it. */
  const card = $derived(panels.length > 0 && panels.every((p) => p.card));
  /** A card's choices are numbered across its panels, as keys 1–9 pick them (T-1801). */
  const offsets = $derived(
    panels.reduce<number[]>(
      (out, p, i) => [...out, i ? out[i - 1]! + panels[i - 1]!.blocks.reduce((n, b) => n + (b.type === 'actions' ? b.actions.length : 0), 0) : 0],
      [],
    ),
  );

  let box = $state<HTMLElement | null>(null);
  // Keep the newest line in view and the text box focused after each reply.
  $effect(() => {
    session.version;
    if (!box) return;
    queueMicrotask(() => {
      box!.scrollTop = box!.scrollHeight;
      // A card scrolls its lines, not itself: its choices stay put.
      for (const el of box!.querySelectorAll<HTMLElement>('.lines')) el.scrollTop = el.scrollHeight;
      const input = box!.querySelector<HTMLInputElement>('input[type=text]:not(:disabled)');
      if (input && !session.game?.pending && !box!.contains(document.activeElement)) input.focus();
    });
  });
</script>

{#if panels.length}
  <div class="backdrop" class:card>
    <div class="dialog scroll" class:card role="dialog" aria-modal="true" aria-label={panels[0]!.title ?? 'Dialog'} bind:this={box}>
      {#each panels as p, i (p.id)}
        <SlotPanel panel={p} heading="h2" keys={card ? 1 + offsets[i]! : undefined} />
      {/each}
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: #10131acc;
    display: grid;
    place-items: center;
    padding: 1rem;
    /* Above the pause screen too: something done from it can open a conversation. */
    z-index: 45;
  }
  .dialog {
    width: min(42rem, 100%);
    max-height: calc(100vh - 2rem);
    overflow-y: auto;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 1.2rem 1.4rem 0.6rem;
    box-shadow: 0 20px 60px #0008;
  }
  /* Who you're with and the clock stay in view as the conversation grows (T-1204). */
  .dialog :global(.person) {
    position: sticky;
    top: -1.2rem;
    z-index: 1;
    background: var(--asphalt);
    margin: -1.2rem -1.4rem 0.9rem;
    padding: 1rem 1.4rem 0.7rem;
    border-bottom: 1px solid var(--line);
  }
  /* ---- a scene card (T-1407): at the bottom, over the feed; the lines scroll, the choices don't ---- */
  .backdrop.card {
    place-items: end center;
    background: linear-gradient(to bottom, #10131a00 0%, #10131a00 30%, #10131add 65%);
    padding: 0 1rem 1rem;
  }
  .dialog.card {
    display: flex;
    flex-direction: column;
    max-height: 64vh;
    overflow: hidden;
    padding: 1rem 1.2rem 0.8rem;
    border-color: var(--sodium);
    border-top-width: 3px;
  }
  .dialog.card :global(.panel) {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .dialog.card :global(.lines) {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }
  .dialog.card :global(.actions) {
    flex: none;
  }
  @media (max-width: 600px) {
    .backdrop.card {
      padding: 0;
    }
    .dialog.card {
      height: auto;
      max-height: 68vh;
      border-radius: var(--r-md) var(--r-md) 0 0;
      padding: 0.9rem 1rem calc(0.8rem + env(safe-area-inset-bottom));
    }
    .dialog :global(.person) {
      top: -1rem;
      margin: -1rem -1rem 0.9rem;
      padding: 0.8rem 1rem 0.6rem;
    }
    .backdrop {
      padding: 0;
    }
    .dialog {
      max-height: 100vh;
      height: 100%;
      border-radius: 0;
      padding: 1rem;
    }
  }
</style>
