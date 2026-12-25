import { BELT, gradeHex, hemOf, layerAt, mainLayer, type ArtStylePreset, type Garb, type GarbLayer } from '@lifesim/bundled';
import { drawingTilt, type Rig2DActorFrame } from './rig2d-skeleton';
import { animeOutlineWidth, mixHexColors as mix, rgbaOf } from './anime-style-helpers';

type P = { x: number; y: number };
type Side = 'l' | 'r';
/** Both ends of the belt line, and of the seat below it. */
type Waist = { belt: readonly [P, P]; seat: readonly [P, P] };
/** Draws the limb in a colour, a little wider, and then whatever goes on it, kept inside its outline. */
type Limb = (color: string, widen: number, on: () => void) => void;

/** The outline round a set of circles, as points going round it. */
export function hullOf(circles: readonly (P & { r: number })[]): P[] {
  const pts = circles.flatMap(({ x, y, r }) =>
    Array.from({ length: 10 }, (_, i) => ({ x: x + Math.cos((i / 5) * Math.PI) * r, y: y + Math.sin((i / 5) * Math.PI) * r })),
  );
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: P[]) => {
    const out: P[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

const between = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/**
 * Layered clothes on a drawn figure: the same tunic, mail and apron the 3D body has, from the same description. The
 * figure's own sleeves, legs and body shell are drawn as before, and each layer goes over them as far as it reaches.
 */
export function garbDrawing(c: CanvasRenderingContext2D, f: Rig2DActorFrame, garb: Garb, style: ArtStylePreset, lineScale: number) {
  const r = style.render;
  const j = f.joints;
  const unit = f.scalePx / 168;
  const ink = r.lineColor;
  const grade = (hex: string) => gradeHex(hex, r);
  const shade = (hex: string, t = 0.4) => mix(hex, ink, t * (0.55 + r.shading * 0.7));
  const line = r.line <= 0.04 ? 0 : animeOutlineWidth(style, f.scalePx) * 0.7 * lineScale;
  const thin = Math.max(0.35, line * 0.55);
  const back = f.isBackView && !f.lookBackActive;
  const yaw = Math.sin(f.viewYawRad) * (f.flipX ? -1 : 1);
  const tilt = drawingTilt(f.viewPitchRad);
  // Weave is for looking at from close by.
  const fine = f.scalePx > 190;
  const shin = (s: Side) => f.bones[`${s}Shin`]!;
  const thigh = (s: Side) => f.bones[`${s}Thigh`]!;

  const trace = (pts: readonly P[]) => {
    c.beginPath();
    pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
    c.closePath();
  };
  /** Clips to a limb between two places along it, 0 at its root, 0.5 at the joint and 1 at its end. */
  const alongLimb = (a: P, b: P, e: P, from: number, to: number, wide: number, draw: () => void) => {
    c.save();
    c.beginPath();
    for (const [p0, p1, t0, t1] of [
      [a, b, from * 2, to * 2],
      [b, e, from * 2 - 1, to * 2 - 1],
    ] as const) {
      const [k0, k1] = [Math.max(0, t0), Math.min(1, t1)];
      if (k1 <= k0) continue;
      const len = Math.max(0.01, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      const [ux, uy] = [(p1.x - p0.x) / len, (p1.y - p0.y) / len];
      // Whole at the root and round the joint, cut square where it ends.
      const s = k0 * len - (t0 <= 0 && from <= 0 ? wide * 2 : 0);
      const n = k1 * len + (t1 > 1 ? wide * 0.6 : 0);
      const at = (d: number, side: number) => [p0.x + ux * d - uy * wide * side, p0.y + uy * d + ux * wide * side] as const;
      c.moveTo(...at(s, -1));
      c.lineTo(...at(s, 1));
      c.lineTo(...at(n, 1));
      c.lineTo(...at(n, -1));
      c.closePath();
    }
    c.clip();
    draw();
    c.restore();
  };
  /** A line straight across a limb. */
  const across = (a: P, b: P, e: P, t: number, wide: number, color: string, width: number) => {
    const [p0, p1, k] = t < 0.5 ? [a, b, t * 2] : [b, e, t * 2 - 1];
    const q = between(p0, p1, k);
    const len = Math.max(0.01, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const [nx, ny] = [(-(p1.y - p0.y) / len) * wide, ((p1.x - p0.x) / len) * wide];
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(q.x - nx, q.y - ny);
    c.lineTo(q.x + nx, q.y + ny);
    c.stroke();
  };
  const near: Side = j.lShoulder.z >= j.rShoulder.z ? 'l' : 'r';
  const tone = (hex: string, side: Side) => (side === near ? grade(hex) : shade(grade(hex), 0.3));

  const inner = garb.layers.find((l) => l.sleeve > 0.45) ?? garb.layers[0]!;
  const reach = (layer: GarbLayer) => Math.min(1, layer.sleeve);

  /** What the figure's own sleeve is drawn in before the rest goes over it. Null leaves the arm bare. */
  const sleeve = (side: Side) => (inner.sleeve > 0.95 ? tone(inner.color, side) : null);
  function arm(side: Side, start: P, elbow: P, wrist: P, w: number, limb: Limb) {
    const wide = w * unit * 2.6;
    garb.layers.forEach((l, i) => {
      if (l === inner && l.sleeve > 0.95 && !l.trim && l.cloth !== 'quilted' && l.cloth !== 'mail') return;
      const to = reach(l);
      if (to < 0.05) return;
      const color = tone(l.color, side);
      alongLimb(start, elbow, wrist, 0, to > 0.97 ? 1.2 : to, wide, () => {
        limb(color, 1.05 + i * 0.05, () => {
          if (l.cloth === 'mail' && fine) {
            c.setLineDash([1.1 * unit, 0.9 * unit]);
            for (let t = 0.03; t < to; t += 0.035) across(start, elbow, wrist, t, wide, rgbaOf(shade(color, 0.9), 0.7), 0.55 * unit);
            c.setLineDash([]);
          } else if (l.cloth === 'quilted') {
            for (let t = 0.12; t < to; t += 0.13) across(start, elbow, wrist, t, wide, rgbaOf(shade(color, 0.9), 0.55), thin);
          }
          if (l.trim) across(start, elbow, wrist, to - 0.028, wide, tone(l.trim, side), 2.6 * unit);
          across(start, elbow, wrist, to, wide, shade(color, 0.95), Math.max(thin * 2, 0.8 * unit));
        });
      });
    });
  }
  /** Boots drawn up over the hose, or bands wound round them. */
  function leg(side: Side, hip: P, knee: P, ankle: P, w: number, limb: Limb) {
    const over = garb.legs.boots ?? garb.legs.wraps;
    if (!over) return;
    const color = tone(over, side);
    const wide = w * unit * 2;
    alongLimb(hip, knee, ankle, 0.62, 1.2, wide, () => {
      limb(color, 1.05, () => {
        if (garb.legs.wraps) for (let t = 0.66; t < 1; t += 0.06) across(hip, knee, ankle, t, wide, rgbaOf(shade(color, 0.9), 0.6), thin);
        across(hip, knee, ankle, 0.625, wide, shade(color, 0.95), Math.max(thin * 2, 0.9 * unit));
      });
    });
  }

  /** The part of a garment below the belt, over the seat and following the legs down to its hem. */
  function fall({ belt, seat }: Waist, hem: number, grow: number): P[] {
    const half = Math.hypot(belt[1].x - belt[0].x, belt[1].y - belt[0].y) / 2;
    const circles: (P & { r: number })[] = [...belt, ...seat].map((q) => ({ ...q, r: 0.4 * unit + grow }));
    const flare = 1 + 0.3 * Math.max(0, hem - 1);
    const feet: P[] = [];
    for (const s of ['l', 'r'] as const) {
      const [t, k] = [thigh(s), shin(s)];
      const wide = t.radiusStart * 1.02 + grow;
      circles.push({ ...between(t.start, t.end, 0.1), r: wide });
      if (hem >= 2) circles.push({ x: k.start.x, y: k.start.y, r: k.radiusStart * 1.15 + grow });
      const at = hem < 2 ? between(t.start, t.end, hem - 1) : between(k.start, k.end, hem - 2);
      feet.push(at);
      const out = (hem < 2 ? wide * 0.82 : k.radiusStart * 0.95) * flare;
      for (const x of [-1, 1]) circles.push({ x: at.x + x * out, y: at.y - 0.6 * unit, r: 0.6 * unit });
    }
    // Cloth stands out from the legs by about as much as it does from the hips, whichever way they are turned.
    const [mx, my] = [(feet[0]!.x + feet[1]!.x) / 2, (feet[0]!.y + feet[1]!.y) / 2];
    for (const x of [-1, 1]) circles.push({ x: mx + x * half * (0.92 + 0.16 * (hem - 1)), y: my - 0.6 * unit, r: 0.6 * unit });
    return hullOf(circles);
  }
  const layerFor = (down: number) => layerAt(garb, { arm: 0, down, round: 0 });

  function skirt(belt: Waist['belt'], seat: Waist['seat']) {
    const waist = { belt, seat };
    const hems = garb.layers.filter((l) => l.hem > 1.12);
    if (!hems.length) return;
    c.save();
    c.lineJoin = 'round';
    hems.forEach((l, i) => {
      const color = grade(l.color);
      const outline = fall(waist, l.hem, i * 0.9 * unit);
      trace(outline);
      if (line > 0) {
        c.strokeStyle = shade(color, 0.85);
        c.lineWidth = line * 2;
        c.stroke();
      }
      c.fillStyle = l.trim ? grade(l.trim) : color;
      c.fill();
      if (l.trim) {
        trace(fall(waist, l.hem - 0.07, i * 0.9 * unit));
        c.fillStyle = color;
        c.fill();
      }
      if (hems.slice(i + 1).some((o) => o.hem >= l.hem)) return;
      const xs = outline.map((q) => q.x);
      const ys = outline.map((q) => q.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      c.save();
      trace(outline);
      c.clip();
      // The side away from the light, then folds down from the belt.
      const dark = rgbaOf(shade(color, 1), 0.34);
      c.fillStyle = dark;
      c.beginPath();
      c.moveTo(x0 + (x1 - x0) * 0.66, y0);
      c.quadraticCurveTo(x0 + (x1 - x0) * 0.7, (y0 + y1) / 2, x0 + (x1 - x0) * 0.8, y1 + 2);
      c.lineTo(x1 + 4, y1 + 2);
      c.lineTo(x1 + 4, y0);
      c.fill();
      const mid = (belt[0].x + belt[1].x) / 2;
      const top = y0 + (y1 - y0) * 0.08;
      const quilt = l.cloth === 'quilted';
      const pleats = l.cloth === 'mail' ? [] : quilt ? [-0.8, -0.55, -0.3, -0.06, 0.18, 0.42, 0.66, 0.9] : [-0.62, -0.28, 0.12, 0.46];
      c.fillStyle = rgbaOf(shade(color, 1), quilt ? 0.42 : 0.3);
      pleats.forEach((k, n) => {
        const foot = (x0 + x1) / 2 + (k * (x1 - x0)) / 2;
        const head = mid + k * (belt[1].x - belt[0].x) * 0.48;
        const wide = quilt ? 0.45 * unit : (0.9 + (n % 2) * 0.5) * unit;
        c.beginPath();
        c.moveTo(head, top + (n % 3) * 2 * unit);
        c.lineTo(foot - wide, y1 + 2);
        c.lineTo(foot + wide, y1 + 2);
        c.fill();
      });
      if (l.cloth === 'mail' && fine) rings(x0, x1, y0, y1, color, 1);
      c.restore();
    });
    if (garb.apron && !back) apron(waist);
    c.restore();
  }
  /** Rows of rings, each row half a ring along from the one above. */
  function rings(x0: number, x1: number, y0: number, y1: number, color: string, px: number) {
    const u = px === 1 ? unit : 1;
    c.strokeStyle = rgbaOf(shade(color, 1), 0.62);
    c.lineWidth = 0.62 * u;
    c.setLineDash([1.35 * u, 0.85 * u]);
    for (let y = y0, n = 0; y < y1; y += 1.75 * u, n++) {
      c.lineDashOffset = (n % 2) * 1.1 * u;
      c.beginPath();
      c.moveTo(x0, y);
      c.lineTo(x1, y);
      c.stroke();
    }
    c.setLineDash([]);
    c.lineDashOffset = 0;
  }
  function apron(at: Waist) {
    const { belt } = at;
    const face = Math.max(0, Math.cos(f.viewYawRad));
    if (face < 0.12) return;
    const outline = fall(at, Math.min(2.1, hemOf(garb) - 0.05), 0);
    const xs = outline.map((q) => q.x);
    const ys = outline.map((q) => q.y);
    const [x0, x1, y1] = [Math.min(...xs), Math.max(...xs), Math.max(...ys)];
    const waist = between(belt[0], belt[1], 0.5);
    const across0 = Math.abs(belt[1].x - belt[0].x);
    const [w0, w1] = [across0 * 0.3 * face, (x1 - x0) * 0.31 * face];
    const [a, b] = [waist.x + yaw * across0 * 0.3, (x0 + x1) / 2 + yaw * (x1 - x0) * 0.22];
    const color = grade(garb.apron!.color);
    c.save();
    trace(outline);
    c.clip();
    trace([
      { x: a - w0, y: waist.y },
      { x: a + w0, y: waist.y },
      { x: b + w1, y: y1 - 1.2 * unit },
      { x: b - w1, y: y1 - 1.2 * unit },
    ]);
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = shade(color, 0.8);
    c.lineWidth = Math.max(thin * 1.6, 0.5 * unit);
    c.stroke();
    c.restore();
  }

  let shellLine = 1;
  const yOf = (down: number) => ((down - 0.13) / 0.87) * 50;
  const sag = 3 + 7 * tilt;
  const band = (y0: number, y1: number, color: string, edge = true) => {
    c.beginPath();
    c.moveTo(-32, y0);
    c.quadraticCurveTo(0, y0 + sag * 2, 32, y0);
    c.lineTo(32, y1);
    c.quadraticCurveTo(0, y1 + sag * 2, -32, y1);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    if (edge) {
      c.strokeStyle = shade(color, 0.85);
      c.lineWidth = Math.max(0.5, shellLine * 0.8);
      c.beginPath();
      c.moveTo(-32, y1);
      c.quadraticCurveTo(0, y1 + sag * 2, 32, y1);
      c.stroke();
    }
  };
  /**
   * On the body shell, which is clipped and in its own frame: x runs 16 either side of the spine and y from 0 at the
   * shoulders to 50 at the hips.
   */
  function torso(centre: number, lineWidth: number) {
    shellLine = lineWidth;
    const main = layerFor(0.6);
    if (main?.cloth === 'quilted') {
      c.strokeStyle = rgbaOf(shade(grade(main.color), 1), 0.5);
      c.lineWidth = Math.max(0.4, lineWidth * 0.6);
      for (let x = -14; x <= 14; x += 4) {
        c.beginPath();
        c.moveTo(centre + x, -8);
        c.lineTo(centre + x * 0.95, 56);
        c.stroke();
      }
    } else if (main?.cloth === 'mail' && fine) rings(-24, 24, -8, 56, grade(main.color), 0);
    if (garb.apron?.bib && !back) {
      const face = Math.max(0, Math.cos(f.viewYawRad));
      const color = grade(garb.apron.color);
      const w = 8 * face;
      c.fillStyle = color;
      c.strokeStyle = shade(color, 0.8);
      c.lineWidth = Math.max(0.5, lineWidth * 0.8);
      c.beginPath();
      c.rect(centre - w, yOf(0.32), w * 2, 60);
      c.fill();
      c.stroke();
    }
    for (const l of garb.layers) if (l !== main && l.hem < 0.9) band(-20, yOf(l.hem) - 2, grade(l.color));
    const neck = layerFor(0.05);
    if (neck?.trim && !back) {
      c.strokeStyle = grade(neck.trim);
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-7.5, -3);
      c.quadraticCurveTo(centre * 0.5, 7 + 7 * tilt, 7.5, -3);
      c.stroke();
    }
  }
  /** On the same shell, once the skirt is on under it. */
  function belt(centre: number) {
    if (!garb.belt) return;
    {
      band(yOf(BELT.from) - 2, yOf(BELT.to) - 1, grade(garb.belt));
      if (!back && Math.cos(f.viewYawRad) > 0.1) {
        const y = yOf((BELT.from + BELT.to) / 2) + sag - 2;
        c.strokeStyle = grade('#c9953f');
        c.lineWidth = 1.1;
        c.strokeRect(centre - 2, y - 2, 4 * Math.cos(f.viewYawRad), 4);
      }
    }
  }

  /** Behind somebody seen from the front, over them seen from the back. */
  function cloak() {
    if (!garb.cloak) return;
    const color = grade(garb.cloak.color);
    const tone2 = back ? color : shade(color, 0.42);
    const neck = between(j.neck, { x: (j.lShoulder.x + j.rShoulder.x) / 2, y: (j.lShoulder.y + j.rShoulder.y) / 2 }, 0.5);
    const legs = (['l', 'r'] as const).map((s) => between(shin(s).start, shin(s).end, Math.min(1, garb.cloak!.hem - 2)));
    const footY = (legs[0]!.y + legs[1]!.y) / 2;
    const footX = (legs[0]!.x + legs[1]!.x) / 2;
    // It hangs behind: out to one side when they are seen from the side, further back the faster they go.
    const behind = -yaw * f.hipWidthPx * 0.42;
    const swing = Math.sin(f.elapsedSeconds * 2.1) * 0.8 * unit;
    const flat = 1 - 0.55 * Math.abs(yaw);
    const [top, low] = [f.shoulderWidthPx * 0.52 * flat, f.shoulderWidthPx * 0.72 * flat];
    c.save();
    c.beginPath();
    c.moveTo(neck.x - top * 0.35, neck.y - 1.5 * unit);
    c.lineTo(neck.x + top * 0.35, neck.y - 1.5 * unit);
    c.quadraticCurveTo(neck.x + top + behind * 0.3, neck.y, neck.x + top + behind * 0.5, neck.y + 9 * unit);
    c.quadraticCurveTo(footX + low + behind, (neck.y + footY) / 2, footX + low + behind * 1.5 + swing, footY);
    c.quadraticCurveTo(footX + behind * 1.5, footY + (3 + 6 * tilt) * unit, footX - low + behind * 1.5 + swing, footY);
    c.quadraticCurveTo(footX - low + behind, (neck.y + footY) / 2, neck.x - top + behind * 0.5, neck.y + 9 * unit);
    c.quadraticCurveTo(neck.x - top + behind * 0.3, neck.y, neck.x - top * 0.35, neck.y - 1.5 * unit);
    c.closePath();
    c.fillStyle = tone2;
    c.fill();
    if (line > 0) {
      c.strokeStyle = shade(color, 0.85);
      c.lineWidth = line;
      c.stroke();
    }
    c.clip();
    c.fillStyle = rgbaOf(shade(color, 1), 0.3);
    for (const k of [-0.7, -0.32, 0.1, 0.5, 0.82]) {
      const x = footX + low * k + behind * 1.5 + swing;
      c.beginPath();
      c.moveTo(neck.x + top * k * 0.6 + behind * 0.5, neck.y + 16 * unit);
      c.lineTo(x - 1.5 * unit, footY + 9 * unit);
      c.lineTo(x + 1.5 * unit, footY + 9 * unit);
      c.fill();
    }
    c.restore();
  }

  function hat(size = 1) {
    const worn = garb.head;
    if (!worn || worn.kind === 'hood') return;
    const u = (f.headRadiusPx * size) / 100;
    const color = grade(worn.color);
    const trim = grade(worn.trim ?? worn.color);
    c.save();
    c.translate(j.head.x, j.head.y);
    c.rotate(Math.max(-0.35, Math.min(0.35, f.anchors.head.angleRad * 0.38)));
    c.scale(u, u);
    c.lineJoin = 'round';
    const edge = line / u;
    const draw = (d: string, fill: string) => {
      const shape = new Path2D(d);
      c.fillStyle = fill;
      c.fill(shape);
      if (edge > 0) {
        c.strokeStyle = shade(fill, 0.85);
        c.lineWidth = edge;
        c.stroke(shape);
      }
      return shape;
    };
    if (worn.kind === 'bubble') {
      // A globe with the light on it, brighter toward its edge, on a ring at the neck.
      const [cy, r] = [-14, 158];
      const glass = c.createRadialGradient(0, cy, r * 0.62, 0, cy, r);
      glass.addColorStop(0, rgbaOf(color, 0.05));
      glass.addColorStop(0.8, rgbaOf(color, 0.2));
      glass.addColorStop(1, rgbaOf(mix(color, '#ffffff', 0.5), 0.62));
      c.beginPath();
      c.arc(0, cy, r, 0, Math.PI * 2);
      c.fillStyle = glass;
      c.fill();
      c.strokeStyle = rgbaOf(shade(color, 0.6), 0.75);
      c.lineWidth = Math.max(edge, 2.5);
      c.stroke();
      c.lineCap = 'round';
      c.strokeStyle = rgbaOf('#ffffff', 0.8);
      c.lineWidth = 11;
      c.beginPath();
      c.arc(0, cy, r * 0.84, Math.PI * 1.1, Math.PI * 1.32);
      c.stroke();
      c.beginPath();
      c.arc(0, cy, r * 0.84, Math.PI * 1.38, Math.PI * 1.41);
      c.stroke();
      const [y, w, h] = [cy + r * 0.86, r * 0.62, 12 + 34 * tilt];
      const ring = new Path2D();
      ring.ellipse(0, y, w, h, 0, 0, Math.PI);
      ring.ellipse(0, y - 13, w, h, 0, Math.PI, 0, true);
      ring.closePath();
      c.fillStyle = trim;
      c.fill(ring);
      if (edge > 0) {
        c.strokeStyle = shade(trim, 0.85);
        c.lineWidth = edge;
        c.stroke(ring);
      }
      c.restore();
      return;
    }
    const n = (v: number) => v.toFixed(1);
    // The rim is a ring round the head: its near side drops as the camera rises.
    const dip = (back ? -1 : 1) * 70 * tilt;
    const rim = -46;
    const turn = Math.sin(f.headYawRad ?? f.viewYawRad) * (f.flipX ? -1 : 1);
    const light = (shape: Path2D) => {
      c.save();
      c.clip(shape);
      c.fillStyle = rgbaOf(shade(color, 1), 0.3);
      c.beginPath();
      c.ellipse(74, -40, 62, 120, 0.25, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    if (worn.kind === 'iron-cap') {
      light(draw(`M-110 ${rim} Q-112 -138 0 -142 Q112 -138 110 ${rim} Q0 ${n(rim + dip * 1.2)} -110 ${rim}Z`, color));
      draw(`M-113 ${rim - 12} Q0 ${n(rim - 12 + dip * 1.2)} 113 ${rim - 12} L112 ${rim + 8} Q0 ${n(rim + 8 + dip * 1.2)} -112 ${rim + 8}Z`, trim);
    } else if (worn.kind === 'coif') {
      const low = back ? 78 : 40;
      const side = turn * 26;
      light(
        draw(
          back
            ? `M-108 -20 Q-114 -128 0 -132 Q114 -128 108 -20 Q104 ${low} 40 ${low + 8} H-40 Q-104 ${low} -108 -20Z`
            : `M-108 ${low} Q-128 -124 0 -132 Q128 -124 108 ${low} L${n(84 - Math.max(0, side))} ${low - 6} Q${n(98 - side)} -58 ${n(-side * 0.4)} ${n(-66 + dip * 0.5)} Q${n(-98 - side)} -58 ${n(-84 - Math.min(0, side))} ${low - 6}Z`,
          color,
        ),
      );
    } else {
      const deep = 26 + 74 * Math.max(0, tilt);
      const brim = new Path2D();
      brim.ellipse(0, -56, 176, deep, 0, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill(brim);
      if (edge > 0) {
        c.strokeStyle = shade(color, 0.85);
        c.lineWidth = edge;
        c.stroke(brim);
      }
      light(draw(`M-98 -62 Q-104 -142 -48 -150 Q0 -158 48 -150 Q104 -142 98 -62 Q0 ${n(-52 + deep * 0.5)} -98 -62Z`, color));
      draw(`M-99 -84 Q0 ${n(-74 + deep * 0.5)} 99 -84 L98 -62 Q0 ${n(-52 + deep * 0.5)} -98 -62Z`, trim);
    }
    c.restore();
  }
  /** On the back: past the shoulders from in front, in full from behind, and standing out behind them from the side. */
  function pack() {
    if (!garb.pack) return;
    const flat = Math.abs(Math.cos(f.viewYawRad));
    const w = f.shoulderWidthPx * (0.5 + 0.44 * flat);
    const top = (j.lShoulder.y + j.rShoulder.y) / 2 - 3 * unit;
    const low = top + ((thigh('l').start.y + thigh('r').start.y) / 2 - top) * 0.86;
    const x = (j.lShoulder.x + j.rShoulder.x) / 2 - yaw * f.hipWidthPx * 0.62;
    const box = (y0: number, y1: number, wide: number, color: string) => {
      c.beginPath();
      c.roundRect(x - wide / 2, y0, wide, y1 - y0, 3.2 * unit);
      c.fillStyle = color;
      c.fill();
      if (line > 0) {
        c.strokeStyle = shade(color, 0.85);
        c.lineWidth = line;
        c.stroke();
      }
    };
    const tall = low - top;
    c.save();
    box(top, low, w, back ? grade(garb.pack.color) : shade(grade(garb.pack.color), 0.22));
    box(top + tall * 0.58, top + tall * 0.72, w * 1.04, grade(garb.pack.trim));
    if (back) {
      c.fillStyle = grade('#8ff0d8');
      c.fillRect(x + w * 0.2, top + tall * 0.14, 4 * unit, 2 * unit);
    }
    c.restore();
  }
  const glove = (side: Side) => (garb.gloves ? tone(garb.gloves, side) : null);
  /** Pushed back off the head, it lies round the neck. */
  function hood() {
    if (garb.head?.kind !== 'hood') return;
    const color = grade(garb.head.color);
    const w = f.shoulderWidthPx * 0.34;
    const y = j.neck.y + 2.5 * unit;
    const x = j.neck.x - yaw * w * 0.35;
    c.save();
    c.beginPath();
    if (back) c.ellipse(x, y + 2 * unit, w, 7.5 * unit, 0, 0, Math.PI * 2);
    else {
      c.ellipse(x, y, w, 4.2 * unit, 0, 0, Math.PI);
      c.ellipse(x, y - 1.2 * unit, w * 0.72, 2.4 * unit, 0, Math.PI, 0, true);
    }
    c.closePath();
    c.fillStyle = shade(color, 0.16);
    c.fill();
    if (line > 0) {
      c.strokeStyle = shade(color, 0.85);
      c.lineWidth = line;
      c.stroke();
    }
    c.restore();
  }
  return {
    arm,
    leg,
    skirt,
    torso,
    belt,
    hat,
    hood,
    glove,
    sleeve,
    /** The colour the body shell is drawn in. */
    main: mainLayer(garb).color,
    behind: () => {
      if (back) return;
      cloak();
      pack();
    },
    over: () => {
      if (!back) return;
      cloak();
      pack();
    },
  };
}
export type GarbDrawing = ReturnType<typeof garbDrawing>;
