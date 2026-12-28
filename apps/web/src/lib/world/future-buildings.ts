import type { PropPart } from './prop-parts';
import { shade, seededRandom } from './prop-parts';

// Towers of a town in the future: dark shells, ribbons of glass, light along the edges. All face +Z with their origin
// in the middle of the footprint, like every other building.

export interface FutureStyle {
  floors: number;
  shell?: string;
  /** The light along its edges and on its sign. */
  neon?: string;
  shopfront?: boolean;
}
export const NEONS = ['#46d3ff', '#ff5fb0', '#ffb14a', '#a98bff', '#5fe8b0'];
const SHELLS = ['#56637a', '#4b586c', '#677388', '#5d6379', '#6f7c8b', '#505f6e'];
const LIT = ['#bfeaff', '#ffdf9f', '#d9ccff'];
const DARK_GLASS = '#2d4358';

export const FUTURE_PLACES: Record<string, FutureStyle> = {
  home: { floors: 5, neon: '#46d3ff' },
  homes: { floors: 6, neon: '#a98bff' },
  hostel: { floors: 4, neon: '#5fe8b0' },
  cafe: { floors: 2, neon: '#ffb14a', shopfront: true },
  takeaway: { floors: 2, neon: '#ff7a4a', shopfront: true },
  pub: { floors: 2, neon: '#ff5fb0', shopfront: true },
  bank: { floors: 6, neon: '#46d3ff', shell: '#43536b' },
  office: { floors: 7, neon: '#46d3ff' },
  clinic: { floors: 3, neon: '#5fe8b0', shell: '#c9d6de' },
  hospital: { floors: 5, neon: '#5fe8b0', shell: '#c9d6de' },
  library: { floors: 3, neon: '#a98bff' },
  gym: { floors: 2, neon: '#ff7a4a', shopfront: true },
  warehouse: { floors: 2, neon: '#ffb14a', shell: '#7b8794' },
  market: { floors: 2, neon: '#ff5fb0', shopfront: true },
};
export const FUTURE_SHOP: FutureStyle = { floors: 2, neon: '#ff5fb0', shopfront: true };

export function buildFutureBuilding(w: number, d: number, style: FutureStyle, seed: number, named: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const pick = <T>(from: readonly T[]) => from[Math.floor(rnd() * from.length)]!;
  const shell = style.shell ?? pick(SHELLS);
  const neon = style.neon ?? pick(NEONS);
  const FLOOR = 3.1;
  const parts: PropPart[] = [];
  const box = (x: number, y: number, z: number, bw: number, h: number, bd: number, c: string, glow = false) =>
    parts.push({ s: 'box', x, y, z, w: bw, h, d: bd, c, ...(glow ? { glow } : {}) });
  const glass = (): [string, boolean] => (rnd() > 0.5 ? [pick(LIT), true] : [DARK_GLASS, false]);

  /** One block of storeys, with glass round it. */
  const block = (y0: number, floors: number, bw: number, bd: number, from: number) => {
    box(0, y0, 0, bw, floors * FLOOR, bd, shell);
    const n = Math.max(2, Math.round(bw / 3.4));
    const each = (bw - 1) / n;
    for (let f = from; f < floors; f++) {
      const y = y0 + f * FLOOR + 1.05;
      for (let i = 0; i < n; i++) {
        const x = -bw / 2 + 0.5 + (i + 0.5) * each;
        for (const side of [1, -1]) box(x, y, side * (bd / 2 + 0.035), each - 0.16, 1.3, 0.07, ...glass());
      }
      for (const side of [1, -1]) box(side * (bw / 2 + 0.03), y, 0, 0.06, 1.3, bd - 1.2, ...glass());
    }
    return y0 + floors * FLOOR;
  };
  const tall = style.floors >= 5;
  const lower = tall ? style.floors - 2 : style.floors;
  let top = block(0, lower, w, d, 1);
  for (const side of [1, -1]) box(0, 0, side * (d / 2 + 0.03), w + 0.12, 0.4, 0.06, shade(shell, -0.4));
  // Light up both front corners, and along the ledge over the ground floor.
  for (const side of [1, -1]) box(side * (w / 2 - 0.12), 0.4, d / 2 + 0.045, 0.12, top - 0.5, 0.09, neon, true);
  box(0, FLOOR + 0.42, d / 2 + 0.05, w - 0.5, 0.1, 0.1, neon, true);
  box(0, top, 0, w + 0.2, 0.28, d + 0.2, shade(shell, 0.18));
  if (tall) {
    const [uw, ud] = [w * 0.72, d * 0.74];
    const y = block(top + 0.28, 2, uw, ud, 0);
    box(0, y, 0, uw + 0.2, 0.24, ud + 0.2, shade(shell, 0.18));
    box(0, y - 0.2, ud / 2 + 0.05, uw, 0.1, 0.1, neon, true);
    top = y - 0.04;
  }
  // What stands on the roof: a cooler, and a mast with a warning light.
  box(-w * 0.18, top + 0.28, -d * 0.1, 1.6, 0.8, 1.2, '#8d99a6');
  if (rnd() > 0.35) {
    const h = 1.6 + rnd() * 2.2;
    parts.push({ s: 'cyl', x: w * 0.2, y: top + 0.28, z: -d * 0.08, w: 0.1, h, d: 0.1, c: '#9aa6b2' });
    parts.push({ s: 'ball', x: w * 0.2, y: top + 0.24 + h, z: -d * 0.08, w: 0.22, h: 0.22, d: 0.22, c: '#ff5a4a', glow: true });
  }

  // The ground floor: a wide lit window either side of the door, or shutters.
  const sw = w / 2 - 1.3;
  for (const side of [1, -1]) {
    const x = side * (0.95 + sw / 2);
    if (style.shopfront) {
      box(x, 0.5, d / 2 + 0.04, sw, 2, 0.08, shade(shell, -0.45));
      box(x, 0.6, d / 2 + 0.06, sw - 0.2, 1.8, 0.12, '#ffe6b8', true);
      box(x, 1.45, d / 2 + 0.07, sw - 0.2, 0.06, 0.14, shade(shell, -0.45));
    } else for (const k of [0.6, 1.2, 1.8]) box(x, k, d / 2 + 0.04, sw - 0.3, 0.42, 0.08, shade(shell, -0.16));
  }
  box(0, 0, d / 2 + 0.05, 1.5, 2.45, 0.1, neon, true);
  box(0, 0, d / 2 + 0.07, 1.3, 2.33, 0.14, shade(shell, -0.55));
  box(0, 0.2, d / 2 + 0.08, 0.9, 1.9, 0.16, '#9fd6ea', true);
  box(0, 0, d / 2 + 0.45, 2, 0.08, 0.9, '#8c97a3');
  if (named) {
    // The name goes on this one.
    box(0, 2.78, d / 2 + 0.09, Math.min(w - 0.6, 6), 0.62, 0.18, '#1b2330');
    parts[parts.length - 1]!.board = true;
    // A sign that hangs out over the pavement, to be seen from down the street.
    const y = 3.8;
    const h = Math.min(3.2, top - y - 0.3);
    if (h > 1) {
      box(w / 2 - 0.7, y, d / 2 + 0.5, 0.2, h, 0.95, '#1b2330');
      box(w / 2 - 0.7, y + 0.12, d / 2 + 0.52, 0.26, h - 0.24, 0.75, neon, true);
    }
  }
  return parts;
}
