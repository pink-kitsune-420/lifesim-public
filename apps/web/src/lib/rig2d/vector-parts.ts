// Each interchangeable drawing is defined in its host part's local space.
// Only these identifiers go into scenes. Never evaluate paths from scene files.
export const partOptions = {
  jaw: ['Classic', 'Heart', 'Soft oval', 'Angular'],
  eyes: ['Classic', 'Round', 'Winged', 'Narrow'],
  fringe: ['Classic', 'Straight', 'Swept', 'Tousled'],
  hands: ['Relaxed', 'Gloves', 'Point', 'Fists'],
  outfit: ['Blazer', 'Sailor', 'Hoodie', 'Travel cloak'],
} as const;
export type VectorParts = { [K in keyof typeof partOptions]: (typeof partOptions)[K][number] };
export const partNames: Record<keyof VectorParts, string> = { jaw: 'Face shape', eyes: 'Eyes', fringe: 'Fringe', hands: 'Hands', outfit: 'Outfit' };
export const partKeys = Object.keys(partOptions) as (keyof VectorParts)[];
export const ensembles = {
  Original: { jaw: 'Classic', eyes: 'Classic', fringe: 'Classic', hands: 'Relaxed', outfit: 'Blazer' },
  Mariner: { jaw: 'Soft oval', eyes: 'Round', fringe: 'Straight', hands: 'Point', outfit: 'Sailor' },
  Courier: { jaw: 'Heart', eyes: 'Winged', fringe: 'Swept', hands: 'Fists', outfit: 'Hoodie' },
  Wayfarer: { jaw: 'Angular', eyes: 'Narrow', fringe: 'Tousled', hands: 'Gloves', outfit: 'Travel cloak' },
} satisfies Record<string, VectorParts>;
export function readParts(input: unknown): VectorParts {
  if (input === undefined) return { ...ensembles.Original };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid character parts.');
  const v = input as VectorParts;
  const select = <K extends keyof VectorParts>(k: K): VectorParts[K] => {
    if (!(partOptions[k] as readonly string[]).includes(v[k])) throw Error('Unknown ' + partNames[k].toLowerCase() + ' drawing.');
    return v[k];
  };
  return { jaw: select('jaw'), eyes: select('eyes'), fringe: select('fringe'), hands: select('hands'), outfit: select('outfit') };
}

export const handDrawings = {
  Gloves: {
    contour:
      'M-3 -1 C-2 1 -4 3 -3.7 6 L-2.9 10 Q-2.5 11 -1.6 10.6 Q-1.2 12.6 .1 12 Q1.6 12 1.7 10.9 Q2.8 10.6 2.9 8 L3 5 L4.1 6.8 Q6.5 8 5 5 L2.4 .6 L2.5 -1Z',
    seams: 'M-2 6 L-1.6 10.6 M-.5 6 L.1 12 M1.2 6 L1.7 10.9 M3 5 L1.9 3',
  },
  Point: {
    contour: 'M-2.6 -1 Q-2.2 1 -3.8 3 L-3.5 6 Q-3.3 7 -2 7.2 L.9 6.7 L1.6 13 Q2.8 14 3.1 12.8 L3 5 L5 6.4 Q6.2 6.6 5.4 4.7 L2.6 1 L2.6 -1Z',
    seams: 'M-2 4 L-1.8 6.9 M-.6 4 L-.4 6.7 M1 6.7 L.8 4 M3 5 L2.2 3',
  },
  Fists: {
    contour: 'M-2.7 -1 L-2.5 1 Q-4.8 3 -4.1 6 Q-4 8 -2.1 8 L2 8.2 Q4.7 8.3 4.4 5.2 Q5 2.7 2.8 .8 L2.7 -1Z',
    seams: 'M-2.2 5 L-2 8 M-.4 5 L-.2 8 M1.5 5.6 L1.6 8 M4.1 5 Q-.8 6 .4 4 L2.2 3.1',
  },
};
export function fringePath(kind: VectorParts['fringe'], turn: number, fall: number, swing: number, classic: string) {
  const tip = -68 + turn * 12 + swing * 0.65;
  switch (kind) {
    case 'Straight':
      return `M-96 54 C-118 -25 -99 -108 -3 -108 Q104 -109 96 6 L91 63 80 39 77 -23 Q64 -18 46 -21 L42 -37 41 -21 Q12 -17 -8 -21 L-11 -31 -15 -21 Q-43 -19 -60 -25 Q-66 24 ${tip} ${fall} Q-91 79 -92 25Z`;
    case 'Swept':
      return `M-96 63 C-125 -48 -77 -110 -3 -106 Q70 -120 91 -39 L100 -8 Q77 -16 57 -62 Q22 -12 -52 -2 L-27 -23 Q-58 -10 -72 -9 Q-58 45 ${tip} ${fall} Q-94 86 -88 6Z`;
    case 'Tousled':
      return `M-92 56 Q-111 28 -103 -20 L-119 -3 Q-116 -58 -78 -76 L-98 -81 Q-71 -99 -37 -96 L-61 -112 Q-29 -114 -9 -103 Q32 -123 56 -92 L79 -94 72 -81 Q104 -67 105 -7 L79 -35 83 -10 Q51 -22 37 -54 L27 -24 11 -44 Q-3 -13 -40 -7 L-21 -33 Q-43 -16 -63 -12 L-63 44 -75 19 -81 ${Math.min(74, fall)}Z`;
    default:
      return classic;
  }
}
