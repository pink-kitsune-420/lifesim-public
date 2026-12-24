import type { AnimalShape, Tube } from './animal-body';
import { shade } from './prop-parts';

/** Birds and squirrels: the same rounded shapes as larger animals, but simple enough for a whole flock. */
export type SmallCreature = 'pigeon' | 'sparrow' | 'crow' | 'squirrel';

export interface SmallPose {
  /** Birds: 0 standing, 1 in the air. Squirrels: 1 against a trunk. */
  up: number;
  /** Seconds, for wings and quick little moves. */
  t: number;
  /** Head down at the ground. */
  peck: number;
}

const LOOKS: Record<SmallCreature, { size: number; body: string; head: string; wing: string; belly: string; beak: string }> = {
  pigeon: { size: 1, body: '#8f98a6', head: '#59677a', wing: '#a9b1bc', belly: '#a3aab5', beak: '#d8a07a' },
  sparrow: { size: 0.55, body: '#94714f', head: '#7a5638', wing: '#6d4f36', belly: '#d8c7ad', beak: '#5a4a3a' },
  crow: { size: 1.35, body: '#35343d', head: '#2b2a33', wing: '#2b2a33', belly: '#3d3c46', beak: '#23222a' },
  squirrel: { size: 1, body: '#a5613a', head: '#a5613a', wing: '#a5613a', belly: '#efdfc8', beak: '#2b2220' },
};

export function smallShape(kind: SmallCreature, pose: SmallPose): AnimalShape {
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
