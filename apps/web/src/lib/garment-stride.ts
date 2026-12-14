/** Positions relative to the moving root, in metres and radians. A stride
 * uses a straight leg OR a turn. Every leg starts and ends on both feet. */
export interface FootTarget {
  forward: number;
  yaw: number;
  lift: number;
}
export interface RoomStride {
  left: FootTarget;
  right: FootTarget;
  phase: number;
  progress: number;
}
export function stepCount(distance: number, angle: number, length = 0.39) {
  return 1 + Math.max(1, Math.ceil(distance / length), Math.ceil(Math.abs(angle) / 0.62));
}
export function roomStride(distance: number, angle: number, fraction: number, length = 0.39): RoomStride {
  const steps = stepCount(distance, angle, length);
  const time = Math.min(1, Math.max(0, fraction)) * steps;
  const i = Math.min(steps - 1, Math.floor(time)),
    t = time - i;
  // Half-speed on the first and last steps. Integrating a linear ramp keeps
  // the root velocity continuous where the planted foot switches.
  const travel = i === 0 ? (t * t) / 2 : i === steps - 1 ? steps - 1 - (1 - t) ** 2 / 2 : time - 0.5;
  const progress = travel / (steps - 1);
  const swing = i % 2 === (angle < 0 ? 1 : 0);
  // Brief double support across each exchange, even on a coarse time step.
  const u = Math.min(1, Math.max(0, (t - 0.07) / 0.86));
  const smooth = u * u * (3 - 2 * u);
  const before = Math.max(0, i - 1),
    after = Math.min(steps - 1, i + 1);
  function foot(moving: boolean): FootTarget {
    const anchor = moving ? before + (after - before) * smooth : i;
    const delta = (anchor - travel) / (steps - 1);
    const height = Math.min(0.085, distance * 0.23 + Math.abs(angle) * 0.05);
    return { forward: distance * delta, yaw: angle * delta, lift: moving ? height * 16 * u * u * (1 - u) * (1 - u) : 0 };
  }
  return { left: foot(swing), right: foot(!swing), phase: time * Math.PI, progress };
}
