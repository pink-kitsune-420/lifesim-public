import { clamp } from './anime-style-helpers';

// Yaw is signed in screen space. The head and then each eye are mirrored
// independently by the painter. Convert a single forward look into each
// eye's local coordinates, before design-specific eye scaling.
export function eyeProjection(yaw: number, side: number, gazeX: number) {
  const turn = Math.abs(yaw);
  const direction = yaw < 0 ? -1 : 1;
  const forward = turn * (7.4 + 2.6 * turn * turn);
  const gaze = clamp(direction * gazeX, -1, 1) * (7 - 3 * turn);
  return {
    offset: side * clamp(forward + gaze, -12, 12) - 0.65,
    width: 1 - 0.39 * turn ** 3,
    light: side * direction,
  };
}
