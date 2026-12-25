import type { AnimalShape, Mark, Tube, V3 } from './animal-body';

/** The small wild things of other planets, in metres. */
export type AlienCreature = 'flitter' | 'skitter' | 'drift' | 'dustwing' | 'shellback';
const ALL: readonly string[] = ['flitter', 'skitter', 'drift', 'dustwing', 'shellback'];
export const isAlienCreature = (kind: string): kind is AlienCreature => ALL.includes(kind);

type P = readonly [x: number, y: number, z: number, r: number];
const tube = (c: string, pts: readonly P[], more: Partial<Tube> = {}): Tube => ({ pts, c, ...more });
const both = (make: (side: 1 | -1) => Tube[]): Tube[] => [...make(1), ...make(-1)];
const eyes = (x: number, y: number, z: number, r: number): Mark[] =>
  [1, -1].map((s) => ({ at: [s * x, y, z] as V3, n: [s * 0.86, 0.3, 0.41] as V3, r, c: '#17131f', eye: true }));

/** `up`: 1 in the air, or against a stalk; `peck`: head down, or tucked away inside. */
export function alienCreature(kind: AlienCreature, { up, t, peck }: { up: number; t: number; peck: number }): AnimalShape {
  switch (kind) {
    case 'flitter': {
      // A bird with four wings and a tail like two ribbons.
      const beat = Math.sin(t * 26);
      const y = 0.15;
      const [hy, hz] = [0.235 - peck * 0.16, 0.1 + peck * 0.04];
      const wing = (z: number, long: number, phase: number, c: string) =>
        both((s) => [
          up > 0.5
            ? tube(c, [
                [s * 0.035, y + 0.02, z, 0.026],
                [s * long * 0.55, y + 0.03 + beat * phase * 0.08, z + 0.01, 0.026],
                [s * long, y + 0.03 + beat * phase * 0.19, z - 0.05, 0.007],
              ])
            : // Folded straight up, like a butterfly's.
              tube(c, [
                [s * 0.022, y + 0.03, z, 0.022],
                [s * 0.03, y + 0.13, z - 0.03, 0.026],
                [s * 0.026, y + 0.2 + long * 0.1, z - 0.08, 0.007],
              ]),
        ]);
      const sway = Math.sin(t * 5) * 0.02;
      return {
        barrel: 0,
        tubes: [
          tube('#5f8fa8', [[0, y - 0.01, -0.08, 0.026], [0, y, 0, 0.046], [0, y + 0.02, 0.05, 0.036]]),
          tube('#f3d9b0', [[0, y - 0.025, 0.02, 0.03], [0, y, 0.06, 0.024]], { soft: true }),
          tube('#4a7792', [[0, y + 0.03, 0.055, 0.026], [0, hy, hz, 0.027]]),
          tube('#f0a65a', [[0, hy, hz + 0.022, 0.01], [0, hy - 0.012, hz + 0.062, 0.003]]),
          tube('#f0a65a', [[0, hy + 0.02, hz - 0.01, 0.01], [0, hy + 0.055, hz - 0.045, 0.004]]),
          ...wing(0.035, 0.29, 1, '#7fc0c4'),
          ...wing(-0.035, 0.22, -1, '#c58ab8'),
          ...both((s) => [tube('#c58ab8', [[s * 0.012, y - 0.01, -0.09, 0.012], [s * 0.03 + sway, y - 0.02 + up * 0.02, -0.2, 0.009], [s * 0.04 - sway, y - 0.06 + up * 0.07, -0.32, 0.004]])]),
          ...(up > 0.5 ? [] : both((s) => [tube('#f0a65a', [[s * 0.018, 0.1, 0, 0.007], [s * 0.022, 0.008, 0.012, 0.006]])])),
        ],
        marks: eyes(0.021, hy + 0.007, hz + 0.008, 0.0065),
      }; // prettier-ignore
    }
    case 'skitter': {
      // Six quick legs, a striped tail held over its back, and never still.
      const run = Math.sin(t * 24) * up;
      const y = 0.075;
      const [hy, hz] = [y + 0.035 - peck * 0.05, 0.12];
      const sway = Math.sin(t * 6) * 0.015;
      return {
        barrel: 0,
        tubes: [
          tube('#8a6fa8', [[0, y, -0.08, 0.034], [0, y + 0.012, 0, 0.04], [0, y + 0.008, 0.07, 0.034]]),
          tube('#a88cc4', [[0, hy, hz - 0.012, 0.033], [0, hy - 0.006, hz + 0.024, 0.02]]),
          ...both((s) => [tube('#a88cc4', [[s * 0.018, hy + 0.026, hz - 0.02, 0.011], [s * 0.034, hy + 0.062, hz - 0.03, 0.005]])]),
          ...[0.06, 0, -0.06].flatMap((z, i) =>
            both((s) => [tube('#5d487c', [[s * 0.028, y - 0.012, z, 0.013], [s * 0.066, y + 0.008, z + run * (i % 2 ? -s : s) * 0.02, 0.009], [s * 0.078, 0.007, z + run * (i % 2 ? -s : s) * 0.035, 0.006]])]),
          ),
          tube('#8a6fa8', [[0, y + 0.012, -0.1, 0.02], [sway, y + 0.06, -0.15, 0.024], [sway, y + 0.13, -0.13, 0.022]]),
          tube('#f0d8b0', [[sway, y + 0.065, -0.151, 0.026], [sway, y + 0.082, -0.15, 0.025]], { soft: true }),
          tube('#8ff0d8', [[sway * 1.6, y + 0.17, -0.09, 0.018]], { glow: true }),
        ],
        marks: eyes(0.027, hy + 0.008, hz, 0.0085),
      }; // prettier-ignore
    }
    case 'drift': {
      // A bell of light on the air, opening and closing, with threads hanging from it.
      const squeeze = Math.sin(t * 1.8);
      const wide = 0.17 + squeeze * 0.016;
      const y = 0.32 - squeeze * 0.012;
      const rim = Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2);
      return {
        barrel: 0,
        tubes: [
          tube('#c9b4e8', [[0, y, 0, wide], [0, y + 0.075, 0, wide * 0.8]]),
          tube('#f2e6ff', [[0, y + 0.04, 0, wide * 0.55]], { soft: true, glow: true }),
          ...rim.map((a) => tube('#8ff0d8', [[Math.sin(a) * wide * 0.96, y - 0.055, Math.cos(a) * wide * 0.96, 0.019]], { glow: true })),
          ...rim.filter((_, i) => i % 2 === 0).map((a, i) => {
            const [x, z] = [Math.sin(a) * wide * 0.55, Math.cos(a) * wide * 0.55];
            const w = (k: number) => Math.sin(t * 1.6 + i - k * 1.4) * 0.05 * k;
            return tube('#a792cf', [[x, y - 0.09, z, 0.015], [x + w(0.6), y - 0.22, z + w(0.5), 0.01], [x + w(1.2), y - 0.36 - (i % 2) * 0.08, z + w(1), 0.004]]);
          }),
        ],
        marks: [],
      }; // prettier-ignore
    }
    case 'dustwing': {
      // Broad soft wings, a furry collar, and two feathers to feel its way with.
      const beat = up > 0.5 ? Math.sin(t * 15) : Math.sin(t * 1.4) * 0.25 - 0.55;
      const y = 0.07 + (up > 0.5 ? 0.06 : 0);
      const wing = (z: number, long: number, c: string, lamp: boolean) =>
        both((s) => {
          const lift = (k: number) => y + 0.02 + (up > 0.5 ? beat * 0.17 : Math.max(0, beat + 0.55) * 0.08) * k;
          return [
            tube(c, [
              [s * 0.03, y + 0.02, z, 0.03],
              [s * long * 0.6, lift(0.55), z + 0.012, 0.05],
              [s * long, lift(1), z - 0.035, 0.022],
            ]),
            ...(lamp ? [tube('#ffd58a', [[s * long * 0.66, lift(0.66) + 0.045, z + 0.004, 0.017]], { glow: true })] : []),
          ];
        });
      return {
        barrel: 0,
        tubes: [
          tube('#d9cbbd', [[0, y, -0.085, 0.02], [0, y + 0.006, -0.02, 0.034], [0, y + 0.012, 0.03, 0.036]]),
          tube('#f6efe4', [[0, y + 0.016, 0.052, 0.042]], { soft: true }),
          tube('#cdbccb', [[0, y + 0.02 - peck * 0.02, 0.088, 0.027]]),
          ...both((s) => [tube('#8b7590', [[s * 0.012, y + 0.04, 0.1, 0.006], [s * 0.045, y + 0.075, 0.135, 0.009], [s * 0.07, y + 0.08, 0.15, 0.003]])]),
          ...wing(0.03, 0.24, '#cfb9d6', true),
          ...wing(-0.035, 0.18, '#a9b7d6', false),
        ],
        marks: eyes(0.02, y + 0.026, 0.096, 0.0085),
      }; // prettier-ignore
    }
    case 'shellback': {
      // A spiral on legs. Startled, it is only a spiral.
      const out = 1 - peck;
      const walk = Math.sin(t * 9) * 0.012 * out * up;
      const y = 0.055 * out + 0.035;
      return {
        barrel: 0,
        tubes: [
          tube('#e9dcd0', [[0, y + 0.045, -0.02, 0.085], [0.012, y + 0.05, -0.055, 0.07]]),
          tube('#cfa9a4', [[0.018, y + 0.1, -0.075, 0.056], [0.03, y + 0.115, -0.1, 0.04]]),
          tube('#8fd8dc', [[0.036, y + 0.145, -0.12, 0.028], [0.044, y + 0.165, -0.135, 0.012]], { glow: true }),
          ...(out > 0.2
            ? [
                tube('#7f8fb0', [[0, y + 0.005, 0.04, 0.036], [0, y + 0.012, 0.06 + out * 0.035, 0.028]]),
                ...[0.045, 0, -0.05].flatMap((z, i) =>
                  both((s) => [tube('#66769a', [[s * 0.04, y, z, 0.013], [s * 0.085, y + 0.02 * out, z + (i % 2 ? walk : -walk) * s, 0.01], [s * 0.1, 0.007, z + (i % 2 ? walk : -walk) * s * 1.6, 0.006]])]),
                ),
                ...both((s) => [tube('#7f8fb0', [[s * 0.013, y + 0.035, 0.08, 0.007], [s * 0.022, y + 0.035 + out * 0.045, 0.096, 0.011]])]),
              ]
            : []),
        ],
        marks: out > 0.2 ? eyes(0.027, y + 0.038 + out * 0.045, 0.102, 0.006) : [],
      }; // prettier-ignore
    }
  }
}
