<script lang="ts">
  import { untrack } from 'svelte';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { session } from '../lib/session.svelte';
  import PackStudio from './PackStudio.svelte';
  import UniverseBuilder from './UniverseBuilder.svelte';
  import WorldForgePanel from './WorldForgePanel.svelte';

  let {
    embedded = false,
    initialTab = 'live',
    onClose,
  }: {
    embedded?: boolean;
    initialTab?: 'live' | 'packs';
    onClose?: () => void;
  } = $props();

  let activeTab = $state<'live' | 'packs'>(untrack(() => initialTab));
  let showUniverse = $state(false);
  $effect(() => {
    if (!session.game && activeTab === 'live') {
      activeTab = 'packs';
    }
  });
  function handleWcsTabKeydown(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next: 'live' | 'packs' = activeTab === 'live' ? 'packs' : 'live';
    activeTab = next;
    (e.currentTarget as HTMLElement | null)?.querySelector<HTMLButtonElement>(`[data-testid="wcs-tab-${next}"]`)?.focus();
  }
</script>

{#snippet studioContent()}
  <div class="wcs-tabs" role="tablist" tabindex="-1" aria-label="World & Content Studio mode" data-testid="wcs-tabs" onkeydown={handleWcsTabKeydown}>
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === 'live'}
      class:on={activeTab === 'live'}
      data-testid="wcs-tab-live"
      onclick={() => (activeTab = 'live')}
    >
      Live Save
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === 'packs'}
      class:on={activeTab === 'packs'}
      data-testid="wcs-tab-packs"
      onclick={() => (activeTab = 'packs')}
    >
      Portable Packs
    </button>
    <button type="button" class="wcs-cta-link" data-testid="wcs-open-universe" onclick={() => (showUniverse = true)}>Universe Builder</button>
  </div>

  <div class="wcs-body">
    {#if activeTab === 'live'}
      {#if session.game}
        <WorldForgePanel />
      {:else}
        <section class="wcs-empty" role="status">
          <h3>No active save loaded</h3>
          <p>Start or load a life to spawn new locations, residents, and lore directly into that save.</p>
          <button type="button" class="wcs-cta" onclick={() => (activeTab = 'packs')}>Switch to Portable Packs</button>
        </section>
      {/if}
    {:else}
      <PackStudio embedded onClose={onClose ?? (() => {})} />
    {/if}
  </div>
{/snippet}

<svelte:window
  onkeydown={(e) => {
    if (embedded) return;
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      onClose?.();
    }
  }}
/>

{#if embedded}
  <section class="wcs-embedded" aria-label="World & Content Studio" data-testid="world-content-studio">
    {@render studioContent()}
  </section>
{:else}
  <div class="wcs-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose?.()}>
    <div class="wcs-modal" use:cycleDialogTab role="dialog" aria-modal="true" aria-label="World & Content Studio" data-testid="world-content-studio">
      <header class="wcs-head">
        <div>
          <h2>World &amp; Content Studio</h2>
          <p class="wcs-sub">Expand your live save or author portable JSON mod packs in one place.</p>
        </div>
        <button type="button" class="wcs-close" onclick={() => onClose?.()}>Close</button>
      </header>
      {@render studioContent()}
    </div>
  </div>
{/if}

{#if showUniverse}
  <UniverseBuilder onClose={() => (showUniverse = false)} />
{/if}

<style>
  .wcs-embedded {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }
  .wcs-cta-link {
    margin-inline-start: auto;
    border: 1px solid var(--sodium);
    background: color-mix(in srgb, var(--sodium) 14%, transparent);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.35rem 0.65rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .wcs-backdrop {
    position: fixed;
    inset: 0;
    background: var(--modal-backdrop);
    display: grid;
    place-items: center;
    padding: 0.85rem;
    z-index: var(--z-wizard);
  }
  .wcs-modal {
    width: min(62rem, 96vw);
    max-height: 92dvh;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--modal-shadow);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .wcs-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    padding: 0.9rem 1.2rem;
    border-bottom: 1px solid var(--line);
    background: var(--sunken);
  }
  .wcs-head h2 {
    margin: 0;
    font-size: var(--t-lg);
  }
  .wcs-sub {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .wcs-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    padding: 0.65rem 1.2rem;
    border-bottom: 1px solid var(--line);
    background: var(--sunken);
  }
  .wcs-embedded .wcs-tabs {
    padding: 0.4rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }
  .wcs-tabs button {
    min-height: 2.3rem;
    padding: 0.3rem 0.85rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .wcs-tabs button.on {
    background: var(--sodium);
    border-color: var(--sodium);
    color: var(--ink-on-accent);
  }
  .wcs-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.9rem 1.2rem 1.1rem;
    display: grid;
    gap: 0.75rem;
    align-content: start;
  }
  .wcs-embedded .wcs-body {
    padding: 0;
    overflow: visible;
  }
  .wcs-empty {
    border: 1px dashed var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    padding: 1.25rem;
    display: grid;
    justify-items: start;
    gap: 0.6rem;
  }
  .wcs-empty h3 {
    margin: 0;
    font-size: var(--t-md);
  }
  .wcs-empty p {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .wcs-close,
  .wcs-cta {
    min-height: 2.4rem;
    padding: 0.35rem 0.9rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .wcs-close {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .wcs-cta {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border: 1px solid var(--sodium);
  }
  @media (max-width: 680px) {
    .wcs-backdrop {
      padding: 0;
    }
    .wcs-modal {
      width: 100vw;
      height: 100dvh;
      max-height: 100dvh;
      border-radius: 0;
      border-inline: 0;
    }
    .wcs-head,
    .wcs-tabs,
    .wcs-body {
      padding-inline: 0.85rem;
    }
    .wcs-tabs {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
    }
    .wcs-tabs::-webkit-scrollbar {
      display: none;
    }
    .wcs-tabs button {
      flex: 0 0 auto;
      white-space: nowrap;
    }
  }
</style>
