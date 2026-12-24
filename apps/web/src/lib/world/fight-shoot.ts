import type { Stroke } from '@lifesim/bundled';
import type { Stance, V3 } from './fight-body';

// Bows and crossbows: where the arms go to use one, and what one looks like from any side. Both the 3D and the drawn
// views build it from the same few rods, so the string is always where the hand is.

const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const mix = (a: V3, b: V3, k: number): V3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const plus = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (a: V3): V3 => {
  const n = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / n, y: a.y / n, z: a.z / n };
};
const ease = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};
/** How far along `from`..`to` a phase is, eased. */
const part = (k: number, from: number, to: number) => ease((k - from) / (to - from));

/** Both hands, measured from the base of the neck; the way it points and which way is up for it; and how the body goes with that. */
export interface Shooter {
  right: V3;
  left: V3;
  dir: V3;
  up: V3;
  lean: number;
  sink: number;
  /** How far the chest is turned side on. */
  chest: number;
  /** 0 to 1: the right elbow up and back, in line with the arrow. */
  elbow: number;
  /** The right hand has the string. */
  held: boolean;
  /** One is on the string, or in the groove. */
  arrow: boolean;
  /** The string is back and stays there by itself. */
  cocked: boolean;
}
type Pose = Pick<Shooter, 'right' | 'left' | 'dir' | 'up' | 'lean' | 'sink' | 'chest' | 'elbow'>;
const pose = (right: V3, left: V3, dir: V3, up: V3, lean: number, sink: number, chest: number, elbow = 0): Pose => ({
  right,
  left,
  dir: unit(dir),
  up: unit(up),
  lean,
  sink,
  chest,
  elbow,
});
const between = (a: Pose, b: Pose, k: number): Pose => ({
  right: mix(a.right, b.right, k),
  left: mix(a.left, b.left, k),
  dir: unit(mix(a.dir, b.dir, k)),
  up: unit(mix(a.up, b.up, k)),
  lean: a.lean + (b.lean - a.lean) * k,
  sink: a.sink + (b.sink - a.sink) * k,
  chest: a.chest + (b.chest - a.chest) * k,
  elbow: a.elbow + (b.elbow - a.elbow) * k,
});

/** Up or down a little, by where it is meant to go. */
const PITCH: Record<Stroke, number> = { high: 0.1, side: 0.04, thrust: 0.03, low: -0.08 };

const BOW = {
  /** Low and across, the arrow held on the string with a finger. */
  ready: pose(v(-0.04, -0.33, 0.2), v(0.14, -0.4, 0.37), v(0.35, -0.3, 0.88), v(-0.5, 0.8, 0.3), 0.04, 0.04, -0.62),
  raised: (p: number) => pose(v(-0.05, 0.02 + p * 0.2, 0.42), v(-0.02, 0.03 + p * 0.55, 0.6), v(0, p, 1), v(-0.12, 1, -p), 0, 0.03, -1.05, 0.55),
  /** The string at the corner of the mouth. */
  drawn: (p: number) => pose(v(-0.07, 0.065 - p * 0.1, 0.0), v(-0.02, 0.05 + p * 0.55, 0.64), v(0, p, 1), v(-0.1, 1, -p), -0.02, 0.03, -1.2, 1),
  loosed: (p: number) => pose(v(-0.14, 0.06, -0.16), v(-0.02, 0.03 + p * 0.5, 0.64), v(0, p - 0.06, 1), v(-0.1, 1, 0.1), -0.02, 0.03, -1.25, 1),
  /** A hand down to the quiver at the hip. */
  quiver: pose(v(-0.3, -0.47, -0.06), v(0.1, -0.3, 0.42), v(0.3, -0.15, 0.94), v(-0.35, 0.92, 0.15), 0.05, 0.04, -0.55),
};
const CROSS = {
  ready: pose(v(-0.17, -0.33, 0.18), v(0.03, -0.38, 0.47), v(0.42, -0.24, 0.87), v(0, 1, 0.25), 0.04, 0.04, -0.4),
  /** The butt in the shoulder and the cheek on the stock. */
  aimed: (p: number) => pose(v(-0.1, -0.12, 0.2), v(-0.075, -0.045 + p * 0.3, 0.46), v(0.02, p, 1), v(0, 1, -p), 0.05, 0.06, -0.62, 0.35),
  kicked: (p: number) => pose(v(-0.11, -0.1, 0.15), v(-0.08, 0.02 + p * 0.3, 0.42), v(0.02, p + 0.12, 1), v(0, 1, -p - 0.12), 0, 0.06, -0.68, 0.35),
  /** Nose down, a foot in the stirrup, both hands on the string, and then up with it. */
  bent: pose(v(-0.09, -0.62, 0.24), v(0.09, -0.62, 0.24), v(0, -1, 0.06), v(0, 0.06, 1), 0.33, 0.2, 0),
  hauled: pose(v(-0.09, -0.52, 0.17), v(0.09, -0.52, 0.17), v(0, -1, 0.06), v(0, 0.06, 1), 0.1, 0.03, 0),
};

