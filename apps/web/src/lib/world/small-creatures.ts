import { alienCreature, isAlienCreature, type AlienCreature } from './alien-creatures';
import type { AnimalShape, Tube } from './animal-body';
import { shade } from './prop-parts';

/** Birds and squirrels: the same rounded shapes as larger animals, but simple enough for a whole flock. */
export type Fish = 'sardine' | 'clownfish' | 'angelfish' | 'lanternfish' | 'perch' | 'carp' | 'turtle';
export type SmallCreature = 'pigeon' | 'sparrow' | 'crow' | 'squirrel' | AlienCreature | Fish;

export interface SmallPose {
  /** Birds: 0 standing, 1 in the air. Squirrels: 1 against a trunk. */
  up: number;
  /** Seconds, for wings and quick little moves. */
  t: number;
  /** Head down at the ground. */
  peck: number;
}

const LOOKS: Record<
  Exclude<SmallCreature, Fish | AlienCreature>,
  { size: number; body: string; head: string; wing: string; belly: string; beak: string }
> = {
  pigeon: { size: 1, body: '#8f98a6', head: '#59677a', wing: '#a9b1bc', belly: '#a3aab5', beak: '#d8a07a' },
  sparrow: { size: 0.55, body: '#94714f', head: '#7a5638', wing: '#6d4f36', belly: '#d8c7ad', beak: '#5a4a3a' },
  crow: { size: 1.35, body: '#35343d', head: '#2b2a33', wing: '#2b2a33', belly: '#3d3c46', beak: '#23222a' },
  squirrel: { size: 1, body: '#a5613a', head: '#a5613a', wing: '#a5613a', belly: '#efdfc8', beak: '#2b2220' },
};

/** Half their length, how deep and how wide they are, and their colours. */
const FISH: Record<Fish, { long: number; tall: number; wide: number; body: string; belly: string; fin: string; band?: string }> = {
  sardine: { long: 0.13, tall: 0.032, wide: 0.022, body: '#7f9fb4', belly: '#dfe9ee', fin: '#93adbd' },
  clownfish: { long: 0.1, tall: 0.05, wide: 0.026, body: '#ee7d2f', belly: '#f6a04e', fin: '#d9601c', band: '#fbf4e8' },
  angelfish: { long: 0.12, tall: 0.095, wide: 0.022, body: '#f2cf4a', belly: '#f9e79a', fin: '#4a6fb5', band: '#3b5a9a' },
  lanternfish: { long: 0.13, tall: 0.05, wide: 0.032, body: '#31405f', belly: '#46587c', fin: '#273450', band: '#9df3e4' },
  perch: { long: 0.17, tall: 0.062, wide: 0.032, body: '#7f8b4a', belly: '#d9cf9c', fin: '#c9693a', band: '#5a6434' },
  carp: { long: 0.33, tall: 0.105, wide: 0.066, body: '#a57a45', belly: '#e0c48f', fin: '#8b5f34' },
  turtle: { long: 0.42, tall: 0.12, wide: 0.3, body: '#5d7a4c', belly: '#cdbd86', fin: '#7d9562' },
};

/** A caught fish by its look and weight, hanging head up from a line, or lying on its belly when it is too big for that. */
export function caughtFish(
  look: { body: string; belly: string; fin: string; shape: 'slim' | 'deep' | 'flat' | 'eel' },
  kg: number,
): { shape: AnimalShape; long: number } {
  const [stretch, tall, wide] = { slim: [0.23, 0.22, 0.13], deep: [0.19, 0.33, 0.16], flat: [0.2, 0.42, 0.07], eel: [0.42, 0.075, 0.07] }[look.shape];
  const long = Math.max(0.09, Math.min(1.25, stretch! * Math.cbrt(kg)));
  const lying = fishForm('perch', { ...look, long, tall: long * tall!, wide: long * wide! }, 0);
  if (long > 0.62) return { shape: lying, long };
  const up = ([x, y, z]: readonly [number, number, number]) => [x, z, -y] as const;
  return {
    long,
    shape: {
      ...lying,
      tubes: lying.tubes.map((q) => ({ ...q, pts: q.pts.map(([x, y, z, r]) => [...up([x, y, z]), r] as const) })),
      marks: lying.marks.map((m) => ({ ...m, at: up(m.at), n: up(m.n) })),
    },
  };
}

