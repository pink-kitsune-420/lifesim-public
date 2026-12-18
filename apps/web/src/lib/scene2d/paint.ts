import type { Illustration } from '../rig2d/illustration';
import { gradeHex, type ArtStyleRender } from '@lifesim/bundled';
import * as T from 'three';
import { type Rig3DInstance } from '../rig3d/rig3d-types';
import { mixHexColors } from '../rig2d/anime-style-helpers';

const part = /^species_(centaur_|lamia_|arachne_|merfolk_|cecaelia_|tail_mesh)/;

// Draw the union of projected front faces as a single ink shape per moving
// part. This preserves concavities in a coil and doesn't require WebGL.
export function lowerInk(rig: Rig3DInstance, ctx: CanvasRenderingContext2D, yaw: number, coat: string, style: ArtStyleRender, mode?: Illustration) {
  coat = gradeHex(coat, style);
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    p = new T.Vector3();
  const parts: { path: Path2D; light: Path2D; shade: Path2D; depth: number; low: number; high: number; ink: string }[] = [];
  const hip = rig.root.getObjectByName('hips')!.getWorldPosition(new T.Vector3());
  rig.root.traverseVisible((m) => {
    if (!(m instanceof T.Mesh) || !part.test(m.name)) return;
    const g = m.geometry,
      index = g.index?.array;
    const count = g.attributes.position.count;
    const z = new Float32Array(count);
    const xy = new Float32Array(count * 2);
    let low = Infinity,
      high = -Infinity,
      depth = 0;
    for (let j = 0; j < count; j++) {
      m.getVertexPosition(j, p).applyMatrix4(m.matrixWorld).sub(hip);
      xy[2 * j] = (c * p.x + s * p.z) * 100;
      const y = (xy[2 * j + 1] = -100 * p.y);
      depth += c * p.z - s * p.x;
      z[j] = (c * p.z - s * p.x) * 100;
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    const energy = new Float32Array(count),
      weight = new Float32Array(count);
    const path = new Path2D(),
      light = new Path2D(),
      shade = new Path2D();
    for (let i = 0; i < (index?.length ?? count); i += 3) {
      const a = 2 * (index?.[i] ?? i),
        b = 2 * (index?.[i + 1] ?? i + 1),
        d = 2 * (index?.[i + 2] ?? i + 2);
      const x = xy[a]!,
        y = xy[a + 1]!,
        x2 = xy[b]!,
        y2 = xy[b + 1]!,
        x3 = xy[d]!,
        y3 = xy[d + 1]!;
      // Projected triangle normals keep the highlights wrapped around a
      // turning flank. Fill bands as paths so shared edges stay seamless.
      const cross = (x2 - x) * (y3 - y) - (x3 - x) * (y2 - y);
      if (cross > 0) path.moveTo(x, y);
      else path.moveTo(x3, y3);
      path.lineTo(x2, y2);
      if (cross > 0) path.lineTo(x3, y3);
      else path.lineTo(x, y);
      path.closePath();
      const dz = z[b / 2]! - z[a / 2]!,
        ez = z[d / 2]! - z[a / 2]!;
      const nx = dz * (y3 - y) - ez * (y2 - y),
        ny = ez * (x2 - x) - dz * (x3 - x);
      const area = Math.hypot(nx, ny, cross);
      const value = -nx * 0.49 - ny * 0.8 - cross * 0.35;
      for (const v of [a / 2, b / 2, d / 2]) {
        energy[v] = energy[v]! + value;
        weight[v] = weight[v]! + area;
      }
    }
    for (let j = 0; j < count; j++) energy[j] = energy[j]! / (weight[j] || 1);
    // Interpolate the lighting threshold along the actual deformed edges.
    // Whole-triangle tests would leave a moving staircase on the coat.
    const band = (shape: Path2D, k: number, sign: number, a: number, b: number, d: number) => {
      let first = true;
      const emit = (x: number, y: number) => {
        if (first) shape.moveTo(x, y);
        else shape.lineTo(x, y);
        first = false;
      };
      let prev = d;
      for (const v of [a, b, d]) {
        const t0 = (energy[prev]! - k) * sign,
          t1 = (energy[v]! - k) * sign;
        if (t0 > 0 !== t1 > 0) {
          const t = t0 / (t0 - t1);
          emit(xy[2 * prev]! * (1 - t) + xy[2 * v]! * t, xy[2 * prev + 1]! * (1 - t) + xy[2 * v + 1]! * t);
        }
        if (t1 > 0) emit(xy[2 * v]!, xy[2 * v + 1]!);
        prev = v;
      }
      if (!first) shape.closePath();
    };
    for (let j = 0; j < (index?.length ?? count); j += 3) {
      const a = index?.[j] ?? j,
        b = index?.[j + 1] ?? j + 1,
        d = index?.[j + 2] ?? j + 2;
      if ((xy[2 * b]! - xy[2 * a]!) * (xy[2 * d + 1]! - xy[2 * a + 1]!) >= (xy[2 * d]! - xy[2 * a]!) * (xy[2 * b + 1]! - xy[2 * a + 1]!)) continue;
      band(shade, 0.03, -1, a, b, d);
      band(light, 0.78, 1, a, b, d);
    }
    const ink = /hoof|tail_mesh/.test(m.name) ? mixHexColors(coat, '#1d1626', 0.77) : coat;
    parts.push({ path, light, shade, depth: depth / count, low, high, ink });
  });
  // A continuous light field across the articulations prevents a bright new
  // gradient starting at every knee. Keep near and far legs distinguishable.
  const top = Math.min(...parts.map((part) => part.low));
  const floor = Math.max(...parts.map((part) => part.high));
  for (const { path, light, shade: shadow, depth, ink } of parts.sort((a, b) => a.depth - b.depth)) {
    const fill = ctx.createLinearGradient(0, top, 0, floor);
    const base = mixHexColors(ink, style.lineColor, Math.max(0, Math.min(0.32, -depth * style.shading * 1.85)));
    const shade = mixHexColors(base, style.lineColor, 0.55 * style.shading);
    fill.addColorStop(0, mixHexColors(base, style.rimColor, 0.49 * style.rimLight));
    fill.addColorStop(0.23, base);
    fill.addColorStop(0.32, base);
    fill.addColorStop(0.65, shade);
    fill.addColorStop(0.8, mixHexColors(shade, base, 0.48));
    fill.addColorStop(1, mixHexColors(shade, style.lineColor, 0.24));
    const flat = mode === 'paper' || mode === 'cel' || mode === 'pixel';
    ctx.fillStyle = flat ? base : fill;
    ctx.fill(path);
    ctx.save();
    ctx.fillStyle = style.lineColor;
    ctx.globalAlpha = style.shading * (mode === 'paint' ? 0.17 : flat || style.cel ? 0.46 : 0.29);
    ctx.fill(shadow);
    ctx.fillStyle = style.rimColor;
    ctx.globalAlpha = style.rimLight * (mode === 'paint' ? 0.12 : flat || style.cel ? 0.25 : 0.17);
    ctx.fill(light);
    ctx.restore();
  }
}