/** Where someone who shoots has their arms right now. Null when they are doing something else. */
export function shooterPose(s: Stance): Shooter | null {
  if (s.hold !== 'bow' && s.hold !== 'crossbow') return null;
  const k = Math.max(0, Math.min(1, s.k));
  const p = PITCH[s.stroke];
  const loaded = !!s.loaded;
  if (s.hold === 'bow') {
    const at = (q: Pose, held: boolean, arrow: boolean): Shooter => ({ ...q, held, arrow, cocked: false });
    if (s.phase === 'aim')
      return at(k < 0.32 ? between(BOW.ready, BOW.raised(p), ease(k / 0.32)) : between(BOW.raised(p), BOW.drawn(p), part(k, 0.32, 1)), true, true);
    if (s.phase === 'loose') return at(between(BOW.drawn(p), BOW.loosed(p), 1 - (1 - k) ** 3), false, false);
    if (s.phase === 'load') {
      const q = k < 0.45 ? between(BOW.loosed(p), BOW.quiver, ease(k / 0.45)) : between(BOW.quiver, BOW.ready, part(k, 0.5, 0.95));
      return at(q, k > 0.9, k > 0.5);
    }
    if (s.phase === 'ready' || s.phase === 'step') return at(BOW.ready, loaded, loaded);
    return null;
  }
  const at = (q: Pose, cocked: boolean, arrow: boolean, held = false): Shooter => ({ ...q, held, arrow, cocked });
  if (s.phase === 'aim') return at(between(CROSS.ready, CROSS.aimed(p), ease(k * 1.3)), true, true);
  if (s.phase === 'loose')
    return at(
      k < 0.25 ? between(CROSS.aimed(p), CROSS.kicked(p), ease(k * 4)) : between(CROSS.kicked(p), CROSS.ready, part(k, 0.35, 1)),
      false,
      false,
    );
  if (s.phase === 'load') {
    if (k < 0.2) return at(between(CROSS.ready, CROSS.bent, ease(k / 0.2)), false, false);
    if (k < 0.66) return at(between(CROSS.bent, CROSS.hauled, part(k, 0.28, 0.62)), false, false, true);
    return at(between(CROSS.hauled, CROSS.ready, part(k, 0.68, 0.92)), true, k > 0.9);
  }
  if (s.phase === 'ready' || s.phase === 'step') return at(CROSS.ready, loaded, loaded);
  return null;
}

// ---- What it looks like

/** A straight rod from one point to another. */
export interface Rod {
  a: V3;
  b: V3;
  /** Metres across, half of it. */
  r: number;
  c: string;
}
export interface ArrowLook {
  length: number;
  shaft: string;
  feathers: string;
}
const PLAIN_ARROW: ArrowLook = { length: 0.74, shaft: '#d8c08c', feathers: '#e9e4d4' };
const STRING = '#efe6d2';
const YEW = '#8a5a30';
const LEATHER = '#4a2f20';
const IRON = '#7d8690';