const fishShape = (kind: Fish, t: number): AnimalShape => fishForm(kind, FISH[kind], t);
function fishForm(kind: Fish, f: (typeof FISH)[Fish], t: number): AnimalShape {
  const { long: l, tall: h } = f;
  const eyes = (z: number, y: number, x: number, r: number) =>
    [1, -1].map((s) => ({ at: [s * x, y, z] as const, n: [s, 0, 0] as const, r, c: '#14131a', eye: true }));
  if (kind === 'turtle') {
    const beat = Math.sin(t * 2.4);
    return {
      barrel: 0,
      tubes: [
        { pts: [[0, 0, -l * 0.8, 0.09], [0, 0.03, -l * 0.3, 0.23], [0, 0.04, l * 0.25, 0.24], [0, 0.01, l * 0.7, 0.1]], c: f.body },
        { pts: [[0, 0.02, l * 0.75, 0.06], [0, 0.04, l * 1.2, 0.075]], c: f.fin },
        ...[1, -1].map((s): Tube => ({ pts: [[s * 0.18, -0.02, l * 0.45, 0.06], [s * 0.4, 0.02 + beat * 0.16, l * 0.25, 0.05], [s * 0.6, 0.02 + beat * 0.3, -l * 0.15, 0.02]], c: f.fin })),
        ...[1, -1].map((s): Tube => ({ pts: [[s * 0.15, -0.03, -l * 0.6, 0.05], [s * 0.3, -0.03 - beat * 0.06, -l * 1.05, 0.03]], c: f.fin })),
      ],
      marks: eyes(l * 1.24, 0.06, 0.066, 0.014),
    }; // prettier-ignore
  }
  // The tail beats, and the body follows it a little.
  const beat = Math.sin(t * 9);
  const bend = (z: number) => beat * 0.16 * l * Math.max(0, 0.35 - z / l) ** 1.4;
  const tail = -l * 0.82;
  return {
    barrel: 0,
    tubes: [
      { pts: [[bend(tail), 0, tail, h * 0.22], [bend(-l * 0.35), 0, -l * 0.35, h * 0.72], [0, 0, l * 0.2, h], [0, -h * 0.06, l * 0.72, h * 0.62], [0, -h * 0.1, l * 0.95, h * 0.24]], c: f.body },
      { pts: [[bend(-l * 0.3), -h * 0.42, -l * 0.3, h * 0.34], [0, -h * 0.46, l * 0.45, h * 0.42]], c: f.belly, soft: true },
      ...[1, -1].map((s): Tube => ({ pts: [[bend(tail), 0, tail, h * 0.2], [bend(-l) * 1.3, s * h * 0.75, -l * 1.22, h * 0.13]], c: f.fin })),
      { pts: [[0, h * 0.8, l * 0.25, h * 0.2], [bend(-l * 0.3), h * (kind === 'angelfish' ? 1.6 : 1.12), -l * 0.32, h * 0.1]], c: f.fin },
      ...(kind === 'angelfish' ? [{ pts: [[0, -h * 0.8, l * 0.2, h * 0.18], [bend(-l * 0.3), -h * 1.5, -l * 0.32, h * 0.08]] as const, c: f.fin }] : []),
      ...(f.band ? [l * 0.42, -l * 0.12].map((z): Tube => ({ pts: [[bend(z), -h * 0.55, z, h * 0.42], [bend(z), h * 0.55, z, h * 0.42]], c: f.band!, soft: true })) : []),
    ],
    marks: eyes(l * 0.7, h * 0.14, h * 0.52, Math.max(0.009, h * 0.17)),
  }; // prettier-ignore
}
export const isFish = (kind: SmallCreature): kind is Fish => kind in FISH;

