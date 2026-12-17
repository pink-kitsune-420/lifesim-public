import { MathUtils } from 'three';
import type { BodyAnimationId } from './rig3d-types';

const channels = [
  'serpentine-slither',
  'serpentine-coil',
  'tentacle-fan',
  'tentacle-wave',
  'tentacle-sway',
] as const satisfies readonly BodyAnimationId[];
const supported = new Set<BodyAnimationId>(['idle', 'talking', 'multi-arm-gesture', ...channels]);

/** These motions bear load on the flexible lower body. Swimming and authored lifts stay free. */
export const extensionStance = (loop: BodyAnimationId) => supported.has(loop);

/** Crossfade amplitudes while the travelling waves keep advancing along the chain.
 * Interruptions begin at the current mixture. A paused redraw does not consume time. */
export function createExtensionBlend() {
  const weights = Object.fromEntries(channels.map((id) => [id, 0])) as Record<(typeof channels)[number], number>;
  const start = { ...weights };
  let previous: string | undefined;
  let progress = 1;
  return (loop: string, dt: number) => {
    if (previous !== loop) {
      Object.assign(start, weights);
      progress = previous === undefined || dt <= 0 ? 1 : 0;
      previous = loop;
    }
    progress = Math.min(1, progress + Math.max(0, dt) / 0.4);
    const t = MathUtils.smootherstep(progress, 0, 1);
    for (const id of channels) weights[id] = MathUtils.lerp(start[id], Number(loop === id), t);
    return weights;
  };
}

/** Fraction of the remaining change to apply to the whole swimmer this frame.
 * Interruptions start at the current pose. Idle and speech share one landing. */
export function createSwimTransfer() {
  let progress = 1;
  let previous: boolean | undefined;
  return (loop: BodyAnimationId, dt: number) => {
    const swimming = loop === 'aquatic-swim';
    if (!swimming && !extensionStance(loop)) {
      previous = undefined;
      progress = 1;
      return;
    }
    if (previous !== undefined && previous !== swimming) progress = 0;
    previous = swimming;
    if (progress >= 1) return;
    const before = MathUtils.smoothstep(progress, 0, 1);
    progress = Math.min(1, progress + Math.max(0, dt) / 0.4);
    if (progress >= 1 - 1e-9) progress = 1;
    return (MathUtils.smoothstep(progress, 0, 1) - before) / (1 - before);
  };
}

/** The solver supplies the shift needed to touch the floor in the current pose.
 * Close the signed gap so a raised fin cannot overshoot and a submerged one
 * can surface gradually. On takeoff, release the last correction. */
export function createFinSupport() {
  let offset = 0;
  let gap: number | undefined;
  return (target: number | undefined, step: number | undefined) => {
    if (target !== undefined && step !== undefined) {
      gap = (gap ?? offset - target) * (1 - step);
      offset = target + gap;
    } else {
      gap = undefined;
      offset = step === undefined ? target ?? 0 : MathUtils.lerp(offset, 0, step);
    }
    return offset;
  };
}
