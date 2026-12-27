// Zero-DOM, zero-RNG performance profiler & cycle-breakdown tracker.
// Fast no-op when disabled so normal gameplay incurs near-zero overhead.

export type PerfPhase =
  | 'sim.step'
  | 'sim.street'
  | 'sim.interactables'
  | 'world.chunkBuild'
  | '2d.ground'
  | '2d.cutaway'
  | '2d.sort'
  | '2d.world'
  | '2d.actors'
  | '2d.post'
  | '3d.rigs'
  | '3d.street'
  | '3d.reveal'
  | '3d.movers'
  | '3d.flatPass'
  | '3d.render';

export interface PerfCounters {
  rendererCalls: number;
  rendererTriangles: number;
  rendererGeometries: number;
  rendererTextures: number;
  chunksLoaded: number;
  nearMeshes: number;
  splitQuads: number;
  actorsVisible: number;
  actorsCulled: number;
  layersSorted: number;
  objectsScanned: number;
  objectsDrawn: number;
  objectsCulled: number;
  orderCacheHits: number;
  orderCacheMisses: number;
  actorCacheHits: number;
  actorCacheMisses: number;
  spatialCellsChecked: number;
  shadowUpdates: number;
  shadowSkips: number;
  jsHeapMB: number;
}

export interface PerfPhaseSummary {
  phase: PerfPhase;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  pct: number;
}

export interface PerfSnapshot {
  enabled: boolean;
  paused: boolean;
  mode: '2d' | '3d' | 'idle';
  sampleCount: number;
  fps: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  low1PctFps: number;
  peakMs: number;
  hitches16: number;
  hitches33: number;
  historyMs: number[];
  phases: PerfPhaseSummary[];
  counters: PerfCounters;
  tracing: boolean;
  traceRemainingMs: number;
}

export interface PerfTraceReport {
  capturedAt: string;
  durationMs: number;
  mode: '2d' | '3d' | 'idle';
  frames: number;
  fps: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  low1PctFps: number;
  peakMs: number;
  hitches16: number;
  hitches33: number;
  phases: PerfPhaseSummary[];
  counters: PerfCounters;
}

interface FrameSample {
  totalMs: number;
  dtMs: number;
  phases: Partial<Record<PerfPhase, number>>;
}

const HISTORY_CAP = 240;
const SPARK_CAP = 120;
const NOTIFY_INTERVAL_MS = 250;

function emptyCounters(): PerfCounters {
  return {
    rendererCalls: 0,
    rendererTriangles: 0,
    rendererGeometries: 0,
    rendererTextures: 0,
    chunksLoaded: 0,
    nearMeshes: 0,
    splitQuads: 0,
    actorsVisible: 0,
    actorsCulled: 0,
    layersSorted: 0,
    objectsScanned: 0,
    objectsDrawn: 0,
    objectsCulled: 0,
    orderCacheHits: 0,
    orderCacheMisses: 0,
    actorCacheHits: 0,
    actorCacheMisses: 0,
    spatialCellsChecked: 0,
    shadowUpdates: 0,
    shadowSkips: 0,
    jsHeapMB: 0,
  };
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx]!;
}

function readHeapMB(): number {
  const mem = (globalThis as { performance?: { memory?: { usedJSHeapSize?: number } } }).performance?.memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return 0;
  return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
}

