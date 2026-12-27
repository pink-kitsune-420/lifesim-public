<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { perfProfiler, type PerfSnapshot } from '../lib/perf-profiler';
  import { perfPresets, type PerformancePreset } from '../lib/perf-presets';

  let expanded = $state(false);
  let snap = $state<PerfSnapshot>(perfProfiler.snapshot());
  let preset = $state<PerformancePreset>(perfPresets.preset);
  let copyNote = $state('');
  let sparkEl: HTMLCanvasElement | undefined = $state();

  const unsubPerf = perfProfiler.subscribe(() => {
    snap = perfProfiler.snapshot();
    drawSparkline();
  });
  const unsubPreset = perfPresets.subscribe(() => {
    preset = perfPresets.preset;
  });

  onMount(() => {
    drawSparkline();
  });

  onDestroy(() => {
    unsubPerf();
    unsubPreset();
  });

  function drawSparkline() {
    if (!sparkEl) return;
    const ctx = sparkEl.getContext('2d');
    if (!ctx) return;
    const w = sparkEl.width;
    const h = sparkEl.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, 0, w, h);

    const maxScale = Math.max(40, ...snap.historyMs, 35);
    const yAt = (ms: number) => h - Math.min(h - 2, (ms / maxScale) * (h - 4)) - 1;

    // Reference lines: 16.7ms (60 FPS) and 33.3ms (30 FPS)
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, yAt(16.7));
    ctx.lineTo(w, yAt(16.7));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, yAt(33.3));
    ctx.lineTo(w, yAt(33.3));
    ctx.stroke();
    ctx.setLineDash([]);

    const hist = snap.historyMs;
    if (!hist.length) return;
    const barW = w / 120;
    const offset = Math.max(0, 120 - hist.length);
    for (let i = 0; i < hist.length; i++) {
      const ms = hist[i]!;
      const x = (offset + i) * barW;
      const y = yAt(ms);
      ctx.fillStyle = ms <= 16.7 ? '#34d399' : ms <= 33.3 ? '#fbbf24' : '#fb7185';
      ctx.fillRect(x, y, Math.max(1.2, barW - 0.5), h - y);
    }
  }

  async function copyJson() {
    const text = perfProfiler.exportReportJson();
    try {
      await navigator.clipboard.writeText(text);
      copyNote = 'Copied!';
    } catch {
      copyNote = 'Ready in window.lifesim.perf';
    }
    setTimeout(() => (copyNote = ''), 1800);
  }

  const cacheHitPct = (hits: number, misses: number) => {
    const total = hits + misses;
    return total > 0 ? `${Math.round((hits / total) * 100)}%` : '—';
  };
  const topPhases = $derived(snap.phases.slice(0, 2));
</script>

