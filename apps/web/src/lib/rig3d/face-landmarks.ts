import type { RigPalette } from '@lifesim/bundled';

// The head atlas uses U across the face and V from chin to crown.
// Painting uses canvas Y down, so vertical offsets change sign on the mesh.
export function eyeLandmarks(pal: RigPalette, styleScale: number) {
  const size = styleScale * Math.max(0.85, Math.min(1.18, (pal.eyeSizePct ?? 100) / 100));
  const shape = pal.eyeShape;
  const opening = shape === 'wide' ? 1.15 : shape === 'narrow' ? 0.78 : shape === 'hooded' ? 0.85 : 1;
  return { spread: 0.0575, centerV: 0.505, width: 0.025 * size, height: 0.025 * size * opening };
}