export function smallShape(kind: SmallCreature, pose: SmallPose): AnimalShape {
  if (isFish(kind)) return fishShape(kind, pose.t);
  if (isAlienCreature(kind)) return alienCreature(kind, pose);
  const c = LOOKS[kind];
  const k = c.size;
  const tube = (pts: readonly (readonly [number, number, number, number])[], col: string, soft = false): Tube => ({
    pts: pts.map(([x, y, z, r]) => [x * k, y * k, z * k, r * k] as const),
    c: col,
    soft,
  });
  const eye = (x: number, y: number, z: number, r: number) =>
    [1, -1].map((s) => ({ at: [s * x * k, y * k, z * k] as const, n: [s * 0.86, 0.3, 0.41] as const, r: r * k, c: '#171316', eye: true }));

  if (kind === 'squirrel') {
    const nib = Math.sin(pose.t * 14) * 0.006 * (1 - pose.up);
    const sit = 1 - pose.up;
    const [hy, hz] = [0.1 + sit * 0.11 - pose.peck * 0.07, 0.13 - sit * 0.03 + pose.peck * 0.04];
    const flick = Math.sin(pose.t * 5) * 0.02;
    return {
      barrel: 0,
      tubes: [
        tube(
          [
            [0, 0.06, -0.07, 0.052],
            [0, 0.09 + sit * 0.04, 0.02, 0.046],
            [0, hy - 0.04, hz - 0.05, 0.034],
          ],
          c.body,
        ),
        tube(
          [
            [0, 0.08 + sit * 0.03, 0.045, 0.034],
            [0, hy - 0.05, hz - 0.03, 0.022],
          ],
          c.belly,
          true,
        ),
        tube(
          [
            [0, hy, hz - 0.02, 0.036],
            [0, hy - 0.008 + nib, hz + 0.026, 0.02],
          ],
          c.head,
        ),
        ...[1, -1].map((s) =>
          tube(
            [
              [s * 0.02, hy + 0.03, hz - 0.03, 0.011],
              [s * 0.026, hy + 0.058, hz - 0.036, 0.005],
            ],
            c.head,
          ),
        ),
        ...[1, -1].map((s) =>
          tube(
            [
              [s * 0.035, 0.05, -0.05, 0.03],
              [s * 0.04, 0.014, 0, 0.014],
            ],
            c.body,
          ),
        ),
        ...[1, -1].map((s) =>
          tube(
            [
              [s * 0.026, hy - 0.05, hz - 0.03, 0.013],
              [s * 0.012, hy - 0.05 - pose.up * 0.05 + nib, hz + 0.03, 0.009],
            ],
            c.body,
          ),
        ),
        // The best part of a squirrel.
        tube(
          [
            [0, 0.05, -0.11, 0.022],
            [flick, 0.11, -0.17, 0.045],
            [flick, 0.21, -0.15, 0.052],
            [flick * 2, 0.27, -0.09, 0.028],
          ],
          shade(c.body, 0.12),
        ),
      ],
      marks: eye(0.03, hy + 0.008, hz - 0.004, 0.0085),
    };
  }

  const air = pose.up;
  const flap = Math.sin(pose.t * (kind === 'sparrow' ? 34 : 21));
  const [hy, hz] = [0.235 - pose.peck * 0.17 - air * 0.06, 0.1 + pose.peck * 0.05 + air * 0.05];
  const wings = [1, -1].map((s) =>
    air > 0.5
      ? tube(
          [
            [s * 0.04, 0.17, 0.03, 0.034],
            [s * 0.17, 0.17 + flap * 0.1, 0.02, 0.03],
            [s * 0.31, 0.17 + flap * 0.24, -0.05, 0.008],
          ],
          c.wing,
        )
      : tube(
          [
            [s * 0.05, 0.165, 0.045, 0.034],
            [s * 0.054, 0.15, -0.05, 0.03],
            [s * 0.02, 0.135, -0.15, 0.01],
          ],
          c.wing,
        ),
  );
  return {
    barrel: 0,
    tubes: [
      tube(
        [
          [0, 0.13, -0.09, 0.035],
          [0, 0.145, 0, 0.062],
          [0, 0.165, 0.06, 0.05],
        ],
        c.body,
      ),
      tube(
        [
          [0, 0.115, 0.01, 0.045],
          [0, 0.145, 0.07, 0.035],
        ],
        c.belly,
        true,
      ),
      tube(
        [
          [0, 0.17, 0.06, 0.036],
          [0, hy, hz, 0.033],
        ],
        c.head,
      ),
      tube(
        [
          [0, hy - 0.004, hz + 0.03, 0.011],
          [0, hy - 0.012, hz + 0.058, 0.004],
        ],
        c.beak,
      ),
      tube(
        [
          [0, 0.13, -0.1, 0.026],
          [0, 0.125, -0.19, 0.02],
        ],
        shade(c.wing, -0.12),
      ),
      ...wings,
      ...(air > 0.5
        ? []
        : [1, -1].map((s) =>
            tube(
              [
                [s * 0.022, 0.09, 0, 0.008],
                [s * 0.024, 0.01, 0.012, 0.007],
              ],
              c.beak,
            ),
          )),
    ],
    marks: eye(0.026, hy + 0.008, hz + 0.008, 0.0075),
  };
}