/** An arrow with its point at `tip`, going along `dir`. */
export function arrowRods(tip: V3, dir: V3, look: ArrowLook = PLAIN_ARROW): Rod[] {
  const d = unit(dir);
  const at = (back: number) => plus(tip, d, -back);
  const thick = look.length < 0.5 ? 0.0085 : 0.006;
  return [
    { a: at(look.length), b: at(0.05), r: thick, c: look.shaft },
    { a: at(0.06), b: tip, r: thick * 1.5, c: IRON },
    { a: at(look.length - 0.02), b: at(look.length - 0.02 - Math.min(0.13, look.length * 0.24)), r: thick * 3, c: look.feathers },
  ];
}

/** A bow or a crossbow in these two hands. Everything in the same terms the hands are in. */
export function launcherRods(
  at: Pick<Shooter, 'dir' | 'up' | 'held' | 'arrow' | 'cocked'> & { left: V3; right: V3 },
  weapon: Stance['weapon'],
  crossbow: boolean,
): Rod[] {
  const size = weapon.shoots?.size ?? (crossbow ? 0.72 : 1.5);
  const look = weapon.arrow ?? PLAIN_ARROW;
  const { left, right } = at;
  // Aiming, a bow points from the one hand through the other, wherever this body has them.
  const from = plus(left, right, -1);
  const reach = Math.hypot(from.x, from.y, from.z);
  const dir = !crossbow && at.held && reach > 0.12 ? unit(from) : at.dir;
  const up = unit(plus(at.up, dir, -dot(at.up, dir)));
  const out: Rod[] = [];
  const limb = (root: V3, along: V3, tip: number, back: number, r: number, c: string): V3 => {
    let last = root;
    const N = 4;
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const next = plus(plus(root, along, tip * t), dir, -back * t * t);
      out.push({ a: last, b: next, r: r * (1.15 - 0.5 * t), c });
      last = next;
    }
    return last;
  };
  if (!crossbow) {
    const pull = at.held ? Math.max(0, reach - 0.17) : 0;
    const [half, back] = [size / 2 - pull * 0.13, 0.13 + pull * 0.3];
    out.push({ a: plus(left, up, -0.065), b: plus(left, up, 0.065), r: 0.017, c: LEATHER });
    const tips = [limb(left, up, half, back, 0.014, YEW), limb(left, up, -half, back, 0.014, YEW)] as const;
    const nock = at.held ? right : mix(tips[0], tips[1], 0.5);
    for (const tip of tips) out.push({ a: tip, b: nock, r: 0.0028, c: STRING });
    if (at.arrow) out.push(...arrowRods(plus(right, dir, look.length), dir, look));
    return out;
  }
  const side = cross(up, dir);
  // Hauling on the string, the hands are on that and not on the stock.
  const hold = at.held ? plus(mix(left, right, 0.5), dir, -0.02) : right;
  const top = plus(hold, up, 0.035);
  const nose = plus(top, dir, at.held ? 0.36 : 0.44);
  out.push({ a: plus(top, dir, -0.24), b: plus(top, dir, -0.02), r: 0.03, c: YEW }, { a: plus(top, dir, -0.04), b: nose, r: 0.02, c: YEW });
  const back = at.cocked ? 0.17 : 0.1;
  const tips = [limb(nose, side, size / 2 - (at.cocked ? 0.04 : 0), back, 0.015, IRON), limb(nose, side, -size / 2 + (at.cocked ? 0.04 : 0), back, 0.015, IRON)] as const; // prettier-ignore
  const nock = at.cocked ? plus(plus(top, dir, 0.06), up, 0.022) : at.held ? plus(hold, up, 0.03) : mix(tips[0], tips[1], 0.5);
  for (const tip of tips) out.push({ a: tip, b: nock, r: 0.0035, c: STRING });
  // The stirrup.
  const front = plus(nose, dir, 0.11);
  const [l, r] = [plus(nose, side, 0.05), plus(nose, side, -0.05)];
  out.push(
    { a: l, b: plus(front, side, 0.045), r: 0.006, c: IRON },
    { a: r, b: plus(front, side, -0.045), r: 0.006, c: IRON },
    { a: plus(front, side, 0.045), b: plus(front, side, -0.045), r: 0.006, c: IRON },
  );
  if (at.arrow) out.push(...arrowRods(plus(plus(top, up, 0.028), dir, 0.07 + look.length), dir, look));
  return out;
}
