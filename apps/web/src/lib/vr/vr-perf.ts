// Stereo 72+ Hz performance preset for experimental WebXR VR sessions.
// Applies tuned shadow/LOD/foveation settings on enter and restores desktop defaults on exit.

import type { PerfProfile } from '../perf-presets';
import type { VRSettings } from './vr-settings';
import type { XRRendererLike } from './xr-types';

export const VR_72HZ_PROFILE: PerfProfile = {
  id: 'low',
  label: 'VR 72+ Hz',
  maxDpr: 1.0,
  lodNearM: 10,
  drawRangeM: 44,
  meshDetail: 'low',
  shadowQuality: 'low',
  shadowSize: 512,
  shadowCadence: '15',
  groundCover: 'off',
  surfaceTextures2D: 'off',
  cache2DBuildings: true,
  maxPeople: 8,
  npcLod: 'aggressive',
  weatherScale: 0.4,
  cacheIdle2DActors: true,
};

export const VR_BALANCED_PROFILE: PerfProfile = {
  id: 'balanced',
  label: 'VR Balanced',
  maxDpr: 1.15,
  lodNearM: 12,
  drawRangeM: 54,
  meshDetail: 'balanced',
  shadowQuality: 'medium',
  shadowSize: 1024,
  shadowCadence: '30',
  groundCover: 'reduced',
  surfaceTextures2D: 'near',
  cache2DBuildings: true,
  maxPeople: 10,
  npcLod: 'balanced',
  weatherScale: 0.55,
  cacheIdle2DActors: true,
};

export function resolveVRPerfProfile(settings: Pick<VRSettings, 'perfMode'>, desktopProfile: PerfProfile): PerfProfile {
  if (settings.perfMode === 'match-desktop') return { ...desktopProfile };
  if (settings.perfMode === 'balanced') return { ...VR_BALANCED_PROFILE };
  return { ...VR_72HZ_PROFILE };
}

export interface AppliedVRPerf {
  profile: PerfProfile;
  foveation: number;
  restore: () => void;
}

/** Apply VR stereo performance tuning and return a clean restore callback for VR exit. */
export function applyVRPerfPreset(
  renderer: XRRendererLike,
  settings: Pick<VRSettings, 'perfMode'>,
  desktopProfile: PerfProfile,
  onApplyProfile?: (profile: PerfProfile) => void,
): AppliedVRPerf {
  const prevPixelRatio = renderer.getPixelRatio();
  const profile = resolveVRPerfProfile(settings, desktopProfile);
  const foveation = settings.perfMode === 'auto-72hz' ? 0.6 : settings.perfMode === 'balanced' ? 0.3 : 0;

  if (settings.perfMode !== 'match-desktop') {
    renderer.setPixelRatio(Math.min(prevPixelRatio, profile.maxDpr));
  }
  try {
    renderer.xr?.setFoveation?.(foveation);
  } catch {
    /* device or runtime does not expose foveation */
  }
  onApplyProfile?.(profile);

  let restored = false;
  return {
    profile,
    foveation,
    restore() {
      if (restored) return;
      restored = true;
      renderer.setPixelRatio(prevPixelRatio);
      try {
        renderer.xr?.setFoveation?.(0);
      } catch {
        /* ignore */
      }
      onApplyProfile?.(desktopProfile);
    },
  };
}
