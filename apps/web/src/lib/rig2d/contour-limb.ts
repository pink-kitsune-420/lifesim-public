import type { ModelShape, ArtStyleRender } from '@lifesim/images';
import type { Rig2DPoint } from './rig2d-skeleton';
import { mixHexColors as mix, rgbaOf as alpha } from './anime-style-helpers';

// Construct both halves in their own bone space, then fill their union. A stroke
// beneath the opaque fill leaves a single outline even when the joint folds.
export function contourLimb(
  c: CanvasRenderingContext2D,
  a: Rig2DPoint,
  b: Rig2DPoint,
  e: Rig2DPoint,
  unit: number,
  w: number,
  color: string,
  ink: string,
  rim: string,
  outline: number,
  r: ArtStyleRender,
  shape: ModelShape,
  leg: boolean,
  paint: boolean,
  bare = false,
  paintMarkings?: (c: CanvasRenderingContext2D) => void,
  segment: 'both' | 'upper' | 'lower' = 'both',
) {
  const t = shape.taper;
  const shoulder = w * (leg ? 1.05 : 1.21) + w * t * 0.16,
    joint = w * (leg ? 0.8 : 0.98),
    tip = w * ((leg ? 0.66 : 0.87) - t * 0.29);
  const union = new Path2D(),
    shadow = new Path2D(),
    gloss = new Path2D();
  function half(from: Rig2DPoint, to: Rig2DPoint, start: number, end: number, lower: boolean) {
    const h = Math.max(0.01, Math.hypot(from.x - to.x, from.y - to.y) / unit);
    const angle = Math.atan2(from.x - to.x, to.y - from.y);
    const m = new DOMMatrix()
      .translate(from.x, from.y)
      .rotate((angle * 180) / Math.PI)
      .scale(unit);
    const crown = start * (lower || leg ? 1.34 : 0.78);
    const bulge = start * (lower ? 1.13 : 1.04),
      cap = lower ? end * 0.58 : end * 1.34;
    union.addPath(
      new Path2D(
        `M${-start} 0 C${-start} ${-crown} ${start} ${-crown} ${start} 0 C${bulge} ${h * 0.39} ${end * 0.86} ${h * 0.78} ${end} ${h} C${end} ${h + cap} ${-end} ${h + cap} ${-end} ${h} C${-end * 1.07} ${h * 0.8} ${-bulge} ${h * 0.3} ${-start} 0Z`,
      ),
      m,
    );
    shadow.addPath(
      new Path2D(
        `M${start * 0.23} ${-start * 0.7} Q${start} ${h * 0.36} ${end * 0.09} ${h * 0.84} L${end * 0.64} ${h * 0.74} L${end * 0.15} ${h + end * 0.42} L${end * 1.17} ${h} L${start * 1.18} 0Z`,
      ),
      m,
    );
    gloss.addPath(
      new Path2D(
        `M${-crown * 0.427} 0 Q${-start * 0.55} ${-crown * 0.42} ${-start * 0.06} ${-crown * 0.42} Q${-start} ${-crown * 0.35} ${-end * 0.74} ${h * 0.79} Q${-bulge} ${h * 0.29} ${-crown * 0.427} 0Z`,
      ),
      m,
    );
    return { m, h };
  }
  if (segment !== 'lower') half(a, b, shoulder, joint, false);
  const lower = segment !== 'upper' ? half(b, e, joint, tip, true) : null;
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (outline > 0) {
    c.lineWidth = outline * unit * 1.9;
    c.strokeStyle = mix(color, ink, 0.88);
    c.stroke(union);
  }
  const g = c.createLinearGradient(a.x - shoulder * unit, a.y - shoulder * unit, e.x + tip * unit, e.y);
  g.addColorStop(0, mix(color, rim, (bare ? 0.16 : 0.28) * r.rimLight));
  g.addColorStop(0.26, color);
  g.addColorStop(0.56, mix(color, ink, (bare ? 0.12 : 0.24) * r.shading));
  g.addColorStop(0.71, color);
  g.addColorStop(1, mix(color, ink, (bare ? 0.16 : 0.34) * r.shading));
  c.fillStyle = g;
  c.fill(union);
  c.clip(union);
  paintMarkings?.(c);
  c.fillStyle = alpha(ink, r.shading * (paint ? 0.16 : bare ? 0.24 : 0.56));
  c.fill(shadow);
  c.fillStyle = alpha(rim, r.rimLight * (bare ? 0.28 : 0.5));
  c.fill(gloss);
  if (lower && !bare && lower.h > 9) {
    const { m, h } = lower;
    c.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    c.fillStyle = alpha(ink, r.shading * 0.55);
    c.fill(new Path2D(`M${-joint} -1 Q${-joint * 0.6} 3 ${joint * 0.48} 3 L${-joint} 1 M${-joint} 7 Q0 5 ${joint * 0.28} 5 L${-joint} 9Z`));
    c.translate(0, h);
    c.fillStyle = mix(color, ink, 0.46);
    c.fill(new Path2D(`M${-tip * 1.42} -5 Q0 -3 ${tip * 1.42} -5 V3 H${-tip * 1.42}Z`));
    c.lineWidth = Math.max(0.25, outline * (leg ? 0.65 : 0.9));
    c.strokeStyle = mix(color, rim, leg ? 0.33 : 0.65);
    c.stroke(new Path2D(`M${-tip * 1.4} -4 Q0 -2 ${tip * 1.4} -4`));
    if (!leg) {
      c.fillStyle = rim;
      c.beginPath();
      c.arc(-tip * 0.44, -1.43, 0.6, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
}
