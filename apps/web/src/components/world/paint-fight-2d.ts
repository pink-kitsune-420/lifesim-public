import type { Blob } from '../../lib/world/fight-fx';
import {
  AXE_HAFT,
  fist,
  SHIELD_COLORS,
  SHIELD_R,
  STAFF_BEHIND,
  STAFF_COLOR,
  swordColors,
  type FightBody,
  type Stance,
  type V3,
} from '../../lib/world/fight-body';
import { launcherRods, shootsWith, type Rod } from '../../lib/world/fight-shoot';

type P = { x: number; y: number };

/** Sword and shield in the hands of a drawn figure: which of them are behind the body, and how to paint them. */
export function fightGear2D(
  ctx: CanvasRenderingContext2D,
  body: FightBody,
  stance: Stance,
  /** Where the drawn hands ended up. */
  hands: { grip: P; strap: P },
  view: { yawDeg: number; ppm: number; /** 0 seen from the side, 1 from above. */ above: number },
): { behind: () => void; front: () => void } {
  const yaw = (view.yawDeg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const near = (v: V3) => v.z * cos - v.x * sin;
  /** A direction in the body's terms, in pixels. */
  const flat = (v: V3): P => ({
    x: (v.x * cos + v.z * sin) * view.ppm,
    y: (-v.y * (1 - 0.35 * view.above) + near(v) * 0.55 * view.above) * view.ppm,
  });
  const j = body.joints as unknown as Record<string, V3>;
  const offset = (elbow: V3, wrist: V3, by: number) => {
    const f = fist(elbow, wrist, by);
    return flat({ x: f.x - wrist.x, y: f.y - wrist.y, z: f.z - wrist.z });
  };
  const ink = Math.max(1, view.ppm * 0.011);

  const sword = () => {
    const c = swordColors(stance.weapon.look);
    const push = offset(j.rElbow!, j.rWrist!, 0.07);
    const o = { x: hands.grip.x + push.x, y: hands.grip.y + push.y };
    const d = flat(body.blade);
    // A blade pointing right at us still has some width to see.
    const len = Math.hypot(d.x, d.y) || 1;
    const n = { x: -d.y / len, y: d.x / len };
    const at = (along: number, across: number): P => ({
      x: o.x + d.x * along + n.x * across * view.ppm,
      y: o.y + d.y * along + n.y * across * view.ppm,
    });
    const shape = (pts: P[], fill: string) => {
      ctx.beginPath();
      for (const [i, p] of pts.entries()) ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
    };
    ctx.save();
    ctx.strokeStyle = 'rgba(30, 20, 18, 0.85)';
    ctx.lineWidth = ink;
    ctx.lineJoin = 'round';
    const r = stance.weapon.reach;
    if (stance.hold === 'staff') {
      shape([at(-STAFF_BEHIND, -0.016), at(r, -0.016), at(r, 0.016), at(-STAFF_BEHIND, 0.016)], STAFF_COLOR);
      ctx.restore();
      return;
    }
    if (stance.weapon.head === 'axe') {
      shape([at(-0.24, -0.017), at(r, -0.017), at(r, 0.017), at(-0.24, 0.017)], AXE_HAFT);
      // Its edge is to the front, or down when it is held level.
      const e = n.y > 0.2 || (n.y > -0.2 && n.x * sin >= 0) ? 1 : -1;
      shape(
        [
          at(r - 0.12, -0.03 * e),
          at(r - 0.12, 0.05 * e),
          at(r - 0.16, 0.135 * e),
          at(r + 0.02, 0.135 * e),
          at(r - 0.02, 0.05 * e),
          at(r - 0.02, -0.03 * e),
        ],
        c.blade,
      );
      ctx.restore();
      return;
    }
    // Room for both hands.
    if (stance.hold === 'two') shape([at(-0.24, -0.015), at(-0.09, -0.015), at(-0.09, 0.015), at(-0.24, 0.015)], c.grip);
    shape([at(-0.1, -0.016), at(0.08, -0.016), at(0.08, 0.016), at(-0.1, 0.016)], c.grip);
    shape([at(0.09, -0.024), at(r - 0.09, -0.021), at(r, 0), at(r - 0.09, 0.021), at(0.09, 0.024)], c.blade);
    shape([at(0.068, -0.1), at(0.1, -0.1), at(0.1, 0.1), at(0.068, 0.1)], c.guard);
    ctx.beginPath();
    const pommel = at(stance.hold === 'two' ? -0.25 : -0.11, 0);
    ctx.arc(pommel.x, pommel.y, view.ppm * 0.026, 0, Math.PI * 2);
    ctx.fillStyle = c.pommel;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const shield = () => {
    const push = offset(j.lElbow!, j.lWrist!, 0.05);
    const f = body.face;
    const out = flat(f);
    // A disc seen at an angle: squeezed along the way it leans from us.
    const facing = Math.max(-1, Math.min(1, near(f)));
    const lean = Math.atan2(out.y, out.x);
    const thin = Math.max(0.16, Math.abs(facing));
    const c = { x: hands.strap.x + push.x + out.x * 0.05, y: hands.strap.y + push.y + out.y * 0.05 };
    const R = SHIELD_R * view.ppm;
    const disc = (r: number, fill: string, shift = 0) => {
      ctx.beginPath();
      ctx.ellipse(shift, 0, r * thin, r, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(lean);
    ctx.strokeStyle = 'rgba(30, 20, 18, 0.85)';
    ctx.lineWidth = ink;
    disc(R, SHIELD_COLORS.rim);
    ctx.stroke();
    if (facing > -0.1) {
      disc(R * 0.88, SHIELD_COLORS.face, R * 0.03);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(R * 0.03, 0, R * 0.88 * thin, R * 0.88, 0, 0, Math.PI * 2);
      ctx.clip();
      // The painted band stays level, whichever way the shield is turned.
      ctx.rotate(-lean);
      ctx.fillStyle = SHIELD_COLORS.band;
      ctx.fillRect(-R, -R * 0.12, R * 2, R * 0.24);
      ctx.restore();
      disc(R * 0.25, SHIELD_COLORS.boss, R * 0.14 * (1 - thin));
      ctx.stroke();
    } else disc(R * 0.88, '#6d5238');
    ctx.restore();
  };

  const shoots = shootsWith(stance.hold);
  const launcher = () => {
    const [left, right] = [fist(j.lElbow!, j.lWrist!), fist(j.rElbow!, j.rWrist!)];
    const how = body.shooter ?? {
      dir: { x: 0.5, y: 0.1, z: 0.85 },
      up: { x: -0.4, y: 0.9, z: 0.1 },
      held: false,
      arrow: false,
      cocked: !!stance.loaded,
    };
    // Hung from the hand that carries it, wherever that was drawn.
    const [hand, wrist] = stance.hold !== 'bow' ? [hands.grip, j.rWrist!] : [hands.strap, j.lWrist!];
    const place = (p: V3): P => {
      const d = flat({ x: p.x - wrist.x, y: p.y - wrist.y, z: p.z - wrist.z });
      return { x: hand.x + d.x, y: hand.y + d.y };
    };
    paintRods(ctx, launcherRods({ ...how, left, right }, stance.weapon, stance.hold, stance.heat), place, view.ppm, ink);
  };

  const mid = (hand: V3, dir: V3, by: number) => near({ x: hand.x + dir.x * by, y: 0, z: hand.z + dir.z * by });
  const items = [
    shoots ? { draw: launcher, z: mid(body.strap, body.blade, 0.02) + 0.03 } : { draw: sword, z: mid(body.grip, body.blade, 0.25) },
    { draw: shield, z: mid(body.strap, body.face, 0.05) },
  ].sort((a, b) => a.z - b.z);
  // Empty hands, or everything dropped.
  const armed = stance.weapon.look !== 'none' && stance.phase !== 'down' && stance.phase !== 'fall';
  const chosen = items.filter((i) => (i.draw === shield ? stance.shield : armed));
  return {
    behind: () => chosen.forEach((i) => i.z < -0.02 && i.draw()),
    front: () => chosen.forEach((i) => i.z >= -0.02 && i.draw()),
  };
}

/** Rods as inked strokes, the thin ones as plain lines. */
export function paintRods(ctx: CanvasRenderingContext2D, rods: readonly Rod[], place: (p: V3) => P, ppm: number, ink: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  const lines = rods.map((o) => ({ o, a: place(o.a), b: place(o.b), w: Math.max(o.r < 0.004 ? 0.8 : 1.3, o.r * 2 * ppm) }));
  const stroke = (l: (typeof lines)[number], w: number, c: string) => {
    ctx.beginPath();
    ctx.moveTo(l.a.x, l.a.y);
    ctx.lineTo(l.b.x, l.b.y);
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.stroke();
  };
  // All the ink first, so that no joint shows a line across it.
  for (const l of lines) if (l.o.r >= 0.004 && !l.o.glow) stroke(l, l.w + ink * 1.6, 'rgba(30, 20, 18, 0.85)');
  for (const l of lines) stroke(l, l.w, l.o.c);
  ctx.restore();
}

/** Sparks, spells and stains, as soft round spots. */
export function fightFx2D(
  ctx: CanvasRenderingContext2D,
  blobs: readonly Blob[],
  place: (b: Blob) => P,
  /** Pixels in a metre, and how much of the ground is seen: 0 from the side, 1 from above. */
  ppm: number,
  above: number,
): void {
  ctx.save();
  for (const b of blobs) {
    const p = place(b);
    const r = Math.max(0.8, b.r * ppm);
    ctx.globalAlpha = Math.max(0, Math.min(1, b.a));
    ctx.globalCompositeOperation = b.glow ? 'screen' : 'source-over';
    ctx.beginPath();
    if (b.flat) ctx.ellipse(p.x, p.y, r, r * Math.max(0.3, above), 0, 0, Math.PI * 2);
    else ctx.arc(p.x, p.y, b.glow ? r * 2.2 : r, 0, Math.PI * 2);
    if (b.glow) {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.28, b.c);
      g.addColorStop(1, `${b.c}00`);
      ctx.fillStyle = g;
    } else ctx.fillStyle = b.c;
    ctx.fill();
  }
  ctx.restore();
}
