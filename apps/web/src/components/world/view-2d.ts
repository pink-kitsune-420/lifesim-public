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

/** How far below the side view the tilt goes on: looking up, until nothing but sky is left. */
export const LOOK_UP = -0.6;
/** How far they are looking up, 0 to 1. */
export const gazeAt = (tilt: number): number => smooth(0, 1, tilt / LOOK_UP);

/** Where each view starts. Tilting from there is up to the player. */
export const VIEWS_2D: Record<View2D, { tilt: number; label: string }> = {
  'side-2d': { tilt: 0, label: 'Interactive 2D Side World' },
  'angled-2d': { tilt: 0.5, label: 'Interactive Angled 2D World' },
  'top-down': { tilt: 1, label: 'Interactive Top-Down World' },
};

const smooth = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Up in the air, step back until the ground below comes into the picture, but not so far that the craft is a speck. The
 * angle stays the same however high you are: were it to flatten, the land would seem to curve away underneath.
 */
export function stepBack(s: number, tilt: number, up: number, height: number): number {
  const by = smooth(2, 18, up) * (1 - smooth(0.01, 0.5, tilt));
  return s * (1 - by * (1 - Math.max(0.5, Math.min(1, (height * 0.52) / (Math.max(1, up) * s)))));
}

/** How far something reaches past whoever steers it, in pixels, each way. */
export interface Extent2D {
  left: number;
  right: number;
  above: number;
  below: number;
}
/** The controls lie over the top and the bottom of the picture. */
const [TOP_BAR, BOTTOM_BAR] = [70, 104];
/** What to shrink the picture by so that all of a craft fits between the controls. */
export function fitCraft(e: Extent2D, width: number, height: number): number {
  return Math.min(1, (width * 0.84) / (e.left + e.right), Math.max(90, height - TOP_BAR - BOTTOM_BAR) / (e.above + e.below));
}
/** Where on the way down the picture its pilot goes, on the ground and in the air, and how far aside they may be. */
export function frameCraft(e: Extent2D, width: number, height: number, streetAt: number) {
  const lowest = (height - BOTTOM_BAR - e.below) / height;
  const highest = (TOP_BAR + e.above) / height;
  const parked = Math.max(Math.min(streetAt, lowest), Math.min(highest, streetAt));
  const flown = Math.min(parked, Math.max(0.4, highest));
  return {
    parked,
    flown,
    aside: {
      left: Math.max(0, width / 2 - 10 - e.right),
      right: Math.max(0, width / 2 - 10 - e.left),
      down: Math.max(0, (lowest - parked) * height),
      up: Math.max(0, (flown - highest) * height),
    },
  };
}

/**
 * How big-headed characters are drawn, 0 to 1. Seen from above, a big head is what you can recognise; from the side
 * or close up there is room for the real figure.
 */
export const chibiAt = (tilt: number, zoom: number): number => smooth(0.55, 0.95, tilt) * (1 - smooth(1.02, 1.38, zoom));

/**
 * Adaptive chibi amount in 2D: big-headed only when zoomed out and looking down from above;
 * fades cleanly to regular proportions as you zoom in or when an indoor figure is already large on screen.
 */
export function adaptiveChibi2D(tilt: number, zoom: number, figureH: number, outside: boolean): number {
  const base = chibiAt(tilt, zoom);
  if (base <= 0) return 0;
  const scaleFade = outside ? 1 - smooth(195, 250, figureH) : 1 - smooth(145, 195, figureH);
  return base * scaleFade;
}

/** One step toward `to` that starts and stops gently. Returns the new value and speed. */
export function glide(at: number, to: number, speed: number, dt: number, quick = 11): { at: number; speed: number } {
  const e = Math.exp(-quick * dt);
  const off = at - to;
  const pull = (speed + quick * off) * dt;
  return { at: to + (off + pull) * e, speed: (speed - quick * pull) * e };
}

/** An eighth of the way round. */
export const EIGHTH = Math.PI / 4;

/** The next of the eight main directions, one way or the other. */
export const nextEighth = (heading: number, way: 1 | -1): number =>
  (way > 0 ? Math.floor(heading / EIGHTH + 0.02) + 1 : Math.ceil(heading / EIGHTH - 0.02) - 1) * EIGHTH;

/** Let go close to one of the eight main directions and the view clicks into it. */
export function settleHeading(heading: number): number {
  const near = Math.round(heading / EIGHTH) * EIGHTH;
  return Math.abs(near - heading) < 0.1 ? near : heading;
}

