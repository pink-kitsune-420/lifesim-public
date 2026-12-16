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
  // Whole-body budgets (T-2531). Every anatomy feature must fit inside these; tests enforce them per preset.
  /** Extra triangles for the whole body: region refinement + skin appendages + port openings and canals. */
  anatomyTriangleBudget: number;
  /** Tessellation a skin appendage should use (rings along it × radial samples around it). */
  appendageSegments: Readonly<{ rings: number; radial: number }>;
  /** Pose/physiology morph correctives per body; extra ones are dropped by priority, then registration order. */
  maxMorphCorrectives: number;
  /** GPU morph texture memory (torso + appendages), bytes. */
  morphMemoryBytes: number;
  /** Shader micro-relief slots the skin samples (1 = slot A only). */
  reliefSlots: 1 | 2;
  /** Two-tap antialiased micro-relief. */
  reliefAA: boolean;
  /** Reserved for skin marks (T-2540): atlas edge in pixels. */
  skinMarksAtlasPx: number;
  /** Reserved for body hair (T-2541). */
  bodyHairTier: BodyHairTier;
}

export type BodyHairTier = 'tint' | 'shells3' | 'cards-near' | 'cards+shells';

const MIB = 1024 * 1024;

/** What an attachment sizes its parts from (`ctx.style.detail`). Live: updated in place on preset or distance LOD changes. */
export interface Rig3DDetailSizing {
  appendageSegments: { rings: number; radial: number };
  reliefSlots: 1 | 2;
  level: AnatomyDetailLevel;
  bodyHairTier: BodyHairTier;
  /**
   * The rig runs a quick draft while a slider drags (T-2554). An attachment may put off costly re-plans (re-registering
   * surface regions) until this clears; it clears in place when the drag settles, and the attachment catches up then.
   */
  draft: boolean;
}

export function detailSizingOf(preset: AnatomyDetailPreset, draft = false): Rig3DDetailSizing {
  return {
    appendageSegments: { ...preset.appendageSegments },
    reliefSlots: preset.reliefSlots,
    level: preset.level,
    bodyHairTier: preset.bodyHairTier,
    draft,
  };
}

/** Morph texture bytes: one RGBA float texel per vertex, target and attribute (positions, plus normals when present). */
export function morphTextureBytes(vertices: number, targets: number, withNormals: boolean): number {
  return vertices * targets * 4 * 4 * (withNormals ? 2 : 1);
}

export const ANATOMY_DETAIL_PRESETS: Readonly<Record<AnatomyDetailLevel, Readonly<AnatomyDetailPreset>>> = {
  low: {
    level: 'low',
    regionSubdivision: 2,
    // One refinement level of a small region (an areola, about 550 triangles) fits; large regions stay coarse.
    regionTriangleBudget: 600,
    adaptiveNearCamera: false,
    softTissueHz: 30,
    softTissueBodies: 'breasts-glutes',
    softTissueColliders: false,
    canalRings: 10,
    canalRadial: 16,
    interiorDetail: 'flat',
    maxSkinContacts: 0,
    anatomyTriangleBudget: 3000,
    appendageSegments: { rings: 6, radial: 12 },
    maxMorphCorrectives: 12,
    morphMemoryBytes: 8 * MIB,
    reliefSlots: 1,
    reliefAA: false,
    skinMarksAtlasPx: 512,
    bodyHairTier: 'tint',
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
    anatomyTriangleBudget: 8000,
    appendageSegments: { rings: 9, radial: 20 },
    maxMorphCorrectives: 24,
    morphMemoryBytes: 16 * MIB,
    reliefSlots: 2,
    reliefAA: false,
    skinMarksAtlasPx: 1024,
    bodyHairTier: 'shells3',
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
    anatomyTriangleBudget: 20000,
    appendageSegments: { rings: 12, radial: 28 },
    maxMorphCorrectives: 40,
    morphMemoryBytes: 32 * MIB,
    reliefSlots: 2,
    reliefAA: false,
    skinMarksAtlasPx: 2048,
    bodyHairTier: 'cards-near',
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
    anatomyTriangleBudget: 45000,
    appendageSegments: { rings: 16, radial: 36 },
    maxMorphCorrectives: 64,
    morphMemoryBytes: 64 * MIB,
    reliefSlots: 2,
    reliefAA: true,
    skinMarksAtlasPx: 2048,
    bodyHairTier: 'cards+shells',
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

export type AnatomyGovernorStep = 'down' | 'up' | null;

/**
 * Frame-time governor for `auto` (T-2531): the median frame time over a sliding `windowSeconds` window decides. It
 * steps down when the median exceeds `budgetMs` (once the window has filled), and back up only after `upHoldSeconds`
 * during which the median stays under `upMs`. After a step the window starts over, so one spike never steps twice.
 */
export function createAnatomyDetailGovernor(
  opts: { budgetMs?: number; upMs?: number; windowSeconds?: number; upHoldSeconds?: number; holdSeconds?: number } = {},
) {
  const downAt = (opts.budgetMs ?? 20) / 1000;
  const upAt = (opts.upMs ?? 12) / 1000;
  const windowS = opts.windowSeconds ?? opts.holdSeconds ?? 2;
  const upHold = opts.upHoldSeconds ?? 10;
  const dts: number[] = [];
  let windowSum = 0;
  let sinceEval = 0;
  let calm = 0;
  let lastMedian = 0;
  const clear = () => {
    dts.length = 0;
    windowSum = 0;
    sinceEval = 0;
    calm = 0;
  };
  return {
    /** Feed one frame's dt; returns the step this frame triggers, if any. */
    sample(dtSeconds: number): AnatomyGovernorStep {
      if (!(dtSeconds > 0) || dtSeconds > 0.5) return null; // ignore pauses and tab switches
      dts.push(dtSeconds);
      windowSum += dtSeconds;
      calm += dtSeconds;
      while (dts.length > 1 && windowSum - dts[0]! >= windowS) windowSum -= dts.shift()!;
      sinceEval += dtSeconds;
      if (windowSum < windowS * 0.999 || sinceEval < 0.25) return null;
      sinceEval = 0;
      const sorted = dts.slice().sort((a, b) => a - b);
      lastMedian = sorted[sorted.length >> 1]!;
      if (lastMedian > downAt) {
        clear();
        return 'down';
      }
      if (lastMedian >= upAt) calm = 0;
      if (calm >= upHold) {
        clear();
        return 'up';
      }
      return null;
    },
    /** Median frame time (s) at the last evaluation. */
    median: () => lastMedian,
    reset(): void {
      clear();
      lastMedian = 0;
    },
  };
}

const governor = createAnatomyDetailGovernor();
let lastSampleAt = -1;

/**
 * Report a rendered frame. Only acts in `auto`, and at most once per distinct timestamp so several rigs on one page
 * don't count the same frame twice. Returns true when the level changed (down, or back up after a calm spell).
 */
export function reportAnatomyFrameTime(dtSeconds: number, nowSeconds?: number): boolean {
  if (activeSetting !== 'auto') return false;
  if (nowSeconds !== undefined) {
    if (nowSeconds === lastSampleAt) return false;
    lastSampleAt = nowSeconds;
  }
  const step = governor.sample(dtSeconds);
  if (!step) return false;
  if (step === 'down') {
    if (getActiveAnatomyDetail().level === 'low') return false;
    autoStepDown++;
  } else {
    if (autoStepDown <= 0) return false;
    autoStepDown--;
  }
  notify();
  return true;
}

/** How many levels `auto` currently sits below the device's level. */
export function getAnatomyAutoStepDown(): number {
  return autoStepDown;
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
