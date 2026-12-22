<script lang="ts">
  import type { CompareModeId, CompareModeSnapshot } from './stage-mode-compare';

  let {
    snapshots,
    activeMode,
    styleLabel,
    yawDeg,
    busy = false,
    onSelect,
    onRefresh,
    onClose,
  }: {
    snapshots: readonly CompareModeSnapshot[];
    activeMode: CompareModeId;
    styleLabel: string;
    yawDeg: number;
    busy?: boolean;
    onSelect: (id: CompareModeId) => void;
    onRefresh: () => void;
    onClose: () => void;
  } = $props();
</script>

<section
  class="mode-compare"
  aria-label="Multi-mode presentation comparison"
  data-compare-modes="open"
>
  <header class="compare-head">
    <div class="compare-title">
      <strong>Compare modes</strong>
      <span class="compare-meta">{styleLabel} · {Math.round((yawDeg + 360) % 360)}°</span>
    </div>
    <div class="compare-actions">
      <button type="button" class="cmp-btn" disabled={busy} onclick={onRefresh}>
        {busy ? 'Capturing…' : 'Refresh'}
      </button>
      <button type="button" class="cmp-btn" onclick={onClose}>Close</button>
    </div>
  </header>

  <div class="compare-grid">
    {#if snapshots.length === 0}
      <div class="compare-empty">Capturing 3D, 2.5D, 2D, and Sprite previews…</div>
    {:else}
      {#each snapshots as snap (snap.id)}
        <button
          type="button"
          class="compare-card"
          class:active={activeMode === snap.id}
          data-compare-mode={snap.id}
          aria-pressed={activeMode === snap.id}
          title={`Switch stage to ${snap.label}`}
          onclick={() => onSelect(snap.id)}
        >
          <div class="card-head">
            <span class="card-label">{snap.label}</span>
            {#if snap.fallback}
              <span class="card-fallback">{snap.fallback}</span>
            {/if}
          </div>
          <div class="card-frame">
            {#if snap.dataUrl}
              <img
                src={snap.dataUrl}
                alt={`${snap.label} preview of active character`}
                class:pixelated={snap.pixelated}
              />
            {:else}
              <span class="card-placeholder">—</span>
            {/if}
          </div>
        </button>
      {/each}
    {/if}
  </div>
</section>

<style>
  .mode-compare {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.45rem;
    border-radius: var(--r-md, 10px);
    border: 1px solid var(--line, #2a3144);
    background: rgba(14, 17, 26, 0.94);
    max-width: 100%;
    box-sizing: border-box;
    min-width: 0;
  }
  .compare-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .compare-title {
    display: inline-flex;
    align-items: baseline;
    gap: 0.45rem;
    font-size: 0.72rem;
    color: var(--paper, #f3efe6);
    min-width: 0;
  }
  .compare-meta {
    font-size: 0.64rem;
    color: var(--muted, #9aa4b8);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .compare-actions {
    display: inline-flex;
    gap: 0.28rem;
  }
  .cmp-btn {
    border: 1px solid var(--line, #2a3144);
    background: var(--raised, #191e2b);
    color: var(--paper, #f3efe6);
    border-radius: var(--r-sm, 6px);
    font: inherit;
    font-size: 0.64rem;
    font-weight: 650;
    padding: 0.14rem 0.44rem;
    cursor: pointer;
  }
  .cmp-btn:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  .compare-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.35rem;
    width: 100%;
    min-width: 0;
  }
  .compare-card {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    padding: 0.28rem;
    border-radius: var(--r-sm, 7px);
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: #141824;
    color: var(--paper, #f3efe6);
    font: inherit;
    cursor: pointer;
    text-align: left;
    min-width: 0;
    box-sizing: border-box;
  }
  .compare-card.active {
    border-color: var(--sodium, #f5b942);
    box-shadow: inset 0 0 0 1px rgba(245, 185, 66, 0.55);
  }
  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem;
    min-width: 0;
  }
  .card-label {
    font-size: 0.64rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .card-fallback {
    font-size: 0.56rem;
    color: #fbbf24;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .card-frame {
    position: relative;
    width: 100%;
    aspect-ratio: 3 / 4;
    background: #0e111a;
    border-radius: 5px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .card-frame img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .card-frame img.pixelated {
    image-rendering: pixelated;
    image-rendering: crisp-edges;
  }
  .card-placeholder {
    font-size: 0.72rem;
    color: var(--muted, #9aa4b8);
  }
  .compare-empty {
    grid-column: 1 / -1;
    padding: 0.75rem;
    text-align: center;
    font-size: 0.68rem;
    color: var(--muted, #9aa4b8);
  }
  @media (max-width: 719px) {
    .compare-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .card-frame {
      aspect-ratio: 4 / 3;
      max-height: 8.5rem;
    }
  }
  @media (max-width: 359px) {
    .compare-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
