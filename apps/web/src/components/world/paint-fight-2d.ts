import { fist, SHIELD_COLORS, SHIELD_R, swordColors, type FightBody, type Stance, type V3 } from '../../lib/world/fight-body';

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
    shape([at(-0.1, -0.016), at(0.08, -0.016), at(0.08, 0.016), at(-0.1, 0.016)], c.grip);
    shape([at(0.09, -0.024), at(r - 0.09, -0.021), at(r, 0), at(r - 0.09, 0.021), at(0.09, 0.024)], c.blade);
    shape([at(0.068, -0.1), at(0.1, -0.1), at(0.1, 0.1), at(0.068, 0.1)], c.guard);
    ctx.beginPath();
    const pommel = at(-0.11, 0);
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

  const mid = (hand: V3, dir: V3, by: number) => near({ x: hand.x + dir.x * by, y: 0, z: hand.z + dir.z * by });
  const items = [
    { draw: sword, z: mid(body.grip, body.blade, 0.25) },
    { draw: shield, z: mid(body.strap, body.face, 0.05) },
  ].sort((a, b) => a.z - b.z);
  const chosen = items.filter((i) => i.draw !== shield || stance.shield);
  return {
    behind: () => chosen.forEach((i) => i.z < -0.02 && i.draw()),
    front: () => chosen.forEach((i) => i.z >= -0.02 && i.draw()),
  };
}
