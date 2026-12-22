<script lang="ts">
  import type { Rig3DCameraPreset } from '../../lib/rig3d';
  import type { Framing } from '../../lib/studio/framing';

  /** The shared Camera framing row (lib/studio/framing.ts), drawn under the viewport for every Studio host. */
  let {
    framings,
    cameraMode,
    onMatchCamera,
  }: {
    framings: readonly Framing[];
    cameraMode: Rig3DCameraPreset;
    onMatchCamera: (preset: Rig3DCameraPreset) => void;
  } = $props();
</script>

<div class="rig3d-bar frame-bar" role="group" aria-label="Camera framing">
  {#each framings as f (f.id)}
    <button type="button" class="mini-pill" class:on={cameraMode === f.id} aria-pressed={cameraMode === f.id} onclick={() => onMatchCamera(f.id)}>
      {f.label}
    </button>
  {/each}
</div>

<style>
  /* Moved with the framing row from StudioStage3D in the same order. */
  :global(.creator) .rig3d-bar {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  :global(.creator) .mini-pill {
    padding-inline: 0.28rem;
  }
  :global(.reviewing) .rig3d-bar {
    min-width: 0;
    max-width: 100%;
  }
  .rig3d-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
  }
  .frame-bar .mini-pill {
    min-height: 1.9rem;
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
  }
</style>
