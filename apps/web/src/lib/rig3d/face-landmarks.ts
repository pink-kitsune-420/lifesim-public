import type { RigPalette } from '@lifesim/bundled';
import type { RigStyleProfile } from './style-profile';

// The head atlas uses U across the face and V from chin to crown.
// Painting uses canvas Y down, so vertical offsets change sign on the mesh.
export function eyeLandmarks(pal: RigPalette, styleScale: number) {
  const size = styleScale * Math.max(0.85, Math.min(1.18, (pal.eyeSizePct ?? 100) / 100));
  const shape = pal.eyeShape;
  const opening = shape === 'wide' ? 1.15 : shape === 'narrow' ? 0.78 : shape === 'hooded' ? 0.85 : 1;
  return { spread: 0.0575, centerV: 0.505, width: 0.025 * size, height: 0.025 * size * opening };
}

export interface EyeSocketSpec {
  /** Reference-space horizontal center offset from midline */
  refCenterX: number;
  /** Reference-space vertical center */
  refCenterY: number;
  /** Reference-space socket half-width */
  refRadiusX: number;
  /** Reference-space socket half-height */
  refRadiusY: number;
  /** User eye size slider factor */
  userEyeScale: number;
  /** Vertical eyelid aperture multiplier */
  apertureScale: number;
  /** Outer-corner tilt (-1..1, + is upturned cat-eye, - is downturned) */
  cornerTilt: number;
}

export function resolveEyeSocketSpec(pal: RigPalette, profile: RigStyleProfile): EyeSocketSpec {
  const userEyeScale = Math.max(0.85, Math.min(1.18, (pal.eyeSizePct ?? 100) / 100));
  const shape = pal.eyeShape ?? 'almond';
  const apertureScale = shape === 'wide' ? 1.16 : shape === 'narrow' ? 0.76 : shape === 'hooded' ? 0.86 : 1.0;
  const cornerTilt = shape === 'upturned' ? 0.24 : shape === 'downturned' ? -0.2 : 0.04;

  return {
    refCenterX: 0.365,
    refCenterY: 0.412,
    refRadiusX: 0.165 * profile.eyeWidthScale * userEyeScale,
    refRadiusY: 0.044 * profile.eyeHeightScale * userEyeScale * (0.7 + 0.3 * apertureScale),
    userEyeScale,
    apertureScale,
    cornerTilt,
  };
}
