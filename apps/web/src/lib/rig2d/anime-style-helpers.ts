// Shared color theory and illustration-grade stroke/shading helpers for the 2D anime puppet.
// Keeps outlines warm and harmonious (colored dark-plum/sienna ink on skin instead of muddy black),
// and adapts cel cuts, subsurface edge bounce, and rim lighting cleanly to any ArtStyleRender.

import { gradeHex, type ArtStylePreset } from '@lifesim/bundled';

export function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [224, 184, 156];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex(r: number, g: number, b: number): string {
  const b2 = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${b2(r)}${b2(g)}${b2(b)}`;
}

export function mixHexColors(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const k = clamp(t, 0, 1);
  return toHex(lerp(ar, br, k), lerp(ag, bg, k), lerp(ab, bb, k));
}

export function rgbaOf(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function shadeColor(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex);
  if (factor < 1) return toHex(r * factor, g * factor, b * factor);
  const f = factor - 1;
  return toHex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f);
}

/** Brighter without going pale: scales the colour up until its strongest part is full, so brown turns amber, not grey. */
export function glowColor(hex: string, factor: number): string {
  const rgb = parseHex(hex);
  const f = Math.min(factor, 255 / Math.max(1, ...rgb));
  return toHex(rgb[0] * f, rgb[1] * f, rgb[2] * f);
}

/**
 * Derive clean anime colored-ink outline color for skin: warm dark rose-brown / plum tint
 * blended with style.render.lineColor so skin contours look hand-inked rather than flat black.
 */
export function deriveSkinInk(skinShadeHex: string, style: ArtStylePreset): string {
  const graded = gradeHex(skinShadeHex, style.render);
  const deepWarm = mixHexColors(graded, '#4a1f28', 0.56);
  const inkMix = style.render.cel ? 0.52 : style.render.line > 0.85 ? 0.42 : 0.28;
  return mixHexColors(deepWarm, style.render.lineColor, inkMix);
}

/**
 * Derive warm subsurface scattering bounce color along the shadow terminator (signature Modern Anime look).
 */
export function deriveSubsurfaceColor(skinHex: string): string {
  return mixHexColors(skinHex, '#e26a5b', 0.48);
}

/**
 * Derive harmonious shadow color shifted slightly warmer (Modern Anime / Watercolor) or cooler (Graphic Comic).
 */
export function deriveShadowColor(baseHex: string, style: ArtStylePreset, strength = 0.28): string {
  const graded = gradeHex(baseHex, style.render);
  const shadowTint = style.id === 'semi-realistic-illustrated' ? '#3d335c' : style.id === 'editorial-realism' ? '#332928' : '#6e3a46';
  return mixHexColors(graded, shadowTint, clamp(strength * (0.65 + style.render.shading * 0.55), 0.12, 0.58));
}

/**
 * Damped screen-space zoom compensation so strokes stay crisp at close-ups without becoming hairlines.
 */
export function dampedZoomScale(zoom = 1): number {
  return 1 / Math.pow(Math.max(0.55, Number.isFinite(zoom) ? zoom : 1), 0.75);
}

/**
 * Compute crisp, resolution-aware outline width driven directly by `style.render.line`.
 */
export function animeOutlineWidth(style: ArtStylePreset, scalePx: number, weightMul = 1): number {
  const line = style.render.line;
  if (line <= 0.04) return 0;
  return clamp(line * 0.72 * weightMul * (scalePx / 250), 0.26, 1.42);
}

/**
 * Paint a soft airbrushed radial blush/glow spot (used for cheeks, ears, collarbone, chest, knees).
 */
export function drawAirbrushGlow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, colorHex: string, alpha: number): void {
  if (alpha <= 0.01 || rx <= 0.4 || ry <= 0.4) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
  grad.addColorStop(0, rgbaOf(colorHex, alpha));
  grad.addColorStop(0.58, rgbaOf(colorHex, alpha * 0.42));
  grad.addColorStop(1, rgbaOf(colorHex, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw an anime sweat droplet (glossy teardrop with internal specular dot).
 */
export function drawSweatDrop(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, alpha = 0.72): void {
  if (size < 0.8 || alpha <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.35);
  ctx.bezierCurveTo(size * 0.85, -size * 0.2, size * 0.95, size * 0.9, 0, size * 1.05);
  ctx.bezierCurveTo(-size * 0.95, size * 0.9, -size * 0.85, -size * 0.2, 0, -size * 1.35);
  ctx.closePath();
  ctx.fillStyle = `rgba(222, 244, 255, ${(alpha * 0.76).toFixed(2)})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(116, 174, 214, ${(alpha * 0.82).toFixed(2)})`;
  ctx.lineWidth = Math.max(0.45, size * 0.22);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-size * 0.24, size * 0.12, size * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 255, 255, ${clamp(alpha * 1.1, 0, 0.95).toFixed(2)})`;
  ctx.fill();
  ctx.restore();
}
