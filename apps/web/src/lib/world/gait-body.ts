import type { JointWorldMap } from '../rig3d/rig3d-types';
import { bend, type V3 } from './fight-body';

// Walking and running for figures drawn from their joints. The stride follows the ground that is really covered, so a
// planted foot stays where it is, whatever the speed; starting, stopping and turning come from the same few numbers.

export interface Gait {
  /** 0 to 1 through a whole stride, left heel first. */
  phase: number;
  /** 0 standing, 1 under way. */
  move: number;
  /** 0 walking, 1 running. */
  run: number;
  speed: number;
  /** Which way they go in their own terms: ahead, and toward their left. */
  ahead: number;
  aside: number;
  /** Leaning into getting going, and back when stopping. */
  push: number;
  /** Leaning into a turn. */
  bank: number;
  /** Seconds, for breathing. */
  t: number;
}
export const freshGait = (seed = 0): Gait => ({
  phase: (seed * 0.37) % 1,
  move: 0,
  run: 0,
  speed: 0,
  ahead: 1,
  aside: 0,
  push: 0,
  bank: 0,
  t: seed,
});

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/** Metres from one foot to the next. People lengthen their step and quicken it together as they walk faster. */
export function stepLength(speed: number, run: number): number {
  const walk = clamp(Math.sqrt(0.39 * speed), 0.3, 0.95);
  const running = clamp(speed / 2.85, 0.75, 2.1);
  return walk + (running - walk) * run;
}

/** `ahead` and `aside`: metres covered since the last time, in the body's own terms. `turned`: radians turned, left is more. */
export function stepGait(g: Gait, dt: number, ahead: number, aside: number, turned: number): void {
  if (dt <= 0) return;
  const far = Math.hypot(ahead, aside);
  const speed = Math.min(9, far / dt);
  const was = g.speed;
  g.t += dt;
  g.speed += (speed - g.speed) * ease(dt, 14);
  g.move += ((speed > 0.1 ? clamp(0.5 + speed * 0.8, 0, 1) : 0) - g.move) * ease(dt, speed > 0.1 ? 12 : 9);
  g.run += (smooth(2.25, 3.1, g.speed) - g.run) * ease(dt, 9);
  if (far > 1e-4) {
    g.ahead += (ahead / far - g.ahead) * ease(dt, 12);
    g.aside += (aside / far - g.aside) * ease(dt, 12);
  }
  g.push += (clamp(((g.speed - was) / dt) * 0.022, -0.12, 0.16) - g.push) * ease(dt, 10);
  g.bank += (clamp((turned / dt) * g.speed * 0.012, -0.14, 0.14) - g.bank) * ease(dt, 8);
  // From standing, the first step begins at once: the back foot is already pushing off.
  if (was < 0.1 && speed > 0.1 && g.move < 0.2) g.phase = Math.round(g.phase * 2) / 2 + 0.06;
  if (far > 0) g.phase = (g.phase + far / (2 * stepLength(Math.max(g.speed, 0.3), g.run))) % 1;
}

const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const [THIGH, SHIN] = [0.43, 0.42];
const HIP = 0.932;
const ANKLE = 0.07;
const REACH = THIGH + SHIN - 0.006;

/** Where one foot is along the way they go, and how high its ankle is. */
function footAt(phase: number, run: number, stride: number): { along: number; up: number; down: boolean } {
  const p = ((phase % 1) + 1) % 1;
  const stance = 0.61 - 0.32 * run;
  // The heel lands ahead and the toe leaves last, so the ankle covers less ground than the body does.
  const roll = clamp(stride * 0.15, 0.1, 0.28) + 0.06 * run;
  const travel = Math.max(0.1, stance * stride - roll);
  const [ahead, behind] = [travel * 0.46, travel * -0.54];
  if (p < stance) {
    const u = p / stance;
    // Flat on the ground and still, until the heel comes up and the foot rolls over its toes.
    const heel = smooth(0.52, 1, u);
    return { along: ahead - u * stance * stride + roll * heel, up: heel * (0.115 + 0.03 * run), down: true };
  }
  const s = (p - stance) / (1 - stance);
  const along = behind + travel * (s * s * (3 - 2 * s) * 0.75 + s * 0.25);
  // Behind, the shin folds up; coming forward, the foot skims the ground.
  const up =
    (0.115 + 0.03 * run) * (1 - smooth(0, 0.5, s)) + Math.sin(Math.min(1, s * 1.25) * Math.PI) * (0.055 + 0.3 * run) + 0.02 * Math.sin(s * Math.PI);
  return { along, up, down: false };
}

