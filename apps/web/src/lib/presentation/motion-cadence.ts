// Presentation-only motion cadence timing (Phase 5).
// Pure math with zero engine or simulation dependencies: stepped frame pacing,
// pose holds, and stepped camera turns never alter simulation time, replay, or physics.

export type MotionCadenceId = 'smooth' | '24fps' | '12fps';
export type Flat2DCadence = MotionCadenceId;
export type CadenceOverride = 'auto' | MotionCadenceId;

export interface MotionCadencePolicy {
  cadence: MotionCadenceId;
  /** Number of cadence intervals per stepped beat (1 = on 1s at 24fps or on 2s at 12fps; >= 2 holds frames). */
  holdFrames: number;
  /** Optional pose-hold beat count triggered when a discrete pose/clip transition begins. */
  poseHoldFrames: number;
  /** Whether eased camera turns and auto-spin step on the same beat as character motion. */
  stepCameraTurn: boolean;
}

export interface MotionStepResult {
  stepDt: number;
  animElapsed: number;
  advanced: boolean;
  beatIndex: number;
  intervalSec: number;
}

export interface MotionCadenceOption {
  id: CadenceOverride;
  label: string;
  shortLabel: string;
  fps: number | null;
  description: string;
}

export const MOTION_CADENCE_OPTIONS: readonly MotionCadenceOption[] = [
  {
    id: 'auto',
    label: 'Auto (from style)',
    shortLabel: 'Auto',
    fps: null,
    description: 'Use the active art style default cadence.',
  },
  {
    id: 'smooth',
    label: 'Smooth (60 FPS)',
    shortLabel: '60 FPS',
    fps: 60,
    description: 'Continuous smooth motion and camera turns.',
  },
  {
    id: '24fps',
    label: '24 FPS (Anime on 1s)',
    shortLabel: '24 FPS',
    fps: 24,
    description: 'Classic theatrical anime frame cadence.',
  },
  {
    id: '12fps',
    label: '12 FPS (Limited / on 2s)',
    shortLabel: '12 FPS',
    fps: 12,
    description: 'Crisp stepped animation on 2s with held poses and stepped camera turns.',
  },
];

export const SMOOTH_CADENCE_POLICY: Readonly<MotionCadencePolicy> = {
  cadence: 'smooth',
  holdFrames: 1,
  poseHoldFrames: 0,
  stepCameraTurn: false,
};

export const CADENCE_24FPS_POLICY: Readonly<MotionCadencePolicy> = {
  cadence: '24fps',
  holdFrames: 1,
  poseHoldFrames: 0,
  stepCameraTurn: false,
};

export const CADENCE_12FPS_POLICY: Readonly<MotionCadencePolicy> = {
  cadence: '12fps',
  holdFrames: 1,
  poseHoldFrames: 1,
  stepCameraTurn: true,
};

export function cadenceFps(cadence: MotionCadenceId): number {
  if (cadence === '12fps') return 12;
  if (cadence === '24fps') return 24;
  return 0;
}

export function cadenceIntervalSec(cadence: MotionCadenceId, holdFrames = 1): number {
  const fps = cadenceFps(cadence);
  if (fps <= 0) return 0;
  const holds = Number.isFinite(holdFrames) ? Math.max(1, Math.round(holdFrames)) : 1;
  return holds / fps;
}

export function resolveEffectiveCadencePolicy(
  stylePolicy: MotionCadencePolicy,
  override?: CadenceOverride,
): MotionCadencePolicy {
  if (!override || override === 'auto') {
    return {
      cadence: stylePolicy.cadence,
      holdFrames: Math.max(1, Math.round(stylePolicy.holdFrames || 1)),
      poseHoldFrames: Math.max(0, Math.round(stylePolicy.poseHoldFrames || 0)),
      stepCameraTurn: Boolean(stylePolicy.stepCameraTurn),
    };
  }
  if (override === 'smooth') {
    return { ...SMOOTH_CADENCE_POLICY };
  }
  if (override === '24fps') {
    return {
      cadence: '24fps',
      holdFrames: 1,
      poseHoldFrames: stylePolicy.cadence === '24fps' ? Math.max(0, Math.round(stylePolicy.poseHoldFrames || 0)) : 0,
      stepCameraTurn: Boolean(stylePolicy.stepCameraTurn),
    };
  }
  return {
    cadence: '12fps',
    holdFrames: Math.max(1, Math.round(stylePolicy.holdFrames || 1)),
    poseHoldFrames: Math.max(Math.max(0, Math.round(stylePolicy.poseHoldFrames || 0)), 1),
    stepCameraTurn: true,
  };
}

