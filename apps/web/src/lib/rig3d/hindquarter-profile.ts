// Rest profile in metres shared by the mesh loft and projected drawing.
// Lateral distance is signed. Both sides meet at the same recessed seam.
export const hipRadius = 0.211;
export const musclePeak = 0.104;
export function hipRelief(x: number) {
  const lateral = (x / musclePeak) ** 2;
  const muscle = lateral * Math.exp(1 - lateral);
  return {
    muscle,
    seat: 0.046 * muscle - 0.01 * Math.exp(-lateral * 2),
    tuck: Math.exp(-((x / 0.079) ** 2)),
  };
}

export function legLoad(retraction: number, bend: number) {
  const t = Math.min(1, Math.max(0, (bend - 0.28) / (0.82 - 0.28)));
  const flex = t * t * (3 - 2 * t);
  const extension = Math.min(1, Math.max(-1, retraction / 0.46));
  const push = extension * (1 - 0.76 * flex);
  return {
    middle: 0.76 * push,
    superficial: 0.56 * extension - 0.24 * flex,
    lateral: 0.56 * push + 0.17 * flex,
    caudal: 0.57 * flex + 0.21 * extension,
    medial: 0.48 * push - 0.18 * flex,
    flex,
    extension,
  };
}
export type QuadrupedLoad = Partial<Record<'FL' | 'FR' | 'BL' | 'BR', ReturnType<typeof legLoad>>>;