/** The body at this moment of the stride, in metres: feet on the ground, facing +Z, +X toward its own left. */
export function gaitBody(g: Gait): JointWorldMap {
  const { move: m, run: r } = g;
  const stride = 2 * stepLength(Math.max(0.3, g.speed), r);
  const breath = Math.sin(g.t * 1.7);
  const shift = Math.sin(g.t * 0.5) * 0.012 * (1 - m);
  const [L, R] = [footAt(g.phase, r, stride), footAt(g.phase + 0.5, r, stride)];
  const n = Math.hypot(g.ahead, g.aside) || 1;
  const way = { x: g.aside / n, z: g.ahead / n };
  const wide = 0.088 - 0.022 * m * Math.abs(way.z);
  const foot = (f: typeof L, side: 1 | -1) =>
    v(side * wide + way.x * f.along * m * 0.7, ANKLE + f.up * m, way.z * f.along * m + (1 - m) * 0.015 * side);
  const [lf, rf] = [foot(L, 1), foot(R, -1)];

  // Highest over a straight leg when walking; when running, highest in the air between steps.
  const wave = Math.cos(g.phase * Math.PI * 4);
  let hipY = HIP - 0.012 * m + (-0.014 * wave * (1 - r) + 0.035 * wave * r - 0.045 * r) * m + breath * 0.002;
  for (const [f, state] of [
    [lf, L],
    [rf, R],
  ] as const)
    if (state.down || m < 0.5) hipY = Math.min(hipY, f.y + Math.sqrt(Math.max(0.2, REACH * REACH - f.z * f.z - (Math.abs(f.x) - 0.09) ** 2)));
  // Over whichever foot is carrying them.
  const carried = Math.sin(g.phase * Math.PI * 2 + 0.6);
  const sway = carried * 0.018 * m * (1 - r * 0.5) + shift;
  const lean = (0.03 + 0.13 * r) * m * way.z + g.push + 0.008;
  // The hips turn with the leading leg and the shoulders against it.
  const twist = ((lf.z - rf.z) / Math.max(0.3, stride)) * 0.35;
  const hips = v(sway, hipY, -lean * 0.12);
  const hip = (side: 1 | -1) => v(hips.x + 0.094 * side, hips.y - 0.02 - side * carried * 0.008 * m, hips.z + side * twist * 0.094);
  const neck = v(hips.x + g.bank * 0.42 - sway * 0.6, hips.y + 0.48 * Math.cos(lean), hips.z + 0.48 * Math.sin(lean));
  const [lh, rh] = [hip(1), hip(-1)];
  const [lk, rk] = [bend(lh, lf, THIGH, SHIN, v(0.05, 0, 1)), bend(rh, rf, THIGH, SHIN, v(-0.05, 0, 1))];

  const arm = (side: 1 | -1) => {
    // Each arm goes with the other leg.
    const swing = -Math.cos((g.phase + (side === 1 ? 0 : 0.5)) * Math.PI * 2);
    const upper = swing * (0.36 + 0.3 * r) * m * (0.35 + 0.65 * Math.abs(way.z)) - 0.1 * r * m + lean * 0.35 + (1 - m) * 0.02;
    const flex = 0.16 + (0.1 + 0.16 * Math.max(0, swing)) * m + 1.2 * r * m;
    const out = 0.13 + 0.03 * r;
    const shoulder = v(neck.x + 0.148 * side, neck.y - 0.036 + breath * 0.003, neck.z - side * twist * 0.17);
    const reach = (from: V3, angle: number, length: number, spread: number) => {
      const flat = Math.sqrt(1 - spread * spread);
      return v(from.x + side * spread * length, from.y - Math.cos(angle) * flat * length, from.z + Math.sin(angle) * flat * length);
    };
    const elbow = reach(shoulder, upper, 0.275, out);
    return [shoulder, elbow, reach(elbow, upper + flex, 0.245, 0.02 - 0.16 * r * m)] as const;
  };
  const [ls, le, lw] = arm(1);
  const [rs, re, rw] = arm(-1);
  // The head stays level and looks where they are going.
  const head = v(neck.x + g.bank * 0.1, neck.y + 0.146, neck.z + 0.028 + lean * 0.06);
  const face = (x: number, y: number, z: number) => v(head.x + x, head.y + y, head.z + z);
  return {
    neck,
    head,
    nose: face(0, -0.015, 0.095),
    lEye: face(0.036, 0.018, 0.08),
    rEye: face(-0.036, 0.018, 0.08),
    lEar: face(0.075, 0.004, 0),
    rEar: face(-0.075, 0.004, 0),
    lShoulder: ls,
    lElbow: le,
    lWrist: lw,
    rShoulder: rs,
    rElbow: re,
    rWrist: rw,
    lHip: lh,
    lKnee: lk.mid,
    lAnkle: lk.end,
    rHip: rh,
    rKnee: rk.mid,
    rAnkle: rk.end,
  } as unknown as JointWorldMap;
}

export interface Lean {
  speed?: number;
  pitch?: number;
  roll?: number;
}
/** How far a whole figure tips, in radians: forward as they get going, back as they stop, and into a turn. `turning`: radians a second, left is more. */
export function leanOf(s: Lean, speed: number, turning: number, dt: number): { pitch: number; roll: number } {
  if (dt > 0) {
    const was = s.speed ?? speed;
    s.speed = was + (speed - was) * ease(dt, 10);
    const pitch = clamp(((s.speed - was) / dt) * 0.014, -0.09, 0.1);
    const roll = clamp(-turning * s.speed * 0.008, -0.1, 0.1);
    s.pitch = (s.pitch ?? 0) + (pitch - (s.pitch ?? 0)) * ease(dt, 9);
    s.roll = (s.roll ?? 0) + (roll - (s.roll ?? 0)) * ease(dt, 7);
  }
  return { pitch: s.pitch ?? 0, roll: s.roll ?? 0 };
}
