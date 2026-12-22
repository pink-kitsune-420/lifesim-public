export interface Spring1DOptions {
  /** Natural oscillation frequency in Hz (default 2.4). */
  frequencyHz?: number;
  /** Damping ratio: 1.0 = critical, <1 = bouncy under-damped, >1 = overdamped (default 0.65). */
  dampingRatio?: number;
  /** Maximum displacement from target in units/radians (default Infinity). */
  maxOffset?: number;
}

export interface Spring1D {
  value: number;
  velocity: number;
  step: (target: number, dt: number, impulseVel?: number) => number;
  reset: (value?: number) => void;
}

/**
 * Allocation-free damped harmonic oscillator with safe substepping.
 * Returns the current value unchanged when `dt <= 0` so paused frames stay deterministic.
 */
export function createSpring1D(opts: Spring1DOptions = {}): Spring1D {
  const freq = Math.max(0.2, Math.min(20, opts.frequencyHz ?? 2.4));
  const zeta = Math.max(0.15, Math.min(2.0, opts.dampingRatio ?? 0.65));
  const omega = freq * Math.PI * 2;
  const omegaSq = omega * omega;
  const damp = 2 * zeta * omega;
  const maxOffset = opts.maxOffset ?? Infinity;

  let value = 0;
  let velocity = 0;
  let initialized = false;
  const maxStep = 1 / 60;

  return {
    get value() {
      return value;
    },
    set value(v: number) {
      value = v;
      initialized = true;
    },
    get velocity() {
      return velocity;
    },
    set velocity(v: number) {
      velocity = v;
    },
    step(target: number, dt: number, impulseVel = 0): number {
      if (!initialized) {
        value = target;
        velocity = 0;
        initialized = true;
        return value;
      }
      if (dt <= 0) return value;
      let remain = Math.min(dt, 0.1);
      if (impulseVel !== 0 && Number.isFinite(impulseVel)) {
        velocity += impulseVel;
      }
      while (remain > 1e-6) {
        const h = remain > maxStep ? maxStep : remain;
        const accel = omegaSq * (target - value) - damp * velocity;
        velocity += accel * h;
        value += velocity * h;
        if (Number.isFinite(maxOffset)) {
          const diff = value - target;
          if (diff > maxOffset) {
            value = target + maxOffset;
            if (velocity > 0) velocity *= -0.2;
          } else if (diff < -maxOffset) {
            value = target - maxOffset;
            if (velocity < 0) velocity *= -0.2;
          }
        }
        remain -= h;
      }
      return value;
    },
    reset(next = 0) {
      value = next;
      velocity = 0;
      initialized = true;
    },
  };
}

export interface SpringChain {
  step: (targets: ArrayLike<number>, dt: number, rootImpulseVel?: number) => ArrayLike<number>;
  reset: (value?: number) => void;
}

/** Cascading damped chain for tails: tip segments lag behind and whip gently past the root. */
export function createSpringChain(count: number, baseOpts: Spring1DOptions = {}): SpringChain {
  const baseFreq = baseOpts.frequencyHz ?? 2.6;
  const baseDamp = baseOpts.dampingRatio ?? 0.62;
  const springs = Array.from({ length: count }, (_, i) =>
    createSpring1D({
      frequencyHz: Math.max(0.8, baseFreq * (1 - i * 0.08)),
      dampingRatio: Math.max(0.35, baseDamp - i * 0.03),
      maxOffset: baseOpts.maxOffset ?? 0.65,
    }),
  );
  const out = new Float64Array(count);
  return {
    step(targets, dt, rootImpulseVel = 0) {
      for (let i = 0; i < springs.length; i++) {
        const target = targets[i] ?? 0;
        const impulse = rootImpulseVel * (1 + i * 0.2);
        out[i] = springs[i]!.step(target, dt, impulse);
      }
      return out;
    },
    reset(v = 0) {
      for (const s of springs) s.reset(v);
      out.fill(v);
    },
  };
}

export const SPRING_PRESETS = {
  tail: { frequencyHz: 2.8, dampingRatio: 0.58, maxOffset: 0.55 },
  ear: { frequencyHz: 4.5, dampingRatio: 0.52, maxOffset: 0.28 },
  wing: { frequencyHz: 2.2, dampingRatio: 0.72, maxOffset: 0.6 },
} as const;
