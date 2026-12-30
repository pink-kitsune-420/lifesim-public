// Shared hybrid focus-camera math for live in-world station interactions.
// Precision stations ease smoothly into a closer frame; quick furniture stays in the room camera.
// Zero RNG mutation, respects `prefers-reduced-motion`.

import type { LiveInteractionSession } from '@lifesim/bundled';

export interface LiveFocusTarget {
  active: boolean;
  x: number;
  y: number;
  z: number;
  zoomScale: number;
  lerpRate: number;
}

const INACTIVE_TARGET: LiveFocusTarget = {
  active: false,
  x: 0,
  y: 0,
  z: 0,
  zoomScale: 1,
  lerpRate: 0.12,
};

export function computeLiveFocusTarget(
  session: LiveInteractionSession | null,
  viewKind: '2d' | '2.5d' | '3d',
  reducedMotion = false,
): LiveFocusTarget {
  if (!session || !session.focusCamera) return INACTIVE_TARGET;
  const zoomScale =
    session.stationKind === 'tabletop-game' || session.stationKind === 'kitchen-fridge'
      ? viewKind === '3d'
        ? 1.28
        : 1.22
      : viewKind === '3d'
        ? 1.18
        : 1.14;
  return {
    active: true,
    x: session.x,
    y: session.y + (viewKind === '3d' ? 0.9 : 0.75),
    z: session.z,
    zoomScale,
    lerpRate: reducedMotion ? 1 : 0.12,
  };
}
