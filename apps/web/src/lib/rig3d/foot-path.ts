// The way feet go over the ground when walking and running, the same for every figure, drawn or modelled. A planted
// foot stays where it is: only its place under the body changes, by exactly the ground covered.

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** Metres from one foot to the next. People lengthen their step and quicken it together as they walk faster. */
export function stepLength(speed: number, run: number): number {
  const walk = clamp(Math.sqrt(0.39 * speed), 0.3, 0.95);
  const running = clamp(speed / 2.85, 0.75, 2.1);
  return walk + (running - walk) * run;
}

/** Where one foot is along the way they go, and how high its ankle is. */
export function footAt(phase: number, run: number, stride: number, stance = 0.61 - 0.32 * run): { along: number; up: number; down: boolean } {
  const p = ((phase % 1) + 1) % 1;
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

/** A leg as it was built, in metres. Angles are in the plane it swings in, from straight down, forward being more. */
export interface LegBuild {
  thigh: number;
  shin: number;
  thighRest: number;
  shinRest: number;
  /** From the hip joint down to the ankle when standing. */
  drop: number;
  /** From the ankle to the ball of the foot: ahead of it, and below. */
  ball: { ahead: number; below: number };
  /** From the middle of the pelvis out to the hip joint. */
  hip: number;
}

export interface LegBends {
  thigh: number;
  /** Out to the side. Left is more. */
  spread: number;
  knee: number;
  ankle: number;
  toe: number;
}

export interface Stride {
  phase: number;
  run: number;
  /** Metres for two steps. */
  length: number;
  /** The way they go in their own terms, a unit long: ahead, and toward their left. */
  ahead: number;
  aside: number;
  /** How far the pelvis is tipped forward and turned to the left. */
  tip: number;
  turn: number;
}

/** The turn of the pelvis that goes with a stride: toward whichever leg is behind. */
export function strideTurn(s: Pick<Stride, 'phase' | 'run' | 'length' | 'ahead'>): number {
  const [l, r] = [footAt(s.phase, s.run, s.length), footAt(s.phase + 0.5, s.run, s.length)];
  return ((r.along - l.along) / Math.max(0.3, s.length)) * 0.17 * s.ahead;
}

/** How finely a step is looked at to plan the height of the hips. */
const STEP_PARTS = 40;

/** Both legs reaching where their feet are, and how far the hips sink or rise for it. Pitch is less forward, as bones have it. */
export function strideLegs(build: LegBuild, s: Stride): { hipY: number; left: LegBends; right: LegBends } {
  // The quicker someone goes, the less of each stride a foot is down.
  const stance = (0.61 - 0.08 * smooth(1.2, 1.9, s.length)) * (1 - s.run) + (0.29 - 0.05 * smooth(2, 3.2, s.length)) * s.run;
  const { ahead: fore, below } = build.ball;
  /** Where the ankle goes when the foot tips up on its ball, which stays where it is. */
  const tipped = (a: number) => ({
    along: fore - fore * Math.cos(a) + below * Math.sin(a),
    up: fore * Math.sin(a) + below * Math.cos(a) - below,
  });
  const lift = 0.115 + 0.03 * s.run;
  const pushed = Math.asin(Math.min(0.93, (lift + below) / Math.hypot(fore, below))) - Math.atan2(below, fore);
  const heel = 0.24 - 0.14 * s.run;
  // The toes leave the ground where the foot has rolled to.
  const [off, last] = [tipped(pushed), footAt(stance, s.run, s.length, stance)];
  const reach = build.thigh + build.shin - 0.004;
  // The foot lands as far ahead as it can leave behind with the hips at the same height.
  const span = stance * s.length - off.along;
  let [flat, wide] = [span * 0.35, span * 0.15];
  for (let i = 0; i < 6; i++, wide /= 2) {
    const tall = (d: number) => Math.sqrt(Math.max(0.05, reach * reach - d * d));
    flat += tall(flat) > tall(span - flat) + off.up ? wide : -wide;
  }
  const start = footAt(0, s.run, s.length, stance).along;
  const gap = { along: flat - stance * s.length + off.along - last.along, up: off.up - last.up };
  const foot = (at: number, side: 1 | -1, turn: number) => {
    const phase = ((at % 1) + 1) % 1;
    const down = phase < stance;
    let along: number, up: number, sole: number;
    if (down) {
      const u = phase / stance;
      const a = pushed * smooth(0.42, 1, u);
      const roll = tipped(a);
      // Toes up as the heel lands, then flat, then up on the toes.
      sole = a - heel * (1 - smooth(0, 0.2, u));
      [along, up] = [flat - phase * s.length + roll.along, roll.up];
    } else {
      const u = (phase - stance) / (1 - stance);
      const at = footAt(phase, s.run, s.length, stance);
      const left = 1 - smooth(0, 0.85, u);
      const land = smooth(0.15, 1, u);
      sole = pushed * (1 - smooth(0, 0.55, u)) - heel * smooth(0.3, 0.8, u);
      [along, up] = [at.along + gap.along * left + (flat - start) * land, at.up + gap.up * left];
    }
    return {
      down,
      up,
      sole,
      toe: down ? -Math.max(0, sole) : -pushed * (1 - smooth(0, 0.3, (phase - stance) / (1 - stance))),
      ahead: along * s.ahead + side * build.hip * Math.sin(turn),
      // Feet fall nearer the line they walk along than the hips are wide.
      aside: along * s.aside * 0.7 - side * build.hip * 0.3 * Math.abs(s.ahead),
    };
  };
  const over = (f: { ahead: number; aside: number; up: number }) =>
    f.up - build.drop + Math.sqrt(Math.max(0.1, reach * reach - f.ahead ** 2 - f.aside ** 2));
  // Long steps bring the hips down, and they don't come all the way up again in between.
  const most = over({ ahead: flat, aside: 0, up: 0 }) + 0.04 + 0.1 * s.run;
  /** As high as the hips can be at some point of the stride with the feet that are down still reaching the ground. */
  const highest = (phase: number) => {
    // Highest over a straight leg when walking; when running, highest in the air between steps.
    const wave = Math.cos(phase * Math.PI * 4);
    let y = Math.min(most, -0.01 - 0.014 * wave * (1 - s.run) + 0.035 * wave * s.run - 0.03 * s.run);
    const turn = strideTurn({ ...s, phase });
    for (const side of [1, -1] as const) {
      const f = foot(phase + (side < 0 ? 0.5 : 0), side, turn);
      if (f.down) y = Math.min(y, over(f));
    }
    return y;
  };
  // They glide from one low point to the next: always under that height, and never turning up or down at once.
  const limits = Array.from({ length: STEP_PARTS }, (_, i) => highest((i / STEP_PARTS) * 0.5));
  const curve = 0.65 + 0.75 * s.run;
  const glide = (phase: number) =>
    limits.reduce((y, limit, i) => {
      const off = ((((phase * 2 - i / STEP_PARTS) % 1) + 1.5) % 1) - 0.5;
      return Math.min(y, limit + curve * (off / 2) ** 2);
    }, Infinity);
  let hipY = 0;
  for (let i = -3; i <= 3; i++) hipY += glide(s.phase + i * 0.02) / 7;
  const feet = [foot(s.phase, 1, s.turn), foot(s.phase + 0.5, -1, s.turn)];
  const [left, right] = feet.map((f): LegBends => {
    const down = build.drop + hipY - f.up;
    const far = clamp(Math.hypot(f.ahead, down, f.aside), Math.abs(build.thigh - build.shin) + 0.05, reach);
    const line = Math.atan2(f.ahead, down);
    const inside = (a: number, b: number, c: number) => Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1));
    const thigh = line + inside(build.thigh, far, build.shin);
    const shin = line - inside(build.shin, far, build.thigh);
    const pitch = { thigh: build.thighRest - thigh, shin: build.shinRest - shin };
    return {
      thigh: pitch.thigh - s.tip,
      spread: Math.atan2(f.aside, down),
      knee: pitch.shin - pitch.thigh,
      ankle: f.sole - pitch.shin,
      toe: f.toe,
    };
  }) as [LegBends, LegBends];
  return { hipY, left, right };
}
