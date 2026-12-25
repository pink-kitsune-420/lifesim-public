import type { JointWorldMap } from '../rig3d/rig3d-types';
import { AFLOAT } from './in-water';

const THROAT = 1.42;
/** What of someone in the water decides how they lie in it. */
export interface Lying {
  motion?: string;
  y: number;
  water?: number;
  pitchRad?: number;
}

/** How far a swimmer leans over, in radians, and how high their throat is above their `y`. */
export function lieOf(a: Lying): { flat: number; throat: number } {
  const deep = (a.water ?? 0) - a.y - AFLOAT;
  if (a.motion === 'diving') return { flat: 1.46 + Math.max(-1.25, Math.min(1.25, a.pitchRad ?? 0)), throat: 0.55 + 0.7 * Math.max(0, 1 - deep) };
  // Nothing holds them up out there: a little curled, and leaning the way they go.
  if (a.motion === 'drifting') return { flat: 0.12 + (a.pitchRad ?? 0), throat: THROAT };
  if (a.motion === 'hovering') return { flat: 0.3, throat: 1.25 };
  return a.motion === 'swimming' ? { flat: 1.46, throat: AFLOAT - 0.02 } : { flat: 0.12, throat: AFLOAT + 0.05 };
}

/** How far behind their feet the middle of a body is when it lies flat, so that it turns about its middle. */
export const MIDDLE = 0.85;

/**
 * Seen from above (`kz` toward 1) at `yawDeg`, a body lying along the line of sight is as long as one lying across it.
 * Coming toward the viewer it is their back that shows, so the figure is drawn from behind: `flip` it, and its yaw.
 */
export interface FromAbove {
  yawDeg: number;
  kz: number;
}
export const backShows = ({ yawDeg, kz }: FromAbove): boolean => kz > 0.45 && Math.cos((yawDeg * Math.PI) / 180) > 0.35;

/** An upright figure leaned over into the water. */
export function swimBody(joints: JointWorldMap, a: Lying, view?: FromAbove): JointWorldMap {
  const { flat, throat } = lieOf(a);
  const [sin, cos] = [Math.sin(flat), Math.cos(flat)];
  const yaw = ((view?.yawDeg ?? 0) * Math.PI) / 180;
  const way = view && backShows(view) ? -1 : 1;
  const place = (x: number, y: number, z: number) => ({
    x: x * way,
    y: y - (z * Math.cos(yaw) - x * Math.sin(yaw)) * (view?.kz ?? 0) * sin,
    z: z * way,
  });
  return Object.fromEntries(
    Object.entries(joints).map(([name, p]) => [
      name,
      p && { ...p, ...place(p.x, (p.y - THROAT) * cos - p.z * sin + throat, p.y * sin + p.z * cos - MIDDLE * sin) },
    ]),
  ) as JointWorldMap;
}
