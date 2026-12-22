// Phase P: a camera that keeps to an angle set's views. A drawn character only
// looks right at its set views, so the camera turns between them in a short
// eased move (the puppet draws each step of the turn) and, after a free drag,
// settles on the nearest view instead of resting at an in-between angle.
import { type AngleSet, type SetView, yawDelta } from './modes';
import { quantizePresentationMs, type MotionCadencePolicy } from './motion-cadence';

export * from './motion-cadence';

export interface ViewTurn {
  fromYaw: number;
  fromPitch: number;
  /** Signed yaw to travel, the short way round. */
  dYaw: number;
  dPitch: number;
  startMs: number;
  durationMs: number;
  /** Optional presentation cadence policy for stepped camera turns. */
  cadence?: MotionCadencePolicy;
}

/** Turn length: quick for a nudge, never longer than about 0.4 s for a half turn. */
export function viewTurnDuration(dYaw: number, dPitch: number): number {
  return Math.min(420, 140 + 1.6 * Math.hypot(dYaw, dPitch));
}

export function startViewTurn(
  fromYaw: number,
  fromPitch: number,
  toYaw: number,
  toPitch: number,
  nowMs: number,
  cadence?: MotionCadencePolicy,
): ViewTurn {
  const dYaw = yawDelta(toYaw, fromYaw);
  const dPitch = toPitch - fromPitch;
  return {
    fromYaw,
    fromPitch,
    dYaw,
    dPitch,
    startMs: nowMs,
    durationMs: viewTurnDuration(dYaw, dPitch),
    ...(cadence ? { cadence } : {}),
  };
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Camera angle at a moment of the turn. The yaw is kept in [0, 360). */
export function sampleViewTurn(
  turn: ViewTurn,
  nowMs: number,
  cadence?: MotionCadencePolicy,
): { yawDeg: number; pitchDeg: number; done: boolean } {
  const rawElapsed = Math.max(0, nowMs - turn.startMs);
  const policy = cadence ?? turn.cadence;
  const elapsed =
    policy && policy.stepCameraTurn && policy.cadence !== 'smooth'
      ? quantizePresentationMs(rawElapsed, turn.durationMs, policy)
      : rawElapsed;
  const t = turn.durationMs > 0 ? Math.min(1, Math.max(0, elapsed / turn.durationMs)) : 1;
  const k = easeInOut(t);
  return {
    yawDeg: (((turn.fromYaw + turn.dYaw * k) % 360) + 360) % 360,
    pitchDeg: turn.fromPitch + turn.dPitch * k,
    done: rawElapsed >= turn.durationMs || turn.durationMs <= 0,
  };
}

/**
 * Where a camera at `yaw`/`pitch` should settle in a set: the nearest turn (view with a yaw). The tilt stays where the
 * user put it, so the Studio can still look from below or above; tilt-only views are reached with their buttons.
 * Returns null when the set has no turns, or the camera is already on one.
 */
export function settleTarget(set: AngleSet, yaw: number, pitch: number): { yawDeg: number; pitchDeg: number } | null {
  let best: SetView | null = null,
    bestDistance = Infinity;
  for (const v of set.views) {
    if (v.yawDeg === undefined) continue;
    const distance = Math.abs(yawDelta(yaw, v.yawDeg));
    if (distance < bestDistance) {
      best = v;
      bestDistance = distance;
    }
  }
  if (!best || bestDistance < 0.5) return null;
  return { yawDeg: best.yawDeg!, pitchDeg: pitch };
}

/** The next eye-level turn of a set to the left (-1) or right (+1) of `yaw`, for stepping views with the arrow keys. */
export function stepView(set: AngleSet, yaw: number, direction: -1 | 1): number | null {
  const yaws = set.views.filter((v) => v.yawDeg !== undefined).map((v) => v.yawDeg!);
  let best: number | null = null,
    bestDelta = Infinity;
  for (const y of yaws) {
    const d = yawDelta(y, yaw) * direction;
    if (d > 0.5 && d < bestDelta) {
      best = y;
      bestDelta = d;
    }
  }
  return best;
}
