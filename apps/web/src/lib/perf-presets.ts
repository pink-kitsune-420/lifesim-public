// Persisted Performance Presets controlling DPR, 3D interior promotion distance, NPC caps, shadows, and caching.
// Pure TS, zero game.rng mutation, safe in Node/Vitest environments.

export type PerformancePreset = 'auto' | 'high' | 'balanced' | 'low';

export interface PerfProfile {
  id: PerformancePreset;
  label: string;
  maxDpr: number;
  lodNearM: number;
  maxPeople: number;
  shadowSize: number;
  weatherScale: number;
  cacheIdle2DActors: boolean;
}

export const PERF_PRESET_STORAGE_KEY = 'lifesim.perfPreset.v1';

export const PERF_PROFILES: Record<Exclude<PerformancePreset, 'auto'>, PerfProfile> = {
  high: {
    id: 'high',
    label: 'High',
    maxDpr: 2,
    lodNearM: 22,
    maxPeople: 18,
    shadowSize: 1024,
    weatherScale: 1.0,
    cacheIdle2DActors: true,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    maxDpr: 1.5,
    lodNearM: 14,
    maxPeople: 12,
    shadowSize: 512,
    weatherScale: 0.7,
    cacheIdle2DActors: true,
  },
  low: {
    id: 'low',
    label: 'Low',
    maxDpr: 1,
    lodNearM: 10,
    maxPeople: 6,
    shadowSize: 0,
    weatherScale: 0.35,
    cacheIdle2DActors: true,
  },
};

export function resolvePerfProfile(preset: PerformancePreset): PerfProfile {
  if (preset === 'high' || preset === 'low' || preset === 'balanced') return PERF_PROFILES[preset];
  return PERF_PROFILES.balanced;
}

export function loadPerfPreset(): PerformancePreset {
  if (typeof localStorage === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(PERF_PRESET_STORAGE_KEY);
    if (raw === 'auto' || raw === 'high' || raw === 'balanced' || raw === 'low') return raw;
  } catch {
    // Ignore storage access errors in restricted sandboxes.
  }
  return 'auto';
}

export function savePerfPreset(preset: PerformancePreset): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PERF_PRESET_STORAGE_KEY, preset);
  } catch {
    // Ignore storage write errors.
  }
}

class PerfPresetStore {
  preset: PerformancePreset = loadPerfPreset();
  profile: PerfProfile = resolvePerfProfile(this.preset);
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setPreset(next: PerformancePreset): void {
    if (this.preset === next) return;
    this.preset = next;
    this.profile = resolvePerfProfile(next);
    savePerfPreset(next);
    for (const fn of this.listeners) fn();
  }
}

export const perfPresets = new PerfPresetStore();