function summarizeSamples(
  samples: readonly FrameSample[],
  peakMs: number,
  mode: '2d' | '3d' | 'idle',
  counters: PerfCounters,
): Omit<PerfSnapshot, 'enabled' | 'paused' | 'tracing' | 'traceRemainingMs'> {
  const n = samples.length;
  if (!n) {
    return {
      mode,
      sampleCount: 0,
      fps: 0,
      avgMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      low1PctFps: 0,
      peakMs,
      hitches16: 0,
      hitches33: 0,
      historyMs: [],
      phases: [],
      counters: { ...counters },
    };
  }
  const totals: number[] = [];
  let sumTotal = 0;
  let sumDt = 0;
  let hitches16 = 0;
  let hitches33 = 0;
  const phaseBuckets = new Map<PerfPhase, number[]>();

  for (const s of samples) {
    totals.push(s.totalMs);
    sumTotal += s.totalMs;
    sumDt += s.dtMs > 0 ? s.dtMs : s.totalMs;
    if (s.totalMs > 16.7) hitches16++;
    if (s.totalMs > 33.3) hitches33++;
    for (const [k, v] of Object.entries(s.phases) as [PerfPhase, number][]) {
      if (v === undefined) continue;
      let list = phaseBuckets.get(k);
      if (!list) phaseBuckets.set(k, (list = []));
      list.push(v);
    }
  }
  totals.sort((a, b) => a - b);
  const avgMs = sumTotal / n;
  const p50Ms = percentile(totals, 0.5);
  const p95Ms = percentile(totals, 0.95);
  const p99Ms = percentile(totals, 0.99);
  const avgDt = sumDt / n;
  const fps = avgDt > 0.001 ? Math.min(240, 1000 / avgDt) : 0;
  const low1PctFps = p99Ms > 0.001 ? Math.min(240, 1000 / p99Ms) : 0;

  const phases: PerfPhaseSummary[] = [];
  for (const [phase, vals] of phaseBuckets) {
    vals.sort((a, b) => a - b);
    const pSum = vals.reduce((acc, v) => acc + v, 0);
    const pAvg = pSum / n;
    const pP95 = percentile(vals, 0.95);
    const pMax = vals[vals.length - 1] ?? 0;
    const pct = avgMs > 0.001 ? Math.min(100, (pAvg / avgMs) * 100) : 0;
    phases.push({ phase, avgMs: pAvg, p95Ms: pP95, maxMs: pMax, pct });
  }
  phases.sort((a, b) => b.avgMs - a.avgMs);

  const historyMs = samples.slice(Math.max(0, n - SPARK_CAP)).map((s) => s.totalMs);
  return {
    mode,
    sampleCount: n,
    fps,
    avgMs,
    p50Ms,
    p95Ms,
    p99Ms,
    low1PctFps,
    peakMs,
    hitches16,
    hitches33,
    historyMs,
    phases,
    counters: { ...counters },
  };
}

export class PerfProfiler {
  enabled = false;
  paused = false;
  mode: '2d' | '3d' | 'idle' = 'idle';
  private samples: FrameSample[] = [];
  private activePhases: Partial<Record<PerfPhase, number>> = {};
  private counters: PerfCounters = emptyCounters();
  private frameCounters = emptyCounters();
  private frameStartedAt = 0;
  private peakMs = 0;
  private listeners = new Set<() => void>();
  private lastNotifyMs = 0;
  private traceSamples: FrameSample[] | null = null;
  private traceEndsAt = 0;
  private traceStartedAt = 0;
  private lastReport: PerfTraceReport | null = null;

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(force = false): void {
    if (!this.listeners.size) return;
    const t = nowMs();
    if (!force && t - this.lastNotifyMs < NOTIFY_INTERVAL_MS) return;
    this.lastNotifyMs = t;
    for (const fn of this.listeners) fn();
  }

