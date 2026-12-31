import type { Projection2D } from '../src/components/world/prop-paint-2d';
import { describe, expect, it } from 'vitest';
import {
  airOf,
  coversSomeone,
  fromAfar,
  withoutBack,
  inHaze,
  inTheWay,
  nightfall,
  paintOrder,
  unnested,
} from '../src/components/world/prop-paint-2d';
import { buildProp, turnParts, type PropPart } from '../src/lib/world/prop-parts';
import { orderFrom, spinAbout, spun, spunBox } from '../src/components/world/paint-spin-2d';
import { evaluateRig2DFrame, footAngleForShin, headRollAngle, type Rig2DActorFrame } from '../src/lib/rig2d/rig2d-skeleton';
import { illustrator } from '../src/lib/rig2d/illustration';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  adaptiveChibi2D,
  chibiAt,
  EIGHTH,
  figureYawDeg,
  fitCraft,
  frameCraft,
  frameScale,
  framingAt,
  gazeAt,
  LOOK_UP,
  stepBack,
  glide,
  nextEighth,
  capLead,
  hazeAt,
  horizonDepth,
  skyOpens,
  settleHeading,
  splitHeading,
  swingLeft,
} from '../src/components/world/view-2d';
import { buildFacade, type OutdoorObject } from '../src/lib/world/open-world';
import { PinchTracker } from '../src/lib/world/pinch';
import { turnPoint } from '../src/lib/world/view-turn';
import { framingFor, leadFor } from '../src/lib/world/camera-sense';
import { RIDES } from '../src/lib/world/vehicles';

