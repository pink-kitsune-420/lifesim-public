// Shared hybrid focus-camera math for live in-world station interactions.
// Precision stations ease smoothly into a closer frame; quick furniture stays in the room camera.
// Zero RNG mutation, respects `prefers-reduced-motion`.

import type { LiveInteractionSession } from '@lifesim/bundled';

export interface LiveFocusTarget {
  active: boolean;
  firstPerson: boolean;
  fpvPitchRad: number;
  x: number;
  y: number;
  z: number;
  zoomScale: number;
  lerpRate: number;
}

const INACTIVE_TARGET: LiveFocusTarget = {
  active: false,
  firstPerson: false,
  fpvPitchRad: -0.52,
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
  if (!session || (!session.focusCamera && !session.firstPerson)) return INACTIVE_TARGET;
  const firstPerson = Boolean(session.firstPerson) && viewKind === '3d';
  const zoomScale =
    session.stationKind === 'tabletop-game' || session.stationKind === 'kitchen-fridge' || session.stationKind === 'grooming'
      ? viewKind === '3d'
        ? 1.28
        : 1.22
      : session.stationKind === 'wardrobe' || session.stationKind === 'workstation'
        ? viewKind === '3d'
          ? 1.24
          : 1.18
        : session.stationKind === 'cafe-bar' || session.stationKind === 'desk'
          ? viewKind === '3d'
            ? 1.22
            : 1.16
          : viewKind === '3d'
            ? 1.18
            : 1.14;
  const fpvPitchRad =
    session.stationKind === 'grooming'
      ? -0.08
      : session.stationKind === 'wardrobe'
        ? -0.16
        : session.stationKind === 'workout'
          ? -0.18
          : session.stationKind === 'kitchen-fridge'
            ? -0.18
            : session.stationKind === 'cafe-bar'
              ? -0.24
              : session.stationKind === 'workstation'
                ? -0.28
                : session.stationKind === 'desk'
                  ? -0.34
                  : session.stationKind === 'laundry' || session.stationKind === 'tidy'
                    ? -0.38
                    : -0.52;
  return {
    active: true,
    firstPerson,
    fpvPitchRad,
    x: session.x,
    y: session.y + (viewKind === '3d' ? 0.9 : 0.75),
    z: session.z,
    zoomScale,
    lerpRate: reducedMotion ? 1 : 0.12,
  };
}
