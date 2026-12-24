import { DEFAULT_PROP_COLORS, shade, type PropPart } from './prop-parts';

// Boats, drawn once in metres with the bow toward +Z. The hull sits a little below the surface, so the water closes
// round it in every view.

const TAR = '#6d4527';
const OAK = '#b98a57';
const DARK = '#4b3322';
const CANVAS = '#efe6d2';

/** The outline of a hull seen from above, from the middle: square-ish at the stern, coming to a point at the bow. */
function outline(w: number, d: number, bluff = 0.16): [number, number][] {
  const side = [0.62, 0.86, 1, 1, 0.94, 0.76, 0.44, bluff];
  const right = side.map((k, i): [number, number] => [(k * w) / 2, (i / (side.length - 1) - 0.5) * d]);
  return [...right, ...right.map(([x, z]): [number, number] => [-x, z]).reverse()];
}

const block = (y: number, h: number, w: number, d: number, c: string, taper: number, cap?: string): PropPart => ({
  s: 'rock',
  x: 0,
  y,
  z: 0,
  w,
  h,
  d,
  c,
  taper,
  pts: outline(w, d),
  ...(cap ? { cap } : {}),
});
const flat = (y: number, w: number, d: number, c: string): PropPart => ({ s: 'poly', x: 0, y, z: 0, w: 0, h: 0, d: 0, c, pts: outline(w, d) });
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h, d, c });

/** How high the seat of a small boat is above the water. */
export const THWART = 0.36;

export function buildBoat(kind: 'rowboat' | 'sail', w: number, d: number, accent = DEFAULT_PROP_COLORS.accent, resting = true): PropPart[] {
  const rim = 0.4;
  const hull: PropPart[] = [
    block(-0.12, rim + 0.12, w * 0.92, d * 0.95, kind === 'sail' ? accent : TAR, 1.08, OAK),
    flat(rim + 0.004, w * 0.86, d * 0.89, DARK),
    box(0, rim - 0.02, -d * 0.08, w * 0.88, 0.05, 0.26, OAK),
    box(0, rim - 0.02, -d * 0.34, w * 0.74, 0.05, 0.3, OAK),
  ];
  if (kind === 'rowboat') return resting ? [...hull, ...[-1, 1].map((s) => box(s * w * 0.2, rim + 0.03, 0.05, 0.06, 0.05, d * 0.74, OAK))] : hull;
  const mast = d * 0.16;
  return [
    ...hull,
    { s: 'cyl', x: 0, y: rim, z: mast, w: 0.09, h: 3.9, d: 0.09, c: OAK },
    box(0, rim + 0.62, mast - d * 0.27, 0.06, 0.06, d * 0.54, OAK),
    // The sail, narrowing to the masthead.
    ...Array.from({ length: 8 }, (_, i): PropPart => {
      const len = d * 0.52 * (1 - i / 8.6);
      return box(0, rim + 0.7 + i * 0.37, mast - 0.04 - len / 2, 0.035, 0.375, len, i === 5 ? accent : CANVAS);
    }),
  ];
}

/** How hard they pull, from how fast the boat is going. */
export const rowingPull = (speed: number) => Math.min(1, Math.abs(speed) / 0.6);

/** The two oars of someone rowing, `t` seconds in; `pull` is 0 with the blades still. */
export function oars(w: number, t: number, pull: number): PropPart[] {
  const phase = t * 3.1;
  const reach = Math.cos(phase) * 0.62 * pull;
  const dip = Math.max(-0.12, Math.sin(phase) * 0.34 * pull);
  const n = 16;
  return [-1, 1].flatMap((s) =>
    Array.from({ length: n }, (_, i): PropPart => {
      const k = i / (n - 1);
      const blade = i >= n - 3;
      const out = w * 0.18 + k * 1.75;
      return box(s * out, 0.5 - k * 0.36 + dip * k, 0.16 + reach * k, 0.13, 0.05, blade ? 0.17 : 0.06, blade ? OAK : shade(OAK, -0.12));
    }),
  );
}

/** A fishing boat riding at anchor. */
export function fishingBoat(): PropPart[] {
  const [w, d] = [3.2, 9];
  return [
    block(-0.3, 1.5, w * 0.9, d * 0.94, '#3f6f8f', 1.1, OAK),
    flat(1.205, w * 0.86, d * 0.88, '#8d6a48'),
    box(0, 1.2, -d * 0.18, w * 0.55, 1.7, 2.2, '#efe6d2'),
    box(0, 2.9, -d * 0.18, w * 0.65, 0.14, 2.5, '#b5563f'),
    { s: 'cyl', x: 0, y: 1.2, z: d * 0.12, w: 0.16, h: 4.6, d: 0.16, c: OAK },
    box(0, 3.6, d * 0.12 - 1, 0.1, 0.1, 2.2, OAK),
    box(w * 0.18, 1.2, d * 0.28, 0.9, 0.55, 0.8, '#c9a86a'),
  ];
}
