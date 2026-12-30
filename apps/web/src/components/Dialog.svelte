<script lang="ts">
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { ui } from '../lib/ui.svelte';
  import { interactionModeOf, tabletopSessionForActor } from '@lifesim/bundled';
  import { SLOTS } from '@lifesim/engine';
  import { eventPicture } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';
  import { isWalkableWorldMode } from '../lib/world/world-view-mode';
  import { worldTalk } from '../lib/world/world-talk';
  import SlotPanel from './SlotPanel.svelte';

  // Mods put modal exchanges (a conversation) in the dialog slot. While one is open it covers the game.
  const all = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.dialog, { viewer: g.world.playerId });
  });
  const LIVE_TABLETOP_PANEL_IDS = new Set(['activities.board', 'activities.poker-table', 'activities.solitaire-table']);
  // Out in the world a conversation goes on where you stand (WorldChat), and live tabletop games render inline (LiveTabletopOverlay).
  const panels = $derived.by(() => {
    session.version;
    const g = session.game;
    if (worldTalk(all, ui.worldViewMode)) return [];
    if (g && isWalkableWorldMode(ui.worldViewMode) && interactionModeOf(g) === 'live' && tabletopSessionForActor(g.world, g.player.id)) {
      return all.filter((p) => !LIVE_TABLETOP_PANEL_IDS.has(p.id ?? ''));
    }
    return all;
  });
  const saving = $derived(!!session.dialogWrites && !isWalkableWorldMode(ui.worldViewMode));

  /** A scene or life event (T-1407): a card over the feed, the place still in view above it. */
  const card = $derived(panels.length > 0 && panels.every((p) => p.card));
  const cardEvent = $derived.by(() => {
    session.version;
    return card && session.game ? eventPicture(session.game) : undefined;
  });
  /** A card's choices are numbered across its panels, as keys 1–9 pick them (T-1801). */
  const offsets = $derived(
    panels.reduce<number[]>(
      (out, p, i) => [...out, i ? out[i - 1]! + panels[i - 1]!.blocks.reduce((n, b) => n + (b.type === 'actions' ? b.actions.length : 0), 0) : 0],
      [],
    ),
  );

  function focusDialog(node: HTMLElement) {
    const viewport = window.visualViewport;
    const size = () => {
      node.parentElement?.style.setProperty('--visible-height', (viewport?.height ?? innerHeight) + 'px');
      node.parentElement?.style.setProperty('--visible-top', (viewport?.offsetTop ?? 0) + 'px');
    };
    size();
    const resize = () => {
      size();
      const field = document.activeElement;
      if (field instanceof HTMLInputElement && node.contains(field) && field.closest('.chat, .say')) {
        requestAnimationFrame(() => {
          if (document.activeElement === field) field.scrollIntoView({ block: 'nearest' });
        });
      }
    };
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', size);
    const original = document.activeElement;
    const speaker = node.querySelector<HTMLElement>('[data-speaker]')?.dataset.speaker;
    const enter = () => node.focus({ preventScroll: true });
    const contain = (e: FocusEvent) => {
      if (ui.pop?.kind === 'layout' || ui.pop?.kind === 'keys') return;
      if (!node.contains(e.target as Node)) enter();
    };
    enter();
    document.addEventListener('focusin', contain);
    return {
      destroy() {
        viewport?.removeEventListener('resize', resize);
        viewport?.removeEventListener('scroll', size);
        document.removeEventListener('focusin', contain);
        const opener = original instanceof HTMLElement && original.isConnected && original !== document.body ? original : null;
        const face = speaker ? document.querySelector<HTMLElement>('[data-character="' + CSS.escape(speaker) + '"]') : null;
        queueMicrotask(() => !ui.pop && (opener ?? face ?? document.querySelector<HTMLElement>('.dock .act'))?.focus({ preventScroll: true }));
      },
    };
  }
</script>

