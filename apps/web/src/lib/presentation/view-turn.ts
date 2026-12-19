// Phase P: a camera that keeps to an angle set's views. A drawn character only
// looks right at its set views, so the camera turns between them in a short
// eased move (the puppet draws each step of the turn) and, after a free drag,
// settles on the nearest view instead of resting at an in-between angle.
import { type AngleSet, type SetView, yawDelta } from './modes';

export interface ViewTurn {
  fromYaw: number;
  fromPitch: number;
  /** Signed yaw to travel, the short way round. */
  dYaw: number;
  dPitch: number;
  startMs: number;
  durationMs: number;
}

/** Turn length: quick for a nudge, never longer than about 0.4 s for a half turn. */
export function viewTurnDuration(dYaw: number, dPitch: number): number {
  return Math.min(420, 140 + 1.6 * Math.hypot(dYaw, dPitch));
}

export function startViewTurn(fromYaw: number, fromPitch: number, toYaw: number, toPitch: number, nowMs: number): ViewTurn {
  const dYaw = yawDelta(toYaw, fromYaw);
  const dPitch = toPitch - fromPitch;
  return { fromYaw, fromPitch, dYaw, dPitch, startMs: nowMs, durationMs: viewTurnDuration(dYaw, dPitch) };
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Camera angle at a moment of the turn. The yaw is kept in [0, 360). */
export function sampleViewTurn(turn: ViewTurn, nowMs: number): { yawDeg: number; pitchDeg: number; done: boolean } {
  const t = turn.durationMs > 0 ? Math.min(1, Math.max(0, (nowMs - turn.startMs) / turn.durationMs)) : 1;
  const k = easeInOut(t);
  return {
    yawDeg: (((turn.fromYaw + turn.dYaw * k) % 360) + 360) % 360,
    pitchDeg: turn.fromPitch + turn.dPitch * k,
    done: t >= 1,
  };
}

/** Eye-level views are the ones a locked 2D tilt can show (the studio and cutscene sets sit at 4°). */
const eyeLevel = (v: SetView) => v.yawDeg !== undefined && Math.abs(v.pitchDeg - 4) <= 6;

/**
 * Where a camera at `yaw`/`pitch` should settle in a set. With the tilt locked only eye-level turns count and the
 * tilt stays put; with it free the nearest view by yaw and pitch wins, and a tilt-only view keeps the yaw. Returns
 * null when the set has nothing to settle on, or the camera is already there.
 */
export function settleTarget(set: AngleSet, yaw: number, pitch: number, tiltFree: boolean): { yawDeg: number; pitchDeg: number } | null {
  const candidates = tiltFree ? set.views : set.views.filter(eyeLevel);
  if (!candidates.length) return null;
  let best: SetView | null = null,
    bestDistance = Infinity;
  for (const v of candidates) {
    const y = v.yawDeg === undefined ? 0 : yawDelta(yaw, v.yawDeg);
    const distance = tiltFree ? Math.hypot(y, pitch - v.pitchDeg) : Math.abs(y);
    if (distance < bestDistance) {
      best = v;
      bestDistance = distance;
    }
  }
  if (!best) return null;
  const target = { yawDeg: best.yawDeg ?? yaw, pitchDeg: tiltFree ? best.pitchDeg : pitch };
  if (Math.abs(yawDelta(target.yawDeg, yaw)) < 0.5 && Math.abs(target.pitchDeg - pitch) < 0.5) return null;
  return target;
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