<aside class="perf-hud" class:expanded data-testid="perf-overlay" aria-label="Live performance profiler">
  <div class="perf-head">
    <button type="button" class="pill-main" data-testid="perf-overlay-expand" onclick={() => (expanded = !expanded)}>
      <span class="fps" class:ok={snap.fps >= 55} class:warn={snap.fps >= 30 && snap.fps < 55} class:bad={snap.fps > 0 && snap.fps < 30}>
        {snap.fps > 0 ? Math.round(snap.fps) : '—'} FPS
      </span>
      <span class="ms">{snap.avgMs.toFixed(1)} ms</span>
      <span class="meta">p95 {snap.p95Ms.toFixed(1)}</span>
      {#if !expanded && topPhases.length}
        <span class="top-inline">
          {topPhases.map((p) => `${p.phase} ${p.avgMs.toFixed(1)}ms`).join(' · ')}
        </span>
      {/if}
      <span class="chev">{expanded ? '▾' : '▸'}</span>
    </button>
    <button type="button" class="icon-btn" title="Close profiler (F3)" aria-label="Close profiler" onclick={() => perfProfiler.setEnabled(false)}>
      ×
    </button>
  </div>

  {#if expanded}
    <div class="perf-body">
      <div class="summary-grid">
        <div><span>Mode</span><strong>{snap.mode.toUpperCase()}</strong></div>
        <div><span>1% Low</span><strong>{snap.low1PctFps > 0 ? `${Math.round(snap.low1PctFps)} fps` : '—'}</strong></div>
        <div><span>p50 / p99</span><strong>{snap.p50Ms.toFixed(1)} / {snap.p99Ms.toFixed(1)}</strong></div>
        <div><span>Peak</span><strong>{snap.peakMs.toFixed(1)} ms</strong></div>
        <div><span>&gt;16.7 / &gt;33.3</span><strong>{snap.hitches16} / {snap.hitches33}</strong></div>
        <div><span>Heap</span><strong>{snap.counters.jsHeapMB > 0 ? `${snap.counters.jsHeapMB} MB` : 'n/a'}</strong></div>
      </div>

      <canvas class="spark" width={316} height={58} bind:this={sparkEl}></canvas>

      <div class="section">
        <div class="sec-title">Cycle Breakdown (avg / p95 / %)</div>
        {#if snap.phases.length === 0}
          <p class="empty">Waiting for frames…</p>
        {:else}
          <div class="phase-list">
            {#each snap.phases as p (p.phase)}
              <div class="phase-row">
                <span class="p-name">{p.phase}</span>
                <div class="p-bar-wrap">
                  <div class="p-bar" style:width="{Math.max(2, Math.min(100, p.pct))}%"></div>
                </div>
                <span class="p-val">{p.avgMs.toFixed(2)}ms · {p.pct.toFixed(0)}%</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <div class="section">
        <div class="sec-title">Scene, Culling &amp; Cache</div>
        <div class="counters-grid">
          {#if snap.mode === '3d'}
            <div><span>Draw calls</span><strong>{snap.counters.rendererCalls}</strong></div>
            <div><span>Triangles</span><strong>{snap.counters.rendererTriangles.toLocaleString()}</strong></div>
            <div><span>Geom / Tex</span><strong>{snap.counters.rendererGeometries} / {snap.counters.rendererTextures}</strong></div>
            <div><span>Near / Split</span><strong>{snap.counters.nearMeshes} / {snap.counters.splitQuads}</strong></div>
            <div><span>Actors vis/cull</span><strong>{snap.counters.actorsVisible} / {snap.counters.actorsCulled}</strong></div>
            <div><span>Chunks</span><strong>{snap.counters.chunksLoaded}</strong></div>
          {:else}
            <div><span>Objs drawn/cull</span><strong>{snap.counters.objectsDrawn} / {snap.counters.objectsCulled}</strong></div>
            <div><span>Layers sorted</span><strong>{snap.counters.layersSorted}</strong></div>
            <div><span>Order cache</span><strong>{cacheHitPct(snap.counters.orderCacheHits, snap.counters.orderCacheMisses)}</strong></div>
            <div><span>NPC cache</span><strong>{cacheHitPct(snap.counters.actorCacheHits, snap.counters.actorCacheMisses)}</strong></div>
            <div><span>Chunks</span><strong>{snap.counters.chunksLoaded}</strong></div>
            <div><span>Grid cells</span><strong>{snap.counters.spatialCellsChecked}</strong></div>
          {/if}
        </div>
      </div>

      <div class="section">
        <div class="sec-title">Performance Preset</div>
        <div class="preset-row" role="group" aria-label="Performance preset">
          {#each ['auto', 'high', 'balanced', 'low'] as p (p)}
            <button
              type="button"
              class="chip"
              class:active={preset === p}
              aria-pressed={preset === p}
              onclick={() => perfPresets.setPreset(p as PerformancePreset)}
            >
              {p}
            </button>
          {/each}
        </div>
      </div>

      <div class="actions">
        <button type="button" class="btn" onclick={() => perfProfiler.setPaused(!snap.paused)}>
          {snap.paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" class="btn" class:recording={snap.tracing} onclick={() => perfProfiler.startTrace(5000)}>
          {snap.tracing ? `Tracing ${(snap.traceRemainingMs / 1000).toFixed(1)}s` : 'Record 5s'}
        </button>
        <button type="button" class="btn" onclick={() => void copyJson()}>{copyNote || 'Copy JSON'}</button>
        <button type="button" class="btn" onclick={() => perfProfiler.reset()}>Reset</button>
      </div>
    </div>
  {/if}
</aside>

<style>
  .perf-hud {
    position: fixed;
    top: 5.95rem;
    right: 0.65rem;
    z-index: 950;
    background: rgba(11, 15, 25, 0.88);
    color: #e2e8f0;
    border: 1px solid rgba(148, 163, 184, 0.35);
    border-radius: 10px;
    font:
      600 11px/1.25 ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    backdrop-filter: blur(8px);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
    max-width: min(350px, calc(100vw - 1.3rem));
  }
  .perf-hud.expanded {
    width: 360px;
  }
  .perf-head {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.28rem 0.42rem;
  }
  .pill-main {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    padding: 0.1rem 0.2rem;
    cursor: pointer;
    text-align: left;
  }
  .fps {
    font-weight: 800;
    color: #cbd5e1;
  }
  .fps.ok {
    color: #34d399;
  }
  .fps.warn {
    color: #fbbf24;
  }
  .fps.bad {
    color: #fb7185;
  }
  .ms,
  .meta,
  .top-inline {
    color: #cbd5e1;
    white-space: nowrap;
  }
  .meta {
    opacity: 0.78;
  }
  .top-inline {
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0.85;
    max-width: 170px;
  }
  .chev {
    margin-left: auto;
    opacity: 0.7;
  }
  .icon-btn {
    border: 0;
    background: transparent;
    color: #94a3b8;
    font-size: 14px;
    line-height: 1;
    padding: 0.1rem 0.3rem;
    cursor: pointer;
  }
  .icon-btn:hover {
    color: #f8fafc;
  }
  .perf-body {
    display: grid;
    gap: 0.48rem;
    padding: 0.38rem 0.55rem 0.55rem;
    border-top: 1px solid rgba(148, 163, 184, 0.2);
  }
  .summary-grid,
  .counters-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.28rem 0.42rem;
  }
  .summary-grid div,
  .counters-grid div {
    display: grid;
    gap: 1px;
  }
  .summary-grid span,
  .counters-grid span {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #94a3b8;
  }
  .summary-grid strong,
  .counters-grid strong {
    font-size: 10.5px;
    color: #f8fafc;
  }
  .spark {
    width: 100%;
    height: 58px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    display: block;
  }
  .section {
    display: grid;
    gap: 0.26rem;
  }
  .sec-title {
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #94a3b8;
  }
  .empty {
    margin: 0;
    color: #94a3b8;
    font-size: 10px;
  }
  .phase-list {
    display: grid;
    gap: 0.18rem;
    max-height: 150px;
    overflow-y: auto;
  }
  .phase-row {
    display: grid;
    grid-template-columns: 116px 1fr 82px;
    align-items: center;
    gap: 0.35rem;
    font-size: 10px;
  }
  .p-name {
    color: #e2e8f0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .p-bar-wrap {
    height: 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }
  .p-bar {
    height: 100%;
    background: linear-gradient(90deg, #38bdf8, #fbbf24);
  }
  .p-val {
    text-align: right;
    color: #cbd5e1;
    white-space: nowrap;
  }
  .preset-row,
  .actions {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
  }
  .chip,
  .btn {
    border: 1px solid rgba(148, 163, 184, 0.3);
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.07);
    color: #e2e8f0;
    font: inherit;
    font-size: 10px;
    padding: 0.18rem 0.48rem;
    cursor: pointer;
    text-transform: capitalize;
  }
  .chip.active {
    background: rgba(56, 189, 248, 0.25);
    border-color: rgba(56, 189, 248, 0.7);
    color: #f8fafc;
  }
  .btn.recording {
    background: rgba(244, 63, 94, 0.26);
    border-color: rgba(244, 63, 94, 0.65);
    color: #ffe4e6;
  }
</style>