describe('2D framing', () => {
  it('lets the land fill the picture up to the sky, zoomed right out and tilted any way', () => {
    for (const tilt of [0, 0.15, 0.25, 0.5, 1])
      for (const zoom of [0.3, 1, 2]) {
        const f = framingAt(tilt);
        const s = frameScale(1920, 1000, f.streetM, f.streetWideM, zoom);
        const eye = 1000 * f.streetAt;
        const top = eye - horizonDepth(tilt, 1000, eye, s, f.kz) * s * f.kz;
        // Sky only when looking along the street, and never a gap below it.
        expect(top).toBeLessThan(tilt < 0.25 ? 330 : 1);
      }
  });

  it('fills the picture with ground at every zoom, and lets the sky in only where the ground ends', () => {
    const f = framingAt(0);
    const top = (zoom: number, open: number, w = 1920, h = 860) => {
      const s = frameScale(w, h, f.streetM, f.streetWideM, zoom);
      return h * f.streetAt - horizonDepth(0, h, h * f.streetAt, s, f.kz, open) * s * f.kz;
    };
    for (const zoom of [0.3, 0.71, 1, 2.6]) {
      expect(top(zoom, 0)).toBeLessThan(0);
      expect(top(zoom, 0, 390, 746)).toBeLessThan(0);
    }
    expect(top(1, 1)).toBeGreaterThan(100);

    const [land, sea, chasm] = [
      { water: false, below: 0 },
      { water: true, below: 0 },
      { water: false, below: 20 },
    ];
    expect(skyOpens(0, [land, land])).toBe(0);
    expect(skyOpens(1.2, [land, land])).toBe(0);
    // Looking down on it from a plane there is only land, or only sea.
    expect(skyOpens(30, [land, land])).toBe(0);
    expect(skyOpens(30, [sea, sea])).toBe(0);
    expect(skyOpens(0, [sea, sea, chasm])).toBe(1);
    // One bank or street in the way is enough to keep the ground going.
    expect(skyOpens(0, [sea, sea, land])).toBe(0);
    expect(skyOpens(0, [])).toBe(0);
  });

  it('tints what is far off with the air and leaves it solid', () => {
    const house = { kind: 'building', parts: [{ s: 'box', x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, c: '#804020', pts: [[0, 1]] }] };
    const air = airOf({ horizon: 'rgb(200, 220, 230)' });
    expect(inHaze(house, air, 0)).toBe(house);
    const far = inHaze(house, air, hazeAt(100, 100));
    expect(far.parts[0]!.c).toMatch(/^#[0-9a-f]{6}$/);
    expect(far.parts[0]!.c).not.toBe('#804020');
    expect({ ...far.parts[0]!, c: '#804020' }).toEqual(house.parts[0]);
    // Shared shapes are kept at every distance, not worked out again each frame.
    expect(inHaze(house, air, 0.2)).not.toBe(far);
    expect(inHaze(house, air, hazeAt(100, 100))).toBe(far);
    // Near by, nothing is lost to it.
    expect(hazeAt(8, 17)).toBe(0);
  });

  it('keeps every ride on screen at top speed, on a desktop and a phone, in every direction', () => {
    for (const [w, h] of [
      [1280, 740],
      [390, 746],
    ] as const)
      for (const spec of Object.values(RIDES))
        for (let a = 0; a < 8; a++)
          for (const kz of [0.3, 1]) {
            const ride = { yawRad: (a * Math.PI) / 4, speed: spec.topSpeed };
            const going = {
              x: 0,
              z: 0,
              vx: Math.sin(ride.yawRad) * ride.speed,
              vz: Math.cos(ride.yawRad) * ride.speed,
              rideM: spec.d,
              room: null,
              people: [],
            };
            const s = frameScale(w, h, 8, 8, 1, framingFor(going));
            const lead = capLead(leadFor(going), w / s, h / (s * kz));
            expect(Math.abs(lead.x) * s).toBeLessThanOrEqual(w * 0.25 + 0.01);
            expect(Math.abs(lead.z) * s * kz).toBeLessThanOrEqual(h * 0.25 + 0.01);
          }
  });

  it('shows at least the promised width on a phone, and more of the street at speed', () => {
    expect(390 / frameScale(390, 746, 6.4, 8, 1)).toBeCloseTo(8);
    expect(frameScale(1280, 740, 8, 8, 1, 1.6)).toBeLessThan(frameScale(1280, 740, 8, 8, 1));
  });

  it.each([0, 0.5, 1])('tilt %s: walking away shows a back and walking closer shows a face', (view) => {
    expect(Math.abs(figureYawDeg(view, Math.PI))).toBeGreaterThan(150);
    expect(Math.abs(figureYawDeg(view, 0))).toBeLessThan(30);
    expect(figureYawDeg(view, Math.PI / 2)).toBeGreaterThan(60);
    expect(figureYawDeg(view, -Math.PI / 2)).toBeLessThan(-60);
  });
});

describe('painting a shopfront', () => {
  it('puts glass over its frame, and nothing from the walls over the sign', () => {
    const style = { wall: '#e9d3b2', roof: '#7b523b', trim: '#6b4730', awning: '#c96f4a', floors: 2, shopfront: true };
    const order = paintOrder(buildFacade(12, 9, style, 7, true));
    const at = (test: (p: (typeof order)[number]) => boolean) => order.flatMap((p, i) => (test(p) ? [i] : []));
    const glass = at((p) => p.c === '#ffe2a6' && p.h === 1.7);
    const frames = at((p) => p.c === style.trim && p.h === 1.95);
    expect(glass).toHaveLength(2);
    expect(Math.max(...frames)).toBeLessThan(Math.min(...glass));
    const sign = at((p) => !!p.board)[0]!;
    const { x, w } = order[sign]!;
    // Anything later that overlaps the sign on screen must stand further out than it does.
    for (const p of order.slice(sign + 1))
      if (Math.abs(p.x - x) < (p.w + w) / 2 && p.y < 3.4 && p.y + p.h > 2.78) expect(p.z + p.d / 2).toBeGreaterThan(order[sign]!.z);
  });
});

describe('moving the camera', () => {
  it('draws the real figure from the side and close up, and a big head only from above', () => {
    expect(chibiAt(0, 1)).toBe(0);
    expect(chibiAt(0.5, 1)).toBe(0);
    expect(chibiAt(1, 1)).toBe(1);
    expect(chibiAt(1, 2)).toBe(0);
    // No jumps on the way down.
    for (let t = 0; t < 1; t += 0.02) expect(Math.abs(chibiAt(t + 0.02, 1) - chibiAt(t, 1))).toBeLessThan(0.1);
  });

  it('fades adaptive chibi cleanly when zoomed in or when indoor figures are large on screen', () => {
    expect(adaptiveChibi2D(1, 1, 120, true)).toBe(1);
    expect(adaptiveChibi2D(1, 1.4, 120, true)).toBe(0);
    expect(adaptiveChibi2D(1, 1, 210, false)).toBe(0);
    expect(adaptiveChibi2D(1, 1, 120, false)).toBe(1);
  });

  it('keeps head roll damped when upright and follows the spine smoothly when lying left or right', () => {
    const mk = (hx: number, hy: number, nx: number, ny: number, headX: number, headY: number) =>
      ({ joints: { hips: { x: hx, y: hy, z: 0 }, neck: { x: nx, y: ny, z: 0 }, head: { x: headX, y: headY, z: 0 } } }) as Rig2DActorFrame;
    // Upright standing: slight head tilt stays damped inside ±0.35 rad
    expect(Math.abs(headRollAngle(mk(0, 0, 0, -60, 12, -85), 0.35, 0.35))).toBeLessThanOrEqual(0.35);
    // Horizontal lying head-left (trunkAngle ≈ -π/2)
    const leftAngle = headRollAngle(mk(0, 0, -60, 0, -85, -4), 0.25, 0.28);
    expect(Math.abs(leftAngle - -Math.PI / 2)).toBeLessThan(0.35);
    // Horizontal lying head-right (trunkAngle ≈ +π/2)
    const rightAngle = headRollAngle(mk(0, 0, 60, 0, 85, -4), 0.25, 0.28);
    expect(Math.abs(rightAngle - Math.PI / 2)).toBeLessThan(0.35);
  });

  it('keeps feet flat when standing upright and aligns with shin direction when lying down', () => {
    expect(footAngleForShin({ x: 0, y: -40, z: 0 }, { x: 0, y: 0, z: 0 }, 0)).toBe(0);
    const lyingLeftFoot = footAngleForShin({ x: -20, y: 0, z: 0 }, { x: 20, y: 4, z: 0 }, -Math.PI / 2);
    expect(Math.abs(lyingLeftFoot)).toBeGreaterThan(0.8);
  });

  it('tilts without a jerk and settles without overshooting', () => {
    let [at, speed] = [1, 0];
    let last = 1;
    let biggest = 0;
    for (let i = 0; i < 90; i++) {
      ({ at, speed } = glide(at, 0, speed, 1 / 60));
      expect(at).toBeLessThanOrEqual(last);
      expect(at).toBeGreaterThanOrEqual(0);
      if (i === 0) expect(last - at).toBeLessThan(0.03);
      biggest = Math.max(biggest, last - at);
      last = at;
    }
    expect(biggest).toBeLessThan(0.08);
    expect(at).toBeLessThan(0.001);
  });

  it('starts a turn exactly where the old view was and ends in the new one', () => {
    expect(swingLeft(0, 500)).toBe(1);
    expect(swingLeft(500, 500)).toBe(0);
    // A point seen from view 0, and the same point in view 1 swung a quarter back, are one and the same.
    const me = turnPoint(3, -2, 1);
    const p = turnPoint(5, 7, 1);
    const seen = spun(spinAbout(-Math.PI / 2, me.x, me.z), p.x, p.z);
    expect(seen.x - me.x).toBeCloseTo(5 - 3);
    expect(seen.z - me.z).toBeCloseTo(7 - -2);
    expect(spunBox(spinAbout(Math.PI / 2, 0, 0), { x: 0, z: 0, w: 4, d: 1 })).toMatchObject({ w: expect.closeTo(1), d: expect.closeTo(4) });
  });

  it('works out what is in front from any side', () => {
    const at = (id: string, x: number, z: number, w = 1, d = 1, y = 0, h = 1) => ({ id, x, y, z, w, h, d });
    // A long wall with a small post in front of its far end: by distance alone the wall would cover the post.
    const wall = at('wall', 0, 0, 10, 1);
    const post = at('post', -4.5, 1, 0.2, 0.2);
    for (const sx of [1, -1]) {
      expect(orderFrom([post, wall], sx, 1).map((o) => o.id)).toEqual(['wall', 'post']);
      expect(orderFrom([wall, post], sx, -1).map((o) => o.id)).toEqual(['post', 'wall']);
    }
    // Things on a table after the table.
    expect(orderFrom([at('cup', 0.2, 0.2, 0.1, 0.1, 1, 0.1), at('table', 0, 0)], 1, 1).map((o) => o.id)).toEqual(['table', 'cup']);
  });

  it('puts the cabin of a car on top of its body from every corner', () => {
    // Its wheels, hubs and sills are each in front of the next: a knot that must not pull the cabin down with it.
    for (const seed of [1, 2, 3, 4, 5, 6])
      for (const turns of [0, 1, 2, 3] as const)
        for (const sx of [1, -1]) {
          const order = orderFrom(unnested(turnParts(buildProp('car', 1.8, 4.2, undefined, seed), turns)), sx, 1);
          const [paint, roof] = [
            order.filter((p) => Math.abs(p.y - 0.54) < 0.01 && p.w * p.d > 0.5),
            order.findIndex((p) => p.y > 1.3 && p.w * p.d > 1),
          ];
          const glass = order.findIndex((p) => p.glass);
          // The body is in stretches, before and behind the seats.
          expect(paint.length, `body of ${seed}`).toBeGreaterThanOrEqual(1);
          const near = (p: PropPart) => p.x * sx + p.z;
          // A bonnet toward the viewer stands before the glass; whatever is further back does not.
          for (const p of paint.filter((q) => near(q) < near(order[glass]!) - 0.1)) {
            expect(glass, `cabin of ${seed} turned ${turns}`).toBeGreaterThan(order.indexOf(p));
            expect(roof, `roof of ${seed} turned ${turns}`).toBeGreaterThan(order.indexOf(p));
          }
          // One looks through the glass at the seats, and not at the seats on the glass.
          for (const p of order.filter((q) => q.fine && q.s === 'box' && q.h > 0.4))
            expect(glass, `seats of ${seed} turned ${turns}`).toBeGreaterThan(order.indexOf(p));
        }
  });

  it('leaves out what is on the back of a house, and bars too thin to see from far off', () => {
    const style = { wall: '#c98', trim: '#fff', roof: '#654', door: '#432', floors: 3 } as never;
    const parts = buildFacade(12, 9, style, 7, false);
    const front = withoutBack(parts, true);
    expect(front.length).toBeLessThan(parts.length * 0.85);
    const windows = (list: PropPart[], side: 1 | -1) => list.filter((p) => p.d < 0.3 && p.w > 0.5 && p.h > 0.5 && p.z * side > 4).length;
    expect(windows(front, 1)).toBe(windows(parts, 1));
    expect(windows(front, -1)).toBe(0);
    expect(fromAfar(parts, 80)).toBe(parts);
    expect(fromAfar(parts, 7).length).toBeLessThan(parts.length);
    expect(fromAfar(parts, 7)).toBe(fromAfar(parts, 7));
  });

  it('fills the picture with land from a plane too, at the angle it has on the ground', () => {
    for (const [w, h] of [
      [1280, 740],
      [390, 682],
    ] as const)
      for (const tilt of [0, 0.15, 0.3, 0.5, 1])
        for (const up of [0, 5, 12, 25, 45, 75]) {
          const f = framingAt(tilt);
          const s = stepBack(frameScale(w, h, f.streetM, f.streetWideM, 1, 2.4), tilt, up, h);
          const eye = h * 0.4 + up * s * f.ky;
          const below = (up * f.ky) / f.kz;
          expect(eye - horizonDepth(tilt, h, eye, s, f.kz, 0, below) * s * f.kz, `${up} m up, tilted ${tilt}`).toBeLessThan(1);
        }
    expect(stepBack(20, 0, 0, 740)).toBe(20);
    expect(stepBack(20, 0, 45, 740)).toBeLessThan(20);
  });

  it('keeps all of a craft between the controls, parked and flying', () => {
    for (const [w, h] of [
      [1000, 555],
      [1280, 740],
      [390, 682],
    ] as const)
      for (const size of [40, 120, 260]) {
        const raw = { left: size, right: size * 0.7, above: size * 0.8, below: size * 0.5 };
        const k = fitCraft(raw, w, h);
        const e = { left: raw.left * k, right: raw.right * k, above: raw.above * k, below: raw.below * k };
        for (const streetAt of [0.8, 0.58]) {
          const { parked, flown, aside } = frameCraft(e, w, h, streetAt);
          for (const at of [parked, flown]) {
            expect(at * h - e.above).toBeGreaterThan(60);
            expect(at * h + e.below).toBeLessThan(h - 90);
          }
          expect(w / 2 - aside.right - e.left).toBeGreaterThanOrEqual(0);
          expect(w / 2 + aside.left + e.right).toBeLessThanOrEqual(w);
        }
      }
  });

  it('looks up from the side view and no other', () => {
    expect(gazeAt(0)).toBe(0);
    expect(gazeAt(0.5)).toBe(0);
    expect(gazeAt(LOOK_UP / 2)).toBeCloseTo(0.5);
    expect(gazeAt(LOOK_UP)).toBe(1);
  });

  it('clears a building only while it really stands in front of you, all the way round', () => {
    const house = { id: 'h', kind: 'building' as const, x: 0, y: 0, z: 0, w: 14, d: 8, h: 7, parts: [], solid: true };
    const door = { x: 0, z: 5 };
    for (const [kz, ky] of [
      [0.3, 1],
      [1, 0.55],
    ] as const) {
      const proj = { s: 80, kz, ky, ox: 0, oy: 0 };
      // At its front door it is behind you, or beside you, for the whole of a quarter turn either way.
      for (let a = -90; a <= 90; a += 5) expect(coversSomeone(house, door, proj, spinAbout((a * Math.PI) / 180, door.x, door.z))).toBe(false);
      expect(coversSomeone(house, door, proj, spinAbout(Math.PI, door.x, door.z))).toBe(true);
      expect(coversSomeone(house, { x: 0, z: -5 }, proj, null)).toBe(true);
      expect(coversSomeone(house, { x: 0, z: -60 }, proj, null)).toBe(false);
    }
  });

  it('lowers a house only when it hides you or walls you in, never for being nearer the viewer', () => {
    const at = (x: number, z: number) =>
      ({ id: 'h', kind: 'building', x, y: 0, z, w: 10, d: 8, h: 7, turns: 0, parts: [] }) as unknown as OutdoorObject;
    const you = { x: 0, z: 0 };
    const side = { s: 80, kz: 0.3, ky: 1, ox: 0, oy: 0 };
    expect(inTheWay(at(0, 8), you, side, null)).toBe(true);
    expect(inTheWay(at(6.5, 8), you, side, null)).toBe(true);
    expect(inTheWay(at(12, 8), you, side, null)).toBe(false);
    expect(inTheWay(at(0, -8), you, side, null)).toBe(false);
    // From above there is no wall to look over.
    expect(inTheWay(at(6.5, 8), you, { ...side, kz: 1, ky: 0.55 }, null)).toBe(false);
  });

  it('leaves a parked car solid when it only hides your feet, and clears one that hides you', () => {
    const car = { id: 'c', kind: 'car', x: 0, y: 0, z: 0, w: 4.4, d: 1.8, h: 1.45, turns: 0, parts: [] } as unknown as OutdoorObject;
    const proj = { s: 80, kz: 0.3, ky: 1, ox: 0, oy: 0 };
    expect(coversSomeone(car, { x: 0, z: -4.5 }, proj, null)).toBe(false);
    expect(coversSomeone(car, { x: 0, z: -1.2 }, proj, null)).toBe(true);
  });

  it('keeps panes over frames and bars over panes on a building front, from both sides', () => {
    const style = { wall: '#e9d3b2', roof: '#7b523b', trim: '#6b4730', awning: '#c96f4a', floors: 3, shopfront: false };
    const parts = buildFacade(12, 9, style, 7, false).filter((p) => p.s === 'box');
    for (const sx of [1, -1]) {
      const order = orderFrom(parts, sx, 1);
      let layered = 0;
      for (const [i, a] of order.entries())
        for (const b of order.slice(i + 1)) {
          // Both on the front wall, one squarely over part of the other: the one further out must come later.
          const over =
            Math.abs(a.x - b.x) < Math.abs(a.w - b.w) / 2 + 0.01 && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < Math.abs(a.h - b.h) / 2 + 0.01;
          if (!over || a.d > 1 || b.d > 1 || a.z < 0 || b.z < 0) continue;
          layered++;
          expect(b.z + b.d / 2).toBeGreaterThanOrEqual(a.z + a.d / 2 - 1e-6);
        }
      expect(layered).toBeGreaterThan(10);
    }
  });
});

describe('looking from any side', () => {
  it('steps by eighths from wherever it is, all the way round', () => {
    let at = 0;
    for (let i = 1; i <= 8; i++) expect((at = nextEighth(at, 1))).toBeCloseTo(i * EIGHTH);
    for (let i = 7; i >= -3; i--) expect((at = nextEighth(at, -1))).toBeCloseTo(i * EIGHTH);
    expect(nextEighth(0.3, 1)).toBeCloseTo(EIGHTH);
    expect(nextEighth(0.3, -1)).toBeCloseTo(0);
    expect(settleHeading(EIGHTH + 0.05)).toBeCloseTo(EIGHTH);
    expect(settleHeading(0.4)).toBe(0.4);
  });

  it('shows a spot in the same place whichever quarter it is reckoned from', () => {
    const spot = { x: 5, z: 7 };
    const from = (heading: number) => {
      const { turn, lean } = splitHeading(heading);
      expect(Math.abs(lean)).toBeLessThanOrEqual(EIGHTH + 1e-9);
      const p = turnPoint(spot.x, spot.z, turn);
      return spun(spinAbout(lean, 0, 0), p.x, p.z);
    };
    for (let a = -8; a <= 8; a += 0.05) {
      const p = from(a);
      expect(p.x).toBeCloseTo(spot.x * Math.cos(a) + spot.z * Math.sin(a), 1);
      expect(p.z).toBeCloseTo(spot.z * Math.cos(a) - spot.x * Math.sin(a), 1);
    }
  });

  it('turns with two fingers only when they mean to', () => {
    const at = (pointerId: number, a: number, r = 100) => ({ pointerId, clientX: Math.cos(a) * r, clientY: Math.sin(a) * r }) as PointerEvent;
    const fingers = new PinchTracker();
    fingers.down(at(1, Math.PI));
    fingers.down(at(2, 0));
    let turned = 0;
    for (let i = 0; i < 20; i++) {
      fingers.move(at(2, i % 2 ? 0.03 : -0.03, 100 + i * 4));
      turned += fingers.twist;
    }
    expect(turned).toBe(0);
    for (let a = 0; a <= 1; a += 0.05) {
      fingers.move(at(1, Math.PI + a));
      turned += fingers.twist;
      fingers.move(at(2, a));
      turned += fingers.twist;
    }
    expect(turned).toBeGreaterThan(0.6);
    expect(turned).toBeLessThanOrEqual(1.05);
  });
});

describe('a wall with a footing round it', () => {
  const part = (y: number, h: number, w: number, d: number, z = 0, x = 0): PropPart => ({ s: 'box', x, y, z, w, h, d, c: '#888888' });
  it('is cut where the footing goes, so nothing is painted over what stands on it', () => {
    const [wall, footing, cap, tooth, mark] = [part(-1, 5.6, 9, 1), part(-1, 1.7, 9, 1.24), part(4.6, 0.16, 9, 1.2), part(4.76, 0.7, 0.9, 0.4, 0.34, 3), part(2, 0.26, 0.8, 0.03, -0.51)]; // prettier-ignore
    const parts = [wall, footing, cap, tooth, mark];
    expect(unnested(parts)[0]!.y).toBeCloseTo(0.7);
    expect(unnested(parts)[0]!.h).toBeCloseTo(3.9);
    expect(unnested([cap, tooth])).toEqual([cap, tooth]);
    for (const [sx, sz] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      // prettier-ignore
      const order = orderFrom(unnested(parts), sx, sz).map((p) => +p.y.toFixed(2));
      expect(order.indexOf(-1)).toBeLessThan(order.indexOf(0.7));
      expect(order.indexOf(4.6)).toBeLessThan(order.indexOf(4.76));
      expect(order.indexOf(0.7)).toBeLessThan(order.indexOf(4.6));
    }
    const square = paintOrder(parts).map((p) => +p.y.toFixed(2));
    expect(square.indexOf(-1)).toBeLessThan(square.indexOf(0.7));
    expect(square.at(-1)).toBe(4.76);
  });
  it('lights the lamps at dusk and not in the morning sun', () => {
    expect(nightfall(0.62)).toBe(0);
    expect(nightfall(0.18)).toBeCloseTo(1);
  });
});

describe('a house in front of you', () => {
  // Three metres to the eaves and three more to the ridge, which runs across the view.
  const house = {
    id: 'house', kind: 'building', x: 0, y: 0, z: 0, w: 10, d: 8, h: 6,
    parts: [
      { s: 'box', x: 0, y: 0, z: 0, w: 10, h: 3, d: 8, c: '#ffffff' },
      { s: 'gable', x: 0, y: 3, z: 0, w: 10, h: 3, d: 8, c: '#aa8844' },
    ],
  } as unknown as OutdoorObject; // prettier-ignore
  const side = { s: 40, ky: 1, kz: 0.3, ox: 0, oy: 0 } as unknown as Projection2D;
  it('makes way when it hides you, and not when it only has a high roof further along', () => {
    expect(coversSomeone(house, { x: 0, z: -5 }, side, null)).toBe(true);
    // The ridge still reaches this far back, but from here it stands lower on screen than your waist.
    expect(coversSomeone(house, { x: 0, z: -18 }, side, null)).toBe(false);
    expect(coversSomeone(house, { x: 6, z: -5 }, side, null)).toBe(false);
    // Seen across a corner, only the eaves are in front of you.
    const spin = spinAbout(Math.PI / 4, 0, 0);
    expect(coversSomeone(house, { x: -4.6, z: -9.5 }, side, spin)).toBe(false);
    expect(coversSomeone(house, { x: -2, z: -5 }, side, spin)).toBe(true);
  });
});

describe('2D bare-hand shading', () => {
  it('uses soft continuous skin shading on bare hands instead of the harsh cloth cel wash', () => {
    const gradients: Array<{ coords: [number, number, number, number]; stops: Array<[number, string]> }> = [];
    const baseCtx: Record<string, unknown> = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
        const entry = { coords: [x0, y0, x1, y1] as [number, number, number, number], stops: [] as Array<[number, string]> };
        gradients.push(entry);
        return {
          addColorStop(offset: number, color: string) {
            entry.stops.push([offset, color]);
          },
        };
      },
    };
    const ctx = new Proxy(baseCtx, {
      get(target, prop) {
        if (prop in target) return target[prop as string];
        return () => {};
      },
      set(target, prop, value) {
        target[prop as string] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    const origPath2D = globalThis.Path2D;
    const origDOMMatrix = globalThis.DOMMatrix;
    globalThis.Path2D = class MockPath2D {
      addPath() {}
    } as unknown as typeof Path2D;
    globalThis.DOMMatrix = class MockDOMMatrix {
      translate() {
        return this;
      }
      rotate() {
        return this;
      }
      scale() {
        return this;
      }
    } as unknown as typeof DOMMatrix;
    try {
      const palette = rigPaletteFromVisualSpec({ speciesModel: 'human', skin: 'warm-ivory' });
      const style = resolveArtStyle({ id: 'soft-anime-cel' });
      const realFrame = evaluateRig2DFrame({
        palette,
        pose: BUILTIN_POSES['studio-stand']!,
        stageWidth: 200,
        stageHeight: 200,
        centerX: 100,
        groundY: 185,
        figureHeightPx: 168,
        elapsedSeconds: 0,
      });
      const draw = illustrator(ctx, realFrame, palette, style, 'cel', false);
      draw.arm('l');
      const handGrad = gradients.find(({ coords: [x0, y0, x1, y1] }) => x0 === -3.5 && y0 === 5 && x1 === 4.5 && y1 === 5);
      expect(handGrad).toBeDefined();
      expect(handGrad!.stops.map(([o]) => o)).toEqual([0, 0.55, 1]);
      expect(handGrad!.stops.some(([o]) => o === 0.625 || o === 0.63)).toBe(false);
      expect(gradients.some(({ coords: [x0, y0, x1, y1] }) => x0 === -3 && y0 === 1 && x1 === 3 && y1 === 6)).toBe(false);
    } finally {
      globalThis.Path2D = origPath2D;
      globalThis.DOMMatrix = origDOMMatrix;
    }
  });
});