{#if panels.length || saving || session.dialogSaveFailed}
  <div class="backdrop" class:card>
    <div
      class="dialog scroll"
      class:card
      role="dialog"
      aria-modal={card ? undefined : 'true'}
      aria-label={panels[0]?.title ?? 'Dialog'}
      tabindex="-1"
      use:cycleDialogTab
      use:focusDialog
    >
      {#if !panels.length}
        {#if session.dialogSaveFailed}
          <p role="alert">Your last turn could not be saved.</p>
          <button disabled={!!session.dialogWrites} onclick={() => session.retryDialogSave()}>Retry save</button>
          <button onclick={() => session.exportSave()}>Download this life</button>
        {:else}<p role="status">Saving your turn…</p>{/if}
      {/if}
      {#if card && cardEvent?.portrait}
        <div class="card-speaker">
          <img class="card-portrait" src={cardEvent.portrait} alt="" />
          {#if cardEvent.who}<span>{cardEvent.who}</span>{/if}
        </div>
      {/if}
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
    background: var(--scrim);
    display: grid;
    place-items: center;
    padding: 1rem;
    /* Above the pause screen too: something done from it can open a conversation. */
    z-index: var(--z-modal);
  }
  .backdrop:not(.card) {
    top: var(--visible-top, 0px);
    bottom: auto;
    height: var(--visible-height, 100dvh);
  }
  .card-speaker {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    margin-bottom: 0.55rem;
  }
  .card-portrait {
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    object-fit: cover;
    border: 2px solid var(--sodium);
    flex: none;
  }
  .card-speaker span {
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
    font-weight: 700;
  }
  .dialog {
    width: min(42rem, 100%);
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 1.2rem 1.4rem 0.6rem;
    box-shadow: var(--shadow-modal);
  }
  .backdrop:has(:global(.match-layout)),
  .backdrop:has(:global(.poker-layout)),
  .backdrop:has(:global(.table[aria-label='Solitaire table'])) {
    padding: 0;
  }
  .dialog:has(:global(.match-layout)),
  .dialog:has(:global(.poker-layout)),
  .dialog:has(:global(.table[aria-label='Solitaire table'])) {
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    border: 0;
    padding: 1.15rem clamp(1rem, 3vw, 2.5rem) 1.25rem;
    background: radial-gradient(circle at 50% 15%, var(--panel), var(--stage-bg));
  }
  .dialog :global(.panel:has(.match-layout)) {
    margin-bottom: 0;
  }
  @media (max-width: 600px), (orientation: landscape) and (max-height: 540px) {
    .backdrop:has(:global(.match-layout)) {
      padding: 0;
    }
    .dialog:has(:global(.match-layout)) {
      height: 100%;
      max-height: var(--visible-height, 100dvh);
      padding: 0.55rem max(0.65rem, env(safe-area-inset-right)) max(0.55rem, env(safe-area-inset-bottom)) max(0.65rem, env(safe-area-inset-left));
      border-radius: 0;
    }
    .dialog :global(.board-heading) {
      position: sticky;
      top: -0.55rem;
      background: var(--asphalt);
      z-index: 2;
      padding-block: 0.25rem;
      border-bottom: 1px solid var(--line);
    }
    .dialog :global(.panel:has(.match-layout) .section-heading) {
      font-size: var(--t-md);
      line-height: 1.2;
      margin: 0 0 0.4rem;
    }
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
    background: linear-gradient(to bottom, transparent 0%, transparent 30%, var(--scrim) 65%);
    padding: 0 1rem 1rem;
  }
  .dialog.card {
    display: flex;
    flex-direction: column;
    max-height: 64dvh;
    overflow: hidden;
    padding: 1.15rem 1.35rem 1rem;
    border-color: var(--sodium);
    border-top-width: 3px;
  }
  .dialog.card :global(.actions) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.5rem;
    margin-top: 0.35rem;
  }
  .dialog.card :global(.actions button) {
    justify-content: flex-start;
    text-align: left;
    min-height: 3rem;
    padding: 0.55rem 0.85rem;
    border-radius: var(--r-md);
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
      max-height: 68dvh;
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
      max-height: 100dvh;
      height: 100%;
      border-radius: 0;
      padding: 1rem;
    }
  }
  .dialog:has(:global(.replies)) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    height: auto;
    max-height: calc(var(--visible-height, 100dvh) - 2rem);
    padding: 1rem 1.25rem 0.55rem;
  }
  .dialog :global(.panel:has(.replies)) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-height: 0;
    flex: 1;
    margin: 0;
  }
  .dialog :global(.panel:has(.replies) .person) {
    position: static;
    flex: none;
    margin: 0;
    padding: 0 0 0.6rem;
  }
  .dialog :global(.panel:has(.replies) .lines) {
    flex: 1 1 auto;
    overflow: auto;
    min-height: min(6.5rem, 24dvh);
    max-height: min(26rem, 48dvh);
    margin: 0.75rem 0 0.4rem;
  }
  .dialog :global(.replies) {
    flex: 0 1 auto;
    max-height: var(--visible-height, 100dvh);
    overflow: auto;
    border-top: 1px solid var(--line);
    padding-top: 0.5rem;
  }
  .dialog :global(.replies summary) {
    cursor: pointer;
    padding: 0.45rem;
  }
  .dialog :global(.panel:has(.replies) .say-wrap) {
    flex: none;
    margin: 0.25rem 0 0.55rem;
  }
  .dialog :global(.panel:has(.replies) .say) {
    flex: none;
    margin: 0;
  }
  .dialog :global(.panel:has(.replies) .say input) {
    min-height: 2.75rem;
    font-size: max(1rem, 16px);
  }
  @media (max-width: 430px) {
    .dialog :global(.panel:has(.replies) .person) {
      gap: 0.45rem;
    }
    .dialog :global(.panel:has(.replies) .person .face) {
      width: 2.25rem;
      height: 2.25rem;
    }
    .dialog :global(.panel:has(.replies) .person .clock) {
      font-size: var(--t-sm);
    }
    .dialog :global(.panel:has(.replies) .person .leave) {
      flex-direction: column;
      gap: 0;
    }
  }
  @media (max-width: 600px) {
    .dialog:has(:global(.replies)) {
      width: 100%;
      height: auto;
      max-height: var(--visible-height, 100dvh);
      padding: 0.8rem;
      border-radius: var(--r-md);
      padding-bottom: max(1rem, env(safe-area-inset-bottom));
    }
  }
</style>
