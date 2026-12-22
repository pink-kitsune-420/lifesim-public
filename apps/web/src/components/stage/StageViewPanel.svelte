<script lang="ts">
  import type { Flat2DCadence, Flat2DFramingMode } from '../../lib/rig2d';
  import type { CadenceOverride } from '../../lib/presentation/motion-cadence';
  import type { RenderPassMode, Rig3DInspectionPass } from '../../lib/rig3d';
  import { angleSet, angleSetsFor, atView, type PresentationModeId } from '../../lib/presentation/modes';

  export type ViewAngle = 'front' | 'three-quarter' | 'side' | 'back-three-quarter' | 'back' | 'below' | 'above';
  // The Studio's inspection views come from the presentation registry's "studio" angle set.
  const studio = angleSet('studio')!;

  /**
   * Under the viewport: viewing angle and free camera, the 2D framing/cadence row, the multi-pass AI views and the
   * import/export tools. Camera math and exports stay in the stage; this panel only draws the controls.
   */
  let {
    flying,
    canFly,
    fly,
    leaveFlight,
    resetFlight,
    flightSteps,
    flightStep,
    yawDeg,
    pitchDeg,
    isFlat2D,
    presentation,
    goToView,
    snapAvailable = false,
    paired,
    imported,
    tailAsideAvailable,
    showTailAside,
    toggleTailAside,
    flat2DCadence,
    cadenceOverride = 'auto',
    cycleCadence,
    exportBusy,
    exportStatus,
    exportSpriteSheet2D,
    openSprites,
    openPolish2D,
    aiPolish2DAvailable = false,
    aiPolish2DStatus = 'none',
    importVrm,
    useBuiltIn,
    exportGlb,
    exportAiKit,
    exportVideoSeq,
    flightSpeed = $bindable(),
    autoSpin = $bindable(),
    viewExportOpen = $bindable(),
    flat2DTiltUnlocked = $bindable(),
    flat2DFraming = $bindable(),
    flat2DShowVitals = $bindable(),
    flat2DShowSkeleton = $bindable(),
    passMode = $bindable(),
    mobileToolsOpen = $bindable(),
    angleSetId = $bindable('studio'),
    snapToViews = $bindable(true),
    showAiPolish2D = $bindable(true),
    compareModesOpen = $bindable(false),
  }: {
    flying: boolean;
    canFly: boolean;
    fly: () => void;
    leaveFlight: () => void;
    resetFlight: () => void;
    flightSteps: readonly (readonly [string, number, number, number])[];
    flightStep: (step: readonly [string, number, number, number]) => void;
    yawDeg: number;
    pitchDeg: number;
    isFlat2D: boolean;
    presentation: PresentationModeId;
    goToView: (setId: string, viewId: string) => void;
    /** The 2D drawing keeps to set views; Snap lets the Studio turn that off to inspect any angle. */
    snapAvailable?: boolean;
    paired: boolean;
    imported: boolean;
    tailAsideAvailable: boolean;
    showTailAside: boolean;
    toggleTailAside: () => void;
    flat2DCadence: Flat2DCadence;
    cadenceOverride?: CadenceOverride;
    cycleCadence: () => void;
    exportBusy: string | null;
    exportStatus: string | null;
    exportSpriteSheet2D: (setId: string) => void;
    openSprites: () => void;
    openPolish2D?: () => void;
    aiPolish2DAvailable?: boolean;
    aiPolish2DStatus?: 'active' | 'fallback-angle' | 'fallback-clip' | 'off' | 'none';
    showAiPolish2D?: boolean;
    importVrm: (e: Event) => void;
    useBuiltIn: () => void;
    exportGlb: () => void;
    exportAiKit: () => void;
    exportVideoSeq: () => void;
    flightSpeed: number;
    autoSpin: boolean;
    viewExportOpen: boolean;
    flat2DTiltUnlocked: boolean;
    flat2DFraming: Flat2DFramingMode;
    flat2DShowVitals: boolean;
    flat2DShowSkeleton: boolean;
    passMode: RenderPassMode | Rig3DInspectionPass;
    mobileToolsOpen: boolean;
    angleSetId?: string;
    snapToViews?: boolean;
    compareModesOpen?: boolean;
  } = $props();
  let fileInputEl = $state<HTMLInputElement | null>(null);
  // Preview any angle set the current presentation mode offers. The Studio views are always available.
  const sets = $derived([studio, ...angleSetsFor(presentation).filter((s) => s.id !== 'studio')]);
  const activeSet = $derived(sets.find((s) => s.id === angleSetId) ?? studio);
