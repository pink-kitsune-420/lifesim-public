import * as THREE from 'three';

// Character renders use Khronos PBR Neutral tone mapping. It keeps a
// surface's colour true up to near-white, so pale skin and light coats keep
// their hue. ACES Filmic rolled light colours off into white.
export const CHARACTER_TONE_MAPPING = THREE.NeutralToneMapping;

// Exposures across the app were tuned for ACES Filmic, which also scaled its
// input by 1/0.6. The gains below are measured so a lit surface lands near
// the colour picked for it: the shaded studio lights add up to about twice
// a surface's colour, and the flat cel lights to about its colour.
export const SHADED_EXPOSURE_GAIN = 0.9;
export const FLAT_EXPOSURE_GAIN = 1.3;

/** Converts an exposure tuned for ACES Filmic to the shaded 3D studio. */
export function characterExposure(acesExposure: number) {
  return acesExposure * SHADED_EXPOSURE_GAIN;
}

/** Converts an exposure tuned for ACES Filmic to the flat cel (2.5D) look. */
export function flatExposure(acesExposure: number) {
  return acesExposure * FLAT_EXPOSURE_GAIN;
}

export function applyCharacterToneMapping(renderer: THREE.WebGLRenderer, acesExposure: number, look: 'shaded' | 'flat' = 'shaded') {
  renderer.toneMapping = CHARACTER_TONE_MAPPING;
  renderer.toneMappingExposure = look === 'flat' ? flatExposure(acesExposure) : characterExposure(acesExposure);
}