  setEnabled(next: boolean): void {
    if (this.enabled === next) return;
    this.enabled = next;
    if (!next) {
      this.activePhases = {};
      this.frameStartedAt = 0;
      this.traceSamples = null;
      this.traceEndsAt = 0;
    }
    this.notify(true);
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  setPaused(next: boolean): void {
    if (this.paused === next) return;
    this.paused = next;
    this.notify(true);
  }

  reset(): void {
    this.samples = [];
    this.peakMs = 0;
    this.activePhases = {};
    this.counters = emptyCounters();
    this.frameCounters = emptyCounters();
    this.notify(true);
  }

  beginFrame(mode: '2d' | '3d'): void {
    if (!this.enabled || this.paused) return;
    this.mode = mode;
    this.frameStartedAt = nowMs();
    this.activePhases = {};
    this.frameCounters = emptyCounters();
  }

  begin(phase: PerfPhase): number {
    if (!this.enabled || this.paused) return 0;
    void phase;
    return nowMs();
  }

  end(phase: PerfPhase, t0: number): void {
    if (t0 === 0 || !this.enabled || this.paused) return;
    const dt = nowMs() - t0;
    if (dt >= 0) this.activePhases[phase] = (this.activePhases[phase] ?? 0) + dt;
  }

  count<K extends keyof PerfCounters>(key: K, delta = 1): void {
    if (!this.enabled || this.paused) return;
    this.frameCounters[key] += delta;
  }

  setCounter<K extends keyof PerfCounters>(key: K, value: number): void {
    if (!this.enabled || this.paused) return;
    this.frameCounters[key] = value;
  }

  endFrame(dtMs: number, explicitTotalMs?: number): void {
    if (!this.enabled || this.paused) return;
    const t = nowMs();
    const totalMs = explicitTotalMs !== undefined ? explicitTotalMs : this.frameStartedAt > 0 ? t - this.frameStartedAt : 0;
    this.frameStartedAt = 0;
    if (totalMs > this.peakMs) this.peakMs = totalMs;

    const sample: FrameSample = {
      totalMs,
      dtMs,
      phases: this.activePhases,
    };
    this.activePhases = {};
    this.samples.push(sample);
    if (this.samples.length > HISTORY_CAP) this.samples.shift();

    this.frameCounters.jsHeapMB = readHeapMB();
    this.counters = this.frameCounters;

    if (this.traceSamples) {
      this.traceSamples.push(sample);
      if (t >= this.traceEndsAt) this.finishTrace();
    }
    this.notify(false);
  }

  startTrace(durationMs = 5000): void {
    if (!this.enabled) this.enabled = true;
    this.paused = false;
    const t = nowMs();
    this.traceSamples = [];
    this.traceStartedAt = t;
    this.traceEndsAt = t + Math.max(250, durationMs);
    this.lastReport = null;
    this.notify(true);
  }

  finishTrace(): PerfTraceReport | null {
    if (!this.traceSamples) return this.lastReport;
    const t = nowMs();
    const durationMs = Math.max(1, t - this.traceStartedAt);
    const tracePeak = this.traceSamples.reduce((m, s) => Math.max(m, s.totalMs), 0);
    const summary = summarizeSamples(this.traceSamples, tracePeak, this.mode, this.counters);
    this.lastReport = {
      capturedAt: new Date().toISOString(),
      durationMs,
      mode: summary.mode,
      frames: summary.sampleCount,
      fps: summary.fps,
      avgMs: summary.avgMs,
      p50Ms: summary.p50Ms,
      p95Ms: summary.p95Ms,
      p99Ms: summary.p99Ms,
      low1PctFps: summary.low1PctFps,
      peakMs: summary.peakMs,
      hitches16: summary.hitches16,
      hitches33: summary.hitches33,
      phases: summary.phases,
      counters: summary.counters,
    };
    this.traceSamples = null;
    this.traceEndsAt = 0;
    this.notify(true);
    return this.lastReport;
  }

  getLastTrace(): PerfTraceReport | null {
    return this.lastReport;
  }

  snapshot(): PerfSnapshot {
    const t = nowMs();
    const summary = summarizeSamples(this.samples, this.peakMs, this.mode, this.counters);
    return {
      enabled: this.enabled,
      paused: this.paused,
      ...summary,
      tracing: !!this.traceSamples,
      traceRemainingMs: this.traceSamples ? Math.max(0, this.traceEndsAt - t) : 0,
    };
  }

  exportReportJson(): string {
    const payload = this.lastReport ?? this.snapshot();
    return JSON.stringify(payload, null, 2);
  }
}

export const perfProfiler = new PerfProfiler();
