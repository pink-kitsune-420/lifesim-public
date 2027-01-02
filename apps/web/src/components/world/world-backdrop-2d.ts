import { paintCover } from './paint-cover-2d';
import type { HeavenlySky } from '../../lib/world/heavens';
import type { AnimalSeen } from '../../lib/world/animals-around';
import type { Game } from '@lifesim/engine';
import { paintAnimal } from './paint-animal-2d';
import { fieldRows } from './paint-fields-2d';
import { applyPixelArtPass, pixelArtTargetHeight } from '../../lib/rig2d/pixel-art-pass';
import type { RenderStyleOverlayPass } from '../../lib/rig3d/render-styles';
import type { OpenWorld } from '../../lib/world/open-world';
import { glowOf, wallHeightOf } from '../../lib/world/scene-plan';
import { paintTilted } from './paint-tilt-2d';
import { turnedParts, type LooseThing } from '../../lib/world/street-things';
import type { InteriorZone } from '../../lib/world/world-controller';
import {
  paintDark,
  paintNight,
  paintOutdoorObject,
  paintParts,
  paintProp,
  px,
  py,
  paintRoomShell,
  paintStreetGround,
  type PaintLook,
  type Projection2D,
} from './prop-paint-2d';
import { paintOpenings, paintStair } from './paint-stairs-2d';
import { paintRods } from './paint-fight-2d';
import type { Rod } from '../../lib/world/fight-shoot';
import { turnBody, turnChunk, turnPoint, type QuarterTurn } from '../../lib/world/view-turn';
import { hue } from '../../lib/world/world-style';
import { overPaper } from './surface-2d';
import { clipToWater, paintSeaBed, paintWaterline, seaThings, type WaterView } from './paint-water-2d';

/** Behind someone under water: the bottom, what grows and lies on it, and the surface when it is near. */
/** Something lying about, upright or not. */
function paintThing(
  ctx: CanvasRenderingContext2D,
  t: LooseThing,
  at: { x: number; y: number; z: number },
  proj: Projection2D,
  look: PaintLook,
): void {
  if (t.lie) paintTilted(ctx, t.parts, at, t.lie, t.yawRad, proj, look);
  else paintParts(ctx, turnedParts(t), at.x, at.y, at.z, proj, look);
}

