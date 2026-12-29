import type { Rod } from './fight-shoot';

type V = { x: number; y: number; z: number };

/** What somebody works with, by what they are doing. */
const TOOLS = new Set(['chopping', 'sawing', 'chainsawing', 'hammering', 'spraying', 'brushing', 'chalking']);
export const hasTool = (motion: string | undefined): motion is string => !!motion && TOOLS.has(motion);
/** Seconds one stroke takes. */
export const STROKE: Record<string, number> = { chopping: 1.5, sawing: 1.1, chainsawing: 0.24, hammering: 0.8 };

const HAFT = '#b98a55';
const STEEL = '#aeb8c2';
const EDGE = '#e4eaf0';

/** Which way an axe points from the right hand, ahead and up, at 0 (over the shoulder) to 1 (in the wood). */
const swung = (k: number): [ahead: number, up: number] => {
  const a = 2.75 - 2.95 * k;
  return [Math.cos(a), Math.sin(a)];
};
const strokeAt = (motion: string, seconds: number) => Math.sin(((((seconds / STROKE[motion]!) % 1) + 1) % 1) * Math.PI) ** 2;

/** An axe or a saw in someone's right hand. `yaw` is the way they face; `seconds` the clock their body moves by. */
export function toolRods(motion: string, seconds: number, hand: V, yaw: number): Rod[] {
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (ahead: number, up: number, from: V = hand): V => ({ x: from.x + fx * ahead, y: from.y + up, z: from.z + fz * ahead });
  if (motion === 'chopping') {
    const [a, u] = swung(strokeAt(motion, seconds));
    // The edge goes before the back of the head, whichever way the swing is.
    const [ea, eu] = [u, -a];
    const head = at(a * 0.46, u * 0.46);
    const from = (e: number, along = 0) => at(ea * e + a * along, eu * e + u * along, head);
    return [
      { a: at(-a * 0.34, -u * 0.34), b: at(a * 0.52, u * 0.52), r: 0.016, c: HAFT },
      { a: from(-0.045), b: from(0.07), r: 0.032, c: STEEL },
      { a: from(0.1, -0.06), b: from(0.1, 0.06), r: 0.02, c: STEEL },
      { a: from(0.125, -0.075), b: from(0.125, 0.075), r: 0.008, c: EDGE },
    ];
  }
  if (motion === 'hammering') {
    // Up beside the ear, and down on the nail.
    const a = 2.1 - 2 * strokeAt(motion, seconds);
    const [ax, up] = [Math.cos(a), Math.sin(a)];
    const head = at(ax * 0.27, up * 0.27);
    return [
      { a: at(-ax * 0.05, -up * 0.05), b: head, r: 0.013, c: HAFT },
      { a: at(up * 0.05, -ax * 0.05, head), b: at(-up * 0.05, ax * 0.05, head), r: 0.018, c: STEEL },
      // The face it strikes with.
      { a: at(up * 0.05, -ax * 0.05, head), b: at(up * 0.08, -ax * 0.08, head), r: 0.026, c: EDGE },
    ];
  }
  if (motion === 'spraying')
    return [
      { a: at(0.03, -0.09), b: at(0.03, 0.07), r: 0.033, c: '#c9ced6' },
      { a: at(0.03, -0.05), b: at(0.03, 0.03), r: 0.034, c: '#d0453c' },
      { a: at(0.03, 0.07), b: at(0.03, 0.105), r: 0.017, c: '#f4f1ea' },
    ];
  if (motion === 'brushing')
    return [
      { a: at(-0.05, -0.08), b: at(0.09, 0.09), r: 0.008, c: HAFT },
      { a: at(0.09, 0.09), b: at(0.105, 0.108), r: 0.013, c: STEEL },
      { a: at(0.105, 0.108), b: at(0.135, 0.145), r: 0.015, c: '#4a2c1d' },
    ];
  if (motion === 'chalking') return [{ a: at(0.02, 0), b: at(0.08, 0.05), r: 0.012, c: '#f4f1ea' }];
  if (motion === 'chainsawing')
    return [
      { a: at(-0.06, -0.02), b: at(0.2, -0.05), r: 0.075, c: '#d9652b' },
      { a: at(-0.1, 0.05), b: at(0.12, 0.07), r: 0.014, c: '#2b2f36' },
      { a: at(0.24, -0.06), b: at(0.66, -0.1), r: 0.032, c: STEEL },
    ];
  // A thin blade strained in a bow of tube.
  const pts = [at(0, 0.02), at(0.06, 0.17), at(0.6, 0.17), at(0.68, -0.05)];
  return [
    { a: at(-0.02, -0.05), b: at(0.7, -0.05), r: 0.007, c: EDGE },
    ...[0, 1, 2].map((i) => ({ a: pts[i]!, b: pts[i + 1]!, r: 0.013, c: '#c8452f' })),
    { a: at(0, 0.03), b: at(-0.02, -0.06), r: 0.016, c: '#2b2f36' },
  ];
}
/** What takes both hands. */
const BOTH = new Set(['chopping', 'chainsawing']);
/** Where the left hand goes on it, or null for a tool that leaves it free. */
export function otherHand(motion: string, seconds: number, hand: V, yaw: number): V | null {
  if (!BOTH.has(motion)) return null;
  const [a, u] = motion === 'chopping' ? swung(strokeAt(motion, seconds)).map((v) => v * -0.27) : [0.12, 0.07];
  return { x: hand.x + Math.sin(yaw) * a!, y: hand.y + u!, z: hand.z + Math.cos(yaw) * a! };
}
