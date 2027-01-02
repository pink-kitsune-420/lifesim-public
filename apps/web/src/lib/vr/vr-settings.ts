// Browser-persisted experimental WebXR VR settings.
// Kept in localStorage ('lifesim.vr.v1') so saves, replays, and RNG stay untouched.

export type VRLocomotionMode = 'teleport' | 'smooth' | 'both';
export type VRTurnMode = 'snap' | 'smooth';
export type VRSnapAngleDeg = 15 | 30 | 45 | 60;
export type VRVignetteLevel = 'off' | 'light' | 'strong';
export type VRPlayStyle = 'standing' | 'seated';
export type VRPerfMode = 'auto-72hz' | 'balanced' | 'match-desktop';
export type VRHudHand = 'left' | 'right' | 'floating';

export interface VRSettings {
  locomotion: VRLocomotionMode;
  turnMode: VRTurnMode;
  snapAngleDeg: VRSnapAngleDeg;
  smoothTurnDegPerSec: number;
  vignette: VRVignetteLevel;
  playStyle: VRPlayStyle;
  heightOffsetM: number;
  perfMode: VRPerfMode;
  hudHand: VRHudHand;
}

export const VR_SETTINGS_KEY = 'lifesim.vr.v1';
export const VR_SEATED_EYE_BOOST_M = 0.38;

export const VR_DEFAULT_SETTINGS: VRSettings = {
  locomotion: 'both',
  turnMode: 'snap',
  snapAngleDeg: 30,
  smoothTurnDegPerSec: 90,
  vignette: 'light',
  playStyle: 'standing',
  heightOffsetM: 0,
  perfMode: 'auto-72hz',
  hudHand: 'left',
};

const SNAP_ANGLES: readonly VRSnapAngleDeg[] = [15, 30, 45, 60];

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

export function readVRSettings(raw: string | null): VRSettings {
  let v: Partial<Record<keyof VRSettings, unknown>> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) v = parsed as typeof v;
  } catch {
    v = {};
  }
  const pick = <K extends keyof VRSettings>(k: K, ok: readonly VRSettings[K][]): VRSettings[K] =>
    ok.includes(v[k] as VRSettings[K]) ? (v[k] as VRSettings[K]) : VR_DEFAULT_SETTINGS[k];

  const smoothTurn =
    typeof v.smoothTurnDegPerSec === 'number' && Number.isFinite(v.smoothTurnDegPerSec)
      ? Math.round(clamp(v.smoothTurnDegPerSec, 30, 180))
      : VR_DEFAULT_SETTINGS.smoothTurnDegPerSec;
  const heightOffset =
    typeof v.heightOffsetM === 'number' && Number.isFinite(v.heightOffsetM)
      ? Math.round(clamp(v.heightOffsetM, -0.6, 0.6) * 100) / 100
      : VR_DEFAULT_SETTINGS.heightOffsetM;

  return {
    locomotion: pick('locomotion', ['teleport', 'smooth', 'both']),
    turnMode: pick('turnMode', ['snap', 'smooth']),
    snapAngleDeg: pick('snapAngleDeg', SNAP_ANGLES),
    smoothTurnDegPerSec: smoothTurn,
    vignette: pick('vignette', ['off', 'light', 'strong']),
    playStyle: pick('playStyle', ['standing', 'seated']),
    heightOffsetM: heightOffset,
    perfMode: pick('perfMode', ['auto-72hz', 'balanced', 'match-desktop']),
    hudHand: pick('hudHand', ['left', 'right', 'floating']),
  };
}

export function loadVRSettings(): VRSettings {
  if (typeof localStorage === 'undefined') return { ...VR_DEFAULT_SETTINGS };
  try {
    return readVRSettings(localStorage.getItem(VR_SETTINGS_KEY));
  } catch {
    return { ...VR_DEFAULT_SETTINGS };
  }
}

export function saveVRSettings(settings: VRSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(VR_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* private browsing */
  }
}

/** Vertical rig offset applied for seated/standing calibration. */
export function effectiveEyeOffsetM(settings: Pick<VRSettings, 'playStyle' | 'heightOffsetM'>): number {
  return (settings.playStyle === 'seated' ? VR_SEATED_EYE_BOOST_M : 0) + clamp(settings.heightOffsetM, -0.6, 0.6);
}

class VRSettingsStore {
  current: VRSettings = loadVRSettings();
  private listeners = new Set<(s: VRSettings) => void>();

  subscribe(fn: (s: VRSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.current);
  }

  set<K extends keyof VRSettings>(key: K, value: VRSettings[K]): void {
    const next = readVRSettings(JSON.stringify({ ...this.current, [key]: value }));
    this.current = next;
    saveVRSettings(next);
    this.emit();
  }

  cycleLocomotion(): void {
    const order: VRLocomotionMode[] = ['both', 'teleport', 'smooth'];
    this.set('locomotion', order[(order.indexOf(this.current.locomotion) + 1) % order.length]!);
  }

  cycleTurnMode(): void {
    this.set('turnMode', this.current.turnMode === 'snap' ? 'smooth' : 'snap');
  }

  cycleVignette(): void {
    const order: VRVignetteLevel[] = ['light', 'strong', 'off'];
    this.set('vignette', order[(order.indexOf(this.current.vignette) + 1) % order.length]!);
  }

  togglePlayStyle(): void {
    this.set('playStyle', this.current.playStyle === 'standing' ? 'seated' : 'standing');
  }

  reset(): void {
    this.current = { ...VR_DEFAULT_SETTINGS };
    saveVRSettings(this.current);
    this.emit();
  }
}

export const vrSettings = new VRSettingsStore();
