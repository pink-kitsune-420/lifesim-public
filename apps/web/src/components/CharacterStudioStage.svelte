<script lang="ts">
  import { BUILTIN_POSES, type EditionWearMode, type RigPalette } from '@lifesim/bundled';
  import PoseRigCanvas from './PoseRigCanvas.svelte';

  export type StudioViewMode = 'full' | 'upper' | 'lower' | 'portrait' | 'ai';
  export type StudioPoseId = 'squat-stand' | 'flow-inhale' | 'combat-guard' | 'sit-couch-relax';

  let {
    name,
    liveRigPalette,
    previewView,
    previewPose,
    previewWear,
    portrait,
    extraWearModes,
    activeAddonLabel,
    bodySummary,
    onViewChange,
    onPoseChange,
    onWearChange,
    onRandomizeLook,
    onJumpToStyle,
  }: {
    name: string;
    liveRigPalette: RigPalette;
    previewView: StudioViewMode;
    previewPose: StudioPoseId;
    previewWear: string;
    portrait: string;
    extraWearModes: readonly EditionWearMode[];
    activeAddonLabel?: string | null;
    bodySummary: string;
    onViewChange: (v: StudioViewMode) => void;
    onPoseChange: (p: StudioPoseId) => void;
    onWearChange: (w: string) => void;
    onRandomizeLook: () => void;
    onJumpToStyle: () => void;
  } = $props();

  let mobileExpanded = $state(false);
</script>

