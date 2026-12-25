<script lang="ts">
  import { FLAT_2D_STYLE_OPTIONS, type Flat2DRenderStyle } from '../../lib/rig3d';
  import FigurePicker from '../FigurePicker.svelte';
  import { MOTION_CADENCE_OPTIONS, type CadenceOverride, type MotionCadenceId } from '../../lib/presentation/motion-cadence';

  /**
   * The viewport overlay: what the view shows (badge), presentation 3D / 2.5D / 2D, the Look menu (unified RenderStyle
   * profile + shader + motion cadence), touch drag mode, Section and Labels, plus the zoom/pan pad and gesture hint.
   */
  let {
    badge,
    hint,
    compact,
    reviewMode,
    imported,
    isFlat2D,
    illustrated,
    labelsAvailable,
    anatomyLabelMode,
    cycleLabels,
    art,
    artChoices,
    chooseArt,
    styleDefaultCadence = '24fps',
    focused,
    clearFocus,
    nudgeZoom,
    nudgePan,
    nudgePanX,
    resetOrbit,
    touchNavMode = $bindable(),
    sectionOpen = $bindable(),
    rendererKind = $bindable(),
    lookOpen = $bindable(),
    flat2DStyle = $bindable(),
    cadenceOverride = $bindable('auto'),
  }: {
    badge: string;
    hint: string;
    compact: boolean;
    reviewMode?: 'creator' | 'lab';
    imported: boolean;
    isFlat2D: boolean;
    illustrated: boolean;
    labelsAvailable: boolean;
    anatomyLabelMode: 'off' | 'hover' | 'all';
    cycleLabels: () => void;
    art: { id: string; label: string };
    artChoices: readonly { id: string; label: string }[];
    chooseArt: (id: string) => void;
    styleDefaultCadence?: MotionCadenceId;
    focused: boolean;
    clearFocus: () => void;
    nudgeZoom: (factor: number) => void;
    nudgePan: (dir: 1 | -1) => void;
    nudgePanX: (dir: 1 | -1) => void;
    resetOrbit: () => void;
    touchNavMode: 'orbit' | 'pan';
    sectionOpen: boolean;
    rendererKind: '3d' | '2d' | 'drawing';
    lookOpen: boolean;
    flat2DStyle: Flat2DRenderStyle;
    cadenceOverride?: CadenceOverride;
  } = $props();

  const autoCadenceLabel = $derived(
    styleDefaultCadence === '12fps' ? 'Auto (12 FPS)' : styleDefaultCadence === '24fps' ? 'Auto (24 FPS)' : 'Auto (Smooth)',
  );
</script>

