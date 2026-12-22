<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import ActionButton from './ActionButton.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import type { ActionView, Shortcut } from '../lib/shortcuts';
  import OptionRow from './OptionRow.svelte';
  import { openLauncher } from '../lib/navigation';
  import { session } from '../lib/session.svelte';
  import { isWalkableWorldMode, ui } from '../lib/ui.svelte';

  let { shortcuts, view, visibleCount = $bindable(6) }: { shortcuts: Shortcut[]; view: ActionView; visibleCount?: number } = $props();

  let dockEl: HTMLElement | undefined = $state();
  let actEl: HTMLElement | undefined = $state();
  let goEl: HTMLElement | undefined = $state();
  let fittingCount = $state(6);

  function recomputeFit() {
    if (!dockEl) return;
    const dockWidth = dockEl.clientWidth;
    if (!dockWidth) return;
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const actW = actEl?.offsetWidth ?? rootPx * 6.5;
    const goW = goEl?.offsetWidth ?? 0;
    const padAndGaps = rootPx * 2.2;
    const avail = Math.max(0, dockWidth - actW - goW - padAndGaps);
    // Account for root font size (e.g. data-text="larger" = 20px) so trailing shortcuts never clip
    const minSlotWidth = ui.narrow ? rootPx * 7 : rootPx * 10.6;
    const fit = Math.max(1, Math.floor((avail + rootPx * 0.35) / minSlotWidth));
    if (fit !== fittingCount) fittingCount = fit;
  }

  let ro: ResizeObserver | undefined;
  onMount(() => {
    recomputeFit();
    if (typeof ResizeObserver !== 'undefined' && dockEl) {
      ro = new ResizeObserver(() => recomputeFit());
      ro.observe(dockEl);
      if (actEl) ro.observe(actEl);
    }
    window.addEventListener('resize', recomputeFit);
  });
  onDestroy(() => {
    ro?.disconnect();
    window.removeEventListener('resize', recomputeFit);
  });

  $effect(() => {
    hasTravel;
    shortcuts.length;
    requestAnimationFrame(recomputeFit);
  });

  const hasTravel = $derived(view.districts.length > 0);
  const shownShortcuts = $derived(shortcuts.slice(0, fittingCount));
  const actShortcut = $derived(isWalkableWorldMode(ui.worldViewMode) ? 'F' : 'A F');
  $effect(() => {
    visibleCount = shownShortcuts.length;
  });
  const shortcutKey = (s: Shortcut) =>
    'activity' in s ? s.activity.id : 'category' in s ? 'branch:' + s.category : 'launcher' in s ? 'launcher:' + s.launcher.id : s.option.key;
</script>

<nav class="dock" aria-label="What you do" bind:this={dockEl}>
  <button
    class="act"
    bind:this={actEl}
    aria-expanded={ui.pop?.kind === 'act'}
    aria-keyshortcuts={actShortcut}
    onclick={(e) => ui.open('act', e.currentTarget)}
  >
    All actions…
  </button>
  {#if hasTravel}
    <button class="go-btn" bind:this={goEl} aria-haspopup="dialog" onclick={(e) => ui.open('act', e.currentTarget, { path: ['Go'] })}> Go </button>
  {/if}
  <ul class="now" aria-label="Now">
    {#each shownShortcuts as s, i (shortcutKey(s))}
      {#if 'category' in s}
        <li>
          <ActionButton label={s.label} shortcut={i + 1} picker select={(from) => ui.openCategory(s.category, from)} />
        </li>
      {:else if 'launcher' in s}
        <li>
          <ActionButton
            label={s.launcher.compactLabel ?? s.launcher.label}
            shortcut={i + 1}
            picker
            select={(from) => openLauncher(s.launcher, from)}
          />
        </li>
      {:else if 'activity' in s}
        <li>
          <ActivityChoices choices={[s.activity]} place={session.game!.place(session.game!.player.location).name} shortcut={i + 1} />
        </li>
      {:else}
        <li><OptionRow option={s.option} shortcut={i + 1} /></li>
      {/if}
    {/each}
  </ul>
</nav>

<style>
  .dock {
    flex: none;
    width: 100%;
    max-width: 100%;
    overflow: hidden;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.75rem;
    background: var(--sunken);
    border-top: 1px solid var(--line);
  }
  .now {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
  }
  .now li {
    flex: 1 1 10.5rem;
    max-width: 15.5rem;
    min-width: 7.5rem;
    display: flex;
  }
  .act {
    flex: 0 0 auto;
    min-height: 2.2rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    font-weight: 700;
    font-size: var(--t-xs);
    color: var(--ink-on-accent);
    background: var(--sodium);
    border: 0;
    border-radius: 9px;
    padding: 0.22rem 0.72rem;
  }
  .go-btn {
    flex: 0 0 auto;
    min-height: 2.2rem;
    padding: 0.22rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--raised);
    color: var(--paper);
    font-weight: 700;
    font-size: var(--t-xs);
    white-space: nowrap;
  }
  .go-btn:hover {
    border-color: var(--sodium);
  }

  @media (max-width: 860px) {
    .dock {
      gap: 0.42rem;
      padding: 0.45rem 0.6rem max(0.5rem, env(safe-area-inset-bottom, 0px));
      background: color-mix(in srgb, var(--sunken) 90%, transparent);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-top-color: color-mix(in srgb, var(--line) 85%, var(--paper) 15%);
    }
    .now li {
      flex: 1 1 0;
      max-width: none;
      min-width: 0;
    }
    .act,
    .go-btn,
    .now :global(button) {
      min-height: var(--touch-min);
    }
    .act {
      padding-inline: 0.85rem;
      font-size: var(--t-sm);
    }
    .go-btn {
      padding-inline: 0.78rem;
      font-size: var(--t-sm);
    }
  }
  @media (max-height: 450px) and (orientation: landscape) {
    .dock {
      padding: 0.16rem 0.45rem max(0.16rem, env(safe-area-inset-bottom, 0px));
      gap: 0.28rem;
    }
    .act,
    .go-btn,
    .now :global(button) {
      min-height: 2rem;
      max-height: 2.25rem;
      padding-block: 0.12rem;
      font-size: var(--t-xs);
      line-height: 1.1;
    }
    .now :global(small),
    .now :global(.meta),
    .now :global(.sub) {
      display: none;
    }
  }
</style>
