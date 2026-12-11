// Anatomy Detail graphics setting (T-2518). One per-device quality knob for body surface regions, ports, soft tissue and
// skin contacts. `auto` picks a preset from the device and steps down one level when frame time stays high.
// Changing the setting notifies every live rig, which rebuilds its regions without a reload.

export type AnatomyDetailLevel = 'low' | 'medium' | 'high' | 'ultra';
export type AnatomyDetailSetting = 'auto' | AnatomyDetailLevel;

/** Midpoint-subdivision levels inside a surface region: 0 ≈ 20 mm edges, 1 ≈ 10 mm, 2 ≈ 5 mm, 3 ≈ 2.5 mm. */
export type RegionRefineLevel = 0 | 1 | 2 | 3;

export function isRegionRefineLevel(v: unknown): v is RegionRefineLevel {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

export interface AnatomyDetailPreset {
  level: AnatomyDetailLevel;
  /** Maximum subdivision levels inside a surface region. */
  regionSubdivision: RegionRefineLevel;
  /**
   * Extra triangles one region may add. Each region gets the deepest level (up to its request and the cap) that fits,
   * so small regions refine fully even on Low while large ones stay coarser. Same-sized regions get the same level.
   */
  regionTriangleBudget: number;
  /** Refine further when the camera is close (Ultra). */
  adaptiveNearCamera: boolean;
  /** Soft-tissue simulation rate in Hz and which bodies run. */
  softTissueHz: number;
  softTissueBodies: 'breasts-glutes' | 'all';
  softTissueColliders: boolean;
  /** Canal tessellation: rings along the canal × radial samples per ring. */
  canalRings: number;
  canalRadial: number;
  interiorDetail: 'flat' | 'rugae' | 'vasculature' | 'subsurface';
  /** Concurrent skin contacts (press/grab/pull); 0 turns them off. */
  maxSkinContacts: number;
}

export const ANATOMY_DETAIL_PRESETS: Readonly<Record<AnatomyDetailLevel, Readonly<AnatomyDetailPreset>>> = {
  low: {
    level: 'low',
    regionSubdivision: 2,
    regionTriangleBudget: 450,
    adaptiveNearCamera: false,
    softTissueHz: 30,
    softTissueBodies: 'breasts-glutes',
    softTissueColliders: false,
    canalRings: 10,
    canalRadial: 16,
    interiorDetail: 'flat',
    maxSkinContacts: 0,
  },
  medium: {
    level: 'medium',
    regionSubdivision: 3,
    regionTriangleBudget: 1800,
    adaptiveNearCamera: false,
    softTissueHz: 60,
    softTissueBodies: 'all',
    softTissueColliders: false,
    canalRings: 16,
    canalRadial: 24,
    interiorDetail: 'rugae',
    maxSkinContacts: 2,
  },
  high: {
    level: 'high',
    regionSubdivision: 3,
    regionTriangleBudget: 5000,
    adaptiveNearCamera: false,
    softTissueHz: 120,
    softTissueBodies: 'all',
    softTissueColliders: false,
    canalRings: 24,
    canalRadial: 32,
    interiorDetail: 'vasculature',
    maxSkinContacts: 6,
  },
  ultra: {
    level: 'ultra',
    regionSubdivision: 3,
    regionTriangleBudget: 10000,
    adaptiveNearCamera: true,
    softTissueHz: 120,
    softTissueBodies: 'all',
    softTissueColliders: true,
    canalRings: 32,
    canalRadial: 48,
    interiorDetail: 'subsurface',
    maxSkinContacts: 10,
  },
};

export const ANATOMY_DETAIL_LEVELS: readonly AnatomyDetailLevel[] = ['low', 'medium', 'high', 'ultra'];
export const ANATOMY_DETAIL_SETTINGS: readonly AnatomyDetailSetting[] = ['auto', ...ANATOMY_DETAIL_LEVELS];

export function isAnatomyDetailSetting(v: unknown): v is AnatomyDetailSetting {
  return typeof v === 'string' && (ANATOMY_DETAIL_SETTINGS as readonly string[]).includes(v);
}

/** What `auto` looks at. Every field is optional so tests and headless builds can pass nothing. */
export interface AnatomyDetailDeviceInfo {
  /** CSS pixels of the shorter screen side. */
  screenShortSidePx?: number;
  /** `navigator.deviceMemory` in GB (Chromium only). */
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  /** A coarse primary pointer (touch screen). */
  coarsePointer?: boolean;
  /** WebGL renderer string, when the page has one. */
  gpuRenderer?: string;
}

const LOW_END_GPU = /swiftshader|llvmpipe|software|mali-4|adreno \(tm\) 3|powervr sgx/i;

/** Device tier for `auto`. High is the desktop default; phones get Medium; software or tiny GPUs get Low. Never Ultra. */
export function autoAnatomyDetailLevel(info: AnatomyDetailDeviceInfo = {}): AnatomyDetailLevel {
  if (info.gpuRenderer && LOW_END_GPU.test(info.gpuRenderer)) return 'low';
  if (info.deviceMemoryGb !== undefined && info.deviceMemoryGb <= 2) return 'low';
  const phoneLike = info.coarsePointer === true && (info.screenShortSidePx ?? 0) > 0 && (info.screenShortSidePx ?? 0) < 820;
  if (phoneLike) return 'medium';
  if (info.hardwareConcurrency !== undefined && info.hardwareConcurrency <= 4) return 'medium';
  return 'high';
}

/** Read what `auto` needs from the browser; empty outside one. */
export function detectAnatomyDetailDevice(): AnatomyDetailDeviceInfo {
  const g = globalThis as {
    navigator?: { deviceMemory?: number; hardwareConcurrency?: number };
    screen?: { width?: number; height?: number };
    matchMedia?: (q: string) => { matches: boolean };
  };
  const out: AnatomyDetailDeviceInfo = {};
  if (g.navigator?.deviceMemory) out.deviceMemoryGb = g.navigator.deviceMemory;
  if (g.navigator?.hardwareConcurrency) out.hardwareConcurrency = g.navigator.hardwareConcurrency;
  if (g.screen?.width && g.screen?.height) out.screenShortSidePx = Math.min(g.screen.width, g.screen.height);
  try {
    if (g.matchMedia) out.coarsePointer = g.matchMedia('(pointer: coarse)').matches;
  } catch {
    /* no media queries */
  }
  return out;
}

export interface AnatomyDetailOverrides {
  regionSubdivision?: RegionRefineLevel;
  softTissueHz?: number;
  maxSkinContacts?: number;
}

export function resolveAnatomyDetailPreset(
  setting: AnatomyDetailSetting,
  opts: { device?: AnatomyDetailDeviceInfo; autoStepDown?: number; overrides?: AnatomyDetailOverrides } = {},
): AnatomyDetailPreset {
  let level: AnatomyDetailLevel = setting === 'auto' ? autoAnatomyDetailLevel(opts.device) : setting;
  if (setting === 'auto' && opts.autoStepDown) {
    const idx = Math.max(0, ANATOMY_DETAIL_LEVELS.indexOf(level) - Math.max(0, Math.floor(opts.autoStepDown)));
    level = ANATOMY_DETAIL_LEVELS[idx]!;
  }
  return { ...ANATOMY_DETAIL_PRESETS[level], ...(opts.overrides ?? {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Process-wide active setting: the Display settings write it, rigs read it and subscribe to live changes.

let activeSetting: AnatomyDetailSetting = 'auto';
let activeOverrides: AnatomyDetailOverrides = {};
let autoStepDown = 0;
let cachedDevice: AnatomyDetailDeviceInfo | null = null;
const listeners = new Set<(preset: AnatomyDetailPreset) => void>();

function deviceInfo(): AnatomyDetailDeviceInfo {
  cachedDevice ??= detectAnatomyDetailDevice();
  return cachedDevice;
}

export function getAnatomyDetailSetting(): AnatomyDetailSetting {
  return activeSetting;
}

export function getActiveAnatomyDetail(): AnatomyDetailPreset {
  return resolveAnatomyDetailPreset(activeSetting, { device: deviceInfo(), autoStepDown, overrides: activeOverrides });
}

function notify(): void {
  const preset = getActiveAnatomyDetail();
  for (const fn of listeners) {
    try {
      fn(preset);
    } catch {
      // A failing rig must not stop the others from updating.
    }
  }
}

export function setAnatomyDetailSetting(setting: AnatomyDetailSetting, overrides: AnatomyDetailOverrides = activeOverrides): void {
  const next = isAnatomyDetailSetting(setting) ? setting : 'auto';
  const before = getActiveAnatomyDetail();
  activeSetting = next;
  activeOverrides = { ...overrides };
  autoStepDown = 0;
  governor.reset();
  const after = getActiveAnatomyDetail();
  if (JSON.stringify(before) !== JSON.stringify(after)) notify();
}

export function subscribeAnatomyDetail(fn: (preset: AnatomyDetailPreset) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Frame-time governor for `auto`: steps down one level after `holdSeconds` of smoothed frame time above the budget. */
export function createAnatomyDetailGovernor(opts: { budgetMs?: number; holdSeconds?: number } = {}) {
  const budget = (opts.budgetMs ?? 20) / 1000;
  const hold = opts.holdSeconds ?? 3;
  let ema = 1 / 60;
  let over = 0;
  return {
    /** Feed one frame's dt; returns true when this frame should trigger a step down. */
    sample(dtSeconds: number): boolean {
      if (!(dtSeconds > 0) || dtSeconds > 0.5) return false; // ignore pauses and tab switches
      ema += (dtSeconds - ema) * 0.1;
      over = ema > budget ? over + dtSeconds : 0;
      if (over >= hold) {
        over = 0;
        ema = 1 / 60;
        return true;
      }
      return false;
    },
    reset(): void {
      ema = 1 / 60;
      over = 0;
    },
  };
}

const governor = createAnatomyDetailGovernor();
let lastSampleAt = -1;

/**
 * Report a rendered frame. Only acts in `auto`, and at most once per distinct timestamp so several rigs on one page
 * don't count the same frame twice. Returns true when the level stepped down.
 */
export function reportAnatomyFrameTime(dtSeconds: number, nowSeconds?: number): boolean {
  if (activeSetting !== 'auto') return false;
  if (nowSeconds !== undefined) {
    if (nowSeconds === lastSampleAt) return false;
    lastSampleAt = nowSeconds;
  }
  if (!governor.sample(dtSeconds)) return false;
  const before = getActiveAnatomyDetail().level;
  if (before === 'low') return false;
  autoStepDown++;
  notify();
  return true;
}

/** Test helper: back to the defaults with no listeners. */
export function resetAnatomyDetailForTests(device: AnatomyDetailDeviceInfo = {}): void {
  activeSetting = 'auto';
  activeOverrides = {};
  autoStepDown = 0;
  cachedDevice = device;
  lastSampleAt = -1;
  governor.reset();
  listeners.clear();
}
