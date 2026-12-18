import type { ArtStylePreset } from '@lifesim/bundled';
import type { Illustration } from './illustration';
import type { SurfaceMediumId } from '../rig3d/body-plan';
import { clamp, dampedZoomScale, rgbaOf, mixHexColors } from './anime-style-helpers';

// One light in screen space, falloff in the local coordinates of each part.
// Hooks work in projected pixels, species layers in projected centimetres.
export function lightProfile(style: ArtStylePreset, kind?: Illustration, medium: SurfaceMediumId = 'skin', zoom = 1) {
  const r = style.render;
  const pixel = kind === 'pixel',
    paper = kind === 'paper',
    paint = kind === 'paint';
  const hard = pixel || paper || (r.cel && !paint);
  const glossy = /metal|chitin|gel|steel|gold|bronze|titanium|ceramic|polymer/.test(medium);
  const zoomScale = dampedZoomScale(zoom);
  const baseLine = r.line <= 0.04 ? 0 : paint ? 0.42 : kind === 'ink' ? 0.88 : paper ? 0.56 : 0.72;
  return {
    pixel,
    hard,
    paper,
    glossy,
    zoomScale,
    line: baseLine * zoomScale,
    shadow: clamp(r.shading * (paper ? 0.74 : 1), 0, 1),
    light: clamp((0.28 * r.shading + 0.76 * r.rimLight) * (glossy ? 1.36 : 1), 0, 1),
    grain: pixel || paper ? 0 : medium === 'fur' || medium === 'feathers' ? 1 : 0,
    edge: pixel || paper ? 0 : hard ? 0.105 : paint ? 0.55 : 0.39,
    ink: r.lineColor,
    rim: mixHexColors(r.rimColor, '#fff3d5', 0.31),
  };
}

export function surfaceLight(c: CanvasRenderingContext2D, style: ArtStylePreset, kind?: Illustration, medium?: SurfaceMediumId, zoom = 1) {
  const p = lightProfile(style, kind, medium, zoom);
  const dark = (v: number) => rgbaOf(p.ink, v * p.shadow);
  const bright = (v: number) => rgbaOf(p.rim, v * p.light);
  // Preserve the caller's current path for silhouettes and subsequent strokes.
  function volume(x: number, y: number, rx: number, ry: number, strength = 1, turn = 0, mirror = false) {
    if (!(rx > 0 && ry > 0 && strength > 0)) return;
    c.save();
    c.clip();
    c.translate(x, y);
    c.scale(rx, ry);
    c.globalAlpha *= Math.min(1, strength);
    const dx = (mirror ? -1 : 1) * (-0.32 + 0.16 * clamp(turn, -1, 1));
    const g = c.createRadialGradient(dx, -0.41, 0, dx * 0.32, -0.13, 1.24);
    g.addColorStop(0, bright(p.glossy ? 0.8 : p.hard ? 0.2 : 0.37));
    g.addColorStop(p.glossy ? 0.14 : 0.28, bright(p.glossy ? 0.25 : p.hard ? 0.1 : 0.18));
    g.addColorStop(p.pixel ? 0.3 : 0.57, bright(p.pixel ? 0 : 0.05));
    g.addColorStop(0.69 - p.edge * 0.45, dark(p.pixel ? 0 : 0.07));
    g.addColorStop(0.69 + p.edge * 0.45, dark(0.36));
    g.addColorStop(0.95, dark(p.pixel ? 0.36 : 0.54));
    g.addColorStop(1, dark(0.46));
    c.fillStyle = g;
    c.fillRect(-3, -3, 6, 6);
    c.restore();
  }
  // Cylindrical shading across an arbitrary segment, including mirrored limbs.
  function tube(x: number, y: number, u: number, v: number, r: number, strength = 1) {
    if (!(r > 0 && strength > 0)) return;
    const len = Math.hypot(u - x, v - y);
    if (len < 0.001) return;
    const sign = (v - y) * 0.92 - (u - x) * 0.38 > 0 ? 1 : -1;
    const a = (sign * r * (v - y)) / len,
      b = (sign * r * (x - u)) / len;
    const g = c.createLinearGradient(x - a, y - b, x + a, y + b);
    g.addColorStop(0, bright(0.09));
    g.addColorStop(0.24, bright(p.hard ? 0.18 : 0.36));
    g.addColorStop(p.hard ? 0.32 : 0.54, bright(0));
    g.addColorStop(0.68 - 0.42 * p.edge, dark(0.02));
    g.addColorStop(0.68 + 0.42 * p.edge, dark(0.43));
    g.addColorStop(1, dark(p.pixel ? 0.43 : 0.55));
    c.save();
    c.globalAlpha *= Math.min(1, strength);
    c.fillStyle = g;
    c.fill();
    c.restore();
  }
  function wash(x: number, y: number, rx: number, ry: number, color: string, alpha: number, angle = 0) {
    if (!(rx > 0 && ry > 0 && alpha > 0)) return;
    c.save();
    c.translate(x, y);
    if (angle) c.rotate(angle);
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    if (p.pixel) {
      g.addColorStop(0, rgbaOf(color, alpha));
      g.addColorStop(0.59, rgbaOf(color, alpha));
      g.addColorStop(0.6, rgbaOf(color, 0));
    } else {
      g.addColorStop(0, rgbaOf(color, alpha));
      g.addColorStop(0.24, rgbaOf(color, alpha * 0.86));
      g.addColorStop(0.48, rgbaOf(color, alpha * 0.54));
      g.addColorStop(0.72, rgbaOf(color, alpha * 0.2));
      g.addColorStop(0.88, rgbaOf(color, alpha * 0.04));
      g.addColorStop(1, rgbaOf(color, 0));
    }
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  function contact(x: number, y: number, rx: number, ry: number, alpha = 0.5, angle = 0) {
    wash(x, y, rx, ry, p.ink, alpha * p.shadow, angle);
  }
  return { profile: p, volume, tube, contact, wash };
}
export type SurfaceLight = ReturnType<typeof surfaceLight>;