<aside class="studio-stage" class:mobile-expanded={mobileExpanded} aria-label="Live character studio preview">
  <div class="studio-mobile-bar">
    <span class="studio-mobile-title">{name.trim() || 'Alex'} · Live Preview</span>
    <button type="button" class="ghost mini-btn" aria-expanded={mobileExpanded} onclick={() => (mobileExpanded = !mobileExpanded)}>
      {mobileExpanded ? 'Compact Preview ▴' : 'Expand Preview ▾'}
    </button>
  </div>
  <div class="studio-canvas-frame">
    {#if previewView === 'ai' && portrait}
      <img class="studio-ai-img" src={portrait} alt="Uploaded or AI portrait" />
    {:else}
      <PoseRigCanvas
        palette={liveRigPalette}
        pose={BUILTIN_POSES[previewPose]}
        prop="none"
        studioMode={true}
        cameraMode={previewView === 'portrait' ? 'bust' : previewView === 'upper' ? 'upper' : previewView === 'lower' ? 'lower' : 'full'}
        accent="var(--warn)"
        theater={true}
        playerLabel={`${name.trim() || 'Alex'} · ${previewView === 'portrait' ? 'Portrait' : previewView === 'upper' ? 'Upper' : previewView === 'lower' ? 'Lower' : 'Full Body'}`}
      />
    {/if}
  </div>
  <div class="studio-toolbar">
    <div class="seg-row" role="group" aria-label="Studio camera view">
      <button type="button" class="seg-btn" class:on={previewView === 'full'} onclick={() => onViewChange('full')}>Full Body</button>
      <button type="button" class="seg-btn" class:on={previewView === 'upper'} onclick={() => onViewChange('upper')}>Upper</button>
      <button type="button" class="seg-btn" class:on={previewView === 'lower'} onclick={() => onViewChange('lower')}>Lower</button>
      <button type="button" class="seg-btn" class:on={previewView === 'portrait'} onclick={() => onViewChange('portrait')}>Portrait</button>
      {#if portrait}
        <button type="button" class="seg-btn" class:on={previewView === 'ai'} onclick={() => onViewChange('ai')}>AI / Photo</button>
      {/if}
    </div>
    <div class="seg-row" role="group" aria-label="Studio preview pose">
      <button type="button" class="seg-btn" class:on={previewPose === 'squat-stand'} onclick={() => onPoseChange('squat-stand')}>Stand</button>
      <button type="button" class="seg-btn" class:on={previewPose === 'flow-inhale'} onclick={() => onPoseChange('flow-inhale')}>Open</button>
      <button type="button" class="seg-btn" class:on={previewPose === 'combat-guard'} onclick={() => onPoseChange('combat-guard')}>Active</button>
      <button type="button" class="seg-btn" class:on={previewPose === 'sit-couch-relax'} onclick={() => onPoseChange('sit-couch-relax')}>Sit</button>
    </div>
    <div class="seg-row" role="group" aria-label="Studio wear mode">
      <button type="button" class="seg-btn" class:on={previewWear === 'casual'} onclick={() => onWearChange('casual')}>Outfit</button>
      <button type="button" class="seg-btn" class:on={previewWear === 'athletic'} onclick={() => onWearChange('athletic')}>Athletic</button>
      <button type="button" class="seg-btn" class:on={previewWear === 'basewear'} onclick={() => onWearChange('basewear')}>Basewear</button>
      {#each extraWearModes as wm (wm.id)}
        <button type="button" class="seg-btn" class:on={previewWear === wm.id} onclick={() => onWearChange(wm.id)}>{wm.label}</button>
      {/each}
    </div>
    <div class="studio-foot-bar">
      <button type="button" class="ghost mini-btn" onclick={onRandomizeLook}>Randomize Look</button>
      <button type="button" class="ghost mini-btn" onclick={onJumpToStyle}>Body &amp; Anatomy →</button>
    </div>
  </div>
  <p class="studio-caption">
    {activeAddonLabel ? `${activeAddonLabel} · ` : ''}{bodySummary}
  </p>
</aside>

<style>
  .studio-stage {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.85rem;
    background: linear-gradient(180deg, var(--panel), var(--sunken));
    border-right: 1px solid var(--line);
    min-width: 0;
    overflow-y: auto;
  }
  .studio-mobile-bar {
    display: none;
  }
  .studio-canvas-frame {
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--stage-bg);
    overflow: hidden;
    display: grid;
    place-items: center;
  }
  .studio-ai-img {
    width: 100%;
    max-height: 18.5rem;
    object-fit: cover;
    display: block;
  }
  .studio-toolbar {
    display: grid;
    gap: 0.42rem;
  }
  .seg-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .seg-btn {
    flex: 1;
    min-width: 3.4rem;
    min-height: 2rem;
    padding: 0.2rem 0.45rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font: inherit;
    font-size: 0.72rem;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .seg-btn.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
    color: var(--paper);
  }
  .studio-foot-bar {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    justify-content: space-between;
  }
  .studio-caption {
    margin: 0;
    font-size: 0.72rem;
    color: var(--muted);
    text-align: center;
  }
  .ghost {
    min-height: 2.5rem;
    padding: 0.4rem 0.9rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 650;
    cursor: pointer;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .mini-btn {
    min-height: 2rem;
    padding: 0.22rem 0.65rem;
    font-size: var(--t-xs);
  }
  @media (max-width: 820px) {
    .studio-stage {
      flex: none;
      padding: 0.55rem 0.75rem;
      gap: 0.4rem;
      border-right: none;
      border-bottom: 1px solid var(--line);
      overflow: visible;
    }
    .studio-mobile-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .studio-mobile-title {
      font-size: var(--t-xs);
      font-weight: 700;
      color: var(--paper);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .studio-canvas-frame :global(svg),
    .studio-ai-img {
      max-height: 7.5rem;
    }
    .studio-stage.mobile-expanded .studio-canvas-frame :global(svg),
    .studio-stage.mobile-expanded .studio-ai-img {
      max-height: 13.5rem;
    }
    .studio-stage:not(.mobile-expanded) {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 5rem;
      align-items: center;
    }
    .studio-stage:not(.mobile-expanded) .studio-mobile-bar {
      flex-wrap: wrap;
      justify-content: flex-start;
    }
    .studio-stage:not(.mobile-expanded) .studio-canvas-frame {
      height: 4.5rem;
    }
    .studio-stage:not(.mobile-expanded) .studio-canvas-frame :global(svg) {
      width: 100%;
      height: 4.5rem;
    }
    .studio-stage.mobile-expanded {
      max-height: 38dvh;
      overflow-y: auto;
    }
    .studio-stage.mobile-expanded .studio-canvas-frame {
      flex: none;
      height: 7rem;
    }
    .studio-stage:not(.mobile-expanded) .studio-toolbar,
    .studio-stage:not(.mobile-expanded) .studio-foot-bar,
    .studio-stage:not(.mobile-expanded) .studio-caption {
      display: none;
    }
    .seg-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .seg-row::-webkit-scrollbar {
      display: none;
    }
    .seg-btn {
      flex: 0 0 auto;
      min-height: 2.25rem;
    }
  }
</style>