</script>

<div class="rig3d-controls" class:tools-open={mobileToolsOpen}>
  <div class="rig3d-bar orbit-bar" role="group" aria-label="3D orbit angle">
    {#if flying}
      <button type="button" class="mini-pill on" onclick={leaveFlight}>Exit free cam</button>
      <button type="button" class="mini-pill" onclick={resetFlight}>Reset view</button>
      <select class="mini-pill" aria-label="Flight speed" bind:value={flightSpeed}>
        <option value={0.04}>Fine</option><option value={0.45}>Normal</option><option value={1.8}>Fast</option>
      </select>
      {#each flightSteps as step}
        <button type="button" class="mini-pill" onclick={() => flightStep(step)}>
          {step[0]}
        </button>
      {/each}
    {:else}
      {#if !paired && !imported}
        <button type="button" class="mini-pill accent" onclick={openSprites}>Sprites</button>
        <button
          type="button"
          class="mini-pill"
          class:on={compareModesOpen}
          data-compare-modes-toggle
          aria-pressed={compareModesOpen}
          title="Compare 3D, 2.5D Cel, 2D Puppet, and Sprites side by side"
          onclick={() => (compareModesOpen = !compareModesOpen)}
        >
          Compare
        </button>
      {/if}
      {#if canFly}<button type="button" class="mini-pill" onclick={fly}>Free cam</button>{/if}
      <select
        class="mini-pill"
        aria-label="Angle set"
        title={activeSet.description}
        value={activeSet.id}
        onchange={(e) => (angleSetId = e.currentTarget.value)}
      >
        {#each sets as s (s.id)}
          <option value={s.id}>{s.label}</option>
        {/each}
      </select>
      {#each activeSet.views as v (`${activeSet.id}:${v.id}`)}
        {#if !v.flatOnly || isFlat2D}
          <button
            type="button"
            class="mini-pill"
            class:on={atView(v, yawDeg, pitchDeg) && !autoSpin && (v.yawDeg !== undefined || !isFlat2D || flat2DTiltUnlocked)}
            title={v.title}
            data-view={v.id}
            onclick={() => goToView(activeSet.id, v.id)}
          >
            {v.label}
          </button>
        {/if}
      {/each}
      {#if snapAvailable}
        <button
          type="button"
          class="mini-pill"
          class:on={snapToViews}
          aria-pressed={snapToViews}
          title="Snap: after a turn the camera settles on the nearest view of this angle set, as the drawing appears in a game. Turn it off to inspect any angle."
          onclick={() => (snapToViews = !snapToViews)}
        >
          Snap
        </button>
      {/if}
      <button type="button" class="mini-pill" class:on={autoSpin} onclick={() => (autoSpin = !autoSpin)}>Spin</button>
      <button
        type="button"
        class="mini-pill"
        class:on={viewExportOpen}
        aria-expanded={viewExportOpen}
        onclick={() => (viewExportOpen = !viewExportOpen)}
      >
        {viewExportOpen ? 'View & Export ▴' : 'View & Export ▾'}
      </button>
      {#if isFlat2D}
        <button
          type="button"
          class="mini-pill"
          class:on={flat2DTiltUnlocked}
          title="Lock level horizon turntable or unlock vertical tilt in 2D mode"
          onclick={() => (flat2DTiltUnlocked = !flat2DTiltUnlocked)}
        >
          {flat2DTiltUnlocked ? 'Tilt: Free' : 'Tilt: Level'}
        </button>
      {/if}
    {/if}
  </div>

  {#if isFlat2D}
    <div class="rig3d-bar flat2d-bar" role="group" aria-label="2D framing">
      {#if isFlat2D}
        <button type="button" class="mini-pill" class:on={flat2DFraming === 'auto'} onclick={() => (flat2DFraming = 'auto')}>Full</button>
        <button type="button" class="mini-pill" class:on={flat2DFraming === 'vn-portrait'} onclick={() => (flat2DFraming = 'vn-portrait')}>
          VN Bust
        </button>
        <button type="button" class="mini-pill" class:on={flat2DFraming === 'chibi'} onclick={() => (flat2DFraming = 'chibi')}>Chibi</button>
        <button
          type="button"
          class="mini-pill"
          class:on={cadenceOverride !== 'auto' || flat2DCadence !== 'smooth'}
          data-cadence-btn
          title="Cycle motion cadence override (Auto from style / 60 / 24 / 12 FPS)"
          onclick={cycleCadence}
        >
          {cadenceOverride === 'auto'
            ? `Auto · ${flat2DCadence === 'smooth' ? '60 FPS' : flat2DCadence === '24fps' ? '24 FPS' : '12 FPS'}`
            : flat2DCadence === 'smooth'
              ? '60 FPS'
              : flat2DCadence === '24fps'
                ? '24 FPS'
                : '12 FPS'}
        </button>
        <button type="button" class="mini-pill" class:on={flat2DShowVitals} onclick={() => (flat2DShowVitals = !flat2DShowVitals)}>
          Vitals FX
        </button>
        {#if tailAsideAvailable}
          <button type="button" class="mini-pill" class:on={showTailAside} aria-pressed={showTailAside} onclick={toggleTailAside}>Tail aside</button>
        {/if}
        <button type="button" class="mini-pill" class:on={flat2DShowSkeleton} onclick={() => (flat2DShowSkeleton = !flat2DShowSkeleton)}>
          Bones
        </button>
        {#if !paired && !imported && openPolish2D}
          <button
            type="button"
            class="mini-pill accent"
            title="Open AI Polish controls for the current 2D angle set and clip"
            onclick={openPolish2D}
          >
            AI Polish
          </button>
        {/if}
        {#if !paired && !imported && aiPolish2DAvailable}
          <button
            type="button"
            class="mini-pill"
            class:on={showAiPolish2D && aiPolish2DStatus === 'active'}
            aria-pressed={showAiPolish2D}
            title={!showAiPolish2D
              ? 'Showing deterministic Original 2D rig — click to display cached AI-polished frames'
              : aiPolish2DStatus === 'active'
                ? 'Showing live AI-polished 2D frames — click to compare with Original'
                : aiPolish2DStatus === 'fallback-clip'
                  ? 'Live deterministic fallback: current pose/clip is unpolished'
                  : 'Live deterministic fallback: current camera angle is unpolished'}
            onclick={() => (showAiPolish2D = !showAiPolish2D)}
          >
            {!showAiPolish2D ? 'AI 2D: Original' : aiPolish2DStatus === 'active' ? 'AI 2D: Polished' : 'AI 2D: Fallback'}
          </button>
        {/if}
        {#if !paired}
          <button
            type="button"
            class="mini-pill accent"
            disabled={exportBusy !== null}
            title={activeSet.id === 'studio'
              ? 'Export transparent 5-angle 2D Turnaround Sprite Sheet PNG + JSON rig metadata ZIP'
              : `Export the ${activeSet.label} views (${activeSet.views.length}) as a transparent sprite sheet PNG + JSON frame data ZIP`}
            onclick={() => exportSpriteSheet2D(activeSet.id)}
          >
            {exportBusy === 'sheet2d' ? 'Baking…' : '2D Sheet ZIP'}
          </button>
        {/if}
      {/if}
    </div>
  {/if}
  {#if viewExportOpen || isFlat2D}
    {#if !paired}<div class="rig3d-bar pass-bar" role="group" aria-label="Multi-pass AI view">
        <button type="button" class="mini-pill" class:on={passMode === 'color'} onclick={() => (passMode = 'color')}>Anime</button>
        <button type="button" class="mini-pill" class:on={passMode === 'depth'} onclick={() => (passMode = 'depth')}>Depth</button>
        <button type="button" class="mini-pill" class:on={passMode === 'normal'} onclick={() => (passMode = 'normal')}>Normal</button>
        <button type="button" class="mini-pill" class:on={passMode === 'openpose'} onclick={() => (passMode = 'openpose')}>OpenPose</button>
        <button type="button" class="mini-pill" class:on={passMode === 'lineart'} onclick={() => (passMode = 'lineart')}>Lineart</button>
        <button
          type="button"
          class="mini-pill"
          class:on={passMode === 'zebra'}
          title="Reflection stripes: flat spots widen a stripe, dents pinch it, creases kink it"
          onclick={() => (passMode = 'zebra')}
        >
          Zebra
        </button>
        <button
          type="button"
          class="mini-pill"
          class:on={passMode === 'curvature'}
          title="Curvature: domed skin warm, dished skin blue, flat skin pale"
          onclick={() => (passMode = 'curvature')}
        >
          Curvature
        </button>
      </div>

      <div class="rig3d-bar export-bar" role="group" aria-label="Universal VRM and AI export tools">
        <input bind:this={fileInputEl} type="file" accept=".vrm,.glb" class="sr-file" onchange={importVrm} />
        <button type="button" class="mini-pill mobile-secondary-tool" onclick={() => fileInputEl?.click()}>Import .VRM</button>
        {#if imported}
          <button type="button" class="mini-pill" onclick={useBuiltIn}> Built-in 3D </button>
        {/if}
        <button type="button" class="mini-pill" disabled={exportBusy !== null} onclick={exportGlb}>Export .GLB</button>
        <button type="button" class="mini-pill accent mobile-secondary-tool" disabled={exportBusy !== null} onclick={exportAiKit}>
          {exportBusy === 'kit' ? 'Packing…' : 'AI Kit ZIP'}
        </button>
        <button type="button" class="mini-pill accent mobile-secondary-tool" disabled={exportBusy !== null} onclick={exportVideoSeq}>
          {exportBusy === 'seq' ? 'Capturing…' : 'Video Seq'}
        </button>
        <button
          type="button"
          class="mini-pill mobile-tools-btn"
          class:on={mobileToolsOpen}
          aria-expanded={mobileToolsOpen}
          onclick={() => (mobileToolsOpen = !mobileToolsOpen)}
        >
          {mobileToolsOpen ? 'Less ▴' : 'Tools ▾'}
        </button>
      </div>
      {#if exportStatus}
        <div class="rig3d-status">{exportStatus}</div>{/if}
    {/if}
  {/if}
</div>

<style>
  /* Moved with the panel from StudioStage3D in the same order; stage states (.creator, .reviewing, .sculpting) live on
     the stage element, hence :global for those ancestors. */
  @media (min-width: 821px) {
    :global(.creator) .rig3d-controls:not(.tools-open) .pass-bar,
    :global(.creator) .rig3d-controls:not(.tools-open) .mobile-secondary-tool {
      display: none;
    }
    :global(.creator) .mobile-tools-btn {
      display: block;
    }
  }
  :global(.creator) .rig3d-controls {
    padding: 0 0.2rem 0.25rem;
  }
  :global(.creator) .rig3d-bar {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  :global(.creator) .mini-pill {
    padding-inline: 0.28rem;
  }
  :global(.reviewing) .rig3d-controls,
  :global(.reviewing) .rig3d-bar {
    min-width: 0;
    max-width: 100%;
  }
  @media (max-width: 960px) {
    :global(.rig3d-stage.sculpting) .rig3d-controls {
      order: 2;
    }
  }
  .rig3d-controls {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .rig3d-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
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
  .mini-pill.accent {
    border-color: rgba(245, 185, 66, 0.45);
    color: #fbbf24;
  }
  .mini-pill:disabled {
    opacity: 0.55;
    cursor: progress;
  }
  .rig3d-status {
    font-size: 0.66rem;
    color: var(--muted, #9aa4b8);
    text-align: center;
  }
  .sr-file,
  .mobile-tools-btn {
    display: none;
  }
  @media (max-width: 820px) {
    .rig3d-bar {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 0.3rem;
      padding-bottom: 1px;
    }
    .rig3d-bar::-webkit-scrollbar {
      display: none;
    }
    .mini-pill {
      flex: 1 0 auto;
      min-height: 1.85rem;
      padding: 0.16rem 0.48rem;
      font-size: 0.7rem;
    }
    .mobile-tools-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .rig3d-controls:not(.tools-open) .pass-bar,
    .rig3d-controls:not(.tools-open) .mobile-secondary-tool {
      display: none;
    }
  }
</style>
