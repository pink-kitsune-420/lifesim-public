<script lang="ts">
  import type { Rig3DInspectionSettings } from '../../lib/rig3d';
  import StudioClothing from '../StudioClothing.svelte';
  import StudioSculpt from '../StudioSculpt.svelte';
  import type { Rig3DInstance } from '../../lib/rig3d';

  let {
    showDirectTools,
    editorRegistry,
    paletteDressState,
    stowedJacketStyle,
    topStyle,
    getRig,
    reviewMode,
    compact,
    paired,
    isFlat2D,
    touchToolMode,
    fluidTool,
    onToggleTouchMode,
    onFluidToolChange,
    inspection,
    onToggleInspection,
    playbackPaused,
    onPausePreview,
    hasReference,
    capturing,
    compareMessage,
    matchReference,
    clearReference,
    pinView,
    surfaceGesture,
    wardrobe = $bindable<StudioClothing | undefined>(),
    tool = $bindable<StudioSculpt | undefined>(),
    sculpting = $bindable(false),
    clothing = $bindable(false),
    fabricEnabled = $bindable(true),
    split = $bindable(50),
  }: {
    showDirectTools: boolean;
    editorRegistry?: unknown;
    paletteDressState?: string;
    stowedJacketStyle?: string;
    topStyle?: string;
    getRig: () => Rig3DInstance | null;
    reviewMode?: 'creator' | 'lab';
    compact: boolean;
    paired: boolean;
    isFlat2D: boolean;
    touchToolMode: boolean;
    fluidTool: 'emit' | 'lick' | 'wipe' | 'insert';
    onToggleTouchMode?: (active: boolean) => void;
    onFluidToolChange?: (tool: 'emit' | 'lick' | 'wipe' | 'insert') => void;
    inspection?: Rig3DInspectionSettings;
    onToggleInspection?: (key: 'cutaway' | 'xray') => void;
    playbackPaused?: boolean;
    onPausePreview?: () => void;
    hasReference: boolean;
    capturing: boolean;
    compareMessage: string;
    matchReference: () => void;
    clearReference: () => void;
    pinView: () => void;
    surfaceGesture: (id: number | null) => void;
    wardrobe?: StudioClothing;
    tool?: StudioSculpt;
    sculpting?: boolean;
    clothing?: boolean;
    fabricEnabled?: boolean;
    split?: number;
  } = $props();
</script>

