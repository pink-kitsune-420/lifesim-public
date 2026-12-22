import { hipRadius, musclePeak, hipRelief, legLoad, type QuadrupedLoad } from '../rig3d/hindquarter-profile';
// Local dimensions in centimetres. Project the rear midline and both
// haunches together. At an oblique angle the near side occupies more of
// the silhouette, while the width of a patch on the rear face contracts.
function smooth(a: number, b: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
export function croupProjection(yaw: number, back: number, depth: number) {
  const center = -55 * yaw;
  const radius = 16;
  const y = depth * 0.199;
  const slope = 0.13 * yaw;
  const midline = (at: number) => center - yaw * 11.7 + (at - y) * slope;
  const dockY = depth * 0.097;
  const posterior = { x: midline(y), y };
  const dock = { x: midline(dockY), y: dockY };
  return {
    center,
    radius,
    dock,
    posterior,
    midline,
    slope,
    width: Math.max(0, back),
    visibility: smooth(0.12, 0.46, back),
    volume: smooth(-0.28, 0.58, back),
  };
}

// Strand positions follow the dock. Lateral swing is projected through
// the turn instead of switching to the opposite side at 180 degrees.
export function tailCurve(yaw: number, back: number, depth: number, time: number, aside: boolean) {
  const lift = aside ? smooth(-0.13, 0.21, back) : 0;
  const swing = Math.sin(time * 1.6);
  const length = Math.min(59, depth * 0.69);
  return (t: number) => {
    const t2 = t * t;
    const trail = (1 - (1 - t) ** 3) * (11 + 4 * lift) + t2 * (3 + 2 * swing);
    const sway = t2 * (4 * Math.sin(time * 1.65 - 2 * t) + 2);
    const sweep = lift * (1 - (1 - t) ** 4);
    return {
      x: -yaw * trail * (1 - lift) + back * sway - sweep * (23 + 4 * yaw + 1.5 * swing),
      y: length * (0.52 * t + 0.48 * t2) - sweep * (13 - 2 * yaw + 1.5 * swing) + t2 * 1.6 * Math.cos(time * 1.3),
    };
  };
}

// Use the mesh's lateral profile, scaled to the width of the illustration.
// Positive screen X faces anatomical right in a rear view (before mirroring).
export function projectedHip(
  croup: ReturnType<typeof croupProjection>,
  side: number,
  yaw: number,
  back: number,
  flip: boolean,
  loads: QuadrupedLoad,
) {
  const key = side * (flip ? -1 : 1) > 0 ? 'BR' : 'BL';
  const load = loads[key] ?? legLoad(0, 0);
  const { radius, posterior, center } = croup;
  const edge = center + side * radius;
  const span = edge - posterior.x;
  const scale = radius / hipRadius;
  const { seat, muscle } = hipRelief(musclePeak);
  const relief = scale * (seat - hipRelief(0).seat + 0.011 * load.superficial);
  const turn = yaw * side;
  const cut = smooth(0.28, 0.95, turn) * smooth(0.0, 0.26, back);
  return {
    side,
    edge,
    span,
    load,
    peak: posterior.x + span * (musclePeak / hipRadius + 0.024 * load.middle),
    lift: scale * muscle * (0.013 * load.middle + 0.011 * load.superficial),
    // Only the near side rolls over the attachment. No side switch at 180°.
    overlap: cut > 0 ? cut * relief * (0.3 + 0.56 * turn) : 0,
    strength: 0.72 + 0.28 * smooth(-0.6, 0.5, turn),
    tuck: scale * 0.056 * hipRelief(0).tuck * back,
  };
}
