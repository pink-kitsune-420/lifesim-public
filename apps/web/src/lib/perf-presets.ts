// Persisted Performance Presets controlling DPR, draw distance, 3D interior promotion, geometry/foliage LOD,
// shadows, ground cover, 2D surface textures, building sprite caching, NPC caps, and weather particles.
// Pure TS, zero game.rng mutation, safe in Node/Vitest environments.

export type PerformancePreset = 'auto' | 'high' | 'balanced' | 'low';
export type MeshDetailLevel = 'low' | 'balanced' | 'high';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type ShadowCadence = 'auto' | '60' | '30' | '15' | 'idle';
export type GroundCoverDensity = 'off' | 'reduced' | 'full';
export type SurfaceTextureMode = 'off' | 'near' | 'full';
export type NpcLodMode = 'off' | 'balanced' | 'aggressive';

export interface PerfProfile {
  id: PerformancePreset;
  label: string;
  maxDpr: number;
  lodNearM: number;
  drawRangeM: number;
  meshDetail: MeshDetailLevel;
  shadowQuality: ShadowQuality;
  shadowSize: number;
  shadowCadence: ShadowCadence;
  groundCover: GroundCoverDensity;
  surfaceTextures2D: SurfaceTextureMode;
  cache2DBuildings: boolean;
  maxPeople: number;
  npcLod: NpcLodMode;
  weatherScale: number;
  cacheIdle2DActors: boolean;
}

export type PerfOverrides = Partial<Omit<PerfProfile, 'id' | 'label'>>;

export const PERF_PRESET_STORAGE_KEY = 'lifesim.perfPreset.v1';
export const PERF_OVERRIDES_STORAGE_KEY = 'lifesim.perfOverrides.v1';

const SHADOW_SIZES: Record<ShadowQuality, number> = {
  off: 0,
  low: 512,
  medium: 1024,
  high: 2048,
};

export const PERF_PROFILES: Record<Exclude<PerformancePreset, 'auto'>, PerfProfile> = {
  high: {
    id: 'high',
    label: 'High',
    maxDpr: 2,
    lodNearM: 22,
    drawRangeM: 84,
    meshDetail: 'high',
    shadowQuality: 'high',
    shadowSize: 2048,
    shadowCadence: '60',
    groundCover: 'full',
    surfaceTextures2D: 'full',
    cache2DBuildings: true,
    maxPeople: 18,
    npcLod: 'balanced',
    weatherScale: 1.0,
    cacheIdle2DActors: true,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    maxDpr: 1.5,
    lodNearM: 14,
    drawRangeM: 66,
    meshDetail: 'balanced',
    shadowQuality: 'medium',
    shadowSize: 1024,
    shadowCadence: '30',
    groundCover: 'reduced',
    surfaceTextures2D: 'near',
    cache2DBuildings: true,
    maxPeople: 12,
    npcLod: 'balanced',
    weatherScale: 0.7,
    cacheIdle2DActors: true,
  },
  low: {
    id: 'low',
    label: 'Low',
    maxDpr: 1,
    lodNearM: 10,
    drawRangeM: 48,
    meshDetail: 'low',
    shadowQuality: 'off',
    shadowSize: 0,
    shadowCadence: '15',
    groundCover: 'off',
    surfaceTextures2D: 'off',
    cache2DBuildings: true,
    maxPeople: 6,
    npcLod: 'aggressive',
    weatherScale: 0.35,
    cacheIdle2DActors: true,
  },
};

export function shadowIntervalMs(cadence: ShadowCadence, preset: PerformancePreset): number {
  if (cadence === '60') return 0;
  if (cadence === '30') return 33;
  if (cadence === '15') return 66;
  if (cadence === 'idle') return 100;
  if (preset === 'high') return 0;
  if (preset === 'low') return 66;
  return 33;
}

export function resolvePerfProfile(preset: PerformancePreset, overrides?: PerfOverrides): PerfProfile {
  const base = preset === 'high' || preset === 'low' || preset === 'balanced' ? PERF_PROFILES[preset] : PERF_PROFILES.balanced;
  if (!overrides) return { ...base };
  const merged: PerfProfile = { ...base };
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined) (merged as unknown as Record<string, unknown>)[k] = v;
  }
  if (overrides.shadowQuality !== undefined && overrides.shadowSize === undefined) {
    merged.shadowSize = SHADOW_SIZES[overrides.shadowQuality];
  }
  return merged;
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

