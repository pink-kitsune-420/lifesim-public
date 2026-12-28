import { limb } from './plants';
import { shade, type PropPart } from './prop-parts';

/**
 * A spoked wheel with an iron tyre, rolling along z. `s` is the side of the vehicle it is on, `x` how far out from the
 * middle, and `size` how high it stands.
 */
export function wagonWheel(s: 1 | -1, x: number, z: number, size: number, look: { metal?: string; wood?: string; tyre?: string } = {}): PropPart[] {
  const { metal = '#4a4540', wood = '#8f6540', tyre = '#2b2a2c' } = look;
  const r = size / 2;
  const plate = (out: number, across: number, thick: number, c: string): PropPart => ({ s: 'ball', x: s * (x + out), y: r - across / 2, z, w: thick, h: across, d: across, c, sharp: true }); // prettier-ignore
  return [
    { s: 'ball', x: s * x, y: 0, z, w: 0.1, h: size, d: size, c: tyre },
    plate(0.03, size * 0.9, 0.06, shade(wood, -0.08)),
    plate(0.035, size * 0.7, 0.06, shade(wood, -0.55)),
    ...[0, 1, 2, 3].map((i) => {
      const turn = ((i + 0.5) / 4) * Math.PI;
      const [up, on] = [Math.sin(turn) * r * 0.8, Math.cos(turn) * r * 0.8];
      return limb(s * (x + 0.07), r - up, z - on, 0, up * 2, on * 2, 0.05, wood, 1);
    }),
    plate(0.075, size * 0.24, 0.1, metal),
  ];
}
