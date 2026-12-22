<script lang="ts">
  export interface ProjectedLandmark {
    id: string;
    label: string;
    latin?: string;
    summary: string;
    sx: number;
    sy: number;
    ly: number;
    side: -1 | 1;
  }

  let {
    anatomyLabelMode,
    viewportW,
    viewportH,
    projectedLandmarks,
    hoveredLandmark,
    pointerHover,
  }: {
    anatomyLabelMode: 'off' | 'hover' | 'all';
    viewportW: number;
    viewportH: number;
    projectedLandmarks: readonly ProjectedLandmark[];
    hoveredLandmark: ProjectedLandmark | null;
    pointerHover: { x: number; y: number } | null;
  } = $props();
</script>

<div class="rig3d-landmark-overlay" aria-hidden="true">
  <svg class="rig3d-landmark-svg" viewBox={`0 0 ${viewportW} ${viewportH}`}>
    {#each projectedLandmarks as lm (lm.id)}
      {@const isHot = hoveredLandmark?.id === lm.id}
      {#if anatomyLabelMode === 'all'}
        {@const edgeX = lm.side < 0 ? 12 : viewportW - 12}
        <polyline
          points={`${lm.sx},${lm.sy} ${(lm.sx + edgeX) * 0.5},${lm.ly} ${edgeX},${lm.ly}`}
          fill="none"
          stroke="rgba(8,16,20,0.88)"
          stroke-width={isHot ? 4.0 : 3.2}
          opacity={hoveredLandmark && !isHot ? 0.35 : 0.95}
        />
        <polyline
          points={`${lm.sx},${lm.sy} ${(lm.sx + edgeX) * 0.5},${lm.ly} ${edgeX},${lm.ly}`}
          fill="none"
          stroke={isHot ? '#ffd695' : 'rgba(116,255,226,0.85)'}
          stroke-width={isHot ? 2.2 : 1.6}
          opacity={hoveredLandmark && !isHot ? 0.35 : 0.98}
        />
      {/if}
      {#if isHot || anatomyLabelMode === 'all' || pointerHover}
        <circle
          cx={lm.sx}
          cy={lm.sy}
          r={isHot ? 5.5 : anatomyLabelMode === 'hover' ? 4.0 : 3.4}
          fill={isHot ? '#ffd695' : 'rgba(116,255,226,0.88)'}
          stroke="rgba(8,16,20,0.92)"
          stroke-width="1.5"
        />
      {/if}
    {/each}
  </svg>
  {#if anatomyLabelMode === 'all'}
    {#each projectedLandmarks as lm (lm.id)}
      {@const isHot = hoveredLandmark?.id === lm.id}
      <div
        class="lm-pill"
        class:hot={isHot}
        class:dim={!!hoveredLandmark && !isHot}
        class:right={lm.side >= 0}
        style={`top:${lm.ly}px;${lm.side < 0 ? 'left:12px;' : 'right:12px;'}`}
      >
        {lm.label}
      </div>
    {/each}
  {/if}
  {#if hoveredLandmark}
    {@const tipLeft = hoveredLandmark.sx > viewportW * 0.55}
    <div
      class="lm-tooltip"
      style={`left:${Math.max(12, Math.min(viewportW - 262, tipLeft ? hoveredLandmark.sx - 258 : hoveredLandmark.sx + 16))}px;top:${Math.max(12, Math.min(viewportH - 96, hoveredLandmark.sy - 36))}px;`}
    >
      <strong>{hoveredLandmark.label}</strong>
      {#if hoveredLandmark.latin}<em>{hoveredLandmark.latin}</em>{/if}
      <span>{hoveredLandmark.summary}</span>
    </div>
  {/if}
</div>

<style>
  .rig3d-landmark-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    z-index: 3;
  }
  .rig3d-landmark-svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .lm-pill {
    position: absolute;
    transform: translateY(-50%);
    background: rgba(9, 17, 23, 0.94);
    border: 1px solid rgba(116, 255, 226, 0.65);
    color: #ffffff;
    border-radius: 6px;
    padding: 0.16rem 0.5rem;
    font-size: 0.76rem;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
    transition:
      opacity 0.12s,
      border-color 0.12s;
  }
  .lm-pill.hot {
    border-color: #ffd695;
    color: #ffd695;
    background: rgba(9, 17, 23, 0.98);
  }
  .lm-pill.dim {
    opacity: 0.38;
  }
  .lm-tooltip {
    position: absolute;
    width: 248px;
    background: rgba(9, 17, 23, 0.96);
    border: 1px solid rgba(255, 214, 149, 0.78);
    border-radius: 8px;
    padding: 0.52rem 0.68rem;
    display: grid;
    gap: 0.14rem;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.48);
  }
  .lm-tooltip strong {
    font-size: 0.82rem;
    color: #ffffff;
  }
  .lm-tooltip em {
    font-size: 0.74rem;
    color: #ffd695;
    font-style: italic;
  }
  .lm-tooltip span {
    font-size: 0.74rem;
    color: #d6e4e7;
    line-height: 1.36;
  }
</style>