export function loadPerfOverrides(): PerfOverrides {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PERF_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: PerfOverrides = {};
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.maxDpr === 'number' && Number.isFinite(obj.maxDpr)) out.maxDpr = Math.max(1, Math.min(2, obj.maxDpr));
    if (typeof obj.lodNearM === 'number' && Number.isFinite(obj.lodNearM)) out.lodNearM = Math.max(8, Math.min(40, obj.lodNearM));
    if (typeof obj.drawRangeM === 'number' && Number.isFinite(obj.drawRangeM)) out.drawRangeM = Math.max(36, Math.min(96, obj.drawRangeM));
    if (obj.meshDetail === 'low' || obj.meshDetail === 'balanced' || obj.meshDetail === 'high') out.meshDetail = obj.meshDetail;
    if (obj.shadowQuality === 'off' || obj.shadowQuality === 'low' || obj.shadowQuality === 'medium' || obj.shadowQuality === 'high') {
      out.shadowQuality = obj.shadowQuality;
    }
    if (
      obj.shadowCadence === 'auto' ||
      obj.shadowCadence === '60' ||
      obj.shadowCadence === '30' ||
      obj.shadowCadence === '15' ||
      obj.shadowCadence === 'idle'
    ) {
      out.shadowCadence = obj.shadowCadence;
    }
    if (obj.groundCover === 'off' || obj.groundCover === 'reduced' || obj.groundCover === 'full') out.groundCover = obj.groundCover;
    if (obj.surfaceTextures2D === 'off' || obj.surfaceTextures2D === 'near' || obj.surfaceTextures2D === 'full') {
      out.surfaceTextures2D = obj.surfaceTextures2D;
    }
    if (typeof obj.cache2DBuildings === 'boolean') out.cache2DBuildings = obj.cache2DBuildings;
    if (typeof obj.maxPeople === 'number' && Number.isFinite(obj.maxPeople)) out.maxPeople = Math.max(1, Math.min(24, Math.round(obj.maxPeople)));
    if (obj.npcLod === 'off' || obj.npcLod === 'balanced' || obj.npcLod === 'aggressive') out.npcLod = obj.npcLod;
    if (typeof obj.weatherScale === 'number' && Number.isFinite(obj.weatherScale)) out.weatherScale = Math.max(0, Math.min(1, obj.weatherScale));
    if (typeof obj.cacheIdle2DActors === 'boolean') out.cacheIdle2DActors = obj.cacheIdle2DActors;
    return out;
  } catch {
    return {};
  }
}

export function savePerfOverrides(overrides: PerfOverrides): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined) clean[k] = v;
    }
    if (Object.keys(clean).length === 0) localStorage.removeItem(PERF_OVERRIDES_STORAGE_KEY);
    else localStorage.setItem(PERF_OVERRIDES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage write errors.
  }
}

class PerfPresetStore {
  preset: PerformancePreset = loadPerfPreset();
  overrides: PerfOverrides = loadPerfOverrides();
  profile: PerfProfile = resolvePerfProfile(this.preset, this.overrides);
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  setPreset(next: PerformancePreset): void {
    if (this.preset === next) return;
    this.preset = next;
    this.profile = resolvePerfProfile(next, this.overrides);
    savePerfPreset(next);
    this.emit();
  }

  setOverride<K extends keyof PerfOverrides>(key: K, value: PerfOverrides[K] | undefined): void {
    const next: PerfOverrides = { ...this.overrides };
    if (value === undefined) delete next[key];
    else next[key] = value;
    this.overrides = next;
    this.profile = resolvePerfProfile(this.preset, next);
    savePerfOverrides(next);
    this.emit();
  }

  resetOverrides(): void {
    if (!this.hasOverrides()) return;
    this.overrides = {};
    this.profile = resolvePerfProfile(this.preset, this.overrides);
    savePerfOverrides(this.overrides);
    this.emit();
  }

  hasOverrides(): boolean {
    return Object.keys(this.overrides).length > 0;
  }
}

export const perfPresets = new PerfPresetStore();