export function quantizePresentationTime(
  seconds: number,
  policy: Pick<MotionCadencePolicy, 'cadence' | 'holdFrames'>,
): number {
  if (!Number.isFinite(seconds)) return 0;
  const interval = cadenceIntervalSec(policy.cadence, policy.holdFrames);
  if (interval <= 0) return seconds;
  return Math.floor((seconds + 1e-9) / interval) * interval;
}

export function quantizePresentationMs(
  elapsedMs: number,
  durationMs: number,
  policy: Pick<MotionCadencePolicy, 'cadence' | 'holdFrames' | 'stepCameraTurn'>,
): number {
  if (durationMs <= 0) return 0;
  const clamped = Math.min(durationMs, Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0));
  if (!policy.stepCameraTurn || policy.cadence === 'smooth' || clamped >= durationMs) return clamped;
  const stepMs = cadenceIntervalSec(policy.cadence, policy.holdFrames) * 1000;
  if (stepMs <= 0) return clamped;
  return Math.min(durationMs, Math.floor((clamped + 1e-6) / stepMs) * stepMs);
}

export interface MotionCadenceStepper {
  step: (rawDt: number, rawElapsed: number, policy: MotionCadencePolicy) => MotionStepResult;
  triggerPoseHold: (beats?: number) => void;
  reset: (elapsedSec?: number) => void;
}

export function createMotionCadenceStepper(): MotionCadenceStepper {
  let hasEmitted = false;
  let lastCadence: MotionCadenceId | null = null;
  let accumSec = 0;
  let heldSec = 0;
  let steppedElapsedSec = 0;
  let remainingHoldBeats = 0;
  let beatIndex = 0;

  return {
    step(rawDt: number, rawElapsed: number, policy: MotionCadencePolicy): MotionStepResult {
      const dt = Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 0;
      const elapsed = Number.isFinite(rawElapsed) ? rawElapsed : 0;

      if (policy.cadence === 'smooth') {
        hasEmitted = true;
        lastCadence = 'smooth';
        accumSec = 0;
        heldSec = 0;
        remainingHoldBeats = 0;
        steppedElapsedSec = elapsed;
        beatIndex++;
        return { stepDt: dt, animElapsed: elapsed, advanced: true, beatIndex, intervalSec: 0 };
      }

      const intervalSec = cadenceIntervalSec(policy.cadence, policy.holdFrames);
      if (!hasEmitted || lastCadence !== policy.cadence) {
        hasEmitted = true;
        lastCadence = policy.cadence;
        accumSec = 0;
        heldSec = 0;
        steppedElapsedSec = elapsed;
        beatIndex++;
        return { stepDt: dt, animElapsed: steppedElapsedSec, advanced: true, beatIndex, intervalSec };
      }

      accumSec += dt;
      if (accumSec + 1e-9 < intervalSec) {
        return { stepDt: 0, animElapsed: steppedElapsedSec, advanced: false, beatIndex, intervalSec };
      }

      const wholeSteps = Math.floor((accumSec + 1e-9) / intervalSec);
      const consumed = wholeSteps * intervalSec;
      accumSec = Math.max(0, accumSec - consumed);

      if (remainingHoldBeats > 0) {
        if (remainingHoldBeats >= wholeSteps) {
          remainingHoldBeats -= wholeSteps;
          heldSec += consumed;
          beatIndex += wholeSteps;
          return { stepDt: 0, animElapsed: steppedElapsedSec, advanced: false, beatIndex, intervalSec };
        }
        remainingHoldBeats = 0;
        const releaseDt = heldSec + consumed;
        heldSec = 0;
        steppedElapsedSec += releaseDt;
        beatIndex += wholeSteps;
        return { stepDt: releaseDt, animElapsed: steppedElapsedSec, advanced: true, beatIndex, intervalSec };
      }

      const releaseDt = heldSec + consumed;
      heldSec = 0;
      steppedElapsedSec += releaseDt;
      beatIndex += wholeSteps;
      return { stepDt: releaseDt, animElapsed: steppedElapsedSec, advanced: true, beatIndex, intervalSec };
    },

    triggerPoseHold(beats = 0): void {
      const n = Number.isFinite(beats) ? Math.max(0, Math.round(beats)) : 0;
      if (n > remainingHoldBeats) remainingHoldBeats = n;
    },

    reset(elapsedSec = 0): void {
      hasEmitted = false;
      lastCadence = null;
      accumSec = 0;
      heldSec = 0;
      steppedElapsedSec = Number.isFinite(elapsedSec) ? elapsedSec : 0;
      remainingHoldBeats = 0;
      beatIndex = 0;
    },
  };
}