{#if showDirectTools || (reviewMode && !compact && !paired)}
  <div class="stage-toolbar">
    {#if showDirectTools}
      {#key editorRegistry}
        <div class="direct-tools" class:wide={clothing}>
          {#if !clothing}<StudioSculpt bind:this={tool} bind:active={sculpting} gesture={surfaceGesture} />{/if}
          {#if !sculpting && (paletteDressState ?? 'clothed') === 'clothed'}
            <StudioClothing
              bind:this={wardrobe}
              bind:active={clothing}
              bind:fabricEnabled
              motion={() => getRig()?.garments}
              currentRig={getRig}
              style={stowedJacketStyle ?? topStyle}
            />
          {/if}
        </div>
      {/key}
    {/if}
    {#if reviewMode && !compact && !paired}
      <div class="compare-bar" role="group" aria-label="Stage mode and quick inspection">
        {#if !isFlat2D && onToggleTouchMode}
          <button
            type="button"
            class="mini-pill"
            class:on={touchToolMode}
            aria-pressed={touchToolMode}
            onclick={() => onToggleTouchMode(!touchToolMode)}
            title="Direct click and drag fluid or touch interaction on 3D mesh"
          >
            Touch / Fluid
          </button>
          {#if touchToolMode && onFluidToolChange}
            {#each [['emit', 'Emit'], ['lick', 'Lick'], ['wipe', 'Wipe'], ['insert', 'Insert']] as [tid, tlabel]}
              <button
                type="button"
                class="mini-pill"
                class:on={fluidTool === tid}
                aria-pressed={fluidTool === tid}
                onclick={() => onFluidToolChange(tid as 'emit' | 'lick' | 'wipe' | 'insert')}
              >
                {tlabel}
              </button>
            {/each}
          {/if}
        {/if}
        {#if reviewMode === 'lab' && onToggleInspection}
          <button
            type="button"
            class="mini-pill"
            class:on={!!inspection?.xray}
            aria-pressed={!!inspection?.xray}
            onclick={() => onToggleInspection('xray')}
          >
            X-Ray
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={!!inspection?.cutaway}
            aria-pressed={!!inspection?.cutaway}
            onclick={() => onToggleInspection('cutaway')}
          >
            Cutaway
          </button>
        {/if}
        {#if onPausePreview}
          <button type="button" class="mini-pill" class:on={playbackPaused} onclick={onPausePreview}>
            {playbackPaused ? 'Resume motion' : 'Pause motion'}
          </button>
        {/if}
        {#if hasReference}
          <button type="button" class="mini-pill" onclick={matchReference}>Match view</button>
          <button type="button" class="mini-pill" onclick={clearReference}>Clear pin</button>
        {:else}
          <button
            type="button"
            class="mini-pill pin"
            onclick={pinView}
            disabled={capturing}
            title="Freeze an image for a local before and after comparison"
          >
            <svg width="14" height="14" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.6" fill="none" aria-hidden="true">
              <rect x="2" y="3" width="16" height="14" rx="3" /><path d="M10 3v14M5 7h2M5 10h2M5 13h2" />
            </svg>
            {capturing ? 'Pinning…' : 'Pin view'}
          </button>
        {/if}
        {#if hasReference}
          <label class="split-control">Pinned<input aria-label="Comparison split" type="range" min="0" max="100" bind:value={split} />Live</label>
        {/if}
      </div>
      {#if compareMessage}<small role="status">{compareMessage}</small>{/if}
    {/if}
  </div>
{/if}

<style>
  .compare-bar,
  .split-control,
  .mini-pill.pin {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .compare-bar {
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 0.78rem;
    min-width: 0;
  }
  .compare-bar .mini-pill {
    flex: 0 0 auto;
    font-size: 0.78rem;
    min-height: 2rem;
    padding: 0.3rem 0.65rem;
    background: var(--sunken);
    color: var(--paper);
  }
  .compare-bar .pin {
    color: var(--sodium);
    border-color: color-mix(in srgb, var(--sodium) 45%, var(--line));
    justify-content: center;
  }
  .split-control {
    flex: 1 1 12rem;
    min-width: 0;
  }
  .split-control input {
    flex: 1;
    min-width: 0;
    accent-color: var(--sodium);
    width: 4rem;
  }
  :global(.creator) .compare-bar {
    padding: 0.2rem 0.25rem 0;
  }
  :global(.creator) .compare-bar .mini-pill {
    flex: 1;
    padding-inline: 0.28rem;
  }
  @media (max-width: 960px) {
    :global(.rig3d-stage.sculpting) .compare-bar {
      order: 1;
    }
  }
  .stage-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
  }
  .direct-tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    min-width: 0;
  }
  :global(.rig3d-stage.sculpting) .direct-tools,
  .direct-tools.wide {
    flex: 1 1 100%;
  }
  :global(.rig3d-stage.sculpting) .direct-tools :global(> :only-child) {
    width: 100%;
  }
  .mini-pill {
    flex: 1 1 auto;
    min-height: 1.7rem;
    padding: 0.14rem 0.36rem;
    border-radius: var(--r-sm, 6px);
    border: 1px solid var(--line, #2a3144);
    background: var(--raised, #191e2b);
    color: var(--muted, #9aa4b8);
    font: inherit;
    font-size: 0.67rem;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .mini-pill.on {
    border-color: var(--sodium, #f5b942);
    background: var(--sodium-dim, rgba(245, 185, 66, 0.15));
    color: var(--paper, #f3efe6);
  }
  .mini-pill:disabled {
    opacity: 0.55;
    cursor: progress;
  }
</style>
