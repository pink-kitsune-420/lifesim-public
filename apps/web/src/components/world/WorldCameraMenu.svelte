<script lang="ts">
  import type { Snippet } from 'svelte';
  import { session } from '../../lib/session.svelte';
  import { WORLD_VIEW_MODES, isMultiplayerSupportedMode, ui } from '../../lib/ui.svelte';

  let {
    open = $bindable(false),
    toggleTestId,
    panelTestId,
    choreoActiveLabel = null,
    onStopChoreo,
    showStudioTools = false,
    directorOpen = false,
    mpConnected = false,
    onOpenTvStudio,
    onToggleDirector,
    onQuickExportGlb,
    onOpenCreatorExport,
    onStageIn2DStudio,
    onStageInSceneStudio,
    children,
  }: {
    open?: boolean;
    toggleTestId: string;
    panelTestId?: string;
    choreoActiveLabel?: string | null;
    onStopChoreo?: () => void;
    showStudioTools?: boolean;
    directorOpen?: boolean;
    mpConnected?: boolean;
    onOpenTvStudio?: () => void;
    onToggleDirector?: () => void;
    onQuickExportGlb?: () => void;
    onOpenCreatorExport?: () => void;
    onStageIn2DStudio?: () => void;
    onStageInSceneStudio?: () => void;
    children: Snippet;
  } = $props();

  let wrapEl: HTMLDivElement | undefined = $state();
  const mpAllowed = $derived(isMultiplayerSupportedMode(ui.worldViewMode) || session.multiplayerMirror);

  function close() {
    open = false;
  }

  function onDocPointerDown(e: PointerEvent) {
    if (!open) return;
    if (wrapEl && !wrapEl.contains(e.target as Node)) close();
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && open) {
      if (
        ui.pop ||
        ui.pause ||
        ui.deviceOpen ||
        ui.stage ||
        ui.multiplayerOpen ||
        document.querySelector('dialog:modal, [role="dialog"][aria-modal="true"]')
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }
</script>

<svelte:document onpointerdown={onDocPointerDown} />
<svelte:window onkeydowncapture={onWindowKey} />

<div class="wcm-wrap" bind:this={wrapEl}>
  <div class="wcm-bar">
    {#if choreoActiveLabel && onStopChoreo}
      <button type="button" class="wcm-stop" data-world-choreo-stop onclick={onStopChoreo}>
        End: {choreoActiveLabel}
      </button>
    {/if}
    <div class="wcm-pill">
      <button
        type="button"
        class="wcm-btn"
        class:active={open}
        aria-haspopup="true"
        aria-expanded={open}
        data-testid={toggleTestId}
        data-camera-menu-toggle
        onclick={() => (open = !open)}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
        <span>Camera</span>
      </button>
      <button
        type="button"
        class="wcm-btn"
        class:active={ui.stageDrawer === 'map'}
        aria-pressed={ui.stageDrawer === 'map'}
        data-testid="world-hud-map-btn"
        onclick={() => {
          close();
          ui.toggleStageDrawer('map');
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
          <line x1="9" y1="3" x2="9" y2="18" />
          <line x1="15" y1="6" x2="15" y2="21" />
        </svg>
        <span>Map</span>
      </button>
    </div>
  </div>

  {#if open}
    <div class="wcm-pop" role="dialog" aria-label="Camera & Display" data-testid={panelTestId}>
      <div class="wcm-head">
        <strong>Camera &amp; Display</strong>
        <button type="button" class="wcm-close" aria-label="Close camera and display menu" onclick={close}>×</button>
      </div>

      <div class="wcm-section">
        <span class="wcm-label">View Mode</span>
        <div class="wcm-grid" role="group" aria-label="Camera menu view mode">
          {#each WORLD_VIEW_MODES.filter((v) => ui.views.includes(v.id)) as m (m.id)}
            {@const mpBlocked = session.multiplayerMirror && !session.shared && !isMultiplayerSupportedMode(m.id)}
            <button
              type="button"
              class="wcm-chip"
              class:active={ui.worldViewMode === m.id}
              aria-pressed={ui.worldViewMode === m.id}
              disabled={mpBlocked}
              title={mpBlocked ? 'Leave Multiplayer to switch to turn-based mode' : m.label}
              onclick={() => {
                if (mpBlocked) return;
                ui.setWorldViewMode(m.id);
                close();
              }}
            >
              {m.shortLabel || m.label}
            </button>
          {/each}
        </div>
      </div>

      <div class="wcm-body">
        {@render children()}
      </div>

      {#if showStudioTools || onStageIn2DStudio || onStageInSceneStudio}
        <details class="wcm-studio" data-testid="world-studio-tools">
          <summary>Studio &amp; Director Tools</summary>
          <div class="wcm-studio-grid">
            {#if onOpenTvStudio}
              <button
                type="button"
                class="wcm-chip"
                data-testid="world-tv-studio-btn"
                onclick={() => {
                  close();
                  onOpenTvStudio();
                }}
              >
                TV / Studio
              </button>
            {/if}
            {#if onToggleDirector}
              <button
                type="button"
                class="wcm-chip"
                class:active={directorOpen}
                data-testid="world-director-toggle"
                onclick={() => {
                  close();
                  onToggleDirector();
                }}
              >
                {directorOpen ? 'Close Director' : 'Director'}
              </button>
            {/if}
            {#if onQuickExportGlb}
              <button
                type="button"
                class="wcm-chip"
                data-testid="world-quick-export-glb-btn"
                onclick={() => {
                  close();
                  onQuickExportGlb();
                }}
              >
                Export Scene (.glb)
              </button>
            {/if}
            {#if onOpenCreatorExport}
              <button
                type="button"
                class="wcm-chip"
                data-testid="world-creator-export-btn"
                onclick={() => {
                  close();
                  onOpenCreatorExport();
                }}
              >
                Creator Export Studio…
              </button>
            {/if}
            {#if onStageIn2DStudio}
              <button
                type="button"
                class="wcm-chip"
                data-testid="world-stage-2d-studio-btn"
                onclick={() => {
                  close();
                  onStageIn2DStudio();
                }}
              >
                Stage Here (2D Studio)
              </button>
            {/if}
            {#if onStageInSceneStudio}
              <button
                type="button"
                class="wcm-chip"
                data-testid="world-stage-3d-studio-btn"
                onclick={() => {
                  close();
                  onStageInSceneStudio();
                }}
              >
                Stage Here (3D Studio)
              </button>
            {/if}
            <button
              type="button"
              class="wcm-chip"
              data-testid="world-creator-hub-btn"
              onclick={() => {
                close();
                window.location.hash = '#creator-studio';
              }}
            >
              Creator Hub
            </button>
            {#if mpAllowed}
              <button
                type="button"
                class="wcm-chip"
                onclick={() => {
                  close();
                  ui.openMultiplayer();
                }}
              >
                {mpConnected ? 'MP Connected' : 'Multiplayer'}
              </button>
            {/if}
          </div>
        </details>
      {/if}
    </div>
  {/if}
</div>

<style>
  .wcm-wrap {
    position: relative;
    flex: none;
    pointer-events: auto;
    z-index: var(--z-pop);
  }
  .wcm-bar {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .wcm-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.14rem;
    padding: 0.2rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-pill-shadow);
  }
  .wcm-btn,
  .wcm-stop {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    min-height: 32px;
    padding: 0.18rem 0.62rem;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: transparent;
    color: var(--paper);
    font-size: 0.76rem;
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease,
      color 0.14s ease;
  }
  .wcm-stop {
    border-color: var(--glass-border-accent);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-pill-shadow);
    color: var(--sodium);
  }
  .wcm-btn:hover,
  .wcm-stop:hover {
    background: var(--glass-bg-hover);
    border-color: var(--glass-border);
  }
  .wcm-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .wcm-pop {
    position: absolute;
    top: calc(100% + 0.38rem);
    right: 0;
    width: min(21.5rem, calc(100vw - 1rem));
    max-height: min(74dvh, 34rem);
    overflow-y: auto;
    padding: 0.62rem;
    border-radius: var(--r-lg);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    box-shadow: var(--glass-shadow);
    display: flex;
    flex-direction: column;
    gap: 0.56rem;
    z-index: var(--z-pop);
  }
  .wcm-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-bottom: 0.36rem;
    border-bottom: 1px solid var(--glass-border);
    font-size: 0.82rem;
  }
  .wcm-close {
    width: 28px;
    height: 28px;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 1rem;
    line-height: 1;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
  }
  .wcm-close:hover {
    background: var(--glass-bg-hover);
    color: var(--paper);
  }
  .wcm-section {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }
  .wcm-label {
    font-size: 0.68rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .wcm-grid,
  .wcm-studio-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.24rem;
  }
  .wcm-body {
    display: flex;
    flex-direction: column;
    gap: 0.52rem;
  }
  .wcm-body :global(.wcm-section) {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }
  .wcm-body :global(.wcm-label) {
    font-size: 0.68rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .wcm-body :global(.wcm-row) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.24rem;
  }
  .wcm-body :global(.wcm-select) {
    min-height: 30px;
    padding: 0.2rem 0.48rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--glass-border);
    background: color-mix(in srgb, var(--sunken) 85%, transparent);
    color: var(--paper);
    font-size: 0.72rem;
    cursor: pointer;
  }
  .wcm-body :global(.wcm-chip),
  .wcm-chip {
    min-height: 30px;
    padding: 0.2rem 0.52rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.05);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease;
  }
  .wcm-body :global(.wcm-chip:hover:enabled),
  .wcm-chip:hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .wcm-body :global(.wcm-chip.active),
  .wcm-chip.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .wcm-studio {
    border-top: 1px solid var(--glass-border);
    padding-top: 0.42rem;
  }
  .wcm-studio summary {
    cursor: pointer;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--muted);
    padding: 0.12rem 0;
    user-select: none;
  }
  .wcm-studio summary:hover {
    color: var(--paper);
  }
  .wcm-studio-grid {
    margin-top: 0.36rem;
  }
  @media (max-width: 640px) {
    .wcm-btn,
    .wcm-stop {
      min-height: var(--hud-touch-mobile);
      padding: 0.2rem 0.56rem;
    }
    .wcm-pop {
      max-height: min(68dvh, 30rem);
    }
  }
  @media (pointer: coarse) {
    .wcm-btn,
    .wcm-stop,
    .wcm-close,
    .wcm-chip,
    .wcm-body :global(.wcm-chip),
    .wcm-body :global(.wcm-select) {
      min-height: 44px;
      min-width: 44px;
    }
  }
</style>
