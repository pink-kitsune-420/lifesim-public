/** Framing and facing for the drawn 2D views, kept apart from the canvas so they can be tested. */

export type View2D = 'side-2d' | 'top-down';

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

/** The angle to draw a figure at: 0 faces the viewer, 90 faces right, 180 shows the back. */
export function figureYawDeg(view: View2D, yawRad: number): number {
  const right = Math.sin(yawRad);
  const near = Math.cos(yawRad);
  const side = right < 0 ? -1 : 1;
  if (view === 'side-2d') {
    // Walking along the street is a profile; walking into or out of the picture shows a back or a face.
    if (Math.abs(right) >= 0.5) return side * 74;
    return side * (near < 0 ? 168 : 12);
  }
  const deg = (Math.atan2(right, near) * 180) / Math.PI;
  const turn = Math.abs(deg);
  // An exact profile hides half the face, so lean it slightly toward or away from the viewer.
  return turn > 74 && turn < 106 ? side * (turn > 95 ? 106 : 74) : deg;
}