<div class="rig3d-hud-top">
  <span class="hud-badge">{badge}</span>
  <div class="hud-actions">
    <button
      type="button"
      class="hud-btn"
      class:on={touchNavMode === 'pan'}
      aria-pressed={touchNavMode === 'pan'}
      onclick={() => (touchNavMode = touchNavMode === 'orbit' ? 'pan' : 'orbit')}
      title="Switch drag between Orbit (rotate) and Pan (move)"
    >
      {touchNavMode === 'orbit' ? 'Touch: Orbit' : 'Touch: Pan'}
    </button>
    {#if reviewMode && !imported}
      <button
        type="button"
        class="hud-btn"
        class:on={sectionOpen}
        aria-pressed={sectionOpen}
        onclick={() => (sectionOpen = !sectionOpen)}
        title="Inspect the opening and contact depth"
      >
        Section
      </button>
    {/if}
    {#if labelsAvailable}
      <button
        type="button"
        class="hud-btn"
        class:on={anatomyLabelMode !== 'off'}
        aria-pressed={anatomyLabelMode !== 'off'}
        onclick={cycleLabels}
        title="Cycle on-anatomy reference labels: Off / Hover / All"
      >
        {anatomyLabelMode === 'off' ? 'Labels: Off' : anatomyLabelMode === 'hover' ? 'Labels: Hover' : 'Labels: All'}
      </button>
    {/if}
    <div class="hud-seg" role="group" aria-label="Render mode">
      <button
        type="button"
        class="hud-btn"
        class:on={!isFlat2D}
        aria-pressed={!isFlat2D}
        onclick={() => (rendererKind = '3d')}
        title="Interactive 3D perspective studio"
      >
        3D
      </button>
      <button
        type="button"
        class="hud-btn"
        class:on={isFlat2D && !illustrated}
        aria-pressed={isFlat2D && !illustrated}
        onclick={() => (rendererKind = '2d')}
        title="2.5D Flat-Anime orthographic cel view"
      >
        2.5D
      </button>
      {#if !imported}
        <button
          type="button"
          class="hud-btn"
          class:on={illustrated}
          aria-pressed={illustrated}
          onclick={() => (rendererKind = 'drawing')}
          title="Illustrated 2D puppet with live joints and contacts"
        >
          2D
        </button>
      {/if}
    </div>
    <details class="look-menu" bind:open={lookOpen}>
      <summary class="hud-btn" class:on={lookOpen} title="Art style and shader for this view">Look</summary>
      <div class="look-pop" role="group" aria-label="Look">
        <label>
          <span>Art style</span>
          <select aria-label="Art style" value={art.id} onchange={(e) => chooseArt(e.currentTarget.value)}>
            {#each artChoices as st (st.id)}<option value={st.id}>{st.label}</option>{/each}
          </select>
        </label>
        <FigurePicker />
        <label>
          <span>Shader</span>
          <select
            aria-label="Viewport shader"
            title="Auto follows the art style; override with a cel, halftone, watercolor or pixel shader in 3D or 2D"
            bind:value={flat2DStyle}
          >
            {#each FLAT_2D_STYLE_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Motion cadence</span>
          <select
            aria-label="Motion cadence"
            title="Auto follows the active style's cadence; override with Smooth, 24 FPS, or 12 FPS"
            bind:value={cadenceOverride}
          >
            {#each MOTION_CADENCE_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.id === 'auto' ? autoCadenceLabel : opt.label}</option>
            {/each}
          </select>
        </label>
        <small>
          {flat2DStyle === 'auto' ? `Shader follows the art style (${art.label}).` : `Shader overrides ${art.label} in this view.`}
          {cadenceOverride === 'auto' ? ` Cadence: ${autoCadenceLabel}.` : ` Cadence override active.`}
          The art style is saved with your life.
        </small>
        {#if flat2DStyle !== 'auto'}
          <button type="button" class="hud-btn" onclick={() => (flat2DStyle = 'auto')}>Reset shader to Auto</button>
        {/if}
        {#if cadenceOverride !== 'auto'}
          <button type="button" class="hud-btn" onclick={() => (cadenceOverride = 'auto')}>Reset cadence to Auto</button>
        {/if}
      </div>
    </details>
  </div>
</div>
{#if !compact}
  <div class="rig3d-pan" role="group" aria-label="Camera controls">
    <button type="button" class="hud-btn pan-btn" aria-label="Zoom in" title="Zoom in (+)" onclick={() => nudgeZoom(1.25)}>+</button>
    <button type="button" class="hud-btn pan-btn" aria-label="Zoom out" title="Zoom out (−)" onclick={() => nudgeZoom(1 / 1.25)}>−</button>
    <button type="button" class="hud-btn pan-btn" aria-label="Move camera up" title="Move up (Shift+↑)" onclick={() => nudgePan(1)}> ▲ </button>
    <div class="pan-row">
      <button type="button" class="hud-btn pan-btn" aria-label="Move camera left" title="Move left (Shift+←)" onclick={() => nudgePanX(-1)}>
        ◀
      </button>
      <button type="button" class="hud-btn pan-btn" aria-label="Move camera right" title="Move right (Shift+→)" onclick={() => nudgePanX(1)}>
        ▶
      </button>
    </div>
    <button type="button" class="hud-btn pan-btn" aria-label="Move camera down" title="Move down (Shift+↓)" onclick={() => nudgePan(-1)}> ▼ </button>
    <button type="button" class="hud-btn pan-btn" aria-label="Reset camera" title="Reset view (0)" onclick={resetOrbit}>⟲</button>
  </div>
  {#if focused}
    <button type="button" class="hud-btn focus-chip" title="Orbit the framing preset again" onclick={clearFocus}> Focused · clear </button>
  {/if}
  <div class="rig3d-hud-hint">
    {hint}
  </div>
{/if}

<style>
  /* Moved with the HUD from StudioStage3D in the same order; stage states (.creator, .compact, .reviewing) live on the
     stage element, hence :global for those ancestors. */
  :global(.creator) .rig3d-hud-hint,
  :global(.creator.compact) .hud-badge,
  :global(.creator.compact) .hud-actions > button:first-child {
    display: none;
  }
  :global(.creator) .rig3d-pan {
    top: 56%;
  }
  :global(.creator) .pan-btn {
    width: 1.75rem;
    min-height: 1.75rem;
  }
  @container (height < 280px) {
    :global(.reviewing) .rig3d-pan {
      top: 56%;
    }
    :global(.reviewing) .rig3d-pan .pan-row,
    :global(.reviewing) .rig3d-pan .pan-btn:nth-child(3),
    :global(.reviewing) .rig3d-pan .pan-btn:nth-child(5),
    :global(.reviewing) .rig3d-hud-hint {
      display: none;
    }
  }
  .hud-actions {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }
  .rig3d-hud-top {
    position: absolute;
    top: 0.4rem;
    left: 0.45rem;
    right: 0.45rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    pointer-events: none;
  }
  .hud-badge {
    background: rgba(11, 13, 20, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    padding: 0.14rem 0.5rem;
    font-size: 0.68rem;
    color: #e5e7eb;
    max-width: 75%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hud-btn {
    pointer-events: auto;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(15, 19, 30, 0.86);
    color: #f3efe6;
    border-radius: 6px;
    font: inherit;
    font-size: 0.66rem;
    font-weight: 700;
    padding: 0.15rem 0.45rem;
    cursor: pointer;
  }
  .rig3d-pan {
    position: absolute;
    right: 0.45rem;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
  }
  .pan-btn {
    width: 2.1rem;
    min-height: 2.1rem;
    padding: 0;
    font-size: 0.72rem;
    border-radius: 999px;
  }
  .pan-row {
    display: flex;
    gap: 0.3rem;
  }
  .focus-chip {
    position: absolute;
    top: 2.4rem;
    left: 0.5rem;
    font-size: 0.68rem;
    padding: 0.15rem 0.55rem;
  }
  :global(.rig3d-stage.compact) .rig3d-pan {
    display: none;
  }
  .hud-btn.on {
    border-color: var(--sodium, #f5b942);
    background: rgba(245, 185, 66, 0.24);
    color: #fff6e0;
  }
  .hud-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    pointer-events: auto;
  }
  .hud-actions {
    flex-shrink: 0;
  }
  .hud-seg {
    display: inline-flex;
    align-items: center;
    padding: 1px;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(11, 14, 24, 0.88);
  }
  .hud-seg .hud-btn {
    border: none;
    background: transparent;
    border-radius: 5px;
    padding: 0.13rem 0.44rem;
  }
  .hud-seg .hud-btn.on {
    background: rgba(245, 185, 66, 0.28);
    color: #fde68a;
    box-shadow: inset 0 0 0 1px rgba(245, 185, 66, 0.72);
  }
  .rig3d-hud-hint {
    position: absolute;
    bottom: 0.32rem;
    left: 50%;
    transform: translateX(-50%);
    font-size: 0.64rem;
    color: rgba(226, 232, 240, 0.68);
    background: rgba(11, 13, 20, 0.52);
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    pointer-events: none;
    white-space: nowrap;
    max-width: calc(100% - 1rem);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .look-menu {
    position: relative;
  }
  .look-menu > summary {
    list-style: none;
  }
  .look-menu > summary::-webkit-details-marker {
    display: none;
  }
  .look-menu > summary::after {
    content: ' ▾';
  }
  .look-pop {
    position: absolute;
    z-index: 30;
    top: calc(100% + 0.3rem);
    right: 0;
    display: grid;
    gap: 0.45rem;
    width: 14rem;
    padding: 0.55rem;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 0.6rem;
    background: rgba(11, 14, 24, 0.96);
    box-shadow: 0 8px 24px #0009;
    font-size: 0.72rem;
    color: #e5e7eb;
  }
  .look-pop label {
    display: grid;
    gap: 0.2rem;
  }
  .look-pop select {
    font: inherit;
    padding: 0.3rem;
    border-radius: 0.4rem;
    background: #111827;
    color: #f3efe6;
    border: 1px solid rgba(255, 255, 255, 0.2);
  }
  .look-pop small {
    opacity: 0.75;
    line-height: 1.35;
  }
  @media (max-width: 640px), (max-height: 450px) {
    :global(.rig3d-stage:not(.compact)) .rig3d-hud-top {
      position: relative;
      top: auto;
      left: auto;
      right: auto;
      order: -1;
      flex: 0 0 auto;
      z-index: 20;
      padding: 0.18rem 0.24rem;
      background: rgba(11, 13, 20, 0.96);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      pointer-events: auto;
    }
    .rig3d-hud-top {
      top: 0.16rem;
      left: 0.2rem;
      right: 0.2rem;
      flex-direction: column;
      align-items: stretch;
      row-gap: 0.16rem;
    }
    .rig3d-pan {
      top: 62%;
    }
    .hud-badge {
      align-self: flex-start;
      max-width: 100%;
      font-size: 0.6rem;
      line-height: 1.15;
      padding: 0.1rem 0.36rem;
    }
    .hud-btn {
      font-size: 0.64rem;
      line-height: 1.15;
      min-height: 36px;
      padding: 0.18rem 0.44rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      white-space: nowrap;
    }
    .hud-actions {
      pointer-events: auto;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      margin-left: 0;
      max-width: 100%;
      gap: 0.18rem;
      padding-bottom: 1px;
    }
    .hud-actions::-webkit-scrollbar {
      display: none;
    }
  }
</style>
