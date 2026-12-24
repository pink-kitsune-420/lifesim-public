/** Framing and facing for the drawn 2D views, kept apart from the canvas so they can be tested. */

export type View2D = 'side-2d' | 'angled-2d' | 'top-down';

export interface Framing2D {
  /** How much height (ky) and depth (kz) shows. */
  ky: number;
  kz: number;
  /** How tall, and at least how wide, the picture is in metres. */
  roomM: number;
  streetM: number;
  roomWideM: number;
  streetWideM: number;
  figureM: number;
  /** Where on the way down the screen you stand on a street. */
  streetAt: number;
}

const SIDE: Framing2D = { ky: 1, kz: 0.3, roomM: 4.5, streetM: 6.4, roomWideM: 3.6, streetWideM: 5, figureM: 1.72, streetAt: 0.8 };
const TOP: Framing2D = { ky: 0.55, kz: 1, roomM: 5.5, streetM: 8, roomWideM: 3.7, streetWideM: 5.4, figureM: 1.72, streetAt: 0.58 };

/** The drawn views are one camera: 0 looks along the street, 1 looks down on it, and anything between works too. */
export function framingAt(tilt: number): Framing2D {
  const t = Math.max(0, Math.min(1, tilt));
  return Object.fromEntries(Object.entries(SIDE).map(([k, v]) => [k, v + (TOP[k as keyof Framing2D] - v) * t])) as unknown as Framing2D;
}

/** Where each view starts. Tilting from there is up to the player. */
export const VIEWS_2D: Record<View2D, { tilt: number; chibi: boolean; label: string }> = {
  'side-2d': { tilt: 0, chibi: false, label: 'Interactive 2D Side World' },
  'angled-2d': { tilt: 0.5, chibi: true, label: 'Interactive Angled 2D World' },
  'top-down': { tilt: 1, chibi: true, label: 'Interactive Top-Down World' },
};

/** Pixels per metre: tall enough to show `tallM`, but never narrower than `wideM` on a phone. */
export function frameScale(width: number, height: number, tallM: number, wideM: number, zoom: number, speedMps = 0): number {
  // Seeing further ahead matters more the faster you go.
  const back = 1 + Math.min(1, Math.abs(speedMps) / 15) * 0.6;
  return (Math.min(height / tallM, width / wideM) * zoom) / back;
}

/** How far ahead of a ride the camera looks, in metres. Never more than a quarter of the screen, so the rider stays in view. */
export function rideLead(ride: { yawRad: number; speed: number }, widthM: number, depthM: number): { x: number; z: number } {
  const cap = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
  return {
    x: cap(Math.sin(ride.yawRad) * ride.speed * 0.35, widthM * 0.25),
    z: cap(Math.cos(ride.yawRad) * ride.speed * 0.35, depthM * 0.25),
  };
}

/** The angle to draw a figure at: 0 faces the viewer, 90 faces right, 180 shows the back. `tilt` as in `framingAt`. */
export function figureYawDeg(tilt: number, yawRad: number): number {
  const right = Math.sin(yawRad);
  const near = Math.cos(yawRad);
  const side = right < 0 ? -1 : 1;
  if (tilt < 0.3) {
    // Walking along the street is a profile; walking into or out of the picture shows a back or a face.
    if (Math.abs(right) >= 0.5) return side * 74;
    return side * (near < 0 ? 168 : 12);
  }
  const deg = (Math.atan2(right, near) * 180) / Math.PI;
  const turn = Math.abs(deg);
  // An exact profile hides half the face, so lean it slightly toward or away from the viewer.
  return turn > 74 && turn < 106 ? side * (turn > 95 ? 106 : 74) : deg;
}