/** Any heading as the quarter turn nearest to it and what is left over. */
export function splitHeading(heading: number): { turn: 0 | 1 | 2 | 3; lean: number } {
  const quarters = Math.round(heading / (Math.PI / 2));
  const lean = heading - quarters * (Math.PI / 2);
  return { turn: (((quarters % 4) + 4) % 4) as 0 | 1 | 2 | 3, lean: Math.abs(lean) < 0.004 ? 0 : lean };
}

/** A turn of the camera: 1 when it starts, 0 when it has come to rest. */
export const swingLeft = (elapsedMs: number, lastsMs: number): number => 1 - smooth(0, 1, elapsedMs / lastsMs);

/** Pixels per metre: tall enough to show `tallM`, but never narrower than `wideM` on a phone. `wide` steps back. */
export function frameScale(width: number, height: number, tallM: number, wideM: number, zoom: number, wide = 1): number {
  return (Math.min(height / tallM, width / wideM) * zoom) / wide;
}

/** The furthest any land is drawn, seen from so far above that the ground underfoot is `below` metres nearer the viewer. */
export const farthest = (below = 0): number => 220 + below;

/**
 * How far off the ground goes on in an outdoor view. These views have no perspective, so a horizon would cut streets and
 * houses off short: the ground fills the picture. `open` (0 to 1, see `skyOpens`) lets the sky in at the top of it, but
 * not when looking down more steeply. `below` is how much further the land at your feet lies because you are up in the air.
 */
export function horizonDepth(tilt: number, height: number, eyeY: number, s: number, kz: number, open = 0, below = 0): number {
  const square = height * Math.max(-0.1, 0.2 - 2.2 * Math.max(0, tilt - 0.02));
  const horizonY = square + (Math.min(square, -0.1 * height) - square) * (1 - open);
  // Beyond this, houses would be specks and the streets around them would take too long to draw.
  const most = farthest(below) - 70 * open;
  return Math.max(12, Math.min(most, (eyeY - horizonY) / (s * kz)));
}

/** Keep a look-ahead short enough that whoever it is for stays well inside the picture. */
export function capLead(lead: { x: number; z: number }, widthM: number, depthM: number): { x: number; z: number } {
  const cap = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
  return { x: cap(lead.x, widthM * 0.25), z: cap(lead.z, depthM * 0.22) };
}

/**
 * The angle to draw a figure at: 0 faces the viewer, 90 faces right, 180 shows the back. `tilt` as in `framingAt`;
 * `square` when the view looks straight along a street or at a wall.
 */
export function figureYawDeg(tilt: number, yawRad: number, square = true): number {
  const right = Math.sin(yawRad);
  const near = Math.cos(yawRad);
  const side = right < 0 ? -1 : 1;
  if (tilt < 0.3 && square) {
    // Walking along the street is a profile; walking into or out of the picture shows a back or a face.
    if (Math.abs(right) >= 0.5) return side * 74;
    return side * (near < 0 ? 168 : 12);
  }
  const deg = (Math.atan2(right, near) * 180) / Math.PI;
  const turn = Math.abs(deg);
  // An exact profile hides half the face, so lean it slightly toward or away from the viewer.
  return turn > 74 && turn < 106 ? side * (turn > 95 ? 106 : 74) : deg;
}

/** How much of its colour a thing loses to the air between: more the further the view reaches, none in the near half. */
export function hazeAt(away: number, depth: number): number {
  const full = 0.24 + 0.38 * Math.min(1, depth / 70);
  return full * Math.max(0, Math.min(1, (away / depth) * 2 - 1));
}

/** Metres past the edge of the land at which something `tall` has sunk out of sight behind it. */
export const sunkAt = (tall: number) => Math.max(2.5, Math.min(24, tall / 0.35));

/** How far the ground has to fall away for there to be nothing in front of you but air. */
const DROP = 9;

/**
 * How much of the sky an outdoor view shows, 0 to 1: only when the ground really ends, where all that lies ahead is open
 * water or land far below. From up in the air these views look down on it all, so there is no horizon to see. `ahead` is what lies at the far side of the picture;
 * `was` keeps it from coming and going at the water's edge.
 */
export function skyOpens(up: number, ahead: readonly { water: boolean; below: number }[], was = 0): number {
  const clear = ahead.filter((a) => a.water || a.below > DROP).length;
  return ahead.length && clear >= ahead.length * (was > 0.5 ? 0.85 : 1) ? 1 - smooth(3, 14, up) : 0;
}
