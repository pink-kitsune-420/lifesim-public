import type { PropPart } from './prop-parts';

/** The edge of a flat piece of ground. */
export const outlineOf = (p: PropPart): readonly [number, number][] =>
  p.pts ?? [
    [p.x - p.w / 2, p.z - p.d / 2],
    [p.x + p.w / 2, p.z - p.d / 2],
    [p.x + p.w / 2, p.z + p.d / 2],
    [p.x - p.w / 2, p.z + p.d / 2],
  ];