export function paintVnWater(
  ctx: CanvasRenderingContext2D,
  open: OpenWorld,
  at: { x: number; y: number; z: number },
  look: PaintLook,
  sky: HeavenlySky,
  width: number,
  height: number,
  seconds: number,
): void {
  sky = { ...sky, top: hue(look.style, sky.top), horizon: hue(look.style, sky.horizon) };
  const s = height / 6.4;
  const proj: Projection2D = { s, kz: 0.3, ky: 1, ox: width / 2 - at.x * s, oy: height * 0.6 - at.z * s * 0.3 + at.y * s };
  const water: WaterView = {
    open,
    proj,
    spin: null,
    turn: 0,
    width,
    height,
    me: at,
    surface: open.groundAt(at.x, at.z),
    daylight: look.daylight,
    seconds,
    style: look.style,
  };
  const chunks = open.near(at.x, at.z, width / s / 2 + 14);
  const g = ctx.createLinearGradient(0, 0, 0, height * 0.5);
  g.addColorStop(0, sky.top);
  g.addColorStop(1, sky.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  paintSeaBed(ctx, water, chunks);
  ctx.save();
  clipToWater(ctx, water, chunks);
  // Nothing taller than the speakers stands in front of them.
  for (const { o } of seaThings(water, chunks)
    .filter(({ o }) => o.z < at.z)
    .sort((p, q) => p.o.z - q.o.z))
    paintOutdoorObject(ctx, o, proj, look);
  ctx.restore();
  paintWaterline(ctx, water);
  paintNight(ctx, width, height, look.daylight, 0.4, []);
}

/** The place behind a visual-novel conversation: the same room or street the walkable views show. */
export function paintVnBackdrop(
  ctx: CanvasRenderingContext2D,
  game: Game,
  zone: InteriorZone,
  open: OpenWorld,
  at: { x: number; z: number },
  look: PaintLook,
  sky: HeavenlySky,
  width: number,
  height: number,
  things: readonly LooseThing[] = [],
  far?: (way: number) => number,
  animals: readonly AnimalSeen[] = [],
  /** Out in open space: how high they are, the half turn that has the ship behind them, and the line they are on. */
  loose: { y: number; turn: QuarterTurn; rods: readonly Rod[]; far: number } | null = null,
): void {
  sky = { ...sky, top: hue(look.style, sky.top), horizon: hue(look.style, sky.horizon) };
  const lamps: { x: number; y: number; r: number; c?: string }[] = [];
  if (zone.plan) {
    const { minX, maxX, minZ } = zone.bounds;
    // Fill the frame with the back wall, floor line low behind the speakers.
    const s = Math.max(width / (maxX - minX), (height * 0.8) / wallHeightOf(zone.plan));
    // What doesn't fit is left out at both sides, or at the side away from the stairs.
    const toward = zone.flights.reduce((n, f) => n + (f.side === 'left' ? -1 : 1), 0);
    const middle = (minX + maxX) / 2 + (Math.sign(toward) * Math.max(0, maxX - minX - width / s)) / 2;
    const proj: Projection2D = { s, kz: 0.3, ky: 1, ox: width / 2 - middle * s, oy: height * 0.78 - minZ * s * 0.3 };
    paintRoomShell(ctx, zone.plan, zone.bounds, proj, look, sky);
    paintOpenings(ctx, zone.plan, proj, look, null);
    for (const p of zone.plan.stairs.flatMap((f) => f.pieces.filter((q) => !q.sunk)).sort((a, b) => a.z - b.z)) paintStair(ctx, p, proj, look, null);
    for (const p of zone.plan.props.filter((q) => !q.wall && q.z < minZ + 1.6).sort((a, b) => a.z - b.z)) {
      paintProp(ctx, p, proj, look);
      const glow = glowOf(p, zone.plan);
      if (glow) lamps.push({ x: px(proj, p.x), y: py(proj, p.y + p.h * (glow.up ?? 0.85), p.z), r: glow.r * s, c: glow.c });
    }
    // The front of the room is behind the speakers, so what lies there is shown along the back.
    for (const t of things)
      if (!t.on) paintThing(ctx, t, { x: t.x, y: 0, z: Math.min(t.z, minZ + 1.6) }, proj, look);
      else if (t.on.z < minZ + 1.6) paintThing(ctx, t, t, proj, look);
    for (const a of animals) paintAnimal(ctx, a.shape, { x: a.x, y: 0, z: Math.min(a.z, minZ + 1.8), yaw: a.yawRad }, proj, look);
  } else if (loose) {
    // The whole ship, seen from as far off as it takes.
    const { turn } = loose;
    const me = turnPoint(at.x, at.z, turn);
    const s = height / Math.max(9, Math.min(16, 7 + loose.far * 0.6));
    const proj: Projection2D = { s, kz: 0.3, ky: 1, ox: width / 2 - me.x * s, oy: height * 0.62 - me.z * s * 0.3 + loose.y * s };
    const chunks = open.near(at.x, at.z, width / s / 2 + 14).map((c) => turnChunk(c, turn));
    const objects = paintStreetGround(ctx, chunks, me, proj, look, sky, width, height, null, me.x, turn, 60);
    const standing = [
      ...objects.map((o) => ({ z: o.z + o.d / 2, draw: () => paintOutdoorObject(ctx, o, proj, look) })),
      ...things.map((t) => {
        const b = turnBody(t, turn);
        return { z: b.z + 0.02, draw: () => paintThing(ctx, b, b, proj, look) };
      }),
    ];
    for (const o of standing.sort((a, b) => a.z - b.z)) o.draw();
    const place = (p: { x: number; y: number; z: number }) => {
      const q = turnPoint(p.x, p.z, turn);
      return { x: px(proj, q.x), y: py(proj, p.y, q.z) };
    };
    paintRods(
      ctx,
      loose.rods.map((r) => ({ ...r, r: r.r * 1.6 })),
      place,
      s,
      Math.max(1.2, s * 0.012),
    );
  } else {
    const s = height / 6.4;
    const proj: Projection2D = { s, kz: 0.3, ky: 1, ox: width / 2 - at.x * s, oy: height * 0.8 - at.z * s * 0.3 + open.groundAt(at.x, at.z) * s };
    const objects = paintStreetGround(ctx, open.near(at.x, at.z, width / s / 2 + 14), at, proj, look, sky, width, height, null, at.x, 0, 40, far);
    paintCover(ctx, open, { proj, width, height, from: at.z - 40 }, look);
    const standing = [
      ...objects.map((o) => ({
        z: o.z,
        draw: () => {
          paintOutdoorObject(ctx, o, proj, look);
          if (o.kind === 'street-lamp' && !o.unlit) lamps.push({ x: px(proj, o.x), y: py(proj, o.y + o.h * 0.9, o.z), r: 3.2 * s });
        },
      })),
      // Whatever stands nearer than the speakers is moved behind them, so it can be seen.
      ...animals
        .filter((a) => a.z < at.z + 9)
        .map((a) => ({ a, z: Math.min(a.z, at.z - 0.6) }))
        .map(({ a, z }) => ({ z, draw: () => paintAnimal(ctx, a.shape, { x: a.x, y: a.y, z, yaw: a.yawRad }, proj, look) })),
      ...fieldRows(
        ctx,
        game,
        open.near(at.x, at.z, width / s / 2 + 14).flatMap((c) => c.fields),
        { proj, width, height, lift: (x, z) => open.groundAt(x, z), from: at.z - 40, style: look.style },
      ),
      ...things.map((t) => ({ z: t.z, draw: () => paintThing(ctx, t, t, proj, look) })),
    ];
    for (const o of standing.filter((q) => q.z < at.z - 0.15).sort((a, b) => a.z - b.z)) o.draw();
  }
  const dark = !!zone.plan?.theme.dark;
  if (dark) lamps.push({ x: width / 2, y: height * 0.55, r: height * 0.85 });
  if (dark) paintDark(ctx, width, height, lamps);
  else paintNight(ctx, width, height, look.daylight, zone.plan ? 0.2 : 0.55, lamps);
}

/** Apply active RenderStyle post-finish (`pixel-retro`, `pixel-modern`, `watercolor-paper`, `comic-frame`) to a 2D stage canvas. */
/** Whether a style's finish works on the picture itself, and not just on top of it. */
export const finishNeedsPicture = (pass: RenderStyleOverlayPass): boolean => pass !== 'none' && pass !== 'comic-frame';

export function applyWorldStyleFinish2D(
  srcCanvas: HTMLCanvasElement,
  overlayPass: RenderStyleOverlayPass,
  width: number,
  height: number,
  framing: 'auto' | 'vn-portrait' | 'chibi' = 'auto',
) {
  if (overlayPass === 'pixel-retro' || overlayPass === 'pixel-modern') {
    const preset = overlayPass === 'pixel-modern' ? 'modern' : 'retro';
    applyPixelArtPass(srcCanvas, srcCanvas, {
      preset,
      targetHeight: pixelArtTargetHeight(preset, framing),
      transparent: false,
      // Scenery is flat colour already: the only thing left to dither is the softened edge along every line.
      ditherStrength: 0,
    });
    return;
  }
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(srcCanvas.width / Math.max(1, width), 0, 0, srcCanvas.height / Math.max(1, height), 0, 0);
  if (overlayPass === 'watercolor-paper') {
    overPaper(ctx, width, height);
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.34,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.58,
    );
    grad.addColorStop(0, 'rgba(255, 244, 224, 0)');
    grad.addColorStop(1, 'rgba(68, 44, 28, 0.24)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (overlayPass === 'comic-frame') {
    ctx.strokeStyle = 'rgba(15, 13, 24, 0.9)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, width - 4, height - 4);
  }
  ctx.restore();
}
